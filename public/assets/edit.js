/* In-place editing for the Secretariat (SG). The site looks and works as usual; with "Edit site" on, hovering (or tapping) a block,
   committee, document, training module or line of text shows Edit / Add / Duplicate / Move / Delete. Everything saves through
   the same /api/admin endpoints the Admin page uses, so the server still decides who may change what. */
(() => {
  if (window.ODEdit) return;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const A = (e, extra = '') => '/api/admin?e=' + e + extra;
  const api = async (url, method = 'GET', body) => {
    const r = await fetch(url, { method, credentials: 'same-origin', cache: 'no-store', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That did not work. Try again.'); return j; };
  const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v); }
    kids.flat().forEach(c => n.append(c instanceof Node ? c : document.createTextNode(c ?? ''))); return n; };
  const hoverDevice = matchMedia('(hover:hover)').matches;
  let on = false, host, R, hot = null, bar = null, outline = null, dock = null, raf = 0, mo = null, pinned = false;

  const loadBlocks = () => window.DIADEM_BLOCKS ? Promise.resolve(window.DIADEM_BLOCKS) : new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/assets/blocks.js'; s.onload = () => ok(window.DIADEM_BLOCKS); s.onerror = () => no(new Error('Could not load the page blocks.')); document.head.appendChild(s); });
  const remember = o => { try { sessionStorage.setItem('od.edit.open', JSON.stringify(o)); } catch {} };

  // ---------- uploads ----------
  const upload = async file => {
    if (file.size > 4 * 1024 * 1024) throw new Error('Files must be under 4 MB.');
    const s = await api('/api/files', 'POST', { name: file.name, type: file.type, size: file.size, public: true });
    for (let i = 0; i < s.chunks; i++) { const blob = file.slice(i * s.chunkSize, Math.min(file.size, (i + 1) * s.chunkSize));
      const r = await fetch('/api/files?id=' + s.id + '&part=' + i, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream' }, body: blob }); if (!r.ok) throw new Error('Upload failed. Try again.'); }
    await api('/api/files?id=' + s.id + '&part=complete', 'POST', {}); return '/api/files/' + s.id; };

  // ---------- generic form builder (field specs: [key, label, type, options]) ----------
  const buildFields = (fields, data = {}) => {
    const wrap = el('div', { class: 'ff' }), getters = [];
    fields.forEach(f => { const [k, label, type, opt] = f, v = data[k], row = el('div', { class: 'f' }); let get; const lab = () => el('label', {}, label);
      if (type === 'bool') { const i = el('input', { type: 'checkbox' }); i.checked = !!v; row.append(el('label', { class: 'cb' }, i, ' ' + label)); get = () => i.checked; }
      else if (type === 'select') { const s = el('select'); (opt || []).forEach(o => { const [val, text] = Array.isArray(o) ? o : [o, o], op = el('option', { value: val }, text); if (String(v ?? (Array.isArray(opt[0]) ? opt[0][0] : opt[0])) === String(val)) op.selected = true; s.append(op); }); row.append(lab(), s); get = () => s.value; }
      else if (['area', 'md', 'lines'].includes(type)) { const t = el('textarea', { rows: type === 'md' ? 8 : type === 'lines' ? 5 : 3 }); t.value = type === 'lines' ? (Array.isArray(v) ? v.join('\n') : v || '') : v || ''; row.append(lab(), t);
        get = () => type === 'lines' ? t.value.split('\n').map(s => s.trim()).filter(Boolean) : t.value; }
      else if (['image', 'img', 'file'].includes(type)) { const i = el('input', { type: 'text', placeholder: type === 'file' ? 'Upload a file or paste a link' : 'Upload a picture or paste a link' }); i.value = v || '';
        const pv = el('img', { alt: '', class: 'pv' }), show = () => { const s = i.value.trim(); pv.hidden = type === 'file' || !s; if (!pv.hidden) pv.src = s.startsWith('/api/files/') ? s + '?w=240' : s; }; show(); i.addEventListener('change', show);
        const msg = el('small', { class: 'hint' }), fi = el('input', { type: 'file', hidden: true, accept: type === 'file' ? '' : 'image/png,image/jpeg,image/webp,image/avif,image/gif' });
        fi.addEventListener('change', async () => { const file = fi.files[0]; if (!file) return; msg.textContent = 'Uploading…'; try { i.value = await upload(file); msg.textContent = 'Uploaded.'; show(); } catch (e) { msg.textContent = e.message; } });
        row.append(lab(), pv, el('div', { class: 'row' }, i, el('label', { class: 'btn sm' }, 'Upload', fi)), msg); get = () => i.value.trim(); }
      else if (type === 'pagepick') { const sel = el('select'); (opt || []).forEach(([val, text]) => sel.append(el('option', { value: val }, text))); row.append(lab(), sel);
        sel.addEventListener('change', () => { const inputs = [...wrap.querySelectorAll('input[type=text]')], prev = inputs[inputs.length - 1]; if (prev && sel.value) { prev.value = sel.value; prev.dispatchEvent(new Event('change')); } }); get = () => ''; }
      else if (type === 'list' || type === 'facts') { const sub = type === 'facts' ? [['0', 'Label', 'text'], ['1', 'Value', 'text']] : opt, box = el('div', { class: 'list' }), rows = [];
        const add = rd => { const b = buildFields(sub, rd), r = el('div', { class: 'lr' }, b.el); r._get = b.get;
          const mv = d => () => { const sib = d < 0 ? r.previousElementSibling : r.nextElementSibling; if (sib) d < 0 ? box.insertBefore(r, sib) : box.insertBefore(sib, r); };
          r.append(el('div', { class: 'lrb' }, el('button', { type: 'button', class: 'btn sm', title: 'Move up', onclick: mv(-1) }, '↑'), el('button', { type: 'button', class: 'btn sm', title: 'Move down', onclick: mv(1) }, '↓'), el('button', { type: 'button', class: 'btn sm bad', title: 'Remove', onclick: () => r.remove() }, 'Remove'))); box.append(r); };
        (Array.isArray(v) ? v : []).forEach(x => add(type === 'facts' ? { 0: x && x[0], 1: x && x[1] } : x || {}));
        row.append(lab(), box, el('button', { type: 'button', class: 'btn sm', onclick: () => add({}) }, '+ Add another'));
        get = () => [...box.children].map(r => type === 'facts' ? [r._get()[0] || '', r._get()[1] || ''] : r._get()); }
      else { const i = el('input', { type: type === 'num' ? 'number' : type === 'datetime' ? 'datetime-local' : 'text', placeholder: type === 'link' ? 'https://… or /page/' : '' }); i.value = v ?? ''; row.append(lab(), i); get = () => type === 'num' ? (parseInt(i.value) || 0) : i.value; }
      getters.push([k, get]); wrap.append(row); });
    return { el: wrap, get: () => Object.fromEntries(getters.map(([k, g]) => [k, g()])) }; };

  // ---------- dialogs ----------
  const scrim = (title, ...body) => { const d = el('div', { class: 'scrim' }), box = el('div', { class: 'dlg', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }); d.append(box);
    const close = () => { d.remove(); removeEventListener('keydown', esc_); }, esc_ = e => { if (e.key === 'Escape') close(); };
    box.append(el('div', { class: 'dh' }, el('b', {}, title), el('button', { class: 'x', type: 'button', 'aria-label': 'Close', onclick: close }, '×')), ...body); R.append(d); addEventListener('keydown', esc_); return { d, box, close }; };
  const openForm = ({ title, fields, data, onSave, saveLabel = 'Save', note, danger }) => {
    const form = buildFields(fields, data || {}), err = el('p', { class: 'err', hidden: true }), save = el('button', { type: 'button', class: 'btn gold' }, saveLabel), cancel = el('button', { type: 'button', class: 'btn' }, 'Cancel');
    const m = scrim(title, ...(note ? [el('p', { class: 'hint' }, note)] : []), form.el, err, el('div', { class: 'df' }, ...(danger ? [el('button', { type: 'button', class: 'btn bad', onclick: async () => { if (danger.confirm && !confirm(danger.confirm)) return; try { await danger.fn(); m.close(); } catch (e) { err.hidden = false; err.textContent = e.message; } } }, danger.label)] : []), el('span', { class: 'sp' }), cancel, save));
    cancel.onclick = m.close;
    save.onclick = async () => { err.hidden = true; save.disabled = true; try { await onSave(form.get()); m.close(); } catch (e) { err.hidden = false; err.textContent = e.message; save.disabled = false; } };
    const first = m.box.querySelector('input:not([type=file]),textarea,select'); if (first) first.focus({ preventScroll: true }); return m; };
  const pick = (title, options, onPick) => { const grid = el('div', { class: 'pick' }); const m = scrim(title, grid);
    options.forEach(o => grid.append(el('button', { type: 'button', class: 'pk', onclick: () => { m.close(); onPick(o.key); } }, el('span', { class: 'ic' }, o.icon || '+'), el('b', {}, o.label), el('small', {}, o.hint || '')))); };
  const fail = e => { const m = scrim('That did not work', el('p', { class: 'err' }, e.message || String(e)), el('div', { class: 'df' }, el('span', { class: 'sp' }), el('button', { class: 'btn', onclick: () => m.close() }, 'OK'))); };

  // ---------- page blocks ----------
  const pageCtx = () => { const m = document.querySelector('[data-oe-page]'); return m ? { id: +m.dataset.oePage, slug: m.dataset.oeSlug } : null; };
  const loadPage = async id => { const p = (await api(A('pages'))).find(x => x.id === id); if (!p) throw new Error('This page could not be found.'); p.data = p.data || {}; p.data.blocks = p.data.blocks || []; return p; };
  const savePage = p => api(A('pages', '&id=' + p.id), 'PUT', { title: p.title, slug: p.slug, data: { description: p.data.description || '', blocks: p.data.blocks }, published: p.published, sort: p.sort });
  const pickBlock = async onPick => { const BL = await loadBlocks(); pick('Add a block', Object.entries(BL.TYPES).map(([key, t]) => ({ key, label: t.label, icon: t.icon, hint: t.hint })), onPick); };
  const insertBlock = async (type, at) => { const BL = await loadBlocks(), ctx = pageCtx(), p = await loadPage(ctx.id); p.data.blocks.splice(at, 0, { type, ...BL.TYPES[type].make() }); await savePage(p); remember({ k: 'block', i: at }); location.reload(); };
  const blockAct = async (act, t) => { const ctx = pageCtx(); if (!ctx) return; const i = +t.el.dataset.oeI, p = await loadPage(ctx.id), B = p.data.blocks, BL = await loadBlocks();
    if (act === 'edit') { const b = B[i], T = BL.TYPES[b.type]; if (!T) return; return openForm({ title: 'Edit ' + T.label.toLowerCase(), fields: T.fields, data: b, onSave: async v => { B[i] = { type: b.type, ...v }; await savePage(p); location.reload(); } }); }
    if (act === 'add') return pickBlock(type => insertBlock(type, i + 1).catch(fail));
    if (act === 'dup') { B.splice(i + 1, 0, JSON.parse(JSON.stringify(B[i]))); await savePage(p); remember({ k: 'block', i: i + 1 }); return location.reload(); }
    if (act === 'up' || act === 'down') { const j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= B.length) return; [B[i], B[j]] = [B[j], B[i]]; await savePage(p); return location.reload(); }
    if (act === 'del') { if (!confirm('Delete this block?')) return; B.splice(i, 1); await savePage(p); return location.reload(); } };
  const pageSettings = async () => { const ctx = pageCtx(); if (!ctx) return; const p = await loadPage(ctx.id), s = await api(A('settings')), path = '/' + p.slug + '/', inMenu = (s.nav || []).some(x => String(x.href).replace(/\/+$/, '') === '/' + p.slug);
    openForm({ title: 'Page settings', fields: [['title', 'Page title', 'text'], ['slug', 'Path (use / for sub-pages, e.g. guides/chairs)', 'text'], ['description', 'Short description (for search engines)', 'area'], ['published', 'Published (visible to everyone)', 'bool'], ['menu', 'Show in the top menu', 'bool']], data: { title: p.title, slug: p.slug, description: p.data.description, published: p.published, menu: inMenu },
      onSave: async v => { const oldSlug = p.slug; p.title = v.title; p.slug = v.slug; p.data.description = v.description; p.published = v.published; await savePage(p);
        const fresh = await loadPage(p.id); await syncMenu(s, oldSlug, fresh.slug, fresh.title, v.menu); location.href = '/' + fresh.slug + '/'; },
      danger: { label: 'Delete this page', confirm: 'Delete "' + p.title + '" for good? Visitors will no longer be able to open ' + path, fn: async () => { await api(A('pages', '&id=' + p.id), 'DELETE'); location.href = '/'; } } }); };
  const syncMenu = async (s, oldSlug, slug, title, want) => { const href = '/' + slug + '/', nav = (s.nav || []).filter(x => String(x.href).replace(/\/+$/, '') !== '/' + oldSlug && String(x.href).replace(/\/+$/, '') !== '/' + slug);
    const had = (s.nav || []).find(x => String(x.href).replace(/\/+$/, '') === '/' + oldSlug); const next = want ? [...nav, { ...(had || { label: String(title).slice(0, 40) }), href, hidden: false }] : nav;
    if (JSON.stringify(next) !== JSON.stringify(s.nav)) await api(A('settings'), 'PUT', { nav: next }); };
  const newPage = async () => { const BL = await loadBlocks(), tpl = Object.entries(BL.TEMPLATES || {});
    openForm({ title: 'New page', note: 'Pick any path. Use / to put it in a sub-folder, for example guides/chairs becomes /guides/chairs/.', fields: [['title', 'Page title', 'text'], ['slug', 'Path', 'text'], ['tpl', 'Start from', 'select', tpl.map(([k, t]) => [k, t.label])], ['menu', 'Add it to the top menu', 'bool']], data: { menu: true, tpl: 'blank' }, saveLabel: 'Create page',
      onSave: async v => { if (!v.title.trim()) throw new Error('Give the page a title.'); const blocks = ((BL.TEMPLATES[v.tpl] || BL.TEMPLATES.blank).blocks)();
        blocks.forEach(b => { if (b.type === 'hero' && b.title === 'Page title') b.title = v.title.trim(); });
        const made = await api(A('pages'), 'POST', { title: v.title.trim(), slug: v.slug.trim() || v.title, data: { description: '', blocks }, published: true, sort: 0 }), page = (await api(A('pages'))).find(x => x.id === made.id);
        if (!page) throw new Error('The page was created but could not be opened.'); if (v.menu) await syncMenu(await api(A('settings')), page.slug, page.slug, page.title, true); location.href = '/' + page.slug + '/'; } }); };
  const menuEditor = async () => { const s = await api(A('settings'));
    openForm({ title: 'Top menu', note: 'Rename, reorder, hide or add links. Training, Notices and Sessions always stay in the menu.', fields: [['nav', 'Menu items', 'list', [['label', 'Text', 'text'], ['href', 'Link', 'link'], ['hidden', 'Hide this item', 'bool']]]], data: { nav: s.nav || [] },
      onSave: async v => { const by = Object.fromEntries((s.nav || []).map(x => [x.href, x])); await api(A('settings'), 'PUT', { nav: v.nav.filter(x => x.label && x.href).map(x => ({ ...(by[x.href] || {}), label: x.label, href: x.href, hidden: !!x.hidden })) }); location.reload(); } }); };

  // ---------- committees, documents, training modules ----------
  const COM = [['ab', 'Abbreviation', 'text'], ['slug', 'Page path / subdirectory', 'text'], ['name', 'Full name', 'text'], ['sub', 'Subtitle', 'text'], ['tag', 'Committee type', 'text'], ['img', 'Card front picture', 'img'], ['imgBack', 'Card back picture (optional; without it the back shows the committee details)', 'img'], ['imgAlt', 'Front picture description (for screen readers)', 'text'], ['lede', 'Introduction', 'area'], ['blurb', 'Card summary', 'area'], ['meta', 'Level / format', 'text'], ['about', 'About the committee', 'md'], ['doesTitle', 'What this section is called', 'text'], ['does', 'What it does (one point per line)', 'lines'], ['runs', 'How it runs', 'md'], ['prep', 'What to prepare (one point per line)', 'lines'], ['topics', 'Agenda / debate topics (one per line)', 'lines'], ['facts', 'Quick facts', 'facts'], ['extra', 'Additional notes', 'area'], ['hidden', 'Hide from public list', 'bool'], ['sort', 'Display order', 'num']];
  const KINDS = {
    committee: { e: 'committees', label: 'committee', fields: COM, name: r => r.name, copy: r => ({ ...r, id: undefined, ab: (r.ab || '') + ' 2', slug: (r.slug || '') + '-2', name: (r.name || '') + ' (copy)', sort: (r.sort || 0) + 5 }), fresh: { hidden: false } },
    doc: { e: 'docs', label: 'document', fields: [['title', 'Title', 'text'], ['kicker', 'Section label', 'text'], ['version', 'Version line', 'text'], ['body', 'Document text (markdown)', 'md'], ['published', 'Published', 'bool'], ['sort', 'Order', 'num']], name: r => r.title, copy: r => ({ ...r, id: undefined, title: r.title + ' (copy)', sort: (r.sort || 0) + 5 }), fresh: { published: true } },
    training: { e: 'training', label: 'training module', fields: [['track', 'Track', 'text'], ['title', 'Title', 'text'], ['summary', 'Summary', 'text'], ['body', 'Module content (markdown)', 'md'], ['sort', 'Order', 'num']], name: r => r.title, copy: r => ({ ...r, id: undefined, title: r.title + ' (copy)', sort: (r.sort || 0) + 5 }), fresh: {} } };
  const rowAct = async (act, kind, id) => { const K = KINDS[kind], rows = await api(A(K.e)), r = rows.find(x => x.id === id);
    const form = (title, data, save, danger) => openForm({ title, fields: K.fields, data, onSave: save, danger });
    if (act === 'edit' && r) return form('Edit ' + K.label, r, async v => { await api(A(K.e, '&id=' + id), 'PUT', { ...r, ...v }); if (kind === 'committee' && v.slug && v.slug !== r.slug && location.pathname.startsWith('/committees/') && location.pathname !== '/committees/') location.href = '/committees/' + v.slug.replace(/^\/+|\/+$/g, '') + '/'; else location.reload(); },
      { label: 'Delete ' + K.label, confirm: 'Delete "' + K.name(r) + '"? This cannot be undone here.', fn: async () => { await api(A(K.e, '&id=' + id), 'DELETE'); location.href = kind === 'committee' ? '/committees/' : location.pathname; } });
    if (act === 'dup' && r) return form('Add another ' + K.label, K.copy(r), async v => { await api(A(K.e), 'POST', v); location.reload(); });
    if (act === 'hide' && r) { await api(A(K.e, '&id=' + id), 'PUT', { ...r, hidden: !r.hidden }); return location.reload(); }
    if (act === 'del' && r) { if (!confirm('Delete "' + K.name(r) + '"?')) return; await api(A(K.e, '&id=' + id), 'DELETE'); return location.reload(); }
    if ((act === 'up' || act === 'down') && r) { const i = rows.findIndex(x => x.id === id), j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]];
      await Promise.all(rows.map((x, n) => (x.sort !== (n + 1) * 10 ? api(A(K.e, '&id=' + x.id), 'PUT', { ...x, sort: (n + 1) * 10 }) : null))); return location.reload(); } };
  const addRow = async kind => { const K = KINDS[kind], rows = await api(A(K.e)); openForm({ title: 'Add ' + K.label, fields: K.fields, data: { ...K.fresh, sort: ((rows[rows.length - 1] || {}).sort || 0) + 10 }, saveLabel: 'Add', onSave: async v => { await api(A(K.e), 'POST', v); location.reload(); } }); };

  // ---------- text on the Society page ----------
  const lang = () => (window.OD_LANG && window.OD_LANG()) || 'en-GB';
  const textEdit = async t => { const key = t.el.dataset.i18n || t.el.dataset.split, lg = lang(), s = await api(A('settings')), text = s.text || {}, cur = (text[lg] || {})[key];
    openForm({ title: 'Edit text', note: 'Changes this wording on the page for ' + lg + ' visitors.', fields: [['v', 'Text', 'area']], data: { v: cur !== undefined ? cur : t.el.textContent.trim() },
      onSave: async d => { text[lg] = { ...(text[lg] || {}), [key]: d.v }; await api(A('settings'), 'PUT', { text }); window.OD_TEXT = text; dispatchEvent(new Event('od:text')); },
      danger: cur !== undefined ? { label: 'Back to original', fn: async () => { delete text[lg][key]; await api(A('settings'), 'PUT', { text }); window.OD_TEXT = text; dispatchEvent(new Event('od:text')); } } : null }); };

  // ---------- clipboard: copy, cut and paste blocks, committees, documents and training modules (kept in this browser, and copied as text so it also travels between devices) ----------
  const CLIPKINDS = ['block', 'committee', 'doc', 'training'], CK = 'od.clip', LBL = { block: 'block', committee: 'committee', doc: 'document', training: 'module' };
  const clipGet = () => { try { const j = JSON.parse(localStorage.getItem(CK) || 'null'); return j && j.diadem === 1 && CLIPKINDS.includes(j.kind) && j.data && typeof j.data === 'object' ? j : null; } catch { return null; } };
  const clipPut = (kind, data, name) => { const j = { diadem: 1, kind, name: String(name || '').slice(0, 80), data, at: Date.now() };
    try { localStorage.setItem(CK, JSON.stringify(j)); } catch { throw new Error('This browser would not let the site keep a clipboard.'); }
    try { navigator.clipboard && navigator.clipboard.writeText(JSON.stringify(j)).catch(() => {}); } catch {} if (dock) drawDock(); if (hot) { const t = hot; setHot(null); setHot(t); } };
  const toast = m => { if (!R) return; R.querySelectorAll('.toast').forEach(x => x.remove()); const d = el('div', { class: 'toast', role: 'status' }, m); R.append(d); setTimeout(() => d.remove(), 2800); };
  const clipTarget = t => { const e = t && t.el && t.el.closest ? t.el.closest('[data-oe]') : null; return e && CLIPKINDS.includes(e.dataset.oe) ? { el: e, kind: e.dataset.oe } : null; };
  const slugOf = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const uniqueCommittee = (d, rows) => { const slugs = new Set(rows.map(r => r.slug)), abs = new Set(rows.map(r => r.ab)), names = new Set(rows.map(r => r.name));
    const base = slugOf(d.slug || d.ab || d.name) || 'committee'; let slug = base, n = 2; while (slugs.has(slug)) slug = base + '-' + n++;
    const ab0 = String(d.ab || 'NEW').slice(0, 20); let ab = ab0; n = 2; while (abs.has(ab)) ab = ab0 + ' ' + n++;
    d.slug = slug; d.ab = ab; if (names.has(d.name)) d.name = d.name + ' (copy)'; };
  const clipAct = async (act, t) => { const ct = clipTarget(t) || (CLIPKINDS.includes(t.kind) ? t : null);
    if (act === 'paste') return pasteClip(ct);
    if (!ct) throw new Error('Select a block, committee, document or module first.');
    if (ct.kind === 'block') { const ctx = pageCtx(); if (!ctx) return; const i = +ct.el.dataset.oeI, p = await loadPage(ctx.id), b = p.data.blocks[i], BL = await loadBlocks(); if (!b) return;
      clipPut('block', JSON.parse(JSON.stringify(b)), (BL.TYPES[b.type] || {}).label || 'block');
      if (act === 'cut') { p.data.blocks.splice(i, 1); await savePage(p); return location.reload(); } return toast('Copied. Press Paste on any page to add it there.'); }
    const K = KINDS[ct.kind], rows = await api(A(K.e)), r = rows.find(x => x.id === +ct.el.dataset.oeId); if (!r) return;
    const { id, ...rest } = r; clipPut(ct.kind, rest, K.name(r));
    if (act === 'cut') { if (!confirm('Cut “' + K.name(r) + '”? It leaves the site now, and Paste puts it back.')) return; await api(A(K.e, '&id=' + r.id), 'DELETE'); return location.reload(); }
    toast('Copied “' + K.name(r) + '”.'); };
  const readClip = async () => { let c = clipGet();
    if (!c && navigator.clipboard && navigator.clipboard.readText) { try { const j = JSON.parse(await navigator.clipboard.readText()); if (j && j.diadem === 1 && CLIPKINDS.includes(j.kind) && j.data && typeof j.data === 'object') c = j; } catch {} } return c; };
  const pasteClip = async ct => { const c = await readClip(); if (!c) throw new Error('Nothing copied yet. Hover a block, committee, document or module and press Copy or Cut.');
    if (c.kind === 'block') { const ctx = pageCtx(); if (!ctx) throw new Error('Open a custom page to paste a block into it.'); const BL = await loadBlocks(); if (!BL.TYPES[c.data.type]) throw new Error('This site does not know that kind of block.');
      const p = await loadPage(ctx.id), at = ct && ct.kind === 'block' ? +ct.el.dataset.oeI + 1 : p.data.blocks.length; p.data.blocks.splice(at, 0, JSON.parse(JSON.stringify(c.data))); await savePage(p); remember({ k: 'block', i: at }); return location.reload(); }
    const K = KINDS[c.kind]; if (!document.querySelector(`[data-oe-add="${c.kind}"],[data-oe="${c.kind}"]`)) throw new Error(`There is no list of ${LBL[c.kind]}s on this page. Open the page that lists them, then paste.`);
    const rows = await api(A(K.e)), d = { ...c.data }; delete d.id; const at = ct && ct.kind === c.kind ? rows.find(x => x.id === +ct.el.dataset.oeId) : null;
    if (c.kind === 'committee') uniqueCommittee(d, rows); else if (rows.some(x => x.title === d.title)) d.title = d.title + ' (copy)';
    d.sort = at ? (at.sort || 0) + 5 : Math.max(0, ...rows.map(x => x.sort || 0)) + 10; await api(A(K.e), 'POST', d); location.reload(); };

  // ---------- built-in page paths ----------
  const PAGE_LABELS = { training: 'Training', notices: 'Notices', sessions: 'Sessions', allotments: 'Allotments', apply: 'Apply', committees: 'Committees', placards: 'Placards', registrations: 'Registrations', applications: 'Applications', ai: 'DIADEM.ai', admin: 'Admin' };
  const pathsEditor = async () => { const s = await api(A('settings')), cur = s.paths || {};
    openForm({ title: 'Page paths', note: 'Move a built-in page to a new address, for example typing "updates" next to Notices puts it at /updates/. Leave a box empty to keep the default. The old address redirects, and the menu and every link follow automatically. Custom pages and committees keep their own path in their settings.',
      fields: Object.entries(PAGE_LABELS).map(([k, l]) => ['p_' + k, `${l} (default /${k}/)`, 'text']), data: Object.fromEntries(Object.keys(PAGE_LABELS).map(k => ['p_' + k, cur[k] || ''])), saveLabel: 'Save paths',
      onSave: async v => { const paths = {}; for (const k of Object.keys(PAGE_LABELS)) { const a = String(v['p_' + k] || '').trim().toLowerCase().replace(/^\/+|\/+$/g, ''); if (a && a !== k) paths[k] = a; }
        await api(A('settings'), 'PUT', { paths }); const name = window.ODOverlay ? window.ODOverlay.page().split('/')[1] : ''; location.href = paths[name] ? '/' + paths[name] + '/' + location.hash : cur[name] && PAGE_LABELS[name] ? '/' + name + '/' + location.hash : location.href; if (!(paths[name] || (cur[name] && PAGE_LABELS[name]))) location.reload(); } }); };

  // ---------- any text, link, button or picture on a public page ----------
  const OV = () => window.ODOverlay;
  let pt = { x: 0, y: 0 };
  const textNodeAt = elx => { const ok = n => n && n.nodeType === 3 && elx.contains(n) && OV().eligible(n) && OV().nodeOrig(n).trim(); let n = null;
    try { if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(pt.x, pt.y); n = c && c.offsetNode; } else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(pt.x, pt.y); n = r && r.startContainer; } } catch {}
    if (ok(n)) return n; for (const c of elx.childNodes) if (ok(c)) return c;
    const w = document.createTreeWalker(elx, NodeFilter.SHOW_TEXT); while (w.nextNode()) if (ok(w.currentNode)) return w.currentNode; return null; };
  // How many nodes on this page share the same original value, and which one is this? (rules can target "only this one")
  const occurrence = (kind, node, key) => { let idx = 0, total = 0; OV().pass((k, n, t, i) => { if (k === kind && t === key) { total++; if (n === node) idx = i; } return false; }); return { idx, total }; };
  const ruleOf = (t, a, f, idx) => OV().rules.filter(r => r.t === t && (r.a || '') === (a || '') && r.f === f && (r.p === '*' || r.p === OV().page()) && (r.n === undefined || r.n === idx));
  const direct = async (blockEl, from, to) => { const ctx = pageCtx(); if (!ctx || !blockEl) return false; const i = +blockEl.dataset.oeI, p = await loadPage(ctx.id), b = p.data.blocks[i]; if (!b) return false; let done = 0;
    const walk = o => { for (const k of Object.keys(o)) { const x = o[k]; if (typeof x === 'string') { if (!done && x.trim() === from) { o[k] = to; done++; } } else if (x && typeof x === 'object') walk(x); } }; walk(b);
    if (!done) return false; await savePage(p); return true; };
  const sitePages = async () => { const opts = [['', 'Pick a page…'], ['/', 'Home'], ['/#register', 'Home › Register'], ['/apply/', 'Apply'], ['/training/', 'Training'], ['/notices/', 'Notices'], ['/sessions/', 'Sessions'], ['/allotments/', 'Allotments'], ['/committees/', 'Committees']];
    try { (await api(A('pages'))).forEach(p => opts.push(['/' + p.slug + '/', p.title + (p.published ? '' : ' (draft)')])); } catch {} try { (await api(A('committees'))).forEach(c => opts.push(['/committees/' + c.slug + '/', c.ab + ' committee'])); } catch {}
    const al = (await api(A('settings')).catch(() => ({}))).paths || {}; return opts.map(([v, l]) => [v ? v.replace(/^\/([a-z0-9-]+)/, (m, n) => al[n] ? '/' + al[n] : m) : v, l]); };
  const genericEdit = async t => { const elx = t.el, B = OV(), spec = [], fields = [], data = {}, blockEl = elx.closest('[data-oe="block"]');
    const a = elx.closest('a[href]'), btn = elx.closest('button,[role="button"],input[type="button"],input[type="submit"]'), img = elx.tagName === 'IMG' ? elx : null, field = /^(INPUT|TEXTAREA)$/.test(elx.tagName) && elx.getAttribute('placeholder') ? elx : null;
    const add = (name, label, type, kind, attr, node, orig) => { const o = occurrence(kind === 'text' ? 'text' : 'attr:' + attr, node, orig), ex = ruleOf(kind, attr, orig, o.idx)[0], cur = ex ? ex.v : orig; spec.push({ name, kind, attr, node, orig, idx: o.idx, total: o.total, cur, had: ruleOf(kind, attr, orig, o.idx) }); fields.push([name, label, type]); data[name] = cur; };
    if (t.kind !== 'gimg' && t.kind !== 'gfield') { const tn = textNodeAt(elx); if (tn) { const orig = B.nodeOrig(tn).trim(), o = occurrence('text', tn, orig), ex = ruleOf('text', '', orig, o.idx)[0]; spec.push({ name: 'text', kind: 'text', attr: '', node: tn, orig, idx: o.idx, total: o.total, cur: ex ? ex.v : orig, had: ruleOf('text', '', orig, o.idx), block: true }); fields.push(['text', 'Text', 'area']); data.text = ex ? ex.v : orig; } }
    if (a) { const orig = String(B.attrOrig(a, 'href') || '').trim(); if (orig) { add('href', 'Link: where it goes (a path like /training/ or a full https:// address)', 'link', 'attr', 'href', a, orig); spec[spec.length - 1].block = true; fields.push(['pick', 'Or choose a page on this site', 'pagepick', await sitePages()]); } }
    if (btn && !a) { const label = (btn.tagName === 'INPUT' ? btn.value : btn.textContent).trim(); if (label) { const had = ruleOf('attr', 'go', label, undefined); spec.push({ name: 'go', kind: 'attr', attr: 'go', node: btn, orig: label, idx: undefined, total: 1, cur: had[0] ? had[0].v : '', had, empty: true }); fields.push(['go', 'Make this button open a page or address instead (leave empty to keep what it normally does)', 'link']); data.go = had[0] ? had[0].v : ''; } }
    if (img) { const src = String(B.attrOrig(img, 'src') || '').trim(); if (src) add('src', 'Picture', 'image', 'attr', 'src', img, src); const alt = String(B.attrOrig(img, 'alt') || '').trim(); if (alt) add('alt', 'Picture description (for screen readers)', 'text', 'attr', 'alt', img, alt); }
    if (field) add('placeholder', 'Hint text inside the box', 'text', 'attr', 'placeholder', field, String(B.attrOrig(field, 'placeholder')).trim());
    if (!spec.length) throw new Error('There is nothing editable here. Try the text next to it.');
    const maxSame = Math.max(...spec.filter(s => s.kind === 'text').map(s => s.total), 1), had = spec.some(s => s.had.length);
    fields.push(['scope', 'Apply this change to', 'select', [['page', 'This page only'], ['site', 'Every page of the site']]]);
    if (maxSame > 1) fields.push(['only', `Only this one (leave unticked to change all ${maxSame} identical on this page)`, 'bool']);
    data.scope = spec.some(s => s.had.some(r => r.p === '*')) ? 'site' : 'page';
    const rm = async s => { for (const r of s.had) { const res = await api(A('override'), 'POST', { remove: { p: r.p, t: r.t, a: r.a, f: r.f, n: r.n } }); B.set(res.ov, B.paths); } };
    openForm({ title: t.kind === 'gimg' ? 'Edit picture' : t.kind === 'gbutton' ? 'Edit button' : t.kind === 'glink' ? 'Edit link' : t.kind === 'gfield' ? 'Edit box label' : 'Edit text', note: blockEl ? 'This is part of a page block. Plain wording is changed in the block itself; anything else is saved as a change that applies wherever that text appears.' : 'Saved straight away for every visitor.', fields, data,
      onSave: async v => { let reload = false;
        for (const s of spec) { const nv = String(v[s.name] ?? '').trim(); if (nv === String(s.cur).trim() && !(s.empty && !nv && s.had.length)) continue;
          if (s.empty && !nv) { await rm(s); continue; }
          if (blockEl && s.block && v.scope === 'page' && !v.only) { if (await direct(blockEl, s.orig, nv)) { await rm(s); reload = true; continue; } }
          await rm(s); if (nv === s.orig && !s.empty) continue;
          const rule = { p: v.scope === 'site' ? '*' : B.page(), t: s.kind, ...(s.kind === 'attr' ? { a: s.attr } : {}), f: s.orig, v: nv, ...(v.only && s.idx !== undefined && s.total > 1 && s.kind === 'text' ? { n: s.idx } : {}) };
          const res = await api(A('override'), 'POST', { rule }); B.set(res.ov, B.paths); }
        if (reload) location.reload(); },
      danger: had ? { label: 'Back to original', confirm: 'Remove your changes here and show the original again?', fn: async () => { for (const s of spec) await rm(s); } } : null }); };
  const selectParent = t => { let e = t.el.parentElement; while (e && e !== document.body) { const g = find(e); if (g && g.el !== t.el) { pinned = true; return setHot(g); } e = e.parentElement; } };

  // ---------- toolbars ----------
  const ROW = [['edit', 'Edit'], ['copy', 'Copy'], ['cut', 'Cut'], ['paste', 'Paste'], ['dup', 'Duplicate'], ['up', '↑'], ['down', '↓'], ['del', 'Delete']];
  const BTN = { block: [['edit', 'Edit'], ['add', 'Add below'], ['copy', 'Copy'], ['cut', 'Cut'], ['paste', 'Paste'], ['dup', 'Duplicate'], ['up', '↑'], ['down', '↓'], ['del', 'Delete']],
    committee: [['edit', 'Edit'], ['hide', 'Hide / show'], ...ROW.slice(1)], doc: ROW, training: ROW, text: [['edit', 'Edit text']], nav: [['menu', 'Edit menu']],
    gtext: [['edit', 'Edit text'], ['parent', 'Select parent']], glink: [['edit', 'Edit link'], ['open', 'Open'], ['parent', 'Select parent']], gbutton: [['edit', 'Edit button'], ['parent', 'Select parent']],
    gimg: [['edit', 'Edit picture'], ['parent', 'Select parent']], gfield: [['edit', 'Edit hint'], ['parent', 'Select parent']] };
  const run = (act, t) => { if (act === 'parent') return selectParent(t);
    if (act === 'open') { const a = t.el.closest('a[href]'); if (a) location.href = a.href; return; }
    let p; if (['copy', 'cut', 'paste'].includes(act)) p = clipAct(act, t); else if (t.kind === 'block') p = blockAct(act, t); else if (t.kind === 'text') p = textEdit(t); else if (t.kind === 'nav') p = menuEditor(); else if (t.kind[0] === 'g') p = genericEdit(t); else p = rowAct(act, t.kind, +t.el.dataset.oeId);
    Promise.resolve(p).catch(fail); };
  const isInline = document.documentElement.dataset.od === 'inline';
  const NOEDIT = '[data-od-acct],#onediadem,#diadem-ai-host,#od-edit,script,style';
  const hasOwnText = e => [...e.childNodes].some(c => c.nodeType === 3 && c.data.trim() && OV() && OV().eligible(c));
  const find = n => { if (!n || !n.closest) return null;
    if (n.closest('[data-od-nav]')) return { el: n.closest('a') || n.closest('[data-od-nav]'), kind: 'nav' };
    if (n.closest(NOEDIT)) return null;
    const oe = n.closest('[data-oe]'), i18n = location.pathname === '/' ? n.closest('[data-i18n],[data-split]') : null;
    if (isInline && OV()) for (let e = n; e && e.nodeType === 1 && e !== document.body && e !== oe; e = e.parentElement) {
      let kind = null; if (e.matches('a[href]')) kind = 'glink'; else if (e.matches('button,[role="button"],input[type="button"],input[type="submit"]')) kind = 'gbutton';
      else if (e.tagName === 'IMG' && e.getAttribute('src')) kind = 'gimg'; else if (/^(INPUT|TEXTAREA)$/.test(e.tagName) && e.getAttribute('placeholder')) kind = 'gfield'; else if (hasOwnText(e)) kind = 'gtext';
      if (kind) { const i = kind === 'gtext' ? e.closest('[data-i18n],[data-split]') : null; return i && location.pathname === '/' ? { el: i, kind: 'text' } : { el: e, kind }; } }
    if (oe) return { el: oe, kind: oe.dataset.oe }; return i18n ? { el: i18n, kind: 'text' } : null; };
  const setHot = t => { if ((t && hot && t.el === hot.el && t.kind === hot.kind) || (!t && !hot)) return; hot = t; bar && bar.remove(); outline && outline.remove(); bar = outline = null; if (!t) return;
    outline = el('div', { class: 'ol' }); const clip = clipGet(), ct = t.kind[0] === 'g' ? clipTarget(t) : null, canPaste = c => c && (c.kind === 'block' ? !!pageCtx() : !!document.querySelector(`[data-oe-add="${c.kind}"],[data-oe="${c.kind}"]`));
    const btns = (BTN[t.kind] || []).filter(([a]) => a !== 'paste' || canPaste(clip)).concat(ct ? [['copy', 'Copy ' + LBL[ct.kind]], ['cut', 'Cut ' + LBL[ct.kind]]] : []);
    bar = el('div', { class: 'tb', role: 'toolbar', 'aria-label': 'Edit this' }, ...btns.map(([a, l]) => el('button', { type: 'button', class: 'tbb' + (a === 'del' ? ' bad' : ''), title: a === 'paste' && clip ? 'Paste ' + LBL[clip.kind] + (clip.name ? ' “' + clip.name + '”' : '') : undefined, onclick: () => run(a, t) }, l)));
    R.append(outline, bar); place(); };
  const place = () => { raf = 0; if (!hot || !bar) return; if (!document.contains(hot.el)) return setHot(null);
    const r = hot.el.getBoundingClientRect(), hd = document.querySelector('.sx-head'), top0 = Math.max(parseInt(getComputedStyle(document.documentElement).getPropertyValue('--od-h')) || 48, hd ? hd.getBoundingClientRect().bottom : 0) + 8, vis = r.bottom > top0 && r.top < innerHeight;
    outline.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;display:${vis ? 'block' : 'none'}`; bar.style.display = vis ? 'flex' : 'none';
    const w = bar.offsetWidth, h = bar.offsetHeight; bar.style.left = Math.max(8, Math.min(r.right - w - 8, innerWidth - w - 8)) + 'px';
    if (r.height < 130) { const above = r.top - h - 6; bar.style.top = (above >= top0 ? above : Math.min(r.bottom + 6, innerHeight - h - 70)) + 'px'; } else bar.style.top = Math.max(r.top + 8, Math.min(top0, r.bottom - h - 8)) + 'px'; };
  const sched = () => { if (!raf) raf = requestAnimationFrame(place); };
  const insideUI = e => e.composedPath && e.composedPath().includes(host);
  const over = e => { if (!on || insideUI(e)) return; pt = { x: e.clientX, y: e.clientY };
    if (pinned && hot) { const a = hot.el.getBoundingClientRect(), b = bar ? bar.getBoundingClientRect() : a, l = Math.min(a.left, b.left) - 6, rt = Math.max(a.right, b.right) + 6, tp = Math.min(a.top, b.top) - 6, bt = Math.max(a.bottom, b.bottom) + 6; if (e.clientX >= l && e.clientX <= rt && e.clientY >= tp && e.clientY <= bt) return; pinned = false; }
    const t = find(e.target); if (t) setHot(t); else if (hot) { const a = hot.el.getBoundingClientRect(), b = bar ? bar.getBoundingClientRect() : a, l = Math.min(a.left, b.left) - 6, rt = Math.max(a.right, b.right) + 6, tp = Math.min(a.top, b.top) - 6, bt = Math.max(a.bottom, b.bottom) + 6; if (e.clientX < l || e.clientX > rt || e.clientY < tp || e.clientY > bt) setHot(null); } };
  const tap = e => { if (!on || insideUI(e)) return; pt = { x: e.clientX, y: e.clientY };
    // In Edit mode a click on a link or button edits it instead of following it (hold Ctrl, Cmd or Shift to follow it). The menu pills still navigate so you can move around.
    const hit = isInline && e.target.closest && e.target.closest('a[href],button,[role="button"],input[type="button"],input[type="submit"]');
    if (hit && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { const t = find(hit); if (t && t.kind[0] === 'g') { e.preventDefault(); e.stopImmediatePropagation(); pinned = false; setHot(t); run('edit', t); return; } }
    if (hoverDevice) return; pinned = false; setHot(find(e.target)); };
  const editable = n => n && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));
  const keys = e => { if (!on || !(e.ctrlKey || e.metaKey) || e.altKey || editable(e.target) || editable(document.activeElement) || (e.composedPath && e.composedPath().includes(host))) return;
    const k = String(e.key).toLowerCase(); if (!['c', 'x', 'v'].includes(k) || (k !== 'v' && !getSelection().isCollapsed)) return;
    const ct = hot && (clipTarget(hot) || (CLIPKINDS.includes(hot.kind) ? hot : null));
    if (k === 'v') { if (!clipGet()) return; e.preventDefault(); Promise.resolve(pasteClip(ct)).catch(fail); return; }
    if (ct) { e.preventDefault(); Promise.resolve(clipAct(k === 'c' ? 'copy' : 'cut', ct)).catch(fail); } };
  const dbl = e => { if (!on || insideUI(e) || !hot || hot.kind[0] !== 'g' || !hot.el.contains(e.target)) return; pt = { x: e.clientX, y: e.clientY }; run('edit', hot); };

  // ---------- dock ----------
  const drawDock = () => { if (!dock) return; const ctx = pageCtx(), has = k => document.querySelector(`[data-oe-add="${k}"]`);
    const b = (label, fn, cls = '') => el('button', { type: 'button', class: 'btn ' + cls, onclick: () => Promise.resolve(fn()).catch(fail) }, label);
    dock.replaceChildren(el('span', { class: 'dk', title: 'Click any text, link, button or picture to edit it. Hover a block, committee, document or module and press Ctrl+C, Ctrl+X or Ctrl+V to copy, cut and paste it.' }, 'Editing'), ...(has('block') && ctx ? [b('+ Add block', async () => { const p = await loadPage(ctx.id); pickBlock(type => insertBlock(type, p.data.blocks.length).catch(fail)); }, 'gold'), b('Page settings', pageSettings)] : []),
      ...(has('committee') ? [b('+ Add committee', () => addRow('committee'), 'gold')] : []), ...(has('doc') ? [b('+ Add document', () => addRow('doc'), 'gold')] : []), ...(has('training') ? [b('+ Add module', () => addRow('training'), 'gold')] : []),
      ...(() => { const c = clipGet(); if (!c || (c.kind === 'block' ? !ctx : !has(c.kind))) return []; return [b('Paste ' + LBL[c.kind] + (c.name ? ' “' + c.name.slice(0, 18) + '”' : ''), () => pasteClip(null))]; })(),
      b('+ New page', newPage), b('Menu', menuEditor), b('Paths', pathsEditor), el('a', { class: 'btn', href: '/admin/' }, 'Admin'), b('Done', () => ODEdit.set(false, true), 'done')); };
  const CSS = `*{box-sizing:border-box;font-family:"SF Pro DU","SF Pro Text",-apple-system,BlinkMacSystemFont,"Helvetica Neue","Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.35}
.ol{position:fixed;pointer-events:none;border:2px dashed #d4a94a;border-radius:10px;z-index:1}
.tb,.dock,.scrim{pointer-events:auto}
.tb{position:fixed;z-index:3;display:flex;gap:4px;flex-wrap:wrap;max-width:calc(100vw - 16px);padding:5px;border-radius:12px;background:#0e0608;border:1px solid rgba(212,169,74,.6);box-shadow:0 8px 28px #000a}
.btn,.tbb{all:unset;box-sizing:border-box;cursor:var(--cur-pointer,pointer);color:#f3e9d6;border:1px solid rgba(243,233,214,.28);border-radius:999px;padding:6px 12px;font-weight:600;white-space:nowrap;background:#1b0d11}
.tbb{padding:5px 10px;font-size:13px}.btn:hover,.tbb:hover{border-color:#d4a94a;color:#d4a94a}.btn:focus-visible,.tbb:focus-visible{outline:2px solid #d4a94a;outline-offset:2px}
.btn.gold{background:#d4a94a;color:#0e0608;border-color:#d4a94a}.btn.gold:hover{color:#0e0608;filter:brightness(1.08)}.btn.bad,.tbb.bad{color:#ff9a9a}.btn.bad:hover,.tbb.bad:hover{border-color:#ff7b7b;color:#ff7b7b}.btn.sm{padding:4px 10px;font-size:13px}.btn[disabled]{opacity:.5;cursor:var(--cur-default,default)}.btn.done{background:#a81d2c;border-color:#a81d2c;color:#fff}
.dock{position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:4;width:max-content;display:flex;gap:6px;flex-wrap:wrap;justify-content:center;align-items:center;max-width:calc(100vw - 16px);padding:8px;border-radius:18px;background:rgba(14,6,8,.96);border:1px solid rgba(212,169,74,.6);box-shadow:0 12px 40px #000c}
.dk{color:#d4a94a;font-weight:700;letter-spacing:.08em;text-transform:uppercase;font-size:11px;padding:0 6px}
.scrim{position:fixed;inset:0;z-index:10;background:rgba(0,0,0,.72);display:grid;place-items:center;padding:12px}
.dlg{width:min(680px,100%);max-height:calc(100dvh - 24px);overflow:auto;background:#0e0608;color:#f3e9d6;border:1px solid rgba(212,169,74,.5);border-radius:18px;padding:18px 20px}
.dh{display:flex;justify-content:space-between;align-items:center;position:sticky;top:-18px;z-index:2;margin:-18px -20px 12px;padding:16px 20px 10px;background:#0e0608;border-bottom:1px solid rgba(243,233,214,.1)}.dh b{font-size:20px;font-weight:600}.x{all:unset;cursor:var(--cur-pointer,pointer);font-size:26px;line-height:1;padding:0 8px;color:#b49c9a}.x:hover{color:#f3e9d6}
.f{margin:0 0 12px}.f>label:not(.cb){display:block;color:#b49c9a;font-size:12px;letter-spacing:.04em;margin-bottom:5px}.cb{display:flex;gap:8px;align-items:center;color:#f3e9d6}
input[type=text],input[type=number],input[type=datetime-local],textarea,select{width:100%;background:#2a1117;color:#f3e9d6;border:1px solid rgba(243,233,214,.22);border-radius:9px;padding:9px 10px;font-size:15px}
textarea{resize:vertical;min-height:70px}input:focus,textarea:focus,select:focus{outline:2px solid #d4a94a;outline-offset:1px}input[type=checkbox]{width:18px;height:18px;accent-color:#d4a94a}
.row{display:flex;gap:8px;align-items:center}.pv{display:block;max-width:180px;max-height:140px;border-radius:10px;border:1px solid rgba(243,233,214,.2);margin:0 0 8px}.hint{color:#b49c9a;font-size:12px;margin:4px 0 12px}
.list{display:grid;gap:10px;margin-bottom:8px}.lr{border:1px solid rgba(243,233,214,.18);border-radius:12px;padding:12px 12px 4px;background:rgba(255,255,255,.02)}.lrb{display:flex;gap:6px;justify-content:flex-end;margin:0 0 10px}
.df{display:flex;gap:8px;align-items:center;flex-wrap:wrap;position:sticky;bottom:-18px;z-index:2;margin:14px -20px -18px;padding:12px 20px 14px;background:#0e0608;border-top:1px solid rgba(243,233,214,.1)}.sp{flex:1}.err{color:#ff8585;margin:8px 0 0}
.pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.pk{all:unset;cursor:var(--cur-pointer,pointer);display:grid;gap:4px;padding:12px;border-radius:12px;border:1px solid rgba(243,233,214,.2);background:#1b0d11}.pk:hover,.pk:focus-visible{border-color:#d4a94a}.pk .ic{font-size:20px;color:#d4a94a}.pk b{font-weight:600}.pk small{color:#b49c9a;font-size:12px}
.toast{position:fixed;left:50%;bottom:88px;transform:translateX(-50%);z-index:12;background:#0e0608;color:#f3e9d6;border:1px solid rgba(212,169,74,.6);border-radius:999px;padding:10px 18px;box-shadow:0 12px 36px #000b;pointer-events:none;font-weight:600;max-width:calc(100vw - 24px)}
@media print{*{display:none!important}}`;
  const start = () => { if (host) return; host = el('div', { id: 'od-edit', style: 'position:fixed;inset:0;z-index:2147483000;pointer-events:none' }); document.body.append(host); R = host.attachShadow({ mode: 'open' }); R.append(el('style', {}, CSS)); dock = el('div', { class: 'dock' }); R.append(dock);
    const st = el('style', { id: 'od-edit-css' }, 'body.od-editing main[data-oe-add]{min-height:200px}body.od-editing{padding-bottom:84px}'); document.head.append(st); document.body.classList.add('od-editing');
    document.addEventListener('mouseover', over, true); document.addEventListener('click', tap, true); document.addEventListener('keydown', keys, true); document.addEventListener('dblclick', dbl, true); addEventListener('scroll', sched, { passive: true }); addEventListener('resize', sched);
    mo = new MutationObserver(() => { drawDock(); sched(); }); mo.observe(document.body, { childList: true, subtree: true }); drawDock();
    let o = null; try { o = JSON.parse(sessionStorage.getItem('od.edit.open')); sessionStorage.removeItem('od.edit.open'); } catch {}
    if (o) setTimeout(() => { const t = o.k === 'block' ? document.querySelector(`[data-oe="block"][data-oe-i="${o.i}"]`) : null; if (t) { t.scrollIntoView({ block: 'center' }); run('edit', { el: t, kind: 'block' }); } }, 300); };
  const stop = () => { if (!host) return; document.removeEventListener('mouseover', over, true); document.removeEventListener('click', tap, true); document.removeEventListener('keydown', keys, true); document.removeEventListener('dblclick', dbl, true); removeEventListener('scroll', sched); removeEventListener('resize', sched); mo && mo.disconnect(); host.remove(); host = R = dock = bar = outline = hot = null; document.getElementById('od-edit-css')?.remove(); document.body.classList.remove('od-editing'); };
  window.ODEdit = { set(v, notify) { on = !!v; if (on) start(); else stop(); if (notify) dispatchEvent(new CustomEvent('od:edit', { detail: { on } })); }, get on() { return on; } };
})();
