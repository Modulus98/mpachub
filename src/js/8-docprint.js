/* =====================================================================
   PRINT / PDF LAYOUTS — mirror the Student Affairs templates page by page
   ===================================================================== */
const P = (v) => esc(str(v));                       // escaped text
const PM = (v) => esc(str(v)).replace(/\n/g, '<br>'); // escaped multi-line
const longDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(str(s)) ? (() => { const d = parseDate(s); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; })() : str(s);
const stampDate = (ms) => ms ? (() => { const d = new Date(ms); return `${d.getDate()} ${MON3[d.getMonth()]} ${d.getFullYear()}`; })() : '';

function printShell(title, sheets, o = {}) {
  const footer = o.rev ? `@page { @bottom-left { content: "Rev: 01\\A Effective Date: Jan 2024"; white-space: pre; font: italic 8pt Arial, Helvetica, sans-serif; color: #000; } }` : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Arimo:ital,wght@0,400;0,700;1,400;1,700&display=block"><style>
@page { size: A4; margin: 18mm 20mm 20mm; }
${footer}
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.tb { position: sticky; top: 0; z-index: 5; display: flex; gap: 12px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 10px 14px; margin: -18px 0 18px; background: #17151F; color: #ECE9F4; font: 14px Arial, sans-serif; }
.tb button { font: 600 14px Arial, sans-serif; padding: 9px 16px; border-radius: 8px; border: 0; background: #5B3FD9; color: #fff; cursor: pointer; }
body { margin: 0; padding: 18px 0; background: #e6e6ea; font-family: Arimo, Arial, 'Liberation Sans', Helvetica, sans-serif; font-size: 10.5pt; line-height: 1.38; color: #000; }
.sheet { position: relative; width: 210mm; min-height: 297mm; margin: 0 auto 18px; padding: 18mm 20mm 24mm; background: #fff; box-shadow: 0 2px 14px rgba(0,0,0,.18); }
.foot { position: absolute; left: 20mm; bottom: 10mm; font-size: 8pt; font-style: italic; line-height: 1.3; }
.wm { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; font-size: 110pt; font-weight: 700; color: rgba(190,40,40,.08); transform: rotate(-30deg); letter-spacing: 8px; }
p { margin: 0 0 9pt; }
h1.t { font-size: 11.5pt; font-weight: 700; text-decoration: underline; margin: 6mm 0 9mm; }
h2.part { font-size: 10.5pt; font-weight: 700; margin: 0 0 2pt; }
table.f { width: 100%; border-collapse: collapse; margin-bottom: 7mm; }
table.f td, table.f th { border: 1px solid #000; padding: 4.5pt 6pt; vertical-align: top; text-align: left; font-weight: normal; }
table.f th.b, table.f td.b, .b { font-weight: 700; }
table.f .c { text-align: center; } table.f .r { text-align: right; }
table.f .i { font-style: italic; }
table.f .sm { font-size: 9pt; }
table.f .big { font-size: 11.5pt; font-weight: 700; }
td.tall { height: 42mm; } td.mid { height: 30mm; }
td.esg { height: 15mm; } td.sdg { height: 14mm; vertical-align: top; } td.sdg .sm { font-size: 8.5pt; }
.sdg-in { white-space: normal; margin-top: 8pt; } .sdg-page { font-size: 10.5pt; } .sdg-page .sdg-h { display: none; } .sdg-page .sdg-l { margin: 0 0 6pt; } .sdg-h { font-weight: 700; margin-bottom: 2pt; } .sdg-l { margin: 0 0 2pt; } td.box { height: 50mm; } td.h26 { height: 25mm; } td.h30 { height: 30mm; } td.h20 { height: 20mm; }
td.row { height: 9mm; }
.pre { white-space: pre-wrap; }
.circ { display: inline-block; min-width: 20pt; padding: 1pt 5pt; border: 1.4pt solid #000; border-radius: 50%; font-weight: 700; }
.muted { color: #777; }
/* notice */
.addr { text-align: right; margin-top: 10mm; line-height: 1.45; }
.np { display: grid; grid-template-columns: 15mm 1fr; margin: 0 0 9pt; }
.kv { margin: 0 0 12mm 15mm; border-collapse: collapse; }
.kv td { padding: 1pt 4pt 1pt 0; vertical-align: top; }
ol.ag { margin: 2pt 0 0; padding-left: 18pt; }
.sig { margin-top: 14mm; }
.sig .line { width: 40mm; border-bottom: 1px solid #000; margin-bottom: 3pt; height: 14mm; }
/* minutes */
.mh { text-align: center; font-weight: 700; margin: 4mm 0 2pt; }
.ms { text-align: center; margin: 0 0 8mm; }
.ml p { margin: 0 0 4pt; }
ol.al { margin: 0 0 6pt; padding-left: 26pt; line-height: 1.3; }
.signs { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; margin-top: 8mm; }
.mcap { font-weight: 700; margin: 6mm 0 2pt; break-after: avoid; }
table.mt { margin-top: 0; } table.mt tr { break-inside: avoid; }
.mp { display: grid; grid-template-columns: 5mm 1fr; }   /* one point of Details: a dash, then the text (wraps under the text) */
.mp + .mp { margin-top: 1.5pt; } .mp-lead + .mp { margin-top: 1.5pt; }
.signs .line { width: 32mm; border-bottom: 1px solid #000; height: 15mm; margin-bottom: 4pt; }
/* e-signatures (q3-esign.js): on the line, or in a Signature cell */
.line { position: relative; }
.line .esig { position: absolute; left: 0; bottom: .5mm; max-width: 100%; max-height: calc(100% - .5mm); }   /* stays inside the signing space, under its label */
.esig-t { display: block; max-height: 13mm; max-width: 55mm; margin: .5mm 0; }
${o.landscape ? '@page { size: A4 landscape; margin: 12mm 14mm; } .sheet { width: 297mm; min-height: 210mm; padding: 12mm 14mm 16mm; }' : ''}
${o.css || ''}
/* fit to one page (6.1, boxes fixed since 6.6): the text inside each fixed box gets smaller until it fits its box;
   only if a page still runs over does the rest of the content column get smaller too */
.boxfit { white-space: inherit; }
.sheet.fit table.f tr > td:nth-child(2):last-child:not(.boxed), .sheet.fit table.f tr > td:nth-child(2):last-child:not(.boxed) * { font-size: var(--fit); line-height: 1.32; }   /* the content column of label | content rows */
@media screen and (max-width: 860px) { .sheet { zoom: .78; } }
@media screen and (max-width: 640px) { .sheet { zoom: .5; } }
@media print {
  .tb { display: none; }
  body { background: none; padding: 0; }
  .sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; break-after: page; }
  .sheet:last-child { break-after: auto; }
  .foot { display: none; }
  tr, .np, .signs { break-inside: avoid; }
}
</style></head><body>${sheets.map(s => `<div class="sheet">${o.watermark ? '<div class="wm">DRAFT</div>' : ''}${s}${o.rev ? '<div class="foot">Rev: 01<br>Effective Date: Jan 2024</div>' : ''}</div>`).join('')}<script>/* Fit each page (since 6.1; fixed boxes, flexible text since 6.6): text too long for its box gets smaller to fit the box. Runs before the page is printed or turned into a PDF. */
(function () {
  // The boxes keep the form's sizes (Purpose, Expected Outcome, Additional Comments…): they never shrink. The text in a
  // box that is too long for it gets smaller until it fits that box, but not below a floor (8 pt at first); past the
  // floor the box grows with its text, as a table does. If the page then runs over, the floor comes down (to 6 pt).
  var BOX_MM = { tall: 42, mid: 30, box: 38, h30: 30, h26: 26, h20: 20 };
  function boxCells(sheet, pxPerMm) {
    var out = [], rows = sheet.querySelectorAll('table.f tr');
    for (var r = 0; r < rows.length; r++) {
      var cells = rows[r].children; if (cells.length !== 2) continue;
      var label = cells[0], cell = cells[1], mm = 0;
      for (var k in BOX_MM) if (label.classList.contains(k)) mm = BOX_MM[k];
      if (!mm || !cell.firstChild) continue;
      var cs = getComputedStyle(cell), room = mm * pxPerMm - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 1;
      var wrap = cell.querySelector(':scope > .boxfit');
      if (!wrap) { wrap = document.createElement('div'); wrap.className = 'boxfit'; while (cell.firstChild) wrap.appendChild(cell.firstChild); cell.appendChild(wrap); cell.classList.add('boxed'); }
      out.push({ cell: cell, wrap: wrap, room: room });
    }
    return out;
  }
  function fitBoxes(boxes, floorQ) {   // sizes in quarter points: 42 = 10.5 pt
    boxes.forEach(function (b) {
      var w = b.wrap, fits = function () { return w.getBoundingClientRect().height <= b.room; };
      w.style.fontSize = ''; w.style.lineHeight = '';
      if (fits()) { b.cell.removeAttribute('data-fit'); return; }
      w.style.lineHeight = '1.3';
      var lo = floorQ, hi = 42;
      w.style.fontSize = (lo / 4) + 'pt';
      if (fits()) { while (hi - lo > 1) { var mid = (lo + hi) >> 1; w.style.fontSize = (mid / 4) + 'pt'; if (fits()) lo = mid; else hi = mid; } }
      w.style.fontSize = (lo / 4) + 'pt';
      b.cell.setAttribute('data-fit', (lo / 4) + 'pt');
    });
  }
  function fit(sheet) {
    if (sheet.closest && sheet.closest('.nofit')) return;
    // The page as the Hub's PDF maker sees it (q-docshare.js): the whole sheet, its margins included, must stay within one
    // A4 sheet (297 mm; 210 mm landscape), or the PDF gets a second page. Printing has a little more room, so it fits too.
    var probe = document.createElement('div'); probe.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:' + (sheet.classList.contains('land') ? '210mm' : '297mm') + ';visibility:hidden;pointer-events:none';
    sheet.appendChild(probe);
    var limit = probe.getBoundingClientRect().height + 0.5, pxPerMm = probe.getBoundingClientRect().height / (sheet.classList.contains('land') ? 210 : 297);
    // Where the content ends, plus the sheet's bottom margin, must be within the page; the last table's own spacing below it
    // doesn't count (the PDF maker cuts it off too, q-docshare.js dsCuts).
    var padB = Math.min(parseFloat(getComputedStyle(sheet).paddingBottom) || 0, (sheet.classList.contains('land') ? 16 : 20) * pxPerMm);   // the printed bottom margin, as the PDF maker cuts
    var over = function () {
      var top = sheet.getBoundingClientRect().top, end = 0, kids = sheet.children;
      for (var k = 0; k < kids.length; k++) { var c = kids[k]; if (c === probe || getComputedStyle(c).position === 'absolute') continue; end = Math.max(end, c.getBoundingClientRect().bottom - top); }
      return end + padB > limit;
    };
    var boxes = boxCells(sheet, pxPerMm), floors = [32, 30, 28, 26, 24], f = 0;   // 8 pt, then 7.5 … 6 pt while the page runs over
    fitBoxes(boxes, floors[0]);
    while (over() && ++f < floors.length) fitBoxes(boxes, floors[f]);
    // A page that still runs over (long text outside the boxes too): the rest of the content column gets smaller, down to
    // 7 pt. The boxes keep their sizes.
    var steps = [10, 9.5, 9, 8.5, 8, 7.5, 7], i = 0;
    if (over()) { sheet.style.setProperty('--fit', '10.5pt'); sheet.classList.add('fit'); }
    while (over() && i < steps.length) { sheet.style.setProperty('--fit', steps[i] + 'pt'); i++; }
    probe.remove();
    // Only if all that fails: the SDGs move to a page of their own right after this one, and the page fits again.
    var sdg = over() && sheet.querySelector('.sdg-in[data-sdg-move]');
    if (sdg) {
      var page = document.createElement('div'); page.className = 'sheet';
      var wm = sheet.querySelector('.wm'), ft = sheet.querySelector('.foot');
      if (wm) page.appendChild(wm.cloneNode(true));
      var h = document.createElement('h2'); h.className = 'part'; h.textContent = sdg.getAttribute('data-sdg-move'); page.appendChild(h);
      var box = document.createElement('div'); box.className = 'sdg-page'; while (sdg.firstChild) box.appendChild(sdg.firstChild); page.appendChild(box);
      if (ft) page.appendChild(ft.cloneNode(true));
      sdg.removeAttribute('data-sdg-move');
      sdg.innerHTML = '<div class="sdg-l"><b>' + sdg.getAttribute('data-goals').replace(/[<&]/g, '') + ':</b> see the next page.</div>';
      sheet.parentNode.insertBefore(page, sheet.nextSibling);
      sheet.classList.remove('fit'); sheet.style.removeProperty('--fit');
      var bw = sheet.querySelectorAll('.boxfit'); for (var q = 0; q < bw.length; q++) { var w = bw[q], c = w.parentNode; while (w.firstChild) c.insertBefore(w.firstChild, w); w.remove(); c.classList.remove('boxed'); c.removeAttribute('data-fit'); }
      fit(sheet);
    }
  }
  var go = function () { var l = [].slice.call(document.querySelectorAll('.sheet')); for (var k = 0; k < l.length; k++) fit(l[k]); };
  var fonts = document.fonts && document.fonts.load ? Promise.all(['400 10pt Arimo', '700 10pt Arimo', 'italic 400 10pt Arimo'].map(function (f) { return document.fonts.load(f).catch(function () {}); })) : Promise.resolve();
  window.__fit = Promise.race([fonts, new Promise(function (r) { setTimeout(r, 3000); })]).then(function () { go(); });
})();
<\/script></body></html>`;
}

// Offline module: names and dates for the sign-off boxes are typed in (body.signoff),
// and the DRAFT watermark goes away when the document is marked final.
function offlineSign(d, which) {
  const s = ((d.body || {}).signoff || {})[which] || {};
  return { name: str(s.name).trim(), date: /^\d{4}-\d{2}-\d{2}$/.test(str(s.date)) ? longDate(s.date) : '', remarks: str(s.remarks) };
}
const offlineWatermark = (d) => d.status !== 'final';

function blankRows(rows, min, cols) {
  const out = rows.slice();
  while (out.length < min) out.push(null);
  return out.map((r, i) => `<tr>${cols(r, i)}</tr>`).join('');
}

/* ---------------- Notice of meeting (call letter) ---------------- */
function printNotice(d) {
  const b = d.body || {};
  const day = /^\d{4}-\d{2}-\d{2}$/.test(str(b.date)) ? DOW_LONG[parseDate(b.date).getDay()] : '';
  const sg = docSigner(d), sign = OFFLINE_MODE ? (offlineSign(d, 'prepared').name || '_______________') : (sg.name || '(Name)');
  return printShell(docTitleFrom('notice', b), [`
    <div class="addr">${P(CLUB_FULL)}<br>${CLUB_ADDRESS.map(P).join('<br>')}</div>
    <p style="margin-top:20mm">Dear ${P(b.recipient) || '….'},</p>
    <p class="b" style="margin:8pt 0 10pt">CALL LETTER FOR <i>${P(str(b.meetingName).toUpperCase())}</i></p>
    <p style="margin-bottom:2pt">You are invited to attend the meeting. The details as below:</p>
    <table class="kv">
      <tr><td>Date</td><td>:</td><td>${P(longDate(b.date))}</td></tr>
      <tr><td>Day</td><td>:</td><td>${P(day)}</td></tr>
      <tr><td>Time</td><td>:</td><td>${P(timeRange(b.time, b.endTime))}</td></tr>
      <tr><td>Venue</td><td>:</td><td>${P(b.venue)}</td></tr>
    </table>
    <div class="np"><span>2.</span><div>Meeting agenda:<ol class="ag">${arr(b.agenda).filter(a => str(a).trim()).map(a => `<li>${P(a)}</li>`).join('')}</ol></div></div>
    <div class="np" style="margin-top:12mm"><span>3.</span><div>Looking forward to your presence, support and participation.</div></div>
    <p style="margin-top:10mm">Thank you.</p>
    <p style="margin-top:8mm">Best regards,</p>
    <div class="sig"><div class="line">${sgi(d, 'prepared')}</div>${P(sign)}<br>(${P(OFFLINE_MODE ? 'Secretary' : sg.role)} of ${P(CLUB_FULL)})</div>
  `], { watermark: OFFLINE_MODE ? offlineWatermark(d) : d.status === 'draft' });
}

/* ---------------- Minutes of meeting ---------------- */
// The minutes' agenda table (the club's format): No | Agenda | Details | Action by, under a "Meeting Agenda" heading.
// Details: each line is one point with a dash; a dash, bullet or number typed at the start isn't doubled (a number
// stays the marker), and a line ending in ":" leads in without a dash. An empty Action by prints "-".
function minPoints(text) {
  return str(text).split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    if (/:$/.test(l) && !/^[-–—•*·]/.test(l) && l.length <= 120) return `<div class="mp-lead">${P(l)}</div>`;
    const num = /^(\d{1,2}[.)]|\(?[a-z]\))\s+(\S.*)$/i.exec(l);
    if (num) return `<div class="mp"><span>${P(num[1])}</span><span>${P(num[2])}</span></div>`;
    return `<div class="mp"><span>-</span><span>${P(l.replace(/^[-–—•*·]+\s*/, '') || l)}</span></div>`;
  }).join('');
}
function minutesTable(rows, o = {}) {
  return `${o.noCap ? '' : '<p class="mcap">Meeting Agenda</p>'}
    <table class="f mt">
      <tr><th style="width:7%">No</th><th style="width:25%">Agenda</th><th>Details</th><th style="width:19%">Action by</th></tr>
      ${arr(rows).map((r, i) => `<tr><td>${i + 1}</td><td>${P(r && r.agenda)}</td><td>${minPoints(r && r.details)}</td><td class="pre">${str(r && r.actionBy).trim() ? P(str(r.actionBy).trim()) : '-'}</td></tr>`).join('')}
    </table>`;
}
function printMinutes(d) {
  const b = d.body || {};
  const att = arr(b.attendance), extras = arr(b.extras).filter(x => str(x && x.name).trim());
  const present = [...att.filter(a => a && a.status === 'present'), ...extras];
  const apology = att.filter(a => a && a.status === 'apology');
  const absent = att.filter(a => a && a.status === 'absent');
  const li = (list) => list.length ? `<ol class="al">${list.map(a => `<li>${P(a.name)}${str(a.position) ? ` (${P(a.position)})` : ''}</li>`).join('')}</ol>` : `<ol class="al"><li>Nil</li></ol>`;
  const checkedPos = d.checkedByRole === 'Vice President' ? `Vice President of ${P(CLUB_FULL)}, for the President` : `President of ${P(CLUB_FULL)}`;
  const t = meetingTypeOf(b.meetingType);
  // An AGM's / EGM's minutes carry its record (l-agm.js): registration, quorum, motions, the election, attendance names.
  const am = !OFFLINE_MODE && typeof agmMinutesMeeting === 'function' ? agmMinutesMeeting(d) : null, ar = am ? agmMinRecord(d, am) : null;
  const aq = am && ar ? agmQuorum(am, ar) : null;
  const rows = am && ar ? agmMinutesRows(am, ar, b.rows) : arr(b.rows);
  const n0 = (v) => (v == null || v === '' ? '—' : P(String(v)));
  const agmHead = !am ? '' : ar ? `<p>Members registered: ${n0(ar.registered)}</p><p>Members present: ${n0(ar.attended)} of ${n0(ar.activeMembers)} active members</p>
      <p>Quorum: ${aq.ok === true ? 'met' : aq.ok === false ? 'not met' : 'not determined'}${aq.need != null ? ` (${aq.need} needed)` : ''}</p>` : `<p><i>The ${P(agmLabel(am))} record (registration, quorum, motions, election) isn’t filled in yet.</i></p>`;
  const checked = OFFLINE_MODE ? !!offlineSign(d, 'checked').name : ['checked', 'approved'].includes(d.status) && !!d.checkedBy;
  if (OFFLINE_MODE) { d = { ...d, checkedByName: offlineSign(d, 'checked').name, checkedByRole: 'President' }; }
  return printShell(docTitleFrom('minutes', b), [`
    <div class="mh">${P(CLUB_FULL)}</div>
    <div class="ms">Minutes of ${P(b.meetingName || t.label)}</div>
    <div class="ml">
      <p>Date: ${P(longDate(b.date))}</p>
      <p>Venue: ${P(b.venue)}</p>
      <p>Time: ${P(fmtTime(b.time))}</p>
      ${am ? agmHead : !t.committee && num(b.activeMembers) ? `<p>Members present: ${P(b.membersPresent)} of ${P(b.activeMembers)} active members</p>` : ''}
      <p style="margin-top:8pt">In Attendance:</p>${am && ar && !present.length && (arr(ar.attendees).length || ar.attended) ? `<ol class="al"><li>${P(String(arr(ar.attendees).length ? arr(ar.attendees).length : ar.attended))} members${arr(ar.attendees).length ? ' (the attendance list is attached)' : ''}</li></ol>` : li(present)}
      <p>Absent with Apologies:</p>${(() => {
        const recAbs = am && ar ? arr(ar.absentees).filter(x => x && str(x.name).trim()) : [];
        return recAbs.length ? `<ol class="al">${apology.map(a => `<li>${P(a.name)}${str(a.position) ? ` (${P(a.position)})` : ''}</li>`).join('')}${recAbs.map(x => `<li>${P(agmAbsLine(x))}</li>`).join('')}</ol>` : li(apology);
      })()}
      ${absent.length ? `<p>Absent:</p>${li(absent)}` : ''}
    </div>
    ${minutesTable(rows)}
    <div class="ml"><p>Meeting adjourned at: ${P(fmtTime(b.adjournedAt))}</p><p>Next meeting on: ${P(b.nextMeeting)}</p></div>
    <div class="signs">
      <div><b>Prepared by:</b><div class="line">${sgi(d, 'prepared')}</div>${OFFLINE_MODE ? P(offlineSign(d, 'prepared').name || '(Name)') : P(docSigner(d).name || '(Name)')}<br>${P(OFFLINE_MODE ? 'Secretary' : docSigner(d).role)} of ${P(CLUB_FULL)}</div>
      <div><b>Checked by:</b><div class="line">${sgi(d, 'checked')}</div>${checked ? P(d.checkedByName) : '(Name)'}<br>${checked ? checkedPos : 'President of ' + P(CLUB_FULL)}</div>
    </div>
    <div class="signs" style="grid-template-columns:1fr"><div><b>Approved by:</b><div class="line">${sgi(d, 'approved')}</div>${OFFLINE_MODE ? P(offlineSign(d, 'approved').name || '(Name)') : d.status === 'approved' ? P(d.approvedByName) : '(Name)'}<br>Advisor of ${P(CLUB_FULL)}</div></div>
  `, ...(am && ar && arr(ar.attendees).length ? [`<div class="mh">${P(CLUB_FULL)}</div><div class="ms">Attendance: ${P(b.meetingName || am.title)}</div>
    <ol class="al" style="columns:2;column-gap:10mm">${arr(ar.attendees).map(x => `<li>${P(x)}</li>`).join('')}</ol>`] : [])], { watermark: OFFLINE_MODE ? offlineWatermark(d) : d.status === 'draft' || d.status === 'returned' });
}

/* ---------------- Finance tables (proposal Part C / report Part C) ---------------- */
function printFinance(f, minExp, minInc) {
  const tot = financeTotals(f);
  const tbl = (rows, min, head, sum) => `<table class="f" style="margin-bottom:5mm">
    <tr><td class="big" style="width:42%">${head}</td><td class="c" style="width:22%">Amount/Unit (RM)</td><td class="c" style="width:18%">Quantity</td><td class="c">Total (RM)</td></tr>
    ${blankRows(arr(rows), min, (r) => r ? `<td class="row">${P(r.item)}</td><td class="r">${str(r.unit) !== '' ? money(r.unit) : ''}</td><td class="c">${P(r.qty)}</td><td class="r">${money(tot.line(r))}</td>` : `<td class="row"></td><td></td><td></td><td></td>`)}
    <tr><td colspan="3" class="r b">Grand Total</td><td class="r b">${money(sum)}</td></tr></table>`;
  return { exp: tbl(f.expenses, minExp, 'Expenditure', tot.exp), inc: tbl(f.income, minInc, 'Income', tot.inc), tot };
}
// A signature picture for line k (prepared / checked / approved), when that person signed it off in the Hub (q3-esign.js).
const sgi = (d, k, cls) => (typeof esigImg === 'function' ? esigImg(d, k, cls) : '');
function signTable(title, name, date, remarks, o = {}) {
  return `<tr><td colspan="${o.noRemarks ? 2 : 3}" class="b">${title}</td></tr>
    <tr><td style="width:22%">Signature</td><td class="row" style="width:${o.noRemarks ? 'auto' : '40%'}">${o.img || ''}</td>${o.noRemarks ? '' : `<td rowspan="3" class="sm">Remarks:${remarks ? `<div class="pre" style="margin-top:3pt">${PM(remarks)}</div>` : ''}</td>`}</tr>
    <tr><td>Name</td><td>${P(name)}</td></tr>
    <tr><td>Date</td><td>${P(date)}</td></tr>`;
}

/* ---------------- Student activity proposal ---------------- */
function printProposal(d) {
  const b = d.body || {}, f = d.finance || {}, li = b.liaison || {};
  const fin = printFinance(f, 6, 5);
  const gl = arr(b.guests).filter(g => g && (str(g.name).trim() || str(g.org).trim()));
  const guests = blankRows(gl, 4, (g, i) => g ? `<td class="row">${i + 1}</td><td>${P(g.name)}</td><td>${P(g.org)}</td><td>${P(g.position)}</td>` : `<td class="row"></td><td></td><td></td><td></td>`);
  const approved = d.status === 'approved';
  return printShell(docTitleFrom('proposal', b), [`
    <h1 class="t">STUDENT ACTIVITY PROPOSAL</h1>
    <h2 class="part">Part A: Overview</h2>
    <table class="f">
      <tr><td style="width:23%">Club &amp; Society</td><td>${typeof docClubCell === 'function' ? docClubCell(b) : P(CLUB_FULL)}</td></tr>
      <tr><td>Activity Name</td><td>${P(b.activityName)}</td></tr>
      <tr><td>Date &amp; Time</td><td>${P(b.dateTime)}</td></tr>
      <tr><td>Venue</td><td>${P(b.venue)}</td></tr>
      <tr><td colspan="2" class="b">Activity Description</td></tr>
      <tr><td class="tall">Purpose<br><br><span class="i sm">(How this activity is related to I.A.C.T.G. core value)</span></td><td class="pre">${P(b.purpose)}</td></tr>
      <tr><td class="tall">Expected Outcome</td><td class="pre">${typeof docSdgOutcome === 'function' ? docSdgOutcome(b) : P(b.outcome)}</td></tr>
      <tr><td>Target participants/ audience</td><td class="pre">${P(b.audience)}</td></tr>
      <tr><td>Estimate no. of person involved</td><td>${P(b.estimate)}</td></tr>
      ${typeof docSdgPrint === 'function' ? docSdgPrint(b) : typeof docEsgPrint === 'function' ? docEsgPrint(b) : ''}
    </table>
    <table class="f">
      <tr><td colspan="4">Additional guests/visitors (external parties)<br><span class="i sm">Leave empty if you don't have any additional guests or visitors.</span></td></tr>
      <tr><td style="width:6%">No.</td><td style="width:29%">Name</td><td style="width:39%">Organization</td><td>Position</td></tr>
      ${guests}
    </table>`, ...(typeof docSdgSheet === 'function' ? docSdgSheet(b, 'proposal') : []), `
    <h2 class="part">Part B: Activity Committee Details</h2>
    <table class="f">
      <tr><td colspan="2" class="i sm">Please provide the main liaison person details for the activity.</td></tr>
      <tr><td style="width:37%">Name</td><td>${P(li.name)}</td></tr>
      <tr><td>Student ID</td><td>${P(li.studentId)}</td></tr>
      <tr><td>Email</td><td>${P(li.email)}</td></tr>
      <tr><td>Contact Number</td><td>${P(li.contact)}</td></tr>
      <tr><td>Position</td><td>${P(li.position)}</td></tr>
    </table>
    <h2 class="part">Part C: Budget</h2>
    <table class="f" style="margin-bottom:0;border-bottom:0"><tr><td class="i sm" style="border-bottom:0">Please briefly describe any anticipated fund requests for this activity. If the space is not enough, please duplicate this format and attach it to the last page.</td></tr></table>
    ${fin.exp}${fin.inc}
    <p class="i sm" style="text-align:center">Please attach the additional documents at the end of this proposal for reference purposes.</p>`, `
    <h2 class="part">Part D: Confirmation and Approval Section</h2>
    <table class="f">
      ${OFFLINE_MODE ? signTable('Confirmed by Advisor', offlineSign(d, 'approved').name, offlineSign(d, 'approved').date, offlineSign(d, 'approved').remarks) : signTable('Confirmed by Advisor', approved ? d.approvedByName : '', approved ? stampDate(d.approvedAt) : '', approved ? d.approveNote : '', { img: sgi(d, 'approved', 'esig-t') })}
      ${signTable('Approved by Club and Society Unit, Student Affairs Department', '', '', '')}
    </table>
    <p class="b i" style="margin-bottom:3pt">Note: External correspondences</p>
    <ol class="i" style="margin:0;padding-left:26pt">
      <li>Invitation to VIP who is Politician/Minister/Deputy Minister, the invitation letter should be signed by the Principal.</li>
      <li>Invitation to guest speakers by academic school, the invitation letter should be signed by the Head of School/Academic Head.</li>
    </ol>`], { rev: true, watermark: OFFLINE_MODE ? offlineWatermark(d) : d.status === 'draft' || d.status === 'returned' });
}

/* ---------------- Student activity report ---------------- */
function printReport(d) {
  const b = d.body || {}, f = d.finance || {}, m = d.media || {}, r = b.reflection || {};
  const fin = printFinance(f, 7, 6);
  const link = linkedItem(d);
  const tall = (label, val, cls = 'mid') => `<tr><td class="b ${cls}" style="width:23%">${label}</td><td class="pre">${P(val)}</td></tr>`;
  const rate = (k) => [1, 2, 3, 4, 5].map(n => `<td class="c" style="width:12.5%">${num(r[k]) === n ? `<span class="circ">${n}</span>` : n}</td>`).join('');
  const net = fin.tot.net;
  const signed = (by, at) => ({ name: by || '', date: by ? stampDate(at) : '' });
  const prep = ['submitted', 'checked', 'approved'].includes(d.status) ? signed(d.preparedByName, d.preparedAt) : signed('', 0);
  const ver = ['checked', 'approved'].includes(d.status) && d.checkedBy ? signed(d.checkedByName + (d.checkedByRole === 'Vice President' ? ' (Vice President)' : ''), d.checkedAt) : signed('', 0);
  const rev = d.status === 'approved' ? signed(d.approvedByName, d.approvedAt) : signed('', 0);
  if (OFFLINE_MODE) { const o = (w) => ({ name: offlineSign(d, w).name, date: offlineSign(d, w).date }); Object.assign(prep, o('prepared')); Object.assign(ver, o('checked')); Object.assign(rev, o('approved')); }
  return printShell(docTitleFrom('report', b), [`
    <h1 class="t">STUDENT ACTIVITY REPORT</h1>
    <h2 class="part">Part A: Overview</h2>
    <table class="f">
      <tr><td style="width:23%">Club &amp; Society</td><td>${typeof docClubCell === 'function' ? docClubCell(b) : P(CLUB_FULL)}</td></tr>
      <tr><td>Activity Name</td><td>${P(b.activityName)}</td></tr>
      <tr><td>Date &amp; Time</td><td>${P(b.dateTime)}</td></tr>
      <tr><td>Venue</td><td>${P(b.venue)}</td></tr>
    </table>
    <h2 class="part">Part B: Activity Summary</h2>
    <table class="f">
      ${tall('Objective of the Activity', b.objective, 'h26')}
      ${tall('Overview of the Activity', b.overview, 'h30')}
      ${tall('Highlights/ Accomplishments', b.highlights, 'h26')}
      ${tall('Challenge', b.challenge, 'h26')}
      ${tall('Solution', b.solution, 'h26')}
      ${typeof docSdgComments === 'function' ? docSdgComments(b) : tall('Additional Comments', b.comments, 'h20')}
    </table>`, ...(typeof docSdgSheet === 'function' ? docSdgSheet(b, 'report') : []), `
    <h2 class="part">Part C: Financial Report</h2>
    <table class="f" style="margin-bottom:0"><tr><td class="i sm" style="border-bottom:0">Please list down the income and expenses of this activity. If the space is not enough, please duplicate this format and attach it to the last page.</td></tr></table>
    ${fin.exp.replace('<td class="big" style="width:42%">Expenditure</td>', '<td class="b" style="width:42%">Expenditure</td>')}${fin.inc}
    <table class="f">
      <tr><td class="big">Balance</td><td class="c" style="width:18%">Total (RM)</td></tr>
      <tr><td>Total income</td><td class="r">${money(fin.tot.inc)}</td></tr>
      <tr><td>Total expenses</td><td class="r">${money(fin.tot.exp)}</td></tr>
      <tr><td class="r b">Net Profit/(Net Loss)</td><td class="r b">${net < 0 ? '(' + money(-net) + ')' : money(net)}</td></tr>
    </table>`, `
    <h2 class="part">Part D: Reflection</h2>
    <table class="f" style="margin-bottom:5mm">
      <tr><td colspan="6">Please respond to the following questions by using the rating scale below:</td></tr>
      <tr><td style="width:37.5%">Rating</td>${RATING_LABELS.map((l, i) => `<td class="c">${i + 1}<br>${l.replace(' ', '<br>')}</td>`).join('')}</tr>
    </table>
    <table class="f">
      <tr><td class="b" style="width:37.5%">Questions</td><td colspan="5" class="c b">Rating</td></tr>
      ${REFLECTION_QS.map(([k, q]) => `<tr><td>${P(q)}</td>${rate(k)}</tr>`).join('')}
    </table>
    <h2 class="part">Part E: Lesson Learnt</h2>
    <table class="f"><tr><td class="sm">Share the technical or soft skills that the team has learned through this activity.</td></tr><tr><td class="box pre">${P(b.skills)}</td></tr></table>
    <table class="f"><tr><td class="sm">Share the valuable lessons that the team has learned through this activity. Please elaborate on how you relate your experience in this activity with the core value of I.A.C.T.G.</td></tr><tr><td class="box pre">${P(b.lessons)}</td></tr></table>`, `
    <h2 class="part">Part F: Short Write-Up and Photos</h2>
    <p style="margin:0 0 2pt">Short event write-up and photos for posting on social media platforms.</p>
    <table class="f">
      <tr><td class="sm">Please provide a short event write-up.</td></tr>
      <tr><td style="height:80mm;position:relative;padding-bottom:26pt">
        Date: ${P(link ? longDate(link.date) : longDate(b.date) || b.dateTime)}<br>
        Time: ${P(link ? timeRange(link.startTime, link.endTime) : '')}<br>
        Venue: ${P(b.venue)}<br>
        No. Participant: ${P(m.participants)}<br>
        Special guest(s): ${P(m.guests)}<br>
        Objective of the event: ${P(b.objective)}<br>
        Elaboration on the event: <span class="pre">${P(m.elaboration)}</span>
        <div style="position:absolute;left:6pt;bottom:5pt">Photos - Google Drive Link: ${P(m.photosLink)}</div>
      </td></tr>
    </table>
    <h2 class="part">Part G: Verification and Review Section</h2>
    <table class="f" style="margin-bottom:5mm">
      <tr><td colspan="2" class="big" style="width:50%">Prepared by Secretary</td><td colspan="2" class="big">Verified by President</td></tr>
      <tr><td style="width:14%">Signature</td><td class="row">${sgi(d, 'prepared', 'esig-t')}</td><td style="width:14%">Signature</td><td>${sgi(d, 'checked', 'esig-t')}</td></tr>
      <tr><td>Name</td><td>${P(prep.name)}</td><td>Name</td><td>${P(ver.name)}</td></tr>
      <tr><td>Date</td><td>${P(prep.date)}</td><td>Date</td><td>${P(ver.date)}</td></tr>
    </table>
    <table class="f">
      <tr><td colspan="2" class="big">Reviewed by Advisor</td></tr>
      <tr><td style="width:14%">Signature</td><td class="row">${sgi(d, 'approved', 'esig-t')}</td></tr>
      <tr><td>Name</td><td>${P(rev.name)}</td></tr>
      <tr><td>Date</td><td>${P(rev.date)}</td></tr>
    </table>`], { rev: true, watermark: OFFLINE_MODE ? offlineWatermark(d) : d.status === 'draft' || d.status === 'returned' });
}

function docPrintHTML(d) {
  return d.type === 'notice' ? printNotice(d) : d.type === 'minutes' ? printMinutes(d) : d.type === 'proposal' ? printProposal(d) : printReport(d);
}
