/* OneDIADEM: one account + page switcher shared by every DIADEM page. Loaded first in <head> of each page. */
(() => {
  const PAGES = [['/', 'Society'], ['/training/', 'Training'], ['/sessions/', 'Sessions'], ['/placards/', 'Placards'], ['/notices/', 'Notices']];
  const CK = 'onediadem.user', LEG = ['diadem.pl.who', 'diadem.cr.who', 'diadem.nt.who', 'diadem.nt.key'];
  const t = f => { try { return f(); } catch { return null; } };
  const strip = u => u && { ...u, key: undefined };
  const store = u => t(() => u ? localStorage.setItem(CK, JSON.stringify(u)) : localStorage.removeItem(CK));
  const wipe = () => t(() => LEG.forEach(k => { sessionStorage.removeItem(k); localStorage.removeItem(k); }));
  // Bridge: a signed-in Secretariat account satisfies each page's own Secretariat gate (set before the page's script runs).
  const seed = u => t(() => { if (!u || u.role !== 'secretariat' || !u.legacy) return;
    LEG.slice(0, 3).forEach(k => sessionStorage.setItem(k, u.legacy)); if (u.key) sessionStorage.setItem(LEG[3], u.key); });
  let user = t(() => JSON.parse(localStorage.getItem(CK))); seed(user);
  const again = t(() => sessionStorage.getItem('od.rl')); t(() => sessionStorage.removeItem('od.rl'));
  const reload = () => { t(() => sessionStorage.setItem('od.rl', '1')); location.reload(); };
  const api = (a, body) => fetch('/api/account' + (body ? '' : '?a=' + a), body
    ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ a, ...body }) }
    : { credentials: 'same-origin', cache: 'no-store' }).then(r => r.json().then(j => ({ ok: r.ok, ...j })));

  api('me').then(r => {
    if (!('user' in r)) return;               // no account API (e.g. static preview): keep whatever is cached
    if (r.user) { const need = r.user.role === 'secretariat' && t(() => sessionStorage.getItem(LEG[3])) !== r.user.key;
      user = strip(r.user); store(user); seed(r.user); if (need && !again) reload(); }
    else if (user) { user = null; store(null); wipe(); if (!again) reload(); }
  }).catch(() => {});

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CSS = `:host{all:initial}*{box-sizing:border-box;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif}
.fab,.panel{position:fixed;right:16px;z-index:2147483000}
.fab{bottom:calc(16px + env(safe-area-inset-bottom,0px));background:#1a0b0f;color:#f3e9d6;border:1px solid #d4a94a;border-radius:999px;padding:9px 15px;cursor:pointer;box-shadow:0 6px 24px #0009}
.fab b{color:#d4a94a;font-weight:600}.fab i{display:inline-block;width:7px;height:7px;margin-left:8px;border-radius:50%;background:#5fd39a}
.panel{bottom:calc(64px + env(safe-area-inset-bottom,0px));width:min(320px,calc(100vw - 32px));max-height:calc(100vh - 100px);overflow:auto;background:#0e0608;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);border-radius:16px;padding:14px;box-shadow:0 14px 48px #000c}
.panel[hidden]{display:none}.hd{color:#d4a94a;font-weight:600;letter-spacing:.08em;text-transform:uppercase;font-size:12px;margin-bottom:8px}
nav{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-bottom:12px}
nav a{color:#f3e9d6;text-decoration:none;border:1px solid rgba(243,233,214,.11);border-radius:10px;padding:8px 10px;background:#1a0b0f}
nav a:hover{border-color:#d4a94a}nav a.on{background:#d4a94a;color:#0e0608}
.tabs{display:flex;gap:6px;margin-bottom:8px}.tabs button{flex:1;background:none;color:#b49c9a;border:0;border-bottom:2px solid transparent;padding:6px;cursor:pointer}.tabs .on{color:#f3e9d6;border-color:#d4a94a}
form{display:grid;gap:8px}input,select{width:100%;background:#2a1117;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);border-radius:10px;padding:9px 10px}
summary{cursor:pointer;color:#b49c9a}details input,details select{margin-top:8px}
.go,#out{background:#d4a94a;color:#0e0608;border:0;border-radius:10px;padding:10px;font-weight:600;cursor:pointer;width:100%}
.who{display:grid;margin:0 0 10px}.who span{color:#b49c9a;font-size:12px}.err{color:#ff7a7a;margin:0}
@media print{.fab,.panel{display:none}}`;

  const ui = () => {
    const host = document.createElement('div'); document.body.appendChild(host);
    const r = host.attachShadow({ mode: 'open' }); let mode = 'login', err = '', open = false;
    const here = location.pathname.replace(/index\.html$/, '');
    const draw = () => {
      const su = mode === 'signup';
      const links = PAGES.map(([h, n]) => `<a href="${h}"${(h === '/' ? here === '/' : here.startsWith(h)) ? ' class="on"' : ''}>${n}</a>`).join('');
      const acct = user
        ? `<p class="who"><b>${esc(user.name)}</b><span>${user.role === 'secretariat' ? 'Secretariat' : 'Member'} · ${esc(user.email)}</span></p><button id="out">Sign out</button>`
        : `<div class="tabs"><button data-m="login" class="${su ? '' : 'on'}">Sign in</button><button data-m="signup" class="${su ? 'on' : ''}">Create account</button></div>
<form>${su ? '<input name="name" placeholder="Full name" autocomplete="name" required>' : ''}
<input name="email" type="email" placeholder="Email" autocomplete="email" required>
<input name="password" type="password" placeholder="Password (8+ characters)" autocomplete="${su ? 'new-password' : 'current-password'}" minlength="8" required>
${su ? '<details><summary>Secretariat?</summary><select name="legacy"><option value="ak">Anmol Kabra</option><option value="ks">Khushagra Singh</option></select><input name="secretariatKey" type="password" placeholder="Secretariat key"></details>' : ''}
${err ? `<p class="err">${esc(err)}</p>` : ''}<button class="go">${su ? 'Create OneDIADEM account' : 'Sign in'}</button></form>`;
      r.innerHTML = `<style>${CSS}</style><button class="fab" id="fab" aria-expanded="${open}">One<b>DIADEM</b>${user ? '<i></i>' : ''}</button><div class="panel"${open ? '' : ' hidden'}><div class="hd">OneDIADEM</div><nav>${links}</nav>${acct}</div>`;
    };
    r.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'fab') { open = !open; draw(); }
      else if (b.dataset.m) { mode = b.dataset.m; err = ''; draw(); }
      else if (b.id === 'out') api('logout', {}).catch(() => {}).finally(() => { store(null); wipe(); reload(); }); });
    r.addEventListener('submit', async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
      if (!d.secretariatKey) { delete d.secretariatKey; delete d.legacy; }
      try { const j = await api(mode, d); if (!j.ok) { err = j.error || 'Something went wrong.'; return draw(); }
        store(strip(j.user)); seed(j.user); reload();
      } catch { err = 'Could not reach the account service.'; draw(); } });
    addEventListener('keydown', e => { if (e.key === 'Escape' && open) { open = false; draw(); } });
    draw();
  };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', ui) : ui();
})();
