/* =====================================================================
   EVENT COMMITTEE JOBS (since 9.1): suggested jobs, what each involves, and their usual tasks
   =====================================================================
   When a planner adds someone to an event committee they tap the job (up to three) instead of typing it; the job's
   scope fills "What they do", which they can change for this event. The person sees it on their event page. A job that
   isn't in the list is "Other…": its name and what they do are typed, and it can be added to the club's list for next
   time. After saving, the Hub offers to put that job's usual tasks on the Gantt chart, dated from the event day and given
   to that person. The list lives in settings/jobs (the suggested 17 until someone changes it); the Advisors, the
   President and the Vice President edit it in Club settings.                                                          */

const JB_WHEN = {
  w4: ['4 weeks before', -28, -22], w3: ['3 weeks before', -21, -15], w2: ['2 weeks before', -14, -8], w1: ['The week before', -7, -2],
  d1: ['The day before', -1, -1], d0: ['On the day', 0, 'end'], a1: ['Just after', 1, 3], aw: ['The week after', 1, 7],
};
const JB_MAX_JOBS = 40, JB_MAX_TASKS = 8, JB_PICK = 3;
const jbT = (name, when, group = 'Preparation') => ({ name, when, group });
const JB_DEFAULTS = [
  { id: 'emcee', name: 'Emcee (MC)', scope: 'Hosts the event on stage: welcomes everyone, introduces each item and performer, keeps the programme on time and makes the announcements.', tasks: [jbT('Write the emcee script', 'w1'), jbT('Rehearse with the stage manager', 'd1', 'Event day'), jbT('Host the event', 'd0', 'Event day')] },
  { id: 'registration', name: 'Registration & door', scope: 'Checks people in at the door, takes attendance (and the sign-in QR), hands out name tags or wristbands, and answers questions at the entrance.', tasks: [jbT('Prepare the attendance list and sign-in QR', 'w1'), jbT('Set up the registration table', 'd0', 'Event day'), jbT('Hand the attendance to the Secretary', 'a1', 'After the event')] },
  { id: 'ushers', name: 'Ushers', scope: 'Guide guests to their seats, manage the queue and seating, keep walkways and exits clear, and help with crowd control.', tasks: [jbT('Plan the seating and walkways', 'w1'), jbT('Usher guests on the day', 'd0', 'Event day')] },
  { id: 'sound', name: 'Sound & PA', scope: 'Sets up and runs the microphones, speakers and mixer, does the sound check with the performers, and plays the background music and cues.', tasks: [jbT('List and book the sound equipment', 'w2'), jbT('Sound check with the performers', 'd1', 'Event day'), jbT('Run the sound on the day', 'd0', 'Event day'), jbT('Return the sound equipment', 'a1', 'After the event')] },
  { id: 'lighting', name: 'Lighting & stage', scope: 'Sets up the stage, lights and backdrop, runs the lighting cues during the show, and keeps cables and the stage safe.', tasks: [jbT('Plan the stage layout and lighting', 'w2'), jbT('Set up the stage and lights', 'd1', 'Event day'), jbT('Pack down the stage', 'd0', 'Event day')] },
  { id: 'stage-manager', name: 'Stage manager (backstage)', scope: 'Runs backstage: calls performers on time, follows the running order, cues sound and lights, and keeps backstage clear and calm.', tasks: [jbT('Draw up the running order and cue sheet', 'w1'), jbT('Run the rehearsal', 'd1', 'Event day'), jbT('Call the show on the day', 'd0', 'Event day')] },
  { id: 'performer-liaison', name: 'Performer liaison', scope: 'The contact person for performers: confirms the line-up, collects song lists and technical needs, and tells performers when to arrive and rehearse.', tasks: [jbT('Confirm the line-up and song list', 'w2'), jbT('Collect the performers’ technical needs', 'w1'), jbT('Tell performers their arrival and rehearsal times', 'w1')] },
  { id: 'logistics', name: 'Logistics & equipment', scope: 'Borrows, moves and returns everything the event needs (tables, chairs, instruments, cables) and keeps a checklist so nothing is lost.', tasks: [jbT('Make the equipment list and book the items', 'w3'), jbT('Collect the equipment', 'd1', 'Event day'), jbT('Return everything and check the list', 'a1', 'After the event')] },
  { id: 'decoration', name: 'Decoration & venue set-up', scope: 'Plans the look of the venue, makes or buys the decorations, sets up before the event and clears the venue afterwards.', tasks: [jbT('Plan the decorations and buy materials', 'w2'), jbT('Decorate the venue', 'd1', 'Event day'), jbT('Clear the venue', 'd0', 'Event day')] },
  { id: 'refreshments', name: 'Refreshments', scope: 'Orders or prepares food and drinks within the budget, checks dietary needs (halal, vegetarian), serves them, and keeps the receipts for claims.', tasks: [jbT('Get quotes and order the food', 'w1'), jbT('Serve the refreshments', 'd0', 'Event day'), jbT('Hand in the receipts for claims', 'a1', 'After the event')] },
  { id: 'publicity', name: 'Publicity & social media', scope: 'Makes the poster and posts, runs the social media countdown, shares the registration link, and posts the highlights afterwards.', tasks: [jbT('Poster and post text', 'w3', 'Publicity'), jbT('Social media countdown', 'w1', 'Publicity'), jbT('Post the highlights', 'a1', 'After the event')] },
  { id: 'photography', name: 'Photography', scope: 'Takes photos of the event (stage, audience, committee and the group photo) and uploads the best ones to the club’s Drive folder.', tasks: [jbT('Plan the shot list', 'w1'), jbT('Take photos on the day', 'd0', 'Event day'), jbT('Upload the photos to Drive', 'a1', 'After the event')] },
  { id: 'videography', name: 'Videography', scope: 'Records the performances and key moments, makes a short highlight video, and uploads the files to the club’s Drive folder.', tasks: [jbT('Plan the camera positions', 'w1'), jbT('Record on the day', 'd0', 'Event day'), jbT('Edit the highlight video', 'aw', 'After the event')] },
  { id: 'ticketing', name: 'Ticketing & cash', scope: 'Sells tickets or collects fees, keeps the cash box and a record of every payment, and hands the money and the record to the Treasurer.', tasks: [jbT('Prepare the tickets and the cash float', 'w1'), jbT('Collect payments on the day', 'd0', 'Event day'), jbT('Count the cash and hand it to the Treasurer', 'a1', 'After the event')] },
  { id: 'safety', name: 'Safety & first aid', scope: 'Knows the exits and the first aid kit, watches for hazards (cables, crowding), helps anyone hurt or unwell, and calls for help when needed.', tasks: [jbT('Check the exits, first aid kit and emergency contacts', 'w1'), jbT('Safety walk-round before the doors open', 'd0', 'Event day')] },
  { id: 'runner', name: 'Runner (helps where needed)', scope: 'Helps wherever needed: fetches things, carries messages between the teams, and covers for anyone on a break.', tasks: [jbT('Stand by to help on the day', 'd0', 'Event day')] },
  { id: 'guest-liaison', name: 'Guest & VIP liaison', scope: 'Invites and looks after the guests of honour and lecturers: sends the invitations, receives guests on arrival, seats them and sees them off.', tasks: [jbT('Send the invitations to guests', 'w3'), jbT('Confirm who is coming', 'w1'), jbT('Receive the guests on the day', 'd0', 'Event day')] },
];

/* ---------------- the list ---------------- */
HOOKS.data.jobList = null;
HOOKS.watch.push(({ wd, me }) => { if (['admin', 'member', 'former'].includes(me.type)) wd('jobList', 'settings', 'jobs', { quiet: true }); });
const jbCustom = () => !!(S.data.jobList && Array.isArray(S.data.jobList.jobs));
const jbList = () => (jbCustom() ? S.data.jobList.jobs : JB_DEFAULTS).filter(j => j && str(j.name).trim());
const jbCanEdit = () => !!S.me && !S.viewAs && (isAdmin() || PLANNER_ROLES.includes(myRole()));
const jbKey = (s) => str(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
// "MC", "emcee", "Emcee (MC)" → the Emcee job; a job's short name (before the brackets) and its bracket both count.
function jbFind(name) {
  const k = jbKey(name); if (!k) return null;
  return jbList().find(j => { const n = str(j.name), base = jbKey(n.replace(/\(.*?\)/g, '')), br = jbKey((/\((.*?)\)/.exec(n) || [])[1]); return jbKey(n) === k || base === k || (br && br === k && br.length > 1); }) || null;
}
// A crew entry's job text ("Emcee (MC), Ushers") → its parts.
const jbParts = (job) => str(job).split(/\s*[,;\/]\s*|\s+and also\s+/).map(s => s.trim()).filter(Boolean).slice(0, 6);
// What the job (or jobs) involve, from the list: for a crew entry saved without its own.
function jbScopeFor(job) {
  const hits = jbParts(job).map(jbFind).filter(Boolean);
  if (!hits.length) return '';
  return (hits.length === 1 ? str(hits[0].scope) : hits.map(j => `${j.name}: ${str(j.scope)}`).join('\n')).slice(0, 600);
}
const jbScopeOf = (c) => str(c && c.scope).trim() || jbScopeFor(c && c.job);

/* ---------------- choosing a job when adding someone (a-activities.js openCrewForm) ---------------- */
function jbCrewFields(a, c) {
  const jobs = jbList(), parts = jbParts(c.job), picked = new Set(), other = [];
  parts.forEach(p => { const j = jbFind(p); if (j) picked.add(j.id || j.name); else other.push(p); });
  const otherOn = other.length > 0, scope = str(c.scope) || (c.job ? jbScopeFor(c.job) : '');
  return `<div class="field full"><span class="label" id="jb-lab">Job in this event</span><input type="hidden" name="job" value="${esc(str(c.job))}">
      <div class="jb-chips" role="group" aria-labelledby="jb-lab">${jobs.map(j => { const id = j.id || j.name, on = picked.has(id); return `<button type="button" class="jb-chip ${on ? 'on' : ''}" data-act="jb-chip" data-id="${esc(id)}" aria-pressed="${on}" title="${esc(str(j.scope))}">${on ? ic('check', 12) : ''}${esc(j.name)}</button>`; }).join('')}
        <button type="button" class="jb-chip other ${otherOn ? 'on' : ''}" data-act="jb-chip" data-id="__other" aria-pressed="${otherOn}">${otherOn ? ic('check', 12) : ic('plus', 12)}Other…</button></div>
      <span class="help" data-jb-help>Tap up to ${JB_PICK}. Not in the list? Tap <b>Other…</b></span></div>
    <div class="field full" data-jb-other ${otherOn ? '' : 'hidden'}><label for="jb-oname">The other job</label><input class="input" id="jb-oname" data-jb-oname maxlength="60" value="${esc(other.join(', '))}" placeholder="e.g. Choir coordinator, Costume">
      ${isActPlanner(a) ? `<label class="check" style="margin-top:8px"><input type="checkbox" name="jbAdd" value="1" ${otherOn ? '' : ''}> <span>Add it to the club’s job list for next time${jbCanEdit() ? '' : ' (with what they do, below)'}</span></label>` : ''}</div>
    <div class="field full"><label for="jb-scope">What they do (job scope)</label><textarea class="input" id="jb-scope" name="scope" maxlength="600" rows="4" data-jb-scope data-auto="${esc(scope)}" placeholder="Pick a job above, or write what they’ll do">${esc(scope)}</textarea><span class="help">They see this on their event page. Change it to suit this event.</span></div>`;
}
function jbSync(form) {
  if (!form) return;
  const ids = [...form.querySelectorAll('.jb-chip.on:not(.other)')].map(b => b.dataset.id);
  const jobs = ids.map(id => jbList().find(j => (j.id || j.name) === id)).filter(Boolean);
  const otherOn = !!form.querySelector('.jb-chip.other.on'), oname = otherOn ? str((form.querySelector('[data-jb-oname]') || {}).value).trim() : '';
  const job = jobs.map(j => j.name).concat(oname ? [oname] : []).join(', ');
  form.elements.job.value = job;
  const help = form.querySelector('[data-jb-help]');
  if (help) { help.classList.toggle('bad', job.length > 80); help.innerHTML = job.length > 80 ? 'Too long together: choose fewer jobs, or a shorter name.' : jobs.length ? esc(jobs.map(j => j.name).join(' · ')) : `Tap up to ${JB_PICK}. Not in the list? Tap <b>Other…</b>`; }
  // "What they do" follows the jobs until it is typed in
  const ta = form.querySelector('[data-jb-scope]');
  if (ta && (ta.value === ta.dataset.auto || !ta.value.trim())) {
    const auto = (jobs.length === 1 && !oname ? str(jobs[0].scope) : jobs.map(j => `${j.name}: ${str(j.scope)}`).join('\n')).slice(0, 600);
    ta.value = auto; ta.dataset.auto = auto;
  }
}
ACTS['jb-chip'] = (d, el) => {
  const form = el.closest('form'); if (!form) return;
  const on = !el.classList.contains('on');
  if (on && d.id !== '__other' && form.querySelectorAll('.jb-chip.on:not(.other)').length >= JB_PICK) return toast(`Up to ${JB_PICK} jobs for one person.`, true);
  el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on));
  const mark = el.querySelector('svg'); if (mark) mark.remove();
  el.insertAdjacentHTML('afterbegin', on ? ic('check', 12) : d.id === '__other' ? ic('plus', 12) : '');
  if (d.id === '__other') { const box = form.querySelector('[data-jb-other]'); if (box) { box.hidden = !on; if (on) { const i = box.querySelector('[data-jb-oname]'); if (i) i.focus(); } } }
  jbSync(form);
};
document.addEventListener('input', (e) => { const el = e.target; if (el && el.matches && el.matches('[data-jb-oname]')) jbSync(el.closest('form')); });

/* ---------------- after saving someone: the club's list, and their usual tasks ---------------- */
// Called by FORMS.crew once the person is saved. fd: the crew form's data; old: the entry before (null when new).
async function jbAfterCrewSave(a, c, old, fd) {
  const oname = jbParts(c.job).filter(p => !jbFind(p));
  if (fd && fd.get('jbAdd') && oname.length && isActPlanner(a)) {
    // what the other job involves: "What they do" without the lines the listed jobs filled in
    const own = str(c.scope).split('\n').filter(l => !jbList().some(j => l.startsWith(j.name + ':'))).join(' ').replace(new RegExp('^' + oname[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':\\s*', 'i'), '').trim();
    await jbAddToList(oname[0], oname.length === 1 ? own : '');
  }
  if (old && jbKey(old.job) === jbKey(c.job) && str(old.email).toLowerCase() === c.email) return;
  jbOfferTasks(actById(a.id) || a, [c]);
}
async function jbAddToList(name, scope) {
  name = str(name).trim().slice(0, 60); if (!name || jbFind(name)) return;
  const jobs = jbList().map(j => ({ id: str(j.id || jbKey(j.name).replace(/ /g, '-')), name: str(j.name), scope: str(j.scope), tasks: arr(j.tasks).map(t => ({ name: str(t.name), when: JB_WHEN[t.when] ? t.when : 'w1', group: TASK_GROUPS.includes(t.group) ? t.group : 'Preparation' })) }));
  if (jobs.length >= JB_MAX_JOBS) return toast(`The job list is full (${JB_MAX_JOBS}). An Advisor can tidy it in Club settings.`, true);
  let id = jbKey(name).replace(/ /g, '-').slice(0, 40) || 'job'; while (jobs.some(j => j.id === id)) id += '-2';
  jobs.push({ id, name, scope: str(scope).slice(0, 300), tasks: [] });
  try { await Backend.setDoc('settings', 'jobs', { jobs, updatedAt: now(), updatedBy: S.me.uid, updatedByName: str(S.me.name).slice(0, 120) }); toast(`“${name}” added to the club’s job list`); }
  catch (e) { toast('Saved the person, but the job couldn’t be added to the list: ' + friendlyError(e), true); }
}
// A usual task of a job → dates from the event day (empty when the event has no date yet).
function jbDates(a, when) {
  const w = JB_WHEN[when] || JB_WHEN.w1; if (!a.date) return { start: '', end: '' };
  const endE = a.endDate || a.date, T = todayStr();
  let start = addDays(w[1] > 0 ? endE : a.date, w[1]), end = w[2] === 'end' ? endE : addDays(w[2] > 0 ? endE : a.date, w[2]);
  if (start < T && end >= T && w[1] <= 0) start = T;
  if (end < start) end = start;
  return { start, end };
}
const jbTasksOpen = (a) => !!a && isActPlanner(a) && (isAdmin() || ['planning', 'held'].includes(a.stage));
function jbTaskOffer(a, people) {
  const have = actTasks(a);
  const out = [];
  people.forEach(c => {
    const email = str(c.email).toLowerCase();
    jbParts(c.job).map(jbFind).filter(Boolean).forEach(j => arr(j.tasks).forEach(t => {
      if (!str(t.name).trim()) return;
      if (have.some(x => jbKey(x.name) === jbKey(t.name) && str(x.ownerEmail).toLowerCase() === email)) return;
      if (out.some(x => x.email === email && jbKey(x.name) === jbKey(t.name))) return;
      out.push({ email, person: c.name, job: j.name, name: str(t.name).slice(0, 120), group: TASK_GROUPS.includes(t.group) ? t.group : 'Preparation', when: JB_WHEN[t.when] ? t.when : 'w1', ...jbDates(a, t.when) });
    }));
  });
  return out;
}
function jbOfferTasks(a, people) {
  if (!jbTasksOpen(a)) return;
  const list = jbTaskOffer(a, people); if (!list.length) return;
  S.jbOffer = { actId: a.id, list };
  const who = [...new Set(list.map(x => x.person))];
  openModal(`${modalHead('Add the usual tasks to the Gantt chart?')}
    <div class="modal-body"><p style="color:var(--ink-2);margin:0 0 12px">${who.length === 1 ? `${esc(who[0])}’s job usually has these tasks.` : 'These jobs usually have these tasks.'} Tick the ones to add; they go on the Gantt chart for ${who.length === 1 ? esc(callName(who[0])) : 'each person'}, dated from the event${a.date ? '' : ' (the event has no date yet, so they have no dates: set them later)'}.</p>
      <div class="jb-offer">${list.map((x, i) => `<label class="check jb-ot"><input type="checkbox" data-jb-ot="${i}" checked> <span><b>${esc(x.name)}</b><span class="small muted">${esc([who.length > 1 ? x.person : '', x.job, JB_WHEN[x.when][0], x.start ? (x.start === x.end ? fmtDate(x.start) : fmtDate(x.start) + ' – ' + fmtDate(x.end)) : ''].filter(Boolean).join(' · '))}</span></span></label>`).join('')}</div></div>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Not now</button><button class="btn btn-primary" data-act="jb-add-tasks">${ic('plus', 15)} Add the ticked tasks</button></div>`, { onClose: () => { S.jbOffer = null; } });
}
ACTS['jb-add-tasks'] = async (d, el) => {
  const O = S.jbOffer; if (!O) return;
  const a = actById(O.actId); if (!a || !jbTasksOpen(a)) return toast('Tasks can’t be added to this event now.', true);
  const picks = [...document.querySelectorAll('#modal-root [data-jb-ot]')].filter(b => b.checked).map(b => O.list[Number(b.dataset.jbOt)]).filter(Boolean);
  if (!picks.length) { closeModal(); return; }
  const col = `activities/${a.id}/tasks`, base = actTasks(a).length, t = now();
  await withBusy(el, async () => {
    try {
      await Backend.batch(picks.map((x, i) => ({ op: 'set', col, id: Backend.newId(col), data: { name: x.name, group: x.group, start: x.start, end: x.end, ownerEmail: x.email, ownerName: str(x.person).slice(0, 120), done: false, doneAt: null, doneBy: null, doneByName: null, order: base + i, createdAt: t, updatedAt: t } })));
      S.jbOffer = null; modalCleanup = null; closeModal(); toast(`${picks.length} task${picks.length === 1 ? '' : 's'} added to the Gantt chart`);
    } catch (e) { toast(friendlyError(e), true); }
  });
};

/* ---------------- Club settings: the job list ---------------- */
function jbListHtml(ed) {
  return `<div class="list jb-list">${jbList().map((j, i) => `<div class="li"><div class="li-main"><div class="li-title">${esc(j.name)}</div><div class="li-sub jb-sub">${esc(str(j.scope) || 'No description yet')}</div>${arr(j.tasks).length ? `<div class="small muted" style="margin-top:3px">Usual tasks: ${esc(arr(j.tasks).map(t => t.name).join(' · '))}</div>` : ''}</div>
      ${ed ? `<div class="li-side"><button class="btn btn-ghost btn-sm btn-icon" data-act="jb-edit" data-i="${i}" aria-label="Edit ${esc(j.name)}">${ic('edit', 14)}</button><button class="btn btn-ghost btn-sm btn-icon" data-act="jb-del" data-i="${i}" aria-label="Remove ${esc(j.name)}">${ic('trash', 14)}</button></div>` : ''}</div>`).join('')}</div>`;
}
const jbWhoNote = () => jbCustom() ? `Changed by ${esc(S.data.jobList.updatedByName || 'someone')}, ${esc(fmtStamp(S.data.jobList.updatedAt))}.` : 'The suggested list.';
// Club settings (Advisors) …
function jbSettingsCard() {
  if (isCrew() || isClubMember()) return '';
  const ed = jbCanEdit();
  return `<div class="card" id="jb-card"><div class="card-head"><div><h3>${ic('users', 16)} Event committee jobs</h3><div class="sub">Offered when someone is added to an event committee: what each job involves and its usual tasks. ${jbWhoNote()} The Advisors, the President and the Vice President change it (the President and VP from an event’s Event committee tab).</div></div>
    ${ed ? `<button class="btn btn-primary btn-sm" data-act="jb-edit" data-i="">${ic('plus', 14)} Add a job</button>` : ''}</div>
    ${jbListHtml(ed)}
    ${ed && jbCustom() ? `<div class="card-body" style="padding-top:0"><button class="link-btn small" data-act="jb-reset">Go back to the suggested list</button></div>` : ''}</div>`;
}
// … and from an event's Event committee tab (anyone planning; the President and VP can change it there).
function jbManage() {
  const ed = jbCanEdit(); S.jbFrom = 'manage';
  openModal(`${modalHead('Event committee jobs')}<div class="modal-body"><p class="small muted" style="margin:0 0 10px">Offered when someone is added to an event committee. ${jbWhoNote()}${ed ? '' : ' The Advisors, the President and the Vice President change it.'}</p>${jbListHtml(ed)}</div>
    <div class="modal-foot">${ed && jbCustom() ? '<button class="btn btn-ghost" data-act="jb-reset" style="margin-right:auto">Suggested list</button>' : ''}<button class="btn btn-ghost" data-act="close-modal">Close</button>${ed ? `<button class="btn btn-primary" data-act="jb-edit" data-i="">${ic('plus', 15)} Add a job</button>` : ''}</div>`, { wide: true, noFocus: true, onClose: () => { S.jbFrom = null; } });
}
HOOKS.actCards.push((a, tab) => (tab === 'crew' && !isCrew() && isActPlanner(a) ? `<p class="small muted jb-tabnote">${ic('users', 13)} Jobs to choose from when adding someone: ${jbList().length} · <button class="link-btn small" data-act="jb-manage">${jbCanEdit() ? 'See or change the list' : 'See the list'}</button></p>` : ''));
HOOKS.settingsCards.push(jbSettingsCard);
const jbTaskRow = (t = {}) => `<div class="jb-trow"><input class="input input-sm" name="tName" maxlength="120" value="${esc(str(t.name))}" placeholder="Task" aria-label="Task">
  <select class="input input-sm" name="tWhen" aria-label="When">${Object.entries(JB_WHEN).map(([k, w]) => `<option value="${k}" ${k === (t.when || 'w1') ? 'selected' : ''}>${esc(w[0])}</option>`).join('')}</select>
  <select class="input input-sm" name="tGroup" aria-label="Group">${TASK_GROUPS.map(g => `<option ${g === (t.group || 'Preparation') ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
  <button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="jb-trow-del" aria-label="Remove task">${ic('x', 14)}</button></div>`;
function jbEditForm(i) {
  const j = i === '' || i == null ? { name: '', scope: '', tasks: [] } : jbList()[Number(i)];
  if (!j) return;
  openModal(`${modalHead(i === '' ? 'Add a job' : 'Edit the job')}
    <form data-form="jb-job" data-i="${esc(String(i))}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="jb-name">Job name<span class="req">*</span></label><input class="input" id="jb-name" name="name" maxlength="60" required value="${esc(str(j.name))}" placeholder="e.g. Choir coordinator"></div>
      <div class="field full"><label for="jb-sc">What they do</label><textarea class="input" id="jb-sc" name="scope" maxlength="300" rows="3" placeholder="One or two sentences, as the person will read it">${esc(str(j.scope))}</textarea></div>
      <div class="field full"><span class="label">Usual tasks <span class="muted" style="font-weight:500">(offered for the Gantt chart, up to ${JB_MAX_TASKS})</span></span><div class="jb-trows" data-jb-trows>${arr(j.tasks).map(jbTaskRow).join('')}</div>
        <div style="margin-top:6px"><button type="button" class="btn btn-subtle btn-sm" data-act="jb-trow-add">${ic('plus', 14)} Add a task</button></div></div>
      <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`, { wide: true, onClose: () => { S.jbFrom = null; } });
}
const jbPlain = () => jbList().map(j => ({ id: str(j.id || jbKey(j.name).replace(/ /g, '-')).slice(0, 40), name: str(j.name).slice(0, 60), scope: str(j.scope).slice(0, 300), tasks: arr(j.tasks).slice(0, JB_MAX_TASKS).map(t => ({ name: str(t.name).slice(0, 120), when: JB_WHEN[t.when] ? t.when : 'w1', group: TASK_GROUPS.includes(t.group) ? t.group : 'Preparation' })) }));
async function jbSaveList(jobs) {
  await Backend.setDoc('settings', 'jobs', { jobs, updatedAt: now(), updatedBy: S.me.uid, updatedByName: str(S.me.name).slice(0, 120) });
}
Object.assign(ACTS, {
  'jb-edit': (d) => { if (!jbCanEdit()) return toast('The Advisors, the President and the Vice President change the job list.', true); const back = S.jbFrom; modalCleanup = null; jbEditForm(d.i); S.jbFrom = back; },
  'jb-manage': () => jbManage(),
  'jb-trow-add': (d, el) => { const box = el.closest('form').querySelector('[data-jb-trows]'); if (!box) return; if (box.children.length >= JB_MAX_TASKS) return toast(`Up to ${JB_MAX_TASKS} usual tasks.`, true); box.insertAdjacentHTML('beforeend', jbTaskRow()); const i = box.lastElementChild.querySelector('input'); if (i) i.focus(); },
  'jb-trow-del': (d, el) => { const r = el.closest('.jb-trow'); if (r) r.remove(); },
  async 'jb-del'(d) {
    if (!jbCanEdit()) return;
    const jobs = jbPlain(), j = jobs[Number(d.i)]; if (!j) return;
    if (!(await confirmDialog({ title: 'Remove this job from the list?', body: `<b>${esc(j.name)}</b> won’t be offered any more. People who already have it keep it.`, confirm: 'Remove', danger: true }))) return;
    jobs.splice(Number(d.i), 1);
    try { await jbSaveList(jobs); toast('Removed'); if (S.jbFrom === 'manage' || !$('#jb-card')) jbManage(); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'jb-reset'() {
    if (!jbCanEdit()) return;
    if (!(await confirmDialog({ title: 'Go back to the suggested list?', body: 'The club’s changes to the job list are replaced by the 17 suggested jobs. People who already have a job keep it.', confirm: 'Use the suggested list' }))) return;
    try { await jbSaveList(JB_DEFAULTS.map(j => ({ ...j, tasks: j.tasks.map(t => ({ ...t })) }))); toast('The suggested list is back'); if (!$('#jb-card')) jbManage(); } catch (e) { toast(friendlyError(e), true); }
  },
});
FORMS['jb-job'] = async (form, fd, btn) => {
  if (!jbCanEdit()) return formErr(form, 'The Advisors, the President and the Vice President change the job list.');
  const name = val(fd, 'name').replace(/\s+/g, ' ').slice(0, 60), scope = val(fd, 'scope').slice(0, 300);
  if (!name) return formErr(form, 'Name the job.');
  const names = fd.getAll('tName'), whens = fd.getAll('tWhen'), groups = fd.getAll('tGroup');
  const tasks = names.map((n, k) => ({ name: str(n).trim().slice(0, 120), when: JB_WHEN[whens[k]] ? whens[k] : 'w1', group: TASK_GROUPS.includes(groups[k]) ? groups[k] : 'Preparation' })).filter(t => t.name).slice(0, JB_MAX_TASKS);
  const jobs = jbPlain(), i = form.dataset.i === '' ? null : Number(form.dataset.i);
  if (jobs.some((j, k) => k !== i && jbKey(j.name) === jbKey(name))) return formErr(form, 'There is already a job with that name.');
  if (i == null) {
    if (jobs.length >= JB_MAX_JOBS) return formErr(form, `The list holds up to ${JB_MAX_JOBS} jobs.`);
    let id = jbKey(name).replace(/ /g, '-').slice(0, 40) || 'job'; while (jobs.some(j => j.id === id)) id += '-2';
    jobs.push({ id, name, scope, tasks });
  } else { if (!jobs[i]) return formErr(form, 'That job is no longer in the list.'); jobs[i] = { ...jobs[i], name, scope, tasks }; }
  const back = S.jbFrom === 'manage';
  await withBusy(btn, async () => { try { await jbSaveList(jobs); modalCleanup = null; closeModal(); toast(i == null ? 'Job added' : 'Saved'); if (back) jbManage(); } catch (e) { formErr(form, friendlyError(e)); } });
};
