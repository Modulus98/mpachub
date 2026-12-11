/* =====================================================================
   EVALUATIONS — each Advisor rates each committee member once per term,
   1 to 5 on each evaluation item. Each Advisor's evaluation is their own: they
   write it and publish it when it's ready (the two at different times). The member
   sees the result once every Advisor has published theirs: only the average and the
   comments as word clouds, so they never see one Advisor's view (not even by working
   it out from how the average changed).
     evaluations/{id}    one Advisor's evaluation (Advisors only); by = the Advisor who writes it
                         (older ones without it are shared). Each Advisor sees the other's marks
                         only once they have published their own evaluation of that person (unbiased).
     evalSummary/{term__uid}  what the member reads: the average of the Advisors' evaluations and
                         their feedback as word counts (a word cloud), never which Advisor wrote what;
                         written only once all the term's Advisors have published (evReleased)
     evalPrivate/{id}    recommendation + note, same id (Advisors only)
     settings/evalItems  the evaluation items (Advisors only)
   ===================================================================== */
const EVAL_SCALE = { 1: 'Needs significant improvement', 2: 'Needs improvement', 3: 'Meets expectations', 4: 'Exceeds expectations', 5: 'Outstanding' };
// Band from the overall average (rounded to one decimal, the same number that's shown).
const evalBand = (x) => typeof x !== 'number' ? '' : x >= 4.5 ? EVAL_SCALE[5] : x >= 3.5 ? EVAL_SCALE[4] : x >= 2.5 ? EVAL_SCALE[3] : x >= 1.5 ? EVAL_SCALE[2] : EVAL_SCALE[1];
const EVAL_RECS = {
  continue: 'Continue in the position',
  lead: 'Ready for a bigger role next term',
  support: 'Continue, with support and a check-in',
  review: 'Review the position (Art. 15.1)',
};
// for: '*' = everyone; a position name = that position only; '?' = any position without its own item.
const DEFAULT_EVAL_ITEMS = [
  { id: 'commitment',  for: '*', label: 'Commitment & attendance',      ref: '7.3.3, 15.1.1', hint: 'Attends committee meetings and club activities on time. Gives a reason in advance when absent.' },
  { id: 'reliability', for: '*', label: 'Responsibility & reliability', ref: '15.1.1', hint: 'Finishes assigned tasks on time and to standard, without repeated reminders.' },
  { id: 'communication', for: '*', label: 'Communication',              ref: '', hint: 'Replies promptly, keeps the committee and the Advisor updated, and raises problems early.' },
  { id: 'teamwork',    for: '*', label: 'Teamwork',                     ref: '', hint: 'Helps other positions, respects decisions made at meetings, and handles disagreement constructively.' },
  { id: 'initiative',  for: '*', label: 'Initiative & creativity',      ref: '', hint: 'Brings ideas, solves problems without waiting to be told, and improves how things are done.' },
  { id: 'conduct',     for: '*', label: 'Conduct & integrity',          ref: '14.1, 15.1', hint: 'Follows college rules and the constitution; honest with club money, records and media; represents the club well.' },
  { id: 'pos-president',  for: 'President',      label: 'Leadership & coordination', ref: '6.1', hint: 'Chairs meetings well, sets direction, forms activity committees, monitors progress and leads external collaborations.' },
  { id: 'pos-vp',         for: 'Vice President', label: 'Support & internal activities', ref: '6.2', hint: 'Supports and stands in for the President, leads internal activities and keeps the committee working well together.' },
  { id: 'pos-secretary',  for: 'Secretary',      label: 'Documentation & records', ref: '6.3', hint: 'Notices out 7 days ahead, accurate minutes and records, matters arising followed up, documents to Student Affairs on time.' },
  { id: 'pos-treasurer',  for: 'Treasurer',      label: 'Financial management', ref: '6.4', hint: 'Complete records of income and spending with slips, budgets (Part C) on time, statement of accounts ready for the AGM.' },
  { id: 'pos-publicity',  for: 'Publicity Exco', label: 'Publicity & promotion', ref: '6.5', hint: 'Posters, advertisements, registration forms and reels are ready on time and look professional.' },
  { id: 'pos-multimedia', for: 'Multimedia Exco', label: 'Media coverage & archive', ref: '6.6', hint: 'Photos and video of activities, media organised in Google Drive, website kept up, help with activity reports.' },
  { id: 'pos-eventcoord', for: 'Event Coordinator Exco', label: 'Event coordination & partnerships', ref: '6.7', hint: 'Drafts the event-day timetable and keeps the team informed of the schedule; finds sponsors and partners; works with other clubs on joint events and equipment; sends event coverage for publicity.' },
  { id: 'pos-other',      for: '?', label: 'Position duties', ref: '', hint: 'Carries out the duties agreed for this position.' },
];
const EV_ITEM_ID = /^[A-Za-z0-9_-]{1,40}$/;
const EV_ISO = /^\d{4}-\d{2}-\d{2}$/;
const EV_MAX_ITEMS = 60;
const EV_STATUS = { draft: ['chip-pending', 'Draft'], final: ['chip-accent', 'Final'], published: ['chip-published', 'Published'] };
// Whose evaluation it is: its Advisor (by), or for one from before per-Advisor evaluations, the Advisor named
// under Evaluated by. Without either it's shared: any Advisor may work on it, as before.
// One per Advisor (adminPeople: the same person's two sign-in records count once); uids = all of their records.
const evAdvisors = () => adminPeople().map(a => ({ uid: a.id, uids: a.ids, name: str(a.name) || str(a.email), email: str(a.email).toLowerCase() })).filter(a => a.uid);
// The Advisor (as a person) a uid belongs to: their main uid, so two records of one Advisor never count as two.
const evPerson = (uid) => { const a = evAdvisors().find(x => x.uids.includes(uid)); return a ? a.uid : uid; };
// Advisor 1 and Advisor 2: as named in Club settings, else in the order of the Advisors' emails in the setup.
function evAdvisorOrder() {
  const s = S.data.settings || {}, emails = typeof ADMIN_EMAILS !== 'undefined' ? ADMIN_EMAILS.map(e => str(e).toLowerCase()) : [];
  const rank = (a) => { const k = nameKey(a.name); if (k && k === nameKey(s.advisorName)) return 0; if (k && k === nameKey(s.advisor2Name)) return 1; const i = emails.indexOf(a.email); return i >= 0 ? 2 + i : 50; };
  return evAdvisors().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
function evOwner(e) {
  if (!e) return '';
  if (str(e.by)) return e.by;
  const k = nameKey(e.evaluator);
  const a = k ? evAdvisors().find(x => nameKey(x.name) === k) : null;
  return a ? a.uid : '';
}
const evOwnerName = (e) => !e ? '' : str(e.byName) || str(e.evaluator) || ((evAdvisors().find(a => a.uids.includes(evOwner(e))) || {}).name || 'An Advisor');
const evMine = (e) => !!e && !!S.me && (!evOwner(e) || evOwner(e) === S.me.uid);
// Unbiased: another Advisor's marks and comments stay hidden from me until I have published my own evaluation of that person.
function evBlind(e) {
  if (!e || !S.me || evMine(e)) return false;
  const mine = S.data.evaluations.find(x => x.term === e.term && evOwner(x) === S.me.uid
    && (e.memberUid ? x.memberUid === e.memberUid : !x.memberUid && nameKey(x.memberName) === nameKey(e.memberName)));
  return !(mine && mine.status === 'published');
}
const evShowScore = (e) => !!e && typeof e.overall === 'number' && !evBlind(e) && (evMine(e) || evLocked(e));
const evStatusChip = (e) => { const s = e ? EV_STATUS[e.status] || EV_STATUS.draft : ['chip-draft', 'Not started']; return `<span class="chip ${s[0]}">${s[1]}</span>`; };
// Final and published evaluations are locked: they keep the items and attendance they were finished with.
const evLocked = (e) => !!e && (e.status === 'final' || e.status === 'published');
const evIsRating = (v) => [1, 2, 3, 4, 5].includes(v);

function cleanEvalItem(x) {
  if (!x || typeof x !== 'object') return null;
  const label = str(x.label).replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!label) return null;
  return { id: EV_ITEM_ID.test(str(x.id)) ? x.id : 'it-' + rid(), for: str(x.for).trim().slice(0, 60) || '*', label, ref: str(x.ref).trim().slice(0, 40), hint: str(x.hint).trim().slice(0, 300) };
}
function evalItems() {
  const c = S.data.evalItems;
  const its = c && Array.isArray(c.items) ? c.items.map(cleanEvalItem).filter(Boolean) : [];
  return its.length ? its : DEFAULT_EVAL_ITEMS;
}
function itemsForRole(role, items = evalItems()) {
  const k = posKey(role);
  const own = items.filter(i => i.for !== '*' && i.for !== '?' && posKey(i.for) === k);
  return [...items.filter(i => i.for === '*'), ...(own.length ? own : items.filter(i => i.for === '?'))];
}
const evItemSnap = (items) => items.map(i => ({ id: i.id, for: i.for, label: i.label, ref: i.ref || '', hint: i.hint || '' }));
// A locked evaluation is shown with the items it was rated on; a draft with today's items.
const evItemsOf = (e) => evLocked(e) && arr(e.items).length ? arr(e.items).map(cleanEvalItem).filter(Boolean) : itemsForRole(e.memberRole);
function evalOverall(scores, items) {
  const vals = items.map(i => (scores || {})[i.id]).filter(evIsRating);
  const avg = vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length * 10) / 10 : null;
  return { avg, rated: vals.length, total: items.length };
}
const evScore = (x) => typeof x === 'number' ? x.toFixed(1) : '—';

/* ---------------- lookups ---------------- */
const evCurrentTerm = () => str((S.data.settings || {}).termLabel).trim();
function evalTerms() {
  const t = new Set(S.data.evaluations.map(e => str(e.term)).filter(Boolean));
  if (evCurrentTerm()) t.add(evCurrentTerm());
  // Earlier terms (past records): those with a start date in Club settings, and any the Advisor adds.
  const ts = (S.data.settings || {}).termStarts;
  if (ts && typeof ts === 'object') Object.keys(ts).forEach(k => { if (str(k).trim()) t.add(str(k).trim()); });
  arr(S.evExtraTerms).forEach(k => t.add(k));
  return [...t].sort().reverse();
}
// A name-only record: someone no longer on the committee (past records). No uid, never published.
const evNameOnly = (e) => !!e && e.nameOnly === true;
const evalTerm = () => { const ts = evalTerms(); return S.evTerm && ts.includes(S.evTerm) ? S.evTerm : evCurrentTerm() || ts[0] || ''; };
const evalById = (id) => S.data.evaluations.find(e => e.id === id) || null;
const evalPrivOf = (id) => arr(S.data.evalPrivate).find(p => p.id === id) || null;
// Each Advisor's evaluation of a member for a term (the shared older ones count as mine).
const evalsFor = (term, uid) => S.data.evaluations.filter(e => e.term === term && e.memberUid === uid);
const evalFor = (term, uid) => evalsFor(term, uid).find(evMine) || null;
// A former committee member with view-only access, by uid (formers/{email}.uid, 5-admin.js): they can see their results.
const evFormerByUid = (uid) => (uid ? arr(S.data.formers).find(f => str(f.uid) === uid) : null) || null;
const evPersonByUid = (uid) => { const m = memberByUid(uid); if (m) return m; const f = evFormerByUid(uid); return f ? { id: f.uid, name: f.name, role: f.role, email: f.id || f.email, studentId: '', former: f } : null; };
// One evaluation per member, term and Advisor, so starting twice never makes two.
const evalDocId = (term, uid, by) => `${str(term).replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40)}__${uid}${by ? '__' + by : ''}`;
const evRecLabel = (p) => (p && EVAL_RECS[p.recommendation]) || '';
const evRoleRank = (r) => (ALL_ROLES.indexOf(r) + 1) || 99;
// Committee order: current committee list first, then by position and name.
function evSorted(list) {
  const order = new Map(committeeSorted().map((m, i) => [m.id, i]));
  const at = (e) => order.has(e.memberUid) ? order.get(e.memberUid) : 999;
  return list.slice().sort((a, b) => at(a) - at(b) || evRoleRank(a.memberRole) - evRoleRank(b.memberRole) || str(a.memberName).localeCompare(str(b.memberName)));
}

/* ---------------- attendance evidence ---------------- */
// Committee-meeting attendance from the minutes, matched by uid (else by name), from the term's
// start date up to the next term's start, so a re-elected member's next term isn't counted here.
function evTermWindow(term) {
  const s = S.data.settings || {};
  const since = termStartOf(term);
  const starts = Object.values(s.termStarts && typeof s.termStarts === 'object' ? s.termStarts : {}).filter(v => EV_ISO.test(str(v)));
  return { since, until: since ? starts.filter(v => v > since).sort()[0] || '' : '' };
}
function evCountAtt(docs, uid, name, since, until) {
  const k = nameKey(name);
  const recs = docs.filter(d => d && d.type === 'minutes' && meetingTypeOf((d.body || {}).meetingType).committee)
    .map(d => { const att = arr((d.body || {}).attendance).filter(x => x && typeof x === 'object'); return { d, a: (uid && att.find(x => x.uid === uid)) || (k && att.find(x => nameKey(x.name) === k)) }; })
    .filter(x => x.a && (!since || str(x.d.body.date) >= since) && (!until || str(x.d.body.date) < until))
    .map(x => ({ id: x.d.id, title: str(x.d.title), date: str(x.d.body.date), status: ['present', 'apology', 'absent'].includes(x.a.status) ? x.a.status : 'present', approved: x.d.status === 'approved' }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const c = { present: 0, apology: 0, absent: 0 };
  let run = 0, maxRun = 0;
  recs.forEach(r => { c[r.status]++; run = r.status === 'absent' ? run + 1 : 0; maxRun = Math.max(maxRun, run); });
  return { recs, since, until, total: recs.length, ...c, maxRun };
}
function evAttendance(uid, name, term) {
  const w = evTermWindow(term);
  return evCountAtt(S.data.documents, uid, name, w.since, w.until);
}
// A locked evaluation keeps the attendance it was finished with; drafts use the live count.
function evalAtt(e) {
  const a = evLocked(e) && e.att && typeof e.att === 'object' ? e.att : null;
  if (a) return { recs: [], since: str(a.since), until: str(a.until), total: num(a.total), present: num(a.present), apology: num(a.apology), absent: num(a.absent), maxRun: num(a.maxRun), saved: true };
  return evAttendance(e.memberUid, e.memberName, e.term);
}
const evAttSnap = (a) => ({ since: a.since, until: a.until, total: a.total, present: a.present, apology: a.apology, absent: a.absent, maxRun: a.maxRun });
const evAttLine = (a) => a.total ? `${a.present} of ${a.total} committee meetings present${a.apology ? `, ${a.apology} with apology` : ''}${a.absent ? `, ${a.absent} absent` : ''}` : 'No committee minutes yet';
function evAttFlags(a) {
  const f = [];
  if (a.maxRun >= 3) f.push('3 meetings in a row absent without apology (Art. 7.3.3)');
  if (a.absent + a.apology > 5) f.push('missed more than 5 meetings (Art. 15.1.1)');
  return f;
}

/* ---------------- list (Advisor) ---------------- */
function renderEvalList() {
  const term = evalTerm(), cur = evCurrentTerm(), terms = evalTerms();
  const evs = S.data.evaluations.filter(e => e.term === term);
  const isCur = !!term && term === cur;
  const me = S.me.uid, others = evAdvisors().filter(a => !a.uids.includes(me));
  // One row per person: the committee (this term), then anyone else with an evaluation this term.
  const people = new Map();
  (isCur ? committeeSorted() : []).forEach(m => people.set('u:' + m.id, { m, uid: m.id, name: m.name, role: m.role, list: [] }));
  evSorted(evs).forEach(e => {
    const key = e.memberUid ? 'u:' + e.memberUid : 'n:' + nameKey(e.memberName);
    if (!people.has(key)) people.set(key, { m: null, uid: e.memberUid, name: e.memberName, role: e.memberRole, list: [] });
    people.get(key).list.push(e);
  });
  const all = [...people.values()];
  const mineOf = (p) => p.list.find(evMine) || null;
  const mine = all.map(mineOf).filter(Boolean);
  const done = mine.filter(evLocked);
  const scored = done.filter(e => typeof e.overall === 'number');
  const avg = scored.length ? Math.round(scored.reduce((a, e) => a + e.overall, 0) / scored.length * 10) / 10 : null;
  const slot = (e, label, btn) => `<div class="ev-slot"><span class="ev-who">${esc(label)}</span>${evShowScore(e) ? `<span class="ev-score" title="${esc(evalBand(e.overall))}">${e.overall.toFixed(1)}</span>` : e && evBlind(e) ? `<span class="ev-hidden" title="Hidden until you publish your own evaluation">${ic('lock', 12)} hidden</span>` : ''}${evStatusChip(e)}${btn}</div>`;
  const row = (p) => {
    const e = mineOf(p), first = e || p.list[0];
    const att = first ? evalAtt(first) : evAttendance(p.uid, p.name, term), flags = evAttFlags(att);
    const nameOnly = !p.uid, gone = !p.m && !!p.uid && !memberByUid(p.uid), viewOnly = gone && !!evFormerByUid(p.uid);
    const theirs = p.list.filter(x => !evMine(x));
    const pubs = p.list.filter(x => x.status === 'published');
    const vis = !p.uid || nameOnly ? '' : evSummaryOf(term, p.uid) ? ' · member sees the result'
      : pubs.length ? ` · member sees it once ${esc(evWaitingFor(pubs[0], pubs).join(' and ') || 'every Advisor')} publishes` : '';
    const mineBtn = e ? `<button class="btn btn-ghost btn-sm" data-act="ev-open" data-id="${esc(e.id)}">${evLocked(e) ? 'Open' : 'Continue'}</button>`
      : p.m ? `<button class="btn btn-primary btn-sm" data-act="ev-start" data-uid="${esc(p.m.id)}">Start</button>`
      : `<button class="btn btn-primary btn-sm" data-act="ev-start-past" data-uid="${esc(p.uid)}" data-name="${esc(p.name)}" data-role="${esc(p.role)}">Start</button>`;
    return `<div class="li ev-row"><span class="role-ic" style="width:34px;height:34px">${roleIcon(p.role, 15)}</span>
      <div class="li-main"><div class="li-title">${esc(p.name)}</div><div class="li-sub" style="white-space:normal">${esc(p.role)}${nameOnly ? ' · name only' : viewOnly ? ' · former committee, view only' : gone ? ' · not on the committee now' : ''} · ${esc(evAttLine(att))}${flags.length ? ` · <span class="warn-txt">${esc(flags.join('; '))}</span>` : ''}${vis}</div></div>
      <div class="li-side ev-slots">${slot(e, 'Yours', mineBtn)}
        ${(theirs.length ? theirs : others.map(() => null)).map((x, i) => slot(x, x ? evOwnerName(x) : others[i].name, x ? `<button class="btn btn-ghost btn-sm" data-act="ev-open" data-id="${esc(x.id)}">View</button>` : '<span class="ev-btn-gap"></span>')).join('')}</div></div>`;
  };
  const termCtl = (terms.length > 1
    ? `<div class="field" style="margin:0;min-width:160px"><label for="ev-term">Term</label><select class="input" id="ev-term" data-change="ev-term">${terms.map(t => `<option value="${esc(t)}" ${t === term ? 'selected' : ''}>${esc(t)}${t === cur ? ' (current)' : ''}</option>`).join('')}</select></div>`
    : `<div><div class="label">Term</div><div class="ev-big" style="font-size:22px">${esc(term)}</div></div>`)
    + `<div style="align-self:flex-end"><button class="btn btn-ghost btn-sm" data-act="ev-add-term">${ic('plus', 14)} Earlier term</button></div>`;
  const pastBar = term && !isCur ? `<div class="notice info" style="margin-bottom:16px">${ic('clock', 17)}<div><b>Earlier term (past record).</b> Add the people to record for ${esc(term)}. Someone in the Hub (on the committee now, or former committee with view-only access) can see your evaluation once you publish it; a name-only record, for someone who has left the Hub, stays with the Advisors and is never published.
      <div class="row row-wrap" style="margin-top:10px"><button class="btn btn-primary btn-sm" data-act="ev-past-member">${ic('userPlus', 14)} Someone in the Hub</button><button class="btn btn-ghost btn-sm" data-act="ev-past-name">${ic('user', 14)} Someone who has left</button></div></div></div>` : '';
  const theirStats = others.map(a => { const l = evs.filter(e => a.uids.includes(evOwner(e))); return `<div><div class="label">${esc(a.name)}</div><div class="ev-big" style="font-size:22px">${l.filter(evLocked).length} <span class="muted" style="font-size:15px">finished · ${l.filter(e => e.status === 'published').length} published</span></div></div>`; }).join('');
  return pageHead('Evaluations', 'Each Advisor rates each committee member for the term, 1 to 5 on each item, and publishes their own evaluation when it’s ready. You see the other Advisor’s marks once you have published your own. The member sees the result once both Advisors have published: only the average score and the comments as word clouds, never each Advisor’s marks, who wrote what, or your recommendation.',
    `<button class="btn btn-ghost" data-act="nav" data-view="evalitems">${ic('list', 16)} Evaluation items</button><button class="btn btn-ghost" data-act="ev-move" ${evs.some(evMine) ? '' : 'disabled'}>${ic('swap', 16)} Move to another term</button><button class="btn btn-ghost" data-act="ev-summary" ${evs.length ? '' : 'disabled'}>${ic('printer', 16)} Term summary</button>`) + `
    ${!term ? `<div class="notice" style="margin-bottom:16px">${ic('alert', 17)}<div><b>No term set yet.</b> The term is set when you import the committee sheet. <button class="link-btn" data-act="nav" data-view="members">Go to Manage members</button></div></div>` : ''}
    ${isCur && !S.data.members.length ? `<div class="notice info" style="margin-bottom:16px">${ic('users', 17)}<div><b>No one on the committee yet.</b> People appear here once they’ve joined the Hub. <button class="link-btn" data-act="nav" data-view="members">Go to Manage members</button></div></div>` : ''}
    ${pastBar}${term ? `<div class="card" style="margin-bottom:16px"><div class="card-body ev-top">
      ${termCtl}
      <div><div class="label">Yours finished</div><div class="ev-big" style="font-size:22px">${done.length} <span class="muted" style="font-size:15px">of ${all.length} · ${mine.filter(e => e.status === 'published').length} published</span></div></div>
      <div><div class="label">Your average (finished)</div><div class="ev-big" style="font-size:22px">${evScore(avg)}</div>${avg != null ? `<div class="small muted">${esc(evalBand(avg))}</div>` : ''}</div>
      ${theirStats}
    </div></div>
    <div class="card"><div class="list">${all.map(row).join('') || emptyState('star', 'No evaluations for this term', isCur ? 'Committee members appear here once they’ve joined the Hub.' : 'Add the people to record for this term.')}</div></div>` : ''}
    <div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Rating scale</h3><div class="sub">The overall score is the average of the items, and its band uses the same words</div></div></div>
      <div class="card-body"><div class="scale-list">${[5, 4, 3, 2, 1].map(v => `<div><span class="ev-pill on" aria-hidden="true">${v}</span>${esc(EVAL_SCALE[v])}<span class="muted small">${v === 5 ? '4.5 and above' : v === 1 ? 'below 1.5' : `${v - 0.5} to ${(v + 0.4).toFixed(1)}`}</span></div>`).join('')}</div>
      <p class="small muted" style="margin:12px 0 0">Attendance comes from the minutes of committee meetings in the Hub, counted from the start of the term.</p></div></div>`;
}

/* ---------------- one evaluation (Advisor) ---------------- */
function evPrivDraft(id) {
  const p = evalPrivOf(id) || {};
  return { recommendation: EVAL_RECS[p.recommendation] ? p.recommendation : '', recNote: str(p.recNote) };
}
function openEval(id) {
  const e = evalById(id); if (!e) return toast('That evaluation no longer exists.', true);
  S.ev = { id, draft: clone(e), privDraft: evPrivDraft(id), dirty: false, base: e.updatedAt || 0 };
  S.view = 'eval'; S.navOpen = false; closeModal(); render(); window.scrollTo(0, 0);
}
function evDirty() {
  if (!S.ev || S.ev.dirty) return;
  S.ev.dirty = true;
  const b = $('[data-ev-save]');
  if (b) { b.classList.remove('btn-ghost'); b.classList.add('btn-primary'); b.innerHTML = `${ic('check', 16)} ${esc(b.dataset.evSave || 'Save changes')}`; }
}

// The same person's evaluations for the same term (one per Advisor).
const evSiblings = (e) => S.data.evaluations.filter(x => x.term === e.term && (e.memberUid ? x.memberUid === e.memberUid : !x.memberUid && nameKey(x.memberName) === nameKey(e.memberName)));
// One tab per Advisor (Advisor 1, Advisor 2), each with that Advisor's evaluation or none yet; an older shared one gets its own tab.
function evTabs(e) {
  const sib = evSiblings(e), used = new Set();
  const tabs = evAdvisorOrder().map((a, i) => { const x = sib.find(y => !used.has(y.id) && a.uids.includes(evOwner(y))) || null; if (x) used.add(x.id); return { key: a.uid, n: i + 1, name: a.name, ev: x, me: !!S.me && a.uids.includes(S.me.uid) }; });
  sib.filter(x => !used.has(x.id)).forEach(x => tabs.push({ key: 'x:' + x.id, n: 0, name: evOwnerName(x) || 'Shared', ev: x, me: evMine(x) }));
  return tabs;
}
// "Advisor 1: Dr. Aminah Yusof" on one line; on a phone two short lines.
const evTabLabel = (t, dot) => `<span class="ev-dot ${dot}" aria-hidden="true"></span><span class="ev-tab-t">${t.n ? `<span class="ev-tab-k">Advisor ${t.n}<span class="ev-tab-c">:</span></span> ` : ''}<span class="ev-tab-n">${esc(t.name)}${t.me ? ' (you)' : ''}</span></span>`;
const evDot = (x) => !x ? 'none' : x.status === 'published' ? 'pub' : x.status === 'final' ? 'fin' : 'dft';
function evTabsHtml(tabs, cur) {
  return `<div class="tabs ev-tabs" role="tablist" aria-label="Evaluations by Advisor">${tabs.map(t => `<button class="tab ${t.key === cur ? 'on' : ''}" role="tab" aria-selected="${t.key === cur}" data-act="ev-tab" data-key="${esc(t.key)}">${evTabLabel(t, evDot(t.ev))}${t.ev && evLocked(t.ev) && evShowScore(t.ev) ? ` <span class="ev-tab-score">${t.ev.overall.toFixed(1)}</span>` : t.ev && evBlind(t.ev) ? ` <span class="ev-tab-lock">${ic('lock', 12)}</span>` : ''}</button>`).join('')}</div>`;
}
// Another Advisor's evaluation while mine isn't final: its status only, so mine stays my own view.
function renderEvalBlind(e) {
  const m = memberByUid(e.memberUid), tabs = evTabs(e), mine = tabs.find(t => t.me);
  return `
  <div class="doc-top"><button class="link-btn small" data-act="nav" data-view="evaluations">${ic('chevL', 14)} Evaluations</button></div>
  <div class="page-head" style="margin-bottom:14px"><div style="min-width:0">
    <div class="row row-wrap" style="gap:8px;margin-bottom:6px"><span class="kind-tag">Term ${esc(e.term)}</span><span class="kind-tag">${esc(evOwnerName(e))}</span>${evStatusChip(e)}</div>
    <h1>${esc(e.memberName)}</h1>
    <p style="overflow-wrap:anywhere">${esc(e.memberRole)}${evNameOnly(e) ? ' · name only' : m ? '' : ' · not on the committee now'}</p>
  </div></div>
  ${evTabsHtml(tabs, (tabs.find(t => t.ev && t.ev.id === e.id) || {}).key)}
  <div class="card ev-blind">${emptyState('lock', `${esc(evOwnerName(e))}’s marks are hidden for now`, `So each evaluation is your own, you see ${esc(callName(evOwnerName(e)))}’s ratings and comments once you have published your own evaluation of ${esc(e.memberName)}.`)}
    ${mine ? `<div class="card-body" style="text-align:center;padding-top:0"><button class="btn btn-primary" data-act="ev-tab" data-key="${esc(mine.key)}">${mine.ev ? 'Go to my evaluation' : ic('plus', 16) + ' Start my evaluation'}</button></div>` : ''}</div>`;
}
// A tab with no evaluation from that Advisor yet: who it is, and (for me) a way to start.
function renderEvalEmptyTab(anchor, tab) {
  const m = memberByUid(anchor.memberUid);
  return `
  <div class="doc-top"><button class="link-btn small" data-act="nav" data-view="evaluations">${ic('chevL', 14)} Evaluations</button></div>
  <div class="page-head" style="margin-bottom:14px"><div style="min-width:0">
    <div class="row row-wrap" style="gap:8px;margin-bottom:6px"><span class="kind-tag">Term ${esc(anchor.term)}</span>${evStatusChip(null)}</div>
    <h1>${esc(anchor.memberName)}</h1>
    <p style="overflow-wrap:anywhere">${esc(anchor.memberRole)}${evNameOnly(anchor) ? ' · name only' : m ? '' : ' · not on the committee now'}</p>
  </div></div>
  ${evTabsHtml(evTabs(anchor), tab.key)}
  <div class="card">${emptyState('star', tab.me ? 'You haven’t started your evaluation yet' : `${esc(tab.name)} hasn’t started an evaluation yet`,
    tab.me ? `Your evaluation of ${esc(anchor.memberName)} for ${esc(anchor.term)} is your own: you publish it when it’s ready.` : `Each Advisor writes and publishes their own. ${esc(anchor.memberName)} sees the average of the published ones, never who gave which marks.`)}
    ${tab.me ? `<div class="card-body" style="text-align:center;padding-top:0"><button class="btn btn-primary" data-act="ev-tab-start">${ic('plus', 16)} Start my evaluation</button></div>` : ''}</div>`;
}
function renderEvalPage() {
  const e = S.ev && evalById(S.ev.id);
  if (!e) { S.ev = null; S.view = 'evaluations'; return renderEvalList(); }
  if (S.ev.empty) { const t = evTabs(e).find(x => x.key === S.ev.empty && !x.ev); if (t) return renderEvalEmptyTab(e, t); S.ev.empty = null; }
  if (evBlind(e)) return renderEvalBlind(e);
  if (!S.ev.dirty) { S.ev.draft = clone(e); S.ev.privDraft = evPrivDraft(e.id); S.ev.base = e.updatedAt || 0; }
  const own = evMine(e);
  const locked = evLocked(e) || !own, ed = !locked;
  const D = locked ? e : S.ev.draft, R = S.ev.privDraft;
  const items = locked ? evItemsOf(e) : itemsForRole(D.memberRole);
  const scores = D.scores || {};
  const ov = evalOverall(scores, items);
  const live = evAttendance(e.memberUid, D.memberName, e.term);
  const att = locked ? evalAtt(e) : live, flags = evAttFlags(att);
  const m = memberByUid(e.memberUid);
  const nameOnly = evNameOnly(e), past = !!evCurrentTerm() && e.term !== evCurrentTerm();
  const moved = ed && m && !past && (m.role !== D.memberRole || m.name !== D.memberName);
  const acts = [`<button class="btn btn-ghost" data-act="ev-preview">${ic('printer', 16)} Preview & PDF</button>`];
  if (!own) { /* another Advisor's evaluation: read only */ }
  else if (e.status === 'draft' || !EV_STATUS[e.status]) {
    acts.push(`<button class="btn ${S.ev.dirty ? 'btn-primary' : 'btn-ghost'}" data-act="ev-save" data-ev-save="Save changes">${ic('check', 16)} ${S.ev.dirty ? 'Save changes' : 'Saved'}</button>`);
    acts.push(`<button class="btn btn-approve" data-act="ev-final">${ic('lock', 16)} Mark as final</button>`);
  } else if (e.status === 'final') {
    acts.push(`<button class="btn btn-ghost" data-act="ev-draft">${ic('edit', 16)} Edit again</button>`);
    if (!nameOnly) acts.push(`<button class="btn btn-approve" data-act="ev-publish">${ic('send', 16)} Publish to member</button>`);
  } else acts.push(`<button class="btn btn-ghost" data-act="ev-unpublish">${ic('undo', 16)} Unpublish</button>`);
  const tabs = evTabs(e), curTab = (tabs.find(t => t.ev && t.ev.id === e.id) || {}).key;
  const area = (k, label, o = {}) => ed
    ? `<div class="field full"><label for="ev_${k}">${label}</label><textarea class="input" id="ev_${k}" data-evbind="${k}" rows="${o.rows || 3}" maxlength="${o.max || 3000}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>${esc(str(D[k]))}</textarea></div>`
    : `<div class="field full"><span class="label">${label}</span><div class="ro-val prose-ro">${str(D[k]) ? esc(D[k]) : '<span class="muted">—</span>'}</div></div>`;
  const inp = (k, label, o = {}) => ed
    ? `<div class="field"><label for="ev_${k}">${label}</label><input class="input" id="ev_${k}" data-evbind="${k}" type="${o.type || 'text'}" value="${esc(str(D[k]))}" maxlength="80"></div>`
    : `<div class="field"><span class="label">${label}</span><div class="ro-val">${str(D[k]) ? esc(o.type === 'date' ? longDate(D[k]) : D[k]) : '<span class="muted">—</span>'}</div></div>`;
  const ownerNote = !own ? `<div class="notice" style="margin-bottom:14px">${ic('lock', 17)}<div><b>${esc(evOwnerName(e))}’s evaluation</b>${e.status === 'published' ? `, published to ${esc(e.memberName)}${e.publishedAt ? ' on ' + esc(fmtStamp(e.publishedAt)) : ''}` : e.status === 'final' ? ', final, not published yet' : ', a draft'}. Only ${esc(callName(evOwnerName(e)))} can change, publish or delete it; you can read it and print it.</div></div>` : '';
  const statusNote = !own ? ownerNote : nameOnly
    ? `<div class="notice info" style="margin-bottom:14px">${ic('lock', 17)}<div><b>Name-only record</b> for someone no longer on the committee (term ${esc(e.term)}). It stays with the Advisors and can’t be published.${e.status === 'final' ? ' Final: locked, and prints without the DRAFT watermark.' : ''}</div></div>`
    : e.status === 'final'
    ? `<div class="notice info" style="margin-bottom:14px">${ic('lock', 17)}<div><b>Final.</b> Locked, and prints without the DRAFT watermark. Press <b>Publish to member</b> when you’re ready; you don’t wait for the other Advisor. ${esc(e.memberName)} sees the result once every Advisor has published: the <b>average score</b> and the comments as word clouds, never each Advisor’s marks or who wrote what. Publishing also shows you the other Advisor’s marks once theirs is published. Or <b>Edit again</b> to change it.</div></div>`
    : e.status === 'published'
      ? `<div class="notice info" style="margin-bottom:14px">${ic('check', 17)}<div><b>Published${e.publishedAt ? ` on ${esc(fmtStamp(e.publishedAt))}` : ''}.</b> ${evSummaryOf(e.term, e.memberUid) ? `${esc(e.memberName)} sees the result: the average score of the Advisors’ evaluations and the comments as word clouds, without your name or recommendation.` : `${esc(e.memberName)} sees the result once ${esc(evWaitingFor(e, evPublishedAfter(e, 'publish', num(e.publishedAt))).join(' and ') || 'the other Advisor')} publishes too.`} Unpublish it first to make changes.${evCanSeeAs(e) ? `<div class="row row-wrap" style="margin-top:8px"><button class="btn btn-ghost btn-sm" data-act="ev-see-as" data-id="${esc(e.id)}">${ic('eye', 14)} See what ${esc(callName(e.memberName))} sees</button></div>` : ''}</div></div>`
      : '';
  const privBtn = locked && own ? `<div style="margin-top:12px"><button class="btn ${S.ev.dirty ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="ev-save" data-ev-save="Save recommendation">${ic('check', 14)} ${S.ev.dirty ? 'Save recommendation' : 'Saved'}</button></div>` : '';
  return `
  <div class="doc-top"><button class="link-btn small" data-act="nav" data-view="evaluations">${ic('chevL', 14)} Evaluations</button></div>
  <div class="page-head" style="margin-bottom:14px"><div style="min-width:0">
    <div class="row row-wrap" style="gap:8px;margin-bottom:6px"><span class="kind-tag">Term ${esc(e.term)}</span>${own ? '' : `<span class="kind-tag">${esc(evOwnerName(e))}</span>`}${evStatusChip(e)}</div>
    <h1>${esc(D.memberName)}</h1>
    <p style="overflow-wrap:anywhere">${esc(D.memberRole)}${D.memberEmail ? ' · ' + esc(D.memberEmail) : ''}${nameOnly ? ' · name only' : m ? '' : ' · not on the committee now'}${past ? ' · earlier term' : ''} · last saved ${esc(fmtStamp(e.updatedAt))}</p>
  </div><div class="page-actions">${acts.join('')}</div></div>
  ${tabs.length > 1 ? evTabsHtml(tabs, curTab) : ''}
  ${statusNote}
  ${moved ? `<div class="notice" style="margin-bottom:14px">${ic('alert', 17)}<div>The committee list now has <b>${esc(m.name)}</b> as <b>${esc(m.role)}</b>. This evaluation uses ${esc(D.memberName)}, ${esc(D.memberRole)}. <button class="link-btn" data-act="ev-sync">Use the committee list</button></div></div>` : ''}
  <div class="stack doc-form">
  <section class="card doc-sec"><div class="card-head"><div><h3>Attendance</h3><div class="sub">${att.saved ? 'As it was when marked final. ' : ''}Committee meetings in the Hub’s minutes${att.since ? ` from ${esc(longDate(att.since))}` : ''}${att.until ? ` to before ${esc(longDate(att.until))}` : ''}</div></div></div>
    <div class="card-body">
      <div class="ev-att"><div><b>${att.present}</b><span>present</span></div><div><b>${att.apology}</b><span>with apology</span></div><div><b>${att.absent}</b><span>absent</span></div><div><b>${att.total}</b><span>meetings</span></div></div>
      ${flags.length ? `<div class="notice" style="margin-top:12px">${ic('alert', 17)}<div>${flags.map(f => esc(f[0].toUpperCase() + f.slice(1))).join('. ')}.</div></div>` : ''}
      ${!att.since && !att.saved ? `<p class="small muted" style="margin:10px 0 0">No start date for this term, so every committee meeting is counted. Add the date the term started when you import the committee sheet.</p>` : ''}
      ${live.recs.length ? `<div class="ev-meets">${live.recs.slice(-10).reverse().map(r => `<button class="li li-click" style="padding:8px 0" data-act="ev-minutes" data-id="${esc(r.id)}"><div class="li-main"><div class="li-title" style="font-size:13px">${esc(r.title)}</div><div class="li-sub">${esc(r.date ? fmtDate(r.date) : 'No date')}${r.approved ? '' : ' · minutes not approved yet'}</div></div><span class="chip ${r.status === 'present' ? 'chip-approved' : r.status === 'apology' ? 'chip-pending' : 'chip-rejected'}">${r.status === 'present' ? 'Present' : r.status === 'apology' ? 'Apology' : 'Absent'}</span></button>`).join('')}</div>`
        : `<p class="small muted" style="margin:10px 0 0">No committee minutes with ${esc(D.memberName)} in the attendance list yet.</p>`}
    </div></section>
  <section class="card doc-sec"><div class="card-head"><div><h3>Ratings</h3><div class="sub">1 = ${esc(EVAL_SCALE[1])} · 3 = ${esc(EVAL_SCALE[3])} · 5 = ${esc(EVAL_SCALE[5])}</div></div>
    <div class="ev-overall" aria-live="polite"><b>${evScore(ov.avg)}</b><span>${ov.avg != null ? esc(evalBand(ov.avg)) : 'Overall'}<br><span class="muted">${ov.rated} of ${ov.total} rated</span></span></div></div>
    <div class="card-body">${items.map((it, i) => {
      const v = scores[it.id];
      return `<div class="ev-item"><div class="ev-q"><b>${i + 1}. ${esc(it.label)}</b>${it.ref ? ` <span class="ev-ref">${esc(refLabel(it.ref))}</span>` : ''}${it.for !== '*' ? ` <span class="ev-ref pos">${esc(it.for === '?' ? 'Position' : it.for)}</span>` : ''}${it.hint ? `<div class="small muted">${esc(it.hint)}</div>` : ''}</div>
        <div class="ev-rate" role="radiogroup" aria-label="${esc(it.label)}">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="ev-pill ${v === n ? 'on' : ''}" role="radio" aria-checked="${v === n}" title="${esc(EVAL_SCALE[n])}" ${ed ? `data-act="ev-rate" data-item="${esc(it.id)}" data-v="${n}"` : 'disabled'}>${n}</button>`).join('')}<span class="ev-word">${v ? esc(EVAL_SCALE[v]) : 'Not rated'}</span></div></div>`;
    }).join('')}</div></section>
  <section class="card doc-sec"><div class="card-head"><div><h3>Comments</h3><div class="sub">On the member’s copy, which they see once you publish it</div></div></div>
    <div class="card-body"><div class="form-grid">
      ${area('strengths', 'Strengths', { ph: 'What they did well this term, with an example' })}
      ${area('improvements', 'Areas to improve', { ph: 'One or two specific things to work on' })}
      ${area('comments', 'Advisor’s comments', { ph: 'Optional: advice, thanks, goals for next term' })}
    </div></div></section>
  <section class="card doc-sec"><div class="card-head"><div><h3>Recommendation</h3><div class="sub">Private to the Advisors. Only on the Advisor copy and the term summary, never on the member’s copy.${own ? ' You can change it any time' : ''}</div></div></div>
    <div class="card-body">${own ? `<div class="rec-list" role="radiogroup" aria-label="Recommendation">${Object.entries(EVAL_RECS).map(([k, l]) => `<button type="button" class="rec-opt ${R.recommendation === k ? 'on' : ''}" role="radio" aria-checked="${R.recommendation === k}" data-act="ev-rec" data-v="${k}"><span class="dot"></span>${esc(l)}</button>`).join('')}</div>
      <div class="form-grid" style="margin-top:10px"><div class="field full"><label for="ev_recNote">Note (optional)</label><textarea class="input" id="ev_recNote" data-evpbind="recNote" rows="2" maxlength="1000" placeholder="e.g. suggested position, follow-up date">${esc(R.recNote)}</textarea></div></div>${privBtn}`
      : `<div class="ro-val">${esc(EVAL_RECS[R.recommendation] || '—')}</div>${R.recNote ? `<div class="ro-val prose-ro" style="margin-top:6px">${esc(R.recNote)}</div>` : ''}`}</div></section>
  <section class="card doc-sec"><div class="card-head"><div><h3>Evaluated by</h3><div class="sub">Printed on the PDF. The signature line stays blank to sign by hand</div></div></div>
    <div class="card-body"><div class="form-grid">${inp('evaluator', 'Advisor’s name')}${inp('evalDate', 'Date', { type: 'date' })}</div>
    ${ed && !str(D.evalDate) ? `<p class="small muted" style="margin:8px 0 0">Left empty, the date is set to the day you mark it final.</p>` : ''}</div></section>
  </div>
  ${own ? `<div class="row row-wrap" style="margin-top:22px"><button class="btn btn-danger btn-sm" data-act="ev-delete">${ic('trash', 14)} Delete evaluation</button></div>` : ''}`;
}

// The member-visible document, with only the fields the rules allow.
function evMemberDoc(e, o = {}) {
  const v = { ...e, ...o };
  const t = (k, n) => str(v[k]).replace(/\s+/g, ' ').trim().slice(0, n);
  const scores = {};
  if (v.scores && typeof v.scores === 'object') Object.entries(v.scores).forEach(([k, x]) => { if (EV_ITEM_ID.test(k) && evIsRating(x)) scores[k] = x; });
  return {
    memberUid: str(v.memberUid), memberName: t('memberName', 80), memberRole: t('memberRole', 60), memberEmail: t('memberEmail', 120), studentId: t('studentId', 30),
    term: t('term', 40), scores, items: evItemSnap(arr(v.items).map(cleanEvalItem).filter(Boolean)).slice(0, EV_MAX_ITEMS), overall: typeof v.overall === 'number' ? v.overall : null,
    strengths: str(v.strengths).slice(0, 3000), improvements: str(v.improvements).slice(0, 3000), comments: str(v.comments).slice(0, 3000),
    evaluator: t('evaluator', 80), evalDate: EV_ISO.test(str(v.evalDate)) ? v.evalDate : '',
    status: EV_STATUS[v.status] ? v.status : 'draft', att: v.att && typeof v.att === 'object' ? evAttSnap(v.att) : null,
    createdAt: num(v.createdAt) || now(), updatedAt: num(v.updatedAt) || now(), finalAt: num(v.finalAt) || null, publishedAt: num(v.publishedAt) || null,
    ...(v.nameOnly === true ? { nameOnly: true } : {}),
    ...(str(v.by) ? { by: str(v.by).slice(0, 128), byName: t('byName', 80) } : {}),
    ...(str(v.movedFrom) ? { movedFrom: t('movedFrom', 40) } : {}),
  };
}
function evPrivOp(id) {
  const R = (S.ev && S.ev.id === id && S.ev.privDraft) || evPrivDraft(id);
  return { op: 'set', col: 'evalPrivate', id, data: { recommendation: EVAL_RECS[R.recommendation] ? R.recommendation : '', recNote: str(R.recNote).slice(0, 1000), updatedAt: now() } };
}
// Saves the draft (member part and recommendation together). A locked evaluation only saves the recommendation.
async function saveEval(extra = {}) {
  const e = evalById(S.ev && S.ev.id); if (!e) throw new Error('That evaluation no longer exists.');
  const ops = [];
  let data = null;
  if (!evMine(e)) throw new Error('This is the other Advisor’s evaluation.');
  if (!evLocked(e)) {
    const D = S.ev.draft, items = itemsForRole(D.memberRole);
    const scores = {};
    items.forEach(i => { const v = (D.scores || {})[i.id]; if (evIsRating(v)) scores[i.id] = v; });
    data = evMemberDoc(e, { ...D, memberUid: e.memberUid, term: e.term, status: e.status, scores, items, overall: evalOverall(scores, items).avg, updatedAt: now(), ...extra });
    ops.push({ op: 'set', col: 'evaluations', id: e.id, data });
  }
  ops.push(evPrivOp(e.id));
  await Backend.batch(ops);
  S.ev.dirty = false;
  if (data) S.ev.base = data.updatedAt;
}
// An older shared evaluation (or the same one open twice): don't silently overwrite a newer save.
async function evConflictOk(e) {
  if (!S.ev || !S.ev.dirty || !S.ev.base || !e.updatedAt || e.updatedAt === S.ev.base) return true;
  return confirmDialog({ title: 'Saved by someone else', body: `${esc(e.memberName)}’s evaluation was saved again at ${esc(fmtStamp(e.updatedAt))}, after you started editing. Save your version over it?`, confirm: 'Save mine', danger: true });
}

/* ---------------- PDFs ---------------- */
const EV_CSS = `.ev-head { text-align: center; line-height: 1.35; } .ev-head .b { font-size: 11.5pt; }
h1.t.ev { text-align: center; margin: 3mm 0 5mm; }
table.f.ev { margin-bottom: 4mm; } table.f.ev td, table.f.ev th { padding: 3pt 5pt; }
table.f.ev .hint { font-size: 8pt; color: #444; line-height: 1.25; margin-top: 1pt; }
table.f.cm td.lb { width: 34mm; font-weight: 700; } table.f.cm td.tx { height: 17mm; }
table.f.cm tr, table.f.ev tr { break-inside: avoid; }
.advc table.f.cm td.tx { height: 10mm; } .advc .hint { display: none; } .advc .signs { margin-top: 3mm !important; }
.scale { font-size: 8.5pt; margin: -2mm 0 3mm; }
table.sum { width: 100%; border-collapse: collapse; font-size: 8.6pt; }
table.sum th, table.sum td { border: 1px solid #000; padding: 3pt 4pt; vertical-align: top; text-align: left; }
table.sum th { font-weight: 700; background: #f0f0f0; } table.sum .c { text-align: center; }`;
// o.advisor adds attendance and the recommendation (o.priv); the member's copy never has them.
function evalSheet(e, o = {}) {
  const items = evItemsOf(e), sc = e.scores || {}, ov = evalOverall(sc, items);
  let adv = '';
  if (o.advisor) {
    const att = evalAtt(e), flags = evAttFlags(att), p = o.priv || {};
    adv = `<table class="f ev cm"><tr><td class="lb">Attendance</td><td>${esc(evAttLine(att))}${flags.length ? `<br><i>${esc(flags.join('; '))}</i>` : ''}</td></tr>
      <tr><td class="lb">Recommendation</td><td>${esc(evRecLabel(p) || '—')}${p.recNote ? `<div class="pre">${esc(p.recNote)}</div>` : ''}</td></tr></table>`;
  }
  return `<div class="${o.advisor ? 'advc' : ''}"><div class="ev-head"><div class="b">${esc(CLUB_FULL.toUpperCase())}</div><div>${esc(COLLEGE_NAME)}</div></div>
    <h1 class="t ev">COMMITTEE MEMBER EVALUATION${o.advisor ? ' (ADVISOR COPY)' : ''}</h1>
    <table class="f ev"><colgroup><col style="width:16%"><col style="width:36%"><col style="width:13%"><col></colgroup>
      <tr><td class="b">Name</td><td>${esc(e.memberName)}</td><td class="b">Term</td><td>${esc(e.term)}</td></tr>
      <tr><td class="b">Position</td><td>${esc(e.memberRole)}</td><td class="b">${e.studentId ? 'Student ID' : 'Email'}</td><td style="overflow-wrap:anywhere">${esc(e.studentId || e.memberEmail || '')}</td></tr></table>
    <p class="scale">Rating: 1 = ${EVAL_SCALE[1]} · 2 = ${EVAL_SCALE[2]} · 3 = ${EVAL_SCALE[3]} · 4 = ${EVAL_SCALE[4]} · 5 = ${EVAL_SCALE[5]}</p>
    <table class="f ev"><tr><th class="b c" style="width:9mm">No.</th><th class="b">Item</th><th class="b c" style="width:18mm">Rating</th></tr>
      ${items.map((it, i) => `<tr><td class="c">${i + 1}</td><td><b>${esc(it.label)}</b>${it.hint ? `<div class="hint">${esc(it.hint)}</div>` : ''}</td><td class="c big" style="vertical-align:middle">${evIsRating(sc[it.id]) ? sc[it.id] : ''}</td></tr>`).join('')}
      <tr><td colspan="2" class="r"><b>Overall (average of the items)</b>${ov.avg != null ? `: ${esc(evalBand(ov.avg))}` : ''}</td><td class="c big">${ov.avg != null ? ov.avg.toFixed(1) : ''}</td></tr></table>
    <table class="f ev cm"><tr><td class="lb">Strengths</td><td class="tx pre">${esc(e.strengths)}</td></tr>
      <tr><td class="lb">Areas to improve</td><td class="tx pre">${esc(e.improvements)}</td></tr>
      <tr><td class="lb">Advisor’s comments</td><td class="tx pre">${esc(e.comments)}</td></tr></table>${adv}
    <div class="signs" style="margin-top:5mm"><div><b>Evaluated by:</b><div class="line"></div>${esc(e.evaluator || '(Name)')}<br>Advisor of ${esc(CLUB_FULL)}<br>Date: ${e.evalDate ? esc(longDate(e.evalDate)) : '______________'}</div>
      <div><b>Acknowledged by:</b><div class="line"></div>${esc(e.memberName)}<br>${esc(e.memberRole)}<br>Date: ______________</div></div></div>`;
}
function evalPrintHTML(e, o = {}) {
  return printShell(`Evaluation - ${e.memberName} - ${e.term}${o.advisor ? ' (Advisor copy)' : ''}`, [evalSheet(e, o)], { watermark: !evLocked(e), css: EV_CSS });
}
function evalSummaryHTML(term) {
  const evs = evSorted(S.data.evaluations.filter(e => e.term === term));
  const seen = new Set(), common = [];
  [...evs.flatMap(evItemsOf), ...evalItems()].filter(i => i.for === '*').forEach(i => { if (!seen.has(i.id)) { seen.add(i.id); common.push(i); } });
  const sc = (e, id) => evIsRating((e.scores || {})[id]) ? e.scores[id] : '–';
  const posAvg = (e) => { const o = evalOverall(e.scores, evItemsOf(e).filter(i => i.for !== '*')); return o.avg != null ? (Number.isInteger(o.avg) ? o.avg : o.avg.toFixed(1)) : '–'; };
  const drafts = evs.filter(e => !evLocked(e)).length;
  const sheet = `<div class="ev-head"><div class="b">${esc(CLUB_FULL.toUpperCase())}</div><div>${esc(COLLEGE_NAME)}</div></div>
    <h1 class="t" style="text-align:center;margin:4mm 0 5mm">COMMITTEE EVALUATION SUMMARY, TERM ${esc(term)}</h1>
    <table class="sum"><thead><tr><th class="c">No.</th><th style="width:30mm">Name</th><th style="width:25mm">Position</th><th style="width:26mm">Advisor</th>${common.map(i => `<th class="c">${esc(i.label)}</th>`).join('')}<th class="c">Position duties</th><th class="c">Overall</th><th style="width:25mm">Rating</th><th>Attendance</th><th style="width:38mm">Recommendation</th><th class="c">Status</th></tr></thead>
    <tbody>${evs.map((e, n) => { const a = evalAtt(e); if (evBlind(e)) return `<tr><td class="c">${n + 1}</td><td><b>${esc(e.memberName)}</b></td><td>${esc(e.memberRole)}</td><td>${esc(evOwnerName(e))}</td><td colspan="${common.length + 3}" class="c"><i>Hidden until you publish your own evaluation of ${esc(e.memberName)}</i></td><td>${a.total ? `${a.present}/${a.total}` : '–'}${a.maxRun >= 3 ? ' *' : ''}</td><td>–</td><td class="c">${(EV_STATUS[e.status] || EV_STATUS.draft)[1]}</td></tr>`;
      return `<tr><td class="c">${n + 1}</td><td><b>${esc(e.memberName)}</b></td><td>${esc(e.memberRole)}</td><td>${esc(evOwnerName(e))}</td>${common.map(i => `<td class="c">${sc(e, i.id)}</td>`).join('')}<td class="c">${posAvg(e)}</td><td class="c"><b>${typeof e.overall === 'number' ? e.overall.toFixed(1) : '–'}</b></td><td>${esc(evalBand(e.overall))}</td><td>${a.total ? `${a.present}/${a.total}` : '–'}${a.maxRun >= 3 ? ' *' : ''}</td><td>${esc(evRecLabel(evalPrivOf(e.id)))}</td><td class="c">${(EV_STATUS[e.status] || EV_STATUS.draft)[1]}</td></tr>`; }).join('')}</tbody></table>
    <p class="scale" style="margin-top:3mm">Ratings 1 to 5: 1 = ${EVAL_SCALE[1]}, 3 = ${EVAL_SCALE[3]}, 5 = ${EVAL_SCALE[5]}. Attendance = committee meetings present / recorded in minutes${evs.some(e => evalAtt(e).maxRun >= 3) ? '; * = 3 in a row absent without apology (Art. 7.3.3)' : ''}.${drafts ? ` ${drafts} evaluation${drafts === 1 ? ' is' : 's are'} still a draft.` : ''} Confidential.</p>
    <div class="signs" style="grid-template-columns:1fr;margin-top:8mm"><div><b>Prepared by:</b><div class="line"></div>${esc(S.me.name || str((S.data.settings || {}).advisorName) || '(Name)')}<br>Advisor of ${esc(CLUB_FULL)}<br>Date: ${esc(longDate(todayStr()))}</div></div>`;
  return printShell(`Evaluation summary - ${term}`, [sheet], { landscape: true, css: EV_CSS });
}
// What prints for the open evaluation: the saved copy, plus unsaved edits while it's a draft.
const evViewOf = (e) => evLocked(e) || !S.ev || S.ev.id !== e.id ? e : { ...e, ...S.ev.draft, id: e.id, status: e.status, items: [] };
function openEvalPreview(copy = 'member') {
  const e = evalById(S.ev && S.ev.id); if (!e) return;
  // The member's copy: what the member will see, the average with the other published ones
  // (theirs only once mine is published) and the comments as word clouds, without any Advisor's name.
  const view = evViewOf(e);
  const others = evSiblings(e).filter(x => x.id !== e.id && x.status === 'published' && !evBlind(x));
  const sum = evBuildSummary([view, ...others], e);
  openPrintPreview(copy === 'advisor' ? evalPrintHTML(view, { advisor: true, priv: S.ev.privDraft }) : evSummaryPrintHTML(sum, { watermark: !evLocked(e) }), {
    title: 'Preview',
    top: `<div class="seg" role="tablist" style="margin-bottom:10px">${[['member', 'Member’s copy'], ['advisor', 'Your Advisor copy']].map(([k, l]) => `<button class="${copy === k ? 'on' : ''}" data-act="ev-copy" data-copy="${k}">${l}</button>`).join('')}</div>`,
    note: copy === 'member' ? `What the member will see once every Advisor has published: the average score and the comments as word clouds, with no Advisor’s name, attendance or recommendation.${sum.n === 1 ? ' This preview has only your evaluation in it so far.' : ''}` : 'Your own evaluation with the attendance and your recommendation. Keep it private.',
  });
}
const evLockedOfTerm = (term) => evSorted(S.data.evaluations.filter(e => e.term === term && evLocked(e)));
function openEvalSummary() {
  const term = evalTerm(); if (!term) return;
  const n = evLockedOfTerm(term).length;
  openPrintPreview(evalSummaryHTML(term), {
    title: `Term summary, ${esc(term)}`,
    top: n ? `<div class="row row-wrap" style="margin-bottom:10px"><button class="btn btn-subtle btn-sm" data-act="ev-all-copies">${ic('docs', 14)} Members’ copies instead</button></div>` : '',
    note: 'The summary includes your recommendations. Keep it private.',
  });
}
function openEvalAllCopies() {
  const term = evalTerm();
  // What each member sees: their results, once released. Left out while one of them is hidden from me (mine not published).
  const groups = new Map();
  S.data.evaluations.filter(e => e.term === term && e.status === 'published' && e.memberUid).forEach(e => { if (!groups.has(e.memberUid)) groups.set(e.memberUid, []); groups.get(e.memberUid).push(e); });
  const all = [...groups.values()].filter(l => evReleased(l, term)), ok = all.filter(l => !l.some(evBlind));
  if (!ok.length) return toast(all.length ? 'Publish your own evaluations first: the other Advisor’s are hidden until then.' : 'No member can see a result for this term yet: that happens once both Advisors have published.', true);
  const sums = evSorted(ok.map(l => l[0])).map(e => evBuildSummary(groups.get(e.memberUid), e));
  openPrintPreview(printShell(`Evaluations - ${term}`, sums.map(x => evSummarySheet(x)), { css: EV_CSS + EV_CLOUD_CSS }), {
    title: `Member copies, ${esc(term)}`,
    top: `<div class="row row-wrap" style="margin-bottom:10px"><button class="btn btn-subtle btn-sm" data-act="ev-summary">${ic('printer', 14)} Term summary instead</button></div>`,
    note: `One page per member (${sums.length}): what they see in the Hub, the average score and the comments as word clouds.${all.length > ok.length ? ` ${all.length - ok.length} left out until you publish your own evaluation of them.` : ''}`,
  });
}

/* ---------------- what the member sees: the average, and the comments as word clouds ---------------- */
// evalSummary/{term__uid}: written by the Advisor who publishes or unpublishes, from all the published evaluations
// of that member for that term. Members read only these, never the evaluations themselves.
const EV_STOP = new Set(('a about above after again all also am an and any are as at be been before being below between both but by can could did do does doing done down during each even ever few for from further get gets getting give given go going got had has have having he her here hers him his how however i if in into is it its itself just keep keeps kept let lets like make makes making many may me might more most much must my need needs no nor not now of off often on once one only or other our out over own please quite rather really same she should so some still such than that the their them then there these they this those though through to too under until up upon us very was way we well were what when where which while who whom why will with within without would yet you your yours term club committee member members time times always sometimes things thing able will next also gave made did got lot lots bit try tried every everyone else ones two three').split(' '));
function evWords(texts, skip) {
  const n = new Map();
  texts.forEach(t => (str(t).toLowerCase().replace(/[\u2018\u2019]/g, "'").match(/[a-z][a-z'-]*[a-z]/g) || []).forEach(w => {
    if (/n't$/.test(w)) return;              // isn't, don't: not a word to show on its own
    w = w.replace(/'.*$/, '');
    if (w.length < 3 || EV_STOP.has(w) || skip.has(w)) return;
    n.set(w, (n.get(w) || 0) + 1);
  }));
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 40).map(([w, c]) => ({ w, n: c }));
}
const evSummaryId = (term, uid) => evalDocId(term, uid);
const evHash = (t) => { let a = 0x811c9dc5, b = 0x01000193; for (const c of str(t)) { a = Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0; b = Math.imul(b ^ c.charCodeAt(0), 2246822519) >>> 0; } return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0'); };
const evRound1 = (x) => Math.round(x * 10) / 10;
// The member's results from some evaluations (published ones, or for a preview the open one too).
function evBuildSummary(list, base) {
  const items = new Map();
  list.forEach(e => evItemsOf(e).forEach(it => {
    if (!items.has(it.id)) items.set(it.id, { id: it.id, label: str(it.label).slice(0, 80), hint: str(it.hint).slice(0, 300), vals: [] });
    const v = (e.scores || {})[it.id]; if (evIsRating(v)) items.get(it.id).vals.push(v);
  }));
  const ovs = list.map(e => typeof e.overall === 'number' ? e.overall : evalOverall(e.scores, evItemsOf(e)).avg).filter(x => typeof x === 'number');
  const skip = new Set((str(base.memberName).toLowerCase().match(/[a-z]+/g) || []));
  const latest = list.slice().sort((a, b) => num(b.publishedAt || b.updatedAt) - num(a.publishedAt || a.updatedAt))[0] || base;
  return {
    memberUid: str(base.memberUid), memberName: str(latest.memberName).slice(0, 80), memberRole: str(latest.memberRole).slice(0, 60), term: str(base.term).slice(0, 40), n: list.length,
    items: [...items.values()].slice(0, EV_MAX_ITEMS).map(x => ({ id: x.id, label: x.label, hint: x.hint, avg: x.vals.length ? evRound1(x.vals.reduce((a, b) => a + b, 0) / x.vals.length) : null })),
    overall: ovs.length ? evRound1(ovs.reduce((a, b) => a + b, 0) / ovs.length) : null,
    clouds: { strengths: evWords(list.map(e => e.strengths), skip), improve: evWords(list.map(e => e.improvements), skip), comments: evWords(list.map(e => e.comments), skip) },
    publishedAt: Math.min(...list.map(e => num(e.publishedAt) || now())), updatedAt: now(),
    sig: evHash(list.map(e => `${e.id}:${num(e.publishedAt)}:${num(e.updatedAt)}`).sort().join('|')),   // which ones, as a hash: no Advisor ids
  };
}
// The Advisors whose evaluations a member waits for: this term, the Advisors in the Hub now; an earlier term,
// the Advisors who evaluated anyone in it.
function evTermAdvisors(term, all = S.data.evaluations) {
  if (term === str((S.data.settings || {}).termLabel)) return evAdvisors().map(a => a.uid);
  return [...new Set(all.filter(x => x.term === term).map(evOwner).filter(Boolean).map(evPerson))];
}
// Released to the member: every one of those Advisors has published (or an older shared evaluation is published).
// Until then the member sees nothing, so no average ever shows one Advisor's marks on their own.
function evReleased(list, term, all) {
  if (!list.length) return false;
  // Moved from another term while another Advisor's evaluation of the same person is still there (they move theirs
  // next): wait, so the member never sees one Advisor's marks on their own.
  const pool = all || S.data.evaluations;
  if (list.some(x => str(x.movedFrom) && pool.some(y => y.term === x.movedFrom && y.memberUid === x.memberUid && evPerson(evOwner(y)) !== evPerson(evOwner(x))))) return false;
  if (list.some(x => !evOwner(x))) return true;
  const want = evTermAdvisors(term, all), by = new Set(list.map(evOwner).map(evPerson));
  return want.length <= 1 || want.every(u => by.has(u));
}
// Advisors still to publish for `e`'s member (names), after `e` changes.
function evWaitingFor(e, list) {
  const by = new Set(list.map(evOwner).map(evPerson));
  return evTermAdvisors(e.term).filter(u => !by.has(u)).map(u => callName((evAdvisors().find(a => a.uid === u) || {}).name || 'the other Advisor'));
}
// What `e` publishing / unpublishing / deleting leaves published for its member.
function evPublishedAfter(e, change, t) {
  return evSiblings(e).filter(x => (x.id === e.id ? change === 'publish' : x.status === 'published'))
    .map(x => (x.id === e.id ? { ...x, status: 'published', publishedAt: t, updatedAt: t } : x));
}
// The batch op that keeps a member's summary right after `e` is published, unpublished or deleted.
function evSummaryOps(e, change, t) {
  if (!e.memberUid || evNameOnly(e)) return [];
  const list = evPublishedAfter(e, change, t);
  const id = evSummaryId(e.term, e.memberUid);
  return evReleased(list, e.term) ? [{ op: 'set', col: 'evalSummary', id, data: evBuildSummary(list, e) }] : [{ op: 'delete', col: 'evalSummary', id }];
}
// "See what they see": the member holds that position now and their result is released.
const evCanSeeAs = (e) => !!e && isAdmin() && !S.viewAs && !!evSummaryOf(e.term, e.memberUid) && typeof startViewAs === 'function'
  && (holdersOf(e.memberRole)[0] || {}).id === e.memberUid;
const evSummaryOf = (term, uid) => arr(S.data.evalSummaries).find(x => x.id === evSummaryId(term, uid)) || null;
// Keep every member's summary in step with the published evaluations (also creates them for evaluations
// published before summaries existed). Advisors, once per sign-in, when both lists have loaded.
let evSyncAt = 0;
HOOKS.afterRender.push(() => {
  if (!S.me || !isAdmin() || S.viewAs || evSyncAt || !(S.loaded || {}).evaluations || !(S.loaded || {}).evalSummaries) return;
  evSyncAt = Date.now();
  const want = new Map();
  S.data.evaluations.filter(e => e.status === 'published' && e.memberUid && !evNameOnly(e)).forEach(e => { const id = evSummaryId(e.term, e.memberUid); if (!want.has(id)) want.set(id, []); want.get(id).push(e); });
  const have = new Map(arr(S.data.evalSummaries).map(x => [x.id, x]));
  const ops = [];
  want.forEach((list, id) => { if (!evReleased(list, list[0].term)) want.delete(id); });
  want.forEach((list, id) => { const sum = evBuildSummary(list, list[0]); const cur = have.get(id); if (!cur || cur.sig !== sum.sig) ops.push({ op: 'set', col: 'evalSummary', id, data: cur && cur.publishedAt ? { ...sum, publishedAt: Math.min(cur.publishedAt, sum.publishedAt) } : sum }); });
  have.forEach((x, id) => { if (!want.has(id)) ops.push({ op: 'delete', col: 'evalSummary', id }); });
  if (ops.length) Backend.batch(ops.slice(0, 400)).catch(err => console.warn('evaluation summaries', err));
});
HOOKS.watch.push(() => { evSyncAt = 0; });

// The signed-in member's results, newest term first. (During an Advisor's preview, the previewed person's.)
function myEvals() {
  if (!S.me || isAdmin() || isCrew()) return [];
  return arr(S.data.evalSummaries).filter(x => x.memberUid === S.me.uid).sort((a, b) => str(b.term).localeCompare(str(a.term)));
}
const evItemAvgs = (x) => arr(x.items).filter(i => typeof i.avg === 'number');
// A word cloud: bigger and darker the more often a word was used. Words only, in a fixed shuffled order.
function evCloudHtml(words, o = {}) {
  const list = arr(words).filter(x => x && str(x.w)); if (!list.length) return `<p class="small muted" style="margin:0">${esc(o.empty || 'No comments yet.')}</p>`;
  const max = Math.max(...list.map(x => num(x.n))), min = Math.min(...list.map(x => num(x.n)));
  const hash = (w) => [...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return `<div class="ev-cloud">${list.slice().sort((a, b) => hash(a.w) - hash(b.w)).map(x => {
    const k = max === min ? 0.5 : (num(x.n) - min) / (max - min);
    return `<span class="ev-cw" style="font-size:${(o.print ? 9 : 13) + k * (o.print ? 10 : 15)}${o.print ? 'pt' : 'px'};opacity:${(0.62 + k * 0.38).toFixed(2)};font-weight:${k > 0.55 ? 700 : k > 0.2 ? 600 : 500}" title="${esc(x.w)}${num(x.n) > 1 ? ` (${num(x.n)})` : ''}">${esc(x.w)}</span>`;
  }).join('')}</div>`;
}
const EV_CLOUDS = [['strengths', 'What went well'], ['improve', 'What to work on'], ['comments', 'Advice and comments']];
function evMemberCard(x) {
  const items = arr(x.items), n = num(x.n);
  return `<div class="card" data-my-ev="${esc(x.id || '')}">
    <div class="card-head"><div style="min-width:0"><h3>Term ${esc(x.term)}</h3><div class="sub">${esc(x.memberRole)} · average score from the Advisors${x.updatedAt ? ' · updated ' + esc(fmtStamp(x.updatedAt)) : ''}</div></div>
      <button class="btn btn-ghost btn-sm" data-act="ev-my-pdf" data-id="${esc(x.id || '')}">${ic('printer', 14)} PDF</button></div>
    <div class="card-body">
      <div class="ev-overall" style="margin-bottom:6px"><b>${evScore(x.overall)}</b><span>${esc(evalBand(x.overall)) || 'Overall'}<br><span class="muted">Overall average score, out of 5</span></span></div>
      ${items.map((it, i) => `<div class="ev-item"><div class="ev-q"><b>${i + 1}. ${esc(it.label)}</b>${it.hint ? `<div class="small muted">${esc(it.hint)}</div>` : ''}</div>
        <div class="ev-avg" aria-label="${esc(it.label)}: ${typeof it.avg === 'number' ? it.avg.toFixed(1) + ' out of 5' : 'not rated'}"><span class="ev-bar"><i style="width:${typeof it.avg === 'number' ? (it.avg / 5) * 100 : 0}%"></i></span><b>${typeof it.avg === 'number' ? it.avg.toFixed(1) : '–'}</b><span class="ev-word">${typeof it.avg === 'number' ? esc(evalBand(it.avg)) : 'Not rated'}</span></div></div>`).join('')}
      <div class="ev-clouds">${EV_CLOUDS.map(([k, l]) => `<div class="ev-cloud-box"><div class="label">${l}</div>${evCloudHtml((x.clouds || {})[k], { empty: '—' })}</div>`).join('')}</div>
      <p class="small muted" style="margin:12px 0 0">The Advisors’ comments, shown as the words they used most (bigger = used more often).</p>
    </div></div>`;
}
function renderMyEvals() {
  const list = myEvals();
  return pageHead('My evaluations', 'How the Advisors rated your work on the committee, per term: the average score of their marks, and their comments as word clouds. Only you and the Advisors can see it.') +
    (list.length ? `<div class="stack">${list.map(evMemberCard).join('')}</div>`
      : `<div class="card">${emptyState('star', 'No evaluations yet', 'Your evaluation for a term shows up here once both Advisors have published it.')}</div>`);
}
// Member dashboard, side column: the latest term's overall average.
function latestEvalCard() {
  const x = myEvals()[0]; if (!x) return '';
  return `<div class="card"><div class="card-head"><div><h3>Your evaluation</h3><div class="sub">Term ${esc(x.term)}</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="myevals">Open</button></div>
    <div class="card-body"><div class="ev-overall"><b>${evScore(x.overall)}</b><span>${esc(evalBand(x.overall)) || 'Overall'}<br><span class="muted">Average score, out of 5</span></span></div></div></div>`;
}
// The member's copy as a printed page: the averages and the word clouds, no Advisor names.
const EV_CLOUD_CSS = `.ev-cloud { display: flex; flex-wrap: wrap; gap: 2pt 8pt; align-items: baseline; justify-content: center; padding: 3pt 0; }
.ev-cw { line-height: 1.15; color: #222; } td.cl { padding: 5pt 6pt !important; }`;
function evSummarySheet(x) {
  const items = arr(x.items);
  return `<div><div class="ev-head"><div class="b">${esc(CLUB_FULL.toUpperCase())}</div><div>${esc(COLLEGE_NAME)}</div></div>
    <h1 class="t ev">COMMITTEE MEMBER EVALUATION</h1>
    <table class="f ev"><colgroup><col style="width:16%"><col style="width:36%"><col style="width:13%"><col></colgroup>
      <tr><td class="b">Name</td><td>${esc(x.memberName)}</td><td class="b">Term</td><td>${esc(x.term)}</td></tr>
      <tr><td class="b">Position</td><td>${esc(x.memberRole)}</td><td class="b">Based on</td><td>${num(x.n) > 1 ? `${num(x.n)} Advisors’ evaluations (average)` : 'the Advisors’ evaluation'}</td></tr></table>
    <p class="scale">Average rating: 1 = ${EVAL_SCALE[1]} · 2 = ${EVAL_SCALE[2]} · 3 = ${EVAL_SCALE[3]} · 4 = ${EVAL_SCALE[4]} · 5 = ${EVAL_SCALE[5]}</p>
    <table class="f ev"><tr><th class="b c" style="width:9mm">No.</th><th class="b">Item</th><th class="b c" style="width:20mm">Average</th></tr>
      ${items.map((it, i) => `<tr><td class="c">${i + 1}</td><td><b>${esc(it.label)}</b>${it.hint ? `<div class="hint">${esc(it.hint)}</div>` : ''}</td><td class="c big" style="vertical-align:middle">${typeof it.avg === 'number' ? it.avg.toFixed(1) : ''}</td></tr>`).join('')}
      <tr><td colspan="2" class="r"><b>Overall</b>${typeof x.overall === 'number' ? `: ${esc(evalBand(x.overall))}` : ''}</td><td class="c big">${typeof x.overall === 'number' ? x.overall.toFixed(1) : ''}</td></tr></table>
    <table class="f ev cm">${EV_CLOUDS.map(([k, l]) => `<tr><td class="lb">${l}</td><td class="cl">${evCloudHtml((x.clouds || {})[k], { print: true, empty: '—' })}</td></tr>`).join('')}</table>
    <p class="scale" style="margin-top:2mm">The Advisors’ comments, shown as the words they used most (bigger = used more often).</p>
    <div class="signs" style="margin-top:5mm"><div><b>Evaluated by:</b><div class="line"></div>The Advisors of ${esc(CLUB_FULL)}<br>Date: ${x.updatedAt ? esc(longDate(toDateStr(new Date(x.updatedAt)))) : '______________'}</div>
      <div><b>Acknowledged by:</b><div class="line"></div>${esc(x.memberName)}<br>${esc(x.memberRole)}<br>Date: ______________</div></div></div>`;
}
const evSummaryPrintHTML = (x, o = {}) => printShell(`Evaluation - ${x.memberName} - ${x.term}`, [evSummarySheet(x)], { watermark: !!o.watermark, css: EV_CSS + EV_CLOUD_CSS });

/* ---------------- evaluation items (criteria) ---------------- */
function evItemsState() {
  if (!S.evItems || !S.evItems.dirty) S.evItems = { items: clone(evalItems()), dirty: false, base: num((S.data.evalItems || {}).updatedAt) };
  return S.evItems;
}
function evItemsDirty() {
  if (!S.evItems || S.evItems.dirty) return;
  S.evItems.dirty = true;
  const b = $('[data-evi-save]');
  if (b) { b.classList.remove('btn-ghost'); b.classList.add('btn-primary'); b.textContent = 'Save items'; }
}
function renderEvalItems() {
  const E = evItemsState();
  const roster = [...new Set(S.data.members.map(m => m.role).filter(Boolean))];
  const positions = [...new Set([...ALL_ROLES, ...roster, ...E.items.map(i => i.for).filter(f => f && f !== '*' && f !== '?')])];
  const ownFor = (r) => E.items.some(i => i.for !== '*' && i.for !== '?' && posKey(i.for) === posKey(r));
  const noOwn = [...new Set([...ALL_ROLES, ...roster])].filter(r => !ownFor(r));
  const hasOther = E.items.some(i => i.for === '?');
  const n = E.items.length;
  const saved = S.data.evalItems && S.data.evalItems.updatedAt ? ` Last saved ${esc(fmtStamp(S.data.evalItems.updatedAt))}${S.data.evalItems.updatedByName ? ' by ' + esc(S.data.evalItems.updatedByName) : ''}.` : '';
  return pageHead('Evaluation items', `Everyone is rated on the items for “Everyone”, plus the item for their own position. Change them any time: final evaluations keep the items they were rated on.${saved}`,
    `<button class="btn btn-ghost" data-act="nav" data-view="evaluations">${ic('chevL', 16)} Evaluations</button>`) + `
  <div class="card"><div class="list">${E.items.map((it, i) => `<div class="ev-edit">
      <div class="form-grid">
        <div class="field"><label for="ei_${i}_label">Item ${i + 1}</label><input class="input" id="ei_${i}_label" data-ibind="${i}.label" value="${esc(it.label)}" maxlength="80"></div>
        <div class="field"><label for="ei_${i}_for">Who is rated on it</label><select class="input" id="ei_${i}_for" data-ibind="${i}.for"><option value="*" ${it.for === '*' ? 'selected' : ''}>Everyone</option>${positions.map(p => `<option value="${esc(p)}" ${it.for === p ? 'selected' : ''}>${esc(p)} only</option>`).join('')}<option value="?" ${it.for === '?' ? 'selected' : ''}>Positions without their own item</option></select></div>
        <div class="field full"><label for="ei_${i}_hint">What to look for</label><textarea class="input" id="ei_${i}_hint" data-ibind="${i}.hint" rows="2" maxlength="300">${esc(it.hint)}</textarea></div>
        <div class="field"><label for="ei_${i}_ref">Constitution article <span class="muted" style="font-weight:500">(optional)</span></label><input class="input" id="ei_${i}_ref" data-ibind="${i}.ref" value="${esc(it.ref)}" maxlength="40" placeholder="e.g. 6.3"></div>
      </div>
      <div class="row-btns" style="flex-direction:column"><button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="evi-move" data-i="${i}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move item ${i + 1} up">${ic('chevL', 14, 'style="transform:rotate(90deg)"')}</button><button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="evi-move" data-i="${i}" data-dir="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Move item ${i + 1} down">${ic('chevR', 14, 'style="transform:rotate(90deg)"')}</button><button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="evi-del" data-i="${i}" aria-label="Remove item ${i + 1}">${ic('x', 14)}</button></div>
    </div>`).join('')}</div>
    <div class="card-body">
      ${noOwn.length ? `<p class="small muted" style="margin:0 0 10px">No item of their own: ${noOwn.map(esc).join(', ')}. ${hasOther ? 'They’re rated on “Positions without their own item”.' : 'They’re rated on the Everyone items only.'}</p>` : ''}
      <div class="row row-wrap" style="margin-bottom:12px"><button type="button" class="btn btn-subtle btn-sm" data-act="evi-add" ${n >= EV_MAX_ITEMS ? 'disabled' : ''}>${ic('plus', 14)} Add an item</button><button type="button" class="btn btn-ghost btn-sm" data-act="evi-reset">${ic('undo', 14)} Use the suggested items</button></div>
      <div class="form-error" data-evi-err hidden style="margin-bottom:10px"></div>
      <button class="btn ${E.dirty ? 'btn-primary' : 'btn-ghost'}" data-act="evi-save" data-evi-save>${E.dirty ? 'Save items' : 'Saved'}</button>
    </div></div>`;
}

/* ---------------- wiring ---------------- */
Object.assign(ACTS, {
  'ev-open': (dd) => openEval(dd.id),
  // Switch between the Advisors' evaluations of the same person (unsaved changes are asked about first).
  async 'ev-tab'(dd) {
    const e = S.ev && evalById(S.ev.id); if (!e) return;
    const t = evTabs(e).find(x => x.key === dd.key); if (!t) return;
    if ((t.ev && t.ev.id === e.id && !S.ev.empty) || (!t.ev && S.ev.empty === t.key)) return;
    if (S.ev.dirty && !(await confirmDialog({ title: 'Leave without saving?', body: 'Your changes to this evaluation aren’t saved yet.', confirm: 'Leave', danger: true }))) return;
    const y = window.scrollY;
    if (t.ev) { openEval(t.ev.id); window.scrollTo(0, Math.min(y, 120)); return; }
    S.ev = { ...S.ev, dirty: false, empty: t.key }; render();
  },
  async 'ev-tab-start'(dd, el) {
    const e = S.ev && evalById(S.ev.id); if (!e) return;
    if (evSiblings(e).some(x => evOwner(x) === S.me.uid)) return openEval(evSiblings(e).find(x => evOwner(x) === S.me.uid).id);
    S.evTerm = e.term;
    const m = e.memberUid ? memberByUid(e.memberUid) : null;
    if (m && e.term === evCurrentTerm()) return ACTS['ev-start']({ uid: m.id }, el);
    return ACTS['ev-start-past']({ uid: e.memberUid, name: e.memberName, role: e.memberRole }, el);
  },
  async 'ev-start'(dd, el) {
    const m = memberByUid(dd.uid), term = evalTerm();
    if (!m || !term) return toast('That person is no longer on the committee list.', true);
    const exist = evalFor(term, m.id);
    if (exist) return openEval(exist.id);
    await withBusy(el, async () => {
      try {
        const t = now(), id = evalDocId(term, m.id, S.me.uid);
        await Backend.setDoc('evaluations', id, evMemberDoc({ memberUid: m.id, memberName: m.name, memberRole: m.role, memberEmail: str(m.email), studentId: str(m.studentId), term, by: S.me.uid, byName: S.me.name,
          scores: {}, items: evItemSnap(itemsForRole(m.role)), overall: null, strengths: '', improvements: '', comments: '',
          evaluator: S.me.name || str((S.data.settings || {}).advisorName), evalDate: '', status: 'draft', att: null, createdAt: t, updatedAt: t, finalAt: null, publishedAt: null }));
        openEval(id);
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
  'ev-rate'(dd) {
    const e = evalById(S.ev && S.ev.id); if (!e || evLocked(e)) return;
    const sc = S.ev.draft.scores = { ...(S.ev.draft.scores || {}) };
    const v = Number(dd.v);
    if (sc[dd.item] === v) delete sc[dd.item]; else sc[dd.item] = v;
    evDirty(); render();
  },
  'ev-rec'(dd) { if (!S.ev || !evMine(evalById(S.ev.id))) return; const R = S.ev.privDraft; R.recommendation = R.recommendation === dd.v ? '' : dd.v; evDirty(); render(); },
  'ev-sync'() {
    const e = evalById(S.ev && S.ev.id), m = e && memberByUid(e.memberUid); if (!m || evLocked(e)) return;
    Object.assign(S.ev.draft, { memberName: m.name, memberRole: m.role, memberEmail: str(m.email), studentId: str(m.studentId) });
    evDirty(); render(); toast('Updated from the committee list. Save to keep it.');
  },
  async 'ev-save'(dd, el) {
    const e = evalById(S.ev && S.ev.id); if (!e || !S.ev.dirty) return;
    if (!evLocked(e) && !(await evConflictOk(e))) return;
    await withBusy(el, async () => { try { await saveEval(); toast('Saved'); render(); } catch (err) { toast(friendlyError(err), true); } });
  },
  async 'ev-final'(dd, el) {
    const e = evalById(S.ev && S.ev.id); if (!e || evLocked(e)) return;
    const D = S.ev.draft, ov = evalOverall(D.scores, itemsForRole(D.memberRole));
    if (ov.rated < ov.total) return toast(`Rate every item first (${ov.total - ov.rated} left).`, true);
    if (!str(D.evaluator).trim()) { toast('Add the Advisor’s name under Evaluated by.', true); const f = $('#ev_evaluator'); if (f) f.focus(); return; }
    if (!(await evConflictOk(e))) return;
    if (!EV_ISO.test(str(D.evalDate))) D.evalDate = todayStr();
    await withBusy(el, async () => {
      try { await saveEval({ status: 'final', finalAt: now(), att: evAttSnap(evAttendance(e.memberUid, D.memberName, e.term)) }); toast('Marked as final. Publish it when you’re ready for the member to see it.'); render(); }
      catch (err) { toast(friendlyError(err), true); }
    });
  },
  async 'ev-draft'(dd, el) {
    const e = evalById(S.ev && S.ev.id); if (!e || e.status !== 'final') return;
    if (!evMine(e)) return toast('Only its Advisor can change it.', true);
    const ops = [{ op: 'update', col: 'evaluations', id: e.id, data: { status: 'draft', finalAt: null, att: null, updatedAt: now() } }];
    if (S.ev.dirty) ops.push(evPrivOp(e.id));
    await withBusy(el, async () => { try { await Backend.batch(ops); S.ev.dirty = false; toast('Back to draft'); render(); } catch (err) { toast(friendlyError(err), true); } });
  },
  async 'ev-publish'(dd, el) {
    const e = evalById(S.ev && S.ev.id); if (!e || e.status !== 'final') return;
    if (!evMine(e)) return toast('Only its Advisor can publish it.', true);
    if (evNameOnly(e)) return toast('A name-only record can’t be published.', true);
    const onList = !!memberByUid(e.memberUid);
    const t = now(), after = evPublishedAfter(e, 'publish', t), released = evReleased(after, e.term), waiting = evWaitingFor(e, after);
    const had = !!evSummaryOf(e.term, e.memberUid);
    const ok = await confirmDialog({ title: 'Publish your evaluation?', body: released
      ? `<b>${esc(e.memberName)}</b> gets a notification and sees the result: the <b>average score</b> of the Advisors’ evaluations and the comments as word clouds, never each Advisor’s marks, who wrote what, or your recommendation.${onList ? '' : ' They’re not on the committee list now, so they may not be able to sign in to see it.'}`
      : `<b>${esc(e.memberName)}</b> doesn’t see anything yet: they see the result once ${esc(waiting.join(' and '))} ${waiting.length === 1 ? 'has' : 'have'} published too, and then only the <b>average score</b> and the comments as word clouds, never each Advisor’s marks. Publishing also lets you see ${esc(waiting.join(' and '))}’s marks once ${waiting.length === 1 ? 'theirs is' : 'theirs are'} published.`, confirm: 'Publish' });
    if (!ok) return;
    // The notification doesn't say which Advisor published it, and goes out only when the member can see the result.
    const tell = released ? noteOps(e.memberUid, had ? `Your evaluation for ${e.term} has been updated` : `Your evaluation for ${e.term} is ready`, '', { view: 'myevals' }).map(o => ({ ...o, data: { ...o.data, from: { ...o.data.from, name: 'The Advisors' } } })) : [];
    const ops = [{ op: 'update', col: 'evaluations', id: e.id, data: { status: 'published', publishedAt: t, updatedAt: t } },
      ...evSummaryOps(e, 'publish', t), ...(S.ev && S.ev.dirty ? [evPrivOp(e.id)] : []), ...tell];
    await withBusy(el, async () => { try { await Backend.batch(ops); if (S.ev) S.ev.dirty = false; toast(released ? `Published: ${e.memberName} can see the result now` : `Published. ${e.memberName} sees the result once ${waiting.join(' and ')} publishes too.`); render(); } catch (err) { toast(friendlyError(err), true); } });
  },
  async 'ev-unpublish'(dd, el) {
    const e = evalById(S.ev && S.ev.id); if (!e || e.status !== 'published') return;
    if (!evMine(e)) return toast('Only its Advisor can unpublish it.', true);
    const left = evPublishedAfter(e, 'unpublish', now());
    const ok = await confirmDialog({ title: 'Unpublish this evaluation?', body: `${evReleased(left, e.term) ? `Your marks and comments come out of what ${esc(e.memberName)} sees.` : `${esc(e.memberName)} no longer sees the result until it’s published again (they see it only when every Advisor’s is published).`} A PDF they’ve already saved isn’t affected. It goes back to final, so you can edit it again.`, confirm: 'Unpublish' });
    if (!ok) return;
    const t = now();
    const ops = [{ op: 'update', col: 'evaluations', id: e.id, data: { status: 'final', publishedAt: null, updatedAt: t } }, ...evSummaryOps(e, 'unpublish', t), ...(S.ev && S.ev.dirty ? [evPrivOp(e.id)] : [])];
    await withBusy(el, async () => { try { await Backend.batch(ops); if (S.ev) S.ev.dirty = false; toast('Unpublished'); render(); } catch (err) { toast(friendlyError(err), true); } });
  },
  async 'ev-delete'() {
    const e = evalById(S.ev && S.ev.id); if (!e) return;
    if (!evMine(e)) return toast('Only its Advisor can delete it.', true);
    const ok = await confirmDialog({ title: 'Delete this evaluation?', body: `Your evaluation of ${esc(e.memberName)} for ${esc(e.term)} is deleted, with your recommendation${e.status === 'published' ? `, and it comes out of what ${esc(e.memberName)} sees` : ''}. The other Advisor’s evaluation isn’t affected. This can’t be undone.`, confirm: 'Delete', danger: true });
    if (!ok) return;
    try {
      await Backend.batch([{ op: 'delete', col: 'evaluations', id: e.id }, { op: 'delete', col: 'evalPrivate', id: e.id }, ...(e.status === 'published' ? evSummaryOps(e, 'delete', now()) : [])]);
      S.ev = null; S.view = 'evaluations'; toast('Evaluation deleted'); render(); window.scrollTo(0, 0);
    } catch (err) { toast(friendlyError(err), true); }
  },
  async 'ev-minutes'(dd) { if (!(await leaveDocOk())) return; S.ev = null; openDocEditor(dd.id); },
  'ev-preview'() { openEvalPreview('member'); },
  // The member's own page, exactly as they see it: the Advisor's preview of their position (read only).
  async 'ev-see-as'(dd) {
    const e = evalById(dd.id); if (!e || !evCanSeeAs(e)) return;
    if (S.ev && S.ev.dirty && !(await confirmDialog({ title: 'Leave without saving?', body: 'Your changes to this evaluation aren’t saved yet.', confirm: 'Leave', danger: true }))) return;
    S.ev = null;
    startViewAs(e.memberRole); S.view = 'myevals'; render(); window.scrollTo(0, 0);
  },
  'ev-copy'(dd) { openEvalPreview(dd.copy === 'advisor' ? 'advisor' : 'member'); },
  'ev-summary'() { openEvalSummary(); },
  'ev-all-copies'() { openEvalAllCopies(); },
  'ev-my-pdf'(dd) {
    const x = myEvals().find(y => y.id === dd.id); if (!x) return toast('That evaluation is no longer available.', true);
    openPrintPreview(evSummaryPrintHTML(x), { title: `Your evaluation, ${esc(x.term)}` });
  },
  'evi-add'() {
    const E = evItemsState(); if (E.items.length >= EV_MAX_ITEMS) return toast(`Up to ${EV_MAX_ITEMS} items.`, true);
    E.items.push({ id: 'it-' + rid(), for: '*', label: '', ref: '', hint: '' }); evItemsDirty(); render();
    const f = document.getElementById(`ei_${E.items.length - 1}_label`); if (f) f.focus();
  },
  'evi-del'(dd) { const E = evItemsState(); E.items.splice(Number(dd.i), 1); evItemsDirty(); render(); },
  'evi-move'(dd) { const E = evItemsState(); const i = Number(dd.i), j = i + Number(dd.dir); if (j < 0 || j >= E.items.length) return; [E.items[i], E.items[j]] = [E.items[j], E.items[i]]; evItemsDirty(); render(); },
  async 'evi-reset'() {
    if (!(await confirmDialog({ title: 'Use the suggested items?', body: 'Your list is replaced with the suggested items (6 for everyone, plus one per position). Press Save items to keep it.', confirm: 'Use suggested' }))) return;
    const E = evItemsState(); E.items = clone(DEFAULT_EVAL_ITEMS); evItemsDirty(); render();
  },
  async 'evi-save'(dd, el) {
    const E = evItemsState();
    const err = (m) => { const b = $('[data-evi-err]'); if (b) { b.textContent = m; b.hidden = false; } else toast(m, true); };
    const blank = E.items.findIndex(i => !str(i.label).trim());
    if (blank >= 0) return err(`Item ${blank + 1} needs a name, or remove it.`);
    const ids = new Set();
    const items = E.items.map(cleanEvalItem).filter(Boolean).slice(0, EV_MAX_ITEMS).map(i => { if (ids.has(i.id)) i.id = 'it-' + rid(); ids.add(i.id); return i; });
    if (!items.some(i => i.for === '*')) return err('Keep at least one item for Everyone.');
    const live = S.data.evalItems;
    if (E.base && live && num(live.updatedAt) !== E.base && !(await confirmDialog({ title: 'Saved by someone else', body: `The items were saved again${live.updatedByName ? ' by ' + esc(live.updatedByName) : ''} at ${esc(fmtStamp(live.updatedAt))}, after you started editing. Save your list over it?`, confirm: 'Save mine', danger: true }))) return;
    await withBusy(el, async () => {
      try { await Backend.setDoc('settings', 'evalItems', { items, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name }); S.evItems = null; toast('Evaluation items saved'); render(); }
      catch (e) { err(friendlyError(e)); }
    });
  },
});
Object.assign(CHANGES, {
  'ev-term': (el) => { S.evTerm = el.value; render(); },
});

/* ---------------- moving evaluations to another term (since 16 Nov 2026) ----------------
   An Advisor moves their own evaluations of a term (e.g. written under the new term for last term's committee) to
   another term: each is written again under that term (same marks, comments, status and recommendation; attendance
   counted again for that term) and the old one deleted, in one batch; what the members see follows. */
const evPersonKey = (e) => e.memberUid ? 'u:' + e.memberUid : 'n:' + nameKey(e.memberName);
function openEvMove() {
  const term = evalTerm(), mine = evSorted(S.data.evaluations.filter(e => e.term === term && evMine(e)));
  if (!mine.length) return toast('You have no evaluations in this term to move.', true);
  const targets = evalTerms().filter(t => t !== term);
  const others = evAdvisors().filter(a => !a.uids.includes(S.me.uid)).map(a => callName(a.name)).join(' and ');
  openModal(`${modalHead('Move your evaluations to another term')}
    <form data-form="ev-move" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full small" style="margin:0;color:var(--ink-2)">From <b>${esc(term)}</b>. Each one keeps its marks, comments, status and your recommendation; attendance is counted again for the new term, and what the member sees moves with it.${others ? ` Only your own evaluations move: ${esc(others)} moves theirs from this page too. Until then, a member they also evaluated sees nothing for either term, so no one ever sees one Advisor’s marks on their own.` : ''}</p>
      <div class="field"><label for="evm-term">Move to</label><select class="input" id="evm-term" name="term">${targets.map(t => `<option value="${esc(t)}">${esc(t)}${t === evCurrentTerm() ? ' (current)' : ''}</option>`).join('')}<option value="other">Another term…</option></select></div>
      <div class="field"><label for="evm-other">Another term</label><input class="input" id="evm-other" name="other" maxlength="40" placeholder="e.g. 2024-2025"></div>
      <div class="field full"><span class="label">Which</span><div class="stack" style="gap:6px">${mine.map(e => `<label class="check"><input type="checkbox" name="ev" value="${esc(e.id)}" checked> <span><b>${esc(e.memberName)}</b> · ${esc(e.memberRole)} · ${(EV_STATUS[e.status] || EV_STATUS.draft)[1]}</span></label>`).join('')}</div></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${ic('swap', 15)} Move</button></div></form>`, { wide: true });
}
Object.assign(ACTS, { 'ev-move': () => { if (isAdmin() && !S.viewAs) openEvMove(); } });
Object.assign(FORMS, {
  async 'ev-move'(form, fd, btn) {
    if (!isAdmin() || S.viewAs) return formErr(form, 'Only an Advisor can do this.');
    const from = evalTerm(), sel = val(fd, 'term');
    const raw = (sel === 'other' ? val(fd, 'other') : sel).replace(/\s+/g, ' ').trim(), to = (termFrom(raw) || raw).slice(0, 40);
    if (!to) return formErr(form, 'Choose the term, or write it like 2025-2026.');
    if (to === from) return formErr(form, 'That’s the term they’re in now.');
    const list = fd.getAll('ev').map(evalById).filter(e => e && e.term === from && evMine(e));
    if (!list.length) return formErr(form, 'Tick the evaluations to move.');
    const t = now(), me = S.me.uid;
    const clash = list.filter(e => S.data.evaluations.some(x => x.term === to && evMine(x) && evPersonKey(x) === evPersonKey(e)));
    if (clash.length) return formErr(form, `You already have an evaluation in ${to} for ${clash.map(e => e.memberName).join(', ')}. Delete that one first, or untick them.`);
    const moved = list.map(e => {
      const id = e.memberUid ? evalDocId(to, e.memberUid, me) : evalDocId(to, 'n-' + slug(e.memberName).slice(0, 60), me);
      const att = e.att ? evAttSnap(evAttendance(e.memberUid, e.memberName, to)) : null;
      return { old: e, id, doc: evMemberDoc({ ...e, term: to, att, by: me, byName: str(e.byName) || S.me.name, updatedAt: t, movedFrom: from }) };
    });
    if (moved.some(x => evalById(x.id))) return formErr(form, 'One of them is already in that term. Refresh the page and try again.');
    const ops = [];
    moved.forEach(({ old, id, doc }) => {
      ops.push({ op: 'set', col: 'evaluations', id, data: doc }, { op: 'delete', col: 'evaluations', id: old.id });
      const p = evalPrivOf(old.id);
      if (p) ops.push({ op: 'set', col: 'evalPrivate', id, data: { recommendation: EVAL_RECS[p.recommendation] ? p.recommendation : '', recNote: str(p.recNote).slice(0, 1000), updatedAt: t } }, { op: 'delete', col: 'evalPrivate', id: old.id });
    });
    // What each member sees, in both terms, after the move.
    const after = [...S.data.evaluations.filter(e => !moved.some(x => x.old.id === e.id)), ...moved.map(x => ({ ...x.doc, id: x.id }))];
    const keys = new Set();
    moved.forEach(({ old }) => { if (old.memberUid && !evNameOnly(old)) { keys.add(from + '\u0000' + old.memberUid); keys.add(to + '\u0000' + old.memberUid); } });
    keys.forEach(k => {
      const [term, uid] = k.split('\u0000'), sid = evSummaryId(term, uid);
      const pub = after.filter(e => e.term === term && e.memberUid === uid && e.status === 'published');
      if (evReleased(pub, term, after)) {
        ops.push({ op: 'set', col: 'evalSummary', id: sid, data: evBuildSummary(pub, pub[0]) });
        if (!evSummaryOf(term, uid)) ops.push(...noteOps(uid, `Your evaluation for ${term} is ready`, '', { view: 'myevals' }).map(o => ({ ...o, data: { ...o.data, from: { ...o.data.from, name: 'The Advisors' } } })));
      } else if (evSummaryOf(term, uid)) ops.push({ op: 'delete', col: 'evalSummary', id: sid });
    });
    await withBusy(btn, async () => {
      try {
        for (let i = 0; i < ops.length; i += 400) await Backend.batch(ops.slice(i, i + 400));
        closeModal(); S.evTerm = to;
        if (!evalTerms().includes(to)) S.evExtraTerms = [...new Set([...arr(S.evExtraTerms), to])];
        toast(`Moved ${moved.length} evaluation${moved.length === 1 ? '' : 's'} to ${to}`); render();
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});

/* ---------------- earlier terms (past records) ---------------- */
function evPastPositionField(id, cur) {
  return `<div class="field full"><label for="${id}">Position that term<span class="req">*</span></label><input class="input" id="${id}" name="role" list="${id}-list" maxlength="60" value="${esc(cur || '')}" placeholder="e.g. Treasurer">
    <datalist id="${id}-list">${ALL_ROLES.map(r => `<option value="${esc(r)}">`).join('')}</datalist><span class="help">The items they’re rated on depend on the position.</span></div>`;
}
Object.assign(ACTS, {
  'ev-add-term'() {
    if (!isAdmin()) return;
    openModal(`${modalHead('Evaluate an earlier term')}
      <form data-form="ev-add-term" novalidate><div class="modal-body"><div class="form-grid">
        <div class="field full"><label for="eat-term">Term<span class="req">*</span></label><input class="input" id="eat-term" name="term" maxlength="40" placeholder="e.g. 2024-2025"><span class="help">Written like the current term (${esc(evCurrentTerm() || '2025-2026')}).</span></div>
        <div class="form-error full" data-err hidden></div></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Open the term</button></div></form>`);
  },
  'ev-past-member'() {
    const term = evalTerm(); if (!isAdmin() || !term) return;
    const done = new Set(S.data.evaluations.filter(e => e.term === term && evMine(e)).map(e => e.memberUid));
    const ms = committeeSorted().filter(m => !done.has(m.id));
    const fs = arr(S.data.formers).filter(f => str(f.uid) && !done.has(f.uid) && !ms.some(m => m.id === f.uid))
      .sort((a, b) => (str(a.term) === term ? 0 : 1) - (str(b.term) === term ? 0 : 1) || evRoleRank(a.role) - evRoleRank(b.role) || str(a.name).localeCompare(str(b.name)));
    if (!ms.length && !fs.length) return toast('You’ve started an evaluation for everyone in the Hub for this term.', true);
    openModal(`${modalHead('Add someone in the Hub')}
      <form data-form="ev-past-member" novalidate><div class="modal-body"><div class="form-grid">
        <p class="full small muted" style="margin:0">Term ${esc(term)}. Once published, they see it under My evaluations.</p>
        <div class="field full"><label for="epm-uid">Member<span class="req">*</span></label><select class="input" id="epm-uid" name="uid" data-change="ev-past-role"><option value="">Choose…</option>${ms.length ? `<optgroup label="On the committee now">${ms.map(m => `<option value="${esc(m.id)}" data-role="${esc(m.role)}">${esc(m.name)} · ${esc(m.role)} now</option>`).join('')}</optgroup>` : ''}${fs.length ? `<optgroup label="Former committee (view only)">${fs.map(f => `<option value="${esc(f.uid)}" data-role="${esc(f.role)}">${esc(f.name)} · former ${esc(f.role || 'committee member')}${f.term ? ' (' + esc(f.term) + ')' : ''}</option>`).join('')}</optgroup>` : ''}</select></div>
        ${evPastPositionField('epm-role', '')}
        <div class="form-error full" data-err hidden></div></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Start</button></div></form>`);
  },
  'ev-past-name'() {
    const term = evalTerm(); if (!isAdmin() || !term) return;
    openModal(`${modalHead('Add someone who has left')}
      <form data-form="ev-past-name" novalidate><div class="modal-body"><div class="form-grid">
        <div class="notice info full">${ic('lock', 17)}<div>A name-only record for term ${esc(term)}: no account, no contact details. It stays with the Advisors and is never published.</div></div>
        <div class="field full"><label for="epn-name">Name<span class="req">*</span></label><input class="input" id="epn-name" name="name" maxlength="80"></div>
        ${evPastPositionField('epn-role', '')}
        <div class="form-error full" data-err hidden></div></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Start</button></div></form>`);
  },
});
Object.assign(ACTS, {
  // An earlier term's row: the other Advisor evaluated this person, I haven't yet.
  async 'ev-start-past'(dd, el) {
    if (!isAdmin()) return;
    const uid = str(dd.uid), m = uid ? evPersonByUid(uid) : null;
    const base = uid ? { memberUid: uid, memberName: str(dd.name), memberRole: str(dd.role), memberEmail: str(m && m.email), studentId: str(m && m.studentId) }
      : { memberUid: '', nameOnly: true, memberName: str(dd.name), memberRole: str(dd.role), memberEmail: '', studentId: '' };
    await evStartPast(null, el, base);
  },
});
Object.assign(CHANGES, {
  'ev-past-role': (el) => { const o = el.selectedOptions[0], f = el.form && el.form.querySelector('[name=role]'); if (o && f && !f.value.trim()) f.value = o.dataset.role || ''; },
});
async function evStartPast(form, btn, base) {
  const term = evalTerm();
  const t = now(), id = base.memberUid ? evalDocId(term, base.memberUid, S.me.uid) : evalDocId(term, 'n-' + slug(base.memberName).slice(0, 60), S.me.uid);
  const exist = evalById(id);
  if (exist) { closeModal(); return openEval(id); }
  await withBusy(btn, async () => {
    try {
      await Backend.setDoc('evaluations', id, evMemberDoc({ ...base, term, by: S.me.uid, byName: S.me.name, scores: {}, items: evItemSnap(itemsForRole(base.memberRole)), overall: null, strengths: '', improvements: '', comments: '',
        evaluator: S.me.name || str((S.data.settings || {}).advisorName), evalDate: '', status: 'draft', att: null, createdAt: t, updatedAt: t, finalAt: null, publishedAt: null }));
      closeModal(); openEval(id);
    } catch (e) { if (form) formErr(form, friendlyError(e)); else toast(friendlyError(e), true); }
  });
}
Object.assign(FORMS, {
  'ev-add-term'(form, fd) {
    if (!isAdmin()) return formErr(form, 'Only an Advisor can do this.');
    const raw = val(fd, 'term').replace(/\s+/g, ' ');
    const term = (termFrom(raw) || raw).slice(0, 40);
    if (!term) return formErr(form, 'Write the term, e.g. 2024-2025.');
    if (term === evCurrentTerm()) return formErr(form, 'That’s the current term.');
    S.evExtraTerms = [...new Set([...arr(S.evExtraTerms), term])];
    S.evTerm = term; closeModal(); S.view = 'evaluations'; render(); window.scrollTo(0, 0);
  },
  async 'ev-past-member'(form, fd, btn) {
    if (!isAdmin()) return formErr(form, 'Only an Advisor can do this.');
    const m = evPersonByUid(val(fd, 'uid')); if (!m) return formErr(form, 'Choose the person.');
    const role = canonicalPosition(val(fd, 'role')); if (!role) return formErr(form, 'Write the position they held that term.');
    await evStartPast(form, btn, { memberUid: m.id, memberName: m.name, memberRole: role, memberEmail: str(m.email), studentId: str(m.studentId) });
  },
  async 'ev-past-name'(form, fd, btn) {
    if (!isAdmin()) return formErr(form, 'Only an Advisor can do this.');
    const name = val(fd, 'name').replace(/\s+/g, ' ').slice(0, 80); if (!name) return formErr(form, 'Write their name.');
    const role = canonicalPosition(val(fd, 'role')); if (!role) return formErr(form, 'Write the position they held that term.');
    const term = evalTerm();
    const same = S.data.evaluations.find(e => e.term === term && evMine(e) && nameKey(e.memberName) === nameKey(name));
    if (same) { closeModal(); return openEval(same.id); }
    await evStartPast(form, btn, { memberUid: '', nameOnly: true, memberName: name, memberRole: role, memberEmail: '', studentId: '' });
  },
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-evbind],[data-evpbind],[data-ibind]');
  if (!el) return;
  if (S.view === 'eval' && S.ev) {
    if (el.dataset.evbind) { S.ev.draft[el.dataset.evbind] = el.value; evDirty(); }
    else if (el.dataset.evpbind) { S.ev.privDraft[el.dataset.evpbind] = el.value; evDirty(); }
  }
  if (el.dataset.ibind && S.view === 'evalitems' && S.evItems) {
    const [i, f] = el.dataset.ibind.split('.');
    const it = S.evItems.items[Number(i)]; if (it) it[f] = el.value;
    evItemsDirty();
  }
});

/* ---------------- demo data ---------------- */
function seedEvaluations(ctx) {
  const { t, D, T, put, get, all } = ctx;
  const term = '2025-2026';
  const links = get('settings', 'links') || {};
  const since = (links.termStarts || {})[term] || links.termStart || '';
  const docs = all('documents').map(([id, d]) => ({ id, ...d }));
  const mk = (adv, uid, o) => {
    const m = get('members', uid); if (!m) return;
    const items = itemsForRole(m.role, DEFAULT_EVAL_ITEMS), id = evalDocId(term, uid, adv.uid);
    const scores = o.scores || {};
    const locked = o.status !== 'draft';
    put('evaluations', id, evMemberDoc({ memberUid: uid, memberName: m.name, memberRole: m.role, memberEmail: str(m.email), studentId: str(m.studentId), term, by: adv.uid, byName: adv.name,
      scores, items: evItemSnap(items), overall: evalOverall(scores, items).avg, strengths: o.strengths || '', improvements: o.improvements || '', comments: o.comments || '',
      evaluator: adv.name, evalDate: o.evalDate || '', status: o.status, att: locked ? evAttSnap(evCountAtt(docs, uid, m.name, since, '')) : null,
      createdAt: t - 20 * D, updatedAt: o.at || t - 2 * D, finalAt: locked ? o.at || t - 2 * D : null, publishedAt: o.status === 'published' ? o.pubAt : null }));
    if (o.rec) put('evalPrivate', id, { recommendation: o.rec, recNote: o.recNote || '', updatedAt: o.at || t - 2 * D });
  };
  const [a1, a2] = DEMO_ADMINS;
  mk(a1, 'demo-pres', { status: 'published', at: t - 7 * D, pubAt: t - 6 * D, evalDate: addDays(T, -7), rec: 'lead', recNote: 'Could mentor the new committee next term.',
    scores: { commitment: 5, reliability: 5, communication: 4, teamwork: 4, initiative: 5, conduct: 5, 'pos-president': 4 },
    strengths: 'Chaired every committee meeting well and kept the Annual Concert on schedule. Gave clear direction when the plans changed.',
    improvements: 'Hand more of the event logistics to the directors so they can grow into the role.',
    comments: 'Thank you for a strong term. Keep building the links with other clubs.' });
  mk(a1, 'demo-sec', { status: 'final', at: t - 3 * D, evalDate: addDays(T, -3), rec: 'continue',
    scores: { commitment: 4, reliability: 5, communication: 4, teamwork: 4, initiative: 3, conduct: 5, 'pos-secretary': 5 },
    strengths: 'Minutes are accurate and go out on time. Notices are ready seven days ahead.',
    improvements: 'Follow up the matters arising before the next meeting, not at it.' });
  mk(a1, 'demo-tre', { status: 'draft', at: t - 1 * D, scores: { commitment: 4, reliability: 4, communication: 3 }, strengths: 'Keeps the cashbook up to date.' });
  // The second Advisor publishes the President's later, and is still writing the Secretary's (made up).
  mk(a2, 'demo-pres', { status: 'published', at: t - 2 * D, pubAt: t - 1 * D, evalDate: addDays(T, -2), rec: 'lead',
    scores: { commitment: 4, reliability: 5, communication: 4, teamwork: 5, initiative: 4, conduct: 5, 'pos-president': 4 },
    strengths: 'Brought the committee together after the venue change and kept everyone informed.',
    improvements: 'Start the activity proposals earlier so the Secretary isn’t rushed.',
    comments: 'Well done this term.' });
  mk(a2, 'demo-sec', { status: 'draft', at: t - 1 * D, scores: { commitment: 4, reliability: 4 } });
  // What the President sees: the average of both published evaluations.
  const pub = all('evaluations').map(([id, d]) => ({ id, ...d })).filter(e => e.status === 'published' && e.term === term);
  [...new Set(pub.map(e => e.memberUid))].forEach(uid => { const l = pub.filter(e => e.memberUid === uid); put('evalSummary', evSummaryId(term, uid), evBuildSummary(l, l[0])); });
}
