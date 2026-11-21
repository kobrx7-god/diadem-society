// Public reads of site content (committees, debate motions, published documents). Training needs a staff sign-in.
const C = require('../lib/core');
const Q = { committees: 'select id,ab,name,blurb,meta,topics,body,sort from committees order by sort,id', motions: 'select id,text,sort from motions order by sort,id',
  docs: 'select id,title,kicker,version,body,sort from docs where published order by sort,id', training: 'select id,track,title,summary,body,sort from training order by sort,id' };
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  try { await C.init(); const e = (req.query || {}).e;
    if (!Q[e]) return res.status(404).json({ error: 'Unknown content.' });
    if (e === 'training' && !(await C.guard(req, res, C.ROLES))) return;
    res.status(200).json((await C.db().query(Q[e])).rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Content error.' }); }
};
