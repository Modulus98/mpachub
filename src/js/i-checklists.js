/* =====================================================================
   CHECKLISTS (module chk) — the club's "Good Practice for Handling Club Activities and
   Meetings" as tick lists.
   · Template: settings/checklists (Advisors edit it in Club settings); the default below
     applies while that document doesn't exist.
   · Per activity: activities/{id}/checks/{itemId} = who ticked it, when, a due date and a note
     (custom items for one activity carry `custom: {text, pic, phase}`).
   · Per meeting: meetings/{id}/checks/{itemId} = who ticked it, when.
   Before items with a due date are the activity's milestones: diamonds on the Gantt chart and
   to-dos for the person in charge (PIC) a week ahead.
   ===================================================================== */
const CHK_PHASES = ['before', 'during', 'after'];
const CHK_PHASE_LABEL = {
  activity: { before: 'Before the event', during: 'On the day', after: 'After the event' },
  meeting: { before: 'Before the meeting', during: 'During the meeting', after: 'After the meeting' },
};
const CHK_KINDS = { '': 'Normal item', milestone: 'Milestone', 'milestone-meeting': 'Milestone meeting', 'postmortem-meeting': 'Post-mortem meeting' };
const CHK_MAX_ITEMS = 40;   // per phase (rules too)
const chkI = (id, text, pic, kind) => (kind ? { id, text, pic, kind } : { id, text, pic });
const CHK_VS = ['Vice President', 'Secretary'], CHK_PM = ['Publicity Exco', 'Multimedia Exco'], CHK_PS = ['President', 'Secretary'];
const CHK_DEFAULT = {
  activity: {
    before: [
      chkI('a-b-committee', 'Call up activity committee (if needed)', ['President']),
      chkI('a-b-first-meeting', 'Call meeting to discuss date, time, venue, theme, agenda and target attendees (first meeting)', CHK_VS),
      chkI('a-b-milestones', 'Decide milestones', ['All']),
      chkI('a-b-proposal', 'Prepare proposal', ['Secretary']),
      chkI('a-b-poster', 'Prepare poster and registration form', CHK_PM),
      chkI('a-b-invite', 'Send invitation to VIP/VVIP/external parties', CHK_PS),
      chkI('a-b-sponsor', 'Seek sponsorship, partners or support (if needed)', ['Event Coordinator Exco']),
      chkI('a-b-promote', 'Promote (physical/virtual) and collect registration', CHK_PM),
      chkI('a-b-channel', 'Make communication channel (WhatsApp/Telegram)', CHK_PM),
      chkI('a-b-logistics', 'Arrange transportation, meal, venue and equipment', ['All']),
      chkI('a-b-timetable', 'Draft the event-day timetable and tell the team the schedule', ['Event Coordinator Exco']),
      chkI('a-b-mm1', 'Call update milestone meeting 1', CHK_VS, 'milestone-meeting'),
      chkI('a-b-mm2', 'Call update milestone meeting 2', CHK_VS, 'milestone-meeting'),
      chkI('a-b-mm3', 'Call update milestone meeting 3', CHK_VS, 'milestone-meeting'),
      chkI('a-b-mm4', 'Call update milestone meeting 4', CHK_VS, 'milestone-meeting'),
      chkI('a-b-rehearsal', 'Do rehearsal', ['All']),
      chkI('a-b-reminder', 'Send out activity reminder', ['Secretary']),
      chkI('a-b-gentle', 'Send out gentle reminder', ['President']),
    ],
    during: [
      chkI('a-d-gather', 'Gather 30 minutes before the event', ['All']),
      chkI('a-d-welcome', 'Welcome guests', ['All']),
      chkI('a-d-registration', 'Registration', ['All']),
      chkI('a-d-main', 'Main event agenda (including photography)', ['All']),
      chkI('a-d-clear', 'Clear venue, arrange return transportation, return equipment', ['All']),
    ],
    after: [
      chkI('a-a-feelings', 'Express feelings', ['All']),
      chkI('a-a-postmortem', 'Post-mortem meeting for future improvement', CHK_VS, 'postmortem-meeting'),
      chkI('a-a-report', 'Prepare activity report', ['Secretary']),
      chkI('a-a-photos', 'Update photos/videos taken', CHK_PM),
      chkI('a-a-thanks', 'Send thank-you messages', ['President']),
      chkI('a-a-channel', 'Dismiss communication channel', ['Secretary']),
      chkI('a-a-committee', 'Dismiss activity committee (if any)', ['Secretary']),
    ],
  },
  meeting: {
    before: [
      chkI('m-b-decide', 'Decide date, time, venue and agenda of the meeting', ['All']),
      chkI('m-b-notice', 'Prepare and send notice of meeting (formal/informal)', ['Secretary']),
      chkI('m-b-invite', 'Send invitation to VIP/VVIP/external parties', CHK_PS),
      chkI('m-b-venue', 'Arrange venue', ['Vice President']),
      chkI('m-b-reminder', 'Send out meeting reminder', ['Secretary']),
    ],
    during: [
      chkI('m-d-gather', 'Gather 10 minutes before the meeting', ['All']),
      chkI('m-d-recall', 'Recall last meeting minutes’ action items', ['All']),
      chkI('m-d-milestones', 'Update milestones', ['All']),
      chkI('m-d-agenda', 'Meeting agenda (including photography and next meeting date)', ['All']),
      chkI('m-d-minutes', 'Record meeting minutes', ['Secretary']),
      chkI('m-d-clear', 'Clear venue', ['All']),
    ],
    after: [
      chkI('m-a-minutes', 'Prepare minutes of meeting (formal/informal)', ['Secretary']),
      chkI('m-a-photos', 'Update photos/videos taken', CHK_PM),
      chkI('m-a-thanks', 'Send thank-you messages', ['President']),
    ],
  },
};

// Listeners for each activity's / meeting's checks (one per activity, like the Gantt tasks).
const CHK = { acts: {}, meets: {}, failed: {}, setKind: 'activity' };
HOOKS.data.chkTemplate = null;
HOOKS.data.chkAct = () => ({});    // activityId → [check docs]
HOOKS.data.chkMeet = () => ({});   // meetingId → [check docs]

function chkStopAll() {
  [...Object.values(CHK.acts), ...Object.values(CHK.meets)].forEach(u => { try { u(); } catch (_) { /* gone */ } });
  CHK.acts = {}; CHK.meets = {}; CHK.failed = {};
}
HOOKS.watch.push(({ wd, me }) => {
  chkStopAll();
  if (me.type === 'crew') return;          // crew never see checklists
  wd('chkTemplate', 'settings', 'checklists', { quiet: true });
  watchers.push(chkStopAll);               // stopped with the app's other listeners (sign-out, revoke)
});
// Keep one listener per activity being planned / held / closed, and one for the open meeting.
function chkSync() {
  if (S.boot !== 'app' || !S.me || isCrew()) return;
  const sync = (map, want, key, col, data) => {
    Object.keys(map).forEach(id => { if (!want.has(id)) { try { map[id](); } catch (_) { /* gone */ } delete map[id]; delete data()[id]; } });
    want.forEach(id => {
      if (map[id] || CHK.failed[key + id]) return;
      map[id] = Backend.watchCol(col(id), (list) => { data()[id] = list; scheduleRender(); }, null, () => {
        // Denied or failed: show an empty list and don't retry until the app restarts its listeners.
        CHK.failed[key + id] = true; const u = map[id]; delete map[id]; try { u && u(); } catch (_) { /* gone */ }
        data()[id] = []; scheduleRender();
      });
    });
  };
  sync(CHK.acts, new Set(S.data.activities.filter(a => ['planning', 'held', 'closed'].includes(a.stage)).map(a => a.id)), 'a:', (id) => `activities/${id}/checks`, chkActData);
  const m = S.view === 'meeting' && S.meetingId ? meetingById(S.meetingId) : null;
  sync(CHK.meets, new Set(m && m.status !== 'cancelled' ? [m.id] : []), 'm:', (id) => `meetings/${id}/checks`, chkMeetData);
}
HOOKS.afterRender.push(chkSync);

/* ---------------- template ---------------- */
const chkRoleOk = (r) => r === 'All' || ALL_ROLES.includes(r);
function chkCleanList(list) {
  const seen = new Set();
  return arr(list).filter(x => x && typeof x === 'object' && str(x.id) && str(x.text).trim())
    .map(x => ({ id: str(x.id).slice(0, 40), text: str(x.text).trim().slice(0, 160), pic: [...new Set(arr(x.pic).filter(chkRoleOk))].slice(0, 8), kind: x.kind && CHK_KINDS[x.kind] ? x.kind : '' }))
    .filter(x => { if (seen.has(x.id)) return false; seen.add(x.id); return true; }).slice(0, CHK_MAX_ITEMS);
}
// The template in use: the Advisor's (settings/checklists), else the good-practice default.
function chkTemplate() {
  const t = S.data.chkTemplate;
  const src = t && t.activity && t.meeting ? t : CHK_DEFAULT;
  const out = { activity: {}, meeting: {} };
  ['activity', 'meeting'].forEach(k => CHK_PHASES.forEach(ph => { out[k][ph] = chkCleanList((src[k] || {})[ph]); }));
  return out;
}
const chkIsDefault = () => !(S.data.chkTemplate && S.data.chkTemplate.activity && S.data.chkTemplate.meeting);

const CHK_ROLE_SHORT = { 'Vice President': 'VP', 'Publicity Exco': 'Publicity', 'Multimedia Exco': 'Multimedia', 'Event Coordinator Exco': 'Event Coord.' };
// "Secretary (Lee Xin Yi), VP (…)" — role names with whoever holds them now.
function chkPicText(pic, o = {}) {
  if (!pic.length || pic.includes('All')) return 'Everyone';
  return pic.map(r => {
    const names = o.names === false ? [] : holdersOf(r).map(m => m.name);
    const label = o.short ? (CHK_ROLE_SHORT[r] || r) : r;
    return names.length ? `${label} (${names.join(', ')})` : `${label}${o.names === false ? '' : ' (vacant)'}`;
  }).join(', ');
}
const chkPicChecks = (name, chosen) => `<div class="checks chk-pics">${['All', ...ALL_ROLES].map(r => `<label class="check"><input type="checkbox" name="${name}" value="${esc(r)}" ${chosen.includes(r) ? 'checked' : ''}> ${esc(r === 'All' ? 'Everyone (All)' : r)}</label>`).join('')}</div>`;
const chkBar = (done, total, label) => { const pct = total ? Math.round((done / total) * 100) : 0; return `<div class="chk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(label)}: ${done} of ${total} done"><i style="width:${pct}%"></i></div>`; };

/* ---------------- one activity's checklist ---------------- */
const chkOpen = (a) => !!a && ['planning', 'held'].includes(a.stage);
// Planners of the activity (director, President, VP) and Advisors set due dates and add items.
const chkPlanner = (a) => !!S.me && !isCrew() && chkOpen(a) && isActPlanner(a);
function chkCanTick(a, it) {
  if (!S.me || isCrew() || !chkOpen(a)) return false;
  if (isActPlanner(a)) return true;                 // Advisors, President, VP, the director
  const r = myRole();
  return !!r && (it.pic.includes('All') || it.pic.includes(r));
}
// S.data.chkAct / chkMeet come from HOOKS.data once someone signs in; guard anyway.
const chkActData = () => S.data.chkAct || (S.data.chkAct = {});
const chkMeetData = () => S.data.chkMeet || (S.data.chkMeet = {});
function chkStates(aid) { const m = {}; arr(chkActData()[aid]).forEach(s => { m[s.id] = s; }); return m; }
// Items the Hub already tracks tick themselves (and can't be unticked by hand), so the checklist never
// disagrees with the proposal, report, poster, photos or meeting pages. Returns the reason, or ''.
const chkDocDone = (d) => !!d && ['submitted', 'checked', 'approved', 'issued'].includes(d.status);
function chkAutoAct(a, it) {
  const live = (m) => !!m && m.status !== 'cancelled';
  switch (it.id) {
    case 'a-b-first-meeting': return typeof meetingsForActivity === 'function' && meetingsForActivity(a.id).some(live) ? 'A meeting for this event has been called' : '';
    case 'a-b-proposal': return chkDocDone(typeof actProposal === 'function' ? actProposal(a) : null) ? 'The proposal has been submitted in the Hub' : '';
    case 'a-b-poster': return (a.publicity || {}).done ? 'Poster text marked ready on the Publicity tab' : '';
    case 'a-a-report': return chkDocDone(typeof actReport === 'function' ? actReport(a) : null) ? 'The activity report has been submitted in the Hub' : '';
    case 'a-b-timetable': return arr((a.plan || {}).detailed).length ? 'The detailed itinerary is in the Hub' : '';
    case 'a-a-photos': return arr((a.media || {}).files).length || str((a.media || {}).folderUrl) ? 'Photos and videos are in the event’s Drive folder' : '';
  }
  if (it.kind === 'milestone-meeting' || it.kind === 'postmortem-meeting') return live(chkMeetingFor(a, it).m) ? 'The meeting has been called' : '';
  return '';
}
function chkAutoMeet(m, it) {
  const docOf = (type) => S.data.documents.find(d => d.type === type && d.linkId === m.id) || null;
  if (it.id === 'm-b-notice') return chkDocDone(docOf('notice')) ? 'The notice has been issued in the Hub' : '';
  if (it.id === 'm-a-minutes' || it.id === 'm-d-minutes') return chkDocDone(docOf('minutes')) ? 'The minutes have been submitted in the Hub' : '';
  return '';
}
const CHK_HUB_TRACKED = new Set(['a-b-proposal', 'a-b-poster', 'a-a-report', 'a-a-photos']);
const chkWithAuto = (st, why) => why ? { ...(st || {}), done: true, auto: why } : st;
function chkActItems(a, phase, states) {
  const st = states || chkStates(a.id);
  let n = 0;
  const tpl = chkTemplate().activity[phase].map(it => { const x = { ...it, phase, n: it.kind === 'milestone-meeting' ? ++n : 0, custom: false }; x.st = chkWithAuto(st[it.id] || null, chkAutoAct(a, x)); return x; });
  const cus = Object.values(st).filter(s => s.custom && s.custom.phase === phase && str(s.custom.text)).sort((x, y) => x.id.localeCompare(y.id))
    .map(s => ({ id: s.id, text: str(s.custom.text), pic: arr(s.custom.pic).filter(chkRoleOk), kind: '', phase, n: 0, st: s, custom: true }));
  return [...tpl, ...cus];
}
const chkAllItems = (a) => { const st = chkStates(a.id); return CHK_PHASES.flatMap(ph => chkActItems(a, ph, st)); };
// Milestones: Before items (and 'milestone' items) with a due date.
const chkMilestones = (a) => chkAllItems(a).filter(it => it.st && it.st.due && (it.phase === 'before' || it.kind === 'milestone'))
  .map(it => ({ id: it.id, text: it.text, due: it.st.due, done: !!it.st.done, pic: it.pic })).sort((x, y) => x.due.localeCompare(y.due));

const chkMeetingTitle = (a, it) => it.kind === 'postmortem-meeting' ? `${a.title} post-mortem meeting` : `${a.title} milestone meeting ${it.n || 1}`;
const chkNorm = (s) => str(s).trim().toLowerCase().replace(/\s+/g, ' ');
function chkMeetingFor(a, it) {
  const title = chkMeetingTitle(a, it);
  const list = typeof meetingsForActivity === 'function' ? meetingsForActivity(a.id) : [];
  return { title, m: list.find(m => chkNorm(m.title) === chkNorm(title)) || null };
}

function chkRow(a, it) {
  const st = it.st || {}, T = todayStr(), open = chkOpen(a);
  const can = chkCanTick(a, it), planner = chkPlanner(a);
  const late = !st.done && st.due && st.due < T;
  const ms = st.due && (it.phase === 'before' || it.kind === 'milestone');
  const id = esc(it.id), aid = esc(a.id);
  const tick = st.auto ? `<span class="check-dot on" title="${esc(st.auto)}">${ic('check', 13)}</span>` : can
    ? `<button class="check-dot ${st.done ? 'on' : ''}" data-act="chk-tick" data-id="${aid}" data-item="${id}" aria-pressed="${!!st.done}" aria-label="${st.done ? 'Mark not done' : 'Mark done'}: ${esc(it.text)}">${st.done ? ic('check', 13) : ''}</button>`
    : `<span class="check-dot ${st.done ? 'on' : ''}" ${open && !st.done ? 'title="Ticked by the person in charge, the director, President, VP or an Advisor"' : ''}>${st.done ? ic('check', 13) : ''}</span>`;
  const meta = [];
  if (st.due) meta.push(`<span class="chip ${st.done ? 'chip-draft' : late ? 'chip-rejected' : st.due <= addDays(T, 7) ? 'chip-pending' : 'chip-accent'} plain">${ms ? '<span class="chk-dia" aria-hidden="true">◆</span>' : ''}${ms ? 'Milestone · ' : ''}${late ? 'was due' : 'due'} ${esc(fmtDate(st.due))}</span>`);
  if (st.auto) meta.push(`<span class="small muted">${ic('check', 12)} ${esc(st.auto)}</span>`);
  else if (st.done) meta.push(`<span class="small muted">Done by ${esc(st.doneByName || '')} · ${esc(fmtStamp(st.doneAt))}</span>`);
  if (it.custom) meta.push('<span class="chip plain">Added for this event</span>');
  if (it.kind === 'milestone-meeting' || it.kind === 'postmortem-meeting') {
    const { m } = chkMeetingFor(a, it);
    if (m) meta.push(`<button class="link-chip chk-mlink" data-act="open-meeting" data-id="${esc(m.id)}">${ic('chat', 13)}<span>${esc(fmtDate(m.date))}</span>${typeof meetingChip === 'function' ? meetingChip(m) : ''}</button>`);
    else if (open && !st.done && typeof canCallMeeting === 'function' && canCallMeeting(a)) meta.push(`<button class="btn btn-subtle btn-sm" data-act="chk-call" data-id="${aid}" data-item="${id}">${ic('plus', 13)} Call meeting</button>`);
  }
  const edit = open && (planner || can) ? `<div class="li-side"><button class="btn btn-ghost btn-sm btn-icon" data-act="chk-edit" data-id="${aid}" data-item="${id}" aria-label="Due date and note: ${esc(it.text)}">${ic('edit', 14)}</button></div>` : '';
  return `<div class="li chk-item ${st.done ? 'is-done' : ''} ${late ? 'is-late' : ''}" data-chk-item="${id}">${tick}
    <div class="li-main"><div class="chk-text">${esc(it.text)}</div><div class="chk-pic small muted">PIC: ${esc(chkPicText(it.pic))}</div>
      ${meta.length ? `<div class="chk-meta">${meta.join('')}</div>` : ''}${st.note ? `<div class="chk-note">${esc(st.note)}</div>` : ''}</div>${edit}</div>`;
}

function renderChecklistTab(a) {
  if (!Array.isArray(chkActData()[a.id])) return `<div class="card">${emptyState('clipboard', 'Loading the checklist…', '')}</div>`;
  const open = chkOpen(a), planner = chkPlanner(a), T = todayStr();
  const st = chkStates(a.id);
  const phases = CHK_PHASES.map(ph => ({ ph, items: chkActItems(a, ph, st) }));
  const all = phases.flatMap(p => p.items), done = all.filter(i => i.st && i.st.done).length;
  const ms = chkMilestones(a);
  // Milestones still to do (overdue first, then the next ones); the done ones are counted.
  const msOpen = ms.filter(x => !x.done), msDone = ms.length - msOpen.length, MS_SHOW = 5;
  const msFoot = [msOpen.length > MS_SHOW ? `${msOpen.length - MS_SHOW} more to come` : '', msDone ? `${msDone} of ${ms.length} done` : '',
    msOpen.length ? '' : 'All milestones done.'].filter(Boolean).join(' · ');
  const msRow = (x) => `<div class="li"><span class="chk-dia ${x.due < T ? 'late' : ''}" aria-hidden="true">◆</span><div class="li-main"><div class="li-title" style="white-space:normal">${esc(x.text)}</div><div class="li-sub" style="white-space:normal">${esc(fmtDate(x.due))}${relDay(x.due) ? ' · ' + esc(relDay(x.due)) : ''} · ${esc(chkPicText(x.pic, { short: true, names: false }))}</div></div><div class="li-side">${x.due < T ? '<span class="chip chip-rejected">Overdue</span>' : ''}</div></div>`;
  const msHtml = ms.length
    ? `${msOpen.length ? `<div class="list chk-ms-list">${msOpen.slice(0, MS_SHOW).map(msRow).join('')}</div>` : ''}
      <p class="small muted chk-ms-foot">${esc(msFoot)}</p>`
    : `<p class="small muted">${planner ? 'No milestones yet. Give the Before items a due date (pencil button) and they become milestones: a diamond on the Gantt chart and a reminder for the person in charge a week before.' : 'No milestones yet. The director, President or VP set them by giving Before items a due date.'}</p>`;
  const phaseCard = ({ ph, items }) => {
    const d = items.filter(i => i.st && i.st.done).length;
    return `<div class="card chk-phase" data-phase="${ph}"><div class="card-head"><div><h3>${esc(CHK_PHASE_LABEL.activity[ph])}</h3><div class="sub">${d} of ${items.length} done</div></div>
      ${planner && items.length < CHK_MAX_ITEMS * 2 ? `<button class="btn btn-subtle btn-sm" data-act="chk-add" data-id="${esc(a.id)}" data-phase="${ph}">${ic('plus', 14)} Add item</button>` : ''}</div>
      <div class="chk-phase-bar">${chkBar(d, items.length, CHK_PHASE_LABEL.activity[ph])}</div>
      <div class="list">${items.length ? items.map(it => chkRow(a, it)).join('') : emptyState('clipboard', 'No items', '')}</div></div>`;
  };
  return `<div class="stack">
    <div class="card chk-sum"><div class="card-body">
      <div class="row chk-sum-top"><div style="flex:1;min-width:0"><h3>Good-practice checklist</h3><p class="small muted" style="margin-top:4px">From the club’s Good Practice for Handling Club Activities and Meetings. PIC = person in charge: they tick their items, and so can the director, President, VP and the Advisors.</p></div>
        <div class="chk-pct"><b>${all.length ? Math.round((done / all.length) * 100) : 0}%</b><span>${done} of ${all.length}</span></div></div>
      ${chkBar(done, all.length, 'Whole checklist')}
      ${!open ? `<div class="notice" style="margin-top:12px">${ic('lock', 17)}<div>This activity is closed, so its checklist is read-only.</div></div>` : ''}
      <div class="label chk-ms-head">${ic('flag', 14)} Milestones</div>${msHtml}
    </div></div>
    ${phases.map(phaseCard).join('')}
  </div>`;
}
HOOKS.actTabs.push((a) => ['planning', 'held', 'closed'].includes(a.stage) && !a.legacy ? [['checklist', 'Checklist', 'clipboard', 'overview']] : []);
HOOKS.actTabRender.checklist = renderChecklistTab;

// Milestones not done yet → diamonds on the Gantt chart.
HOOKS.ganttMarks.push((a) => isCrew() ? [] : chkMilestones(a).filter(x => !x.done).map(x => ({ date: x.due, label: 'Milestone: ' + x.text })));

// To-dos: my items (by PIC role; the director also gets 'All' and President/VP items) due within 7 days or overdue.
function chkTodos() {
  if (!S.me || S.me.type !== 'member') return [];
  const role = myRole(), T = todayStr(), soon = addDays(T, 7), out = [];
  S.data.activities.filter(chkOpen).forEach(a => {
    if (!Array.isArray(chkActData()[a.id])) return;
    const dir = isActDirector(a);
    chkAllItems(a).forEach(it => {
      const st = it.st || {};
      if (!st.due || st.done || st.due > soon) return;
      if (CHK_HUB_TRACKED.has(it.id)) return;   // the Hub already lists these (write the proposal, poster text, report, photos)
      const mine = it.pic.includes(role) || (dir && (it.pic.includes('All') || it.pic.some(r => PLANNER_ROLES.includes(r))));
      if (!mine) return;
      const late = st.due < T;
      out.push({ icon: 'clipboard', title: it.text, sub: `${a.title} · checklist · ${late ? 'was due' : 'due'} ${fmtDate(st.due)}${late ? '' : relDay(st.due) ? ' (' + relDay(st.due).toLowerCase() + ')' : ''}`,
        cta: 'Open', label: 'Open', hot: st.due <= T, act: `data-act="open-activity" data-id="${esc(a.id)}" data-tab="checklist"`, data: { id: a.id, tab: 'checklist' } });
    });
  });
  return out.sort((x, y) => (y.hot ? 1 : 0) - (x.hot ? 1 : 0));
}
HOOKS.todos.push(chkTodos);

/* ---------------- forms ---------------- */
function chkFind(aid, itemId) {
  const a = actById(aid);
  if (!a) return {};
  return { a, it: chkAllItems(a).find(x => x.id === itemId) || null };
}
function openChkItemForm(a, it) {
  const st = it.st || {}, planner = chkPlanner(a), can = chkCanTick(a, it);
  const ms = it.phase === 'before' || it.kind === 'milestone';
  openModal(`${modalHead(it.custom && planner ? 'Edit checklist item' : 'Checklist item')}
    <form data-form="chk-item" data-id="${esc(a.id)}" data-item="${esc(it.id)}" novalidate><div class="modal-body"><div class="form-grid">
      ${it.custom && planner
        ? `<div class="field full"><label for="ck-text">Item<span class="req">*</span></label><input class="input" id="ck-text" name="text" maxlength="160" required value="${esc(it.text)}"></div>
           <div class="field full"><span class="label">Person in charge (PIC)</span>${chkPicChecks('pic', it.pic)}</div>`
        : `<div class="full"><b>${esc(it.text)}</b><div class="small muted" style="margin-top:3px">PIC: ${esc(chkPicText(it.pic))}</div></div>`}
      ${planner ? `<div class="field"><label for="ck-due">Due date</label><input class="input" id="ck-due" name="due" type="date" data-weekhint value="${esc(st.due || '')}"><span class="help">${ms ? 'A due date makes this a milestone: a diamond on the Gantt chart and a reminder for the PIC a week before.' : 'The PIC is reminded a week before.'}</span></div>` : ''}
      ${can ? `<div class="field ${planner ? '' : 'full'}"><label for="ck-note">Note (optional)</label><textarea class="input" id="ck-note" name="note" maxlength="200" rows="3" placeholder="e.g. what’s left, or where to find it">${esc(st.note || '')}</textarea></div>` : ''}
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot">${it.custom && planner ? `<div class="left"><button type="button" class="btn btn-danger" data-act="chk-del" data-id="${esc(a.id)}" data-item="${esc(it.id)}">${ic('trash', 14)} Remove</button></div>` : ''}<button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
}
function openChkAddForm(a, phase) {
  openModal(`${modalHead('Add a checklist item')}
    <form data-form="chk-add" data-id="${esc(a.id)}" data-phase="${esc(phase)}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="small muted full">Only for <b>${esc(a.title)}</b>, ${esc(CHK_PHASE_LABEL.activity[phase].toLowerCase())}. The club-wide list is in Club settings (Advisors).</p>
      <div class="field full"><label for="ck-text">Item<span class="req">*</span></label><input class="input" id="ck-text" name="text" maxlength="160" required placeholder="e.g. Print the stage banner"></div>
      <div class="field full"><span class="label">Person in charge (PIC)<span class="req">*</span></span>${chkPicChecks('pic', [])}</div>
      <div class="field"><label for="ck-due">Due date</label><input class="input" id="ck-due" name="due" type="date" data-weekhint></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Add item</button></div></form>`);
}
const chkCol = (aid) => `activities/${aid}/checks`;
const chkDoneData = (done) => done ? { done: true, doneBy: S.me.uid, doneByName: S.me.name, doneAt: now() } : { done: false, doneBy: null, doneByName: null, doneAt: null };
const chkPicFrom = (fd) => { const p = fd.getAll('pic').map(String).filter(chkRoleOk); return p.includes('All') ? ['All'] : p.slice(0, 8); };
const chkIsDate = (s) => s === '' || /^\d{4}-\d{2}-\d{2}$/.test(s);

Object.assign(ACTS, {
  async 'chk-tick'(d, el) {
    const { a, it } = chkFind(d.id, d.item);
    if (!it) return toast('That item is no longer on the checklist.', true);
    if (!chkCanTick(a, it)) return toast(chkOpen(a) ? 'Only the person in charge, the director, President, VP or an Advisor can tick this.' : 'This activity is closed.', true);
    if (it.st && it.st.auto) return toast(it.st.auto + '. It ticks itself.', false);
    const done = !(it.st && it.st.done);
    if (!done && it.st.doneBy !== S.me.uid && !isActPlanner(a)) return toast(`Only ${it.st.doneByName || 'whoever ticked it'}, the director, President, VP or an Advisor can untick this.`, true);
    await withBusy(el, async () => {
      try {
        if (it.st) await Backend.updateDoc(chkCol(a.id), it.id, { ...chkDoneData(done), ...actorStamp() });
        else await Backend.setDoc(chkCol(a.id), it.id, { ...chkDoneData(done), due: '', note: '', ...actorStamp() });
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
  'chk-edit'(d) {
    const { a, it } = chkFind(d.id, d.item);
    if (!it) return toast('That item is no longer on the checklist.', true);
    if (!chkPlanner(a) && !chkCanTick(a, it)) return toast('Only the person in charge, the director, President, VP or an Advisor can change this.', true);
    openChkItemForm(a, it);
  },
  'chk-add'(d) { const a = actById(d.id); if (a && chkPlanner(a) && CHK_PHASES.includes(d.phase)) openChkAddForm(a, d.phase); },
  async 'chk-del'(d) {
    const { a, it } = chkFind(d.id, d.item);
    if (!it || !it.custom || !chkPlanner(a)) return;
    if (!(await confirmDialog({ title: 'Remove this item?', body: `<b>${esc(it.text)}</b> is removed from this event’s checklist.`, confirm: 'Remove', danger: true }))) return;
    try { await Backend.deleteDoc(chkCol(a.id), it.id); toast('Item removed'); } catch (e) { toast(friendlyError(e), true); }
  },
  'chk-call'(d) {
    const { a, it } = chkFind(d.id, d.item);
    if (!it) return;
    if (typeof canCallMeeting !== 'function' || !canCallMeeting(a)) return toast('Only the President, VP or this event’s director can call a meeting.', true);
    const { title, m } = chkMeetingFor(a, it);
    if (m) return openMeeting(m.id);
    openMeetingForm(null, { activityId: a.id, title, date: (it.st && it.st.due) || '' });
  },
});
Object.assign(FORMS, {
  async 'chk-item'(form, fd, btn) {
    const { a, it } = chkFind(form.dataset.id, form.dataset.item);
    if (!it) return formErr(form, 'That item is no longer on the checklist.');
    const planner = chkPlanner(a), can = chkCanTick(a, it), st = it.st || {};
    const data = {};
    if (planner) {
      const due = val(fd, 'due');
      if (!chkIsDate(due)) return formErr(form, 'Pick a valid date, or leave it empty.');
      if (due !== str(st.due)) data.due = due;
      if (it.custom) {
        const text = val(fd, 'text').replace(/\s+/g, ' '), pic = chkPicFrom(fd);
        if (!text) return formErr(form, 'Write the item.');
        if (!pic.length) return formErr(form, 'Choose who is in charge.');
        if (text !== it.text || pic.join('|') !== it.pic.join('|')) data.custom = { text: text.slice(0, 160), pic, phase: it.phase };
      }
    }
    if (can) { const note = val(fd, 'note').slice(0, 200); if (note !== str(st.note)) data.note = note; }
    if (!planner && !can) return formErr(form, 'You can’t change this item.');
    if (!Object.keys(data).length) { closeModal(); return; }
    await withBusy(btn, async () => {
      try {
        if (it.st) await Backend.updateDoc(chkCol(a.id), it.id, { ...data, ...actorStamp() });
        else await Backend.setDoc(chkCol(a.id), it.id, { ...chkDoneData(false), due: '', note: '', ...data, ...actorStamp() });
        closeModal(); toast('Saved');
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'chk-add'(form, fd, btn) {
    const a = actById(form.dataset.id), phase = form.dataset.phase;
    if (!a || !chkPlanner(a) || !CHK_PHASES.includes(phase)) return formErr(form, 'Only the director, President, VP or an Advisor can add items.');
    const text = val(fd, 'text').replace(/\s+/g, ' '), pic = chkPicFrom(fd), due = val(fd, 'due');
    if (!text) return formErr(form, 'Write the item.');
    if (!pic.length) return formErr(form, 'Choose who is in charge.');
    if (!chkIsDate(due)) return formErr(form, 'Pick a valid date, or leave it empty.');
    // Ids sort in the order they were added: c-<time in base 36><random>.
    const id = 'c-' + now().toString(36) + Math.random().toString(36).slice(2, 5);
    await withBusy(btn, async () => {
      try { await Backend.setDoc(chkCol(a.id), id, { ...chkDoneData(false), due, note: '', custom: { text: text.slice(0, 160), pic, phase }, ...actorStamp() }); closeModal(); toast('Item added'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});

/* ---------------- meeting checklist (card on the meeting page) ---------------- */
function chkMeetCanTick(m) {
  if (!S.me || isCrew() || !m || m.status === 'cancelled') return false;
  if (isAdmin()) return true;
  const r = myRole();
  if (!r) return false;
  return ['President', 'Vice President', 'Secretary'].includes(r) || (m.initiatedBy || {}).uid === S.me.uid
    || arr(m.noticeWriters).includes(S.me.uid) || arr(m.minuteWriters).includes(S.me.uid);
}
function chkMeetItems(m) {
  const st = {}; arr(chkMeetData()[m.id]).forEach(s => { st[s.id] = s; });
  const t = chkTemplate().meeting;
  return CHK_PHASES.map(ph => ({ ph, items: t[ph].map(it => ({ ...it, phase: ph, st: chkWithAuto(st[it.id] || null, chkAutoMeet(m, it)) })) }));
}
function chkMeetingCard(m) {
  if (!m || isCrew() || m.status === 'cancelled' || m.legacy) return '';
  const head = (sub, extra = '') => `<div class="card-head"><div><h3>Meeting checklist</h3><div class="sub">${sub}</div></div>${extra}</div>`;
  if (!Array.isArray(chkMeetData()[m.id])) return `<div class="card chk-mcard">${head('Loading…')}</div>`;
  const can = chkMeetCanTick(m);
  const groups = chkMeetItems(m);
  const all = groups.flatMap(g => g.items), done = all.filter(i => i.st && i.st.done).length;
  const row = (it) => {
    const st = it.st || {};
    const tick = st.auto ? `<span class="check-dot on" title="${esc(st.auto)}">${ic('check', 13)}</span>` : can ? `<button class="check-dot ${st.done ? 'on' : ''}" data-act="chk-mtick" data-id="${esc(m.id)}" data-item="${esc(it.id)}" aria-pressed="${!!st.done}" aria-label="${st.done ? 'Mark not done' : 'Mark done'}: ${esc(it.text)}">${st.done ? ic('check', 13) : ''}</button>` : `<span class="check-dot ${st.done ? 'on' : ''}">${st.done ? ic('check', 13) : ''}</span>`;
    return `<div class="li chk-item ${st.done ? 'is-done' : ''}">${tick}<div class="li-main"><div class="chk-text">${esc(it.text)}</div><div class="chk-pic small muted">PIC: ${esc(chkPicText(it.pic, { short: true }))}${st.auto ? ` · ${esc(st.auto)}` : st.done ? ` · done by ${esc(st.doneByName || '')}, ${esc(fmtStamp(st.doneAt))}` : ''}</div></div></div>`;
  };
  const a = m.activityId ? actById(m.activityId) : null;
  return `<div class="card chk-mcard">${head(`Good practice · ${done} of ${all.length} done${can ? '' : ' · ticked by the meeting’s organisers and writers'}`, a ? `<button class="btn btn-ghost btn-sm" data-act="open-activity" data-id="${esc(a.id)}" data-tab="checklist">${ic('clipboard', 14)} Event checklist</button>` : '')}
    <div class="chk-phase-bar">${chkBar(done, all.length, 'Meeting checklist')}</div>
    ${groups.map(g => `<div class="chk-mgroup"><div class="chk-mgroup-head">${esc(CHK_PHASE_LABEL.meeting[g.ph])} <span class="muted">${g.items.filter(i => i.st && i.st.done).length}/${g.items.length}</span></div><div class="list">${g.items.map(row).join('')}</div></div>`).join('')}</div>`;
}
HOOKS.meetingCards.push(chkMeetingCard);
Object.assign(ACTS, {
  async 'chk-mtick'(d, el) {
    const m = meetingById(d.id);
    if (!m) return toast('That meeting no longer exists.', true);
    if (!chkMeetCanTick(m)) return toast('Only the meeting’s organisers, its writers, the Secretary or an Advisor can tick this.', true);
    const it = chkMeetItems(m).flatMap(g => g.items).find(x => x.id === d.item);
    if (!it) return;
    if (it.st && it.st.auto) return toast(it.st.auto + '. It ticks itself.', false);
    const done = !(it.st && it.st.done), col = `meetings/${m.id}/checks`;
    if (!done && it.st.doneBy !== S.me.uid && !isAdmin()) return toast(`Only ${it.st.doneByName || 'whoever ticked it'} or an Advisor can untick this.`, true);
    await withBusy(el, async () => {
      try {
        if (it.st) await Backend.updateDoc(col, it.id, { ...chkDoneData(done), ...actorStamp() });
        else await Backend.setDoc(col, it.id, { ...chkDoneData(done), ...actorStamp() });
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
});

/* ---------------- Club settings: the template (Advisors) ---------------- */
function chkSettingsCard() {
  if (!isAdmin()) return '';
  const kind = CHK.setKind === 'meeting' ? 'meeting' : 'activity';
  const t = chkTemplate(), raw = S.data.chkTemplate;
  const btn = (act, ph, i, icon, label, dis, extra = '') => `<button type="button" class="btn btn-ghost btn-sm btn-icon ${extra ? 'chk-rot' : ''}" data-act="${act}" data-kind="${kind}" data-phase="${ph}" data-i="${i}" ${extra} aria-label="${esc(label)}" ${dis ? 'disabled' : ''}>${ic(icon, 14)}</button>`;
  const phase = (ph) => {
    const list = t[kind][ph];
    return `<div class="chk-set-phase"><div class="row row-wrap chk-set-phead"><b>${esc(CHK_PHASE_LABEL[kind][ph])}</b><span class="small muted">${list.length} item${list.length === 1 ? '' : 's'}</span><span class="spacer"></span>
        ${list.length < CHK_MAX_ITEMS ? `<button type="button" class="btn btn-subtle btn-sm" data-act="chk-tpl-add" data-kind="${kind}" data-phase="${ph}">${ic('plus', 14)} Add item</button>` : ''}</div>
      <div class="list chk-set-list">${list.map((it, i) => `<div class="li"><div class="li-main"><div class="chk-text">${esc(it.text)}</div><div class="small muted">PIC: ${esc(chkPicText(it.pic, { names: false }))}${it.kind ? ` · <span class="chip chip-accent plain">${esc(CHK_KINDS[it.kind])}</span>` : ''}</div></div>
        <div class="row-btns">${btn('chk-tpl-move', ph, i, 'chevL', 'Move up: ' + it.text, i === 0, 'data-dir="-1"')}${btn('chk-tpl-move', ph, i, 'chevR', 'Move down: ' + it.text, i === list.length - 1, 'data-dir="1"')}${btn('chk-tpl-edit', ph, i, 'edit', 'Edit: ' + it.text)}${btn('chk-tpl-del', ph, i, 'trash', 'Remove: ' + it.text)}</div></div>`).join('') || '<p class="small muted" style="padding:8px 0">No items.</p>'}</div></div>`;
  };
  return `<div class="card chk-set" id="chk-settings"><div class="card-head"><div><h3>Good-practice checklists</h3><div class="sub">What every activity’s and meeting’s checklist starts with (PIC = person in charge). Changes apply to all of them; ticks already made are kept.</div></div>
      <div class="seg" role="tablist">${[['activity', 'Activities'], ['meeting', 'Meetings']].map(([k, l]) => `<button class="${kind === k ? 'on' : ''}" data-act="chk-set-kind" data-kind="${k}" role="tab" aria-selected="${kind === k}">${l}</button>`).join('')}</div></div>
    <div class="card-body stack" style="gap:18px">${CHK_PHASES.map(phase).join('')}
      <div class="row row-wrap chk-set-foot"><span class="small muted" style="flex:1;min-width:200px">${chkIsDefault() ? 'Using the club’s good-practice default.' : `Changed by ${esc(str(raw.updatedByName) || 'an Advisor')}, ${esc(fmtStamp(raw.updatedAt))}.`}</span>
        ${chkIsDefault() ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-act="chk-tpl-reset">${ic('undo', 14)} Reset to the good-practice default</button>`}</div></div></div>`;
}
HOOKS.settingsCards.push(chkSettingsCard);

async function chkTplWrite(change, okMsg) {
  const t = clone(chkTemplate());
  if (change(t) === false) return false;
  try {
    await Backend.setDoc('settings', 'checklists', { activity: t.activity, meeting: t.meeting, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });
    if (okMsg) toast(okMsg);
    return true;
  } catch (e) { toast(friendlyError(e), true); return false; }
}
const chkTplStrip = (it) => (it.kind ? { id: it.id, text: it.text, pic: it.pic, kind: it.kind } : { id: it.id, text: it.text, pic: it.pic });
function openChkTplForm(kind, phase, i) {
  const it = i != null ? chkTemplate()[kind][phase][i] : { text: '', pic: [], kind: '' };
  if (!it) return;
  openModal(`${modalHead(i != null ? 'Edit checklist item' : 'Add a checklist item')}
    <form data-form="chk-tpl" data-kind="${kind}" data-phase="${phase}" data-i="${i != null ? i : ''}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="small muted full">${esc(kind === 'activity' ? 'Activities' : 'Meetings')} · ${esc(CHK_PHASE_LABEL[kind][phase])}</p>
      <div class="field full"><label for="ct-text">Item<span class="req">*</span></label><input class="input" id="ct-text" name="text" maxlength="160" required value="${esc(it.text)}"></div>
      <div class="field full"><span class="label">Person in charge (PIC)<span class="req">*</span></span>${chkPicChecks('pic', it.pic)}</div>
      ${kind === 'activity' ? `<div class="field full"><label for="ct-kind">Type</label><select class="input" id="ct-kind" name="kind">${Object.entries(CHK_KINDS).map(([k, l]) => `<option value="${k}" ${k === (it.kind || '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <span class="help">Milestone and post-mortem meetings get a Call meeting button. A Milestone counts as one even after the event.</span></div>` : ''}
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${i != null ? 'Save' : 'Add item'}</button></div></form>`);
}
const chkTplArgs = (d) => ({ kind: d.kind === 'meeting' ? 'meeting' : 'activity', phase: CHK_PHASES.includes(d.phase) ? d.phase : 'before', i: Number(d.i) });
Object.assign(ACTS, {
  'chk-set-kind'(d) { CHK.setKind = d.kind === 'meeting' ? 'meeting' : 'activity'; render(); },
  'chk-tpl-add'(d) { if (!isAdmin()) return; const { kind, phase } = chkTplArgs(d); openChkTplForm(kind, phase, null); },
  'chk-tpl-edit'(d) { if (!isAdmin()) return; const { kind, phase, i } = chkTplArgs(d); openChkTplForm(kind, phase, i); },
  async 'chk-tpl-move'(d, el) {
    if (!isAdmin()) return;
    const { kind, phase, i } = chkTplArgs(d), j = i + Number(d.dir);
    await withBusy(el, () => chkTplWrite(t => { const l = t[kind][phase]; if (j < 0 || j >= l.length || !l[i]) return false; [l[i], l[j]] = [l[j], l[i]]; t[kind][phase] = l.map(chkTplStrip); }));
  },
  async 'chk-tpl-del'(d) {
    if (!isAdmin()) return;
    const { kind, phase, i } = chkTplArgs(d); const it = chkTemplate()[kind][phase][i]; if (!it) return;
    if (!(await confirmDialog({ title: 'Remove this item?', body: `<b>${esc(it.text)}</b> is taken off every ${kind === 'activity' ? 'activity’s' : 'meeting’s'} checklist. Ticks already made on it are kept, so adding it back (or resetting) brings them back.`, confirm: 'Remove', danger: true }))) return;
    await chkTplWrite(t => { t[kind][phase] = t[kind][phase].filter(x => x.id !== it.id).map(chkTplStrip); }, 'Item removed');
  },
  async 'chk-tpl-reset'() {
    if (!isAdmin()) return;
    if (!(await confirmDialog({ title: 'Reset to the good-practice default?', body: 'Both checklists (activities and meetings) go back to the club’s Good Practice document. Items you added are taken off; ticks already made are kept.', confirm: 'Reset' }))) return;
    try { await Backend.setDoc('settings', 'checklists', { ...clone(CHK_DEFAULT), updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name }); toast('Checklists reset to the default'); }
    catch (e) { toast(friendlyError(e), true); }
  },
});
Object.assign(FORMS, {
  async 'chk-tpl'(form, fd, btn) {
    if (!isAdmin()) return formErr(form, 'Only an Advisor can change the checklists.');
    const { kind, phase } = chkTplArgs(form.dataset);
    const i = form.dataset.i === '' ? null : Number(form.dataset.i);
    const text = val(fd, 'text').replace(/\s+/g, ' '), pic = chkPicFrom(fd), k = kind === 'activity' && CHK_KINDS[val(fd, 'kind')] ? val(fd, 'kind') : '';
    if (!text) return formErr(form, 'Write the item.');
    if (!pic.length) return formErr(form, 'Choose who is in charge.');
    const cur = chkTemplate()[kind][phase];
    if (i == null && cur.length >= CHK_MAX_ITEMS) return formErr(form, `A list can hold up to ${CHK_MAX_ITEMS} items.`);
    const item = { text: text.slice(0, 160), pic, kind: k };
    await withBusy(btn, async () => {
      const ok = await chkTplWrite(t => {
        const l = t[kind][phase];
        if (i == null) l.push({ id: `${kind[0]}-${phase[0]}-${rid().slice(0, 8)}`, ...item });
        else if (l[i]) l[i] = { ...l[i], ...item };
        else return false;
        t[kind][phase] = l.map(chkTplStrip);
      }, i == null ? 'Item added' : 'Item saved');
      if (ok) closeModal(); else formErr(form, 'Couldn’t save. Try again.');
    });
  },
});

/* ---------------- demo data ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, T, put } = ctx;
  const P = Object.fromEntries(ctx.people.map(p => [p.uid, p]));
  const om = ctx.get('activities', 'act-openmic');
  if (!om) return;
  const ev = om.date || addDays(T, 12);
  const by = (uid, daysAgo) => ({ done: true, doneBy: uid, doneByName: P[uid].name, doneAt: t - daysAgo * D, updatedAt: t - daysAgo * D, lastEditedBy: uid, lastEditedByName: P[uid].name });
  const open = (uid, daysAgo) => ({ done: false, doneBy: null, doneByName: null, doneAt: null, updatedAt: t - daysAgo * D, lastEditedBy: uid, lastEditedByName: P[uid].name });
  const c = (id, data) => put('activities/act-openmic/checks', id, { due: '', note: '', ...data });
  c('a-b-committee', { ...by('demo-pres', 19) });
  c('a-b-first-meeting', { ...by('demo-vp', 17), note: 'Held in the music room; agreed a monthly format.' });
  c('a-b-milestones', { ...by('demo-mm', 16), due: addDays(ev, -28) });
  c('a-b-proposal', { ...open('demo-mm', 15), due: addDays(T, 2) });
  c('a-b-poster', { ...open('demo-mm', 15), due: addDays(T, 1), note: 'Use the poster maker on the Publicity tab.' });
  c('a-b-invite', { ...open('demo-mm', 15), due: addDays(T, -2) });
  c('a-b-promote', { ...open('demo-mm', 15), due: addDays(T, 4) });
  c('a-b-logistics', { ...open('demo-mm', 15), due: addDays(T, 6) });
  c('a-b-mm1', { ...by('demo-vp', 8), due: addDays(T, -8) });
  c('a-b-mm2', { ...open('demo-mm', 15), due: addDays(T, 5) });
  c('a-b-rehearsal', { ...open('demo-mm', 15), due: addDays(ev, -1) });
  c('c-om0banner', { ...open('demo-mm', 10), due: addDays(T, 8), custom: { text: 'Print the stage banner', pic: ['Publicity Exco'], phase: 'before' } });
  const mt = (id, data) => put('meetings/mt-om/checks', id, data);
  mt('m-b-decide', { ...by('demo-mm', 3) });
  mt('m-b-notice', { ...by('demo-mm', 2) });
});
