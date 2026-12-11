/* =====================================================================
   AGM / EGM RECORD — registration, quorum, and what happened under each agenda item (notes, the
   motions and the election), on the meeting page of any AGM or EGM (past records too). The record
   follows the agenda as issued (the Hub notice's, else the meeting's) and keeps it as recorded.
   Kept in a sub-document so the meeting's own writes and rules stay as they are:
     meetings/{id}/agm/record  { registered, attended, activeMembers, quorumNeed, quorumMet, quorumText,
       attendees [name], absentees [{name, reason}] (absent with apologies), items [{agenda, notes}], motions [{title, for, against, abstain, result, manual, agenda}],
       election [{position, candidates [{name, email, votes}], decided, elected, tie}], electionAgenda, notes,
       createdAt, updatedAt, lastEditedBy, lastEditedByName }
   Edit: Secretary, the meeting's minute takers, President, VP, Advisors (not once cancelled). Read: committee.
   Candidates' emails are kept only for the people elected, for the invite.
   ===================================================================== */
const AGM_TYPES = ['agm', 'egm'];
const AGM_MAX = { attendees: 400, absentees: 200, motions: 30, positions: 20, cands: 12 };
// Absent with apologies, one per line: "Name - reason" (also "–", "—" or ":" between them).
function agmAbsParse(text) {
  return str(text).split(/\n+/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).map(l => {
    const m = /^(.+?)\s*(?:\s[-–—]\s|:\s*)\s*(.*)$/.exec(l);
    return m ? { name: m[1].trim(), reason: m[2].trim() } : { name: l.replace(/\s*[-–—:]+$/, '').trim(), reason: '' };
  });
}
const agmAbsLine = (a) => `${str(a.name).trim()}${str(a.reason).trim() ? ' (' + str(a.reason).trim() + ')' : ''}`;
// Sign-off: who prepared the minutes, chosen in the record like a meeting's minutes (7-docs.js signerCard).
// { uid ('' for someone not in the Hub), name, role }; none = automatic (the minutes' writer or the Secretary).
function agmSignerOf(r) {
  const s = r && r.signer;
  return s && typeof s === 'object' && str(s.name).trim() ? { uid: str(s.uid), name: str(s.name).trim(), role: str(s.role).trim() || 'Secretary' } : null;
}
// An AGM's minutes whose Prepared by comes from the record (the minutes don't name their own).
function agmSignerChosen(d) {
  const m = agmMinutesMeeting(d), b = (S.doc && d && S.doc.id === d.id ? S.doc.draft.body : d && d.body) || {};
  return !!m && !(b.signer && typeof b.signer === 'object') && !!agmSignerOf(agmRecord(m));
}
const agmIs = (m) => !!m && AGM_TYPES.includes(m.meetingType);
const agmLabel = (m) => (m && m.meetingType === 'egm' ? 'EGM' : 'AGM');
HOOKS.data.agm = () => ({});
let agmWatching = {};
HOOKS.watch.push(() => { agmWatching = {}; });   // startWatchers() has just stopped the old listeners
// The record for a meeting: undefined while loading, null if there is none yet.
function agmRecord(m) {
  if (!m || isCrew()) return null;
  if (!agmWatching[m.id]) {
    agmWatching[m.id] = true;
    const set = (d) => { S.data.agm = { ...(S.data.agm || {}), [m.id]: d || null }; scheduleRender(); };
    watchers.push(Backend.watchDoc(`meetings/${m.id}/agm`, 'record', set, () => set(null)));
  }
  return (S.data.agm || {})[m.id];
}
function agmCanEdit(m) {
  if (!S.me || isCrew() || !agmIs(m) || m.status === 'cancelled') return false;
  if (agmLocked(m)) return false;   // fixed with the submitted / approved AGM minutes
  if (isAdmin() || myRole() === 'Secretary') return true;   // after the meeting: only the Secretary and the Advisors (rules)
  return m.status === 'planned' && (PLANNER_ROLES.includes(myRole()) || arr(m.minuteWriters).includes(S.me.uid));
}
const agmInt = (v) => { const s = str(v).trim(); if (s === '') return null; const n = Number(s); return Number.isInteger(n) && n >= 0 && n <= 100000 ? n : NaN; };

/* ---------------- what the numbers mean ---------------- */
// The club's quorum rule for general meetings (quorumInfo in 7-docs.js): one-half of the active members for an AGM
// (Art. 8.1.1, 9.1.3 with elections) and an EGM (Art. 8.2). Without a quorum an AGM is called again 5–10 days later
// (Art. 8.1.2); an EGM is cancelled.
function agmQuorum(m, r) {
  const hasElection = arr(r.election).some(p => arr(p.candidates).some(c => str(c && c.name).trim()));
  const q = quorumInfo({ meetingType: m.meetingType, activeMembers: r.activeMembers, membersPresent: r.attended, rows: hasElection ? [{ agenda: 'Election of the new Executive Committee' }] : [] });
  const need = /:\s*(\d+)\.\s*$/.exec(q.text);
  return { ok: q.ok, text: q.text, need: need ? Number(need[1]) : null, next: q.next || '' };
}
const agmAutoResult = (x) => num(x.for) > num(x.against) ? 'passed' : 'failed';
const agmResult = (x) => x.manual && ['passed', 'failed'].includes(x.result) ? x.result : agmAutoResult(x);
const AGM_RESULT = { passed: ['Passed', 'chip-approved'], failed: ['Not passed', 'chip-rejected'] };
// Most votes wins; one candidate is elected unopposed; a tie waits for a decision (decided = the name chosen).
function agmElect(p) {
  const cands = arr(p.candidates).filter(c => str(c.name).trim());
  if (!cands.length) return { status: 'empty', elected: '', tied: [] };
  if (cands.length === 1) return { status: 'unopposed', elected: str(cands[0].name).trim(), tied: [] };
  const top = Math.max(...cands.map(c => num(c.votes)));
  const best = cands.filter(c => num(c.votes) === top);
  if (best.length === 1) return { status: 'won', elected: str(best[0].name).trim(), tied: [] };
  const pick = best.find(c => nameKey(c.name) === nameKey(p.decided));
  return { status: pick ? 'decided' : 'tie', elected: pick ? str(pick.name).trim() : '', tied: best.map(c => str(c.name).trim()) };
}
const agmElectChip = (e) => ({ won: ['Elected', 'chip-approved'], unopposed: ['Unopposed', 'chip-approved'], decided: ['Tie decided', 'chip-accent'], tie: ['Tie: to decide', 'chip-pending'], empty: ['No candidates', 'chip-draft'] })[e.status];

/* ---------------- the agenda the record follows ---------------- */
// The meeting's agenda as issued: the Hub notice's agenda, else the meeting's own (a past meeting's is typed in its form).
const AGM_ITEM_MAX = 25;
const agmKey = (t) => str(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const agmIsElection = (t) => /\belect/i.test(str(t));
function agmAgendaSrc(m) {
  const n = typeof docsFor === 'function' ? docsFor(m.id, 'notice')[0] : null;
  const fromNotice = n ? arr((n.body || {}).agenda).map(str).filter(x => x.trim()) : [];
  return (fromNotice.length ? fromNotice : arr(m.agenda).map(str).filter(x => x.trim())).slice(0, AGM_ITEM_MAX);
}
// The record by agenda item: [{ agenda, notes, motions, election }] in order, then what isn't under an item.
function agmByItem(m, r) {
  const items = arr(r.items).filter(it => it && str(it.agenda).trim()).map(it => ({ agenda: str(it.agenda), notes: str(it.notes), motions: [], election: false }));
  const at = (t) => { const k = agmKey(t); return k ? items.findIndex(it => agmKey(it.agenda) === k) : -1; };
  const other = [];
  arr(r.motions).forEach((x, i) => { const k = at(x.agenda); (k >= 0 ? items[k].motions : other).push({ x, n: i + 1 }); });
  const ea = 'electionAgenda' in r ? at(r.electionAgenda) : items.findIndex(it => agmIsElection(it.agenda));
  if (ea >= 0) items[ea].election = true;
  return { items, other, electionPlaced: ea >= 0 };
}

/* ---------------- card on the meeting page ---------------- */
function agmMotionRow({ x, n }) {
  const res = AGM_RESULT[agmResult(x)];
  return `<div class="li"><div class="li-main"><div class="li-title" style="white-space:normal">Motion ${n}: ${esc(x.title)}</div><div class="li-sub">For ${num(x.for)} · Against ${num(x.against)} · Abstain ${num(x.abstain)}${x.manual ? ' · result set by hand' : ''}</div></div><div class="li-side"><span class="chip ${res[1]}">${res[0]}</span></div></div>`;
}
function agmElectRows(els) {
  return els.map(({ p, e }) => { const c = agmElectChip(e); return `<div class="li"><div class="li-main"><div class="li-title" style="white-space:normal">${esc(p.position || 'Position')}: ${e.elected ? esc(e.elected) : e.status === 'tie' ? 'tie between ' + e.tied.map(esc).join(' and ') : '—'}</div>
          <div class="li-sub" style="white-space:normal">${arr(p.candidates).filter(x => str(x.name).trim()).map(x => `${esc(x.name)}${e.status === 'unopposed' && str(x.votes) === '' ? '' : ' ' + num(x.votes)}`).join(' · ')}</div></div><div class="li-side"><span class="chip ${c[1]}">${c[0]}</span></div></div>`; }).join('');
}
function agmCard(m, o = {}) {
  const r = 'rec' in o ? o.rec : agmRecord(m), ed = agmCanEdit(m) && !o.ro, L = agmLabel(m);
  const head = (extra) => `<div class="card-head"><div><h3>${L} record</h3><div class="sub">${o.inMinutes ? `Part of these minutes: registration and quorum, then each agenda item’s motions${m.meetingType === 'agm' ? ' and the election' : ''}, and the attendance list` : `Registration, quorum and each agenda item: what was decided, the motions${m.meetingType === 'agm' ? ' and the election' : ''}`}</div></div>${extra || ''}</div>`;
  if (r === undefined) return `<div class="card agm-card">${head()}<div class="card-body small muted">Loading…</div></div>`;
  if (!r) return `<div class="card agm-card">${head()}<div class="card-body"><p class="small" style="margin:0 0 ${ed ? 12 : 0}px;color:var(--ink-2)">${m.status === 'cancelled' ? 'The meeting was cancelled.' : `Not recorded yet. ${ed ? 'After the meeting, record who came, whether there was a quorum, and what happened under each agenda item: the motions, the votes and the election.' : 'The Secretary records the results after the meeting.'}`}</p>
      ${ed ? `<button class="btn btn-primary btn-sm" data-act="agm-edit" data-id="${esc(m.id)}">${ic('edit', 14)} Record the results</button>` : ''}${agmMinutesNote(m, o)}</div></div>`;
  const q = agmQuorum(m, r);
  const els = arr(r.election).map(p => ({ p, e: agmElect(p) })).filter(x => str(x.p.position).trim() || x.e.status !== 'empty');
  const invitable = els.filter(x => x.e.elected && validEmail((arr(x.p.candidates).find(c => nameKey(c.name) === nameKey(x.e.elected)) || {}).email)).length;
  const stat = (v, l) => `<div><b>${v == null || v === '' ? '—' : esc(str(v))}</b><span>${l}</span></div>`;
  const B = agmByItem(m, r);
  const itemsHtml = B.items.length ? `<div><div class="label">Agenda</div><ol class="agm-items">${B.items.map(it => `<li><div class="agm-item-t">${esc(it.agenda)}</div>
      ${str(it.notes).trim() ? `<div class="small agm-item-n">${esc(it.notes)}</div>` : ''}
      ${it.motions.length ? `<div class="list agm-list">${it.motions.map(agmMotionRow).join('')}</div>` : ''}
      ${it.election && els.length ? `<div class="list agm-list">${agmElectRows(els)}</div>` : ''}
      ${!str(it.notes).trim() && !it.motions.length && !(it.election && els.length) ? '<div class="small muted">Nothing recorded</div>' : ''}</li>`).join('')}</ol></div>` : '';
  return `<div class="card agm-card">${head(`<button class="btn btn-ghost btn-sm" data-act="agm-pdf" data-id="${esc(m.id)}">${ic('printer', 14)} PDF</button>`)}
    <div class="card-body stack" style="gap:16px">${o.inMinutes ? '' : agmNextStepsHtml(m)}${agmMinutesNote(m, o)}${o.inMinutes ? '' : (() => { const sg = agmPrepSigner(m, r); return `<p class="small muted agm-prep" style="margin:0">Prepared by: ${esc(sg.name || '(Name)')} (${esc(sg.role)})${agmCanEdit(m) && !agmLocked(m) && !(agmMinutesOf(m) && (agmMinutesOf(m).body || {}).signer) ? '. To change it: Edit, then Sign-off.' : ''}</p>`; })()}
      <div><div class="agm-stats">${stat(r.registered, 'registered')}${stat(r.attended, 'attended')}${stat(r.activeMembers, 'active members')}${stat(q.need, 'needed for quorum')}</div>
        <div class="notice ${q.ok === false ? '' : 'info'}" style="margin-top:10px">${ic(q.ok === false ? 'alert' : q.ok ? 'check' : 'info', 17)}<div>${q.ok === false ? '<b>No quorum.</b> ' : q.ok ? '<b>Quorum met.</b> ' : ''}${esc(q.text)}${q.ok === false && q.next ? ` ${esc(q.next)}` : ''}</div></div>
        ${agmCountCheck(r)}
        ${arr(r.absentees).length ? `<details class="agm-names"><summary class="small">${arr(r.absentees).length} absent with apologies</summary><ul class="small agm-abs" style="margin:6px 0 0;padding-left:18px;color:var(--ink-2)">${arr(r.absentees).map(a => `<li>${esc(str(a.name))}${str(a.reason).trim() ? ` <span class="muted">· ${esc(str(a.reason))}</span>` : ''}</li>`).join('')}</ul></details>` : ''}
        ${arr(r.attendees).length ? `<details class="agm-names"><summary class="small">${arr(r.attendees).length} attendee name${arr(r.attendees).length === 1 ? '' : 's'} recorded</summary><p class="small" style="margin:6px 0 0;color:var(--ink-2)">${arr(r.attendees).map(esc).join(', ')}</p></details>` : ''}</div>
      ${itemsHtml}
      ${!B.items.length && agmAgendaSrc(m).length && ed ? `<div class="notice">${ic('info', 17)}<div>This record was saved before it followed the agenda. Press <b>Edit</b> to record each agenda item.</div></div>` : ''}
      ${B.other.length ? `<div><div class="label">${B.items.length ? 'Other motions' : 'Motions'}</div><div class="list agm-list">${B.other.map(agmMotionRow).join('')}</div></div>` : ''}
      ${els.length && !B.electionPlaced ? `<div><div class="label">Election</div><div class="list agm-list">${agmElectRows(els)}</div></div>` : ''}
      ${str(r.notes).trim() ? `<div><div class="label">Notes</div><div class="prose-ro small" style="white-space:pre-wrap">${esc(r.notes)}</div></div>` : ''}
      <div class="row row-wrap">${ed ? `<button class="btn btn-ghost btn-sm" data-act="agm-edit" data-id="${esc(m.id)}">${ic('edit', 14)} Edit</button>` : ''}
        ${isAdmin() && m.meetingType === 'agm' && (!m.legacy || m.date >= addDays(todayStr(), -60)) && els.some(x => x.e.elected) ? `<button class="btn ${invitable ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="agm-invite" data-id="${esc(m.id)}">${ic('userPlus', 14)} Invite the elected committee</button>` : ''}</div>
      <p class="small muted" style="margin:0">Last saved by ${esc(r.lastEditedByName || '')} · ${esc(fmtStamp(r.updatedAt))}</p>
    </div></div>`;
}
HOOKS.meetingCards.push((m) => agmIs(m) ? agmCard(m) : '');
// Numbers that don't add up: say so (never blocks saving).
function agmCountCheck(r) {
  const reg = r.registered, att = r.attended, act = r.activeMembers;
  const msgs = [];
  if (typeof att === 'number' && typeof act === 'number' && act > 0 && att > act) msgs.push(`More members attended (${att}) than there are active members (${act}). Check the active member count: only eligible members count for the quorum.`);
  if (typeof reg === 'number' && typeof act === 'number' && act > 0 && reg > act) msgs.push(`More members registered (${reg}) than there are active members (${act}). Check both numbers.`);
  return msgs.length ? `<div class="notice" style="margin-top:8px">${ic('alert', 17)}<div>${msgs.map(esc).join('<br>')}</div></div>` : '';
}

/* ---------------- editor (modal; the draft lives in S.agmDraft) ---------------- */
// Draft: items [{ agenda, notes }], motions [{ ..., at: item index or -1 }], electionAt (item index or -1).
const agmBlankCand = () => ({ name: '', email: '', votes: '' });
const agmBlankMotion = (at = -1) => ({ title: '', for: '', against: '', abstain: '', result: '', at });
function agmDraftFrom(m, r) {
  const x = r ? clone(r) : null;
  const s = (v) => (v == null ? '' : String(v));
  const election = x ? arr(x.election).map(p => ({ position: str(p.position), decided: str(p.decided), candidates: arr(p.candidates).map(c => ({ name: str(c.name), email: str(c.email), votes: s(c.votes) })) }))
    : m.meetingType === 'agm' ? ALL_ROLES.map(position => ({ position, decided: '', candidates: [agmBlankCand()] })) : [];
  // The record keeps the agenda as it was recorded; a new record (or one saved before this) starts from the meeting's agenda.
  const saved = x ? arr(x.items).filter(it => it && str(it.agenda).trim()).map(it => ({ agenda: str(it.agenda), notes: str(it.notes) })) : [];
  const items = saved.length ? saved : agmAgendaSrc(m).map(a => ({ agenda: a, notes: '' }));
  const at = (t) => { const k = agmKey(t); return k ? items.findIndex(it => agmKey(it.agenda) === k) : -1; };
  const electionAt = x && 'electionAgenda' in x ? at(x.electionAgenda) : items.findIndex(it => agmIsElection(it.agenda));
  return { mid: m.id, createdAt: x ? x.createdAt : null, registered: s(x && x.registered), attended: s(x && x.attended), activeMembers: s(x && x.activeMembers),
    attendeesText: x ? arr(x.attendees).join('\n') : '', absenteesText: x ? arr(x.absentees).map(a => `${str(a.name)}${str(a.reason).trim() ? ' - ' + str(a.reason) : ''}`).join('\n') : '',
    notes: x ? str(x.notes) : '', pasteText: '', signer: x && agmSignerOf(x) ? { ...agmSignerOf(x), uid: str(x.signer.uid) } : null,
    items, electionAt,
    motions: x ? arr(x.motions).map(o => ({ title: str(o.title), for: s(o.for), against: s(o.against), abstain: s(o.abstain), result: o.manual ? str(o.result) : '', at: at(o.agenda) })) : [],
    election };
}
const agmFid = (path) => 'agm_' + path.replace(/[^a-zA-Z0-9]/g, '_');
function agmDraftRecord(D) {   // the draft as numbers, for the live bits
  const n = (v) => (str(v).trim() === '' ? null : num(v));
  return { registered: n(D.registered), activeMembers: n(D.activeMembers), attended: n(D.attended), election: D.election,
    motions: D.motions.map(o => ({ ...o, manual: !!o.result })) };
}
function agmQuorumHtml(m, D) {
  const r = agmDraftRecord(D), q = agmQuorum(m, r);
  return `<div class="notice ${q.ok === false ? '' : 'info'}">${ic(q.ok === false ? 'alert' : q.ok ? 'check' : 'info', 17)}<div>${q.ok === false ? '<b>No quorum.</b> ' : q.ok ? '<b>Quorum met.</b> ' : ''}${esc(q.text)}${q.ok === false && q.next ? ` ${esc(q.next)}` : ''}</div></div>${agmCountCheck(r)}`;
}
function agmElectHtml(p, i) {
  const e = agmElect(p);
  if (e.status === 'tie') return `<div class="agm-tie"><span class="chip chip-pending">Tie</span> <label for="${agmFid(`election.${i}.decided`)}" class="small">Casting vote of the chair (Art. 9.2.3) for</label>
    <select class="input input-sm" id="${agmFid(`election.${i}.decided`)}" data-agmbind="election.${i}.decided"><option value="">Choose who is elected…</option>${e.tied.map(n => `<option ${nameKey(n) === nameKey(p.decided) ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>`;
  const c = agmElectChip(e);
  return e.elected ? `<span class="chip ${c[1]}">${c[0]}</span> <b>${esc(e.elected)}</b>${e.status === 'decided' ? `<button type="button" class="link-btn small" data-act="agm-undecide" data-i="${i}" style="margin-left:6px">Change</button>` : ''}` : '<span class="small muted">Add the candidates and their votes</span>';
}
function agmForm(focusId) {
  const D = S.agmDraft; const m = D && meetingById(D.mid); if (!m) return;
  const num_ = (path, label, v, o = {}) => `<div class="field"><label for="${agmFid(path)}">${label}</label><input class="input" type="number" min="0" max="100000" step="1" inputmode="numeric" id="${agmFid(path)}" data-agmbind="${path}" value="${esc(v)}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>${o.help ? `<span class="help">${o.help}</span>` : ''}</div>`;
  const motion = (o, i) => `<div class="agm-motion">
      <div class="agm-row1"><span class="n">${i + 1}</span><input class="input" id="${agmFid(`motions.${i}.title`)}" data-agmbind="motions.${i}.title" value="${esc(o.title)}" maxlength="200" placeholder="Motion, e.g. To adopt the audited accounts" aria-label="Motion ${i + 1}">
        <button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="agm-del" data-what="motion" data-i="${i}" aria-label="Remove motion ${i + 1}">${ic('x', 14)}</button></div>
      <div class="agm-votes">${[['for', 'For'], ['against', 'Against'], ['abstain', 'Abstain']].map(([k, l]) => `<label class="agm-vote"><span>${l}</span><input class="input input-sm" type="number" min="0" step="1" inputmode="numeric" id="${agmFid(`motions.${i}.${k}`)}" data-agmbind="motions.${i}.${k}" value="${esc(o[k])}"></label>`).join('')}
        <label class="agm-vote"><span>Result</span><select class="input input-sm" id="${agmFid(`motions.${i}.result`)}" data-agmbind="motions.${i}.result"><option value="" data-agm-auto="${i}">Auto: ${AGM_RESULT[agmAutoResult(o)][0]}</option><option value="passed" ${o.result === 'passed' ? 'selected' : ''}>Passed</option><option value="failed" ${o.result === 'failed' ? 'selected' : ''}>Not passed</option></select></label></div></div>`;
  const motionsAt = (k) => D.motions.map((o, i) => (o.at === k ? motion(o, i) : '')).join('');
  const addMotion = (k) => `<button type="button" class="btn btn-subtle btn-sm" data-act="agm-add" data-what="motion" data-at="${k}">${ic('plus', 14)} ${k >= 0 ? 'Motion under this item' : 'Add a motion'}</button>`;
  const positions = D.election.map((p, i) => `<div class="agm-pos">
      <div class="agm-row1"><input class="input" list="agm-roles" id="${agmFid(`election.${i}.position`)}" data-agmbind="election.${i}.position" value="${esc(p.position)}" maxlength="60" placeholder="Position" aria-label="Position ${i + 1}">
        <button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="agm-del" data-what="position" data-i="${i}" aria-label="Remove position ${i + 1}">${ic('x', 14)}</button></div>
      ${p.candidates.map((c, j) => `<div class="agm-cand"><input class="input input-sm" id="${agmFid(`election.${i}.candidates.${j}.name`)}" data-agmbind="election.${i}.candidates.${j}.name" value="${esc(c.name)}" maxlength="80" placeholder="Candidate’s name" aria-label="Candidate ${j + 1} for position ${i + 1}">
          <input class="input input-sm" type="email" id="${agmFid(`election.${i}.candidates.${j}.email`)}" data-agmbind="election.${i}.candidates.${j}.email" value="${esc(c.email)}" maxlength="120" placeholder="Email (for the invite)" aria-label="Email of candidate ${j + 1}">
          <input class="input input-sm agm-v" type="number" min="0" step="1" inputmode="numeric" id="${agmFid(`election.${i}.candidates.${j}.votes`)}" data-agmbind="election.${i}.candidates.${j}.votes" value="${esc(c.votes)}" placeholder="Votes" aria-label="Votes for candidate ${j + 1}">
          <button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="agm-del" data-what="cand" data-i="${i}" data-j="${j}" aria-label="Remove candidate ${j + 1}">${ic('x', 14)}</button></div>`).join('')}
      <div class="agm-pos-foot"><button type="button" class="btn btn-subtle btn-sm" data-act="agm-add" data-what="cand" data-i="${i}">${ic('plus', 14)} Candidate</button><div id="agm-elect-${i}" class="agm-elect">${agmElectHtml(p, i)}</div></div></div>`).join('');
  const electionBlock = `<div class="agm-election" data-agm-election>
      <div class="field" style="margin-bottom:8px"><label for="agm_electionAt">Recorded under</label><select class="input input-sm" id="agm_electionAt" data-agmbind="electionAt">
        <option value="-1" ${D.electionAt < 0 ? 'selected' : ''}>Its own section, after the agenda</option>
        ${D.items.map((it, k) => `<option value="${k}" ${D.electionAt === k ? 'selected' : ''}>${k + 1}. ${esc(str(it.agenda).slice(0, 80) || 'Agenda item ' + (k + 1))}</option>`).join('')}</select></div>
      <datalist id="agm-roles">${ALL_ROLES.map(r => `<option value="${esc(r)}">`).join('')}</datalist>
      ${positions || '<p class="small muted">No positions yet.</p>'}
      <button type="button" class="btn btn-subtle btn-sm" data-act="agm-add" data-what="position">${ic('plus', 14)} Add a position</button>
      <p class="small muted" style="margin-top:6px">Vote position by position (Art. 10.2.4), by ballot or show of hands (Art. 9.1.1). The candidate with the most votes is elected; a single candidate is elected unopposed; a tie is decided by the chair’s casting vote (Art. 9.2.3). Emails are kept only for the people elected, so the Advisor can invite them.</p></div>`;
  const hasElection = m.meetingType === 'agm' || D.election.length > 0;
  const items = D.items.map((it, k) => `<div class="agm-item" data-agm-item="${k}">
      <div class="agm-row1"><span class="n">${k + 1}</span><input class="input agm-item-title" id="${agmFid(`items.${k}.agenda`)}" data-agmbind="items.${k}.agenda" value="${esc(it.agenda)}" maxlength="200" placeholder="Agenda item" aria-label="Agenda item ${k + 1}">
        <button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="agm-del" data-what="item" data-i="${k}" aria-label="Remove agenda item ${k + 1}">${ic('x', 14)}</button></div>
      <div class="agm-item-body">
        <div class="field"><label for="${agmFid(`items.${k}.notes`)}" class="small">What was presented or decided</label><textarea class="input" id="${agmFid(`items.${k}.notes`)}" data-agmbind="items.${k}.notes" rows="2" maxlength="1000" placeholder="${esc(agmIsElection(it.agenda) ? 'e.g. Nominations read out; voting by ballot' : 'What was presented, discussed or agreed')}">${esc(it.notes)}</textarea></div>
        ${motionsAt(k)}
        ${hasElection && D.electionAt === k ? electionBlock : ''}
        <div class="row row-wrap" style="gap:8px">${addMotion(k)}</div>
      </div></div>`).join('');
  const srcStd = (MEETING_TYPES[m.meetingType] || {}).agenda || [];
  const noItems = `<div class="agm-empty"><p class="small" style="margin:0 0 8px;color:var(--ink-2)">${m.legacy ? 'This past meeting has no agenda yet.' : 'This meeting has no agenda yet.'} Paste the agenda from the notice, one item per line, so the record follows it item by item.</p>
      <textarea class="input" id="agm_pasteText" data-agmbind="pasteText" rows="4" maxlength="3000" placeholder="1. Constitution update&#10;2. Election of the committee&#10;3. …">${esc(D.pasteText)}</textarea>
      <div class="row row-wrap" style="gap:8px;margin-top:8px"><button type="button" class="btn btn-primary btn-sm" data-act="agm-paste">Use this agenda</button>${srcStd.length ? `<button type="button" class="btn btn-ghost btn-sm" data-act="agm-std">Use the standard ${esc(agmLabel(m))} agenda</button>` : ''}</div>
      ${m.legacy ? '<p class="small muted" style="margin:8px 0 0">Saving also adds it to the past meeting, so its page and any minutes in the Hub follow it.</p>' : ''}</div>`;
  const otherMotions = motionsAt(-1);
  openModal(`${modalHead(`${agmLabel(m)} record: ${esc(m.title)}`)}
    <form data-form="agm" id="agm-form" novalidate><div class="modal-body stack" style="gap:18px">
      <section><h4 class="agm-h">Registration and quorum</h4><div class="form-grid">
        ${num_('registered', 'Members registered', D.registered, { help: 'Signed up or on the registration list' })}${num_('attended', 'Members who attended', D.attended, { help: 'Eligible members present: counts for the quorum' + (typeof clqAgmHint === 'function' && !m.legacy ? clqAgmHint(m) : '') })}
        ${num_('activeMembers', 'Active members in the club', D.activeMembers, { ph: 'For the quorum', help: 'All active members, not only those who came' + (typeof clmCountHint === 'function' && !m.legacy ? clmCountHint(m.date, 'clm-use-agm', D.activeMembers) : '') })}
        <div class="field full" id="agm-q">${agmQuorumHtml(m, D)}</div>
        <div class="field full"><label for="agm_attendeesText">Attendee names (optional)</label><textarea class="input" id="agm_attendeesText" data-agmbind="attendeesText" rows="3" maxlength="20000" placeholder="One name per line">${esc(D.attendeesText)}</textarea><span class="help">Names only: no emails, phone numbers or student IDs.</span></div>
        <div class="field full"><label for="agm_absenteesText">Absent with apologies (optional)</label><textarea class="input" id="agm_absenteesText" data-agmbind="absenteesText" rows="3" maxlength="20000" placeholder="One per line: name - reason, e.g. Member Name - clinical placement">${esc(D.absenteesText || '')}</textarea><span class="help">Name, a dash, then the reason they gave. Printed in the minutes under Absent with Apologies. No emails, phone numbers or student IDs.</span></div>
      </div></section>
      <section><h4 class="agm-h">Agenda</h4>
        ${D.items.length ? `<p class="small muted" style="margin:-4px 0 10px">${agmItemsSourceNote(m, D)}</p><div class="agm-items-ed">${items}</div>
        <button type="button" class="btn btn-subtle btn-sm" data-act="agm-add" data-what="item">${ic('plus', 14)} Add an agenda item</button>` : noItems}</section>
      ${hasElection && D.electionAt < 0 ? `<section><h4 class="agm-h">Election</h4>${electionBlock}</section>` : ''}
      <section><h4 class="agm-h">${D.items.length ? 'Other motions' : 'Motions'}</h4>${otherMotions || `<p class="small muted">${D.items.length ? 'Motions not under an agenda item, if any.' : 'No motions yet.'}</p>`}
        ${addMotion(-1)}
        <p class="small muted" style="margin-top:6px">Votes by ballot or show of hands, from eligible members present; no proxies (Art. 9.1.1, 9.2.4). A motion passes when more members vote for it than against; on equal votes the chair has a casting vote (Art. 9.2.3), so set the result by hand.</p></section>
      <section><h4 class="agm-h">Notes</h4><div class="field"><label for="agm_notes" class="sr">Notes</label><textarea class="input" id="agm_notes" data-agmbind="notes" rows="3" maxlength="3000" placeholder="e.g. Auditor appointed, items raised under Any others">${esc(D.notes)}</textarea></div></section>
      <section data-agm-sign><h4 class="agm-h">Sign-off</h4>${agmSignHtml(m, D)}</section>
      <div class="form-error" data-err hidden></div>
    </div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save record</button></div></form>`, { wide: true, noFocus: !!focusId, onClose: () => { S.agmDraft = null; } });
  if (focusId) { const el = document.getElementById(focusId); if (el) el.focus(); }
}
// The record form's Sign-off: who prepared the minutes (printed under "Prepared by"), as on a meeting's minutes.
const agmSignLine = (s) => `<p class="doc-signer-line" id="agm-sign-line" style="margin:10px 0 0">${esc(str(s.name).trim() || '(Name)')}<br><span class="muted small">(${esc(str(s.role).trim() || 'Secretary')} of ${esc(CLUB_FULL)})</span></p>`;
function agmSignHtml(m, D) {
  const mn = agmMinutesOf(m), fixed = !!mn && AGM_FIXED.includes(mn.status);
  const mb = mn ? ((S.doc && S.doc.id === mn.id ? S.doc.draft.body : mn.body) || {}) : {};
  const after = `<p class="small muted" style="margin:8px 0 0">Checked by and Approved by are the President (or the VP) and the Advisor who check and approve the ${agmLabel(m)} minutes in the Hub, as for any meeting; e-signatures go on each line then.</p>`;
  if (fixed || (mb.signer && typeof mb.signer === 'object')) {
    const sg = docSigner(mn, mb);
    return `<p class="small" style="margin:0;color:var(--ink-2)">Prepared by ${fixed ? `is fixed with the ${agmLabel(m)} minutes` : `is chosen on the ${agmLabel(m)} minutes page; change it there`}:</p>${agmSignLine(sg)}${after}`;
  }
  const base = docBaseSigner({ type: 'minutes', linkId: m.id });
  const members = S.data.members.slice().sort((x, y) => str(x.name).localeCompare(str(y.name)));
  const cur = D.signer, sel = cur ? (cur.uid && members.some(x => x.id === cur.uid) ? cur.uid : 'other') : '';
  return `<div class="form-grid">
      <div class="field full"><label for="agm_signer">Prepared by</label>
        <select class="input" id="agm_signer" data-agmsigner>
          <option value=""${sel === '' ? ' selected' : ''}>Automatic: ${esc(base.name || 'the Secretary')} (${esc(base.role)})</option>
          ${members.map(x => `<option value="${esc(x.id)}"${sel === x.id ? ' selected' : ''}>${esc(x.name)} (${esc(x.role)})</option>`).join('')}
          <option value="other"${sel === 'other' ? ' selected' : ''}>Someone else…</option></select>
        <span class="help">Who prepared the minutes: printed under “Prepared by” in the ${agmLabel(m)} minutes and the ${agmLabel(m)} PDF. Automatic is the minutes’ writer or the current Secretary.</span></div>
      ${cur && sel === 'other' ? `<div class="field"><label for="agm_signer_name">Name</label><input class="input" id="agm_signer_name" data-agmbind="signer.name" value="${esc(cur.name)}" maxlength="80" placeholder="Full name"></div>` : ''}
      ${cur ? `<div class="field"><label for="agm_signer_role">Position</label><input class="input" id="agm_signer_role" data-agmbind="signer.role" value="${esc(cur.role)}" maxlength="60" placeholder="e.g. Secretary"></div>` : ''}
    </div>${agmSignLine(cur || base)}${after}`;
}
document.addEventListener('change', (e) => {
  const el = e.target && e.target.closest ? e.target.closest('[data-agmsigner]') : null;
  const D = S.agmDraft; if (!el || !D) return;
  const v = el.value, prev = D.signer;
  if (!v) D.signer = null;
  else if (v === 'other') D.signer = { uid: '', name: prev && !prev.uid ? str(prev.name) : '', role: str(prev && prev.role) || 'Secretary' };
  else { const x = S.data.members.find(y => y.id === v); if (x) D.signer = { uid: x.id, name: str(x.name), role: str(x.role) || 'Secretary' }; }
  agmForm(v === 'other' ? 'agm_signer_name' : 'agm_signer');
});
// Where the agenda in the editor came from.
function agmItemsSourceNote(m, D) {
  const src = agmAgendaSrc(m), same = src.length === D.items.length && src.every((a, k) => agmKey(a) === agmKey(D.items[k].agenda));
  if (same) return docsFor(m.id, 'notice').length ? 'The agenda from the notice. Record what happened under each item.' : 'The meeting’s agenda. Record what happened under each item.';
  if (!src.length) return m.legacy && typeof recCanMeetings === 'function' && recCanMeetings() ? 'Record what happened under each item. Saving also adds this agenda to the past meeting.' : 'Record what happened under each item.';
  return 'The agenda as recorded (it differs from the notice). Add an item for anything raised on the day.';
}
// Live: quorum, auto results and who is elected follow what is typed.
function agmLive(e) {
  const el = e.target && e.target.closest ? e.target.closest('[data-agmbind]') : null;
  if (!el || !S.agmDraft || !el.closest('#agm-form')) return;
  const path = el.dataset.agmbind;
  if (path === 'electionAt') { if (e.type === 'change') { S.agmDraft.electionAt = Number(el.value); agmForm('agm_electionAt'); } return; }
  setPath(S.agmDraft, path, el.value);
  const D = S.agmDraft, m = meetingById(D.mid); if (!m) return;
  if (/^signer\./.test(path)) { const ln = $('#agm-sign-line'); if (ln && D.signer) ln.outerHTML = agmSignLine(D.signer); return; }
  const q = $('#agm-q'); if (q) q.innerHTML = agmQuorumHtml(m, D);
  let x;
  if ((x = /^motions\.(\d+)\./.exec(path))) { const o = D.motions[Number(x[1])], opt = document.querySelector(`[data-agm-auto="${x[1]}"]`); if (o && opt) opt.textContent = 'Auto: ' + AGM_RESULT[agmAutoResult(o)][0]; }
  if ((x = /^election\.(\d+)\.candidates\./.exec(path)) || (e.type === 'change' && (x = /^election\.(\d+)\.decided$/.exec(path)))) {
    const i = Number(x[1]), box = $('#agm-elect-' + i);
    if (box && !(box.contains(el))) box.innerHTML = agmElectHtml(D.election[i], i);
    else if (box && e.type === 'change') box.innerHTML = agmElectHtml(D.election[i], i);
  }
}
document.addEventListener('input', agmLive);
document.addEventListener('change', agmLive);

// The draft → the stored record. Returns { data } or { err, focus }.
function agmClean(D, m, old) {
  const out = {};
  for (const k of ['registered', 'attended', 'activeMembers']) {
    const v = agmInt(D[k]);
    if (Number.isNaN(v)) return { err: 'Registration numbers must be whole numbers from 0.', focus: agmFid(k) };
    out[k] = v;
  }
  const names = str(D.attendeesText).split(/\n+/).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (names.length > AGM_MAX.attendees) return { err: `Up to ${AGM_MAX.attendees} attendee names.`, focus: 'agm_attendeesText' };
  if (names.some(n => /@|\d{5,}/.test(n))) return { err: 'Attendee names only: take out emails, phone numbers and student IDs.', focus: 'agm_attendeesText' };
  out.attendees = names.map(n => n.slice(0, 80));
  const abs = agmAbsParse(D.absenteesText);
  if (abs.length > AGM_MAX.absentees) return { err: `Up to ${AGM_MAX.absentees} people absent with apologies.`, focus: 'agm_absenteesText' };
  if (abs.some(a => /@|\d{5,}/.test(a.name + ' ' + a.reason))) return { err: 'Absent with apologies: names and reasons only, no emails, phone numbers or student IDs.', focus: 'agm_absenteesText' };
  if (abs.some(a => !a.name)) return { err: 'Absent with apologies: start each line with the name.', focus: 'agm_absenteesText' };
  out.absentees = abs.map(a => ({ name: a.name.slice(0, 80), reason: a.reason.slice(0, 200) }));
  // Sign-off: kept only when chosen (else the minutes' writer or the Secretary, worked out when printed).
  const mn = agmMinutesOf(m);
  if (D.signer && !(mn && (AGM_FIXED.includes(mn.status) || (mn.body && mn.body.signer && typeof mn.body.signer === 'object')))) {
    const name = str(D.signer.name).replace(/\s+/g, ' ').trim(), role = str(D.signer.role).replace(/\s+/g, ' ').trim();
    if (!name) return { err: 'Prepared by: type the name, or choose Automatic.', focus: 'agm_signer_name' };
    if (/@|\d{5,}/.test(name + ' ' + role)) return { err: 'Prepared by: a name and position only, no emails or numbers.', focus: D.signer.uid ? 'agm_signer_role' : 'agm_signer_name' };
    out.signer = { uid: str(D.signer.uid).slice(0, 128), name: name.slice(0, 80), role: (role || 'Secretary').slice(0, 60) };
  } else if (old && old.signer && mn && mn.body && mn.body.signer) out.signer = old.signer;   // chosen on the minutes page: keep what was there
  // Agenda items: an item needs its title; the motions and the election under a removed (empty) one go to "other".
  const items = [], newAt = [];
  for (let k = 0; k < D.items.length; k++) {
    const it = D.items[k];
    const agenda = str(it.agenda).replace(/\s+/g, ' ').trim().slice(0, 200), notes = str(it.notes).trim().slice(0, 1000);
    if (!agenda) {
      if (notes || D.motions.some(o => o.at === k && str(o.title).trim())) return { err: `Agenda item ${k + 1} needs its title.`, focus: agmFid(`items.${k}.agenda`) };
      newAt.push(-1); continue;
    }
    if (items.some(x => agmKey(x.agenda) === agmKey(agenda))) return { err: `“${agenda}” is on the agenda twice.`, focus: agmFid(`items.${k}.agenda`) };
    newAt.push(items.length); items.push({ agenda, notes });
  }
  if (items.length > AGM_ITEM_MAX) return { err: `Up to ${AGM_ITEM_MAX} agenda items.` };
  const itemOf = (k) => (k >= 0 && newAt[k] >= 0 ? items[newAt[k]].agenda : '');
  const motions = [];
  for (let i = 0; i < D.motions.length; i++) {
    const o = D.motions[i];
    const title = str(o.title).replace(/\s+/g, ' ').trim().slice(0, 200);
    const n = { for: agmInt(o.for), against: agmInt(o.against), abstain: agmInt(o.abstain) };
    if (!title && n.for == null && n.against == null && n.abstain == null && !o.result) continue;
    if (!title) return { err: `Motion ${i + 1} needs its wording.`, focus: agmFid(`motions.${i}.title`) };
    if ([n.for, n.against, n.abstain].some(Number.isNaN)) return { err: `Motion ${i + 1}: votes must be whole numbers from 0.`, focus: agmFid(`motions.${i}.for`) };
    const x = { title, for: n.for || 0, against: n.against || 0, abstain: n.abstain || 0, manual: ['passed', 'failed'].includes(o.result), agenda: itemOf(o.at) };
    x.result = x.manual ? o.result : agmAutoResult(x);
    motions.push(x);
  }
  if (motions.length > AGM_MAX.motions) return { err: `Up to ${AGM_MAX.motions} motions.` };
  const election = [];
  for (let i = 0; i < D.election.length; i++) {
    const p = D.election[i];
    const position = canonicalPosition(p.position);
    const cands = [];
    for (let j = 0; j < p.candidates.length; j++) {
      const c = p.candidates[j];
      const name = str(c.name).replace(/\s+/g, ' ').trim().slice(0, 80), email = str(c.email).trim().toLowerCase(), votes = agmInt(c.votes);
      if (!name && !email && votes == null) continue;
      if (!name) return { err: `${position || 'Position ' + (i + 1)}: a candidate needs a name.`, focus: agmFid(`election.${i}.candidates.${j}.name`) };
      if (email && (!validEmail(email) || email.length > 120)) return { err: `${name}: check the email address.`, focus: agmFid(`election.${i}.candidates.${j}.email`) };
      if (Number.isNaN(votes)) return { err: `${name}: votes must be a whole number from 0.`, focus: agmFid(`election.${i}.candidates.${j}.votes`) };
      cands.push({ name, email, votes });
    }
    if (!cands.length) continue;   // a position nobody stood for isn't kept (say so in the notes)
    if (!position) return { err: `Name the position for ${cands[0].name}.`, focus: agmFid(`election.${i}.position`) };
    if (cands.length > AGM_MAX.cands) return { err: `${position}: up to ${AGM_MAX.cands} candidates.` };
    if (new Set(cands.map(c => nameKey(c.name))).size < cands.length) return { err: `${position}: the same candidate is listed twice.` };
    const e = agmElect({ candidates: cands, decided: p.decided });
    const keep = new Set([e.elected, ...e.tied].filter(Boolean).map(nameKey));
    election.push({ position, decided: e.status === 'decided' ? e.elected : '', elected: e.elected, tie: e.status === 'tie',
      candidates: cands.map(c => ({ name: c.name, email: keep.has(nameKey(c.name)) ? c.email : '', votes: c.votes })) });
  }
  if (election.length > AGM_MAX.positions) return { err: `Up to ${AGM_MAX.positions} positions.` };
  const q = agmQuorum(m, { activeMembers: out.activeMembers, attended: out.attended, election });
  const t = now();
  return { data: { ...out, quorumNeed: q.need, quorumMet: q.ok, quorumText: q.text.slice(0, 300), items, motions, election, electionAgenda: itemOf(D.electionAt), notes: str(D.notes).trim().slice(0, 3000),
    createdAt: (old && old.createdAt) || D.createdAt || t, updatedAt: t, lastEditedBy: S.me.uid, lastEditedByName: S.me.name } };
}
Object.assign(FORMS, {
  async agm(form, fd, btn) {
    const D = S.agmDraft; const m = D && meetingById(D.mid);
    if (!m) return formErr(form, 'This meeting no longer exists.');
    if (!agmCanEdit(m)) return formErr(form, 'Only the Secretary, the minute takers, the President, the VP or an Advisor can record the results.');
    const old = (S.data.agm || {})[m.id];
    const res = agmClean(D, m, old);
    if (res.err) { formErr(form, res.err); if (res.focus) { const f = document.getElementById(res.focus); if (f) f.focus(); } return; }
    // A past meeting with no agenda takes the one recorded here, so its page and any minutes follow it too.
    const addAgenda = m.legacy && !arr(m.agenda).length && res.data.items.length && typeof recCanMeetings === 'function' && recCanMeetings();
    await withBusy(btn, async () => {
      try {
        if (addAgenda) {
          await Backend.batch([{ op: 'set', col: `meetings/${m.id}/agm`, id: 'record', data: res.data },
            { op: 'update', col: 'meetings', id: m.id, data: { agenda: res.data.items.map(it => it.agenda), ...actorStamp() } }]);
        } else await Backend.setDoc(`meetings/${m.id}/agm`, 'record', res.data);
        S.data.agm = { ...(S.data.agm || {}), [m.id]: res.data };
        S.agmDraft = null; modalCleanup = null; closeModal(); toast(`${agmLabel(m)} record saved`); render();
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'agm-edit': (d) => {
    const m = meetingById(d.id); if (!m) return;
    if (!agmCanEdit(m)) return toast('Only the Secretary, the minute takers, the President, the VP or an Advisor can record the results.', true);
    S.agmDraft = agmDraftFrom(m, (S.data.agm || {})[m.id]); agmForm();
  },
  'agm-add': (d) => {
    const D = S.agmDraft; if (!D) return;
    let focus;
    if (d.what === 'motion') {
      if (D.motions.length >= AGM_MAX.motions) return toast(`Up to ${AGM_MAX.motions} motions.`, true);
      const at = Number(d.at); D.motions.push(agmBlankMotion(Number.isInteger(at) && at >= 0 && at < D.items.length ? at : -1)); focus = agmFid(`motions.${D.motions.length - 1}.title`);
    }
    else if (d.what === 'item') { if (D.items.length >= AGM_ITEM_MAX) return toast(`Up to ${AGM_ITEM_MAX} agenda items.`, true); D.items.push({ agenda: '', notes: '' }); focus = agmFid(`items.${D.items.length - 1}.agenda`); }
    else if (d.what === 'position') { if (D.election.length >= AGM_MAX.positions) return toast(`Up to ${AGM_MAX.positions} positions.`, true); D.election.push({ position: '', decided: '', candidates: [agmBlankCand()] }); focus = agmFid(`election.${D.election.length - 1}.position`); }
    else { const p = D.election[Number(d.i)]; if (!p) return; if (p.candidates.length >= AGM_MAX.cands) return toast(`Up to ${AGM_MAX.cands} candidates.`, true); p.candidates.push(agmBlankCand()); focus = agmFid(`election.${d.i}.candidates.${p.candidates.length - 1}.name`); }
    agmForm(focus);
  },
  'agm-del': (d) => {
    const D = S.agmDraft; if (!D) return;
    if (d.what === 'motion') D.motions.splice(Number(d.i), 1);
    else if (d.what === 'item') {   // its motions and the election move to "other", nothing is lost
      const k = Number(d.i); if (!D.items[k]) return;
      D.items.splice(k, 1);
      D.motions.forEach(o => { if (o.at === k) o.at = -1; else if (o.at > k) o.at -= 1; });
      if (D.electionAt === k) D.electionAt = -1; else if (D.electionAt > k) D.electionAt -= 1;
    }
    else if (d.what === 'position') D.election.splice(Number(d.i), 1);
    else { const p = D.election[Number(d.i)]; if (p) p.candidates.splice(Number(d.j), 1); }
    agmForm('agm-form');
  },
  'agm-paste': () => {
    const D = S.agmDraft; if (!D) return;
    const list = agendaFromText(D.pasteText).map(a => a.slice(0, 200)).slice(0, AGM_ITEM_MAX);
    if (!list.length) { toast('Paste the agenda first, one item per line.', true); const t = $('#agm_pasteText'); if (t) t.focus(); return; }
    agmUseAgenda(D, list); agmForm(agmFid('items.0.notes'));
  },
  'agm-std': () => {
    const D = S.agmDraft, m = D && meetingById(D.mid); if (!m) return;
    agmUseAgenda(D, ((MEETING_TYPES[m.meetingType] || {}).agenda || []).slice()); agmForm(agmFid('items.0.notes'));
  },
  'agm-undecide': (d) => { const D = S.agmDraft; const p = D && D.election[Number(d.i)]; if (!p) return; p.decided = ''; const box = $('#agm-elect-' + d.i); if (box) box.innerHTML = agmElectHtml(p, Number(d.i)); },
  async 'agm-pdf'(d) {
    const m = meetingById(d.id); if (!m) return;
    const mn = agmMinutesOf(m), r = mn && AGM_FIXED.includes(mn.status) ? agmMinRecord(mn, m) : (S.data.agm || {})[m.id];
    if (!r) return toast('Record the results first.', true);
    if (mn && typeof esigEnsure === 'function') await esigEnsure(mn.id);
    openPrintPreview(agmPrintHTML(m, r), { title: `${agmLabel(m)} results` });
  },
  async 'agm-invite'(d) {
    if (!isAdmin()) return toast('Only an Advisor can invite the new committee.', true);
    const m = meetingById(d.id), r = m && (S.data.agm || {})[m.id]; if (!r) return toast('Record the results first.', true);
    const rows = arr(r.election).map(p => ({ p, e: agmElect(p) })).filter(x => x.e.elected).map(({ p, e }) => {
      const c = arr(p.candidates).find(x => nameKey(x.name) === nameKey(e.elected)) || {};
      return { role: canonicalPosition(p.position), name: e.elected.replace(/[\t\n]+/g, ' '), email: str(c.email).trim().toLowerCase() };
    });
    const ok = rows.filter(x => validEmail(x.email)), missing = rows.filter(x => !validEmail(x.email));
    const ties = arr(r.election).filter(p => agmElect(p).status === 'tie').map(p => p.position);
    if (!ok.length) return toast('Add the emails of the people elected in the AGM record first.', true);
    const body = `The committee import opens with <b>${ok.length}</b> ${ok.length === 1 ? 'person' : 'people'} elected. Check it before you apply it: the term, its start date, and whether to remove the people not on the list (untick that if the current committee stays until the handover).`
      + (missing.length ? `<br><br><b>Not included, no email:</b> ${missing.map(x => esc(x.name) + ' (' + esc(x.role) + ')').join(', ')}.` : '')
      + (ties.length ? `<br><br><b>Ties still to decide:</b> ${ties.map(esc).join(', ')}.` : '');
    if (!(await confirmDialog({ title: 'Invite the elected committee?', body, confirm: 'Open the import' }))) return;
    const text = ['Position\tName\tEmail', ...ok.map(x => [x.role, x.name, x.email].join('\t'))].join('\n');
    S.sheetImport = { url: '', paste: text, result: null, term: '' };
    siUseText(text, 'paste', agmTermFor(m));
    const st = $('#si-start'); if (st && !st.value && agmTermFor(m) !== str((S.data.settings || {}).termLabel)) st.value = m.date;
  },
});
function agmUseAgenda(D, list) {
  D.items = list.map(a => ({ agenda: a, notes: '' })); D.pasteText = '';
  D.electionAt = D.items.findIndex(it => agmIsElection(it.agenda));
  D.motions.forEach(o => { o.at = -1; });
}
// The term an AGM elects for: the current one if the AGM opened it, else the one after.
function agmTermFor(m) {
  const s = S.data.settings || {}, cur = termFrom(s.termLabel), start = termStartOf(s.termLabel);
  if (cur && start && Math.abs(parseDate(m.date) - parseDate(start)) <= 45 * 86400000) return cur;
  if (cur && (!start || m.date > start)) { const b = Number(cur.split('-')[1]); return `${b}-${b + 1}`; }
  const y = parseDate(m.date).getFullYear();
  return `${y}-${y + 1}`;
}

/* ---------------- the AGM minutes carry the record (since 12 Nov 2026 · 3) ----------------
   An AGM's or EGM's Minutes document is its one set of minutes: its page shows this record (edited with the same
   form), its PDF prints registration and quorum, each agenda item's motions and the election in the agenda table,
   and the attendance list. It goes through the usual steps (submit, President/VP check, Advisor approval,
   e-signatures, Drive copy, Review and send). Submitting copies the record into the minutes (body.agm, without
   candidates' emails), so what was approved never changes; the record is fixed (not editable here) while the
   minutes are submitted or approved, and editable again if they're withdrawn or returned. */
const AGM_FIXED = ['submitted', 'checked', 'approved'];
const agmMinutesOf = (m) => (m && typeof docsFor === 'function' ? docsFor(m.id, 'minutes')[0] : null) || null;
function agmMinutesMeeting(d) {
  if (!d || d.type !== 'minutes' || !d.linkId || typeof meetingById !== 'function') return null;
  const m = meetingById(d.linkId);
  return agmIs(m) ? m : null;
}
const agmLocked = (m) => { const mn = agmMinutesOf(m); return !!mn && AGM_FIXED.includes(mn.status); };
// The record's content for the minutes: no candidates' emails, no edit stamps.
function agmSnap(r) {
  const n = (v) => (v == null || v === '' ? null : num(v));
  const out = {
    registered: n(r.registered), attended: n(r.attended), activeMembers: n(r.activeMembers),
    attendees: arr(r.attendees).map(str).slice(0, AGM_MAX.attendees),
    absentees: arr(r.absentees).filter(Boolean).map(a => ({ name: str(a.name), reason: str(a.reason) })).slice(0, AGM_MAX.absentees),
    items: arr(r.items).filter(Boolean).map(it => ({ agenda: str(it.agenda), notes: str(it.notes) })),
    motions: arr(r.motions).filter(Boolean).map(x => ({ title: str(x.title), for: num(x.for), against: num(x.against), abstain: num(x.abstain), result: str(x.result), manual: !!x.manual, agenda: str(x.agenda) })),
    election: arr(r.election).filter(Boolean).map(p => ({ position: str(p.position), decided: str(p.decided), candidates: arr(p.candidates).filter(Boolean).map(c => ({ name: str(c.name), votes: c.votes == null ? '' : c.votes })) })),
    notes: str(r.notes),
  };
  if ('electionAgenda' in r) out.electionAgenda = str(r.electionAgenda);
  return out;
}
// The record the minutes show: the copy fixed with them once submitted, else the live record (undefined while loading).
function agmMinRecord(d, m) {
  const b = d && (d.body || {}).agm;
  if (d && AGM_FIXED.includes(d.status) && b && typeof b === 'object') return b;
  return agmRecord(m);
}
// On the record card: how it relates to the minutes.
function agmMinutesNote(m, o = {}) {
  const mn = agmMinutesOf(m);
  if (!mn) return o.inMinutes || m.status !== 'held' ? '' : `<p class="small muted" style="margin:0">After the meeting this record goes into the ${agmLabel(m)} minutes (start them from the meeting’s Minutes).</p>`;
  const st = typeof docStatusLabel === 'function' ? docStatusLabel(mn) : mn.status;
  if (AGM_FIXED.includes(mn.status)) return `<div class="notice info">${ic('lock', 17)}<div>Fixed with the ${agmLabel(m)} minutes (${esc(st)}). To change it, the minutes are withdrawn or returned first.${o.inMinutes ? '' : ` <button class="link-btn" data-act="open-doc" data-id="${esc(mn.id)}">Open the minutes</button>`}</div></div>`;
  return o.inMinutes ? '' : `<p class="small muted" style="margin:0">Part of the ${agmLabel(m)} minutes (${esc(st)}). <button class="link-btn" data-act="open-doc" data-id="${esc(mn.id)}">Open the minutes</button></p>`;
}
// The record card on the minutes page.
function agmMinutesCard(d, m) {
  return agmCard(m, { inMinutes: true, rec: agmMinRecord(d, m), ro: AGM_FIXED.includes(d.status) });
}
// For the minutes PDF: the agenda rows with each item's notes (if not already in the details), motions and election.
const agmMotionText = ({ x, n }) => `Motion ${n}: ${str(x.title).trim()}. For ${num(x.for)}, against ${num(x.against)}, abstain ${num(x.abstain)}: ${AGM_RESULT[agmResult(x)][0].toLowerCase()}.`;
function agmElectText(els) {
  return els.map(({ p, e }) => `${str(p.position).trim() || 'Position'}: ${arr(p.candidates).filter(c => str(c.name).trim()).map(c => `${str(c.name).trim()}${e.status === 'unopposed' && str(c.votes) === '' ? '' : ' (' + num(c.votes) + ')'}`).join(', ')}. ${e.elected ? (e.status === 'unopposed' ? 'Elected unopposed: ' : 'Elected: ') + e.elected : e.status === 'tie' ? 'Tie between ' + e.tied.join(' and ') + ', still to be decided' : 'No one elected'}.`);
}
function agmJoin(details, it, els) {
  const parts = [str(details).trim()];
  if (str(it.notes).trim() && !agmKey(details).includes(agmKey(it.notes))) parts.push(str(it.notes).trim());
  it.motions.forEach(x => parts.push(agmMotionText(x)));
  if (it.election && els.length) parts.push(...agmElectText(els));
  return parts.filter(Boolean).join('\n');
}
function agmMinutesRows(m, r, rows) {
  const B = agmByItem(m, r), used = new Set();
  const els = arr(r.election).map(p => ({ p, e: agmElect(p) })).filter(x => str(x.p.position).trim());
  const out = arr(rows).map(row => {
    const k = agmKey(row && row.agenda), i = k ? B.items.findIndex((it, j) => !used.has(j) && agmKey(it.agenda) === k) : -1;
    if (i < 0) return { ...(row || {}) };
    used.add(i);
    return { ...row, details: agmJoin(row.details, B.items[i], els) };
  });
  B.items.forEach((it, j) => { if (!used.has(j) && (str(it.notes).trim() || it.motions.length || (it.election && els.length))) out.push({ agenda: it.agenda, details: agmJoin('', it, els), actionBy: '' }); });
  if (B.other.length) out.push({ agenda: B.items.length ? 'Other motions' : 'Motions', details: B.other.map(agmMotionText).join('\n'), actionBy: '' });
  if (els.length && !B.electionPlaced) out.push({ agenda: 'Election of the Executive Committee', details: agmElectText(els).join('\n'), actionBy: '' });
  if (str(r.notes).trim()) out.push({ agenda: 'Other notes', details: str(r.notes).trim(), actionBy: '' });
  return out;
}

/* ---------------- PDF: AGM / EGM results ---------------- */
const AGM_PRINT_CSS = `.ag-head { text-align: center; line-height: 1.4; } .ag-head .club { font-weight: 700; font-size: 11.5pt; }
h1.t.ag { text-align: center; margin: 4mm 0 6mm; }
h2.part { margin-top: 5mm; } table.f.ag { margin-bottom: 4mm; } table.f.ag td, table.f.ag th { padding: 3.5pt 5pt; }
table.f.ag tr { break-inside: avoid; } .ag-names { columns: 2; column-gap: 10mm; font-size: 9.5pt; margin: 0; padding-left: 16pt; }`;
// Who prepared the minutes, for the record card and the AGM PDF: the minutes' own (chosen there, or fixed when
// submitted) once they're started, else the record's Sign-off, else the minutes' writer or the Secretary.
function agmPrepSigner(m, r) {
  const mn = agmMinutesOf(m);
  if (mn) return docSigner(mn, S.doc && S.doc.id === mn.id ? S.doc.draft.body : undefined);
  return agmSignerOf(r) || docBaseSigner({ type: 'minutes', linkId: m.id });
}
// The agenda rows for the AGM PDF: the minutes' rows (with their Action by) once the minutes are started, else the
// record's agenda items; each with its notes, motions and election as points (agmMinutesRows).
function agmResultRows(m, r) {
  const mn = agmMinutesOf(m), base = mn ? arr((mn.body || {}).rows).filter(x => x && (str(x.agenda).trim() || str(x.details).trim())) : [];
  return agmMinutesRows(m, r, base.length ? base : agmByItem(m, r).items.map(it => ({ agenda: it.agenda, details: '', actionBy: '' })));
}
function agmPrintHTML(m, r) {
  const q = agmQuorum(m, r), L = m.meetingType === 'egm' ? 'EXTRAORDINARY GENERAL MEETING' : 'ANNUAL GENERAL MEETING';
  const adv = str((S.data.settings || {}).advisorName);
  let n = 0;
  const part = (t) => `<h2 class="part">${++n}. ${t}</h2>`;
  const rows = agmResultRows(m, r);
  const sheet = `<div class="ag-head"><div class="club">${P(CLUB_FULL.toUpperCase())}</div><div>${P(COLLEGE_NAME)}</div></div>
    <h1 class="t ag">RESULTS OF THE ${L}</h1>
    <table class="kv" style="margin-left:0"><tr><td>Meeting</td><td>:</td><td>${P(m.title)}</td></tr><tr><td>Date</td><td>:</td><td>${P(longDate(m.date))}</td></tr>
      ${m.time ? `<tr><td>Time</td><td>:</td><td>${P(timeRange(m.time, m.endTime))}</td></tr>` : ''}${m.venue ? `<tr><td>Venue</td><td>:</td><td>${P(m.venue)}</td></tr>` : ''}</table>
    ${part('Registration and quorum')}
    <table class="f ag"><tr><td style="width:55%">Members registered</td><td>${P(r.registered ?? '')}</td></tr><tr><td>Members who attended</td><td>${P(r.attended ?? '')}</td></tr>
      <tr><td>Active members in the club</td><td>${P(r.activeMembers ?? '')}</td></tr><tr><td>Members needed for a quorum</td><td>${P(q.need ?? '')}</td></tr>
      <tr><td class="b">Quorum</td><td class="b">${q.ok === true ? 'Met' : q.ok === false ? 'Not met' : 'Not determined'}</td></tr></table>
    <p style="font-size:9pt">${P(q.text)}</p>
    ${rows.length ? `${part('Meeting Agenda')}${minutesTable(rows, { noCap: true })}` : ''}
    ${(() => {   // as on a meeting's minutes: Prepared by (chosen), Checked by, Approved by, with dates and e-signatures
      const mn = agmMinutesOf(m), st = mn ? mn.status : '', fixed = AGM_FIXED.includes(st);
      const chk = !!mn && ['checked', 'approved'].includes(st) && !!mn.checkedBy, ok = !!mn && st === 'approved';
      const sg = agmPrepSigner(m, r);
      const img = (k) => (mn && typeof sgi === 'function' ? sgi(mn, k) : '');
      const chkPos = chk && mn.checkedByRole === 'Vice President' ? `Vice President of ${P(CLUB_FULL)}, for the President` : `President of ${P(CLUB_FULL)}`;
      return `<div class="signs"><div><b>Prepared by:</b><div class="line">${fixed ? img('prepared') : ''}</div>${P(sg.name || '(Name)')}<br>${P(sg.role)} of ${P(CLUB_FULL)}<br>Date: ${fixed ? P(stampDate(mn.preparedAt)) : ''}</div>
      <div><b>Checked by:</b><div class="line">${chk ? img('checked') : ''}</div>${chk ? P(mn.checkedByName) : '(Name)'}<br>${chkPos}<br>Date: ${chk ? P(stampDate(mn.checkedAt)) : ''}</div></div>
      <div class="signs" style="grid-template-columns:1fr"><div><b>Approved by:</b><div class="line">${ok ? img('approved') : ''}</div>${ok ? P(mn.approvedByName) : adv ? P(adv) : '(Name)'}<br>Advisor of ${P(CLUB_FULL)}<br>Date: ${ok ? P(stampDate(mn.approvedAt)) : ''}</div></div>`;
    })()}`;
  const names = arr(r.attendees), abs = arr(r.absentees).filter(a => a && str(a.name).trim());
  const sheets = [sheet];
  if (names.length || abs.length) sheets.push(`<div class="ag-head"><div class="club">${P(CLUB_FULL.toUpperCase())}</div></div><h1 class="t ag">ATTENDANCE: ${P(str(m.title).toUpperCase())}</h1>${names.length ? `<ol class="ag-names">${names.map(x => `<li>${P(x)}</li>`).join('')}</ol>` : ''}
    ${abs.length ? `<h2 class="part">Absent with apologies</h2><ol class="ag-names">${abs.map(a => `<li>${P(agmAbsLine(a))}</li>`).join('')}</ol>` : ''}`);
  return printShell(`${agmLabel(m)} results - ${m.title}`, sheets, { css: AGM_PRINT_CSS });
}

/* ---------------- demo data: the AGM that elected this term's committee ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, T, put, get } = ctx;
  const adv = DEMO_ADMINS[0];
  const links = get('settings', 'links') || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(links.termStart || '')) ? links.termStart : addDays(T, -200);
  const agenda = ['President’s address', 'Confirmation of the Annual General Meeting 2024 minutes', 'Annual report by the Secretary', 'Statement of accounts by the Treasurer',
    'Election of the Executive Committee 2025-2026', 'Appointment of the auditor', 'Any other matters'];
  put('meetings', 'mt-agm', { title: 'Annual General Meeting 2025', meetingType: 'agm', date, time: '14:00', endTime: '16:30', venue: 'Auditorium', agenda, activityId: '',
    noticeWriters: [], minuteWriters: [], status: 'held', legacy: true,
    links: { notice: 'https://drive.google.com/file/d/example-agm-notice/view', minutes: 'https://drive.google.com/file/d/example-agm-minutes/view' },
    initiatedBy: { uid: adv.uid, name: adv.name, role: 'Advisor' }, createdAt: t - 4 * D, updatedAt: t - 4 * D, lastEditedBy: adv.uid, lastEditedByName: adv.name });
  const P = Object.fromEntries(DEMO_PEOPLE.map(p => [p.role, p]));
  const win = (role, votes) => ({ name: P[role].name, email: P[role].email, votes });
  const lose = (name, votes) => ({ name, email: '', votes });
  const pos = (role, cands) => { const e = agmElect({ candidates: cands }); return { position: role, decided: '', elected: e.elected, tie: false, candidates: cands }; };
  const election = [
    pos('President', [win('President', 27), lose('Goh Wei Ling', 12)]), pos('Vice President', [win('Vice President', 22), lose('Siti Mariam', 17)]),
    pos('Secretary', [win('Secretary', null)]), pos('Treasurer', [win('Treasurer', 25), lose('Daniel Chong', 14)]),
    pos('Publicity Exco', [win('Publicity Exco', null)]), pos('Multimedia Exco', [win('Multimedia Exco', 20), lose('Priya Menon', 19)]), pos('Event Coordinator Exco', [win('Event Coordinator Exco', null)]),
  ];
  const motions = [
    { title: 'To confirm the minutes of the Annual General Meeting 2024', for: 37, against: 0, abstain: 2, result: 'passed', manual: false, agenda: agenda[1] },
    { title: 'To adopt the audited statement of accounts 2024-2025', for: 35, against: 1, abstain: 3, result: 'passed', manual: false, agenda: agenda[3] },
    { title: 'To raise the membership fee to RM 15', for: 11, against: 24, abstain: 4, result: 'failed', manual: false, agenda: agenda[6] },
  ];
  const items = [
    { agenda: agenda[0], notes: 'The President thanked the members and looked back on the year’s six events.' },
    { agenda: agenda[1], notes: '' },
    { agenda: agenda[2], notes: 'The Secretary presented the annual report; members accepted it.' },
    { agenda: agenda[3], notes: 'The Treasurer presented the audited accounts: a surplus of RM 412.' },
    { agenda: agenda[4], notes: 'Nominations read out; voting by ballot, position by position.' },
    { agenda: agenda[5], notes: 'Lim Mei Ling (Accounting Club) appointed as auditor.' },
    { agenda: agenda[6], notes: 'Members asked for more open mic nights.' },
  ];
  const rec = { registered: 46, attended: 39, activeMembers: 72, attendees: [], items, motions, election, electionAgenda: agenda[4], notes: '',
    createdAt: t - 4 * D, updatedAt: t - 4 * D, lastEditedBy: adv.uid, lastEditedByName: adv.name };
  const q = agmQuorum({ meetingType: 'agm' }, rec);
  put('meetings/mt-agm/agm', 'record', { ...rec, quorumNeed: q.need, quorumMet: q.ok, quorumText: q.text });
});

/* ---------------- constitution timing (Art. 7.1.1, 10.3) ---------------- */
// The AGM, and the election in it, is held in the last quarter of the calendar year: a warning, never a block.
HOOKS.softChecks.push((kind, info) => {
  if (kind !== 'meeting' || !info || info.meetingType !== 'agm' || !/^\d{4}-\d{2}-\d{2}$/.test(str(info.date))) return [];
  const m = info.meeting;
  if (m && m.date === info.date && m.meetingType === 'agm') return [];   // already told when the date was picked
  const mon = Number(info.date.slice(5, 7));
  return mon >= 10 ? [] : [{ level: 'warn', title: 'AGM outside October–December',
    body: 'The constitution holds the AGM in the last quarter of the calendar year (Art. 7.1.1), with the election in it (Art. 10.2.1), within the dates Student Affairs announces.' }];
});
// After an AGM held in the Hub: what the Secretary sends to Student Affairs, and when the new committee takes office.
function agmNextStepsHtml(m) {
  if (!m || m.meetingType !== 'agm' || m.legacy || m.status !== 'held' || !m.date) return '';
  const due = addDays(m.date, 14);
  return `<div class="notice info">${ic('send', 17)}<div><b>Next (Art. 10.3):</b> the Secretary sends the AGM minutes and the Student Club and Society Registration / Renewal Form to Student Affairs by <b>${esc(fmtDate(due))}</b>. The new Executive Committee takes office once the Principal approves the form.</div></div>`;
}
