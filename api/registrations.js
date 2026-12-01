// Society registration form -> stored here -> read by USG / SG in the Registrations tab.
// Public:  POST            a validated, de-duplicated submission (returns the member ID).
// Staff:   GET             the registry (each row carries the codes of any problems found).
//          GET  ?a=validate the full registry audit (USG, SG).
//          PUT  ?id=        correct one member (SG).
//          POST ?a=fix      apply the safe mechanical repairs the audit offers (SG).
//          DELETE ?id=      remove a member and their allotments (SG).
const C = require('../lib/core'), R = require('../lib/registry'), RC = require('../lib/recaptcha');
const LOCK = 7342020;
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o);
  try {
    await C.init(); const D = C.db(), q = req.query || {}, a = q.a;
    if (req.method === 'POST' && a !== 'fix') {
      const b = await C.bodyOf(req);
      if (b.website) return send(200, { ok: true, memberId: null });                       // honeypot
      if (C.limited('reg:' + C.ipOf(req), 8, 3600e3)) return send(429, { ok: false, error: 'Too many submissions. Please try again later.', code: 'rate' });
      if (!RC.requireHuman(req, res)) return;
      const v = R.cleanSubmission(b);
      if (!v.ok) return send(400, { ok: false, code: 'invalid', errors: v.errors, error: Object.values(v.errors)[0] });
      const sid = R.sidOk(b.sid) ? b.sid : null, d = v.data;
      const cl = await D.connect();
      try {
        await cl.query('begin'); await cl.query('select pg_advisory_xact_lock($1)', [LOCK]);      // one registration at a time, so two submissions cannot both pass the duplicate check
        if (sid) { const old = (await cl.query('select id from registrations where sid=$1', [sid])).rows[0]; if (old) { await cl.query('commit'); return send(200, { ok: true, memberId: R.memberId(old.id) }); } }   // a retry of the same submission
        const same = (await cl.query("select id, data->>'name' as name from registrations where lower(data->>'email')=$1 limit 50", [d.email])).rows;
        if (same.some(r => R.nameKey(r.name) === R.nameKey(d.name))) { await cl.query('rollback'); return send(409, { ok: false, code: 'duplicate', error: `You are already registered with this name and email. Your Member ID was shown when you registered; if you have lost it, email ${C.SEC_EMAIL}.` }); }
        const ins = await cl.query('insert into registrations(sid,data) values($1,$2) returning id', [sid, d]);
        await cl.query('commit'); const rid = ins.rows[0].id; let account = null;
        try { account = await C.memberAccount(D, rid, d.name, d.email); } catch (e) { console.error('member account:', e.message); }   // the registration stands even if this fails
        return send(200, { ok: true, memberId: R.memberId(rid), ...(account ? { account } : {}) });
      } catch (e) { await cl.query('rollback').catch(() => {}); throw e; } finally { cl.release(); }
    }
    const u = await C.guard(req, res, C.ACCESS.registrations); if (!u) return;
    const load = async () => (await D.query('select id,created_at,data from registrations order by id')).rows.map(r => ({ id: r.id, createdAt: r.created_at, ...r.data }));
    if (req.method === 'GET') {
      const rows = await load();
      if (a === 'validate') { const allot = (await D.query('select distinct reg_id from allotments')).rows; return send(200, R.audit(rows, allot)); }
      const flags = {}; for (const i of R.audit(rows).issues) (flags[i.id] = flags[i.id] || []).push(i.code);
      return send(200, rows.slice(-3000).reverse().map(r => ({ ...r, memberId: R.memberId(r.id), flags: flags[r.id] || [] })));
    }
    if (u.role !== 'sg') return send(403, { error: 'Only a Secretary-General can change the registry.' });
    if (req.method === 'POST' && a === 'fix') {
      const rows = await load(), report = R.audit(rows), by = new Map();
      for (const i of report.issues) if (i.fix) by.set(i.id, { ...(by.get(i.id) || {}), ...i.fix });
      let fixed = 0; for (const [id, fix] of by) { await D.query('update registrations set data = data || $2::jsonb where id=$1', [id, JSON.stringify(fix)]); fixed++; }
      C.audit(u.handle, 'registry-fix', `${fixed} member records tidied`);
      return send(200, { ok: true, fixed, report: R.audit(await load(), (await D.query('select distinct reg_id from allotments')).rows) });
    }
    const id = parseInt(q.id);
    if (req.method === 'PUT') {
      if (!(id > 0)) return send(400, { error: 'Missing member.' });
      const old = (await D.query('select data from registrations where id=$1', [id])).rows[0]; if (!old) return send(404, { error: 'No such member.' });
      const b = await C.bodyOf(req), v = R.cleanSubmission({ ...old.data, ...b, consent: true });
      if (!v.ok) return send(400, { error: Object.values(v.errors)[0], errors: v.errors });
      const same = (await D.query("select id, data->>'name' as name from registrations where lower(data->>'email')=$1 and id<>$2 limit 50", [v.data.email, id])).rows;
      if (same.some(r => R.nameKey(r.name) === R.nameKey(v.data.name))) return send(409, { error: 'Another member already has this name and email.' });
      const keep = ['name', 'grade', 'section', 'email', 'phone', 'experience', 'muns', 'debates', 'help', 'why'], patch = Object.fromEntries(keep.map(k => [k, v.data[k]]));
      await D.query('update registrations set data = data || $2::jsonb where id=$1', [id, JSON.stringify(patch)]); C.audit(u.handle, 'registry-edit', R.memberId(id));
      return send(200, { ok: true, member: { id, memberId: R.memberId(id), ...old.data, ...patch } });
    }
    if (req.method === 'DELETE') {
      if (!(id > 0)) return send(400, { error: 'Missing member.' });
      const cl = await D.connect(); try { await cl.query('begin'); await cl.query('delete from allotments where reg_id=$1', [id]); await cl.query('delete from registrations where id=$1', [id]); await cl.query('commit'); }
      catch (e) { await cl.query('rollback').catch(() => {}); throw e; } finally { cl.release(); }
      C.audit(u.handle, 'registry-delete', R.memberId(id)); return send(200, { ok: true });
    }
    send(405, { error: 'Method not allowed.' });
  } catch (e) { console.error(e); send(500, { error: 'Registration error.' }); }
};
