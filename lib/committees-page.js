// Committees live in their own subdirectory: /committees/ (the list) and /committees/<slug>/ (one committee).
// The content is the same rows the Secretariat edits in Admin -> Committees, so an edit there shows up here
// immediately. This file only turns those rows into pages; it never stores anything.
const B = require('../public/assets/blocks');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// JSON that is safe to place inside a <script> element.
const json = v => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const SLUG = /^[a-z0-9][a-z0-9-]{0,60}$/;
const short = (s, n = 150) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };

// French and Hindi wording for the list page (the same wording the Society page uses). Committee pages themselves stay English, as before.
const T = {
  fr: { kicker: 'Comités de MUNSoc', title: 'Les comités que nous simulons', body: "Ouvrez un comité pour découvrir son rôle, son fonctionnement à DIADEM et ce qu'il faut préparer. Vous ne choisissez pas de comité à l'inscription.",
    view: 'Voir le comité', moreT: "D'autres pourraient venir", moreD: "De nouveaux comités s'ajoutent à mesure que DIADEM grandit. Rien n'est promis ; toute nouveauté est annoncée sur le tableau d'affichage.", moreM: "Voir le tableau d'affichage", back: 'Tous les comités', note: 'Cette page est en anglais.' },
  hi: { kicker: 'MUNSoc की कमेटियाँ', title: 'जिन कमेटियों का हम अभ्यास करते हैं', body: 'किसी कमेटी को खोलकर देखें कि वह क्या करती है, DIADEM में कैसे चलती है और क्या तैयारी करनी है। पंजीकरण के समय आपको कोई कमेटी नहीं चुननी।',
    view: 'कमेटी देखें', moreT: 'और भी आ सकती हैं', moreD: 'DIADEM के बढ़ने के साथ नई समितियाँ जुड़ती हैं। कोई वादा नहीं; जो भी नया होगा, नोटिस बोर्ड पर लगेगा।', moreM: 'नोटिस बोर्ड देखें', back: 'सभी कमेटियाँ', note: 'यह पेज अंग्रेज़ी में है।' }
};

// Applies the visitor's saved language (the Society page stores it as "dusoc-lang") to the list page.
const langScript = tr => `<script>(()=>{const L=${json(T)},TR=${json(tr)};let s='';try{s=localStorage.getItem('dusoc-lang')||''}catch(e){}if(!s)s=navigator.language||'';
const k=/^fr/i.test(s)?'fr':/^hi/i.test(s)?'hi':'';if(!k)return;const d=L[k];document.documentElement.lang=k;
document.querySelectorAll('[data-cm]').forEach(e=>{const v=d[e.dataset.cm];if(v==null)return;e.textContent=e.dataset.cm==='view'?v+' →':e.dataset.cm==='back'?'← '+v:v});
document.querySelectorAll('.cmf[data-slug]').forEach(c=>{const t=(TR[c.dataset.slug]||{})[k];if(!t)return;[['name','.nm'],['blurb','p'],['meta','.meta']].forEach(([f,q])=>{c.querySelectorAll(q).forEach(n=>{if(t[f])n.textContent=t[f]})})});
const n=document.querySelector('[data-cm-note]');if(n){n.textContent=d.note;n.hidden=false}})();</script>`;

const shell = ({ title, description, settings, local, body, noindex, tail = '' }) => {
  const canonical = settings.siteUrl ? esc(settings.siteUrl + local) : '';
  return `<!doctype html><html lang="en" data-od="inline"><head><link rel="stylesheet" href="/assets/cursors.css"><script defer src="/assets/cursors.js"></script><link rel="icon" type="image/png" sizes="64x64" href="/assets/favicon.png"><link rel="apple-touch-icon" sizes="180x180" href="/assets/apple-touch-icon.png"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <title>${esc(title)} · DIADEM Society</title>${description ? `<meta name="description" content="${esc(short(description, 300))}">` : ''}<meta name="theme-color" content="#0e0608"><meta name="color-scheme" content="dark">${noindex ? '<meta name="robots" content="noindex,nofollow">' : ''}${canonical ? `<link rel="canonical" href="${canonical}">` : ''}
    <link rel="stylesheet" href="/assets/fonts.css"><link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/committees.css"><style>:root{--nav-on:${esc(settings.accent || '#a81d2c')}}@font-face{font-display:swap}</style>
    <script src="/assets/onediadem.js"></script></head><body class="dp-body">
    ${B.navHtml(settings, local)}${body}${B.footHtml()}${tail}</body></html>`;
};

// Two-sided card: the front is the picture uploaded in Admin -> Committees, the back has the details. Hover (or tap, or keyboard focus) flips it.
const sized = u => (u && u.startsWith('/api/files/') ? u + '?w=720' : u || '');
const pic = c => sized(c.img), picBack = c => sized(c.imgBack);
const card = (c, isSG) => {
  const front = pic(c) ? `<img src="${esc(pic(c))}" alt="${esc(c.imgAlt || c.name)}" loading="lazy" decoding="async">` : `<span class="cmf-ph" aria-hidden="true">${esc(c.ab)}</span>`;
  return `<a class="cmf${c.hidden ? ' is-hidden' : ''}"${isSG && c.id ? ` data-oe="committee" data-oe-id="${esc(c.id)}"` : ''} href="/committees/${esc(c.slug)}/" data-slug="${esc(c.slug)}" aria-label="${esc(c.name)}">`
    + `<span class="cmf-in"><span class="cmf-face cmf-front">${front}<span class="cmf-shade"></span><span class="cmf-cap"><b class="ab">${esc(c.ab)}</b><span class="nm">${esc(c.name)}</span></span><span class="cmf-hint" data-cm="flip">Hover to flip</span></span>`
    + (picBack(c)
      ? `<span class="cmf-face cmf-back has-img"><img src="${esc(picBack(c))}" alt="" loading="lazy" decoding="async"><span class="cmf-sr">${esc(c.name)}. ${esc(c.blurb || short(c.lede))}</span><span class="go" data-cm="view">View committee →</span></span>`
      : `<span class="cmf-face cmf-back"><span class="ab">${esc(c.ab)}</span><span class="nm">${esc(c.name)}</span><p>${esc(c.blurb || short(c.lede))}</p><span class="meta">${esc(c.meta || c.tag || '')}${isSG && c.hidden ? ' · Hidden from the public' : ''}</span><span class="go" data-cm="view">View committee →</span></span>`)
    + `</span></a>`;
};
const flipScript = `<script>(()=>{if(matchMedia('(hover:hover)').matches){document.querySelectorAll('[data-cm=flip]').forEach(e=>e.textContent='Hover to flip');return}
document.querySelectorAll('[data-cm=flip]').forEach(e=>e.textContent='Tap to flip');
document.querySelectorAll('.cmf').forEach(c=>c.addEventListener('click',e=>{if(c.classList.contains('is-flipped'))return;e.preventDefault();document.querySelectorAll('.cmf.is-flipped').forEach(x=>x.classList.remove('is-flipped'));c.classList.add('is-flipped')}))})();</script>`;

const listPage = ({ committees, settings, isSG }) => {
  const noticesHidden = (settings.hiddenPages || []).includes('notices');
  const more = `<div class="cmt more"><span class="plus" aria-hidden="true">+</span><div class="ab" data-cm="moreT">More might come</div><p data-cm="moreD">New committees are added as DIADEM grows. Nothing is promised; anything new is posted on the notice board.</p>`
    + (noticesHidden ? '' : `<a class="meta" href="/notices/" data-cm="moreM">Watch the notice board</a>`) + '</div>';
  const tools = '';
  const tr = {}; committees.forEach(c => { if (c.tr && Object.keys(c.tr).length) tr[c.slug] = c.tr; });
  const body = `<main class="cm" id="main">${tools}<header class="cm-head"><span class="kicker" data-cm="kicker">MUNSoc committees</span><h1 class="cm-title" data-cm="title">The committees we simulate</h1>`
    + `<p class="lead" data-cm="body">Open a committee to see what it does, how it runs at DIADEM and what to prepare. You don't pick a committee when you register.</p></header>`
    + `<div class="committees" id="cmtGrid"${isSG ? ' data-oe-add="committee"' : ''}>${committees.map(c => card(c, isSG)).join('')}${more}</div></main>`;
  return shell({ title: 'Committees', description: 'The committees MUNSoc members train for at DIADEM: what each one does, how it runs and what to prepare.', settings, local: '/committees/', body, tail: langScript(tr) + flipScript });
};

const list = items => Array.isArray(items) && items.length ? `<ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
const text = s => String(s || '').trim() ? `<div class="md-body">${B.md(s)}</div>` : '';
const section = (title, inner) => inner ? `<section class="cp-sec"><h2>${esc(title)}</h2>${inner}</section>` : '';

const detailPage = ({ c, all, settings, isSG }) => {
  const facts = (Array.isArray(c.facts) ? c.facts : []).filter(f => f && (f[0] || f[1]));
  const reg = B.href(settings.registerHref) || '/#register';
  const i = all.findIndex(x => x.slug === c.slug), many = all.length > 1;
  const pn = (o, label) => `<a class="cp-pn-a" href="/committees/${esc(o.slug)}/"><small>${label}</small><b>${esc(o.ab + (o.sub ? ' · ' + o.sub : ''))}</b></a>`;
  const tools = isSG && c.hidden ? '<div class="cm-tools"><span class="cm-flag">Hidden</span><span>Only the Secretariat can see this page until it is unhidden.</span></div>' : '';
  const body = `<main class="cm" id="main"${isSG && c.id ? ` data-oe="committee" data-oe-id="${esc(c.id)}"` : ''}>${tools}<a class="crumb" href="/committees/" data-cm="back">← All committees</a>`
    + `<header class="cp-head"><div class="cp-ab">${esc(c.ab)}</div><div class="cp-ht">${c.tag ? `<span class="kicker">${esc(c.tag)}</span>` : ''}<h1 class="cp-name">${esc(c.name)}</h1>${c.sub ? `<p class="cp-sub">${esc(c.sub)}</p>` : ''}${c.lede ? `<p class="cp-lede">${esc(c.lede)}</p>` : ''}</div></header>`
    + `<p class="lang-note" data-cm-note hidden>This page is in English.</p>`
    + `<div class="cp-grid"><div class="cp-main">${section('About the committee', text(c.about))}${section(c.doesTitle || 'What it does', list(c.does))}${section('How it runs at DIADEM', text(c.runs))}`
    + `${section('What to prepare', list(c.prep))}${section('Example agendas', list(c.topics))}${section('Additional notes', text(c.extra))}</div>`
    + `<aside class="cp-facts">${facts.length ? `<span class="kicker">Quick facts</span><dl>${facts.map(f => `<dt>${esc(f[0])}</dt><dd>${esc(f[1])}</dd>`).join('')}</dl>` : ''}`
    + `<a class="btn ghost sm" href="/#rules">Rules of Procedure →</a><a class="btn sm" href="${esc(reg)}">Register for DIADEM</a></aside></div>`
    + (many && i >= 0 ? `<nav class="cp-pn" aria-label="Other committees">${pn(all[(i - 1 + all.length) % all.length], 'Previous')}${pn(all[(i + 1) % all.length], 'Next')}</nav>` : '') + '</main>';
  return shell({ title: `${c.name} (${c.ab})`, description: c.lede || c.blurb, settings, local: `/committees/${c.slug}/`, body, noindex: !!c.hidden, tail: langScript({}) });
};

const notFound = settings => shell({ title: 'Committee not found', description: '', settings, local: '/committees/', noindex: true,
  body: `<main class="cm" id="main"><a class="crumb" href="/committees/" data-cm="back">← All committees</a><header class="cm-head"><h1 class="cm-title">Committee not found</h1><p class="lead">This committee may have been renamed or hidden by the Secretariat.</p></header><a class="btn" href="/committees/">See all committees</a></main>`, tail: langScript({}) });

module.exports = { listPage, detailPage, notFound, SLUG };
