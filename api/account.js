const C = require('../lib/core');
const BAD = { error: 'Handle or password is incorrect.' };
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    if (!C.databaseUrl()) return send(503, { error: 'Account service needs a PostgreSQL database. Configure DATABASE_URL on Render or POSTGRES_URL on Vercel.' });
    await C.init();
    const b = req.method === 'POST' ? await C.bodyOf(req) : {}, a = (req.query && req.query.a) || b.a, D = C.db();
    if (a === 'me') return send(200, { user: C.pub(await C.userOf(req)) });
    if (a === 'logout') { C.setCookie(res, '', 0); return send(200, { ok: true }); }
    if (a === 'login') {
      const handle = String(b.login || '').trim().toLowerCase().replace(/^@/, ''), pw = String(b.password || ''), type = String(b.type || '');
      if (!C.ROLES.includes(type) || !handle || !pw) return send(400, { error: 'Enter your handle and password.' });
      if (C.limited('login:' + (req.headers['x-forwarded-for'] || req.socket.remoteAddress), 30, 15 * 60e3)) return send(429, { error: 'Too many attempts. Try again later.' });
      const { rows: [u] } = await D.query('select * from users where handle=$1', [handle]);
      if (!u || !u.active) { await C.checkPw(pw, C.DUMMY); return send(401, BAD); }
      if (u.locked_until && new Date(u.locked_until) > new Date()) return send(429, { error: 'Account locked for 15 minutes after repeated failures.' });
      if (!(await C.checkPw(pw, u.pass)) || type !== u.role) {
        const f = u.fails + 1; await D.query('update users set fails=$2, locked_until=$3 where id=$1', [u.id, f >= 5 ? 0 : f, f >= 5 ? new Date(Date.now() + 15 * 60e3) : null]);
        return send(401, BAD);
      }
      await D.query('update users set fails=0, locked_until=null where id=$1', [u.id]);
      C.startSession(res, u); return send(200, { user: C.pub(u) });
    }
    if (a === 'password') {
      const u = await C.userOf(req); if (!u) return send(401, { error: 'Sign in required.' });
      const cur = String(b.current || ''), next = String(b.next || '');
      if (!(await C.checkPw(cur, u.pass))) return send(401, { error: 'Current password is incorrect.' });
      if (next.length < 8 || next === cur || next === 'diademadmin09') return send(400, { error: 'Choose a new password of at least 8 characters.' });
      const { rows: [n] } = await D.query('update users set pass=$2, pv=pv+1, must_change=false, fails=0 where id=$1 returning *', [u.id, await C.hashPw(next)]);
      C.startSession(res, n); return send(200, { user: C.pub(n) });
    }
    send(400, { error: 'Unknown action.' });
  } catch (e) { console.error(e); send(500, { error: 'Account service error.' }); }
};
