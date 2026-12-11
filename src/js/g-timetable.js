/* =====================================================================
   MY TIMETABLE (module "cal") — everyone marks their class times as busy blocks
   (day + start + end, never course names) in timetables/{uid}. When the President,
   VP, an event director or an Advisor calls a meeting, the form shows who is free
   and suggests common free slots in the next 14 days.
   ===================================================================== */
const TT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];   // busy[].d = 1 (Mon) … 7 (Sun)
const TT_FROM = 8 * 60, TT_TO = 22 * 60, TT_STEP = 30, TT_MAX = 40;
const TT_ROWS = (TT_TO - TT_FROM) / TT_STEP;

/* ---------------- pure helpers ---------------- */
const ttMin = (t) => { const m = /^(\d{2}):(\d{2})$/.exec(String(t == null ? '' : t)); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : null; };
const ttHHMM = (min) => `${pad2(Math.floor(min / 60))}:${pad2(min % 60)}`;
const ttDow = (date) => (parseDate(date).getDay() + 6) % 7 + 1;
// Valid blocks only (d 1–7, HH:MM, start before end), sorted, at most 40.
function ttClean(busy) {
  return arr(busy).filter(b => b && Number.isInteger(b.d) && b.d >= 1 && b.d <= 7 && ttMin(b.s) != null && ttMin(b.e) != null && ttMin(b.s) < ttMin(b.e))
    .map(b => ({ d: b.d, s: b.s, e: b.e })).sort((a, b) => a.d - b.d || a.s.localeCompare(b.s) || a.e.localeCompare(b.e)).slice(0, TT_MAX);
}
// Half-hour grid (7 days × 28 slots from 08:00) ⇄ merged blocks.
function ttToGrid(busy) {
  const g = Array.from({ length: 7 }, () => Array(TT_ROWS).fill(false));
  ttClean(busy).forEach(b => { for (let r = 0; r < TT_ROWS; r++) { const s = TT_FROM + r * TT_STEP; if (s < ttMin(b.e) && s + TT_STEP > ttMin(b.s)) g[b.d - 1][r] = true; } });
  return g;
}
function ttFromGrid(g) {
  const out = [];
  g.forEach((col, i) => { let r = 0; while (r < TT_ROWS) { if (!col[r]) { r++; continue; } let e = r; while (e < TT_ROWS && col[e]) e++; out.push({ d: i + 1, s: ttHHMM(TT_FROM + r * TT_STEP), e: ttHHMM(TT_FROM + e * TT_STEP) }); r = e; } });
  return out;
}
// Busy intervals [[startMin, endMin]] on a given weekday.
const ttDayBusy = (busy, d) => ttClean(busy).filter(b => b.d === d).map(b => [ttMin(b.s), ttMin(b.e)]);
const ttOverlap = (list, s, e) => list.some(([x, y]) => x < e && y > s);
// Who a meeting is for: a committee meeting → the whole committee; an activity's meeting → its director,
// the President, the VP and committee members on its event committee (crew entries with a member's email).
function ttInviteeUids(a, members, activityId) {
  const ms = arr(members);
  if (!activityId) return ms.map(m => m.id);
  const emails = new Set([...arr(a && a.crewEmails), ...arr(a && a.crew).map(c => c && c.email)].map(e => str(e).toLowerCase()).filter(Boolean));
  return ms.filter(m => PLANNER_ROLES.includes(m.role) || (a && a.director && a.director.uid === m.id) || emails.has(str(m.email).toLowerCase())).map(m => m.id);
}
const ttMeetingSpan = (m) => { const s = ttMin(m.time); if (s == null) return null; const e = ttMin(m.endTime); return [s, e != null && e > s ? e : s + 60]; };
// Up to `max` slots in the next o.days days (Mon–Sat, 08:00–22:00) where the most people are free.
// people: [{ uid, has (timetable?), busyOn(date) → [[s, e]] }]. o: { from, days, len, pref, today, nowMin, weekOf(date) → week|null, max }.
// Exam weeks are skipped; one slot per day (closest to the preferred start); ranked by people free,
// then not short notice (7 days), then date; returned in date order.
function ttSuggest(people, o) {
  const cand = [];
  for (let i = 0; i < o.days; i++) {
    const date = addDays(o.from, i);
    if (ttDow(date) === 7) continue;
    const w = o.weekOf ? o.weekOf(date) : null;
    if (w && w.kind === 'exam') continue;
    const busy = people.map(p => p.busyOn(date));
    const known = people.map(p => p.has !== false);   // no timetable: unknown, not free
    let best = null;
    for (let s = TT_FROM; s + o.len <= TT_TO; s += TT_STEP) {
      if (o.today && date === o.today && o.nowMin != null && s <= o.nowMin) continue;
      const free = busy.filter((b, i) => known[i] && !ttOverlap(b, s, s + o.len)).length;
      const k = [free, -Math.abs(s - o.pref), -s];
      if (!best || k[0] > best.k[0] || (k[0] === best.k[0] && (k[1] > best.k[1] || (k[1] === best.k[1] && k[2] > best.k[2])))) best = { date, s, e: s + o.len, free, k, week: w };
    }
    if (best) cand.push({ ...best, short: !!o.today && date < addDays(o.today, 7) });
  }
  cand.sort((a, b) => b.free - a.free || (a.short ? 1 : 0) - (b.short ? 1 : 0) || a.date.localeCompare(b.date));
  return cand.slice(0, o.max || 5).sort((a, b) => a.date.localeCompare(b.date)).map(({ k, ...x }) => x);
}

/* ---------------- data ---------------- */
HOOKS.data.timetables = [];
HOOKS.data.myTimetable = null;
HOOKS.watch.push(({ w, wd, me }) => {
  if (me.type === 'crew') return;
  wd('myTimetable', 'timetables', me.uid, { quiet: true });
  if (me.type === 'admin') w('timetables', 'timetables', null, { quiet: true, after: () => setTimeout(ttFreeRefresh, 0) });
});
// Members load everyone's busy blocks only once they can call a meeting (President, VP, an event director).
HOOKS.afterRender.push(() => {
  if (!S.me || S.me.type !== 'member' || S.viewAs || S.data.ttAllOn || typeof canCallMeeting !== 'function' || !canCallMeeting()) return;
  S.data.ttAllOn = true;
  const data = S.data;
  watchers.push(Backend.watchCol('timetables', (list) => { if (S.data !== data) return; S.data.timetables = list; S.loaded.timetables = true; scheduleRender(); setTimeout(ttFreeRefresh, 0); }, null,
    () => { if (S.data !== data) return; S.data.timetables = []; S.loaded.timetables = true; setTimeout(ttFreeRefresh, 0); }));
});
// Stored compactly as one string, "1:0800-1000,3:1400-1600" (day 1 = Mon), so the security rules can check
// all 40 blocks with a single pattern instead of 40 field checks (rules have a per-request expression limit).
const ttEncode = (busy) => ttClean(busy).map(b => `${b.d}:${b.s.replace(':', '')}-${b.e.replace(':', '')}`).join(',');
const ttDecode = (s) => str(s).split(',').map(x => /^([1-7]):(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(x.trim())).filter(Boolean)
  .map(m => ({ d: Number(m[1]), s: `${m[2]}:${m[3]}`, e: `${m[4]}:${m[5]}` }));
const ttNorm = (doc) => doc ? { ...doc, busy: typeof doc.slots === 'string' ? ttDecode(doc.slots) : arr(doc.busy) } : null;
function ttDocOf(uid) {
  const all = arr(S.data.timetables).find(t => t.id === uid);
  if (all) return ttNorm(all);
  const mine = S.data.myTimetable;
  return mine && mine.id === uid ? ttNorm(mine) : null;
}
const ttInvitees = (activityId) => { const ms = committeeSorted(); const ids = new Set(ttInviteeUids(activityId ? actById(activityId) : null, ms, activityId)); return ms.filter(m => ids.has(m.id)); };
// A club event (activity being planned or just held) on a date: its time span, or the whole day when no times are set.
function ttEventSpanOn(a, date) {
  if (!a || !['planning', 'held'].includes(a.stage) || !a.date) return null;
  if (date < a.date || date > (a.endDate || a.date)) return null;
  const s = ttMin(a.startTime), e = ttMin(a.endTime);
  return s != null ? [s, e != null && e > s ? e : s + 180] : [TT_FROM, TT_TO];
}
const ttEventsFor = (uid, date) => S.data.activities.map(a => ({ a, sp: ttEventSpanOn(a, date) }))
  .filter(x => x.sp && ttInviteeUids(x.a, S.data.members, x.a.id).includes(uid));
// Busy intervals of one person on a date: classes, club events they work on and other club meetings they're invited to.
function ttBusyOn(uid, date, skipMeetingId) {
  const doc = ttDocOf(uid);
  const out = doc ? ttDayBusy(doc.busy, ttDow(date)) : [];
  if (typeof gcBusyOn === 'function') out.push(...gcBusyOn(uid, date));   // Google Calendar busy times (g2-gcal.js)
  ttEventsFor(uid, date).forEach(x => out.push(x.sp));
  S.data.meetings.forEach(m => {
    if (m.id === skipMeetingId || m.status === 'cancelled' || m.date !== date) return;
    const sp = ttMeetingSpan(m); if (!sp) return;
    if (ttInviteeUids(m.activityId ? actById(m.activityId) : null, S.data.members, m.activityId).includes(uid)) out.push(sp);
  });
  return out;
}
function ttStatusOf(uid, date, s, e, skipMeetingId) {
  const doc = ttDocOf(uid);
  const meet = S.data.meetings.some(m => m.id !== skipMeetingId && m.status !== 'cancelled' && m.date === date && (() => { const sp = ttMeetingSpan(m); return sp && sp[0] < e && sp[1] > s; })()
    && ttInviteeUids(m.activityId ? actById(m.activityId) : null, S.data.members, m.activityId).includes(uid));
  if (meet) return 'meeting';
  if (ttEventsFor(uid, date).some(x => x.sp[0] < e && x.sp[1] > s)) return 'event';
  if (doc && ttOverlap(ttDayBusy(doc.busy, ttDow(date)), s, e)) return 'class';
  const gc = typeof gcCovers === 'function' && gcCovers(uid, date);
  if (gc && ttOverlap(gcBusyOn(uid, date), s, e)) return 'gcal';
  return doc || gc ? 'free' : 'none';
}
// Someone whose free times are known: a timetable, or a connected Google Calendar.
const ttKnown = (uid) => !!ttDocOf(uid) || (typeof gcConnected === 'function' && gcConnected(uid));

/* ---------------- "Who's free" in the Call-a-meeting form ---------------- */
let ttSug = null;   // { key, list }
const TT_STATUS = { free: ['Free', 'chip-approved'], class: ['Has a class', 'chip-pending'], meeting: ['Another meeting', 'chip-pending'], event: ['Club event', 'chip-pending'], gcal: ['Busy in Google Calendar', 'chip-pending'], none: ['No timetable', 'chip-draft'] };
function ttFormVals(form) {
  const g = (id) => { const el = form.querySelector('#' + id); return el ? el.value : ''; };
  const date = g('m-date'), s = ttMin(g('m-time')), e0 = ttMin(g('m-end'));
  return { date: calIsDate(date) ? date : '', s, e: s == null ? null : (e0 != null && e0 > s ? e0 : s + 60), len: s != null && e0 != null && e0 > s ? e0 - s : 60, act: g('m-act'), id: form.dataset.id || '' };
}
function ttFreeRefresh() {
  const box = $('#modal-root [data-ttfree]'); if (!box) return;
  const form = box.closest('form'); if (!form) return;
  const v = ttFormVals(form);
  const people = ttInvitees(v.act);
  const others = people.filter(p => p.id !== S.me.uid);
  const loading = others.length && (!S.loaded.timetables || (typeof gcBusyOn === 'function' && !S.loaded.calBusy));
  const st = v.date && v.s != null ? people.map(p => ({ p, st: ttStatusOf(p.id, v.date, v.s, v.e, v.id) })) : [];
  const n = (k) => st.filter(x => x.st === k).length;
  const sugKey = v.act + '|' + v.len + '|' + v.id;
  if (ttSug && ttSug.key !== sugKey) ttSug = null;
  const sum = st.length ? [`${n('free')} of ${people.length} free`, n('class') + n('meeting') + n('gcal') ? `${n('class') + n('meeting') + n('gcal')} busy` : '', n('none') ? `${n('none')} without a timetable` : ''].filter(Boolean).join(' · ') : 'Pick a date and start time';
  box.querySelector('[data-ttfree-body]').innerHTML = `
    <div class="small muted">${esc(v.act ? 'Event meeting: director, President, VP and committee members on its event committee' : 'Committee meeting: the whole committee')} (${people.length})</div>
    ${loading ? '<div class="small muted" style="margin-top:6px">Loading timetables…</div>' : `<div class="small" style="margin-top:6px;font-weight:600" data-ttfree-sum>${esc(sum)}</div>
    ${st.length ? `<div class="tt-people">${st.map(({ p, st: k }) => `<span class="chip plain ${TT_STATUS[k][1]}" title="${esc(TT_STATUS[k][0])}">${esc(p.name)}<span class="tt-st"> · ${esc(TT_STATUS[k][0])}</span></span>`).join('')}</div>` : ''}`}
    <div class="row row-wrap" style="margin-top:8px"><button type="button" class="btn btn-ghost btn-sm" data-act="cal-tt-suggest" ${loading ? 'disabled' : ''}>${ic('sparkle', 14)} Suggest times</button><span class="small muted">Next 14 days, Mon–Sat, 8 am–10 pm, ${esc(String(v.len))} min</span></div>
    ${ttSug ? (ttSug.list.length ? `<div class="tt-sug">${ttSug.list.map(x => {
      const on = x.date === v.date && x.s === v.s;
      const flag = x.week && x.week.kind === 'break' ? 'Semester break' : x.week && calLate(x.week) ? 'End of semester' : '';
      return `<button type="button" class="tt-sug-btn ${on ? 'on' : ''}" data-act="cal-tt-pick" data-date="${x.date}" data-time="${ttHHMM(x.s)}" data-end="${ttHHMM(x.e)}">
        <b>${esc(fmtDate(x.date))} · ${esc(timeRange(ttHHMM(x.s), ttHHMM(x.e)))}</b><span class="small">${(() => { const none = people.filter(p => !ttKnown(p.id)).length; return x.free === people.length ? 'Everyone free' : `${x.free} of ${people.length} free${none ? ` (${none} without a timetable)` : ''}`; })()}${flag ? ` · <span class="tt-flag">${esc(flag)}</span>` : ''}${x.short ? ' · short notice' : ''}</span></button>`;
    }).join('')}</div>` : '<p class="small muted" style="margin-top:8px">No free slot found in the next 14 days.</p>') : ''}`;
}
HOOKS.meetingFormExtras.push(() => {
  if (!S.me || isCrew()) return '';
  ttSug = null;
  setTimeout(ttFreeRefresh, 0);
  return `<div class="field full tt-free" data-ttfree><span class="label">Who’s free</span><div data-ttfree-body><span class="small muted">…</span></div></div>`;
});
['change', 'input'].forEach(ev => document.addEventListener(ev, (e) => {
  const t = e.target;
  if (t && ['m-date', 'm-time', 'm-end', 'm-act'].includes(t.id) && t.closest('#modal-root [data-form="meeting"]')) ttFreeRefresh();
}));
Object.assign(ACTS, {
  'cal-tt-suggest'(d, el) {
    const form = el.closest('form'); if (!form) return;
    const v = ttFormVals(form);
    const people = ttInvitees(v.act).map(p => ({ uid: p.id, has: ttKnown(p.id), busyOn: (date) => ttBusyOn(p.id, date, v.id) }));
    const T = todayStr(), nowD = new Date();
    const list = ttSuggest(people, { from: addDays(T, 1), days: 14, len: v.len, pref: v.s != null ? v.s : 20 * 60, today: T, nowMin: nowD.getHours() * 60 + nowD.getMinutes(), weekOf: (date) => (typeof calWeek === 'function' ? calWeek(date) : null), max: 5 });
    ttSug = { key: v.act + '|' + v.len + '|' + v.id, list };
    ttFreeRefresh();
  },
  'cal-tt-pick'(d, el) {
    const form = el.closest('form'); if (!form) return;
    const set = (id, val) => { const inp = form.querySelector('#' + id); if (inp) { inp.value = val; inp.dispatchEvent(new Event('change', { bubbles: true })); } };
    set('m-time', d.time); set('m-end', d.end); set('m-date', d.date);
    ttFreeRefresh();
  },
});

/* ---------------- My timetable page ---------------- */
let ttEdit = null;   // { uid, busy, dirty, saving, timer }
function ttMine() {
  const doc = ttDocOf(S.me.uid);
  if (!ttEdit || ttEdit.uid !== S.me.uid) ttEdit = { uid: S.me.uid, busy: ttClean(doc && doc.busy), dirty: false, saving: false, timer: null };
  else if (!ttEdit.dirty && !ttEdit.saving) ttEdit.busy = ttClean(doc && doc.busy);
  return ttEdit;
}
function ttChange(busy) {
  const E = ttMine();
  const clean = ttClean(busy);
  if (busy.length > TT_MAX) { toast(`Up to ${TT_MAX} separate blocks. Join some together.`, true); return; }
  E.busy = clean; E.dirty = true; render();
  clearTimeout(E.timer); E.timer = setTimeout(() => ttSave(E), 700);
}
async function ttSave(E) {
  if (!E || !E.dirty) return;
  E.dirty = false; E.saving = true; if (S.view === 'timetable') render();
  try { await Backend.setDoc('timetables', E.uid, { slots: ttEncode(E.busy), updatedAt: now() }); }
  catch (e) { toast(friendlyError(e), true); const doc = ttDocOf(E.uid); E.busy = ttClean(doc && doc.busy); }
  finally { E.saving = false; if (S.view === 'timetable') render(); }
}
const ttTimeOpts = (from, to, sel) => { let o = ''; for (let m = from; m <= to; m += TT_STEP) o += `<option value="${ttHHMM(m)}" ${ttHHMM(m) === sel ? 'selected' : ''}>${esc(fmtTime(ttHHMM(m)))}</option>`; return o; };
const ttHourLabel = (h) => `${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}`;
function renderTimetable() {
  const E = ttMine();
  const doc = ttDocOf(S.me.uid);
  const g = ttToGrid(E.busy);
  const T = todayStr();
  let grid = `<div class="tt-corner"></div>${TT_DAYS.map(d => `<div class="tt-dh">${d}</div>`).join('')}`;
  for (let r = 0; r < TT_ROWS; r++) {
    const min = TT_FROM + r * TT_STEP;
    grid += `<div class="tt-time">${r % 2 === 0 ? ttHourLabel(min / 60) : ''}</div>`;
    for (let d = 1; d <= 7; d++) grid += `<button type="button" tabindex="-1" class="tt-cell ${g[d - 1][r] ? 'on' : ''} ${r % 2 ? 'half' : ''}" data-act="cal-tt-cell" data-d="${d}" data-r="${r}" aria-pressed="${g[d - 1][r]}" aria-label="${TT_DAYS[d - 1]} ${esc(fmtTime(ttHHMM(min)))}"></button>`;
  }
  const status = E.saving ? 'Saving…' : E.dirty ? 'Unsaved changes…' : doc && doc.updatedAt ? `Saved · last updated ${fmtStamp(doc.updatedAt)}` : 'Not set yet';
  const w = typeof calWeek === 'function' ? calWeek(T) : null;
  return pageHead('My timetable', 'Mark the times you have classes each week, and connect your Google Calendar if you keep one. Others on the committee only see busy or free, never what the class or event is. Whoever calls a meeting uses it to find a time that suits everyone.') +
    `<div class="grid g-main" style="align-items:start">
      <div class="card"><div class="card-head"><div><h3>Busy times</h3><div class="sub" data-tt-status>${esc(status)}</div></div>${w ? calChipHtml(w) : ''}</div>
        ${doc && !E.dirty && !S.viewAs ? `<div class="card-body" style="padding-bottom:0"><button class="btn btn-ghost btn-sm" data-act="cal-tt-confirm">${ic('check', 14)} Still correct for this semester</button></div>` : ''}
        <div class="card-body tt-body"><p class="small muted" style="margin-bottom:10px">Tap a half hour to mark it busy or free (or use “Add a class time”). Changes save by themselves.</p>
        <div class="tt-grid" role="group" aria-label="Weekly timetable, 8 am to 10 pm">${grid}</div></div></div>
      <div class="stack">
        ${typeof gcCard === 'function' ? gcCard() : ''}
        <div class="card"><div class="card-head"><div><h3>Add a class time</h3><div class="sub">Repeats every week</div></div></div>
          <form class="card-body" data-form="cal-tt-add" novalidate><div class="tt-add">
            <div class="field"><label for="tt-d">Day</label><select class="input" id="tt-d" name="d">${TT_DAYS.map((x, i) => `<option value="${i + 1}">${x}</option>`).join('')}</select></div>
            <div class="field"><label for="tt-s">From</label><select class="input" id="tt-s" name="s">${ttTimeOpts(TT_FROM, TT_TO - TT_STEP, '09:00')}</select></div>
            <div class="field"><label for="tt-e">To</label><select class="input" id="tt-e" name="e">${ttTimeOpts(TT_FROM + TT_STEP, TT_TO, '11:00')}</select></div>
          </div><div class="form-error" data-err hidden style="margin-top:8px"></div><button class="btn btn-primary btn-sm" type="submit" style="margin-top:10px">${ic('plus', 14)} Add</button></form></div>
        <div class="card"><div class="card-head"><div><h3>Your blocks</h3><div class="sub">${E.busy.length} of ${TT_MAX}</div></div>${E.busy.length ? `<button class="btn btn-subtle btn-sm" data-act="cal-tt-clear">Clear all</button>` : ''}</div>
          <div class="list">${E.busy.length ? E.busy.map((b, i) => `<div class="li"><div class="li-main"><div class="li-title" style="font-size:13.5px">${TT_DAYS[b.d - 1]} · ${esc(timeRange(b.s, b.e))}</div></div><button class="btn btn-ghost btn-icon btn-sm" data-act="cal-tt-del" data-i="${i}" aria-label="Remove ${TT_DAYS[b.d - 1]} ${esc(timeRange(b.s, b.e))}">${ic('x', 15)}</button></div>`).join('') : emptyState('clock', 'No class times yet', 'Add them here or tap the grid.')}</div></div>
      </div></div>`;
}
HOOKS.views.timetable = { title: 'My timetable', render: renderTimetable, crew: false };
HOOKS.nav.push({ v: 'timetable', icon: 'grid', who: 'member', after: 'calendar' });   // Advisors don't need one
ICONS.grid = '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M3 14.5h18M9 9v12M15 9v12"/>';

Object.assign(ACTS, {
  'cal-tt-cell'(d) {
    const g = ttToGrid(ttMine().busy), x = Number(d.d) - 1, r = Number(d.r);
    if (!(x >= 0 && x < 7 && r >= 0 && r < TT_ROWS)) return;
    g[x][r] = !g[x][r];
    ttChange(ttFromGrid(g));
  },
  async 'cal-tt-confirm'(d, el) {
    const doc = ttDocOf(S.me.uid); if (!doc) return;
    await withBusy(el, async () => { try { await Backend.setDoc('timetables', S.me.uid, { slots: ttEncode(doc.busy), updatedAt: now() }); toast('Thanks. Your timetable is marked up to date.'); } catch (e) { toast(friendlyError(e), true); } });
  },
  'cal-tt-del'(d) { const b = ttMine().busy.slice(); b.splice(Number(d.i), 1); ttChange(b); },
  async 'cal-tt-clear'() {
    if (!(await confirmDialog({ title: 'Clear your timetable?', body: 'All your busy times are removed.', confirm: 'Clear', danger: true }))) return;
    ttChange([]);
  },
});
Object.assign(FORMS, {
  'cal-tt-add'(form, fd) {
    const d = Number(val(fd, 'd')), s = val(fd, 's'), e = val(fd, 'e');
    if (!(d >= 1 && d <= 7) || ttMin(s) == null || ttMin(e) == null) return formErr(form, 'Choose a day and times.');
    if (ttMin(e) <= ttMin(s)) return formErr(form, 'The end must be after the start.');
    formErr(form, '');
    const g = ttToGrid(ttMine().busy);
    for (let r = 0; r < TT_ROWS; r++) { const m = TT_FROM + r * TT_STEP; if (m >= ttMin(s) && m < ttMin(e)) g[d - 1][r] = true; }
    ttChange(ttFromGrid(g));
  },
});

// To-do once a semester's Week 1 has started and the timetable is older than that Monday.
HOOKS.todos.push(() => {
  if (!S.me || S.me.type !== 'member' || typeof calList !== 'function' || !calHas()) return [];
  if (!S.loaded.myTimetable && !S.loaded.timetables) return [];
  const list = calList(), T = todayStr(), w = calFind(list, T);
  if (!w || w.kind === 'break') return [];
  const w1 = list.find(x => x.sem === w.sem && x.kind === 'teach');
  if (!w1 || w1.start > T) return [];
  const doc = ttDocOf(S.me.uid);
  if (doc && num(doc.updatedAt) >= parseDate(w1.start).getTime()) return [];
  return [{ icon: 'grid', title: 'Update your timetable', sub: `${w.sem ? 'Semester ' + w.sem : 'The semester'} started ${calDay(w1.start)}. Mark your class times so meetings avoid them.`, cta: 'Update', act: 'data-act="nav" data-view="timetable"', hot: false }];
});

/* ---------------- demo data (made-up class times) ---------------- */
HOOKS.seed.push((ctx) => {
  const b = (d, s, e) => ({ d, s, e });
  const tt = {
    'demo-pres': [b(1, '09:00', '12:00'), b(2, '14:00', '17:00'), b(4, '09:00', '11:00'), b(5, '10:00', '12:00')],
    'demo-vp': [b(1, '08:00', '10:00'), b(3, '13:00', '16:00'), b(4, '14:00', '18:00')],
    'demo-sec': [b(2, '09:00', '12:00'), b(3, '09:00', '11:00'), b(5, '14:00', '17:00')],
    'demo-tre': [b(1, '13:00', '16:00'), b(2, '09:00', '11:00'), b(4, '10:00', '13:00')],
    'demo-pub': [b(1, '10:00', '12:00'), b(3, '14:00', '17:00'), b(5, '09:00', '12:00')],
    'demo-mm': [b(2, '13:00', '17:00'), b(4, '08:00', '10:00'), b(6, '09:00', '12:00')],
  };
  // The Secretary's is from last semester, so her dashboard asks for an update; the Event Coordinator Exco has none yet.
  Object.entries(tt).forEach(([uid, busy]) => ctx.put('timetables', uid, { slots: ttEncode(busy), updatedAt: ctx.t - (uid === 'demo-sec' ? 60 : 12) * ctx.D }));
});
