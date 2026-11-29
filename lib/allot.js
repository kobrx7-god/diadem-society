// Weekly MUN / Debate Union allotments. Pure helpers shared by /api/allotments and the tests.
const R = require('./registry');
const TZ = process.env.SOCIETY_TZ || 'Asia/Kolkata';   // the society's school timezone; "this week" is measured here
const HOUSES = ['mun', 'du'];
const POSITIONS = ['OG', 'OO', 'CG', 'CO'];            // Debate Union is always British Parliamentary
// Fields each house can carry. Everything is optional, but an allotment needs at least one filled field to exist.
const FIELDS = {
  mun: { committee: 60, portfolio: 120, when: 80, venue: 80, note: 300 },
  du: { round: 60, position: 4, partner: 120, room: 60, motion: 400, when: 80, venue: 80, note: 300 }
};
const LABELS = { committee: 'Committee', portfolio: 'Portfolio', round: 'Round', position: 'Position', partner: 'Partner', room: 'Room', motion: 'Motion', when: 'When', venue: 'Venue', note: 'Note' };

const pad = n => String(n).padStart(2, '0');
// Today's calendar date in the society's timezone, as YYYY-MM-DD.
const today = (now = new Date()) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).reduce((o, x) => (o[x.type] = x.value, o), {}); return `${p.year}-${p.month}-${p.day}`; };
const isDate = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false; const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// Weeks run Monday to Sunday; a week is named by its Monday.
const weekStart = s => { if (!isDate(s)) return null; const d = new Date(s + 'T00:00:00Z'), dow = (d.getUTCDay() + 6) % 7; return addDays(s, -dow); };
const weekLabel = s => { const a = new Date(s + 'T00:00:00Z'), b = new Date(addDays(s, 6) + 'T00:00:00Z'), f = (d, y) => d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}) }); return `${f(a)} – ${f(b, true)}`; };

const emptyish = o => !o || !Object.values(o).some(v => String(v ?? '').trim());
// Clean one allotment for a house. Returns null when nothing meaningful is filled in.
const cleanAllotment = (house, d) => {
  if (!HOUSES.includes(house) || !d || typeof d !== 'object') return null;
  const out = {};
  for (const [k, max] of Object.entries(FIELDS[house])) { const v = R.tidy(d[k], max); if (v) out[k] = v; }
  if (out.position) { out.position = out.position.toUpperCase(); if (!POSITIONS.includes(out.position)) return { error: 'Debate position must be OG, OO, CG or CO.' }; }
  return emptyish(out) ? null : out;
};

// Minimal RFC 4180 CSV / tab-separated parser (quoted fields, doubled quotes, CRLF).
const parseCsv = text => {
  text = String(text ?? '').replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0] || '', delim = first.includes('\t') ? '\t' : ',';
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  return rows;
};
const HEAD = { 'member id': 'member', memberid: 'member', member: 'member', id: 'member', 'dia id': 'member', house: 'house', type: 'house',
  committee: 'committee', portfolio: 'portfolio', country: 'portfolio', character: 'portfolio', round: 'round', position: 'position', speaker: 'position', side: 'position',
  partner: 'partner', teammate: 'partner', room: 'room', motion: 'motion', when: 'when', time: 'when', venue: 'venue', location: 'venue', note: 'note', notes: 'note' };
// Turn CSV text into rows ready to save: [{ line, regId, house, data }] plus problems. Needs a header row (member id, house, then any field names).
const importRows = text => {
  const table = parseCsv(text), out = [], problems = [];
  if (table.length < 2) return { rows: out, problems: [{ line: 1, reason: 'Paste a header row and at least one data row.' }] };
  const head = table[0].map(h => HEAD[R.tidy(h, 40).toLowerCase()] || null);
  if (!head.includes('member') || !head.includes('house')) return { rows: out, problems: [{ line: 1, reason: 'The first row must name the columns, including "Member ID" and "House" (MUN or DU).' }] };
  table.slice(1).forEach((cells, i) => {
    const line = i + 2, get = k => { const j = head.indexOf(k); return j >= 0 ? cells[j] : ''; };
    const regId = R.parseMemberId(get('member')); if (!regId) return problems.push({ line, reason: `"${R.tidy(get('member'), 30)}" is not a member ID like DIA-0007.` });
    const h = R.tidy(get('house'), 20).toLowerCase().replace(/[^a-z]/g, ''), house = /^(mun|munsoc)$/.test(h) ? 'mun' : /^(du|debate|debateunion|bp)$/.test(h) ? 'du' : null;
    if (!house) return problems.push({ line, reason: `House "${R.tidy(get('house'), 20)}" should be MUN or DU.` });
    const raw = {}; head.forEach((k, j) => { if (k && k !== 'member' && k !== 'house') raw[k] = cells[j]; });
    const data = cleanAllotment(house, raw);
    if (data && data.error) return problems.push({ line, reason: data.error });
    out.push({ line, regId, house, data });
  });
  return { rows: out, problems };
};

module.exports = { TZ, HOUSES, POSITIONS, FIELDS, LABELS, today, isDate, addDays, weekStart, weekLabel, cleanAllotment, parseCsv, importRows };
