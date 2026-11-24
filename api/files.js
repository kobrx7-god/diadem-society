// Attachment storage in Postgres. Uploads arrive in 4 MB pieces (fits Vercel's 4.5 MB request cap); downloads stream with Range support.
const crypto = require('crypto'), C = require('../lib/core');
let sharp; try { sharp = require('sharp'); } catch {}
const CHUNK = 4 * 1024 * 1024, RISKY = /^(text\/html|application\/xhtml|image\/svg|text\/xml|application\/xml|text\/javascript|application\/javascript)/i;
module.exports = async (req, res) => {
  const send = (c, o) => res.status(c).json(o);
  try {
    const { id, part } = req.query || {}, D = C.db();
    const u = req.method === 'GET' && id ? await C.userOf(req).catch(() => null) : await C.guard(req, res, C.ACCESS.notices); if (req.method !== 'GET' && !u) return;
    const write = !!u && C.WRITERS.includes(u.role), deny = () => send(403, { error: 'Only USG and SG accounts can upload.' });
    if (req.method === 'POST' && !id) { if (!write) return deny(); const b = await C.bodyOf(req), size = parseInt(b.size), type=String(b.type||'application/octet-stream').slice(0,100);
      const isPublic=!!b.public, publicImage=/^image\/(png|jpeg|webp|avif)$/i.test(type), publicDoc=/^(application\/pdf|text\/plain|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)|application\/msword|application\/vnd\.ms-excel|application\/vnd\.ms-powerpoint)$/i.test(type);
      if (isPublic && (u.role !== 'sg' || !(publicImage || publicDoc) || size > 4*1024*1024)) return send(400,{error:'Public page files must be a PNG, JPG, WebP, AVIF, PDF or Office document under 4 MB.'});
      if (!(size >= 0 && size <= 500 * 1024 * 1024)) return send(400, { error: 'File too large (500 MB max).' });
      const fid = crypto.randomBytes(8).toString('hex'), chunks = Math.ceil(size / CHUNK);
      await D.query('insert into files(id,name,type,size,chunks,is_public) values($1,$2,$3,$4,$5,$6)', [fid, String(b.name || 'file').slice(0, 200), type, size, chunks,isPublic]);
      return send(200, { id: fid, chunkSize: CHUNK, chunks }); }
    const f = id && (await D.query('select * from files where id=$1', [id])).rows[0];
    if (!f) return send(404, { error: 'No such file.' });
    if (req.method === 'GET' && !f.is_public) {
      let allowed = !!u && C.ACCESS.notices.includes(u.role);
      try {
        const settings = await C.settingsOrDefault(), hiddenNotices = (settings.hiddenPages || []).includes('notices');
        if (hiddenNotices && (!u || u.role !== 'sg')) allowed = false;
        if (!hiddenNotices) {
          const linked = (await D.query("select exists(select 1 from notices n where not n.draft and exists(select 1 from jsonb_array_elements(case when jsonb_typeof(n.data->'attachments')='array' then n.data->'attachments' else '[]'::jsonb end) as a(value) where a.value->>'id'=$1)) ok", [id])).rows[0].ok;
          if (linked) allowed = true;
        }
      } catch {}
      if (!allowed) return send(u?403:401,{error:'Sign in required.'});
    }
    if (req.method === 'PUT') { if (!write) return deny(); const i = parseInt(part);
      if (f.done || !(i >= 0 && i < f.chunks)) return send(400, { error: 'Bad chunk.' });
      const buf = await C.rawBody(req, CHUNK + 1024);
      await D.query('insert into file_chunks(file_id,idx,data) values($1,$2,$3) on conflict(file_id,idx) do update set data=$3', [id, i, buf]); return send(200, { ok: true }); }
    if (req.method === 'POST' && part === 'complete') { if (!write) return deny();
      const r = (await D.query('select count(*)::int n, coalesce(sum(length(data)),0)::bigint s from file_chunks where file_id=$1', [id])).rows[0];
      if (r.n !== f.chunks || Number(r.s) !== Number(f.size)) return send(400, { error: 'Upload incomplete.' });
      await D.query('update files set done=true where id=$1', [id]); return send(200, { id, name: f.name, type: f.type, size: Number(f.size) }); }
    if (req.method === 'DELETE') { if (!write) return deny(); await D.query('delete from files where id=$1', [id]); return send(200, { ok: true }); }
    if (req.method !== 'GET' || !f.done) return send(404, { error: 'Not found.' });
    const size = Number(f.size), w = parseInt((req.query || {}).w);
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', f.is_public ? 'public, max-age=31536000, immutable' : 'private, max-age=3600');
    if (w > 0 && sharp && /^image\/(png|jpe?g|webp|avif|tiff)/i.test(f.type) && size <= 25e6) {
      try { const parts = []; for (let i = 0; i < f.chunks; i++) parts.push((await D.query('select data from file_chunks where file_id=$1 and idx=$2', [id, i])).rows[0].data);
        const out = await sharp(Buffer.concat(parts)).rotate().resize({ width: Math.min(w, 1600), withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
        res.setHeader('Content-Type', 'image/webp'); res.setHeader('Content-Length', out.length); return res.status(200).end(out); } catch {}
    }
    let start = 0, end = size - 1, status = 200; const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) { if (m[1] === '') start = Math.max(0, size - parseInt(m[2])); else { start = parseInt(m[1]); if (m[2]) end = Math.min(end, parseInt(m[2])); }
      if (start > end || start >= size) { res.setHeader('Content-Range', `bytes */${size}`); return res.status(416).end(); }
      status = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`); }
    res.setHeader('Accept-Ranges', 'bytes'); res.setHeader('Content-Type', f.type || 'application/octet-stream'); res.setHeader('Content-Length', end - start + 1);
    res.setHeader('Content-Disposition', `${RISKY.test(f.type) || (f.is_public && !/^image\//i.test(f.type)) ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    if (RISKY.test(f.type)) res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
    res.status(status);
    for (let i = Math.floor(start / CHUNK); i <= Math.floor(end / CHUNK) && size; i++) { const d = (await D.query('select data from file_chunks where file_id=$1 and idx=$2', [id, i])).rows[0].data, from = i * CHUNK;
      res.write(d.subarray(Math.max(start - from, 0), Math.min(end - from + 1, d.length))); }
    res.end();
  } catch (e) { console.error(e); if (!res.headersSent) send(500, { error: 'File error.' }); else res.end(); }
};
