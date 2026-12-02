// The Librarian: a plain search-and-recommendation algorithm (no AI service). It scores every published book against the visitor's words
// and reports where each one stands: Department -> Category -> Shelf. Because the shelf location is read from the database for each search,
// moving a book (or renaming a shelf) is reflected at once, and new or edited books are indexed on the next query.
const STOP = new Set(('a an the and or of to for in on at by with from about is are was were be been am do does did can could would should will may might i me my we our you your it its this that these those ' +
  'where what which who how when why there here find show give tell get want need looking look search please help some any all more most book books resource resources material materials ' +
  'learn study read reading understand know information info guide guides content topic topics related regarding into than then so if as not no yes').split(' '));
// Domain vocabulary: shortcuts and near-synonyms that should reach the same books.
const SYN = { bp: ['british parliamentary'], rop: ['rules of procedure'], rops: ['rules of procedure'], ihl: ['international humanitarian law', 'geneva conventions'], poi: ['point of information'], pois: ['point of information'],
  gsl: ['general speakers list'], unsc: ['security council'], unga: ['general assembly'], un: ['united nations'], icj: ['international court of justice'], icc: ['international criminal court'],
  r2p: ['responsibility to protect'], udhr: ['universal declaration human rights'], wudc: ['british parliamentary'], mun: ['model united nations'], du: ['debate union'], ir: ['international relations'],
  judge: ['adjudication'], judging: ['adjudication'], adjudicator: ['adjudication'], draft: ['resolution'], resolutions: ['draft resolution'], caucus: ['moderated caucus', 'unmoderated caucus'],
  war: ['conflict'], invasion: ['conflict'], speech: ['speaker'], speeches: ['speaker'], rebut: ['rebuttal'], refute: ['rebuttal'], genocide: ['international law'], humanitarian: ['international humanitarian law'] };
const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2013\u2014]/g, '-');
const words = s => norm(s).replace(/'/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const SUF = ['ings', 'ing', 'ions', 'ion', 'ators', 'ator', 'ors', 'or', 'ies', 'es', 'ed', 's'];
const stem = w => {
  if (w.length <= 3) return w;
  for (const s of SUF) {
    if (!w.endsWith(s) || w.length - s.length < 4) continue;
    if (s === 's' && /(ss|us|is)$/.test(w)) continue;
    w = w.slice(0, -s.length) + (s === 'ies' ? 'y' : ''); break;
  }
  return w.replace(/e$/, '');
};
const lev = (a, b, max) => { if (Math.abs(a.length - b.length) > max) return max + 1; let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; let min = i; for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); min = Math.min(min, cur[j]); } if (min > max) return max + 1; prev = cur; } return prev[b.length]; };
const stems = s => words(s).map(stem);
const has = (hay, needle) => needle.length && hay.join(' ').includes(' ' + needle.join(' ') + ' ') ;   // contiguous phrase test on padded stems
const pad = a => [''].concat(a, ['']);

// Turns the visitor's sentence into weighted terms and phrases.
const parse = q => {
  const raw = words(q).filter(w => !STOP.has(w)), terms = new Map(), phrases = [];
  const add = (t, w) => { if (t && (terms.get(t) || 0) < w) terms.set(t, w); };
  raw.forEach(w => add(stem(w), 1));
  for (let i = 0; i + 1 < raw.length; i++) phrases.push([stem(raw[i]), stem(raw[i + 1])]);
  for (const w of raw) for (const ex of SYN[w] || []) { const e = stems(ex); e.forEach(t => add(t, .6)); if (e.length > 1) phrases.push(e); }
  return { raw, terms, phrases };
};

// books: [{ slug, title, author, description, tags[], chapters[{title, body}], dept, deptSlug, cat, shelfNo, shelfId }]
const index = books => books.map(b => {
  const body = []; (b.chapters || []).forEach(c => body.push(...stems(c.body)));
  const counts = new Map(); body.forEach(t => counts.set(t, (counts.get(t) || 0) + 1));
  const tagStems = (b.tags || []).map(t => stems(t)), loc = [...stems(b.dept), ...stems(b.cat)];
  return { b, title: stems(b.title), titleP: pad(stems(b.title)), tags: new Set(tagStems.flat()), tagList: tagStems, desc: new Set(stems(b.description)), descP: pad(stems(b.description)),
    chap: new Set((b.chapters || []).flatMap(c => stems(c.title))), loc: new Set(loc), author: new Set(stems(b.author)), counts, bodyP: pad(body) };
});

const score = (ix, P) => {
  let s = 0, matched = 0; const why = new Set(), vocab = [];
  for (const [t, w] of P.terms) {
    let hit = 0;
    if (ix.title.includes(t)) { hit += 10; why.add('title'); }
    if (ix.tags.has(t)) { hit += 7; why.add('tags'); }
    if (ix.loc.has(t)) { hit += 4; why.add('section'); }
    if (ix.chap.has(t)) { hit += 3.5; why.add('chapters'); }
    if (ix.desc.has(t)) { hit += 3; why.add('description'); }
    if (ix.author.has(t)) { hit += 2; why.add('author'); }
    const n = ix.counts.get(t) || 0; if (n) { hit += Math.min(4, 1 + Math.log2(n)); why.add('text'); }
    if (!hit && t.length >= 5) {                                  // typo tolerance: one slip (two for long words) against the book's own vocabulary
      const pool = [...ix.title, ...ix.tags, ...ix.chap, ...ix.desc], max = t.length >= 9 ? 2 : 1;
      if (pool.some(v => v.length >= 4 && lev(t, v, max) <= max)) { hit += 3; why.add('similar words'); }
    }
    if (hit) { matched += w; s += hit * w; }
  }
  for (const ph of P.phrases) {                                   // whole phrases ("moderated caucus") beat scattered words
    if (has(ix.titleP, ph)) { s += 8; why.add('title'); } if (ix.tagList.some(tl => has(pad(tl), ph))) { s += 6; why.add('tags'); }
    if (has(ix.descP, ph)) s += 4; if (has(ix.bodyP, ph)) { s += 3; why.add('text'); }
  }
  const total = [...P.terms.values()].reduce((a, b) => a + b, 0) || 1, coverage = Math.min(1, matched / total);
  return { score: s * (0.45 + 0.55 * coverage), why: [...why], coverage };
};

const snippet = (b, P) => {
  let best = null;
  for (const c of b.chapters || []) for (const para of String(c.body || '').split(/\n+/)) {
    const st = new Set(stems(para)); let n = 0; for (const t of P.terms.keys()) if (st.has(t)) n++;
    if (n && (!best || n > best.n)) best = { n, chapter: c.title, text: para.replace(/[#>*`|_-]+/g, ' ').replace(/\s+/g, ' ').trim() };
  }
  return best ? { chapter: best.chapter, text: best.text.length > 190 ? best.text.slice(0, 187).replace(/\s+\S*$/, '') + '…' : best.text } : null;
};
const locationOf = b => b.shelfNo != null ? { dept: b.dept, deptSlug: b.deptSlug, cat: b.cat, shelf: b.shelfNo, shelfId: b.shelfId, text: `${b.dept} → ${b.cat} → Shelf ${String(b.shelfNo).padStart(2, '0')}` } : { dept: '', cat: '', shelf: null, text: 'Reading desk (not yet shelved)' };

const related = (books, picks, exclude, limit = 4) => {
  const base = books.filter(b => picks.includes(b.slug)), tags = new Set(base.flatMap(b => (b.tags || []).map(norm))), cats = new Set(base.map(b => b.dept + '|' + b.cat)), depts = new Set(base.map(b => b.dept));
  return books.filter(b => !exclude.has(b.slug)).map(b => {
    const shared = (b.tags || []).filter(t => tags.has(norm(t))).length; let s = shared * 2;
    if (cats.has(b.dept + '|' + b.cat)) s += 3; else if (depts.has(b.dept)) s += 1;
    return { b, s };
  }).filter(x => x.s > 0).sort((a, c) => c.s - a.s || a.b.title.localeCompare(c.b.title)).slice(0, limit).map(x => ({ slug: x.b.slug, title: x.b.title, author: x.b.author, location: locationOf(x.b) }));
};

const search = (books, query, opts = {}) => {
  const q = String(query || '').slice(0, 300).trim(), P = parse(q), limit = opts.limit || 8;
  if (!P.terms.size) return { q, tokens: [], count: 0, results: [], related: [], message: q ? 'Try a few more specific words, such as a topic, a committee or a debate skill.' : 'Ask for a topic, for example "moderated caucuses" or "BP adjudication".' };
  const idx = index(books), scored = idx.map(ix => ({ ix, ...score(ix, P) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.ix.b.title.localeCompare(b.ix.b.title));
  const top = scored.length ? scored[0].score : 0, kept = scored.filter(x => x.score >= Math.max(3, top * 0.2)).slice(0, limit);
  const results = kept.map(x => ({ slug: x.ix.b.slug, title: x.ix.b.title, author: x.ix.b.author, description: x.ix.b.description, location: locationOf(x.ix.b), score: Math.round(x.score * 10) / 10,
    matched: x.why, snippet: snippet(x.ix.b, P) }));
  const rel = related(books, results.map(r => r.slug), new Set(results.map(r => r.slug)));
  const message = results.length ? `${results.length} book${results.length === 1 ? '' : 's'} found` : 'No book matches those words yet';
  return { q, tokens: [...P.terms.keys()], count: results.length, results, related: results.length ? rel : [], message };
};
module.exports = { search, locationOf, related, stem, parse };
