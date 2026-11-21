const C = require('../lib/core');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    await C.init();
    const D = C.db();
    if (req.method === 'GET') {
      const row = (await D.query("select value from meta where key='site_overrides'")).rows[0];
      return res.status(200).json(row ? JSON.parse(row.value) : {});
    }
    if (req.method === 'PUT') {
      const u = await C.guard(req, res, ['sg']); if (!u) return;
      const b = await C.bodyOf(req), data = b && typeof b === 'object' ? b : {}, serialized = JSON.stringify(data);
      if (serialized.length > 250000) return res.status(413).json({ error: 'Site changes are too large to save in one update.' });
      await D.query("insert into meta(key,value) values('site_overrides',$1) on conflict(key) do update set value=excluded.value", [serialized]);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'Method not allowed.' });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Site editor error.' }); }
};
