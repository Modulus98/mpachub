/* =====================================================================
   COMMITTEE SHEET — reading the term's committee list (Position | Name | Email)
   from a Google Sheet link, pasted cells or a CSV file.
   ===================================================================== */
// The 7th position was Public Relation Exco until the constitution update; an old sheet's PR row is the Event Coordinator.
const POSITION_ALIASES = { vp: 'Vice President', eventcoordinator: 'Event Coordinator Exco', eventcoordinatorexco: 'Event Coordinator Exco', ecexco: 'Event Coordinator Exco',
  publicrelationexco: 'Event Coordinator Exco', publicrelationsexco: 'Event Coordinator Exco', prexco: 'Event Coordinator Exco', pr: 'Event Coordinator Exco' };
const posKey = (s) => str(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
const nameKey = (s) => str(s).toLowerCase().replace(/\s+/g, ' ').trim();
const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(str(e));
// Start date (AGM) of each term, so attendance for one term doesn't count another term's meetings.
function termStartOf(term) {
  const s = S.data.settings || {}, m = s.termStarts && typeof s.termStarts === 'object' ? s.termStarts : {};
  const v = m[term] || (term && term === str(s.termLabel) ? s.termStart : '');
  return /^\d{4}-\d{2}-\d{2}$/.test(str(v)) ? v : '';
}
function withTermStart(s, term, start) {
  const termStarts = { ...(s.termStarts && typeof s.termStarts === 'object' ? s.termStarts : {}) };
  if (term) { if (start) termStarts[term] = start; else delete termStarts[term]; }
  return { termStarts, termStart: start };
}
// "PRESIDENT", "vice-president" → the constitution's spelling. Anything else is kept as typed.
function canonicalPosition(raw) {
  const t = str(raw).replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!t) return '';
  const k = posKey(t);
  return [...CONSTITUTION_POSITIONS, ...ALL_ROLES].find(p => posKey(p) === k) || POSITION_ALIASES[k] || t;
}

/* ---- reading the committee sheet: Google Sheet link, pasted cells, or a CSV file ---- */
function parseDelimited(text) {
  const t = str(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  // Pick the delimiter from the first lines (a title row above the table may have none).
  const head = t.split('\n').filter(l => l.trim()).slice(0, 10).join('\n');
  const cnt = (ch) => head.split(ch).length - 1;
  const delim = cnt('\t') ? '\t' : cnt(';') > cnt(',') ? ';' : ',';
  const split = (quotes) => {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (quotes && c === '"' && !cell.trim()) { q = true; cell = ''; }
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return { rows, open: q };
  };
  let res = split(true);
  if (res.open) res = split(false); // a stray, unclosed quote: read the text as it is
  return res.rows.map(r => r.map(x => x.replace(/\s+/g, ' ').trim())).filter(r => r.some(Boolean)).slice(0, 200);
}
// "2025-2026", "2025/26" → "2025-2026". A date such as 2025-10-19 isn't a term.
function termFrom(s) {
  const re = /(20\d{2})\s*[-/–—]\s*(20\d{2}|\d{2})(?![\d/-])/g;
  let m;
  while ((m = re.exec(str(s)))) {
    const a = Number(m[1]), b = m[2].length === 2 ? Number(m[1].slice(0, 2) + m[2]) : Number(m[2]);
    if (b === a + 1 || b === a) return `${a}-${b}`;
  }
  return '';
}
function committeeFromTable(rows) {
  const out = { people: [], skipped: [], header: false, term: '' };
  let col = null, start = 0;
  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const h = rows[i].map(x => x.toLowerCase());
    const find = (re, not) => h.findIndex((x, j) => re.test(x) && !(not || []).includes(j));
    const role = find(/position|post\b|role|jawatan/), name = find(/name|nama/, [role]);
    if (role >= 0 && name >= 0) {
      const email = find(/e-?mail/, [role, name]);
      col = { role, name, email, sid: find(/student\s*id|matric|\bid\b|student\s*no/, [role, name, email]) };
      out.header = true; start = i + 1;
      out.term = termFrom(rows.slice(0, i).map(r => r.join(' ')).join(' '));
      break;
    }
  }
  if (!col) {
    // No header row: Position, Name, then whichever column has email addresses.
    const at = [0, 1, 2, 3, 4].find(j => rows.filter(r => /@/.test(r[j] || '')).length >= Math.max(1, rows.length / 2));
    col = { role: 0, name: 1, email: at === undefined ? 2 : at, sid: -1 };
  }
  const cell = (r, j) => (j >= 0 ? str(r[j]) : '');
  let last = '';
  rows.slice(start).forEach((r) => {
    let role = canonicalPosition(cell(r, col.role));
    const name = cell(r, col.name).slice(0, 80);
    if (!name) { if (role) out.skipped.push(role); last = role || last; return; }
    if (!role) role = last; // merged Position cells: same position as the row above
    last = role;
    out.people.push({ role: role || 'Committee member', name, email: cell(r, col.email).toLowerCase().slice(0, 120), studentId: cell(r, col.sid).slice(0, 30) });
  });
  return out;
}
function sheetCsvUrl(url) {
  const m = /docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,})/.exec(str(url));
  if (!m) return '';
  const gid = /[#&?]gid=(\d+)/.exec(str(url));
  return `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${gid ? '&gid=' + gid[1] : ''}`;
}

const safeName = (s) => str(s).replace(/:\s*/g, ' - ').replace(/[\\/*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'MPAC document';
function downloadJSON(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
