const C = require('../lib/core'), RC = require('../lib/recaptcha');
const BAD = { error: 'Handle or password is incorrect.' };
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    try { await C.init(); } catch (e) { const a0 = (req.query && req.query.a); if (a0 === 'me') return send(200, { user: null, offline: true }); return send(503, { error: 'Staff sign-in is unavailable: ' + e.message }); }
    const b = req.method === 'POST' ? await C.bodyOf(req) : {}, a = (req.query && req.query.a) || b.a, D = C.db();
    if (a === 'me') { const u = await C.userOf(req); if (!u && await C.bannedUser(req)) return send(200, { user: null, restricted: 'banned' }); const o = C.pub(u); if (u && u.role === 'sg') o.newApplications = (await D.query("select count(*)::int n from applications where status='new'")).rows[0].n; return send(200, { user: o }); }
    if (a === 'logout') { C.setCookie(res, '', 0); return send(200, { ok: true }); }
    if (a === 'login') {
      const handle = String(b.login || '').trim().toLowerCase().replace(/^@/, ''), pw = String(b.password || ''), type = String(b.type || '');
      if ((type && !C.ROLES.includes(type)) || !handle || !pw) return send(400, { error: 'Enter your handle and password.' });
      if (C.limited('login:' + C.ipOf(req), 30, 15 * 60e3)) return send(429, { error: 'Too many attempts. Try again later.' });
      if (!RC.requireHuman(req, res)) return;
      const { rows: [u] } = await D.query('select * from users where handle=$1', [handle]);
      if (!u || !u.active) { await C.checkPw(pw, C.DUMMY); return send(401, BAD); }
      if (u.locked_until && new Date(u.locked_until) > new Date()) return send(429, { error: 'Account locked for 15 minutes after repeated failures.' });
      if (!(await C.checkPw(pw, u.pass)) || (type && type !== u.role)) {
        const f = u.fails + 1; await D.query('update users set fails=$2, locked_until=$3 where id=$1', [u.id, f >= 5 ? 0 : f, f >= 5 ? new Date(Date.now() + 15 * 60e3) : null]);
        return send(401, BAD);
      }
      if (u.banned) { C.audit(u.handle, 'banned-sign-in-blocked', ''); C.startSession(res, u); return send(403, { restricted: 'banned', error: 'This account has been restricted.' }); }   // session kept only so every page sends them back to /restricted/
      await D.query('update users set fails=0, locked_until=null, last_login=now() where id=$1', [u.id]); C.audit(u.handle, 'sign-in', '');
      C.startSession(res, u); return send(200, { user: C.pub(u) });
    }
    if (a === 'password') {
      const u = await C.userOf(req); if (!u) return send(401, { error: 'Sign in required.' });
      const cur = String(b.current || ''), next = String(b.next || '');
      if (!(await C.checkPw(cur, u.pass))) return send(401, { error: 'Current password is incorrect.' });
      if (next.length < C.MIN_PW || next === cur) return send(400, { error: `Choose a new password of at least ${C.MIN_PW} characters, different from your current password.` });
      const { rows: [n] } = await D.query('update users set pass=$2, pv=pv+1, must_change=false, fails=0 where id=$1 returning *', [u.id, await C.hashPw(next)]);
      C.audit(n.handle, 'password-changed', ''); C.startSession(res, n); return send(200, { user: C.pub(n) });
    }
    if (a === 'handle') {
      const u = await C.userOf(req); if (!u) return send(401, { error: 'Sign in required.' });
      if (C.limited('handle:' + u.id, 6, 3600e3)) return send(429, { error: 'Too many handle changes. Try again later.' });
      const nh = String(b.handle || '').trim().toLowerCase().replace(/^@/, '');
      if (nh === u.handle) return send(200, { user: C.pub(u) });
      const bad = C.handleCheck(nh, u.reg_id ? C.memberHandle(u.reg_id) : ''); if (bad) return send(400, { error: bad });
      try { const { rows: [n] } = await D.query('update users set handle=$2, sid_key=coalesce(sid_key,$3) where id=$1 returning *', [u.id, nh, u.handle]);   // sid_key keeps session panel ids stable
        C.audit(n.handle, 'handle-changed', '@' + u.handle + ' -> @' + nh); return send(200, { user: C.pub(n) }); }
      catch (x) { if (x.code === '23505') return send(409, { error: 'That handle is taken.' }); throw x; }
    }
    if (a === 'card') {
      const u = await C.userOf(req); if (!u || !u.reg_id) return send(404, { error: 'This account has no member card.' });
      const r = (await D.query('select id,data,created_at from registrations where id=$1', [u.reg_id])).rows[0]; if (!r) return send(404, { error: 'Member record not found.' });
      const d = r.data || {};
      return send(200, { card: { name: d.name || u.name, klass: /^\d+$/.test(String(d.grade || '')) ? String(d.grade) + String(d.section || '').toUpperCase() : (String(d.grade || '') + (d.section ? ' ' + String(d.section).toUpperCase() : '')), id: 'DIA-' + String(r.id).padStart(6, '0'), vcode: d.vcode || '', issued: new Date(r.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) } });
    }
    send(400, { error: 'Unknown action.' });
  } catch (e) { console.error(e); send(500, { error: 'Account service error.' }); }
};
