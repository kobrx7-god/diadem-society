// Weekly MUN / Debate Union allotments.
// Public:  GET ?id=DIA-0007[&week=YYYY-MM-DD]   what that member is allotted this week (published weeks only; nothing else about the member is returned).
// SG only: GET ?a=weeks | ?a=week&week=       the week editor.   PUT ?a=save        save edited rows.
//          POST ?a=publish | ?a=import | ?a=copy                   DELETE ?week=    clear a whole week.
const C = require('../lib/core'), R = require('../lib/registry'), A = require('../lib/allot');
const MAX_ROWS = 4000;
const pubRow = r => r ? { ...r } : null;
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    const q = req.query || {}, a = q.a || '';
    // ---------- public lookup ----------
    if (req.method === 'GET' && !a) {
      const settings = await C.settingsOrDefault(), viewer = await C.userOf(req).catch(() => null);
      if ((settings.hiddenPages || []).includes('allotments') && (!viewer || viewer.role !== 'sg')) return send(404, { error: 'Allotments are not available right now.' });
      if (C.limited('allot:' + C.ipOf(req), 40, 10 * 60e3)) return send(429, { error: 'Too many lookups. Please wait a few minutes and try again.' });
      const id = R.parseMemberId(q.id);
      if (!id) return send(400, { error: 'Enter your member ID, like DIA-0007.' });
      await C.init(); const D = C.db(), now = A.weekStart(A.today());
      // Published weeks around today: this week, anything coming up, and the last few weeks.
      const weeks = (await D.query('select week::text as week, note from allotment_weeks where published and week >= $1::date - 28 order by week', [now])).rows;
      const want = A.isDate(q.week) ? A.weekStart(q.week) : null;
      const current = weeks.find(w => w.week === now), upcoming = weeks.find(w => w.week > now);
      const pick = (want && weeks.find(w => w.week === want)) || current || upcoming || weeks[weeks.length - 1] || null;
      const out = { ok: true, today: A.today(), thisWeek: now, week: null, label: '', note: '', relation: '', mun: null, du: null, weeks: weeks.map(w => ({ week: w.week, label: A.weekLabel(w.week) })) };
      if (!pick) return send(200, out);
      out.week = pick.week; out.label = A.weekLabel(pick.week); out.note = pick.note || ''; out.relation = pick.week === now ? 'this' : pick.week > now ? 'upcoming' : 'past';
      // Unknown IDs and members with nothing allotted get the identical answer, so the form cannot be used to find out who is registered.
      const rows = (await D.query('select house, data from allotments where week=$1 and reg_id=$2 and exists (select 1 from registrations where id=$2)', [pick.week, id])).rows;
      for (const r of rows) out[r.house] = pubRow(r.data);
      return send(200, out);
    }
    // ---------- Secretary-General tools ----------
    const u = await C.guard(req, res, ['sg']); if (!u) return;
    const D = C.db(), week = A.isDate(q.week) ? A.weekStart(q.week) : null;
    if (req.method === 'GET' && a === 'weeks') {
      const rows = (await D.query(`select w.week::text as week, w.published, w.note, coalesce(c.mun,0)::int as mun, coalesce(c.du,0)::int as du from allotment_weeks w
        left join (select week, count(*) filter (where house='mun') mun, count(*) filter (where house='du') du from allotments group by week) c on c.week=w.week order by w.week desc limit 60`)).rows;
      return send(200, { today: A.today(), thisWeek: A.weekStart(A.today()), weeks: rows.map(r => ({ ...r, label: A.weekLabel(r.week) })) });
    }
    if (req.method === 'GET' && a === 'week') {
      if (!week) return send(400, { error: 'Pick a week.' });
      const [meta, members, rows, committees] = await Promise.all([
        D.query('select published, note from allotment_weeks where week=$1', [week]),
        D.query("select id, data->>'name' as name, data->>'grade' as grade, data->>'section' as section from registrations order by id"),
        D.query('select reg_id, house, data from allotments where week=$1', [week]),
        D.query('select ab from committees where not hidden order by sort,id')]);
      const by = {}; for (const r of rows.rows) (by[r.reg_id] = by[r.reg_id] || {})[r.house] = r.data;
      const m = meta.rows[0] || { published: false, note: '' };
      return send(200, { week, label: A.weekLabel(week), published: !!m.published, note: m.note || '', committees: committees.rows.map(x => x.ab),
        members: members.rows.map(r => ({ id: r.id, memberId: R.memberId(r.id), name: r.name || '', grade: r.grade || '', section: r.section || '', mun: (by[r.id] || {}).mun || null, du: (by[r.id] || {}).du || null })) });
    }
    if (req.method === 'PUT' && a === 'save') {
      const b = await C.bodyOf(req), wk = A.isDate(b.week) ? A.weekStart(b.week) : null; if (!wk) return send(400, { error: 'Pick a week.' });
      const list = Array.isArray(b.rows) ? b.rows : []; if (list.length > MAX_ROWS) return send(400, { error: `Save at most ${MAX_ROWS} changes at once.` });
      const known = new Set((await D.query('select id from registrations')).rows.map(r => r.id)), todo = [], bad = [];
      for (const r of list) {
        const id = Number.isInteger(r.regId) ? r.regId : R.parseMemberId(r.memberId);
        if (!id || !known.has(id)) { bad.push(`${R.tidy(r.memberId ?? r.regId, 20) || '?'}: not a registered member`); continue; }
        const data = r.data === null ? null : A.cleanAllotment(r.house, r.data);
        if (data && data.error) { bad.push(`${R.memberId(id)}: ${data.error}`); continue; }
        if (!A.HOUSES.includes(r.house)) { bad.push(`${R.memberId(id)}: unknown house`); continue; }
        todo.push([id, r.house, data]);
      }
      if (bad.length) return send(400, { error: bad.slice(0, 5).join('; ') + (bad.length > 5 ? ` (+${bad.length - 5} more)` : ''), nothingSaved: true });
      await writeRows(D, wk, todo, u.handle); C.audit(u.handle, 'allotments-save', `${wk}: ${todo.length} rows`);
      return send(200, { ok: true, saved: todo.length });
    }
    if (req.method === 'POST' && a === 'publish') {
      const b = await C.bodyOf(req), wk = A.isDate(b.week) ? A.weekStart(b.week) : null; if (!wk) return send(400, { error: 'Pick a week.' });
      const pubd = !!b.published, note = R.tidyText(b.note, 600);
      if (pubd) { const n = (await D.query('select count(*)::int n from allotments where week=$1', [wk])).rows[0].n; if (!n) return send(400, { error: 'Nothing is allotted for this week yet.' }); }
      await D.query(`insert into allotment_weeks(week,published,note,published_at,updated_by) values($1,$2,$3,case when $2 then now() end,$4)
        on conflict(week) do update set published=$2, note=$3, published_at=case when $2 and not allotment_weeks.published then now() when $2 then allotment_weeks.published_at end, updated_by=$4, updated_at=now()`, [wk, pubd, note, u.handle]);
      C.audit(u.handle, pubd ? 'allotments-publish' : 'allotments-unpublish', wk); return send(200, { ok: true, published: pubd });
    }
    if (req.method === 'POST' && a === 'import') {
      const b = await C.bodyOf(req), wk = A.isDate(b.week) ? A.weekStart(b.week) : null; if (!wk) return send(400, { error: 'Pick a week.' });
      const parsed = A.importRows(String(b.csv ?? '').slice(0, 800000)); if (parsed.rows.length > MAX_ROWS) return send(400, { error: `Import at most ${MAX_ROWS} rows at once.` });
      const known = new Set((await D.query('select id from registrations')).rows.map(r => r.id)), todo = [], problems = parsed.problems.slice();
      for (const r of parsed.rows) { if (!known.has(r.regId)) { problems.push({ line: r.line, reason: `${R.memberId(r.regId)} is not a registered member.` }); continue; } todo.push([r.regId, r.house, r.data]); }
      if (b.dryRun) return send(200, { ok: true, dryRun: true, wouldSave: todo.length, problems });
      if (b.replace) await D.query('delete from allotments where week=$1', [wk]);
      await writeRows(D, wk, todo, u.handle); C.audit(u.handle, 'allotments-import', `${wk}: ${todo.length} rows, ${problems.length} skipped`);
      return send(200, { ok: true, saved: todo.length, problems });
    }
    if (req.method === 'POST' && a === 'copy') {
      const b = await C.bodyOf(req), from = A.isDate(b.from) ? A.weekStart(b.from) : null, to = A.isDate(b.to) ? A.weekStart(b.to) : null;
      if (!from || !to || from === to) return send(400, { error: 'Pick two different weeks.' });
      const r = await D.query(`insert into allotments(week,reg_id,house,data,updated_by) select $2::date, reg_id, house, data, $3 from allotments where week=$1::date and exists (select 1 from registrations g where g.id=allotments.reg_id)
        on conflict(week,reg_id,house) do nothing`, [from, to, u.handle]);
      C.audit(u.handle, 'allotments-copy', `${from} -> ${to}`); return send(200, { ok: true, copied: r.rowCount || 0 });
    }
    if (req.method === 'DELETE') {
      if (!week) return send(400, { error: 'Pick a week.' });
      await D.query('delete from allotments where week=$1', [week]); await D.query('delete from allotment_weeks where week=$1', [week]); C.audit(u.handle, 'allotments-delete', week); return send(200, { ok: true });
    }
    send(405, { error: 'Method not allowed.' });
  } catch (e) { if (e && e.dbDown) return res.status(503).json({ error: e.message, dbDown: true }); console.error(e); send(500, { error: 'Allotments error.' }); }
};
// Upsert or delete rows inside one transaction. data === null removes the allotment.
async function writeRows(D, week, todo, by) {
  const cl = await D.connect();
  try {
    await cl.query('begin');
    for (const [id, house, data] of todo) {
      if (data === null) await cl.query('delete from allotments where week=$1 and reg_id=$2 and house=$3', [week, id, house]);
      else await cl.query(`insert into allotments(week,reg_id,house,data,updated_by) values($1,$2,$3,$4,$5) on conflict(week,reg_id,house) do update set data=$4, updated_by=$5, updated_at=now()`, [week, id, house, data, by]);
    }
    await cl.query('commit');
  } catch (e) { await cl.query('rollback').catch(() => {}); throw e; } finally { cl.release(); }
}
