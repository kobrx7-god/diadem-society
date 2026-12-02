// Public reads: committees, motions, documents, training, settings, search, sitemap, robots and health.
// Everything here keeps working from the bundled starter content when the database is unavailable.
const C = require('../lib/core');
const xml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const origin = (req, s) => s.siteUrl || `${String(req.headers['x-forwarded-proto'] || 'https').split(',')[0]}://${req.headers['x-forwarded-host'] || req.headers.host || 'localhost'}`;
const plain = s => String(s ?? '').replace(/[#*_`>\[\]()]/g, ' ').replace(/\s+/g, ' ').trim();
const blockText = b => Object.values(b || {}).map(v => typeof v === 'string' ? v : Array.isArray(v) ? v.map(x => typeof x === 'string' ? x : Object.values(x || {}).filter(y => typeof y === 'string').join(' ')).join(' ') : '').join(' ');
const searchIndex = async (settings = {}) => {
  const [pages, committees, motions, training, docs] = await Promise.all(['pages', 'committees', 'motions', 'training', 'docs'].map(C.content));
  const hidden = new Set(settings.hiddenPages || []), out = [
    ...pages.map(p => ({ k: 'Page', t: p.title, u: '/' + p.slug + '/', x: plain(((p.data || {}).description || '') + ' ' + ((p.data || {}).blocks || []).map(blockText).join(' ')).slice(0, 1500) })),
    ...(hidden.has('committees') ? [] : committees.map(c => ({ k: 'Committee', t: `${c.ab} · ${c.name}`, u: C.pathFor(settings, 'committees') + c.slug + '/', x: plain([c.blurb, c.lede, c.tag, (c.topics || []).join(' ')].join(' ')).slice(0, 1200) }))),
    ...(hidden.has('training') ? [] : training.map(m => ({ k: 'Training', t: m.title, u: C.pathFor(settings, 'training') + '#m' + m.id, x: plain(m.track + ' ' + m.summary + ' ' + m.body).slice(0, 1500) }))),
    ...(hidden.has('documents') ? [] : docs.map(d => ({ k: 'Document', t: d.title, u: '/#docs', x: plain(d.kicker + ' ' + d.body).slice(0, 1200) }))),
  ];
  const P = n => C.pathFor(settings, n);
  if (!hidden.has('committees')) out.push({ k: 'Page', t: 'Committees', u: P('committees'), x: 'committees unsc unicef ccc unhrc unga mun simulate agenda' });
  if (!hidden.has('apply')) out.push({ k: 'Page', t: 'Apply to the team (USG, Executive Board, Adjudicator)', u: P('apply'), x: 'application apply recruitment under-secretary-general chair adjudicator judge status' });
  if (!hidden.has('sessions')) out.push({ k: 'Page', t: 'Sessions', u: P('sessions'), x: 'committee display debate display live session timer speakers list round results' });
  if (!hidden.has('training')) out.push({ k: 'Page', t: 'Training', u: P('training'), x: 'modules learn practice delegates speakers chairs' });
  if (!hidden.has('notices')) out.push({ k: 'Page', t: 'Notices', u: P('notices'), x: 'public society announcements updates secretariat' });
  if (!hidden.has('allotments')) out.push({ k: 'Page', t: 'Allotments', u: P('allotments'), x: 'weekly allotment member id mun debate union committee portfolio position round' });
  return out;
};
module.exports = async (req, res) => {
  const e = (req.query || {}).e;
  try {
    if (e === 'health') { let ok = false, note = '';
      try { await C.init(); await C.db().query('select 1'); ok = true; } catch (x) { note = x.message; }
      res.setHeader('Cache-Control', 'no-store'); return res.status(200).json({ ok: true, database: ok ? 'connected' : C.hasDb() ? 'unreachable' : 'not configured', note: ok ? undefined : [note, C.dbHint()].filter(Boolean).join(' '), source: C.dbSource() || undefined, time: new Date().toISOString() }); }
    if (e === 'recaptcha') { res.setHeader('Cache-Control', 'public, max-age=300'); return res.status(200).json((({ siteKey, notice }) => ({ siteKey, notice }))(require('../lib/recaptcha').config())); }   // the site key is public; the secret never leaves the server
    const settings = await C.settingsOrDefault();
    if (e === 'robots') { res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.status(200).end(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin/\nDisallow: /restricted/\nDisallow: /applications/\nDisallow: /registrations/\nDisallow: /sessions/\nDisallow: /allotments/\nDisallow: /placards/\nDisallow: /ai/\nSitemap: ${origin(req, settings)}/sitemap.xml\n`); }
    if (e === 'sitemap') { const o = origin(req, settings), pages = await C.content('pages'), committees = await C.content('committees'), hidden = new Set(settings.hiddenPages || []);
      const P = n => C.pathFor(settings, n), urls = ['/', ...(!hidden.has('committees') ? [P('committees'), ...committees.map(c => P('committees') + c.slug + '/')] : []), ...(!hidden.has('training') ? [P('training')] : []), ...(!hidden.has('apply') ? [P('apply')] : []), ...(!hidden.has('notices') ? [P('notices')] : []), '/publications/', '/awards/', '/library/', ...pages.map(p => '/' + p.slug + '/')];
      res.setHeader('Content-Type', 'application/xml; charset=utf-8'); res.setHeader('Cache-Control', 'public, max-age=600');
      return res.status(200).end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${xml(o + u)}</loc></url>`).join('\n')}\n</urlset>\n`); }
    res.setHeader('Cache-Control', 'no-store');
    if (e === 'settings') { const u = await C.userOf(req).catch(() => null); return res.status(200).json(C.publicSettings(settings, !!u && u.role === 'sg')); }
    if (e === 'search') return res.status(200).json(await searchIndex(settings));
    if (e === 'training') { const u = await C.userOf(req).catch(() => null);
      if ((settings.hiddenPages || []).includes('training') && (!u || u.role !== 'sg')) return res.status(404).json({ error: 'The training page is not available right now.' });
      if (u) { try { return res.status(200).json((await C.db().query('select id,track,title,summary,body,sort,staff from training order by sort,id')).rows); } catch {} }
      return res.status(200).json(await C.content('training')); }
    if (!['committees', 'motions', 'docs'].includes(e)) return res.status(404).json({ error: 'Unknown content.' });
    res.status(200).json(await C.content(e));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Content error.' }); }
};
