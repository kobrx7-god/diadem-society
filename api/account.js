// OneDIADEM accounts: Postgres + scrypt passwords + signed httpOnly cookie. Works as a Vercel function and under Express.
const crypto = require('crypto'), { Pool } = require('pg');
let pool, ready;
const db = () => pool || (pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3,
  ssl: /localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL || '') ? false : { rejectUnauthorized: false } }));
const init = () => ready || (ready = db().query(`create table if not exists users(
  id serial primary key, email text unique not null, name text not null, pass text not null,
  role text not null default 'member', legacy text, created_at timestamptz default now())`));
const hmac = d => crypto.createHmac('sha256', process.env.SESSION_SECRET).update(d).digest('base64url');
const sign = p => { const d = Buffer.from(JSON.stringify(p)).toString('base64url'); return d + '.' + hmac(d); };
const same = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
const verify = t => { const [d, s] = String(t || '').split('.'); if (!d || !s || !same(s, hmac(d))) return null;
  const p = JSON.parse(Buffer.from(d, 'base64url')); return p.exp > Date.now() ? p : null; };
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 64).toString('hex');
const ok = (pw, h) => same(hash(pw, h.split(':')[0]), h);
const jar = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const pub = u => u && { id: u.id, name: u.name, email: u.email, role: u.role, legacy: u.legacy,
  key: u.role === 'secretariat' ? process.env.SECRETARIAT_KEY : undefined };
const cookie = (res, v, age) => res.setHeader('Set-Cookie', `od_session=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}` +
  (process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : ''));

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    if (!process.env.SESSION_SECRET || !process.env.DATABASE_URL) return send(500, { error: 'Account service is not configured.' });
    await init();
    const b = req.body || {}, a = (req.query && req.query.a) || b.a;
    if (a === 'me') {
      const s = verify(jar(req).od_session); if (!s) return send(200, { user: null });
      const { rows: [u] } = await db().query('select * from users where id=$1', [s.id]);
      return send(200, { user: pub(u) || null });
    }
    if (a === 'logout') { cookie(res, '', 0); return send(200, { ok: true }); }
    const email = String(b.email || '').trim().toLowerCase(), pw = String(b.password || '');
    if (!/^\S+@\S+\.\S+$/.test(email) || pw.length < 8) return send(400, { error: 'Enter a valid email and a password of at least 8 characters.' });
    const session = u => { cookie(res, sign({ id: u.id, exp: Date.now() + 30 * 864e5 }), 2592000); return send(200, { user: pub(u) }); };
    if (a === 'signup') {
      const name = String(b.name || '').trim().slice(0, 80); if (!name) return send(400, { error: 'Enter your name.' });
      let role = 'member', legacy = null;
      if (b.secretariatKey) {
        if (!process.env.SECRETARIAT_KEY || !same(b.secretariatKey, process.env.SECRETARIAT_KEY) || !['ak', 'ks'].includes(b.legacy))
          return send(403, { error: "That Secretariat key isn't right." });
        role = 'secretariat'; legacy = b.legacy;
      }
      try {
        const { rows: [u] } = await db().query('insert into users(email,name,pass,role,legacy) values($1,$2,$3,$4,$5) returning *', [email, name, hash(pw), role, legacy]);
        return session(u);
      } catch (e) { if (e.code === '23505') return send(409, { error: 'An account with that email already exists.' }); throw e; }
    }
    if (a === 'login') {
      const { rows: [u] } = await db().query('select * from users where email=$1', [email]);
      if (!u || !ok(pw, u.pass)) return send(401, { error: 'Email or password is incorrect.' });
      return session(u);
    }
    send(400, { error: 'Unknown action.' });
  } catch (e) { console.error(e); send(500, { error: 'Account service error.' }); }
};
