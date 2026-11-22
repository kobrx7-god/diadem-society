/* DIADEM page blocks: one renderer shared by the live site (server) and the visual editor (browser).
   Every value is escaped; links and images are limited to safe addresses. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DIADEM_BLOCKS = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const href = h => { h = String(h || '').trim(); return /^(https?:\/\/|\/(?!\/)|#|mailto:|tel:)/i.test(h) ? h : ''; };
  const img = s => { s = String(s || '').trim(); return /^(https:\/\/|\/api\/files\/[a-f0-9]{16}|\/assets\/)/i.test(s) ? s : ''; };
  const ext = h => /^https?:\/\//i.test(h);
  const linkAttrs = h => ext(h) ? ' target="_blank" rel="noopener noreferrer"' : '';
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+?)\*/g, '$1<i>$2</i>').replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => { const h = href(u.replace(/&amp;/g, '&')); return h ? `<a href="${esc(h)}"${linkAttrs(h)}>${t}</a>` : t; });
  const md = src => { const out = []; let list = null; const flush = () => { if (list) { out.push(`</${list}>`); list = null; } };
    for (const raw of String(src || '').split('\n')) { const l = raw.trimEnd(); let m;
      if (!l.trim()) { flush(); continue; }
      if ((m = /^(#{1,3})\s+(.*)/.exec(l))) { flush(); const n = m[1].length + 2; out.push(`<h${n}>${inline(m[2])}</h${n}>`); }
      else if (/^---+$/.test(l)) { flush(); out.push('<hr>'); }
      else if ((m = /^>\s?(.*)/.exec(l))) { flush(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); }
      else if ((m = /^\s*[-*]\s+(.*)/.exec(l))) { if (list !== 'ul') { flush(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
      else if ((m = /^\s*\d+\.\s+(.*)/.exec(l))) { if (list !== 'ol') { flush(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
      else { flush(); out.push(`<p>${inline(l)}</p>`); } }
    flush(); return out.join(''); };
  const video = u => { u = String(u || '').trim(); let m;
    if ((m = /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i.exec(u))) return 'https://www.youtube-nocookie.com/embed/' + m[1];
    if ((m = /^(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(?:video\/)?(\d+)/i.exec(u))) return 'https://player.vimeo.com/video/' + m[1];
    if ((m = /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)/i.exec(u))) return 'https://drive.google.com/file/d/' + m[1] + '/preview';
    return ''; };
  const imgSrc = (s, w) => { s = img(s); return s && /^\/api\/files\//.test(s) && w ? s + (s.includes('?') ? '&' : '?') + 'w=' + w : s; };

  /* ---------- block types: the editor builds its forms from these fields ----------
     field: [key, label, type, options]. Types: text, area, md, link, select, bool, image, file, datetime, color, list (options = sub-fields) */
  const TYPES = {
    hero: { label: 'Big header', icon: '▣', hint: 'Large title at the top of a page',
      fields: [['kicker', 'Small label', 'text'], ['title', 'Title', 'text'], ['text', 'Subtitle', 'area'], ['btn', 'Button text', 'text'], ['href', 'Button link', 'link'],
        ['btn2', 'Second button text', 'text'], ['href2', 'Second button link', 'link'], ['align', 'Alignment', 'select', ['left', 'center']], ['image', 'Picture on the right (optional)', 'image']],
      make: () => ({ kicker: 'DIADEM Society', title: 'Page title', text: 'One or two sentences about this page.', align: 'left' }) },
    heading: { label: 'Heading', icon: 'H', hint: 'Section title',
      fields: [['kicker', 'Small label above', 'text'], ['text', 'Heading', 'text'], ['sub', 'Line under it', 'area'], ['size', 'Size', 'select', ['large', 'medium', 'small']]],
      make: () => ({ text: 'Section title', size: 'large' }) },
    text: { label: 'Text', icon: '¶', hint: 'Paragraphs, lists and links',
      fields: [['md', 'Text', 'md']], make: () => ({ md: 'Write here. Use **bold**, *italic*, lists starting with "- " and links like [this](/#register).' }) },
    image: { label: 'Picture', icon: '▨', hint: 'An uploaded image or a link to one',
      fields: [['src', 'Picture', 'image'], ['alt', 'What the picture shows (for screen readers)', 'text'], ['caption', 'Caption', 'text'], ['width', 'Width', 'select', ['wide', 'full', 'narrow']], ['href', 'Link when clicked (optional)', 'link']],
      make: () => ({ width: 'wide' }) },
    buttons: { label: 'Buttons', icon: '⬭', hint: 'One or more buttons',
      fields: [['items', 'Buttons', 'list', [['label', 'Text', 'text'], ['href', 'Link', 'link'], ['style', 'Style', 'select', ['gold', 'outline']]]], ['align', 'Alignment', 'select', ['left', 'center']]],
      make: () => ({ items: [{ label: 'Register', href: '/#register', style: 'gold' }], align: 'left' }) },
    cards: { label: 'Cards', icon: '▦', hint: 'A grid of boxes with a title and text',
      fields: [['cols', 'Columns', 'select', ['3', '2', '4']], ['items', 'Cards', 'list', [['tag', 'Small label', 'text'], ['title', 'Title', 'text'], ['text', 'Text', 'area'], ['href', 'Link (optional)', 'link'], ['image', 'Picture (optional)', 'image']]]],
      make: () => ({ cols: '3', items: [{ title: 'First', text: 'Short description.' }, { title: 'Second', text: 'Short description.' }, { title: 'Third', text: 'Short description.' }] }) },
    people: { label: 'People', icon: '☺', hint: 'Executive Board, Secretariat, chairs',
      fields: [['items', 'People', 'list', [['name', 'Name', 'text'], ['role', 'Role', 'text'], ['photo', 'Photo', 'image'], ['bio', 'Short bio', 'area'], ['email', 'Email (optional)', 'text']]]],
      make: () => ({ items: [{ name: 'Name Surname', role: 'Chairperson · UNSC', bio: '' }, { name: 'Name Surname', role: 'Vice-Chair · UNSC', bio: '' }] }) },
    schedule: { label: 'Schedule', icon: '◷', hint: 'Times, sessions and places',
      fields: [['title', 'Title (optional)', 'text'], ['items', 'Rows', 'list', [['time', 'When', 'text'], ['title', 'What', 'text'], ['detail', 'Details', 'text'], ['place', 'Where', 'text']]]],
      make: () => ({ title: 'Day 1', items: [{ time: '09:00', title: 'Opening ceremony', place: 'Auditorium' }, { time: '10:00', title: 'Committee session I', place: 'Committee rooms' }] }) },
    links: { label: 'Files and links', icon: '⇩', hint: 'Downloads and resources',
      fields: [['items', 'Items', 'list', [['label', 'Name', 'text'], ['href', 'File or link', 'file'], ['note', 'Note', 'text']]]],
      make: () => ({ items: [{ label: 'Rules of Procedure', href: '/#rules', note: 'Read online' }] }) },
    callout: { label: 'Notice box', icon: '!', hint: 'A highlighted message',
      fields: [['tone', 'Colour', 'select', ['gold', 'crimson', 'green', 'plain']], ['title', 'Title', 'text'], ['md', 'Text', 'md']],
      make: () => ({ tone: 'gold', title: 'Heads up', md: 'Important information goes here.' }) },
    faq: { label: 'Questions', icon: '?', hint: 'Fold-out questions and answers',
      fields: [['items', 'Questions', 'list', [['q', 'Question', 'text'], ['a', 'Answer', 'md']]]],
      make: () => ({ items: [{ q: 'A common question?', a: 'The answer.' }] }) },
    countdown: { label: 'Countdown', icon: '⏳', hint: 'Live countdown to a date',
      fields: [['label', 'What is happening', 'text'], ['date', 'Date and time', 'datetime'], ['done', 'Text after it starts', 'text']],
      make: () => ({ label: 'Conference starts in', date: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 16), done: 'Happening now' }) },
    video: { label: 'Video', icon: '▶', hint: 'YouTube, Vimeo or Google Drive',
      fields: [['url', 'Video link', 'text'], ['caption', 'Caption', 'text']], make: () => ({ url: '' }) },
    stats: { label: 'Numbers', icon: '#', hint: 'Big figures in a row',
      fields: [['items', 'Figures', 'list', [['value', 'Number', 'text'], ['label', 'Label', 'text']]]],
      make: () => ({ items: [{ value: '5', label: 'Committees' }, { value: '120', label: 'Delegates' }, { value: '2', label: 'Days' }] }) },
    committees: { label: 'Committee list', icon: '⚑', hint: 'Updates by itself from Committees',
      fields: [['only', 'Only these (abbreviations, comma-separated; empty = all)', 'text']], make: () => ({ only: '' }) },
    motions: { label: 'Motion bank', icon: '⚖', hint: 'Updates by itself from Motions',
      fields: [['format', 'Only format (empty = all)', 'text'], ['cat', 'Only category (empty = all)', 'text'], ['search', 'Show a search box', 'bool']], make: () => ({ search: true }) },
    divider: { label: 'Divider', icon: '—', hint: 'A line or extra space', fields: [['style', 'Style', 'select', ['line', 'space', 'ornament']]], make: () => ({ style: 'line' }) }
  };

  const TEMPLATES = {
    blank: { label: 'Blank page', blocks: () => [{ type: 'hero', ...TYPES.hero.make() }] },
    schedule: { label: 'Schedule', blocks: () => [{ type: 'hero', kicker: 'Conference', title: 'Schedule', text: 'Times can change on the day. The notice board has the latest.' },
      { type: 'countdown', label: 'Opening ceremony in', date: new Date(Date.now() + 21 * 864e5).toISOString().slice(0, 10) + 'T09:00', done: 'The conference is underway' },
      { type: 'schedule', title: 'Day 1', items: [{ time: '08:30', title: 'Registration', place: 'Main foyer' }, { time: '09:00', title: 'Opening ceremony', place: 'Auditorium' }, { time: '10:00', title: 'Committee session I', place: 'Committee rooms' }, { time: '13:00', title: 'Lunch' }, { time: '14:00', title: 'Committee session II' }] },
      { type: 'schedule', title: 'Day 2', items: [{ time: '09:00', title: 'Committee session III' }, { time: '13:00', title: 'Lunch' }, { time: '15:00', title: 'Closing ceremony and awards', place: 'Auditorium' }] }] },
    board: { label: 'Executive Board', blocks: () => [{ type: 'hero', kicker: 'Committees', title: 'Executive Board', text: 'The chairs who will run each committee.' },
      { type: 'heading', text: 'UNSC', size: 'medium' }, { type: 'people', items: [{ name: 'Name Surname', role: 'Chairperson' }, { name: 'Name Surname', role: 'Vice-Chairperson' }, { name: 'Name Surname', role: 'Rapporteur' }] },
      { type: 'heading', text: 'UNGA', size: 'medium' }, { type: 'people', items: [{ name: 'Name Surname', role: 'Chairperson' }, { name: 'Name Surname', role: 'Vice-Chairperson' }] }] },
    resources: { label: 'Resources', blocks: () => [{ type: 'hero', kicker: 'Resources', title: 'Resources', text: 'Guides, templates and reading for delegates and speakers.' },
      { type: 'links', items: [{ label: 'MUN Rules of Procedure', href: '/#rules', note: 'Read online' }, { label: 'Debate Rules of Procedure', href: '/#debate-rules', note: 'Read online' }, { label: 'Training modules', href: '/training/', note: 'Open to everyone' }] },
      { type: 'heading', text: 'Motion bank', size: 'medium' }, { type: 'motions', search: true }] },
    event: { label: 'Event', blocks: () => [{ type: 'hero', kicker: 'DIADEM presents', title: 'Event name', text: 'Date · Venue', btn: 'Register', href: '/#register', align: 'center' },
      { type: 'countdown', label: 'Starts in', date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) + 'T09:00', done: 'Happening now' },
      { type: 'stats', items: [{ value: '5', label: 'Committees' }, { value: '2', label: 'Days' }, { value: '1', label: 'Debate final' }] },
      { type: 'committees', only: '' }, { type: 'faq', items: [{ q: 'Who can take part?', a: 'Every DIADEM member.' }, { q: 'What should I wear?', a: 'Western business attire.' }] }] }
  };

  const initials = n => String(n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const R = {
    hero: b => { const i = imgSrc(b.image, 1200); return `<section class="b-hero${b.align === 'center' ? ' c' : ''}${i ? ' has-img' : ''}"><div class="b-hero-copy">${b.kicker ? `<span class="b-kicker">${esc(b.kicker)}</span>` : ''}<h1>${esc(b.title)}</h1>${b.text ? `<p class="b-lead">${esc(b.text)}</p>` : ''}`
      + ((b.btn && href(b.href)) || (b.btn2 && href(b.href2)) ? `<div class="b-btns">${b.btn && href(b.href) ? `<a class="b-btn" href="${esc(href(b.href))}"${linkAttrs(b.href)}>${esc(b.btn)} <span aria-hidden="true">→</span></a>` : ''}${b.btn2 && href(b.href2) ? `<a class="b-btn ghost" href="${esc(href(b.href2))}"${linkAttrs(b.href2)}>${esc(b.btn2)}</a>` : ''}</div>` : '')
      + `</div>${i ? `<img class="b-hero-img" src="${esc(i)}" alt="" loading="lazy">` : ''}</section>`; },
    heading: b => `<div class="b-heading ${['medium', 'small'].includes(b.size) ? b.size : 'large'}">${b.kicker ? `<span class="b-kicker">${esc(b.kicker)}</span>` : ''}<h2>${esc(b.text)}</h2>${b.sub ? `<p class="b-lead">${esc(b.sub)}</p>` : ''}</div>`,
    text: b => `<div class="b-text b-md">${md(b.md)}</div>`,
    image: b => { const s = imgSrc(b.src, b.width === 'narrow' ? 800 : 1600); if (!s) return '<div class="b-empty">Add a picture</div>'; const pic = `<img src="${esc(s)}" alt="${esc(b.alt)}" loading="lazy">`;
      return `<figure class="b-image ${['full', 'narrow'].includes(b.width) ? b.width : 'wide'}">${href(b.href) ? `<a href="${esc(href(b.href))}"${linkAttrs(b.href)}>${pic}</a>` : pic}${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`; },
    buttons: b => `<div class="b-btns${b.align === 'center' ? ' c' : ''}">${(b.items || []).filter(x => x.label && href(x.href)).map(x => `<a class="b-btn${x.style === 'outline' ? ' ghost' : ''}" href="${esc(href(x.href))}"${linkAttrs(x.href)}>${esc(x.label)}</a>`).join('')}</div>`,
    cards: b => `<div class="b-cards" style="--cols:${['2', '3', '4'].includes(String(b.cols)) ? b.cols : 3}">${(b.items || []).map(x => { const h = href(x.href), tag = h ? 'a' : 'div', i = imgSrc(x.image, 800);
      return `<${tag} class="b-card"${h ? ` href="${esc(h)}"${linkAttrs(h)}` : ''}>${i ? `<img src="${esc(i)}" alt="" loading="lazy">` : ''}${x.tag ? `<span class="b-tag">${esc(x.tag)}</span>` : ''}<h3>${esc(x.title)}</h3>${x.text ? `<p>${esc(x.text)}</p>` : ''}${h ? '<span class="b-go">Open →</span>' : ''}</${tag}>`; }).join('')}</div>`,
    people: b => `<div class="b-people">${(b.items || []).map(x => { const p = imgSrc(x.photo, 400);
      return `<div class="b-person">${p ? `<img src="${esc(p)}" alt="${esc(x.name)}" loading="lazy">` : `<span class="b-av" aria-hidden="true">${esc(initials(x.name))}</span>`}<b>${esc(x.name)}</b>${x.role ? `<span class="b-role">${esc(x.role)}</span>` : ''}${x.bio ? `<p>${esc(x.bio)}</p>` : ''}${x.email && /^\S+@\S+\.\S+$/.test(x.email) ? `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>` : ''}</div>`; }).join('')}</div>`,
    schedule: b => `<div class="b-sched">${b.title ? `<h3>${esc(b.title)}</h3>` : ''}<ol>${(b.items || []).map(x => `<li><time>${esc(x.time)}</time><div><b>${esc(x.title)}</b>${x.detail ? `<span>${esc(x.detail)}</span>` : ''}</div>${x.place ? `<em>${esc(x.place)}</em>` : ''}</li>`).join('')}</ol></div>`,
    links: b => `<div class="b-links">${(b.items || []).filter(x => x.label).map((x, i) => { const h = href(x.href); return `<${h ? 'a' : 'div'} class="b-link"${h ? ` href="${esc(h)}"${linkAttrs(h)}` : ''}><span class="b-n">${String(i + 1).padStart(2, '0')}</span><span><b>${esc(x.label)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span><span class="b-go" aria-hidden="true">${/^\/api\/files\//.test(h) ? '⇩' : '→'}</span></${h ? 'a' : 'div'}>`; }).join('')}</div>`,
    callout: b => `<aside class="b-callout ${['crimson', 'green', 'plain'].includes(b.tone) ? b.tone : 'gold'}">${b.title ? `<b>${esc(b.title)}</b>` : ''}<div class="b-md">${md(b.md)}</div></aside>`,
    faq: b => `<div class="b-faq">${(b.items || []).filter(x => x.q).map(x => `<details><summary>${esc(x.q)}</summary><div class="b-md">${md(x.a)}</div></details>`).join('')}</div>`,
    countdown: b => { const d = Date.parse(b.date || ''); if (!d) return '<div class="b-empty">Choose a date for the countdown</div>';
      return `<div class="b-count" data-count="${d}" data-done="${esc(b.done || '')}">${b.label ? `<span class="b-kicker">${esc(b.label)}</span>` : ''}<div class="b-count-n">${['Days', 'Hours', 'Minutes', 'Seconds'].map(u => `<span><b>--</b><small>${u}</small></span>`).join('')}</div><time datetime="${esc(new Date(d).toISOString())}">${esc(new Date(d).toUTCString().replace(/:\d\d GMT$/, ' GMT'))}</time></div>`; },
    video: b => { const v = video(b.url); return v ? `<figure class="b-video"><div><iframe src="${esc(v)}" title="${esc(b.caption || 'Video')}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>` : '<div class="b-empty">Paste a YouTube, Vimeo or Google Drive link</div>'; },
    stats: b => `<div class="b-stats">${(b.items || []).map(x => `<div><b>${esc(x.value)}</b><span>${esc(x.label)}</span></div>`).join('')}</div>`,
    committees: (b, ctx) => { const only = String(b.only || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
      const list = (ctx.committees || []).filter(c => !only.length || only.includes(String(c.ab).toUpperCase()));
      return list.length ? `<div class="b-cards b-cmts" style="--cols:3">${list.map(c => `<a class="b-card" href="/#committee-${esc(c.slug)}"><span class="b-ab">${esc(c.ab)}</span><h3>${esc(c.name)}${c.sub ? ': ' + esc(c.sub) : ''}</h3>${c.blurb ? `<p>${esc(c.blurb)}</p>` : ''}${c.meta ? `<span class="b-tag">${esc(c.meta)}</span>` : ''}</a>`).join('')}</div>` : '<div class="b-empty">No committees to show</div>'; },
    motions: (b, ctx) => { const f = String(b.format || '').trim().toLowerCase(), c = String(b.cat || '').trim().toLowerCase();
      const list = (ctx.motions || []).filter(m => (!f || String(m.format).toLowerCase() === f) && (!c || String(m.cat).toLowerCase() === c));
      if (!list.length) return '<div class="b-empty">No motions to show</div>';
      return `<div class="b-motions" data-motions>${b.search ? '<input type="search" class="b-search" placeholder="Search motions" aria-label="Search motions">' : ''}<ol>${list.map(m => `<li data-q="${esc((m.text + ' ' + m.cat + ' ' + m.format + ' ' + m.infoslide).toLowerCase())}"><div><b>${esc(m.text)}</b>${m.infoslide ? `<details><summary>Info slide</summary><p>${esc(m.infoslide)}</p></details>` : ''}</div><span class="b-mt">${[m.format && m.format !== 'Any' ? m.format : '', m.cat].filter(Boolean).map(esc).join(' · ')}</span><button type="button" class="b-copy" data-copy="${esc(m.text)}" aria-label="Copy motion">Copy</button></li>`).join('')}</ol><p class="b-none" hidden>No motion matches.</p></div>`; },
    divider: b => `<hr class="b-div ${['space', 'ornament'].includes(b.style) ? b.style : 'line'}">`
  };
  const renderBlock = (b, ctx = {}) => { const f = b && R[b.type]; if (!f) return ''; try { return f(b, ctx); } catch (e) { return ''; } };
  const render = (blocks, ctx = {}) => (Array.isArray(blocks) ? blocks : []).map(b => `<div class="b-wrap b-${esc(b.type)}">${renderBlock(b, ctx)}</div>`).join('');

  // Strip anything unknown before saving (the server calls this too).
  const clean = blocks => (Array.isArray(blocks) ? blocks : []).slice(0, 200).map(b => { const T = b && TYPES[b.type]; if (!T) return null; const o = { type: b.type };
    const val = (f, v) => { const [k, , t, opt] = f;
      if (t === 'list') return (Array.isArray(v) ? v : []).slice(0, 100).map(it => { const r = {}; opt.forEach(sf => { r[sf[0]] = val(sf, it && it[sf[0]]); }); return r; });
      if (t === 'bool') return !!v; if (t === 'select') return opt.includes(String(v)) ? String(v) : opt[0];
      return String(v ?? '').slice(0, t === 'md' || t === 'area' ? 20000 : 600); };
    T.fields.forEach(f => { o[f[0]] = val(f, b[f[0]]); }); return o; }).filter(Boolean);

  /* ---------- site chrome for pages other than the Society page ---------- */
  const navHtml = (s, path) => { s = s || {}; const items = (s.nav || []).filter(x => !x.hidden);
    const on = h => { const p = String(h).split('#')[0].replace(/\/$/, '') || '/'; const cur = String(path || '/').replace(/\/$/, '') || '/'; return p !== '/' && (cur === p || cur.startsWith(p + '/')); };
    return `<header class="sx-head"><div class="sx-row"><a class="sx-brand" href="/" aria-label="DIADEM home"><span class="sx-logo" aria-hidden="true"></span><span>DIADEM<small>Society</small></span></a>`
      + `<a class="sx-reg" href="${esc(href(s.registerHref) || '/#register')}">${esc(s.registerLabel || 'Register')}</a></div>`
      + `<nav class="sx-strip" aria-label="Main"><div class="sx-pills">${items.map(x => `<a href="${esc(href(x.href))}"${on(x.href) ? ' class="on" aria-current="page"' : ''}>${esc(x.label)}</a>`).join('')}</div></nav></header>`; };
  const siteHeaderHtml = s => `<header class="sx-head"><div class="sx-row"><a class="sx-brand" href="/" aria-label="DIADEM home"><span class="sx-logo" aria-hidden="true"></span><span>DIADEM<small>Society</small></span></a></div></header>`;
  const bannerHtml = s => { const b = s && s.banner; if (!b || !b.text) return ''; const h = href(b.link);
    return `<div class="sx-banner ${esc(b.tone || 'gold')}" role="status"><span>${esc(b.text)}</span>${h ? ` <a href="${esc(h)}"${linkAttrs(h)}>${esc(b.linkLabel || 'Details')} →</a>` : ''}${s.countdown && Date.parse(s.countdown.date) ? ` <span class="sx-cd" data-count="${Date.parse(s.countdown.date)}" data-short="1">${esc(s.countdown.label)} <b></b></span>` : ''}</div>`; };
  const footHtml = () => `<footer class="sx-foot"><div><span class="sx-logo" aria-hidden="true"></span><span>DIADEM Society · MUNSoc &amp; Debate Union</span></div><nav><a href="/">Society page</a><a href="/training/">Training</a><a href="/#register">Register</a><a href="/#policies">Policies</a></nav></footer>`;

  /* ---------- browser behaviour: countdowns, motion search, copy buttons ---------- */
  const hydrate = (root) => { if (typeof document === 'undefined') return; root = root || document;
    const pad = n => String(n).padStart(2, '0');
    const tick = () => root.querySelectorAll('[data-count]').forEach(el => { const left = +el.dataset.count - Date.now();
      if (el.dataset.short) { const b = el.querySelector('b'); if (!b) return; if (left <= 0) { el.hidden = true; return; } const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24, m = Math.floor(left / 6e4) % 60; b.textContent = d ? `${d}d ${h}h` : `${h}h ${pad(m)}m`; return; }
      const n = el.querySelectorAll('.b-count-n b'); if (left <= 0) { el.classList.add('done'); const box = el.querySelector('.b-count-n'); if (box && el.dataset.done) box.innerHTML = '<p class="b-done"></p>', box.firstChild.textContent = el.dataset.done; return; }
      const v = [Math.floor(left / 864e5), Math.floor(left / 36e5) % 24, Math.floor(left / 6e4) % 60, Math.floor(left / 1e3) % 60]; n.forEach((b, i) => { b.textContent = i ? pad(v[i]) : v[i]; }); });
    tick(); if (!root.__cd) root.__cd = setInterval(tick, 1000);
    root.querySelectorAll('[data-motions]').forEach(box => { const inp = box.querySelector('.b-search'); if (!inp || inp.__h) return; inp.__h = 1;
      inp.addEventListener('input', () => { const q = inp.value.trim().toLowerCase(); let n = 0; box.querySelectorAll('li').forEach(li => { const show = !q || li.dataset.q.includes(q); li.hidden = !show; n += show; }); box.querySelector('.b-none').hidden = !!n; }); });
    if (!root.__cp) { root.__cp = 1; root.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.b-copy'); if (!b) return;
      const done = () => { const t = b.textContent; b.textContent = 'Copied'; setTimeout(() => { b.textContent = t; }, 1400); };
      if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(done, () => {}); }); }
  };

  return { TYPES, TEMPLATES, render, renderBlock, clean, md, esc, href, img, video, navHtml, siteHeaderHtml, bannerHtml, footHtml, hydrate };
});
