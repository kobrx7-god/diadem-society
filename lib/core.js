// Shared by every API function: Postgres, roles, password hashing, signed sessions, first-run seeding.
const crypto = require('crypto'), { Pool } = require('pg');
const STAFF = ['eb', 'adj', 'usg', 'sg'], ROLES = [...STAFF, 'member'];   // members have accounts (ID card, own handle) but no staff pages
const WING = { eb: 'MUNSoc', adj: 'Debate Union' };   // Executive Board serve MUNSoc, Adjudicators serve the Debate Union
const TITLES = { member: 'Member', eb: 'Executive Board · MUNSoc', adj: 'Adjudicator · Debate Union', usg: 'Under-Secretary-General', sg: 'Secretary-General' };
// Who may open which private page. Change a line here to change access everywhere (server, top bar, APIs).
const ACCESS = { training: STAFF, ai: STAFF, notices: STAFF, sessions: ['eb', 'adj', 'sg'], placards: ['usg', 'sg'], registrations: ['usg', 'sg'], applications: ['sg'], admin: ['sg'], allotments: ['sg'], editorial: ['sg'] };
// Pages anyone can open without signing in (staff still see their top bar there).
const PUBLIC_PAGES = ['training', 'notices', 'sessions', 'allotments'];
// Sessions: everyone can open the Committee / Debate Display. Controls are per house: SG and EB run MUN, SG and Adjudicators run BP.
const SESSION_CTRL = { mun: ['sg', 'eb'], bp: ['sg', 'adj'] };
const canControl = (role, house) => (SESSION_CTRL[house] || []).includes(role);
const TOPBAR_ACCENT = '#a81d2c';
const HIDEABLE_PAGES = ['training', 'apply', 'notices', 'sessions', 'allotments', 'about', 'houses', 'committees', 'documents', 'secretariat', 'faq', 'register'];
// First path segments a Secretary-General cannot use for a custom page (they belong to the site itself).
const RESERVED = ['api', 'assets', 'committees', 'training', 'sessions', 'allotments', 'placards', 'notices', 'registrations', 'applications', 'apply', 'search', 'ai', 'admin', 'restricted', 'restriced', 'publications', 'awards', 'library', 'editorial', 'index', 'index.html',
  'robots.txt', 'sitemap.xml', 'favicon.ico', 'favicon.png', 'health', 'p', 'static', 'public', 'private', 'lib', '_next', '_vercel'];
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,60})(?:\/[a-z0-9](?:[a-z0-9-]{0,60})){0,7}$/;
const slugOk = s => typeof s === 'string' && s.length <= 240 && SLUG_RE.test(s) && !RESERVED.includes(s.split('/')[0]);
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const pageSlug = s => String(s || '').trim().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').split('/').map(slugify).filter(Boolean).slice(0,8).join('/');
// Default top bar. "i18n" keeps the label translated on the Society page until an SG renames the item.
const DEFAULT_NAV = [['Home', '/#top', 'nav.home'], ['About Us', '/#about', 'nav.about'], ['Schedule', '/schedule/', 'nav.schedule'],
  ['Training', '/training/', 'nav.training'], ['Notices', '/notices/', 'nav.notices'], ['Sessions', '/sessions/', 'nav.sessions'], ['Allotments', '/allotments/', 'nav.allotments'], ['Publications', '/publications/', 'nav.publications'], ['Awards', '/awards/', 'nav.awards'], ['Library', '/library/', 'nav.library'], ['Committees', '/committees/', 'nav.com'],
  ['Secretariat', '/#secretariat', 'nav.secretariat'], ['Executive Board', '/executive-board/', 'nav.executive'], ['Register', '/#register', 'nav.register'], ['Resources', '/resources/', 'nav.resources'], ['Policies', '/#policies', 'nav.policies']]
  .map(([label, href, i18n]) => ({ label, href, i18n }));
const withRequiredNav = items => {
  // Older saved menus point Committees at the homepage section; it now has its own page.
  const nav = (Array.isArray(items) ? items.filter(x => x && typeof x === 'object') : []).map(x => String(x.href || '').replace(/\/+$/, '') === '/#committee-list' ? { ...x, href: '/committees/' } : x);
  let prev = -1;
  for (const required of [{ label: 'Training', href: '/training/', i18n: 'nav.training' }, { label: 'Notices', href: '/notices/', i18n: 'nav.notices' }, { label: 'Sessions', href: '/sessions/', i18n: 'nav.sessions' }]) {
    const path = required.href.replace(/\/+$/, ''), index = nav.findIndex(x => String(x.href || '').split('#')[0].replace(/\/+$/, '') === path);
    if (index >= 0) { nav[index] = { ...nav[index], ...required, hidden: false }; prev = index; }
    else { const after = prev >= 0 ? prev : nav.findIndex(x => String(x.href || '').split('#')[0].replace(/\/+$/, '') === '/schedule'), at = after >= 0 ? after + 1 : nav.length; nav.splice(at, 0, required); prev = at; }
  }
  for (const add of [{ label: 'Publications', href: '/publications/', i18n: 'nav.publications' }, { label: 'Awards', href: '/awards/', i18n: 'nav.awards' }, { label: 'Library', href: '/library/', i18n: 'nav.library' }]) {
    const path = add.href.replace(/\/+$/, '');
    if (nav.some(x => String(x.href || '').split('#')[0].replace(/\/+$/, '') === path)) continue;
    const after = nav.findIndex(x => String(x.href || '').split('#')[0].replace(/\/+$/, '') === '/allotments'), at = after >= 0 ? after + 1 : nav.length; nav.splice(at, 0, add);
  }
  return nav;
};
const DEFAULT_SETTINGS = { nav: DEFAULT_NAV, banner: { on: false, text: '', link: '', linkLabel: '', tone: 'gold', until: '' },
  countdown: { on: false, label: '', date: '' }, motionBank: true, siteUrl: '', accent: TOPBAR_ACCENT, hiddenPages: [], registerLabel: 'Register', registerHref: '/#register',
  applications: { open: { usg: true, eb: true, adj: true }, closes: '', intro: '' }, paths: {}, ov: [] };
const WRITERS = ['usg', 'sg'];                       // may publish / edit notices and upload files
const SEC_EMAIL = 'secretariat.diadem.society@gmail.com';

let pool, ready, failedAt = 0, failMsg = '', SECRET = process.env.SESSION_SECRET || '';
// Database connection string. Looked up, in order, in these env vars (so an existing Supabase/Neon/Render link keeps working whatever it was named),
// then in lib/database.json ({ "url": "postgresql://..." }).
const DB_ENV = ['DATABASE_URL', 'SUPABASE_DB_URL', 'SUPABASE_DATABASE_URL', 'SUPABASE_POSTGRES_URL', 'POSTGRES_URL', 'POSTGRES_PRISMA_URL', 'POSTGRES_URL_NON_POOLING', 'DB_URL'];
let DB_FILE = ''; try { DB_FILE = String((JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'database.json'), 'utf8')) || {}).url || '').trim(); } catch {}
const fixUrl = u => /^postgres(ql)?:\/\//.test(u) ? u : '';
const DB_SRC = () => { for (const k of DB_ENV) { const v = fixUrl(String(process.env[k] || '').trim().replace(/^['"]|['"]$/g, '')); if (v) return { name: k, url: v }; } const f = fixUrl(DB_FILE.replace(/^['"]|['"]$/g, '')); return f ? { name: 'lib/database.json', url: f } : null; };
const DB_URL = () => (DB_SRC() || {}).url || '';
const dbHint = () => { const u = DB_URL(); return /@db\.[a-z0-9]+\.supabase\.co/.test(u) ? 'This is a Supabase direct connection (IPv6-only on the free plan). On Render use the Session pooler string from Supabase > Connect instead.' : ''; };
const hasDb = () => !!DB_URL();
class DbDown extends Error { constructor(m) { super(m); this.dbDown = true; } }
const db = () => pool || (pool = new Pool({ connectionString: DB_URL(), max: 3, connectionTimeoutMillis: 8000, idleTimeoutMillis: 20000,
  ssl: /localhost|127\.0\.0\.1|host=|sslmode=disable/.test(DB_URL()) ? false : { rejectUnauthorized: false } }));

const SCHEMA = `
  create table if not exists users(id serial primary key, handle text unique not null, email text, name text not null, pass text not null,
    role text not null check (role in ('eb','adj','usg','sg','member')), legacy text, pv int not null default 0, must_change boolean not null default false,
    active boolean not null default true, fails int not null default 0, locked_until timestamptz, created_at timestamptz not null default now());
  create table if not exists notices(id text primary key, data jsonb not null, draft boolean not null default false, updated_at timestamptz not null default now());
  create table if not exists files(id text primary key, name text, type text, size bigint, chunks int, done boolean not null default false, created_at timestamptz not null default now());
  create table if not exists file_chunks(file_id text references files(id) on delete cascade, idx int, data bytea, primary key(file_id, idx));
  create table if not exists registrations(id serial primary key, sid text unique, data jsonb not null, created_at timestamptz not null default now());
  create table if not exists committees(id serial primary key, ab text not null, name text not null, blurb text default '', meta text default '', topics jsonb default '[]', body text default '', sort int default 0);
  create table if not exists motions(id serial primary key, text text not null, sort int default 0);
  create table if not exists docs(id serial primary key, title text not null, kicker text default '', version text default '', body text default '', published boolean default true, sort int default 0);
  create table if not exists training(id serial primary key, track text not null, title text not null, summary text default '', body text default '', sort int default 0);
  create table if not exists meta(key text primary key, value text);
  create sequence if not exists session_seq;
  create table if not exists session_docs(kind text not null, id text not null, data jsonb, deleted boolean not null default false, v bigint not null default nextval('session_seq'), primary key(kind, id));
  alter table committees add column if not exists slug text;
  alter table committees add column if not exists data jsonb not null default '{}';
  alter table committees add column if not exists hidden boolean not null default false;
  alter table motions add column if not exists infoslide text not null default '';
  alter table motions add column if not exists cat text not null default '';
  alter table motions add column if not exists format text not null default 'BP';
  alter table motions add column if not exists hidden boolean not null default false;
  alter table training add column if not exists staff boolean not null default false;
  alter table files add column if not exists is_public boolean not null default false;
  create table if not exists pages(id serial primary key, slug text unique not null, title text not null, data jsonb not null default '{}',
    published boolean not null default false, sort int not null default 0, updated_at timestamptz not null default now(), updated_by text);
  create table if not exists revisions(id serial primary key, entity text not null, entity_id int, label text, data jsonb, actor text, created_at timestamptz not null default now());
  create index if not exists revisions_entity on revisions(entity, entity_id, id desc);
  alter table users add column if not exists preset boolean not null default false;
  create table if not exists ed_cats (kind text not null, name text not null, sort int not null default 0, primary key(kind,name));
  create table if not exists ed_pubs (id serial primary key, slug text unique not null, title text not null, subtitle text not null default '', author text not null default '', category text not null default '', cover text not null default '', cover_alt text not null default '', body text not null default '', photos jsonb not null default '[]', published boolean not null default false, published_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table if not exists ed_awards (id serial primary key, recipient text not null, title text not null, category text not null default '', format text not null default '', event text not null default '', award_date date, description text not null default '', cert text not null default '', cert_type text not null default '', published boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create table if not exists lib_depts (id serial primary key, slug text unique not null, name text not null, blurb text not null default '', sort int not null default 0);
  create table if not exists lib_cats (id serial primary key, dept_id int not null references lib_depts(id) on delete cascade, name text not null, sort int not null default 0);
  create table if not exists lib_shelves (id serial primary key, cat_id int not null references lib_cats(id) on delete cascade, no int not null, label text not null default '', unique(cat_id,no));
  create table if not exists lib_books (id serial primary key, slug text unique not null, title text not null, author text not null default '', description text not null default '', tags text[] not null default '{}', shelf_id int references lib_shelves(id) on delete set null, cover jsonb not null default '{}', chapters jsonb not null default '[]', refs text not null default '', published boolean not null default false, sort int not null default 0, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  alter table users add column if not exists last_login timestamptz;
  alter table users add column if not exists banned boolean not null default false;
  alter table users add column if not exists reg_id integer;
  alter table users add column if not exists sid_key text;
  create unique index if not exists users_reg_id on users(reg_id) where reg_id is not null;
  create table if not exists applications(id serial primary key, ref text unique not null, role text not null, status text not null default 'new', data jsonb not null,
    notes text not null default '', rating int not null default 0, account text, decided_by text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  create index if not exists applications_status on applications(status, id desc);
  create table if not exists audit(id serial primary key, actor text, action text not null, detail text, created_at timestamptz not null default now());
  create table if not exists allotment_weeks(week date primary key, published boolean not null default false, note text not null default '', published_at timestamptz, updated_by text, updated_at timestamptz not null default now());
  create table if not exists allotments(week date not null, reg_id int not null, house text not null check (house in ('mun','du')), data jsonb not null default '{}',
    updated_by text, updated_at timestamptz not null default now(), primary key(week, reg_id, house));
  create index if not exists allotments_reg on allotments(reg_id);`;

// Committee rows keep every field in "data"; ab / name / slug are mirrored into columns for sorting and uniqueness.
const cleanCommittee = (d, fallbackSlug) => {
  const S = (v, n = 4000) => String(v ?? '').trim().slice(0, n), A = (v, n = 40) => (Array.isArray(v) ? v : String(v || '').split('\n')).map(x => S(x, 1000)).filter(Boolean).slice(0, n);
  const ab = S(d.ab, 24) || 'NEW', tr = {};
  // Card picture: a file uploaded through Admin (/api/files/<id>) or an https link.
  const img = S(d.img, 500), imgOk = /^\/api\/files\/[a-f0-9]{16}$/.test(img) || /^https:\/\/[^\s"'<>]+$/.test(img);
  const imgBack = S(d.imgBack, 500), backOk = /^\/api\/files\/[a-f0-9]{16}$/.test(imgBack) || /^https:\/\/[^\s"'<>]+$/.test(imgBack);
  for (const l of ['fr', 'hi']) { const x = (d.tr || {})[l] || {}; const o = { name: S(x.name, 200), blurb: S(x.blurb, 400), meta: S(x.meta, 200) }; if (o.name || o.blurb || o.meta) tr[l] = o; }
  return { slug: slugify(d.slug) || slugify(fallbackSlug) || slugify(ab) || 'committee', ab, name: S(d.name, 200) || ab, sub: S(d.sub, 200), tag: S(d.tag, 200), lede: S(d.lede, 1500),
    blurb: S(d.blurb, 400), meta: S(d.meta, 200), about: S(d.about, 8000), doesTitle: S(d.doesTitle, 120) || 'What it does', does: A(d.does), runs: S(d.runs, 8000), prep: A(d.prep),
    topics: A(d.topics), facts: (Array.isArray(d.facts) ? d.facts : []).map(f => [S(f && f[0], 80), S(f && f[1], 300)]).filter(f => f[0] || f[1]).slice(0, 20),
    extra: S(d.extra, 50000), img: imgOk ? img : '', imgBack: backOk ? imgBack : '', imgAlt: S(d.imgAlt, 200), tr };
};

const init = () => ready || (ready = (async () => {
  // No database address, or it failed a moment ago: fail fast so public pages can fall back to the bundled content.
  if (!hasDb()) throw new DbDown('No database is connected yet. Add DATABASE_URL in the host settings (or put the URL in lib/database.json).');
  if (Date.now() - failedAt < 15000) throw new DbDown(failMsg || 'The database is not reachable.');
  // One transaction + advisory lock: safe when the Render and Vercel copies (or many serverless instances) start at once against the same database.
  let cl; try { cl = await db().connect(); } catch (e) { throw new DbDown('The database is not reachable: ' + (e.code || e.message)); }
  try {
    await cl.query('begin'); await cl.query('select pg_advisory_xact_lock(7342019)');
    await cl.query(SCHEMA);
    const q = (s, p) => cl.query(s, p);
    const once = async (k, f) => { if ((await q('select 1 from meta where key=$1', [k])).rowCount) return; await f(); await q('insert into meta values($1,$2) on conflict do nothing', [k, '1']); };
    // One session-signing key in the shared database keeps Render and Vercel in sync without another secret to copy.
    await q('insert into meta values($1,$2) on conflict do nothing', ['session-secret', process.env.SESSION_SECRET || crypto.randomBytes(48).toString('base64url')]);
    SECRET = (await q("select value from meta where key='session-secret'")).rows[0].value;
    // Only the two Secretaries-General ship with the code (password hashes only). EB, Adjudicators, USGs and members are created in Admin, through applications, or at registration.
    await once('staff-v3', async () => {
      await q('insert into meta values($1,$2) on conflict do nothing', ['seed-accounts', '1']);
      for (const u of require('./seed-staff.json')) {
        if (u.role === 'sg') await q(`insert into users(handle,email,name,pass,role,legacy,must_change,preset) values($1,$2,$3,$4,'sg',$5,true,true)
          on conflict(handle) do update set pass=excluded.pass, pv=users.pv+1, fails=0, locked_until=null, active=true where users.must_change`, [u.handle, SEC_EMAIL, u.name, u.pass, u.legacy]);
      }
    });
    await once('staff-v4', async () => { await q("delete from users where preset and role<>'sg' and last_login is null and email is null"); });   // removes the old unused 150 preset logins; any that were handed out stay
    await once('members-v1', async () => {
      for (const r of (await q("select conname from pg_constraint where conrelid='users'::regclass and contype='c' and pg_get_constraintdef(oid) like '%role%'")).rows) await q(`alter table users drop constraint "${r.conname}"`);
      await q("alter table users add constraint users_role_check check (role in ('eb','adj','usg','sg','member'))");
    });
    await once('editorial-v1', async () => { await require('./editorial-seed').seed(q); });   // library shelves, starter books and category lists (SGs can change or delete all of it)
    await once('seed-notices', async () => {
      for (const n of require('./seed-notices.json')) await q('insert into notices(id,data,draft) values($1,$2,false) on conflict do nothing', [n.id, n]);
    });
    await once('seed-training', async () => {
      let i = 0; for (const m of require('./seed-training.json'))
        await q('insert into training(track,title,summary,body,sort) values($1,$2,$3,$4,$5)', [m.track, m.title, m.summary, m.body, i++]);
    });
    // v2: older rows added through Admin are converted, then the five built-in committees become editable rows.
    await once('committees-v2', async () => {
      for (const r of (await q(`select * from committees where data = '{}'::jsonb`)).rows) {
        const d = cleanCommittee({ ab: r.ab, name: r.name, blurb: r.blurb, meta: r.meta, tag: r.meta, lede: r.blurb, topics: r.topics, extra: r.body }); d.slug += '-' + r.id;
        await q('update committees set data=$2, slug=$3, sort=sort+100 where id=$1', [r.id, d, d.slug]);
      }
      let i = 0; for (const c of require('./seed-committees.json')) { const d = cleanCommittee(c);
        await q('insert into committees(ab,name,slug,data,sort) values($1,$2,$3,$4,$5)', [d.ab, d.name, d.slug, d, i++]); }
      await q('create unique index if not exists committees_slug on committees(slug)');
    });
    await once('motions-v2', async () => {
      await q('update motions set sort=sort+100');
      let i = 0; for (const m of require('./seed-motions.json')) await q(`insert into motions(text,sort,format) values($1,$2,'BP')`, [m, i++]);
    });
    await once('pages-v2', async () => { for (const p of require('./seed-pages.json'))
      await q('insert into pages(slug,title,data,published,sort) values($1,$2,$3,$4,$5) on conflict(slug) do nothing', [p.slug,p.title,p.data,p.published,p.sort]); });
    await once('settings-v2', async () => { await q('insert into meta values($1,$2) on conflict do nothing', ['settings', JSON.stringify(DEFAULT_SETTINGS)]); });
    await once('settings-v3-red-nav-visibility', async () => {
      const r = (await q("select value from meta where key='settings'")).rows[0]; let old = {};
      try { old = JSON.parse(r && r.value || '{}') || {}; } catch {}
      const next = { ...DEFAULT_SETTINGS, ...old, nav: withRequiredNav(old.nav || DEFAULT_NAV), accent: TOPBAR_ACCENT,
        hiddenPages: (Array.isArray(old.hiddenPages) ? old.hiddenPages : []).filter(x => HIDEABLE_PAGES.includes(x)) };
      await q("update meta set value=$1 where key='settings'", [JSON.stringify(next)]);
    });
    await once('nav-allotments-v1', async () => {
      const r = (await q("select value from meta where key='settings'")).rows[0]; if (!r) return; let cur = {}; try { cur = JSON.parse(r.value || '{}') || {}; } catch {}
      const nav = Array.isArray(cur.nav) ? cur.nav.slice() : null; if (!nav || nav.some(x => x && String(x.href || '').split('#')[0].replace(/\/+$/, '') === '/allotments')) return;
      const at = nav.findIndex(x => x && String(x.href || '').split('#')[0].replace(/\/+$/, '') === '/sessions');
      nav.splice(at >= 0 ? at + 1 : nav.length, 0, { label: 'Allotments', href: '/allotments/', i18n: 'nav.allotments' });
      await q("update meta set value=$1 where key='settings'", [JSON.stringify({ ...cur, nav })]);
    });
    await cl.query('commit');
  } catch (e) { await cl.query('rollback').catch(() => {}); throw e; } finally { cl.release(); }
})().catch(e => { ready = null; if (hasDb()) { failedAt = Date.now(); failMsg = e.dbDown ? e.message : 'The database could not be prepared: ' + (e.code || e.message); } if (!e.dbDown) console.error(e); const x = new DbDown(failMsg || e.message); throw x; }));

// ---- site settings (top bar, banner, countdown ...) kept as one JSON value
const getSettings = async () => { await init(); const r = (await db().query("select value from meta where key='settings'")).rows[0];
  let v = {}; try { v = JSON.parse(r ? r.value : '{}') || {}; } catch {} return { ...DEFAULT_SETTINGS, ...v, nav: withRequiredNav(v.nav || DEFAULT_NAV), accent: TOPBAR_ACCENT,
    hiddenPages: (Array.isArray(v.hiddenPages) ? v.hiddenPages : []).filter(x => HIDEABLE_PAGES.includes(x)), paths: checkPaths(v.paths).value, ov: cleanOverrides(v.ov), banner: { ...DEFAULT_SETTINGS.banner, ...(v.banner || {}) }, countdown: { ...DEFAULT_SETTINGS.countdown, ...(v.countdown || {}) },
    applications: { ...DEFAULT_SETTINGS.applications, ...(v.applications || {}), open: { ...DEFAULT_SETTINGS.applications.open, ...((v.applications || {}).open || {}) } } }; };
const safeHref = h => { h = String(h || '').trim(); return /^(https?:\/\/|\/(?!\/)|#|mailto:|tel:)/i.test(h) ? h.slice(0, 500) : ''; };
// ---- built-in page paths. An SG can move /notices/ to /updates/ and so on; the page keeps working and the old address redirects.
const BUILTIN_PATHS = ['training', 'notices', 'sessions', 'allotments', 'apply', 'committees', 'placards', 'registrations', 'applications', 'ai', 'admin'];
const ALIAS_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Returns { value, error }: value keeps only valid, unique aliases; error explains the first problem.
const checkPaths = paths => {
  const value = {}, used = new Set(); let error = '';
  for (const [name, raw] of Object.entries(paths && typeof paths === 'object' ? paths : {})) {
    if (!BUILTIN_PATHS.includes(name)) continue;
    const a = String(raw ?? '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
    if (!a || a === name) continue;
    if (!ALIAS_RE.test(a)) { error = error || `"${a}" is not a valid path. Use one word of lowercase letters, numbers and dashes.`; continue; }
    if (RESERVED.includes(a) && a !== name) { error = error || `"${a}" is already used by the site. Pick another path.`; continue; }
    if (used.has(a)) { error = error || `Two pages cannot share the path "${a}".`; continue; }
    used.add(a); value[name] = a;
  }
  return { value, error };
};
// Map a site path like /notices/ or /committees/unsc/ through the aliases. Only the first segment changes.
const aliasHref = (href, paths) => {
  const h = String(href || ''), m = /^\/([a-z0-9-]+)(\/[^?#]*)?([?#].*)?$/.exec(h);
  if (!m || !paths || !paths[m[1]]) return h;
  return '/' + paths[m[1]] + (m[2] || '') + (m[3] || '');
};
const pathFor = (settings, name) => '/' + (((settings || {}).paths || {})[name] || name) + '/';

// ---- element overrides: wording, links and images changed in Edit mode on any page. Matched by the original value, so they survive re-rendering.
const OV_ATTRS = ['href', 'src', 'alt', 'placeholder', 'title', 'aria-label', 'go'];
const ovPage = p => { p = String(p ?? '*').trim(); if (p === '*') return '*'; if (!p.startsWith('/') || p.startsWith('//') || p.length > 200 || /[\s?#]/.test(p)) return null; return p.replace(/\/+$/, '') || '/'; };
const ovKey = r => [r.p, r.t, r.a || '', r.f, r.n ?? ''].join('\u0001');
const cleanRule = r => {
  if (!r || typeof r !== 'object') return null;
  const t = r.t === 'attr' ? 'attr' : r.t === 'text' ? 'text' : null, p = ovPage(r.p); if (!t || !p) return null;
  const f = String(r.f ?? '').trim().slice(0, 2000), a = t === 'attr' ? String(r.a || '') : ''; if (!f) return null;
  if (t === 'attr' && !OV_ATTRS.includes(a)) return null;
  let v = String(r.v ?? '').slice(0, 2000);
  if (t === 'text') v = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  else if (a === 'href' || a === 'go') { v = safeHref(v); if (!v) return null; }
  else if (a === 'src') { v = String(r.v ?? '').trim(); if (!/^(https:\/\/[^\s"'<>]+|\/api\/files\/[a-f0-9]{16}|\/assets\/[A-Za-z0-9._\/-]+)$/.test(v)) return null; }
  else v = v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
  const n = Number.isInteger(r.n) && r.n >= 0 && r.n < 1000 ? r.n : undefined;
  return { p, t, ...(a ? { a } : {}), f, v, ...(n !== undefined ? { n } : {}) };
};
const cleanOverrides = list => { const map = new Map(); for (const r of Array.isArray(list) ? list : []) { const c = cleanRule(r); if (c) map.set(ovKey(c), c); } return [...map.values()].slice(-800); };
// Wording the Secretariat changed in Edit mode: { 'en-GB': { 'hero.title': 'text' } }
const cleanText = v => { const out = {}; let n = 0; for (const lg of ['en-GB', 'en-US', 'fr', 'hi']) { const src = v && typeof v === 'object' ? v[lg] : null; if (!src || typeof src !== 'object') continue; out[lg] = {};
  for (const [k, val] of Object.entries(src)) { if (n >= 800) break; if (!/^[A-Za-z0-9._-]{1,60}$/.test(k) || typeof val !== 'string') continue; out[lg][k] = val.slice(0, 2000); n++; } } return out; };
const cleanSettings = (b, cur) => { const S = (v, n) => String(v ?? '').trim().slice(0, n);
  const nav = withRequiredNav((Array.isArray(b.nav) ? b.nav : cur.nav).map(x => ({ label: S(x && x.label, 40), href: safeHref(x && x.href), ...(x && x.i18n && /^nav\.[a-z]+$/.test(x.i18n) ? { i18n: x.i18n } : {}), ...(x && x.hidden ? { hidden: true } : {}) }))
    .filter(x => x.label && x.href).slice(0, 20));
  const hiddenPages = (Array.isArray(b.hiddenPages) ? b.hiddenPages : cur.hiddenPages || []).filter(x => HIDEABLE_PAGES.includes(x));
  const bn = { ...cur.banner, ...(b.banner || {}) }, cd = { ...cur.countdown, ...(b.countdown || {}) };
  return { nav, banner: { on: !!bn.on, text: S(bn.text, 300), link: safeHref(bn.link), linkLabel: S(bn.linkLabel, 40), tone: ['gold', 'crimson', 'green', 'plain'].includes(bn.tone) ? bn.tone : 'gold', until: S(bn.until, 30) },
    countdown: { on: !!cd.on, label: S(cd.label, 120), date: S(cd.date, 30) }, motionBank: b.motionBank === undefined ? cur.motionBank : !!b.motionBank,
    siteUrl: /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(S(b.siteUrl ?? cur.siteUrl, 200).replace(/\/+$/, '')) ? S(b.siteUrl ?? cur.siteUrl, 200).replace(/\/+$/, '') : '',
    accent: TOPBAR_ACCENT, hiddenPages, registerLabel: S(b.registerLabel ?? cur.registerLabel, 30) || 'Register', registerHref: safeHref(b.registerHref ?? cur.registerHref) || '/#register', applications: cur.applications, text: cleanText(b.text !== undefined ? b.text : cur.text),
    paths: checkPaths(b.paths !== undefined ? b.paths : cur.paths).value, ov: cleanOverrides(b.ov !== undefined ? b.ov : cur.ov) };
};
const saveSettings = async v => { await db().query("insert into meta values('settings',$1) on conflict(key) do update set value=$1", [JSON.stringify(v)]); return v; };
// Read-modify-write under a row lock, so two Secretaries editing at once never overwrite each other's change.
const updateSettings = async fn => { await init(); const cl = await db().connect(); try { await cl.query('begin');
  const r = (await cl.query("select value from meta where key='settings' for update")).rows[0]; let cur = {}; try { cur = JSON.parse(r ? r.value : '{}') || {}; } catch {}
  cur = { ...DEFAULT_SETTINGS, ...cur, paths: checkPaths(cur.paths).value, ov: cleanOverrides(cur.ov) };
  const next = await fn(cur); await cl.query("insert into meta values('settings',$1) on conflict(key) do update set value=$1", [JSON.stringify(next)]); await cl.query('commit'); return next;
} catch (e) { await cl.query('rollback').catch(() => {}); throw e; } finally { cl.release(); } };
const APPLY_ROLES = ['usg', 'eb', 'adj'];
const applyState = s => { const a = s.applications || DEFAULT_SETTINGS.applications, live = !a.closes || !Date.parse(a.closes) || (Date.parse(a.closes) + 86400000) > Date.now();
  return { roles: APPLY_ROLES.filter(r => live && a.open[r]), closes: a.closes || '', intro: a.intro || '' }; };
const publicSettings = (s, includeHidden = false) => { const live = !s.banner.until || new Date(s.banner.until) > new Date(), hiddenPages = includeHidden ? [] : (s.hiddenPages || []).filter(x => HIDEABLE_PAGES.includes(x));
  const sectionFor = { about: 'about', houses: 'houses', 'committee-list': 'committees', docs: 'documents', secretariat: 'secretariat', faq: 'faq', register: 'register' };
  const paths = s.paths || {}, nav = withRequiredNav(s.nav).map(x => ({ ...x, href: aliasHref(x.href, paths) })).filter(x => {
    if (includeHidden) return true;
    if (x.hidden) return false;
    const [path, hash] = String(x.href || '').split('#'), seg = path.replace(/^\/+|\/+$/g, ''), slug = Object.keys(paths).find(k => paths[k] === seg) || seg;
    if (slug && hiddenPages.includes(slug)) return false;
    if (hash && sectionFor[hash] && hiddenPages.includes(sectionFor[hash])) return false;
    return true;
  });
  return { nav, banner: s.banner.on && live && s.banner.text ? s.banner : null, countdown: s.countdown.on && s.countdown.date ? s.countdown : null,
    motionBank: s.motionBank, siteUrl: s.siteUrl, accent: TOPBAR_ACCENT, hiddenPages, registerLabel: s.registerLabel, registerHref: aliasHref(s.registerHref, paths), applications: applyState(s), text: s.text || {}, paths, ov: s.ov || [] }; };

// ---- edit history: every save keeps the previous version (25 per item) so an SG can restore it
const remember = async (entity, id, label, data, by) => { const D = db();
  await D.query('insert into revisions(entity,entity_id,label,data,actor) values($1,$2,$3,$4,$5)', [entity, id, String(label || '').slice(0, 200), data, by]);
  await D.query('insert into audit(actor,action,detail) values($1,$2,$3)', [String(by || '').slice(0,80), 'edit-' + String(entity).slice(0,70), String(label || '').slice(0,300)]).catch(()=>{});
  await D.query('delete from revisions where entity=$1 and entity_id is not distinct from $2 and id not in (select id from revisions where entity=$1 and entity_id is not distinct from $2 order by id desc limit 25)', [entity, id]); };

// ---- passwords: salted scrypt (N=32768, r=8, p=1). Only the hash is ever stored.
const scrypt = (pw, salt, N, r, p) => new Promise((ok, no) => crypto.scrypt(pw, salt, 64, { N, r, p, maxmem: 128 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k)));
const hashPw = async pw => { const salt = crypto.randomBytes(16); return `scrypt$32768$8$1$${salt.toString('hex')}$${(await scrypt(pw, salt, 32768, 8, 1)).toString('hex')}`; };
const DUMMY = 'scrypt$32768$8$1$' + '00'.repeat(16) + '$' + '00'.repeat(64);
const checkPw = async (pw, stored) => { const [, N, r, p, salt, key] = String(stored).split('$');
  const k = await scrypt(pw, Buffer.from(salt, 'hex'), +N, +r, +p), want = Buffer.from(key, 'hex'); return k.length === want.length && crypto.timingSafeEqual(k, want); };

// ---- signed session cookie (HMAC-SHA256); payload carries a password version so a reset logs everyone out
const hmac = d => crypto.createHmac('sha256', SECRET).update(d).digest('base64url');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const sign = p => { const d = Buffer.from(JSON.stringify(p)).toString('base64url'); return d + '.' + hmac(d); };
const verify = t => { const [d, s] = String(t || '').split('.'); if (!SECRET || !d || !s || !same(s, hmac(d))) return null; try { const p = JSON.parse(Buffer.from(d, 'base64url')); return p.exp > Date.now() ? p : null; } catch { return null; } };
const jar = req => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean).map(c => { const i = c.indexOf('='); return [c.slice(0, i), c.slice(i + 1)]; }));
const setCookie = (res, v, age) => res.setHeader('Set-Cookie', `od_session=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}` + (process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : ''));
const startSession = (res, u) => setCookie(res, sign({ id: u.id, pv: u.pv, exp: Date.now() + 30 * 864e5 }), 2592000);

const userOf = async req => { if (!jar(req).od_session) return null; try { await init(); } catch { return null; } const s = verify(jar(req).od_session); if (!s) return null;
  const { rows: [u] } = await db().query('select * from users where id=$1 and active and not banned', [s.id]); return u && u.pv === s.pv ? u : null; };
const guard = async (req, res, roles) => { try { await init(); } catch (e) { res.status(503).json({ error: e.message, dbDown: true }); return null; } const u = await userOf(req);
  if (!u) { res.status(401).json({ error: 'Sign in required.' }); return null; }
  if (roles && !roles.includes(u.role)) { res.status(403).json({ error: 'Your role cannot do that.' }); return null; } return u; };

// ---- restricted visitors: banned accounts (always) and visitors who failed reCAPTCHA (a signed 1-year cookie; every page then sends them back).
const banCache = new Map();   // session cookie -> { handle|null, t }, so page requests do not hit the database every time
const bannedUser = async req => { const t = jar(req).od_session; if (!t) return null; const hit = banCache.get(t); if (hit && Date.now() - hit.t < 20e3) return hit.handle;
  let handle = null; try { await init(); const s = verify(t); if (s) { const { rows: [u] } = await db().query('select handle,banned from users where id=$1', [s.id]); if (u && u.banned) handle = u.handle; } } catch { return null; }
  banCache.set(t, { handle, t: Date.now() }); if (banCache.size > 2000) banCache.clear(); return handle; };
const botFlag = req => { const p = verify(jar(req).od_restricted); return !!(p && p.r === 'bot'); };
const markBot = res => res.setHeader('Set-Cookie', `od_restricted=${sign({ r: 'bot', exp: Date.now() + 365 * 864e5 })}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000` + (process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : ''));

// ---- handles and member accounts
const HANDLE_RE = /^[a-z0-9][a-z0-9-]{2,30}$/;
const memberHandle = n => 'dia-' + String(n).padStart(6, '0');
// '' when fine, otherwise the message to show. `own` is a handle the person is entitled to even if it looks reserved.
const handleCheck = (h, own = '') => !HANDLE_RE.test(h) ? 'Handle: 3-31 characters, lowercase letters, numbers and dashes.'
  : (/^dia-\d+$/.test(h) && h !== own) ? 'Handles that look like member IDs are reserved.' : /^(admin|root|support|system|secretariat|diadem|restricted)$/.test(h) ? 'That handle is reserved.' : '';
const memberAccount = async (cl, regId, name, email) => {
  const password = newPassword(), hash = await hashPw(password); let handle = memberHandle(regId);
  for (let i = 0; i < 4; i++) {
    const r = await cl.query("insert into users(handle,email,name,pass,role,must_change,reg_id) values($1,$2,$3,$4,'member',true,$5) on conflict do nothing returning id", [handle, email || null, name, hash, regId]);
    if (r.rowCount) return { handle, password };
    if ((await cl.query('select 1 from users where reg_id=$1', [regId])).rowCount) return null;     // already has one
    handle = memberHandle(regId) + '-' + crypto.randomBytes(2).toString('hex');
  }
  return null; };
// Visitors who passed the once-per-visit reCAPTCHA check carry a signed 12-hour cookie; the forms and sign-in require it.
const humanFlag = req => { const p = verify(jar(req).od_human); return !!(p && p.r === 'human'); };
const markHuman = res => res.setHeader('Set-Cookie', `od_human=${sign({ r: 'human', exp: Date.now() + 12 * 3600e3 })}; Path=/; HttpOnly; SameSite=Lax` + (process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : ''));
const pub = u => u && { id: u.id, name: u.name, handle: '@' + u.handle, email: u.email, role: u.role, title: TITLES[u.role], wing: WING[u.role] || '', memberId: u.reg_id ? 'DIA-' + String(u.reg_id).padStart(6, '0') : '', who: u.legacy || u.handle, controls: Object.keys(SESSION_CTRL).filter(h => canControl(u.role, h)),
  access: Object.keys(ACCESS).filter(k => ACCESS[k].includes(u.role)), mustChange: u.must_change };

const rawBody = (req, max) => new Promise((ok, no) => { const cs = []; let n = 0;
  req.on('data', c => { n += c.length; if (n > max) { no(new Error('too large')); req.destroy(); } else cs.push(c); }); req.on('end', () => ok(Buffer.concat(cs))); req.on('error', no); });
const bodyOf = async req => { let b = req.body;
  if (b && typeof b === 'object' && !Buffer.isBuffer(b)) return b;
  if (typeof b === 'string' || Buffer.isBuffer(b)) { try { return JSON.parse(String(b)); } catch { return {}; } }
  try { return JSON.parse((await rawBody(req, 2e6)).toString() || '{}'); } catch { return {}; } };
// ---- public content: live from the database, or the bundled starter content when the database is unavailable
const SEEDED = { committees: () => require('./seed-committees.json').map((c, i) => ({ ...cleanCommittee(c), id: i + 1, sort: i })),
  motions: () => require('./seed-motions.json').map((m, i) => ({ id: i + 1, text: m, infoslide: '', cat: '', format: 'BP', sort: i })),
  training: () => require('./seed-training.json').map((m, i) => ({ id: i + 1, track: m.track, title: m.title, summary: m.summary, body: m.body, sort: i })),
  docs: () => [], pages: () => require('./seed-pages.json').filter(p => p.published).map((p, i) => ({ id: i + 1, ...p })) };
const LIVE = { committees: 'select id,slug,ab,name,data,sort from committees where not hidden order by sort,id',
  motions: 'select id,text,infoslide,cat,format,sort from motions where not hidden order by sort,id',
  docs: 'select id,title,kicker,version,body,sort from docs where published order by sort,id',
  training: 'select id,track,title,summary,body,sort from training where not staff order by sort,id',
  pages: 'select id,slug,title,data,published,sort from pages where published order by sort,id' };
const content = async kind => { if (!LIVE[kind]) return null;
  try { await init(); const rows = (await db().query(LIVE[kind])).rows;
    return kind === 'committees' ? rows.map(r => ({ ...r.data, id: r.id, slug: r.slug || r.data.slug, ab: r.ab, name: r.name, sort: r.sort })) : rows; }
  catch (e) { if (!e.dbDown) console.error(e); return SEEDED[kind](); } };
const settingsOrDefault = async () => { try { return await getSettings(); } catch { return JSON.parse(JSON.stringify(DEFAULT_SETTINGS)); } };
const audit = (actor, action, detail) => db().query('insert into audit(actor,action,detail) values($1,$2,$3)', [String(actor || '').slice(0, 80), String(action).slice(0, 80), String(detail || '').slice(0, 400)])
  .then(() => Math.random() < .02 ? db().query('delete from audit where id < (select max(id) - 3000 from audit)') : null).catch(() => {});
// Visitor IP for rate limits. Behind Render's proxy Express has already worked out the real client address (req.ip, trust proxy = 1); the client-supplied
// start of X-Forwarded-For must not be trusted, or anyone could dodge the limits by sending a fake header. Vercel overwrites the header itself, so its first entry is safe.
const ipOf = req => String(req.ip || String(req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'unknown').trim().replace(/^::ffff:/, '');
const newPassword = () => { const A = 'abcdefghjkmnpqrstuvwxyz23456789'; return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join('')).join('-'); };
const MIN_PW = 12;
const hits = new Map();   // best-effort per-instance rate limiter
const limited = (key, max, ms) => { const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < ms); a.push(now); hits.set(key, a); return a.length > max; };
setInterval(() => { const cut = Date.now() - 2 * 3600e3; for (const [k, a] of hits) if (!a.length || a[a.length - 1] < cut) hits.delete(k); }, 10 * 60e3).unref();   // longest window is 1 h
const sid = handle => hmac('sess:' + String(handle).toLowerCase()).slice(0, 12);
module.exports = { memberHandle, memberAccount, handleCheck, humanFlag, markHuman, STAFF, bannedUser, botFlag, markBot, dbHint, dbSource: () => (DB_SRC() || {}).name || '', BUILTIN_PATHS, checkPaths, aliasHref, pathFor, cleanOverrides, cleanRule, ovKey, ovPage, updateSettings, SESSION_CTRL, canControl, sid, hasDb, content, settingsOrDefault, audit, ipOf, newPassword, MIN_PW, APPLY_ROLES, applyState, ROLES, TITLES, ACCESS, PUBLIC_PAGES, RESERVED, WRITERS, SEC_EMAIL, DEFAULT_SETTINGS, TOPBAR_ACCENT, HIDEABLE_PAGES, withRequiredNav, slugOk, slugify, pageSlug, safeHref, cleanCommittee, getSettings, cleanSettings, saveSettings, publicSettings, remember, db, init, hashPw, checkPw, DUMMY, startSession, setCookie, userOf, guard, pub, rawBody, bodyOf, limited, same };
