// reCAPTCHA v3 verification. A failed check marks the visitor as a bot: the API answers 403 { restricted: 'bot' } and sets a short cookie that lets them open /restricted/.
const fs = require('fs'), path = require('path'), C = require('./core');
const config = () => { let f = {}; try { f = JSON.parse(fs.readFileSync(path.join(__dirname, 'recaptcha.json'), 'utf8')) || {}; } catch {}
  return { siteKey: process.env.RECAPTCHA_SITE_KEY || f.siteKey || '', secretKey: process.env.RECAPTCHA_SECRET_KEY || f.secretKey || '', minScore: Number(process.env.RECAPTCHA_MIN_SCORE || f.minScore) || 0.5, notice: String(process.env.RECAPTCHA_NOTICE || f.notice || '').trim().slice(0, 600) }; };
const verify = async (token, action, ip) => {
  const cfg = config(); if (!cfg.secretKey) return { ok: true, skipped: true };               // not configured: forms keep working
  if (typeof token !== 'string' || token.length < 20 || token.length > 4000) return { ok: false, bot: true, why: 'no token' };
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch('https://www.google.com/recaptcha/api/siteverify', { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret: cfg.secretKey, response: token, remoteip: ip || '' }) });
    clearTimeout(timer); const d = await r.json();
    const codes = d['error-codes'] || [];
    if (codes.some(c => /secret/.test(c))) { console.error('reCAPTCHA secret key rejected:', codes.join(',')); return { ok: false, unavailable: true }; }
    if (!d.success) return { ok: false, bot: true, why: codes.join(',') || 'failed' };
    if (d.action !== action) return { ok: false, bot: true, why: 'action ' + d.action };
    if (typeof d.score === 'number' && d.score < cfg.minScore) return { ok: false, bot: true, why: 'score ' + d.score };
    return { ok: true, score: d.score };
  } catch (e) { console.error('reCAPTCHA unreachable:', e.message); return { ok: false, unavailable: true }; }
};
// POST /api/gate: the once-per-visit entry check. A pass sets a 12-hour "human" cookie; a fail marks the browser as a bot (every page then sends it to /restricted/).
const entry = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try { await C.init(); } catch (e) { return res.status(503).json({ error: 'The site is not ready yet.' }); }
  const ip = C.ipOf(req);
  if (C.limited('gate:' + ip, 40, 10 * 60e3)) return res.status(429).json({ error: 'Too many checks. Try again shortly.' });
  const b = await C.bodyOf(req), v = await verify(b.token, 'entry', ip);
  if (v.ok) { if (!v.skipped) C.markHuman(res); return res.status(200).json({ ok: true }); }
  if (v.unavailable) return res.status(503).json({ error: 'The check could not run right now.' });
  C.markBot(res); try { await C.audit('recaptcha', 'bot-blocked', `entry ${ip} ${v.why || ''}`); } catch {}
  res.status(403).json({ restricted: 'bot', error: 'This visit looks automated, so it was blocked.' });
};
// Used by sign-in, registration and applications: they need the entry check to have passed.
const requireHuman = (req, res) => {
  if (!config().secretKey || C.humanFlag(req)) return true;
  res.status(403).json({ needsCheck: true, error: 'We are still verifying your visit. Please wait a few seconds and try again.' }); return false;
};
module.exports = { config, verify, entry, requireHuman };
