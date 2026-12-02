// The Knowledge Library: bookcases, shelf views, the reading interface and the Librarian. Data comes from /api/editorial (embedded in the page on first load).
(() => {
  const $ = (s, r = document) => r.querySelector(s), main = $('main.lib'), hallEl = $('#hall'), nav = $('#lib-depts'), reader = $('#reader'), sview = $('#shelfview'), out = $('#lb-out');
  const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
    kids.flat().forEach(c => c != null && e.append(c.nodeType ? c : document.createTextNode(c))); return e; };
  const pad2 = n => String(n).padStart(2, '0'), ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  let data = null, dept = '', book = null, ch = -1, backFocus = null;
  const DESK = '_desk';
  const tone = b => 't-' + (b.tone || 'crimson');
  const dims = b => { const h = hash(b.slug); return { w: Math.round(34 + Math.min(22, b.title.length * .5) + (h % 9)), h: 172 + ((h >>> 5) % 60) }; };

  // ---------- shelves
  const spine = b => { const d = dims(b); return el('button', { class: 'spine ' + tone(b), type: 'button', 'data-slug': b.slug, style: `--w:${d.w}px;--h:${d.h}px`, 'aria-label': `${b.title}${b.author ? ' by ' + b.author : ''}`, title: b.title + (b.author ? ' · ' + b.author : ''), onclick: () => openBook(b.slug, true) },
    el('span', { class: 'st', text: b.title }), el('span', { class: 'sa', text: b.author || '' })); };
  const cover = b => el('button', { class: 'cov ' + tone(b), type: 'button', onclick: () => openBook(b.slug, true), 'aria-label': 'Open ' + b.title },
    b.image ? el('img', { src: `/api/files/${b.image}?w=500`, alt: '', loading: 'lazy' }) : null, el('span', { class: 'ct', text: b.title }), el('span', { class: 'cm', text: 'D' }), el('span', { class: 'ca', text: b.author || 'DIADEM Society' }));
  const wing = () => {
    const d = dept === DESK ? null : data.depts.find(x => x.slug === dept), frag = el('div', { class: 'lib-wing' });
    if (dept === DESK) {
      frag.append(el('header', null, el('h2', { text: 'The Reading Desk' }), el('p', { text: 'Books that are published but not yet placed on a shelf.' })));
      frag.append(el('div', { class: 'desk' }, el('div', { class: 'case', 'data-name': 'Reading desk' }, el('div', { class: 'shelf' }, el('div', { class: 'shelf-row' }, data.unshelved.map(spine))))));
      return frag; }
    const n = d.cats.reduce((a, c) => a + c.shelves.reduce((b, s) => b + s.books.length, 0), 0);
    frag.append(el('header', null, el('h2', { text: d.name }), el('p', { text: `${d.blurb ? d.blurb + ' ' : ''}${n} book${n === 1 ? '' : 's'} on ${d.cats.reduce((a, c) => a + c.shelves.length, 0)} shelves.` })));
    if (!d.cats.length) frag.append(el('p', { class: 'lib-error', text: 'This department has no categories yet.' }));
    d.cats.forEach(c => frag.append(el('div', { class: 'case', 'data-name': c.name }, c.shelves.length ? c.shelves.map(s => el('div', { class: 'shelf' },
      el('button', { class: 'shelf-plate', type: 'button', onclick: () => openShelf(d, c, s), 'aria-label': `Open ${c.name}, shelf ${pad2(s.no)}` }, `Shelf ${pad2(s.no)}${s.label ? ' · ' + s.label : ''}`),
      el('div', { class: 'shelf-row', role: 'list' }, s.books.length ? s.books.map(b => spine(b)) : el('span', { class: 'shelf-empty', text: 'Awaiting acquisitions' })))) : el('p', { class: 'shelf-empty', text: 'No shelves yet.' }))));
    return frag; };
  const draw = () => {
    nav.replaceChildren(...data.depts.map((d, i) => el('button', { type: 'button', class: dept === d.slug ? 'on' : '', 'aria-pressed': dept === d.slug, onclick: () => go(d.slug) }, el('b', { text: 'DEPARTMENT ' + (ROMAN[i] || i + 1) }), el('span', { text: d.name }))),
      data.unshelved.length ? el('button', { type: 'button', class: dept === DESK ? 'on' : '', onclick: () => go(DESK) }, el('b', { text: 'NEW ARRIVALS' }), el('span', { text: 'Reading desk' })) : null);
    hallEl.replaceChildren(data.depts.length || data.unshelved.length ? wing() : el('div', { class: 'lib-error' }, el('p', { text: 'The shelves are still being built. Please check back soon.' }))); };
  const go = slug => { dept = slug; history.replaceState(history.state, '', location.pathname + location.search + '#d=' + slug); draw(); };
  const deptOf = slug => { for (const d of data.depts) for (const c of d.cats) for (const s of c.shelves) if (s.books.some(b => b.slug === slug)) return d.slug; return data.unshelved.some(b => b.slug === slug) ? DESK : null; };

  // ---------- shelf view (front covers)
  const openShelf = (d, c, s) => { backFocus = document.activeElement; sview.replaceChildren(el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Close shelf', onclick: closeShelf, text: '×' }),
    el('div', { class: 'sv-in' }, el('p', { class: 'ed-kicker', text: `${d.name} → ${c.name}` }), el('h3', { text: `Shelf ${pad2(s.no)}${s.label ? ' · ' + s.label : ''}` }), el('p', { text: `${s.books.length} book${s.books.length === 1 ? '' : 's'} on this shelf. Select a cover to open it.` }),
      s.books.length ? el('div', { class: 'sv-grid' }, s.books.map(b => el('div', { class: 'sv-card' }, cover(b), el('p', { class: 'cov-d', text: b.description || '' })))) : el('p', { class: 'lb-msg', text: 'This shelf is waiting for new acquisitions.' })));
    sview.hidden = false; document.body.style.overflow = 'hidden'; $('.xbtn', sview).focus(); };
  const closeShelf = () => { if (sview.hidden) return; sview.hidden = true; if (reader.hidden) document.body.style.overflow = ''; if (backFocus) backFocus.focus(); };

  // ---------- reader
  const closeReader = (push = true) => { if (reader.hidden) return; reader.hidden = true; reader.classList.remove('menu'); book = null; document.body.style.overflow = ''; if (push && /^\/library\/.+/.test(location.pathname)) history.pushState({ lib: 1 }, '', '/library/' + location.search); document.title = 'Knowledge Library · DIADEM Society'; if (backFocus) backFocus.focus(); };
  const readerShell = (...kids) => { reader.replaceChildren(el('div', { class: 'rd-prog', id: 'rd-prog' }), ...kids); reader.hidden = false; document.body.style.overflow = 'hidden'; };
  const openBook = async (slug, push) => {
    if (reader.hidden) backFocus = document.activeElement; closeShelf();
    readerShell(el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Close book', onclick: () => closeReader(), text: '×' }), el('div', { class: 'lib-loading', role: 'status', text: 'Fetching the book from the shelf…' }));
    if (push) history.pushState({ lib: slug }, '', '/library/' + encodeURIComponent(slug) + '/' + location.search);
    try { const r = await fetch('/api/editorial?e=book&slug=' + encodeURIComponent(slug), { cache: 'no-store' }); if (r.status === 404) throw Object.assign(new Error('missing'), { nf: 1 }); if (!r.ok) throw new Error('bad');
      book = await r.json(); ch = -1; renderBook(); }
    catch (e) { readerShell(el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Close', onclick: () => closeReader(), text: '×' }), el('div', { class: 'lib-error' }, el('p', { text: e.nf ? 'That book is not on the shelves. It may have been moved or withdrawn.' : 'The book could not be opened. Check your connection and try again.' }),
      e.nf ? el('button', { class: 'rd-btn', onclick: () => closeReader(), text: 'Back to the library' }) : el('button', { class: 'rd-btn', onclick: () => openBook(slug, false), text: 'Try again' }))); } };
  const where = l => l.shelf == null ? [el('span', { text: l.text })] : [l.dept, l.cat, 'Shelf ' + pad2(l.shelf)].flatMap((t, i) => i ? [el('i', { text: ' → ' }), t] : [t]);
  const renderBook = () => {
    const b = book, hasRefs = !!b.refsHtml, last = b.chapters.length - 1; document.title = b.title + ' · Knowledge Library · DIADEM Society';
    const toc = [el('button', { type: 'button', class: ch === -1 ? 'on' : '', onclick: () => turn(-1) }, 'Cover & contents'), ...b.chapters.map((c, i) => el('button', { type: 'button', class: ch === i ? 'on' : '', onclick: () => turn(i) }, c.title)), hasRefs ? el('button', { type: 'button', class: ch === 'refs' ? 'on' : '', onclick: () => turn('refs') }, 'References') : null].filter(Boolean);
    const side = el('aside', { class: 'rd-side' }, el('p', { class: 'bk', text: b.title }), el('p', { class: 'au', text: b.author || 'DIADEM Society' }), el('p', { class: 'rd-loc' }, where(b.location)),
      b.location.shelf != null ? el('button', { class: 'show', type: 'button', onclick: () => reveal(b.slug), text: 'Show on shelf' }) : null, el('ol', { class: 'rd-toc' }, toc.map(t => el('li', null, t))));
    const page = el('article', { class: 'rd-page', id: 'rd-page' });
    const rel = () => b.related.length ? el('div', { class: 'rd-rel' }, el('h3', { text: 'You may also want' }), b.related.map(r => el('button', { type: 'button', onclick: () => openBook(r.slug, true) }, r.title, el('small', { text: r.location.text })))) : null;
    const nextPrev = () => { const prev = ch === 'refs' ? last : ch - 1, nxt = ch === last ? (hasRefs ? 'refs' : null) : ch + 1; return el('div', { class: 'rd-nav' }, ch !== -1 ? el('button', { type: 'button', onclick: () => turn(prev), text: '← ' + (prev === -1 ? 'Cover' : b.chapters[prev].title) }) : el('span'), nxt !== null && ch !== 'refs' ? el('button', { type: 'button', onclick: () => turn(nxt), text: (nxt === 'refs' ? 'References' : b.chapters[nxt].title) + ' →' }) : null); };
    if (ch === -1) { page.append(el('div', { class: 'rd-cover' }, el('div', { class: 'cov ' + tone(b) }, b.image ? el('img', { src: `/api/files/${b.image}?w=500`, alt: '' }) : null, el('span', { class: 'ct', text: b.title }), el('span', { class: 'cm', text: 'D' }), el('span', { class: 'ca', text: b.author || 'DIADEM Society' })),
        el('h2', { text: b.title }), el('p', { class: 'by', text: b.author || 'DIADEM Society' }), b.description ? el('p', { class: 'ds', text: b.description }) : null, b.tags.length ? el('div', { class: 'tg' }, b.tags.slice(0, 8).map(t => el('span', { text: t }))) : null,
        b.chapters.length ? el('button', { class: 'rd-btn', type: 'button', onclick: () => turn(0), text: 'Begin reading' }) : el('p', { class: 'lb-msg', text: 'This book has no chapters yet.' }),
        el('p', { class: 'up', text: 'Last updated ' + new Date(b.updated).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) })), rel()); }
    else if (ch === 'refs') page.append(el('h2', { text: 'References' }), el('div', { class: 'rule' }), Object.assign(el('div'), { innerHTML: b.refsHtml }), nextPrev(), rel());
    else { const c = b.chapters[ch]; page.append(el('h2', { text: c.title }), el('div', { class: 'rule' }), Object.assign(el('div'), { innerHTML: c.html }), nextPrev(), ch === last && !hasRefs ? rel() : null); }
    readerShell(el('button', { class: 'xbtn', type: 'button', 'aria-label': 'Close book', onclick: () => closeReader(), text: '×' }), el('button', { class: 'rd-menu', type: 'button', onclick: () => reader.classList.toggle('menu'), text: 'CONTENTS' }), side, el('div', { class: 'rd-main' }, page));
    reader.scrollTop = 0; $('.xbtn', reader).focus({ preventScroll: true }); };
  const turn = i => { ch = i; reader.classList.remove('menu'); renderBook(); };
  reader.addEventListener('scroll', () => { const p = $('#rd-prog'); if (p) p.style.width = (reader.scrollTop / Math.max(1, reader.scrollHeight - reader.clientHeight) * 100) + '%'; }, { passive: true });

  // ---------- show a book on its shelf
  const reveal = slug => { const d = deptOf(slug); closeReader(); closeShelf(); if (!d) return; dept = d; draw();
    const s = hallEl.querySelector(`.spine[data-slug="${CSS.escape(slug)}"]`); if (!s) return; s.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); s.classList.add('found');
    const row = s.closest('.shelf-row'); if (row) row.scrollLeft = Math.max(0, s.offsetLeft - row.clientWidth / 2); setTimeout(() => { s.focus({ preventScroll: true }); }, 500); setTimeout(() => s.classList.remove('found'), 4200); };

  // ---------- the Librarian
  const form = $('#librarian'), input = $('#lb-q');
  const showOut = (...kids) => { out.hidden = false; out.replaceChildren(...kids.flat().filter(Boolean)); };
  const ask = async q => {
    q = String(q || '').trim(); if (!q) { out.hidden = true; return; }
    showOut(el('p', { class: 'lb-msg', role: 'status', text: 'Searching the shelves…' }));
    try { const r = await fetch('/api/editorial?e=librarian&q=' + encodeURIComponent(q), { cache: 'no-store' }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The Librarian is away from the desk.');
      history.replaceState(history.state, '', location.pathname + '?q=' + encodeURIComponent(q) + location.hash);
      const head = el('h3', { class: 'lb-head', text: j.message }, j.tokens && j.tokens.length ? el('small', { text: 'for ' + j.tokens.join(' · ') }) : null);
      if (!j.results.length) return showOut(head, el('p', { class: 'lb-msg' }, 'Try different words, a shorter phrase, or ', el('button', { type: 'button', onclick: () => { out.hidden = true; input.value = ''; hallEl.scrollIntoView({ behavior: 'smooth' }); }, text: 'browse the departments' }), '. Titles, topics, committees and debate skills all work.'));
      showOut(head, el('ul', { class: 'lb-res' }, j.results.map(x => el('li', { class: 'lb-r' }, el('h4', null, el('button', { type: 'button', onclick: () => openBook(x.slug, true), text: x.title })), el('p', { class: 'lb-by', text: x.author || 'DIADEM Society' }),
        el('p', { class: 'lb-loc' }, el('b', { text: 'Location: ' }), x.location.shelf == null ? el('span', { text: x.location.text }) : [x.location.dept, x.location.cat, 'Shelf ' + pad2(x.location.shelf)].flatMap((t, i) => i ? [el('i', { text: '→' }), el('span', { text: t })] : [el('span', { text: t })])),
        x.snippet ? el('p', { class: 'lb-sn' }, el('b', { text: x.snippet.chapter + ' · ' }), x.snippet.text) : (x.description ? el('p', { class: 'lb-sn', text: x.description }) : null),
        el('div', { class: 'lb-act' }, el('button', { type: 'button', onclick: () => openBook(x.slug, true), text: 'Open book' }), x.location.shelf != null ? el('button', { type: 'button', onclick: () => reveal(x.slug), text: 'Show on shelf' }) : null)))),
        j.related.length ? el('div', { class: 'lb-rel' }, el('h5', { text: 'Related books' }), el('ul', null, j.related.map(r => el('li', null, el('button', { type: 'button', onclick: () => openBook(r.slug, true), text: r.title }), el('small', { text: r.location.text }))))) : null); }
    catch (e) { showOut(el('p', { class: 'lb-msg' }, (e && e.message) || 'The Librarian is away from the desk.', ' ', el('button', { type: 'button', onclick: () => ask(q), text: 'Try again' }))); } };
  form.addEventListener('submit', e => { e.preventDefault(); ask(input.value); });
  form.querySelectorAll('.lb-chips button').forEach(b => b.addEventListener('click', () => { input.value = b.textContent; ask(b.textContent); }));

  // ---------- keyboard, history, start
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!sview.hidden) closeShelf(); else if (!reader.hidden) closeReader(); });
  addEventListener('popstate', () => { const m = /^\/library\/([^/]+)\/?$/.exec(location.pathname); if (m) { const s = decodeURIComponent(m[1]); if (!book || book.slug !== s || reader.hidden) openBook(s, false); } else closeReader(false); });
  const start = d => { data = d; const h = /#d=([\w-]+)/.exec(location.hash); const first = data.depts[0] ? data.depts[0].slug : (data.unshelved.length ? DESK : ''); dept = h && (h[1] === DESK ? data.unshelved.length : data.depts.some(x => x.slug === h[1])) ? h[1] : first; draw();
    const open = main.dataset.open; if (open) openBook(open, false); const q = main.dataset.q; if (q) { input.value = q; ask(q); } };
  const fail = () => hallEl.replaceChildren(el('div', { class: 'lib-error' }, el('p', { text: 'The library could not be opened. Check your connection and try again.' }), el('button', { class: 'rd-btn', type: 'button', onclick: load, text: 'Try again' })));
  const load = async () => { hallEl.replaceChildren(el('div', { class: 'lib-loading', role: 'status' }, 'Opening the library…', el('div', { class: 'lib-sk', 'aria-hidden': 'true' }, Array.from({ length: 14 }, () => el('i'))))); try { const r = await fetch('/api/editorial?e=library', { cache: 'no-store' }); if (!r.ok) throw 0; start(await r.json()); } catch { fail(); } };
  const emb = $('#lib-data'); if (emb) { try { start(JSON.parse(emb.textContent)); } catch { load(); } } else load();
})();
