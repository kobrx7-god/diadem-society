// Society registration form -> stored here -> read by USG / SG in the Registrations tab.
const C = require('../lib/core');
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    await C.init(); const D = C.db(), pad = n => 'DIA-' + String(n).padStart(4, '0');
    if (req.method === 'POST') {
      const b = await C.bodyOf(req);
      if (b.website) return send(200, { ok: true, memberId: null });                       // honeypot
      if (C.limited('reg:' + (req.headers['x-forwarded-for'] || req.socket.remoteAddress), 8, 3600e3)) return send(429, { error: 'Too many submissions.' });
      const d = { name: clip(b.name, 120), grade: clip(b.grade, 20), section: clip(b.section, 20), email: clip(b.email, 160).toLowerCase(), phone: clip(b.phone, 30), track: clip(b.track, 80),
        experience: clip(b.experience, 60), muns: clip(b.muns, 400), debates: clip(b.debates, 400), help: clip(b.help, 300), why: clip(b.why, 4000), lang: clip(b.lang, 8), vcode: clip(b.vcode, 12), ua: clip(b.ua, 160) };
      if (!d.name || !/^\S+@\S+\.\S+$/.test(d.email) || !b.consent) return send(400, { error: 'Name, a valid email and consent are required.' });
      const sid = clip(b.sid, 80) || null;
      const ins = await D.query('insert into registrations(sid,data) values($1,$2) on conflict(sid) do nothing returning id', [sid, d]);
      const id = ins.rows[0] ? ins.rows[0].id : (await D.query('select id from registrations where sid=$1', [sid])).rows[0].id;
      return send(200, { ok: true, memberId: pad(id) });
    }
    const u = await C.guard(req, res, C.ACCESS.registrations); if (!u) return;
    if (req.method === 'GET') return send(200, (await D.query('select id,created_at,data from registrations order by id desc limit 3000')).rows.map(r => ({ id: r.id, memberId: pad(r.id), createdAt: r.created_at, ...r.data })));
    if (req.method === 'DELETE') { if (u.role !== 'sg') return send(403, { error: 'Only a Secretary-General can delete.' }); await D.query('delete from registrations where id=$1', [parseInt((req.query || {}).id)]); return send(200, { ok: true }); }
    send(405, { error: 'Method not allowed.' });
  } catch (e) { console.error(e); send(500, { error: 'Registration error.' }); }
};
