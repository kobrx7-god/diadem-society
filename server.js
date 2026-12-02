// Render entry point. Public paths, tool routes and serverless-style API handlers are explicit to avoid Render's catch-all swallowing page paths.
const express = require('express');
const compression = require('compression');
const path = require('path');
const app = express();
const root = __dirname;
const C = require('./lib/core');
const api = file => require(path.join(root, 'api', file));
const setQuery = (req, add) => Object.defineProperty(req, 'query', { value: { ...req.query, ...add }, configurable: true, writable: true });
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(compression());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '2mb', type: ['application/json', 'application/*+json', 'text/plain'] }));   // text/plain too: the public registration form posts JSON that way
app.use(express.static(path.join(root, 'public'), { index: false, maxAge: '5m', fallthrough: true }));
// Banned accounts and bots (failed reCAPTCHA) are sent to /restricted/ from every page. Assets and the API are exempt.
app.use(async (req, res, next) => {
  if ((req.method !== 'GET' && req.method !== 'HEAD') || /^\/(api\/|restric(ted|ed)(\/|$)|health|robots\.txt)/.test(req.path)) return next();
  try {
    if (/od_(restricted|session)=/.test(req.headers.cookie || '')) await C.init().catch(() => {});
    if (C.botFlag(req) || await C.bannedUser(req)) { res.setHeader('Cache-Control', 'no-store'); return res.redirect(302, '/restricted/'); }
  } catch {}
  next();
});
const mount = (url, file, method = 'all', adapt) => app[method](url, (req, res, next) => {
  if (adapt) adapt(req);
  return Promise.resolve(api(file)(req, res)).catch(next);
});
mount('/api/gate', 'gate', 'post');
mount('/api/account', 'account');
mount('/api/editorial', 'editorial');
mount('/api/admin', 'admin');
mount('/api/content', 'content');
mount('/api/apply', 'apply');
mount('/api/registrations', 'registrations');
mount('/api/ai', 'ai');
mount('/api/files', 'files');
mount('/api/files/:id/:part?', 'files', 'all', req => { setQuery(req, { id: req.params.id, part: req.params.part }); });
mount('/api/sessions', 'sessions');
mount('/api/allotments', 'allotments');
mount('/api/notices', 'notices');
mount('/api/notices/:id', 'notices', 'all', req => { setQuery(req, { id: req.params.id }); });
app.get('/health', (req, res, next) => { setQuery(req, { e: 'health' }); return Promise.resolve(api('content')(req, res)).catch(next); });
app.get('/robots.txt', (req, res, next) => { setQuery(req, { e: 'robots' }); return Promise.resolve(api('content')(req, res)).catch(next); });
app.get('/sitemap.xml', (req, res, next) => { setQuery(req, { e: 'sitemap' }); return Promise.resolve(api('content')(req, res)).catch(next); });
app.get('/', (req, res) => res.sendFile(path.join(root, 'public', 'index.html')));
app.get(['/apply', '/apply/*', '/apply.html'], (req, res, next) => { setQuery(req, { name: 'apply' }); return Promise.resolve(api('page')(req, res)).catch(next); });
const privatePage = (name, method = 'get') => app[method]([`/${name}`, `/${name}/*`], (req, res, next) => {
  setQuery(req, { name }); return Promise.resolve(api('page')(req, res)).catch(next);
});
// Publications, Awards and the Knowledge Library are public; their SG studio is the private /editorial/ page.
app.get(['/publications', '/publications/*', '/awards', '/awards/*', '/library', '/library/*'], (req, res, next) => {
  const [section, ...rest] = req.path.replace(/^\/+|\/+$/g, '').split('/'); let slug = ''; try { slug = decodeURIComponent(rest.join('/')); } catch { return res.status(404).type('text').send('Not found'); }
  setQuery(req, { page: section, slug }); return Promise.resolve(api('editorial')(req, res)).catch(next);
});
app.get(['/restriced', '/restriced/*'], (req, res) => res.redirect(302, '/restricted/'));   // common misspelling
for (const name of ['restricted', 'training', 'sessions', 'allotments', 'placards', 'notices', 'registrations', 'applications', 'ai', 'admin', 'editorial']) privatePage(name);
app.get(['/committees', '/committees/*'], (req, res, next) => {
  let slug = ''; try { slug = decodeURIComponent(req.path).replace(/^\/committees\/?/, '').replace(/\/+$/, ''); } catch { return res.status(404).type('text').send('Not found'); }
  setQuery(req, { name: 'committees', slug }); return Promise.resolve(api('page')(req, res)).catch(next);
});
app.get('/healthz', (req, res) => res.status(200).json({ ok: true, service: 'diadem' }));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API route not found.' });
  setQuery(req, { name: 'custom', slug: decodeURIComponent(req.path).replace(/^\/+|\/+$/g, '') });
  return Promise.resolve(api('page')(req, res)).catch(next);
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const isApi = req.path.startsWith('/api/'), say = (code, msg) => isApi ? res.status(code).json({ error: msg }) : res.status(code).type('text').send(msg);
  if (err instanceof URIError) return say(400, 'That address is not valid.');                                          // bad %-escapes in the URL
  if (err && err.type === 'entity.parse.failed') return say(400, 'The request body was not valid JSON.');              // malformed JSON body
  if (err && err.type === 'entity.too.large') return say(413, 'That request is too large.');
  console.error('Request error:', err && (err.stack || err.message || err));
  say(500, isApi ? 'The request could not be completed. Please try again.' : 'The page could not be served. Please refresh or try again later.');
});
const port = Number(process.env.PORT) || 10000;
if (require.main === module) app.listen(port, '0.0.0.0', () => console.log(`DIADEM ready on ${port}`));
module.exports = app;
