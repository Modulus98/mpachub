/* =====================================================================
   MEETINGS NOT CLOSED (module "meetopen"): any time, not only at a new term.
   A meeting is closed once its minutes are approved, it was cancelled, or its organisers closed it
   without minutes (with a reason). Until then it shows under Meetings → Not closed with its next step:
   - the date passed but nobody marked it held → Mark as held / Edit / Cancel;
   - held, minutes not started / draft / with the President / with the Advisor / returned → the minutes;
   - and "Continue" calls a follow-up meeting with the unfinished agenda (meetings.continues = the first
     meeting's id), so a meeting that ran out of time, or lacked a quorum, carries on where it stopped.
   meetings/{id}.closed = { at, by, byName, note } (or null when reopened): President, VP, whoever called it, Advisors.
   ===================================================================== */
function moState(m) {
  if (!m || m.legacy || m.status === 'cancelled' || m.closed) return null;
  if (typeof carryArchived === 'function' && carryArchived(m)) return null;   // kept in last term's records
  const T = todayStr();
  if (m.status === 'planned') return m.date < T ? { kind: 'unheld', text: `Date passed (${fmtDate(m.date)}) but not marked as held` } : null;
  const mn = docsFor(m.id, 'minutes')[0];
  if (mn && mn.status === 'approved') return null;
  return { kind: 'minutes', mn, text: !mn ? 'Held; minutes not started' : `Held; minutes ${docStatusLabel(mn).toLowerCase()}` };
}
const moOpenList = () => (!S.me || isCrew()) ? [] : arr(S.data.meetings).filter(m => moState(m)).sort((a, b) => byDateTime(a, b));
const moFollowUps = (m) => arr(S.data.meetings).filter(x => x.continues === m.id && x.status !== 'cancelled').sort(byDateTime);
const moCanContinue = (m) => !!S.me && !isCrew() && !S.viewAs && (canEditMeeting(m) || (isAdmin()));
const moCanClose = (m) => !!S.me && !isCrew() && !S.viewAs && m.status === 'held' && canEditMeeting(m);
function moNextBtn(m, st) {
  const T = todayStr();
  if (st.kind === 'unheld') {
    const out = [];
    if (canEditMeeting(m) || isMeetingWriter(m, 'minutes')) out.push(`<button class="btn btn-primary btn-sm" data-act="meeting-held" data-id="${esc(m.id)}">${ic('check', 13)} Mark as held</button>`);
    if (canEditMeeting(m)) out.push(`<button class="btn btn-ghost btn-sm" data-act="meeting-edit" data-id="${esc(m.id)}">${ic('edit', 13)} New date</button>`);
    return out.join('');
  }
  if (st.mn) return `<button class="btn btn-ghost btn-sm" data-act="open-doc" data-id="${esc(st.mn.id)}">${ic('file', 13)} Minutes</button>`;
  return canCreateDoc('minutes', m.id) ? `<button class="btn btn-primary btn-sm" data-act="create-doc" data-type="minutes" data-link="${esc(m.id)}">${ic('plus', 13)} Start the minutes</button>` : '';
}
function moRow(m) {
  const st = moState(m); if (!st) return '';
  const fu = moFollowUps(m), late = st.kind === 'unheld' || (st.kind === 'minutes' && m.date < addDays(todayStr(), -14));
  const d = parseDate(m.date);
  return `<div class="li mo-row" data-mo="${esc(m.id)}"><div class="datebox meeting"><span class="m">${MON3[d.getMonth()]}</span><span class="d">${d.getDate()}</span></div>
    <div class="li-main"><div class="li-title" style="white-space:normal"><button class="link-btn mo-title" data-act="open-meeting" data-id="${esc(m.id)}">${esc(m.title)}</button></div>
      <div class="li-sub" style="white-space:normal"><span class="${late ? 'mo-late' : ''}">${esc(st.text)}</span>${fu.length ? ` · continued ${fu.map(x => `<button class="link-btn" data-act="open-meeting" data-id="${esc(x.id)}">${esc(fmtDate(x.date))}</button>`).join(', ')}` : ''}${m.continues && meetingById(m.continues) ? ` · continues <button class="link-btn" data-act="open-meeting" data-id="${esc(m.continues)}">${esc(meetingById(m.continues).title)}</button>` : ''}</div></div>
    <div class="li-side mo-btns">${moNextBtn(m, st)}${moCanContinue(m) && !fu.some(x => x.status === 'planned') ? `<button class="btn btn-subtle btn-sm" data-act="mo-continue" data-id="${esc(m.id)}">${ic('refresh', 13)} Continue</button>` : ''}${moCanClose(m) ? `<button class="btn btn-ghost btn-sm" data-act="mo-close" data-id="${esc(m.id)}">Close</button>` : ''}</div></div>`;
}
// Meetings page: a "Not closed" tab, between Upcoming and Past.
const _moRenderMeetings = renderMeetings;
renderMeetings = function () {
  const open = moOpenList();
  if ((S.lists.meetings || 'upcoming') !== 'open') {
    const h = _moRenderMeetings.apply(this, arguments);
    return h.replace(/(<button class="[^"]*" data-act="list-tab" data-list="meetings" data-tab="past">)/, `<button class="" data-act="list-tab" data-list="meetings" data-tab="open">Not closed <span class="muted">${open.length}</span></button>$1`);
  }
  S.lists.meetings = 'past';   // draw the page around the tab, then put the not-closed list in
  let h = _moRenderMeetings.apply(this, arguments);
  S.lists.meetings = 'open';
  h = h.replace(/(<button class=")on(" data-act="list-tab" data-list="meetings" data-tab="past">)/, '$1$2')
    .replace(/(<button class="[^"]*" data-act="list-tab" data-list="meetings" data-tab="past">)/, `<button class="on" data-act="list-tab" data-list="meetings" data-tab="open">Not closed <span class="muted">${open.length}</span></button>$1`);
  const list = `<div class="notice info" style="margin-bottom:14px">${ic('info', 17)}<div>A meeting is closed when its minutes are approved. Until then it stays here with its next step. <b>Continue</b> calls a follow-up meeting with what it didn’t finish; <b>Close</b> ends a held meeting that needs no formal minutes (with a reason).</div></div>
    <div class="card"><div class="list">${open.length ? open.map(moRow).join('') : emptyState('check', 'Every meeting is closed', 'Held meetings have approved minutes, or were closed.')}</div></div>`;
  return h.replace(/<div class="card"><div class="list">[\s\S]*$/, list);
};
// Meeting page: where it stands, the link to what it continues / was continued in, and Continue / Close / Reopen.
const _moMeetingPage = renderMeetingPage;
renderMeetingPage = function () {
  const h = _moMeetingPage.apply(this, arguments);
  const m = meetingById(S.meetingId);
  if (!m || isCrew() || m.legacy) return h;
  const st = moState(m), fu = moFollowUps(m), prev = m.continues ? meetingById(m.continues) : null;
  const bits = [];
  if (prev) bits.push(`<div class="notice info mo-note">${ic('refresh', 17)}<div>Continues <button class="link-btn" data-act="open-meeting" data-id="${esc(prev.id)}">${esc(prev.title)}</button> (${esc(fmtDate(prev.date))}).</div></div>`);
  if (fu.length) bits.push(`<div class="notice info mo-note">${ic('refresh', 17)}<div>Continued in ${fu.map(x => `<button class="link-btn" data-act="open-meeting" data-id="${esc(x.id)}">${esc(x.title)}</button> (${esc(fmtDate(x.date))})`).join(', ')}.</div></div>`);
  if (m.closed) bits.push(`<div class="notice mo-note">${ic('check', 17)}<div><b>Closed without approved minutes</b> by ${esc(m.closed.byName)}, ${esc(fmtStamp(m.closed.at))}: “${esc(m.closed.note)}”${moCanClose(m) ? ` <button class="link-btn" data-act="mo-reopen" data-id="${esc(m.id)}">Reopen</button>` : ''}</div></div>`);
  else if (st) {
    const btns = `${moCanContinue(m) && !fu.some(x => x.status === 'planned') ? `<button class="btn btn-subtle btn-sm" data-act="mo-continue" data-id="${esc(m.id)}">${ic('refresh', 13)} Continue in a follow-up meeting</button>` : ''}${moCanClose(m) ? `<button class="btn btn-ghost btn-sm" data-act="mo-close" data-id="${esc(m.id)}">Close without minutes</button>` : ''}`;
    bits.push(`<div class="notice mo-note">${ic('clock', 17)}<div><b>Not closed:</b> ${esc(st.text)}.${btns ? `<div class="row row-wrap" style="gap:6px;margin-top:8px">${btns}</div>` : ''}</div></div>`);
  }
  return bits.length ? h.replace('<div class="grid g-main" style="align-items:start">', `<div class="stack mo-notes" style="gap:10px;margin-bottom:14px">${bits.join('')}</div><div class="grid g-main" style="align-items:start">`) : h;
};
// What the follow-up should cover: the first meeting's agenda, without items its minutes say are done.
function moRemainingAgenda(m) {
  const agenda = arr(m.agenda).length ? arr(m.agenda) : arr(meetingTypeOf(m.meetingType).agenda);
  const mn = docsFor(m.id, 'minutes')[0];
  const rows = arr(mn && mn.body && mn.body.rows);
  const covered = new Set(rows.filter(r => str(r && r.discussion).trim()).map(r => str(r.agenda).trim().toLowerCase()));
  const left = agenda.filter(a => !covered.has(str(a).trim().toLowerCase()));
  return (left.length ? left : agenda).slice(0, 25);
}
Object.assign(ACTS, {
  'mo-continue'(d) {
    const m = meetingById(d.id); if (!m) return;
    if (!moCanContinue(m)) return toast('The President, VP, whoever called the meeting, or an Advisor continues it.', true);
    const a = m.activityId ? actById(m.activityId) : null;
    if (!canCallMeeting(a)) return toast('Only the President, VP or this event’s director can call the follow-up.', true);
    const base = str(m.title).replace(/\s*\(continued( \d+)?\)$/, '');
    const n = moFollowUps(m).length + (m.continues ? 1 : 0);
    openMeetingForm(null, { title: `${base} (continued${n ? ' ' + (n + 1) : ''})`.slice(0, 120), meetingType: m.meetingType, activityId: m.activityId || '',
      date: addDays(todayStr() > m.date ? todayStr() : m.date, 7), time: m.time, endTime: m.endTime, venue: m.venue, agenda: moRemainingAgenda(m),
      noticeWriters: arr(m.noticeWriters).filter(u => memberByUid(u)), minuteWriters: arr(m.minuteWriters).filter(u => memberByUid(u)), continues: m.id });
  },
  'mo-close'(d) {
    const m = meetingById(d.id); if (!m || !moCanClose(m)) return;
    openModal(`${modalHead('Close: ' + esc(m.title))}
      <form data-form="mo-close" data-id="${esc(m.id)}" novalidate><div class="modal-body stack" style="gap:12px">
        <p class="small">Use this for a held meeting that needs no formal minutes, or whose minutes are kept elsewhere. It leaves the Not closed list; you can reopen it.</p>
        <div class="field"><label for="mo-note">Reason<span class="req">*</span></label><input class="input" id="mo-note" name="note" maxlength="300" placeholder="e.g. Informal crew briefing; notes are in the event chat"></div>
        <div class="form-error" data-err hidden></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Close meeting</button></div></form>`);
  },
  async 'mo-reopen'(d) {
    const m = meetingById(d.id); if (!m || !moCanClose(m)) return;
    try { await Backend.updateDoc('meetings', m.id, { closed: null, ...actorStamp() }); toast('Reopened'); } catch (e) { toast(friendlyError(e), true); }
  },
});
Object.assign(FORMS, {
  async 'mo-close'(form, fd) {
    const m = meetingById(form.dataset.id);
    if (!m || !moCanClose(m)) return formErr(form, 'Only the President, VP, whoever called the meeting or an Advisor can close it.');
    const note = val(fd, 'note');
    if (!note) return formErr(form, 'Say why it’s closed without minutes.');
    try { await Backend.updateDoc('meetings', m.id, { closed: { at: now(), by: S.me.uid, byName: S.me.name, note: note.slice(0, 300) }, ...actorStamp() }); closeModal(); toast('Meeting closed'); }
    catch (e) { formErr(form, friendlyError(e)); }
  },
});
// A to-do for the organisers when a meeting's date has passed and nobody marked it held.
HOOKS.todos.push(() => {
  if (!S.me || isCrew() || S.viewAs) return [];
  return arr(S.data.meetings).filter(m => { const st = moState(m); return st && st.kind === 'unheld' && (canEditMeeting(m) || isMeetingWriter(m, 'minutes')); })
    .map(m => ({ icon: 'chat', hot: true, title: `Mark as held, or set a new date: ${m.title}`, sub: `Was on ${fmtDate(m.date)}`, act: `data-act="open-meeting" data-id="${esc(m.id)}"`, cta: 'Open' }));
});
// Meetings in the menu: a badge with how many are waiting on me.
const _moNavItems = navItems;
navItems = function () {
  const list = _moNavItems.apply(this, arguments);
  if (!S.me || isCrew()) return list;
  const n = moOpenList().filter(m => { const st = moState(m); return st.kind === 'unheld' ? (canEditMeeting(m) || isMeetingWriter(m, 'minutes')) : false; }).length;
  const it = list.find(x => x.v === 'meetings');
  if (it && n) it.badge = (it.badge || 0) + n;
  return list;
};
