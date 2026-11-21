// Secretary-General only: accounts + every editable part of the site.
const C = require('../lib/core');
const E = { committees: { ab: 's', name: 's', blurb: 's', meta: 's', topics: 'a', body: 's', sort: 'n' }, motions: { text: 's', sort: 'n' },
  docs: { title: 's', kicker: 's', version: 's', body: 's', published: 'b', sort: 'n' }, training: { track: 's', title: 's', summary: 's', body: 's', sort: 'n' } };
const val = (t, v) => t === 's' ? String(v ?? '').slice(0, 200000) : t === 'n' ? (parseInt(v) || 0) : t === 'b' ? !!v
  : JSON.stringify((Array.isArray(v) ? v : String(v || '').split('\n')).map(x => String(x).trim()).filter(Boolean).slice(0, 60));
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    const me = await C.guard(req, res, C.ACCESS.admin); if (!me) return;
    const q = req.query || {}, e = q.e, id = parseInt(q.id), D = C.db(), b = req.method === 'GET' || req.method === 'DELETE' ? {} : await C.bodyOf(req);
    if (e === 'accounts') {
      if (req.method === 'GET') return send(200, (await D.query('select id,handle,name,email,role,active,must_change,created_at from users order by id')).rows);
      const sgLeft = async skip => (await D.query("select count(*)::int n from users where role='sg' and active and id<>$1", [skip])).rows[0].n;
      if (req.method === 'POST') {
        const handle = String(b.handle || '').trim().toLowerCase().replace(/^@/, ''), name = String(b.name || '').trim(), pw = String(b.password || '');
        if (!/^[a-z0-9][a-z0-9-]{2,30}$/.test(handle)) return send(400, { error: 'Handle: 3-31 characters, lowercase letters, numbers and dashes.' });
        if (!name || !C.ROLES.includes(b.role) || pw.length < 8) return send(400, { error: 'Name, role and an initial password (8+ characters) are required.' });
        try { const { rows: [u] } = await D.query('insert into users(handle,email,name,pass,role,must_change) values($1,$2,$3,$4,$5,true) returning id', [handle, String(b.email || '').trim() || null, name, await C.hashPw(pw), b.role]); return send(200, { id: u.id }); }
        catch (x) { if (x.code === '23505') return send(409, { error: 'That handle is taken.' }); throw x; }
      }
      if (!id) return send(400, { error: 'Missing id.' });
      if (req.method === 'DELETE') { if (id === me.id) return send(400, { error: "You can't delete your own account." }); if (!(await sgLeft(id))) return send(400, { error: 'At least one active Secretary-General must remain.' });
        await D.query('delete from users where id=$1', [id]); return send(200, { ok: true }); }
      if (req.method === 'PUT') {
        const role = C.ROLES.includes(b.role) ? b.role : null, active = b.active !== false;
        if (id === me.id && (!active || (role && role !== 'sg'))) return send(400, { error: "You can't deactivate or demote yourself." });
        if ((!active || (role && role !== 'sg')) && !(await sgLeft(id))) { const t = (await D.query('select role from users where id=$1', [id])).rows[0]; if (t && t.role === 'sg') return send(400, { error: 'At least one active Secretary-General must remain.' }); }
        await D.query('update users set name=coalesce(nullif($2,\'\'),name), email=nullif($3,\'\'), role=coalesce($4,role), active=$5 where id=$1', [id, String(b.name || '').trim(), String(b.email || '').trim(), role, active]);
        if (b.password) { if (String(b.password).length < 8) return send(400, { error: 'Password must be 8+ characters.' });
          await D.query('update users set pass=$2, pv=pv+1, must_change=true, fails=0, locked_until=null where id=$1', [id, await C.hashPw(String(b.password))]); }
        return send(200, { ok: true });
      }
      return send(405, { error: 'Method not allowed.' });
    }
    const S = E[e]; if (!S) return send(404, { error: 'Unknown section.' });
    const cols = Object.keys(S);
    if (req.method === 'GET') return send(200, (await D.query(`select * from ${e} order by sort,id`)).rows);
    if (req.method === 'POST') { const vs = cols.map(c => val(S[c], b[c]));
      const { rows: [r] } = await D.query(`insert into ${e}(${cols.join(',')}) values(${cols.map((c, i) => '$' + (i + 1) + (S[c] === 'a' ? '::jsonb' : '')).join(',')}) returning id`, vs); return send(200, { id: r.id }); }
    if (!id) return send(400, { error: 'Missing id.' });
    if (req.method === 'PUT') { await D.query(`update ${e} set ${cols.map((c, i) => `${c}=$${i + 2}${S[c] === 'a' ? '::jsonb' : ''}`).join(',')} where id=$1`, [id, ...cols.map(c => val(S[c], b[c]))]); return send(200, { ok: true }); }
    if (req.method === 'DELETE') { await D.query(`delete from ${e} where id=$1`, [id]); return send(200, { ok: true }); }
    send(405, { error: 'Method not allowed.' });
  } catch (err) { console.error(err); send(500, { error: 'Admin error.' }); }
};
