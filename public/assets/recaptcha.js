// reCAPTCHA v3 for the public forms and sign-in. Loads Google's script on demand and hands back one token per action.
(() => {
  if (window.DiademCaptcha) return;
  let cfg = null, loading = null;
  const load = () => loading || (loading = fetch('/api/content?e=recaptcha', { cache: 'no-store' }).then(r => r.json()).then(c => new Promise((ok, no) => {
    if (!c.siteKey) return ok(null);                                   // not configured on the server: forms work without a token
    cfg = c; const s = document.createElement('script');
    s.src = 'https://www.google.com/recaptcha/api.js?render=' + encodeURIComponent(c.siteKey); s.async = true;
    s.onload = () => window.grecaptcha.ready(ok); s.onerror = () => no(new Error('blocked')); document.head.appendChild(s);
  })).catch(e => { loading = null; throw e; }));
  const token = action => load().then(() => cfg ? window.grecaptcha.execute(cfg.siteKey, { action }) : '');
  // Call with any API reply: sends bots and banned accounts to /restricted/ and returns true when it did.
  const check = j => { if (j && j.restricted) { location.assign('/restricted/'); return true; } return false; };
  window.DiademCaptcha = { token, check, NOTE: 'We could not verify that you are human. Turn off any content blocker for this site, check your connection and try again.' };
})();
