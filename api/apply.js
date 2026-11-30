// Team applications: anyone can apply for USG, Executive Board or Adjudicator; Secretaries-General review them at /applications/.
const crypto = require('crypto'), C = require('../lib/core'), RC = require('../lib/recaptcha');
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const STATUSES = ['new', 'shortlisted', 'interview', 'accepted', 'declined', 'withdrawn'];
const PUBLIC_STATUS = { new: 'Received', shortlisted: 'Under review', interview: 'Interview stage', accepted: 'Accepted', declined: 'Not selected this time', withdrawn: 'Withdrawn' };
const newRef = () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; return 'APP-' + Array.from({ length: 6 }, () => A[crypto.randomInt(A.length)]).join(''); };
const GRADES = ['6', '7', '8', '9', '10', '11', '12'], SECTIONS = ['A', 'B', 'C', 'D'];
const isUrlish = t => /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}([\/?#]\S*)?$/i.test(t);
// Every field is mandatory. Returns { field: message } with DIADEM's own wording (the form shows the same texts).
const validate = (d, role, roles, consent) => {
  const e = {}, digits = d.phone.replace(/\D/g, '').length;
  if (!roles.includes(role)) e.role = role ? 'Applications for that role are closed. Please choose one of the open roles.' : 'Please choose the role you are applying for.';
  if (!String(d.name || '').trim()) e.name = 'Enter your full name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email)) e.email = 'Enter a valid email address, like name@example.com.';
  if (!GRADES.includes(d.grade)) e.grade = 'Choose your grade, from 6 to 12.';
  if (!SECTIONS.includes(d.section)) e.section = 'Choose your section: A, B, C or D.';
  if (!/^[+\d][\d\s().-]*$/.test(d.phone) || digits < 7 || digits > 15) e.phone = 'Enter a phone number we can reach you on (7 to 15 digits).';
  if (d.availability.length < 3) e.availability = 'Tell us when you are usually available.';
  if (d.preference.length < 2) e.preference = 'Tell us which area or committee interests you most.';
  if (d.experience.length < 10) e.experience = 'Describe your relevant experience in a sentence. If you have none yet, say so.';
  if (d.statement.length < 40) e.statement = `Tell us why you are applying in at least 40 characters (${40 - d.statement.length} to go).`;
  if (d.scenario.length < 20) e.scenario = 'Answer the role-specific question in a sentence or two.';
  if (!d.links.split(/[\s,;]+/).some(isUrlish)) e.links = 'Add a link to a portfolio, writing sample or public profile, like example.com/yourname.';
  if (!consent) e.consent = 'Please tick the box to agree before you submit.';
  return e;
};
const row = r => ({ id: r.id, ref: r.ref, role: r.role, status: r.status, notes: r.notes, rating: r.rating, account: r.account, decidedBy: r.decided_by, createdAt: r.created_at, updatedAt: r.updated_at, ...r.data });
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const send = (c, o) => res.status(c).json(o), q = req.query || {};
  try {
    try { await C.init(); } catch (e) { return send(503, { error: 'Applications are temporarily unavailable. Please try again later.', dbDown: true }); }
    const appSettings = await C.getSettings();
    if ((appSettings.hiddenPages || []).includes('apply')) { const visitor = await C.userOf(req).catch(() => null); if (!visitor || visitor.role !== 'sg') return send(404, { error: 'Applications are not available right now.' }); }
    const D = C.db();
    // ---- public: submit
    if (req.method === 'POST' && !q.a) {
      const b = await C.bodyOf(req);
      if (b.website) return send(200, { ok: true, ref: null });                                    // honeypot
      if (C.limited('apply:' + C.ipOf(req), 6, 3600e3)) return send(429, { error: 'Too many submissions from this connection. Try again in an hour.' });
      if (!(await RC.gate(req, res, b.captcha, 'apply'))) return;
      const state = C.applyState(await C.getSettings()), role = clip(b.role, 8);
      const d = { name: clip(b.name, 120), email: clip(b.email, 160).toLowerCase(), phone: clip(b.phone, 30), grade: clip(b.grade, 20), section: clip(b.section, 20).toUpperCase(),
        preference: clip(b.preference, 200), experience: clip(b.experience, 3000), statement: clip(b.statement, 4000), scenario: clip(b.scenario, 3000), availability: clip(b.availability, 400), links: clip(b.links, 600) };
      const fields = validate(d, role, state.roles, !!b.consent);
      if (Object.keys(fields).length) { const n = Object.keys(fields).length; return send(400, { error: `Please fix the ${n} highlighted ${n === 1 ? 'field' : 'fields'} and submit again.`, fields }); }
      const dup = (await D.query("select ref from applications where role=$1 and lower(data->>'email')=$2 and status not in ('declined','withdrawn')", [role, d.email])).rows[0];
      if (dup) return send(409, { error: 'An application for this role already exists under that email. Use "Check my application" with your reference.' });
      for (let i = 0; i < 5; i++) { const ref = newRef();
        const r = await D.query('insert into applications(ref,role,data) values($1,$2,$3) on conflict(ref) do nothing returning ref', [ref, role, d]);
        if (r.rowCount) return send(200, { ok: true, ref }); }
      return send(500, { error: 'Could not save. Please try again.' });
    }
    // ---- public: check status / withdraw with reference + email
    if (q.a === 'status') {
      const b = req.method === 'POST' ? await C.bodyOf(req) : q;
      if (C.limited('appst:' + C.ipOf(req), 30, 600e3)) return send(429, { error: 'Too many checks. Try again shortly.' });
      const sref = clip(b.ref, 20).toUpperCase(), semail = clip(b.email, 160).toLowerCase(), sf = {};
      if (!/^APP-[A-Z0-9]{6}$/.test(sref)) sf.ref = 'Enter your reference exactly as shown, like APP-ABC234.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(semail)) sf.email = 'Enter the email address you applied with.';
      if (Object.keys(sf).length) return send(400, { error: 'Please check the highlighted fields.', fields: sf });
      const r = (await D.query("select * from applications where ref=$1 and lower(data->>'email')=$2", [clip(b.ref, 20).toUpperCase(), clip(b.email, 160).toLowerCase()])).rows[0];
      if (!r) return send(404, { error: 'No application matches that reference and email.' });
      if (b.withdraw && !['accepted', 'declined', 'withdrawn'].includes(r.status)) { await D.query("update applications set status='withdrawn', updated_at=now() where id=$1", [r.id]); r.status = 'withdrawn'; }
      return send(200, { ref: r.ref, role: r.role, roleTitle: C.TITLES[r.role], name: r.data.name, status: r.status, statusLabel: PUBLIC_STATUS[r.status], submitted: r.created_at, updated: r.updated_at });
    }
    // ---- Secretary-General only from here
    const me = await C.guard(req, res, C.ACCESS.applications); if (!me) return;
    if (q.a === 'config') {
      const s = await C.getSettings();
      if (req.method === 'GET') return send(200, s.applications);
      const b = await C.bodyOf(req), o = b.open || {};
      s.applications = { open: { usg: !!o.usg, eb: !!o.eb, adj: !!o.adj }, closes: Date.parse(b.closes) ? clip(b.closes, 30) : '', intro: clip(b.intro, 1200) };
      await C.remember('settings', 1, 'Recruitment settings', await C.getSettings(), me.handle); await C.saveSettings(s); C.audit(me.handle, 'applications-settings', JSON.stringify(s.applications.open)); return send(200, s.applications);
    }
    if (req.method === 'GET') {
      const rows = (await D.query('select * from applications order by id desc limit 3000')).rows.map(row);
      const free = (await D.query("select role, count(*)::int n from users where preset and active and email is null and last_login is null and role<>'sg' group by role")).rows;
      return send(200, { applications: rows, statuses: STATUSES, freeAccounts: Object.fromEntries(free.map(f => [f.role, f.n])) });
    }
    const id = parseInt(q.id), cur = id && (await D.query('select * from applications where id=$1', [id])).rows[0];
    if (!cur) return send(404, { error: 'No such application.' });
    if (req.method === 'DELETE') { await D.query('delete from applications where id=$1', [id]); C.audit(me.handle, 'application-deleted', cur.ref); return send(200, { ok: true }); }
    const b = await C.bodyOf(req);
    if (req.method === 'PUT') {
      const status = STATUSES.includes(b.status) ? b.status : cur.status, rating = Number.isInteger(b.rating) && b.rating >= 0 && b.rating <= 5 ? b.rating : cur.rating;
      const notes = b.notes === undefined ? cur.notes : clip(b.notes, 6000);
      const r = (await D.query('update applications set status=$2, rating=$3, notes=$4, decided_by=case when $2<>status then $5 else decided_by end, updated_at=now() where id=$1 returning *', [id, status, rating, notes, me.handle])).rows[0];
      if (status !== cur.status) C.audit(me.handle, 'application-' + status, cur.ref);
      return send(200, row(r));
    }
    // Accept: hand the applicant one of the unused preset accounts for that role (or a fresh one when all 50 are taken) with a new one-time password.
    if (req.method === 'POST' && q.a === 'accept') {
      if (cur.account) return send(409, { error: 'This application already has an account: @' + cur.account });
      const password = C.newPassword(), hash = await C.hashPw(password), cl = await D.connect(); let handle;
      try { await cl.query('begin');
        const f = (await cl.query("select id,handle from users where preset and active and role=$1 and email is null and last_login is null order by handle limit 1 for update skip locked", [cur.role])).rows[0];
        if (f) { handle = f.handle; await cl.query('update users set name=$2, email=$3, pass=$4, pv=pv+1, must_change=true, fails=0, locked_until=null where id=$1', [f.id, cur.data.name, cur.data.email, hash]); }
        else { handle = cur.role + '-' + crypto.randomBytes(3).toString('hex'); await cl.query('insert into users(handle,email,name,pass,role,must_change) values($1,$2,$3,$4,$5,true)', [handle, cur.data.email, cur.data.name, hash, cur.role]); }
        await cl.query("update applications set status='accepted', account=$2, decided_by=$3, updated_at=now() where id=$1", [id, handle, me.handle]);
        await cl.query('commit'); } catch (e) { await cl.query('rollback').catch(() => {}); throw e; } finally { cl.release(); }
      C.audit(me.handle, 'application-accepted', `${cur.ref} -> @${handle}`);
      return send(200, { ok: true, handle, password, role: cur.role, title: C.TITLES[cur.role], name: cur.data.name, email: cur.data.email });
    }
    send(405, { error: 'Method not allowed.' });
  } catch (e) { console.error(e); send(500, { error: 'Application service error.' }); }
};
