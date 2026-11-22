// Public reads of site content, including committee pages, editable British Parliamentary motions and open training.
const C = require('../lib/core');
const Q = { committees: `select id,slug,ab,name,data,sort from committees where not hidden order by sort,id`,
  motions: `select id,text,infoslide,cat,format,sort from motions where not hidden order by sort,id`,
  docs: 'select id,title,kicker,version,body,sort from docs where published order by sort,id',
  training: 'select id,track,title,summary,body,sort from training order by sort,id' };
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try { await C.init(); const e = (req.query || {}).e;
    if (e === 'settings') return res.status(200).json(C.publicSettings(await C.getSettings()));
    if (!Q[e]) return res.status(404).json({ error: 'Unknown content.' });
    const rows = (await C.db().query(Q[e])).rows;
    if (e === 'committees') return res.status(200).json(rows.map(r => ({ ...r.data, id: r.id, slug: r.slug || r.data.slug, ab: r.ab, name: r.name, sort: r.sort })));
    res.status(200).json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Content error.' }); }
};
