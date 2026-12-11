/* =====================================================================
   PAST RECORDS (soft landing) — what happened before the Hub.
   The Advisor adds past activities, past meetings (incl. AGM) and past evaluations
   (8d-evaluations.js); the Secretary may add past meetings too. Opening balances are a
   journal entry in Club accounts; earlier years' entries come in from a CSV file here.
   Past activities and meetings are ordinary documents marked legacy: true with links to
   the files kept elsewhere (Google Drive), so lists, the calendar and the counts include them.
     activities/{id}  … same shape as any activity + legacy: true, links {proposal, report, photos}
     meetings/{id}    … same shape as any meeting + legacy: true, links {notice, minutes}, status 'held'
   Both take the same details as one made in the Hub (a past activity's objectives, audience and budget;
   a past meeting's agenda), so the report, minutes and AGM record written later follow them the same way.
   ===================================================================== */
const REC_ACT_LINKS = [['proposal', 'Proposal'], ['report', 'Report'], ['photos', 'Photos & videos']];
const REC_MT_LINKS = [['notice', 'Notice of meeting', 'mail'], ['minutes', 'Minutes', 'file']];
const recIsLegacy = (x) => !!(x && x.legacy === true);
const recYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(str(v));
const recCanMeetings = () => !!S.me && (isAdmin() || myRole() === 'Secretary');
const recLinkOk = (u) => u === '' || (str(u).length <= 500 && isHttps(u));
const recChip = () => '<span class="chip plain rec-chip">Past record</span>';
function recLinkChips(links, defs) {
  const l = links || {};
  const out = defs.map(([k, label]) => isHttps(l[k]) && str(l[k]).length <= 500 ? extLink(l[k], esc(label), { cls: 'link-chip', icon: 'external' }) : '').filter(Boolean);
  return out.length ? `<div class="link-chips">${out.join('')}</div>` : '<p class="small muted" style="margin:0">No links recorded.</p>';
}

/* ---------------- CSV helpers (also used by m-export.js) ---------------- */
// A cell that starts with = + - @ could run as a formula in a spreadsheet: prefix it with '.
function recCsvCell(v) {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) || s !== s.trim() ? '"' + s.replace(/"/g, '""') + '"' : s;
}
// UTF-8 byte order mark + CRLF so Excel opens it with the right characters.
const recCsv = (rows) => '﻿' + rows.map(r => r.map(recCsvCell).join(',')).join('\r\n') + '\r\n';
function recDownloadText(filename, text, mime) {
  const blob = new Blob([text], { type: mime || 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.hidden = true;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// parseDelimited (8c-sheet.js) reads up to 200 rows, so a longer file is read in blocks of lines,
// cut only where no quoted cell is open, each block with the header row in front.
function recCsvRows(text) {
  const t = str(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const lines = t.split('\n');
  const head = lines.find(l => l.trim()) || '';
  const blocks = []; let cur = [], quotes = 0;
  lines.forEach(l => {
    cur.push(l); quotes += (l.match(/"/g) || []).length;
    if (cur.filter(x => x.trim()).length >= 150 && quotes % 2 === 0) { blocks.push(cur); cur = []; quotes = 0; }
  });
  if (cur.some(x => x.trim())) blocks.push(cur);
  const rows = [];
  blocks.forEach((b, i) => {
    const r = parseDelimited((i ? head + '\n' : '') + b.join('\n'));
    rows.push(...(i ? r.slice(1) : r));
  });
  return rows;
}

/* =====================================================================
   PAGE: Past records (Advisors; the Secretary sees past meetings)
   ===================================================================== */
function renderRecords() {
  if (!S.me || isCrew()) return '';
  const adv = isAdmin(), sec = myRole() === 'Secretary';
  if (!adv && !sec) return pageHead('Past records', '') + `<div class="card">${emptyState('lock', 'For the Advisors and the Secretary', 'Past records show in Activities, Meetings and the Calendar with a Past record chip.')}</div>`;
  const acts = S.data.activities.filter(recIsLegacy).sort((a, b) => str(b.date).localeCompare(str(a.date)));
  const mts = S.data.meetings.filter(recIsLegacy).sort((a, b) => byDateTime(b, a));
  const intro = `<div class="notice info" style="margin-bottom:16px">${ic('info', 17)}<div>Add what happened before the club used the Hub (it starts with the 2026-2027 term), so the club’s history is in one place. Past records show in Activities, Meetings and the Calendar with a <b>Past record</b> chip. Their files stay where they are (for example Google Drive): paste the links.</div></div>`;
  const mtCard = `<div class="card"><div class="card-head"><div><h3>Past meetings</h3><div class="sub">Committee meetings, AGM and EGM held before the Hub · ${mts.length}</div></div><button class="btn btn-primary btn-sm" data-act="rec-mt-new">${ic('plus', 14)} Add a past meeting</button></div>
    <div class="list">${mts.length ? mts.map(meetingRow).join('') : emptyState('chat', 'No past meetings yet', 'Add each meeting with links to its notice and minutes. For an AGM you can then record the registration, motions and election.')}</div></div>`;
  if (!adv) return pageHead('Past records', 'Meetings held before the Hub, with links to their notices and minutes.') + intro + mtCard;
  const actCard = `<div class="card"><div class="card-head"><div><h3>Past activities</h3><div class="sub">Events held before the Hub · ${acts.length}</div></div><button class="btn btn-primary btn-sm" data-act="rec-act-new">${ic('plus', 14)} Add a past activity</button></div>
    <div class="list">${acts.length ? acts.map(actRow).join('') : emptyState('flag', 'No past activities yet', 'Add each event with links to its proposal, report and photos.')}</div></div>`;
  const cur = str((S.data.settings || {}).termLabel);
  const past = {};
  S.data.evaluations.filter(e => str(e.term) && e.term !== cur).forEach(e => { past[e.term] = (past[e.term] || 0) + 1; });
  const evCard = `<div class="card"><div class="card-head"><div><h3>Past evaluations</h3><div class="sub">Earlier terms, in Evaluations</div></div></div>
    <div class="card-body"><p class="small" style="margin:0 0 10px;color:var(--ink-2)">Pick an earlier term in Evaluations to rate people on the committee now for that term, or keep a name-only record for someone who has left. Name-only records stay with the Advisors and are never published.</p>
      ${Object.keys(past).length ? `<dl class="kv" style="margin:0 0 12px">${Object.keys(past).sort().reverse().map(t => `<dt>${esc(t)}</dt><dd style="word-break:normal">${past[t]} evaluation${past[t] === 1 ? '' : 's'}</dd>`).join('')}</dl>` : ''}
      <div class="row row-wrap"><button class="btn btn-ghost btn-sm" data-act="ev-add-term">${ic('plus', 14)} Earlier term</button><button class="btn btn-subtle btn-sm" data-act="nav" data-view="evaluations">${ic('star', 14)} Evaluations</button></div></div></div>`;
  const acCard = `<div class="card"><div class="card-head"><div><h3>Opening balances and past accounts</h3><div class="sub">In Club accounts</div></div></div>
    <div class="card-body"><p class="small" style="margin:0 0 10px;color:var(--ink-2)">Opening balances are one journal entry in <button class="link-btn" data-act="nav" data-view="accounts">Club accounts</button>: press New entry, date it at the start of the financial year, debit each cash and bank balance and credit the Accumulated fund. For the full record of earlier years, import the past journal entries from a CSV file.</p>
      <div class="row row-wrap"><button class="btn btn-ghost btn-sm" data-act="rec-import">${ic('upload', 14)} Import past entries (CSV)</button><button class="btn btn-subtle btn-sm" data-act="nav" data-view="accounts">${ic('book', 14)} Club accounts</button></div></div></div>`;
  const whereCard = `<div class="card"><div class="card-head"><div><h3>Where records are kept</h3></div></div>
    <div class="card-body small" style="color:var(--ink-2);line-height:1.6">Everything in the Hub is stored in the club’s Firestore database (Google Firebase). Documents written in the Hub are kept as data; each one’s PDF is made from its <b>Preview & PDF</b> button. Photos and videos are in the club Google Drive. Download a backup each term in <button class="link-btn" data-act="nav" data-view="settings">Club settings</button>.</div></div>`;
  return pageHead('Past records', 'Bring in what happened before the Hub: past activities, meetings (including the AGM), evaluations and accounts.') + intro +
    `<div class="grid g-main" style="align-items:start"><div class="stack">${actCard}${mtCard}</div><div class="stack">${evCard}${acCard}${whereCard}</div></div>`;
}
HOOKS.views.records = { title: 'Past records', render: renderRecords, crew: false };
HOOKS.nav.push({ v: 'records', icon: 'archive', who: 'admin', after: 'evaluations' });
HOOKS.nav.push({ v: 'records', icon: 'archive', who: 'member', after: 'meetings', show: () => myRole() === 'Secretary' });

/* ---------------- forms ---------------- */
function recActForm(a) {
  const x = a || {};
  const d = x.director || null;
  const dm = d && d.uid ? memberByUid(d.uid) : null;
  const sel = d ? (dm ? dm.id : '__name') : '';
  const links = x.links || {};
  openModal(`${modalHead(a ? 'Edit past activity' : 'Add a past activity')}
    <form data-form="rec-act" data-id="${a ? esc(a.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      ${a ? '' : `<div class="notice info full">${ic('info', 17)}<div>For an activity held before the Hub. It shows in Activities, the Calendar and the counts with a <b>Past record</b> chip.</div></div>`}
      <div class="field full"><label for="ra-title">Activity name<span class="req">*</span></label><input class="input" id="ra-title" name="title" maxlength="120" value="${esc(x.title || '')}" placeholder="e.g. Year-end Jam Session 2025"></div>
      <div class="field full"><label for="ra-sum">What happened</label><textarea class="input" id="ra-sum" name="summary" rows="3" maxlength="2000" placeholder="A line or two for the record">${esc(x.summary || '')}</textarea><span class="help">Like <i>What is it?</i> on a new activity. The activity report starts its overview from this.</span></div>
      <div class="field full"><label for="ra-obj">Objectives</label><textarea class="input" id="ra-obj" name="objectives" rows="2" maxlength="1000" placeholder="What the activity was meant to achieve (from its proposal)">${esc(x.objectives || '')}</textarea><span class="help">The activity report starts its objective from this, as for an activity planned in the Hub.</span></div>
      <div class="field"><label for="ra-aud">For</label><input class="input" id="ra-aud" name="audience" maxlength="120" value="${esc(x.audience || '')}" placeholder="e.g. All students"></div>
      <div class="field"><label for="ra-bud">Budget (RM)</label><input class="input" id="ra-bud" name="estBudget" type="number" min="0" max="10000000" step="1" value="${esc(str(x.estBudget ?? ''))}" placeholder="From the proposal"></div>
      <div class="field"><label for="ra-date">Date<span class="req">*</span></label><input class="input" id="ra-date" name="date" type="date" max="${todayStr()}" value="${esc(x.date || '')}"></div>
      <div class="field"><label for="ra-end">Last day (if more than one day)</label><input class="input" id="ra-end" name="endDate" type="date" max="${todayStr()}" value="${esc(x.endDate || '')}"></div>
      <div class="field"><label for="ra-st">Start time</label><input class="input" id="ra-st" name="startTime" type="time" value="${esc(x.startTime || '')}"></div>
      <div class="field"><label for="ra-et">End time</label><input class="input" id="ra-et" name="endTime" type="time" value="${esc(x.endTime || '')}"></div>
      <div class="field full"><label for="ra-venue">Venue</label><input class="input" id="ra-venue" name="venue" maxlength="120" value="${esc(x.venue || '')}"></div>
      <div class="field full"><label for="ra-dir">Event director</label><select class="input" id="ra-dir" name="director" data-change="rec-dir">
        <option value="">Not recorded</option>
        ${committeeSorted().length ? `<optgroup label="On the committee now">${committeeSorted().map(m => `<option value="${esc(m.id)}" ${sel === m.id ? 'selected' : ''}>${esc(m.name)} · ${esc(m.role)}</option>`).join('')}</optgroup>` : ''}
        <option value="__name" ${sel === '__name' ? 'selected' : ''}>Someone no longer on the committee…</option></select></div>
      <div class="field full ${sel === '__name' ? '' : 'rec-hide'}" data-rec-dirname><label for="ra-dname">Director’s name</label><input class="input" id="ra-dname" name="directorName" maxlength="120" value="${esc(sel === '__name' ? d.name : '')}"><span class="help">Name only, no contact details.</span></div>
      <div class="field full"><span class="label">Status</span>
        <label class="check"><input type="radio" name="stage" value="closed" ${x.stage !== 'held' ? 'checked' : ''}> <span><b>Closed</b>: finished, nothing more to do</span></label>
        <label class="check"><input type="radio" name="stage" value="held" ${x.stage === 'held' ? 'checked' : ''}> <span><b>After the event</b>: the report, accounts or photos are still to be done in the Hub</span></label></div>
      ${REC_ACT_LINKS.map(([k, l]) => `<div class="field full"><label for="ra-l-${k}">${l} link</label><input class="input" id="ra-l-${k}" name="link_${k}" type="url" maxlength="500" value="${esc(str(links[k]))}" placeholder="https://drive.google.com/…"></div>`).join('')}
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${a ? 'Save' : 'Add past activity'}</button></div></form>`, { wide: true });
}
// Has this date (and time, when given) already gone by? Past records are only for what has happened.
const recNowHM = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
function recNotYet(date, start, end) {
  const T = todayStr();
  if (date > T) return true;
  if (date < T) return false;
  const t = end || start;
  return !!t && t > recNowHM();
}
const recNotYetMsg = (what) => `That ${what} hasn’t happened yet. Past records are for what has already happened: ${what === 'meeting' ? 'call it as a meeting instead (Meetings → Call a meeting), and mark it as held afterwards' : 'propose it as an activity instead'}.`;
function recMtForm(m) {
  const x = m || { meetingType: 'regular' };
  const links = x.links || {};
  openModal(`${modalHead(m ? 'Edit past meeting' : 'Add a past meeting')}
    <form data-form="rec-mt" data-id="${m ? esc(m.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      ${m ? '' : `<div class="notice info full">${ic('info', 17)}<div>For a meeting held before the Hub. It shows in Meetings and the Calendar as held, with links to its notice and minutes. For an AGM or EGM you can then record the results on its page.</div></div>`}
      <div class="field full"><label for="rm-title">Title<span class="req">*</span></label><input class="input" id="rm-title" name="title" maxlength="120" value="${esc(x.title || '')}" placeholder="e.g. Annual General Meeting 2025"></div>
      <div class="field"><label for="rm-type">Meeting type</label><select class="input" id="rm-type" name="meetingType">${Object.entries(MEETING_TYPES).map(([k, t]) => `<option value="${k}" ${k === x.meetingType ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></div>
      <div class="field"><label for="rm-date">Date<span class="req">*</span></label><input class="input" id="rm-date" name="date" type="date" max="${todayStr()}" value="${esc(x.date || '')}"></div>
      <div class="field"><label for="rm-time">Start</label><input class="input" id="rm-time" name="time" type="time" value="${esc(x.time || '')}"></div>
      <div class="field"><label for="rm-end">End</label><input class="input" id="rm-end" name="endTime" type="time" value="${esc(x.endTime || '')}"></div>
      <div class="field full"><label for="rm-venue">Venue</label><input class="input" id="rm-venue" name="venue" maxlength="200" value="${esc(x.venue || '')}"></div>
      <div class="field full"><label for="rm-agenda">Agenda</label><textarea class="input" id="rm-agenda" name="agenda" maxlength="3000" rows="5" placeholder="As in the notice, one item per line&#10;1. Constitution update&#10;2. Election of the committee">${esc(arr(x.agenda).join('\n'))}</textarea><span class="help">As for a meeting called in the Hub: its page lists it, minutes written in the Hub follow it, and an AGM or EGM record is kept item by item.</span></div>
      ${REC_MT_LINKS.map(([k, l]) => `<div class="field full"><label for="rm-l-${k}">${l} link (PDF or Doc)</label><input class="input" id="rm-l-${k}" name="link_${k}" type="url" maxlength="500" value="${esc(str(links[k]))}" placeholder="https://drive.google.com/…"></div>`).join('')}
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${m ? 'Save' : 'Add past meeting'}</button></div></form>`, { wide: true });
}
// The agenda as typed or pasted: one item per line, numbering and bullets taken off (as the meeting form does).
const REC_AGENDA_MAX = 25;
const recAgendaFrom = (t) => str(t).split(/\n+/).map(l => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, '').replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean).slice(0, REC_AGENDA_MAX);
function recLinksFrom(form, fd, defs) {
  const links = {};
  for (const [k, label] of defs) {
    const u = val(fd, 'link_' + k);
    if (!recLinkOk(u)) { formErr(form, `The ${label.toLowerCase()} link must start with https:// (500 characters at most).`); return null; }
    links[k] = u;
  }
  return links;
}

Object.assign(CHANGES, {
  'rec-dir': (el) => { const f = el.closest('form'); const box = f && f.querySelector('[data-rec-dirname]'); if (box) box.classList.toggle('rec-hide', el.value !== '__name'); },
});
Object.assign(FORMS, {
  async 'rec-act'(form, fd, btn) {
    if (!isAdmin()) return formErr(form, 'Only an Advisor can add past activities.');
    const id = form.dataset.id, old = id ? actById(id) : null;
    if (id && (!old || !recIsLegacy(old))) return formErr(form, 'This past activity no longer exists.');
    const f = { title: val(fd, 'title').replace(/\s+/g, ' ').slice(0, 120), summary: val(fd, 'summary').slice(0, 2000), objectives: val(fd, 'objectives').slice(0, 1000), audience: val(fd, 'audience').replace(/\s+/g, ' ').slice(0, 120), date: val(fd, 'date'), endDate: val(fd, 'endDate'), startTime: val(fd, 'startTime'), endTime: val(fd, 'endTime'), venue: val(fd, 'venue').replace(/\s+/g, ' ').slice(0, 120) };
    if (!f.title) return formErr(form, 'Give the activity a name.');
    const budRaw = val(fd, 'estBudget');
    f.estBudget = budRaw === '' ? '' : Number(budRaw);
    if (f.estBudget !== '' && (!Number.isFinite(f.estBudget) || f.estBudget < 0 || f.estBudget > 10000000)) return formErr(form, 'The budget is an amount in RM from 0, or leave it empty.');
    if (f.estBudget !== '') f.estBudget = Math.round(f.estBudget * 100) / 100;
    if (!recYmd(f.date)) return formErr(form, 'Pick the date.');
    if (f.date > todayStr()) return formErr(form, 'A past activity can’t be dated after today.');
    if (!val(fd, 'endDate') && recNotYet(f.date, f.startTime, f.endTime)) return formErr(form, recNotYetMsg('activity'));
    if (f.endDate && !recYmd(f.endDate)) return formErr(form, 'Check the last day.');
    if (f.endDate && f.endDate < f.date) return formErr(form, 'The last day can’t be before the first.');
    if (f.endDate === f.date) f.endDate = '';
    if (f.startTime && f.endTime && !f.endDate && f.endTime <= f.startTime) return formErr(form, 'End time must be after the start time.');
    const dv = val(fd, 'director');
    let director = null;
    if (dv === '__name') {
      const n = val(fd, 'directorName').replace(/\s+/g, ' ').slice(0, 120);
      if (!n) return formErr(form, 'Type the director’s name, or choose Not recorded.');
      director = { uid: '', name: n, role: '' };
    } else if (dv) {
      const m = memberByUid(dv); if (!m) return formErr(form, 'That person is no longer on the committee list.');
      director = { uid: m.id, name: m.name, role: m.role };
    }
    const links = recLinksFrom(form, fd, REC_ACT_LINKS); if (!links) return;
    const stage = val(fd, 'stage') === 'held' ? 'held' : 'closed';
    const core = { ...f, proposedDate: f.date, proposedVenue: f.venue, director, stage, links };
    await withBusy(btn, async () => {
      try {
        if (old) { await actUpdate(old, core); closeModal(); toast('Past activity saved'); return; }
        const t = now();
        await Backend.setDoc('activities', Backend.newId('activities'), { ...core,
          proposer: { uid: S.me.uid, name: S.me.name, role: 'Advisor' }, review: null, decision: null,
          directorSetBy: null, directorSetAt: null, directorNote: '', directorApproval: null,
          crew: [], crewEmails: [], plan: { status: 'draft', brief: [], detailed: [] }, publicity: {}, feedback: {}, media: {}, posting: null,
          legacy: true, createdAt: t, ...actStampData() });
        closeModal(); toast('Past activity added');
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'rec-mt'(form, fd, btn) {
    if (!recCanMeetings()) return formErr(form, 'Only an Advisor or the Secretary can add past meetings.');
    const id = form.dataset.id, old = id ? meetingById(id) : null;
    if (id && (!old || !recIsLegacy(old))) return formErr(form, 'This past meeting no longer exists.');
    const f = { title: val(fd, 'title').replace(/\s+/g, ' ').slice(0, 120), meetingType: MEETING_TYPES[val(fd, 'meetingType')] ? val(fd, 'meetingType') : 'regular', date: val(fd, 'date'), time: val(fd, 'time'), endTime: val(fd, 'endTime'), venue: val(fd, 'venue').replace(/\s+/g, ' ').slice(0, 200),
      agenda: recAgendaFrom(val(fd, 'agenda')) };
    if (val(fd, 'agenda').split(/\n+/).filter(l => l.trim()).length > REC_AGENDA_MAX) return formErr(form, `Up to ${REC_AGENDA_MAX} agenda items.`);
    if (!f.title) return formErr(form, 'Give the meeting a title.');
    if (!recYmd(f.date)) return formErr(form, 'Pick the date.');
    if (f.date > todayStr()) return formErr(form, 'A past meeting can’t be dated after today.');
    if (f.time && f.endTime && f.endTime <= f.time) return formErr(form, 'The end time must be after the start.');
    if (!f.time && f.endTime) return formErr(form, 'Add the start time too, or leave both empty.');
    if (recNotYet(f.date, f.time, f.endTime)) return formErr(form, recNotYetMsg('meeting'));
    const links = recLinksFrom(form, fd, REC_MT_LINKS); if (!links) return;
    await withBusy(btn, async () => {
      try {
        if (old) { await Backend.updateDoc('meetings', old.id, { ...f, links, ...actorStamp() }); closeModal(); toast('Past meeting saved'); return; }
        const t = now();
        await Backend.setDoc('meetings', Backend.newId('meetings'), { ...f, activityId: '', noticeWriters: [], minuteWriters: [], status: 'held', legacy: true, links,
          initiatedBy: { uid: S.me.uid, name: S.me.name, role: isAdmin() ? 'Advisor' : 'Secretary' }, createdAt: t, ...actorStamp() });
        closeModal(); toast(MEETING_TYPES[f.meetingType].committee ? 'Past meeting added' : 'Past meeting added. Open it to record the results.');
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'rec-act-new': () => { if (!isAdmin()) return toast('Only an Advisor can add past activities.', true); recActForm(null); },
  'rec-act-edit': (d) => { const a = actById(d.id); if (!a || !recIsLegacy(a) || !isAdmin()) return; recActForm(a); },
  'rec-mt-new': () => { if (!recCanMeetings()) return toast('Only an Advisor or the Secretary can add past meetings.', true); recMtForm(null); },
  // A past record that is really still to come: open the meeting form with its details; saving makes it planned.
  'rec-mt-plan': (d) => {
    const m = meetingById(d.id); if (!m || !recIsLegacy(m) || !isAdmin()) return;
    const sec = holderUids(['Secretary']), w = sec.length ? sec : holderUids(PLANNER_ROLES);
    openMeetingForm(null, { title: m.title, meetingType: m.meetingType, date: m.date, time: m.time || '14:00', endTime: m.endTime || '', venue: m.venue, noticeWriters: w, minuteWriters: w, convert: m.id });
  },
  'rec-mt-edit': (d) => { const m = meetingById(d.id); if (!m || !recIsLegacy(m) || !recCanMeetings()) return; recMtForm(m); },
  async 'rec-mt-del'(d) {
    const m = meetingById(d.id); if (!m || !recIsLegacy(m) || !recCanMeetings()) return;
    const agm = typeof agmIs === 'function' && agmIs(m);
    if (!(await confirmDialog({ title: 'Delete this past meeting?', body: `<b>${esc(m.title)}</b> is removed for everyone${agm ? ', with its results record' : ''}. The files behind its links aren’t touched.`, confirm: 'Delete', danger: true }))) return;
    try {
      await Backend.batch([...(agm ? [{ op: 'delete', col: `meetings/${m.id}/agm`, id: 'record' }] : []), { op: 'delete', col: 'meetings', id: m.id }]);
      S.view = 'records'; S.meetingId = null; toast('Past meeting deleted'); render();
    } catch (e) { toast(friendlyError(e), true); }
  },
});

/* =====================================================================
   HOW PAST RECORDS LOOK ELSEWHERE — no hook exists for these, so the module
   wraps a few page functions and leaves everything else to the normal code:
   actRow / meetingRow (chip), renderActivityPage (chip in the header),
   actOverviewTab (a past activity's overview), renderMeetingPage (a past meeting
   shows links instead of the notice/minutes cards), docTodos (no "write the
   notice/minutes" to-dos for a meeting that was held before the Hub).
   ===================================================================== */
const recAddSideChip = (h) => h.replace('<div class="li-side">', '<div class="li-side">' + recChip());
const _recActRow = actRow;
actRow = function (a) { const h = _recActRow.apply(this, arguments); return recIsLegacy(a) ? recAddSideChip(h) : h; };
const _recMeetingRow = meetingRow;
meetingRow = function (m) { const h = _recMeetingRow.apply(this, arguments); return recIsLegacy(m) ? recAddSideChip(h) : h; };
const _recActPage = renderActivityPage;
renderActivityPage = function () {
  const h = _recActPage.apply(this, arguments);
  const a = S.act && actById(S.act.id);
  return a && recIsLegacy(a) && !isCrew() ? h.replace('<span class="kind-tag">Activity</span>', '<span class="kind-tag">Activity</span>' + recChip()) : h;
};
const _recOverview = actOverviewTab;
actOverviewTab = function (a) { return a && recIsLegacy(a) ? recLegacyOverview(a) : _recOverview.apply(this, arguments); };
const _recMeetingPage = renderMeetingPage;
renderMeetingPage = function () {
  const m = meetingById(S.meetingId);
  return m && recIsLegacy(m) ? recLegacyMeetingPage(m) : _recMeetingPage.apply(this, arguments);
};
const _recDocTodos = docTodos;
docTodos = function () {
  const out = _recDocTodos.apply(this, arguments);
  const ids = new Set(S.data.meetings.filter(recIsLegacy).map(m => m.id));
  if (!ids.size) return out;
  return out.filter(t => { const x = /data-act="create-doc"[^>]*data-link="([^"]+)"/.exec(str(t.act)); return !(x && ids.has(x[1])); });
};

function recLegacyOverview(a) {
  const adv = isAdmin(), d = a.director, p = a.proposer || {};
  const out = [`<div class="card"><div class="card-head"><div><h3>Past record</h3><div class="sub">Held before the Hub · added by ${esc(p.name || 'the Advisor')}${a.createdAt ? ' · ' + esc(fmtStamp(a.createdAt)) : ''}</div></div>
      ${adv ? `<button class="btn btn-ghost btn-sm" data-act="rec-act-edit" data-id="${esc(a.id)}">${ic('edit', 14)} Edit</button>` : ''}</div>
    <div class="card-body">
      ${a.summary ? `<div class="prose">${esc(a.summary)}</div>` : ''}
      <dl class="detail-meta" style="margin-top:${a.summary ? 14 : 0}px">
        <dt>${ic('calendar', 15)} When</dt><dd>${esc(actWhen(a))}</dd>
        <dt>${ic('pin', 15)} Venue</dt><dd>${esc(a.venue || '—')}</dd>
        <dt>${ic('user', 15)} Director</dt><dd>${d && d.name ? esc(d.name) + (d.uid && memberByUid(d.uid) ? '' : ' <span class="muted small">(not on the committee now)</span>') : '—'}</dd>
        ${a.objectives ? `<dt>${ic('flag', 15)} Objectives</dt><dd style="white-space:pre-wrap">${esc(a.objectives)}</dd>` : ''}
        <dt>${ic('users', 15)} For</dt><dd>${esc(a.audience || '—')}</dd>
        <dt>${ic('wallet', 15)} Budget</dt><dd>${str(a.estBudget) !== '' && a.estBudget != null ? 'RM ' + money(a.estBudget) : '—'}</dd>
      </dl>
      <div class="label" style="margin-bottom:8px">Files</div>${recLinkChips(a.links, REC_ACT_LINKS)}
    </div></div>`];
  if (a.stage === 'held') out.push(`<div class="notice info">${ic('info', 17)}<div><b>Still open in the Hub</b> for the after-event work: feedback, the activity report, the accounts and photos (After the event tab). The Advisor closes it when that’s done.</div></div>`);
  out.push(actMeetingsCard(a));
  if (adv) out.push(`<div><button class="btn btn-danger btn-sm" data-act="act-delete" data-id="${esc(a.id)}">${ic('trash', 14)} Delete past record</button></div>`);
  return `<div class="stack">${out.join('')}</div>`;
}

function recLegacyMeetingPage(m) {
  const ed = recCanMeetings();
  const by = m.initiatedBy || {};
  const docs = docsFor(m.id);
  const links = m.links || {};
  const rows = REC_MT_LINKS.map(([k, label, icon]) => `<div class="li"><span class="role-ic" style="width:34px;height:34px">${ic(icon, 16)}</span>
      <div class="li-main"><div class="li-title">${esc(label)}</div><div class="li-sub">${isHttps(links[k]) ? 'Kept outside the Hub' : 'No link recorded'}</div></div>
      <div class="li-side">${extLink(links[k], 'Open', { cls: 'btn btn-ghost btn-sm', icon: 'external' })}</div></div>`).join('')
    + docs.map(dd => `<div class="li"><span class="role-ic" style="width:34px;height:34px">${ic((DOC_TYPES[dd.type] || {}).icon || 'file', 16)}</span><div class="li-main"><div class="li-title">${esc(dd.title)}</div><div class="li-sub">In the Hub · ${esc(docStatusLabel(dd))}</div></div><div class="li-side"><button class="btn btn-ghost btn-sm" data-act="open-doc" data-id="${esc(dd.id)}">Open</button></div></div>`).join('');
  const notYet = recNotYet(m.date, m.time, m.endTime);
  const notYetNote = notYet ? `<div class="notice" style="margin-bottom:14px" data-rec-notyet>${ic('alert', 17)}<div><b>This hasn’t happened yet.</b> It was added as a past record (held before the Hub), but it’s on ${esc(fmtDate(m.date, { long: true }))}${m.time ? ' at ' + esc(fmtTime(m.time)) : ''}. ${isAdmin() ? 'Make it a planned meeting so it gets a notice, the checklist and the record on the day.' : 'An Advisor can make it a planned meeting; or delete this past record and ask the President or VP to call the meeting.'}${isAdmin() ? `<div class="row row-wrap" style="margin-top:8px"><button class="btn btn-primary btn-sm" data-act="rec-mt-plan" data-id="${esc(m.id)}">${ic('calendar', 14)} Make it a planned meeting</button></div>` : ''}</div></div>` : '';
  return `
  <div class="doc-top"><button class="link-btn small" data-act="nav" data-view="meetings">${ic('chevL', 14)} Meetings</button></div>${notYetNote}
  <div class="page-head" style="margin-bottom:14px"><div>
    <div class="row row-wrap" style="gap:8px;margin-bottom:6px"><span class="kind-tag">${esc(meetingTypeOf(m.meetingType).label)}</span>${notYet ? '<span class="chip chip-pending">Not held yet</span>' : meetingChip(m)}${recChip()}</div>
    <h1>${esc(m.title)}</h1>
    <p>${esc(fmtDate(m.date, { long: true, year: true }))}${m.time ? ', ' + esc(timeRange(m.time, m.endTime)) : ''}${m.venue ? ' · ' + esc(m.venue) : ''}</p>
  </div>${ed ? `<div class="page-actions"><button class="btn btn-ghost" data-act="rec-mt-edit" data-id="${esc(m.id)}">${ic('edit', 16)} Edit</button></div>` : ''}</div>
  <div class="grid g-main" style="align-items:start">
    <div class="stack">
      <div class="card"><div class="card-head"><div><h3>Notice and minutes</h3><div class="sub">Held before the Hub, so the files are kept elsewhere</div></div></div><div class="list">${rows}</div></div>
      ${hookHtml(HOOKS.meetingCards, m)}
    </div>
    <div class="stack">
      <div class="card" data-rec-agenda><div class="card-head"><div><h3>Agenda</h3><div class="sub">As in the notice</div></div>${ed ? `<button class="btn btn-ghost btn-sm" data-act="rec-mt-edit" data-id="${esc(m.id)}">${ic('edit', 14)} ${arr(m.agenda).length ? 'Change' : 'Add'}</button>` : ''}</div>
        <div class="card-body">${arr(m.agenda).length ? `<ol class="agenda-ro">${arr(m.agenda).map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : `<p class="small muted" style="margin:0">No agenda recorded yet.${ed ? ' Add it from the notice so minutes and the results follow it.' : ''}</p>`}</div></div>
      <div class="card"><div class="card-head"><div><h3>Past record</h3></div></div><div class="card-body">
        <dl class="kv" style="margin:0"><dt>Added by</dt><dd style="word-break:normal">${esc(by.name || '')}${by.role ? ' (' + esc(by.role) + ')' : ''}</dd><dt>On</dt><dd style="word-break:normal">${esc(fmtStamp(m.createdAt))}</dd>
          ${m.updatedAt && m.updatedAt !== m.createdAt ? `<dt>Last edit</dt><dd style="word-break:normal">${esc(m.lastEditedByName || '')} · ${esc(fmtStamp(m.updatedAt))}</dd>` : ''}</dl>
        ${ed ? `<div class="row row-wrap" style="margin-top:12px"><button class="btn btn-danger btn-sm" data-act="rec-mt-del" data-id="${esc(m.id)}">${ic('trash', 14)} Delete past record</button></div>` : ''}
      </div></div>
    </div>
  </div>`;
}

/* =====================================================================
   CLUB ACCOUNTS: import past journal entries (CSV)
   Date, Ref, Memo, Account code, Debit, Credit — one line per row; rows with the same
   Ref make one entry. Posted with the same shape as a manual entry (source.kind 'manual',
   or 'opening' for the opening balances), tagged source.import so they can be traced.
   ===================================================================== */
const REC_IMP_MAX_ENTRIES = 2000;
function recDateFrom(s) {
  const t = str(s).trim();
  let y, mo, d, x;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) [y, mo, d] = [x[1], x[2], x[3]].map(Number);
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t))) [d, mo, y] = [x[1], x[2], x[3]].map(Number);   // day first (Malaysia)
  else return '';
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? toDateStr(dt) : '';
}
// Amount → sen. '' is 0; RM, spaces and thousands commas are allowed; at most 2 decimals; no negatives.
function recSen(s) {
  const t = str(s).trim().replace(/^RM\s*/i, '').replace(/[\s,]/g, '');
  if (!t) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}
function recImportParse(text) {
  const rows = recCsvRows(text);
  const errors = [];
  const err = (row, ref, msg) => errors.push({ row, ref, msg });
  let hi = -1, col = null;
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const h = rows[i].map(c => str(c).toLowerCase().trim());
    const f = (re) => h.findIndex(x => re.test(x));
    const c = { date: f(/^date/), ref: f(/^(ref|reference|voucher)/), memo: f(/^(memo|description|particulars?)/), account: f(/(account|code)/), debit: f(/^(debit|dr)\b/), credit: f(/^(credit|cr)\b/) };
    if (c.date >= 0 && c.ref >= 0 && c.account >= 0 && c.debit >= 0 && c.credit >= 0) { hi = i; col = c; break; }
  }
  if (!col) { err(1, '', 'The first row must be the header: Date, Ref, Memo, Account code, Debit, Credit.'); return { entries: [], errors, lines: 0, total: 0 }; }
  const known = new Set(S.data.journal.map(j => str(j.ref).trim().toLowerCase()));
  const groups = new Map();
  const T = todayStr();
  rows.slice(hi + 1).forEach((r, k) => {
    const n = hi + k + 2;   // spreadsheet row number (header = row hi + 1)
    const cell = (j) => (j >= 0 ? str(r[j]).trim() : '');
    const ref = cell(col.ref), memo = cell(col.memo).replace(/\s+/g, ' '), acc = cell(col.account), rawDate = cell(col.date);
    const bad = (msg) => { err(n, ref, msg); if (g) g.bad = true; };
    if (!ref) { err(n, '', 'Ref is empty. Rows with the same Ref make one entry.'); return; }
    let g = groups.get(ref);
    if (!g) { g = { ref, rows: [], lines: [], dates: new Set(), memo: '', bad: false }; groups.set(ref, g); }
    g.rows.push(n);
    if (ref.length > 20) bad('Ref is longer than 20 characters.');
    if (memo.length > 300) bad('Memo is longer than 300 characters.');
    const date = recDateFrom(rawDate);
    if (!date) bad(`“${rawDate || 'empty'}” isn’t a date. Use YYYY-MM-DD or DD/MM/YYYY.`);
    else if (date > T) bad('The date is after today.');
    else g.dates.add(date);
    if (!acc) bad('Account code is empty.');
    else if (!acctKnown(acc)) bad(`Account code ${acc} isn’t in the Chart of accounts.`);
    const dr = recSen(cell(col.debit)), cr = recSen(cell(col.credit));
    if (dr === null || cr === null) bad('Debit and Credit must be amounts like 1240.50 (no minus signs, at most 2 decimals).');
    else if (dr && cr) bad('A row has a debit and a credit. Use one per row.');
    else if (!dr && !cr) bad('Enter a debit or a credit.');
    else if (dr > 1e10 || cr > 1e10) bad('Check the amount.');
    if (!g.memo && memo) g.memo = memo;
    g.lines.push({ account: acc, debit: (dr || 0) / 100, credit: (cr || 0) / 100, note: memo, dr: dr || 0, cr: cr || 0 });
  });
  const entries = [];
  groups.forEach(g => {
    const first = g.rows[0];
    if (known.has(g.ref.toLowerCase())) err(first, g.ref, 'This Ref is already in the journal (imported before?). Remove these rows or change the Ref.');
    if (g.dates.size > 1) err(first, g.ref, 'Rows with the same Ref have different dates.');
    if (!g.memo) err(first, g.ref, 'The entry has no memo. Fill in Memo on its first row.');
    if (g.lines.length < 2) err(first, g.ref, 'An entry needs at least two rows: a debit and a credit.');
    if (g.lines.length > 60) err(first, g.ref, 'An entry can have up to 60 rows.');
    if (!g.bad) {
      const td = g.lines.reduce((s, l) => s + l.dr, 0), tc = g.lines.reduce((s, l) => s + l.cr, 0);
      if (td !== tc) err(first, g.ref, `Not balanced: debits RM ${money(td / 100)}, credits RM ${money(tc / 100)}.`);
      else if (g.lines.length >= 2 && new Set(g.lines.map(l => l.account)).size < 2) err(first, g.ref, 'Use at least two different accounts.');
    }
    const memo = g.memo.slice(0, 300);
    entries.push({ ref: g.ref, date: [...g.dates][0] || '', memo, row: first, kind: /^opening\b/i.test(memo) || /^opening/i.test(g.ref) ? 'opening' : 'manual',
      lines: g.lines.map(l => ({ account: l.account, debit: l.debit, credit: l.credit, note: l.note && l.note !== memo ? l.note.slice(0, 120) : '' })),
      total: g.lines.reduce((s, l) => s + l.dr, 0) });
  });
  if (entries.length > REC_IMP_MAX_ENTRIES) err(1, '', `Up to ${REC_IMP_MAX_ENTRIES} entries per file. Split it into several files.`);
  errors.sort((a, b) => a.row - b.row);
  return { entries, errors, lines: entries.reduce((s, e) => s + e.lines.length, 0), total: entries.reduce((s, e) => s + e.total, 0) };
}
function recImportTemplate() {
  const fy = acctFyStart();
  return recCsv([['Date', 'Ref', 'Memo', 'Account code', 'Debit', 'Credit'],
    [fy, 'OB-1', 'Opening balances', '1010', '1240.50', ''], [fy, 'OB-1', 'Opening balances', '1000', '85.00', ''], [fy, 'OB-1', 'Opening balances', '3000', '', '1325.50'],
    [addDays(fy, 14), 'PV-0001', 'Guitar strings, paid in cash', '5010', '32.00', ''], [addDays(fy, 14), 'PV-0001', 'Guitar strings, paid in cash', '1000', '', '32.00']]);
}
function recImportModal() {
  const I = S.recImp; if (!I) return;
  if (!I.res) {
    openModal(`${modalHead('Import past journal entries')}
      <div class="modal-body">
        <p style="color:var(--ink-2);margin-bottom:6px">For the club’s full financial record from before the Hub. One line per row; rows with the same <b>Ref</b> make one journal entry, and each entry must balance. You see every problem before anything is saved.</p>
        <div class="imp-opt"><div class="label">1. Fill in the template</div><button type="button" class="btn btn-ghost" data-act="rec-imp-template">${ic('file', 15)} Download template (CSV)</button>
          <span class="help">Columns: Date, Ref, Memo, Account code, Debit, Credit. Dates as YYYY-MM-DD (DD/MM/YYYY works too). An amount in Debit or Credit, not both. Give the opening balances entry the memo “Opening balances”. Replace the example rows.</span>
          <details class="rec-codes"><summary class="small">Account codes</summary><div class="small rec-code-list">${acctChart().map(a => `<span><b class="mono">${esc(a.code)}</b> ${esc(a.name)}</span>`).join('')}</div></details></div>
        <div class="imp-opt"><div class="label">2. Open the filled-in CSV file</div><button type="button" class="btn btn-primary" data-act="rec-imp-file">${ic('upload', 15)} Choose CSV file</button><span class="help">In Excel: Save As → CSV UTF-8. In Google Sheets: File → Download → CSV.</span></div>
        <div class="imp-opt"><div class="label">Or paste the cells</div><textarea class="input" id="rec-imp-paste" rows="4" placeholder="Copy the table including the header row and paste it here">${esc(I.text && I.name === 'pasted cells' ? I.text : '')}</textarea>
          <div class="row" style="margin-top:8px"><button type="button" class="btn btn-ghost" data-act="rec-imp-paste">Use pasted cells</button></div></div>
        <div class="form-error" data-rec-imp-err hidden style="margin-top:12px"></div>
      </div>
      <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Cancel</button></div>`, { wide: true, onClose: () => { S.recImp = null; } });
    return;
  }
  const R = I.res, ok = !R.errors.length && R.entries.length;
  const dates = R.entries.map(e => e.date).filter(Boolean).sort();
  const shown = R.entries.slice(0, 60);
  openModal(`${modalHead('Check the entries')}
    <div class="modal-body">
      <p class="small muted" style="margin-bottom:10px">${esc(I.name || 'CSV file')}</p>
      <div class="rec-imp-sum"><div><b>${R.entries.length}</b><span>entr${R.entries.length === 1 ? 'y' : 'ies'}</span></div><div><b>${R.lines}</b><span>lines</span></div><div><b>RM ${money(R.total / 100)}</b><span>total debits</span></div>${dates.length ? `<div><b>${esc(acctDate(dates[0]))}</b><span>to ${esc(acctDate(dates[dates.length - 1]))}</span></div>` : ''}</div>
      ${R.errors.length ? `<div class="notice danger rec-imp-errs" role="alert" style="margin:12px 0">${ic('alert', 17)}<div><b>${R.errors.length} problem${R.errors.length === 1 ? '' : 's'} to fix.</b> Correct the file and open it again. Nothing has been saved.</div></div>
        <div class="table-wrap" style="margin-bottom:14px"><table class="imp-table"><thead><tr><th>Row</th><th>Ref</th><th>Problem</th></tr></thead><tbody>${R.errors.slice(0, 100).map(e => `<tr><td>${e.row}</td><td class="mono rec-ref">${esc(e.ref)}</td><td class="bad" style="font-weight:500">${esc(e.msg)}</td></tr>`).join('')}</tbody></table>${R.errors.length > 100 ? `<p class="small muted">and ${R.errors.length - 100} more</p>` : ''}</div>`
        : `<div class="notice info" style="margin:12px 0">${ic('check', 17)}<div><b>Every entry balances.</b> They’re posted like entries made by hand, marked as imported, and count in every statement.</div></div>`}
      ${shown.length ? `<div class="table-wrap"><table class="imp-table"><thead><tr><th>Date</th><th>Ref</th><th>Memo</th><th style="text-align:right">RM</th></tr></thead><tbody>${shown.map(e => `<tr><td class="nowrap">${esc(e.date ? acctDate(e.date) : '')}</td><td class="mono rec-ref">${esc(e.ref)}</td><td>${esc(e.memo)}<div class="small muted">${e.lines.length} lines${e.kind === 'opening' ? ' · opening balances' : ''}</div></td><td style="text-align:right" class="nowrap">${money(e.total / 100)}</td></tr>`).join('')}</tbody></table></div>${R.entries.length > shown.length ? `<p class="small muted" style="margin-top:6px">and ${R.entries.length - shown.length} more</p>` : ''}` : ''}
    </div>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="rec-imp-back">Back</button><button class="btn btn-primary" data-act="rec-imp-go" ${ok ? '' : 'disabled'}>${ic('book', 15)} Import ${R.entries.length} entr${R.entries.length === 1 ? 'y' : 'ies'}</button></div>`, { wide: true, noFocus: true, onClose: () => { S.recImp = null; } });
}
function recImportUse(text, name) {
  const I = S.recImp; if (!I) return;
  if (!str(text).trim()) { const e = $('[data-rec-imp-err]'); if (e) { e.textContent = 'The file is empty.'; e.hidden = false; } return; }
  I.text = text; I.name = name; I.res = recImportParse(text);
  modalCleanup = null; recImportModal();
}
async function recImportPost(btn) {
  const I = S.recImp; if (!I || !I.res) return;
  if (!acctCanEdit()) return toast('Only the Treasurer or an Advisor can import entries.', true);
  const R = recImportParse(I.text);   // check again against the journal as it is now
  if (R.errors.length || !R.entries.length) { I.res = R; modalCleanup = null; recImportModal(); return toast('Something changed. Check the problems listed.', true); }
  const tag = 'csv-' + todayStr() + '-' + rid().slice(0, 6);
  const ops = R.entries.map(e => ({ op: 'set', col: 'journal', id: Backend.newId('journal'),
    data: acctNewEntry({ date: e.date, memo: e.memo, lines: e.lines, ref: e.ref, source: { kind: e.kind, id: '', title: 'Imported from a CSV file', import: tag } }) }));
  let done = 0;
  await withBusy(btn, async () => {
    try {
      for (let i = 0; i < ops.length; i += 200) { await Backend.batch(ops.slice(i, i + 200)); done = Math.min(ops.length, i + 200); }
      const dates = R.entries.map(e => e.date).sort();
      if (!isAdmin()) await Backend.batch(noteOps('admins', 'Past journal entries imported', `${S.me.name} imported ${ops.length} entries (${acctDate(dates[0])} to ${acctDate(dates[dates.length - 1])}) from ${I.name || 'a CSV file'}.`, { view: 'accounts' })).catch(() => {});
      S.recImp = null; modalCleanup = null; closeModal();
      toast(`Imported ${ops.length} entr${ops.length === 1 ? 'y' : 'ies'}`);
    } catch (e) {
      toast(`${done ? `Stopped after ${done} entries. ` : ''}${friendlyError(e)}${done ? ' Open the file again: the ones already imported are flagged.' : ''}`, true);
    }
  });
}
Object.assign(ACTS, {
  'rec-import': () => {
    if (typeof acctCanEdit !== 'function' || !acctCanEdit()) return toast('Only the Treasurer or an Advisor can import entries.', true);
    S.recImp = { text: '', name: '', res: null }; recImportModal();
  },
  'rec-imp-template': () => recDownloadText('MPAC journal import template.csv', recImportTemplate()),
  'rec-imp-file': () => {
    let inp = $('#rec-imp-csv');
    if (!inp) {
      inp = document.createElement('input'); inp.type = 'file'; inp.id = 'rec-imp-csv'; inp.accept = '.csv,.tsv,.txt,text/csv'; inp.hidden = true; document.body.appendChild(inp);
      inp.addEventListener('change', () => {
        const f = inp.files[0]; inp.value = ''; if (!f) return;
        if (f.size > 2e6) { const e = $('[data-rec-imp-err]'); if (e) { e.textContent = 'That file is too big (2 MB at most). Split it into several files.'; e.hidden = false; } return; }
        const r = new FileReader(); r.onload = () => recImportUse(String(r.result), f.name); r.readAsText(f);
      });
    }
    inp.click();
  },
  'rec-imp-paste': () => recImportUse(str(($('#rec-imp-paste') || {}).value), 'pasted cells'),
  'rec-imp-back': () => { const I = S.recImp; if (!I) return; I.res = null; modalCleanup = null; recImportModal(); },
  'rec-imp-go': (d, el) => recImportPost(el),
});

/* ---------------- demo data: one past activity from the previous term ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, T, put } = ctx;
  const adv = DEMO_ADMINS[0];
  const date = addDays(T, -230);
  put('activities', 'act-past-jam', { title: 'Year-end Jam Session', summary: 'An open jam in the student lounge to close the term: members and friends played together and the outgoing committee said goodbye.',
    objectives: '', proposedDate: date, proposedVenue: 'Student Lounge', audience: '', estBudget: '', proposer: { uid: adv.uid, name: adv.name, role: 'Advisor' },
    stage: 'closed', review: null, decision: null, director: { uid: '', name: 'Goh Wei Ling', role: '' }, directorSetBy: null, directorSetAt: null, directorNote: '', directorApproval: null,
    date, endDate: '', startTime: '16:00', endTime: '19:00', venue: 'Student Lounge', crew: [], crewEmails: [], plan: { status: 'draft', brief: [], detailed: [] },
    publicity: {}, feedback: {}, media: {}, posting: null, legacy: true,
    links: { proposal: 'https://drive.google.com/file/d/example-jam-proposal/view', report: 'https://drive.google.com/file/d/example-jam-report/view', photos: 'https://drive.google.com/drive/folders/example-jam-photos' },
    createdAt: t - 3 * D, updatedAt: t - 3 * D, lastEditedBy: adv.uid, lastEditedByName: adv.name });
});
