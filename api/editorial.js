// Publications, Awards and the Knowledge Library. GET is public (published content only); every write needs an SG account.
// Without ?page= this is the JSON API; with ?page=publications|awards|library (from server.js) it renders the public page.
const C = require('../lib/core'), M = require('../lib/md'), Lb = require('../lib/librarian'), P = require('../lib/editorial-pages');
const TONES = ['crimson', 'wine', 'gold', 'ink', 'ivory', 'ember'], FID = /^[0-9a-f]{16}$/;
const clip = (s, n) => String(s ?? '').trim().slice(0, n), fid = s => FID.test(String(s || '')) ? String(s) : '';
const D = () => C.db(), day = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? String(d) : null;
const uniqueSlug = async (table, base, id) => { base = M.slug(base) || 'item'; let s = base, n = 2;
  for (;;) { const r = await D().query(`select id from ${table} where slug=$1 and ($2::int is null or id<>$2)`, [s, id || null]); if (!r.rowCount) return s; s = base + '-' + n++; } };
const dropFiles = async ids => { ids = [...new Set(ids.filter(x => FID.test(x)))]; if (ids.length) await D().query('delete from files where id = any($1) and is_public', [ids]); };

// ---- loaders
const loadBooks = async all => (await D().query(`select b.id,b.slug,b.title,b.author,b.description,b.tags,b.cover,b.chapters,b.refs,b.published,b.updated_at,b.shelf_id,
    s.no,s.label,c.id cat_id,c.name cat,d.id dept_id,d.name dept,d.slug dslug
  from lib_books b left join lib_shelves s on s.id=b.shelf_id left join lib_cats c on c.id=s.cat_id left join lib_depts d on d.id=c.dept_id
  where ($1 or b.published) order by d.sort,d.id,c.sort,c.id,s.no,b.sort,b.id`, [!!all])).rows.map(r => ({ id: r.id, slug: r.slug, title: r.title, author: r.author, description: r.description, tags: r.tags || [], cover: r.cover || {},
    chapters: Array.isArray(r.chapters) ? r.chapters : [], refs: r.refs, published: r.published, updated: r.updated_at, dept: r.dept || '', deptSlug: r.dslug || '', cat: r.cat || '', catId: r.cat_id, shelfNo: r.no, shelfId: r.shelf_id, shelfLabel: r.label || '' }));
const loadStructure = async () => { const [d, c, s] = await Promise.all([D().query('select * from lib_depts order by sort,id'), D().query('select * from lib_cats order by sort,id'), D().query('select * from lib_shelves order by cat_id,no')]);
  return d.rows.map(x => ({ id: x.id, slug: x.slug, name: x.name, blurb: x.blurb, cats: c.rows.filter(y => y.dept_id === x.id).map(y => ({ id: y.id, name: y.name, shelves: s.rows.filter(z => z.cat_id === y.id).map(z => ({ id: z.id, no: z.no, label: z.label })) })) })); };
const spine = b => ({ slug: b.slug, title: b.title, author: b.author, tone: TONES.includes(b.cover.tone) ? b.cover.tone : 'crimson', image: fid(b.cover.image), description: b.description });
const hall = async () => { const [depts, books] = await Promise.all([loadStructure(), loadBooks(false)]);
  for (const d of depts) for (const c of d.cats) for (const s of c.shelves) s.books = books.filter(b => b.shelfId === s.id).map(spine);
  return { depts, unshelved: books.filter(b => b.shelfId == null).map(spine), total: books.length }; };
const cats = async kind => (await D().query('select name from ed_cats where kind=$1 order by sort,name', [kind])).rows.map(r => r.name);
const pubRow = r => ({ id: r.id, slug: r.slug, title: r.title, subtitle: r.subtitle, author: r.author, category: r.category, cover: r.cover, cover_alt: r.cover_alt, body: r.body, photos: r.photos || [], published: r.published, published_at: r.published_at, updated_at: r.updated_at });
const awardRow = r => ({ id: r.id, recipient: r.recipient, title: r.title, category: r.category, format: r.format, event: r.event, date: r.award_date ? new Date(r.award_date).toISOString().slice(0, 10) : '', description: r.description, cert: r.cert, cert_type: r.cert_type, published: r.published });
const bookOut = b => ({ ...b, location: Lb.locationOf(b) });

module.exports = async (req, res) => {
  const send = (c, o) => res.status(c).json(o), q = req.query || {};
  try {
    if (q.page) return renderPage(req, res);
    const e = String(q.e || '');
    if (req.method === 'GET') {
      if (e === 'admin') { const u = await C.guard(req, res, ['sg']); if (!u) return; const kind = String(q.kind || '');
        if (kind === 'pubs') return send(200, { items: (await D().query('select * from ed_pubs order by coalesce(published_at,created_at) desc,id desc')).rows.map(pubRow), cats: await cats('pub') });
        if (kind === 'awards') { const items = (await D().query('select * from ed_awards order by award_date desc nulls last,id desc')).rows.map(awardRow); return send(200, { items, cats: await cats('award') }); }
        if (kind === 'library') { const [structure, books] = await Promise.all([loadStructure(), loadBooks(true)]); return send(200, { structure, books: books.map(bookOut) }); }
        return send(400, { error: 'Unknown list.' }); }
      await C.init(); res.setHeader('Cache-Control', 'no-store');
      if (e === 'library') return send(200, await hall());
      if (e === 'book') { const books = await loadBooks(false), b = books.find(x => x.slug === String(q.slug || '')); if (!b) return send(404, { error: 'No such book.' });
        const rel = Lb.related(books, [b.slug], new Set([b.slug]));
        return send(200, { slug: b.slug, title: b.title, author: b.author, description: b.description, tags: b.tags, tone: TONES.includes(b.cover.tone) ? b.cover.tone : 'crimson', image: fid(b.cover.image), updated: b.updated,
          location: Lb.locationOf(b), chapters: b.chapters.map(c => ({ title: c.title, html: M.render(c.body) })), refsHtml: b.refs ? M.render(b.refs) : '', related: rel }); }
      if (e === 'librarian') { if (C.limited('lib:' + C.ipOf(req), 90, 60e3)) return send(429, { error: 'Too many searches. Please wait a moment.' }); return send(200, Lb.search(await loadBooks(false), q.q)); }
      if (e === 'pubs') return send(200, { cats: await cats('pub'), items: (await D().query('select slug,title,subtitle,author,category,cover,published_at from ed_pubs where published order by published_at desc,id desc')).rows });
      if (e === 'awards') return send(200, { cats: await cats('award'), items: (await D().query('select * from ed_awards where published order by award_date desc nulls last,id desc')).rows.map(awardRow) });
      return send(400, { error: 'Unknown request.' });
    }
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed.' });
    const u = await C.guard(req, res, ['sg']); if (!u) return;
    const b = await C.bodyOf(req), op = String(b.op || '');
    if (op === 'preview') return send(200, { html: M.render(String(b.md || '').slice(0, 200000)) });
    // ---- categories (publications and awards)
    if (op === 'cat.save') { const kind = b.kind === 'award' ? 'award' : 'pub', name = clip(b.name, 80); if (!name) return send(400, { error: 'Give the category a name.' });
      const old = clip(b.old, 80);
      if (old) { if (old !== name && (await D().query('select 1 from ed_cats where kind=$1 and name=$2', [kind, name])).rowCount) return send(409, { error: 'That category already exists.' });
        await D().query('update ed_cats set name=$3 where kind=$1 and name=$2', [kind, old, name]); await D().query(`update ${kind === 'pub' ? 'ed_pubs' : 'ed_awards'} set category=$2 where category=$1`, [old, name]); }
      else { if ((await D().query('select 1 from ed_cats where kind=$1 and name=$2', [kind, name])).rowCount) return send(409, { error: 'That category already exists.' });
        await D().query('insert into ed_cats(kind,name,sort) values($1,$2,(select coalesce(max(sort),-1)+1 from ed_cats where kind=$1))', [kind, name]); }
      return send(200, { ok: true, cats: await cats(kind) }); }
    if (op === 'cat.delete') { const kind = b.kind === 'award' ? 'award' : 'pub', name = clip(b.name, 80);
      const n = (await D().query(`select count(*)::int n from ${kind === 'pub' ? 'ed_pubs' : 'ed_awards'} where category=$1`, [name])).rows[0].n;
      if (n) return send(409, { error: `${n} ${kind === 'pub' ? 'publication(s)' : 'award record(s)'} still use this category. Move them first.` });
      await D().query('delete from ed_cats where kind=$1 and name=$2', [kind, name]); return send(200, { ok: true, cats: await cats(kind) }); }
    if (op === 'cat.move') { const kind = b.kind === 'award' ? 'award' : 'pub', list = await cats(kind), i = list.indexOf(clip(b.name, 80)), j = i + (b.dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= list.length) return send(200, { ok: true, cats: list });
      [list[i], list[j]] = [list[j], list[i]]; for (let k = 0; k < list.length; k++) await D().query('update ed_cats set sort=$3 where kind=$1 and name=$2', [kind, list[k], k]);
      return send(200, { ok: true, cats: list }); }
    // ---- publications
    if (op === 'pub.save') {
      const title = clip(b.title, 200); if (!title) return send(400, { error: 'A publication needs a title.' });
      const category = clip(b.category, 80); if (category && !(await cats('pub')).includes(category)) return send(400, { error: 'Choose one of the existing categories (or add it first).' });
      const photos = (Array.isArray(b.photos) ? b.photos : []).slice(0, 80).map(p => ({ id: fid(p && p.id), caption: clip(p && p.caption, 300), credit: clip(p && p.credit, 120) })).filter(p => p.id);
      const f = { subtitle: clip(b.subtitle, 300), author: clip(b.author, 120), cover: fid(b.cover), cover_alt: clip(b.cover_alt, 300), body: String(b.body || '').slice(0, 200000) }, want = b.published === true;
      let id = parseInt(b.id), old = null;
      if (id) { old = (await D().query('select * from ed_pubs where id=$1', [id])).rows[0]; if (!old) return send(404, { error: 'That publication no longer exists.' }); }
      const when = day(b.date), stamp = when ? when + 'T12:00:00Z' : null;
      if (old) { await D().query('update ed_pubs set title=$2,subtitle=$3,author=$4,category=$5,cover=$6,cover_alt=$7,body=$8,photos=$9,published=$10,published_at=case when $10 then coalesce($11::timestamptz,published_at,now()) else coalesce($11::timestamptz,published_at) end,updated_at=now() where id=$1',
          [id, title, f.subtitle, f.author, category, f.cover, f.cover_alt, f.body, JSON.stringify(photos), want, stamp]);
        await dropFiles([old.cover, ...(old.photos || []).map(p => p.id)].filter(x => x && x !== f.cover && !photos.some(p => p.id === x))); }
      else { const slug = await uniqueSlug('ed_pubs', b.slug || title);
        id = (await D().query('insert into ed_pubs(slug,title,subtitle,author,category,cover,cover_alt,body,photos,published,published_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,case when $10 then coalesce($11::timestamptz,now()) else $11::timestamptz end) returning id',
          [slug, title, f.subtitle, f.author, category, f.cover, f.cover_alt, f.body, JSON.stringify(photos), want, stamp])).rows[0].id; }
      return send(200, { ok: true, item: pubRow((await D().query('select * from ed_pubs where id=$1', [id])).rows[0]) }); }
    if (op === 'pub.publish') { const r = await D().query('update ed_pubs set published=$2,published_at=case when $2 then coalesce(published_at,now()) else published_at end,updated_at=now() where id=$1 returning *', [parseInt(b.id), b.published === true]);
      return r.rowCount ? send(200, { ok: true, item: pubRow(r.rows[0]) }) : send(404, { error: 'No such publication.' }); }
    if (op === 'pub.delete') { const r = await D().query('delete from ed_pubs where id=$1 returning cover,photos', [parseInt(b.id)]); if (!r.rowCount) return send(404, { error: 'No such publication.' });
      await dropFiles([r.rows[0].cover, ...(r.rows[0].photos || []).map(p => p.id)]); return send(200, { ok: true }); }
    // ---- awards
    if (op === 'award.save') {
      const recipient = clip(b.recipient, 160), title = clip(b.title, 200); if (!recipient || !title) return send(400, { error: 'An award needs a recipient and a title.' });
      const category = clip(b.category, 80); if (category && !(await cats('award')).includes(category)) return send(400, { error: 'Choose one of the existing categories (or add it first).' });
      const f = [recipient, title, category, clip(b.format, 120), clip(b.event, 200), day(b.date), String(b.description || '').slice(0, 4000), fid(b.cert), ['image', 'pdf'].includes(b.cert_type) ? b.cert_type : '', b.published !== false];
      const id = parseInt(b.id);
      if (id) { const old = (await D().query('select cert from ed_awards where id=$1', [id])).rows[0]; if (!old) return send(404, { error: 'That record no longer exists.' });
        await D().query('update ed_awards set recipient=$2,title=$3,category=$4,format=$5,event=$6,award_date=$7,description=$8,cert=$9,cert_type=$10,published=$11,updated_at=now() where id=$1', [id, ...f]); if (old.cert && old.cert !== f[7]) await dropFiles([old.cert]);
        return send(200, { ok: true, item: awardRow((await D().query('select * from ed_awards where id=$1', [id])).rows[0]) }); }
      const r = await D().query('insert into ed_awards(recipient,title,category,format,event,award_date,description,cert,cert_type,published) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *', f); return send(200, { ok: true, item: awardRow(r.rows[0]) }); }
    if (op === 'award.rename') { const col = b.field === 'recipient' ? 'recipient' : 'event', from = clip(b.from, 200), to = clip(b.to, 200); if (!from || !to) return send(400, { error: 'Give both the current and the new name.' });
      const r = await D().query(`update ed_awards set ${col}=$2,updated_at=now() where ${col}=$1`, [from, to]); return send(200, { ok: true, changed: r.rowCount }); }   // fixes a recipient or event name across every record
    if (op === 'award.delete') { const r = await D().query('delete from ed_awards where id=$1 returning cert', [parseInt(b.id)]); if (!r.rowCount) return send(404, { error: 'No such record.' }); await dropFiles([r.rows[0].cert]); return send(200, { ok: true }); }
    // ---- library structure
    if (op === 'dept.save') { const name = clip(b.name, 80); if (!name) return send(400, { error: 'Give the department a name.' }); const id = parseInt(b.id), blurb = clip(b.blurb, 300);
      if (id) { const r = await D().query('update lib_depts set name=$2,blurb=$3 where id=$1 returning id', [id, name, blurb]); if (!r.rowCount) return send(404, { error: 'No such department.' }); }
      else await D().query("insert into lib_depts(slug,name,blurb,sort) values($1,$2,$3,(select coalesce(max(sort),-1)+1 from lib_depts))", [await uniqueSlug('lib_depts', name), name, blurb]);
      return send(200, { ok: true }); }
    if (op === 'dept.delete') { await D().query('delete from lib_depts where id=$1', [parseInt(b.id)]); return send(200, { ok: true }); }   // its categories and shelves go too; the books stay, unshelved
    if (op === 'lcat.save') { const name = clip(b.name, 80); if (!name) return send(400, { error: 'Give the category a name.' }); const id = parseInt(b.id);
      if (id) { const r = await D().query('update lib_cats set name=$2 where id=$1 returning id', [id, name]); if (!r.rowCount) return send(404, { error: 'No such category.' }); }
      else { const dpt = parseInt(b.dept_id); if (!(await D().query('select 1 from lib_depts where id=$1', [dpt])).rowCount) return send(400, { error: 'Choose a department.' });
        const cat = (await D().query('insert into lib_cats(dept_id,name,sort) values($1,$2,(select coalesce(max(sort),-1)+1 from lib_cats where dept_id=$1)) returning id', [dpt, name])).rows[0];
        await D().query('insert into lib_shelves(cat_id,no) values($1,1)', [cat.id]); }   // every new category starts with Shelf 01
      return send(200, { ok: true }); }
    if (op === 'lcat.delete') { await D().query('delete from lib_cats where id=$1', [parseInt(b.id)]); return send(200, { ok: true }); }
    if (op === 'shelf.save') { const no = parseInt(b.no), label = clip(b.label, 80); if (!(no >= 1 && no <= 99)) return send(400, { error: 'Shelf numbers run from 1 to 99.' }); const id = parseInt(b.id);
      try { if (id) { const r = await D().query('update lib_shelves set no=$2,label=$3 where id=$1 returning id', [id, no, label]); if (!r.rowCount) return send(404, { error: 'No such shelf.' }); }
        else { const cat = parseInt(b.cat_id); if (!(await D().query('select 1 from lib_cats where id=$1', [cat])).rowCount) return send(400, { error: 'Choose a category.' }); await D().query('insert into lib_shelves(cat_id,no,label) values($1,$2,$3)', [cat, no, label]); } }
      catch (x) { if (x.code === '23505') return send(409, { error: 'That category already has a shelf with this number.' }); throw x; }
      return send(200, { ok: true }); }
    if (op === 'shelf.delete') { await D().query('delete from lib_shelves where id=$1', [parseInt(b.id)]); return send(200, { ok: true }); }
    // ---- books
    if (op === 'book.save') {
      const title = clip(b.title, 200); if (!title) return send(400, { error: 'A book needs a title.' });
      const tags = [...new Set((Array.isArray(b.tags) ? b.tags : String(b.tags || '').split(',')).map(t => clip(t, 40).toLowerCase()).filter(Boolean))].slice(0, 30);
      const chapters = (Array.isArray(b.chapters) ? b.chapters : []).slice(0, 80).map(c => ({ title: clip(c && c.title, 160), body: String((c && c.body) || '').slice(0, 120000) })).filter(c => c.title || c.body.trim()).map((c, i) => ({ ...c, title: c.title || 'Chapter ' + (i + 1) }));
      let shelf = b.shelf_id === null || b.shelf_id === '' || b.shelf_id === undefined ? null : parseInt(b.shelf_id);
      if (shelf !== null && !(await D().query('select 1 from lib_shelves where id=$1', [shelf])).rowCount) return send(400, { error: 'That shelf does not exist.' });
      const cover = { tone: TONES.includes(b.cover && b.cover.tone) ? b.cover.tone : 'crimson', image: fid(b.cover && b.cover.image) };
      const f = [title, clip(b.author, 160), clip(b.description, 600), tags, shelf, JSON.stringify(cover), JSON.stringify(chapters), String(b.refs || '').slice(0, 20000), b.published === true];
      const id = parseInt(b.id);
      if (id) { const old = (await D().query('select cover from lib_books where id=$1', [id])).rows[0]; if (!old) return send(404, { error: 'That book no longer exists.' });
        await D().query('update lib_books set title=$2,author=$3,description=$4,tags=$5,shelf_id=$6,cover=$7,chapters=$8,refs=$9,published=$10,updated_at=now() where id=$1', [id, ...f]);
        if (old.cover && old.cover.image && old.cover.image !== cover.image) await dropFiles([old.cover.image]);
        return send(200, { ok: true, id }); }
      const slug = await uniqueSlug('lib_books', b.slug || title);
      const r = await D().query('insert into lib_books(slug,title,author,description,tags,shelf_id,cover,chapters,refs,published,sort) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,(select coalesce(max(sort),-1)+1 from lib_books)) returning id', [slug, ...f]);
      return send(200, { ok: true, id: r.rows[0].id }); }
    if (op === 'book.publish') { const r = await D().query('update lib_books set published=$2,updated_at=now() where id=$1 returning id', [parseInt(b.id), b.published === true]); return r.rowCount ? send(200, { ok: true }) : send(404, { error: 'No such book.' }); }
    if (op === 'book.delete') { const r = await D().query('delete from lib_books where id=$1 returning cover', [parseInt(b.id)]); if (!r.rowCount) return send(404, { error: 'No such book.' });
      if (r.rows[0].cover && r.rows[0].cover.image) await dropFiles([r.rows[0].cover.image]); return send(200, { ok: true }); }
    return send(400, { error: 'Unknown action.' });
  } catch (e) {
    if (e && e.dbDown) return send(503, { error: 'The database is not available right now.', dbDown: true });
    console.error('editorial:', e && (e.stack || e)); return send(500, { error: 'Something went wrong. Please try again.' });
  }
};

// ---- public pages
async function renderPage(req, res) {
  const q = req.query, name = String(q.page), slug = String(q.slug || '').replace(/\/+$/, '');
  const out = (code, html, noindex) => { res.status(code).type('html'); res.setHeader('Cache-Control', 'no-store'); if (noindex) res.setHeader('X-Robots-Tag', 'noindex'); return res.send(html); };
  let settings; try { await C.init(); settings = await C.settingsOrDefault(); } catch (e) { settings = await C.settingsOrDefault().catch(() => ({ nav: [] })); return out(503, P.message(settings, '/' + name + '/', 'This section is temporarily unavailable', 'The database could not be reached. Please try again in a moment.')); }
  const viewer = await C.userOf(req).catch(() => null), isSG = !!viewer && viewer.role === 'sg', local = '/' + name + '/' + (slug ? slug + '/' : '');
  const ctx = { settings, local, isSG, canonical: settings.siteUrl ? String(settings.siteUrl).replace(/\/+$/, '') + local : '' };
  try {
    if (name === 'publications') {
      if (!slug) { const category = clip(q.cat, 80), all = (await D().query('select slug,title,subtitle,author,category,cover,cover_alt,published_at from ed_pubs where published order by published_at desc,id desc')).rows;
        return out(200, P.publications({ ...ctx, cats: await cats('pub'), all, category })); }
      const r = (await D().query('select * from ed_pubs where slug=$1', [slug])).rows[0];
      if (!r || (!r.published && !isSG)) return out(404, P.message(settings, local, 'Publication not found', 'That article is not published, or the address is wrong.'), true);
      const more = (await D().query('select slug,title,author,category,cover,published_at from ed_pubs where published and id<>$1 and ($2 = \'\' or category=$2) order by published_at desc limit 3', [r.id, r.category])).rows;
      return out(200, P.article({ ...ctx, item: pubRow(r), html: M.render(r.body), more, draft: !r.published }), !r.published);
    }
    if (name === 'awards') return out(200, P.awards({ ...ctx, cats: await cats('award'), items: (await D().query('select * from ed_awards where published order by award_date desc nulls last,id desc')).rows.map(awardRow) }));
    if (name === 'library') { const data = await hall(); return out(200, P.library({ ...ctx, data, open: slug, query: clip(q.q, 200) })); }
  } catch (e) { console.error('editorial page:', e && (e.stack || e)); return out(500, P.message(settings, local, 'This page could not be loaded', 'Something went wrong on our side. Please refresh or try again later.')); }
  return out(404, P.message(settings, local, 'Page not found', 'There is nothing at this address.'), true);
}
