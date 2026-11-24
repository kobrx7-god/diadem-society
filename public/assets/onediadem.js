/* OneDIADEM: the pill navigation, site search, staff sign-in and password changes.
   Public pages (<html data-od="inline">) have the pill strip built into their own header; this script keeps it current.
   Staff tool pages have no header of their own, so they get a slim fixed bar instead. */
(() => {
  const PRIVATE = [['training', 'Training'], ['sessions', 'Sessions'], ['placards', 'Placards'], ['notices', 'Notices'], ['registrations', 'Registrations'], ['applications', 'Applications'], ['ai', 'DIADEM.ai'], ['admin', 'Admin']];
  const TYPES = { eb: 'Executive Board', adj: 'Adjudicator', usg: 'Under-Secretary-General', sg: 'Secretary-General' };
  const CK = 'onediadem.user', NK = 'onediadem.nav', LEG = ['diadem.pl.who', 'diadem.cr.who', 'diadem.nt.who', 'diadem.nt.key'];
  const FONT = '"SF Pro DU","SF Pro Text","SF Pro Display",-apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI",Roboto,sans-serif';
  const root = document.documentElement, INLINE = root.dataset.od === 'inline';
  const ACCENT = '#a81d2c'; // DIADEM Red, taken from the badge
  const fallback = [['Home', '/#top', 'nav.home'], ['About Us', '/#about', 'nav.about'], ['Schedule', '/schedule/', 'nav.schedule'], ['Training', '/training/', 'nav.training'], ['Notices', '/notices/', 'nav.notices'], ['Committees', '/committees/', 'nav.com'],
    ['Secretariat', '/#secretariat', 'nav.secretariat'], ['Executive Board', '/executive-board/', 'nav.executive'], ['Register', '/#register', 'nav.register'], ['Resources', '/resources/', 'nav.resources'], ['Policies', '/#policies', 'nav.policies']]
    .map(([label, href, i18n]) => ({ label, href, i18n }));
  const withRequiredNav = items => { const nav = (Array.isArray(items) ? items.filter(x => x && typeof x === 'object') : []).map(x => String(x.href || '').replace(/\/+$/, '') === '/#committee-list' ? { ...x, href: '/committees/' } : x);
    for (const x of [{ label: 'Training', href: '/training/', i18n: 'nav.training' }, { label: 'Notices', href: '/notices/', i18n: 'nav.notices' }]) {
      const path = x.href.replace(/\/+$/, ''), i = nav.findIndex(n => String(n.href || '').split('#')[0].replace(/\/+$/, '') === path);
      if (i >= 0) nav[i] = { ...nav[i], ...x, hidden: false }; else { const training = x.href === '/notices/' ? nav.findIndex(n => String(n.href || '').split('#')[0].replace(/\/+$/, '') === '/training') : -1;
        const after = training >= 0 ? training : nav.findIndex(n => String(n.href || '').split('#')[0].replace(/\/+$/, '') === '/schedule'); nav.splice(after >= 0 ? after + 1 : nav.length, 0, x); }
    } return nav; };
  const LABELS = { fr: { 'nav.training': 'Formation', 'nav.notices': 'Annonces', 'nav.home': 'Accueil', 'nav.about': 'À propos', 'nav.schedule': 'Programme', 'nav.com': 'Comités', 'nav.secretariat': 'Secrétariat', 'nav.executive': 'Bureau exécutif', 'nav.register': "S'inscrire", 'nav.resources': 'Ressources', 'nav.policies': 'Politiques' },
    hi: { 'nav.training': 'प्रशिक्षण', 'nav.notices': 'सूचनाएँ', 'nav.home': 'होम', 'nav.about': 'परिचय', 'nav.schedule': 'कार्यक्रम', 'nav.com': 'कमेटियाँ', 'nav.secretariat': 'सचिवालय', 'nav.executive': 'कार्यकारी बोर्ड', 'nav.register': 'पंजीकरण', 'nav.resources': 'संसाधन', 'nav.policies': 'नीतियाँ' } };
  const labelFor = x => { const lang = (root.lang || 'en').slice(0, 2); return (x.i18n && LABELS[lang] && LABELS[lang][x.i18n]) || x.label; };
  const t = f => { try { return f(); } catch { return null; } };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = u => t(() => u ? localStorage.setItem(CK, JSON.stringify(u)) : localStorage.removeItem(CK));
  const wipe = () => t(() => LEG.forEach(k => { sessionStorage.removeItem(k); localStorage.removeItem(k); }));
  const seed = u => t(() => { if (!u) return; window.OD_USER = { who: u.who, name: u.name, title: u.title };
    if (u.access?.includes('sessions')) sessionStorage.setItem(LEG[1], u.who); if (u.access?.includes('placards')) sessionStorage.setItem(LEG[0], u.who);
    if (u.role === 'usg' || u.role === 'sg') { sessionStorage.setItem(LEG[2], u.who); sessionStorage.setItem(LEG[3], 'onediadem-session'); } });

  // SF Pro is bundled with the site; declare it here too so the bar uses it on every page, including tools that do not load fonts.css.
  t(() => { const f = document.createElement('style'); f.id = 'od-font';
    f.textContent = '@font-face{font-family:"SF Pro DU";src:url(/assets/fonts/SFPro-Variable.woff2) format("woff2");font-weight:1 1000;font-style:normal;font-display:swap}';
    (document.head || root).appendChild(f); });
  if (!INLINE) root.style.setProperty('--od-h', '48px');

  let user = t(() => JSON.parse(localStorage.getItem(CK))), cached = t(() => JSON.parse(localStorage.getItem(NK))) || {};
  let navData = withRequiredNav(Array.isArray(cached.nav) && cached.nav.length ? cached.nav : fallback), bannerData = null, applyRoles = cached.apply || [], hiddenPages = Array.isArray(cached.hiddenPages) ? cached.hiddenPages : [], offline = false;
  root.style.setProperty('--nav-on', ACCENT);
  const hideHomeSections = list => { if (!['/', '/index.html'].includes(location.pathname)) return;
    const ids = { about: 'about', houses: 'houses', committees: 'committee-list', practice: 'practice', documents: 'docs', secretariat: 'secretariat', faq: 'faq', register: 'register' }, hidden = new Set(list || []);
    Object.entries(ids).forEach(([key, id]) => { const el = document.getElementById(id); if (!el) return; if (hidden.has(key)) { el.hidden = true; el.dataset.odHidden = '1'; } else if (el.dataset.odHidden) { el.hidden = false; delete el.dataset.odHidden; } });
    const sectionFor = { '#about':'about', '#houses':'houses', '#committee-list':'committees', '#practice':'practice', '#docs':'documents', '#secretariat':'secretariat', '#faq':'faq', '#register':'register' };
    document.querySelectorAll('a[href]').forEach(a => { const u=t(()=>new URL(a.getAttribute('href'),location.origin)); if(!u)return; const key=sectionFor[u.hash]; if(!key)return;
      if(hidden.has(key)){a.hidden=true;a.dataset.odLinkHidden='1'}else if(a.dataset.odLinkHidden){a.hidden=false;delete a.dataset.odLinkHidden}
    });
  };
  hideHomeSections(hiddenPages);
  seed(user);
  const again = t(() => sessionStorage.getItem('od.rl')); t(() => sessionStorage.removeItem('od.rl'));
  const reload = () => { t(() => sessionStorage.setItem('od.rl', '1')); location.reload(); };
  const api = (a, body) => fetch('/api/account' + (body ? '' : '?a=' + a), body ? { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ a, ...body }) } : { credentials: 'same-origin', cache: 'no-store' })
    .then(r => r.json().then(j => ({ ok: r.ok, ...j })));
  const ui = {};
  api('me').then(r => { if (!('user' in r)) return; offline = !!r.offline; if (offline) { user = null; store(null); wipe(); if (ui.draw) ui.draw(); return; }
    if (r.user) { const changed = !user || user.who !== r.user.who || user.role !== r.user.role || JSON.stringify(user.access) !== JSON.stringify(r.user.access);
      user = r.user; store(user); seed(user); if (changed && !again) reload(); else if (ui.draw) ui.draw(); }
    else if (user) { user = null; store(null); wipe(); if (!again) reload(); } }).catch(() => {});
  fetch('/api/content?e=settings', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(s => { if (!s) return;
    navData = withRequiredNav(Array.isArray(s.nav) && s.nav.length ? s.nav : fallback); bannerData = s.banner || null; applyRoles = (s.applications && s.applications.roles) || [];
    hiddenPages = Array.isArray(s.hiddenPages) ? s.hiddenPages : []; hideHomeSections(hiddenPages);
    root.style.setProperty('--nav-on', ACCENT); t(() => localStorage.setItem(NK, JSON.stringify({ nav: navData, accent: ACCENT, apply: applyRoles, hiddenPages })));
    if (ui.draw) ui.draw(); }).catch(() => {});

  const q = new URLSearchParams(location.search), qtype = (q.get('type') || '').toLowerCase(), wantLogin = q.get('login') === 'True' && q.get('dragon') === 'ok' && TYPES[qtype];
  const here = () => location.pathname.replace(/index\.html$/, '').replace(/\/$/, '') || '/';
  let spy = '';                                             // section currently in view on the Society page
  const navOn = h => { const u = new URL(h, location.origin), p = u.pathname.replace(/\/$/, '') || '/', cur = here();
    if (p === '/') return cur === '/' && (u.hash || '#top') === (spy || '#top');
    return cur === p || cur.startsWith(p + '/'); };
  const pills = () => navData.filter(x => !x.hidden).map(x => `<a href="${esc(x.href)}"${navOn(x.href) ? ' class="on" aria-current="page"' : ''}>${esc(labelFor(x))}</a>`).join('');
  const ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const tools = cls => { const n = user && user.newApplications ? `<i class="${cls}dot" title="${user.newApplications} new applications">${user.newApplications}</i>` : '';
    return `<button type="button" class="${cls}btn ${cls}icon" data-od="search" aria-label="Search the site" title="Search (Ctrl K)">${ICON}</button>`
      + (applyRoles.length && !user ? `<a class="${cls}btn ${cls}gold" href="/apply/">Apply</a>` : '')
      + (user ? `<button type="button" class="${cls}btn" data-od="me">${esc(user.name.split(' ')[0])} · ${esc(user.role.toUpperCase())}${n} ▾</button>` : `<button type="button" class="${cls}btn" data-od="staff">Staff sign in</button>`); };

  const CSS = `:host{all:initial}*{box-sizing:border-box;font-family:${FONT}}*{font-size:14px;line-height:1.35}
.bar{position:fixed;top:env(safe-area-inset-top,0px);left:0;right:0;height:48px;z-index:2147482000;display:flex;align-items:center;gap:8px;padding:0 10px;background:#060304;border-bottom:1px solid rgba(212,169,74,.28);color:#f3e9d6}
.nav{display:flex;gap:7px;align-items:center;overflow-x:auto;flex:1;min-width:0;scrollbar-width:none}.nav::-webkit-scrollbar{display:none}
.nav a{flex:none;font-weight:600;letter-spacing:.005em;color:#f6f1e8;text-decoration:none;white-space:nowrap;padding:8px 16px;border-radius:999px;background:radial-gradient(120% 140% at 50% 0%,#1d1611 0%,#0d0907 70%);box-shadow:inset 0 0 0 1px rgba(212,169,74,.16);transition:color .18s,box-shadow .18s}
.nav a:hover{color:#d4a94a;box-shadow:inset 0 0 0 1px rgba(212,169,74,.4)}.nav a.on{color:#f6f1e8;background:var(--nav-on,#a81d2c);box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}
button{cursor:var(--cur-pointer,pointer)}.t-btn{flex:none;display:inline-flex;align-items:center;gap:6px;background:transparent;color:#f3e9d6;border:1px solid rgba(243,233,214,.25);border-radius:999px;padding:7px 12px;white-space:nowrap;font-weight:600;text-decoration:none}
.t-btn:hover{border-color:#d4a94a;color:#d4a94a}.t-icon{padding:7px 9px}.t-gold{background:#d4a94a;color:#0e0608;border-color:#d4a94a}.t-gold:hover{color:#0e0608}.t-dot{font-style:normal;background:var(--nav-on,#a81d2c);color:#fff;border-radius:99px;padding:0 6px;font-size:11px}
.menu{position:fixed;right:8px;z-index:2147482001;width:min(330px,calc(100vw - 16px));max-height:calc(100dvh - 90px);overflow:auto;background:#0e0608;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);border-radius:14px;padding:14px;box-shadow:0 14px 48px #000c}
.who{display:grid;margin:0 0 10px}.who b{font-weight:600}.who span{color:#b49c9a;font-size:12px}.priv{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 12px}
.priv a{color:#f3e9d6;text-decoration:none;border:1px solid rgba(243,233,214,.18);padding:6px 10px;border-radius:999px}.priv a:hover{border-color:#d4a94a;color:#d4a94a}.priv a i{font-style:normal;color:var(--nav-on,#a81d2c);font-weight:600}
form{display:grid;gap:8px;margin:0}input{width:100%;background:#2a1117;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);border-radius:9px;padding:10px;font-size:15px}input:focus{outline:2px solid #d4a94a;outline-offset:1px}
.go,.out{background:#d4a94a;color:#0e0608;border:0;border-radius:9px;padding:10px;font-weight:600;width:100%}.out{background:none;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);margin-top:8px}
.err{color:#ff8585;margin:0}.ok{color:#5fd39a;margin:0}.note{color:#d4a94a;margin:0 0 8px}.hint{color:#b49c9a;font-size:12px;margin:0}
h4{margin:0 0 8px;color:#d4a94a;font-weight:600;letter-spacing:.06em;text-transform:uppercase;font-size:12px}
.scrim{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.72);display:grid;place-items:center;padding:16px}.scrim.top{place-items:start center;padding-top:min(14vh,120px)}
.dlg{width:min(380px,100%);background:#0e0608;color:#f3e9d6;border:1px solid rgba(212,169,74,.5);border-radius:18px;padding:22px}.dlg h3{margin:0 0 4px;font-size:22px;font-weight:600}.dlg p{margin:0 0 14px;color:#b49c9a}
.find{width:min(620px,100%);background:#0e0608;color:#f3e9d6;border:1px solid rgba(212,169,74,.5);border-radius:16px;overflow:hidden;box-shadow:0 20px 60px #000c}
.find input{border:0;border-bottom:1px solid rgba(243,233,214,.16);border-radius:0;background:none;padding:16px 18px;font-size:17px}.find input:focus{outline:0}
.res{max-height:min(56vh,440px);overflow:auto;padding:6px}.res a{display:block;padding:10px 12px;border-radius:10px;color:#f3e9d6;text-decoration:none}.res a.sel,.res a:hover{background:#2a1117}
.res small{display:block;color:#b49c9a;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.res em{font-style:normal;color:#d4a94a;font-size:11px;letter-spacing:.08em;text-transform:uppercase;margin-right:8px}.res p{color:#b49c9a;margin:14px 12px}
.sx-top-banner{position:fixed;top:calc(env(safe-area-inset-top,0px) + 48px);left:0;right:0;z-index:2147481900;background:#201709;color:#f3e9d6;padding:7px 14px;text-align:center;border-bottom:1px solid rgba(212,169,74,.35)}
.sx-top-banner a{color:#d4a94a;margin-left:10px}.sx-top-banner.crimson{background:#351017}.sx-top-banner.green{background:#10241b}.sx-top-banner.plain{background:#1a0b0f}
@media(max-width:600px){.bar{gap:5px;padding:0 6px}.nav{gap:5px}.nav a{font-size:13px;padding:8px 12px}.t-btn{font-size:12px;padding:7px 9px}}
@media print{.bar,.menu,.scrim,.sx-top-banner{display:none}}`;

  const start = () => {
    const host = document.createElement('div'); host.id = 'onediadem'; document.body.appendChild(host); const r = host.attachShadow({ mode: 'open' });
    const navEl = INLINE ? document.querySelector('[data-od-nav]') : null, acctEl = INLINE ? document.querySelector('[data-od-acct]') : null;
    const headEl = navEl ? navEl.closest('header') : null;
    let menu = !!(user && user.mustChange), err = '', okMsg = '', login = false, find = false, findQ = '', index = null, sel = 0, bannerEl = null, lastPills = '';
    const results = () => { if (!index) return null; const terms = findQ.toLowerCase().split(/\s+/).filter(Boolean); if (!terms.length) return index.filter(x => x.k === 'Page').slice(0, 8);
      return index.map(x => { const a = x.t.toLowerCase(), b = (x.x || '').toLowerCase(); let s = 0; for (const w of terms) { if (a.includes(w)) s += 3; else if (b.includes(w)) s += 1; else return null; } return { x, s }; })
        .filter(Boolean).sort((p, n) => n.s - p.s).slice(0, 12).map(o => o.x); };
    const resHtml = () => { const L = results(); if (!L) return '<p>Loading…</p>'; if (!L.length) return '<p>Nothing found. Try a shorter word.</p>'; sel = Math.min(sel, L.length - 1);
      return L.map((x, i) => `<a href="${esc(x.u)}" class="${i === sel ? 'sel' : ''}"><em>${esc(x.k)}</em>${esc(x.t)}${x.x && findQ ? `<small>${esc(x.x.slice(0, 140))}</small>` : ''}</a>`).join(''); };
    const menuTop = () => { const b = acctEl && acctEl.getBoundingClientRect(); return (b && b.bottom > 0 ? Math.round(b.bottom) + 10 : 56) + 'px'; };

    ui.draw = () => {
      // 1. pills + account buttons, either inside the page header or in the fixed bar
      let h = `<style>${CSS}</style>`;
      if (navEl) { const p = pills(); if (p !== lastPills) { navEl.innerHTML = p; lastPills = p; const on = navEl.querySelector('.on'); if (on) navEl.scrollTo({ left: on.offsetLeft - (navEl.clientWidth - on.offsetWidth) / 2 }); }
        if (acctEl) acctEl.innerHTML = tools('t-');
        if (bannerData && headEl) { if (!bannerEl) { bannerEl = document.createElement('div'); headEl.insertAdjacentElement('afterend', bannerEl); }
          bannerEl.className = 'sx-banner ' + (bannerData.tone || 'gold'); bannerEl.setAttribute('role', 'status');
          bannerEl.innerHTML = `<span>${esc(bannerData.text)}</span>${bannerData.link ? ` <a href="${esc(bannerData.link)}">${esc(bannerData.linkLabel || 'Details')} →</a>` : ''}`; }
        else if (bannerEl) { bannerEl.remove(); bannerEl = null; }
      } else {
        h += `<div class="bar"><nav class="nav" aria-label="Main">${pills()}</nav>${tools('t-')}</div>`;
        if (bannerData) h += `<div class="sx-top-banner ${esc(bannerData.tone || 'gold')}">${esc(bannerData.text)}${bannerData.link ? `<a href="${esc(bannerData.link)}">${esc(bannerData.linkLabel || 'Details')} →</a>` : ''}</div>`;
      }
      // 2. overlays
      if (user && menu) h += `<div class="menu" style="top:${menuTop()}"><p class="who"><b>${esc(user.name)}</b><span>${esc(user.title)} · ${esc(user.handle)}</span></p>
        <nav class="priv">${PRIVATE.filter(([p]) => user.access && user.access.includes(p)).map(([p, n]) => `<a href="/${p}/">${n}${p === 'applications' && user.newApplications ? ` <i>· ${user.newApplications} new</i>` : ''}</a>`).join('')}</nav>
        ${user.mustChange ? '<p class="note">You are using a first-time password. Choose your own now.</p>' : ''}<h4>Change password</h4>
        <form id="pw"><input name="current" type="password" placeholder="Current password" autocomplete="current-password" required><input name="next" type="password" placeholder="New password (12+ characters)" autocomplete="new-password" minlength="12" required>
        ${err ? `<p class="err">${esc(err)}</p>` : ''}${okMsg ? `<p class="ok">${esc(okMsg)}</p>` : ''}<button class="go">Update password</button></form><button class="out" id="out">Sign out</button></div>`;
      if (login && !user) h += `<div class="menu" style="top:${menuTop()}"><h4>Staff sign in</h4>${offline ? '<p class="err">Sign-in is unavailable until the site database is connected.</p>' : ''}
        <form id="login"><input name="login" placeholder="Handle, e.g. eb-07" autocomplete="username" autocapitalize="none" spellcheck="false" required><input name="password" type="password" placeholder="Password" autocomplete="current-password" required>
        ${err ? `<p class="err">${esc(err)}</p>` : ''}<button class="go">Sign in</button></form>${hiddenPages.includes('apply') ? '' : '<p class=\"hint\" style=\"margin-top:8px\">Want to join the team? <a href=\"/apply/\" style=\"color:#d4a94a\">Apply here</a>.</p>'}<button class="out" id="cancel">Cancel</button></div>`;
      if (wantLogin && !user && !login) h += `<div class="scrim"><form class="dlg" id="login"><h3>${TYPES[qtype]}</h3><p>OneDIADEM sign-in</p><input name="type" value="${qtype}" type="hidden"><input name="login" placeholder="Handle" autocomplete="username" autocapitalize="none" required><input name="password" type="password" placeholder="Password" autocomplete="current-password" required>${err ? `<p class="err">${esc(err)}</p>` : ''}<button class="go">Sign in</button></form></div>`;
      if (find) h += `<div class="scrim top" id="findscrim"><div class="find" role="dialog" aria-label="Search the site"><input id="findq" type="search" placeholder="Search committees, motions, training, pages…" value="${esc(findQ)}" autocomplete="off" spellcheck="false"><div class="res" id="res">${resHtml()}</div></div></div>`;
      const focusId = r.activeElement && r.activeElement.name, focusForm = r.activeElement && r.activeElement.form && r.activeElement.form.id, vals = [...r.querySelectorAll('form input')].map(i => [i.form.id + '.' + i.name, i.value]);
      r.innerHTML = h;
      vals.forEach(([k, v]) => { const [f, n] = k.split('.'), i = r.querySelector(`#${f} [name="${n}"]`); if (i && i.type !== 'hidden') i.value = v; });
      if (focusForm) { const i = r.querySelector(`#${focusForm} [name="${focusId}"]`); if (i) i.focus(); }
      if (find) { const i = r.getElementById('findq'); i.focus(); i.setSelectionRange(findQ.length, findQ.length); }
      if (!navEl) requestAnimationFrame(() => { const n = r.querySelector('.sx-top-banner'); root.style.setProperty('--od-h', (48 + (n ? n.getBoundingClientRect().height : 0)) + 'px'); });
    };
    const openFind = () => { find = true; menu = login = false; findQ = ''; sel = 0; ui.draw();
      if (!index) fetch('/api/content?e=search').then(x => x.json()).then(j => { index = Array.isArray(j) ? j : []; if (find) r.getElementById('res').innerHTML = resHtml(); }).catch(() => { index = []; }); };
    const act = a => { if (a === 'me') { menu = !menu; login = false; ui.draw(); } else if (a === 'staff') { login = !login; menu = false; err = ''; ui.draw(); if (login) { const i = r.querySelector('#login input'); if (i) i.focus(); } } else if (a === 'search') openFind(); };
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-od-acct] [data-od]'); if (b) act(b.dataset.od); });
    r.addEventListener('click', e => { if (e.target.id === 'findscrim') { find = false; return ui.draw(); }
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.od) act(b.dataset.od); else if (b.id === 'cancel') { login = false; err = ''; ui.draw(); }
      else if (b.id === 'out') api('logout', {}).catch(() => {}).finally(() => { store(null); wipe(); reload(); }); });
    r.addEventListener('input', e => { if (e.target.id === 'findq') { findQ = e.target.value; sel = 0; r.getElementById('res').innerHTML = resHtml(); } });
    r.addEventListener('keydown', e => { if (e.target.id !== 'findq') return; const L = results() || [];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % Math.max(L.length, 1); r.getElementById('res').innerHTML = resHtml(); const s = r.querySelector('.res .sel'); if (s) s.scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter' && L[sel]) { find = false; ui.draw(); location.href = L[sel].u; } });
    r.addEventListener('submit', async e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); err = ''; okMsg = '';
      try { if (e.target.id === 'login') { const j = await api('login', { login: d.login, password: d.password, type: d.type || '' });
          if (!j.ok) { err = j.error || 'Sign-in failed.'; return ui.draw(); }
          store(j.user); user = j.user; seed(user); t(() => sessionStorage.setItem('od.rl', '1')); if (wantLogin) location.replace('/'); else location.reload(); }
        else { const j = await api('password', { current: d.current, next: d.next }); if (!j.ok) { err = j.error || 'Could not update.'; return ui.draw(); }
          user = { ...j.user, newApplications: user.newApplications }; store(user); okMsg = 'Password updated.'; menu = true; r.querySelectorAll('#pw input').forEach(i => { i.value = ''; }); ui.draw(); } }
      catch { err = 'Could not reach the account service.'; ui.draw(); } });
    addEventListener('keydown', e => { if (e.key === 'Escape' && (menu || login || find)) { menu = login = find = false; ui.draw(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); find ? (find = false, ui.draw()) : openFind(); } });
    // Highlight the pill for the section in view on the Society page.
    if (here() === '/') { let tick = 0; const scan = () => { tick = 0; const off = (headEl ? headEl.getBoundingClientRect().bottom : 60) + 40; let best = '#top';
        navData.forEach(x => { const u = new URL(x.href, location.origin); if ((u.pathname.replace(/\/$/, '') || '/') !== '/' || !u.hash || u.hash === '#top') return;
          const el = t(() => document.getElementById(decodeURIComponent(u.hash.slice(1)))); if (el && el.offsetParent !== null && el.getBoundingClientRect().top <= off) best = u.hash; });
        if (best !== spy) { spy = best; ui.draw(); } };
      addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(scan); }, { passive: true }); addEventListener('hashchange', () => setTimeout(scan, 60)); setTimeout(scan, 300); }
    ui.draw(); new MutationObserver(() => { lastPills = ''; ui.draw(); }).observe(root, { attributes: true, attributeFilter: ['lang'] });
  };
  const mountAssistant = () => {
    if (/^\/(admin|sessions|placards|registrations|applications|ai)(\/|$)/.test(location.pathname) || !document.body || document.getElementById('diadem-ai-host')) return;
    const host = document.createElement('div'); host.id = 'diadem-ai-host'; document.body.appendChild(host);
    const sh = host.attachShadow({ mode: 'open' }); let opened = false, busy = false, error = '', history = [];
    const style = document.createElement('style'); style.textContent = `
      :host{font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif;color:#f7f0e7}*{box-sizing:border-box}
      .launch{position:fixed;right:22px;bottom:22px;z-index:10000;border:1px solid #d8263b;background:#d8263b;color:#fff;border-radius:999px;padding:12px 16px;font:600 14px/1.1 Inter,system-ui,sans-serif;box-shadow:0 8px 26px #0007;cursor:var(--cur-pointer,pointer)}
      .launch:hover,.launch:focus-visible{outline:2px solid #fff;outline-offset:3px}
      .panel{position:fixed;right:22px;bottom:80px;z-index:10000;width:min(380px,calc(100vw - 28px));height:min(540px,calc(100dvh - 112px));display:flex;flex-direction:column;background:#170f12;border:1px solid #513a40;border-radius:16px;box-shadow:0 18px 55px #0009;overflow:hidden}
      .head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-bottom:1px solid #513a40}.head b{font-size:15px}.head p{margin:4px 0 0;color:#c7b9ba;font-size:12px;line-height:1.4}.head button,.clear{background:transparent;color:#e5d9d4;border:1px solid #60494d;border-radius:7px;padding:7px 10px;cursor:var(--cur-pointer,pointer);font:inherit}.head button:hover,.clear:hover{border-color:#d8263b}
      .messages{flex:1;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px}.msg{max-width:92%;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;font-size:13px;border-radius:12px;padding:10px 12px}.user{align-self:flex-end;background:#342126;border:1px solid #59343e}.model{align-self:flex-start;background:#21181a;border:1px solid #443438}.hint{align-self:center;color:#c7b9ba;font-size:12px;line-height:1.5;text-align:center;padding:8px 16px}.error{color:#ffd2d4;font-size:12px;padding:8px 12px;border-top:1px solid #52373d}.form{display:flex;gap:8px;padding:12px;border-top:1px solid #513a40}.form input{min-width:0;flex:1;background:#0f090b;border:1px solid #60494d;color:#fff;border-radius:8px;padding:10px 11px;font:inherit}.form input:focus{outline:2px solid #d8263b;outline-offset:1px}.form button{border:0;background:#d8263b;color:#fff;border-radius:8px;padding:0 13px;font:600 13px Inter,system-ui,sans-serif;cursor:var(--cur-pointer,pointer)}.form button:disabled{opacity:.55;cursor:var(--cur-wait,wait)}.bottom{display:flex;justify-content:flex-end;padding:0 12px 12px}.bottom button{font-size:11px}
      @media(max-width:520px){.launch{right:14px;bottom:14px;padding:11px 14px}.panel{right:10px;bottom:70px;width:calc(100vw - 20px);height:min(560px,calc(100dvh - 86px))}}
      @media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
    `; sh.appendChild(style);
    const escText = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const draw = () => {
      sh.querySelectorAll('.ui').forEach(x=>x.remove()); const ui=document.createElement('div');ui.className='ui';
      ui.innerHTML=`${opened?`<section class="panel" role="dialog" aria-label="DIADEM.ai chat"><header class="head"><div><b>DIADEM.ai</b><p>Ask about DIADEM, Model UN, debate or training.</p></div><button type="button" data-close aria-label="Close chat">Close</button></header><div class="messages" aria-live="polite">${history.length?history.map(m=>`<div class="msg ${m.role==='user'?'user':'model'}">${escText(m.text)}</div>`).join(''):'<div class="hint">Ask a question to get started. Responses are based on public DIADEM information.</div>'}</div>${error?`<div class="error" role="alert">${escText(error)}</div>`:''}<form class="form"><input name="message" aria-label="Your message" placeholder="Type a question…" maxlength="6000" ${busy?'disabled':''} required><button type="submit" ${busy?'disabled':''}>${busy?'…':'Send'}</button></form><div class="bottom"><button class="clear" type="button" data-clear>Clear chat</button></div></section>`:''}<button type="button" class="launch" aria-label="${opened?'Close':'Open'} DIADEM.ai assistant" aria-expanded="${opened}" data-toggle>${opened?'Close chat':'DIADEM.ai'}</button>`;
      sh.appendChild(ui);
      ui.querySelector('[data-toggle]')?.addEventListener('click',()=>{opened=!opened;error='';draw();if(opened)sh.querySelector('input[name="message"]')?.focus()});
      ui.querySelector('[data-close]')?.addEventListener('click',()=>{opened=false;draw()});
      ui.querySelector('[data-clear]')?.addEventListener('click',()=>{history=[];error='';draw();sh.querySelector('input[name="message"]')?.focus()});
      ui.querySelector('form')?.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const input=e.target.elements.message,text=String(input.value||'').trim();if(!text)return;history.push({role:'user',text});history=history.slice(-16);error='';busy=true;draw();
        try{const r=await fetch('/api/ai',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({messages:history})});let j={};try{j=await r.json()}catch{}if(!r.ok)throw new Error(j.error||'DIADEM.ai could not answer right now.');history.push({role:'model',text:j.reply||'No response was returned.'});history=history.slice(-16)}catch(x){error=x.message||'DIADEM.ai could not answer right now.'}finally{busy=false;draw();const box=sh.querySelector('.messages');if(box)box.scrollTop=box.scrollHeight;if(opened)sh.querySelector('input[name="message"]')?.focus()}
      });
    };
    draw();
  };
  const boot = () => { start(); mountAssistant(); };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', boot) : boot();
})();
