/* =====================================================================
   BACKUP & EXPORT (Club settings, Advisors) — the club's records outside the Hub.
   · Backup (JSON): one file with a manifest and every collection an Advisor can read.
   · Spreadsheets (CSV): members, activities, meetings, journal (one row per line),
     evaluations summary (no recommendation). UTF-8 with BOM so Excel opens them.
   Where things are stored: everything in Firestore (Google Firebase). Documents are
   data; their PDFs are made from each document's Preview & PDF. Photos are in Drive.
   ===================================================================== */
// S.data keys that are per person or in-app only: never in a backup.
const EXP_SKIP = /^(notifications|adminNotes|tasks|agm|loaded)$|notif|timetable|personal|^my[A-Z]|draft/i;
const EXP_SETTINGS = [['links', 'settings'], ['accounts', 'accounts'], ['evalItems', 'evalItems'], ['drive', 'drive'], ['google', 'google'], ['admin', 'adminSettings']];
const EXP_COLS = [['members', 'members'], ['pendingMembers', 'pending'], ['admins', 'admins'], ['memberLog', 'memberLog'], ['activities', 'activities'], ['meetings', 'meetings'],
  ['documents', 'documents'], ['journal', 'journal'], ['evaluations', 'evaluations'], ['evalSummaries', 'evalSummary'], ['evalPrivate', 'evalPrivate']];
const expStamp = () => todayStr();
const expDay = (ms) => (ms ? toDateStr(new Date(ms)) : '');

async function expBackupData() {
  const D = S.data;
  const known = new Set(['settings', ...EXP_SETTINGS.map(x => x[1]), ...EXP_COLS.map(x => x[1])]);
  const collections = {};
  EXP_COLS.forEach(([name, key]) => { collections[name] = arr(D[key]).map(x => clone(x)); });
  // Gantt tasks, per activity (only the activities being planned or done have them).
  collections.tasks = Object.fromEntries(Object.entries(D.tasks || {}).filter(([, v]) => arr(v).length).map(([k, v]) => [k, clone(v)]));
  // AGM / EGM records (meetings/{id}/agm/record).
  const agm = {};
  for (const m of arr(D.meetings).filter(m => typeof agmIs === 'function' && agmIs(m))) {
    let r = (D.agm || {})[m.id];
    if (r === undefined) { try { r = await Backend.getDoc(`meetings/${m.id}/agm`, 'record'); } catch (_) { r = null; } }
    if (r) agm[m.id] = clone(r);
  }
  collections.agmRecords = agm;
  const settings = {};
  EXP_SETTINGS.forEach(([id, key]) => { if (D[key]) settings[id] = clone(D[key]); });
  collections.settings = settings;
  // Whatever other modules keep in S.data (calendar, checklists, venues, posters…), except per-person data.
  const other = {};
  Object.keys(D).forEach(k => {
    if (known.has(k) || EXP_SKIP.test(k)) return;
    const v = D[k];
    if (v == null || typeof v !== 'object') return;
    if (Array.isArray(v) ? v.length : Object.keys(v).length) other[k] = clone(v);
  });
  if (Object.keys(other).length) collections.other = other;
  const count = (v) => Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0;
  const counts = Object.fromEntries(Object.entries(collections).filter(([k]) => k !== 'other').map(([k, v]) => [k, k === 'tasks' ? Object.values(v).reduce((s, l) => s + l.length, 0) : count(v)]));
  Object.entries(other).forEach(([k, v]) => { counts['other.' + k] = count(v); });
  const me = S.realMe || S.me;
  return {
    manifest: { app: 'MPAC Hub', kind: 'backup', format: 1, club: CLUB_FULL, term: str((D.settings || {}).termLabel),
      exportedAt: new Date().toISOString(), exportedBy: { uid: me.uid, name: me.name, email: me.email || '' }, counts,
      note: 'Everything an Advisor can read in the Hub. Notifications and personal timetables are left out. Contains personal data and evaluations: keep it private.' },
    ...collections,
  };
}

/* ---------------- spreadsheets ---------------- */
function expMembersRows() {
  const rows = [['Name', 'Position', 'Email', 'Student ID', 'Status', 'Joined']];
  committeeSorted().forEach(m => rows.push([m.name, m.role, str(m.email), str(m.studentId), 'Joined', expDay(m.joinedAt)]));
  S.data.pending.filter(p => !p.claimedBy).forEach(p => rows.push([p.name, p.role, str(p.email || p.id), str(p.studentId), 'Invited', '']));
  return rows;
}
function expActivitiesRows() {
  const rows = [['Title', 'Stage', 'Past record', 'Date', 'Last day', 'Start', 'End', 'Venue', 'Director', 'Proposed by', 'Summary', 'Proposal link', 'Report link', 'Photos link']];
  S.data.activities.slice().sort((a, b) => str(actDate(a)).localeCompare(str(actDate(b)))).forEach(a => {
    const l = a.legacy ? (a.links || {}) : {};
    rows.push([a.title, (ACT_STAGES[a.stage] || { label: a.stage }).label, a.legacy ? 'Yes' : '', str(a.date || a.proposedDate), str(a.endDate), str(a.startTime), str(a.endTime), str(a.venue || a.proposedVenue),
      (a.director || {}).name || '', (a.proposer || {}).name || '', str(a.summary), str(l.proposal), str(l.report), str(l.photos || (a.media || {}).folderUrl)]);
  });
  return rows;
}
function expMeetingsRows() {
  const rows = [['Title', 'Type', 'Date', 'Start', 'End', 'Venue', 'Status', 'Past record', 'For activity', 'Notice', 'Minutes', 'Notice link', 'Minutes link']];
  S.data.meetings.slice().sort(byDateTime).forEach(m => {
    const n = docsFor(m.id, 'notice')[0], mn = docsFor(m.id, 'minutes')[0], a = m.activityId ? actById(m.activityId) : null, l = m.links || {};
    rows.push([m.title, meetingTypeOf(m.meetingType).label, m.date, str(m.time), str(m.endTime), str(m.venue), (MEETING_STATUS[m.status] || [m.status])[0], m.legacy ? 'Yes' : '', a ? a.title : '',
      n ? docStatusLabel(n) : '', mn ? docStatusLabel(mn) : '', str(l.notice), str(l.minutes)]);
  });
  return rows;
}
function expJournalRows() {
  const rows = [['Ref', 'Date', 'Memo', 'Status', 'Source', 'Account code', 'Account', 'Debit (RM)', 'Credit (RM)', 'Line note']];
  const sen = (v) => { const c = Math.round(num(v) * 100); return c ? (c / 100).toFixed(2) : ''; };
  const chart = new Map((typeof acctChart === 'function' ? acctChart() : []).map(a => [a.code, a.name]));
  S.data.journal.slice().sort((a, b) => str(a.date).localeCompare(str(b.date)) || str(a.ref).localeCompare(str(b.ref), undefined, { numeric: true })).forEach(j => {
    const src = j.source || {};
    const source = src.kind === 'activity' ? 'Activity: ' + str(src.title) : src.kind === 'opening' ? 'Opening balances' : src.import ? 'Imported (CSV)' : 'Entered by hand';
    arr(j.lines).forEach(l => rows.push([j.ref, j.date, j.memo, j.status === 'void' ? 'Void: ' + str(j.voidReason) : 'Posted', source, str(l.account), chart.get(str(l.account)) || '', sen(l.debit), sen(l.credit), str(l.note)]));
  });
  return rows;
}
function expEvalRows() {
  const rows = [['Term', 'Member', 'Position', 'Advisor', 'Overall score', 'Status']];
  const st = { draft: 'Draft', final: 'Final', published: 'Published' };
  const adv = (e) => typeof evOwnerName === 'function' ? evOwnerName(e) : str(e.evaluator);
  S.data.evaluations.slice().sort((a, b) => str(b.term).localeCompare(str(a.term)) || str(a.memberName).localeCompare(str(b.memberName)) || adv(a).localeCompare(adv(b))).forEach(e => {
    rows.push([e.term, e.memberName, e.memberRole, adv(e), typeof e.overall === 'number' ? e.overall.toFixed(1) : '', (st[e.status] || e.status) + (e.nameOnly ? ' (name only)' : '')]);
  });
  return rows;
}
const EXP_CSV = [
  ['members', 'members.csv', 'Committee members and open invites', expMembersRows],
  ['activities', 'activities.csv', 'Every activity, past records included', expActivitiesRows],
  ['meetings', 'meetings.csv', 'Every meeting, with the notice and minutes status', expMeetingsRows],
  ['journal', 'journal.csv', 'The club accounts: one row per journal line', expJournalRows],
  ['evaluations', 'evaluations-summary.csv', 'Term, member, position, Advisor, overall score and status (no recommendations)', expEvalRows],
];
const expCsvText = (key) => { const x = EXP_CSV.find(c => c[0] === key); return x ? recCsv(x[3]()) : ''; };
const expFileName = (name) => `MPAC ${expStamp()} ${name}`;

/* ---------------- Club settings card ---------------- */
function expCard() {
  if (!isAdmin()) return '';
  return `<div class="card" id="exp-card"><div class="card-head"><div><h3>Backup and export</h3><div class="sub">A copy of the club’s records outside the Hub. Download one at the end of each term</div></div></div>
    <div class="card-body stack" style="gap:12px">
      <div class="small" style="color:var(--ink-2);line-height:1.6"><b>Where things are stored.</b> Everything in the Hub (people, activities, meetings, documents, accounts, evaluations) is stored in the club’s Firestore database in Google Firebase. Notices, minutes, proposals and reports are kept as data: their PDFs are made when you press <b>Preview & PDF</b> on each document, so save the PDFs Student Affairs needs. Photos and videos are in the club Google Drive. Past records link to files kept elsewhere.</div>
      <div class="row row-wrap"><button class="btn btn-primary" data-act="exp-json">${ic('upload', 15, 'style="transform:rotate(180deg)"')} Download backup (JSON)</button><button class="btn btn-ghost" data-act="exp-csv">${ic('file', 15)} Download spreadsheets (CSV)</button></div>
      <p class="small muted" style="margin:0">The backup is one file with everything you can see as an Advisor, evaluations and recommendations included, so keep it private (not in a shared folder). It leaves out notifications and personal timetables. The spreadsheets open in Excel or Google Sheets.</p>
    </div></div>`;
}
HOOKS.settingsCards.push(expCard);
function expCsvModal() {
  openModal(`${modalHead('Download spreadsheets')}
    <div class="modal-body"><p class="small muted" style="margin-bottom:10px">CSV files, one per list. They open in Excel or Google Sheets.</p>
      <div class="list">${EXP_CSV.map(([k, file, sub]) => `<div class="li"><span class="role-ic" style="width:34px;height:34px">${ic('file', 16)}</span><div class="li-main"><div class="li-title">${esc(file)}</div><div class="li-sub" style="white-space:normal">${esc(sub)}</div></div><div class="li-side"><button class="btn btn-ghost btn-sm" data-act="exp-csv-one" data-key="${k}">Download</button></div></div>`).join('')}</div></div>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Close</button><button class="btn btn-primary" data-act="exp-csv-all">Download all ${EXP_CSV.length}</button></div>`, { wide: true, noFocus: true });
}
Object.assign(ACTS, {
  async 'exp-json'(d, el) {
    if (!isAdmin()) return toast('Only an Advisor can download the backup.', true);
    await withBusy(el, async () => {
      try { const data = await expBackupData(); recDownloadText(expFileName('backup.json'), JSON.stringify(data, null, 1), 'application/json'); toast('Backup downloaded. Keep it somewhere private.'); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  'exp-csv': () => { if (!isAdmin()) return toast('Only an Advisor can export the records.', true); expCsvModal(); },
  'exp-csv-one': (d) => { if (!isAdmin()) return; const x = EXP_CSV.find(c => c[0] === d.key); if (x) recDownloadText(expFileName(x[1]), expCsvText(x[0])); },
  async 'exp-csv-all'(d, el) {
    if (!isAdmin()) return;
    await withBusy(el, async () => {
      for (const x of EXP_CSV) { recDownloadText(expFileName(x[1]), expCsvText(x[0])); await new Promise(r => setTimeout(r, 450)); }
      toast(`${EXP_CSV.length} files downloaded. If your browser asks, allow several downloads.`);
    });
  },
});
