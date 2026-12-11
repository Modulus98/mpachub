/* =====================================================================
   ACADEMIC CALENDAR FROM A PDF (module "cal")
   Some calendars come as a PDF printed from a spreadsheet: per month a "Week | Date | Day | (events)" table,
   the week number printed once per week, and the semester milestones written in the event column:
   "Class Commencement … Begins (~S/~L)", "Class Ends", "Study Week Begins / Ends", "Final Examination
   Begins / Ends". Several semesters can follow each other in one file, long (~L) and short (~S); a
   short one has up to 8 teaching weeks, so its busy end is Weeks 6–7 (calAnnotate).
   The PDF is read in the browser with pdf.js (cdnjs, loaded on first use). From it the Hub keeps only
   one label per week (teaching week n, study week, exam week, semester break): never the events.
   ===================================================================== */
const CAL_PDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
const CAL_PDF_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const CAL_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const CAL_DOW2 = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
const CAL_DOW_RE = /^(mon(day)?|tue(s(day)?)?|wed(nesday)?|thu(r(s(day)?)?)?|fri(day)?|sat(urday)?|sun(day)?|mo|tu|we|th|fr|sa|su)\.?$/i;
const CAL_PDF_RE = {
  start: /class(?:es)?\s+commencement|commencement\s+of\s+class(?:es)?/,
  teachEnd: /class(?:es)?\s+ends?\b|end\s+of\s+class(?:es)?/,
  studyStart: /study\s+week\s+(?:begins?|starts?)/,
  studyEnd: /study\s+week\s+ends?/,
  examStart: /final\s+exam(?:ination)?s?\s+(?:begins?|starts?)/,
  examEnd: /final\s+exam(?:ination)?s?\s+ends?/,
};

/* ---------------- 1. text with positions (pdf.js) ---------------- */
async function calPdfItems(buf) {
  if (typeof pdfjsLib === 'undefined') await loadScript(CAL_PDF_URL);
  pdfjsLib.GlobalWorkerOptions.workerSrc = CAL_PDF_WORKER;
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 24); i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    pages.push(tc.items.filter(t => str(t.str).trim()).map(t => ({ s: str(t.str).replace(/\s+/g, ' ').trim(), x: t.transform[4], y: t.transform[5], w: t.width || 0 })));
  }
  try { doc.destroy(); } catch (_) { /* fine */ }
  return pages;
}

/* ---------------- 2. days: date → event text, printed week numbers (pure: tested with made-up pages) ---------------- */
function calPdfDays(pages) {
  const days = new Map();   // 'YYYY-MM-DD' → { text, labels: [n], year (the page's) }
  let blocks = 0, dayMismatch = 0, rows = 0;
  pages.forEach(items => {
    const ym = /ACADEMIC\s+CALENDAR\D{0,12}(20\d\d)/i.exec(items.map(t => t.s).join(' '));
    if (!ym) return;
    const year = Number(ym[1]);
    // "Week" heads in reading order: rows top to bottom, left to right
    const heads = items.filter(t => /^week$/i.test(t.s)).sort((a, b) => (Math.abs(a.y - b.y) <= 3 ? a.x - b.x : b.y - a.y));
    const found = heads.map(h => {
      const near = (re) => items.filter(t => re.test(t.s) && Math.abs(t.y - h.y) <= 3 && t.x > h.x).sort((a, b) => a.x - b.x)[0];
      if (!near(/^date$/i) || !near(/^day$/i)) return null;
      // A block runs right to the next "Week" head on the same row and down to the next row of heads (if the page has several).
      const next = heads.filter(o => Math.abs(o.y - h.y) <= 3 && o.x > h.x + 4).sort((a, b) => a.x - b.x)[0];
      const below = heads.filter(o => o.y < h.y - 3).sort((a, b) => b.y - a.y)[0];
      const x0 = h.x - 6, x1 = next ? next.x - 6 : Infinity, yMin = below ? below.y + 3 : -Infinity;
      const inBlock = (t) => t.x >= x0 && t.x < x1 && t.y < h.y - 1 && t.y > yMin;
      const mon = items.filter(t => CAL_MONTHS.includes(t.s.toLowerCase()) && t.x + t.w / 2 >= x0 && t.x + t.w / 2 < x1 && t.y > h.y && t.y - h.y < 40).sort((a, b) => a.y - b.y)[0];
      if (!mon) return null;
      // Rows from the cells, not the headers (a header can sit centred over a wide column): each weekday is a row, its
      // date the number just left of it; numbers left of the dates are printed week numbers; the rest right of the days is events.
      const own = items.filter(inBlock);
      const nums = own.filter(t => /^\d{1,2}$/.test(t.s));
      const used = new Set();
      const cells = own.filter(t => CAL_DOW_RE.test(t.s)).map(d => {
        const n = nums.filter(t => !used.has(t) && Math.abs(t.y - d.y) <= 2.5 && t.x < d.x).sort((a, b) => b.x - a.x)[0];
        if (!n || Number(n.s) < 1 || Number(n.s) > 31) return null;
        used.add(n);
        return { t: n, d, dd: Number(n.s), dow: d.s.slice(0, 2).toLowerCase() };
      }).filter(Boolean);
      return cells.length ? { month: CAL_MONTHS.indexOf(mon.s.toLowerCase()), own, used, cells } : null;
    }).filter(Boolean);
    if (!found.length) return;
    // Years: in reading order the months run on, and a month earlier than the one before starts the next year. The
    // weekdays decide where that run starts (a 2027 calendar can open with December 2026): of the title's year and the one
    // before, the start whose dates match their weekdays best.
    let wraps = 0;
    const rel = found.map((f, i) => { if (i && f.month < found[i - 1].month) wraps++; return wraps; });
    const miss = (f, y) => f.cells.filter(c => { const d = new Date(y, f.month, c.dd); return d.getMonth() !== f.month || CAL_DOW2[d.getDay()] !== c.dow; }).length;
    const total = (base) => found.reduce((n, f, i) => n + miss(f, base + rel[i]), 0);
    const base = total(year - 1) < total(year) ? year - 1 : year;
    found.forEach((f, i) => {
      const yr = base + rel[i];
      blocks++;
      dayMismatch += miss(f, yr);
      const list = f.cells.map(c => {
        const date = `${yr}-${pad2(f.month + 1)}-${pad2(c.dd)}`, d = parseDate(date);
        if (d.getMonth() !== f.month || d.getDate() !== c.dd) return null;
        return { y: c.t.y, date, parts: [], labels: [] };
      }).filter(Boolean).sort((a, b) => b.y - a.y);
      if (!list.length) return;
      rows += list.length;
      const nearest = (y) => list.reduce((best, r) => (Math.abs(r.y - y) < Math.abs(best.y - y) ? r : best), list[0]);
      const lowest = list[list.length - 1].y - 8;
      const dateX = Math.min(...f.cells.map(c => c.t.x)), dayX = Math.min(...f.cells.map(c => c.d.x));
      const dayItems = new Set(f.cells.map(c => c.d));
      f.own.filter(t => t.y >= lowest && !f.used.has(t) && !dayItems.has(t)).forEach(t => {
        if (/^\d{1,2}$/.test(t.s) && t.x + t.w <= dateX + 1) { nearest(t.y).labels.push(Number(t.s)); return; }
        if (t.x > dayX + 1 && !CAL_MONTHS.includes(t.s.toLowerCase())) nearest(t.y).parts.push(t);
      });
      list.forEach(r => {
        const text = r.parts.sort((a, b) => b.y - a.y || a.x - b.x).map(t => t.s).join(' ');
        const cur = days.get(r.date);
        if (cur) { cur.text += ' ' + text; cur.labels.push(...r.labels); } else days.set(r.date, { text, labels: r.labels, year });
      });
    });
  });
  return { days, blocks, rows, dayMismatch };
}

/* ---------------- 3. weeks: teaching / study / exam / break per Monday ---------------- */
function calPdfWeeks(days) {
  const dates = [...days.keys()].sort();
  let state = null;                       // unknown until the first milestone
  const kindOf = new Map();
  dates.forEach(date => {
    const t = days.get(date).text.toLowerCase().replace(/\s+/g, ' ');
    if (CAL_PDF_RE.start.test(t)) state = 'teach';
    if (CAL_PDF_RE.studyStart.test(t)) state = 'study';
    if (CAL_PDF_RE.examStart.test(t)) state = 'exam';
    if (state) kindOf.set(date, state);
    if (CAL_PDF_RE.examEnd.test(t)) state = 'break';
    else if (CAL_PDF_RE.studyEnd.test(t)) state = 'study';     // until the exam begins
    else if (CAL_PDF_RE.teachEnd.test(t) && state === 'teach') state = 'study';   // classes over: study time until the exam
    if (CAL_PDF_RE.start.test(t)) days.get(date).start = true;
  });
  const byMon = new Map();
  dates.forEach(date => { const mon = calMonday(date); if (!byMon.has(mon)) byMon.set(mon, []); byMon.get(mon).push(date); });
  const out = [];
  let n = 0, differ = 0, printed = 0;
  [...byMon.keys()].sort().forEach(mon => {
    const ds = byMon.get(mon);
    const wk = ds.filter(d => { const g = parseDate(d).getDay(); return g >= 1 && g <= 5; });
    const pool = (wk.length ? wk : ds).map(d => kindOf.get(d)).filter(Boolean);
    if (!pool.length) return;
    const c = (k) => pool.filter(x => x === k).length;
    let kind;
    if (c('exam') >= 2 || (c('exam') >= 1 && c('exam') >= pool.length - c('exam'))) kind = 'exam';
    else kind = ['teach', 'study', 'break'].reduce((best, k) => (c(k) > c(best) ? k : best), 'teach');
    if (!c(kind)) kind = pool[0];
    const labels = [...new Set(ds.flatMap(d => days.get(d).labels))].filter(x => x >= 1 && x <= 30);
    if (labels.length) printed++;
    const year = Object.entries(ds.reduce((m, d) => { const y = days.get(d).year; m[y] = (m[y] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1])[0][0];
    if (kind === 'teach') {
      if (ds.some(d => days.get(d).start)) n = 1; else n = n ? n + 1 : 0;
      if (!n) { if (labels.length === 1) n = labels[0]; else return; }     // the file starts mid-semester: trust the print
      let off = false;
      if (labels.length && !labels.includes(n)) { differ++; off = true; if (labels.length === 1 && labels[0] <= 20) n = labels[0]; }
      if (n < 1 || n > 20) return;
      out.push({ date: mon, kind: 'teach', n, year: Number(year), off, printed: labels.length > 0 });
    } else out.push({ date: mon, kind, year: Number(year), printed: labels.length > 0 });
  });
  return { hits: out, differ, printed };
}

/* ---------------- 4. sources for the import (one per calendar year in the file) ---------------- */
async function calSourcesFromPdf(file) {
  const pages = await calPdfItems(await file.arrayBuffer());
  return calPdfSources(pages, file.name);
}
// Errors the Advisor should read as they are (the import shows e.message when e.calMsg).
const calPdfErr = (msg) => Object.assign(new Error(msg), { calMsg: true });
function calPdfSources(pages, fileName) {
  if (!pages.some(items => items.length)) throw calPdfErr('This PDF has no text the Hub can read (a scan or a picture?). Import the Excel (.xlsx) file instead.');
  const { days, blocks, dayMismatch, rows } = calPdfDays(pages);
  if (!blocks || !days.size) throw calPdfErr('This PDF doesn’t have the “ACADEMIC CALENDAR” title and the Week / Date / Day columns the Hub reads. Import the Excel (.xlsx) file instead.');
  if (dayMismatch > rows / 3) throw calPdfErr('The dates in this PDF don’t match their weekdays. Check it’s an academic calendar, or import the Excel file.');
  const { hits } = calPdfWeeks(days);
  if (!hits.length) throw calPdfErr('No Class Commencement, Study Week or Final Examination dates found in this PDF.');
  const years = [...new Set(hits.map(h => h.year))].sort();
  const ucsi = CAL_PROGS_DEFAULT.some(p => p.key === 'ucsi') ? 'ucsi' : '';
  return years.map(y => {
    const mine = hits.filter(h => h.year === y);
    const hs = mine.map(h => (h.kind === 'teach' ? { date: h.date, kind: 'teach', n: h.n } : { date: h.date, kind: h.kind }));
    const pdf = { printed: mine.filter(h => h.kind === 'teach' && h.printed).length, differ: mine.filter(h => h.off).length };
    // years: the years its dates fall in (a 2027 calendar's December 2026 weeks are kept, see calImpRebuild)
    const ys = [...new Set(hs.map(h => Number(h.date.slice(0, 4))))].sort();
    return { id: `${fileName}|pdf|${y}`, file: fileName, tab: String(y), year: y, years: ys, version: 0, date: 0, variant: false, multi: false, col: 'first', note: '', pdf, hits: hs, prog: ucsi };
  });
}
// The line under a PDF source in the import: does the week count agree with the printed week numbers?
const calPdfNote = (s) => !s.pdf ? '' : s.pdf.differ ? `${s.pdf.differ} printed week number${s.pdf.differ === 1 ? '' : 's'} differ from the count: the printed one is used, check those weeks`
  : s.pdf.printed ? `matches the ${s.pdf.printed} printed week number${s.pdf.printed === 1 ? '' : 's'}` : 'counted from Class Commencement (no week numbers printed)';
