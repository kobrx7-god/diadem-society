// Render entry point. On Vercel the static files in /public and the function in /api are used directly.
const express = require('express'), path = require('path');
const account = require('./api/account');
const app = express(), pub = path.join(__dirname, 'public');
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));
app.all('/api/account', account);
app.use(express.static(pub, { extensions: ['html'] }));
app.get('/training/*', (_, res) => res.sendFile(path.join(pub, 'training/index.html')));
app.listen(process.env.PORT || 3000, () => console.log('OneDIADEM listening'));
