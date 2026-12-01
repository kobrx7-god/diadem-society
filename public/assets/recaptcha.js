// reCAPTCHA v3, once per visit on entry. Loads Google's script, scores the visit, and sets the server-side "human" cookie the forms and sign-in need.
(() => {
  if (window.DiademCaptcha) return;
  const DEF = 'This site is protected by reCAPTCHA and the Google {privacy} and {terms} apply.';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LINK = { privacy: '<a href="https://policies.google.com/privacy" target="_blank" rel="noopener">Privacy Policy</a>', terms: '<a href="https://policies.google.com/terms" target="_blank" rel="noopener">Terms of Service</a>' };
  let cfg = null, text = DEF, loading = null;
  // The notice wording comes from "notice" in lib/recaptcha.json. {privacy} and {terms} become Google's links; any that are missing are added, as Google requires.
  const noteHtml = () => { let t = text; const miss = ['privacy', 'terms'].filter(k => !t.includes('{' + k + '}')); if (miss.length) t += ' (' + miss.map(k => '{' + k + '}').join(' · ') + ')';
    return esc(t).replace(/\{(privacy|terms)\}/g, (_, k) => LINK[k]); };
  const paint = () => document.querySelectorAll('.rc-note').forEach(n => { n.innerHTML = noteHtml(); });
  const conf = fetch('/api/content?e=recaptcha', { cache: 'no-store' }).then(r => r.json()).then(c => { cfg = c; if (c.notice) text = c.notice; paint(); return c; }).catch(() => (cfg = { siteKey: '' }));
  document.addEventListener('DOMContentLoaded', () => conf.then(paint));
  const load = () => loading || (loading = conf.then(c => new Promise((ok, no) => {
    if (!c.siteKey) return ok(null);                                   // not configured on the server: forms work without a token
    const s = document.createElement('script');
    s.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(c.siteKey); s.async = true;
    s.onload = () => window.grecaptcha.ready(ok); s.onerror = () => no(new Error('blocked')); document.head.appendChild(s);
  })).catch(e => { loading = null; throw e; }));
  const token = action => load().then(() => cfg && cfg.siteKey ? window.grecaptcha.execute(cfg.siteKey, { action }) : '');
  // The check runs once when a visit starts (not on every form). A pass lets the forms work; a fail sends the browser to /restricted/.
  let running = false;
  const entry = async () => {
    if (running || /^\/restric/.test(location.pathname)) return;
    try { if (sessionStorage.getItem('od_gate')) return; } catch {}
    running = true;
    try { const t = await token('entry'); if (!t) return;
      const r = await fetch('/api/gate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: t }) }), j = await r.json().catch(() => ({}));
      if (j.restricted) { location.assign('/restricted/'); return; }
      if (r.ok && j.ok) { try { sessionStorage.setItem('od_gate', '1'); } catch {} } } catch {} finally { running = false; }
  };
  // Call with any API reply: sends bots and banned accounts to /restricted/ and returns true when it did.
  const check = j => { if (j && j.restricted) { location.assign('/restricted/'); return true; } if (j && j.needsCheck) { try { sessionStorage.removeItem('od_gate'); } catch {} entry(); } return false; };
  const st = document.createElement('style'); st.textContent = '.grecaptcha-badge{visibility:hidden!important}.rc-note{font-size:12px;line-height:1.5;opacity:.7;margin:12px 0 0}.rc-note a{color:inherit;text-decoration:underline}'; (document.head || document.documentElement).appendChild(st);
  setTimeout(entry, 700);
  window.DiademCaptcha = { token, check, noteHtml, NOTE: 'We could not verify that you are human. Turn off any content blocker for this site, check your connection and try again.' };
})();
