/* =====================================================================
   ACADEMIC CALENDAR (module "cal") — which teaching week a date falls in.
   An Advisor imports the college's staff calendar (.xlsx downloads of the Google
   Sheets; several files can be combined). Only the derived weeks are stored in
   settings/calendar, never the sheets' events. One set of weeks per programme
   (Diploma, UCSI): each committee member's programme is set by an Advisor on
   Manage Members. Sources that disagree about a week are cross-checked: the
   Advisor picks the right label before saving.
   Used for week chips, date hints, soft warnings near the end of semester (never
   a ban), a once-a-week pop-up and a slim banner.
   Kinds: teach (Week n) · study · exam · break (semester break) · off (no classes).
   Weeks 10–14 (Weeks 6–7 in a short semester of up to 8 weeks), study week and the
   break: activities not encouraged, meetings fine. Exam week: neither.
   ===================================================================== */
const CAL_XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const CAL_KINDS = { teach: 'Teaching week', study: 'Study week', exam: 'Exam week', break: 'Semester break', off: 'No classes' };
const CAL_MAX_WEEKS = 160;
const CAL_PROGS_DEFAULT = [{ key: 'dip', label: 'Diploma' }, { key: 'ucsi', label: 'UCSI' }];
const CAL_PROG_RE = /^[a-z0-9-]{1,20}$/;
const CAL_SHORT_SEM = 8;     // a semester with at most this many teaching weeks is short
const CAL_BUSY_LONG = 10, CAL_BUSY_SHORT = 6;

/* ---------------- pure helpers (unit-tested from cal-test.mjs) ---------------- */
const calIsDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
// Monday of the week a date falls in (weeks start on Monday).
function calMonday(s) { const d = parseDate(s); return addDays(s, -((d.getDay() + 6) % 7)); }
// "Mon 30 Nov" (+ year when it isn't this year).
function calDay(s) { if (!s) return ''; const d = parseDate(s); return `${DOW[d.getDay()]} ${d.getDate()} ${MON3[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; }

// The college's (VC) week labels in one text cell. Week numbers of partner programmes are ignored:
// "Week 11\n(bootcamp)" → Week 11 · "Exam week (bootcamp)" → exam · "UCSI (W14)", "Bootcamp (w3)" → nothing.
function calLabelsFromText(text) {
  const out = [];
  String(text == null ? '' : text).split(/\r?\n/).forEach(line => {
    const l = line.replace(/\b(?:UCSI|Bootcamp)\s*\(?\s*w(?:ee)?k?\s*\.?\s*\d{1,2}\s*\)?/gi, ' ');
    let m;
    if ((m = l.match(/\bWeek\s*(\d{1,2})\b/i))) { const n = Number(m[1]); if (n >= 1 && n <= 20) out.push({ kind: 'teach', n }); }
    else if (/\bstudy\s*week\b/i.test(l)) out.push({ kind: 'study' });
    else if (/\bexam(?:ination)?s?\s*week\b/i.test(l) && !/\bpre[\s-]*exam/i.test(l)) out.push({ kind: 'exam' });
  });
  return out;
}

// A partner programme's week notes in a college cell: "Week 3\nUCSI (W6)" → UCSI Week 6.
function calNoteLabels(text, tag = 'UCSI') {
  const out = [];
  const re = new RegExp(`\\b${tag}\\s*\\(?\\s*w(?:ee)?k?\\s*\\.?\\s*(\\d{1,2})\\s*\\)?`, 'i');
  String(text == null ? '' : text).split(/\r?\n/).forEach(line => {
    const m = re.exec(line);
    if (m) { const n = Number(m[1]); if (n >= 1 && n <= 20) out.push({ kind: 'teach', n }); }
  });
  return out;
}

// Tab name → { year, version, date (yyyymmdd), variant }. "2026 (V3 100826)" → v3, 10 Aug 2026.
// variant = the tab has other words in it (e.g. "UCSI", "Bootcamp"): not the college's own calendar.
function calTabInfo(name) {
  const s = String(name || '').trim();
  const m = s.match(/^(20\d\d)(?!\d)(.*)$/);
  if (!m) return null;
  const rest = m[2];
  const vm = rest.match(/v\s*(\d+)/i);
  const dm = rest.match(/(\d{2})(\d{2})(\d{4}|\d{2})(?!\d)/);
  let date = 0;
  if (dm) { const y = dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3]); date = y * 10000 + Number(dm[2]) * 100 + Number(dm[1]); }
  return { name: s, year: Number(m[1]), version: vm ? Number(vm[1]) : 0, date, variant: /[a-z]/i.test(rest.replace(/v\s*\d+/ig, '')) };
}
const calTabRank = (t) => (t.variant ? -1e12 : 0) + t.version * 1e8 + t.date;
// Preselect the newest version of this year's and next year's tab (else the two latest years).
function calPickTabs(tabs, year) {
  const years = [...new Set(tabs.filter(t => !t.variant).map(t => t.year))].sort();
  let want = years.filter(y => y === year || y === year + 1);
  if (!want.length) want = years.slice(-2);
  return want.map(y => tabs.filter(t => t.year === y && !t.variant).sort((a, b) => calTabRank(b) - calTabRank(a))[0]).filter(Boolean).map(t => t.name);
}

// Day number in a month's day column: 1–31, "7", or an Excel date serial / Date in that month.
function calDayNum(v, y, m) {
  if (v instanceof Date) return v.getFullYear() === y && v.getMonth() === m ? v.getDate() : -1;
  if (typeof v === 'number') {
    if (Number.isInteger(v) && v >= 1 && v <= 31) return v;
    if (v > 59) { const d = new Date(Math.round((v - 25569) * 86400000)); return d.getUTCFullYear() === y && d.getUTCMonth() === m ? d.getUTCDate() : -1; }
    return -1;
  }
  const s = String(v == null ? '' : v).trim();
  return /^\d{1,2}$/.test(s) ? Number(s) : -1;
}
// One "ACADEMIC CALENDAR yyyy" tab. cell(r, c) gives the value at 1-based row r, column c (A = 1).
// Row 2 has month names (C2, E2 … Y2); each month's day numbers are in the column to the left of its
// name and its text (week labels mixed with events) in the name's column. Some tabs have two text
// columns for a month (e.g. the college's weeks and a partner programme's). opts.col: 'first' (default)
// column of each month, or 'last': the second column, only in months that have one; opts.note: read a
// partner's "UCSI (W6)" notes instead of the college's labels. Returns the week labels only, and whether
// any month has more than one column.
function calParseGrid(cell, fallbackYear, opts = {}) {
  const ym = String(cell(1, 1) == null ? '' : cell(1, 1)).match(/\b(20\d\d)\b/);
  const year = ym ? Number(ym[1]) : Number(fallbackYear) || 0;
  if (!year) return { year: 0, hits: [], multi: false };
  const byM = Array.from({ length: 12 }, () => []);
  for (let c = 2; c <= 80; c++) {
    const v = String(cell(2, c) == null ? '' : cell(2, c)).trim().toLowerCase().replace(/\.$/, '');
    const mi = MONTHS.findIndex(mn => v === mn.toLowerCase() || v === mn.slice(0, 3).toLowerCase());
    if (mi >= 0) byM[mi].push(c);
  }
  const found = byM.some(l => l.length), multi = byM.some(l => l.length > 1);
  const cols = [];
  for (let mi = 0; mi < 12; mi++) {
    if (!found) cols.push({ m: mi, day: 2 + 2 * mi, text: 3 + 2 * mi });
    else if (opts.col === 'last') { if (byM[mi].length > 1) { const c = byM[mi][byM[mi].length - 1]; cols.push({ m: mi, day: c - 1, text: c }); } }
    else if (byM[mi].length) { const c = byM[mi][0]; cols.push({ m: mi, day: c - 1, text: c }); }
  }
  const hits = [];
  cols.forEach(({ m, day, text }) => {
    const dim = new Date(year, m + 1, 0).getDate();
    let want = 1;
    for (let r = 3; r <= 45 && want <= dim; r++) {
      if (calDayNum(cell(r, day), year, m) !== want) continue;
      const date = `${year}-${pad2(m + 1)}-${pad2(want)}`;
      const lab = (opts.note ? calNoteLabels(cell(r, text), opts.note) : calLabelsFromText(cell(r, text)))[0];
      if (lab) hits.push({ date, ...lab });
      want++;
    }
  });
  hits.sort((a, b) => a.date.localeCompare(b.date));
  return { year, hits, multi };
}

const calSemLabel = (from, to) => {
  const a = parseDate(from), b = parseDate(to);
  if (a.getFullYear() !== b.getFullYear()) return `${MON3[a.getMonth()]} ${a.getFullYear()}–${MON3[b.getMonth()]} ${b.getFullYear()}`;
  return (a.getMonth() === b.getMonth() ? MON3[a.getMonth()] : `${MON3[a.getMonth()]}–${MON3[b.getMonth()]}`) + ' ' + a.getFullYear();
};
// Semester labels ("Jan–May 2026") from the weeks' sem numbers.
function calSemsOf(weeks) {
  const sems = [];
  [...new Set(weeks.map(w => w.sem))].sort((a, b) => a - b).forEach(n => {
    const core = weeks.filter(w => w.sem === n && w.kind !== 'break');
    const ws = core.length ? core : weeks.filter(w => w.sem === n);
    const label = calSemLabel(ws[0].start, addDays(ws[ws.length - 1].start, 4));
    sems.push({ n, label: n === 0 ? 'Earlier semester, ' + label : label });
  });
  return sems;
}
// Label hits from the chosen tabs → one row per Monday of those calendar years.
// A labelled Monday starts that week (a label later in the week counts for its Monday too).
// Unlabelled Mondays: after an exam week, before a Week 1 or at either end → semester break;
// between teaching weeks (e.g. a festival week) → no classes. Semesters are numbered in order.
function calBuild(hits, years) {
  const byMon = new Map();
  hits.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(h => { const mon = calMonday(h.date); if (!byMon.has(mon)) byMon.set(mon, h); });
  if (!byMon.size) return { weeks: [], sems: [] };
  const ys = (years && years.length ? years : hits.map(h => Number(h.date.slice(0, 4)))).map(Number);
  const first = calMonday(`${Math.min(...ys)}-01-01`), last = `${Math.max(...ys)}-12-31`;
  const weeks = [];
  for (let d = first; d <= last; d = addDays(d, 7)) {
    const h = byMon.get(d);
    weeks.push(h ? { start: d, kind: h.kind, n: h.n, lab: true } : { start: d, kind: null, lab: false });
  }
  const labIdx = weeks.map((w, i) => (w.lab ? i : -1)).filter(i => i >= 0);
  weeks.forEach((w, i) => {
    if (w.lab) return;
    const pi = labIdx.filter(j => j < i).pop(), ni = labIdx.find(j => j > i);
    const prev = pi == null ? null : weeks[pi], next = ni == null ? null : weeks[ni];
    w.kind = (!prev || !next || prev.kind === 'exam' || (next.kind === 'teach' && next.n === 1)) ? 'break' : 'off';
  });
  let sem = 0, lastKind = null, lastN = 0, firstSem = null;
  weeks.forEach(w => {
    if (w.lab) {
      if (w.kind === 'teach' && ((w.n === 1 && !(lastKind === 'teach' && lastN === 1)) || (lastKind === 'exam' && sem > 0))) sem++;
      w.sem = sem; lastKind = w.kind; lastN = w.n || 0;
      if (firstSem == null) firstSem = sem;
    } else w.sem = firstSem == null ? null : sem;
  });
  weeks.forEach(w => { if (w.sem == null) w.sem = firstSem === 0 ? 0 : 1; });
  // Beyond the labels the sources say nothing: keep at most 6 weeks either side (a break), not the rest of the year.
  const a = Math.max(0, labIdx[0] - 6), z = Math.min(weeks.length, labIdx[labIdx.length - 1] + 7);
  weeks.splice(z); weeks.splice(0, a);
  const out = weeks.map(w => (w.kind === 'teach' ? { start: w.start, kind: 'teach', n: w.n, sem: w.sem } : { start: w.start, kind: w.kind, sem: w.sem }));
  return { weeks: out, sems: calSemsOf(out) };
}
const calWeekOk = (w) => !!w && calIsDate(w.start) && !!CAL_KINDS[w.kind] && (w.kind !== 'teach' || (Number.isInteger(w.n) && w.n >= 1 && w.n <= 20)) && Number.isInteger(w.sem) && w.sem >= 0;

// Lookups on a sorted weeks list.
const calLate = (w) => !!w && ((w.kind === 'teach' && w.n >= (w.busyFrom || CAL_BUSY_LONG)) || w.kind === 'study' || w.kind === 'break');
const calShortSem = (w) => !!w && w.busyFrom === CAL_BUSY_SHORT;
// Short semesters (up to 8 teaching weeks): Weeks 6–7 are the busy end, like Weeks 10–14 of a long one.
// busyFrom is worked out, never stored (not enumerable, so saving and copying leave it out).
function calAnnotate(weeks) {
  const max = new Map();
  weeks.forEach(w => { if (w && w.kind === 'teach') max.set(w.sem, Math.max(max.get(w.sem) || 0, w.n)); });
  weeks.forEach(w => { if (!w) return; const m = max.get(w.sem) || 0; Object.defineProperty(w, 'busyFrom', { value: m && m <= CAL_SHORT_SEM ? CAL_BUSY_SHORT : CAL_BUSY_LONG, configurable: true, writable: true, enumerable: false }); });
  return weeks;
}
const calExam = (w) => !!w && w.kind === 'exam';
const calName = (w) => !w ? '' : w.kind === 'teach' ? `Week ${w.n}` : CAL_KINDS[w.kind] || '';
const calShort = (w) => !w ? '' : w.kind === 'teach' ? `Wk ${w.n}` : { study: 'Study wk', exam: 'Exam wk', break: 'Break', off: 'No classes' }[w.kind] || '';
function calFind(list, date) { if (!calIsDate(date)) return null; const mon = calMonday(date); return list.find(w => w.start === mon) || null; }
// Start of the next Week 1 after the week of `date` (when activities are fine again).
function calNextWeek1(list, date) { const mon = calMonday(date); const w = list.find(x => x.start > mon && x.kind === 'teach' && x.n === 1); return w ? w.start : ''; }
// First end-of-semester (or exam) week at or after `date` in the same semester.
function calLateFrom(list, date) { const cur = calFind(list, date); if (!cur) return null; return list.find(x => x.start >= cur.start && x.sem === cur.sem && (calLate(x) || calExam(x))) || null; }
function calNextExam(list, date) { const mon = calMonday(date); return list.find(x => x.start >= mon && x.kind === 'exam') || null; }
// Distinct weeks touched by date..endDate (at most 62 days looked at).
function calWeeksIn(list, date, endDate) {
  if (!calIsDate(date)) return [];
  const end = calIsDate(endDate) && endDate > date ? endDate : date;
  const out = [];
  for (let d = calMonday(date), i = 0; d <= end && i < 12; d = addDays(d, 7), i++) { const w = list.find(x => x.start === d); if (w) out.push(w); }
  return out;
}
function calHintText(w) {
  if (!w) return '';
  const sem = w.sem ? ` (Sem ${w.sem})` : '';
  if (calExam(w)) return 'Exam week · activities and meetings not allowed';
  if (w.kind === 'break') return 'Semester break · activities not encouraged, meetings fine';
  if (calLate(w)) return `${calName(w)}${sem} · end of ${calShortSem(w) ? 'short ' : ''}semester: activities not encouraged, meetings fine`;
  return `${calName(w)}${sem}`;
}
// Soft warnings for a date range. kind 'activity' | 'meeting'.
function calChecks(list, kind, date, endDate) {
  const ws = calWeeksIn(list, date, endDate);
  const exam = ws.find(calExam);
  if (exam) return [{ level: 'stop', title: kind === 'meeting' ? 'Final examination week: meetings aren’t allowed either.' : 'Final examination week: activities aren’t allowed. Please pick another date.',
    body: `Exam week starts ${esc(calDay(exam.start))}.${kind === 'meeting' ? ' Please pick another date.' : ''}` }];
  if (kind !== 'activity') return [];
  const late = ws.find(calLate);
  if (!late) return [];
  const until = calNextWeek1(list, late.start);
  return [{ level: 'warn', title: late.kind === 'break' ? 'That’s the semester break' : `${calName(late)} is the end of ${calShortSem(late) ? 'a short' : 'the'} semester`,
    body: `Activities aren’t encouraged until ${until ? esc(calDay(until)) + ', when the next semester starts' : 'the next semester starts'}. Meetings are fine.` }];
}

/* ---------------- stored calendar: one set of weeks per programme ---------------- */
// settings/calendar = { progs: [{ key, label, weeks, sems, sources }], stamps }. An older document with one set
// of weeks at the top ({ weeks, sems, sourceTabs }) is read as the Diploma's.
let calCache = { doc: undefined, progs: [] };
function calProgs() {
  const doc = S.data ? S.data.calendar : null;
  if (calCache.doc !== doc) {
    const raw = doc && Array.isArray(doc.progs) ? doc.progs
      : doc && Array.isArray(doc.weeks) ? [{ key: 'dip', label: 'Diploma', weeks: doc.weeks, sems: doc.sems, sources: doc.sourceTabs }] : [];
    const progs = raw.filter(x => x && CAL_PROG_RE.test(str(x.key))).slice(0, 4).map(x => ({
      key: x.key, label: str(x.label).trim().slice(0, 40) || x.key,
      list: calAnnotate(arr(x.weeks).filter(calWeekOk).map(w => ({ ...w })).sort((a, b) => a.start.localeCompare(b.start))),
      sems: arr(x.sems), sources: arr(x.sources).map(v => str(v)),
    })).filter(x => x.list.length);
    calCache = { doc, progs };
  }
  return calCache.progs;
}
const calProgShort = (p) => (p.label.length <= 5 ? p.label : p.label.slice(0, 3));
// A member's programme, as an Advisor set it (members/{uid}.prog). Not set, or not in the calendar: the first one.
function calMemberProg(m) { const ps = calProgs(); return (m && ps.find(p => p.key === m.prog)) || ps[0] || null; }
// Programmes the signed-in person sees: the Advisors all of them, a member their own.
function calViewProgs() {
  const ps = calProgs();
  if (!ps.length || !S.me || isCrew()) return [];
  if (isAdmin() && !S.viewAs) return ps;
  return [calMemberProg(memberByUid(S.me.uid))].filter(Boolean);
}
const calMainProg = () => calViewProgs()[0] || null;
function calList() { const p = calMainProg(); return p ? p.list : []; }
const calHas = () => !isCrew() && calList().length > 0;
const calWeek = (date) => calHas() ? calFind(calList(), date) : null;
const calSemName = (n, p = calMainProg()) => { const s = arr((p || {}).sems).find(x => x.n === n); return s ? s.label : ''; };
// Programmes on the committee (with how many members each), for warnings that concern everyone.
function calCommitteeProgs() {
  const ps = calProgs();
  if (!ps.length) return [];
  const count = new Map();
  arr(S.data.members).forEach(m => { const p = calMemberProg(m); if (p) count.set(p.key, (count.get(p.key) || 0) + 1); });
  const out = ps.filter(p => count.get(p.key)).map(p => ({ p, n: count.get(p.key) }));
  return out.length ? out : [{ p: ps[0], n: 0 }];
}
function calChipHtml(w, p) {
  if (!w) return '';
  const cls = calExam(w) ? 'chip-rejected' : calLate(w) ? 'chip-pending' : w.kind === 'off' ? 'chip-draft' : '';
  return `<span class="chip plain cal-chip ${cls}" title="${esc((p ? p.label + ': ' : '') + calHintText(w))}">${esc((p ? calProgShort(p) + ' ' : '') + calShort(w))}</span>`;
}
// Chips and the hint for a date: the viewer's programme, or one per programme for the Advisors.
function calChipsFor(date) {
  const vs = calViewProgs();
  if (!vs.length || !calIsDate(date)) return '';
  return vs.map(p => calChipHtml(calFind(p.list, date), vs.length > 1 ? p : null)).join('');
}
function calHintFor(date) {
  const vs = calViewProgs();
  return vs.map(p => { const t = calHintText(calFind(p.list, date)); return t && vs.length > 1 ? `${p.label}: ${t}` : t; }).filter(Boolean).join(' · ');
}
// What today means, in one sentence ("Week 6 of Semester 1 · end-of-semester period starts Mon 30 Nov").
function calTodayLine(T = todayStr(), list = calList()) {
  const w = calFind(list, T);
  if (!w) return '';
  const semTxt = w.sem ? ` of Semester ${w.sem}` : '';
  if (calExam(w)) { const after = calFind(list, addDays(w.start, 7)); return `Exam week${semTxt} · no activities or meetings until ${calDay(addDays(w.start, 7))}${after && after.kind === 'break' ? ' (meetings only until the next semester)' : ''}`; }
  if (calLate(w)) { const until = calNextWeek1(list, T); return `${w.kind === 'break' ? 'Semester break' : calName(w) + semTxt} · end of ${calShortSem(w) ? 'short ' : ''}semester: activities not encouraged${until ? ' until ' + calDay(until) : ''}, meetings fine`; }
  const late = calLateFrom(list, T);
  return `${w.kind === 'off' ? 'No classes this week' + (w.sem ? ` (Semester ${w.sem})` : '') : calName(w) + semTxt}${late ? ' · end-of-semester period starts ' + calDay(late.start) : ''}`;
}

/* ---------------- hooks: chips, hints, warnings ---------------- */
HOOKS.data.calendar = null;
HOOKS.watch.push(({ wd, me }) => { if (me.type !== 'crew') wd('calendar', 'settings', 'calendar', { quiet: true }); });
HOOKS.weekChip = (date) => calChipsFor(date);
HOOKS.dateHint = (date) => calHintFor(date);
// Activities and meetings concern the whole committee: every programme someone on it follows is checked.
function calChecksAll(kind, date, endDate) {
  const cps = calCommitteeProgs(), many = cps.length > 1, out = [];
  cps.forEach(({ p, n }) => calChecks(p.list, kind, date, endDate).forEach(w => out.push(many
    ? { ...w, title: `${p.label}: ${w.title}`, body: `${w.body} (${n} committee member${n === 1 ? '' : 's'} in ${esc(p.label)}.)` } : w)));
  return out.sort((a, b) => (b.level === 'stop') - (a.level === 'stop'));
}
HOOKS.softChecks.push((kind, info) => {
  if (isCrew() || !calProgs().length || !info || !calIsDate(info.date)) return [];
  if (kind === 'activity') {
    // Editing without moving the date: they were told when they picked it.
    const a = info.activity;
    if (a && (info.proposed ? str(a.proposedDate) === info.date : (str(a.date) === info.date && str(a.endDate) === str(info.endDate)))) return [];
    return calChecksAll('activity', info.date, info.endDate);
  }
  if (kind === 'meeting') {
    if (info.meeting && info.meeting.date === info.date) return [];
    return calChecksAll('meeting', info.date);
  }
  return [];
});

/* ---------------- banner and once-a-week pop-up ---------------- */
function calNow() {
  const vs = calViewProgs(), T = todayStr();
  for (const p of vs) { const w = calFind(p.list, T); if (w && (calLate(w) || calExam(w))) return { w, p, many: vs.length > 1 }; }
  return null;
}
function calPeriodText(w, p) {
  const list = p ? p.list : calList(), T = todayStr();
  const until = calNextWeek1(list, T), exam = calNextExam(list, T);
  if (calExam(w)) return { title: 'Final examination week', body: `No activities or meetings this week (until ${calDay(addDays(w.start, 6))}). From ${calDay(addDays(w.start, 7))} meetings are fine again${until ? `; activities are encouraged again from ${calDay(until)}, when the next semester starts` : ''}.` };
  return { title: w.kind === 'break' ? 'Semester break' : `${calName(w)}: end of ${calShortSem(w) ? 'short ' : ''}semester`,
    body: `Until ${until ? calDay(until) + ' (Week 1 of the next semester)' : 'the next semester starts'}, activities aren’t encouraged; meetings are fine.${exam && w.kind !== 'break' ? ` Final examination week starts ${calDay(exam.start)}: no activities or meetings that week.` : ''}` };
}
const calBannerKey = () => `mpac-cal-banner-${(S.me || {}).uid}`;
let calBannerHidden = '';   // week start dismissed in this tab (also kept in localStorage when it works)
HOOKS.banners.push(() => {
  const now_ = calNow(); if (!now_) return '';
  const { w, p, many } = now_;
  if (calBannerHidden === `${S.me.uid}|${w.start}`) return '';
  try { if (localStorage.getItem(calBannerKey()) === w.start) return ''; } catch (_) {}
  const t = calPeriodText(w, p);
  return `<div class="notice cal-banner ${calExam(w) ? 'danger soft-warn' : ''}" role="status">${ic('calendar', 16)}<div class="cal-banner-t"><b>${many ? esc(p.label) + ': ' : ''}${esc(t.title)}.</b> <span class="small">${esc(calExam(w) ? 'No activities or meetings this week.' : 'Activities not encouraged; meetings are fine.')}</span></div><button class="btn btn-icon btn-sm cal-banner-x" data-act="cal-banner-hide" data-week="${esc(w.start)}" aria-label="Hide until next week">${ic('x', 15)}</button></div>`;
});
Object.assign(ACTS, { 'cal-banner-hide'(d) { calBannerHidden = `${S.me.uid}|${d.week}`; try { localStorage.setItem(calBannerKey(), d.week); } catch (_) {} render(); } });
let calPopPending = false;
HOOKS.afterRender.push(() => {
  if (calPopPending || !S.me || isCrew() || isAdmin() || S.boot !== 'app') return;
  if (!S.viewAs && !hubPublished()) return;
  if (S.view !== 'dashboard') return;   // never over someone's work (minutes, forms…)
  const now_ = calNow(); if (!now_) return;
  const { w, p } = now_;
  const root = $('#modal-root'); if (!root || root.children.length) return;
  const key = `mpac-cal-pop-${S.me.uid}`;
  try { if (localStorage.getItem(key) === w.start) return; } catch (_) { return; }   // no storage: the banner says it
  calPopPending = true;
  setTimeout(() => {
    calPopPending = false;
    if (!S.me || `mpac-cal-pop-${S.me.uid}` !== key || $('#modal-root').children.length) return;   // try again after the next render
    try { localStorage.setItem(key, w.start); if (localStorage.getItem(key) !== w.start) return; } catch (_) { return; }
    const t = calPeriodText(w, p);
    openModal(`${modalHead(esc(t.title))}<div class="modal-body"><div class="cal-pop ${calExam(w) ? 'exam' : ''}">${ic(calExam(w) ? 'alert' : 'calendar', 22)}<div><p>${esc(t.body)}</p>
      <ul class="small">${calExam(w) ? '<li>Activities: not allowed</li><li>Meetings: not allowed</li>' : '<li>Activities: not encouraged (you’ll see a warning, nothing is blocked)</li><li>Meetings: fine</li>'}</ul></div></div></div>
      <div class="modal-foot"><button class="btn btn-primary" data-act="close-modal" autofocus>Got it</button></div>`, { noFocus: true });
  }, 0);
});

/* ---------------- dashboard and overview cards ---------------- */
// Ideas and activities dated in an end-of-semester or exam week of any programme on the committee.
function calActsInBadWeeks() {
  const T = todayStr(), cps = calCommitteeProgs();
  return S.data.activities.filter(a => ['idea', 'recommended', 'approved', 'director', 'planning'].includes(a.stage)).map(a => {
    const d = a.date || a.proposedDate; if (!calIsDate(d) || (a.endDate || d) < T) return null;
    for (const { p } of cps) {
      const ws = calWeeksIn(p.list, d, a.date ? a.endDate : '');
      const w = ws.find(calExam) || ws.find(calLate);
      if (w) return { a, d, w, p };
    }
    return null;
  }).filter(Boolean).sort((x, y) => x.d.localeCompare(y.d));
}
HOOKS.dashCards.push(() => {
  if (!calHas() || typeof hrsOf === 'function') return '';   // the club-hours card shows the week too
  const line = calTodayLine(); if (!line) return '';
  const p = calMainProg(), w = calWeek(todayStr());
  return `<div class="card cal-card"><div class="card-head"><div><h3>This week</h3><div class="sub">College academic calendar${calProgs().length > 1 ? ' · ' + esc(p.label) : ''}</div></div>${calChipHtml(w)}</div>
    <div class="card-body"><p class="small" style="color:var(--ink-2)">${esc(line)}</p></div></div>`;
});
HOOKS.overviewCards.push(() => {
  if (!isAdmin()) return '';
  const ps = calProgs();
  if (!ps.length) return `<div class="card cal-card"><div class="card-head"><div><h3>Academic calendar</h3><div class="sub">Not imported yet</div></div></div>
    <div class="card-body"><p class="small muted" style="margin-bottom:10px">Import the staff calendars to show teaching weeks next to dates and warn the committee near the end of semester.</p>
    <button class="btn btn-ghost btn-sm" data-act="nav" data-view="acadcal">${ic('upload', 14)} Import</button></div></div>`;
  const lines = ps.map(p => `${ps.length > 1 ? p.label + ': ' : ''}${calTodayLine(todayStr(), p.list) || 'today is outside the stored weeks'}`);
  const bad = calActsInBadWeeks();
  return `<div class="card cal-card"><div class="card-head"><div><h3>Academic calendar</h3><div class="sub">${lines.map(esc).join('<br>')}</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="acadcal">Weeks</button></div>
    ${bad.length ? `<div class="list">${bad.slice(0, 6).map(({ a, d, w, p }) => `<button class="li li-click" data-act="open-activity" data-id="${esc(a.id)}"><div class="li-main"><div class="li-title" style="font-size:13px">${esc(a.title)}</div><div class="li-sub">${esc(calDay(d))}${a.date ? '' : ' (proposed)'} · ${esc((ACT_STAGES[a.stage] || { label: a.stage }).label)}</div></div><div class="li-side">${calChipHtml(w, ps.length > 1 ? p : null)}</div></button>`).join('')}
      <div class="li small muted" style="white-space:normal">${bad.length > 6 ? `+${bad.length - 6} more. ` : ''}Ideas and activities dated in end-of-semester or exam weeks.</div></div>`
      : '<div class="card-body"><p class="small muted">No ideas or activities fall in end-of-semester or exam weeks.</p></div>'}</div>`;
});

/* ---------------- import: several files, sources per programme, cross-check ---------------- */
/* calImp = { files: [name], sources: [{ id, file, tab, year, version, date, variant, multi, col: 'first'|'last', note, hits, prog }],
              picks: { progKey: { monday: labelKey } }, view: progKey,
              built: { progKey: { weeks, sems, conflicts: [{ mon, opts: [{ key, kind, n, srcs }], pick }], err, years, srcIds } },
              edited: { progKey: true }, fromStored, busy, file }   — week labels only, never the sheets' events. */
let calImp = null;
const calImpProgs = () => CAL_PROGS_DEFAULT;
const calSrcName = (s) => s.pdf ? `${s.tab} · from the PDF` : `${s.tab}${s.note ? ` · “${s.note} (W…)” notes` : s.multi ? (s.col === 'last' ? ' · second columns' : ' · first columns') : ''}`;
const calLabKey = (h) => (h.kind === 'teach' ? 'teach' + h.n : h.kind);
const calLabName = (o) => (o.kind === 'teach' ? `Week ${o.n}` : CAL_KINDS[o.kind] || o.kind);
// Every "ACADEMIC CALENDAR yyyy" tab of a workbook: its first column of each month, its last column when a month
// has two (a partner programme's weeks), and any "UCSI (W…)" notes in the college's cells.
function calSourcesFromWorkbook(wb, file) {
  const out = [];
  wb.SheetNames.forEach(name => {
    const ws = wb.Sheets[name]; if (!ws) return;
    const cell = (r, c) => { const x = ws[XLSX.utils.encode_cell({ r: r - 1, c: c - 1 })]; return x ? x.v : ''; };
    const a1 = String(cell(1, 1) || '');
    const ym = a1.match(/ACADEMIC\s+CALENDAR\D*(20\d\d)/i);
    if (!ym) return;
    const info = calTabInfo(name) || { name, year: Number(ym[1]), version: 0, date: 0, variant: true };
    const first = calParseGrid(cell, info.year, { col: 'first' });
    const year = first.year || info.year;
    const base = { file, tab: name, year, version: info.version, date: info.date, variant: info.variant, multi: first.multi, prog: '' };
    if (first.hits.length) out.push({ ...base, id: `${file}|${name}|first`, col: 'first', note: '', hits: first.hits });
    if (first.multi) { const last = calParseGrid(cell, info.year, { col: 'last' }); if (last.hits.length) out.push({ ...base, id: `${file}|${name}|last`, col: 'last', note: '', hits: last.hits }); }
    const notes = calParseGrid(cell, info.year, { col: 'first', note: 'UCSI' });
    if (notes.hits.length) out.push({ ...base, id: `${file}|${name}|note`, col: 'first', note: 'UCSI', hits: notes.hits });
  });
  return out;
}
// A first guess, for the file just read: the Diploma takes the newest college tab of this year and next; the UCSI
// takes the second columns of the newest UCSI tab of those years and the "UCSI (W…)" notes in the Diploma's tabs.
// A UCSI tab's first columns repeat the college's weeks, so they go to the Diploma too, as a cross-check.
function calAutoAssign(sources, thisYear) {
  const plain = sources.filter(s => !s.variant && s.col === 'first' && !s.note);
  const pick = new Set(calPickTabs(plain.map(s => ({ name: s.id, year: s.year, version: s.version, date: s.date, variant: false })), thisYear));
  const years = new Set(plain.filter(s => pick.has(s.id)).map(s => s.year));
  if (!years.size) [thisYear, thisYear + 1].forEach(y => years.add(y));
  const ucsiTabs = sources.filter(s => s.variant && /ucsi/i.test(s.tab) && years.has(s.year));
  const bestUcsi = new Map();
  ucsiTabs.forEach(s => { const cur = bestUcsi.get(s.year); if (!cur || calTabRank({ ...s, variant: false }) > calTabRank({ ...cur, variant: false })) bestUcsi.set(s.year, s); });
  sources.forEach(s => {
    if (pick.has(s.id)) s.prog = 'dip';
    else if (s.note && pick.has(`${s.file}|${s.tab}|first`)) s.prog = 'ucsi';
    else if (!s.note && s.multi && bestUcsi.get(s.year) && bestUcsi.get(s.year).tab === s.tab && s.file === bestUcsi.get(s.year).file) s.prog = s.col === 'last' ? 'ucsi' : 'dip';
  });
  return sources;
}
// One programme's sources, in order: one label per source per week (its first that week). Where sources disagree,
// the week is a conflict and the Advisor's pick (or else the first source's label) is used. A week only some
// sources label is not a conflict: the label is used.
function calMerge(srcs, picks) {
  const byMon = new Map();
  srcs.forEach(s => {
    const seen = new Set();
    s.hits.slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(h => {
      const mon = calMonday(h.date); if (seen.has(mon)) return; seen.add(mon);
      if (!byMon.has(mon)) byMon.set(mon, new Map());
      const m = byMon.get(mon), key = calLabKey(h);
      if (!m.has(key)) m.set(key, { key, kind: h.kind, n: h.n, srcs: [] });
      m.get(key).srcs.push(s.id);
    });
  });
  const hits = [], conflicts = [];
  [...byMon.keys()].sort().forEach(mon => {
    const opts = [...byMon.get(mon).values()];
    let pick = opts[0];
    if (opts.length > 1) { pick = opts.find(o => o.key === (picks || {})[mon]) || opts[0]; conflicts.push({ mon, opts, pick: pick.key }); }
    hits.push(pick.kind === 'teach' ? { date: mon, kind: 'teach', n: pick.n } : { date: mon, kind: pick.kind });
  });
  return { hits, conflicts };
}
// Since 6.5: when two or more files have tabs for one programme, the Advisor chooses which file it uses (calImp.use:
// programme → file name, or 'all' to cross-check them). A new file's tabs don't silently join an earlier file's.
const calUseOf = (k) => ((calImp && calImp.use) || {})[k] || 'all';
const calProgFiles = (k) => [...new Set(((calImp && calImp.sources) || []).filter(s => s.prog === k).map(s => s.file))];
// Adds a file's sources to the import being prepared; a programme that already had a file switches to the new one.
function calImpAdd(prev, srcs, file) {
  if (!prev) { const view = (srcs.find(s => s.prog) || {}).prog || 'dip'; return { files: [file], sources: srcs, picks: {}, built: {}, edited: {}, view, use: {} }; }
  const use = { ...(prev.use || {}) }, moved = [];
  [...new Set(srcs.filter(s => s.prog).map(s => s.prog))].forEach(k => { if (prev.sources.some(s => s.prog === k)) { use[k] = file; moved.push(k); } });
  return { ...prev, busy: false, files: [...prev.files, file], sources: [...prev.sources, ...srcs], use, moved };
}
function calImpRebuild(only) {
  if (!calImp || calImp.fromStored) return;
  calImp.built = calImp.built || {}; calImp.edited = calImp.edited || {}; calImp.picks = calImp.picks || {}; calImp.use = calImp.use || {};
  calImpProgs().forEach(p => {
    if (only && only !== p.key) return;
    const use = calUseOf(p.key);
    const srcs = calImp.sources.filter(s => s.prog === p.key && (use === 'all' || s.file === use || !calProgFiles(p.key).includes(use)));
    delete calImp.edited[p.key];
    if (!srcs.length) { delete calImp.built[p.key]; return; }
    const { hits, conflicts } = calMerge(srcs, calImp.picks[p.key]);
    const years = [...new Set(srcs.flatMap(s => (Array.isArray(s.years) && s.years.length ? s.years : [s.year])))].sort();
    const b = calBuild(hits, years);
    calAnnotate(b.weeks);
    const err = !b.weeks.length ? 'No week labels (Week 1, Study week, Exam week…) in these sources.'
      : b.weeks.length > CAL_MAX_WEEKS ? `That is ${years.length} years (${years.join(', ')}). Use at most three years per programme.` : '';
    calImp.built[p.key] = { weeks: b.weeks, sems: b.sems, conflicts, err, years, srcIds: srcs.map(s => s.id) };
  });
  if (!calImp.built[calImp.view]) calImp.view = Object.keys(calImp.built)[0] || calImpProgs()[0].key;
}
function calWeekRows(weeks, editable, sems, pkey) {
  const groups = [];
  weeks.forEach((w, i) => { let g = groups[groups.length - 1]; if (!g || g.sem !== w.sem) groups.push(g = { sem: w.sem, rows: [] }); g.rows.push([w, i]); });
  const T = todayStr(), cur = calFind(weeks, T);
  return groups.map(g => {
    const label = (arr(sems).find(s => s.n === g.sem) || {}).label || '';
    const teach = g.rows.filter(([w]) => w.kind === 'teach').length;
    const short = g.rows.some(([w]) => calShortSem(w));
    const open = editable || (cur && cur.sem === g.sem);
    return `<details class="card cal-sem" ${open ? 'open' : ''}><summary class="card-head"><div><h3>${g.sem ? 'Semester ' + g.sem : 'Before Semester 1'}${label ? ' · ' + esc(label) : ''}</h3>
      <div class="sub">${teach} teaching week${teach === 1 ? '' : 's'}${short ? ' · short semester: Weeks 6–7 are the busy end' : ''}${g.rows.some(([w]) => w.kind === 'break') ? ' · ' + g.rows.filter(([w]) => w.kind === 'break').length + ' break' : ''}</div></div>${ic('chevR', 16, 'class="cal-caret"')}</summary>
      <div class="cal-rows">${g.rows.map(([w, i]) => `<div class="cal-row ${w.start === (cur || {}).start ? 'now' : ''} ${calExam(w) ? 'exam' : calLate(w) ? 'late' : ''}">
        <span class="cal-date">${esc(calDay(w.start))}</span>
        ${editable ? `<select class="input input-sm" data-change="cal-kind" data-p="${esc(pkey)}" data-i="${i}" aria-label="Week of ${esc(calDay(w.start))}">${Object.entries(CAL_KINDS).map(([k, l]) => `<option value="${k}" ${k === w.kind ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
          ${w.kind === 'teach' ? `<input class="input input-sm cal-n" type="number" min="1" max="20" step="1" value="${esc(String(w.n))}" data-change="cal-n" data-p="${esc(pkey)}" data-i="${i}" aria-label="Week number">` : '<span class="cal-n"></span>'}`
        : `<span class="cal-what">${esc(calName(w))}</span>`}
        ${calChipHtml(w)}</div>`).join('')}</div></details>`;
  }).join('');
}
const calProgSeg = (keys, cur, act) => keys.length > 1 ? `<div class="seg cal-pseg" role="group" aria-label="Programme">${keys.map(k => { const p = calImpProgs().find(x => x.key === k) || calProgs().find(x => x.key === k) || { label: k }; return `<button class="${k === cur ? 'on' : ''}" data-act="${act}" data-p="${esc(k)}" aria-pressed="${k === cur}">${esc(p.label)}</button>`; }).join('')}</div>` : '';
function calSourcesCard() {
  const I = calImp, thisYear = new Date().getFullYear();
  const row = (s) => `<div class="cal-src ${s.prog ? 'on' : ''}"><div class="cal-src-name"><b>${esc(calSrcName(s))}</b><span class="small muted">${s.hits.length} week label${s.hits.length === 1 ? '' : 's'}${s.pdf && typeof calPdfNote === 'function' ? ' · ' + esc(calPdfNote(s)) : ''}</span></div>
    <select class="input input-sm" data-change="cal-src" data-id="${esc(s.id)}" aria-label="${esc('Programme for ' + calSrcName(s))}"><option value="">Not used</option>${calImpProgs().map(p => `<option value="${p.key}" ${s.prog === p.key ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div>`;
  const files = I.files.map(f => {
    const ss = I.sources.filter(s => s.file === f);
    const years = [...new Set(ss.map(s => s.year))].sort();
    const used = ss.filter(s => s.prog).map(s => s.year);
    const from = Math.min(...(used.length ? used : [thisYear]), thisYear);
    const yr = (y) => `<div class="cal-year"><span class="label">${y}</span>${ss.filter(s => s.year === y).map(row).join('')}</div>`;
    const recent = years.filter(y => y >= from), older = years.filter(y => y < from);
    return `<div class="cal-file"><div class="cal-file-h">${ic('file', 15)} <b>${esc(f)}</b><span class="small muted">${ss.length} source${ss.length === 1 ? '' : 's'}</span></div>
      <div class="cal-tabs">${recent.map(yr).join('')}</div>${older.length ? `<details class="cal-older"><summary class="small">Older tabs (${older[0]}${older.length > 1 ? '–' + older[older.length - 1] : ''})</summary><div class="cal-tabs">${older.map(yr).join('')}</div></details>` : ''}</div>`;
  }).join('');
  const touched = Object.keys(I.edited || {}).length || Object.values(I.picks || {}).some(x => Object.keys(x).length);
  const choose = calImpProgs().filter(p => calProgFiles(p.key).length > 1).map(p => { const fs = calProgFiles(p.key), u = calUseOf(p.key);
    return `<div class="cal-use" data-cal-use="${esc(p.key)}"><b>${esc(p.label)}</b><span class="small muted">${fs.length} files have ${esc(p.label)} weeks. Use:</span>
      <div class="cal-use-opts">${fs.map(f => `<label class="check small"><input type="radio" name="cal-use-${esc(p.key)}" value="${esc(f)}" data-change="cal-use" data-p="${esc(p.key)}" ${u === f ? 'checked' : ''}> <span>${esc(f)}</span></label>`).join('')}
        <label class="check small"><input type="radio" name="cal-use-${esc(p.key)}" value="all" data-change="cal-use" data-p="${esc(p.key)}" ${u === 'all' || !fs.includes(u) ? 'checked' : ''}> <span>All of them, joined (where they differ, you choose)</span></label></div></div>`; }).join('');
  const chooseCard = choose ? `<div class="notice info cal-use-box" data-cal-choose>${ic('info', 17)}<div style="flex:1"><b>Which file to use</b>${choose}</div></div>` : '';
  return `${chooseCard}<div class="card"><div class="card-head"><div><h3>Files and tabs</h3><div class="sub">Choose the programme each tab or column belongs to. Tick more than one for a programme to cross-check them.</div></div>
    <button type="button" class="btn btn-ghost btn-sm" data-act="cal-file-pick">${ic('plus', 14)} Add another file</button></div>
    <div class="card-body stack" style="gap:16px">${files}${touched ? '<p class="small muted">Changing these undoes your choices and fixes below.</p>' : ''}</div></div>`;
}
function calCrossCard(p, b) {
  const names = new Map(calImp.sources.map(s => [s.id, calSrcName(s)]));
  const n = b.srcIds.length;
  if (n < 2) return `<div class="card cal-cx"><div class="card-head"><div><h3>Cross-check · ${esc(p.label)}</h3><div class="sub">One source: ${esc(names.get(b.srcIds[0]) || '')}</div></div></div>
    <div class="card-body"><p class="small muted">Nothing to compare yet. Add another file, or choose ${esc(p.label)} for another tab or column, to cross-check the weeks.</p></div></div>`;
  const rows = b.conflicts.map(c => `<div class="cal-cx-row"><span class="cal-date">${esc(calDay(c.mon))}</span><div class="cal-cx-opts">${c.opts.map(o => `<label class="check small"><input type="radio" name="cx-${esc(p.key)}-${esc(c.mon)}" value="${esc(o.key)}" data-change="cal-pick" data-p="${esc(p.key)}" data-mon="${esc(c.mon)}" ${o.key === c.pick ? 'checked' : ''}> <span><b>${esc(calLabName(o))}</b> <span class="muted">${esc(o.srcs.map(id => names.get(id) || id).join(', '))}</span></span></label>`).join('')}</div></div>`).join('');
  return `<div class="card cal-cx"><div class="card-head"><div><h3>Cross-check · ${esc(p.label)}</h3><div class="sub">${n} sources · ${b.conflicts.length ? `<b>${b.conflicts.length} week${b.conflicts.length === 1 ? '' : 's'} differ</b>: choose the right label` : 'they agree on every week they both label'}</div></div></div>
    ${b.conflicts.length ? `<div class="cal-cx-list">${rows}</div>` : `<div class="card-body"><p class="small muted">${ic('check', 13)} ${esc(b.srcIds.map(id => names.get(id) || id).join(' · '))}</p></div>`}</div>`;
}
function calImpHtml() {
  const I = calImp, keys = Object.keys(I.built || {});
  const b = (I.built || {})[I.view];
  const p = calImpProgs().find(x => x.key === I.view) || calProgs().find(x => x.key === I.view) || { key: I.view, label: I.view };
  const anyErr = keys.some(k => I.built[k].err);
  const save = `<button class="btn btn-primary btn-sm" data-act="cal-save" ${anyErr || !keys.length ? 'disabled' : ''}>${ic('check', 14)} Save calendar</button>`;
  const counts = b ? Object.keys(CAL_KINDS).map(k => [k, b.weeks.filter(w => w.kind === k).length]).filter(([, n]) => n) : [];
  const summary = [...keys.map(k => { const x = I.built[k], pp = calImpProgs().find(y => y.key === k) || { label: k }; return `${pp.label}: ${x.err ? 'needs fixing' : `${x.weeks.length} weeks`}${x.conflicts && x.conflicts.length ? `, ${x.conflicts.length} to check` : ''}`; }),
    ...(I.fromStored || !keys.length ? [] : calKeptProgs(keys).map(p => `${p.label}: keeps the stored weeks`))].join(' · ');
  return `<div class="stack">${I.fromStored ? '' : calSourcesCard()}
    ${I.fromStored ? '' : keys.map(k => calCrossCard(calImpProgs().find(x => x.key === k) || { key: k, label: k }, I.built[k])).join('')}
    <div class="card"><div class="card-head"><div><h3>${I.fromStored ? 'Edit the stored weeks' : 'Check the weeks'}${keys.length > 1 ? '' : b ? ' · ' + esc(p.label) : ''}</h3><div class="sub">${keys.length ? esc(summary) : 'Choose a programme for at least one tab above'}</div></div>
      <div class="row row-wrap"><button class="btn btn-ghost btn-sm" data-act="cal-cancel">Cancel</button>${save}</div></div>
      <div class="card-body">${calProgSeg(keys, I.view, 'cal-imp-view')}
        ${b && b.err ? `<div class="form-error" style="margin:10px 0">${esc(p.label)}: ${esc(b.err)}</div>` : ''}
        ${b ? `<p class="small muted" style="margin-top:8px">${esc(p.label)}: ${counts.map(([k, n]) => k === 'break' ? `${n} week${n === 1 ? '' : 's'} of semester break` : k === 'off' ? `${n} week${n === 1 ? '' : 's'} with no classes` : `${n} ${esc(CAL_KINDS[k].toLowerCase())}${n === 1 ? '' : 's'}`).join(' · ')}. ${b.sems.map(s => esc(s.label)).join(' · ')}. Fix any row that came out wrong; saving replaces the stored ${keys.length > 1 ? 'weeks of these programmes' : esc(p.label) + ' weeks'}.</p>` : ''}</div></div>
    ${b && b.weeks.length && !b.err ? calWeekRows(b.weeks, true, b.sems, I.view) + `<div class="row row-wrap" style="justify-content:flex-end"><button class="btn btn-ghost" data-act="cal-cancel">Cancel</button>${save.replace('btn-sm', '')}</div>` : ''}</div>`;
}
function calMembersByProg() {
  const ps = calProgs(), out = new Map(ps.map(p => [p.key, 0]));
  let unset = 0;
  arr(S.data.members).forEach(m => { const p = ps.find(x => x.key === m.prog); if (p) out.set(p.key, out.get(p.key) + 1); else { unset++; if (ps[0]) out.set(ps[0].key, out.get(ps[0].key) + 1); } });
  return { out, unset };
}
let calStoredView = '';
// Stored programmes an import leaves alone (none of its sources is set to them): saved again as they are.
const calKeptProgs = (keys) => arr((S.data.calendar || {}).progs).filter(p => p && p.key && !keys.includes(p.key) && Array.isArray(p.weeks) && p.weeks.length)
  .map(p => ({ key: p.key, label: str(p.label) || p.key, weeks: p.weeks, sems: arr(p.sems), sources: arr(p.sources) }));
function renderAcadCal() {
  const doc = S.data.calendar, ps = calProgs();
  const fileBtn = `<button type="button" class="btn ${calImp ? 'btn-ghost' : 'btn-primary'}" data-act="cal-file-pick">${ic('upload', 16)} ${calImp && !calImp.fromStored ? 'Add another file' : doc ? 'Import again' : 'Import .xlsx or .pdf'}</button><input type="file" id="cal-file" accept=".xlsx,.pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf" data-change="cal-file" hidden>`;
  const head = pageHead('Academic calendar', 'Teaching weeks from the college’s staff calendars, one set per programme (Diploma and UCSI). Only the week labels are kept, never the events. Each member sees their programme’s weeks; warnings check every programme on the committee.', fileBtn);
  const how = `<div class="notice info" style="margin-bottom:16px">${ic('info', 17)}<div>Open each staff calendar Google Sheet, then <b>File → Download → Microsoft Excel (.xlsx)</b>, and import it here. A calendar that only comes as a PDF (Week · Date · Day, with Class Commencement, Study Week and Final Examination written in) can be imported as it is: it goes to UCSI unless you choose otherwise. Add the Diploma and UCSI calendars one after the other: the Hub reads every tab and column, you choose the programme each belongs to, and it cross-checks sources that cover the same weeks. The files stay on this device; only the weeks are saved.</div></div>`;
  if (calImp && calImp.busy) return head + `<div class="card"><div class="empty"><div class="spinner" style="margin:0 auto 10px"></div><b>Reading ${esc(calImp.file || 'the file')}…</b></div></div>`;
  if (calImp) return head + calImpHtml();
  if (!doc || !ps.length) return head + how + `<div class="card">${emptyState('calendar', 'No academic calendar yet', 'Import the staff calendars to turn on week labels and end-of-semester warnings.')}</div>`;
  const view = ps.find(p => p.key === calStoredView) || ps[0];
  const { out, unset } = calMembersByProg();
  const lines = ps.map(p => `<div class="cal-prog-line"><b>${esc(p.label)}</b>${ps.length > 1 ? ` <span class="small muted">· ${out.get(p.key)} committee member${out.get(p.key) === 1 ? '' : 's'}</span>` : ''}<div class="small" style="color:var(--ink-2)">${esc(calTodayLine(todayStr(), p.list) || 'Today is outside the stored weeks.')}</div>${p.sources.length ? `<div class="small muted">From ${esc(p.sources.join(' + '))}</div>` : ''}</div>`).join('');
  return head + how + `<div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>Stored calendar</h3><div class="sub">${ps.length} programme${ps.length === 1 ? '' : 's'} · updated ${esc(fmtStamp(doc.updatedAt))}${doc.updatedByName ? ' by ' + esc(doc.updatedByName) : ''}</div></div>
      <div class="row row-wrap"><button class="btn btn-ghost btn-sm" data-act="cal-edit">${ic('edit', 14)} Fix weeks</button><button class="btn btn-danger btn-sm" data-act="cal-remove">${ic('trash', 14)} Remove</button></div></div>
      <div class="card-body stack" style="gap:10px">${lines}
      ${ps.length > 1 && unset ? `<div class="notice">${ic('info', 17)}<div>${unset} committee member${unset === 1 ? ' has' : 's have'} no programme set, so ${unset === 1 ? 'they count' : 'they count'} as ${esc(ps[0].label)}. Set it on <button class="link-btn" data-act="nav" data-view="members">Manage Members</button>.</div></div>` : ''}
      <p class="small muted">Weeks 10–14 (Weeks 6–7 in a short semester), study week and the semester break: activities not encouraged, meetings fine. Exam week: no activities or meetings. These are warnings; nothing is blocked.</p></div></div>
    ${calProgSeg(ps.map(p => p.key), view.key, 'cal-stored-view')}
    <div class="stack" style="margin-top:${ps.length > 1 ? 12 : 0}px">${calWeekRows(view.list, false, view.sems, view.key)}</div>`;
}
HOOKS.views.acadcal = { title: 'Academic calendar', render: renderAcadCal, admin: true, crew: false };
HOOKS.nav.push({ v: 'acadcal', icon: 'grad', who: 'admin', after: 'settings' });

Object.assign(CHANGES, {
  async 'cal-file'(el) {
    const f = el.files && el.files[0]; el.value = '';
    if (!f) return;
    const pdf = /\.pdf$/i.test(f.name);
    if (!pdf && !/\.xlsx$/i.test(f.name)) return toast('Choose the .xlsx file (File → Download → Microsoft Excel) or the calendar PDF.', true);
    if (f.size > 25e6) return toast('That file is too big for a calendar.', true);
    const prev = calImp && !calImp.fromStored && !calImp.busy ? calImp : null;
    if (prev && prev.files.includes(f.name)) return toast('That file is already in the list.', true);
    calImp = { busy: true, file: f.name }; render();
    try {
      let srcs;
      if (pdf) srcs = await calSourcesFromPdf(f);
      else {
        if (typeof XLSX === 'undefined') await loadScript(CAL_XLSX_URL);
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        srcs = calAutoAssign(calSourcesFromWorkbook(wb, f.name), new Date().getFullYear());
      }
      if (!srcs.length) { calImp = prev; render(); return toast('No “ACADEMIC CALENDAR” tabs found in that file.', true); }
      calImp = calImpAdd(prev, srcs, f.name);
      calImpRebuild(); render();
      if (calImp.moved && calImp.moved.length) toast(`${calImp.moved.map(k => (calImpProgs().find(p => p.key === k) || { label: k }).label).join(' and ')}: using ${f.name}. Choose the file under “Which file to use”.`);
    } catch (e) { if (!(e && e.calMsg)) console.error(e); calImp = prev; render(); toast(e && e.calMsg ? e.message : 'Couldn’t read that file. ' + friendlyError(e), true); }
  },
  'cal-use'(el) {
    if (!calImp) return;
    const k = el.dataset.p; calImp.use = calImp.use || {}; calImp.use[k] = el.value;
    if (calImp.picks) delete calImp.picks[k];
    calImpRebuild(k); calImp.view = k; scheduleRender();
  },
  'cal-src'(el) {
    if (!calImp) return;
    const s = calImp.sources.find(x => x.id === el.dataset.id); if (!s) return;
    const was = s.prog;
    s.prog = calImpProgs().some(p => p.key === el.value) ? el.value : '';
    // choosing a programme for a tab of another file than the one in use: cross-check them all, so the choice counts
    if (s.prog && calImp.use && calImp.use[s.prog] && calImp.use[s.prog] !== 'all' && calImp.use[s.prog] !== s.file) calImp.use[s.prog] = 'all';
    [was, s.prog].filter(Boolean).forEach(k => { if (calImp.picks) delete calImp.picks[k]; calImpRebuild(k); });
    if (s.prog) calImp.view = s.prog;
    scheduleRender();
  },
  'cal-pick'(el) {
    if (!calImp) return;
    const k = el.dataset.p; calImp.picks[k] = calImp.picks[k] || {};
    calImp.picks[k][el.dataset.mon] = el.value;
    calImpRebuild(k); calImp.view = k; scheduleRender();
  },
  'cal-kind'(el) {
    const b = calImp && (calImp.built || {})[el.dataset.p]; const w = b && b.weeks[Number(el.dataset.i)]; if (!w || !CAL_KINDS[el.value]) return;
    w.kind = el.value;
    if (w.kind === 'teach') { const prev = b.weeks.slice(0, Number(el.dataset.i)).reverse().find(x => x.kind === 'teach' && x.sem === w.sem); w.n = w.n || (prev ? Math.min(20, prev.n + 1) : 1); } else delete w.n;
    calAnnotate(b.weeks); calImp.edited[el.dataset.p] = true; scheduleRender();
  },
  'cal-n'(el) {
    const b = calImp && (calImp.built || {})[el.dataset.p]; const w = b && b.weeks[Number(el.dataset.i)]; if (!w) return;
    const n = Math.round(Number(el.value));
    if (!(n >= 1 && n <= 20)) { toast('Week numbers go from 1 to 20.', true); scheduleRender(); return; }
    if (w.n === n) return;
    w.n = n; calAnnotate(b.weeks); calImp.edited[el.dataset.p] = true; scheduleRender();
  },
});
Object.assign(ACTS, {
  'cal-cancel': () => { calImp = null; render(); },
  'cal-imp-view': (d) => { if (calImp && calImp.built[d.p]) { calImp.view = d.p; render(); } },
  'cal-stored-view': (d) => { calStoredView = d.p; render(); },
  'cal-edit': () => {
    const ps = calProgs(); if (!ps.length) return;
    const built = {};
    ps.forEach(p => { const weeks = calAnnotate(clone(p.list)); built[p.key] = { weeks, sems: clone(p.sems), conflicts: [], err: '', years: [], srcIds: [], sources: p.sources.slice() }; });
    calImp = { fromStored: true, files: [], sources: [], picks: {}, edited: {}, built, view: (ps.find(p => p.key === calStoredView) || ps[0]).key, labels: Object.fromEntries(ps.map(p => [p.key, p.label])) };
    render();
  },
  async 'cal-save'(d, el) {
    if (!calImp || !calImp.built) return;
    const keys = Object.keys(calImp.built);
    if (!keys.length || keys.some(k => calImp.built[k].err)) return;
    const names = new Map((calImp.sources || []).map(s => [s.id, `${s.file} › ${calSrcName(s)}`]));
    const order = [...calImpProgs().map(p => p.key), ...keys].filter((k, i, a) => a.indexOf(k) === i && keys.includes(k));
    const progs = [];
    for (const k of order) {
      const b = calImp.built[k];
      const weeks = b.weeks.map(w => (w.kind === 'teach' ? { start: w.start, kind: 'teach', n: w.n, sem: w.sem } : { start: w.start, kind: w.kind, sem: w.sem }));
      const label = (calImpProgs().find(p => p.key === k) || {}).label || (calImp.labels || {})[k] || k;
      if (!weeks.length || weeks.length > CAL_MAX_WEEKS || !weeks.every(calWeekOk)) { calImp.view = k; render(); return toast(`Some ${label} weeks aren’t valid. Check the week numbers.`, true); }
      const sources = (calImp.fromStored ? arr(b.sources) : b.srcIds.map(id => names.get(id) || id)).map(x => str(x).slice(0, 120)).slice(0, 12);
      progs.push({ key: k, label, weeks, sems: calSemsOf(weeks).map(s => ({ n: s.n, label: s.label })), sources });
    }
    const open = keys.reduce((n, k) => n + (calImp.built[k].conflicts || []).length, 0);
    // Since 6.5: with a calendar stored, ask whether these files add to it (default) or replace it.
    if (S.data.calendar && !calImp.fromStored) return calSaveHowModal(progs, open);
    // A programme this import doesn't cover (say the Diploma, when only the UCSI PDF was added) keeps its stored weeks.
    const kept = calImp.fromStored ? [] : calKeptProgs(keys);
    if (S.data.calendar && !calImp.fromStored && !(await confirmDialog({ title: 'Replace the stored calendar?', body: `${progs.map(p => `<b>${esc(p.label)}</b>: ${p.weeks.length} weeks`).join(' · ')} replace the current weeks.${kept.length ? ` ${kept.map(p => esc(p.label)).join(' and ')} keep${kept.length === 1 ? 's' : ''} ${kept.length === 1 ? 'its' : 'their'} stored weeks.` : ''}${open ? ` ${open} cross-checked week${open === 1 ? '' : 's'} use the label${open === 1 ? '' : 's'} you chose.` : ''}`, confirm: 'Replace' }))) return;
    kept.forEach(p => progs.push(p));
    const rank = (k) => { const i = calImpProgs().findIndex(p => p.key === k); return i < 0 ? 99 : i; };
    progs.sort((a, b) => rank(a.key) - rank(b.key));
    await withBusy(el, async () => {
      try {
        await Backend.setDoc('settings', 'calendar', { progs, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });
        calImp = null; toast('Academic calendar saved'); render();
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'cal-remove'() {
    if (!(await confirmDialog({ title: 'Remove the academic calendar?', body: 'Week labels and end-of-semester warnings stop until you import it again.', confirm: 'Remove', danger: true }))) return;
    try { await Backend.deleteDoc('settings', 'calendar'); toast('Calendar removed'); } catch (e) { toast(friendlyError(e), true); }
  },
});

/* ---------------- demo data: made-up weeks around today ---------------- */
// Diploma: today is in Week 6 of a made-up Semester 2 (with a no-classes week after Week 8), so the end of
// semester, study, exam and break weeks all lie ahead; Semester 3 is a short one (7 weeks). UCSI: a made-up
// calendar two weeks behind it. Not the college's real calendars.
function calDemoWeeks(T, shift = 0) {
  const out = [];
  let d = addDays(calMonday(T), -5 * 7 - 20 * 7 - shift * 7);
  const put = (kind, sem, n) => { out.push(kind === 'teach' ? { start: d, kind, n, sem } : { start: d, kind, sem }); d = addDays(d, 7); };
  const teach = (sem, a, b) => { for (let n = a; n <= b; n++) put('teach', sem, n); };
  teach(1, 1, 5); put('off', 1); teach(1, 6, 14); put('study', 1); put('exam', 1); put('break', 1); put('break', 1); put('break', 1);
  teach(2, 1, 8); put('off', 2); teach(2, 9, 14); put('study', 2); put('exam', 2); put('break', 2); put('break', 2); put('break', 2);
  teach(3, 1, 7); put('study', 3); put('exam', 3); put('break', 3); put('break', 3);
  return out;
}
HOOKS.seed.push((ctx) => {
  const dip = calDemoWeeks(ctx.T), ucsi = calDemoWeeks(ctx.T, -2);
  ctx.put('settings', 'calendar', { progs: [
    { key: 'dip', label: 'Diploma', weeks: dip, sems: calSemsOf(dip), sources: ['Demo calendar (made up)'] },
    { key: 'ucsi', label: 'UCSI', weeks: ucsi, sems: calSemsOf(ucsi), sources: ['Demo UCSI calendar (made up)'] },
  ], updatedAt: ctx.t - 30 * ctx.D, updatedBy: ctx.admins[0].uid, updatedByName: ctx.admins[0].name });
  // Programmes: most of the committee is Diploma, the Publicity and Multimedia Exco are UCSI, the Event Coordinator isn't set.
  const progOf = { 'demo-pub': 'ucsi', 'demo-mm': 'ucsi', 'demo-pr': '' };
  ctx.people.forEach(pp => { const m = ctx.get('members', pp.uid); if (!m) return; const prog = pp.uid in progOf ? progOf[pp.uid] : 'dip'; if (prog) ctx.put('members', pp.uid, { ...m, prog }); });
});

Object.assign(ACTS, { 'cal-file-pick'() { const f = document.getElementById('cal-file'); if (f) f.click(); } });

/* ---------------- 6.5: add to the stored calendar, or replace it ---------------- */
// One programme: the stored weeks before the first and after the last imported week are kept; the imported weeks win
// where they overlap. The semesters are numbered again over the whole set (calBuild), and at most CAL_MAX_WEEKS kept
// (the oldest go first).
function calMergeStored(stored, imported) {
  if (!arr(imported).length) return { weeks: arr(stored).slice(), kept: arr(stored).length, dropped: 0 };
  const a = imported[0].start, z = imported[imported.length - 1].start;
  const keep = arr(stored).filter(w => calIsDate(w.start) && (w.start < a || w.start > z));
  const all = [...keep, ...imported].sort((x, y) => x.start.localeCompare(y.start));
  const hits = all.map(w => (w.kind === 'teach' ? { date: w.start, kind: 'teach', n: w.n } : { date: w.start, kind: w.kind }));
  const years = [...new Set(all.map(w => Number(w.start.slice(0, 4))))];
  let weeks = calBuild(hits, years).weeks, dropped = 0;
  if (weeks.length > CAL_MAX_WEEKS) { dropped = weeks.length - CAL_MAX_WEEKS; weeks = weeks.slice(dropped); }
  return { weeks, kept: keep.length, dropped };
}
const calSpan = (ws) => (ws.length ? `${calSemLabel(ws[0].start, ws[0].start).replace(/^\w+ /, (m) => m)} – ${calSemLabel(ws[ws.length - 1].start, ws[ws.length - 1].start)}` : '');
let calPending = null;
function calSaveHowModal(progs, open) {
  const stored = new Map(arr((S.data.calendar || {}).progs).map(p => [p.key, arr(p.weeks)]));
  calPending = { progs };
  const rows = progs.map(p => { const st = stored.get(p.key) || [], m = calMergeStored(st, p.weeks);
    return `<li><b>${esc(p.label)}</b>: ${p.weeks.length} weeks from the files (${esc(calSpan(p.weeks))})${st.length ? `; stored ${st.length} weeks (${esc(calSpan(st))}). Adding keeps <b>${m.kept}</b> of them${m.dropped ? `, and drops the oldest ${m.dropped} to stay within ${CAL_MAX_WEEKS} weeks` : ''}.` : '; nothing stored yet.'}</li>`; }).join('');
  const kept = calKeptProgs(progs.map(p => p.key));
  openModal(`${modalHead('Save the academic calendar')}
    <form data-form="cal-save-how" novalidate><div class="modal-body"><div class="form-grid">
      <ul class="full small" style="margin:0;padding-left:18px;line-height:1.6">${rows}${kept.length ? `<li>${kept.map(p => esc(p.label)).join(' and ')}: not in these files, ${kept.length === 1 ? 'keeps its' : 'keep their'} stored weeks.</li>` : ''}</ul>
      ${open ? `<p class="full small" style="margin:0">${open} week${open === 1 ? '' : 's'} where the files differ use${open === 1 ? 's' : ''} your choice (or the first file’s label).</p>` : ''}
      <label class="check full cal-how" data-cal-how="add"><input type="radio" name="how" value="add" checked> <span><b>Add to the stored calendar</b>: the files’ weeks go in; stored weeks the files don’t cover (earlier or later) stay.</span></label>
      <label class="check full cal-how" data-cal-how="replace"><input type="radio" name="how" value="replace"> <span><b>Replace</b> the stored weeks of ${progs.map(p => esc(p.label)).join(' and ')} with only the files’ weeks.</span></label>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save calendar</button></div></form>`);
}
Object.assign(FORMS, {
  async 'cal-save-how'(form, fd, btn) {
    if (!calPending) return closeModal();
    const how = val(fd, 'how') === 'replace' ? 'replace' : 'add';
    const stored = new Map(arr((S.data.calendar || {}).progs).map(p => [p.key, arr(p.weeks)]));
    const progs = calPending.progs.map(p => {
      if (how === 'replace' || !stored.get(p.key) || !stored.get(p.key).length) return p;
      const m = calMergeStored(stored.get(p.key), p.weeks);
      const prevSrc = arr(((S.data.calendar || {}).progs || []).find(x => x.key === p.key) && S.data.calendar.progs.find(x => x.key === p.key).sources);
      return { ...p, weeks: m.weeks, sems: calSemsOf(m.weeks).map(s => ({ n: s.n, label: s.label })), sources: [...new Set([...p.sources, ...prevSrc])].slice(0, 12) };
    });
    if (progs.some(p => !p.weeks.length || p.weeks.length > CAL_MAX_WEEKS || !p.weeks.every(calWeekOk))) return formErr(form, 'Some weeks aren’t valid after joining them. Choose Replace, or check the files.');
    calKeptProgs(progs.map(p => p.key)).forEach(p => progs.push(p));
    const rank = (k) => { const i = calImpProgs().findIndex(p => p.key === k); return i < 0 ? 99 : i; };
    progs.sort((a, b) => rank(a.key) - rank(b.key));
    await withBusy(btn, async () => {
      try {
        await Backend.setDoc('settings', 'calendar', { progs, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });
        calImp = null; calPending = null; closeModal(); toast(how === 'add' ? 'Academic calendar saved: the files’ weeks added' : 'Academic calendar replaced'); render();
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
