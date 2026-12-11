/* =====================================================================
   MEMBER VIEWS: dashboard, calendar, committee
   ===================================================================== */
const holdersOf = (role) => S.data.members.filter(m => m.role === role).sort((a, b) => a.name.localeCompare(b.name));

function permList(role) {
  return `<div class="perm-list">${PERMS.map(p => {
    const yes = can(p.key, role);
    return `<div class="perm ${yes ? 'yes' : 'no'}"><span class="ic">${ic(yes ? 'check' : 'x', 13)}</span><span class="perm-l">${esc(p.label)}</span>${permRef(p) ? `<span class="perm-ref" title="${esc(constitutionName())}">${esc(refLabel(permRef(p)))}</span>` : ''}</div>`;
  }).join('')}</div>`;
}

// Everything waiting for the signed-in person, most urgent first.
function myTodos() {
  const seen = new Set();
  const list = [...docTodos(), ...myActivityTodos(), ...myTaskTodos(), ...hookFlat(HOOKS.todos)].filter(t => { const k = t.title + '|' + t.act; if (seen.has(k)) return false; seen.add(k); return true; });
  return list.sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0));
}
function upcomingItems(days = 30, limit = 6) {
  const T = todayStr(), until = addDays(T, days);
  return [...activityCalItems().filter(x => x.confirmed), ...meetingCalItems()].filter(x => x.date >= T && x.date <= until).sort(byDateTime).slice(0, limit);
}
function calRow(it) {
  const d = parseDate(it.date);
  return `<button class="li li-click" data-act="cal-open" data-kind="${it.kind}" data-id="${esc(it.id)}">
    <div class="datebox ${it.kind === 'meeting' ? 'meeting' : ''}"><span class="m">${MON3[d.getMonth()]}</span><span class="d">${d.getDate()}</span></div>
    <div class="li-main"><div class="li-title">${esc(it.title)}</div><div class="li-sub">${esc([it.kind === 'meeting' ? 'Meeting' : it.idea ? 'Idea (proposed date)' : 'Activity', relDay(it.date) || fmtDate(it.date), fmtTime(it.time), it.place].filter(Boolean).join(' · '))}</div></div>${weekChip(it.date) ? `<span class="li-side wk-side">${weekChip(it.date)}</span>` : ''}</button>`;
}

// A former committee member with view-only access: what's coming up and the latest records, nothing to do.
function renderFormerDashboard() {
  const me = S.me, T = todayStr(), up = upcomingItems(30, 6);
  const recent = S.data.documents.filter(d => ['approved', 'issued'].includes(d.status)).sort((a, b) => num(b.updatedAt) - num(a.updatedAt)).slice(0, 6);
  return `
  <section class="hero">
    <div class="hero-top"><span class="role-chip">${ic('eye', 15)} View only</span><span class="hero-eyebrow">${esc(fmtDate(T, { long: true }))}</span></div>
    <h2>${greeting()}, ${esc(callName(me.name))}</h2>
    <p>${esc(formerLabel(me))}. You can look at the club’s activities, meetings, documents and records, but not change anything. To be on the committee again, ask an Advisor.</p>
  </section>
  <div class="grid g-main" style="margin-top:16px;align-items:start">
    <div class="card"><div class="card-head"><div><h3>Coming up</h3><div class="sub">Events and meetings in the next 30 days</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="calendar">Calendar</button></div>
      <div class="list">${up.length ? up.map(calRow).join('') : emptyState('calendar', 'Nothing in the next 30 days', '')}</div></div>
    <div class="card"><div class="card-head"><div><h3>Latest documents</h3><div class="sub">Approved and issued</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="documents">Documents</button></div>
      <div class="list">${recent.length ? recent.map(d => docRow(d)).join('') : emptyState('docs', 'No documents yet', '')}</div></div>
  </div>`;
}
function renderRoleDashboard() {
  if (isFormer()) return renderFormerDashboard();
  const role = myRole();
  const me = S.me;
  const T = todayStr();
  const R = ROLES[role] || { blurb: '' };
  const todos = myTodos();
  const up = upcomingItems(30, 6);
  const nextMeet = meetingCalItems().filter(x => x.date >= T).sort(byDateTime)[0];
  const nextEv = activityCalItems().filter(x => x.confirmed && x.date >= T).sort(byDateTime)[0];
  const tasks = myTaskTodos();
  const myIdeas = S.data.activities.filter(a => a.proposer && a.proposer.uid === me.uid).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const directing = S.data.activities.filter(isActDirector);
  const actions = [
    `<button class="btn btn-primary" data-act="new-idea">${ic('bulb', 16)} Propose an idea</button>`,
    canCallMeeting() ? `<button class="btn btn-ghost on-dark" data-act="new-meeting">${ic('chat', 16)} Call a meeting</button>` : '',
  ].join('');
  return `
  <section class="hero">
    <div class="hero-top"><span class="role-chip">${roleIcon(role, 15)} ${esc(role)}</span><span class="hero-eyebrow">${esc(fmtDate(T, { long: true }))}</span></div>
    <h2>${greeting()}, ${esc(callName(me.name))}</h2>
    <p>${esc(R.blurb)}${directing.length ? ` You’re directing ${directing.map(a => a.title).join(', ')}.` : ''}</p>
    <div class="row row-wrap" style="margin-top:18px;position:relative">${actions}</div>
  </section>
  <div class="grid g-4" style="margin-top:16px">
    <div class="card stat ${todos.length ? 'attn' : ''}"><div class="lbl">${ic('bell', 14)} Waiting for you</div><div class="val">${todos.length}</div><div class="hint">${todos.length ? esc(todos[0].title) : 'You’re all caught up'}</div></div>
    <div class="card stat"><div class="lbl">${ic('tasks', 14)} Your tasks</div><div class="val">${tasks.length}</div><div class="hint">${tasks.length ? 'Open tasks in event plans' : 'No open tasks'}</div></div>
    <div class="card stat"><div class="lbl">${ic('chat', 14)} Next meeting</div><div class="val" style="font-size:22px">${nextMeet ? esc(fmtDate(nextMeet.date)) : '—'}</div><div class="hint">${nextMeet ? esc(nextMeet.title) : 'None planned'}</div></div>
    <div class="card stat"><div class="lbl">${ic('flag', 14)} Next event</div><div class="val" style="font-size:22px">${nextEv ? esc(fmtDate(nextEv.date)) : '—'}</div><div class="hint">${nextEv ? esc(nextEv.title) : 'Nothing confirmed'}</div></div>
  </div>
  <div class="grid g-main" style="margin-top:16px;align-items:start">
    <div class="stack">
      <div class="card"><div class="card-head"><div><h3>Waiting for you</h3><div class="sub">Ideas to review, documents to write, figures to fill in, tasks due</div></div></div>${todoList(todos, 8, 'Nothing waiting for you')}</div>
      <div class="card"><div class="card-head"><div><h3>Coming up</h3><div class="sub">Events and meetings in the next 30 days</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="calendar">Calendar</button></div>
        <div class="list">${up.length ? up.map(calRow).join('') : emptyState('calendar', 'Nothing in the next 30 days', '')}</div></div>
      ${myIdeas.length ? `<div class="card"><div class="card-head"><div><h3>Your ideas</h3><div class="sub">Activities you proposed</div></div></div><div class="list">${myIdeas.slice(0, 5).map(actRow).join('')}</div></div>` : ''}
    </div>
    <div class="stack">
      ${hookHtml(HOOKS.dashCards)}
      ${typeof latestEvalCard === 'function' ? latestEvalCard() : ''}
      <div class="card"><div class="card-head"><div><h3>What you can do</h3><div class="sub">Articles refer to the ${extLink(clubLinks().constitutionUrl, esc(constitutionName()), { icon: false, fallback: esc(constitutionName()) })}</div></div></div><div class="card-body">${permList(role)}</div></div>
    </div>
  </div>`;
}

/* ---------------- calendar ---------------- */
function calItems() {
  const acts = S.cal.acts ? activityCalItems().filter(x => x.confirmed || (S.cal.ideas && x.idea)) : (S.cal.ideas ? activityCalItems().filter(x => x.idea) : []);
  const mts = S.cal.meetings ? meetingCalItems() : [];
  return [...acts, ...mts].sort(byDateTime);
}
function renderCalendar() {
  const { y, m, mode } = S.cal;
  const items = calItems();
  const byDay = {};
  items.forEach(it => { (byDay[it.date] = byDay[it.date] || []).push(it); });
  const head = pageHead('Calendar', 'Approved activities and meetings. Tick Ideas to also see the dates proposed in ideas that aren’t approved yet.',
    can('proposeIdea') ? `<button class="btn btn-primary" data-act="new-idea">${ic('bulb', 16)} Propose an idea</button>` : '');
  const toolbar = `<div class="cal-toolbar">
    ${mode === 'month' ? `<button class="btn btn-ghost btn-icon btn-sm" data-act="cal-prev" aria-label="Previous month">${ic('chevL', 16)}</button>
    <button class="btn btn-ghost btn-icon btn-sm" data-act="cal-next" aria-label="Next month">${ic('chevR', 16)}</button>
    <div class="cal-title">${MONTHS[m]} ${y}</div>
    <button class="btn btn-subtle btn-sm" data-act="cal-today">Today</button>` : `<div class="cal-title">Upcoming</div>`}
    <span class="spacer"></span>
    <label class="check small"><input type="checkbox" value="acts" data-change="cal-filter" ${S.cal.acts ? 'checked' : ''}> Activities</label>
    <label class="check small"><input type="checkbox" value="meetings" data-change="cal-filter" ${S.cal.meetings ? 'checked' : ''}> Meetings</label>
    <label class="check small"><input type="checkbox" value="ideas" data-change="cal-filter" ${S.cal.ideas ? 'checked' : ''}> Ideas</label>
    <div class="seg" role="tablist"><button class="${mode === 'month' ? 'on' : ''}" data-act="cal-mode" data-mode="month">Month</button><button class="${mode === 'list' ? 'on' : ''}" data-act="cal-mode" data-mode="list">List</button></div>
  </div>`;
  if (mode === 'list') {
    const T = todayStr();
    const up = items.filter(it => it.date >= T);
    const groups = {};
    up.forEach(it => { const k = it.date.slice(0, 7); (groups[k] = groups[k] || []).push(it); });
    const body = Object.keys(groups).length ? Object.keys(groups).sort().map(k => {
      const [gy, gm] = k.split('-').map(Number);
      return `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3>${MONTHS[gm - 1]} ${gy}</h3><span class="count-pill">${groups[k].length}</span></div><div class="list">${groups[k].map(calRow).join('')}</div></div>`;
    }).join('') : `<div class="card">${emptyState('calendar', 'Nothing coming up', '')}</div>`;
    return head + toolbar + body;
  }
  const first = new Date(y, m, 1);
  const offset = (first.getDay() + 6) % 7;
  const dim = new Date(y, m + 1, 0).getDate();
  const cells = Math.ceil((offset + dim) / 7) * 7;
  const T = todayStr();
  let grid = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="cal-dow">${d}</div>`).join('');
  for (let i = 0; i < cells; i++) {
    const d = new Date(y, m, 1 - offset + i);
    const ds = toDateStr(d);
    const list = byDay[ds] || [];
    const cls = ['cal-cell', d.getMonth() !== m ? 'out' : '', ds === T ? 'today' : '', ds === S.cal.sel ? 'sel' : ''].join(' ');
    const chips = list.slice(0, 3).map(it => `<span class="ev ${it.kind === 'meeting' ? 'ev-meeting' : it.idea ? 'ev-pending' : 'ev-approved'}" data-act="cal-open" data-kind="${it.kind}" data-id="${esc(it.id)}" title="${esc(it.title)}">${it.kind === 'meeting' ? '● ' : ''}${esc(it.time ? fmtTime(it.time).replace(':00', '') + ' ' : '')}${esc(it.title)}</span>`).join('');
    const dots = list.slice(0, 4).map(it => `<i class="${it.idea ? 'p' : it.kind === 'meeting' ? 'm' : ''}"></i>`).join('');
    grid += `<div class="${cls}" data-act="cal-select" data-date="${ds}" role="button" tabindex="0" aria-label="${esc(fmtDate(ds, { long: true }))}${list.length ? ', ' + list.length + ' items' : ''}">
      <span class="cal-num">${d.getDate()}</span>${chips}${list.length > 3 ? `<span class="ev-more">+${list.length - 3} more</span>` : ''}<span class="cal-dots">${dots}</span></div>`;
  }
  const sel = byDay[S.cal.sel] || [];
  const dayPanel = `<div class="card" style="margin-top:16px">
    <div class="card-head"><div><h3>${esc(fmtDate(S.cal.sel, { long: true }))}</h3><div class="sub">${relDay(S.cal.sel) || (sel.length ? sel.length + ' item' + (sel.length > 1 ? 's' : '') : 'Nothing scheduled')}</div></div></div>
    <div class="list">${sel.length ? sel.map(calRow).join('') : emptyState('calendar', 'Free day', '')}</div></div>`;
  const legend = `<div class="legend"><span><i style="background:var(--accent-soft);border:1px solid var(--accent-line)"></i>Activity</span><span><i style="background:var(--surface-3);border:1px solid var(--line-2)"></i>Meeting</span>${S.cal.ideas ? '<span><i style="background:repeating-linear-gradient(-45deg,var(--pending-soft) 0 3px,var(--surface) 3px 6px);border:1px dashed var(--pending-line)"></i>Idea, not approved yet</span>' : ''}</div>`;
  return head + toolbar + `<div class="cal">${grid}</div>` + legend + dayPanel;
}

/* ---------------- committee ---------------- */
function advisorNames() {
  const s = S.data.settings || {};
  const fromSettings = [s.advisorName, s.advisor2Name].filter(Boolean);
  return fromSettings.length ? fromSettings : adminPeople().map(a => a.name).filter(Boolean);
}
function renderTeam() {
  const s = S.data.settings || {};
  return pageHead('Committee', `${esc(CLUB_SHORT)} Executive Committee${s.termLabel ? ', term ' + esc(s.termLabel) : ''}.`, extLink(clubLinks().constitutionUrl, esc(constitutionName()), { cls: 'btn btn-ghost', icon: 'shield', size: 16 })) +
    `<div class="role-grid">${ALL_ROLES.map(r => {
      const hs = holdersOf(r);
      return `<div class="role-tile ${hs.length ? '' : 'vacant'}">
        <div class="top"><span class="role-ic">${roleIcon(r, 18)}</span><div class="rn">${esc(r)}</div></div>
        ${hs.length ? hs.map(h => `<div class="row" style="gap:9px">${avatar(h.name, 28)}<div style="min-width:0"><div class="holder" style="font-weight:600;color:var(--ink)">${esc(h.name)}${h.id === S.me.uid ? ' <span class="muted">(you)</span>' : ''}</div><div class="holder small muted">${esc(h.email || '')}</div></div></div>`).join('') : '<div class="holder vacant">Vacant</div>'}
      </div>`;
    }).join('')}
    ${advisorNames().length ? `<div class="role-tile"><div class="top"><span class="role-ic">${ic('shield', 18)}</span><div class="rn">Advisor${advisorNames().length > 1 ? 's' : ''}</div></div>${advisorNames().map(n => `<div class="row" style="gap:9px">${avatar(n, 28)}<div class="holder" style="font-weight:600;color:var(--ink)">${esc(n)}</div></div>`).join('')}</div>` : ''}</div>`;
}
