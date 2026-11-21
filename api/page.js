// Serves the private pages only to signed-in staff whose role may open them.
const fs = require('fs'), path = require('path'), C = require('../lib/core');
module.exports = async (req, res) => {
  const name = String((req.query || {}).name || '');
  if (!C.ACCESS[name]) return res.status(404).end('Not found');
  const u = await C.userOf(req).catch(() => null);
  if (!u || !C.ACCESS[name].includes(u.role)) { res.statusCode = 302; res.setHeader('Location', '/'); return res.end(); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.setHeader('Cache-Control', 'private, no-store');
  res.end(fs.readFileSync(path.join(__dirname, '..', 'private', name + '.html')));
};
