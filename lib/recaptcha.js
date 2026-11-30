// reCAPTCHA v3 verification. A failed check marks the visitor as a bot: the API answers 403 { restricted: 'bot' } and sets a short cookie that lets them open /restricted/.
const fs = require('fs'), path = require('path'), C = require('./core');
const config = () => { let f = {}; try { f = JSON.parse(fs.readFileSync(path.join(__dirname, 'recaptcha.json'), 'utf8')) || {}; } catch {}
  return { siteKey: process.env.RECAPTCHA_SITE_KEY || f.siteKey || '', secretKey: process.env.RECAPTCHA_SECRET_KEY || f.secretKey || '', minScore: Number(process.env.RECAPTCHA_MIN_SCORE || f.minScore) || 0.5 }; };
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
// Express-style gate: returns true when the request may continue; otherwise it has already answered.
const gate = async (req, res, token, action) => {
  const ip = C.ipOf(req), v = await verify(token, action, ip);
  if (v.ok) return true;
  if (v.unavailable) { res.status(503).json({ error: 'We could not verify that you are human right now. Please try again in a moment.' }); return false; }
  C.markBot(res); try { await C.audit('recaptcha', 'bot-blocked', `${action} ${ip} ${v.why || ''}`); } catch {}
  res.status(403).json({ restricted: 'bot', error: 'This request looks automated, so it was blocked.' }); return false;
};
module.exports = { config, verify, gate };
