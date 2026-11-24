// Public notice board. Everyone can read published notices; USG and SG accounts can publish and edit.
const C = require('../lib/core');
// `pinned` lives inside the JSON, not in a column. Pinned first, then newest by posted/edited time.
const ORDER = " (case when data->>'pinned'='true' then 0 else 1 end), greatest(coalesce((data->>'at')::numeric,0), coalesce((data->>'edited')::numeric,0)) desc, id";
const clean = (n, id, u) => ({ id, title: String(n.title || '').slice(0, 300), body: String(n.body || '').slice(0, 200000),
  tags: (Array.isArray(n.tags) ? n.tags : []).map(t => String(t).slice(0, 24)).slice(0, 12), pinned: !!n.pinned, draft: !!n.draft,
  by: u.legacy || u.handle, at: Number(n.at) || Date.now(), edited: Number(n.edited) || 0,
  attachments: (Array.isArray(n.attachments) ? n.attachments : []).slice(0, 20).filter(a => a && /^[a-f0-9]{16}$/.test(a.id || '')).map(a => ({ id: a.id, name: String(a.name || '').slice(0, 200), type: String(a.type || '').slice(0, 100), size: Number(a.size) || 0 })) });
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    const u = await C.userOf(req).catch(() => null), write = !!u && C.WRITERS.includes(u.role);
    const settings = await C.settingsOrDefault(), hidden = (settings.hiddenPages || []).includes('notices');
    if (hidden && (!u || u.role !== 'sg')) return send(404, { error: 'The notices page is not available right now.' });
    const D = C.db(), id = (req.query || {}).id;
    if (req.method === 'GET') {
      if (id) {
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return send(400, { error: 'Bad id.' });
        const row = (await D.query('select data from notices where id=$1 and ($2 or not draft)', [id, write])).rows[0];
        return row ? send(200, row.data) : send(404, { error: 'Notice not found.' });
      }
      const rows = (await D.query(write ? 'select data from notices order by '+ORDER+'' : 'select data from notices where not draft order by '+ORDER+'')).rows;
      return send(200, rows.map(r => r.data));
    }
    if (!write) return send(403, { error: 'Only USG and SG accounts can change notices.' });
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id || '')) return send(400, { error: 'Bad id.' });
    const old = (await D.query('select data from notices where id=$1', [id])).rows[0];
    const drop = async ids => { for (const f of ids) await D.query('delete from files where id=$1', [f]); };
    if (req.method === 'PUT') {
      const n = clean(await C.bodyOf(req), id, u);
      await D.query('insert into notices(id,data,draft) values($1,$2,$3) on conflict(id) do update set data=$2, draft=$3, updated_at=now()', [id, n, n.draft]);
      if (old) await drop((old.data.attachments || []).map(a => a.id).filter(f => !n.attachments.some(a => a.id === f)));
      return send(200, n);
    }
    if (req.method === 'DELETE') { await D.query('delete from notices where id=$1', [id]); if (old) await drop((old.data.attachments || []).map(a => a.id)); return send(200, { ok: true }); }
    send(405, { error: 'Method not allowed.' });
  } catch (e) { console.error(e); send(500, { error: 'Notices error.' }); }
};
