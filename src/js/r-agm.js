/* =====================================================================
   AGM PAGE (module "agm"): everything about the Annual General Meeting in one place, in the menu
   for the committee and the Advisors. The next AGM (or the one just held) with a countdown, a
   checklist from the constitution with the person in charge and due dates (before, on the day,
   after), the results, and earlier general meetings. Items the Hub can see tick themselves (notice
   issued, handover notes, quorum, election, committee invited, first meeting called…); the others
   are ticked by hand and stored like a meeting checklist: meetings/{agmId}/checks/agm-….
   The AGM itself is still a meeting of type "Annual General Meeting" (b-meetings.js, l-agm.js).
   ===================================================================== */
const AGMP_PHASES = { before: 'Before the AGM', day: 'On the day', after: 'After the AGM' };
const AGMP_RECENT_DAYS = 60;   // after this long, a held AGM's follow-up steps leave the page's top card
HOOKS.data.agmChecks = () => ({});
const AGMP = { unsub: null, mid: '', fail: '' };
function agmpStop() { if (AGMP.unsub) { try { AGMP.unsub(); } catch (_) { /* gone */ } } AGMP.unsub = null; AGMP.mid = ''; AGMP.fail = ''; }
HOOKS.watch.push(({ me }) => { agmpStop(); if (me.type !== 'crew') watchers.push(agmpStop); });
// One listener, on the current AGM's checks (needed for the page, the dashboard card and to-dos).
HOOKS.afterRender.push(() => {
  if (S.boot !== 'app' || !S.me || isCrew()) return;
  const m = agmpCurrent();
  const id = m ? m.id : '';
  if (id === AGMP.mid || (id && AGMP.fail === id)) return;
  agmpStop();
  if (!id) return;
  AGMP.mid = id;
  AGMP.unsub = Backend.watchCol(`meetings/${id}/checks`, (list) => { S.data.agmChecks = { ...(S.data.agmChecks || {}), [id]: list }; scheduleRender(); }, null,
    () => { AGMP.fail = id; S.data.agmChecks = { ...(S.data.agmChecks || {}), [id]: [] }; scheduleRender(); });
});

/* ---------------- which AGM ---------------- */
const agmpLive = (m) => m && m.meetingType === 'agm' && m.status !== 'cancelled';
// The next AGM still planned (even if its date has passed and nobody marked it held), else the one held in the
// last 60 days, including one added as a past record (so its after-AGM steps and the invite still work).
function agmpCurrent() {
  const T = todayStr();
  const list = arr(S.data.meetings).filter(m => agmpLive(m));
  const planned = list.filter(m => m.status === 'planned' && !m.legacy).sort(byDateTime)[0];
  if (planned) return planned;
  return list.filter(m => m.status === 'held' && m.date <= T && m.date >= addDays(T, -AGMP_RECENT_DAYS)).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
const agmpLast = () => arr(S.data.meetings).filter(m => agmpLive(m) && m.status === 'held').sort((a, b) => b.date.localeCompare(a.date))[0] || null;
const agmpDays = (date) => Math.round((parseDate(date) - parseDate(todayStr())) / 86400000);
function agmpWhen(m) {
  const d = agmpDays(m.date);
  if (m.status === 'held') return d === 0 ? 'Held today' : `Held ${-d} day${d === -1 ? '' : 's'} ago`;
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d > 1) return `In ${d} days`;
  return `${-d} day${d === -1 ? '' : 's'} ago: not marked as held yet`;
}
// The AGM is held in the last quarter of the calendar year (Art. 7.1.1): due by this year's 31 December, unless this
// year's AGM has been held (one held from July on counts, in case Student Affairs set an earlier date), then next year's.
const agmpInQuarter = (date) => Number(str(date).slice(5, 7)) >= 10;
function agmpDueBy() {
  const T = todayStr(), y = Number(T.slice(0, 4));
  const last = agmpLast();
  const heldThisYear = !!last && last.date >= `${y}-07-01` && last.date.slice(0, 4) === String(y);
  return heldThisYear ? `${y + 1}-12-31` : `${y}-12-31`;
}
const agmpCanPlan = () => !!S.me && !isCrew() && (isAdmin() || PLANNER_ROLES.includes(myRole()));
// The committee that writes handover notes for this AGM: this term's, or (once the new term has begun at this AGM) last term's.
function agmpOutTerm(m) { const t = termNow(); return t.start && m && t.start >= m.date ? termPrevLabel() : t.label; }
const agmpNewTermStarted = (m) => { const t = termNow(); return !!(m && t.start && t.start >= m.date); };

/* ---------------- the checklist (constitution) ---------------- */
// due: days from the AGM date. auto(m, ctx) → text when the Hub can see it's done. act(m, ctx) → a button.
const AGMP_ITEMS = [
  { ph: 'before', id: 'agm-date', text: 'Date and venue set, in October–December, within the AGM dates Student Affairs announces', pic: ['President', 'Vice President'], ref: '7.1.1', due: -21,
    auto: (m) => agmpInQuarter(m.date) ? `Planned for ${fmtDate(m.date)}` : '',
    warn: (m) => agmpInQuarter(m.date) ? '' : 'The date is outside October–December: check Student Affairs has agreed.' },
  { ph: 'before', id: 'agm-notice', text: 'Notice of the AGM to all members and the Advisor, at least 7 days before', pic: ['Secretary'], ref: '7.1.2, 13.3', due: -7,
    auto: (m) => { const n = docsFor(m.id, 'notice')[0]; return n && n.status === 'issued' ? `Issued ${fmtStamp(n.issuedAt)}${isShortNotice(n) ? ' (short notice)' : ''}` : ''; },
    act: (m) => { const n = docsFor(m.id, 'notice')[0]; return n ? `<button class="btn btn-ghost btn-sm" data-act="open-doc" data-id="${esc(n.id)}">${ic('mail', 13)} ${n.status === 'issued' ? 'Notice' : 'Open draft'}</button>` : (isAdmin() || DOC_PREP_ROLES.includes(myRole()) || arr(m.noticeWriters).includes(S.me.uid)) ? `<button class="btn btn-subtle btn-sm" data-act="create-doc" data-type="notice" data-link="${esc(m.id)}">${ic('plus', 13)} Write the notice</button>` : ''; } },
  { ph: 'before', id: 'agm-nominations', text: 'Nominations opened for every position (self-nomination too) and candidates listed', pic: ['Secretary', 'President'], ref: '10.2.2', due: -3 },
  { ph: 'before', id: 'agm-report', text: 'Annual report of the outgoing Executive Committee', pic: ['Secretary'], ref: '6.3.3', due: -3 },
  { ph: 'before', id: 'agm-accounts', text: 'Statement of accounts for the financial year, audited', pic: ['Treasurer'], ref: '6.4.2, 12.2.1', due: -3,
    act: () => `<button class="btn btn-ghost btn-sm" data-act="nav" data-view="accounts">${ic('book', 13)} Club accounts</button>` },
  { ph: 'before', id: 'agm-auditor', text: 'Candidate auditor for the coming year found', pic: ['Treasurer'], ref: '12.1', due: -1 },
  { ph: 'before', id: 'agm-handover', text: 'Handover notes ready from every Exco', pic: ['All'], ref: '5.5', due: -1,
    auto: (m, c) => c.ho.member ? (c.ho.mine ? 'Yours is ready' : '') : (c.ho.ready === ALL_ROLES.length ? `All ${ALL_ROLES.length} ready` : ''),
    note: (m, c) => c.ho.member ? (c.ho.mine ? '' : `Yours (${myRole()}): not ready yet`) : `${c.ho.ready} of ${ALL_ROLES.length} ready`,
    act: () => `<button class="btn btn-ghost btn-sm" data-act="nav" data-view="handover">${ic('swap', 13)} Handover</button>` },
  { ph: 'before', id: 'agm-reg', text: 'Registration list of active members, and ballot papers if voting by ballot', pic: ['Secretary'], ref: '4.2, 9.1.1', due: -1 },
  { ph: 'day', id: 'agm-quorum', text: 'Registration and quorum: one-half of the active members', pic: ['Secretary'], ref: '8.1.1', due: 0,
    auto: (m, c) => c.q && c.q.ok ? `Quorum met: ${num(c.r.attended)} of ${num(c.r.activeMembers)}` : '',
    note: (m, c) => c.q && c.q.ok === false ? `No quorum. ${c.q.next}` : '',
    act: (m) => `<button class="btn btn-ghost btn-sm" data-act="open-meeting" data-id="${esc(m.id)}">${ic('clipboard', 13)} AGM record</button>` },
  { ph: 'day', id: 'agm-election', text: 'Election of the new committee, one position after another', pic: ['President'], ref: '9.1, 10.2.4', due: 0,
    auto: (m, c) => c.els.length && c.els.every(e => e.elected) ? `${c.els.length} position${c.els.length === 1 ? '' : 's'} elected` : '',
    note: (m, c) => c.els.some(e => e.status === 'tie') ? 'A tie is waiting for the chair’s casting vote (Art. 9.2.3).' : '' },
  { ph: 'day', id: 'agm-auditor-appointed', text: 'Auditor appointed for the coming year', pic: ['President'], ref: '12.1', due: 0 },
  { ph: 'after', id: 'agm-sa', text: 'AGM minutes and the Student Club and Society Registration / Renewal Form sent to Student Affairs', pic: ['Secretary'], ref: '10.3.1', due: 14,
    act: (m) => { const mn = docsFor(m.id, 'minutes')[0]; return mn ? `<button class="btn btn-ghost btn-sm" data-act="open-doc" data-id="${esc(mn.id)}">${ic('file', 13)} Minutes</button>` : m.status === 'held' && (isAdmin() || DOC_PREP_ROLES.includes(myRole()) || arr(m.minuteWriters).includes(S.me.uid)) ? `<button class="btn btn-subtle btn-sm" data-act="create-doc" data-type="minutes" data-link="${esc(m.id)}">${ic('plus', 13)} Minutes</button>` : ''; } },
  { ph: 'after', id: 'agm-invite', text: 'Elected committee invited to the Hub', pic: ['Advisor'], ref: '5.2', due: 7,
    auto: (m) => { const at = num((S.data.settings || {}).committeeImportedAt); return at && at >= parseDate(m.date).getTime() ? `Committee imported ${fmtStamp(at)}` : ''; },
    act: (m) => isAdmin() && m.status === 'held' ? `<button class="btn btn-subtle btn-sm" data-act="agm-invite" data-id="${esc(m.id)}">${ic('userPlus', 13)} Invite</button>` : '' },
  { ph: 'after', id: 'agm-first', text: 'First meeting of the new committee, called by the new President; the old committee hands over all records', pic: ['President'], ref: '5.5', due: 14,
    auto: (m) => { const f = agmpFirstMeeting(m); return f ? `${f.status === 'held' ? 'Held' : 'Called for'} ${fmtDate(f.date)}` : ''; },
    act: (m) => { const f = agmpFirstMeeting(m); return f ? `<button class="btn btn-ghost btn-sm" data-act="open-meeting" data-id="${esc(f.id)}">${ic('chat', 13)} Meeting</button>` : m.status === 'held' && agmpCanPlan() ? `<button class="btn btn-subtle btn-sm" data-act="agmp-first" data-id="${esc(m.id)}">${ic('plus', 13)} Call it</button>` : ''; } },
  { ph: 'after', id: 'agm-carry', text: 'Unfinished activities and meetings carried over, or kept in last term’s records', pic: ['Advisor'], due: 14,
    auto: (m) => { if (!agmpNewTermStarted(m)) return ''; const p = carryPending(); return p.acts.length + p.meets.length === 0 ? 'All decided' : ''; },
    note: (m) => agmpNewTermStarted(m) ? '' : 'Starts once the new committee is imported with the AGM date as the term start.',
    act: (m) => isAdmin() && agmpNewTermStarted(m) ? `<button class="btn btn-ghost btn-sm" data-act="nav" data-view="carry">${ic('refresh', 13)} Carry over</button>` : '' },
  { ph: 'after', id: 'agm-handover-read', text: 'Handover notes read by the new holders', pic: ['All'], ref: '5.5', due: 14,
    auto: (m, c) => c.hoRead.member ? (c.hoRead.mine ? 'You’ve read yours' : '') : (c.hoRead.total && c.hoRead.read === c.hoRead.total ? `All ${c.hoRead.total} read` : ''),
    note: (m, c) => c.hoRead.member ? (c.hoRead.mine === false ? 'Yours is waiting to be read' : c.hoRead.mine === null ? 'No handover notes for your position yet' : '') : c.hoRead.total ? `${c.hoRead.read} of ${c.hoRead.total} read` : 'No handover notes ready yet',
    act: () => `<button class="btn btn-ghost btn-sm" data-act="nav" data-view="handover">${ic('swap', 13)} Handover</button>` },
  { ph: 'after', id: 'agm-approved', text: 'Registration / Renewal Form approved by the Principal: the new committee is formally appointed', pic: ['Secretary'], ref: '10.3.2', due: 30 },
];
const agmpFirstMeeting = (m) => arr(S.data.meetings).filter(x => x.meetingType === 'first-after-agm' && x.status !== 'cancelled' && x.date >= m.date).sort(byDateTime)[0] || null;
// What the Hub knows, worked out once per render.
function agmpCtx(m) {
  const r = m ? agmRecord(m) : null;
  const q = r ? agmQuorum(m, r) : null;
  const els = r ? arr(r.election).map(p => agmElect(p)).filter(e => e.status !== 'empty') : [];
  const out = agmpOutTerm(m), member = S.me && S.me.type === 'member' && !S.viewAs;
  const hoOut = ALL_ROLES.map(role => hoFor(out, role));
  const ready = hoOut.filter(h => h && h.status !== 'draft').length;
  const mineOut = member ? hoFor(out, myRole()) : null;
  const inc = member && typeof hoIncoming === 'function' ? hoIncoming() : null;
  const ackable = hoOut.filter(h => h && h.status !== 'draft');
  return {
    r: r || null, q, els,
    // Members only see their own position's notes, so they get their own status; the Advisors get the counts.
    ho: { ready, member, mine: !!(mineOut && mineOut.status !== 'draft') },
    hoRead: { total: ackable.length, read: ackable.filter(h => h.status === 'acknowledged').length, member,
      mine: inc && inc.fromUid !== S.me.uid ? inc.status === 'acknowledged' : null },
  };
}
function agmpItems(m) {
  const st = {}; arr((S.data.agmChecks || {})[m.id]).forEach(s => { st[s.id] = s; });
  const c = agmpCtx(m), T = todayStr();
  return AGMP_ITEMS.map(it => {
    const auto = it.auto ? hookCall(it.auto, m, c) || '' : '';
    const s = st[it.id] || null;
    const done = !!auto || !!(s && s.done);
    const due = addDays(m.date, it.due);
    // Once the AGM is held, preparation that wasn't ticked is history (no "overdue"); follow-up notes only matter then.
    const past = m.status === 'held' && it.ph === 'before';
    const showNote = it.ph !== 'after' || m.status === 'held';
    return { ...it, auto, s, done, dueDate: due, past, late: !done && !past && due < T, note: it.note && showNote ? hookCall(it.note, m, c) || '' : '', warn: it.warn && !past ? hookCall(it.warn, m) || '' : '', btn: it.act && S.me ? hookCall(it.act, m, c) || '' : '' };
  });
}
// Who may tick by hand: the Advisors, President, VP, Secretary and the item's person in charge.
function agmpCanTick(m, it) {
  if (!S.me || isCrew() || S.viewAs || !m || m.status === 'cancelled') return false;
  if (isAdmin()) return true;
  const r = myRole();
  return !!r && (['President', 'Vice President', 'Secretary'].includes(r) || it.pic.includes(r) || it.pic.includes('All'));
}
const agmpPicText = (pic) => pic.map(p => p === 'All' ? 'Every Exco' : p).join(', ');
function agmpRow(m, it) {
  const can = !it.auto && agmpCanTick(m, it);
  const dot = it.auto ? `<span class="check-dot on" title="${esc(it.auto)}">${ic('check', 13)}</span>`
    : can ? `<button class="check-dot ${it.done ? 'on' : ''}" data-act="agmp-tick" data-id="${esc(m.id)}" data-item="${esc(it.id)}" aria-pressed="${it.done}" aria-label="${it.done ? 'Mark not done' : 'Mark done'}: ${esc(it.text)}">${it.done ? ic('check', 13) : ''}</button>`
    : `<span class="check-dot ${it.done ? 'on' : ''}">${it.done ? ic('check', 13) : ''}</span>`;
  const when = it.done ? '' : it.past ? '<span class="chip plain chip-draft">Not ticked</span>' : `<span class="chip plain ${it.late ? 'chip-rejected' : ''}">${it.late ? 'Overdue · ' : ''}${it.due === 0 ? 'On the day' : 'By ' + esc(fmtDate(it.dueDate))}</span>`;
  const status = it.auto ? esc(it.auto) : it.s && it.s.done ? `Done by ${esc(it.s.doneByName || '')}, ${esc(fmtStamp(it.s.doneAt))}` : '';
  return `<div class="li chk-item agmp-item ${it.done ? 'is-done' : ''}" data-agmp="${esc(it.id)}">${dot}
    <div class="li-main"><div class="chk-text">${esc(it.text)}</div>
      <div class="chk-pic small muted">${esc(agmpPicText(it.pic))}${it.ref ? ` · Art. ${esc(it.ref)}` : ''}${status ? ' · ' + status : ''}</div>
      ${it.note && !it.done ? `<div class="small agmp-note">${esc(it.note)}</div>` : ''}${it.warn ? `<div class="small agmp-warn">${ic('alert', 12)} ${esc(it.warn)}</div>` : ''}</div>
    <div class="li-side agmp-side">${when}${it.btn}</div></div>`;
}
function agmpChecklist(m, o = {}) {
  const items = agmpItems(m);
  const groups = Object.keys(AGMP_PHASES).map(ph => ({ ph, list: items.filter(i => i.ph === ph) }));
  const done = items.filter(i => i.done).length;
  const loading = !Array.isArray((S.data.agmChecks || {})[m.id]) && !AGMP.fail;
  return `<div class="card agmp-check"><div class="card-head"><div><h3>Checklist</h3><div class="sub">${loading ? 'Loading…' : `${done} of ${items.length} done`} · from the constitution; items the Hub can see tick themselves</div></div></div>
    <div class="chk-phase-bar">${typeof chkBar === 'function' ? chkBar(done, items.length, 'AGM checklist') : ''}</div>
    ${groups.map(g => `<div class="chk-mgroup"><div class="chk-mgroup-head">${esc(AGMP_PHASES[g.ph])} <span class="muted">${g.list.filter(i => i.done).length}/${g.list.length}</span></div><div class="list">${g.list.map(it => agmpRow(m, it)).join('')}</div></div>`).join('')}</div>`;
}

/* ---------------- the page ---------------- */
function agmpHero(m) {
  if (!m) {
    const last = agmpLast(), due = agmpDueBy();
    return `<div class="card agmp-hero"><div class="card-body agmp-hero-body"><span class="role-ic agmp-hero-ic">${ic('medal', 22)}</span><div style="min-width:0;flex:1">
      <h3 style="margin:0 0 4px">No AGM planned yet</h3>
      <p class="small" style="margin:0;color:var(--ink-2)">The next AGM is due by <b>${esc(fmtDate(due, { long: true }))}</b>: it’s held in October–December (Art. 7.1.1), within the dates Student Affairs announces.${last ? ` The last one was on ${esc(fmtDate(last.date, { long: true }))}.` : ''}</p></div>
      ${agmpCanPlan() ? `<button class="btn btn-primary" data-act="agmp-plan">${ic('plus', 16)} Plan the AGM</button>` : '<span class="small muted">The President or VP plans it.</span>'}</div></div>`;
  }
  const d = agmpDays(m.date), held = m.status === 'held';
  const c = agmpCtx(m);
  const stat = (v, l) => `<div><b>${esc(String(v))}</b><span>${esc(l)}</span></div>`;
  return `<div class="card agmp-hero"><div class="card-body agmp-hero-body"><span class="role-ic agmp-hero-ic">${ic('medal', 22)}</span><div style="min-width:0;flex:1">
      <div class="row row-wrap" style="gap:8px;margin-bottom:4px"><span class="chip ${held ? 'chip-approved' : d < 0 ? 'chip-pending' : 'chip-accent'}">${esc(agmpWhen(m))}</span>${typeof meetingChip === 'function' ? meetingChip(m) : ''}${m.carry ? carryChip(m) : ''}</div>
      <h3 style="margin:0 0 4px">${esc(m.title)}</h3>
      <p class="small" style="margin:0;color:var(--ink-2)">${esc(fmtDate(m.date, { long: true }))}${m.time ? ', ' + esc(timeRange(m.time, m.endTime)) : ''}${m.venue ? ' · ' + esc(m.venue) : ''}</p></div>
      <div class="row row-wrap agmp-hero-btns"><button class="btn btn-primary" data-act="open-meeting" data-id="${esc(m.id)}">${ic('chat', 16)} Open the meeting</button></div></div>
    ${!held && d < 0 && (agmpCanPlan() || myRole() === 'Secretary') ? `<div class="card-body" style="padding-top:0"><div class="notice">${ic('alert', 17)}<div>The date has passed. On the meeting page, mark it as held (then record the results), or move it if it was postponed (Art. 8.1.2: without a quorum, call it again 5 to 10 days later).</div></div></div>` : ''}
    ${c.r ? `<div class="agm-stats agmp-stats">${stat(num(c.r.attended), 'attended')}${stat(num(c.r.activeMembers) || '—', 'active members')}${stat(c.q && c.q.ok ? 'Met' : c.q && c.q.ok === false ? 'Not met' : '—', 'quorum')}${stat(c.els.filter(e => e.elected).length, 'elected')}</div>` : ''}</div>`;
}
function agmpResults(m) {
  const r = agmRecord(m);
  if (!r) return '';
  const els = arr(r.election).map(p => ({ p, e: agmElect(p) })).filter(x => x.e.elected || x.e.status === 'tie');
  const mo = arr(r.motions), passed = mo.filter(x => agmResult(x) === 'passed').length;
  return `<div class="card"><div class="card-head"><div><h3>Results</h3><div class="sub">${mo.length ? `${passed} of ${mo.length} motion${mo.length === 1 ? '' : 's'} passed · ` : ''}${els.filter(x => x.e.elected).length} elected</div></div>
      <div class="row row-wrap" style="gap:6px"><button class="btn btn-ghost btn-sm" data-act="agm-pdf" data-id="${esc(m.id)}">${ic('printer', 14)} PDF</button><button class="btn btn-ghost btn-sm" data-act="open-meeting" data-id="${esc(m.id)}">Full record</button></div></div>
    ${els.length ? `<div class="list">${els.map(({ p, e }) => `<div class="li"><span class="role-ic">${ic((ROLES[typeof canonicalPosition === 'function' ? canonicalPosition(p.position) : p.position] || {}).icon || 'user', 15)}</span><div class="li-main"><div class="li-title">${esc(e.elected || 'Tie: ' + e.tied.join(' / '))}</div><div class="li-sub">${esc(p.position || '')}</div></div><div class="li-side"><span class="chip ${agmElectChip(e)[1]}">${agmElectChip(e)[0]}</span></div></div>`).join('')}</div>` : '<div class="card-body small muted">No election results recorded.</div>'}</div>`;
}
function renderAgmPage() {
  if (isCrew()) return '';
  const m = agmpCurrent();
  const past = arr(S.data.meetings).filter(x => ['agm', 'egm'].includes(x.meetingType) && (!m || x.id !== m.id)).sort((a, b) => b.date.localeCompare(a.date));
  const head = pageHead('Annual General Meeting', 'Held once a year in October–December (Art. 7.1.1). Members hear the annual report and the audited accounts, elect the new Executive Committee one position at a time, and appoint the auditor. The outgoing committee stays in office until the new committee’s first meeting (Art. 5.5).',
    '');
  const preview = !m ? `<div class="card"><div class="card-head"><div><h3>What the checklist will cover</h3><div class="sub">It starts when the AGM is planned in the Hub</div></div></div>
      ${Object.entries(AGMP_PHASES).map(([ph, label]) => `<div class="chk-mgroup"><div class="chk-mgroup-head">${esc(label)}</div><div class="list">${AGMP_ITEMS.filter(i => i.ph === ph).map(i => `<div class="li chk-item"><span class="check-dot"></span><div class="li-main"><div class="chk-text">${esc(i.text)}</div><div class="chk-pic small muted">${esc(agmpPicText(i.pic))}${i.ref ? ' · Art. ' + esc(i.ref) : ''}</div></div></div>`).join('')}</div></div>`).join('')}</div>` : '';
  return head + `<div class="stack" style="gap:16px">${agmpHero(m)}
    ${m ? `<div class="agmp-grid"><div class="stack" style="gap:16px">${agmpChecklist(m)}</div><div class="stack" style="gap:16px">${m.status === 'held' ? agmpResults(m) : ''}${agmpRules()}</div></div>` : preview + agmpRules()}
    ${past.length ? `<div class="card"><div class="card-head"><div><h3>Earlier general meetings</h3><div class="sub">AGMs and EGMs, newest first</div></div></div><div class="list">${past.map(x => meetingRow(x)).join('')}</div></div>` : ''}</div>`;
}
function agmpRules() {
  return `<div class="card"><div class="card-head"><div><h3>The rules in short</h3><div class="sub">From the constitution</div></div>${constitutionUrlOk() ? `<a class="btn btn-ghost btn-sm" href="${esc(clubLinks().constitutionUrl)}" target="_blank" rel="noopener noreferrer">${ic('external', 13)} Constitution</a>` : ''}</div>
    <div class="card-body"><ul class="agmp-rules small">
      <li><b>Notice:</b> at least 7 days before, to all members (Art. 7.1.2); the Advisor is told too (Art. 13.3).</li>
      <li><b>Quorum:</b> one-half of the active members (Art. 8.1.1, 9.1.3). Without it, call the AGM again 5 to 10 days later, with the same agenda, and it goes ahead with whoever comes (Art. 8.1.2).</li>
      <li><b>Voting:</b> by ballot or show of hands, eligible members present only, no proxies (Art. 9.1); a tie is decided by the chair’s casting vote (Art. 9.2.3).</li>
      <li><b>Election:</b> every Exco position, one after another (Art. 5.2, 10.2.4); anyone may nominate themselves or others (Art. 10.2.2). One auditor is appointed (Art. 12.1).</li>
      <li><b>After:</b> AGM minutes and the Registration / Renewal Form to Student Affairs within 2 weeks (Art. 10.3.1); the new committee is appointed once the Principal approves it (Art. 10.3.2). Its first meeting is within 2 weeks of the election, where the old committee hands over all records (Art. 5.5). The financial year restarts at the AGM (Art. 11.1).</li>
    </ul></div></div>`;
}
const constitutionUrlOk = () => typeof clubLinks === 'function' && /^https:\/\//.test(str(clubLinks().constitutionUrl));
HOOKS.views.agm = { title: 'AGM', render: renderAgmPage, crew: false };
HOOKS.nav.push({ v: 'agm', icon: 'medal', who: 'both', after: 'meetings', badge: () => agmpMyTodos().filter(t => t.hot).length });

/* ---------------- actions ---------------- */
Object.assign(ACTS, {
  'agmp-plan'() {
    if (!agmpCanPlan()) return toast('The President, VP or an Advisor plans the AGM.', true);
    // A date in the last quarter (Art. 7.1.1): 20 November, or two weeks from today once the quarter has begun.
    const due = agmpDueBy(), y = due.slice(0, 4), T = todayStr();
    const date = T < `${y}-10-01` ? `${y}-11-20` : addDays(T, 14);
    openMeetingForm(null, { meetingType: 'agm', title: `Annual General Meeting ${y}`, date: date > due ? due : date });
  },
  'agmp-first'(d) {
    const m = meetingById(d.id); if (!m || !agmpCanPlan()) return;
    openMeetingForm(null, { meetingType: 'first-after-agm', title: `First meeting of the ${agmTermFor(m)} committee`, date: addDays(m.date, 7) });
  },
  async 'agmp-tick'(d, el) {
    const m = meetingById(d.id); if (!m) return toast('That meeting no longer exists.', true);
    const it = agmpItems(m).find(x => x.id === d.item); if (!it) return;
    if (it.auto) return toast(it.auto + '. It ticks itself.');
    if (!agmpCanTick(m, it)) return toast(`This is ticked by ${agmpPicText(it.pic)}, the President, VP, Secretary or an Advisor.`, true);
    const done = !(it.s && it.s.done), col = `meetings/${m.id}/checks`;
    if (!done && it.s.doneBy !== S.me.uid && !isAdmin()) return toast(`Only ${it.s.doneByName || 'whoever ticked it'} or an Advisor can untick this.`, true);
    await withBusy(el, async () => {
      try {
        if (it.s) await Backend.updateDoc(col, it.id, { ...chkDoneData(done), ...actorStamp() });
        else await Backend.setDoc(col, it.id, { ...chkDoneData(done), ...actorStamp() });
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
});

/* ---------------- elsewhere: to-dos, dashboard, overview, meeting page ---------------- */
// Items in my charge, not done, due within 10 days or overdue. Notice, handover, Student Affairs and carry-over
// already have their own to-dos.
const AGMP_OWN_TODO = ['agm-notice', 'agm-handover', 'agm-handover-read', 'agm-sa', 'agm-carry', 'agm-quorum', 'agm-election', 'agm-date', 'agm-auditor-appointed'];
function agmpMyTodos() {
  if (!S.me || isCrew() || S.viewAs) return [];
  const m = agmpCurrent(); if (!m) return [];
  const T = todayStr(), r = isAdmin() ? 'Advisor' : myRole();
  return agmpItems(m).filter(it => !it.done && !it.past && !AGMP_OWN_TODO.includes(it.id) && (it.pic.includes(r) || (isAdmin() && it.pic.includes('Advisor')))
      && it.dueDate <= addDays(T, 10) && (m.status === 'held' || it.ph === 'before'))
    .map(it => ({ icon: 'medal', hot: it.late, title: `AGM: ${it.text}`, sub: `${it.late ? 'Overdue: was due ' : 'Due '}${fmtDate(it.dueDate)} · Art. ${it.ref || ''}`.replace(/ · Art\. $/, ''), act: 'data-act="nav" data-view="agm"', cta: 'AGM page' }));
}
HOOKS.todos.push(agmpMyTodos);
// The "send to Student Affairs" to-do goes once it's ticked on the AGM page.
const _agmpDocTodos = docTodos;
docTodos = function () {
  const out = _agmpDocTodos.apply(this, arguments);
  const sent = arr(S.data.meetings).filter(m => m.meetingType === 'agm' && arr((S.data.agmChecks || {})[m.id]).some(s => s.id === 'agm-sa' && s.done)).map(m => m.id);
  return sent.length ? out.filter(t => !(/Submit AGM minutes/.test(t.title) && sent.some(id => str(t.act).includes(id)))) : out;
};
function agmpSoonCard() {
  const m = agmpCurrent(); if (!m) return '';
  const d = agmpDays(m.date);
  if (m.status === 'planned' ? d > 45 : d < -21) return '';
  const items = agmpItems(m), done = items.filter(i => i.done).length, late = items.filter(i => i.late).length;
  return `<div class="card agmp-soon"><div class="card-head"><div><h3>${m.status === 'held' ? 'After the AGM' : 'AGM'} · ${esc(agmpWhen(m))}</h3><div class="sub">${esc(fmtDate(m.date, { long: true }))} · ${done} of ${items.length} checklist items done${late ? ` · <b style="color:var(--rejected)">${late} overdue</b>` : ''}</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="agm">AGM page</button></div></div>`;
}
HOOKS.dashCards.push(() => S.me && S.me.type === 'member' ? agmpSoonCard() : '');
HOOKS.overviewCards.push(() => isAdmin() ? agmpSoonCard() || (agmpCurrent() ? '' : (() => { const due = agmpDueBy(); return agmpDays(due) <= 130 ? `<div class="card agmp-soon"><div class="card-head"><div><h3>AGM not planned yet</h3><div class="sub">Due in October–December, by ${esc(fmtDate(due, { long: true }))} (Art. 7.1.1)</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="agm">AGM page</button></div></div>` : ''; })()) : '');
HOOKS.meetingCards.push((m) => {
  if (!m || m.meetingType !== 'agm' || isCrew()) return '';
  const cur = agmpCurrent();
  if (!cur || cur.id !== m.id) return '';
  const items = agmpItems(m), done = items.filter(i => i.done).length;
  return `<div class="notice info agmp-link" style="margin-top:14px">${ic('medal', 17)}<div><b>AGM checklist: ${done} of ${items.length} done.</b> Preparation, the day and what comes after are on the <button class="link-btn" data-act="nav" data-view="agm">AGM page</button>.</div></div>`;
});

/* ---------------- demo: the next AGM, in early December (made up) ---------------- */
HOOKS.seed.push((ctx) => {
  const y = Number(ctx.T.slice(0, 4)), date = ctx.T <= `${y}-11-24` ? `${y}-12-04` : `${y + 1}-12-04`;
  const pres = ctx.people.find(p => p.role === 'President'), sec = ctx.people.find(p => p.role === 'Secretary');
  if (!pres || !sec) return;
  ctx.put('meetings', 'mt-agm27', { title: `Annual General Meeting ${date.slice(0, 4)}`, meetingType: 'agm', date, time: '14:00', endTime: '16:30', venue: 'Auditorium', agenda: [], activityId: '',
    noticeWriters: [sec.uid], minuteWriters: [sec.uid], status: 'planned', initiatedBy: { uid: pres.uid, name: pres.name, role: 'President' },
    createdAt: ctx.t - 2 * ctx.D, updatedAt: ctx.t - 2 * ctx.D, lastEditedBy: pres.uid, lastEditedByName: pres.name });
  ctx.put('meetings/mt-agm27/checks', 'agm-nominations', { done: true, doneBy: sec.uid, doneByName: sec.name, doneAt: ctx.t - ctx.D, updatedAt: ctx.t - ctx.D, lastEditedBy: sec.uid, lastEditedByName: sec.name });
});
