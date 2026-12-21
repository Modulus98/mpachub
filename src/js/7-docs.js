/* =====================================================================
   PHASE 4 — SECRETARY DOCUMENTS
   Notice of meeting · Minutes of meeting · Student activity proposal · Student activity report
   Layouts follow the Student Affairs templates (Rev 01, Jan 2024) and the club constitution.
   ===================================================================== */
const CLUB_FULL = `${COLLEGE_NAME} ${CLUB_NAME}`;
const DOC_TYPES = {
  notice:   { label: 'Notice of meeting',         short: 'Notice',   icon: 'mail',  link: 'meeting' },
  minutes:  { label: 'Minutes of meeting',        short: 'Minutes',  icon: 'file',  link: 'meeting' },
  proposal: { label: 'Student activity proposal', short: 'Proposal', icon: 'send',  link: 'activity' },
  report:   { label: 'Student activity report',   short: 'Report',   icon: 'docs',  link: 'activity' },
};
const MINUTES_TEMPLATE_ROWS = ['President’s address', 'Approval of previous meeting minutes', 'Matters arising from previous meeting minutes', 'Secretary report', 'Treasurer report', 'Progress report', 'Any others'];
const MEETING_TYPES = {
  'regular': { label: 'Committee meeting', committee: true, recipient: 'All Executive Committee Members',
    agenda: ['Matter arising from previous meeting (Action items)', 'Progress updates', 'New agenda', 'Any others'] },
  'first-after-agm': { label: 'First meeting after AGM', committee: true, recipient: 'All Executive Committee Members',
    agenda: ['Welcome speech by Advisor', 'Constitution (President)', 'Roles and responsibilities for each positions (President)', 'Discuss yearly plan', 'Logo and T-shirt', 'Any others'] },
  'agm': { label: 'Annual General Meeting', committee: false, recipient: 'All members of VC-MPAC', suggested: true,
    agenda: ['President’s address', 'Confirmation of the previous Annual General Meeting minutes', 'Annual report of the outgoing Executive Committee (Secretary)', 'Audited statement of accounts (Treasurer)', 'Election of the new Executive Committee', 'Appointment of Auditor', 'Any others'] },
  'egm': { label: 'Extraordinary General Meeting', committee: false, recipient: 'All members of VC-MPAC', suggested: true,
    agenda: ['Matter stated in the members’ written application', 'Any others'] },
};
const REFLECTION_QS = [
  ['plan', 'The activity plan was well-defined and communicated from the start.'],
  ['goals', 'The initial activity goals were clear.'],
  ['teamwork', 'Our activity committees worked well together.'],
  ['results', 'We achieved the results that we wanted.'],
];
const RATING_LABELS = ['Strongly Disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly Agree'];

/* ---------------- small helpers ---------------- */
const str = (v) => typeof v === 'string' ? v : (v == null ? '' : String(v));
const arr = (v) => Array.isArray(v) ? v : [];
const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const money = (n) => num(n).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
function setPath(obj, path, val) {
  const ks = path.split('.'); let o = obj;
  for (let i = 0; i < ks.length - 1; i++) {
    const k = ks[i];
    if (o[k] == null || typeof o[k] !== 'object') o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {};
    o = o[k];
  }
  o[ks[ks.length - 1]] = val;
}
const fid = (path) => 'f_' + path.replace(/[^a-zA-Z0-9]/g, '_');
const docById = (id) => S.data.documents.find(d => d.id === id);
const docsFor = (linkId, type) => S.data.documents.filter(d => d.linkId === linkId && (!type || d.type === type));
const linkedItem = (doc) => doc && doc.linkId ? (DOC_TYPES[doc.type].link === 'meeting' ? S.data.meetings : S.data.activities).find(x => x.id === doc.linkId) || null : null;
const meetingById = (id) => S.data.meetings.find(m => m.id === id) || null;
// Notice/minutes writers: the Secretary plus whoever the meeting assigns (e.g. the event director).
function isDocWriter(d) {
  if (!S.me || !d || !d.linkId || !(d.type === 'notice' || d.type === 'minutes')) return false;
  const m = meetingById(d.linkId);
  return !!m && arr(d.type === 'notice' ? m.noticeWriters : m.minuteWriters).includes(S.me.uid);
}
const meetingTypeOf = (t) => MEETING_TYPES[t] || MEETING_TYPES.regular;
const timeRange = (a, b) => [fmtTime(a), fmtTime(b)].filter(Boolean).join(' – ');
function endTimeFrom(start, mins) {
  if (!/^\d{2}:\d{2}$/.test(str(start))) return '';
  const [h, m] = start.split(':').map(Number); const t = h * 60 + m + num(mins);
  return `${pad2(Math.floor(t / 60) % 24)}:${pad2(t % 60)}`;
}
function docTitleFrom(type, body) {
  const n = (type === 'notice' || type === 'minutes') ? str(body.meetingName) : str(body.activityName);
  return `${DOC_TYPES[type].short}: ${n.trim() || 'Untitled'}`.slice(0, 150);
}
const docDate = (d) => str((d.body || {}).date);
function financeTotals(f) {
  const line = (r) => num(r && r.unit) * num(r && r.qty);
  const exp = arr(f && f.expenses).reduce((s, r) => s + line(r), 0);
  const inc = arr(f && f.income).reduce((s, r) => s + line(r), 0);
  return { exp, inc, net: inc - exp, line };
}

/* ---------------- status & workflow ---------------- */
function docStatusLabel(d) {
  const s = d.status, t = d.type;
  if (s === 'draft') return 'Draft';
  if (s === 'final') return 'Final';
  if (s === 'returned') return typeof docReopened === 'function' && docReopened(d) ? 'Open for changes' : 'Returned';
  if (s === 'issued') return 'Issued';
  if (s === 'submitted') return 'With President';
  if (t === 'proposal') return s === 'checked' ? 'Approved by President · with Advisor' : s === 'approved' ? 'Confirmed' : s;
  if (s === 'checked') return (t === 'report' ? 'Verified' : 'Checked') + ' · with Advisor';
  if (s === 'approved') return t === 'report' ? 'Reviewed' : 'Approved';
  return s;
}
function docChip(d) {
  const cls = { draft: 'chip-draft', final: 'chip-approved', returned: typeof docReopened === 'function' && docReopened(d) ? 'chip-pending' : 'chip-rejected', issued: 'chip-approved', approved: 'chip-approved', submitted: 'chip-pending', checked: 'chip-pending' }[d.status] || '';
  return `<span class="chip ${cls}">${esc(docStatusLabel(d))}</span>`;
}
function docSteps(d) {
  const done = (by, at, role) => by ? { who: by, when: at, role } : null;
  if (d.type === 'notice') { const sg = docSigner(d); return [
    { label: `Prepared by ${sg.role}`, done: done(sg.name, d.createdAt) },
    { label: 'Issued to attendees', done: d.status === 'issued' ? done(d.preparedByName || sg.name, d.issuedAt) : null },
  ]; }
  const prepared = { label: 'Prepared by Secretary', done: ['submitted', 'checked', 'approved'].includes(d.status) ? done(d.preparedByName, d.preparedAt) : null };
  if (d.type === 'proposal') return [prepared,
    { label: 'Part C by Treasurer', done: (d.finance || {}).done ? done((d.finance || {}).doneByName, (d.finance || {}).doneAt) : null, parallel: true },
    { label: 'Approved by President', done: ['checked', 'approved'].includes(d.status) && d.checkedBy ? done(d.checkedByName, d.checkedAt, d.checkedByRole) : null },
    { label: 'Confirmed by Advisor', done: d.status === 'approved' ? done(d.approvedByName, d.approvedAt) : null }];
  const steps = [prepared,
    { label: (d.type === 'report' ? 'Verified by ' : 'Checked by ') + 'President', done: ['checked', 'approved'].includes(d.status) && d.checkedBy ? done(d.checkedByName, d.checkedAt, d.checkedByRole) : null },
    { label: (d.type === 'report' ? 'Reviewed' : 'Approved') + ' by Advisor', done: d.status === 'approved' ? done(d.approvedByName, d.approvedAt) : null }];
  if (d.type === 'report') steps.splice(1, 0, { label: 'Part C by Treasurer', done: (d.finance || {}).done ? done((d.finance || {}).doneByName, (d.finance || {}).doneAt) : null, parallel: true });
  return steps;
}

/* ---------------- who can do what on a document ---------------- */
function docCan(d, what) {
  if (!d || !S.me) return false;
  // Offline Secretary module: no roles, no approvals. Anyone can edit until it's marked final.
  if (OFFLINE_MODE) return ['body', 'finance', 'media'].includes(what) ? d.status !== 'final' : what === 'delete';
  const admin = isAdmin(), role = myRole();
  const editable = d.status === 'draft' || d.status === 'returned';
  const secretary = admin || DOC_PREP_ROLES.includes(role);
  const sec = secretary || isDocWriter(d);
  switch (what) {
    case 'body': return editable && sec;
    case 'finance': return editable && (d.type === 'proposal' || d.type === 'report') && (admin || DOC_FINANCE_ROLES.includes(role));
    case 'media': return editable && d.type === 'report' && (secretary || DOC_MEDIA_ROLES.includes(role));
    case 'submit': return editable && d.type !== 'notice' && sec;
    case 'withdraw': return d.status === 'submitted' && sec;
    case 'issue': return d.type === 'notice' && d.status === 'draft' && sec;
    case 'revise': return d.type === 'notice' && d.status === 'issued' && sec;
    case 'check': return d.type !== 'notice' && d.status === 'submitted' && !admin && DOC_CHECK_ROLES.includes(role) && d.preparedBy !== S.me.uid;
    case 'approve': return admin && d.type !== 'notice' && (d.status === 'checked' || d.status === 'submitted');
    // An Advisor opens an approved document for changes; it then goes through the approvals again (q6-docreopen.js).
    case 'reopen': return admin && !S.viewAs && d.type !== 'notice' && d.status === 'approved';
    case 'return': return d.type !== 'notice' && ((admin && (d.status === 'submitted' || d.status === 'checked')) || (!admin && DOC_CHECK_ROLES.includes(role) && d.status === 'submitted' && d.preparedBy !== S.me.uid));
    // Once submitted or issued a document is part of the record: only the Advisor can delete it.
    case 'delete': return admin || (d.status === 'draft' && !d.preparedAt && sec);
    default: return false;
  }
}
const canPrepareDocs = () => isAdmin() || DOC_PREP_ROLES.includes(myRole());
// Who may start a document: the Secretary/Advisor, or a meeting's assigned writer for its notice/minutes.
function canCreateDoc(type, linkId) {
  if (canPrepareDocs()) return true;
  if ((type === 'notice' || type === 'minutes') && linkId) { const m = meetingById(linkId); return !!m && arr(type === 'notice' ? m.noticeWriters : m.minuteWriters).includes(S.me.uid); }
  return false;
}
const financeReady = (d) => d.type === 'minutes' || d.type === 'notice' || !!(d.finance || {}).done;

/* ---------------- new document defaults ---------------- */
// Committee in sheet order (offline pages), else in the usual position order.
function committeeSorted() {
  const rank = (m) => typeof m.order === 'number' ? m.order : 1000 + ((ALL_ROLES.indexOf(m.role) + 1) || (CONSTITUTION_POSITIONS.indexOf(m.role) + 1) || 99);
  return S.data.members.slice().sort((a, b) => rank(a) - rank(b) || str(a.name).localeCompare(str(b.name)));
}
function rosterAttendance() {
  return committeeSorted().map(m => ({ uid: m.id, name: m.name, position: m.role, status: 'present' }));
}
function agendaFromText(t) {
  return str(t).split(/\n+/).map(l => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean).slice(0, 20);
}
function newDocBody(type, link) {
  if (type === 'notice' || type === 'minutes') {
    const mtype = (link && MEETING_TYPES[link.meetingType]) ? link.meetingType : 'regular';
    const base = { meetingType: mtype, meetingName: link ? link.title : '', date: link ? str(link.date) : '', time: link ? str(link.time) : '', endTime: link ? str(link.endTime) : '', venue: link ? str(link.venue) : '' };
    const fromMeeting = link ? arr(link.agenda).map(str).filter(x => x.trim()) : [];
    if (type === 'notice') return { ...base, recipient: meetingTypeOf(mtype).recipient, agenda: fromMeeting.length ? fromMeeting : meetingTypeOf(mtype).agenda.slice() };
    const notice = link ? docsFor(link.id, 'notice')[0] : null;
    const agenda = notice && arr(notice.body && notice.body.agenda).length ? arr(notice.body.agenda)
      : fromMeeting.length ? fromMeeting : mtype === 'regular' ? MINUTES_TEMPLATE_ROWS : meetingTypeOf(mtype).agenda;
    // An event meeting also lists the event committee (non-Exco) under "Others in attendance".
    const act = link && link.activityId ? S.data.activities.find(x => x.id === link.activityId) : null;
    const exco = new Set(S.data.members.map(m => str(m.email).toLowerCase()));
    const extras = act ? arr(act.crew).filter(c => !exco.has(str(c.email).toLowerCase())).map(c => ({ name: c.name, position: c.job || 'Event committee' })) : [];
    return { ...base, attendance: meetingTypeOf(mtype).committee ? rosterAttendance() : [], extras, rows: agenda.map(a => ({ agenda: str(a), details: '', actionBy: '' })), adjournedAt: '', nextMeeting: '', activeMembers: '', membersPresent: '' };
  }
  const when = link ? [link.date ? fmtDate(link.date, { long: true, year: true }) + (link.endDate && link.endDate !== link.date ? ' – ' + fmtDate(link.endDate, { long: true, year: true }) : '') : '', timeRange(link.startTime, link.endTime)].filter(Boolean).join(', ') : '';
  const base = { activityName: link ? link.title : '', date: link ? str(link.date || link.proposedDate) : '', dateTime: when, venue: link ? str(link.venue || link.proposedVenue) : '' };
  if (type === 'proposal') {
    const dir = link && link.director ? S.data.members.find(m => m.id === link.director.uid) : null;
    const li = dir || (S.me.type === 'member' ? S.data.members.find(m => m.id === S.me.uid) : null);
    return { ...base, collab: '', sdg: { goals: [], why: {} }, purpose: link ? str(link.objectives || link.summary) : '', outcome: '', audience: link ? str(link.audience) : '', estimate: '', guests: [],
      liaison: li ? { name: li.name, studentId: str(li.studentId), email: str(li.email), contact: '', position: dir ? `Event Director (${li.role})` : li.role } : { name: '', studentId: '', email: '', contact: '', position: '' } };
  }
  const prop = link ? docsFor(link.id, 'proposal')[0] : null;
  return { ...base, collab: prop ? str((prop.body || {}).collab) : '', sdg: prop && (prop.body || {}).sdg ? { goals: arr(prop.body.sdg.goals).slice(), why: {} } : { goals: [], why: {} }, objective: prop ? str((prop.body || {}).purpose) : link ? str(link.objectives) : '', overview: link ? str(link.summary) : '', highlights: '', challenge: '', solution: '', comments: '', reflection: { plan: 0, goals: 0, teamwork: 0, results: 0 }, skills: '', lessons: '' };
}
// A past activity's photos are a link kept with the record (k-records.js); an activity planned in the Hub has its Drive folder.
const newDocMedia = (type, link) => type === 'report' ? { participants: '', guests: '', elaboration: '', photosLink: link ? str((link.media || {}).folderUrl || (link.legacy === true && link.links ? link.links.photos : '')) : '' } : {};

/* ---------------- editor state ---------------- */
// S.doc = { id, draft: { title, linkId, body, finance, media }, dirty, base }
function openDocEditor(id) {
  const d = docById(id);
  if (!d) { toast('That document no longer exists.', true); return; }
  S.doc = { id, draft: clone({ linkId: d.linkId || null, body: d.body || {}, finance: d.finance || {}, media: d.media || {} }), snap: clone({ body: d.body || {}, finance: d.finance || {}, media: d.media || {} }), dirty: false, secs: new Set(), base: num(d.updatedAt) };
  S.docId = id; S.view = 'doc'; S.navOpen = false; closeModal(); render(); window.scrollTo(0, 0);
}
// Live updates refresh every section I haven't touched, so two people can work on
// different parts of the same document (e.g. Secretary on Part B, Treasurer on Part C).
function syncDocDraft(live) {
  if (!S.doc || S.doc.id !== live.id || num(live.updatedAt) <= S.doc.base) return;
  ['body', 'finance', 'media'].forEach(sec => { if (!S.doc.secs.has(sec)) { S.doc.draft[sec] = clone(live[sec] || {}); S.doc.snap = { ...(S.doc.snap || {}), [sec]: clone(live[sec] || {}) }; } });
  if (!S.doc.secs.has('body')) S.doc.draft.linkId = live.linkId || null;
  if (S.doc.dirty && live.lastEditedBy !== S.me.uid) S.doc.remote = { by: live.lastEditedByName, at: live.updatedAt };
  S.doc.base = num(live.updatedAt);
}
// Which copy a section is rendered from: my working draft if I can edit it, otherwise the live document.
const secSrc = (live, sec) => docCan(live, sec) ? S.doc.draft[sec] || {} : live[sec] || {};

/* ---------------- form field builders ---------------- */
function fIn(path, label, val, o = {}) {
  if (o.ro) return `<div class="field ${o.half ? '' : 'full'}"><span class="label">${label}</span><div class="ro-val">${str(val) ? esc(val) : '<span class="muted">—</span>'}</div></div>`;
  return `<div class="field ${o.half ? '' : 'full'}"><label for="${fid(path)}">${label}${o.req ? '<span class="req">*</span>' : ''}</label>
    <input class="input" id="${fid(path)}" data-bind="${path}" ${o.num ? 'data-num="1" inputmode="decimal"' : ''} ${o.rerender ? 'data-change="doc-rerender"' : ''} type="${o.type || 'text'}" value="${esc(val)}" maxlength="${o.max || 200}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>${o.help ? `<span class="help">${o.help}</span>` : ''}</div>`;
}
function fArea(path, label, val, o = {}) {
  if (o.ro) return `<div class="field full"><span class="label">${label}</span><div class="ro-val prose-ro">${str(val) ? esc(val) : '<span class="muted">—</span>'}</div></div>`;
  return `<div class="field full"><label for="${fid(path)}">${label}</label>${o.hint ? `<span class="help" style="margin-top:-3px">${o.hint}</span>` : ''}
    <textarea class="input" id="${fid(path)}" data-bind="${path}" maxlength="${o.max || 3000}" rows="${o.rows || 4}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>${esc(val)}</textarea></div>`;
}
function secCard(title, owner, editable, inner, o = {}) {
  return `<section class="card doc-sec" ${o.id ? `id="${o.id}"` : ''}>
    <div class="card-head"><div><h3>${title}</h3>${o.sub ? `<div class="sub">${o.sub}</div>` : ''}</div>
      <span class="sec-owner ${editable ? 'mine' : ''}">${ic(editable ? 'edit' : 'lock', 12)} ${esc(owner)}</span></div>
    <div class="card-body">${inner}</div></section>`;
}
const rowBtns = (path, i, n, o = {}) => `<div class="row-btns">
  ${o.move ? `<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="row-move" data-path="${path}" data-i="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up">${ic('chevL', 14, 'style="transform:rotate(90deg)"')}</button>
  <button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="row-move" data-path="${path}" data-i="${i}" data-dir="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Move down">${ic('chevR', 14, 'style="transform:rotate(90deg)"')}</button>` : ''}
  <button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="row-del" data-path="${path}" data-i="${i}" aria-label="Remove row">${ic('x', 14)}</button></div>`;
const addRowBtn = (path, tpl, label) => `<button type="button" class="btn btn-subtle btn-sm" data-act="row-add" data-path="${path}" data-tpl="${tpl}">${ic('plus', 14)} ${label}</button>`;

/* ---------------- section editors ---------------- */
function meetingTypeSelect(path, val, ro) {
  if (ro) return `<div class="field"><span class="label">Meeting type</span><div class="ro-val">${esc(meetingTypeOf(val).label)}</div></div>`;
  return `<div class="field"><label for="${fid(path)}">Meeting type</label><select class="input" id="${fid(path)}" data-bind="${path}" data-change="doc-mtype">
    ${Object.entries(MEETING_TYPES).map(([k, t]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></div>`;
}

function noticeTiming(b, d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str(b.date))) return '';
  const deadline = addDays(b.date, -7);
  const T = todayStr();
  if (d.status === 'issued') {
    const issued = d.issuedAt ? toDateStr(new Date(d.issuedAt)) : T;
    const ok = issued <= deadline;
    return `<div class="notice ${ok ? 'info' : ''}">${ic(ok ? 'check' : 'alert', 17)}<div>Issued on ${esc(fmtDate(issued, { long: true }))}${ok ? ', at least 7 days before the meeting.' : `, <b>less than 7 days</b> before the meeting (Art. 7.1.2, 7.3.2 ask for one week’s notice).`}</div></div>`;
  }
  const left = Math.round((parseDate(deadline) - parseDate(T)) / 86400000);
  if (left >= 0) return `<div class="notice info">${ic('clock', 17)}<div>Issue by <b>${esc(fmtDate(deadline, { long: true }))}</b> to give the 7 days’ notice required by Art. 7.1.2 and 7.3.2 (${left === 0 ? 'that’s today' : left + ' day' + (left > 1 ? 's' : '') + ' left'}). The Advisor must also be told 7 days ahead (Art. 13.3).</div></div>`;
  return `<div class="notice">${ic('alert', 17)}<div><b>Short notice.</b> The meeting is less than 7 days away, so this notice can’t meet the one-week rule in Art. 7.1.2 and 7.3.2. You can still issue it; consider moving the meeting if it isn’t urgent.</div></div>`;
}

function editNotice(d) {
  const ed = docCan(d, 'body');
  const b = secSrc(d, 'body');
  const t = meetingTypeOf(b.meetingType);
  const agenda = arr(b.agenda);
  return `${noticeTiming(b, d)}
  ${secCard('Meeting details', 'Secretary', ed, `<div class="form-grid">
    ${meetingTypeSelect('body.meetingType', b.meetingType, !ed)}
    ${fIn('body.recipient', 'Addressed to (“Dear …”)', b.recipient, { ro: !ed, half: true, ph: t.recipient })}
    ${fIn('body.meetingName', 'Name of the meeting', b.meetingName, { ro: !ed, req: true, ph: 'e.g. Executive Committee Meeting 3/2026', help: 'Printed after “CALL LETTER FOR”, in capitals.' })}
    ${fIn('body.date', 'Date', b.date, { ro: !ed, type: 'date', half: true, req: true })}
    <div class="field"><span class="label">Day</span><div class="ro-val">${b.date ? esc(DOW_LONG[parseDate(b.date).getDay()]) : '—'}</div></div>
    ${fIn('body.time', 'Start time', b.time, { ro: !ed, type: 'time', half: true })}
    ${fIn('body.endTime', 'End time', b.endTime, { ro: !ed, type: 'time', half: true })}
    ${fIn('body.venue', 'Venue', b.venue, { ro: !ed, ph: 'e.g. Meeting Room 2, or Google Meet' })}
  </div>`)}
  ${secCard('Meeting agenda', 'Secretary', ed, `
    ${t.suggested && ed ? `<p class="small muted" style="margin-bottom:10px">No Student Affairs sample for this meeting type, so the starting agenda is suggested from the constitution (Art. 6.3.3, 6.4.2, 10.2, 12.1 for an AGM). Edit freely.</p>` : ''}
    <ol class="agenda-list">${agenda.map((a, i) => ed
      ? `<li><span class="n">${i + 1}.</span><input class="input" id="${fid('body.agenda.' + i)}" data-bind="body.agenda.${i}" value="${esc(a)}" maxlength="200">${rowBtns('body.agenda', i, agenda.length, { move: true })}</li>`
      : `<li><span class="n">${i + 1}.</span><span>${esc(a)}</span></li>`).join('')}</ol>
    ${ed ? `<div class="row row-wrap" style="margin-top:10px">${addRowBtn('body.agenda', 'text', 'Add item')}<button type="button" class="btn btn-ghost btn-sm" data-act="doc-preset-agenda">${ic('refresh', 14)} Use ${esc(t.label.toLowerCase())} agenda</button></div>` : ''}
  `, { sub: 'Numbered in the letter under “2. Meeting agenda”' })}
  ${signerCard(d, b, ed)}`;
}
/* ---------------- who signs a notice / prepares minutes ----------------
   One answer for the page, the preview and the PDF (docSigner). The writer can choose anyone on the committee, or
   type a name (body.signer = { uid, name, role }); otherwise it's the event meeting's director for its notice (when
   they're one of its writers), else the current Secretary (else the meeting's first writer). Issuing a notice or submitting minutes fixes it on the document, so the
   record keeps who signed even after the committee changes. Older documents without it show who issued them. */
function docDefaultSigner(d) {
  // An AGM's / EGM's minutes: the person chosen in its record's Sign-off (l-agm.js), if any.
  const am = d && d.type === 'minutes' && typeof agmMinutesMeeting === 'function' ? agmMinutesMeeting(d) : null;
  const rs = am && typeof agmSignerOf === 'function' ? agmSignerOf(agmRecord(am)) : null;
  return rs || docBaseSigner(d);
}
function docBaseSigner(d) {
  const sec = holdersOf('Secretary')[0], secretary = { uid: sec ? sec.id : '', name: sec ? sec.name : '', role: 'Secretary' };
  const m = d && d.linkId && (d.type === 'notice' || d.type === 'minutes') ? meetingById(d.linkId) : null;
  if (!m) return secretary;
  const writers = arr(d.type === 'notice' ? m.noticeWriters : m.minuteWriters).map(id => S.data.members.find(x => x.id === id)).filter(Boolean);
  const a = m.activityId ? S.data.activities.find(x => x.id === m.activityId) : null;
  const dir = a && a.director ? writers.find(x => x.id === a.director.uid && x.role !== 'Secretary') : null;
  if (dir && d.type === 'notice') return { uid: dir.id, name: dir.name, role: 'Event Director' };   // an event meeting's notice
  if (!writers.length || writers.some(x => x.role === 'Secretary')) return secretary;
  if (dir) return { uid: dir.id, name: dir.name, role: 'Event Director' };
  return { uid: writers[0].id, name: writers[0].name, role: docRoleFor(writers[0], d) };
}
function docRoleFor(member, d) {
  const m = d && d.linkId ? meetingById(d.linkId) : null;
  const a = m && m.activityId ? S.data.activities.find(x => x.id === m.activityId) : null;
  return a && a.director && a.director.uid === member.id && member.role !== 'Secretary' ? 'Event Director' : (member.role || 'Secretary');
}
function docSigner(d, body) {
  const b = body || (d && d.body) || {}, s = b.signer;
  if (s && typeof s === 'object') return { name: str(s.name).trim(), role: str(s.role).trim() || 'Secretary', chosen: true };   // chosen (a name still to type prints “(Name)”)
  if (d && ['submitted', 'checked', 'approved', 'issued'].includes(d.status) && d.preparedByName) return { name: d.preparedByName, role: d.preparedByRole || 'Secretary' };
  const def = docDefaultSigner(d);
  return { name: def.name, role: def.role };
}
function signerCard(d, b, ed) {
  const minutes = d.type === 'minutes', title = minutes ? 'Prepared by' : 'Signed by';
  const sg = docSigner(d, b), cur = b.signer && typeof b.signer === 'object' ? b.signer : null;
  const line = `<p class="doc-signer-line"${ed ? ' style="margin-top:12px"' : ''}>${esc(sg.name || '(Name)')}<br><span class="muted small">(${esc(sg.role)} of ${esc(CLUB_FULL)})</span></p>`;
  if (!ed) return secCard(title, sg.chosen ? 'Fixed' : 'Automatic', false, line);
  const def = docDefaultSigner(d), members = S.data.members.slice().sort((x, y) => str(x.name).localeCompare(str(y.name)));
  const sel = cur ? (cur.uid && members.some(m => m.id === cur.uid) ? cur.uid : 'other') : '';
  return secCard(title, 'Secretary', true, `<div class="form-grid">
      <div class="field full"><label for="doc-signer">${minutes ? 'Who prepared the minutes' : 'Who signs the letter'}</label>
        <select class="input" id="doc-signer" data-change="doc-signer">
          <option value=""${sel === '' ? ' selected' : ''}>Automatic: ${esc(def.name || 'the Secretary')} (${esc(def.role)})</option>
          ${members.map(m => `<option value="${esc(m.id)}"${sel === m.id ? ' selected' : ''}>${esc(m.name)} (${esc(m.role)})</option>`).join('')}
          <option value="other"${sel === 'other' ? ' selected' : ''}>Someone else…</option></select>
        <span class="help">Printed ${minutes ? 'under “Prepared by”' : 'under “Best regards,”'}. Automatic is ${typeof agmSignerChosen === 'function' && agmSignerChosen(d) ? `the one chosen in the ${esc(agmLabel(agmMinutesMeeting(d)))} record’s Sign-off` : `${d.linkId ? 'the meeting’s writer or ' : ''}the current Secretary`}; ${minutes ? 'submitting' : 'issuing'} fixes it on the document.</span></div>
      ${cur && sel === 'other' ? fIn('body.signer.name', 'Name', cur.name, { half: true, max: 80, req: true, rerender: true, ph: 'Full name' }) : ''}
      ${cur ? fIn('body.signer.role', 'Position', cur.role, { half: true, max: 60, rerender: true, ph: 'e.g. Secretary' }) : ''}
    </div>${line}`, { sub: 'Exactly as it prints' });
}
// How the person issuing a notice signs it: Secretary, or e.g. "Event Director" for an event meeting.
function signerRole(d) {
  if (DOC_PREP_ROLES.includes(myRole())) return 'Secretary';
  const m = d && d.linkId ? meetingById(d.linkId) : null;
  const a = m && m.activityId ? S.data.activities.find(x => x.id === m.activityId) : null;
  if (a && a.director && a.director.uid === S.me.uid) return 'Event Director';
  return myRole() || 'Secretary';
}
function secretaryName() { const s = holdersOf('Secretary')[0]; return s ? s.name : '(Secretary)'; }
// Before issuing a notice or submitting minutes: keep the signer shown on the page on the document.
function docFreezeSigner(d) {
  if (!S.doc || !d || !(d.type === 'notice' || d.type === 'minutes') || !docCan(d, 'body')) return;
  const b = S.doc.draft.body || (S.doc.draft.body = {});
  if (b.signer && typeof b.signer === 'object' && str(b.signer.name).trim()) return;
  const s = docDefaultSigner(d);
  if (!s.name) return;
  b.signer = { uid: s.uid || '', name: s.name, role: s.role };
  markDirty('body');
}

function quorumInfo(b) {
  const t = meetingTypeOf(b.meetingType);
  if (t.committee) {
    const roster = arr(b.attendance); const size = roster.length;
    const present = roster.filter(a => a && a.status === 'present').length;
    const need = Math.ceil(size * 2 / 3);
    return { ok: size > 0 ? present >= need : null, text: size ? `${present} of ${size} committee members present. Quorum is two-thirds of the Executive Committee (${need}), Art. 8.3.` : 'Add the committee to the attendance list to check quorum (two-thirds, Art. 8.3).' };
  }
  const active = num(b.activeMembers), present = num(b.membersPresent);
  const election = /elect/i.test(arr(b.rows).map(r => str(r && r.agenda)).join(' '));
  const egm = b.meetingType === 'egm';
  // AGM and EGM: one-half of the active members (Art. 8.1.1, 8.2; 9.1.3 when elections take place).
  const frac = 1 / 2;
  const rule = egm ? 'one-half of active members (Art. 8.2)' : election ? 'one-half of active members when elections take place (Art. 8.1.1, 9.1.3)' : 'one-half of active members (Art. 8.1.1)';
  // What happens without a quorum.
  const next = egm ? 'Without a quorum the EGM is cancelled (Art. 8.2).'
    : 'Without a quorum, call the AGM again 5 to 10 days later with the same agenda; it then goes ahead whoever attends (Art. 8.1.2).';
  if (!active) return { ok: null, text: `Enter the number of active members to check quorum: ${rule}.`, next };
  const need = Math.ceil(active * frac);
  return { ok: present >= need, text: `${present} of ${active} active members present. Quorum is ${rule}: ${need}.`, next };
}

const minutesOwner = (d) => { const m = d.linkId ? meetingById(d.linkId) : null; return m && arr(m.minuteWriters).length > 1 ? 'Minute takers' : 'Secretary'; };
function editMinutes(d) {
  const ed = docCan(d, 'body');
  const b = secSrc(d, 'body');
  const t = meetingTypeOf(b.meetingType);
  const att = arr(b.attendance), extras = arr(b.extras), rows = arr(b.rows);
  // An AGM's / EGM's minutes carry its record (l-agm.js): registration and quorum come from there, not typed twice.
  const am = typeof agmMinutesMeeting === 'function' ? agmMinutesMeeting(d) : null, ar = am ? agmMinRecord(d, am) : null;
  const q = !am ? quorumInfo(b) : ar ? agmQuorum(am, ar) : { ok: null, text: ar === undefined ? 'Loading the record…' : `Record registration and quorum in the ${agmLabel(am)} record below; they print in these minutes.` };
  const statusSel = (i, v) => ed ? `<select class="input input-sm" id="${fid('body.attendance.' + i + '.status')}" data-bind="body.attendance.${i}.status" data-change="doc-rerender">
      <option value="present" ${v === 'present' ? 'selected' : ''}>Present</option><option value="apology" ${v === 'apology' ? 'selected' : ''}>Absent with apology</option><option value="absent" ${v === 'absent' ? 'selected' : ''}>Absent</option></select>`
    : `<span class="chip ${v === 'present' ? 'chip-approved' : v === 'apology' ? 'chip-pending' : 'chip-rejected'}">${v === 'present' ? 'Present' : v === 'apology' ? 'Apology' : 'Absent'}</span>`;
  return `
  ${secCard('Meeting', 'Secretary', ed, `<div class="form-grid">
    ${meetingTypeSelect('body.meetingType', b.meetingType, !ed)}
    ${fIn('body.meetingName', 'Name of the meeting', b.meetingName, { ro: !ed, half: true, req: true })}
    ${fIn('body.date', 'Date', b.date, { ro: !ed, type: 'date', half: true, req: true })}
    ${fIn('body.time', 'Time', b.time, { ro: !ed, type: 'time', half: true })}
    ${fIn('body.venue', 'Venue', b.venue, { ro: !ed })}
  </div>`)}
  ${secCard('Attendance', minutesOwner(d), ed, `
    <div class="notice ${q.ok === false ? '' : 'info'}" style="margin-bottom:12px">${ic(q.ok === false ? 'alert' : q.ok ? 'check' : 'info', 17)}<div>${q.ok === false ? '<b>No quorum.</b> ' : q.ok ? '<b>Quorum met.</b> ' : ''}${esc(q.text)}${q.ok === false && q.next ? ` ${esc(q.next)}` : ''}</div></div>
    ${!t.committee && !am ? `<div class="form-grid" style="margin-bottom:14px">${fIn('body.activeMembers', 'Active members in the club', b.activeMembers, { ro: !ed, half: true, num: true, type: 'number', rerender: true, help: typeof clmCountHint === 'function' ? clmCountHint(b.date, 'clm-use-doc', b.activeMembers) : '' })}${fIn('body.membersPresent', 'Members present', b.membersPresent, { ro: !ed, half: true, num: true, type: 'number', rerender: true })}</div>` : ''}
    ${att.length ? `<div class="att-list">${att.map((a, i) => `<div class="att-row"><div style="min-width:0"><b>${esc(str(a.name))}</b><div class="small muted">${esc(str(a.position))}</div></div>${statusSel(i, a.status)}${ed ? rowBtns('body.attendance', i, att.length) : ''}</div>`).join('')}</div>` : `<p class="muted small">No committee members listed.</p>`}
    ${ed ? `<div class="row row-wrap" style="margin:10px 0 4px"><button type="button" class="btn btn-subtle btn-sm" data-act="doc-load-roster">${ic('users', 14)} ${att.length ? 'Reload' : 'Load'} committee list</button></div>` : ''}
    <div class="label" style="margin-top:14px">Others in attendance <span class="muted" style="font-weight:500">(e.g. the Advisor, guests)</span></div>
    ${extras.map((x, i) => ed ? `<div class="mini-row"><input class="input" id="${fid('body.extras.' + i + '.name')}" data-bind="body.extras.${i}.name" value="${esc(str(x.name))}" placeholder="Name" maxlength="80"><input class="input" id="${fid('body.extras.' + i + '.position')}" data-bind="body.extras.${i}.position" value="${esc(str(x.position))}" placeholder="Position, e.g. Advisor" maxlength="80">${rowBtns('body.extras', i, extras.length)}</div>` : `<div class="small">${esc(str(x.name))} (${esc(str(x.position))})</div>`).join('') || (ed ? '' : '<p class="small muted">None</p>')}
    ${ed ? `<div style="margin-top:8px">${addRowBtn('body.extras', 'person', 'Add person')}</div>` : ''}
  `, { sub: 'Prints as “In Attendance” and “Absent with Apologies”' })}
  ${am ? agmMinutesCard(d, am) : ''}
  ${secCard('Agenda & discussion', minutesOwner(d), ed, `
    <div class="mrows">${rows.map((r, i) => `<div class="mrow"><span class="n">${i + 1}</span>
      ${ed ? `<input class="input" id="${fid('body.rows.' + i + '.agenda')}" data-bind="body.rows.${i}.agenda" value="${esc(str(r.agenda))}" placeholder="Agenda" maxlength="200">
      <textarea class="input" id="${fid('body.rows.' + i + '.details')}" data-bind="body.rows.${i}.details" rows="3" maxlength="3000" placeholder="Details / decisions: one point per line (each prints with a dash)">${esc(str(r.details))}</textarea>
      <input class="input" id="${fid('body.rows.' + i + '.actionBy')}" data-bind="body.rows.${i}.actionBy" value="${esc(str(r.actionBy))}" placeholder="Action by" maxlength="120">
      ${rowBtns('body.rows', i, rows.length, { move: true })}`
      : `<b>${esc(str(r.agenda))}</b><div class="prose-ro">${esc(str(r.details)) || '<span class="muted">—</span>'}</div><div class="small">${str(r.actionBy) ? 'Action by: ' + esc(str(r.actionBy)) : ''}</div>`}</div>`).join('')}</div>
    ${ed ? `<div class="row row-wrap" style="margin-top:10px">${addRowBtn('body.rows', 'minrow', 'Add agenda item')}
      <button type="button" class="btn btn-ghost btn-sm" data-act="doc-matters-arising">${ic('undo', 14)} Insert action items from previous minutes</button>
      <button type="button" class="btn btn-ghost btn-sm" data-act="doc-rows-from-notice">${ic('mail', 14)} Use agenda from the notice</button></div>` : ''}
  `, { sub: 'Follow up the action items from the last meeting under “Matters arising” (Art. 6.3.7)' })}
  ${secCard('Close of meeting', 'Secretary', ed, `<div class="form-grid">
    ${fIn('body.adjournedAt', 'Meeting adjourned at', b.adjournedAt, { ro: !ed, type: 'time', half: true })}
    ${fIn('body.nextMeeting', 'Next meeting on', b.nextMeeting, { ro: !ed, half: true, ph: 'e.g. Friday, 16 October 2026, 8:00 pm' })}
  </div>`)}
  ${signerCard(d, b, ed)}`;
}

function financeEditor(d, isReport) {
  const ed = docCan(d, 'finance');
  const f = secSrc(d, 'finance');
  const tot = financeTotals(f);
  const table = (key, title) => {
    const rows = arr(f[key]);
    return `<div class="fin-table"><div class="fin-head"><span>${title}</span><span>Amount/Unit (RM)</span><span>Quantity</span><span>Total (RM)</span><span></span></div>
      ${rows.map((r, i) => ed ? `<div class="fin-row">
        <input class="input" id="${fid(`finance.${key}.${i}.item`)}" data-bind="finance.${key}.${i}.item" value="${esc(str(r.item))}" placeholder="Item" maxlength="120">
        <input class="input" id="${fid(`finance.${key}.${i}.unit`)}" data-bind="finance.${key}.${i}.unit" data-num="1" type="number" step="0.01" min="0" value="${esc(str(r.unit))}" placeholder="0.00">
        <input class="input" id="${fid(`finance.${key}.${i}.qty`)}" data-bind="finance.${key}.${i}.qty" data-num="1" type="number" step="1" min="0" value="${esc(str(r.qty))}" placeholder="0">
        <span class="fin-total" data-line="${key}.${i}">${money(tot.line(r))}</span>${rowBtns('finance.' + key, i, rows.length)}</div>`
      : `<div class="fin-row ro"><span>${esc(str(r.item))}</span><span>${money(r.unit)}</span><span>${esc(str(r.qty))}</span><span class="fin-total">${money(tot.line(r))}</span><span></span></div>`).join('') || `<div class="fin-empty muted small">No ${title.toLowerCase()} lines${ed ? ' yet' : ''}.</div>`}
      <div class="fin-foot"><span>Grand total</span><b data-sum="${key}">RM ${money(key === 'expenses' ? tot.exp : tot.inc)}</b></div>
      ${ed ? `<div style="margin-top:8px">${addRowBtn('finance.' + key, 'money', 'Add ' + title.toLowerCase() + ' line')}</div>` : ''}</div>`;
  };
  const fin = d.finance || {};
  const proposal = isReport && d.linkId ? docsFor(d.linkId, 'proposal')[0] : null;
  return secCard(isReport ? 'Part C: Financial report' : 'Part C: Budget', 'Treasurer', ed, `
    ${OFFLINE_MODE ? `<div class="notice info" style="margin-bottom:12px">${ic('wallet', 17)}<div>Usually filled in by the Treasurer. Type the figures here, or send this document to the Treasurer with <b>Send / save file</b> and open the file they send back.</div></div>` : fin.done ? `<div class="notice info" style="margin-bottom:12px">${ic('check', 17)}<div>Marked complete by <b>${esc(fin.doneByName || 'Treasurer')}</b> on ${esc(fmtStamp(fin.doneAt))}.</div></div>`
      : `<div class="notice" style="margin-bottom:12px">${ic('clock', 17)}<div>${ed ? 'When the figures are final, press <b>Mark Part C complete</b>. The Secretary can’t submit until you do.' : 'Waiting for the Treasurer to fill in and complete this part. It must be complete before the document can be submitted.'}</div></div>`}
    ${table('expenses', 'Expenditure')}
    ${table('income', 'Income')}
    ${isReport ? `<div class="fin-balance"><div><span>Total income</span><b data-bal="inc">RM ${money(tot.inc)}</b></div><div><span>Total expenses</span><b data-bal="exp">RM ${money(tot.exp)}</b></div><div class="net"><span>Net Profit/(Net Loss)</span><b data-bal="net">${tot.net < 0 ? '(RM ' + money(-tot.net) + ')' : 'RM ' + money(tot.net)}</b></div></div>` : ''}
    ${ed && !OFFLINE_MODE ? `<div class="row row-wrap" style="margin-top:14px">
      ${fin.done ? `<button type="button" class="btn btn-ghost btn-sm" data-act="doc-fin-done" data-done="0">${ic('undo', 14)} Reopen Part C</button>` : `<button type="button" class="btn btn-primary btn-sm" data-act="doc-fin-done" data-done="1">${ic('check', 14)} Mark Part C complete</button>`}
      ${proposal && arr((proposal.finance || {}).expenses).length + arr((proposal.finance || {}).income).length ? `<button type="button" class="btn btn-ghost btn-sm" data-act="doc-copy-budget" data-from="${esc(proposal.id)}">${ic('copy', 14)} Copy lines from the proposal budget</button>` : ''}</div>` : ''}
  `, { sub: isReport ? 'Income and expenses of this activity (Art. 6.4.2)' : 'Anticipated fund requests for this activity' });
}

function editProposal(d) {
  const ed = docCan(d, 'body');
  const b = secSrc(d, 'body');
  const g = arr(b.guests), li = b.liaison || {};
  return `
  ${secCard('Part A: Overview', 'Secretary', ed, `<div class="form-grid">
    <div class="field full"><span class="label">Club & Society</span><div class="ro-val">${esc(CLUB_FULL)}</div></div>
    ${typeof docCollabField === 'function' ? docCollabField(b, ed) : ''}
    ${fIn('body.activityName', 'Activity name', b.activityName, { ro: !ed, req: true })}
    ${fIn('body.dateTime', 'Date & time', b.dateTime, { ro: !ed, half: true, ph: 'e.g. Monday, 5 October 2026, 7:30 pm – 10:00 pm' })}
    ${fIn('body.venue', 'Venue', b.venue, { ro: !ed, half: true })}
    ${fArea('body.purpose', 'Purpose', b.purpose, { ro: !ed, hint: 'How this activity is related to the I.A.C.T.G. core value' })}
    ${fArea('body.outcome', 'Expected outcome', b.outcome, { ro: !ed })}
    ${fIn('body.audience', 'Target participants / audience', b.audience, { ro: !ed, half: true })}
    ${fIn('body.estimate', 'Estimated no. of persons involved', b.estimate, { ro: !ed, half: true, max: 40 })}
  </div>`)}
  ${typeof docSdgCard === 'function' ? docSdgCard(d, b, ed) : typeof docEsgCard === 'function' ? docEsgCard(d, b, ed) : ''}
  ${secCard('Additional guests/visitors (external parties)', 'Secretary', ed, `
    ${g.map((x, i) => ed ? `<div class="mini-row three"><input class="input" id="${fid(`body.guests.${i}.name`)}" data-bind="body.guests.${i}.name" value="${esc(str(x.name))}" placeholder="Name" maxlength="80"><input class="input" id="${fid(`body.guests.${i}.org`)}" data-bind="body.guests.${i}.org" value="${esc(str(x.org))}" placeholder="Organization" maxlength="120"><input class="input" id="${fid(`body.guests.${i}.position`)}" data-bind="body.guests.${i}.position" value="${esc(str(x.position))}" placeholder="Position" maxlength="80">${rowBtns('body.guests', i, g.length)}</div>`
      : `<div class="small">${i + 1}. ${esc(str(x.name))} · ${esc(str(x.org))} · ${esc(str(x.position))}</div>`).join('') || '<p class="small muted">None. Leave empty if there are no external guests.</p>'}
    ${ed ? `<div style="margin-top:8px">${addRowBtn('body.guests', 'guest', 'Add guest')}</div>` : ''}
    <p class="small muted" style="margin-top:10px">Invitations to a VIP who is a politician or minister are signed by the Principal. Invitations to guest speakers from an academic school are signed by the Head of School.</p>
  `)}
  ${secCard('Part B: Activity committee details', 'Secretary', ed, `<div class="form-grid">
    <p class="small muted full">The main liaison person for this activity.</p>
    ${fIn('body.liaison.name', 'Name', li.name, { ro: !ed, half: true })}
    ${fIn('body.liaison.studentId', 'Student ID', li.studentId, { ro: !ed, half: true, max: 30 })}
    ${fIn('body.liaison.email', 'Email', li.email, { ro: !ed, half: true, type: 'email', max: 120 })}
    ${fIn('body.liaison.contact', 'Contact number', li.contact, { ro: !ed, half: true, max: 30 })}
    ${fIn('body.liaison.position', 'Position', li.position, { ro: !ed, half: true, max: 80 })}
    ${ed ? `<div class="field"><label for="liaison-pick">Fill from committee</label><select class="input" id="liaison-pick" data-change="doc-liaison"><option value="">Choose…</option>${committeeSorted().map(m => `<option value="${esc(m.id)}">${esc(m.name)} · ${esc(m.role)}</option>`).join('')}</select></div>` : ''}
  </div>`)}
  ${financeEditor(d, false)}
  ${OFFLINE_MODE ? '' : secCard('Part D: Confirmation and approval', 'Advisor & Student Affairs', false, `
    <p>${d.status === 'approved' ? `Confirmed by <b>${esc(d.approvedByName)}</b> (Advisor) on ${esc(fmtStamp(d.approvedAt))}.${d.approveNote ? ` Remarks: “${esc(d.approveNote)}”` : ''}` : 'The Advisor confirms this in the Hub. Their name, the date and any remarks print in Part D.'}</p>
    <p class="small muted" style="margin-top:6px">The “Approved by Club and Society Unit” box is left blank for Student Affairs to sign.</p>`)}`;
}

function ratingPills(path, val, ro) {
  return `<div class="rating-pills" role="radiogroup">${[1, 2, 3, 4, 5].map(n => ro
    ? `<span class="rp ${num(val) === n ? 'on' : ''}">${n}</span>`
    : `<button type="button" class="rp ${num(val) === n ? 'on' : ''}" data-act="doc-rate" data-path="${path}" data-n="${n}" role="radio" aria-checked="${num(val) === n}" title="${RATING_LABELS[n - 1]}">${n}</button>`).join('')}</div>`;
}

function editReport(d) {
  const ed = docCan(d, 'body');
  const b = secSrc(d, 'body');
  const edM = docCan(d, 'media');
  const m = secSrc(d, 'media');
  const r = b.reflection || {};
  return `
  ${secCard('Part A: Overview', 'Secretary', ed, `<div class="form-grid">
    <div class="field full"><span class="label">Club & Society</span><div class="ro-val">${esc(CLUB_FULL)}</div></div>
    ${typeof docCollabField === 'function' ? docCollabField(b, ed) : ''}
    ${fIn('body.activityName', 'Activity name', b.activityName, { ro: !ed, req: true })}
    ${fIn('body.dateTime', 'Date & time', b.dateTime, { ro: !ed, half: true })}
    ${fIn('body.venue', 'Venue', b.venue, { ro: !ed, half: true })}
  </div>`)}
  ${secCard('Part B: Activity summary', 'Secretary', ed, `<div class="form-grid">
    ${fArea('body.objective', 'Objective of the activity', b.objective, { ro: !ed, rows: 3 })}
    ${fArea('body.overview', 'Overview of the activity', b.overview, { ro: !ed })}
    ${fArea('body.highlights', 'Highlights / accomplishments', b.highlights, { ro: !ed, rows: 3 })}
    ${fArea('body.challenge', 'Challenge', b.challenge, { ro: !ed, rows: 3 })}
    ${fArea('body.solution', 'Solution', b.solution, { ro: !ed, rows: 3 })}
    ${fArea('body.comments', 'Additional comments', b.comments, { ro: !ed, rows: 2 })}
  </div>`)}
  ${typeof docSdgCard === 'function' ? docSdgCard(d, b, ed) : ''}
  ${financeEditor(d, true)}
  ${secCard('Part D: Reflection', 'Secretary', ed, `
    <p class="small muted" style="margin-bottom:10px">1 Strongly disagree · 2 Disagree · 3 Neutral · 4 Agree · 5 Strongly agree</p>
    ${REFLECTION_QS.map(([k, q]) => `<div class="refl-row"><span>${esc(q)}</span>${ratingPills('body.reflection.' + k, r[k], !ed)}</div>`).join('')}`)}
  ${secCard('Part E: Lesson learnt', 'Secretary', ed, `<div class="form-grid">
    ${fArea('body.skills', 'Technical or soft skills the team learned through this activity', b.skills, { ro: !ed })}
    ${fArea('body.lessons', 'Valuable lessons learned', b.lessons, { ro: !ed, hint: 'Relate the experience to the I.A.C.T.G. core value' })}
  </div>`)}
  ${secCard('Part F: Short write-up and photos', 'Secretary, Photography & Videography', edM, `<div class="form-grid">
    <p class="small muted full">For posting on social media. Date, time, venue and objective are taken from Parts A and B.</p>
    ${fIn('media.participants', 'No. of participants', m.participants, { ro: !edM, half: true, max: 40 })}
    ${fIn('media.guests', 'Special guest(s)', m.guests, { ro: !edM, half: true })}
    ${fArea('media.elaboration', 'Elaboration on the event', m.elaboration, { ro: !edM })}
    ${fIn('media.photosLink', 'Photos: Google Drive link', m.photosLink, { ro: !edM, type: 'url', max: 500, ph: 'https://drive.google.com/…' })}
  </div>`, { sub: 'Photography and Videography Exco can fill this in (Multimedia duties, Art. 6.6.2–6.6.4)' })}`;
}

/* ---------------- document page ---------------- */
function renderDocPage() {
  const d = docById(S.docId);
  if (!d) return pageHead('Document not found', 'It may have been deleted.', `<button class="btn btn-ghost" data-act="nav" data-view="documents">${ic('chevL', 16)} Documents</button>`);
  if (!S.doc || S.doc.id !== d.id) S.doc = { id: d.id, draft: clone({ linkId: d.linkId || null, body: d.body || {}, finance: d.finance || {}, media: d.media || {} }), snap: clone({ body: d.body || {}, finance: d.finance || {}, media: d.media || {} }), dirty: false, secs: new Set(), base: num(d.updatedAt) };
  syncDocDraft(d);
  if (OFFLINE_MODE) return renderOfflineDocPage(d);
  const T = DOC_TYPES[d.type];
  const link = linkedItem(d);
  const anyEdit = docCan(d, 'body') || docCan(d, 'finance') || docCan(d, 'media');
  const steps = docSteps(d);
  const acts = [];
  const tKey = templateKeyFor({ ...d, body: secSrc(d, 'body') }), tUrl = clubLinks()[tKey];
  if (isHttps(tUrl)) acts.push(extLink(tUrl, 'Official template', { cls: 'btn btn-ghost', icon: 'link', size: 16 }));
  acts.push(`<button class="btn btn-ghost" data-act="doc-preview">${ic('printer', 16)} Preview & PDF</button>`);
  if (anyEdit && typeof drDocBtn === 'function') acts.push(drDocBtn(d));   // read a paper or a file into it (c7-docread.js)
  if (anyEdit) acts.push(`<button class="btn ${S.doc.dirty ? 'btn-primary' : 'btn-ghost'}" data-act="doc-save" data-save-btn>${ic('check', 16)} ${S.doc.dirty ? 'Save changes' : 'Saved'}</button>`);
  if (docCan(d, 'issue')) acts.push(`<button class="btn btn-primary" data-act="doc-issue">${ic('send', 16)} Issue notice</button>`);
  if (docCan(d, 'revise')) acts.push(`<button class="btn btn-ghost" data-act="doc-revise">${ic('undo', 16)} Revise</button>`);
  if (docCan(d, 'submit')) acts.push(`<button class="btn btn-primary" data-act="doc-submit" ${financeReady(d) ? '' : 'disabled title="Waiting for the Treasurer to complete Part C"'}>${ic('send', 16)} Submit to President</button>`);
  if (docCan(d, 'withdraw')) acts.push(`<button class="btn btn-ghost" data-act="doc-withdraw">${ic('undo', 16)} Withdraw</button>`);
  if (docCan(d, 'check')) acts.push(`<button class="btn btn-approve" data-act="doc-check">${ic('check', 16)} ${d.type === 'report' ? 'Verify' : d.type === 'proposal' ? 'Approve' : 'Mark checked'}</button>`);
  if (docCan(d, 'return')) acts.push(`<button class="btn btn-danger" data-act="doc-return">Return</button>`);
  if (docCan(d, 'reopen')) acts.push(`<button class="btn btn-ghost" data-act="doc-reopen">${ic('edit', 16)} Allow changes</button>`);
  if (docCan(d, 'approve')) acts.push(`<button class="btn btn-approve" data-act="doc-approve">${ic('check', 16)} ${d.type === 'proposal' ? 'Confirm' : d.type === 'report' ? 'Mark reviewed' : 'Approve'}</button>`);

  const body = d.type === 'notice' ? editNotice(d) : d.type === 'minutes' ? editMinutes(d) : d.type === 'proposal' ? editProposal(d) : editReport(d);
  const remoteNote = S.doc.dirty && S.doc.remote
    ? `<div class="notice info" style="margin-bottom:14px">${ic('info', 17)}<div>${esc(S.doc.remote.by || 'Someone')} updated this document at ${esc(fmtStamp(S.doc.remote.at))}. Parts you haven\u2019t changed are shown live; save to keep your own changes.</div></div>` : '';
  return `
  <div class="doc-top"><button class="link-btn small" data-act="nav" data-view="documents">${ic('chevL', 14)} Documents</button></div>
  <div class="page-head" style="margin-bottom:14px"><div>
    <div class="row row-wrap" style="gap:8px;margin-bottom:6px"><span class="kind-tag">${esc(T.label)}</span>${docChip(d)}${d.type === 'notice' && d.status === 'issued' && isShortNotice(d) ? '<span class="chip chip-rejected plain">Short notice</span>' : ''}</div>
    <h1>${esc(docTitleFrom(d.type, secSrc(d, 'body')))}</h1>
    <p>${link ? `For the ${T.link} <button class="link-btn" data-act="${T.link === 'meeting' ? 'open-meeting' : 'open-activity'}" data-id="${esc(link.id)}">${esc(link.title)}</button>${(link.date || link.proposedDate) ? ' on ' + esc(fmtDate(link.date || link.proposedDate, { long: true })) : ''}` : 'Not linked to ' + (T.link === 'activity' ? 'an activity' : 'a meeting')}${typeof dlCan === 'function' && dlCan(d) ? ` <button class="link-btn small" data-act="doc-link" data-id="${esc(d.id)}" data-doc-relink>${ic('link', 12)} ${link ? 'Change' : 'Link to ' + (T.link === 'activity' ? 'an activity' : 'a meeting')}</button>` : ''}${d.createdByName ? ` · started by ${esc(d.createdByName)}` : ''}</p>
  </div><div class="page-actions">${acts.join('')}</div></div>
  <div class="stepper">${steps.map((s, i) => `<div class="step ${s.done ? 'done' : ''} ${s.parallel ? 'par' : ''}"><span class="dot">${s.done ? ic('check', 12) : i + 1}</span><div><b>${esc(s.label)}</b><div class="small muted">${s.done ? esc(s.done.who || '') + (s.done.role && s.done.role !== 'President' ? ' (' + esc(s.done.role) + ')' : '') + ' · ' + esc(fmtStamp(s.done.when)) : 'Not yet'}</div></div></div>`).join('')}</div>
  ${typeof docReopened === 'function' && docReopened(d) ? docReopenNote(d) : d.status === 'returned' ? `<div class="review-note rejected" style="margin:0 0 14px">${ic('undo', 14)} <b style="display:inline">Returned by ${esc(d.returnedByName || '')}${d.returnedByRole ? ' (' + esc(d.returnedByRole) + ')' : ''} · ${esc(fmtStamp(d.returnedAt))}</b><div style="margin-top:4px">${esc(d.returnNote || '')}</div></div>` : ''}
  ${typeof docReopenHistory === 'function' ? docReopenHistory(d) : ''}
  ${d.status === 'approved' && d.approveNote && d.type !== 'proposal' ? `<div class="review-note approved" style="margin:0 0 14px"><b>Advisor’s remarks</b>${esc(d.approveNote)}</div>` : ''}
  ${!anyEdit && (d.status === 'draft' || d.status === 'returned') ? `<div class="notice info" style="margin-bottom:14px">${ic('lock', 17)}<div>You can view this document. ${d.type === 'minutes' || d.type === 'notice' ? 'The Secretary (or the writer the meeting assigns) prepares it.' : 'The Secretary prepares it; the Treasurer fills in Part C.'}</div></div>` : ''}
  ${d.type === 'minutes' && docCan(d, 'body') ? `<div class="notice info" style="margin-bottom:14px">${ic('clock', 17)}<div><b>Live minutes.</b> Your typing saves automatically every few seconds, and merges with other minute takers working at the same time.</div></div>` : ''}
  ${remoteNote}
  <div class="stack doc-form">${body}</div>
  ${docCan(d, 'delete') ? `<div style="margin-top:22px"><button class="btn btn-danger btn-sm" data-act="doc-delete">${ic('trash', 14)} Delete document</button></div>` : ''}`;
}
function isShortNotice(d) {
  const b = d.body || {};
  if (!d.issuedAt || !/^\d{4}-\d{2}-\d{2}$/.test(str(b.date))) return false;
  return toDateStr(new Date(d.issuedAt)) > addDays(b.date, -7);
}

/* ---------------- documents list ---------------- */
function docNeedsMe(d) {
  if (!S.me || isCrew()) return false;
  if (isAdmin()) return docCan(d, 'approve') && d.status === 'checked';
  const role = myRole();
  if (DOC_PREP_ROLES.includes(role) || isDocWriter(d)) return d.status === 'draft' || d.status === 'returned';
  if (DOC_FINANCE_ROLES.includes(role)) return (d.type === 'proposal' || d.type === 'report') && (d.status === 'draft' || d.status === 'returned') && !(d.finance || {}).done;
  if (DOC_CHECK_ROLES.includes(role)) return docCan(d, 'check');
  if (DOC_MEDIA_ROLES.includes(role)) return d.type === 'report' && (d.status === 'draft' || d.status === 'returned') && !str((d.media || {}).photosLink);
  return false;
}
function docRow(d, o = {}) {
  const T = DOC_TYPES[d.type];
  const b = d.body || {};
  const when = docDate(d);
  return `<button class="li li-click" data-act="open-doc" data-id="${esc(d.id)}">
    <span class="role-ic" style="width:36px;height:36px">${ic(T.icon, 17)}</span>
    <div class="li-main"><div class="li-title">${esc(d.title || docTitleFrom(d.type, b))}</div>
      <div class="li-sub">${esc([T.label, when ? fmtDate(when) : '', o.reason || ('updated ' + fmtStamp(d.updatedAt) + (d.lastEditedByName ? ' by ' + d.lastEditedByName : ''))].filter(Boolean).join(' · '))}</div></div>
    <div class="li-side">${d.type === 'notice' && d.status === 'issued' && isShortNotice(d) ? '<span class="chip chip-rejected plain">Short notice</span>' : ''}${docChip(d)}</div></button>`;
}
function renderDocuments() {
  if (OFFLINE_MODE) return renderOfflineDocuments();
  const f = S.docFilter || (S.docFilter = { type: 'all', mine: false });
  let list = S.data.documents.slice();
  if (f.type !== 'all') list = list.filter(d => d.type === f.type);
  if (f.mine) list = list.filter(docNeedsMe);
  list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const counts = { all: S.data.documents.length };
  Object.keys(DOC_TYPES).forEach(k => { counts[k] = S.data.documents.filter(d => d.type === k).length; });
  const mineCount = S.data.documents.filter(docNeedsMe).length;
  return pageHead('Documents', 'Notices of meeting, minutes, activity proposals and reports, laid out like the Student Affairs templates. Start them from a meeting or an activity; open one to preview it or save it as a PDF.',
    canPrepareDocs() ? `<button class="btn btn-primary" data-act="new-doc">${ic('plus', 16)} New document</button>` : '') +
    `${renderDocTodos()}
    <div style="margin-top:16px">${referencesCard()}</div>
    <div class="row row-wrap" style="margin:18px 0 14px">
      <div class="seg" role="tablist">${[['all', 'All'], ['notice', 'Notices'], ['minutes', 'Minutes'], ['proposal', 'Proposals'], ['report', 'Reports']].map(([k, l]) => `<button class="${f.type === k ? 'on' : ''}" data-act="doc-filter" data-type="${k}">${l} <span class="muted">${counts[k]}</span></button>`).join('')}</div>
      <label class="check small"><input type="checkbox" data-change="doc-mine" ${f.mine ? 'checked' : ''}> Needs my action (${mineCount})</label>
    </div>
    <div class="card"><div class="list">${list.length ? list.map(d => docRow(d)).join('') : emptyState('docs', f.mine ? 'Nothing needs your action' : 'No documents yet', canPrepareDocs() ? 'Start one here, or from a meeting or event.' : 'The Secretary’s documents will appear here.')}</div></div>`;
}

/* ---------------- to-do lists per role ---------------- */
function docTodos() {
  const T = todayStr();
  const out = [];
  if (!S.me || isCrew()) return out;
  const role = myRole(), admin = isAdmin(), uid = S.me.uid;
  const secretary = admin || DOC_PREP_ROLES.includes(role);
  const live = S.data.meetings.filter(m => m.status !== 'cancelled');
  // Notices of meeting I write (7 days' notice, Art. 7.1.2 / 7.3.2)
  live.filter(m => m.date >= T && (secretary || arr(m.noticeWriters).includes(uid))).sort(byDateTime).forEach(m => {
    const n = docsFor(m.id, 'notice')[0];
    if (n && n.status === 'issued') return;
    const due = addDays(m.date, -7); const late = due < T;
    out.push({ icon: 'mail', title: `Notice of meeting: ${m.title}`, sub: `${late ? 'Overdue: should have gone out by ' : 'Issue by '}${fmtDate(due)} (meeting ${fmtDate(m.date)}) · Art. 7.3.2`, hot: late, act: n ? `data-act="open-doc" data-id="${esc(n.id)}"` : `data-act="create-doc" data-type="notice" data-link="${esc(m.id)}"`, cta: n ? 'Open draft' : 'Create' });
  });
  // Minutes I take
  live.filter(m => m.date <= T && m.date >= addDays(T, -60) && (secretary || arr(m.minuteWriters).includes(uid))).sort((a, b) => byDateTime(b, a)).forEach(m => {
    const mn = docsFor(m.id, 'minutes')[0];
    if (mn && mn.status !== 'draft' && mn.status !== 'returned') return;
    out.push({ icon: 'file', title: `Minutes: ${m.title}`, sub: `${m.date === T ? 'Today' : 'Held ' + fmtDate(m.date)}${mn ? ' · ' + docStatusLabel(mn) : ''}`, act: mn ? `data-act="open-doc" data-id="${esc(mn.id)}"` : `data-act="create-doc" data-type="minutes" data-link="${esc(m.id)}"`, cta: mn ? 'Continue' : 'Start' });
  });
  if (secretary) {
    live.filter(m => m.meetingType === 'agm' && m.date < T && m.date >= addDays(T, -14)).forEach(m => {
      out.push({ icon: 'alert', hot: true, title: 'Submit AGM minutes and the Clubs & Societies Renewal Form', sub: `To Student Affairs by ${fmtDate(addDays(m.date, 14))} (within 2 weeks of the AGM, Art. 10.3.1)`, act: `data-act="open-meeting" data-id="${esc(m.id)}"`, cta: 'View AGM' });
    });
    S.data.activities.filter(a => a.stage === 'planning' && !docsFor(a.id, 'proposal').length).forEach(a => {
      out.push({ icon: 'send', title: `Activity proposal: ${a.title}`, sub: `${a.date ? 'Event ' + fmtDate(a.date) + ' · ' : ''}the Advisor needs 7 days’ notice of activities (Art. 13.3)`, act: `data-act="create-doc" data-type="proposal" data-link="${esc(a.id)}"`, cta: 'Create' });
    });
    S.data.activities.filter(a => a.stage === 'held').forEach(a => {
      const r = docsFor(a.id, 'report')[0];
      if (r && r.status !== 'draft' && r.status !== 'returned') return;
      out.push({ icon: 'docs', title: `Activity report: ${a.title}`, sub: `Held ${a.date ? fmtDate(a.date) : ''}${r ? ' · ' + docStatusLabel(r) : ''}`, act: r ? `data-act="open-doc" data-id="${esc(r.id)}"` : `data-act="create-doc" data-type="report" data-link="${esc(a.id)}"`, cta: r ? 'Continue' : 'Start' });
    });
  }
  S.data.documents.filter(d => d.status === 'returned' && (secretary || isDocWriter(d))).forEach(d => out.unshift({ icon: 'undo', hot: true, title: `${typeof docReopened === 'function' && docReopened(d) ? 'Open for changes' : 'Returned'}: ${d.title}`, sub: `${d.returnedByName || ''}: “${str(d.returnNote).slice(0, 90)}”`, act: `data-act="open-doc" data-id="${esc(d.id)}"`, cta: 'Fix' }));
  if (DOC_FINANCE_ROLES.includes(role)) S.data.documents.filter(d => (d.type === 'proposal' || d.type === 'report') && (d.status === 'draft' || d.status === 'returned') && !(d.finance || {}).done)
    .forEach(d => out.push({ icon: 'wallet', title: `Part C for ${d.title}`, sub: d.type === 'proposal' ? 'Fill in the budget, then mark it complete' : 'Fill in the actual income and spending, then mark it complete', act: `data-act="open-doc" data-id="${esc(d.id)}"`, cta: 'Fill in' }));
  if (DOC_CHECK_ROLES.includes(role)) S.data.documents.filter(d => docCan(d, 'check'))
    .forEach(d => out.push({ icon: 'approvals', hot: true, title: `${d.type === 'report' ? 'Verify' : d.type === 'proposal' ? 'Approve' : 'Check'}: ${d.title}`, sub: `Submitted by ${d.preparedByName || 'the Secretary'} · ${fmtStamp(d.preparedAt)}`, act: `data-act="open-doc" data-id="${esc(d.id)}"`, cta: 'Review' }));
  if (DOC_MEDIA_ROLES.includes(role)) S.data.documents.filter(d => d.type === 'report' && (d.status === 'draft' || d.status === 'returned') && !str((d.media || {}).photosLink))
    .forEach(d => out.push({ icon: 'camera', title: `Photos for ${d.title}`, sub: 'Add the Google Drive link and a short write-up (Part F)', act: `data-act="open-doc" data-id="${esc(d.id)}"`, cta: 'Add' }));
  if (admin) S.data.documents.filter(d => d.status === 'checked').forEach(d => out.push({ icon: 'approvals', hot: true, title: `${d.type === 'proposal' ? 'Confirm' : d.type === 'report' ? 'Review' : 'Approve'}: ${d.title}`, sub: `${d.type === 'report' ? 'Verified' : d.type === 'proposal' ? 'Approved' : 'Checked'} by ${d.checkedByName || 'the President'}`, act: `data-act="open-doc" data-id="${esc(d.id)}"`, cta: 'Review' }));
  return out;
}
function renderDocTodos(limit = 8, o = {}) {
  const list = docTodos();
  if (!list.length && o.hideEmpty) return '';
  return `<div class="card"><div class="card-head"><div><h3>${o.title || 'Document to-do'}</h3><div class="sub">${o.sub || 'Worked out from meetings, activities and documents waiting for you'}</div></div>${o.link ? `<button class="btn btn-subtle btn-sm" data-act="nav" data-view="documents">All documents</button>` : ''}</div>
    <div class="list">${list.length ? list.slice(0, limit).map(t => `<div class="li"><span class="role-ic" style="width:32px;height:32px;${t.hot ? 'background:var(--pending-soft);color:var(--pending)' : ''}">${ic(t.icon, 15)}</span>
      <div class="li-main"><div class="li-title" style="white-space:normal">${esc(t.title)}</div><div class="li-sub" style="white-space:normal">${esc(t.sub)}</div></div>
      <div class="li-side"><button class="btn ${t.hot ? 'btn-primary' : 'btn-ghost'} btn-sm" ${t.act}>${esc(t.cta)}</button></div></div>`).join('') + (list.length > limit ? `<div class="li small muted">+${list.length - limit} more on the Documents page</div>` : '')
      : emptyState('check', 'Nothing due', '')}</div></div>`;
}

/* ---------------- attendance watch (Art. 7.3.3) ---------------- */
function absenceFlags() {
  const mins = S.data.documents.filter(d => d.type === 'minutes' && d.status === 'approved' && meetingTypeOf((d.body || {}).meetingType).committee)
    .sort((a, b) => docDate(b).localeCompare(docDate(a)));
  const flags = [];
  S.data.members.forEach(m => {
    const recs = [];
    for (const d of mins) {
      const a = arr((d.body || {}).attendance).find(x => x && x.uid === m.id);
      if (a) recs.push({ status: a.status, date: docDate(d) });
      if (recs.length === 3) break;
    }
    if (recs.length === 3 && recs.every(r => r.status === 'absent')) flags.push({ member: m, dates: recs.map(r => r.date) });
  });
  return flags;
}
