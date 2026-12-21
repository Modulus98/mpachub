/* =====================================================================
   ACTIVITIES — idea → review → approval → director → planning → event → after event
   ===================================================================== */
const ACT_STAGES = {
  idea:        { label: 'Idea · with President/VP',   chip: 'chip-pending' },
  recommended: { label: 'Recommended · with Advisor', chip: 'chip-pending' },
  rejected:    { label: 'Not approved',               chip: 'chip-rejected' },
  withdrawn:   { label: 'Withdrawn',                  chip: 'chip-draft' },
  approved:    { label: 'Approved · needs a director', chip: 'chip-accent' },
  director:    { label: 'Director · with Advisor',    chip: 'chip-pending' },
  planning:    { label: 'Planning',                   chip: 'chip-approved' },
  held:        { label: 'After the event',            chip: 'chip-accent' },
  closed:      { label: 'Closed',                     chip: 'chip-draft' },
};
const ACT_STEPS = [
  ['idea', 'Idea'], ['recommended', 'Reviewed by President/VP'], ['approved', 'Approved by Advisor'],
  ['director', 'Director assigned'], ['planning', 'Director approved · planning'], ['held', 'Event held'], ['closed', 'Report & accounts done'],
];
const ACT_ORDER = ['idea', 'recommended', 'approved', 'director', 'planning', 'held', 'closed'];
const actById = (id) => S.data.activities.find(a => a.id === id) || null;
const actDate = (a) => str(a.date || a.proposedDate);
const actChip = (a) => `<span class="chip ${(ACT_STAGES[a.stage] || {}).chip || ''}">${esc((ACT_STAGES[a.stage] || { label: a.stage }).label)}</span>`;
const actWhen = (a) => [a.date ? fmtDate(a.date, { long: true }) + (a.endDate && a.endDate !== a.date ? ' – ' + fmtDate(a.endDate, { long: true }) : '') : a.proposedDate ? 'Proposed for ' + fmtDate(a.proposedDate) : 'Date to be set', timeRange(a.startTime, a.endTime)].filter(Boolean).join(', ');
const planStage = (a) => ['planning', 'held', 'closed'].includes(a.stage);
function isActDirector(a) { return !!(a && a.director && S.me && a.director.uid === S.me.uid && planStage(a)); }
function isActPlanner(a) { return isAdmin() || PLANNER_ROLES.includes(myRole()) || isActDirector(a); }
const isProposer = (a) => !!(a && a.proposer && S.me && a.proposer.uid === S.me.uid);
const actTasks = (a) => arr(S.data.tasks[a.id]).slice().sort((x, y) => (num(x.order) - num(y.order)) || str(x.start).localeCompare(str(y.start)));
const actProposal = (a) => docsFor(a.id, 'proposal')[0] || null;
const actReport = (a) => docsFor(a.id, 'report')[0] || null;
const myFeedback = (a) => (a.feedback || {})[S.me && S.me.uid] || null;
const actStampData = () => ({ updatedAt: now(), lastEditedBy: S.me.uid, lastEditedByName: S.me.name });
function memberByUid(uid) { return S.data.members.find(m => m.id === uid) || null; }

// What still needs doing in planning (shown as a checklist on the activity).
function actChecklist(a) {
  const p = actProposal(a), pf = (p && p.finance) || {};
  const pub = a.publicity || {};
  return [
    { key: 'plan', label: 'Gantt chart & itinerary shared with the event committee', who: 'Director, President, VP', done: (a.plan || {}).status === 'shared' },
    { key: 'proposal', label: 'Proposal written', who: 'Secretary', done: !!p && ['submitted', 'checked', 'approved'].includes(p.status), sub: p ? docStatusLabel(p) : 'Not started' },
    { key: 'budget', label: 'Budget (Part C) complete', who: 'Treasurer', done: !!pf.done },
    { key: 'publicity', label: 'Poster & advertisement text ready', who: 'Publicity / Multimedia', done: !!pub.done },
    { key: 'president', label: 'Proposal approved by the President', who: 'President / VP', done: !!p && ['checked', 'approved'].includes(p.status) },
    { key: 'advisor', label: 'Proposal confirmed by the Advisor', who: 'Advisor', done: !!p && p.status === 'approved' },
  ];
}

/* ---------------- what needs me ---------------- */
function actTodosFor(a) {
  const out = [];
  const role = myRole(), admin = isAdmin(), uid = S.me.uid;
  const go = (tab) => `data-act="open-activity" data-id="${esc(a.id)}"${tab ? ` data-tab="${tab}"` : ''}`;
  const add = (icon, title, sub, cta, tab, hot) => out.push({ icon, title, sub, cta, hot: !!hot, act: go(tab) });
  const p = actProposal(a), r = actReport(a);
  if (admin) {
    if (a.stage === 'recommended') add('approvals', `Decide on the idea: ${a.title}`, `Recommended by ${(a.review || {}).byName || 'the President'}`, 'Decide', '', true);
    if (a.stage === 'director') add('user', `Approve the event director for ${a.title}`, `${(a.director || {}).name || ''} proposed by ${(a.directorSetBy || {}).name || 'the President'}`, 'Decide', '', true);
    if (a.stage === 'held' && r && r.status === 'approved' && a.posting) add('check', `Close ${a.title}`, 'Report reviewed and accounts posted', 'Close', 'after');
    return out;
  }
  if (PLANNER_ROLES.includes(role)) {
    if (a.stage === 'idea' && !isProposer(a)) add('bulb', `Review the idea: ${a.title}`, `Proposed by ${(a.proposer || {}).name}`, 'Review', '', true);
    if (a.stage === 'approved') add('user', `Assign a director for ${a.title}`, 'Approved by the Advisor', 'Assign', '', true);
  }
  if (planStage(a) && isActPlanner(a)) {
    if (a.stage === 'planning' && (a.plan || {}).status !== 'shared') add('gantt', `Plan ${a.title}`, 'Gantt chart and itinerary, then share them with the event committee', 'Plan', 'plan');
    if (a.stage === 'held' && !myFeedback(a)) add('chat', `Feedback on ${a.title}`, 'How did it go? (Director, President, VP)', 'Give feedback', 'after');
  }
  if (DOC_CHECK_ROLES.includes(role) && p && p.status === 'submitted') add('approvals', `Approve the proposal: ${a.title}`, 'The Secretary and Treasurer have finished', 'Review', 'proposal', true);
  if (role === 'Secretary') {
    if (a.stage === 'planning' && !p) add('send', `Write the proposal for ${a.title}`, 'Student activity proposal for Student Affairs', 'Start', 'proposal', true);
    if (p && (p.status === 'draft' || p.status === 'returned')) add('send', `Finish the proposal for ${a.title}`, p.status === 'returned' ? 'Returned: ' + str(p.returnNote).slice(0, 80) : docStatusLabel(p), 'Continue', 'proposal', p.status === 'returned');
    if (a.stage === 'held' && !r) add('docs', `Write the report for ${a.title}`, 'Student activity report', 'Start', 'after', true);
  }
  if (role === 'Treasurer') {
    if (p && (p.status === 'draft' || p.status === 'returned') && !(p.finance || {}).done) add('wallet', `Budget for ${a.title}`, 'Fill in Part C of the proposal, then mark it complete', 'Fill in', 'proposal', true);
    if (r && (r.status === 'draft' || r.status === 'returned') && !(r.finance || {}).done) add('wallet', `Actual income and spending for ${a.title}`, 'Part C of the report', 'Fill in', 'after');
    if (a.stage === 'held' && r && (r.finance || {}).done && !a.posting) add('book', `Post ${a.title} to the club accounts`, 'Journal entry from the report’s Part C', 'Post', 'after', true);
  }
  if (PUBLICITY_ROLES.includes(role) && a.stage === 'planning' && !(a.publicity || {}).done) add('megaphone', `Poster & ads text for ${a.title}`, actWhen(a), 'Write', 'publicity');
  if (MEDIA_ROLES.includes(role) && a.stage === 'held' && !arr((a.media || {}).files).length && !(a.media || {}).folderUrl) add('upload', `Photos & videos of ${a.title}`, 'Upload them to the club Google Drive', 'Upload', 'after');
  return out;
}
function myTaskTodos() {
  const email = myEmail(); if (!email) return [];
  const out = [];
  S.data.activities.forEach(a => actTasks(a).filter(t => !t.done && str(t.ownerEmail).toLowerCase() === email).forEach(t => {
    const late = t.end && t.end < todayStr();
    out.push({ icon: 'tasks', title: t.name, sub: `${a.title} · ${t.end ? (late ? 'was due ' : 'due ') + fmtDate(t.end) : 'no due date'}`, hot: late, cta: 'Open', act: `data-act="open-activity" data-id="${esc(a.id)}" data-tab="plan"` });
  }));
  return out;
}
const myActivityTodos = () => S.me ? S.data.activities.flatMap(actTodosFor) : [];
const advisorActivityQueue = () => S.data.activities.filter(a => a.stage === 'recommended' || a.stage === 'director');
function todoList(list, limit = 8, empty = 'Nothing waiting for you') {
  return `<div class="list">${list.length ? list.slice(0, limit).map(t => `<div class="li"><span class="role-ic" style="width:32px;height:32px;${t.hot ? 'background:var(--pending-soft);color:var(--pending)' : ''}">${ic(t.icon, 15)}</span>
      <div class="li-main"><div class="li-title" style="white-space:normal">${esc(t.title)}</div><div class="li-sub" style="white-space:normal">${esc(t.sub)}</div></div>
      <div class="li-side"><button class="btn ${t.hot ? 'btn-primary' : 'btn-ghost'} btn-sm" ${t.act}>${esc(t.cta)}</button></div></div>`).join('') + (list.length > limit ? `<div class="li small muted">+${list.length - limit} more</div>` : '')
    : emptyState('check', empty, '')}</div>`;
}

/* ---------------- list ---------------- */
const ACT_TABS = [
  ['active', 'In progress', (a) => ['approved', 'director', 'planning', 'held'].includes(a.stage)],
  ['ideas', 'Ideas', (a) => ['idea', 'recommended'].includes(a.stage)],
  ['done', 'Closed', (a) => a.stage === 'closed'],
  ['no', 'Not approved', (a) => ['rejected', 'withdrawn'].includes(a.stage)],
];
function actRow(a) {
  const d = actDate(a);
  const dt = d ? parseDate(d) : null;
  const needs = isCrew() ? [] : actTodosFor(a);
  const bits = [d ? (relDay(d) || fmtDate(d)) + (a.date ? '' : ' (proposed)') : 'No date yet', a.venue || a.proposedVenue, a.director ? 'Director: ' + a.director.name : 'Proposed by ' + ((a.proposer || {}).name || '')].filter(Boolean);
  return `<button class="li li-click" data-act="open-activity" data-id="${esc(a.id)}">
    <div class="datebox ${a.date ? '' : 'meeting'}">${dt ? `<span class="m">${MON3[dt.getMonth()]}</span><span class="d">${dt.getDate()}</span>` : `<span class="m">TBC</span><span class="d">–</span>`}</div>
    <div class="li-main"><div class="li-title">${esc(a.title)}</div><div class="li-sub">${bits.map(esc).join(' · ')}</div></div>
    <div class="li-side">${needs.length ? `<span class="chip chip-pending plain">${ic('bell', 11)} ${esc(needs[0].cta)}</span>` : ''}${actChip(a)}</div></button>`;
}
function renderActivities() {
  const tab = S.lists.activities || 'active';
  const counts = Object.fromEntries(ACT_TABS.map(([k, , f]) => [k, S.data.activities.filter(f).length]));
  const f = (ACT_TABS.find(x => x[0] === tab) || ACT_TABS[0])[2];
  const list = S.data.activities.filter(f).sort((a, b) => (actDate(a) || '9999').localeCompare(actDate(b) || '9999') || (b.updatedAt || 0) - (a.updatedAt || 0));
  const todos = myActivityTodos();
  return pageHead('Activities', 'From idea to report. Anyone on the committee can propose an idea; the President or VP reviews it and the Advisor approves it. Then a director plans it with the team.',
    can('proposeIdea') ? `<button class="btn btn-primary" data-act="new-idea">${ic('bulb', 16)} Propose an idea</button>` : '') + `
    ${todos.length ? `<div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>Waiting for you</h3><div class="sub">Activities where it’s your turn</div></div></div>${todoList(todos, 6)}</div>` : ''}
    <div class="row row-wrap" style="margin-bottom:14px"><div class="seg" role="tablist">${ACT_TABS.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="list-tab" data-list="activities" data-tab="${k}">${l} <span class="muted">${counts[k]}</span></button>`).join('')}</div></div>
    <div class="card"><div class="list">${list.length ? list.map(actRow).join('') : emptyState('flag', tab === 'ideas' ? 'No ideas waiting' : 'Nothing here yet', can('proposeIdea') && tab !== 'no' ? 'Press Propose an idea to start one.' : '')}</div></div>`;
}
function activityCalItems() {
  return S.data.activities.filter(a => !['rejected', 'withdrawn'].includes(a.stage) && actDate(a))
    .map(a => ({ kind: 'activity', id: a.id, title: a.title, date: actDate(a), time: a.startTime || '', place: a.venue || a.proposedVenue || '', confirmed: !!a.date && ['approved', 'director', 'planning', 'held', 'closed'].includes(a.stage), idea: ['idea', 'recommended'].includes(a.stage) }));
}

function openActivity(id, tab) {
  const a = actById(id);
  if (!a) { toast('That activity no longer exists.', true); return; }
  S.act = { id, tab: tab || (S.act && S.act.id === id ? S.act.tab : 'overview') };
  S.actEdit = null;
  S.view = 'activity'; S.navOpen = false; closeModal(); render(); window.scrollTo(0, 0);
}

/* ---------------- activity page ---------------- */
function actStepper(a) {
  if (['rejected', 'withdrawn'].includes(a.stage)) return '';
  const cur = ACT_ORDER.indexOf(a.stage);
  return `<div class="stepper act-steps">${ACT_STEPS.map(([k, l], i) => {
    const done = i < cur || (a.stage === 'closed' && i === cur);
    return `<div class="step ${done ? 'done' : i === cur ? 'cur' : ''}"><span class="dot">${done ? ic('check', 12) : i + 1}</span><div><b>${esc(l)}</b></div></div>`;
  }).join('')}</div>`;
}
function actTabsFor(a) {
  if (isCrew()) return [['plan', 'Gantt chart', 'gantt'], ['itinerary', 'Itinerary', 'clock']];
  if (!planStage(a)) return [];
  // past records: the overview, plus the after-event work if it was recorded as held
  if (a.legacy) return a.stage === 'held' ? [['overview', 'Overview', 'home'], ['after', 'After the event', 'check']] : [];
  const t = [['overview', 'Overview', 'home'], ['plan', 'Gantt chart', 'gantt'], ['itinerary', 'Itinerary', 'clock'], ['crew', 'Event committee', 'users'], ['proposal', 'Proposal & budget', 'send'], ['publicity', 'Publicity', 'megaphone']];
  // module tabs: [key, label, icon, afterKey?] — placed after the named tab, else at the end
  hookFlat(HOOKS.actTabs, a).forEach(([k, l, i, after]) => { const at = after ? t.findIndex(x => x[0] === after) : -1; if (at >= 0) t.splice(at + 1, 0, [k, l, i]); else t.push([k, l, i]); });
  if (a.stage !== 'planning') t.push(['after', 'After the event', 'check']);
  return t;
}
function renderActivityPage() {
  const a = S.act && actById(S.act.id);
  if (!a) return pageHead('Activity not found', 'It may have been deleted.', `<button class="btn btn-ghost" data-act="nav" data-view="${isCrew() ? 'crewhome' : 'activities'}">${ic('chevL', 16)} Back</button>`);
  const tabs = actTabsFor(a);
  if (tabs.length && !tabs.some(t => t[0] === S.act.tab)) S.act.tab = tabs[0][0];
  const tab = tabs.length ? S.act.tab : 'overview';
  const acts = [];
  if (isActPlanner(a) && a.stage === 'planning') acts.push(`<button class="btn btn-ghost" data-act="act-details" data-id="${esc(a.id)}">${ic('edit', 16)} Event details</button>`);
  if (isActPlanner(a) && a.stage === 'planning') acts.push(`<button class="btn btn-primary" data-act="act-held" data-id="${esc(a.id)}">${ic('check', 16)} Mark as held</button>`);
  if (isAdmin() && a.stage === 'held') acts.push(`<button class="btn btn-approve" data-act="act-close" data-id="${esc(a.id)}">${ic('lock', 16)} Close activity</button>`);
  const crewNote = isCrew() && (a.plan || {}).status !== 'shared';
  const body = isCrew() ? (crewNote ? `<div class="card">${emptyState('clock', 'The plan isn’t shared yet', 'The event director will share the Gantt chart and itinerary with the event committee soon.')}</div>` : tab === 'itinerary' ? actItineraryTab(a) : actPlanTab(a))
    : tab === 'overview' ? actOverviewTab(a) : tab === 'plan' ? actPlanTab(a) : tab === 'itinerary' ? actItineraryTab(a) : tab === 'crew' ? actCrewTab(a) : tab === 'proposal' ? actProposalTab(a) : tab === 'publicity' ? actPublicityTab(a) : tab === 'after' ? actAfterTab(a) : (HOOKS.actTabRender[tab] ? hookCall(HOOKS.actTabRender[tab], a) || '' : '');
  return `
  <div class="doc-top"><button class="link-btn small" data-act="nav" data-view="${isCrew() ? 'crewhome' : 'activities'}">${ic('chevL', 14)} ${isCrew() ? 'My events' : 'Activities'}</button></div>
  <div class="page-head" style="margin-bottom:12px"><div>
    <div class="row row-wrap" style="gap:8px;margin-bottom:6px"><span class="kind-tag">Activity</span>${actChip(a)}</div>
    <h1>${esc(a.title)}</h1>
    <p>${esc(actWhen(a))}${weekChip(actDate(a)) ? ' ' + weekChip(actDate(a)) : ''}${a.venue || a.proposedVenue ? ' · ' + esc(a.venue || a.proposedVenue) : ''}${a.director ? ' · Director: ' + esc(a.director.name) : ''}</p>
  </div>${acts.length ? `<div class="page-actions">${acts.join('')}</div>` : ''}</div>
  ${isCrew() || a.legacy ? '' : actStepper(a)}
  ${tabs.length ? `<div class="tabs" role="tablist">${tabs.map(([k, l, i]) => `<button class="tab ${tab === k ? 'on' : ''}" role="tab" aria-selected="${tab === k}" data-act="act-tab" data-tab="${k}">${ic(i, 15)} ${l}</button>`).join('')}</div>` : ''}
  ${body}${isCrew() || tab === 'overview' ? '' : hookHtml(HOOKS.actCards, a, tab)}`;
}

/* ----- overview: idea, decisions, director, checklist ----- */
function decisionNote(o, label, tone) {
  if (!o) return '';
  return `<div class="review-note ${tone}"><b>${esc(label)} · ${esc(o.byName || '')}${o.byRole ? ' (' + esc(o.byRole) + ')' : ''} · ${esc(fmtStamp(o.at))}</b>${o.note ? esc(o.note) : '<span class="muted">No note.</span>'}</div>`;
}
function actOverviewTab(a) {
  const role = myRole(), admin = isAdmin();
  const out = [];
  // Waiting-for-you cards first
  if (a.stage === 'idea' && PLANNER_ROLES.includes(role) && !isProposer(a)) out.push(actionCard('bulb', 'Review this idea', 'Recommend it to the Advisor, or reject it with a reason. The proposer is told either way.',
    `<button class="btn btn-danger" data-act="act-review" data-id="${esc(a.id)}" data-decision="reject">Reject</button><button class="btn btn-approve" data-act="act-review" data-id="${esc(a.id)}" data-decision="recommend">${ic('check', 14)} Recommend to Advisor</button>`));
  if (admin && (a.stage === 'recommended' || a.stage === 'idea')) out.push(actionCard('approvals', a.stage === 'idea' ? 'Decide on this idea (not reviewed yet)' : 'Decide on this idea', a.stage === 'idea' ? 'The President or VP hasn’t reviewed it yet. You can still decide now.' : `Recommended by ${esc((a.review || {}).byName || '')}.`,
    `<button class="btn btn-danger" data-act="act-decide" data-id="${esc(a.id)}" data-decision="reject">Reject</button><button class="btn btn-approve" data-act="act-decide" data-id="${esc(a.id)}" data-decision="approve">${ic('check', 14)} Approve</button>`));
  if (a.stage === 'approved' && (PLANNER_ROLES.includes(role) || admin)) out.push(actionCard('user', 'Assign the event director', 'The director plans the event with the President and VP. It can be one of you if nobody else takes it. The Advisor approves the choice.' + (a.directorApproval && a.directorApproval.decision === 'reject' ? `<div class="review-note rejected" style="margin-top:8px"><b>Previous choice not approved: ${esc(a.directorApproval.byName)}</b>${esc(a.directorApproval.note || '')}</div>` : ''),
    `<button class="btn btn-primary" data-act="act-director" data-id="${esc(a.id)}">${ic('user', 14)} Choose director</button>`));
  if (admin && a.stage === 'director') out.push(actionCard('user', `Approve ${esc(a.director.name)} as event director`, `Chosen by ${esc((a.directorSetBy || {}).name || '')}${a.directorNote ? ': “' + esc(a.directorNote) + '”' : ''}. Approving starts the planning: Gantt chart, itinerary, proposal, budget and publicity.`,
    `<button class="btn btn-danger" data-act="act-director-decide" data-id="${esc(a.id)}" data-decision="reject">Choose someone else</button><button class="btn btn-approve" data-act="act-director-decide" data-id="${esc(a.id)}" data-decision="approve">${ic('check', 14)} Approve director</button>`));
  const editable = canEditIdea(a);
  const p = a.proposer || {};
  out.push(`<div class="card"><div class="card-head"><div><h3>The idea</h3><div class="sub">Proposed by ${esc(p.name || '')}${p.role ? ' (' + esc(p.role) + ')' : ''} · ${esc(fmtStamp(a.createdAt))}</div></div>
      ${editable ? `<button class="btn btn-ghost btn-sm" data-act="edit-idea" data-id="${esc(a.id)}">${ic('edit', 14)} ${ideaEditMode(a) === 'resubmit' ? 'Edit & resubmit' : 'Edit'}</button>` : ''}</div>
    <div class="card-body">
      <div class="prose">${esc(a.summary || '')}</div>
      <dl class="detail-meta" style="margin-top:14px">
        ${a.objectives ? `<dt>${ic('flag', 15)} Objectives</dt><dd style="white-space:pre-wrap">${esc(a.objectives)}</dd>` : ''}
        <dt>${ic('calendar', 15)} Proposed date</dt><dd>${a.proposedDate ? esc(fmtDate(a.proposedDate, { long: true })) : '—'}</dd>
        <dt>${ic('pin', 15)} Venue idea</dt><dd>${esc(a.proposedVenue || '—')}</dd>
        <dt>${ic('users', 15)} For</dt><dd>${esc(a.audience || '—')}</dd>
        <dt>${ic('wallet', 15)} Rough budget</dt><dd>${str(a.estBudget) !== '' && a.estBudget != null ? 'RM ' + money(a.estBudget) : '—'}</dd>
      </dl>
      ${isProposer(a) && ['idea', 'recommended', 'rejected'].includes(a.stage) ? `<div class="row row-wrap" style="margin-top:14px"><button class="btn btn-ghost btn-sm" data-act="act-withdraw" data-id="${esc(a.id)}">${ic('undo', 14)} Withdraw idea</button></div>` : ''}
    </div></div>`);
  const notes = [
    a.review && decisionNote(a.review, a.review.decision === 'reject' ? 'Rejected' : 'Recommended to the Advisor', a.review.decision === 'reject' ? 'rejected' : 'approved'),
    a.decision && decisionNote({ ...a.decision, byRole: 'Advisor' }, a.decision.decision === 'reject' ? 'Not approved' : 'Approved', a.decision.decision === 'reject' ? 'rejected' : 'approved'),
    a.director && a.directorSetBy && decisionNote({ byName: a.directorSetBy.name, byRole: a.directorSetBy.role, at: a.directorSetAt, note: `${a.director.name} as event director.${a.directorNote ? ' ' + a.directorNote : ''}` }, 'Director chosen', 'approved'),
    a.directorApproval && a.directorApproval.decision === 'approve' && decisionNote({ ...a.directorApproval, byRole: 'Advisor' }, 'Director approved', 'approved'),
  ].filter(Boolean);
  if (notes.length) out.push(`<div class="card"><div class="card-head"><div><h3>Decisions</h3></div></div><div class="card-body stack" style="gap:10px">${notes.join('')}</div></div>`);
  if (planStage(a)) {
    const cl = actChecklist(a);
    out.push(`<div class="card"><div class="card-head"><div><h3>Planning checklist</h3><div class="sub">${cl.filter(c => c.done).length} of ${cl.length} done · the President approves the proposal once the Secretary and Treasurer finish</div></div></div>
      <div class="list">${cl.map(c => `<div class="li"><span class="check-dot ${c.done ? 'on' : ''}">${c.done ? ic('check', 13) : ''}</span><div class="li-main"><div class="li-title" style="white-space:normal">${esc(c.label)}</div><div class="li-sub">${esc(c.who)}${c.sub ? ' · ' + esc(c.sub) : ''}</div></div></div>`).join('')}</div></div>`);
    out.push(actMeetingsCard(a));
    out.push(`<div class="card"><div class="card-head"><div><h3>Event details</h3><div class="sub">Set by the director, President or VP</div></div>${isActPlanner(a) && a.stage === 'planning' ? `<button class="btn btn-ghost btn-sm" data-act="act-details" data-id="${esc(a.id)}">${ic('edit', 14)} Edit</button>` : ''}</div>
      <div class="card-body"><dl class="detail-meta" style="margin:0"><dt>${ic('calendar', 15)} When</dt><dd>${esc(actWhen(a))}</dd><dt>${ic('pin', 15)} Venue</dt><dd>${esc(a.venue || '—')}</dd><dt>${ic('user', 15)} Director</dt><dd>${esc((a.director || {}).name || '—')}</dd><dt>${ic('users', 15)} Event committee</dt><dd>${arr(a.crew).length} ${arr(a.crew).length === 1 ? 'person' : 'people'}</dd></dl></div></div>`);
  }
  out.push(hookHtml(HOOKS.actCards, a, 'overview'));
  if (isAdmin() || (isProposer(a) && ['idea', 'withdrawn'].includes(a.stage) && !a.review && !a.decision)) out.push(`<div><button class="btn btn-danger btn-sm" data-act="act-delete" data-id="${esc(a.id)}">${ic('trash', 14)} Delete activity</button></div>`);
  return `<div class="stack">${out.join('')}</div>`;
}
const actionCard = (icon, title, body, buttons) => `<div class="card action-card"><div class="card-body"><div class="row" style="gap:12px;align-items:flex-start"><span class="role-ic">${ic(icon, 17)}</span><div style="flex:1;min-width:0"><h3 style="margin:0 0 4px">${title}</h3><div class="small" style="color:var(--ink-2)">${body}</div></div></div><div class="row row-wrap" style="justify-content:flex-end;margin-top:12px;gap:8px">${buttons}</div></div></div>`;
function actMeetingsCard(a) {
  const ms = typeof meetingsForActivity === 'function' ? meetingsForActivity(a.id) : [];
  const canCall = typeof canCallMeeting === 'function' && canCallMeeting(a);
  return `<div class="card"><div class="card-head"><div><h3>Meetings for this event</h3><div class="sub">Called by the director, President or VP</div></div>${canCall && a.stage !== 'closed' ? `<button class="btn btn-subtle btn-sm" data-act="new-meeting" data-activity="${esc(a.id)}">${ic('plus', 14)} Call a meeting</button>` : ''}</div>
    <div class="list">${ms.length ? ms.map(m => typeof meetingRow === 'function' ? meetingRow(m) : '').join('') : emptyState('chat', 'No meetings yet', '')}</div></div>`;
}

/* ----- Gantt chart ----- */
const TASK_GROUPS = ['Preparation', 'Publicity', 'Event day', 'After the event'];
function ganttRange(a, tasks) {
  const ds = [...tasks.flatMap(t => [t.start, t.end]), a.date, a.endDate].filter(x => /^\d{4}-\d{2}-\d{2}$/.test(str(x))).sort();
  if (!ds.length) return null;
  let from = ds[0], to = ds[ds.length - 1];
  from = addDays(from, -1); to = addDays(to, 1);
  const days = Math.round((parseDate(to) - parseDate(from)) / 86400000) + 1;
  return { from, to, days };
}
function ganttChart(a, tasks, o = {}) {
  const R = ganttRange(a, tasks);
  if (!R || !tasks.length) return '';
  const pos = (d) => (Math.round((parseDate(d) - parseDate(R.from)) / 86400000) / R.days) * 100;
  const width = (s, e) => ((Math.round((parseDate(e) - parseDate(s)) / 86400000) + 1) / R.days) * 100;
  const ticks = [];
  for (let i = 0; i < R.days; i += Math.max(1, Math.ceil(R.days / 10))) { const d = addDays(R.from, i); const dt = parseDate(d); ticks.push(`<span style="left:${(i / R.days) * 100}%">${dt.getDate()} ${MON3[dt.getMonth()]}</span>`); }
  const T = todayStr();
  const marks = [T >= R.from && T <= R.to ? `<i class="g-today" style="left:${pos(T)}%" title="Today"></i>` : '', a.date ? `<i class="g-event" style="left:${pos(a.date)}%;width:${width(a.date, a.endDate || a.date)}%" title="Event day"></i>` : ''].join('');
  const ms = hookFlat(HOOKS.ganttMarks, a).filter(m => m && m.date && m.date >= R.from && m.date <= R.to);
  // milestones get their own row (diamonds), a dotted line through the chart, and a list under it
  const msLate = (m) => m.date < T;
  const msRow = ms.length ? `<div class="g-row g-ms-row"><div class="g-label"><b>Milestones</b><span>${ms.length} to do</span></div><div class="g-track">${ms.map(m => `<span class="g-ms-d ${msLate(m) ? 'late' : ''}" style="left:${pos(m.date) + 50 / R.days}%" title="${esc(m.label)} · ${esc(fmtDate(m.date))}">◆</span>`).join('')}</div></div>` : '';
  const msLines = ms.map(m => `<i class="g-ms ${msLate(m) ? 'late' : ''}" style="left:${pos(m.date) + 50 / R.days}%" title="${esc(m.label)}"></i>`).join('');
  const msList = ms.length && !o.print ? `<div class="g-ms-list small">${ms.slice().sort((x, y) => x.date.localeCompare(y.date)).map(m => `<span class="${msLate(m) ? 'late' : ''}"><b>◆ ${esc(fmtDate(m.date))}</b> ${esc(m.label.replace(/^Milestone:\s*/, ''))}</span>`).join('')}</div>` : '';
  const email = myEmail();
  const groups = [...new Set([...TASK_GROUPS, ...tasks.map(t => t.group || 'Preparation')])].filter(g => tasks.some(t => (t.group || 'Preparation') === g));
  const rows = groups.map(g => `<div class="g-group">${esc(g)}</div>` + tasks.filter(t => (t.group || 'Preparation') === g).map(t => {
    const s = t.start || t.end, e = t.end || t.start;
    const late = !t.done && e && e < T;
    const mine = !o.print && str(t.ownerEmail).toLowerCase() === email;
    return `<div class="g-row ${mine ? 'mine' : ''}"><div class="g-label"><b>${esc(t.name)}</b><span>${esc(t.ownerName || t.ownerEmail || 'Unassigned')}</span></div>
      <div class="g-track">${s ? `<span class="g-bar ${t.done ? 'done' : late ? 'late' : ''}" style="left:${pos(s)}%;width:${Math.max(width(s, e), 100 / R.days)}%" title="${esc(t.name)}: ${esc(fmtDate(s))}${e !== s ? ' – ' + esc(fmtDate(e)) : ''}"></span>` : ''}</div></div>`;
  }).join('')).join('');
  return `<div class="gantt"><div class="g-inner" style="min-width:${Math.max(560, R.days * 14 + 180)}px">
    <div class="g-row g-head"><div class="g-label"></div><div class="g-track g-ticks">${ticks.join('')}</div></div>
    <div class="g-body"><div class="g-marks">${marks}${msLines}</div>${msRow}${rows}</div></div></div>${msList}
    ${o.print ? '' : `<div class="legend" style="margin-top:8px"><span><i class="lg-bar"></i>Task</span><span><i class="lg-bar done"></i>Done</span><span><i class="lg-bar late"></i>Overdue</span>${ms.length ? '<span><i class="lg-ms">◆</i>Milestone</span>' : ''}<span><i class="lg-event"></i>Event day</span><span><i class="lg-today"></i>Today</span></div>`}`;
}
function canTickTask(a, t) { return isActPlanner(a) || (!!myEmail() && str(t.ownerEmail).toLowerCase() === myEmail()); }
function actPlanTab(a) {
  const tasks = actTasks(a);
  const planner = isActPlanner(a) && a.stage !== 'closed';
  const shared = (a.plan || {}).status === 'shared';
  const email = myEmail();
  const shareCard = isCrew() ? '' : `<div class="notice ${shared ? 'info' : ''}" style="margin-bottom:14px">${ic(shared ? 'check' : 'eye', 17)}<div>${shared ? `<b>Shared with the event committee</b> by ${esc((a.plan || {}).sharedByName || '')} on ${esc(fmtStamp((a.plan || {}).sharedAt))}. Changes show up for them straight away.` : '<b>Not shared yet.</b> Only the committee can see the plan. Share it when the Gantt chart and itinerary are ready, so the event committee can see them and tick off their tasks.'}
    ${planner ? `<div style="margin-top:8px"><button class="btn btn-sm ${shared ? 'btn-ghost' : 'btn-primary'}" data-act="act-share" data-id="${esc(a.id)}" data-on="${shared ? 0 : 1}">${shared ? 'Stop sharing' : ic('send', 14) + ' Share with the event committee'}</button></div>` : ''}</div></div>`;
  const list = tasks.map(t => `<div class="li task-row ${t.done ? 'is-done' : ''}">
      ${canTickTask(a, t) && a.stage !== 'closed' ? `<button class="check-dot ${t.done ? 'on' : ''}" data-act="task-done" data-act-id="${esc(a.id)}" data-id="${esc(t.id)}" aria-pressed="${!!t.done}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}: ${esc(t.name)}">${t.done ? ic('check', 13) : ''}</button>` : `<span class="check-dot ${t.done ? 'on' : ''}">${t.done ? ic('check', 13) : ''}</span>`}
      <div class="li-main"><div class="li-title" style="white-space:normal">${esc(t.name)}${str(t.ownerEmail).toLowerCase() === email ? ' <span class="chip chip-accent plain">You</span>' : ''}</div>
        <div class="li-sub">${esc(t.group || 'Preparation')} · ${t.start ? esc(fmtDate(t.start)) + (t.end && t.end !== t.start ? ' – ' + esc(fmtDate(t.end)) : '') : 'No dates'} · ${esc(t.ownerName || t.ownerEmail || 'Unassigned')}${t.done ? ' · done by ' + esc(t.doneByName || '') : ''}</div></div>
      ${planner ? `<div class="li-side"><button class="btn btn-ghost btn-sm btn-icon" data-act="task-edit" data-act-id="${esc(a.id)}" data-id="${esc(t.id)}" aria-label="Edit ${esc(t.name)}">${ic('edit', 14)}</button><button class="btn btn-ghost btn-sm btn-icon" data-act="task-del" data-act-id="${esc(a.id)}" data-id="${esc(t.id)}" aria-label="Delete ${esc(t.name)}">${ic('trash', 14)}</button></div>` : ''}</div>`).join('');
  return `${shareCard}
  <div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>Gantt chart</h3><div class="sub">${tasks.length} task${tasks.length === 1 ? '' : 's'} · ${tasks.filter(t => t.done).length} done${a.date ? ' · event on ' + esc(fmtDate(a.date)) : ''}</div></div>
    <div class="row" style="gap:6px">${tasks.length ? `<button class="btn btn-ghost btn-sm" data-act="act-print" data-id="${esc(a.id)}" data-what="gantt">${ic('printer', 14)} PDF</button>` : ''}</div></div>
    <div class="card-body">${tasks.length ? ganttChart(a, tasks) : emptyState('gantt', 'No tasks yet', planner ? (a.date ? 'Add tasks one by one, or start from a typical plan worked out from the event date.' : 'Set the event date first (Event details), then add tasks.') : 'The director, President or VP will add the tasks.')}</div></div>
  <div class="card"><div class="card-head"><div><h3>Tasks</h3><div class="sub">${isCrew() ? 'Tick off your own tasks when they’re done' : 'Owners tick off their own tasks; the director, President and VP manage the list'}</div></div>
    ${planner ? `<div class="row row-wrap" style="gap:6px">${!tasks.length && a.date ? `<button class="btn btn-ghost btn-sm" data-act="task-starter" data-id="${esc(a.id)}">${ic('sparkle', 14)} Typical plan</button>` : ''}<button class="btn btn-primary btn-sm" data-act="task-new" data-id="${esc(a.id)}">${ic('plus', 14)} Add task</button></div>` : ''}</div>
    <div class="list">${list || emptyState('tasks', 'No tasks', '')}</div></div>`;
}

/* ----- itinerary (brief + detailed) ----- */
function actEditState(a, section) {
  if (!S.actEdit || S.actEdit.id !== a.id || S.actEdit.section !== section || !S.actEdit.dirty) {
    const src = section === 'itinerary' ? { brief: clone(arr((a.plan || {}).brief)), detailed: clone(arr((a.plan || {}).detailed)) } : clone(a.publicity || {});
    S.actEdit = { id: a.id, section, draft: src, dirty: false };
  }
  return S.actEdit;
}
function actEditDirty() {
  if (!S.actEdit || S.actEdit.dirty) return;
  S.actEdit.dirty = true;
  const b = $('[data-actsave]'); if (b) { b.classList.remove('btn-ghost'); b.classList.add('btn-primary'); b.innerHTML = `${ic('check', 14)} Save changes`; }
}
const aIn = (path, val, ph, o = {}) => `<input class="input ${o.cls || ''}" id="ae_${path.replace(/\./g, '_')}" data-abind="${path}" value="${esc(str(val))}" placeholder="${esc(ph)}" maxlength="${o.max || 200}" ${o.type ? `type="${o.type}"` : ''} aria-label="${esc(o.label || ph)}">`;
// Planners edit the itinerary; so does the Event Coordinator Exco (Art. 6.7.6) while the event is planned or just held.
const actCanItinerary = (a) => !!a && !isCrew() && a.stage !== 'closed'
  && (isActPlanner(a) || (['planning', 'held'].includes(a.stage) && EVENT_COORD_ROLES.includes(myRole())));
function actItineraryTab(a) {
  const ed = actCanItinerary(a);
  const E = ed ? actEditState(a, 'itinerary') : null;
  const it = ed ? E.draft : { brief: arr((a.plan || {}).brief), detailed: arr((a.plan || {}).detailed) };
  const rowBtn = (list, i) => `<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="it-del" data-list="${list}" data-i="${i}" aria-label="Remove row">${ic('x', 14)}</button>`;
  const brief = ed
    ? it.brief.map((r, i) => `<div class="it-row brief">${aIn(`brief.${i}.time`, r.time, 'Time', { label: 'Time, row ' + (i + 1), max: 20 })}${aIn(`brief.${i}.item`, r.item, 'What happens', { label: 'Item, row ' + (i + 1) })}${rowBtn('brief', i)}</div>`).join('')
    : it.brief.map(r => `<div class="it-ro"><b>${esc(r.time)}</b><span>${esc(r.item)}</span></div>`).join('');
  const detailed = ed
    ? it.detailed.map((r, i) => `<div class="it-row det">${aIn(`detailed.${i}.date`, r.date, 'Date', { type: 'date', label: 'Date, row ' + (i + 1) })}${aIn(`detailed.${i}.start`, r.start, 'Start', { type: 'time', label: 'Start, row ' + (i + 1) })}${aIn(`detailed.${i}.end`, r.end, 'End', { type: 'time', label: 'End, row ' + (i + 1) })}${aIn(`detailed.${i}.item`, r.item, 'Activity', { label: 'Activity, row ' + (i + 1), cls: 'it-item' })}${aIn(`detailed.${i}.pic`, r.pic, 'Person in charge', { label: 'Person in charge, row ' + (i + 1), max: 120 })}${aIn(`detailed.${i}.notes`, r.notes, 'Notes', { label: 'Notes, row ' + (i + 1), max: 300 })}${rowBtn('detailed', i)}</div>`).join('')
    : `<div class="table-wrap"><table class="it-table"><thead><tr><th>Date</th><th>Time</th><th>Activity</th><th>Person in charge</th><th>Notes</th></tr></thead><tbody>${it.detailed.map(r => `<tr><td>${esc(r.date ? fmtDate(r.date) : '')}</td><td>${esc(timeRange(r.start, r.end))}</td><td><b>${esc(r.item)}</b></td><td>${esc(r.pic)}</td><td>${esc(r.notes)}</td></tr>`).join('')}</tbody></table></div>`;
  return `<div class="stack">
    <div class="card"><div class="card-head"><div><h3>Itinerary: brief</h3><div class="sub">The run-down at a glance, for everyone</div></div>${it.brief.length ? `<button class="btn btn-ghost btn-sm" data-act="act-print" data-id="${esc(a.id)}" data-what="brief">${ic('printer', 14)} PDF</button>` : ''}</div>
      <div class="card-body">${brief || `<p class="muted small">${ed ? 'Add the main moments of the event, e.g. 7:00 pm Doors open.' : 'Not written yet.'}</p>`}
      ${ed ? `<div style="margin-top:10px"><button type="button" class="btn btn-subtle btn-sm" data-act="it-add" data-list="brief">${ic('plus', 14)} Add line</button></div>` : ''}</div></div>
    <div class="card"><div class="card-head"><div><h3>Itinerary: detailed</h3><div class="sub">Minute by minute, with who is in charge</div></div>${it.detailed.length ? `<button class="btn btn-ghost btn-sm" data-act="act-print" data-id="${esc(a.id)}" data-what="detailed">${ic('printer', 14)} PDF</button>` : ''}</div>
      <div class="card-body">${it.detailed.length ? detailed : `<p class="muted small">${ed ? 'Add each slot: date, start and end time, what happens, the person in charge and notes.' : 'Not written yet.'}</p>`}
      ${ed ? `<div style="margin-top:10px" class="row row-wrap"><button type="button" class="btn btn-subtle btn-sm" data-act="it-add" data-list="detailed">${ic('plus', 14)} Add slot</button>${!it.detailed.length && it.brief.length ? `<button type="button" class="btn btn-ghost btn-sm" data-act="it-from-brief">${ic('copy', 14)} Start from the brief</button>` : ''}</div>` : ''}</div></div>
    ${ed ? `<div class="row row-wrap"><button class="btn ${E.dirty ? 'btn-primary' : 'btn-ghost'}" data-act="it-save" data-id="${esc(a.id)}" data-actsave>${ic('check', 14)} ${E.dirty ? 'Save changes' : 'Saved'}</button><span class="small muted">${(a.plan || {}).status === 'shared' ? 'The event committee sees changes once you save.' : 'Share the plan on the Gantt chart tab when it’s ready.'}</span></div>` : ''}
  </div>`;
}

/* ----- event committee (crew) ----- */
function actCrewTab(a) {
  const ed = isActPlanner(a) && a.stage !== 'closed';
  const crew = arr(a.crew);
  const memberEmails = new Set(S.data.members.map(m => str(m.email).toLowerCase()));
  return `<div class="card"><div class="card-head"><div><h3>Event committee</h3><div class="sub">They sign in to the Hub with this email to see the shared plan and tick off their tasks</div></div>${ed ? `<button class="btn btn-primary btn-sm" data-act="crew-add" data-id="${esc(a.id)}">${ic('userPlus', 14)} Add person</button>` : ''}</div>
    <div class="list">${crew.length ? crew.map((c, i) => `<div class="li">${avatar(c.name || c.email, 32)}<div class="li-main"><div class="li-title">${esc(c.name || c.email)}${memberEmails.has(str(c.email).toLowerCase()) ? ' <span class="chip chip-accent plain">Exco</span>' : ''}</div><div class="li-sub">${esc(c.job || 'Event committee')} · ${esc(c.email)}</div>${typeof jbScopeOf === 'function' && jbScopeOf(c) ? `<div class="small muted jb-li-scope">${esc(jbScopeOf(c))}</div>` : ''}</div>
      ${ed ? `<div class="li-side"><button class="btn btn-ghost btn-sm btn-icon" data-act="crew-edit" data-id="${esc(a.id)}" data-i="${i}" aria-label="Edit ${esc(c.name || c.email)}">${ic('edit', 14)}</button><button class="btn btn-ghost btn-sm btn-icon" data-act="crew-del" data-id="${esc(a.id)}" data-i="${i}" aria-label="Remove ${esc(c.name || c.email)}">${ic('trash', 14)}</button></div>` : ''}</div>`).join('') : emptyState('users', 'Nobody added yet', ed ? 'Add the people helping with this event: committee members and anyone else, by email.' : '')}</div></div>
    <p class="small muted" style="margin-top:10px">People who aren’t on the Executive Committee only see this event’s Gantt chart and itinerary, and only after the plan is shared. They don’t see anything else in the Hub.</p>`;
}

/* ----- proposal & budget ----- */
function docMiniCard(d, type, a, createRole) {
  const T = DOC_TYPES[type];
  if (!d) {
    const canCreate = isAdmin() || DOC_PREP_ROLES.includes(myRole());
    return `<div class="li"><span class="role-ic" style="width:34px;height:34px;background:var(--surface-3);color:var(--muted)">${ic(T.icon, 16)}</span><div class="li-main"><div class="li-title">${esc(T.label)}</div><div class="li-sub">Not started · ${esc(createRole)}</div></div>
      <div class="li-side">${canCreate ? `<button class="btn btn-primary btn-sm" data-act="create-doc" data-type="${type}" data-link="${esc(a.id)}">${ic('plus', 14)} Start</button>` : ''}</div></div>`;
  }
  return `<div class="li"><span class="role-ic" style="width:34px;height:34px">${ic(T.icon, 16)}</span><div class="li-main"><div class="li-title">${esc(T.label)}</div><div class="li-sub">${esc(docStatusLabel(d))} · updated ${esc(fmtStamp(d.updatedAt))}</div></div>
    <div class="li-side">${docChip(d)}<button class="btn btn-ghost btn-sm" data-act="open-doc" data-id="${esc(d.id)}">Open</button></div></div>`;
}
function budgetSummary(f) {
  const t = financeTotals(f || {});
  return `<div class="fin-balance" style="margin-top:0"><div><span>Income</span><b>RM ${money(t.inc)}</b></div><div><span>Expenses</span><b>RM ${money(t.exp)}</b></div><div class="net"><span>Net</span><b>${t.net < 0 ? '(RM ' + money(-t.net) + ')' : 'RM ' + money(t.net)}</b></div></div>`;
}
function actProposalTab(a) {
  const p = actProposal(a);
  const steps = p ? docSteps(p) : [];
  return `<div class="stack">
    <div class="card"><div class="card-head"><div><h3>Student activity proposal</h3><div class="sub">Secretary writes it, the Treasurer adds the budget (Part C), the President approves it, then the Advisor confirms</div></div></div>
      <div class="list">${docMiniCard(p, 'proposal', a, 'Secretary')}</div>
      ${p ? `<div class="card-body"><div class="stepper" style="margin:0">${steps.map((s, i) => `<div class="step ${s.done ? 'done' : ''} ${s.parallel ? 'par' : ''}"><span class="dot">${s.done ? ic('check', 12) : i + 1}</span><div><b>${esc(s.label)}</b><div class="small muted">${s.done ? esc(s.done.who || '') + ' · ' + esc(fmtStamp(s.done.when)) : 'Not yet'}</div></div></div>`).join('')}</div></div>` : ''}</div>
    <div class="card"><div class="card-head"><div><h3>Budget</h3><div class="sub">${p && (p.finance || {}).done ? 'Part C marked complete by ' + esc(p.finance.doneByName || 'the Treasurer') : 'Part C of the proposal, filled in by the Treasurer'}</div></div>${p && (isAdmin() || DOC_FINANCE_ROLES.includes(myRole())) ? `<button class="btn btn-ghost btn-sm" data-act="open-doc" data-id="${esc(p.id)}">${ic('wallet', 14)} Open Part C</button>` : ''}</div>
      <div class="card-body">${p && (arr((p.finance || {}).expenses).length || arr((p.finance || {}).income).length) ? budgetSummary(p.finance) : '<p class="small muted">No budget lines yet.</p>'}
      ${a.estBudget ? `<p class="small muted" style="margin-top:8px">Rough budget in the idea: RM ${money(a.estBudget)}</p>` : ''}</div></div>
  </div>`;
}

/* ----- publicity: poster & ads text ----- */
const PUB_FIELDS = [
  ['headline', 'Poster headline', 'e.g. OPEN MIC NIGHT', 80],
  ['tagline', 'Tagline', 'e.g. Your stage. Your song.', 120],
  ['body', 'Poster text', 'What it is, who it’s for, what to bring', 600, true],
  ['cta', 'Call to action', 'e.g. Register by 10 October', 120],
  ['regLink', 'Registration link (Google Form)', 'https://forms.gle/…', 300],
  ['caption', 'Social media caption', 'For Instagram / Facebook', 1200, true],
  ['hashtags', 'Hashtags', '#VCMPAC #OpenMic', 200],
  ['adText', 'Short advertisement text', 'One or two lines for WhatsApp or the college newsletter', 400, true],
  ['notes', 'Design notes for the poster', 'Colours, photos to use, logos (club, college, sponsors)', 600, true],
];
function canEditPublicity(a) { return a.stage === 'planning' || a.stage === 'held' ? (isAdmin() || PUBLICITY_ROLES.includes(myRole()) || isActPlanner(a)) : false; }
function actPublicityTab(a) {
  const ed = canEditPublicity(a);
  const E = ed ? actEditState(a, 'publicity') : null;
  const p = ed ? E.draft : (a.publicity || {});
  const fields = PUB_FIELDS.map(([k, label, ph, max, area]) => ed
    ? `<div class="field ${area ? 'full' : ''}"><label for="ae_${k}">${label}</label>${area ? `<textarea class="input" id="ae_${k}" data-abind="${k}" rows="3" maxlength="${max}" placeholder="${esc(ph)}">${esc(str(p[k]))}</textarea>` : `<input class="input" id="ae_${k}" data-abind="${k}" value="${esc(str(p[k]))}" maxlength="${max}" placeholder="${esc(ph)}">`}</div>`
    : `<div class="field ${area ? 'full' : ''}"><span class="label">${label}</span><div class="ro-val ${area ? 'prose-ro' : ''}">${str(p[k]) ? esc(p[k]) : '<span class="muted">—</span>'}</div></div>`).join('');
  const pub = a.publicity || {};
  const when = [a.date ? fmtDate(a.date, { long: true }) : '', timeRange(a.startTime, a.endTime)].filter(Boolean).join(' · ');
  return `<div class="grid g-main" style="align-items:start">
    <div class="card"><div class="card-head"><div><h3>Poster & advertisement text</h3><div class="sub">Publicity and Multimedia Exco write it; the date, time and venue come from the event details</div></div>${pub.done ? '<span class="chip chip-approved">Ready</span>' : ''}</div>
      <div class="card-body"><div class="form-grid">${fields}</div>
      ${ed ? `<div class="row row-wrap" style="margin-top:14px"><button class="btn ${E.dirty ? 'btn-primary' : 'btn-ghost'}" data-act="pub-save" data-id="${esc(a.id)}" data-actsave>${ic('check', 14)} ${E.dirty ? 'Save changes' : 'Saved'}</button>
        ${pub.done ? `<button class="btn btn-ghost" data-act="pub-done" data-id="${esc(a.id)}" data-done="0">${ic('undo', 14)} Not ready yet</button>` : `<button class="btn btn-approve" data-act="pub-done" data-id="${esc(a.id)}" data-done="1">${ic('check', 14)} Mark as ready</button>`}</div>` : ''}
      ${pub.done ? `<p class="small muted" style="margin-top:10px">Marked ready by ${esc(pub.doneByName || '')} · ${esc(fmtStamp(pub.doneAt))}</p>` : ''}</div></div>
    <div class="stack">
      ${typeof pstFields === 'function' ? '' : `<div class="poster-preview"><div class="pp-club">${esc(CLUB_FULL)}</div><div class="pp-head">${esc(str(p.headline) || a.title)}</div>${p.tagline ? `<div class="pp-tag">${esc(p.tagline)}</div>` : ''}
        <div class="pp-meta">${esc(when || 'Date to be set')}${a.venue ? '<br>' + esc(a.venue) : ''}</div>${p.body ? `<div class="pp-body">${esc(p.body)}</div>` : ''}${p.cta ? `<div class="pp-cta">${esc(p.cta)}</div>` : ''}${p.regLink ? `<div class="pp-link">${esc(p.regLink)}</div>` : ''}</div>
      <p class="small muted">A preview of the wording only. Design the poster itself with the poster maker below.</p>`}
      ${p.caption || p.adText ? `<div class="card"><div class="card-head"><h3>Copy text</h3></div><div class="card-body stack" style="gap:8px">
        ${p.caption ? `<button class="btn btn-ghost btn-sm" data-act="copy" data-text="${esc([p.caption, p.hashtags].filter(Boolean).join('\n\n'))}">${ic('copy', 14)} Copy caption + hashtags</button>` : ''}
        ${p.adText ? `<button class="btn btn-ghost btn-sm" data-act="copy" data-text="${esc(p.adText)}">${ic('copy', 14)} Copy advertisement text</button>` : ''}</div></div>` : ''}
    </div></div>`;
}

/* ----- after the event: feedback, report, accounts, photos & videos ----- */
function actAfterTab(a) {
  const fb = Object.entries(a.feedback || {}).map(([uid, f]) => ({ uid, ...f })).sort((x, y) => (x.at || 0) - (y.at || 0));
  const canFb = isActPlanner(a) && !isAdmin() && a.stage === 'held';
  const r = actReport(a), p = actProposal(a);
  const fbHtml = fb.map(f => `<div class="fb-item"><div class="row" style="gap:10px">${avatar(f.name, 30)}<div style="min-width:0;flex:1"><b>${esc(f.name)}</b> <span class="muted small">${esc(f.role || '')} · ${esc(fmtStamp(f.at))}</span></div>${f.rating ? `<span class="ev-score" title="How it went, out of 5">${num(f.rating)}/5</span>` : ''}</div>
    <dl class="kv" style="margin:10px 0 0">${f.turnout ? `<dt>Turnout</dt><dd>${esc(f.turnout)}</dd>` : ''}${f.went ? `<dt>Went well</dt><dd style="white-space:pre-wrap;word-break:normal">${esc(f.went)}</dd>` : ''}${f.improve ? `<dt>To improve</dt><dd style="white-space:pre-wrap;word-break:normal">${esc(f.improve)}</dd>` : ''}${f.notes ? `<dt>Notes</dt><dd style="white-space:pre-wrap;word-break:normal">${esc(f.notes)}</dd>` : ''}</dl></div>`).join('');
  return `<div class="stack">
    <div class="card"><div class="card-head"><div><h3>Feedback</h3><div class="sub">From the director, President and VP</div></div>${canFb ? `<button class="btn ${myFeedback(a) ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="fb-open" data-id="${esc(a.id)}">${ic(myFeedback(a) ? 'edit' : 'plus', 14)} ${myFeedback(a) ? 'Edit yours' : 'Give feedback'}</button>` : ''}</div>
      <div class="card-body stack" style="gap:12px">${fbHtml || '<p class="small muted">No feedback yet.</p>'}</div></div>
    <div class="card"><div class="card-head"><div><h3>Student activity report</h3><div class="sub">Secretary writes it; Treasurer fills in the actual figures (Part C); Multimedia adds photos (Part F)</div></div></div>
      <div class="list">${docMiniCard(r, 'report', a, 'Secretary')}</div>${!r && p ? '<div class="card-body small muted" style="padding-top:0">Starting the report copies the activity details and the budget lines from the proposal.</div>' : ''}</div>
    ${typeof renderPostingCard === 'function' ? renderPostingCard(a) : `<div class="card"><div class="card-head"><div><h3>Club accounts</h3><div class="sub">The Treasurer posts the report’s figures to the accounts</div></div></div><div class="card-body small muted">${a.posting ? 'Posted.' : 'Not posted yet.'}</div></div>`}
    ${typeof renderMediaPanel === 'function' ? renderMediaPanel(a) : ''}
  </div>`;
}

/* ---------------- event committee (crew) home ---------------- */
function renderCrewHome() {
  const list = S.data.activities.slice().sort((a, b) => actDate(a).localeCompare(actDate(b)));
  const email = myEmail();
  return pageHead('My events', `Events you’re helping with. You can see each one’s Gantt chart and itinerary once the director shares them, and tick off your tasks.`) +
    (list.length ? `<div class="stack">${list.map(a => {
      const mine = actTasks(a).filter(t => str(t.ownerEmail).toLowerCase() === email);
      const shared = (a.plan || {}).status === 'shared';
      const me = arr(a.crew).find(c => str(c.email).toLowerCase() === email) || {};
      return `<div class="card"><div class="card-head"><div><h3>${esc(a.title)}</h3><div class="sub">${esc(actWhen(a))}${a.venue ? ' · ' + esc(a.venue) : ''}${a.director ? ' · Director: ' + esc(a.director.name) : ''}</div></div><div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">${typeof chtBtn === 'function' ? chtBtn(a) : ''}<button class="btn btn-primary btn-sm" data-act="open-activity" data-id="${esc(a.id)}">Open</button></div></div>
        <div class="card-body">${me.job ? `<p class="small" style="margin-bottom:${typeof jbScopeOf === 'function' && jbScopeOf(me) ? 2 : 8}px">Your job: <b>${esc(me.job)}</b></p>` : ''}${typeof jbScopeOf === 'function' && jbScopeOf(me) ? `<p class="small jb-mine">${esc(jbScopeOf(me))}</p>` : ''}${!shared ? '<p class="small muted">The plan isn’t shared yet.</p>' : mine.length ? `<div class="label">Your tasks</div>${mine.map(t => `<div class="row" style="gap:10px;padding:6px 0">${a.stage === 'closed' ? `<span class="check-dot ${t.done ? 'on' : ''}">${t.done ? ic('check', 13) : ''}</span>` : `<button class="check-dot ${t.done ? 'on' : ''}" data-act="task-done" data-act-id="${esc(a.id)}" data-id="${esc(t.id)}" aria-pressed="${!!t.done}" aria-label="${t.done ? 'Mark not done' : 'Mark done'}: ${esc(t.name)}">${t.done ? ic('check', 13) : ''}</button>`}<div style="min-width:0"><b>${esc(t.name)}</b><div class="small muted">${t.end ? 'Due ' + esc(fmtDate(t.end)) : ''}</div></div></div>`).join('')}` : '<p class="small muted">No tasks assigned to you.</p>'}</div></div>`;
    }).join('')}</div>` : `<div class="card">${emptyState('flag', 'No events yet', 'When a director adds you to an event committee, it shows up here.')}</div>`);
}

/* ---------------- forms ---------------- */
// Who can edit the idea (title, what it is, objectives, proposed date and venue, who it's for, rough budget):
// the proposer until the Advisor decides (a recommended idea then goes back for a fresh review; a rejected one is
// resubmitted), the President and VP until the Advisor decides, and the Advisors at any stage but withdrawn.
function ideaEditMode(a) {
  if (!a || a.stage === 'withdrawn' || S.viewAs || isCrew() || (typeof isFormer === 'function' && isFormer())) return '';
  if (isProposer(a) && a.stage === 'rejected') return 'resubmit';
  if (isAdmin()) return 'edit';
  if (['idea', 'recommended'].includes(a.stage) && PLANNER_ROLES.includes(myRole())) return 'edit';
  if (isProposer(a)) return a.stage === 'idea' ? 'edit' : a.stage === 'recommended' ? 'rereview' : a.stage === 'rejected' ? 'resubmit' : '';
  return '';
}
const canEditIdea = (a) => !!ideaEditMode(a);
function openIdeaForm(a) {
  const x = a || { title: '', summary: '', objectives: '', proposedDate: '', proposedVenue: '', audience: '', estBudget: '' };
  const mode = a ? ideaEditMode(a) : 'new';
  if (a && !mode) return toast('This idea can’t be edited now.', true);
  const p = a ? (a.proposer || {}) : {};
  const note = !a ? `<div class="notice info full">${ic('info', 17)}<div>The President or Vice President reviews your idea first, then the Advisor decides. You’ll get a notification either way.</div></div>`
    : mode === 'resubmit' ? `<div class="notice full">${ic('undo', 17)}<div>Saving sends it back to the President and VP for a fresh review.</div></div>`
    : mode === 'rereview' ? `<div class="notice full">${ic('undo', 17)}<div>${esc((a.review || {}).byName || 'The President or VP')} recommended the idea as it was. Saving your changes sends it back to the President and VP for a fresh review.</div></div>`
    : !['idea', 'recommended', 'rejected'].includes(a.stage) ? `<div class="notice info full">${ic('info', 17)}<div>This idea is already ${a.stage === 'approved' ? 'approved' : 'past the idea stage'}: you’re changing the idea as recorded. The event’s own date, time and venue are under Event details.</div></div>`
    : p.uid && p.uid !== S.me.uid ? `<div class="notice info full">${ic('info', 17)}<div>${esc(p.name || 'The proposer')} proposed this idea; they’re told you edited it.</div></div>` : '';
  openModal(`${modalHead(a ? (mode === 'resubmit' ? 'Edit & resubmit the idea' : 'Edit the idea') : 'Propose an activity idea')}
    <form data-form="idea" data-id="${a ? esc(a.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      ${note}
      <div class="field full"><label for="i-title">Activity name<span class="req">*</span></label><input class="input" id="i-title" name="title" maxlength="120" required value="${esc(x.title)}" placeholder="e.g. Open Mic Night"></div>
      <div class="field full"><label for="i-sum">What is it?<span class="req">*</span></label><textarea class="input" id="i-sum" name="summary" maxlength="2000" rows="4" placeholder="What happens, who it’s for, why the club should do it">${esc(x.summary)}</textarea></div>
      <div class="field full"><label for="i-obj">Objectives</label><textarea class="input" id="i-obj" name="objectives" maxlength="1000" rows="2" placeholder="What the activity should achieve">${esc(x.objectives)}</textarea></div>
      <div class="field"><label for="i-date">Proposed date</label><input class="input" id="i-date" name="proposedDate" type="date" data-weekhint value="${esc(x.proposedDate)}"></div>
      <div class="field"><label for="i-venue">Venue idea</label>${venueInput({ id: 'i-venue', name: 'proposedVenue', value: x.proposedVenue, placeholder: 'e.g. Student Lounge' })}</div>
      <div class="field"><label for="i-aud">For</label><input class="input" id="i-aud" name="audience" maxlength="120" value="${esc(x.audience)}" placeholder="e.g. All students"></div>
      <div class="field"><label for="i-bud">Rough budget (RM)</label><input class="input" id="i-bud" name="estBudget" type="number" min="0" step="1" value="${esc(str(x.estBudget))}" placeholder="0"></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${a ? (mode === 'resubmit' ? 'Resubmit' : mode === 'rereview' ? 'Save and send for review' : 'Save') : 'Send to President & VP'}</button></div></form>`, { wide: true });
}
function openDecisionForm(a, kind, decision) {
  const reject = decision === 'reject';
  const titles = { review: reject ? 'Reject this idea' : 'Recommend to the Advisor', decide: reject ? 'Don’t approve this idea' : 'Approve this idea', director: reject ? 'Choose someone else' : 'Approve the director' };
  const who = kind === 'director' ? (a.directorSetBy || {}).name : (a.proposer || {}).name;
  openModal(`${modalHead(titles[kind])}
    <form data-form="act-decision" data-id="${esc(a.id)}" data-kind="${kind}" data-decision="${decision}" novalidate><div class="modal-body">
      <p style="margin-bottom:12px"><b>${esc(a.title)}</b>${kind === 'director' ? `<br><span class="muted small">Director: ${esc((a.director || {}).name || '')}</span>` : ''}</p>
      ${kind === 'decide' && a.stage === 'idea' && !reject ? `<div class="notice" style="margin-bottom:12px">${ic('alert', 17)}<div>The President or VP hasn’t reviewed this idea yet.</div></div>` : ''}
      <div class="field"><label for="dc-note">${reject ? 'Reason<span class="req">*</span>' : 'Note (optional)'}</label>
        <textarea class="input" id="dc-note" name="note" maxlength="800" rows="3" placeholder="${reject ? 'Tell them why, and what would change your mind' : 'Anything they should know'}"></textarea>
        <span class="help">${esc(callName(who || ''))} ${kind === 'director' ? 'and the President/VP see' : 'sees'} this note.</span></div>
      <div class="form-error" data-err hidden style="margin-top:10px"></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn ${reject ? 'btn-danger' : 'btn-approve'}" type="submit">${reject ? (kind === 'director' ? 'Send back' : 'Reject') : ic('check', 14) + ' ' + (kind === 'review' ? 'Recommend' : 'Approve')}</button></div></form>`);
}
function openDirectorForm(a) {
  const ms = committeeSorted();
  const mine = S.me.type === 'member' ? S.me.uid : '';
  openModal(`${modalHead('Choose the event director')}
    <form data-form="act-director" data-id="${esc(a.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="ad-who">Director<span class="req">*</span></label><select class="input" id="ad-who" name="uid" required><option value="">Choose…</option>${ms.map(m => `<option value="${esc(m.id)}" ${m.id === mine ? '' : ''}>${esc(m.name)} · ${esc(m.role)}${m.id === mine ? ' (you)' : ''}</option>`).join('')}</select>
        <span class="help">If nobody else takes it, choose yourself.</span></div>
      <div class="field full"><label for="ad-note">Note for the Advisor (optional)</label><textarea class="input" id="ad-note" name="note" maxlength="500" rows="2"></textarea></div>
      <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Send to Advisor</button></div></form>`);
}
function openDetailsForm(a) {
  openModal(`${modalHead('Event details')}
    <form data-form="act-details" data-id="${esc(a.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field"><label for="ed-date">Date<span class="req">*</span></label><input class="input" id="ed-date" name="date" type="date" required data-weekhint value="${esc(a.date || a.proposedDate || '')}"></div>
      <div class="field"><label for="ed-end">Last day (if more than one day)</label><input class="input" id="ed-end" name="endDate" type="date" data-weekhint value="${esc(a.endDate || '')}"></div>
      <div class="field"><label for="ed-st">Start time</label><input class="input" id="ed-st" name="startTime" type="time" value="${esc(a.startTime || '')}"></div>
      <div class="field"><label for="ed-et">End time</label><input class="input" id="ed-et" name="endTime" type="time" value="${esc(a.endTime || '')}"></div>
      <div class="field full"><label for="ed-ven">Venue</label>${venueInput({ id: 'ed-ven', name: 'venue', value: a.venue || a.proposedVenue || '' })}</div>
      <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
}
function ownerOptions(a, cur) {
  const seen = new Set(); const opts = [];
  const add = (email, name, note) => { email = str(email).toLowerCase(); if (!email || seen.has(email)) return; seen.add(email); opts.push(`<option value="${esc(email)}" data-name="${esc(name)}" ${email === str(cur).toLowerCase() ? 'selected' : ''}>${esc(name)} · ${esc(note)}</option>`); };
  if (a.director) { const m = memberByUid(a.director.uid); if (m) add(m.email, m.name, 'Director'); }
  committeeSorted().forEach(m => add(m.email, m.name, m.role));
  arr(a.crew).forEach(c => add(c.email, c.name || c.email, c.job || 'Event committee'));
  if (cur && !seen.has(str(cur).toLowerCase())) add(cur, cur, 'other');
  return opts.join('');
}
function openTaskForm(a, t) {
  const x = t || { name: '', group: 'Preparation', start: todayStr(), end: a.date || addDays(todayStr(), 7), ownerEmail: '' };
  openModal(`${modalHead(t ? 'Edit task' : 'Add a task')}
    <form data-form="task" data-act-id="${esc(a.id)}" data-id="${t ? esc(t.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="tk-name">Task<span class="req">*</span></label><input class="input" id="tk-name" name="name" maxlength="120" required value="${esc(x.name)}" placeholder="e.g. Book the sound system"></div>
      <div class="field"><label for="tk-group">Stage</label><select class="input" id="tk-group" name="group">${TASK_GROUPS.map(g => `<option ${g === (x.group || 'Preparation') ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
      <div class="field"><label for="tk-owner">Who</label><select class="input" id="tk-owner" name="ownerEmail"><option value="">Unassigned</option>${ownerOptions(a, x.ownerEmail)}</select></div>
      <div class="field"><label for="tk-start">Start</label><input class="input" id="tk-start" name="start" type="date" value="${esc(x.start || '')}"></div>
      <div class="field"><label for="tk-end">Due</label><input class="input" id="tk-end" name="end" type="date" value="${esc(x.end || '')}"></div>
      <div class="field"><label for="tk-hours">Hours of work (estimate)</label><input class="input" id="tk-hours" name="hours" type="number" min="0" max="100" step="0.5" value="${x.hours != null && x.hours !== '' ? esc(str(x.hours)) : ''}" placeholder="e.g. 2"><span class="help">Counts towards the owner’s weekly club time</span></div>
      <p class="small muted full">To give a task to someone who isn’t listed, add them on the Event committee tab first.</p>
      <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${t ? 'Save' : 'Add task'}</button></div></form>`);
}
function openCrewForm(a, i) {
  const c = i != null ? arr(a.crew)[i] : { name: '', email: '', job: '' };
  openModal(`${modalHead(i != null ? 'Edit event committee member' : 'Add to the event committee')}
    <form data-form="crew" data-id="${esc(a.id)}" data-i="${i != null ? i : ''}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="cr-name">Name<span class="req">*</span></label><input class="input" id="cr-name" name="name" maxlength="80" required value="${esc(c.name)}"></div>
      <div class="field full"><label for="cr-email">Email<span class="req">*</span></label><input class="input" id="cr-email" name="email" type="email" maxlength="120" required value="${esc(c.email)}" placeholder="The email they sign in with"></div>
      ${typeof jbCrewFields === 'function' ? jbCrewFields(a, c) : `<div class="field full"><label for="cr-job">Job in this event</label><input class="input" id="cr-job" name="job" maxlength="80" value="${esc(c.job)}" placeholder="e.g. Logistics, Emcee, Ushers"></div>`}
      <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
}
function openFeedbackForm(a) {
  const f = myFeedback(a) || { rating: 0, turnout: '', went: '', improve: '', notes: '' };
  openModal(`${modalHead('Feedback: ' + esc(a.title))}
    <form data-form="feedback" data-id="${esc(a.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><span class="label">How did it go overall?</span><input type="hidden" name="rating" value="${num(f.rating)}">
        <div class="rating-pills" role="radiogroup" aria-label="How it went">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="rp ${num(f.rating) === n ? 'on' : ''}" data-act="fb-rate" data-n="${n}" role="radio" aria-checked="${num(f.rating) === n}" title="${['Poorly', 'Below expectations', 'As expected', 'Well', 'Very well'][n - 1]}">${n}</button>`).join('')}</div>
        <span class="help">1 = poorly · 3 = as expected · 5 = very well</span></div>
      <div class="field full"><label for="fb-turn">Turnout</label><input class="input" id="fb-turn" name="turnout" maxlength="120" value="${esc(f.turnout)}" placeholder="e.g. About 60 students, 14 performers"></div>
      <div class="field full"><label for="fb-went">What went well</label><textarea class="input" id="fb-went" name="went" maxlength="1500" rows="3">${esc(f.went)}</textarea></div>
      <div class="field full"><label for="fb-imp">What to improve next time</label><textarea class="input" id="fb-imp" name="improve" maxlength="1500" rows="3">${esc(f.improve)}</textarea></div>
      <div class="field full"><label for="fb-notes">Other notes</label><textarea class="input" id="fb-notes" name="notes" maxlength="1500" rows="2">${esc(f.notes)}</textarea></div>
      <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save feedback</button></div></form>`, { wide: true });
}
function offerEmail(name, email, subject, body, intro) {
  openModal(`${modalHead('Done')}<div class="modal-body"><p style="color:var(--ink-2)">${intro}</p></div>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Close</button>${isEmail(str(email)) ? `<a class="btn btn-primary" href="${esc(mailto(email, subject, body))}" target="_blank" rel="noopener" data-close-after>${ic('mail', 15)} Email ${esc(callName(name))}</a>` : ''}</div>`, { noFocus: true });
}

/* ---------------- typical plan from the event date ---------------- */
function starterTasks(a) {
  const E = a.date, endE = a.endDate || a.date, T = todayStr();
  const person = (role) => { if (role === 'director') { const m = a.director && memberByUid(a.director.uid); return m ? { email: m.email, name: m.name } : { email: '', name: '' }; } const h = holdersOf(role)[0]; return h ? { email: h.email, name: h.name } : { email: '', name: '' }; };
  const rows = [
    ['Preparation', 'Book the venue and equipment', -35, -28, 'President'],
    ['Preparation', 'Write the activity proposal', -30, -24, 'Secretary'],
    ['Preparation', 'Budget (proposal Part C)', -30, -24, 'Treasurer'],
    ['Preparation', 'Proposal approved by the President and Advisor', -24, -21, 'President'],
    ['Publicity', 'Poster & advertisement text', -24, -20, 'Publicity Exco'],
    ['Publicity', 'Registration form', -21, -19, 'Publicity Exco'],
    ['Publicity', 'Publicity campaign', -19, -1, 'Publicity Exco'],
    ['Preparation', 'Confirm the programme and line-up', -14, -7, 'director'],
    ['Preparation', 'Logistics and equipment check', -3, -1, 'director'],
    ['Event day', 'Setup and rehearsal', -1, 0, 'director'],
    ['Event day', 'Event day', 0, 'end', 'director'],
    ['Event day', 'Photos and videos', 0, 'end', 'Multimedia Exco'],
    ['After the event', 'Upload photos and videos to Drive', 1, 3, 'Multimedia Exco'],
    ['After the event', 'Financial report (Part C) and accounts', 1, 7, 'Treasurer'],
    ['After the event', 'Activity report', 1, 14, 'Secretary'],
  ];
  const t = now();
  return rows.map(([group, name, s, e, role], i) => {
    let start = addDays(E, s); let end = e === 'end' ? endE : addDays(e > 0 ? endE : E, e);
    if (start < T && end >= T && group !== 'After the event') start = T;
    if (end < start) end = start;
    const p = person(role);
    return { name, group, start, end, ownerEmail: str(p.email).toLowerCase(), ownerName: p.name, done: false, doneAt: null, doneBy: null, doneByName: null, order: i, createdAt: t, updatedAt: t };
  });
}

/* ---------------- printing ---------------- */
const GANTT_PRINT_CSS = `.gantt { font-size: 8.5pt; } .g-inner { min-width: 0 !important; }
.g-row { display: grid; grid-template-columns: 52mm 1fr; border-bottom: 0.5pt solid #ccc; min-height: 7mm; align-items: center; }
.g-label { padding: 1mm 2mm; line-height: 1.2; } .g-label span { display: block; color: #555; font-size: 7.5pt; }
.g-group { font-weight: 700; padding: 2mm 2mm 1mm; border-bottom: 0.5pt solid #999; background: #f2f2f2; }
.g-track { position: relative; height: 7mm; } .g-head .g-track { height: 6mm; }
.g-ticks span { position: absolute; top: 1mm; font-size: 7pt; color: #444; transform: translateX(-2mm); white-space: nowrap; }
.g-body { position: relative; } .g-marks { position: absolute; left: 52mm; right: 0; top: 0; bottom: 0; pointer-events: none; }
.g-bar { position: absolute; top: 1.6mm; height: 3.8mm; background: #5B3FD9; border-radius: 1mm; } .g-bar.done { background: #2E8B57; } .g-bar.late { background: #C0392B; }
.g-today { position: absolute; top: 0; bottom: 0; border-left: 0.8pt dashed #C0392B; } .g-event { position: absolute; top: 0; bottom: 0; background: rgba(240,180,40,.25); }
table.it { width: 100%; border-collapse: collapse; } table.it th, table.it td { border: 1px solid #000; padding: 3pt 5pt; text-align: left; vertical-align: top; } table.it th { background: #f0f0f0; }`;
function actPrint(a, what) {
  const head = (t) => `<div style="text-align:center;line-height:1.35"><b>${esc(CLUB_FULL.toUpperCase())}</b><br>${esc(a.title)} · ${esc(actWhen(a))}${a.venue ? ' · ' + esc(a.venue) : ''}</div><h1 class="t" style="text-align:center;margin:4mm 0 5mm">${t}</h1>`;
  let html;
  if (what === 'gantt') html = printShell(`Gantt chart - ${a.title}`, [head('GANTT CHART') + ganttChart(a, actTasks(a), { print: true }) + `<p style="font-size:8pt;margin-top:3mm">Director: ${esc((a.director || {}).name || '—')}. Printed ${esc(longDate(todayStr()))}. Green = done, red = overdue, shaded = event day, dashed line = today.</p>`], { landscape: true, css: GANTT_PRINT_CSS });
  else if (what === 'brief') html = printShell(`Itinerary (brief) - ${a.title}`, [head('ITINERARY') + `<table class="it"><tr><th style="width:35mm">Time</th><th>Programme</th></tr>${arr((a.plan || {}).brief).map(r => `<tr><td>${esc(r.time)}</td><td>${esc(r.item)}</td></tr>`).join('')}</table>`], { css: GANTT_PRINT_CSS });
  else html = printShell(`Itinerary (detailed) - ${a.title}`, [head('DETAILED ITINERARY') + `<table class="it"><tr><th style="width:24mm">Date</th><th style="width:26mm">Time</th><th>Activity</th><th style="width:40mm">Person in charge</th><th style="width:55mm">Notes</th></tr>${arr((a.plan || {}).detailed).map(r => `<tr><td>${esc(r.date ? fmtDate(r.date) : '')}</td><td>${esc(timeRange(r.start, r.end))}</td><td>${esc(r.item)}</td><td>${esc(r.pic)}</td><td>${esc(r.notes)}</td></tr>`).join('')}</table>`], { landscape: true, css: GANTT_PRINT_CSS });
  openPrintPreview(html, { title: what === 'gantt' ? 'Gantt chart' : 'Itinerary' });
}

/* ---------------- actions ---------------- */
const planNoteRoles = ['Secretary', 'Treasurer', 'Publicity Exco', 'Multimedia Exco', 'Event Coordinator Exco'];
// The event committee (crew) can't read activities/{id}: it holds feedback, decisions, the budget link,
// the accounts posting and Drive files. Crew read crewViews/{id} instead: just what they need to see
// (event details, the plan once shared, who is on the committee). Planners and Advisors write it in
// the same batch as the activity change; the rules check its crewEmails match the activity's.
const CREW_VIEW_KEYS = ['title', 'stage', 'date', 'endDate', 'startTime', 'endTime', 'venue', 'proposedDate', 'proposedVenue'];
function crewViewOf(a, stamp) {
  const p = a.plan || {}, v = {};
  CREW_VIEW_KEYS.forEach(k => { v[k] = a[k] == null ? '' : a[k]; });
  v.director = a.director ? { name: str(a.director.name) } : null;
  v.plan = p.status === 'shared'
    ? { status: 'shared', sharedAt: p.sharedAt || null, sharedByName: str(p.sharedByName), brief: arr(p.brief), detailed: arr(p.detailed) }
    : { status: str(p.status) || 'draft' };
  v.crew = arr(a.crew).map(c => ({ name: str(c.name), email: str(c.email), job: str(c.job), ...(str(c.scope) ? { scope: str(c.scope) } : {}) }));
  v.crewEmails = arr(a.crewEmails);
  return { ...v, ...(stamp || actStampData()) };
}
function crewViewOps(a, data) {
  if (!S.me) return [];
  if (!(isAdmin() || isActPlanner(a))) {
    // The Event Coordinator saving the itinerary of a shared plan: refresh only the crew's copy of the plan.
    if (!EVENT_COORD_ROLES.includes(myRole()) || !data || !data.plan || !arr(a.crew).length || (a.plan || {}).status !== 'shared') return [];
    return [{ op: 'update', col: 'crewViews', id: a.id, data: { plan: crewViewOf({ ...a, plan: data.plan }).plan, ...actStampData() } }];
  }
  const after = { ...a };
  Object.keys(data || {}).forEach(k => { if (!k.includes('.')) after[k] = data[k]; });
  if (!arr(after.crew).length && !arr(a.crew).length) return [];
  return [{ op: 'set', col: 'crewViews', id: a.id, data: crewViewOf(after) }];
}
function actUpdate(a, data, notes = []) {
  return Backend.batch([{ op: 'update', col: 'activities', id: a.id, data: { ...data, ...actStampData() } }, ...crewViewOps(a, data), ...notes]);
}
const actLink = (a) => ({ view: 'activity', id: a.id });
async function actGuard(id) { const a = actById(id); if (!a) toast('That activity no longer exists.', true); return a; }

Object.assign(ACTS, {
  'new-idea': () => openIdeaForm(null),
  'edit-idea': (d) => { const a = actById(d.id); if (a) openIdeaForm(a); },
  async 'open-activity'(d) { if (!(await leaveDocOk())) return; openActivity(d.id, d.tab); },
  async 'act-tab'(d) { if (!(await leaveDocOk())) return; S.act.tab = d.tab; S.actEdit = null; render(); },
  'act-review': (d) => { const a = actById(d.id); if (a) openDecisionForm(a, 'review', d.decision); },
  'act-decide': (d) => { const a = actById(d.id); if (a) openDecisionForm(a, 'decide', d.decision); },
  'act-director': (d) => { const a = actById(d.id); if (a) openDirectorForm(a); },
  'act-director-decide': (d) => { const a = actById(d.id); if (a) openDecisionForm(a, 'director', d.decision); },
  'act-details': (d) => { const a = actById(d.id); if (a) openDetailsForm(a); },
  async 'act-withdraw'(d) {
    const a = await actGuard(d.id); if (!a) return;
    if (!(await confirmDialog({ title: 'Withdraw this idea?', body: `<b>${esc(a.title)}</b> moves to Not approved. You can propose it again later.`, confirm: 'Withdraw' }))) return;
    try { await actUpdate(a, { stage: 'withdrawn' }, noteOps(holderUids(PLANNER_ROLES), `Idea withdrawn: ${a.title}`, `${S.me.name} withdrew the idea.`, actLink(a))); toast('Idea withdrawn'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'act-delete'(d) {
    const a = await actGuard(d.id); if (!a) return;
    if (!(await confirmDialog({ title: 'Delete this activity?', body: `<b>${esc(a.title)}</b> and its tasks are deleted for everyone. Documents linked to it are kept. This can’t be undone.`, confirm: 'Delete', danger: true }))) return;
    const ops = actTasks(a).map(t => ({ op: 'delete', col: `activities/${a.id}/tasks`, id: t.id }));
    if (arr(a.crew).length) ops.push({ op: 'delete', col: 'crewViews', id: a.id });
    if (isAdmin()) {   // checklist ticks and the saved poster design (Advisor-only clean-up; nothing else reads them)
      try { (await Backend.query(`activities/${a.id}/checks`, null)).forEach(c => ops.push({ op: 'delete', col: `activities/${a.id}/checks`, id: c.id })); } catch (_) {}
      ops.push({ op: 'delete', col: 'posters', id: a.id });
    }
    try { for (let i = 0; i < ops.length; i += 400) await Backend.batch(ops.slice(i, i + 400)); await Backend.deleteDoc('activities', a.id); S.act = null; S.view = 'activities'; toast('Activity deleted'); render(); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'act-held'(d) {
    const a = await actGuard(d.id); if (!a) return;
    const early = a.date && a.date > todayStr();
    if (!(await confirmDialog({ title: 'Mark the event as held?', body: `${early ? '<b>The event date hasn’t come yet.</b> ' : ''}This opens the after-event work: feedback, the activity report, the accounts and the photos and videos. The Secretary, Treasurer and Multimedia Exco are told.`, confirm: 'Mark as held' }))) return;
    try {
      await actUpdate(a, { stage: 'held', heldAt: now(), heldBy: S.me.uid }, noteOps([...holderUids(['Secretary', 'Treasurer', 'Multimedia Exco', ...PLANNER_ROLES]), (a.director || {}).uid], `${a.title} is done: after-event work`, 'Report (Secretary), actual figures and accounts (Treasurer), photos and videos (Multimedia), feedback (director, President, VP).', actLink(a)));
      S.act.tab = 'after'; toast('Marked as held'); render();
    } catch (e) { toast(friendlyError(e), true); }
  },
  async 'act-close'(d) {
    const a = await actGuard(d.id); if (!a) return;
    const r = actReport(a); const gaps = [];
    if (!r || r.status !== 'approved') gaps.push('the activity report hasn’t been reviewed');
    if (!a.posting) gaps.push('the figures haven’t been posted to the club accounts');
    if (!(await confirmDialog({ title: 'Close this activity?', body: `${gaps.length ? '<b>Heads-up:</b> ' + esc(gaps.join(' and ')) + '.<br><br>' : ''}Closing marks the activity as finished. Everything stays readable.`, confirm: gaps.length ? 'Close anyway' : 'Close', danger: !!gaps.length }))) return;
    try { await actUpdate(a, { stage: 'closed', closedAt: now(), closedBy: S.me.uid }); toast('Activity closed'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'act-share'(d, el) {
    const a = await actGuard(d.id); if (!a) return;
    const on = d.on === '1';
    if (on && !actTasks(a).length && !arr((a.plan || {}).brief).length) return toast('Add some tasks or an itinerary first.', true);
    const plan = { ...(a.plan || {}), status: on ? 'shared' : 'draft', sharedBy: on ? S.me.uid : null, sharedByName: on ? S.me.name : null, sharedAt: on ? now() : null };
    const owners = on ? [...new Set(actTasks(a).map(t => str(t.ownerEmail).toLowerCase()))].map(e => (S.data.members.find(m => str(m.email).toLowerCase() === e) || {}).id) : [];
    await withBusy(el, async () => { try { await actUpdate(a, { plan }, on ? noteOps(owners, `The plan for ${a.title} is out`, 'See the Gantt chart and itinerary, and tick off your tasks when they’re done.', actLink(a)) : []); toast(on ? 'Shared with the event committee' : 'No longer shared'); } catch (e) { toast(friendlyError(e), true); } });
  },
  // tasks
  'task-new': (d) => { const a = actById(d.id); if (a) openTaskForm(a, null); },
  'task-edit': (d) => { const a = actById(d.actId); const t = a && actTasks(a).find(x => x.id === d.id); if (t) openTaskForm(a, t); },
  async 'task-del'(d) {
    const a = actById(d.actId); const t = a && actTasks(a).find(x => x.id === d.id); if (!t) return;
    if (!(await confirmDialog({ title: 'Delete this task?', body: `<b>${esc(t.name)}</b>`, confirm: 'Delete', danger: true }))) return;
    try { await Backend.deleteDoc(`activities/${a.id}/tasks`, t.id); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'task-done'(d, el) {
    const a = actById(d.actId); const t = a && actTasks(a).find(x => x.id === d.id); if (!t) return;
    const done = !t.done;
    el.disabled = true;
    try { await Backend.updateDoc(`activities/${a.id}/tasks`, t.id, { done, doneAt: done ? now() : null, doneBy: done ? S.me.uid : null, doneByName: done ? S.me.name : null }); if (done) toast('Task done'); }
    catch (e) { toast(friendlyError(e), true); el.disabled = false; }
  },
  async 'task-starter'(d, el) {
    const a = await actGuard(d.id); if (!a) return;
    if (!a.date) return toast('Set the event date first (Event details).', true);
    const list = starterTasks(a);
    await withBusy(el, async () => {
      try { await Backend.batch(list.map(t => ({ op: 'set', col: `activities/${a.id}/tasks`, id: Backend.newId(`activities/${a.id}/tasks`), data: t }))); toast(`Added ${list.length} tasks. Adjust the dates and owners to suit.`); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  // itinerary
  'it-add': (d) => { const E = S.actEdit; if (!E) return; const list = E.draft[d.list] || (E.draft[d.list] = []); list.push(d.list === 'brief' ? { time: '', item: '' } : { date: (actById(E.id) || {}).date || '', start: '', end: '', item: '', pic: '', notes: '' }); actEditDirty(); render(); const last = document.getElementById(`ae_${d.list}_${list.length - 1}_${d.list === 'brief' ? 'time' : 'date'}`); if (last) last.focus(); },
  'it-del': (d) => { const E = S.actEdit; if (!E) return; E.draft[d.list].splice(Number(d.i), 1); actEditDirty(); render(); },
  'it-from-brief': () => { const E = S.actEdit; if (!E) return; const a = actById(E.id) || {}; E.draft.detailed = E.draft.brief.map(r => ({ date: a.date || '', start: /^\d{1,2}:\d{2}$/.test(str(r.time).trim()) ? str(r.time).trim().padStart(5, '0') : '', end: '', item: r.item, pic: '', notes: '' })); actEditDirty(); render(); },
  async 'it-save'(d, el) {
    const a = await actGuard(d.id); const E = S.actEdit; if (!a || !E || !E.dirty) return;
    if (!actCanItinerary(a)) return toast('The director, President, VP and the Event Coordinator Exco edit the itinerary.', true);
    const clean = (r, keys) => Object.fromEntries(keys.map(k => [k, str(r[k]).trim().slice(0, k === 'notes' ? 300 : 200)]));
    const brief = E.draft.brief.map(r => clean(r, ['time', 'item'])).filter(r => r.time || r.item).slice(0, 60);
    const detailed = E.draft.detailed.map(r => clean(r, ['date', 'start', 'end', 'item', 'pic', 'notes'])).filter(r => r.item || r.start || r.pic).slice(0, 150);
    await withBusy(el, async () => { try { await actUpdate(a, { plan: { ...(a.plan || {}), brief, detailed } }); S.actEdit = null; toast('Itinerary saved'); render(); } catch (e) { toast(friendlyError(e), true); } });
  },
  // event committee
  'crew-add': (d) => { const a = actById(d.id); if (a) openCrewForm(a, null); },
  'crew-edit': (d) => { const a = actById(d.id); if (a) openCrewForm(a, Number(d.i)); },
  async 'crew-del'(d) {
    const a = await actGuard(d.id); if (!a) return;
    const c = arr(a.crew)[Number(d.i)]; if (!c) return;
    if (!(await confirmDialog({ title: 'Remove from the event committee?', body: `<b>${esc(c.name || c.email)}</b> will no longer see this event in the Hub.`, confirm: 'Remove', danger: true }))) return;
    const crew = arr(a.crew).filter((_, i) => i !== Number(d.i));
    try { await actUpdate(a, { crew, crewEmails: [...new Set(crew.map(x => str(x.email).toLowerCase()))] }); toast('Removed'); } catch (e) { toast(friendlyError(e), true); }
  },
  // publicity
  async 'pub-save'(d, el) {
    const a = await actGuard(d.id); const E = S.actEdit; if (!a || !E || !E.dirty) return;
    const p = { ...(a.publicity || {}) };
    PUB_FIELDS.forEach(([k, , , max]) => { p[k] = str(E.draft[k]).trim().slice(0, max); });
    Object.assign(p, { by: S.me.uid, byName: S.me.name, at: now() });
    await withBusy(el, async () => { try { await actUpdate(a, { publicity: p }); S.actEdit = null; toast('Saved'); render(); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'pub-done'(d, el) {
    const a = await actGuard(d.id); if (!a) return;
    if (S.actEdit && S.actEdit.dirty) return toast('Save your changes first.', true);
    const on = d.done === '1';
    if (on && !str((a.publicity || {}).headline) && !str((a.publicity || {}).caption)) return toast('Write at least the headline or the caption first.', true);
    const p = { ...(a.publicity || {}), done: on, doneBy: on ? S.me.uid : null, doneByName: on ? S.me.name : null, doneAt: on ? now() : null };
    await withBusy(el, async () => { try { await actUpdate(a, { publicity: p }, on ? noteOps([...holderUids(PLANNER_ROLES), (a.director || {}).uid], `Poster text ready: ${a.title}`, `${S.me.name} marked the poster and advertisement text as ready.`, actLink(a)) : []); toast(on ? 'Marked as ready' : 'Marked as not ready'); } catch (e) { toast(friendlyError(e), true); } });
  },
  // feedback
  'fb-open': (d) => { const a = actById(d.id); if (a) openFeedbackForm(a); },
  'fb-rate': (d, el) => { const form = el.closest('form'); form.querySelector('input[name=rating]').value = d.n; form.querySelectorAll('.rp').forEach(b => { const on = b.dataset.n === d.n; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }); },
  'act-print': (d) => { const a = actById(d.id); if (a) actPrint(a, d.what); },
});
// Close the "Email them" dialog after the mail app opens.
document.addEventListener('click', (e) => { if (e.target.closest('[data-close-after]')) setTimeout(closeModal, 300); });

Object.assign(FORMS, {
  async idea(form, fd, btn) {
    const f = { title: val(fd, 'title'), summary: val(fd, 'summary'), objectives: val(fd, 'objectives'), proposedDate: val(fd, 'proposedDate'), proposedVenue: val(fd, 'proposedVenue'), audience: val(fd, 'audience'), estBudget: val(fd, 'estBudget') === '' ? '' : Math.max(0, num(val(fd, 'estBudget'))) };
    if (!f.title) return formErr(form, 'Give the activity a name.');
    if (!f.summary) return formErr(form, 'Say what the activity is.');
    if (f.proposedDate && !/^\d{4}-\d{2}-\d{2}$/.test(f.proposedDate)) return formErr(form, 'Check the date.');
    const id = form.dataset.id;
    if (!formWarnOk(form, 'activity', { date: f.proposedDate, activity: id ? actById(id) : null, proposed: true })) return;
    await withBusy(btn, async () => {
      try {
        if (!id) {
          const t = now();
          const newId = Backend.newId('activities');
          const data = { ...f, proposer: { uid: S.me.uid, name: S.me.name, role: actorRole() === 'Admin' ? 'Advisor' : actorRole() }, stage: 'idea', review: null, decision: null,
            director: null, directorSetBy: null, directorSetAt: null, directorNote: '', directorApproval: null, date: '', endDate: '', startTime: '', endTime: '', venue: '',
            crew: [], crewEmails: [], plan: { status: 'draft', brief: [], detailed: [] }, publicity: {}, feedback: {}, media: {}, posting: null, createdAt: t, ...actStampData() };
          await Backend.batch([{ op: 'set', col: 'activities', id: newId, data }, ...noteOps(holderUids(PLANNER_ROLES), `New activity idea: ${f.title}`, `From ${S.me.name}. Please review it.`, { view: 'activity', id: newId })]);
          closeModal(); toast('Idea sent to the President and VP'); openActivity(newId);
        } else {
          const a = actById(id); if (!a) return formErr(form, 'This activity no longer exists.');
          const mode = ideaEditMode(a);
          if (!mode) return formErr(form, 'This idea can’t be edited now (its stage has changed).');
          const p = a.proposer || {};
          const changes = mode === 'resubmit' ? { stage: 'idea', review: null, decision: null } : mode === 'rereview' ? { stage: 'idea', review: null } : {};
          const notes = mode === 'resubmit' ? noteOps(holderUids(PLANNER_ROLES), `Idea resubmitted: ${f.title}`, `${S.me.name} changed the idea after it was rejected.`, actLink(a))
            : mode === 'rereview' ? noteOps(holderUids(PLANNER_ROLES), `Idea changed, review it again: ${f.title}`, `${S.me.name} changed the idea after it was recommended.`, actLink(a))
            : p.uid && p.uid !== S.me.uid ? noteOps(p.uid, `Your idea was edited: ${f.title}`, `${S.me.name}${isAdmin() ? ' (Advisor)' : ' (' + myRole() + ')'} changed the details.`, actLink(a)) : [];
          await actUpdate(a, { ...f, ...changes }, notes);
          closeModal(); toast(mode === 'resubmit' ? 'Resubmitted for review' : mode === 'rereview' ? 'Saved and sent back for review' : 'Saved');
        }
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'act-decision'(form, fd, btn) {
    const { id, kind, decision } = form.dataset;
    const a = actById(id); if (!a) return formErr(form, 'This activity no longer exists.');
    const note = val(fd, 'note'), reject = decision === 'reject';
    if (reject && !note) return formErr(form, 'Give a reason so they know why.');
    const by = { by: S.me.uid, byName: S.me.name, at: now(), note };
    const proposerUid = (a.proposer || {}).uid;
    let data, notes, done;
    if (kind === 'review') {
      if (a.stage !== 'idea') return formErr(form, 'Someone has already reviewed this idea.');
      data = { stage: reject ? 'rejected' : 'recommended', review: { decision, ...by, byRole: S.me.role } };
      notes = [...noteOps(proposerUid, reject ? `Your idea “${a.title}” wasn’t taken forward` : `Your idea “${a.title}” went to the Advisor`, reject ? `${S.me.name}: ${note}` : `${S.me.name} recommended it.${note ? ' ' + note : ''}`, actLink(a)),
        ...(reject ? [] : noteOps('admins', `Idea to decide: ${a.title}`, `Recommended by ${S.me.name} (${S.me.role}).`, actLink(a)))];
      done = reject ? 'Rejected' : 'Recommended to the Advisor';
    } else if (kind === 'decide') {
      if (!['idea', 'recommended'].includes(a.stage)) return formErr(form, 'This idea has already been decided.');
      data = { stage: reject ? 'rejected' : 'approved', decision: { decision, ...by } };
      notes = noteOps([proposerUid, ...holderUids(PLANNER_ROLES)], reject ? `Not approved: ${a.title}` : `Approved: ${a.title}`, reject ? `The Advisor: ${note}` : `The Advisor approved it.${note ? ' ' + note : ''} Next, the President or VP assigns the event director.`, actLink(a));
      done = reject ? 'Not approved' : 'Approved. The President or VP assigns the director next.';
    } else {
      if (a.stage !== 'director') return formErr(form, 'This has already been decided.');
      data = reject ? { stage: 'approved', directorApproval: { decision, ...by } }
        : { stage: 'planning', directorApproval: { decision, ...by }, date: a.date || a.proposedDate || '', venue: a.venue || a.proposedVenue || '' };
      notes = reject ? noteOps([...holderUids(PLANNER_ROLES), (a.directorSetBy || {}).uid], `Choose another director for ${a.title}`, `The Advisor: ${note}`, actLink(a))
        : noteOps([(a.director || {}).uid, ...holderUids([...PLANNER_ROLES, ...planNoteRoles])], `Planning starts: ${a.title}`, `${a.director.name} is the event director. Gantt chart (director, President, VP), itinerary (also the Event Coordinator), proposal (Secretary), budget (Treasurer), poster text (Publicity, Multimedia).`, actLink(a));
      done = reject ? 'Sent back to the President and VP' : 'Director approved. Planning has started.';
    }
    await withBusy(btn, async () => {
      try {
        await actUpdate(a, data, notes);
        closeModal(); toast(done);
        if (typeof mailNotify === 'function') mailNotify('act', a.id, noteTargets(notes));   // email the same people (e2-mail.js)
        if (reject && kind !== 'director' && !(typeof mailOn === 'function' && mailOn())) {
          const m = memberByUid(proposerUid);
          if (m && m.email && proposerUid !== S.me.uid) offerEmail(m.name, m.email, `Your MPAC activity idea: ${a.title}`, `Hi ${callName(m.name)},\n\nThank you for proposing “${a.title}”. We aren’t taking it forward for now.\n\nReason: ${note}\n\nYou can edit and resubmit it in MPAC Hub.\n\n${S.me.name}`, `${esc(callName(m.name))} has been told in the Hub. You can also send an email.`);
        }
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'act-director'(form, fd, btn) {
    const a = actById(form.dataset.id); if (!a) return formErr(form, 'This activity no longer exists.');
    const m = memberByUid(val(fd, 'uid')); if (!m) return formErr(form, 'Choose the director.');
    if (a.stage !== 'approved') return formErr(form, 'A director has already been chosen.');
    const note = val(fd, 'note');
    await withBusy(btn, async () => {
      try {
        await actUpdate(a, { stage: 'director', director: { uid: m.id, name: m.name, role: m.role }, directorSetBy: { uid: S.me.uid, name: S.me.name, role: actorRole() }, directorSetAt: now(), directorNote: note, directorApproval: null },
          [...noteOps('admins', `Approve the director for ${a.title}`, `${S.me.name} chose ${m.name}.${note ? ' ' + note : ''}`, actLink(a)), ...noteOps(m.id, `You’ve been put forward as event director: ${a.title}`, 'Waiting for the Advisor to approve.', actLink(a))]);
        closeModal(); toast('Sent to the Advisor for approval');
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'act-details'(form, fd, btn) {
    const a = actById(form.dataset.id); if (!a) return formErr(form, 'This activity no longer exists.');
    const f = { date: val(fd, 'date'), endDate: val(fd, 'endDate'), startTime: val(fd, 'startTime'), endTime: val(fd, 'endTime'), venue: val(fd, 'venue') };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return formErr(form, 'Pick the date.');
    if (f.endDate && f.endDate < f.date) return formErr(form, 'The last day can’t be before the first.');
    if (f.endDate === f.date) f.endDate = '';
    if (f.startTime && f.endTime && !f.endDate && f.endTime <= f.startTime) return formErr(form, 'End time must be after the start time.');
    if (!formWarnOk(form, 'activity', { date: f.date, endDate: f.endDate, startTime: f.startTime, endTime: f.endTime, venue: f.venue, activity: a })) return;
    await withBusy(btn, async () => { try { await actUpdate(a, f); closeModal(); toast('Event details saved'); } catch (e) { formErr(form, friendlyError(e)); } });
  },
  async task(form, fd, btn) {
    const a = actById(form.dataset.actId); if (!a) return formErr(form, 'This activity no longer exists.');
    const email = val(fd, 'ownerEmail').toLowerCase();
    const opt = form.querySelector(`#tk-owner option[value="${CSS.escape(email)}"]`);
    const f = { name: val(fd, 'name'), group: TASK_GROUPS.includes(val(fd, 'group')) ? val(fd, 'group') : 'Preparation', start: val(fd, 'start'), end: val(fd, 'end'), ownerEmail: email, ownerName: email && opt ? opt.dataset.name : '' };
    if (!f.name) return formErr(form, 'Name the task.');
    const hrs = val(fd, 'hours');
    if (hrs !== '') { const h = Number(hrs); if (!(h >= 0 && h <= 100)) return formErr(form, 'Hours must be between 0 and 100.'); f.hours = Math.round(h * 2) / 2; }
    else f.hours = null;
    if (f.start && f.end && f.end < f.start) return formErr(form, 'The due date can’t be before the start.');
    if (!f.start && f.end) f.start = f.end;
    if (f.start && !f.end) f.end = f.start;
    if (!formWarnOk(form, 'task', { task: { ...f, id: form.dataset.id || '' }, activity: a })) return;
    const col = `activities/${a.id}/tasks`;
    const id = form.dataset.id;
    await withBusy(btn, async () => {
      try {
        if (id) await Backend.updateDoc(col, id, { ...f, updatedAt: now() });
        else { const t = now(); await Backend.setDoc(col, Backend.newId(col), { ...f, done: false, doneAt: null, doneBy: null, doneByName: null, order: actTasks(a).length, createdAt: t, updatedAt: t }); }
        closeModal(); toast(id ? 'Task saved' : 'Task added');
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async crew(form, fd, btn) {
    const a = actById(form.dataset.id); if (!a) return formErr(form, 'This activity no longer exists.');
    const c = { name: val(fd, 'name').replace(/\s+/g, ' ').slice(0, 80), email: val(fd, 'email').toLowerCase().slice(0, 120), job: val(fd, 'job').slice(0, 80) };
    if (!c.name) return formErr(form, 'Enter their name.');
    if (!isEmail(c.email)) return formErr(form, 'Enter a valid email address.');
    if (val(fd, 'job').length > 80) return formErr(form, 'The jobs are too long together: choose fewer, or a shorter name.');
    // what they do in this event (c8-jobs.js, since 9.1): kept with them, shown on their event page
    if (fd.has('scope')) { const sc = val(fd, 'scope').slice(0, 600); if (sc) c.scope = sc; }
    const i = form.dataset.i === '' ? null : Number(form.dataset.i);
    const old = i == null ? null : arr(a.crew)[i] || null;
    const crew = arr(a.crew).slice();
    if (crew.some((x, j) => j !== i && str(x.email).toLowerCase() === c.email)) return formErr(form, 'That email is already on the event committee.');
    if (i == null) crew.push(c); else crew[i] = c;
    if (crew.length > 48) return formErr(form, 'An event committee can have up to 48 people.');
    await withBusy(btn, async () => { try { await actUpdate(a, { crew, crewEmails: [...new Set(crew.map(x => x.email))] }); closeModal(); toast(i == null ? `${callName(c.name)} added` : 'Saved'); if (typeof jbAfterCrewSave === 'function') jbAfterCrewSave(a, c, old, fd); } catch (e) { formErr(form, friendlyError(e)); } });
  },
  async feedback(form, fd, btn) {
    const a = actById(form.dataset.id); if (!a) return formErr(form, 'This activity no longer exists.');
    const f = { name: S.me.name, role: a.director && a.director.uid === S.me.uid ? 'Event director' : S.me.role, rating: Math.max(0, Math.min(5, Math.round(num(fd.get('rating'))))), turnout: val(fd, 'turnout'), went: val(fd, 'went'), improve: val(fd, 'improve'), notes: val(fd, 'notes'), at: now() };
    if (!f.rating && !f.went && !f.improve) return formErr(form, 'Rate it or write what went well or what to improve.');
    await withBusy(btn, async () => { try { await actUpdate(a, { [`feedback.${S.me.uid}`]: f }); closeModal(); toast('Thanks for the feedback'); } catch (e) { formErr(form, friendlyError(e)); } });
  },
});

// Itinerary and publicity fields (kept in S.actEdit until Save).
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-abind]');
  if (!el || S.view !== 'activity' || !S.actEdit) return;
  setPath(S.actEdit.draft, el.dataset.abind, el.value);
  actEditDirty();
});

/* ---------------- demo data ---------------- */
function seedActivities(ctx) {
  const { t, D, T } = ctx;
  const put = (col, id, data) => {
    ctx.put(col, id, data);
    if (col === 'activities' && arr(data.crew).length) ctx.put('crewViews', id, crewViewOf(data, { updatedAt: data.updatedAt, lastEditedBy: data.lastEditedBy, lastEditedByName: data.lastEditedByName }));
  };
  const P = Object.fromEntries(DEMO_PEOPLE.map(p => [p.uid, p]));
  const adv = DEMO_ADMINS[0];
  const who = (uid) => ({ uid, name: P[uid].name, role: P[uid].role });
  const stamp = (at, uid) => ({ createdAt: at, updatedAt: at, lastEditedBy: uid, lastEditedByName: (P[uid] || adv).name });
  const base = (o) => ({ summary: '', objectives: '', proposedDate: '', proposedVenue: '', audience: 'All ViTrox College students', estBudget: '', review: null, decision: null, director: null, directorSetBy: null, directorSetAt: null, directorNote: '', directorApproval: null,
    date: '', endDate: '', startTime: '', endTime: '', venue: '', crew: [], crewEmails: [], plan: { status: 'draft', brief: [], detailed: [] }, publicity: {}, feedback: {}, media: {}, posting: null, ...o });
  const rev = (uid, decision, note, at) => ({ decision, by: uid, byName: P[uid].name, byRole: P[uid].role, at, note });
  const dec = (decision, note, at) => ({ decision, by: adv.uid, byName: adv.name, at, note });
  put('activities', 'act-idea', base({ title: 'Acoustic Busking Day', summary: 'Short acoustic sets at the main atrium during lunch, to show what the club does and recruit new members.', objectives: 'Recruit at least 10 new members. Give newer members a first public performance.', proposedDate: addDays(T, 40), proposedVenue: 'Main Atrium', estBudget: 80, proposer: who('demo-pub'), stage: 'idea', ...stamp(t - 1 * D, 'demo-pub') }));
  put('activities', 'act-rec', base({ title: 'Music Production Workshop', summary: 'A two-hour hands-on session on recording and mixing a song with free software, led by a guest producer.', objectives: 'Members learn the basics of home recording.', proposedDate: addDays(T, 55), proposedVenue: 'Computer Lab 3', estBudget: 250, proposer: who('demo-mm'), stage: 'recommended', review: rev('demo-vp', 'recommend', 'Good fit for the semester plan. Guest fee to be confirmed.', t - 2 * D), ...stamp(t - 4 * D, 'demo-mm') }));
  put('activities', 'act-rej', base({ title: 'Inter-college Battle of the Bands', summary: 'A competition with bands from three colleges.', proposedDate: addDays(T, 20), proposedVenue: 'Auditorium', estBudget: 3000, proposer: who('demo-pr'), stage: 'rejected', review: rev('demo-pres', 'reject', 'Too close to the year-end concert and over budget for this term. Let’s plan it for next term with sponsors.', t - 6 * D), ...stamp(t - 8 * D, 'demo-pr') }));
  put('activities', 'act-appr', base({ title: 'Christmas Carolling', summary: 'Carols around campus in the last week of term, ending with hot chocolate in the lounge.', proposedDate: addDays(T, 70), proposedVenue: 'Around campus', estBudget: 150, proposer: who('demo-pres'), stage: 'approved', review: rev('demo-vp', 'recommend', '', t - 5 * D), decision: dec('approve', 'Approved. Keep noise down near the library.', t - 3 * D), ...stamp(t - 7 * D, 'demo-pres') }));
  put('activities', 'act-dir', base({ title: 'Songwriting Circle', summary: 'Monthly evening where members share songs in progress and get feedback.', proposedDate: addDays(T, 30), proposedVenue: 'Music Room, Block B', estBudget: 40, proposer: who('demo-sec'), stage: 'director', review: rev('demo-pres', 'recommend', '', t - 9 * D), decision: dec('approve', '', t - 8 * D),
    director: who('demo-pub'), directorSetBy: who('demo-pres'), directorSetAt: t - 1 * D, directorNote: 'Nur Aisyah volunteered.', ...stamp(t - 10 * D, 'demo-sec') }));
  const crewOM = [{ name: DEMO_CREW[0].name, email: DEMO_CREW[0].email, job: 'Emcee' }, { name: 'Ravi Kumar', email: 'ravi.kumar@students.example.edu', job: 'Sound & stage' }, { name: P['demo-sec'].name, email: P['demo-sec'].email, job: 'Registration desk' }];
  const omDate = addDays(T, 12);
  put('activities', 'act-openmic', base({ title: 'Open Mic Night', summary: 'Monthly open mic in the student lounge. Anyone can sign up for a 5-minute slot.', objectives: 'Give members a regular stage. Bring students together through music.', proposedDate: omDate, proposedVenue: 'Student Lounge', estBudget: 200, proposer: who('demo-vp'), stage: 'planning',
    review: rev('demo-pres', 'recommend', '', t - 20 * D), decision: dec('approve', 'Approved.', t - 19 * D), director: who('demo-mm'), directorSetBy: who('demo-vp'), directorSetAt: t - 18 * D, directorApproval: dec('approve', '', t - 17 * D),
    date: omDate, startTime: '19:30', endTime: '22:00', venue: 'Student Lounge', crew: crewOM, crewEmails: crewOM.map(c => c.email),
    plan: { status: 'shared', sharedBy: 'demo-mm', sharedByName: P['demo-mm'].name, sharedAt: t - 2 * D,
      brief: [{ time: '7:00 pm', item: 'Setup and sound check' }, { time: '7:30 pm', item: 'Doors open, registration' }, { time: '7:45 pm', item: 'Opening by the President' }, { time: '8:00 pm', item: 'Performances (5 min each)' }, { time: '9:45 pm', item: 'Closing and group photo' }],
      detailed: [{ date: omDate, start: '18:30', end: '19:30', item: 'Setup, sound check', pic: 'Ravi Kumar', notes: 'Borrow the club amp from the music room' }, { date: omDate, start: '19:30', end: '19:45', item: 'Registration', pic: P['demo-sec'].name, notes: 'Sign-up sheet and name tags' }, { date: omDate, start: '19:45', end: '20:00', item: 'Opening speech', pic: P['demo-pres'].name, notes: '' }, { date: omDate, start: '20:00', end: '21:45', item: 'Performances', pic: DEMO_CREW[0].name, notes: 'Emcee keeps each act to 5 minutes' }, { date: omDate, start: '21:45', end: '22:00', item: 'Closing, group photo', pic: P['demo-mm'].name, notes: '' }] },
    publicity: { headline: 'OPEN MIC NIGHT', tagline: 'Your stage. Your song.', body: 'Sing, play, rap or read. Everyone welcome, all levels. 5-minute slots, first come first served.', cta: 'Sign up by ' + fmtDate(addDays(omDate, -3)), regLink: 'https://forms.gle/example', caption: '', hashtags: '#VCMPAC #OpenMic', by: 'demo-pub', byName: P['demo-pub'].name, at: t - 1 * D },
    ...stamp(t - 22 * D, 'demo-vp') }));
  const task = (name, group, s, e, uid, done, order, email) => ({ name, group, start: addDays(omDate, s), end: addDays(omDate, e), ownerEmail: email || P[uid].email, ownerName: email ? (crewOM.find(c => c.email === email) || {}).name : P[uid].name, done, doneAt: done ? t - 2 * D : null, doneBy: done ? uid : null, doneByName: done ? (P[uid] || {}).name : null, order, createdAt: t - 15 * D, updatedAt: t - 2 * D });
  [task('Book the student lounge', 'Preparation', -20, -16, 'demo-pres', true, 0), task('Write the activity proposal', 'Preparation', -16, -9, 'demo-sec', false, 1), task('Budget (proposal Part C)', 'Preparation', -16, -9, 'demo-tre', false, 2),
   task('Poster & advertisement text', 'Publicity', -12, -8, 'demo-pub', false, 3), task('Registration form', 'Publicity', -10, -8, 'demo-pub', true, 4), task('Publicity campaign', 'Publicity', -8, -1, 'demo-pub', false, 5),
   task('Emcee script', 'Preparation', -6, -2, null, false, 6, DEMO_CREW[0].email), task('Sound equipment check', 'Preparation', -2, -1, null, false, 7, 'ravi.kumar@students.example.edu'),
   task('Event day', 'Event day', 0, 0, 'demo-mm', false, 8), task('Upload photos and videos', 'After the event', 1, 3, 'demo-mm', false, 9)]
    .forEach((x, i) => put('activities/act-openmic/tasks', 'tk-om' + i, x));
  put('documents', 'doc-p-openmic', { type: 'proposal', title: 'Proposal: Open Mic Night', linkId: 'act-openmic', status: 'draft', createdBy: 'demo-sec', createdByName: P['demo-sec'].name, ...stamp(t - 3 * D, 'demo-sec'),
    body: { activityName: 'Open Mic Night', date: omDate, dateTime: fmtDate(omDate, { long: true, year: true }) + ', 7:30 pm – 10:00 pm', venue: 'Student Lounge', purpose: 'Gives members a regular stage to perform and build confidence (Achievement, Teamwork), and brings students together through music.', outcome: '15 performers and an audience of about 60 students.', audience: 'All ViTrox College students', estimate: '75', guests: [],
      liaison: { name: P['demo-mm'].name, studentId: 'VC240036', email: P['demo-mm'].email, contact: '', position: 'Event Director (Multimedia Exco)' } },
    finance: { expenses: [{ item: 'Refreshments', unit: 2.5, qty: 60 }, { item: 'Posters (A3)', unit: 4, qty: 10 }], income: [{ item: 'Club fund allocation', unit: 200, qty: 1 }], done: false }, media: {} });

  const cDate = addDays(T, -6);
  put('activities', 'act-concert', base({ title: 'Mid-term Acoustic Concert', summary: 'An evening concert of acoustic covers and originals by members.', objectives: 'Showcase members’ work. Raise funds through ticket sales.', proposedDate: cDate, proposedVenue: 'Auditorium', estBudget: 600, proposer: who('demo-pres'), stage: 'held',
    review: rev('demo-vp', 'recommend', '', t - 50 * D), decision: dec('approve', '', t - 49 * D), director: who('demo-vp'), directorSetBy: who('demo-pres'), directorSetAt: t - 48 * D, directorApproval: dec('approve', '', t - 47 * D),
    date: cDate, startTime: '19:00', endTime: '22:00', venue: 'Auditorium', crew: [{ name: DEMO_CREW[0].name, email: DEMO_CREW[0].email, job: 'Ushers' }], crewEmails: [DEMO_CREW[0].email],
    plan: { status: 'shared', sharedBy: 'demo-vp', sharedByName: P['demo-vp'].name, sharedAt: t - 30 * D, brief: [{ time: '7:00 pm', item: 'Doors open' }, { time: '7:30 pm', item: 'Concert' }, { time: '10:00 pm', item: 'End' }], detailed: [] },
    publicity: { headline: 'MID-TERM ACOUSTIC CONCERT', tagline: 'Unplugged and live', done: true, doneBy: 'demo-pub', doneByName: P['demo-pub'].name, doneAt: t - 25 * D },
    feedback: { 'demo-vp': { name: P['demo-vp'].name, role: 'Event director', rating: 4, turnout: 'About 140 people, 11 acts', went: 'Smooth run, good sound. Ticket sales beat the budget.', improve: 'Start the publicity a week earlier. Rehearse transitions between acts.', notes: '', at: t - 4 * D } },
    heldAt: t - 5 * D, heldBy: 'demo-vp', ...stamp(t - 52 * D, 'demo-pres') }));
  [['Proposal & budget', 'Preparation', -40, -30, 'demo-sec'], ['Ticket sales', 'Publicity', -20, -1, 'demo-pub'], ['Concert', 'Event day', 0, 0, 'demo-vp']].forEach(([name, group, s, e, uid], i) =>
    put('activities/act-concert/tasks', 'tk-c' + i, { name, group, start: addDays(cDate, s), end: addDays(cDate, e), ownerEmail: P[uid].email, ownerName: P[uid].name, done: true, doneAt: t - 6 * D, doneBy: uid, doneByName: P[uid].name, order: i, createdAt: t - 45 * D, updatedAt: t - 6 * D }));
  const cFin = { expenses: [{ item: 'Sound & lighting rental', unit: 350, qty: 1 }, { item: 'Posters (A3)', unit: 4, qty: 15 }, { item: 'Performer refreshments', unit: 6, qty: 25 }], income: [{ item: 'Ticket sales', unit: 5, qty: 128 }, { item: 'Club fund allocation', unit: 200, qty: 1 }] };
  put('documents', 'doc-p-concert', { type: 'proposal', title: 'Proposal: Mid-term Acoustic Concert', linkId: 'act-concert', status: 'approved', createdBy: 'demo-sec', createdByName: P['demo-sec'].name, ...stamp(t - 33 * D, 'demo-sec'),
    body: { activityName: 'Mid-term Acoustic Concert', date: cDate, dateTime: fmtDate(cDate, { long: true, year: true }) + ', 7:00 pm – 10:00 pm', venue: 'Auditorium', purpose: 'Showcase members’ work and raise funds.', outcome: '12 acts, 150 audience.', audience: 'Students and staff', estimate: '170', guests: [], liaison: { name: P['demo-vp'].name, studentId: 'VC240032', email: P['demo-vp'].email, contact: '', position: 'Event Director (Vice President)' } },
    finance: { expenses: [{ item: 'Sound & lighting rental', unit: 400, qty: 1 }, { item: 'Posters (A3)', unit: 4, qty: 15 }, { item: 'Performer refreshments', unit: 6, qty: 30 }], income: [{ item: 'Ticket sales', unit: 5, qty: 100 }, { item: 'Club fund allocation', unit: 200, qty: 1 }], done: true, doneBy: 'demo-tre', doneByName: P['demo-tre'].name, doneAt: t - 36 * D },
    media: {}, preparedBy: 'demo-sec', preparedByName: P['demo-sec'].name, preparedAt: t - 35 * D, checkedBy: 'demo-pres', checkedByName: P['demo-pres'].name, checkedByRole: 'President', checkedAt: t - 34 * D, approvedBy: adv.uid, approvedByName: adv.name, approvedAt: t - 33 * D, approveNote: 'Confirmed.' });
  put('documents', 'doc-r-concert', { type: 'report', title: 'Report: Mid-term Acoustic Concert', linkId: 'act-concert', status: 'draft', createdBy: 'demo-sec', createdByName: P['demo-sec'].name, ...stamp(t - 2 * D, 'demo-tre'),
    body: { activityName: 'Mid-term Acoustic Concert', date: cDate, dateTime: fmtDate(cDate, { long: true, year: true }) + ', 7:00 pm – 10:00 pm', venue: 'Auditorium', objective: 'Showcase members’ work and raise funds.', overview: '11 acts performed covers and originals to about 140 people.', highlights: 'Ticket sales beat the budget.', challenge: 'A mic failed during act 4.', solution: 'Swapped to the spare within two minutes.', comments: '', reflection: { plan: 4, goals: 5, teamwork: 4, results: 4 }, skills: 'Stage management, sound.', lessons: 'Always test the spares.' },
    finance: { ...cFin, done: true, doneBy: 'demo-tre', doneByName: P['demo-tre'].name, doneAt: t - 2 * D }, media: { participants: '140', guests: '', elaboration: '', photosLink: '' } });

  const wDate = addDays(T, -40);
  put('activities', 'act-welcome', base({ title: 'Welcome Tea for New Members', summary: 'Meet-and-greet for this intake’s new members.', proposedDate: wDate, proposedVenue: 'Student Lounge', estBudget: 150, proposer: who('demo-pres'), stage: 'closed',
    review: rev('demo-vp', 'recommend', '', t - 70 * D), decision: dec('approve', '', t - 69 * D), director: who('demo-pres'), directorSetBy: who('demo-vp'), directorSetAt: t - 68 * D, directorApproval: dec('approve', '', t - 67 * D),
    date: wDate, startTime: '16:00', endTime: '18:00', venue: 'Student Lounge', plan: { status: 'shared', brief: [], detailed: [] }, publicity: { headline: 'WELCOME TEA', done: true },
    media: { folderUrl: 'https://drive.google.com/drive/folders/example-welcome', folderName: wDate + ' Welcome Tea for New Members', files: [] },
    posting: { journalId: 'jv-welcome', at: t - 30 * D, by: 'demo-tre', byName: P['demo-tre'].name }, heldAt: t - 40 * D, closedAt: t - 28 * D, ...stamp(t - 72 * D, 'demo-pres') }));
  put('documents', 'doc-r-welcome', { type: 'report', title: 'Report: Welcome Tea for New Members', linkId: 'act-welcome', status: 'approved', createdBy: 'demo-sec', createdByName: P['demo-sec'].name, ...stamp(t - 29 * D, adv.uid),
    body: { activityName: 'Welcome Tea for New Members', date: wDate, dateTime: fmtDate(wDate, { long: true, year: true }) + ', 4:00 pm – 6:00 pm', venue: 'Student Lounge', objective: 'Welcome new members and introduce the committee.', overview: 'Introductions from each position, an ice-breaker and a short jam.', highlights: '42 new members attended.', challenge: '', solution: '', comments: '', reflection: { plan: 4, goals: 5, teamwork: 4, results: 5 }, skills: 'Hosting.', lessons: 'Book venues two weeks ahead.' },
    finance: { expenses: [{ item: 'Refreshments', unit: 2.5, qty: 50 }, { item: 'Name tags', unit: 0.3, qty: 60 }], income: [{ item: 'Club fund allocation', unit: 150, qty: 1 }], done: true, doneBy: 'demo-tre', doneByName: P['demo-tre'].name, doneAt: t - 35 * D },
    media: { participants: '42', guests: adv.name, elaboration: 'New members met the committee over tea.', photosLink: 'https://drive.google.com/drive/folders/example-welcome' },
    preparedBy: 'demo-sec', preparedByName: P['demo-sec'].name, preparedAt: t - 33 * D, checkedBy: 'demo-pres', checkedByName: P['demo-pres'].name, checkedByRole: 'President', checkedAt: t - 31 * D, approvedBy: adv.uid, approvedByName: adv.name, approvedAt: t - 29 * D, approveNote: '' });
}
