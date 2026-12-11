/* =====================================================================
   MEETINGS — called by the President, VP or an event director; the notice
   and minutes are written by whoever the meeting assigns (Secretary by default).
   ===================================================================== */
const MEETING_STATUS = { planned: ['Planned', 'chip-pending'], held: ['Held', 'chip-approved'], cancelled: ['Cancelled', 'chip-rejected'] };
const meetingChip = (m) => { const [l, c] = MEETING_STATUS[m.status] || MEETING_STATUS.planned; return `<span class="chip ${c}">${l}</span>`; };
const meetingsForActivity = (id) => S.data.meetings.filter(m => m.activityId === id).sort(byDateTime);
const meetingAct = (m) => m && m.activityId ? actById(m.activityId) : null;
function canCallMeeting(a) {
  if (!S.me || isCrew()) return false;
  if (isAdmin() || PLANNER_ROLES.includes(myRole())) return true;
  const open = (x) => isActDirector(x) && ['planning', 'held'].includes(x.stage);   // rules: mt_directs
  return a ? open(a) : S.data.activities.some(open);
}
const canEditMeeting = (m) => !!m && (isAdmin() || PLANNER_ROLES.includes(myRole()) || (m.initiatedBy || {}).uid === S.me.uid);
const isMeetingWriter = (m, kind) => !!m && arr(kind === 'notice' ? m.noticeWriters : m.minuteWriters).includes(S.me.uid);
const writerNames = (uids) => arr(uids).map(u => (memberByUid(u) || {}).name).filter(Boolean);
function meetingDocChips(m) {
  const n = docsFor(m.id, 'notice')[0], mn = docsFor(m.id, 'minutes')[0];
  return `${n ? `<span class="chip ${n.status === 'issued' ? 'chip-approved' : 'chip-draft'} plain" title="Notice of meeting">${ic('mail', 11)} ${n.status === 'issued' ? 'Notice issued' : 'Notice draft'}</span>` : ''}${mn ? `<span class="chip ${mn.status === 'approved' ? 'chip-approved' : 'chip-draft'} plain" title="Minutes">${ic('file', 11)} Minutes ${esc(docStatusLabel(mn).toLowerCase())}</span>` : ''}`;
}
function meetingRow(m) {
  const d = parseDate(m.date);
  const a = meetingAct(m);
  const bits = [meetingTypeOf(m.meetingType).label, relDay(m.date) || fmtDate(m.date), timeRange(m.time, m.endTime), m.venue, a ? 'for ' + a.title : ''].filter(Boolean);
  return `<button class="li li-click" data-act="open-meeting" data-id="${esc(m.id)}">
    <div class="datebox meeting"><span class="m">${MON3[d.getMonth()]}</span><span class="d">${d.getDate()}</span></div>
    <div class="li-main"><div class="li-title">${esc(m.title)}</div><div class="li-sub">${bits.map(esc).join(' · ')}</div></div>
    <div class="li-side">${meetingDocChips(m)}${m.status !== 'planned' ? meetingChip(m) : ''}</div></button>`;
}
function meetingCalItems() {
  return S.data.meetings.filter(m => m.status !== 'cancelled').map(m => ({ kind: 'meeting', id: m.id, title: m.title, date: m.date, time: m.time, place: m.venue, confirmed: true }));
}
function myMeetingTodos() { return docTodos().filter(t => /^(Notice|Minutes)/.test(t.title)); }

/* ---------------- list ---------------- */
function renderMeetings() {
  const T = todayStr();
  const tab = S.lists.meetings || 'upcoming';
  const all = S.data.meetings.slice();
  // Upcoming = still planned and not yet past; a meeting held (or recorded as a past record) is never upcoming.
  const f = { upcoming: (m) => m.date >= T && m.status === 'planned', past: (m) => m.date < T || m.status === 'held', all: () => true };
  const list = all.filter(f[tab]).sort((a, b) => tab === 'upcoming' ? byDateTime(a, b) : byDateTime(b, a));
  const counts = Object.fromEntries(Object.keys(f).map(k => [k, all.filter(f[k]).length]));
  return pageHead('Meetings', 'Committee and event meetings. The President, VP or an event director calls a meeting; the Secretary (or whoever they assign) writes the notice and takes the minutes.',
    canCallMeeting() ? `<button class="btn btn-primary" data-act="new-meeting">${ic('plus', 16)} Call a meeting</button>` : '') +
    `<div class="row" style="margin-bottom:14px"><div class="seg" role="tablist">${[['upcoming', 'Upcoming'], ['past', 'Past'], ['all', 'All']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="list-tab" data-list="meetings" data-tab="${k}">${l} <span class="muted">${counts[k]}</span></button>`).join('')}</div></div>
    <div class="card"><div class="list">${list.length ? list.map(meetingRow).join('') : emptyState('chat', tab === 'past' ? 'No past meetings' : 'No meetings yet', canCallMeeting() ? 'Call one to get the committee together.' : '')}</div></div>`;
}

/* ---------------- one meeting ---------------- */
// Has the meeting started? (Its day has passed, or it's today and the start time has come.) Only then can it be marked held.
function mtStarted(m) {
  const T = todayStr();
  if (!m || m.date > T) return false;
  if (m.date < T || !m.time) return true;
  const d = new Date();
  return m.time <= `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function openMeeting(id) {
  if (!meetingById(id)) { toast('That meeting no longer exists.', true); return; }
  S.meetingId = id; S.view = 'meeting'; S.navOpen = false; closeModal(); render(); window.scrollTo(0, 0);
}
function renderMeetingPage() {
  const m = meetingById(S.meetingId);
  if (!m) return pageHead('Meeting not found', 'It may have been deleted.', `<button class="btn btn-ghost" data-act="nav" data-view="meetings">${ic('chevL', 16)} Meetings</button>`);
  const a = meetingAct(m);
  const T = todayStr();
  const edit = canEditMeeting(m);
  const n = docsFor(m.id, 'notice')[0], mn = docsFor(m.id, 'minutes')[0];
  const acts = [];
  if (edit && m.status === 'planned') acts.push(`<button class="btn btn-ghost" data-act="meeting-edit" data-id="${esc(m.id)}">${ic('edit', 16)} Edit</button>`);
  if ((edit || isMeetingWriter(m, 'minutes')) && m.status === 'planned' && mtStarted(m)) acts.push(`<button class="btn btn-primary" data-act="meeting-held" data-id="${esc(m.id)}">${ic('check', 16)} Mark as held</button>`);
  const docCard = (kind, d) => {
    const T2 = DOC_TYPES[kind];
    const writers = writerNames(kind === 'notice' ? m.noticeWriters : m.minuteWriters);
    const mayStart = canCreateDoc(kind, m.id) && m.status !== 'cancelled';
    const sub = kind === 'notice'
      ? (d && d.status === 'issued' ? `Issued ${fmtStamp(d.issuedAt)}${isShortNotice(d) ? ' · short notice' : ''}` : `Issue by ${fmtDate(addDays(m.date, -7))} for 7 days’ notice (Art. 7.1.2, 7.3.2)`)
      : (d ? docStatusLabel(d) : m.date > T ? 'Start it at the meeting and type as you go; it saves itself' : 'Not started');
    return `<div class="card"><div class="card-head"><div><h3>${esc(T2.label)}</h3><div class="sub">Written by ${esc(writers.join(', ') || 'the Secretary')}</div></div>${d ? docChip(d) : ''}</div>
      <div class="card-body"><p class="small" style="color:var(--ink-2);margin-bottom:10px">${esc(sub)}</p>
      <div class="row row-wrap">${d ? `<button class="btn ${docCan(d, 'body') ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="open-doc" data-id="${esc(d.id)}">${docCan(d, 'body') ? ic('edit', 14) + ' ' + (kind === 'minutes' ? 'Take minutes' : 'Open notice') : 'Open'}</button>` : mayStart ? `<button class="btn btn-primary btn-sm" data-act="create-doc" data-type="${kind}" data-link="${esc(m.id)}">${ic('plus', 14)} ${kind === 'minutes' ? 'Start the minutes' : 'Write the notice'}</button>` : '<span class="small muted">Not started yet.</span>'}</div></div></div>`;
  };
  return `
  <div class="doc-top"><button class="link-btn small" data-act="nav" data-view="meetings">${ic('chevL', 14)} Meetings</button></div>
  <div class="page-head" style="margin-bottom:14px"><div>
    <div class="row row-wrap" style="gap:8px;margin-bottom:6px"><span class="kind-tag">${esc(meetingTypeOf(m.meetingType).label)}</span>${meetingChip(m)}</div>
    <h1>${esc(m.title)}</h1>
    <p>${esc(fmtDate(m.date, { long: true }))}${weekChip(m.date) ? ' ' + weekChip(m.date) : ''}${m.time ? ', ' + esc(timeRange(m.time, m.endTime)) : ''}${m.venue ? ' · ' + esc(m.venue) : ''}${a ? ` · for <button class="link-btn" data-act="open-activity" data-id="${esc(a.id)}">${esc(a.title)}</button>` : ''}</p>
  </div>${acts.length ? `<div class="page-actions">${acts.join('')}</div>` : ''}</div>
  ${m.status === 'cancelled' ? `<div class="review-note rejected" style="margin-bottom:14px"><b>Cancelled${m.cancelNote ? '' : ''}</b>${esc(m.cancelNote || '')}</div>` : ''}
  <div class="grid g-main" style="align-items:start">
    <div class="stack">
      ${docCard('notice', n)}
      ${docCard('minutes', mn)}
      ${hookHtml(HOOKS.meetingCards, m)}
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><div><h3>Agenda</h3><div class="sub">Called by ${esc((m.initiatedBy || {}).name || '')}${(m.initiatedBy || {}).role ? ' (' + esc(m.initiatedBy.role) + ')' : ''}</div></div></div>
        <div class="card-body">${arr(m.agenda).length ? `<ol class="agenda-ro">${arr(m.agenda).map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : '<p class="small muted">No agenda yet. The notice uses the standard agenda for this meeting type.</p>'}</div></div>
      <div class="card"><div class="card-head"><div><h3>Who writes</h3><div class="sub">Assigned by whoever called the meeting</div></div>${edit && m.status !== 'cancelled' ? `<button class="btn btn-ghost btn-sm" data-act="meeting-writers" data-id="${esc(m.id)}">${ic('edit', 14)} Change</button>` : ''}</div>
        <div class="card-body"><dl class="kv" style="margin:0"><dt>Notice</dt><dd style="word-break:normal">${esc(writerNames(m.noticeWriters).join(', ') || '—')}</dd><dt>Minutes</dt><dd style="word-break:normal">${esc(writerNames(m.minuteWriters).join(', ') || '—')}</dd></dl>
        <p class="small muted" style="margin-top:8px">Minute takers can all type at the same time during the meeting.</p></div></div>
      ${edit && m.status === 'planned' ? `<div class="row row-wrap"><button class="btn btn-ghost btn-sm" data-act="meeting-cancel" data-id="${esc(m.id)}">${ic('x', 14)} Cancel meeting</button>${!n && !mn ? `<button class="btn btn-danger btn-sm" data-act="meeting-delete" data-id="${esc(m.id)}">${ic('trash', 14)} Delete</button>` : ''}</div>` : ''}
    </div>
  </div>`;
}

/* ---------------- form ---------------- */
function defaultWriters(a) {
  const sec = holderUids(['Secretary']);
  const dir = a && a.director ? [a.director.uid] : [];
  return { notice: a ? [...new Set([...dir, ...sec])] : sec, minutes: [...new Set([...sec, ...dir])] };
}
function writerChecks(name, chosen) {
  return `<div class="checks">${committeeSorted().map(mm => `<label class="check"><input type="checkbox" name="${name}" value="${esc(mm.id)}" ${chosen.includes(mm.id) ? 'checked' : ''}> ${esc(mm.name)} <span class="muted small">${esc(mm.role)}</span></label>`).join('')}</div>`;
}
function openMeetingForm(existing, preset = {}) {
  const a = preset.activityId ? actById(preset.activityId) : existing ? meetingAct(existing) : null;
  const myActs = S.data.activities.filter(x => ['planning', 'held'].includes(x.stage) && (isAdmin() || PLANNER_ROLES.includes(myRole()) || isActDirector(x)));
  const w = defaultWriters(a);
  const m = existing || { title: preset.title || (a ? `${a.title} meeting` : ''), meetingType: MEETING_TYPES[preset.meetingType] ? preset.meetingType : 'regular', date: preset.date || addDays(todayStr(), 8),
    // No end given: an hour after the start (left empty if that would pass midnight), so it's never before the start.
    time: preset.time || '20:00', endTime: preset.endTime || (preset.time ? (endTimeFrom(preset.time, 60) > preset.time ? endTimeFrom(preset.time, 60) : '') : '21:00'), venue: preset.venue || '', agenda: arr(preset.agenda), activityId: a ? a.id : '',
    noticeWriters: preset.noticeWriters ? arr(preset.noticeWriters) : w.notice, minuteWriters: preset.minuteWriters ? arr(preset.minuteWriters) : w.minutes };
  const cont = !existing && preset.continues ? meetingById(preset.continues) : null;   // a follow-up of a meeting that didn't finish (s-meetopen.js)
  const directorOnly = !isAdmin() && !PLANNER_ROLES.includes(myRole());
  openModal(`${modalHead(existing ? 'Edit meeting' : 'Call a meeting')}
    <form data-form="meeting" data-id="${existing ? esc(existing.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      ${!existing && preset.convert && meetingById(preset.convert) ? `<input type="hidden" name="convert" value="${esc(preset.convert)}"><div class="notice info full">${ic('calendar', 17)}<div>This turns the past record into a planned meeting with the same date. Check the time and who writes the notice and the minutes. Anything recorded on it stays.</div></div>` : ''}
      ${cont ? `<input type="hidden" name="continues" value="${esc(cont.id)}"><div class="notice info full">${ic('refresh', 17)}<div>Continues <b>${esc(cont.title)}</b> (${esc(fmtDate(cont.date))}). The agenda below is what it didn’t finish: remove what was done. Both meetings link to each other.</div></div>` : ''}
      <div class="field full"><label for="m-title">Title<span class="req">*</span></label><input class="input" id="m-title" name="title" maxlength="120" required value="${esc(m.title)}" placeholder="e.g. Executive Committee Meeting 4/2026"></div>
      <div class="field"><label for="m-type">Meeting type</label><select class="input" id="m-type" name="meetingType">${Object.entries(MEETING_TYPES).filter(([k]) => !directorOnly || !['agm', 'egm'].includes(k) || k === m.meetingType).map(([k, t]) => `<option value="${k}" ${k === (m.meetingType || 'regular') ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></div>
      <div class="field"><label for="m-act">For an activity</label><select class="input" id="m-act" name="activityId" data-change="meeting-act">${directorOnly ? '' : '<option value="">No, a committee meeting</option>'}${myActs.map(x => `<option value="${esc(x.id)}" ${x.id === m.activityId ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></div>
      <div class="field"><label for="m-date">Date<span class="req">*</span></label><input class="input" id="m-date" name="date" type="date" required data-weekhint value="${esc(m.date)}" data-change="warn7"></div>
      <div class="field"><label for="m-venue">Venue</label>${venueInput({ id: 'm-venue', name: 'venue', value: m.venue, maxlength: 200, placeholder: 'Room, or a Meet/Zoom link' })}</div>
      <div class="field"><label for="m-time">Start<span class="req">*</span></label><input class="input" id="m-time" name="time" type="time" required value="${esc(m.time)}"></div>
      <div class="field"><label for="m-end">End</label><input class="input" id="m-end" name="endTime" type="time" value="${esc(m.endTime)}"></div>
      <div class="notice full" data-warn7 ${!m.date || m.date >= addDays(todayStr(), 7) ? 'hidden' : ''}>${ic('alert', 17)}<div>Less than 7 days away. The notice should go out at least 7 days before the meeting (Art. 7.1.2, 7.3.2), so this will be short notice.</div></div>
      ${hookHtml(HOOKS.meetingFormExtras, existing || null, a)}
      <div class="field full"><label for="m-agenda">Agenda</label><textarea class="input" id="m-agenda" name="agenda" maxlength="3000" rows="4" placeholder="One item per line. Leave empty to use the standard agenda for this meeting type.">${esc(arr(m.agenda).join('\n'))}</textarea></div>
      <div class="field full"><span class="label">Who writes the notice</span>${writerChecks('noticeWriters', arr(m.noticeWriters))}</div>
      <div class="field full"><span class="label">Who takes the minutes</span>${writerChecks('minuteWriters', arr(m.minuteWriters))}<span class="help">Everyone ticked can type the minutes at the same time during the meeting.</span></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${existing ? 'Save' : 'Call meeting'}</button></div></form>`, { wide: true });
}
function openWritersForm(m) {
  openModal(`${modalHead('Who writes')}
    <form data-form="meeting-writers" data-id="${esc(m.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><span class="label">Notice of meeting</span>${writerChecks('noticeWriters', arr(m.noticeWriters))}</div>
      <div class="field full"><span class="label">Minutes</span>${writerChecks('minuteWriters', arr(m.minuteWriters))}</div>
      <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`, { wide: true });
}

/* ---------------- actions ---------------- */
Object.assign(ACTS, {
  'new-meeting': (d) => { if (!canCallMeeting(d.activity ? actById(d.activity) : null)) return toast('Only the President, VP or an event director can call a meeting.', true); openMeetingForm(null, { activityId: d.activity || '' }); },
  async 'open-meeting'(d) { if (!(await leaveDocOk())) return; openMeeting(d.id); },
  'meeting-edit': (d) => { const m = meetingById(d.id); if (m) openMeetingForm(m); },
  'meeting-writers': (d) => { const m = meetingById(d.id); if (m) openWritersForm(m); },
  async 'meeting-held'(d) {
    const m = meetingById(d.id); if (!m) return;
    if (!mtStarted(m)) return toast(`It hasn’t started yet (${fmtDate(m.date)}${m.time ? ', ' + fmtTime(m.time) : ''}). Mark it held once it has.`, true);
    try { await Backend.updateDoc('meetings', m.id, { status: 'held', ...actorStamp() }); toast('Marked as held. Finish and submit the minutes.'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'meeting-cancel'(d) {
    const m = meetingById(d.id); if (!m) return;
    if (!(await confirmDialog({ title: 'Cancel this meeting?', body: `<b>${esc(m.title)}</b> on ${esc(fmtDate(m.date, { long: true }))}. Everyone on the committee is told. If a notice was issued, let the attendees know too.`, confirm: 'Cancel meeting', danger: true }))) return;
    try { await Backend.batch([{ op: 'update', col: 'meetings', id: m.id, data: { status: 'cancelled', ...actorStamp() } }, ...noteOps([...S.data.members.map(x => x.id), 'admins'], `Meeting cancelled: ${m.title}`, `${fmtDate(m.date, { long: true })}. Cancelled by ${S.me.name}.`, { view: 'meeting', id: m.id })]); toast('Meeting cancelled'); }
    catch (e) { toast(friendlyError(e), true); }
  },
  async 'meeting-delete'(d) {
    const m = meetingById(d.id); if (!m) return;
    if (!(await confirmDialog({ title: 'Delete this meeting?', body: `<b>${esc(m.title)}</b> is removed for everyone.`, confirm: 'Delete', danger: true }))) return;
    try {
      // its checklist ticks and AGM record go too (sub-documents aren't deleted with the meeting)
      const ops = [];
      try { (await Backend.query(`meetings/${m.id}/checks`, null)).forEach(c => ops.push({ op: 'delete', col: `meetings/${m.id}/checks`, id: c.id })); } catch (_) {}
      if (isAdmin()) ops.push({ op: 'delete', col: `meetings/${m.id}/agm`, id: 'record' });
      if (ops.length) { try { await Backend.batch(ops); } catch (_) { /* leftovers are harmless; the meeting still goes */ } }
      await Backend.deleteDoc('meetings', m.id); S.view = 'meetings'; S.meetingId = null; toast('Meeting deleted'); render();
    } catch (e) { toast(friendlyError(e), true); }
  },
});
Object.assign(CHANGES, {
  'meeting-act': (el) => {
    const a = actById(el.value); const form = el.closest('form'); if (!form) return;
    const w = defaultWriters(a);
    form.querySelectorAll('input[name=noticeWriters]').forEach(c => { c.checked = w.notice.includes(c.value); });
    form.querySelectorAll('input[name=minuteWriters]').forEach(c => { c.checked = w.minutes.includes(c.value); });
    const t = form.querySelector('#m-title'); if (t && a && !t.value.trim()) t.value = `${a.title} meeting`;
  },
});
Object.assign(FORMS, {
  async meeting(form, fd, btn) {
    const f = { title: val(fd, 'title'), meetingType: MEETING_TYPES[val(fd, 'meetingType')] ? val(fd, 'meetingType') : 'regular', date: val(fd, 'date'), time: val(fd, 'time'), endTime: val(fd, 'endTime'), venue: val(fd, 'venue'),
      agenda: val(fd, 'agenda').split(/\n+/).map(l => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').trim()).filter(Boolean).slice(0, 25),
      activityId: val(fd, 'activityId'), noticeWriters: fd.getAll('noticeWriters').map(String), minuteWriters: fd.getAll('minuteWriters').map(String) };
    if (!f.title) return formErr(form, 'Give the meeting a title.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return formErr(form, 'Pick a date.');
    if (!f.time) return formErr(form, 'Pick a start time.');
    if (f.endTime && f.endTime <= f.time) return formErr(form, 'The end time must be after the start.');
    if (!f.noticeWriters.length) return formErr(form, 'Choose who writes the notice.');
    if (!f.minuteWriters.length) return formErr(form, 'Choose who takes the minutes.');
    const a = f.activityId ? actById(f.activityId) : null;
    if (!canCallMeeting(a)) return formErr(form, 'Only the President, VP or this event’s director can call this meeting.');
    const id = form.dataset.id;
    if (!formWarnOk(form, 'meeting', { date: f.date, time: f.time, endTime: f.endTime, meetingType: f.meetingType, activity: a, meeting: id ? meetingById(id) : null, writers: [...new Set([...f.noticeWriters, ...f.minuteWriters])] })) return;
    await withBusy(btn, async () => {
      try {
        const conv = !id && val(fd, 'convert') ? meetingById(val(fd, 'convert')) : null;
        if (conv && conv.legacy && isAdmin()) {
          // past record → planned meeting: the same document, without the past-record fields (Advisors only)
          await Backend.setDoc('meetings', conv.id, { ...f, status: 'planned', initiatedBy: conv.initiatedBy, createdAt: conv.createdAt, ...actorStamp() });
          closeModal(); toast('It’s now a planned meeting'); openMeeting(conv.id); return;
        }
        if (id) {
          const m = meetingById(id); if (!m) return formErr(form, 'This meeting no longer exists.');
          await Backend.updateDoc('meetings', id, { ...f, ...actorStamp() });
          closeModal(); toast('Meeting saved');
        } else {
          const newId = Backend.newId('meetings'); const t = now();
          const cont = val(fd, 'continues') && meetingById(val(fd, 'continues')) ? val(fd, 'continues') : '';
          if (cont) f.continues = cont;
          const writers = [...new Set([...f.noticeWriters, ...f.minuteWriters])];
          await Backend.batch([{ op: 'set', col: 'meetings', id: newId, data: { ...f, status: 'planned', initiatedBy: { uid: S.me.uid, name: S.me.name, role: actorRole() === 'Admin' ? 'Advisor' : (a && isActDirector(a) && !PLANNER_ROLES.includes(myRole()) ? 'Event Director' : actorRole()) }, createdAt: t, ...actorStamp() } },
            ...noteOps(writers, `Meeting to write up: ${f.title}`, `${fmtDate(f.date, { long: true })}. ${f.noticeWriters.includes(S.me.uid) ? '' : 'You’re down for the notice and/or the minutes.'}`.trim(), { view: 'meeting', id: newId }),
            ...noteOps('admins', `Meeting called: ${f.title}`, `${fmtDate(f.date, { long: true })}, ${timeRange(f.time, f.endTime)}${f.venue ? ' · ' + f.venue : ''}. Called by ${S.me.name}.`, { view: 'meeting', id: newId })]);
          closeModal(); toast('Meeting called. The writers have been told.'); openMeeting(newId);
        }
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'meeting-writers'(form, fd, btn) {
    const m = meetingById(form.dataset.id); if (!m) return formErr(form, 'This meeting no longer exists.');
    const noticeWriters = fd.getAll('noticeWriters').map(String), minuteWriters = fd.getAll('minuteWriters').map(String);
    if (!noticeWriters.length || !minuteWriters.length) return formErr(form, 'Choose at least one person for each.');
    const added = [...new Set([...noticeWriters, ...minuteWriters])].filter(u => !arr(m.noticeWriters).includes(u) && !arr(m.minuteWriters).includes(u));
    await withBusy(btn, async () => {
      try { await Backend.batch([{ op: 'update', col: 'meetings', id: m.id, data: { noticeWriters, minuteWriters, ...actorStamp() } }, ...noteOps(added, `You’re writing for: ${m.title}`, fmtDate(m.date, { long: true }), { view: 'meeting', id: m.id })]); closeModal(); toast('Saved'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});

/* ---------------- demo data ---------------- */
function seedMeetings(ctx) {
  const { t, D, T, put } = ctx;
  const P = Object.fromEntries(DEMO_PEOPLE.map(p => [p.uid, p]));
  const adv = DEMO_ADMINS[0];
  const by = (uid) => ({ uid, name: P[uid].name, role: P[uid].role });
  const st = (at, uid) => ({ createdAt: at, updatedAt: at, lastEditedBy: uid, lastEditedByName: P[uid].name });
  const mt = (o) => ({ meetingType: 'regular', time: '20:00', endTime: '21:00', venue: 'Meeting Room 2', agenda: [], activityId: '', noticeWriters: ['demo-sec'], minuteWriters: ['demo-sec'], status: 'planned', ...o });
  put('meetings', 'mt-1', mt({ title: 'Executive Committee Meeting 1/2026', date: addDays(T, -45), status: 'held', initiatedBy: by('demo-pres'), ...st(t - 55 * D, 'demo-pres') }));
  put('meetings', 'mt-2', mt({ title: 'Executive Committee Meeting 2/2026', date: addDays(T, -31), status: 'held', initiatedBy: by('demo-pres'), ...st(t - 40 * D, 'demo-pres') }));
  put('meetings', 'mt-3', mt({ title: 'Executive Committee Meeting 3/2026', date: addDays(T, -10), status: 'held', initiatedBy: by('demo-pres'), ...st(t - 20 * D, 'demo-pres') }));
  put('meetings', 'mt-4', mt({ title: 'Executive Committee Meeting 4/2026', date: addDays(T, 9), venue: 'Google Meet', agenda: ['Matter arising from previous meeting (Action items)', 'Open Mic Night progress', 'Year plan for next term', 'Any others'], initiatedBy: by('demo-pres'), ...st(t - 3 * D, 'demo-pres') }));
  put('meetings', 'mt-om', mt({ title: 'Open Mic Night crew meeting', date: addDays(T, 5), time: '13:00', endTime: '13:45', venue: 'Music Room, Block B', agenda: ['Line-up and running order', 'Sound and stage', 'Registration desk', 'Any others'], activityId: 'act-openmic', noticeWriters: ['demo-mm'], minuteWriters: ['demo-sec', 'demo-mm'], initiatedBy: { uid: 'demo-mm', name: P['demo-mm'].name, role: 'Event Director' }, ...st(t - 2 * D, 'demo-mm') }));
  const roster = (statuses = {}) => DEMO_PEOPLE.map(p => ({ uid: p.uid, name: p.name, position: p.role, status: statuses[p.uid] || 'present' }));
  const r = (agenda, details, actionBy = '') => ({ agenda, details, actionBy });
  const minutes = (id, n, mid, daysAgo, att, rows, status = 'approved') => put('documents', id, { type: 'minutes', title: `Minutes: Executive Committee Meeting ${n}/2026`, linkId: mid, status, createdBy: 'demo-sec', createdByName: P['demo-sec'].name, ...st(t - (daysAgo - 3) * D, 'demo-sec'),
    body: { meetingType: 'regular', meetingName: `Executive Committee Meeting ${n}/2026`, date: addDays(T, -daysAgo), time: '20:00', endTime: '21:00', venue: 'Meeting Room 2', attendance: roster(att), extras: n === 1 ? [{ name: adv.name, position: 'Advisor' }] : [], rows, adjournedAt: '21:05', nextMeeting: '', activeMembers: '', membersPresent: '' },
    finance: {}, media: {}, preparedBy: 'demo-sec', preparedByName: P['demo-sec'].name, preparedByRole: 'Secretary', preparedAt: t - (daysAgo - 1) * D,
    ...(status === 'approved' ? { checkedBy: 'demo-pres', checkedByName: P['demo-pres'].name, checkedByRole: 'President', checkedAt: t - (daysAgo - 2) * D, approvedBy: adv.uid, approvedByName: adv.name, approvedAt: t - (daysAgo - 3) * D, approveNote: '' } : {}) });
  minutes('doc-m1', 1, 'mt-1', 45, { 'demo-pr': 'absent' }, [r('President’s address', 'Welcomed everyone to the new term.'), r('Approval of previous meeting minutes', 'Minutes of the first meeting after AGM approved.'), r('Matters arising from previous meeting minutes', 'Nil.'), r('Secretary report', 'Club email and Drive handed over.'), r('Treasurer report', 'Opening balance confirmed.'), r('Progress report', 'Welcome Tea planning started.', P['demo-pres'].name), r('Any others', 'Nil.')]);
  minutes('doc-m2', 2, 'mt-2', 31, { 'demo-pr': 'absent', 'demo-pub': 'apology' }, [r('President’s address', 'Thanked the team for the recruitment drive.'), r('Approval of previous meeting minutes', 'Approved.'), r('Matters arising from previous meeting minutes', 'Welcome Tea venue confirmed.'), r('Secretary report', 'Membership list sent to Student Affairs.'), r('Treasurer report', 'Registration fees collected.'), r('Progress report', 'Concert format agreed.'), r('Any others', 'Nil.')]);
  minutes('doc-m3', 3, 'mt-3', 10, { 'demo-pr': 'absent' }, [r('President’s address', 'Concert went well.'), r('Approval of previous meeting minutes', 'Approved.'), r('Matters arising from previous meeting minutes', 'Nil.'), r('Secretary report', 'Concert report to be prepared.', P['demo-sec'].name), r('Treasurer report', 'Concert takings counted.', P['demo-tre'].name), r('Progress report', 'Open Mic Night planning under way.', P['demo-mm'].name), r('Any others', 'Nil.')], 'submitted');
  put('documents', 'doc-n4', { type: 'notice', title: 'Notice: Executive Committee Meeting 4/2026', linkId: 'mt-4', status: 'draft', createdBy: 'demo-sec', createdByName: P['demo-sec'].name, ...st(t - 1 * D, 'demo-sec'),
    body: { meetingType: 'regular', meetingName: 'Executive Committee Meeting 4/2026', recipient: 'All Executive Committee Members', date: addDays(T, 9), time: '20:00', endTime: '21:00', venue: 'Google Meet', agenda: ['Matter arising from previous meeting (Action items)', 'Open Mic Night progress', 'Year plan for next term', 'Any others'] }, finance: {}, media: {} });
}
