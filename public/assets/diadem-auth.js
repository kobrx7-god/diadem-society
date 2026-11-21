/* DIADEM: top bar for signed-in staff + the hidden sign-in. Loaded first in <head> of every page. */
(() => {
  const TABS = [['dashboard', 'Dashboard'], ['', 'Society'], ['training', 'Training'], ['sessions', 'Sessions'], ['placards', 'Placards'], ['notices', 'Notices'], ['registrations', 'Registrations'], ['ai', 'DIADEM.ai'], ['admin', 'Admin']];
  const TYPES = { eb: 'Executive Board', adj: 'Adjudication', usg: 'Under-Secretary-General', sg: 'Secretary-General' };
  const CK = 'diadem.staff.user', LEG = ['diadem.pl.who', 'diadem.cr.who', 'diadem.nt.who', 'diadem.nt.key'];
  const t = f => { try { return f(); } catch { return null; } };
  const can = (u, p) => !!u && Array.isArray(u.access) && u.access.includes(p);
  const store = u => t(() => u ? localStorage.setItem(CK, JSON.stringify(u)) : localStorage.removeItem(CK));
  const wipe = () => t(() => LEG.forEach(k => { sessionStorage.removeItem(k); localStorage.removeItem(k); }));
  const bar = u => t(() => document.documentElement.style.setProperty('--od-h', u ? '40px' : '0px'));
  // Bridge: a signed-in role satisfies each page's own gate before the page's script runs.
  const seed = u => t(() => { if (!u) return; window.OD_USER = { who: u.who, name: u.name, title: u.title };
    if (can(u, 'sessions')) sessionStorage.setItem(LEG[1], u.who); if (can(u, 'placards')) sessionStorage.setItem(LEG[0], u.who);
    if (u.role === 'usg' || u.role === 'sg') { sessionStorage.setItem(LEG[2], u.who); sessionStorage.setItem(LEG[3], 'diadem-session'); } });
  let user = t(() => JSON.parse(localStorage.getItem(CK))); seed(user); bar(user);
  const again = t(() => sessionStorage.getItem('od.rl')); t(() => sessionStorage.removeItem('od.rl'));
  const reload = () => { t(() => sessionStorage.setItem('od.rl', '1')); location.reload(); };
  const api = (a, body) => fetch('/api/account' + (body ? '' : '?a=' + a), body
    ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ a, ...body }) }
    : { credentials: 'same-origin', cache: 'no-store' }).then(r => r.json().then(j => ({ ok: r.ok, ...j })));
  api('me').then(r => { if (!('user' in r)) return;
    if (r.user) { const changed = !user || user.who !== r.user.who || user.role !== r.user.role || JSON.stringify(user.access) !== JSON.stringify(r.user.access);
      user = r.user; store(user); seed(user); bar(user); if (changed && !again) reload(); else if (ui.draw) ui.draw(); }
    else if (user) { user = null; store(null); wipe(); bar(null); if (!again) reload(); } }).catch(() => {});

  const q = new URLSearchParams(location.search), qtype = (q.get('type') || '').toLowerCase();
  const wantLogin = q.get('login') === 'True' && q.get('dragon') === 'ok' && TYPES[qtype];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CSS = `:host{all:initial}*{box-sizing:border-box;font:14px/1.4 "SF Pro DU",sans-serif}
.bar{position:fixed;top:env(safe-area-inset-top,0px);left:0;right:0;height:40px;z-index:55;display:flex;align-items:center;gap:6px;padding:0 12px;background:#0e0608;border-bottom:1px solid rgba(212,169,74,.45);color:#f3e9d6}
.brand{color:#f3e9d6;text-decoration:none;white-space:nowrap;margin-right:6px}.brand b{color:#d4a94a;font-weight:600}
nav{display:flex;gap:2px;overflow-x:auto;flex:1;scrollbar-width:none}nav::-webkit-scrollbar{display:none}
nav a{color:#cdbfae;text-decoration:none;padding:6px 11px;border-radius:999px;white-space:nowrap}nav a:hover{color:#f3e9d6}nav a.on{background:#d4a94a;color:#0e0608;font-weight:600}
.me{background:#1a0b0f;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);border-radius:999px;padding:5px 12px;cursor:pointer;white-space:nowrap}
.menu{position:fixed;top:calc(46px + env(safe-area-inset-top,0px));right:12px;z-index:56;width:min(300px,calc(100vw - 24px));background:#0e0608;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);border-radius:14px;padding:14px;box-shadow:0 14px 48px #000c}
.menu[hidden]{display:none}.who{display:grid;margin:0 0 10px}.who span{color:#b49c9a;font-size:12px}
form{display:grid;gap:8px}input,select{width:100%;background:#2a1117;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);border-radius:10px;padding:10px}
.go,.out{background:#d4a94a;color:#0e0608;border:0;border-radius:10px;padding:10px;font-weight:600;cursor:pointer;width:100%}.out{background:none;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);margin-top:8px}
.err{color:#ff7a7a;margin:0}.ok{color:#5fd39a;margin:0}.note{color:#d4a94a;margin:0 0 8px}h4{margin:0 0 8px;color:#d4a94a;font-weight:600;letter-spacing:.06em;text-transform:uppercase;font-size:12px}
.scrim{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.72);display:grid;place-items:center;padding:16px}
.dlg{width:min(380px,100%);background:#0e0608;color:#f3e9d6;border:1px solid rgba(212,169,74,.5);border-radius:18px;padding:22px}.dlg h3{margin:0 0 4px;font:400 24px "Anthropic Serif Display DU",serif}.dlg p{margin:0 0 14px;color:#b49c9a}
@media print{.bar,.menu,.scrim{display:none}}`;
  const ui = {};
  const start = () => {
    const host = document.createElement('div'); document.body.appendChild(host);
    const r = host.attachShadow({ mode: 'open' }); let menu = !!(user && user.mustChange), err = '', okMsg = '';
    const here = location.pathname.replace(/index\.html$/, '');
    ui.draw = () => {
      let h = `<style>${CSS}</style>`;
      if (user) {
        const links = TABS.filter(([p]) => p === '' || can(user, p)).map(([p, n]) => { const href = p ? `/${p}/` : '/'; const on = p ? here.startsWith(href) : here === '/';
          return `<a href="${href}"${on ? ' class="on"' : ''}>${n}</a>`; }).join('');
        h += `<div class="bar"><a class="brand" href="/">DIADEM</a><nav>${links}</nav><button class="me" id="me">${esc(user.name.split(' ')[0])} · ${esc(user.role.toUpperCase())} ▾</button></div>
<div class="menu"${menu ? '' : ' hidden'}><p class="who"><b>${esc(user.name)}</b><span>${esc(user.title)} · ${esc(user.handle)}</span></p>
${user.mustChange ? '<p class="note">You are using a default password. Choose a new one now.</p>' : ''}<h4>Change password</h4>
<form id="pw"><input name="current" type="password" placeholder="Current password" autocomplete="current-password" required><input name="next" type="password" placeholder="New password (8+ characters)" autocomplete="new-password" minlength="8" required>
${err ? `<p class="err">${esc(err)}</p>` : ''}${okMsg ? `<p class="ok">${esc(okMsg)}</p>` : ''}<button class="go">Update password</button></form><button class="out" id="out">Sign out</button></div>`;
      } else if (wantLogin) {
        h += `<div class="scrim"><form class="dlg" id="login"><h3>${TYPES[qtype]}</h3><p>DIADEM Secretariat sign-in</p><input name="login" placeholder="Handle (e.g. diadem-sec-01)" autocomplete="username" required style="margin-bottom:8px"><input name="password" type="password" placeholder="Password" autocomplete="current-password" required style="margin-bottom:8px">
${err ? `<p class="err" style="margin-bottom:8px">${esc(err)}</p>` : ''}<button class="go">Sign in</button></form></div>`;
      }
      r.innerHTML = h;
    };
    r.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'me') { menu = !menu; ui.draw(); } else if (b.id === 'out') api('logout', {}).catch(() => {}).finally(() => { store(null); wipe(); bar(null); reload(); }); });
    r.addEventListener('submit', async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); err = ''; okMsg = '';
      try {
        if (e.target.id === 'login') { const j = await api('login', { ...d, type: qtype }); if (!j.ok) { err = j.error || 'Sign-in failed.'; return ui.draw(); }
          store(j.user); user = j.user; seed(user); t(() => sessionStorage.setItem('od.rl', '1')); location.replace('/'); }
        else { const j = await api('password', { current: d.current, next: d.next }); if (!j.ok) { err = j.error || 'Could not update.'; return ui.draw(); }
          user = j.user; store(user); okMsg = 'Password updated.'; menu = true; ui.draw(); }
      } catch { err = 'Could not reach the account service.'; ui.draw(); } });
    addEventListener('keydown', e => { if (e.key === 'Escape' && menu && user && !user.mustChange) { menu = false; ui.draw(); } });
    ui.draw();
  };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', start) : start();
})();
