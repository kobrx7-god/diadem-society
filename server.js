// Render entry point. On Vercel, the static files in /public and functions in /api are served directly.
const express = require('express'), path = require('path'), compression = require('compression');
const app = express(), pub = path.join(__dirname, 'public');
const fn = f => require('./api/' + f), mount = (p, f) => app.all(p, (req, res, next) => {
  req.query = Object.assign({}, req.query || {}, req.params || {}); Promise.resolve(fn(f)(req, res)).catch(next);
});
app.disable('x-powered-by'); app.set('trust proxy', 1);
app.use(compression()); app.use(express.json({ limit: '2mb' })); app.use(express.text({ type: 'text/plain', limit: '2mb' }));
mount('/api/account', 'account'); mount('/api/admin', 'admin'); mount('/api/content', 'content'); mount('/api/ai', 'ai');
mount('/api/registrations', 'registrations'); mount('/api/notices/:id?', 'notices'); mount('/api/files/:id?/:part?', 'files');
app.use(express.static(pub, { extensions: ['html'] }));
for (const n of ['training', 'sessions', 'placards', 'notices', 'registrations', 'ai', 'admin'])
  app.get([`/${n}`, `/${n}/*`], (req, res, next) => { req.query = Object.assign({}, req.query, { name: n }); fn('page')(req, res, next); });
// Published visual-editor pages can use a path or nested subdirectory (for example /conference/teams/).
app.get('*', (req, res, next) => { req.query = Object.assign({}, req.query, { name: 'custom', slug: req.path }); fn('page')(req, res, next); });
app.use((e, req, res, next) => { console.error(e); if (!res.headersSent) res.status(500).json({ error: 'Server error.' }); });
app.listen(process.env.PORT || 3000, () => console.log('DIADEM listening'));
