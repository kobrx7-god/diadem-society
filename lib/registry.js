// Member registry rules, shared by /api/registrations, /api/allotments and the tests. Pure functions: no database, no network.
// One place decides what a valid registration looks like, so the public form, the API and the audit all agree.
const GRADES = ['6', '7', '8', '9', '10', '11', '12', 'College', 'Other'];
const EXPERIENCE = ['First time', 'A few events', 'Seasoned'];
const HELP = ['Tech', 'Design', 'Media', 'Research', 'Logistics', 'Outreach'];
const TRACK = 'Debate Union + MUNSoc';
const LIMITS = { name: 80, email: 120, phone: 20, section: 6, why: 600, sid: 80 };

// Strip control characters and zero-width/bidi tricks, then collapse runs of whitespace.
const tidy = (v, n = 4000) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
// Long free text keeps its line breaks.
const tidyText = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const emailOk = e => {
  if (typeof e !== 'string' || e.length > LIMITS.email || !EMAIL_RE.test(e)) return false;
  const [local, domain, ...rest] = e.split('@');
  if (rest.length || !local || !domain || local.length > 64) return false;
  if (/^\.|\.$|\.\./.test(local) || /[(),:;<>\[\]\\"]/.test(local)) return false;
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every(l => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(l))) return false;
  return /^[a-z]{2,}$/i.test(labels[labels.length - 1]) || /^xn--[a-z0-9-]+$/i.test(labels[labels.length - 1]);
};
const phoneDigits = p => String(p || '').replace(/\D/g, '');
const phoneOk = p => /^[\d\s+()-]+$/.test(p) && phoneDigits(p).length >= 7 && phoneDigits(p).length <= 15;
// Two phone numbers are "the same" when their last 10 digits match (ignores +91 / 0 prefixes).
const phoneKey = p => phoneDigits(p).slice(-10);
const nameKey = n => tidy(n).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const countOk = v => v === '' || (/^\d{1,2}$/.test(v));

// Member IDs are DIA-000001, DIA-000002 ... (the row number; older 4-digit IDs still resolve). Accepts "dia 7", "DIA0007", "DIA-7".
const memberId = n => 'DIA-' + String(n).padStart(6, '0');
const parseMemberId = s => { const m = /^DIA[\s-]*(\d{1,9})$/i.exec(String(s ?? '').trim().replace(/\s+/g, ' ')); const n = m ? parseInt(m[1], 10) : 0; return n > 0 && n <= 2147483647 ? n : null; };

// Validate and normalise a public submission. Returns { ok, errors: { field: message }, data }.
const cleanSubmission = b => {
  b = b && typeof b === 'object' ? b : {};
  const errors = {}, d = {};
  d.name = tidy(b.name, 200);
  if (!d.name) errors.name = 'Enter your full name.';
  else if (d.name.length < 2 || d.name.length > LIMITS.name) errors.name = `Names are 2 to ${LIMITS.name} characters.`;
  else if (!NAME_RE.test(d.name)) errors.name = 'Use letters, spaces, apostrophes, hyphens or full stops in your name.';
  d.grade = tidy(b.grade, 20);
  if (!GRADES.includes(d.grade)) errors.grade = 'Choose your grade from the list.';
  d.section = tidy(b.section, 20).toUpperCase();
  if (!/^[A-Z0-9]{0,6}$/.test(d.section)) errors.section = 'Section is up to 6 letters or numbers.';
  d.email = tidy(b.email, 300).toLowerCase();
  if (!emailOk(d.email)) errors.email = 'Enter an email address like name@example.com.';
  d.phone = tidy(b.phone, 60);
  if (!d.phone || d.phone.length > LIMITS.phone || !phoneOk(d.phone)) errors.phone = 'Enter a phone number with 7 to 15 digits.';
  d.track = TRACK;
  d.experience = tidy(b.experience, 60) || EXPERIENCE[0];
  if (!EXPERIENCE.includes(d.experience)) errors.experience = 'Choose one of the experience options.';
  for (const k of ['muns', 'debates']) { d[k] = tidy(b[k], 10); if (!countOk(d[k])) errors[k] = 'Use a whole number from 0 to 99.'; else if (d[k] !== '') d[k] = String(parseInt(d[k], 10)); }
  const helps = (Array.isArray(b.help) ? b.help : String(b.help ?? '').split(',')).map(x => tidy(x, 40)).filter(Boolean);
  d.help = [...new Set(helps.filter(x => HELP.includes(x)))].join(', ');
  d.why = tidyText(b.why, LIMITS.why);
  d.lang = tidy(b.lang, 8).replace(/[^A-Za-z-]/g, '');
  d.vcode = tidy(b.vcode, 12).replace(/[^A-Za-z0-9]/g, '');
  d.ua = tidy(b.ua, 160);
  if (b.consent !== true && b.consent !== 'true' && b.consent !== 'on' && b.consent !== 1) errors.consent = 'Please tick the consent box.';
  return { ok: !Object.keys(errors).length, errors, data: d };
};
const sidOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(s);

// Audit stored rows. rows: [{ id, createdAt?, ...data }]. allot: optional [{ reg_id }] to spot allotments whose member no longer exists.
// Each issue: { id, memberId, severity: 'error'|'warn', code, field?, message, fix?: { field: value } }. "fix" is only offered when the repair is mechanical.
const audit = (rows, allot = []) => {
  const issues = [], add = (r, severity, code, message, field, fix) => issues.push({ id: r.id, memberId: memberId(r.id), name: r.name || '', severity, code, field, message, ...(fix ? { fix } : {}) });
  const byEmail = new Map(), byPhone = new Map(), byName = new Map();
  for (const r of rows) {
    const name = String(r.name ?? ''), email = String(r.email ?? ''), phone = String(r.phone ?? ''), grade = String(r.grade ?? ''), section = String(r.section ?? '');
    if (!tidy(name)) add(r, 'error', 'missing_name', 'No name recorded.', 'name');
    else {
      if (name !== tidy(name, 4000)) add(r, 'warn', 'name_whitespace', 'Name has extra spaces or hidden characters.', 'name', { name: tidy(name, 200) });
      if (!NAME_RE.test(tidy(name))) add(r, 'warn', 'odd_name', 'Name contains digits or symbols; check it is real.', 'name');
    }
    if (!email) add(r, 'error', 'missing_email', 'No email recorded.', 'email');
    else {
      const e = tidy(email, 300).toLowerCase();
      if (!emailOk(e)) add(r, 'error', 'bad_email', 'Email address is not valid.', 'email');
      else if (email !== e) add(r, 'warn', 'email_format', 'Email has capital letters or spaces.', 'email', { email: e });
      if (e) { if (!byEmail.has(e)) byEmail.set(e, []); byEmail.get(e).push(r); }
    }
    if (!phone) add(r, 'warn', 'missing_phone', 'No phone number recorded.', 'phone');
    else if (!phoneOk(tidy(phone, 60))) add(r, 'warn', 'bad_phone', 'Phone number does not look valid.', 'phone');
    else { if (phone !== tidy(phone, 60)) add(r, 'warn', 'phone_whitespace', 'Phone has extra spaces.', 'phone', { phone: tidy(phone, 60) }); const k = phoneKey(phone); if (k.length >= 7) { if (!byPhone.has(k)) byPhone.set(k, []); byPhone.get(k).push(r); } }
    if (!GRADES.includes(grade)) add(r, 'warn', 'bad_grade', grade ? `Grade "${grade}" is not one of the form options.` : 'No grade recorded.', 'grade');
    if (section && section !== tidy(section, 20).toUpperCase()) add(r, 'warn', 'section_format', 'Section should be capital letters or numbers.', 'section', { section: tidy(section, 20).toUpperCase() });
    else if (!/^[A-Z0-9]{0,6}$/.test(section)) add(r, 'warn', 'bad_section', 'Section is not up to 6 letters or numbers.', 'section');
    if (r.experience && !EXPERIENCE.includes(r.experience)) add(r, 'warn', 'bad_experience', `Experience "${r.experience}" is not one of the form options.`, 'experience');
    for (const k of ['muns', 'debates']) if (!countOk(String(r[k] ?? ''))) add(r, 'warn', 'bad_count', `"${r[k]}" is not a whole number from 0 to 99.`, k);
    const nk = nameKey(name); if (nk) { if (!byName.has(nk)) byName.set(nk, []); byName.get(nk).push(r); }
  }
  for (const [e, list] of byEmail) if (list.length > 1) {
    const names = new Set(list.map(r => nameKey(r.name)));
    for (const r of list) {
      const same = list.filter(o => o !== r && nameKey(o.name) === nameKey(r.name)).map(o => memberId(o.id));
      if (same.length) add(r, 'error', 'duplicate_member', `Same name and email as ${same.join(', ')}; this looks like one person registered twice.`, 'email');
      else if (names.size > 1) add(r, 'warn', 'shared_email', `Email is shared with ${list.filter(o => o !== r).map(o => memberId(o.id)).join(', ')} (different names).`, 'email');
    }
  }
  for (const [k, list] of byPhone) if (list.length > 1) for (const r of list) add(r, 'warn', 'shared_phone', `Phone is shared with ${list.filter(o => o !== r).map(o => memberId(o.id)).join(', ')}.`, 'phone');
  const ids = new Set(rows.map(r => r.id)), orphans = [...new Set(allot.map(a => a.reg_id))].filter(id => !ids.has(id));
  for (const id of orphans) issues.push({ id, memberId: memberId(id), name: '', severity: 'error', code: 'orphan_allotment', message: 'Allotments exist for a member who is no longer in the registry.' });
  const sev = { error: 0, warn: 0 }; issues.forEach(i => sev[i.severity]++);
  const flagged = new Set(issues.map(i => i.id));
  return { total: rows.length, clean: rows.filter(r => !flagged.has(r.id)).length, errors: sev.error, warnings: sev.warn, fixable: issues.filter(i => i.fix).length, issues };
};

module.exports = { GRADES, EXPERIENCE, HELP, TRACK, LIMITS, tidy, tidyText, emailOk, phoneOk, phoneKey, nameKey, memberId, parseMemberId, cleanSubmission, sidOk, audit };
