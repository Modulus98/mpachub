/* =====================================================================
   READ A DOCUMENT (since 9.1): fill the Hub's forms from paper or a file, so nothing is typed twice
   =====================================================================
   A photo or a scan is read on the phone or computer (Tesseract.js, the same reader as the claims' receipts); a PDF, a
   Word file (.docx), a spreadsheet (.xlsx, .xls, .csv) or a text file gives its own text. Only that text goes to the Hub's
   server (api/doc-read.js), which asks an open AI model on Groq to sort it into the boxes of the form; the picture never
   leaves the device. When the AI isn't set up, is busy or at today's limit (and in the demo), the Hub matches the labels
   it knows ("Venue:", "Date:", an "Agenda" list, table headings …) instead. Either way the person sees what was found
   and ticks what to use before anything is filled in, and a box that already holds something is only replaced when
   they tick it. Nothing is saved until they press the form's own Save.

   Where it is: a bar at the top of every form it can fill (propose an idea, call a meeting, past activity, past meeting),
   "Read a document" on a notice, minutes, proposal or report, "Read a list" on an event committee, the itinerary and the
   Gantt chart, option 4 of the club member import, and "Read a document" in the menu (any page), which asks where it goes.
   Who: the committee and the Advisors (the forms are theirs).                                                       */

const DR_JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
const DR_ACCEPT = 'image/*,application/pdf,.pdf,.docx,.xlsx,.xls,.csv,.tsv,.txt,.md';
const DR_MAX_TEXT = 16000, DR_PDF_PAGES = 12, DR_OCR_PAGES = 6, DR_MAX_FILES = 8, DR_KEEP_MS = 20 * 60 * 1000;
const drCan = () => !!S.me && !S.viewAs && (isAdmin() || S.me.type === 'member');

/* ---------------- 1. getting the text out ---------------- */
const drExt = (f) => ((/\.([a-z0-9]{1,5})$/i.exec(str(f && f.name)) || [])[1] || '').toLowerCase();
function drKindOf(f) {
  const x = drExt(f), t = str(f && f.type).toLowerCase();
  if (/^image\//.test(t) || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'heic', 'heif'].includes(x)) return 'photo';
  if (t === 'application/pdf' || x === 'pdf') return 'pdf';
  if (x === 'docx' || /wordprocessingml/.test(t)) return 'word';
  if (['xlsx', 'xls', 'xlsm', 'ods'].includes(x) || /spreadsheetml|ms-excel/.test(t)) return 'sheet';
  if (['csv', 'tsv'].includes(x) || t === 'text/csv') return 'csv';
  if (['txt', 'md', 'text'].includes(x) || /^text\//.test(t)) return 'text';
  if (['doc', 'ppt', 'pptx', 'pages', 'key', 'numbers', 'rtf', 'odt'].includes(x)) return 'other';
  return '';
}
async function drPhotoText(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error(/heic|heif/i.test(file.name + file.type) ? 'This phone photo format (HEIC) can’t be opened here. Take a screenshot of it, or set the camera to “Most Compatible” (iPhone: Settings → Camera → Formats).' : 'That picture couldn’t be opened.')); im.src = url; });
    return await cxOcr(cxReadCanvas(img, img.naturalWidth, img.naturalHeight));
  } finally { URL.revokeObjectURL(url); }
}
// A PDF's own text, page by page in reading order; pages with no text (a scan) are read like a photo.
async function drPdfText(file, step) {
  if (file.size > 30 * 1024 * 1024) throw new Error('That PDF is over 30 MB.');
  if (typeof pdfjsLib === 'undefined') { try { await loadScript(CAL_PDF_URL); } catch (_) { throw new Error('Couldn’t load the PDF reader. Check the connection and try again.'); } }
  pdfjsLib.GlobalWorkerOptions.workerSrc = CAL_PDF_WORKER;
  let doc;
  try { doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; }
  catch (e) { throw new Error(/password/i.test(String(e && e.name)) ? 'That PDF is password-protected. Save a copy without the password.' : 'That PDF couldn’t be opened.'); }
  const n = Math.min(doc.numPages, DR_PDF_PAGES), out = []; let scans = 0;
  for (let i = 1; i <= n; i++) {
    step(`Reading page ${i} of ${n}…`);
    const page = await doc.getPage(i);
    const tc = await page.getTextContent(), rows = new Map();
    tc.items.forEach(it => { if (!str(it.str).trim()) return; const y = Math.round(it.transform[5] / 3); const r = rows.get(y) || []; r.push([it.transform[4], it.str, it.width || 0]); rows.set(y, r); });
    // words on one line; a wide gap (a table column) becomes a tab
    let text = [...rows.entries()].sort((x, y) => y[0] - x[0]).map(([, r]) => { r.sort((a, b) => a[0] - b[0]); let s = '', end = null; r.forEach(([x, w, wd]) => { s += end == null ? w : (x - end > 18 ? '\t' : (x - end > 1.5 && !/\s$/.test(s) ? ' ' : '')) + w; end = x + wd; }); return s; }).join('\n');
    if (text.replace(/\s/g, '').length < 25 && scans < DR_OCR_PAGES) {
      scans++; step(`Reading page ${i} of ${n} (a scan)…`);
      const v1 = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(3, 1800 / Math.max(v1.width, v1.height)) });
      const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: g, viewport: vp }).promise;
      text = await cxOcr(cxReadCanvas(cv, cv.width, cv.height));
    }
    out.push(text);
  }
  return out.join('\n\n') + (doc.numPages > n ? `\n\n(Only the first ${n} of ${doc.numPages} pages were read.)` : '');
}
// A Word file: paragraphs as lines, tables as rows with the cells split by tabs, list items with a dash.
async function drDocxText(file) {
  if (typeof JSZip === 'undefined') { try { await loadScript(DR_JSZIP); } catch (_) { throw new Error('Couldn’t load the Word reader. Check the connection and try again.'); } }
  let zip; try { zip = await JSZip.loadAsync(await file.arrayBuffer()); } catch (_) { throw new Error('That Word file couldn’t be opened. Save it again as .docx or PDF.'); }
  const xml = zip.file('word/document.xml'); if (!xml) throw new Error('That isn’t a Word document (.docx).');
  const doc = new DOMParser().parseFromString(await xml.async('string'), 'application/xml');
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const kids = (el, name) => [...el.childNodes].filter(n => n.nodeType === 1 && n.localName === name && n.namespaceURI === W);
  const para = (p) => {
    let s = '';
    p.querySelectorAll('*').forEach(n => { if (n.namespaceURI !== W) return; if (n.localName === 't') s += n.textContent; else if (n.localName === 'tab') s += '\t'; else if (n.localName === 'br' || n.localName === 'cr') s += '\n'; });
    const list = p.getElementsByTagNameNS(W, 'numPr').length > 0;
    return (list && s.trim() ? '- ' : '') + s;
  };
  const lines = [];
  const walk = (el) => {
    [...el.childNodes].forEach(n => {
      if (n.nodeType !== 1 || n.namespaceURI !== W) return;
      if (n.localName === 'p') lines.push(para(n));
      else if (n.localName === 'tbl') kids(n, 'tr').forEach(tr => lines.push(kids(tr, 'tc').map(tc => kids(tc, 'p').map(para).join(' ').replace(/\s+/g, ' ').trim()).join('\t')));
      else if (n.localName === 'sdt' || n.localName === 'sdtContent' || n.localName === 'body') walk(n);
    });
  };
  const body = doc.getElementsByTagNameNS(W, 'body')[0]; if (body) walk(body);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}
async function drSheetText(file) {
  if (typeof XLSX === 'undefined') { try { await loadScript(CAL_XLSX_URL); } catch (_) { throw new Error('Couldn’t load the spreadsheet reader. Check the connection and try again.'); } }
  let wb; try { wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true }); } catch (_) { throw new Error('That spreadsheet couldn’t be opened.'); }
  const names = wb.SheetNames.slice(0, 4);
  return names.map(n => (names.length > 1 ? `Sheet: ${n}\n` : '') + XLSX.utils.sheet_to_csv(wb.Sheets[n], { FS: '\t', blankrows: false, dateNF: 'yyyy-mm-dd' }).split('\n').filter(l => l.replace(/\t/g, '').trim()).join('\n')).join('\n\n');
}
// Files → { text, parts: [{ name, how }], clipped, table }. step(msg) shows how far it has got.
async function drExtract(files, step = () => {}) {
  const list = [...files].slice(0, DR_MAX_FILES), parts = [], texts = [];
  for (const [i, f] of list.entries()) {
    const k = drKindOf(f), label = list.length > 1 ? ` (${i + 1} of ${list.length})` : '';
    if (!k) throw new Error(`“${f.name}” isn’t a file the Hub can read. Use a photo, a PDF, a Word file (.docx), a spreadsheet or a text file.`);
    if (k === 'other') throw new Error(`“${f.name}”: save it as PDF or .docx first (the Hub reads Word as .docx, not .doc or slides).`);
    if (f.size > 40 * 1024 * 1024) throw new Error(`“${f.name}” is over 40 MB.`);
    step(k === 'photo' ? `Reading the photo${label}… (the first time takes a little longer)` : `Opening ${f.name}${label}…`);
    let t = '';
    if (k === 'photo') t = await drPhotoText(f);
    else if (k === 'pdf') t = await drPdfText(f, (m) => step(m + label));
    else if (k === 'word') t = await drDocxText(f);
    else if (k === 'sheet') t = await drSheetText(f);
    else { t = await f.text(); if (k === 'csv') t = drCsvToTabs(t); }
    parts.push({ name: str(f.name).slice(0, 80), how: k });
    texts.push((list.length > 1 ? `[${f.name}]\n` : '') + str(t).trim());
  }
  let text = texts.join('\n\n').replace(/\u00a0/g, ' ').replace(/[ \u2000-\u200b]+\n/g, '\n').trim();
  const clipped = text.length > DR_MAX_TEXT; if (clipped) text = text.slice(0, DR_MAX_TEXT);
  return { text, parts, clipped, table: parts.length > 0 && parts.every(p => p.how === 'sheet' || p.how === 'csv') };
}
// CSV → lines with tabs between cells (quotes understood), so tables read the same whichever way they came.
function drCsvToTabs(s) {
  const src = str(s).replace(/^\ufeff/, ''); const first = src.split(/\r?\n/)[0] || '';
  const sep = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  if (sep === '\t') return src;
  const out = []; let row = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); out.push(row.map(x => x.replace(/[\t\n]+/g, ' ').trim()).join('\t')); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row.map(x => x.replace(/[\t\n]+/g, ' ').trim()).join('\t')); }
  return out.join('\n');
}

/* ---------------- 2. understanding values (used by the label matcher, and to check what the AI gives back) ---------------- */
const DR_MON = { jan: 1, januari: 1, january: 1, feb: 2, februari: 2, february: 2, mar: 3, mac: 3, march: 3, apr: 4, april: 4, may: 5, mei: 5, jun: 6, june: 6, jul: 7, julai: 7, july: 7, aug: 8, ogos: 8, august: 8, ogo: 8, sep: 9, sept: 9, september: 9, oct: 10, okt: 10, oktober: 10, october: 10, nov: 11, november: 11, dec: 12, dis: 12, disember: 12, december: 12 };
function drYmd(y, m, d) {
  y = Number(y); m = Number(m); d = Number(d); if (y < 100) y += 2000;
  if (!(y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const s = `${y}-${pad2(m)}-${pad2(d)}`, dt = new Date(s + 'T00:00:00');
  return !isNaN(dt) && dt.getDate() === d ? s : '';
}
// The first date in a piece of text (day first, as in Malaysia: 05/10/2026 is 5 October).
function drDate(s) {
  const t = str(s);
  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t); if (m) { const r = drYmd(m[1], m[2], m[3]); if (r) return r; }
  m = /\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})\b/.exec(t); if (m) { const r = drYmd(m[3], m[2], m[1]); if (r) return r; }
  const mon = Object.keys(DR_MON).sort((a, b) => b.length - a.length).join('|');
  m = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(${mon})\\.?,?\\s+(\\d{4})\\b`, 'i').exec(t); if (m) { const r = drYmd(m[3], DR_MON[m[2].toLowerCase()], m[1]); if (r) return r; }
  m = new RegExp(`\\b(${mon})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'i').exec(t); if (m) { const r = drYmd(m[3], DR_MON[m[1].toLowerCase()], m[2]); if (r) return r; }
  return '';
}
// Times in a piece of text → ['HH:MM', …] (7.30 pm, 7:30pm, 19:30, 1930 hrs, 7 pm).
function drTimes(s) {
  const out = [], t = str(s).replace(/\b(a|p)\.\s?m\.?/gi, '$1m');
  const re = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|hrs?|h)\b|\b([01]?\d|2[0-3])[:.]([0-5]\d)\b|\b([01]\d|2[0-3])([0-5]\d)\s*(?:hrs?|h)\b/gi;
  let m;
  while ((m = re.exec(t)) && out.length < 4) {
    let h, mi;
    if (m[1] != null) { h = Number(m[1]); mi = Number(m[2] || 0); const ap = m[3].toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; if (/^h/.test(ap) && !m[2] && h > 23) continue; }
    else if (m[4] != null) { h = Number(m[4]); mi = Number(m[5]); }
    else { h = Number(m[6]); mi = Number(m[7]); }
    if (h > 23 || mi > 59) continue;
    out.push(`${pad2(h)}:${pad2(mi)}`);
  }
  return out;
}
const drNum = (s) => { const m = /(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/.exec(str(s).replace(/\s(?=\d{3}\b)/g, '')); return m ? m[1].replace(/,/g, '') + (m[2] || '') : ''; };
const drNorm = (s) => str(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9@. ]+/g, ' ').replace(/\s+/g, ' ').trim();
const drEmailIn = (s) => (/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(str(s).replace(/\s*@\s*/g, '@')) || [''])[0].toLowerCase();
// Is this the same person? (names are written in many ways: "Lim Jun Hao", "Jun Hao Lim", "Lim J. H.")
function drSameName(a, b) {
  const A = drNorm(a).replace(/\b(bin|binti|bt|b|a\/l|a\/p|al|ap|mr|ms|mrs|dr|encik|cik|puan)\b/g, ' ').split(' ').filter(w => w.length > 1);
  const B = drNorm(b).replace(/\b(bin|binti|bt|b|a\/l|a\/p|al|ap|mr|ms|mrs|dr|encik|cik|puan)\b/g, ' ').split(' ').filter(w => w.length > 1);
  if (!A.length || !B.length) return false;
  if (A.join(' ') === B.join(' ')) return true;
  const sa = new Set(A), common = B.filter(w => sa.has(w)).length;
  return common >= 2 || (common === 1 && (A.length === 1 || B.length === 1));
}
// The value a field should hold, from what was found (AI or labels): trimmed, in the box's own format.
function drTidy(f, v) {
  if (f.type === 'list') return arr(v).map(x => str(x).replace(/^\s*(\d+[.)]|[a-z][.)]|[-*•●▪◦])\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 300)).filter(Boolean).slice(0, 40);
  if (f.type === 'rows') return arr(v).filter(r => r && typeof r === 'object').map(r => Object.fromEntries(f.cols.map(c => [c.name, drTidyCell(c, r[c.name])]))).filter(r => Object.values(r).some(Boolean)).slice(0, 80);
  const s = str(v).replace(/\r/g, '').trim();
  if (f.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : drDate(s);
  if (f.type === 'time') return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : (drTimes(s)[0] || '');
  if (f.type === 'number') return drNum(s);
  if (f.type === 'email') return drEmailIn(s);
  if (f.type === 'choice') return f.options.includes(s) ? s : (f.options.find(o => drNorm(o) === drNorm(s)) || '');
  if (f.type === 'long') return s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').slice(0, f.max || 3000);
  const one = s.replace(/\s+/g, ' ').slice(0, f.max || 200);
  return f.caps && one.length > 6 && one === one.toUpperCase() && /[A-Z]{3}/.test(one) ? drTitle(one) : one;
}
// "EXECUTIVE COMMITTEE MEETING 5/2026" → "Executive Committee Meeting 5/2026" (short words and codes kept).
const drTitle = (s) => s.toLowerCase().replace(/[a-z][a-z'’]*/g, (w, i) => (i > 0 && ['of', 'and', 'the', 'for', 'to', 'in', 'on', 'at', 'a', 'an', 'with'].includes(w)) ? w : ['agm', 'egm', 'mpac', 'vc', 'exco', 'ajk', 'pa', 'mc', 'vip', 'sdg'].includes(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1));
function drTidyCell(c, v) {
  const s = str(v).trim();
  if (c.type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : drDate(s);
  if (c.type === 'time') return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : (drTimes(s)[0] || '');
  if (c.type === 'number') return drNum(s);
  if (c.type === 'email') return drEmailIn(s);
  return c.type === 'long' ? s.replace(/[ \t]+/g, ' ').slice(0, 3000) : s.replace(/\s+/g, ' ').slice(0, c.max || 200);
}

/* ---------------- 3. the label matcher (no AI) ---------------- */
const drEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
const drKeys = (f) => (f.keys || []).concat(f.label ? [f.label] : []).filter(Boolean);
function drLabelRe(keys) { return new RegExp(`^[\\s\\d.)(*•-]*(?:${keys.map(drEsc).join('|')})\\s*(?:\\([^)]{0,40}\\))?\\s*(?:[:：=]|\\s[-–—]\\s|\\t|$)\\s*(.*)$`, 'i'); }
function drRules(text, fields) {
  const lines = str(text).split(/\r?\n/).map(l => l.replace(/\s+$/, ''));
  const allRe = drLabelRe(fields.filter(f => f.type !== 'rows').flatMap(drKeys));
  const v = {};
  const valueAt = (f) => {
    const re = drLabelRe(drKeys(f)), pre = f.pre ? new RegExp(`^\\s*(?:${f.pre.map(drEsc).join('|')})\\s+(.{2,})$`, 'i') : null;
    for (let i = 0; i < lines.length; i++) {
      const m = re.exec(lines[i].trim()) || (pre && pre.exec(lines[i].trim())); if (!m) continue;
      let rest = str(m[1]).replace(/^\t+/, '').trim();
      if (f.type === 'long' || f.type === 'list') {
        const more = []; let blank = 0;
        for (let j = i + 1; j < lines.length && more.length < 40; j++) {
          const l = lines[j].trim();
          if (!l) { if (++blank >= 2 && (rest || more.length)) break; continue; }
          if (allRe.test(l) && !(f.type === 'list' && /^\s*(\d+[.)]|[-*•●▪])\s/.test(lines[j]))) break;
          blank = 0; more.push(l);
        }
        if (f.type === 'list') {
          // a numbered or bulleted list ends at the first line that isn't an item ("Thank you.")
          // (and at a line marked another way: a dashed list stops at "1. Matters arising")
          const all = (rest ? [rest] : []).concat(more), mark = (l) => { const m = /^\s*(?:(\d+)[.)]|([a-z])[.)]|([-*•●▪◦]))\s+/i.exec(l); return !m ? '' : m[1] ? 'n' : m[2] ? 'a' : 'b'; };
          const k = all.findIndex(l => mark(l)); if (k < 0) return all.slice(0, 20);
          const kind = mark(all[k]), out = all.slice(0, k); for (const l of all.slice(k)) { if (mark(l) !== kind) break; out.push(l); }
          return out;
        }
        return [rest].concat(more).filter(Boolean).join('\n');
      }
      if (!rest) { for (let j = i + 1; j < Math.min(lines.length, i + 3); j++) { const l = lines[j].trim(); if (l && !allRe.test(l)) { rest = l; break; } if (l) break; } }
      if (rest) return rest;
    }
    return f.type === 'list' ? [] : '';
  };
  fields.forEach(f => {
    if (f.type === 'rows') { v[f.name] = drRulesRows(lines, f); return; }
    let raw = valueAt(f);
    if (f.type === 'time' && f.alt && !drTimes(raw).length) raw = valueAt({ ...f, keys: f.alt, label: '' });   // "Date & time: Monday, 5 October, 7.30 pm"
    if (f.type === 'time' && f.end) { const ts = drTimes(raw); v[f.name] = ts[0] || ''; if (ts[1] && !v[f.end]) v['__' + f.end] = ts[1]; return; }
    if (f.type === 'choice' && f.find) { v[f.name] = f.find(text) || ''; return; }
    if (f.type === 'date' && !raw && f.main) raw = drDate(text);
    if (f.type === 'email' && !raw && f.main) raw = drEmailIn(text);
    v[f.name] = drTidy(f, raw);
  });
  fields.forEach(f => { if (f.type === 'time' && !v[f.name] && v['__' + f.name]) v[f.name] = v['__' + f.name]; });
  Object.keys(v).forEach(k => { if (k.startsWith('__')) delete v[k]; });
  return v;
}
// A table (tabs, " | ", or the cells of a spreadsheet) with a heading row → rows; minutes → numbered items.
function drRulesRows(lines, f) {
  if (f.sections) return drRulesSections(lines, f);
  const cellsOf = (l) => (l.includes('\t') ? l.split('\t') : l.includes('|') ? l.split('|') : l.split(/\s{3,}/)).map(c => c.trim());
  const colRe = f.cols.map(c => new RegExp(`^(?:${(c.keys || [c.label]).map(drEsc).join('|')})\\b`, 'i'));
  let head = -1, map = null;
  for (let i = 0; i < Math.min(lines.length, 60) && head < 0; i++) {
    const cells = cellsOf(lines[i]); if (cells.length < 2) continue;
    const m = {}; let hits = 0;
    cells.forEach((c, j) => { const k = colRe.findIndex((re, ci) => re.test(c.replace(/^[^A-Za-z]+/, '')) && !Object.values(m).includes(ci)); if (k >= 0) { m[j] = k; hits++; } });
    if (hits >= Math.min(2, f.cols.length)) { head = i; map = m; }
  }
  if (head < 0) return [];
  const out = [];
  for (let i = head + 1; i < lines.length && out.length < 80; i++) {
    const cells = cellsOf(lines[i]); if (cells.length < 2 && !cells[0]) continue;
    if (cells.length < 2 && out.length) break;
    const r = {}; f.cols.forEach(c => { r[c.name] = ''; });
    cells.forEach((c, j) => { if (map[j] != null) r[f.cols[map[j]].name] = c; });
    const t = Object.fromEntries(f.cols.map(c => [c.name, drTidyCell(c, r[c.name])]));
    if (Object.values(t).some(Boolean)) out.push(t);
  }
  return out;
}
// Minutes: "1. President's address" then what was said, with "Action by: …".
function drRulesSections(lines, f) {
  const out = []; let cur = null;
  const stop = /^\s*(meeting adjourned|adjourn|next meeting|prepared by|disediakan oleh|in attendance|absent)/i;
  for (const raw of lines) {
    const l = raw.trim(); if (!l) continue;
    const m = /^(\d{1,2})[.)]\s+(.{2,200})$/.exec(l);
    if (m && !/^\d{1,2}[.)]\d/.test(l)) { cur = { agenda: m[2].replace(/\s*[:：]\s*$/, '').trim(), details: [], actionBy: '' }; out.push(cur); continue; }
    if (!cur) continue;
    if (stop.test(l)) { cur = null; continue; }
    const a = /^(?:action(?:\s*by)?|tindakan)\s*[:：-]\s*(.+)$/i.exec(l.replace(/^[-*•]\s*/, ''));
    if (a) { cur.actionBy = a[1].trim().slice(0, 120); continue; }
    cur.details.push(l.replace(/^[-*•●▪]\s*/, ''));
  }
  const person = (a) => /\((president|vice|secretary|treasurer|advisor|exco|member|committee)[^)]*\)\s*$/i.test(a) || S.data.members.some(m => drSameName(m.name, a) && drNorm(a).split(' ').length <= 4);
  return out.filter(r => !person(r.agenda) || r.details.length).slice(0, 40).map(r => ({ agenda: r.agenda.slice(0, 200), details: r.details.join('\n').slice(0, 3000), actionBy: r.actionBy }));
}

/* ---------------- 4. the forms it can fill ---------------- */
// Field: { name, label, type: text|long|date|time|number|email|choice|list|rows, hint, keys (labels on paper), options,
//          cols (rows: [{ name, label, keys, type }]), main (look anywhere for it), end (a time range's end field) }
const drF = (name, label, type = 'text', o = {}) => ({ name, label, type, ...o });
const DR_K = {
  title: ['activity name', 'name of activity', 'event name', 'event', 'programme name', 'program name', 'title', 'nama aktiviti', 'nama program', 'activity'],
  summary: ['what is it', 'description', 'about', 'summary', 'synopsis', 'details', 'overview', 'what happened', 'keterangan'],
  objectives: ['objectives', 'objective', 'aims', 'aim', 'goals', 'objektif', 'purpose'],
  date: ['date', 'tarikh', 'event date', 'proposed date', 'day and date', 'date and time', 'date & time'],
  venue: ['venue', 'location', 'place', 'tempat', 'where'],
  audience: ['target audience', 'target participants', 'participants', 'audience', 'for', 'peserta'],
  budget: ['budget', 'estimated budget', 'total budget', 'estimated cost', 'total cost', 'cost', 'bajet', 'peruntukan'],
  time: ['time', 'masa', 'start time', 'starts', 'from'],
  endTime: ['end time', 'ends', 'until', 'to'],
  agenda: ['agenda', 'meeting agenda', 'agenda mesyuarat', 'aturcara'],
  meeting: ['meeting', 'name of the meeting', 'call letter for', 'meeting name', 'mesyuarat', 'title'],
};
function drMeetingType(text) {
  const t = str(text);
  const pick = /extraordinary general meeting|\begm\b/i.test(t) ? 'egm' : /annual general meeting|\bagm\b/i.test(t) ? 'agm' : /first (committee )?meeting after/i.test(t) ? 'first-after-agm' : /committee meeting|exco meeting|mesyuarat/i.test(t) ? 'regular' : '';
  return pick ? meetingTypeOf(pick).label : '';
}
const drMtLabels = () => Object.values(MEETING_TYPES).map(t => t.label);
const drMtKey = (label) => (Object.entries(MEETING_TYPES).find(([, t]) => t.label === label) || [''])[0];

const DR_KINDS = {
  idea: {
    label: 'Activity idea', where: 'form',
    fields: () => [drF('title', 'Activity name', 'text', { keys: DR_K.title, max: 120, caps: true }), drF('summary', 'What is it?', 'long', { keys: DR_K.summary, max: 2000, hint: 'what happens, who it is for, why' }),
      drF('objectives', 'Objectives', 'long', { keys: DR_K.objectives, max: 1000 }), drF('proposedDate', 'Proposed date', 'date', { keys: DR_K.date, main: true }),
      drF('proposedVenue', 'Venue', 'text', { keys: DR_K.venue, max: 120 }), drF('audience', 'For (target audience)', 'text', { keys: DR_K.audience, max: 120 }),
      drF('estBudget', 'Rough budget (RM)', 'number', { keys: DR_K.budget, hint: 'the total in ringgit' })],
  },
  meeting: {
    label: 'Notice of a meeting', where: 'form',
    fields: () => [drF('title', 'Title of the meeting', 'text', { keys: DR_K.meeting, pre: ['call letter for', 'notice of', 'minutes of the', 'minutes of'], max: 120, caps: true }), drF('meetingType', 'Meeting type', 'choice', { options: drMtLabels(), find: drMeetingType }),
      drF('date', 'Date', 'date', { keys: DR_K.date, main: true }), drF('time', 'Start time', 'time', { keys: DR_K.time, end: 'endTime', alt: DR_K.date }), drF('endTime', 'End time', 'time', { keys: DR_K.endTime }),
      drF('venue', 'Venue', 'text', { keys: DR_K.venue, max: 200, hint: 'a room, or a Meet/Zoom link' }), drF('agenda', 'Agenda', 'list', { keys: DR_K.agenda, hint: 'the agenda items in order' })],
  },
  'rec-act': {
    label: 'Past activity (held before the Hub)', where: 'form',
    fields: () => [drF('title', 'Activity name', 'text', { keys: DR_K.title, max: 120, caps: true }), drF('summary', 'What happened', 'long', { keys: DR_K.summary, max: 2000 }),
      drF('objectives', 'Objectives', 'long', { keys: DR_K.objectives, max: 1000 }), drF('audience', 'For (participants)', 'text', { keys: DR_K.audience, max: 120 }),
      drF('estBudget', 'Budget (RM)', 'number', { keys: DR_K.budget }), drF('date', 'Date (first day)', 'date', { keys: DR_K.date, main: true }),
      drF('endDate', 'Last day, if more than one day', 'date', { keys: ['end date', 'last day', 'until'] }), drF('startTime', 'Start time', 'time', { keys: DR_K.time, end: 'endTime', alt: DR_K.date }),
      drF('endTime', 'End time', 'time', { keys: DR_K.endTime }), drF('venue', 'Venue', 'text', { keys: DR_K.venue, max: 120 }),
      drF('directorName', 'Event director’s name', 'text', { keys: ['event director', 'director', 'project director', 'programme director', 'pengarah program', 'pengarah'], max: 120 })],
  },
  'rec-mt': {
    label: 'Past meeting (held before the Hub)', where: 'form',
    fields: () => [drF('title', 'Title of the meeting', 'text', { keys: DR_K.meeting, pre: ['call letter for', 'notice of', 'minutes of the', 'minutes of'], max: 120, caps: true }), drF('meetingType', 'Meeting type', 'choice', { options: drMtLabels(), find: drMeetingType }),
      drF('date', 'Date', 'date', { keys: DR_K.date, main: true }), drF('time', 'Start time', 'time', { keys: DR_K.time, end: 'endTime', alt: DR_K.date }), drF('endTime', 'End time', 'time', { keys: DR_K.endTime }),
      drF('venue', 'Venue', 'text', { keys: DR_K.venue, max: 200 }), drF('agenda', 'Agenda', 'list', { keys: DR_K.agenda })],
  },
  notice: {
    label: 'Notice of meeting (call letter)', where: 'doc',
    fields: () => [drF('body.recipient', 'Addressed to (Dear …)', 'text', { keys: ['dear', 'to', 'kepada'] }), drF('body.meetingName', 'Name of the meeting', 'text', { keys: DR_K.meeting, pre: ['call letter for', 'notice of', 'panggilan mesyuarat'], caps: true }),
      drF('body.date', 'Date', 'date', { keys: DR_K.date, main: true }), drF('body.time', 'Start time', 'time', { keys: DR_K.time, end: 'body.endTime', alt: DR_K.date }), drF('body.endTime', 'End time', 'time', { keys: DR_K.endTime }),
      drF('body.venue', 'Venue', 'text', { keys: DR_K.venue }), drF('body.agenda', 'Meeting agenda', 'list', { keys: DR_K.agenda })],
  },
  minutes: {
    label: 'Minutes of meeting', where: 'doc',
    fields: (d) => [drF('body.meetingName', 'Name of the meeting', 'text', { keys: DR_K.meeting, pre: ['minutes of the', 'minutes of', 'minit'], caps: true }), drF('body.date', 'Date', 'date', { keys: DR_K.date, main: true }),
      drF('body.time', 'Time', 'time', { keys: DR_K.time, alt: DR_K.date }), drF('body.venue', 'Venue', 'text', { keys: DR_K.venue }),
      ...(meetingTypeOf((S.doc && S.doc.draft.body || {}).meetingType).committee ? [] : [drF('body.activeMembers', 'Active members in the club', 'number', { keys: ['active members', 'total members'] }), drF('body.membersPresent', 'Members present', 'number', { keys: ['members present', 'no. of members present', 'attendance'] })]),
      drF('present', 'Names of people present', 'list', { keys: ['present', 'in attendance', 'hadir', 'attendees'], hint: 'committee members marked present' }),
      drF('apologies', 'Names of people absent with apologies', 'list', { keys: ['absent with apologies', 'apologies', 'absent with apology', 'tidak hadir dengan maaf'] }),
      drF('absent', 'Names of people absent (no apology)', 'list', { keys: ['absent', 'tidak hadir'] }),
      drF('body.extras', 'Others in attendance (Advisor, guests)', 'rows', { cols: [{ name: 'name', label: 'Name', keys: ['name', 'nama'] }, { name: 'position', label: 'Position', keys: ['position', 'designation', 'jawatan'] }] }),
      drF('body.rows', 'Agenda and discussion', 'rows', { sections: true, hint: 'one row per agenda item: the item, what was said or decided (one point per line), and who acts on it', cols: [{ name: 'agenda', label: 'Agenda item' }, { name: 'details', label: 'Details and decisions', type: 'long' }, { name: 'actionBy', label: 'Action by', max: 120 }] }),
      drF('body.adjournedAt', 'Meeting adjourned at', 'time', { keys: ['meeting adjourned at', 'adjourned at', 'adjourned', 'mesyuarat ditangguhkan'], pre: ['the meeting was adjourned at', 'meeting adjourned at', 'meeting was adjourned at', 'adjourned at', 'mesyuarat ditangguhkan pada'] }),
      drF('body.nextMeeting', 'Next meeting on', 'text', { keys: ['next meeting', 'next meeting on', 'mesyuarat akan datang'] })],
  },
  proposal: {
    label: 'Student activity proposal', where: 'doc',
    fields: () => [drF('body.activityName', 'Activity name', 'text', { keys: DR_K.title, caps: true }), drF('body.dateTime', 'Date & time (as written)', 'text', { keys: ['date & time', 'date and time', 'date', 'tarikh dan masa'], hint: 'for example Monday, 5 October 2026, 7:30 pm – 10:00 pm' }),
      drF('body.venue', 'Venue', 'text', { keys: DR_K.venue }), drF('body.purpose', 'Purpose', 'long', { keys: ['purpose', 'objectives', 'objective', 'tujuan'] }),
      drF('body.outcome', 'Expected outcome', 'long', { keys: ['expected outcome', 'outcome', 'expected outcomes', 'hasil'] }), drF('body.audience', 'Target participants / audience', 'text', { keys: DR_K.audience }),
      drF('body.estimate', 'Estimated no. of persons involved', 'text', { keys: ['estimated no. of persons involved', 'estimated number of participants', 'estimated no', 'no. of participants', 'number of participants'], max: 40 }),
      drF('body.guests', 'Guests (VIPs, speakers)', 'rows', { cols: [{ name: 'name', label: 'Name', keys: ['name', 'guest', 'nama'] }, { name: 'org', label: 'Organisation', keys: ['organisation', 'organization', 'company', 'from'] }, { name: 'position', label: 'Position', keys: ['position', 'designation', 'jawatan'] }] }),
      drF('body.liaison.name', 'Liaison person: name', 'text', { keys: ['liaison person', 'person in charge', 'contact person', 'name of liaison'] }), drF('body.liaison.email', 'Liaison person: email', 'email', { keys: ['email', 'e-mail'] }),
      drF('body.liaison.contact', 'Liaison person: contact number', 'text', { keys: ['contact no', 'contact number', 'phone', 'tel', 'h/p'] }), drF('body.liaison.position', 'Liaison person: position', 'text', { keys: ['position'] }),
      drF('finance.expenses', 'Budget: expenses', 'rows', { hint: 'each cost line: the item, the price of one, how many', cols: [{ name: 'item', label: 'Item', keys: ['item', 'description', 'particulars', 'perkara'] }, { name: 'unit', label: 'Price of one (RM)', type: 'number', keys: ['unit price', 'price', 'rate', 'unit cost', 'cost', 'harga'] }, { name: 'qty', label: 'Quantity', type: 'number', keys: ['qty', 'quantity', 'kuantiti', 'units', 'no'] }] }),
      drF('finance.income', 'Budget: income', 'rows', { hint: 'each income line (fees, sponsors, college funding)', cols: [{ name: 'item', label: 'Item', keys: ['item', 'source', 'description'] }, { name: 'unit', label: 'Amount of one (RM)', type: 'number', keys: ['unit price', 'amount', 'price', 'rate'] }, { name: 'qty', label: 'Quantity', type: 'number', keys: ['qty', 'quantity', 'no'] }] })],
  },
  report: {
    label: 'Student activity report', where: 'doc',
    fields: () => [drF('body.activityName', 'Activity name', 'text', { keys: DR_K.title, caps: true }), drF('body.dateTime', 'Date & time (as written)', 'text', { keys: ['date & time', 'date and time', 'date'] }),
      drF('body.venue', 'Venue', 'text', { keys: DR_K.venue }), drF('body.objective', 'Objective', 'long', { keys: ['objective', 'objectives', 'purpose'] }),
      drF('body.overview', 'Overview', 'long', { keys: ['overview', 'summary', 'activity overview', 'description'] }), drF('body.highlights', 'Highlights', 'long', { keys: ['highlights', 'highlight', 'achievements'] }),
      drF('body.challenge', 'Challenges', 'long', { keys: ['challenges', 'challenge', 'problems', 'issues faced'] }), drF('body.solution', 'Solutions', 'long', { keys: ['solutions', 'solution', 'how we solved'] }),
      drF('body.comments', 'Additional comments', 'long', { keys: ['additional comments', 'comments', 'remarks'] }), drF('body.skills', 'Skills gained', 'long', { keys: ['skills', 'skills gained', 'skills learnt', 'skills learned'] }),
      drF('body.lessons', 'Lessons learnt', 'long', { keys: ['lessons learnt', 'lessons learned', 'lessons', 'what we learnt'] }),
      drF('media.participants', 'Number of participants', 'text', { keys: ['participants', 'no. of participants', 'number of participants', 'turnout', 'attendance'] }), drF('media.guests', 'Guests', 'text', { keys: ['guests', 'vip', 'guest of honour'] }),
      drF('media.elaboration', 'About the photos', 'long', { keys: ['elaboration', 'photo description', 'pictures'] }),
      drF('finance.expenses', 'Actual expenses', 'rows', { cols: [{ name: 'item', label: 'Item', keys: ['item', 'description', 'particulars'] }, { name: 'unit', label: 'Price of one (RM)', type: 'number', keys: ['unit price', 'price', 'rate', 'cost'] }, { name: 'qty', label: 'Quantity', type: 'number', keys: ['qty', 'quantity', 'no'] }] }),
      drF('finance.income', 'Actual income', 'rows', { cols: [{ name: 'item', label: 'Item', keys: ['item', 'source', 'description'] }, { name: 'unit', label: 'Amount of one (RM)', type: 'number', keys: ['unit price', 'amount', 'price'] }, { name: 'qty', label: 'Quantity', type: 'number', keys: ['qty', 'quantity', 'no'] }] })],
  },
  'crew-list': {
    label: 'List of event committee members (crew)', where: 'modal', edit: true,
    fields: () => [drF('crew', 'People', 'rows', { hint: 'one row per person: their name, email and job in this event', cols: [{ name: 'name', label: 'Name', keys: ['name', 'nama', 'full name', 'student name'], max: 80 }, { name: 'email', label: 'Email', type: 'email', keys: ['email', 'e-mail', 'emel', 'email address'] }, { name: 'job', label: 'Job', keys: ['job', 'role', 'position', 'duty', 'task', 'unit', 'jawatan', 'tugas', 'ajk', 'bahagian'], max: 80 }] })],
  },
  itinerary: {
    label: 'Itinerary (run sheet) of an event', where: 'modal',
    fields: () => [drF('detailed', 'Slots', 'rows', { hint: 'one row per slot, in order: date, start and end time, what happens, who is in charge, notes', cols: [{ name: 'date', label: 'Date', type: 'date', keys: ['date', 'tarikh', 'day'] }, { name: 'start', label: 'Start', type: 'time', keys: ['start', 'time', 'from', 'masa'] }, { name: 'end', label: 'End', type: 'time', keys: ['end', 'to', 'until'] }, { name: 'item', label: 'What happens', keys: ['activity', 'item', 'programme', 'event', 'aktiviti', 'agenda', 'description'] }, { name: 'pic', label: 'Person in charge', keys: ['person in charge', 'pic', 'in charge', 'by', 'ajk'], max: 120 }, { name: 'notes', label: 'Notes', keys: ['notes', 'remarks', 'catatan'], max: 300 }] })],
  },
  tasks: {
    label: 'Task list for an event (Gantt chart)', where: 'modal', edit: true,
    fields: () => [drF('tasks', 'Tasks', 'rows', { hint: 'one row per task: what to do, who does it (name or email), start date and due date', cols: [{ name: 'name', label: 'Task', keys: ['task', 'item', 'activity', 'what', 'tugas', 'description'], max: 120 }, { name: 'who', label: 'Who', keys: ['who', 'person in charge', 'pic', 'owner', 'assigned to', 'by'], max: 120 }, { name: 'start', label: 'Start', type: 'date', keys: ['start', 'start date', 'from'] }, { name: 'end', label: 'Due', type: 'date', keys: ['due', 'due date', 'deadline', 'end', 'by when', 'end date'] }] })],
  },
  members: {
    label: 'List of club members', where: 'modal',
    fields: () => [drF('people', 'Members', 'rows', { hint: 'one row per member', cols: [{ name: 'name', label: 'Name', keys: ['name', 'nama', 'full name', 'student name'], max: 120 }, { name: 'studentId', label: 'Student ID', keys: ['student id', 'student no', 'matric', 'id no', 'id'], max: 30 }, { name: 'email', label: 'Email', type: 'email', keys: ['email', 'e-mail'] }, { name: 'programme', label: 'Programme', keys: ['programme', 'program', 'course'], max: 80 }, { name: 'section', label: 'Section or instrument', keys: ['section', 'instrument', 'interest'], max: 80 }, { name: 'joined', label: 'Joined', type: 'date', keys: ['joined', 'date joined', 'join date'] }] })],
  },
};

/* ---------------- 5. reading → what was found ---------------- */
const DR_ERR = {
  'no-ai-key': 'The AI isn’t set up on this Hub yet (Club settings → AI), so the Hub matched the labels it knows.',
  'not-configured': 'The Hub’s server isn’t set up, so the Hub matched the labels it knows.',
  'daily-limit': 'You’ve used today’s AI reads (60 a day), so the Hub matched the labels it knows.',
  'ai-busy': 'The free AI service is busy just now, so the Hub matched the labels it knows.',
  'ai-failed': 'The AI couldn’t sort it this time, so the Hub matched the labels it knows.',
  'ai-key-bad': 'Groq refused the AI key (check GROQ_API_KEY in Vercel), so the Hub matched the labels it knows.',
  'no-answer': 'The Hub’s server didn’t answer, so the Hub matched the labels it knows.',
  'not-allowed': 'Only the committee and the Advisors use the AI, so the Hub matched the labels it knows.',
};
const drWire = (f) => ({ name: f.name, label: f.label, type: f.type === 'email' ? 'text' : f.type, hint: f.hint || '', ...(f.options ? { options: f.options } : {}), ...(f.cols ? { cols: f.cols.map(c => ({ name: c.name, label: c.label })) } : {}) });
async function drSort(kind, fields, text, table) {
  // A spreadsheet's columns are matched by their headings first: often that is all it needs, without the AI.
  if (table) { const r = drRules(text, fields); if (fields.some(f => f.type === 'rows') && fields.filter(f => f.type === 'rows').some(f => arr(r[f.name]).length)) return { values: r, src: 'table' }; }
  if (Backend.mode !== 'firebase') return { values: drRules(text, fields), src: 'rules', note: 'Demo: the boxes were matched by the labels the Hub knows. On the live Hub the AI sorts them.' };
  let r;
  try {
    const tok = await Backend.idToken();
    const res = await fetch('/api/doc-read', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ kind, kindLabel: DR_KINDS[kind].label, fields: fields.map(drWire), text }) });
    r = await res.json().catch(() => ({ error: 'no-answer' }));
  } catch (_) { r = { error: 'no-answer' }; }
  if (r && r.ok && r.values) { const v = {}; fields.forEach(f => { v[f.name] = drTidy(f, r.values[f.name]); }); return { values: v, src: 'ai', model: r.model }; }
  return { values: drRules(text, fields), src: 'rules', note: DR_ERR[r && r.error] || 'The AI didn’t answer, so the Hub matched the labels it knows.' };
}
const drEmpty = (f, v) => f.type === 'list' || f.type === 'rows' ? !arr(v).length : !str(v).trim();

/* ---------------- 6. the reader's state and panel ---------------- */
// S.dr = { kind, where: 'form'|'modal', ctx, step: 'pick'|'busy'|'check'|'route', status, err, paste, text, name, parts,
//          clipped, table, src, note, values, pick: { name: bool }, rows: { name: [bool] }, mode: { name: 'replace'|'add' } }
// S.drPending = { text, name, parts, table, files, at }: the last document read, for the next form (20 minutes).
function drPending() { const p = S.drPending; if (p && Date.now() - p.at > DR_KEEP_MS) S.drPending = null; return S.drPending; }
function drStart(kind, where, ctx = {}) { S.dr = { kind, where, ctx, step: 'pick', status: '', err: '', paste: false, values: null }; return S.dr; }
function drFields(R) {
  const K = DR_KINDS[R.kind]; if (!K) return [];
  let fs = K.fields(R.ctx);
  if (K.where === 'doc') { const d = docById(R.ctx.docId); fs = fs.filter(f => ['present', 'apologies', 'absent'].includes(f.name) ? d && docCan(d, 'body') && arr((S.doc.draft.body || {}).attendance).length : d && docCan(d, f.name.split('.')[0])); }
  if (K.where === 'form') { const form = drForm(); if (form) fs = fs.filter(f => form.elements[f.name]); }
  return fs;
}
const drForm = () => $('#modal-root form[data-form]');
const drRowFilled = (f, r) => !!r && f.cols.some(c => str(r[c.name]).trim() && !(c.name === 'qty' && Number(r[c.name]) === 1));
// What a box holds now (to show what would be replaced).
function drCurrent(R, f) {
  const K = DR_KINDS[R.kind];
  if (K.where === 'form') { const el = drForm() && drForm().elements[f.name]; if (!el) return ''; if (el.tagName === 'SELECT') return el.selectedIndex >= 0 ? el.options[el.selectedIndex].text : ''; return f.type === 'list' ? str(el.value).split('\n').filter(x => x.trim()) : str(el.value); }
  if (K.where === 'doc') {
    if (['present', 'apologies', 'absent'].includes(f.name)) return [];
    const v = getPath(S.doc.draft, f.name);
    if (f.type === 'rows') return arr(v).filter(r => drRowFilled(f, r));
    return f.type === 'list' ? arr(v).filter(x => str(x).trim()) : str(v);
  }
  return f.type === 'rows' ? [] : '';
}
function drAfterSort(R, res) {
  R.values = res.values; R.src = res.src; R.note = res.note || ''; R.model = res.model || '';
  R.pick = {}; R.rows = {}; R.mode = {};
  drFields(R).forEach(f => {
    const v = R.values[f.name], cur = drCurrent(R, f);
    if (f.type === 'rows') {
      R.rows[f.name] = arr(v).map(() => true); R.pick[f.name] = arr(v).length > 0;
      R.mode[f.name] = arr(cur).length ? 'add' : 'replace';
      // minutes: the notice's agenda items with nothing typed under them are replaced when the paper's items differ
      if (f.name === 'body.rows' && arr(cur).length) {
        const typed = arr(cur).some(r => str(r.details).trim() || str(r.actionBy).trim());
        const hits = arr(v).filter(r => arr(cur).some(x => drNorm(x.agenda) && drNorm(x.agenda) === drNorm(r.agenda))).length;
        if (!typed && hits * 2 < arr(v).length) R.mode[f.name] = 'replace';
      }
      return;
    }
    const same = f.type === 'list' ? JSON.stringify(arr(cur)) === JSON.stringify(arr(v)) : drNorm(cur) === drNorm(v);
    // A new form's starting values (a meeting's suggested date and time, the usual meeting type) count as empty.
    const init = R.ctx.init && R.ctx.isNew && Object.prototype.hasOwnProperty.call(R.ctx.init, f.name) && JSON.stringify(R.ctx.init[f.name]) === JSON.stringify(cur);
    // tick what was found when the box is empty; a box with something else in it is replaced only if ticked
    R.pick[f.name] = !drEmpty(f, v) && !same && (drEmpty(f, cur) || init);
  });
  R.step = 'check';
}
async function drRunFiles(files) {
  const R = S.dr; if (!R) return;
  R.err = ''; R.step = 'busy'; R.status = 'Opening…'; drPaint();
  try {
    const x = await drExtract(files, (m) => { R.status = m; drPaintStatus(); });
    if (x.text.replace(/\s/g, '').length < 10) throw new Error('No writing was found in it. For a photo: flat, in good light, the whole page in the picture.');
    S.drPending = { text: x.text, name: x.parts.map(p => p.name).join(', '), parts: x.parts, table: x.table, clipped: x.clipped, files: [...files].slice(0, DR_MAX_FILES), at: Date.now() };
    await drRunText(S.drPending);
  } catch (e) { R.step = 'pick'; R.err = (e && e.message) || 'That couldn’t be read.'; drPaint(); }
}
async function drRunText(p) {
  const R = S.dr; if (!R) return;
  R.text = p.text; R.name = p.name; R.parts = p.parts || []; R.clipped = !!p.clipped; R.table = !!p.table;
  if (R.kind === 'auto') { R.step = 'route'; R.err = ''; drPaint(); return; }
  if (R.kind === 'members' && p.table) { drMembersUse(p.text, p.name); return; }   // a spreadsheet goes straight to the import's own check
  R.step = 'busy'; R.status = 'Sorting it into the form…'; drPaint();
  try { drAfterSort(R, await drSort(R.kind, drFields(R), p.text, p.table)); }
  catch (e) { R.step = 'pick'; R.err = (e && e.message) || 'That couldn’t be sorted.'; }
  if (S.dr === R) drPaint();
}

const drShort = (v, n = 140) => { const s = Array.isArray(v) ? v.join(' · ') : str(v); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
function drShow(f, v) {
  if (f.type === 'date') return v ? fmtDate(v, { long: true, year: true }) : '';
  if (f.type === 'time') return v ? fmtTime(v) : '';
  if (f.type === 'number' && /^estBudget$|budget/i.test(f.name)) return v ? 'RM ' + v : '';
  if (f.type === 'list') return arr(v).map((x, i) => `${i + 1}. ${x}`).join('\n');
  return str(v);
}
function drPickHtml(R) {
  const pend = drPending();
  const camera = `<label class="btn btn-primary btn-sm dr-file">${ic('camera', 15)} Take a photo<input type="file" accept="image/*" capture="environment" data-change="dr-file" hidden></label>`;
  const file = `<label class="btn btn-ghost btn-sm dr-file">${ic('upload', 15)} Choose a file<input type="file" accept="${DR_ACCEPT}" multiple data-change="dr-file" hidden></label>`;
  return `${pend && R.kind !== 'auto' ? `<div class="dr-pend">${ic('file', 15)}<span>Read just now: <b>${esc(drShort(pend.name, 60))}</b></span><button type="button" class="btn btn-primary btn-sm" data-act="dr-use-pending">Use it</button><button type="button" class="link-btn small" data-act="dr-forget">Forget it</button></div>` : ''}
    <div class="row row-wrap dr-btns">${camera}${file}<button type="button" class="btn btn-ghost btn-sm" data-act="dr-paste">${ic('clipboard', 15)} Paste text</button></div>
    ${R.paste ? `<div class="dr-paste"><textarea class="input" rows="5" data-dr-paste maxlength="${DR_MAX_TEXT}" placeholder="Paste the text of an email, a message or a document"></textarea><div class="row" style="margin-top:6px"><button type="button" class="btn btn-primary btn-sm" data-act="dr-paste-go">Read the pasted text</button></div></div>` : ''}
    <p class="small muted dr-small">A photo (several pages: choose them together), a scan, a PDF, Word (.docx), Excel or CSV. Photos are read on this ${/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'phone' : 'device'}; only the text ${Backend.mode === 'firebase' ? 'goes to the AI to be sorted' : 'is used'}. You check everything before it is filled in.</p>
    ${R.err ? `<div class="form-error" role="alert">${esc(R.err)}</div>` : ''}`;
}
function drCheckHtml(R) {
  const fs = drFields(R), K = DR_KINDS[R.kind];
  const found = fs.filter(f => !drEmpty(f, R.values[f.name]));
  const srcLine = R.src === 'ai' ? `Sorted by the AI${R.model ? ' (' + esc(R.model.replace(/^openai\//, '')) + ')' : ''}: check each one.` : R.src === 'table' ? 'Matched by the column headings.' : '';
  const items = found.map(f => {
    const v = R.values[f.name], cur = drCurrent(R, f), on = !!R.pick[f.name];
    if (f.type === 'rows') {
      const rows = arr(v), ticks = arr(R.rows[f.name]);
      const editable = K.edit;
      return `<div class="dr-item dr-rows"><label class="check"><input type="checkbox" data-change="dr-tick" data-name="${esc(f.name)}" ${on ? 'checked' : ''}> <span><b>${esc(f.label)}</b> <span class="muted small">${rows.length} row${rows.length === 1 ? '' : 's'}</span></span></label>
        ${arr(cur).length && K.where !== 'modal' ? `<div class="dr-mode"><select class="input input-sm" data-change="dr-mode" data-name="${esc(f.name)}" aria-label="Replace or add"><option value="add" ${R.mode[f.name] === 'add' ? 'selected' : ''}>${f.name === 'body.rows' ? `Match the ${arr(cur).length} agenda items already there, add the rest` : `Add after the ${arr(cur).length} already there`}</option><option value="replace" ${R.mode[f.name] === 'replace' ? 'selected' : ''}>Replace the ${arr(cur).length} already there</option></select></div>` : ''}
        <div class="dr-rowlist">${rows.map((r, i) => `<div class="dr-row ${ticks[i] ? '' : 'off'}"><input type="checkbox" data-change="dr-rowtick" data-name="${esc(f.name)}" data-i="${i}" ${ticks[i] ? 'checked' : ''} aria-label="Use row ${i + 1}">
          ${editable ? `<div class="dr-cells">${f.cols.map(c => `<input class="input input-sm" data-dr-cell="${esc(f.name)}" data-i="${i}" data-col="${esc(c.name)}" value="${esc(str(r[c.name]))}" placeholder="${esc(c.label)}" aria-label="${esc(c.label)}, row ${i + 1}" ${c.type === 'date' ? 'type="date"' : c.type === 'email' ? 'type="email"' : ''}>`).join('')}${drRowWarn(R, f, r)}</div>`
            : `<div class="dr-cellro">${f.cols.filter(c => str(r[c.name]).trim()).map(c => `<span><i>${esc(c.label)}</i> ${esc(drShort(c.type === 'date' ? fmtDate(r[c.name]) : c.type === 'time' ? fmtTime(r[c.name]) : r[c.name], 220))}</span>`).join('')}</div>`}</div>`).join('')}</div></div>`;
    }
    const showCur = !drEmpty(f, cur) && drNorm(Array.isArray(cur) ? cur.join('|') : cur) !== drNorm(Array.isArray(v) ? v.join('|') : v);
    return `<label class="dr-item check"><input type="checkbox" data-change="dr-tick" data-name="${esc(f.name)}" ${on ? 'checked' : ''}><span><b>${esc(f.label)}</b><span class="dr-val">${esc(drShow(f, v))}</span>${showCur ? `<span class="dr-cur">Replaces: ${esc(drShort(drShow(f, cur), 120))}</span>` : ''}</span></label>`;
  }).join('');
  const missing = fs.filter(f => drEmpty(f, R.values[f.name]) && !['present', 'apologies', 'absent'].includes(f.name)).map(f => f.label);
  return `<div class="dr-head">${ic('file', 15)}<span><b>${esc(drShort(R.name, 70))}</b>${R.clipped ? ' · only the first part was read' : ''}</span><button type="button" class="link-btn small" data-act="dr-again">Read another</button></div>
    ${R.note ? `<div class="notice info dr-note">${ic('info', 16)}<div>${esc(R.note)}</div></div>` : srcLine ? `<p class="small muted" style="margin:0 0 8px">${srcLine}</p>` : ''}
    ${found.length ? `<div class="dr-list">${items}</div>` : `<div class="notice">${ic('alert', 16)}<div>Nothing for this form was found in it. ${R.src === 'rules' ? 'The labels the Hub knows (like “Venue:” or “Date:”) aren’t there; type it in, or try again when the AI is available.' : 'Check it is the right document.'}</div></div>`}
    ${found.length && missing.length ? `<p class="small muted" style="margin:8px 0 0">Not found: ${esc(missing.slice(0, 8).join(', '))}${missing.length > 8 ? '…' : ''}.</p>` : ''}
    <details class="dr-raw"><summary class="small">What was read</summary><pre>${esc(str(R.text).slice(0, 4000))}${str(R.text).length > 4000 ? '\n…' : ''}</pre></details>`;
}
function drRowWarn(R, f, r) {
  if (R.kind === 'crew-list') { const e = str(r.email).trim(); if (!e) return '<span class="dr-warn">No email: add it, or untick</span>'; if (!isEmail(e)) return '<span class="dr-warn">Check the email</span>'; }
  if (R.kind === 'tasks' && !str(r.name).trim()) return '<span class="dr-warn">No task name</span>';
  return '';
}
function drCount(R) {
  const fs = drFields(R); let n = 0;
  fs.forEach(f => { if (!R.pick[f.name]) return; n += f.type === 'rows' ? arr(R.rows[f.name]).filter(Boolean).length : 1; });
  return n;
}
function drFillLabel(R) {
  const n = drCount(R), K = DR_KINDS[R.kind], pl = (w, ws) => `${n} ${n === 1 ? w : ws}`;
  if (!n) return 'Nothing ticked';
  if (R.kind === 'crew-list') return `Add ${pl('person', 'people')}`;
  if (R.kind === 'tasks') return `Add ${pl('task', 'tasks')}`;
  if (R.kind === 'members') return `Check ${pl('member', 'members')}`;
  if (R.kind === 'itinerary') return `Put ${pl('slot', 'slots')} in the itinerary`;
  return `Fill in ${K.where === 'doc' ? pl('item', 'items') : pl('box', 'boxes')}`;
}
function drBusyHtml(R) { return `<div class="dr-busy"><span class="spinner" style="width:18px;height:18px;border-width:2px"></span><span data-dr-status>${esc(R.status || 'Reading…')}</span></div>`; }

// In a form: the panel at the top of the form. Elsewhere: its own window.
function drPanelInner(R) {
  if (R.step === 'busy') return drBusyHtml(R);
  if (R.step === 'check') return drCheckHtml(R) + `<div class="row row-wrap dr-foot"><button type="button" class="btn btn-primary btn-sm" data-act="dr-fill" ${drCount(R) ? '' : 'disabled'}>${ic('check', 14)} ${esc(drFillLabel(R))}</button><button type="button" class="btn btn-ghost btn-sm" data-act="dr-close">Close</button></div>`;
  if (R.step === 'route') return drRouteHtml(R);
  return drPickHtml(R);
}
function drBarHtml(R) {
  const open = R.step !== 'pick' || R.open;
  return `<div class="dr-bar ${open ? 'open' : ''}" data-dr-panel>
    <button type="button" class="dr-bar-head" data-act="dr-toggle" aria-expanded="${open}">${ic('camera', 16)}<span><b>Fill this from a document</b><span class="small muted"> · a photo of the paper, a PDF, Word or Excel</span></span>${ic('chevR', 14, `class="dr-chev"`)}</button>
    ${open ? `<div class="dr-body">${drPanelInner(R)}</div>` : ''}</div>`;
}
function drModalHtml(R) {
  const K = DR_KINDS[R.kind], title = R.kind === 'auto' ? 'Read a document' : `Read: ${K.label.replace(/^./, c => c.toLowerCase())}`;
  const foot = R.step === 'check'
    ? `<button class="btn btn-ghost" data-act="dr-again">Back</button><button class="btn btn-primary" data-act="dr-fill" ${drCount(R) ? '' : 'disabled'}>${ic('check', 15)} ${esc(drFillLabel(R))}</button>`
    : `<button class="btn btn-ghost" data-act="close-modal">Cancel</button>`;
  return `${modalHead(esc(title))}<div class="modal-body" data-dr-panel>${R.step === 'check' ? drCheckHtml(R) : R.step === 'busy' ? drBusyHtml(R) : R.step === 'route' ? drRouteHtml(R) : `<p style="color:var(--ink-2);margin:0 0 12px">${esc(drIntro(R))}</p>` + drPickHtml(R)}</div><div class="modal-foot">${foot}</div>`;
}
function drIntro(R) {
  return { 'crew-list': 'Read a list of the people helping (a sign-up sheet, a WhatsApp list, an Excel file). You check each person, with their email, before they are added.',
    itinerary: 'Read the run sheet (rundown) of the event. The slots go into the itinerary for you to check, then save.',
    tasks: 'Read a task list or job sheet. You check each task and who it is for before they are added to the Gantt chart.',
    members: 'Read a membership list from a photo, a scan, a PDF or Word file. You then see what happens to every row before anything is saved, as for any import.',
    auto: 'Read a paper or a file once, then choose what to fill with it: a form, a document, an event’s lists, a claim. Nothing is typed twice.',
    notice: 'Read an old or printed notice to fill this one.', minutes: 'Read minutes written on paper or in Word to fill these.', proposal: 'Read a proposal written on paper or in Word to fill this one.', report: 'Read a report written on paper or in Word to fill this one.' }[R.kind] || 'Read a document to fill this in.';
}
function drOpenModal(R) { modalCleanup = null; openModal(drModalHtml(R), { wide: true, noFocus: true, onClose: () => { if (S.dr === R) S.dr = null; } }); }
// Repaint whatever is showing the reader.
function drPaint() {
  const R = S.dr; if (!R) return;
  if (R.where === 'modal') { const box = $('#modal-root .modal'); if (box && $('#modal-root [data-dr-panel]')) { box.innerHTML = drModalHtml(R); } return; }
  const el = $('#modal-root [data-dr-panel]'); if (el) el.outerHTML = drBarHtml(R);
}
function drPaintStatus() { const el = $('[data-dr-status]'); if (el && S.dr) el.textContent = S.dr.status; }

/* ---------------- 7. putting it in ---------------- */
function drSetInput(el, v) {
  if (!el) return;
  if (el.tagName === 'SELECT') { const o = [...el.options].find(x => x.text === v || x.value === v); if (!o) return; el.value = o.value; }
  else el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
}
function drFillForm(R) {
  const form = drForm(); if (!form) return 0;
  let n = 0;
  drFields(R).forEach(f => {
    if (!R.pick[f.name]) return;
    const v = R.values[f.name], el = form.elements[f.name]; if (!el) return;
    if (f.name === 'directorName' && form.elements.director) {   // a past activity's director: someone on the committee now, or a name
      const m = committeeSorted().find(x => drSameName(x.name, v));
      drSetInput(form.elements.director, m ? m.id : '__name');
      if (!m) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }
      n++; return;
    }
    drSetInput(el, f.type === 'list' ? arr(v).join('\n') : f.type === 'choice' && f.name === 'meetingType' ? (drMtKey(v) || v) : str(v));
    n++;
  });
  return n;
}
function drFillDoc(R) {
  const d = docById(R.ctx.docId); if (!d || !S.doc || S.doc.id !== d.id) { toast('That document isn’t open any more.', true); return -1; }
  const D = S.doc.draft; let n = 0;
  drFields(R).forEach(f => {
    if (!R.pick[f.name]) return;
    const v = R.values[f.name];
    if (['present', 'apologies', 'absent'].includes(f.name)) {
      const st = { present: 'present', apologies: 'apology', absent: 'absent' }[f.name];
      arr(D.body.attendance).forEach((a, i) => { if (arr(v).some(nm => drSameName(nm, a.name))) { setPath(D, `body.attendance.${i}.status`, st); n++; } });
      S.doc.secs.add('body'); return;
    }
    if (f.type === 'rows') {
      const ticks = arr(R.rows[f.name]);
      let rows = arr(v).filter((_, i) => ticks[i]);
      if (f.name.startsWith('finance.')) rows = rows.map(r => ({ item: str(r.item), unit: r.unit === '' ? '' : num(r.unit), qty: r.qty === '' ? 1 : num(r.qty) || 1 }));
      if (f.name === 'body.rows' && R.mode[f.name] !== 'replace') {
        // minutes: an item already listed (from the notice) gets the details; new items are added at the end
        const cur = arr(getPath(D, 'body.rows')).map(x => ({ ...x }));
        rows.forEach(r => { const hit = cur.find(x => drNorm(x.agenda) && drNorm(x.agenda) === drNorm(r.agenda) && !str(x.details).trim()); if (hit) { hit.details = r.details; if (r.actionBy) hit.actionBy = r.actionBy; } else cur.push(r); });
        setPath(D, 'body.rows', cur);
      } else setPath(D, f.name, R.mode[f.name] === 'add' ? arr(getPath(D, f.name)).filter(r => typeof r !== 'object' || drRowFilled(f, r)).concat(rows) : rows);
      S.doc.secs.add(f.name.split('.')[0]); n += rows.length; return;
    }
    setPath(D, f.name, f.type === 'list' ? arr(v).slice() : str(v));
    S.doc.secs.add(f.name.split('.')[0]); n++;
  });
  if (n) { markDirty(); if (typeof refreshComputed === 'function') refreshComputed(); }
  return n;
}
async function drFill(btn) {
  const R = S.dr; if (!R || R.step !== 'check') return;
  const K = DR_KINDS[R.kind];
  if (K.where === 'form') {
    const n = drFillForm(R);
    R.step = 'pick'; R.open = false; R.values = null; drPaint();
    toast(n ? `Filled in ${n} box${n === 1 ? '' : 'es'}. Check them, then save.` : 'Nothing was filled in.');
    return;
  }
  if (K.where === 'doc') {
    const n = drFillDoc(R); if (n < 0) return;
    S.dr = null; modalCleanup = null; closeModal(); render();
    toast(n ? `Filled in ${n} item${n === 1 ? '' : 's'}. Check them, then press Save changes.` : 'Nothing was filled in.');
    return;
  }
  if (R.kind === 'itinerary') return drFillItinerary(R);
  if (R.kind === 'crew-list') return drFillCrew(R, btn);
  if (R.kind === 'tasks') return drFillTasks(R, btn);
  if (R.kind === 'members') { const rows = arr(R.values.people).filter((_, i) => arr(R.rows.people)[i]); return drMembersUse(drMembersTsv(rows), R.name); }
}
const drTicked = (R, name) => arr(R.values[name]).filter((_, i) => arr(R.rows[name])[i]);
function drFillItinerary(R) {
  const a = actById(R.ctx.actId), E = S.actEdit;
  if (!a || !E || E.id !== a.id || E.section !== 'itinerary') { toast('Open the itinerary tab of the event first.', true); return; }
  const rows = drTicked(R, 'detailed').map(r => ({ date: r.date || a.date || '', start: r.start, end: r.end, item: str(r.item).slice(0, 200), pic: str(r.pic).slice(0, 120), notes: str(r.notes).slice(0, 300) }));
  E.draft.detailed = arr(E.draft.detailed).filter(r => str(r.item).trim() || str(r.start)).concat(rows);
  if (!arr(E.draft.brief).length) E.draft.brief = rows.filter(r => r.start).slice(0, 12).map(r => ({ time: fmtTime(r.start), item: r.item }));
  actEditDirty(); S.dr = null; modalCleanup = null; closeModal(); render();
  toast(`${rows.length} slot${rows.length === 1 ? '' : 's'} added. Check them, then press Save changes.`);
}
async function drFillCrew(R, btn) {
  const a = actById(R.ctx.actId); if (!a) return toast('That activity no longer exists.', true);
  if (!isActPlanner(a) || a.stage === 'closed') return toast('Only the event’s planners add people.', true);
  const crew = arr(a.crew).slice(), have = new Set(crew.map(c => str(c.email).toLowerCase()));
  const add = [], skip = [];
  drTicked(R, 'crew').forEach(r => {
    const email = str(r.email).trim().toLowerCase(), name = str(r.name).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name || !isEmail(email)) { skip.push(name || email || 'a row'); return; }
    if (have.has(email)) { skip.push(name + ' (already on it)'); return; }
    have.add(email);
    const c = { name, email, job: str(r.job).trim().slice(0, 80) };
    if (typeof jbScopeFor === 'function') { const sc = jbScopeFor(c.job); if (sc) c.scope = sc; }
    add.push(c);
  });
  if (!add.length) return toast(skip.length ? `Nobody added: ${skip.slice(0, 3).join(', ')} need a valid email or are already on it.` : 'Nothing ticked.', true);
  const next = crew.concat(add);
  if (next.length > 48) return toast(`An event committee can have up to 48 people: there is room for ${48 - crew.length} more.`, true);
  await withBusy(btn, async () => {
    try {
      await actUpdate(a, { crew: next, crewEmails: [...new Set(next.map(x => x.email))] });
      S.dr = null; modalCleanup = null; closeModal();
      toast(`${add.length} ${add.length === 1 ? 'person' : 'people'} added${skip.length ? `; ${skip.length} left out (no valid email, or already on it)` : ''}`);
      if (typeof jbOfferTasks === 'function') jbOfferTasks(a, add);
    } catch (e) { toast(friendlyError(e), true); }
  });
}
// A name or email → someone the task can be given to (event committee, committee).
function drOwner(a, who) {
  const w = str(who).trim(); if (!w) return null;
  const email = drEmailIn(w);
  const people = arr(a.crew).map(c => ({ email: str(c.email).toLowerCase(), name: c.name })).concat(S.data.members.map(m => ({ email: str(m.email).toLowerCase(), name: m.name })));
  return people.find(p => email ? p.email === email : drSameName(p.name, w)) || null;
}
async function drFillTasks(R, btn) {
  const a = actById(R.ctx.actId); if (!a) return toast('That activity no longer exists.', true);
  if (!isActPlanner(a) || a.stage === 'closed') return toast('Only the event’s planners add tasks.', true);
  const base = actTasks(a).length, t = now(), col = `activities/${a.id}/tasks`;
  const rows = drTicked(R, 'tasks').filter(r => str(r.name).trim());
  if (!rows.length) return toast('Nothing ticked.', true);
  const evd = a.date || '';
  const ops = rows.map((r, i) => {
    let start = r.start || r.end || '', end = r.end || r.start || ''; if (start && end && end < start) end = start;
    const o = drOwner(a, r.who);
    const g = /publicity|poster|social media|promot/i.test(r.name) ? 'Publicity' : evd && start && start > evd ? 'After the event' : evd && start === evd ? 'Event day' : 'Preparation';
    return { op: 'set', col, id: Backend.newId(col), data: { name: str(r.name).trim().slice(0, 120), group: g, start, end, ownerEmail: o ? o.email : '', ownerName: o ? str(o.name).slice(0, 120) : '', done: false, doneAt: null, doneBy: null, doneByName: null, order: base + i, createdAt: t, updatedAt: t } };
  });
  const noOwner = rows.filter((r, i) => str(r.who).trim() && !ops[i].data.ownerEmail).length;
  await withBusy(btn, async () => {
    try { await Backend.batch(ops); S.dr = null; modalCleanup = null; closeModal(); toast(`${ops.length} task${ops.length === 1 ? '' : 's'} added${noOwner ? `. ${noOwner} had someone not on the event committee: give them an owner` : ''}`); }
    catch (e) { toast(friendlyError(e), true); }
  });
}
function drMembersTsv(rows) {
  return ['Name\tStudent ID\tEmail\tProgramme\tSection or instrument\tJoined'].concat(rows.map(r => [r.name, r.studentId, r.email, r.programme, r.section, r.joined].map(x => str(x).replace(/[\t\n]+/g, ' ').trim()).join('\t'))).join('\n');
}
// Into the club member import's own check page (v-clubmembers.js), so the rules for who is new stay in one place.
function drMembersUse(text, name) {
  if (typeof clmCanEdit !== 'function' || !clmCanEdit()) return toast('Only the Secretary or an Advisor can change the club member list.', true);
  S.dr = null; modalCleanup = null;
  if (!S.clmImp) S.clmImp = { url: '', paste: '', text: '', name: '', res: null, joined: '' };
  closeModal(); clmImportModal();
  clmImportUse(text, name || 'A document');
}

/* ---------------- 8. read anything: where does it go? ---------------- */
function drGuess(text, parts) {
  const t = str(text), s = {};
  const add = (k, n) => { s[k] = (s[k] || 0) + n; };
  if (/call letter|notice of (the )?meeting|you are (cordially )?invited to attend|dear (all )?(executive )?committee|panggilan mesyuarat/i.test(t)) add('notice', 4);
  if (/minutes of (the )?meeting|in attendance|absent with apolog|meeting adjourned|minit mesyuarat|action by/i.test(t)) add('minutes', 5);
  if (/activity proposal|proposal|kertas kerja|expected outcome|estimated no/i.test(t)) add('proposal', 4);
  if (/activity report|post[- ]?mortem|laporan|highlights|lessons learn|challenges? faced/i.test(t)) add('report', 4);
  if (/receipt|tax invoice|\binvoice\b|resit|\bcash\b|\bchange\b|sst|subtotal|grand total/i.test(t) && /\d+\.\d{2}/.test(t)) add('receipt', 4);
  if (/itinerary|rundown|run(ning)? (sheet|order)|aturcara|tentative/i.test(t) && drTimes(t).length >= 3) add('itinerary', 5);
  const emails = (t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).length, ids = (t.match(/\b[A-Z]{1,4}\d{5,9}\b/g) || []).length;
  if (ids >= 3 || /student id|matric/i.test(t)) add('members', ids >= 3 ? 4 : 2);
  if (emails >= 2 && /\b(job|role|duty|ajk|committee|crew|unit|bahagian)\b/i.test(t)) add('crew-list', 4);
  if (/\b(task|to-?do|deadline|due( date)?|by when)\b/i.test(t) && (t.match(/\n/g) || []).length > 3) add('tasks', 2);
  if (/\b(idea|propose|proposal)\b/i.test(t) && !s.minutes) add('idea', 1);
  if (/\bagenda\b/i.test(t) && !s.minutes) add('notice', 2);
  return Object.entries(s).sort((a, b) => b[1] - a[1]).map(([k]) => k);
}
const DR_ROUTE_LABEL = { notice: 'Notice of a meeting', minutes: 'Minutes of a meeting', proposal: 'An activity proposal', report: 'An activity report', receipt: 'A receipt or invoice', itinerary: 'An event’s run sheet', members: 'A list of club members', 'crew-list': 'A list of people helping with an event', tasks: 'A task list for an event', idea: 'An activity idea' };
function drMyDocs(type) { return S.data.documents.filter(d => (!type || d.type === type) && docCan(d, 'body')).sort((a, b) => num(b.updatedAt) - num(a.updatedAt)); }
function drMyEvents() { return S.data.activities.filter(a => isActPlanner(a) && ['approved', 'director', 'planning', 'held'].includes(a.stage)).sort((a, b) => actDate(a).localeCompare(actDate(b))); }
function drRouteHtml(R) {
  const g = drGuess(R.text, R.parts), first = g[0];
  const docs = drMyDocs(), evs = drMyEvents();
  const docOpt = (d) => `<option value="${esc(d.id)}">${esc(DOC_TYPES[d.type].short)}: ${esc(docTitleFrom(d.type, d.body || {}))} (${esc(docStatusLabel(d))})</option>`;
  const evOpt = (a) => `<option value="${esc(a.id)}">${esc(a.title)}${a.date ? ' · ' + esc(fmtDate(a.date)) : ''}</option>`;
  const b = (to, label, icon, o = {}) => `<button type="button" class="btn ${o.primary ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="dr-route" data-to="${to}" ${o.disabled ? 'disabled' : ''}>${ic(icon, 14)} ${label}</button>`;
  const can = { idea: true, meeting: canCallMeeting(null), recAct: isAdmin(), recMt: recCanMeetings(), newDoc: canPrepareDocs(), claim: typeof cxCanClaim === 'function' && cxCanClaim() && arr(drPending() && drPending().files).some(f => ['photo', 'pdf'].includes(drKindOf(f))), members: typeof clmCanEdit === 'function' && clmCanEdit() };
  const guessDoc = ['notice', 'minutes', 'proposal', 'report'].includes(first) ? first : '';
  const guessDocs = guessDoc ? drMyDocs(guessDoc) : [];
  const top = first ? `<div class="dr-guess">${ic('sparkle', 16)}<div style="min-width:0;flex:1"><b>Looks like: ${esc(DR_ROUTE_LABEL[first] || first)}</b>
      <div class="row row-wrap" style="gap:6px;margin-top:8px">${
        guessDoc ? (guessDocs.length ? `<button type="button" class="btn btn-primary btn-sm" data-act="dr-route" data-to="doc" data-id="${esc(guessDocs[0].id)}">${ic('file', 14)} Fill “${esc(drShort(docTitleFrom(guessDocs[0].type, guessDocs[0].body || {}), 40))}”</button>` : '') + (can.newDoc ? b('newdoc-' + guessDoc, `Start a new ${DOC_TYPES[guessDoc].short.toLowerCase()}`, 'plus', { primary: !guessDocs.length }) : '')
          // the same paper also fits a form: a notice → call the meeting; minutes → a past meeting; a proposal → an idea; a report → a past activity
          + (guessDoc === 'notice' && can.meeting ? b('meeting', 'Call the meeting with it', 'calendar', { primary: !guessDocs.length && !can.newDoc }) : '')
          + (guessDoc === 'minutes' && can.recMt ? b('rec-mt', 'Record it as a past meeting', 'archive') : '')
          + (guessDoc === 'proposal' ? b('idea', 'Propose it as an idea', 'bulb', { primary: !guessDocs.length && !can.newDoc }) : '')
          + (guessDoc === 'report' && can.recAct ? b('rec-act', 'Record it as a past activity', 'archive') : '')
          + (!guessDocs.length && !can.newDoc && !(guessDoc === 'notice' && can.meeting) && guessDoc !== 'proposal' ? `<span class="small muted">The Secretary prepares ${DOC_TYPES[guessDoc].short.toLowerCase()}s; choose below, or pass it on.</span>` : '')
        : first === 'receipt' ? (can.claim ? b('claim', 'Start a claim with it', 'wallet', { primary: true }) : '<span class="small muted">Claims read receipts themselves: open Claims → New claim.</span>')
        : first === 'members' ? (can.members ? b('members', 'Import the members', 'users', { primary: true }) : '<span class="small muted">The Secretary or an Advisor imports members.</span>')
        : first === 'idea' ? b('idea', 'Propose it as an idea', 'bulb', { primary: true })
        : ['itinerary', 'crew-list', 'tasks'].includes(first) && evs.length ? `<select class="input input-sm" data-dr-ev aria-label="Which event">${evs.map(evOpt).join('')}</select><button type="button" class="btn btn-primary btn-sm" data-act="dr-route" data-to="ev-${first}">${ic('chevR', 14)} Go</button>`
        : '<span class="small muted">Choose below.</span>'}</div></div></div>` : '';
  return `<div class="dr-head">${ic('file', 15)}<span><b>${esc(drShort(R.name, 70))}</b>${R.clipped ? ' · only the first part was read' : ''}</span><button type="button" class="link-btn small" data-act="dr-again">Read another</button></div>
    ${top}
    <div class="dr-route"><div class="label">Fill a form</div><div class="row row-wrap" style="gap:6px">${b('idea', 'Propose an idea', 'bulb')}${can.meeting ? b('meeting', 'Call a meeting', 'calendar') : ''}${can.recAct ? b('rec-act', 'Past activity', 'archive') : ''}${can.recMt ? b('rec-mt', 'Past meeting', 'archive') : ''}</div></div>
    ${docs.length || can.newDoc ? `<div class="dr-route"><div class="label">Fill a document</div><div class="row row-wrap" style="gap:6px">${docs.length ? `<select class="input input-sm" data-dr-doc aria-label="Which document">${docs.slice(0, 40).map(docOpt).join('')}</select><button type="button" class="btn btn-ghost btn-sm" data-act="dr-route" data-to="doc">${ic('chevR', 14)} Fill it</button>` : ''}${can.newDoc ? `<select class="input input-sm" data-dr-newtype aria-label="New document type">${Object.entries(DOC_TYPES).map(([k, t]) => `<option value="${k}" ${k === guessDoc ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select><button type="button" class="btn btn-ghost btn-sm" data-act="dr-route" data-to="newdoc">${ic('plus', 14)} Start new</button>` : ''}</div></div>` : ''}
    ${evs.length ? `<div class="dr-route"><div class="label">For an event you plan</div><div class="row row-wrap" style="gap:6px"><select class="input input-sm" data-dr-ev2 aria-label="Which event">${evs.map(evOpt).join('')}</select>${b('ev2-crew-list', 'Event committee list', 'users')}${b('ev2-itinerary', 'Itinerary', 'clock')}${b('ev2-tasks', 'Gantt tasks', 'gantt')}</div></div>` : ''}
    ${can.claim || can.members ? `<div class="dr-route"><div class="label">Other</div><div class="row row-wrap" style="gap:6px">${can.claim ? b('claim', 'A receipt: start a claim', 'wallet') : ''}${can.members ? b('members', 'Club member list', 'users') : ''}</div></div>` : ''}
    <details class="dr-raw"><summary class="small">What was read</summary><pre>${esc(str(R.text).slice(0, 4000))}</pre></details>`;
}
// After a route opens its form or page, the reader starts on the document already read.
async function drRoute(d) {
  const R = S.dr, p = drPending(); if (!R || !p) return;
  const to = d.to;
  const sel = (q) => { const el = $('#modal-root ' + q); return el ? el.value : ''; };
  const formThen = async (open) => { S.dr = null; modalCleanup = null; closeModal(); open(); await drAutoInForm(); };
  if (to === 'idea') return formThen(() => openIdeaForm(null));
  if (to === 'meeting') return formThen(() => openMeetingForm(null, {}));
  if (to === 'rec-act') return formThen(() => recActForm(null));
  if (to === 'rec-mt') return formThen(() => recMtForm(null));
  if (to === 'doc') { const id = d.id || sel('[data-dr-doc]'); if (!id) return; S.dr = null; modalCleanup = null; closeModal(); if (!(await leaveDocOk())) return; openDocEditor(id); return drOpenFor(docById(id).type, { docId: id }, true); }
  if (to.startsWith('newdoc')) { const type = to.split('-')[1] || sel('[data-dr-newtype]') || 'notice'; S.dr = null; modalCleanup = null; closeModal(); S.drAfterNew = type; openNewDocModal(type); return; }
  if (to === 'claim') { S.dr = null; modalCleanup = null; closeModal(); cxForm(null); setTimeout(() => drAttachReceipts(p.files), 60); return; }
  if (to === 'members') { if (p.table) return drMembersUse(p.text, p.name); S.dr = null; modalCleanup = null; closeModal(); return drOpenFor('members', {}, true); }
  if (to.startsWith('ev-') || to.startsWith('ev2-')) {
    const kind = to.replace(/^ev2?-/, ''), id = sel(to.startsWith('ev2-') ? '[data-dr-ev2]' : '[data-dr-ev]'); if (!id) return;
    S.dr = null; modalCleanup = null; closeModal();
    if (!(await leaveDocOk())) return;
    openActivity(id, kind === 'crew-list' ? 'crew' : kind === 'itinerary' ? 'itinerary' : 'plan');
    return drOpenFor(kind, { actId: id }, true);
  }
}
function drAttachReceipts(files) {
  const inp = $('#cx-files'), list = arr(files).filter(f => ['photo', 'pdf'].includes(drKindOf(f)));
  if (!inp || !list.length || typeof DataTransfer === 'undefined') return;
  try { const dt = new DataTransfer(); list.forEach(f => dt.items.add(f)); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
}
// Open the reader for a kind in its own window (and, with auto, start on the document read just now).
async function drOpenFor(kind, ctx, auto) {
  if (!drCan()) return;
  const R = drStart(kind, 'modal', ctx); drOpenModal(R);
  if (auto && drPending()) await drRunText(drPending());
}
// In a form that was just opened: the panel starts on the document read just now.
async function drAutoInForm() {
  const form = drForm(); if (!form || !S.dr || !drPending()) return;
  S.dr.open = true; await drRunText(drPending());
}

/* ---------------- 9. where the reader shows ---------------- */
const DR_FORM_KINDS = { idea: 'idea', meeting: 'meeting', 'rec-act': 'rec-act', 'rec-mt': 'rec-mt' };
HOOKS.modalOpen.push((root) => {
  if (S.dr && S.dr.where === 'form') S.dr = null;   // a new window: the old form's reader is gone
  if (!drCan()) return;
  const form = root.querySelector('form[data-form]');
  if (form && DR_FORM_KINDS[form.dataset.form]) {
    const body = form.querySelector('.modal-body'); if (!body) return;
    const init = {}; [...form.elements].forEach(el => { if (el.name && !(el.name in init)) init[el.name] = el.tagName === 'SELECT' ? (el.selectedIndex >= 0 ? el.options[el.selectedIndex].text : '') : el.tagName === 'TEXTAREA' && el.name === 'agenda' ? str(el.value).split('\n').filter(x => x.trim()) : str(el.value); });
    const R = drStart(DR_FORM_KINDS[form.dataset.form], 'form', { formKey: form.dataset.form, init, isNew: !form.dataset.id });
    R.open = !!drPending();
    body.insertAdjacentHTML('afterbegin', drBarHtml(R));
    return;
  }
  // The club member import: a fourth way in.
  const paste = root.querySelector('#clm-imp-paste');
  if (paste && typeof clmCanEdit === 'function' && clmCanEdit()) {
    const opt = paste.closest('.imp-opt'); if (!opt || root.querySelector('[data-dr-clm]')) return;
    [...opt.parentNode.querySelectorAll('.imp-opt')].pop().insertAdjacentHTML('afterend', `<div class="imp-opt" data-dr-clm><div class="label">4. Or read a photo, a scan, a PDF, Word or Excel file</div><div class="row row-wrap"><button type="button" class="btn btn-ghost" data-act="dr-open" data-kind="members">${ic('camera', 15)} Read a document</button></div><span class="help">The names, student IDs and emails in it are put in a table for you to check, then shown here as for any import.</span></div>`);
  }
});
// The document page: next to Save.
function drDocBtn(d) { return drCan() && (docCan(d, 'body') || docCan(d, 'finance') || docCan(d, 'media')) ? `<button class="btn btn-ghost" data-act="dr-open" data-kind="${esc(d.type)}" data-doc="${esc(d.id)}">${ic('camera', 16)} Read a document</button>` : ''; }
// A document just started from "Read a document": offer to fill it from what was read.
HOOKS.banners.push(() => {
  if (S.view !== 'doc' || !drCan() || !drPending() || !S.drAfterNew) return '';
  const d = docById(S.docId); if (!d || d.type !== S.drAfterNew || !docCan(d, 'body') || d.createdBy !== S.me.uid || now() - num(d.createdAt) > 30 * 60 * 1000) return '';
  return `<div class="notice info dr-banner" style="margin-bottom:14px">${ic('camera', 17)}<div style="flex:1">Fill this ${esc(DOC_TYPES[d.type].short.toLowerCase())} from <b>${esc(drShort(drPending().name, 50))}</b>, the document you read?<div class="row row-wrap" style="gap:6px;margin-top:8px"><button class="btn btn-primary btn-sm" data-act="dr-open" data-kind="${esc(d.type)}" data-doc="${esc(d.id)}" data-auto="1">Fill it in</button><button class="btn btn-ghost btn-sm" data-act="dr-banner-no">No thanks</button></div></div></div>`;
});
// Event committee, itinerary and Gantt chart tabs.
HOOKS.actCards.push((a, tab) => {
  if (!drCan() || isCrew() || a.stage === 'closed') return '';
  const row = (kind, text, label) => `<div class="dr-tabline">${ic('camera', 15)}<span class="small">${text}</span><button class="btn btn-ghost btn-sm" data-act="dr-open" data-kind="${kind}" data-act-id="${esc(a.id)}">${label}</button></div>`;
  if (tab === 'crew' && isActPlanner(a)) return row('crew-list', 'Have the list of helpers on paper, in WhatsApp or Excel?', 'Read a list');
  if (tab === 'itinerary' && actCanItinerary(a)) return row('itinerary', 'Have the run sheet on paper or in a file?', 'Read the run sheet');
  if (tab === 'plan' && isActPlanner(a)) return row('tasks', 'Have a task list or job sheet already?', 'Read a task list');
  return '';
});
// The menu: "Read a document" from any page.
const drTopBtn = () => (drCan() ? `<button class="btn btn-icon btn-sm dr-top" style="background:transparent;color:inherit" data-act="dr-any" aria-label="Read a document" title="Read a document">${ic('camera', 19)}</button>` : '');
const drSideBtn = () => (drCan() ? `<button class="nav-item" data-act="dr-any">${ic('camera', 18)}<span>Read a document</span></button>` : '');

/* ---------------- 10. actions ---------------- */
Object.assign(ACTS, {
  'dr-any': () => {
    if (!drCan()) return;
    if (S.navOpen) { S.navOpen = false; render(); }
    const R = drStart('auto', 'modal', {}), p = drPending();
    if (p) { R.text = p.text; R.name = p.name; R.parts = p.parts; R.clipped = !!p.clipped; R.step = 'route'; }
    drOpenModal(R);
  },
  'dr-open': (d) => {
    if (!drCan()) return toast('Only the committee and the Advisors use the reader.', true);
    const kind = d.kind; if (!DR_KINDS[kind]) return;
    if (DR_KINDS[kind].where === 'doc') { const doc = docById(d.doc); if (!doc) return; if (d.auto) S.drAfterNew = null; return drOpenFor(kind, { docId: doc.id }, !!d.auto); }
    if (kind === 'members') { S.clmImp = null; modalCleanup = null; return drOpenFor('members', {}, false); }
    return drOpenFor(kind, { actId: d.actId }, false);
  },
  'dr-toggle': () => { const R = S.dr; if (!R || R.where !== 'form') return; if (R.step === 'pick') { R.open = !R.open; drPaint(); } },
  'dr-paste': () => { const R = S.dr; if (!R) return; R.paste = !R.paste; drPaint(); const t = $('#modal-root [data-dr-paste]'); if (t) t.focus(); },
  'dr-paste-go': async () => {
    const R = S.dr; if (!R) return; const t = $('#modal-root [data-dr-paste]'); const text = str(t && t.value).trim();
    if (text.replace(/\s/g, '').length < 10) { R.err = 'Paste the text first.'; drPaint(); return; }
    S.drPending = { text: text.slice(0, DR_MAX_TEXT), name: 'Pasted text', parts: [{ name: 'Pasted text', how: 'text' }], table: /\t/.test(text) && text.split('\n').filter(l => l.includes('\t')).length >= 2, clipped: text.length > DR_MAX_TEXT, files: [], at: Date.now() };
    R.paste = false; await drRunText(S.drPending);
  },
  'dr-use-pending': async () => { if (S.dr && drPending()) await drRunText(drPending()); },
  'dr-forget': () => { S.drPending = null; drPaint(); },
  'dr-again': () => { const R = S.dr; if (!R) return; R.step = 'pick'; R.values = null; R.err = ''; R.open = true; drPaint(); },
  'dr-close': () => { const R = S.dr; if (!R) return; R.step = 'pick'; R.values = null; R.open = false; drPaint(); },
  'dr-fill': (d, el) => drFill(el),
  'dr-route': (d) => drRoute(d),
  'dr-banner-no': () => { S.drAfterNew = null; render(); },
});
Object.assign(CHANGES, {
  'dr-file': (el) => { const files = [...(el.files || [])]; el.value = ''; if (files.length) drRunFiles(files); },
  'dr-tick': (el) => { const R = S.dr; if (!R || !R.pick) return; R.pick[el.dataset.name] = el.checked; drPaintFoot(); },
  'dr-rowtick': (el) => { const R = S.dr; if (!R || !R.rows) return; const a = R.rows[el.dataset.name]; if (!a) return; a[Number(el.dataset.i)] = el.checked; if (el.checked) { R.pick[el.dataset.name] = true; const box = el.closest('.dr-rows') && el.closest('.dr-rows').querySelector('[data-change="dr-tick"]'); if (box) box.checked = true; } const row = el.closest('.dr-row'); if (row) row.classList.toggle('off', !el.checked); drPaintFoot(); },
  'dr-mode': (el) => { const R = S.dr; if (R && R.mode) R.mode[el.dataset.name] = el.value === 'replace' ? 'replace' : 'add'; },
});
// Edited cells (crew list, tasks) are kept as they are typed.
document.addEventListener('input', (e) => {
  const el = e.target.closest && e.target.closest('[data-dr-cell]'); if (!el || !S.dr || !S.dr.values) return;
  const rows = S.dr.values[el.dataset.drCell]; const r = rows && rows[Number(el.dataset.i)]; if (!r) return;
  r[el.dataset.col] = el.value;
  const warn = el.parentNode.querySelector('.dr-warn'); const f = drFields(S.dr).find(x => x.name === el.dataset.drCell);
  if (f) { const html = drRowWarn(S.dr, f, r); if (warn) warn.outerHTML = html || '<span hidden class="dr-warn"></span>'; else if (html) el.parentNode.insertAdjacentHTML('beforeend', html); }
});
function drPaintFoot() {
  const R = S.dr; if (!R) return;
  document.querySelectorAll('#modal-root [data-act="dr-fill"]').forEach(b => { b.disabled = !drCount(R); b.innerHTML = `${ic('check', b.closest('.modal-foot') ? 15 : 14)} ${esc(drFillLabel(R))}`; });
}
