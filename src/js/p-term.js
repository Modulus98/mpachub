/* =====================================================================
   NEW TERM (module "term"): carry over unfinished work, and handover notes
   - Carry over: after the AGM, when an Advisor imports the new committee (new term label and start
     date), activities and meetings started before that date and not finished are listed for the
     Advisors. Each one either continues with the new committee (a director or minute writers who
     left are replaced) or stays in last term's records. Stored on the item: `carry`.
   - Handover: each outgoing Exco writes handover notes for their position (handovers/{term__role});
     the next holder of that position reads them and says so. Never passwords.
   ===================================================================== */
const TERM_DONE_STAGES = ['closed', 'rejected', 'withdrawn'];
const termKey = (label) => str(label).trim().replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
function termNow() {
  const s = S.data.settings || {};
  const label = str(s.termLabel).trim();
  const start = typeof termStartOf === 'function' ? termStartOf(label) : str(s.termStart);
  return { label, key: termKey(label), start: /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : '' };
}
// The term before this one: from the start dates the committee imports keep, else "2026-2027" → "2025-2026".
function termPrevLabel() {
  const s = S.data.settings || {}, cur = termNow();
  const m = s.termStarts && typeof s.termStarts === 'object' ? s.termStarts : {};
  const prev = Object.entries(m).filter(([k, v]) => k !== cur.label && /^\d{4}-\d{2}-\d{2}$/.test(str(v)) && (!cur.start || v < cur.start))
    .sort((a, b) => b[1].localeCompare(a[1]))[0];
  if (prev) return prev[0];
  const y = /^(\d{4})-(\d{4})$/.exec(cur.label);
  return y ? `${Number(y[1]) - 1}-${Number(y[2]) - 1}` : 'last term';
}

/* ---------------- carry over: what's unfinished ---------------- */
const carryOf = (x) => (x && x.carry && typeof x.carry === 'object') ? x.carry : null;
const carryArchived = (x) => (carryOf(x) || {}).decision === 'archive';
const carryContinued = (x) => (carryOf(x) || {}).decision === 'continue';
const carryDecidedNow = (x) => { const c = carryOf(x); return !!c && c.to === termNow().key; };
const carryStartMs = () => { const t = termNow(); return t.start ? parseDate(t.start).getTime() : 0; };
const carryBefore = (x) => { const s = carryStartMs(); return !!s && num(x && x.createdAt) > 0 && num(x.createdAt) < s; };
const carryMinutes = (m) => docsFor(m.id, 'minutes')[0] || null;
const carryOpenAct = (a) => !a.legacy && !TERM_DONE_STAGES.includes(a.stage);
function carryOpenMeeting(m) {
  if (m.legacy || m.status === 'cancelled') return false;
  if (m.status === 'planned') return true;
  const mn = carryMinutes(m);
  return !mn || mn.status !== 'approved';
}
function carryItems() {
  if (!S.me || isCrew()) return { acts: [], meets: [] };
  return {
    acts: S.data.activities.filter(a => carryBefore(a) && carryOpenAct(a)).sort((a, b) => num(a.createdAt) - num(b.createdAt)),
    meets: S.data.meetings.filter(m => carryBefore(m) && carryOpenMeeting(m)).sort(byDateTime),
  };
}
function carryPending() {
  const { acts, meets } = carryItems();
  return { acts: acts.filter(a => !carryDecidedNow(a)), meets: meets.filter(m => !carryDecidedNow(m)) };
}
const carryOnCommittee = (uid) => !!uid && !!memberByUid(uid);
// Writers who left are replaced by the Secretary (or, without one, the President and VP).
function carryNewWriters(list) {
  const keep = arr(list).filter(carryOnCommittee);
  if (keep.length === arr(list).length) return arr(list);
  const sec = holderUids(['Secretary']);
  const add = sec.length ? sec : holderUids(PLANNER_ROLES);
  const out = [...new Set([...keep, ...add])];
  return out.length ? out : arr(list);
}
function carryIssues(x, kind) {
  const out = [];
  if (kind === 'act') {
    if (x.director && x.director.uid && !carryOnCommittee(x.director.uid)) out.push(`Event director ${x.director.name} is no longer on the committee: choose who takes over.`);
    if (x.stage === 'approved') out.push('Waiting for a director: the President or VP assigns one.');
  } else {
    const gone = [...new Set([...arr(x.noticeWriters), ...arr(x.minuteWriters)])].filter(u => !carryOnCommittee(u));
    if (gone.length) out.push(`${gone.length} notice or minutes writer${gone.length === 1 ? ' has' : 's have'} left: the Secretary takes over.`);
    if (x.status === 'planned' && x.date < todayStr()) out.push('Its date has passed: set a new date after continuing it.');
    if (x.status === 'held') { const mn = carryMinutes(x); out.push(mn ? `Minutes ${docStatusLabel(mn).toLowerCase()}.` : 'No minutes yet.'); }
  }
  return out;
}
const carryChip = (x) => {
  const c = carryOf(x); if (!c || isCrew()) return '';
  return c.decision === 'continue'
    ? `<span class="chip plain carry-chip" title="${esc('Continued with the ' + c.to + ' committee')}">${ic('refresh', 11)} From ${esc(c.from)}</span>`
    : `<span class="chip plain chip-draft carry-chip" title="Kept in that term's records">Not continued (${esc(c.from)})</span>`;
};
const carryStatusText = (x, kind) => kind === 'act' ? (ACT_STAGES[x.stage] || { label: x.stage }).label
  : x.status === 'planned' ? `Planned for ${fmtDate(x.date)}` : `Held ${fmtDate(x.date)}`;

/* ---------------- carry over: the Advisor's page ---------------- */
function carryRow(x, kind, decided) {
  const c = carryOf(x);
  const issues = decided ? [] : carryIssues(x, kind);
  const open = kind === 'act' ? `data-act="open-activity" data-id="${esc(x.id)}"` : `data-act="open-meeting" data-id="${esc(x.id)}"`;
  return `<div class="li carry-row" data-carry="${esc(x.id)}"><span class="role-ic">${ic(kind === 'act' ? 'flag' : 'chat', 16)}</span>
    <div class="li-main"><div class="li-title" style="white-space:normal"><button class="link-btn" ${open}>${esc(x.title)}</button></div>
      <div class="li-sub" style="white-space:normal">${esc(carryStatusText(x, kind))}${x.createdAt ? ' · started ' + esc(fmtDate(toDateStr(new Date(x.createdAt)))) : ''}</div>
      ${issues.length ? `<ul class="carry-issues small">${issues.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${decided && c ? `<div class="small muted">${c.decision === 'continue' ? 'Continued' : 'Kept in ' + esc(c.from) + '’s records'} by ${esc(c.byName)}, ${esc(fmtStamp(c.at))}${c.note ? ' · “' + esc(c.note) + '”' : ''}</div>` : ''}</div>
    <div class="li-side carry-btns">${decided
      ? `${carryChip(x)}<button class="btn btn-ghost btn-sm" data-act="carry-undo" data-kind="${kind}" data-id="${esc(x.id)}">Undo</button>`
      : `<button class="btn btn-primary btn-sm" data-act="carry-continue" data-kind="${kind}" data-id="${esc(x.id)}">${ic('refresh', 14)} Continue</button><button class="btn btn-ghost btn-sm" data-act="carry-archive" data-kind="${kind}" data-id="${esc(x.id)}">Keep in ${esc(termPrevLabel())}</button>`}</div></div>`;
}
function renderCarry() {
  const t = termNow(), prev = termPrevLabel();
  if (!isAdmin()) return pageHead('Carry over', '') + `<div class="card">${emptyState('lock', 'For the Advisors', 'The Advisors decide what continues into the new term.')}</div>`;
  const head = pageHead(`Carry over to ${esc(t.label || 'the new term')}`, `Activities and meetings started before ${t.start ? esc(fmtDate(t.start, { long: true })) : 'this term'} that aren’t finished. Continue each one with the new committee, or keep it in ${esc(prev)}’s records. Nothing is deleted either way.`);
  if (!t.start) return head + `<div class="card">${emptyState('calendar', 'No term start date yet', 'Import the new committee on Manage Members with the AGM date as the term start.')}</div>`;
  const { acts, meets } = carryItems();
  const pend = (l) => l.filter(x => !carryDecidedNow(x)), done = (l) => l.filter(carryDecidedNow);
  const sec = (title, list, kind, decided) => list.length ? `<div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>${title}</h3><div class="sub">${list.length}</div></div></div><div class="list">${list.map(x => carryRow(x, kind, decided)).join('')}</div></div>` : '';
  const todo = pend(acts).length + pend(meets).length, decided = done(acts).length + done(meets).length;
  if (!todo && !decided) return head + `<div class="card">${emptyState('check', 'Nothing left over', `Everything started in ${esc(prev)} is finished.`)}</div>`;
  return head + (todo ? `<div class="notice info" style="margin-bottom:16px">${ic('info', 17)}<div><b>Continue</b> keeps it open for the new committee and marks it <i>From ${esc(prev)}</i>; a director or minutes writer who has left is replaced. <b>Keep in ${esc(prev)}</b> leaves it as it is, without to-dos.</div></div>` : '')
    + sec('Activities to decide', pend(acts), 'act', false) + sec('Meetings to decide', pend(meets), 'meet', false)
    + (decided ? `<h2 class="sec-h">Decided</h2>` + sec('Activities', done(acts), 'act', true) + sec('Meetings', done(meets), 'meet', true) : '');
}
HOOKS.views.carry = { title: 'Carry over', render: renderCarry, admin: true, crew: false };

function carryStamp(decision, note) {
  const t = termNow();
  return { decision, from: termPrevLabel().slice(0, 40), to: t.key, at: now(), by: S.me.uid, byName: S.me.name, ...(note ? { note: note.slice(0, 300) } : {}) };
}
function carryFind(kind, id) { return kind === 'act' ? actById(id) : meetingById(id); }
function openCarryContinue(kind, x) {
  const needDir = kind === 'act' && x.director && x.director.uid && !carryOnCommittee(x.director.uid);
  const writers = kind === 'meet' ? { n: carryNewWriters(x.noticeWriters), m: carryNewWriters(x.minuteWriters) } : null;
  const changed = writers && (writers.n.join() !== arr(x.noticeWriters).join() || writers.m.join() !== arr(x.minuteWriters).join());
  const people = S.data.members.slice().sort((a, b) => a.name.localeCompare(b.name));
  openModal(`${modalHead('Continue: ' + esc(x.title))}
    <form data-form="carry-continue" data-kind="${kind}" data-id="${esc(x.id)}" novalidate><div class="modal-body stack" style="gap:12px">
      <p class="small">It stays open for the ${esc(termNow().label)} committee and shows <b>From ${esc(termPrevLabel())}</b>. Everything already done (plans, budget, documents, checklist) stays.</p>
      ${needDir ? `<div class="field"><label for="cc-dir">Who takes over as event director?<span class="req">*</span></label><select class="input" id="cc-dir" name="director"><option value="">Choose a committee member</option>${people.map(m => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.role)})</option>`).join('')}</select><span class="help">${esc(x.director.name)} has left the committee.</span></div>` : ''}
      ${changed ? `<div class="notice info">${ic('info', 17)}<div>Writers who left are replaced: notice by ${esc(writerNames(writers.n).join(', ') || '—')}; minutes by ${esc(writerNames(writers.m).join(', ') || '—')}.</div></div>` : ''}
      ${kind === 'meet' && x.status === 'planned' && x.date < todayStr() ? `<div class="notice">${ic('alert', 17)}<div>The date (${esc(fmtDate(x.date))}) has passed. After continuing, open the meeting and set a new date.</div></div>` : ''}
      <div class="field"><label for="cc-note">Note (optional)</label><input class="input" id="cc-note" name="note" maxlength="300" placeholder="e.g. Postponed to next semester"></div>
      <div class="form-error" data-err hidden></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${ic('refresh', 14)} Continue</button></div></form>`);
}
Object.assign(FORMS, {
  async 'carry-continue'(form, fd) {
    if (!isAdmin() || S.viewAs) return formErr(form, friendlyError({ code: 'preview' }));
    const { kind, id } = form.dataset, x = carryFind(kind, id);
    if (!x) return formErr(form, 'It no longer exists.');
    const note = val(fd, 'note'), data = { carry: carryStamp('continue', note), ...actorStamp() };
    let notify = [];
    if (kind === 'act') {
      if (x.director && x.director.uid && !carryOnCommittee(x.director.uid)) {
        const m = memberByUid(val(fd, 'director'));
        if (!m) return formErr(form, 'Choose who takes over as event director.');
        Object.assign(data, { director: { uid: m.id, name: m.name, role: m.role }, directorSetBy: { uid: S.me.uid, name: S.me.name, role: 'Advisor' }, directorSetAt: now(), directorNote: `Took over from ${x.director.name} (new term).` });
        notify = noteOps(m.id, `You’re now the event director of ${x.title}`, `${S.me.name} carried it over from ${termPrevLabel()}. ${x.director.name} has left the committee.`, { view: 'activity', id: x.id });
      }
      notify = [...notify, ...noteOps(holderUids(PLANNER_ROLES), `Continued from ${termPrevLabel()}: ${x.title}`, `${S.me.name} carried it over to this term.${note ? ' ' + note : ''}`, { view: 'activity', id: x.id })];
    } else {
      const n = carryNewWriters(x.noticeWriters), w = carryNewWriters(x.minuteWriters);
      if (n.join() !== arr(x.noticeWriters).join()) data.noticeWriters = n;
      if (w.join() !== arr(x.minuteWriters).join()) data.minuteWriters = w;
      notify = noteOps([...new Set([...n, ...w, ...holderUids(PLANNER_ROLES)])], `Continued from ${termPrevLabel()}: ${x.title}`, `${S.me.name} carried it over to this term.${note ? ' ' + note : ''}`, { view: 'meeting', id: x.id });
    }
    try {
      await Backend.batch([{ op: 'update', col: kind === 'act' ? 'activities' : 'meetings', id: x.id, data }, ...notify]);
      closeModal(); toast(`Continued: ${x.title}`);
    } catch (e) { formErr(form, friendlyError(e)); }
  },
});
Object.assign(ACTS, {
  'carry-continue'(d) { const x = carryFind(d.kind, d.id); if (x && isAdmin()) openCarryContinue(d.kind, x); },
  async 'carry-archive'(d, el) {
    const x = carryFind(d.kind, d.id); if (!x || !isAdmin()) return;
    if (!(await confirmDialog({ title: `Keep “${esc(x.title)}” in ${esc(termPrevLabel())}’s records?`, body: 'It stays in the Hub as it is, marked “Not continued”, and no longer asks anyone to do anything. You can undo this.', confirm: 'Keep in records' }))) return;
    try { await Backend.updateDoc(d.kind === 'act' ? 'activities' : 'meetings', x.id, { carry: carryStamp('archive', ''), ...actorStamp() }); toast('Kept in last term’s records'); }
    catch (e) { toast(friendlyError(e), true); }
  },
  async 'carry-undo'(d) {
    const x = carryFind(d.kind, d.id); if (!x || !isAdmin()) return;
    try { await Backend.updateDoc(d.kind === 'act' ? 'activities' : 'meetings', x.id, { carry: null, ...actorStamp() }); toast('Back on the list to decide'); }
    catch (e) { toast(friendlyError(e), true); }
  },
});

/* ---------------- carry over: everywhere else ---------------- */
HOOKS.overviewCards.push(() => {
  if (!isAdmin()) return '';
  const { acts, meets } = carryPending(), n = acts.length + meets.length;
  if (!n) return '';
  return `<div class="card carry-card"><div class="card-head"><div><h3>Unfinished from ${esc(termPrevLabel())}</h3><div class="sub">${acts.length} activit${acts.length === 1 ? 'y' : 'ies'} · ${meets.length} meeting${meets.length === 1 ? '' : 's'} started before this term</div></div></div>
    <div class="card-body"><p class="small muted" style="margin-bottom:10px">Decide what continues with the new committee.</p><button class="btn btn-primary btn-sm" data-act="nav" data-view="carry">${ic('refresh', 14)} Review</button></div></div>`;
});
HOOKS.dashCards.push(() => {
  if (!S.me || S.me.type !== 'member') return '';
  const key = termNow().key;
  const list = [...S.data.activities.filter(a => carryContinued(a) && carryOf(a).to === key && carryOpenAct(a)).map(a => ({ x: a, kind: 'act' })),
    ...S.data.meetings.filter(m => carryContinued(m) && carryOf(m).to === key && carryOpenMeeting(m)).map(m => ({ x: m, kind: 'meet' }))];
  if (!list.length) return '';
  return `<div class="card"><div class="card-head"><div><h3>Continued from ${esc(carryOf(list[0].x).from)}</h3><div class="sub">Started by the last committee, now yours to finish</div></div></div>
    <div class="list">${list.slice(0, 6).map(({ x, kind }) => `<button class="li li-click" data-act="${kind === 'act' ? 'open-activity' : 'open-meeting'}" data-id="${esc(x.id)}"><div class="li-main"><div class="li-title" style="font-size:13px">${esc(x.title)}</div><div class="li-sub">${esc(carryStatusText(x, kind))}</div></div></button>`).join('')}</div></div>`;
});
// The meeting's minutes, continued from last term (the usual to-do only looks back 60 days).
HOOKS.todos.push(() => {
  if (!S.me || isCrew()) return [];
  const T = todayStr(), sec = isAdmin() || myRole() === 'Secretary';
  return S.data.meetings.filter(m => carryContinued(m) && m.status === 'held' && m.date < addDays(T, -60) && (sec || arr(m.minuteWriters).includes(S.me.uid))).map(m => {
    const mn = carryMinutes(m);
    if (mn && !['draft', 'returned'].includes(mn.status)) return null;
    return { icon: 'file', title: `Minutes: ${m.title}`, sub: `Continued from ${carryOf(m).from}${mn ? ' · ' + docStatusLabel(mn) : ''}`, act: mn ? `data-act="open-doc" data-id="${esc(mn.id)}"` : `data-act="create-doc" data-type="minutes" data-link="${esc(m.id)}"`, cta: mn ? 'Continue' : 'Start' };
  }).filter(Boolean);
});
HOOKS.actCards.push((a, tab) => tab === 'overview' ? carryNotice(a, 'act') : '');
HOOKS.meetingCards.push((m) => carryNotice(m, 'meet'));
function carryNotice(x, kind) {
  const c = carryOf(x); if (!c || isCrew()) return '';
  if (c.decision === 'continue') return `<div class="notice info carry-note" style="margin-top:14px">${ic('refresh', 17)}<div><b>Continued from ${esc(c.from)}.</b> ${esc(c.byName)} carried it over to the ${esc(c.to)} committee on ${esc(fmtStamp(c.at))}.${c.note ? ' “' + esc(c.note) + '”' : ''}</div></div>`;
  return `<div class="notice carry-note" style="margin-top:14px">${ic('archive', 17)}<div><b>Not continued.</b> Kept in ${esc(c.from)}’s records by ${esc(c.byName)} on ${esc(fmtStamp(c.at))}; nobody is asked to do anything more.${isAdmin() ? ' <button class="link-btn" data-act="nav" data-view="carry">Change</button>' : ''}</div></div>`;
}
// Chips in lists and page headers; no to-dos for work that wasn't continued.
const _termActRow = actRow;
actRow = function (a) { const h = _termActRow.apply(this, arguments); const c = carryChip(a); return c ? h.replace('<div class="li-side">', '<div class="li-side">' + c) : h; };
const _termMeetingRow = meetingRow;
meetingRow = function (m) { const h = _termMeetingRow.apply(this, arguments); const c = carryChip(m); return c ? h.replace('<div class="li-side">', '<div class="li-side">' + c) : h; };
const _termActPage = renderActivityPage;
renderActivityPage = function () { const h = _termActPage.apply(this, arguments); const a = S.act && actById(S.act.id); const c = a ? carryChip(a) : ''; return c ? h.replace(/(<span class="kind-tag">[^<]*<\/span>)/, '$1' + c) : h; };
const _termMeetingPage = renderMeetingPage;
renderMeetingPage = function () { const h = _termMeetingPage.apply(this, arguments); const m = meetingById(S.meetingId); const c = m ? carryChip(m) : ''; return c ? h.replace(/(<span class="kind-tag">[^<]*<\/span>)/, '$1' + c) : h; };
const _termActTodos = actTodosFor;
actTodosFor = function (a) { return carryArchived(a) ? [] : _termActTodos.apply(this, arguments); };
const _termDocTodos = docTodos;
docTodos = function () {
  const out = _termDocTodos.apply(this, arguments);
  const ids = new Set([...S.data.activities, ...S.data.meetings].filter(carryArchived).map(x => x.id));
  if (!ids.size) return out;
  S.data.documents.filter(d => d.linkId && ids.has(d.linkId)).forEach(d => ids.add(d.id));
  return out.filter(t => { const m = /data-(?:link|id)="([^"]+)"/g; let r; while ((r = m.exec(str(t.act)))) if (ids.has(r[1])) return false; return true; });
};
ACT_TABS.forEach(t => {
  const f = t[2];
  if (t[0] === 'active' || t[0] === 'ideas') t[2] = (a) => f(a) && !carryArchived(a);
  else if (t[0] === 'done') t[2] = (a) => f(a) || (carryArchived(a) && !['rejected', 'withdrawn'].includes(a.stage));
});

/* =====================================================================
   HANDOVER NOTES (handovers/{term__role})
   ===================================================================== */
// ongoing and contacts sit under the choices from the records (u-hopicks.js): they hold anything else.
const HO_FIELDS = [
  ['ongoing', 'Anything else in progress', 'Work the Hub doesn’t track, and what you’d do next.', 4000, 3],
  ['contacts', 'Other contacts', 'By office or role, e.g. “Hall bookings: Facilities office”. Work contacts only: no personal phone numbers.', 3000, 3],
  ['where', 'Where things are kept', 'Drive folders, shared accounts (name only), templates, the club’s physical items and who holds the keys.', 3000, 4],
  ['tips', 'Tips and lessons', 'What worked, what to avoid, and anything you wish you’d known when you started.', 3000, 4],
];
// Passwords never go into the Hub: hand them over in person and change them afterwards.
const HO_PASSWORD_RE = /(password|passcode|passwd|pwd|kata\s*laluan|pin\s*code)\s*(is|:|=|-)\s*\S+/i;
const HO = { edit: null, open: null, term: '' };   // editor state: kept across re-renders, reset at sign-in
const hoId = (term, role) => `${termKey(term)}__${str(role).replace(/ /g, '-')}`;
HOOKS.data.hoAll = () => [];
HOOKS.data.hoMine = () => [];
HOOKS.data.hoRole = () => [];
HOOKS.watch.push(({ w, me }) => {
  HO.open = null; HO.edit = null; HO.term = '';    // a new sign-in starts fresh
  if (me.type === 'admin') w('hoAll', 'handovers', null, { quiet: true });
  else if (me.type === 'former') w('hoMine', 'handovers', [['fromUid', '==', me.uid]], { quiet: true });   // their own notes, to read
  else if (me.type === 'member') {
    w('hoMine', 'handovers', [['fromUid', '==', me.uid]], { quiet: true });
    if (me.role) w('hoRole', 'handovers', [['role', '==', me.role]], { quiet: true });
  }
});
function hoList() {
  const seen = new Map();
  [...arr(S.data.hoAll), ...arr(S.data.hoMine), ...arr(S.data.hoRole)].forEach(h => { if (h && h.id) seen.set(h.id, h); });
  return [...seen.values()];
}
const hoFor = (term, role) => hoList().find(h => h.id === hoId(term, role)) || null;
const hoStatusChip = (h) => !h ? '<span class="chip plain">Not started</span>'
  : h.status === 'acknowledged' ? `<span class="chip chip-approved plain">Read by ${esc(callName(h.ackByName))}</span>`
  : h.status === 'submitted' ? '<span class="chip chip-pending plain">Ready to hand over</span>' : '<span class="chip chip-draft plain">Draft</span>';
// The handover waiting for me: the newest one for my position written in an earlier term.
function hoIncoming() {
  if (!S.me || S.me.type !== 'member' || !myRole()) return null;
  const key = termNow().key;
  return hoList().filter(h => h.role === myRole() && h.term !== key && ['submitted', 'acknowledged'].includes(h.status))
    .sort((a, b) => num(b.submittedAt || b.updatedAt) - num(a.submittedAt || a.updatedAt))[0] || null;
}
const hoAgmSoon = () => S.data.meetings.filter(m => m.meetingType === 'agm' && m.status === 'planned' && m.date >= todayStr() && m.date <= addDays(todayStr(), 45)).sort(byDateTime)[0] || null;

function hoForm(h, role, term, o = {}) {
  const mine = HO.edit && HO.edit.id === hoId(term, role) ? HO.edit.values : {};
  const v = Object.fromEntries(HO_FIELDS.map(([k]) => [k, mine[k] != null ? mine[k] : str(h && h[k])]));
  // This term's notes are written by whoever holds the position now; last term's by someone who may have left.
  const cur = termKey(term) === termNow().key;
  const fromName = o.onBehalf ? (mine.fromName != null ? mine.fromName : h ? h.fromName : cur ? (holdersOf(role)[0] || {}).name || '' : '') : (h && h.fromName) || S.me.name;
  const parts = typeof hopFormParts === 'function' ? hopFormParts(h, role, fromName, hoId(term, role), cur) : null;
  const field = ([k, label, help, max, rows]) => `<div class="field"><label for="ho-${k}">${label}</label><span class="help" style="margin-top:-3px">${help}</span><textarea class="input" id="ho-${k}" name="${k}" maxlength="${max}" rows="${rows}">${esc(v[k])}</textarea></div>`;
  const F = Object.fromEntries(HO_FIELDS.map(f => [f[0], field(f)]));
  return `<form data-form="ho-save" data-role="${esc(role)}" data-term="${esc(term)}" novalidate><div class="stack" style="gap:12px">
    ${o.onBehalf ? hoFromField(role, term, h, fromName, cur, !!mine.fromOther) : ''}
    ${parts ? parts.ongoing : ''}${F.ongoing}
    ${parts ? parts.contacts : ''}${F.contacts}
    ${F.where}${F.tips}
    <div class="notice">${ic('lock', 17)}<div><b>No passwords.</b> Hand passwords over in person, then change them. The Hub refuses notes that contain one.</div></div>
    <div class="form-error" data-err hidden></div>
    <div class="row row-wrap" style="justify-content:flex-end"><button class="btn btn-ghost" type="submit" name="go" value="draft">Save draft</button><button class="btn btn-primary" type="submit" name="go" value="submit">${ic('send', 14)} ${h && h.status === 'submitted' ? 'Save changes' : 'Ready to hand over'}</button></div></div></form>`;
}
// Writing for someone (Advisors): choose the outgoing holder from who holds the position, or type a name.
function hoFromField(role, term, h, fromName, cur, otherPicked) {
  const names = [...new Set([...(cur ? holdersOf(role).map(m => m.name) : []), ...(h && h.fromName ? [h.fromName] : [])].filter(Boolean))];
  const other = otherPicked || (!!fromName && !names.includes(fromName)) || !names.length;
  return `<div class="field"><label for="ho-from-pick">Outgoing ${esc(role)}<span class="req">*</span></label>
    ${names.length ? `<select class="input" id="ho-from-pick" name="fromPick" data-ho-from>${names.map(n => `<option value="${esc(n)}" ${!other && n === fromName ? 'selected' : ''}>${esc(n)}</option>`).join('')}<option value="__other" ${other ? 'selected' : ''}>Someone else…</option></select>` : ''}
    <input class="input" id="ho-from" name="fromName" maxlength="120" value="${esc(other ? fromName : '')}" placeholder="Their name" ${other ? '' : 'hidden'} ${names.length ? 'style="margin-top:8px"' : ''}>
    <span class="help">${names.length ? `From the committee list. ` : ''}You’re writing this with or for them; the work below is theirs.</span></div>`;
}
function hoView(h) {
  const hp = typeof hopView === 'function' ? hopView(h) : { has: false };
  // Notes written before the choices existed keep their old headings.
  const label = (k, l) => hp.has ? l : { ongoing: 'Ongoing work and what comes next', contacts: 'Who to contact for what' }[k] || l;
  const text = (k, l) => `<div><div class="label">${label(k, l)}</div><div class="ro-val prose-ro">${str(h[k]) ? esc(h[k]) : '<span class="muted">—</span>'}</div></div>`;
  const L = Object.fromEntries(HO_FIELDS.map(([k, l]) => [k, l]));
  const keep = (k) => !hp.has || str(h[k]).trim();
  return `<div class="stack ho-view" style="gap:12px">
    ${hp.has ? `<div><div class="label">Ongoing work</div>${hp.work || '<div class="ro-val muted">Nothing handed over from the Hub’s records.</div>'}</div>` : ''}
    ${keep('ongoing') ? text('ongoing', L.ongoing) : ''}
    ${hp.has ? `<div><div class="label">Contacts</div>${hp.contacts ? `<div class="list">${hp.contacts}</div>` : '<div class="ro-val muted">—</div>'}</div>` : ''}
    ${keep('contacts') ? text('contacts', L.contacts) : ''}
    ${text('where', L.where)}${text('tips', L.tips)}</div>`;
}
function hoMemberPage() {
  const role = myRole(), t = termNow();
  const mine = hoFor(t.label, role), inc = hoIncoming(), agm = hoAgmSoon();
  const fromSelf = inc && inc.fromUid === S.me.uid;
  const incCard = inc ? `<div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>Handover to you</h3><div class="sub">${esc(role)}, from ${esc(inc.fromName)} (${esc(inc.term)})${inc.submittedAt ? ' · ' + esc(fmtStamp(inc.submittedAt)) : ''}</div></div>${hoStatusChip(inc)}</div>
      <div class="card-body">${hoView(inc)}
      ${inc.status === 'acknowledged' ? `<p class="small muted" style="margin-top:12px">${ic('check', 13)} Read by ${esc(inc.ackByName)} on ${esc(fmtStamp(inc.ackAt))}${inc.ackNote ? ': “' + esc(inc.ackNote) + '”' : ''}</p>`
        : fromSelf ? '<p class="small muted" style="margin-top:12px">You held this position last term too.</p>'
        : `<form data-form="ho-ack" data-id="${esc(inc.id)}" novalidate style="margin-top:14px"><div class="field"><label for="ho-ack-note">Questions or notes for ${esc(callName(inc.fromName))} (optional)</label><input class="input" id="ho-ack-note" name="note" maxlength="1000"></div><div class="form-error" data-err hidden></div><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn btn-primary" type="submit">${ic('check', 14)} I’ve read it</button></div></form>`}</div></div>`
    : `<div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>Handover to you</h3><div class="sub">${esc(role)}</div></div></div><div class="card-body"><p class="small muted">No handover notes from the last ${esc(role)} yet.</p></div></div>`;
  const editing = !mine || mine.status !== 'acknowledged';
  const mineCard = `<div class="card"><div class="card-head"><div><h3>Your handover notes</h3><div class="sub">${esc(role)}, ${esc(t.label || 'this term')}${agm ? ` · write them before the AGM on ${esc(fmtDate(agm.date))}` : ''}</div></div>${hoStatusChip(mine)}</div>
    <div class="card-body">${editing ? `<p class="small muted" style="margin-bottom:12px">For whoever holds ${esc(role)} after you. Only they, you and the Advisors can read it. You can keep improving it until they’ve read it.</p>` + hoForm(mine, role, t.label) : hoView(mine) + `<p class="small muted" style="margin-top:12px">${ic('check', 13)} Read by ${esc(mine.ackByName)} on ${esc(fmtStamp(mine.ackAt))}${mine.ackNote ? ': “' + esc(mine.ackNote) + '”' : ''}</p>`}</div></div>`;
  const earlier = hoList().filter(h => h.fromUid === S.me.uid && h.id !== hoId(t.label, role));
  const earlierCard = earlier.length ? `<div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Earlier notes you wrote</h3></div></div><div class="list">${earlier.map(h => `<div class="li"><div class="li-main"><div class="li-title">${esc(h.role)}, ${esc(h.term)}</div><div class="li-sub">${esc(fmtStamp(h.updatedAt))}</div></div><div class="li-side">${hoStatusChip(h)}<button class="btn btn-ghost btn-sm" data-act="ho-open" data-role="${esc(h.role)}" data-term="${esc(h.term)}">Open</button></div></div>`).join('')}</div></div>` : '';
  return pageHead('Handover', 'Passed from each Exco to the next holder of the position. Choose what to hand over from the Hub’s records, then add what the Hub doesn’t know.') + incCard + mineCard + earlierCard;
}
function hoAdminPage() {
  const t = termNow(), prev = termPrevLabel();
  const terms = [t.label, prev].filter((x, i, a) => x && a.indexOf(x) === i);
  const term = terms.includes(HO.term) ? HO.term : (hoList().some(h => h.term === termKey(prev)) && carryStartMs() && Date.now() - carryStartMs() < 120 * 86400e3 ? prev : t.label);
  const seg = terms.length > 1 ? `<div class="seg" role="group" aria-label="Term">${terms.map(x => `<button class="${x === term ? 'on' : ''}" data-act="ho-term" data-t="${esc(x)}" aria-pressed="${x === term}">${esc(x)}</button>`).join('')}</div>` : '';
  const rows = ALL_ROLES.map(r => {
    const h = hoFor(term, r);
    const holder = holdersOf(r).map(m => m.name).join(', ');
    return `<div class="li"><span class="role-ic">${ic((ROLES[r] || {}).icon || 'user', 16)}</span><div class="li-main"><div class="li-title">${esc(r)}</div><div class="li-sub">${h ? 'By ' + esc(h.fromName) : term === t.label ? (holder ? 'Now: ' + esc(holder) : 'Nobody holds it') : 'Not written'}${h && h.updatedAt ? ' · ' + esc(fmtStamp(h.updatedAt)) : ''}</div></div>
      <div class="li-side">${hoStatusChip(h)}<button class="btn btn-ghost btn-sm" data-act="ho-open" data-role="${esc(r)}" data-term="${esc(term)}">${h ? 'Open' : 'Write'}</button></div></div>`;
  }).join('');
  const done = ALL_ROLES.filter(r => { const h = hoFor(term, r); return h && h.status !== 'draft'; }).length;
  const read = ALL_ROLES.filter(r => (hoFor(term, r) || {}).status === 'acknowledged').length;
  return pageHead('Handover', `Each outgoing Exco writes notes for the next holder of the position, who reads them and says so. If someone left without writing them, open their position and write them together.`, seg)
    + `<div class="card"><div class="card-head"><div><h3>Handover notes, ${esc(term)}</h3><div class="sub">${done} of ${ALL_ROLES.length} ready · ${read} read by the next holder</div></div></div><div class="list ho-list">${rows}</div></div>`;
}
function hoAdminOne(role, term) {
  const h = hoFor(term, role);
  const onBehalf = isAdmin() && (!h || h.fromUid === S.me.uid);
  return `<div class="doc-top"><button class="link-btn small" data-act="ho-back">${ic('chevL', 14)} Handover</button></div>
    ${pageHead(`${esc(role)} handover`, `${esc(term)}${h ? ' · by ' + esc(h.fromName) : ''}`, hoStatusChip(h))}
    <div class="card"><div class="card-body">${h && h.status === 'acknowledged' ? hoView(h) + `<p class="small muted" style="margin-top:12px">${ic('check', 13)} Read by ${esc(h.ackByName)} on ${esc(fmtStamp(h.ackAt))}${h.ackNote ? ': “' + esc(h.ackNote) + '”' : ''}</p>` : hoForm(h, role, term, { onBehalf })}</div></div>`;
}
function renderHandover() {
  if (isCrew()) return '';
  if (HO.open) return hoAdminOne(HO.open.role, HO.open.term);
  if (isAdmin()) return hoAdminPage();
  if (isFormer() && typeof hoFormerPage === 'function') return hoFormerPage();   // x-formeredit.js
  if (isFormer()) {   // view only: the notes they wrote, to read
    const mine = hoList().filter(h => h.fromUid === S.me.uid).sort((a, b) => num(b.updatedAt) - num(a.updatedAt));
    return pageHead('Handover', 'The handover notes you wrote. You have view-only access, so an Advisor makes any change.')
      + (mine.length ? mine.map(h => `<div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>${esc(h.role)}, ${esc(h.term)}</h3><div class="sub">${esc(fmtStamp(h.updatedAt))}</div></div>${hoStatusChip(h)}</div><div class="card-body">${hoView(h)}</div></div>`).join('')
        : `<div class="card">${emptyState('swap', 'No handover notes', 'You didn’t write handover notes in the Hub.')}</div>`);
  }
  if (!myRole()) return pageHead('Handover', '');
  return hoMemberPage();
}
HOOKS.views.handover = { title: 'Handover', render: renderHandover, crew: false };
HOOKS.nav.push({ v: 'handover', icon: 'swap', who: 'both', after: 'documents' });

// Keep what's typed, so live updates (which re-render the page) never lose it.
function hoRemember(e) {
  const form = e.target && e.target.closest && e.target.closest('form[data-form="ho-save"]'); if (!form) return;
  const id = hoId(form.dataset.term, form.dataset.role);
  if (!HO.edit || HO.edit.id !== id) HO.edit = { id, values: {} };
  [...HO_FIELDS.map(([k]) => k)].forEach(k => { const t = form.querySelector(`[name="${k}"]`); if (t) HO.edit.values[k] = t.value; });
  const pick = form.querySelector('[data-ho-from]'), typed = form.querySelector('[name="fromName"]');
  if (pick || typed) {
    const other = !pick || pick.value === '__other';
    if (typed) typed.hidden = !other;
    HO.edit.values.fromName = other ? (typed ? typed.value : '') : pick.value;
    HO.edit.values.fromOther = other;
    // Another person: their tasks change, so the choices are drawn again (the ones already made are kept).
    if (e.type === 'change' && (e.target === pick || e.target === typed)) { if (typeof hopRemember === 'function') hopRemember(form); scheduleRender(); return; }
  }
  if (typeof hopRemember === 'function') hopRemember(form);
}
document.addEventListener('input', hoRemember);
document.addEventListener('change', hoRemember);
Object.assign(FORMS, {
  async 'ho-save'(form, fd, btn) {
    if (S.viewAs) return formErr(form, friendlyError({ code: 'preview' }));
    const role = form.dataset.role, term = form.dataset.term, id = hoId(term, role);
    const go = (btn && btn.value) || (document.activeElement && document.activeElement.value) || 'draft';
    const vals = Object.fromEntries(HO_FIELDS.map(([k, , , max]) => [k, val(fd, k).slice(0, max)]));
    const bad = HO_FIELDS.find(([k]) => HO_PASSWORD_RE.test(vals[k]));
    if (bad) return formErr(form, `“${bad[1]}” looks like it contains a password. Remove it: hand passwords over in person and change them afterwards.`);
    const cur = hoFor(term, role);
    if (cur && cur.status === 'acknowledged') return formErr(form, 'The next holder has already read these notes.');
    const admin = isAdmin();
    // A view-only former member writes the notes of the position and term they served (x-formeredit.js).
    const fmOk = isFormer() && role === str(S.me.formerRole) && !!termKey(term) && termKey(term) === termKey(S.me.formerTerm);
    if (!admin && (cur ? cur.fromUid !== S.me.uid : (myRole() !== role && !fmOk))) return formErr(form, 'Only the holder of this position can write its handover.');
    const picked = val(fd, 'fromPick');
    const fromName = admin ? ((picked && picked !== '__other' ? picked : val(fd, 'fromName')) || (cur ? cur.fromName : '')).slice(0, 120) : S.me.name;
    if (admin && !fromName) return formErr(form, 'Choose or write the outgoing holder’s name.');
    const hop = typeof hopFromForm === 'function' && form.querySelector('[data-hop-sec]') ? hopFromForm(form, role, fromName, termKey(term) === termNow().key) : null;
    if (hop && [...hop.picks, ...hop.cpicks].some(x => HO_PASSWORD_RE.test(x.note))) return formErr(form, 'A note looks like it contains a password. Remove it: hand passwords over in person and change them afterwards.');
    if (go === 'submit' && !HO_FIELDS.some(([k]) => vals[k]) && !(hop && (hop.picks.some(p => p.next !== 'skip') || hop.cpicks.some(c => c.on)))) return formErr(form, 'Hand over at least one item, or write one part, before handing over.');
    if (hop) Object.assign(vals, hop);
    const status = go === 'submit' ? 'submitted' : (cur && cur.status === 'submitted' ? 'submitted' : 'draft');
    const t = now();
    try {
      if (!cur) {
        await Backend.setDoc('handovers', id, { term: termKey(term), role, fromUid: S.me.uid, fromName, status, ...vals, ...(status === 'submitted' ? { submittedAt: t } : {}), createdAt: t, ...actorStamp() });
      } else {
        await Backend.updateDoc('handovers', id, { status, ...vals, ...(admin ? { fromName } : {}), ...(status === 'submitted' && !cur.submittedAt ? { submittedAt: t } : {}), ...actorStamp() });
      }
      HO.edit = null;
      toast(status === 'submitted' ? (go === 'submit' && (!cur || cur.status !== 'submitted') ? 'Ready: the next holder will see it' : 'Saved') : 'Draft saved');
      render();
    } catch (e) { formErr(form, isFormer() && e && /permission/i.test(String(e.code || e.message)) ? 'These notes couldn’t be saved. Notes for this position and term may already have been started by someone else: ask an Advisor.' : friendlyError(e)); }
  },
  async 'ho-ack'(form, fd) {
    if (S.viewAs) return formErr(form, friendlyError({ code: 'preview' }));
    const h = hoList().find(x => x.id === form.dataset.id);
    if (!h || h.status !== 'submitted' || h.role !== myRole()) return formErr(form, 'This handover can’t be marked as read.');
    try {
      await Backend.batch([{ op: 'update', col: 'handovers', id: h.id, data: { status: 'acknowledged', ackBy: S.me.uid, ackByName: S.me.name, ackAt: now(), ackNote: val(fd, 'note').slice(0, 1000), ...actorStamp() } },
        ...noteOps([h.fromUid, 'admins'].filter(u => u === 'admins' || carryOnCommittee(u)), `${S.me.name} read the ${h.role} handover`, val(fd, 'note') ? `“${val(fd, 'note').slice(0, 300)}”` : `From ${h.fromName}.`, { view: 'handover', id: h.id })]);
      toast('Marked as read'); render();
    } catch (e) { formErr(form, friendlyError(e)); }
  },
});
Object.assign(ACTS, {
  'ho-term'(d) { HO.term = d.t; HO.open = null; render(); },
  'ho-open'(d) { HO.open = { role: d.role, term: d.term }; HO.edit = null; render(); window.scrollTo(0, 0); },
  'ho-back'() { HO.open = null; HO.edit = null; render(); },
});
HOOKS.todos.push(() => {
  if (!S.me || S.me.type !== 'member' || !myRole()) return [];
  const out = [];
  const inc = hoIncoming();
  if (inc && inc.status === 'submitted' && inc.fromUid !== S.me.uid) out.push({ icon: 'swap', hot: true, title: `Read the ${inc.role} handover`, sub: `From ${inc.fromName} (${inc.term})`, act: 'data-act="nav" data-view="handover"', cta: 'Read' });
  const agm = hoAgmSoon(), mine = hoFor(termNow().label, myRole());
  if (agm && (!mine || mine.status === 'draft')) out.push({ icon: 'swap', title: 'Write your handover notes', sub: `For the next ${myRole()}, before the AGM on ${fmtDate(agm.date)}`, act: 'data-act="nav" data-view="handover"', cta: mine ? 'Continue' : 'Start' });
  return out;
});
HOOKS.overviewCards.push(() => {
  if (!isAdmin()) return '';
  const agm = hoAgmSoon(), t = termNow(), prev = termPrevLabel();
  const recent = carryStartMs() && Date.now() - carryStartMs() < 120 * 86400e3;
  const term = agm ? t.label : recent ? prev : '';
  if (!term) return '';
  const ready = ALL_ROLES.filter(r => { const h = hoFor(term, r); return h && h.status !== 'draft'; }).length;
  const read = ALL_ROLES.filter(r => (hoFor(term, r) || {}).status === 'acknowledged').length;
  return `<div class="card"><div class="card-head"><div><h3>Handover ${esc(term)}</h3><div class="sub">${ready} of ${ALL_ROLES.length} positions ready${agm ? ` · AGM ${esc(fmtDate(agm.date))}` : ` · ${read} read by the new holders`}</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="handover">Open</button></div></div>`;
});
// Demo: the Secretary has started their notes (made up).
HOOKS.seed.push((ctx) => {
  const s = ctx.people.find(p => p.role === 'Secretary'); if (!s) return;
  ctx.put('handovers', hoId('2025-2026', 'Secretary'), { term: '2025-2026', role: 'Secretary', fromUid: s.uid, fromName: s.name, status: 'draft',
    ongoing: 'Minutes of the last committee meeting are with the President to check. The AGM notice goes out at least 7 days before the AGM (Art. 7.1.2).', contacts: 'Student Affairs (activity proposals and reports): the office email in Club settings.',
    where: 'Notices, minutes, proposals and reports are in the Hub. Signed copies are in the club’s Drive documents folder.', tips: 'Start the minutes during the meeting: the Hub saves as you type.',
    createdAt: ctx.t - 3 * ctx.D, updatedAt: ctx.t - 3 * ctx.D, lastEditedBy: s.uid, lastEditedByName: s.name });
});
