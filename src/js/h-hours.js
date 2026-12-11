/* =====================================================================
   CLUB HOURS (module "cal") — about 3–5 h of club time per committee member per
   week (Monday start), counted automatically from what is already in the Hub:
   · meetings they're invited to (time–end, else 1 h; cancelled ones skipped)
   · activities being planned or just held where they're the director, President,
     VP or on the event committee (start–end time per day, else 3 h a day)
   · task estimates (task.hours spread evenly over the task's days, to its owner)
   Nothing is stored: it is all worked out from meetings, activities and tasks.
   ===================================================================== */
const HRS_MIN = 3, HRS_MAX = 5;

/* ---------------- pure helpers ---------------- */
const hrsSpan = (s, e, dflt) => { const a = ttMin(s), b = ttMin(e); return a != null && b != null && b > a ? (b - a) / 60 : dflt; };
const hrsFmt = (h) => `${Math.round((h || 0) * 10) / 10} h`;
// d: { members, meetings, activities, tasks: { actId: [task] } } → { uid: { weekMonday: { total, items: [{ key, kind, title, date, hours }] } } }
function hrsCompute(d) {
  const out = {};
  const mem = arr(d.members);
  const ids = new Set(mem.map(m => m.id));
  const byEmail = new Map(mem.map(m => [str(m.email).toLowerCase(), m.id]));
  const add = (uid, date, h, item) => {
    if (!ids.has(uid) || !(h > 0) || !calIsDate(date)) return;
    const wk = calMonday(date);
    const u = out[uid] || (out[uid] = {});
    const w = u[wk] || (u[wk] = { total: 0, items: [] });
    w.total += h;
    const ex = w.items.find(x => x.key === item.key);
    if (ex) ex.hours += h; else w.items.push({ ...item, hours: h });
  };
  const acts = arr(d.activities);
  const actOf = (id) => acts.find(a => a.id === id) || null;
  arr(d.meetings).forEach(m => {
    if (!m || m.status === 'cancelled' || !calIsDate(m.date)) return;
    const h = hrsSpan(m.time, m.endTime, 1);
    ttInviteeUids(m.activityId ? actOf(m.activityId) : null, mem, m.activityId).forEach(uid => add(uid, m.date, h, { key: 'm:' + m.id, kind: 'meeting', title: str(m.title), date: m.date }));
  });
  acts.forEach(a => {
    if (!a || !['planning', 'held'].includes(a.stage)) return;
    const start = a.date || a.proposedDate;
    if (!calIsDate(start)) return;
    const end = calIsDate(a.endDate) && a.endDate > start ? a.endDate : start;
    const h = hrsSpan(a.startTime, a.endTime, 3);
    const who = ttInviteeUids(a, mem, a.id);
    for (let day = start, i = 0; day <= end && i < 62; day = addDays(day, 1), i++) who.forEach(uid => add(uid, day, h, { key: 'a:' + a.id, kind: 'activity', title: str(a.title), date: start }));
  });
  Object.entries(d.tasks || {}).forEach(([aid, list]) => {
    const a = actOf(aid);
    arr(list).forEach(t => {
      const h = num(t && t.hours);
      if (!(h > 0)) return;
      const uid = byEmail.get(str(t.ownerEmail).toLowerCase());
      if (!uid) return;
      const s = calIsDate(t.start) ? t.start : t.end, e = calIsDate(t.end) ? t.end : t.start;
      if (!calIsDate(s) || !calIsDate(e) || e < s) return;
      const days = [];
      for (let day = s; day <= e && days.length < 366; day = addDays(day, 1)) days.push(day);
      days.forEach(day => add(uid, day, h / days.length, { key: 't:' + aid + ':' + t.id, kind: 'task', title: str(t.name) + (a ? ' (' + str(a.title) + ')' : ''), date: e }));
    });
  });
  return out;
}
// Who would go over 5 h because of a change: [{ uid, week, before, after }].
function hrsOverAfter(before, after) {
  const out = [];
  Object.entries(after).forEach(([uid, weeks]) => Object.entries(weeks).forEach(([wk, w]) => {
    const b = ((before[uid] || {})[wk] || {}).total || 0;
    if (w.total > HRS_MAX + 1e-6 && w.total > b + 1e-6) out.push({ uid, week: wk, before: b, after: w.total });
  }));
  return out.sort((x, y) => x.week.localeCompare(y.week) || y.after - x.after);
}

/* ---------------- live numbers ---------------- */
let hrsCache = { keys: null, val: null };
const hrsInputs = (over = {}) => ({ members: S.data.members, meetings: S.data.meetings, activities: S.data.activities, tasks: S.data.tasks, ...over });
function hrsNow() {
  const keys = [S.data.members, S.data.meetings, S.data.activities, ...Object.keys(S.data.tasks).sort().flatMap(k => [k, S.data.tasks[k]])];
  if (!hrsCache.keys || hrsCache.keys.length !== keys.length || hrsCache.keys.some((k, i) => k !== keys[i])) hrsCache = { keys, val: hrsCompute(hrsInputs()) };
  return hrsCache.val;
}
const hrsOf = (uid, wk) => (hrsNow()[uid] || {})[wk] || { total: 0, items: [] };
const hrsSeesAll = () => isAdmin() || PLANNER_ROLES.includes(myRole());
const hrsWeekLabel = (wk) => `${calDay(wk)} – ${calDay(addDays(wk, 6))}`;
const hrsState = (h) => h > HRS_MAX + 1e-6 ? 'over' : h < HRS_MIN - 1e-6 ? 'under' : 'ok';
const HRS_STATE = { over: ['Over 5 h', 'chip-rejected'], under: ['Under 3 h', 'chip-draft'], ok: ['3–5 h', 'chip-approved'] };
function hrsBar(h, scale) {
  const pct = (x) => Math.max(0, Math.min(100, (x / scale) * 100)).toFixed(1);
  return `<div class="hrs-bar" role="img" aria-label="${esc(hrsFmt(h))} of club time, target 3 to 5 h"><span class="hrs-band" style="left:${pct(HRS_MIN)}%;width:${(pct(HRS_MAX) - pct(HRS_MIN)).toFixed(1)}%"></span><span class="hrs-fill ${hrsState(h)}" style="width:${pct(h)}%"></span></div>`;
}

/* ---------------- warnings in forms ---------------- */
function hrsCheck(over) {
  const before = hrsNow(), after = hrsCompute(hrsInputs(over));
  const list = hrsOverAfter(before, after);
  if (!list.length) return [];
  const name = (uid) => (memberByUid(uid) || {}).name || 'Someone';
  // One warning naming everyone affected, rather than a line per person.
  const who = list.slice(0, 6).map(x => `<b>${esc(name(x.uid))}</b> ${esc(hrsFmt(x.after))} (week of ${esc(calDay(x.week))})`);
  return [{ level: 'warn', title: list.length === 1 ? `Over ${HRS_MAX} h of club time for 1 person` : `Over ${HRS_MAX} h of club time for ${list.length} people`,
    body: `${who.join(' · ')}${list.length > 6 ? ` · and ${list.length - 6} more` : ''}.<br>Club time should stay around ${HRS_MIN}–${HRS_MAX} h a week. Spread the work, or check with them first.` }];
}
HOOKS.softChecks.push((kind, info) => {
  if (!S.me || isCrew() || !info) return [];
  if (kind === 'meeting') {
    if (!calIsDate(info.date)) return [];
    const old = info.meeting;
    const m = { ...(old || {}), id: old ? old.id : '__new', title: old ? old.title : 'New meeting', date: info.date, time: info.time, endTime: info.endTime, activityId: info.activity ? info.activity.id : '', status: old ? old.status : 'planned' };
    return hrsCheck({ meetings: [...S.data.meetings.filter(x => !old || x.id !== old.id), m] });
  }
  if (kind === 'activity') {
    const a = info.activity;
    if (!a || info.proposed || !['planning', 'held'].includes(a.stage) || !calIsDate(info.date)) return [];
    const b = { ...a, date: info.date, endDate: info.endDate || '', startTime: info.startTime || '', endTime: info.endTime || '' };
    return hrsCheck({ activities: S.data.activities.map(x => (x.id === a.id ? b : x)) });
  }
  if (kind === 'task') {
    const a = info.activity, t = info.task;
    if (!a || !t) return [];
    const list = arr(S.data.tasks[a.id]).filter(x => !t.id || x.id !== t.id);
    return hrsCheck({ tasks: { ...S.data.tasks, [a.id]: [...list, { ...t, id: t.id || '__new' }] } });
  }
  return [];
});

/* ---------------- Club hours page ---------------- */
let hrsOffset = 0;            // weeks from this week: -2 … +3
const hrsOpen = new Set();    // expanded breakdowns (uid|week)
document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.matches && d.matches('details[data-hrs]')) { if (d.open) hrsOpen.add(d.dataset.hrs); else hrsOpen.delete(d.dataset.hrs); } }, true);
const HRS_ICON = { meeting: 'chat', activity: 'flag', task: 'tasks' };
function hrsRow(m, wk, scale) {
  const w = hrsOf(m.id, wk), st = hrsState(w.total), key = m.id + '|' + wk;
  const items = w.items.slice().sort((a, b) => b.hours - a.hours);
  return `<details class="hrs-row" data-hrs="${esc(key)}" ${hrsOpen.has(key) ? 'open' : ''}><summary>
    <div class="hrs-who">${avatar(m.name, 30)}<div style="min-width:0"><div class="hrs-name">${esc(m.name)}${m.id === S.me.uid ? ' <span class="muted">(you)</span>' : ''}</div><div class="small muted">${esc(m.role || '')}</div></div></div>
    <div class="hrs-meter">${hrsBar(w.total, scale)}<div class="hrs-num"><b>${esc(hrsFmt(w.total))}</b> <span class="chip plain ${HRS_STATE[st][1]}">${HRS_STATE[st][0]}</span></div></div></summary>
    <div class="hrs-items">${items.length ? items.map(x => `<div class="hrs-item">${ic(HRS_ICON[x.kind] || 'clock', 14)}<span class="hrs-it">${esc(x.title)}<span class="small muted"> · ${esc(x.kind === 'task' ? 'task estimate' : x.kind === 'activity' ? 'event' : 'meeting')}${x.date ? ', ' + esc(calDay(x.date)) : ''}</span></span><b>${esc(hrsFmt(x.hours))}</b></div>`).join('') : '<p class="small muted">Nothing counted this week.</p>'}</div></details>`;
}
function renderHours() {
  const T = todayStr(), wk = addDays(calMonday(T), 7 * hrsOffset);
  const people = hrsSeesAll() ? committeeSorted() : S.data.members.filter(m => m.id === S.me.uid);
  const totals = people.map(m => hrsOf(m.id, wk).total);
  const scale = Math.max(8, Math.ceil(Math.max(0, ...totals)));
  const seg = [-2, -1, 0, 1, 2, 3].map(o => { const d = addDays(calMonday(T), 7 * o); return `<button class="${o === hrsOffset ? 'on' : ''}" data-act="cal-hrs-week" data-o="${o}" aria-pressed="${o === hrsOffset}">${o === 0 ? 'This week' : esc(`${parseDate(d).getDate()} ${MON3[parseDate(d).getMonth()]}`)}</button>`; }).join('');
  const cw = typeof calWeek === 'function' ? calWeek(wk) : null;
  const over = totals.filter(h => h > HRS_MAX + 1e-6).length, under = totals.filter(h => h < HRS_MIN - 1e-6).length;
  const body = people.length ? people.map(m => hrsRow(m, wk, scale)).join('') : emptyState('clock', isAdmin() ? 'No committee members yet' : 'You’re not on the committee list', '');
  return pageHead('Club hours', `Club time per week, worked out from meetings you’re invited to, events you run or help with, and task estimates. The target is ${HRS_MIN}–${HRS_MAX} h a week.${hrsSeesAll() ? '' : ' You see your own hours.'}`) +
    `<div class="row row-wrap" style="margin-bottom:14px"><div class="seg hrs-seg" role="group" aria-label="Week">${seg}</div></div>
    <div class="card"><div class="card-head"><div><h3>Week of ${esc(hrsWeekLabel(wk))}</h3><div class="sub">${people.length > 1 ? `${over} over ${HRS_MAX} h · ${under} under ${HRS_MIN} h · ` : ''}shaded band = ${HRS_MIN}–${HRS_MAX} h · tap a name for the breakdown</div></div>${cw ? calChipHtml(cw) : ''}</div>
      <div class="hrs-list">${body}</div></div>
    <p class="small muted" style="margin-top:12px">Meetings without an end time count as 1 h and events without times as 3 h a day. Planners can add hours to Gantt tasks (Hours of work) so preparation counts too.</p>`;
}
HOOKS.views.hours = { title: 'Club hours', render: renderHours, crew: false };
HOOKS.nav.push({ v: 'hours', icon: 'hourglass', who: 'both', after: 'timetable' });
Object.assign(ACTS, { 'cal-hrs-week': (d) => { const o = Number(d.o); if (o >= -2 && o <= 3) { hrsOffset = o; render(); } } });

/* ---------------- dashboard and overview cards ---------------- */
HOOKS.dashCards.push(() => {
  if (!S.me || S.me.type !== 'member') return '';
  const wk = calMonday(todayStr()), w = hrsOf(S.me.uid, wk);
  const cal = typeof calTodayLine === 'function' && typeof calHas === 'function' && calHas() ? calTodayLine() : '';
  const chip = cal && typeof calChipHtml === 'function' ? calChipHtml(calWeek(todayStr())) : '';
  return `<div class="card hrs-card"><div class="card-head"><div><h3>This week ${chip}</h3><div class="sub">${cal ? esc(cal) + '<br>' : ''}Club time: ${esc(hrsFmt(w.total))} (target ${HRS_MIN}–${HRS_MAX} h)</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="hours">Details</button></div>
    <div class="card-body">${hrsBar(w.total, Math.max(8, Math.ceil(w.total)))}</div></div>`;
});
HOOKS.overviewCards.push(() => {
  if (!isAdmin()) return '';
  const wk = calMonday(todayStr());
  const rows = committeeSorted().map(m => ({ m, h: hrsOf(m.id, wk).total }));
  const over = rows.filter(r => r.h > HRS_MAX + 1e-6), under = rows.filter(r => r.h < HRS_MIN - 1e-6);
  const li = (r) => `<div class="li"><div class="li-main"><div class="li-title" style="font-size:13px">${esc(r.m.name)} <span class="muted" style="font-weight:500">· ${esc(r.m.role)}</span></div></div><div class="li-side"><b class="small">${esc(hrsFmt(r.h))}</b></div></div>`;
  return `<div class="card hrs-card"><div class="card-head"><div><h3>Club time this week</h3><div class="sub">Target ${HRS_MIN}–${HRS_MAX} h each · ${rows.length - over.length - under.length} of ${rows.length} on target</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="hours">All</button></div>
    ${over.length || under.length ? `<div class="list">${over.length ? `<div class="li small" style="font-weight:700;color:var(--rejected)">Over ${HRS_MAX} h</div>${over.map(li).join('')}` : ''}${under.length ? `<button class="li li-click small muted" data-act="nav" data-view="hours" style="white-space:normal">${under.length} ${under.length === 1 ? 'person is' : 'people are'} under ${HRS_MIN} h this week · see Club hours</button>` : ''}</div>`
      : '<div class="card-body"><p class="small muted">Everyone is within the target this week.</p></div>'}</div>`;
});

/* ---------------- demo data: estimates on a few Open Mic tasks ---------------- */
HOOKS.seed.push((ctx) => {
  const est = { 'tk-om0': 1.5, 'tk-om1': 3, 'tk-om2': 2, 'tk-om3': 2 };
  Object.entries(est).forEach(([id, hours]) => { const t = ctx.get('activities/act-openmic/tasks', id); if (t) ctx.put('activities/act-openmic/tasks', id, { ...t, hours }); });
});
