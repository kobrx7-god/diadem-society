// Open training and published custom pages; every other private staff page still uses its role gate.
const fs = require('fs'), path = require('path'), C = require('../lib/core'), B = require('../public/assets/blocks');
const CP = require('../lib/committees-page');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const unavailable = res => res.status(404).type('html').send('<!doctype html><html lang="en"><head><link rel="stylesheet" href="/assets/cursors.css"><script defer src="/assets/cursors.js"></script><link rel="icon" type="image/png" sizes="64x64" href="/assets/favicon.png"><link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page unavailable · DIADEM</title><body style="font:16px system-ui;max-width:42rem;margin:12vh auto;padding:24px;color:#271a1d"><h1>This page is not available right now</h1><p>The page may have been hidden by the Secretariat. Please return to the DIADEM Society homepage.</p><p><a href="/">Go to the homepage</a></p></body></html>');
const hiddenForVisitor = async (name, req) => { const settings = await C.settingsOrDefault(); if (!(settings.hiddenPages || []).includes(name)) return false; const u = await C.userOf(req).catch(() => null); return !u || u.role !== 'sg'; };
// Committees for the /committees/ pages. SGs also get hidden ones (flagged) so they can preview before publishing.
const loadCommittees = async isSG => {
  if (isSG) {
    try { await C.init(); const { rows } = await C.db().query('select id,slug,ab,name,data,hidden,sort from committees order by sort,id');
      return rows.map(r => ({ ...r.data, id: r.id, slug: r.slug || r.data.slug, ab: r.ab, name: r.name, sort: r.sort, hidden: r.hidden })); }
    catch (e) { if (!e.dbDown) console.error(e); }
  }
  return (await C.content('committees')) || [];
};
const pageHtml = (p, settings, committees, motions, req, isSG) => {
  const data = p.data && typeof p.data === 'object' ? p.data : {}, title = String(p.title || 'DIADEM Society').slice(0,120), description = String(data.description || '').slice(0,300);
  const local = '/' + p.slug.split('/').map(encodeURIComponent).join('/') + '/';
  const canonical = settings.siteUrl ? esc(settings.siteUrl + local) : '';
  const draft = !p.published;
  return `<!doctype html><html lang="en" data-od="inline"><head><link rel="stylesheet" href="/assets/cursors.css"><script defer src="/assets/cursors.js"></script><link rel="icon" type="image/png" sizes="64x64" href="/assets/favicon.png"><link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <title>${esc(title)} · DIADEM Society</title>${description ? `<meta name="description" content="${esc(description)}">` : ''}<meta name="theme-color" content="#0e0608"><meta name="color-scheme" content="dark">${draft ? '<meta name="robots" content="noindex,nofollow">' : ''}${canonical ? `<link rel="canonical" href="${canonical}">` : ''}
    <link rel="stylesheet" href="/assets/fonts.css"><link rel="stylesheet" href="/assets/site.css"><style>:root{--nav-on:${esc(settings.accent || '#a81d2c')}}@font-face{font-display:swap}</style>
    <script src="/assets/onediadem.js"></script><script defer src="/assets/blocks.js"></script></head><body class="dp-body">
    ${B.navHtml(settings,local)}${draft ? '<div class="dp-draft" role="status">Preview only · this page is not published</div>' : ''}
    <main class="dp ${draft?'dp-draft-on':''}" id="main"${isSG && p.id ? ` data-oe-page="${p.id}" data-oe-slug="${B.esc(p.slug)}" data-oe-add="block"` : ''}>${B.render(data.blocks,{committees,motions})}</main>${B.footHtml()}
    <script>document.addEventListener('DOMContentLoaded',()=>{if(window.DIADEM_BLOCKS)window.DIADEM_BLOCKS.hydrate(document)});</script></body></html>`;
};
const setQuery = (req, add) => Object.defineProperty(req, 'query', { value: { ...(req.query || {}), ...add }, configurable: true, writable: true });
module.exports = async (req, res) => {
  let name = String((req.query || {}).name || '');
  // Built-in pages can be moved to another path (Edit mode > Paths). The new path arrives here as a custom path and is handed to the real page; the old path redirects.
  if (name === 'custom' || C.BUILTIN_PATHS.includes(name)) {
    const paths = ((await C.settingsOrDefault()).paths) || {};
    if (name === 'custom') {
      const parts = String((req.query || {}).slug || '').replace(/^\/+|\/+$/g, '').split('/').filter(Boolean), hit = parts.length ? Object.keys(paths).find(k => paths[k] === parts[0]) : null;
      if (hit) { name = hit; setQuery(req, { name: hit, slug: parts.slice(1).join('/') }); }
    } else if (paths[name]) {
      const rest = String((req.query || {}).slug || '').replace(/^\/+|\/+$/g, '');
      res.statusCode = 302; res.setHeader('Location', '/' + paths[name] + '/' + (rest ? rest + '/' : '')); res.setHeader('Cache-Control', 'no-store'); return res.end();
    }
  }
  if (name === 'custom') {
    const slug = String((req.query || {}).slug || '').replace(/^\/+|\/+$/g,'').split('/').filter(Boolean).join('/');
    if (!C.slugOk(slug)) return res.status(404).end('Not found');
    let p, settings, committees, motions; const viewer = await C.userOf(req).catch(() => null), isSG = !!viewer && viewer.role === 'sg';
    try {
      await C.init();
      const { rows:[found] } = await C.db().query('select id,slug,title,data,published,sort from pages where slug=$1',[slug]);
      p = found;
      if (!p || (!p.published && !isSG)) return unavailable(res);
      [settings, committees, motions] = await Promise.all([
        C.getSettings(), C.db().query('select slug,ab,name,data,sort from committees where not hidden order by sort,id'), C.db().query('select id,text,infoslide,cat,format,sort from motions where not hidden order by sort,id')
      ]);
      committees = committees.rows.map(r=>({...r.data,slug:r.slug,ab:r.ab,name:r.name,sort:r.sort})); motions = motions.rows;
    } catch(e) {
      if (!e.dbDown) console.error(e);
      p = (await C.content('pages')).find(x => x.slug === slug);
      if (!p) return res.status(404).type('text').send('Page not found');
      settings = await C.settingsOrDefault(); committees = await C.content('committees'); motions = await C.content('motions');
    }
    settings = { ...settings, ...C.publicSettings(settings, isSG) };
    res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.end(pageHtml(p,settings,committees,motions,req,isSG));
    return;
  }
  if (name === 'committees') {
    if (await hiddenForVisitor('committees', req)) return unavailable(res);
    const viewer = await C.userOf(req).catch(() => null), isSG = !!viewer && viewer.role === 'sg';
    const slug = String((req.query || {}).slug || '').replace(/^\/+|\/+$/g, '').toLowerCase();
    let settings = await C.settingsOrDefault(); settings = { ...settings, ...C.publicSettings(settings, isSG) };
    const committees = await loadCommittees(isSG);
    res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!slug) return res.end(CP.listPage({ committees, settings, isSG }));
    const c = CP.SLUG.test(slug) ? committees.find(x => x.slug === slug) : null;
    if (!c) { res.statusCode = 404; return res.end(CP.notFound(settings)); }
    return res.end(CP.detailPage({ c, all: committees, settings, isSG }));
  }
  if (name === 'training') {
    if (await hiddenForVisitor('training', req)) return unavailable(res);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Content-Type','text/html; charset=utf-8'); return res.end(fs.readFileSync(path.join(__dirname,'..','private','training.html')));
  }
  if (name === 'notices') {
    if (await hiddenForVisitor('notices', req)) return unavailable(res);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Content-Type','text/html; charset=utf-8'); return res.end(fs.readFileSync(path.join(__dirname,'..','private','notices-public.html')));
  }
  if (name === 'sessions') {
    // Open to everyone: the Committee / Debate Display. The controls inside the page unlock only for SG, EB (MUN) and Adjudicators (BP), and the API enforces that too.
    if (await hiddenForVisitor('sessions', req)) return unavailable(res);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Content-Type','text/html; charset=utf-8'); return res.end(fs.readFileSync(path.join(__dirname,'..','private','sessions.html')));
  }
  if (name === 'allotments') {
    // Open to everyone: a member types their ID to see their weekly allotment. SGs also get the week manager inside the page.
    if (await hiddenForVisitor('allotments', req)) return unavailable(res);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Content-Type','text/html; charset=utf-8'); return res.end(fs.readFileSync(path.join(__dirname,'..','private','allotments.html')));
  }
  if (name === 'apply') {
    if (await hiddenForVisitor('apply', req)) return unavailable(res);
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Frame-Options','SAMEORIGIN');
    res.setHeader('Content-Type','text/html; charset=utf-8'); return res.end(fs.readFileSync(path.join(__dirname,'..','private','apply-public.html')));
  }
  if (name === 'restricted') {
    // Banned accounts and bots are always here. Secretaries-General may open it to preview (?r=bot or ?r=banned). Everyone else is bounced back to the site.
    try { await C.init(); } catch {}
    const handle = await C.bannedUser(req).catch(() => null), viewer = handle ? null : await C.userOf(req).catch(() => null);
    let reason = handle ? 'banned' : C.botFlag(req) ? 'bot' : null, preview = false;
    if (!reason && viewer && viewer.role === 'sg') { reason = (req.query || {}).r === 'bot' ? 'bot' : 'banned'; preview = true; }
    if (!reason) { res.statusCode = 302; res.setHeader('Location', '/'); res.setHeader('Cache-Control', 'no-store'); return res.end(); }
    const mail = `mailto:${C.SEC_EMAIL}?subject=${encodeURIComponent('Appeal: ' + (reason === 'banned' ? 'account restriction' : 'blocked as a bot'))}&body=${encodeURIComponent(`Hello Secretariat,\n\nI would like to appeal the restriction on my ${reason === 'banned' ? 'account' + (handle ? ' (@' + handle + ')' : '') : 'access to the DIADEM Society site'}.\n\nMy full name:\nMy grade and section:\nWhat happened, in my words:\n\nThank you.`)}`;
    const T = reason === 'banned' ? ['Your account has been restricted', 'An administrator has restricted this account, so the DIADEM Society site is closed to it. If you think this is a mistake, you can appeal to the Secretariat.']
      : ['We could not confirm you are human', 'Our security check marked this visit as automated, so the site is closed to it. If you are a real person, you can appeal to the Secretariat and we will look at it.'];
    res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    return res.end(fs.readFileSync(path.join(__dirname, '..', 'private', 'restricted.html'), 'utf8').replace('{{TITLE}}', esc(T[0])).replace('{{BODY}}', esc(T[1])).replace('{{MAIL}}', esc(mail))
      .replace('{{CODE}}', reason === 'banned' ? 'ACCOUNT RESTRICTED' : 'ACCESS RESTRICTED').replace('{{PREVIEW}}', preview ? '<p class="pv">Secretariat preview: only you can see this. Add <code>?r=bot</code> to preview the bot version.</p>' : ''));
  }
  if (!C.ACCESS[name]) return res.status(404).end('Not found');
  const u = await C.userOf(req).catch(() => null);
  if (!u || !C.ACCESS[name].includes(u.role)) { res.statusCode = 302; res.setHeader('Location', '/'); return res.end(); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'private, no-store');
  res.end(fs.readFileSync(path.join(__dirname, '..', 'private', name + '.html')));
};

module.exports.pageHtml = pageHtml; // used by tests
