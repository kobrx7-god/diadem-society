// Live sessions ledger. Everyone may READ what the Committee / Debate Display needs; only SG and EB (MUN) and SG and Adjudicators (BP) may WRITE.
// Documents: events (a MUN committee or a BP round), sheets (one judge's marks), live (timers and speakers for an event), cfg (staff list and on-air round).
const C = require('../lib/core');
const KINDS = ['events', 'sheets', 'live', 'cfg'], ID = /^[A-Za-z0-9_.:-]{1,120}$/, MAXDOC = 200 * 1024;
const TITLE = { eb: 'Executive Board', adj: 'Adjudicator', sg: 'Secretary-General' };
let vCache = { at: 0, v: 0 };
const maxV = async D => { if (Date.now() - vCache.at < 600) return vCache.v; const v = Number((await D.query('select coalesce(max(v),0)::bigint m from session_docs')).rows[0].m); vCache = { at: Date.now(), v }; return v; };
const str = (v, n) => String(v == null ? '' : v).slice(0, n);

// The view of the ledger a given visitor may see.
const snapshot = async (D, can, roster) => {
  const { rows } = await D.query('select kind,id,data from session_docs where not deleted');
  const S = { events: {}, sheets: {}, live: {}, cfg: null };
  for (const r of rows) { if (r.kind === 'cfg') S.cfg = r.data; else if (S[r.kind]) S[r.kind][r.id] = r.data; }
  const accounts = new Set(roster.map(x => x.id)), onAir = (S.cfg && S.cfg.onAir) || {};
  const done = ev => {
    if (ev.kind === 'mun') return !!ev.closed;
    const judges = Object.keys(ev.panel || {}).filter(id => ev.panel[id] === 'judge' && accounts.has(id));
    return judges.length > 0 && judges.every(j => S.sheets[ev.id + '__' + j] && S.sheets[ev.id + '__' + j].finished);
  };
  const out = { events: {}, sheets: {}, live: {}, cfg: S.cfg ? { staff: S.cfg.staff || [], onAir: S.cfg.onAir || {} } : null };
  for (const [id, ev] of Object.entries(S.events)) {
    if (!ev || !ev.kind) continue;
    const ctl = !!can[ev.kind], isDone = done(ev), lv = S.live[id], airing = (lv && lv.mode && lv.mode !== 'idle') || onAir[ev.kind] === id;
    // Visitors see the committee, and only those rounds that are on air, running or finished. Upcoming rounds (motions, teams) stay private.
    if (!(ctl || ev.kind === 'mun' || airing || isDone)) continue;
    out.events[id] = ev; if (S.live[id]) out.live[id] = S.live[id];
    // Judges' marks stay private until the committee is closed or every judge has sealed.
    for (const [sid, sh] of Object.entries(S.sheets)) if (sh && sh.event === id && (ctl || isDone)) out.sheets[sid] = sh;
  }
  return out;
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    try { await C.init(); } catch (e) { return send(503, { error: 'The sessions ledger is unavailable: ' + e.message, offline: true }); }
    const D = C.db(), u = await C.userOf(req).catch(() => null);
    const can = { mun: !!u && C.canControl(u.role, 'mun'), bp: !!u && C.canControl(u.role, 'bp') };
    const me = u ? { sid: C.sid(u.sid_key || u.handle), name: u.name, title: TITLE[u.role] || u.name, role: u.role, ctl: can } : null;
    const users = (await D.query("select handle,sid_key,name,role from users where active and not banned and role in ('eb','adj','sg') order by name")).rows;
    const roster = users.map(x => ({ id: C.sid(x.sid_key || x.handle), name: x.name, title: TITLE[x.role], role: x.role, account: true }));
    // Executive Board belong to MUNSoc and Adjudicators to the Debate Union: each only sees the other's wing as nothing (the SG sees everyone).
    const roleOf = new Map(roster.map(x => [x.id, x.role])), mine = u ? u.role : '';
    const visible = roster.filter(x => mine === 'sg' || !((mine === 'eb' && x.role === 'adj') || (mine === 'adj' && x.role === 'eb')));

    if (req.method === 'GET') {
      const since = Math.max(0, parseInt((req.query || {}).since) || 0), v = await maxV(D);
      if (since && since === v) return send(200, { v, same: true, me });
      const snap = await snapshot(D, can, roster);
      // Names for the panel: everyone can see who sits on a panel, but only staff see the full roster.
      const used = new Set(); Object.values(snap.events).forEach(e => Object.keys(e.panel || {}).forEach(k => used.add(k)));
      return send(200, { v, ...snap, roster: (can.mun || can.bp) ? visible : roster.filter(x => used.has(x.id)).map(x => ({ ...x })), me });
    }
    if (req.method !== 'POST') return send(405, { error: 'Method not allowed.' });
    if (!u || !(can.mun || can.bp)) return send(403, { error: 'Only the Secretary-General, the Executive Board (MUN) and Adjudicators (BP) can use session controls.' });
    if (C.limited('sess:' + C.ipOf(req), 900, 60e3)) return send(429, { error: 'Too many changes at once. Slow down a moment.' });
    const b = await C.bodyOf(req), ops = Array.isArray(b.ops) ? b.ops.slice(0, 50) : [];
    const accounts = new Set(roster.map(x => x.id));
    const houseOf = async (kind, id, data) => {
      if (kind === 'events') { const old = (await D.query("select data from session_docs where kind='events' and id=$1 and not deleted", [id])).rows[0]; return { next: data && data.kind, prev: old && old.data && old.data.kind }; }
      const evId = kind === 'sheets' ? id.split('__')[0] : id, ev = (await D.query("select data from session_docs where kind='events' and id=$1 and not deleted", [evId])).rows[0];
      return { next: ev && ev.data && ev.data.kind, prev: ev && ev.data && ev.data.kind };
    };
    for (const op of ops) {
      const kind = String(op.kind || ''), id = String(op.id || ''), data = op.data == null ? null : op.data;
      if (!KINDS.includes(kind) || !ID.test(id)) return send(400, { error: 'Bad document.' });
      if (data !== null && (typeof data !== 'object' || JSON.stringify(data).length > MAXDOC)) return send(400, { error: 'That document is too large.' });
      let doc = data;
      if (kind === 'cfg') {
        if (id !== 'main') return send(400, { error: 'Bad document.' });
        if (doc) doc = { staff: (Array.isArray(doc.staff) ? doc.staff : []).slice(0, 400).map(x => ({ id: str(x.id, 60), name: str(x.name, 80), title: str(x.title, 80), account: accounts.has(str(x.id, 60)) })).filter(x => x.id && x.name),
          onAir: { ...(doc.onAir && doc.onAir.bp ? { bp: str(doc.onAir.bp, 120) } : {}) } };
      } else {
        const h = await houseOf(kind, id, doc);
        if (!h.next && !h.prev) { if (doc) return send(409, { error: 'That round or committee has not been saved yet.' }); }
        if ((h.next && !can[h.next]) || (h.prev && !can[h.prev])) return send(403, { error: 'Your account cannot change ' + (h.prev || h.next).toUpperCase() + ' sessions.' });
        if (kind === 'events' && doc && !['mun', 'bp'].includes(doc.kind)) return send(400, { error: 'Bad event.' });
        if (kind === 'events' && doc && doc.panel && typeof doc.panel === 'object') { const bar = doc.kind === 'mun' ? 'adj' : 'eb'; for (const k of Object.keys(doc.panel)) if (roleOf.get(k) === bar) delete doc.panel[k]; }   // no Adjudicators on MUN panels, no EB on BP panels
      }
      if (doc) await D.query("insert into session_docs(kind,id,data,deleted,v) values($1,$2,$3,false,nextval('session_seq')) on conflict(kind,id) do update set data=$3, deleted=false, v=nextval('session_seq')", [kind, id, JSON.stringify(doc)]);
      else await D.query("update session_docs set data=null, deleted=true, v=nextval('session_seq') where kind=$1 and id=$2", [kind, id]);
    }
    vCache = { at: 0, v: 0 };
    send(200, { ok: true, v: await maxV(D) });
  } catch (e) { console.error(e); send(500, { error: 'Sessions error.' }); }
};
