// Shared by every API function: Postgres, roles, password hashing, signed sessions, first-run seeding.
const crypto = require('crypto'), { Pool } = require('pg');
const ROLES = ['eb', 'adj', 'usg', 'sg'];
const TITLES = { eb: 'Executive Board', adj: 'Adjudication', usg: 'Under-Secretary-General', sg: 'Secretary-General' };
// Who may open which private page. Change a line here to change access everywhere (server, top bar, APIs).
const ACCESS = { training: ROLES, ai: ROLES, notices: ROLES, sessions: ['eb', 'usg', 'sg'], placards: ['usg', 'sg'], registrations: ['usg', 'sg'], admin: ['sg'] };
const WRITERS = ['usg', 'sg'];                       // may publish / edit notices and upload files
const SEC_EMAIL = 'secretarait.diadem.society@gmail.com';

let pool, ready;
// Render uses DATABASE_URL; Vercel Postgres/Neon integrations commonly expose POSTGRES_URL.
const databaseUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.POSTGRES_PRISMA_URL || process.env.NEON_DATABASE_URL || '';
// Render supplies SESSION_SECRET. On Vercel, derive a stable per-database signing key when
// the project has not defined one; the database credential itself remains server-side.
const sessionSecret = () => process.env.SESSION_SECRET || (databaseUrl() ? crypto.createHash('sha256').update('DIADEM-session-v1:').update(databaseUrl()).digest('hex') : '');
const db = () => {
  const url = databaseUrl();
  if (!url) throw new Error('Database is not configured. Set DATABASE_URL (Render) or POSTGRES_URL (Vercel).');
  return pool || (pool = new Pool({ connectionString: url, max: 3,
    ssl: /localhost|127\.0\.0\.1|host=|sslmode=disable/.test(url) ? false : { rejectUnauthorized: false } }));
};

const init = () => ready || (ready = (async () => {
  const q = (s, p) => db().query(s, p);
  await q(`
  create table if not exists users(id serial primary key, handle text unique not null, email text, name text not null, pass text not null,
    role text not null check (role in ('eb','adj','usg','sg')), legacy text, pv int not null default 0, must_change boolean not null default false,
    active boolean not null default true, fails int not null default 0, locked_until timestamptz, created_at timestamptz not null default now());
  create table if not exists notices(id text primary key, data jsonb not null, draft boolean not null default false, updated_at timestamptz not null default now());
  create table if not exists files(id text primary key, name text, type text, size bigint, chunks int, done boolean not null default false, created_at timestamptz not null default now());
  create table if not exists file_chunks(file_id text references files(id) on delete cascade, idx int, data bytea, primary key(file_id, idx));
  create table if not exists registrations(id serial primary key, sid text unique, data jsonb not null, created_at timestamptz not null default now());
  create table if not exists committees(id serial primary key, ab text not null, name text not null, blurb text default '', meta text default '', topics jsonb default '[]', body text default '', sort int default 0);
  create table if not exists motions(id serial primary key, text text not null, sort int default 0);
  create table if not exists docs(id serial primary key, title text not null, kicker text default '', version text default '', body text default '', published boolean default true, sort int default 0);
  create table if not exists training(id serial primary key, track text not null, title text not null, summary text default '', body text default '', sort int default 0);
  create table if not exists meta(key text primary key, value text);`);
  const once = async (k, f) => { if ((await q('select 1 from meta where key=$1', [k])).rowCount) return; await f(); await q('insert into meta values($1,$2) on conflict do nothing', [k, '1']); };
  const accountSeeds = require('./seed-accounts.json');
  await once('seed-accounts', async () => {
    for (const [handle, name, legacy] of [['diadem-sec-01', 'Anmol Kabra', 'ak'], ['diadem-sec-02', 'Khushagra Singh', 'ks']])
      await q(`insert into users(handle,email,name,pass,role,legacy,must_change) values($1,$2,$3,$4,'sg',$5,true) on conflict do nothing`,
        [handle, SEC_EMAIL, name, accountSeeds.accountHashes?.[handle] || accountSeeds.defaultHash, legacy]);
  });
  // One-time credential migration also updates databases that were already initialised.
  await once('sg-passwords-v2', async () => {
    for (const handle of ['diadem-sec-01', 'diadem-sec-02']) {
      const pass = accountSeeds.accountHashes?.[handle];
      if (pass) await q(`update users set pass=$2, pv=pv+1, must_change=true, fails=0, locked_until=null where handle=$1 and role='sg'`, [handle, pass]);
    }
  });
  await once('seed-notices', async () => {
    for (const n of require('./seed-notices.json')) await q('insert into notices(id,data,draft) values($1,$2,false) on conflict do nothing', [n.id, n]);
  });
  await once('seed-training', async () => {
    let i = 0; for (const m of require('./seed-training.json'))
      await q('insert into training(track,title,summary,body,sort) values($1,$2,$3,$4,$5)', [m.track, m.title, m.summary, m.body, i++]);
  });
})().catch(e => { ready = null; throw e; }));

// ---- passwords: salted scrypt (N=32768, r=8, p=1). Only the hash is ever stored.
const scrypt = (pw, salt, N, r, p) => new Promise((ok, no) => crypto.scrypt(pw, salt, 64, { N, r, p, maxmem: 128 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k)));
const hashPw = async pw => { const salt = crypto.randomBytes(16); return `scrypt$32768$8$1$${salt.toString('hex')}$${(await scrypt(pw, salt, 32768, 8, 1)).toString('hex')}`; };
const DUMMY = 'scrypt$32768$8$1$' + '00'.repeat(16) + '$' + '00'.repeat(64);
const checkPw = async (pw, stored) => { const [, N, r, p, salt, key] = String(stored).split('$');
  const k = await scrypt(pw, Buffer.from(salt, 'hex'), +N, +r, +p), want = Buffer.from(key, 'hex'); return k.length === want.length && crypto.timingSafeEqual(k, want); };

// ---- signed session cookie (HMAC-SHA256); payload carries a password version so a reset logs everyone out
const hmac = d => { const secret = sessionSecret(); if (!secret) throw new Error('Session signing is unavailable until a database is configured.'); return crypto.createHmac('sha256', secret).update(d).digest('base64url'); };
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const sign = p => { const d = Buffer.from(JSON.stringify(p)).toString('base64url'); return d + '.' + hmac(d); };
const verify = t => { const [d, s] = String(t || '').split('.'); if (!d || !s || !same(s, hmac(d))) return null; try { const p = JSON.parse(Buffer.from(d, 'base64url')); return p.exp > Date.now() ? p : null; } catch { return null; } };
const jar = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const setCookie = (res, v, age) => res.setHeader('Set-Cookie', `od_session=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}` + (process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : ''));
const startSession = (res, u) => setCookie(res, sign({ id: u.id, pv: u.pv, exp: Date.now() + 30 * 864e5 }), 2592000);

const userOf = async req => { const s = verify(jar(req).od_session); if (!s) return null; await init();
  const { rows: [u] } = await db().query('select * from users where id=$1 and active', [s.id]); return u && u.pv === s.pv ? u : null; };
const guard = async (req, res, roles) => { const u = await userOf(req);
  if (!u) { res.status(401).json({ error: 'Sign in required.' }); return null; }
  if (roles && !roles.includes(u.role)) { res.status(403).json({ error: 'Your role cannot do that.' }); return null; } return u; };
const pub = u => u && { id: u.id, name: u.name, handle: '@' + u.handle, email: u.email, role: u.role, title: TITLES[u.role], who: u.legacy || u.handle,
  access: Object.keys(ACCESS).filter(k => ACCESS[k].includes(u.role)), mustChange: u.must_change };

const rawBody = (req, max) => new Promise((ok, no) => { const cs = []; let n = 0;
  req.on('data', c => { n += c.length; if (n > max) { no(new Error('too large')); req.destroy(); } else cs.push(c); }); req.on('end', () => ok(Buffer.concat(cs))); req.on('error', no); });
const bodyOf = async req => { let b = req.body;
  if (b && typeof b === 'object' && !Buffer.isBuffer(b)) return b;
  if (typeof b === 'string' || Buffer.isBuffer(b)) { try { return JSON.parse(String(b)); } catch { return {}; } }
  try { return JSON.parse((await rawBody(req, 2e6)).toString() || '{}'); } catch { return {}; } };
const hits = new Map();   // best-effort per-instance rate limiter
const limited = (key, max, ms) => { const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < ms); a.push(now); hits.set(key, a); return a.length > max; };
module.exports = { ROLES, TITLES, ACCESS, WRITERS, SEC_EMAIL, databaseUrl, sessionSecret, db, init, hashPw, checkPw, DUMMY, startSession, setCookie, userOf, guard, pub, rawBody, bodyOf, limited, same };
