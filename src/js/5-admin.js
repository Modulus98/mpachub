/* =====================================================================
   ADVISOR (ADMIN): overview, approvals, members, preview & launch, account
   ===================================================================== */
function advisorQueue() {
  const acts = S.data.activities.flatMap(a => actTodosFor(a));
  const docs = advisorDocs().map(d => ({ icon: 'approvals', hot: true, title: `${d.type === 'proposal' ? 'Confirm' : d.type === 'report' ? 'Review' : 'Approve'}: ${d.title}`, sub: `${d.type === 'report' ? 'Verified' : d.type === 'proposal' ? 'Approved' : 'Checked'} by ${d.checkedByName || 'the President'} · ${fmtStamp(d.checkedAt)}`, act: `data-act="open-doc" data-id="${esc(d.id)}"`, cta: 'Review' }));
  return [...acts, ...docs];
}

/* ---------------- overview ---------------- */
function launchCard() {
  const s = S.data.settings || {};
  if (s.published) return '';
  const prev = s.previewed || {};
  const roles = [...ALL_ROLES, 'Event crew'];
  const done = roles.filter(r => prev[r]).length;
  const invited = S.data.pending.length;
  return `<div class="card launch-card"><div class="card-head"><div><h3>Get the Hub ready for the committee</h3><div class="sub">Members can sign in, but they see “The Hub isn’t open yet” until you publish</div></div></div>
    <div class="list">
      <div class="li"><span class="check-dot ${invited ? 'on' : ''}">${invited ? ic('check', 13) : ''}</span><div class="li-main"><div class="li-title">Add the committee</div><div class="li-sub">${invited ? `${invited} invited · ${S.data.members.length} signed up` : 'Import the committee sheet on Manage Members'}</div></div><div class="li-side"><button class="btn btn-ghost btn-sm" data-act="nav" data-view="members">Members</button></div></div>
      <div class="li"><span class="check-dot ${done === roles.length ? 'on' : ''}">${done === roles.length ? ic('check', 13) : ''}</span><div class="li-main"><div class="li-title">Preview every role</div><div class="li-sub">${done} of ${roles.length} previewed</div></div><div class="li-side"><button class="btn btn-ghost btn-sm" data-act="nav" data-view="preview">Preview</button></div></div>
      <div class="li"><span class="check-dot"></span><div class="li-main"><div class="li-title">Publish to the committee</div><div class="li-sub">Opens the Hub for everyone you’ve invited</div></div><div class="li-side"><button class="btn btn-primary btn-sm" data-act="publish" data-on="1">Publish</button></div></div>
    </div></div>`;
}
function renderOverview() {
  const q = advisorQueue();
  const flags = absenceFlags();
  const filled = ALL_ROLES.filter(r => holdersOf(r).length).length;
  const invites = S.data.pending.filter(p => !p.claimedBy);
  const planning = S.data.activities.filter(a => a.stage === 'planning');
  const up = upcomingItems(30, 6);
  return `
  <section class="hero">
    <div class="hero-top"><span class="role-chip">${ic('shield', 15)} Advisor</span><span class="hero-eyebrow">${esc(fmtDate(todayStr(), { long: true }))}</span></div>
    <h2>${greeting()}, ${esc(callName(S.me.name))}</h2>
    <p>${q.length ? `${q.length} item${q.length > 1 ? 's are' : ' is'} waiting for your decision.` : 'Nothing is waiting for you. The committee is all caught up.'}</p>
    <div class="row row-wrap" style="margin-top:18px;position:relative">
      <button class="btn btn-primary" data-act="nav" data-view="approvals">${ic('approvals', 16)} Approvals</button>
      <button class="btn btn-ghost on-dark" data-act="nav" data-view="preview">${ic('eye', 16)} Preview a role</button>
    </div>
  </section>
  ${launchCard() ? `<div style="margin-top:16px">${launchCard()}</div>` : ''}
  <div class="grid g-4" style="margin-top:16px">
    <div class="card stat ${q.length ? 'attn' : ''}"><div class="lbl">${ic('clock', 14)} Waiting for you</div><div class="val">${q.length}</div><div class="hint">ideas, directors, documents</div></div>
    <div class="card stat"><div class="lbl">${ic('flag', 14)} Being planned</div><div class="val">${planning.length}</div><div class="hint">${planning.length ? esc(planning.map(a => a.title).slice(0, 2).join(', ')) : 'No activities in planning'}</div></div>
    <div class="card stat"><div class="lbl">${ic('users', 14)} Positions filled</div><div class="val">${filled}<small>/${ALL_ROLES.length}</small></div><div class="hint">${S.data.members.length} signed up</div></div>
    <div class="card stat"><div class="lbl">${ic('mail', 14)} Invites not yet used</div><div class="val">${invites.length}</div><div class="hint">${invites.length ? esc(invites.map(i => callName(i.name)).slice(0, 3).join(', ')) : 'Everyone invited has signed up'}</div></div>
  </div>
  <div class="grid g-main" style="margin-top:16px;align-items:start">
    <div class="stack">
      <div class="card"><div class="card-head"><div><h3>Waiting for you</h3><div class="sub">Oldest first</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="approvals">All approvals</button></div>${todoList(q, 6, 'All clear')}</div>
      <div class="card"><div class="card-head"><div><h3>Coming up</h3><div class="sub">Next 30 days</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="calendar">Calendar</button></div>
        <div class="list">${up.length ? up.map(calRow).join('') : emptyState('calendar', 'Nothing coming up', '')}</div></div>
    </div>
    <div class="stack">
    ${hookHtml(HOOKS.overviewCards)}
    ${typeof accountsSnapshotCard === 'function' ? accountsSnapshotCard() : ''}
    ${flags.length ? `<div class="card" style="border-color:var(--pending-line)"><div class="card-head"><div><h3>Attendance watch</h3><div class="sub">Absent without a reason from the last 3 committee meetings (Art. 7.3.3)</div></div></div>
      <div class="list">${flags.map(f => `<div class="li">${avatar(f.member.name, 30)}<div class="li-main"><div class="li-title" style="font-size:13px">${esc(f.member.name)} <span class="muted" style="font-weight:500">· ${esc(f.member.role)}</span></div><div class="li-sub">${esc(f.dates.map(x => fmtDate(x)).join(', '))}</div></div></div>`).join('')}
      <div class="li small muted" style="white-space:normal">Under Art. 7.3.3 they cease to be on the Executive Committee unless the committee accepts a reason. Based on approved minutes.</div></div></div>` : ''}
    <div class="card"><div class="card-head"><div><h3>Committee</h3><div class="sub">${esc((S.data.settings || {}).termLabel ? 'Term ' + S.data.settings.termLabel : 'Who holds each position')}</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="members">Manage</button></div>
      <div class="list">${ALL_ROLES.map(r => {
        const hs = holdersOf(r);
        const inv = S.data.pending.filter(p => p.role === r && !p.claimedBy);
        return `<div class="li"><span class="role-ic" style="width:30px;height:30px;border-radius:8px${hs.length ? '' : ';background:var(--surface-3);color:var(--muted)'}">${roleIcon(r, 15)}</span>
          <div class="li-main"><div class="li-title" style="font-size:13px">${esc(r)}</div><div class="li-sub">${hs.length ? esc(hs.map(h => h.name).join(', ')) : '<i>Vacant</i>'}${inv.length ? ` · invited: ${esc(inv.map(i => i.name).join(', '))}` : ''}</div></div></div>`;
      }).join('')}</div></div>
    </div>
  </div>`;
}

/* ---------------- approvals ---------------- */
function renderApprovals() {
  const ideas = S.data.activities.filter(a => a.stage === 'recommended');
  const unreviewed = S.data.activities.filter(a => a.stage === 'idea');
  const directors = S.data.activities.filter(a => a.stage === 'director');
  const docs = advisorDocs();
  const withP = S.data.documents.filter(d => d.type !== 'notice' && d.status === 'submitted');
  const toClose = S.data.activities.filter(a => a.stage === 'held');
  const sec = (title, n, body) => `<div class="section-title">${title} <span class="count-pill ${n ? 'hot' : ''}">${n}</span></div>${body}`;
  const actList = (list, empty) => `<div class="card"><div class="list">${list.length ? list.map(actRow).join('') : emptyState('flag', empty, '')}</div></div>`;
  return pageHead('Approvals', 'Everything waiting for the Advisor: activity ideas, event directors and documents.') +
    sec('Activity ideas', ideas.length, actList(ideas, 'No ideas waiting') + (unreviewed.length ? `<p class="small muted" style="margin:8px 0 4px">Not reviewed by the President or VP yet (${unreviewed.length}). You can still decide on them.</p><div class="card"><div class="list">${unreviewed.map(actRow).join('')}</div></div>` : '')) +
    sec('Event directors', directors.length, actList(directors, 'No directors to approve')) +
    sec('Documents', docs.length, `<div class="card"><div class="list">${docs.length ? docs.map(d => docRow(d, { reason: (d.type === 'report' ? 'Verified' : d.type === 'proposal' ? 'Approved' : 'Checked') + ' by ' + (d.checkedByName || 'the President') + ' · needs your ' + (d.type === 'proposal' ? 'confirmation' : d.type === 'report' ? 'review' : 'approval') })).join('') : emptyState('docs', 'No documents waiting', 'Proposals, minutes and reports reach you after the President approves, checks or verifies them.')}</div></div>
      ${withP.length ? `<p class="small muted" style="margin:8px 0 4px">With the President first (${withP.length}):</p><div class="card"><div class="list">${withP.map(d => docRow(d, { reason: 'Waiting for the President' })).join('')}</div></div>` : ''}`) +
    sec('Activities to close', toClose.length, actList(toClose, 'Nothing to close'));
}

/* ---------------- members ---------------- */
function memberRows() {
  const rows = [];
  const seen = new Set();
  S.data.pending.forEach(p => {
    const m = p.claimedBy ? S.data.members.find(x => x.id === p.claimedBy) : null;
    if (m) seen.add(m.id);
    rows.push({ email: p.id, name: m ? m.name : p.name, role: m ? m.role : p.role, prog: str(m ? m.prog : p.prog), studentId: p.studentId || (m && m.studentId) || '', uid: m ? m.id : null, active: !!m, claimedOrphan: !!p.claimedBy && !m, invitedAt: p.invitedAt, joinedAt: m ? m.joinedAt : null, hasInvite: true });
  });
  S.data.members.filter(m => !seen.has(m.id)).forEach(m => rows.push({ email: m.email || '', name: m.name, role: m.role, prog: str(m.prog), studentId: m.studentId || '', uid: m.id, active: true, noInvite: true, joinedAt: m.joinedAt }));
  return rows.sort((a, b) => ALL_ROLES.indexOf(a.role) - ALL_ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
}
function renderMembers() {
  const rows = memberRows();
  const s = S.data.settings || {};
  const loading = !S.loaded.pending || !S.loaded.members;
  const flagged = new Set(absenceFlags().map(f => f.member.id));
  const log = S.data.memberLog.slice().sort((a, b) => (b.at || 0) - (a.at || 0));
  const status = (r) => (typeof fmEditChip === 'function' ? fmEditChip(r) : '') + (r.active ? `<span class="chip chip-approved">Active</span>` : r.claimedOrphan ? `<span class="chip chip-rejected" title="Invite was claimed but the member record is missing">Needs re-invite</span>` : `<span class="chip chip-pending">Invited</span>`);
  return pageHead('Manage members', `Committee for ${s.termLabel ? 'term ' + esc(s.termLabel) : 'this term'}. Import the committee sheet each term, or add people one by one. They sign up with the exact email listed.`,
    `<button class="btn btn-ghost" data-act="member-term">${ic('calendar', 16)} Set terms</button><button class="btn btn-ghost" data-act="sheet-import">${ic('list', 16)} Import committee sheet</button><button class="btn btn-primary" data-act="invite">${ic('userPlus', 16)} Add member</button>`) +
    (() => { const old = rows.filter(r => RENAMED_ROLES[r.role]);
      return old.length ? `<div class="notice" style="margin-bottom:16px">${ic('alert', 17)}<div><b>Old position name.</b> ${esc(old.map(r => `${r.name} (${r.role})`).join(', '))}: the updated constitution replaces this position with <b>${esc(RENAMED_ROLES[old[0].role])}</b> (Art. 5.1.7). Press <b>Change position</b> next to ${old.length === 1 ? 'them' : 'each of them'}; until then they can’t use the Hub as committee members.</div></div>` : ''; })() +
    `<div class="role-grid" style="margin-bottom:22px">${ALL_ROLES.map(r => {
      const hs = holdersOf(r);
      const inv = S.data.pending.filter(p => p.role === r && !p.claimedBy);
      return `<div class="role-tile ${hs.length ? '' : 'vacant'}"><div class="top"><span class="role-ic">${roleIcon(r, 18)}</span><div style="min-width:0"><div class="rn">${esc(r)}</div>
        <div class="holder ${hs.length ? '' : 'vacant'}">${hs.length ? esc(hs.map(h => h.name).join(', ')) : 'Vacant'}</div></div></div>
        ${inv.length ? `<div class="small muted">Invited: ${esc(inv.map(i => i.name).join(', '))}</div>` : ''}</div>`;
    }).join('')}</div>
    <div class="card"><div class="card-head"><div><h3>Everyone with access</h3><div class="sub">${rows.filter(r => r.active).length} active · ${rows.filter(r => !r.active).length} waiting to sign up</div></div></div>
    <div class="list">${loading ? `<div class="empty"><div class="spinner" style="margin:0 auto"></div></div>` : rows.length ? rows.map(r => `<div class="li" style="flex-wrap:wrap">
      ${avatar(r.name, 36)}
      <div class="li-main" style="min-width:200px"><div class="li-title">${esc(r.name)}</div><div class="li-sub">${esc(r.email)}${r.studentId ? ' · ' + esc(r.studentId) : ''}</div>
        <div class="li-sub">${r.active ? 'Joined ' + esc(fmtStamp(r.joinedAt)) : r.claimedOrphan ? 'Member record missing. Remove and add again.' : 'Invited ' + esc(fmtStamp(r.invitedAt)) + ' · can sign up with this email'}${r.noInvite ? ' · no invite record' : ''}</div></div>
      <div class="li-side">${r.uid && flagged.has(r.uid) ? `<span class="chip chip-rejected plain" title="Absent without a reason from the last 3 committee meetings">3 absences · Art. 7.3.3</span>` : ''}${RENAMED_ROLES[r.role] ? '<span class="chip chip-rejected plain" title="Renamed in the constitution update">Old position name</span>' : ''}<span class="role-chip">${roleIcon(r.role, 15)} ${esc(r.role)}</span>${status(r)}
        ${memberProgSelect(r)}
        <button class="btn btn-ghost btn-sm" data-act="change-role" data-email="${esc(r.email)}" data-uid="${esc(r.uid || '')}">Change position</button>
        <button class="btn btn-ghost btn-sm" data-act="member-term" data-email="${esc(r.email)}" data-uid="${esc(r.uid || '')}" title="The term they serve: an earlier term makes them view only">${ic('calendar', 14)} Term ${esc(str(s.termLabel) || '—')}</button>
        <button class="btn btn-ghost btn-sm" data-act="make-viewonly" data-email="${esc(r.email)}" data-uid="${esc(r.uid || '')}">${ic('eye', 14)} View only</button>
        <button class="btn btn-danger btn-sm" data-act="remove-member" data-email="${esc(r.email)}" data-uid="${esc(r.uid || '')}" data-name="${esc(r.name)}">Remove</button></div>
    </div>`).join('') : emptyState('users', 'No members yet', 'Import the committee sheet, or add people one by one.')}</div></div>
    ${formersCard()}
    <div class="section-title">Advisors (Admins)</div><div class="card"><div class="list">${adminPeople().map(a => `<div class="li" data-admin-row>${avatar(a.name || a.email || a.id, 32)}<div class="li-main"><div class="li-title">${esc(a.name || '(no name set)')}${a.ids.includes(S.me.uid) ? ' <span class="muted">(you)</span>' : ''}</div><div class="li-sub">${esc(a.email || '')}${a.ids.length > 1 ? ` · signed in from ${a.ids.length} accounts, shown once (the extra record can be deleted under Firestore → admins in the Firebase console)` : ''}</div></div></div>`).join('')}</div></div>
    <p class="small muted" style="margin-top:8px">Advisors sign in with ${ADMIN_EMAILS.map(esc).join(' or ')} and become Admins automatically. To change this list, edit ADMIN_EMAILS in the Hub’s config block and in the security rules.</p>
    <div class="section-title">Change history</div>
    <div class="card"><div class="list">${log.length ? log.slice(0, 40).map(l => `<div class="li"><span class="role-ic" style="width:30px;height:30px">${ic(l.action === 'removed' ? 'x' : l.action === 'added' ? 'userPlus' : l.action === 'view-only' ? 'eye' : 'swap', 14)}</span>
      <div class="li-main"><div class="li-title" style="font-size:13px;white-space:normal">${esc(l.memberName)} ${l.action === 'added' ? 'added as ' + esc(l.toRole) : l.action === 'removed' ? 'removed from ' + esc(l.fromRole || 'view only') : l.action === 'view-only' ? 'made view only' + (l.fromRole ? ' (former ' + esc(l.fromRole) + ')' : '') : 'moved from ' + esc(l.fromRole) + ' to ' + esc(l.toRole)}</div>
      <div class="li-sub" style="white-space:normal">${esc(fmtStamp(l.at))} by ${esc(l.byName)}${l.reason ? ' · “' + esc(l.reason) + '”' : ''}</div></div></div>`).join('') : emptyState('clock', 'No changes recorded yet', 'Reasons for reassigning or removing a member are kept here (Art. 15.3).')}</div></div>`;
}

function openInviteForm() {
  openModal(`${modalHead('Add a committee member')}
    <form data-form="invite" novalidate><div class="modal-body"><div class="form-grid">
      <div class="notice info full">${ic('info', 17)}<div>This puts them on the sign-up list. Tell them to create an account at this Hub using <b>exactly this email</b>. They verify it, then land on their dashboard.</div></div>
      <div class="field full"><label for="i-name">Full name<span class="req">*</span></label><input class="input" id="i-name" name="name" required maxlength="80"></div>
      <div class="field full"><label for="i-email">Email<span class="req">*</span></label><input class="input" id="i-email" name="email" type="email" required maxlength="120" placeholder="The email they will sign up with"></div>
      <div class="field"><label for="i-role">Position<span class="req">*</span></label><select class="input" id="i-role" name="role" required><option value="">Choose…</option>${ALL_ROLES.map(r => `<option>${esc(r)}</option>`).join('')}</select></div>
      <div class="field"><label for="i-sid">Student ID</label><input class="input" id="i-sid" name="studentId" maxlength="30"></div>
      ${(() => { const ps = typeof calProgs === 'function' ? calProgs() : []; return ps.length > 1 ? `<div class="field"><label for="i-prog">Programme</label><select class="input" id="i-prog" name="prog"><option value="">Not set</option>${ps.map(p => `<option value="${esc(p.key)}">${esc(p.label)}</option>`).join('')}</select><span class="help">Which academic calendar applies to them</span></div>` : ''; })()}
      <div class="field full"><label for="i-note">Note for the record</label><input class="input" id="i-note" name="note" maxlength="300" placeholder="e.g. Appointed to fill a vacancy (Art. 5.3.6)"></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Add to sign-up list</button></div></form>`);
}
function openRoleForm(email, uid) {
  const row = memberRows().find(r => r.email === email && (r.uid || '') === (uid || ''));
  if (!row) return;
  openModal(`${modalHead('Change position')}
    <form data-form="role" data-email="${esc(email)}" data-uid="${esc(uid || '')}"><div class="modal-body"><div class="form-grid">
      <div class="field full"><span class="label">Member</span><div class="row">${avatar(row.name, 30)}<b>${esc(row.name)}</b><span class="muted small">${esc(row.email)}</span></div></div>
      <div class="field full"><label for="r-role">New position</label><select class="input" id="r-role" name="role">${ALL_ROLES.map(r => `<option ${r === (RENAMED_ROLES[row.role] || row.role) ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select>
      <span class="help">Their dashboard and permissions switch as soon as you save.</span></div>
      <div class="field full"><label for="r-reason">Reason<span class="req">*</span></label><textarea class="input" id="r-reason" name="reason" maxlength="500" rows="3" placeholder="Why the position is changing">${RENAMED_ROLES[row.role] ? esc(`Constitution update: ${row.role} is now ${RENAMED_ROLES[row.role]} (Art. 5.1.7).`) : ''}</textarea><span class="help">Art. 15.3: the justification for reassigning an office bearer must be recorded. It’s kept in the change history.</span></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
}
function openRemoveForm(email, uid, name) {
  openModal(`${modalHead('Remove ' + esc(name) + '?')}
    <form data-form="remove" data-email="${esc(email)}" data-uid="${esc(uid || '')}" data-name="${esc(name)}"><div class="modal-body"><div class="form-grid">
      <p class="full" style="color:var(--ink-2)">This revokes access straight away: their invite and member record are both deleted and they’re signed out of the Hub. Activities, meetings, documents and evaluations they’re part of are kept. You can add them again later.</p>
      <div class="field full"><label for="rm-reason">Reason<span class="req">*</span></label><textarea class="input" id="rm-reason" name="reason" maxlength="500" rows="3" placeholder="e.g. Resigned (letter to Advisor, Art. 16.1), or end of term"></textarea><span class="help">Recorded in the change history (Art. 15.1, 15.3).</span></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-danger" type="submit">Remove access</button></div></form>`);
}

/* ---------------- former committee: view only (formers/{email}) ----------------
   A former committee member keeps signing in and sees the Hub's pages (activities, meetings, documents, accounts,
   records), but changes nothing: the app refuses every write and the rules allow them reads only (reader()).
   Made from a member's row, from the committee sheet import (people not on the new sheet), or added by hand
   (someone already removed). Inviting them again puts them back on the committee. */
const formerList = () => arr(S.data.formers).slice().sort((a, b) => str(a.term).localeCompare(str(b.term)) * -1 || ALL_ROLES.indexOf(a.role) - ALL_ROLES.indexOf(b.role) || str(a.name).localeCompare(str(b.name)));
const formerOf = (email) => arr(S.data.formers).find(f => f.id === str(email).toLowerCase()) || null;
function formerOps(p, term, reason) {   // p: { name, email, role, uid? }
  const email = str(p.email).toLowerCase(), ops = [];
  if (S.data.pending.some(x => x.id === email)) ops.push({ op: 'delete', col: 'pendingMembers', id: email });
  if (p.uid && S.data.members.some(m => m.id === p.uid)) ops.push({ op: 'delete', col: 'members', id: p.uid });
  const uid = str(p.uid || ((S.data.members.find(m => str(m.email).toLowerCase() === email) || {}).id) || (formerOf(email) || {}).uid).slice(0, 128);
  ops.push({ op: 'set', col: 'formers', id: email, data: { name: str(p.name).slice(0, 120), email, role: str(p.role).slice(0, 60), term: str(term).slice(0, 40), since: now(), by: S.me.uid, byName: str(S.me.name).slice(0, 120), ...(uid ? { uid } : {}) } });
  ops.push(logOp('view-only', p.name, p.role, 'View only', reason, email));
  return ops;
}
function formersCard() {
  const list = formerList(), loading = !S.loaded.formers;
  return `<div class="section-title">Former committee (view only)</div>
    <div class="card" data-formers><div class="card-head"><div><h3>View only</h3><div class="sub">They can sign in and look at the Hub, and write their handover notes. Give edit rights if someone needs to finish work.</div></div>
      <button class="btn btn-ghost btn-sm" data-act="former-add">${ic('userPlus', 14)} Add someone</button></div>
    <div class="list">${loading ? `<div class="empty"><div class="spinner" style="margin:0 auto"></div></div>` : list.length ? list.map(f => {
      const back = S.data.members.some(m => str(m.email).toLowerCase() === f.id) || S.data.pending.some(p => p.id === f.id);
      return `<div class="li" style="flex-wrap:wrap" data-former="${esc(f.id)}">${avatar(f.name, 34)}
        <div class="li-main" style="min-width:200px"><div class="li-title">${esc(f.name)}</div><div class="li-sub">${esc(f.id)}</div>
          <div class="li-sub">${esc(formerLabel({ formerRole: f.role, formerTerm: f.term }))} · view only since ${esc(fmtStamp(f.since))}${f.byName ? ' by ' + esc(f.byName) : ''}</div></div>
        <div class="li-side">${typeof fmRowSide === 'function' ? fmRowSide(f, back) : (back ? '<span class="chip chip-accent plain" title="Invited or on the committee again: their committee access applies">Back on the committee</span>' : '<span class="chip plain">View only</span>') + `<button class="btn btn-danger btn-sm" data-act="former-remove" data-email="${esc(f.id)}">Remove access</button>`}</div></div>`;
    }).join('') : emptyState('eye', 'No one has view-only access', 'Use View only on a member above when their term ends, or Add someone who has already left.')}</div></div>`;
}
function openViewOnlyForm(email, uid) {
  const row = memberRows().find(r => r.email === email && (r.uid || '') === (uid || ''));
  if (!row) return;
  const s = S.data.settings || {}, term = str(s.termLabel);
  const ho = typeof hoFor === 'function' && term && ALL_ROLES.includes(row.role) ? hoFor(term, row.role) : null;
  const hoNote = ALL_ROLES.includes(row.role) && (!ho || ho.status === 'draft') ? `<div class="notice full">${ic('alert', 17)}<div>${esc(callName(row.name))} hasn’t ${ho ? 'submitted' : 'written'} handover notes for ${esc(row.role)}${term ? ' (' + esc(term) + ')' : ''}. Once view only, they can’t write them (an Advisor still can).</div></div>` : '';
  openModal(`${modalHead('Make ' + esc(row.name) + ' view only?')}
    <form data-form="viewonly" data-email="${esc(email)}" data-uid="${esc(uid || '')}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="color:var(--ink-2);margin:0">They leave the committee (${esc(row.role)} becomes vacant) but can still sign in and look at the Hub: activities, meetings, documents, accounts and their own handover notes. They can’t change anything. You can remove their access later, or invite them again to bring them back.</p>
      ${row.email ? '' : `<div class="notice full">${ic('alert', 17)}<div>There’s no email on record for them, so view-only access can’t be set. Remove them instead.</div></div>`}
      ${hoNote}
      <div class="field"><label for="vo-term">Their term</label><input class="input" id="vo-term" name="term" maxlength="40" value="${esc(term)}" placeholder="e.g. 2025-2026"><span class="help">Shown as “Former ${esc(row.role)} (term)”</span></div>
      <div class="field full"><label for="vo-reason">Reason<span class="req">*</span></label><textarea class="input" id="vo-reason" name="reason" maxlength="500" rows="2">${esc(term ? `Term ${term} ended` : 'Term ended')}</textarea><span class="help">Recorded in the change history (Art. 15.3).</span></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit"${row.email ? '' : ' disabled'}>${ic('eye', 15)} Make view only</button></div></form>`);
}
function openFormerAddForm() {
  const prev = typeof termPrevLabel === 'function' ? termPrevLabel() : '';
  openModal(`${modalHead('Add someone with view-only access')}
    <form data-form="former-add" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="color:var(--ink-2);margin:0">For a former committee member who has already been removed. They sign in with this email and can look at the Hub, but can’t change anything.</p>
      <div class="field full"><label for="fa-name">Full name<span class="req">*</span></label><input class="input" id="fa-name" name="name" maxlength="80" required></div>
      <div class="field full"><label for="fa-email">Email<span class="req">*</span></label><input class="input" id="fa-email" name="email" type="email" maxlength="120" required placeholder="The email they sign in with"></div>
      <div class="field"><label for="fa-role">Former position</label><select class="input" id="fa-role" name="role"><option value="">Committee member</option>${ALL_ROLES.map(r => `<option>${esc(r)}</option>`).join('')}</select></div>
      <div class="field"><label for="fa-term">Their term</label><input class="input" id="fa-term" name="term" maxlength="40" value="${esc(prev === 'last term' ? '' : prev)}" placeholder="e.g. 2025-2026"></div>
      <div class="field full"><label for="fa-reason">Reason<span class="req">*</span></label><input class="input" id="fa-reason" name="reason" maxlength="500" value="Former committee member: view only"></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${ic('eye', 15)} Give view-only access</button></div></form>`);
}
function openFormerRemoveForm(email) {
  const f = formerOf(email); if (!f) return;
  openModal(`${modalHead('Remove ' + esc(f.name) + '’s view-only access?')}
    <form data-form="former-remove" data-email="${esc(f.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="color:var(--ink-2);margin:0">They can no longer sign in to the Hub. What they did as a committee member is kept.</p>
      <div class="field full"><label for="fr-reason">Reason<span class="req">*</span></label><input class="input" id="fr-reason" name="reason" maxlength="500" value="View-only access ended"></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-danger" type="submit">Remove access</button></div></form>`);
}

/* ---------------- which term each person served (since 16 Nov 2026) ----------------
   The Advisor sets the term of the people registered in the Hub. The current term keeps them on the committee; an
   earlier term makes them former committee with view-only access (formerOps above), for that term. */
const TERM_LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9 /-]{0,39}$/;
function memberKnownTerms() {
  const s = S.data.settings || {}, cur = str(s.termLabel).trim(), set = new Set();
  if (cur) set.add(cur);
  Object.keys(s.termStarts && typeof s.termStarts === 'object' ? s.termStarts : {}).forEach(k => { if (str(k).trim()) set.add(str(k).trim()); });
  const prev = typeof termPrevLabel === 'function' ? termPrevLabel() : '';
  if (/^\d{4}-\d{4}$/.test(prev)) set.add(prev);
  arr(S.data.formers).forEach(f => { if (str(f.term).trim()) set.add(str(f.term).trim()); });
  arr(S.data.evaluations).forEach(e => { if (str(e.term).trim()) set.add(str(e.term).trim()); });
  return [...set].filter(t => !cur || t <= cur).sort().reverse();
}
function openTermForm(email, uid) {
  const s = S.data.settings || {}, cur = str(s.termLabel).trim();
  const rows = memberRows().filter(r => r.email || r.uid);
  if (!rows.length) return toast('No one is registered on the committee yet.', true);
  const pick = (r) => !!email || !!uid ? (r.email === email && (r.uid || '') === (uid || '')) : false;
  const terms = memberKnownTerms(), earlier = terms.filter(t => t !== cur);
  openModal(`${modalHead('Set the term they served')}
    <form data-form="member-term" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full small" style="margin:0;color:var(--ink-2)">${cur ? `The current term is <b>${esc(cur)}</b>.` : 'No current term is set yet.'} People in the current term stay on the committee. Choosing an <b>earlier term</b> makes them <b>former committee with view-only access</b>: they keep signing in and can look at the Hub and their published evaluations, but can’t change anything. Their position becomes vacant.</p>
      <div class="field full"><span class="label">Who</span><div class="term-who stack" style="gap:6px">${rows.map((r, i) => `<label class="check"><input type="checkbox" name="who" value="${i}"${pick(r) ? ' checked' : ''}${r.email ? '' : ' disabled'}> <span><b>${esc(r.name)}</b> · ${esc(r.role)}${r.email ? '' : ' <span class="muted">(no email on record)</span>'}</span></label>`).join('')}</div></div>
      <div class="field"><label for="mt-term">Term they served</label><select class="input" id="mt-term" name="term">${earlier.map((t, i) => `<option value="${esc(t)}"${i === 0 ? ' selected' : ''}>${esc(t)}</option>`).join('')}${cur ? `<option value="${esc(cur)}"${earlier.length ? '' : ' selected'}>${esc(cur)} (current: no change)</option>` : ''}<option value="other">Another earlier term…</option></select></div>
      <div class="field"><label for="mt-other">Another earlier term</label><input class="input" id="mt-other" name="other" maxlength="40" placeholder="e.g. 2024-2025"><span class="help">Used when you choose “Another earlier term”.</span></div>
      <div class="field full"><label for="mt-reason">Reason</label><input class="input" id="mt-reason" name="reason" maxlength="500" placeholder="e.g. Served in 2025-2026; new committee elected"><span class="help">Recorded in the change history (Art. 15.3). Left empty: “Served in” and the term.</span></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${ic('check', 15)} Apply</button></div></form>`, { wide: true });
  S.termRows = rows;
}

/* ---------------- committee sheet import (Position | Name | Email) ---------------- */
function openSheetImport() {
  const s = S.data.settings || {};
  const I = S.sheetImport || (S.sheetImport = { url: str((S.data.adminSettings || {}).committeeSheetUrl), paste: '', result: null, term: '' });
  if (!I.result) {
    openModal(`${modalHead('Import the committee sheet')}
      <div class="modal-body">
        <p style="color:var(--ink-2);margin-bottom:14px">Use the term’s sheet with the columns <b>Position</b>, <b>Name</b> and <b>Email</b>. Advisor rows set the Advisors’ names; everyone else gets an invite. You’ll see what changes before anything is saved.</p>
        <div class="imp-opt"><div class="label">1. Paste the Google Sheet link</div>
          <div class="row" style="gap:8px"><input class="input" id="si-url" type="url" value="${esc(I.url)}" placeholder="https://docs.google.com/spreadsheets/d/…" style="flex:1;min-width:0"><button type="button" class="btn btn-primary" data-act="si-link">Load</button></div>
          <span class="help">The sheet must be shared as <b>Anyone with the link</b>. If it won’t load, use 2 or 3.</span></div>
        <div class="imp-opt"><div class="label">2. Or copy the cells and paste them here</div>
          <textarea class="input" id="si-paste" rows="5" placeholder="Select the table including the header row, copy (Ctrl+C), paste here (Ctrl+V)">${esc(I.paste)}</textarea>
          <div class="row" style="margin-top:8px"><button type="button" class="btn btn-ghost" data-act="si-paste">Use pasted cells</button></div></div>
        <div class="imp-opt"><div class="label">3. Or open a CSV file</div><button type="button" class="btn btn-ghost" data-act="si-file">${ic('file', 15)} Choose CSV file</button><span class="help">In Google Sheets: File → Download → Comma-separated values (.csv).</span></div>
        <div class="form-error" data-si-err hidden style="margin-top:12px"></div>
      </div>
      <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Cancel</button></div>`, { wide: true, onClose: () => { S.sheetImport = null; } });
    return;
  }
  const plan = sheetPlan(I.result.people);
  const label = { new: ['New invite', 'chip-accent'], same: ['No change', 'chip-draft'], role: ['Position changes', 'chip-pending'], bad: ['Not a committee position', 'chip-rejected'], dup: ['Listed twice', 'chip-rejected'] };
  openModal(`${modalHead('Check the committee list')}
    <div class="modal-body">
      <div class="form-grid" style="margin-bottom:12px">
        <div class="field"><label for="si-term">Term</label><input class="input" id="si-term" value="${esc(I.term)}" placeholder="e.g. 2025-2026" maxlength="40"></div>
        <div class="field"><label for="si-start">Term started (AGM date, optional)</label><input class="input" id="si-start" type="date" value="${esc(termStartOf(I.term))}"></div>
      </div>
      ${plan.advisors.length ? `<p class="small" style="margin-bottom:10px">Advisors: <b>${plan.advisors.map(a => esc(a.name)).join(', ')}</b> (names only; Advisors sign in with ${ADMIN_EMAILS.map(esc).join(' or ')})</p>` : ''}
      <div class="table-wrap"><table class="imp-table"><thead><tr><th>Position</th><th>Name and email</th><th>What happens</th></tr></thead><tbody>
        ${plan.rows.map(r => `<tr><td>${esc(r.role)}</td><td><b>${esc(r.name)}</b><div class="small ${r.email && !validEmail(r.email) ? 'bad' : 'muted'}" style="overflow-wrap:anywhere">${esc(r.email) || 'No email'}</div></td><td><span class="chip ${label[r.status][1]}">${label[r.status][0]}</span>${r.status === 'role' ? `<div class="small muted">was ${esc(r.was)}</div>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
      ${plan.gone.length ? `<div class="field" style="margin-top:12px"><label for="si-gone">The ${plan.gone.length} ${plan.gone.length === 1 ? 'person' : 'people'} not on this sheet: ${plan.gone.map(g => esc(g.name) + ' (' + esc(g.role) + ')').join(', ')}</label>
        <select class="input" id="si-gone"><option value="viewonly"${plan.newTerm ? ' selected' : ''}>Make them view only (former committee): they can look, not change</option><option value="remove">Remove their access</option><option value="keep"${plan.newTerm ? '' : ' selected'}>Leave them as they are</option></select>
        <span class="help">Reason recorded: “Not on the committee sheet${I.term ? ' for ' + esc(I.term) : ''}”.</span></div>` : ''}
      ${plan.rows.some(r => r.status === 'new' && formerOf(r.email)) ? `<p class="small muted" style="margin-top:8px">${esc(plan.rows.filter(r => r.status === 'new' && formerOf(r.email)).map(r => r.name).join(', '))}: view only now; the invite brings them back onto the committee.</p>` : ''}
      ${plan.rows.some(r => r.status === 'bad') ? `<p class="small" style="color:var(--rejected);margin-top:8px">Rows marked “Not a committee position” are skipped. The Hub uses the constitution’s positions: ${ALL_ROLES.map(esc).join(', ')}.</p>` : ''}
    </div>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="si-back">Back</button><button class="btn btn-primary" data-act="si-apply">${ic('check', 15)} Apply</button></div>`, { wide: true, noFocus: true, onClose: () => { S.sheetImport = null; } });
}
function sheetPlan(people) {
  const s = S.data.settings || {};
  const advisors = people.filter(p => /^advis/i.test(p.role));
  const seen = new Set();
  const rows = people.filter(p => !/^advis/i.test(p.role)).map(p => {
    const email = str(p.email).toLowerCase();
    const r = { ...p, email };
    if (!ALL_ROLES.includes(p.role) || !validEmail(email)) return { ...r, status: 'bad' };
    if (seen.has(email)) return { ...r, status: 'dup' };
    seen.add(email);
    const inv = S.data.pending.find(x => x.id === email);
    const mem = S.data.members.find(m => str(m.email).toLowerCase() === email);
    const cur = mem ? mem.role : inv ? inv.role : null;
    if (!cur) return { ...r, status: 'new' };
    return cur === p.role ? { ...r, status: 'same' } : { ...r, status: 'role', was: cur };
  });
  const keep = new Set(rows.filter(r => r.status !== 'bad').map(r => r.email));
  const gone = memberRows().filter(r => !keep.has(str(r.email).toLowerCase()));
  return { advisors, rows, gone, newTerm: !!I_TERM() && I_TERM() !== str(s.termLabel) };
}
const I_TERM = () => str((S.sheetImport || {}).term).trim();
function siError(msg) { const e = $('[data-si-err]'); if (e) { e.textContent = msg; e.hidden = false; } else toast(msg, true); }
function siUseText(text, source, hint) {
  const I = S.sheetImport; if (!I) return;
  const res = committeeFromTable(parseDelimited(text));
  if (!res.people.length) return siError(res.header ? 'The header row is there, but no names under it.' : 'Couldn’t find a committee table. It needs Position and Name columns (and Email).');
  I.result = res; I.source = source;
  I.term = termFrom(hint) || res.term || termFrom(text.slice(0, 300)) || str((S.data.settings || {}).termLabel);
  modalCleanup = null; openSheetImport();
}
async function applySheetImport(btn) {
  const I = S.sheetImport; if (!I || !I.result) return;
  I.term = str(($('#si-term') || {}).value).trim().slice(0, 40);
  const start = str(($('#si-start') || {}).value);
  const plan = sheetPlan(I.result.people);
  const gone = str(($('#si-gone') || {}).value) || 'keep', removeGone = gone !== 'keep';
  const s = S.data.settings || {};
  const ops = [];
  const t = now();
  const reason = `Committee sheet${I.term ? ' ' + I.term : ''}`;
  plan.rows.forEach(r => {
    if (r.status === 'new') {
      ops.push({ op: 'set', col: 'pendingMembers', id: r.email, data: { name: r.name, email: r.email, role: r.role, studentId: r.studentId || '', claimedBy: null, claimedAt: null, invitedAt: t, invitedBy: S.me.uid, invitedByName: S.me.name, source: 'sheet' } });
      ops.push(logOp('added', r.name, '', r.role, reason, r.email));
      if (formerOf(r.email)) ops.push({ op: 'delete', col: 'formers', id: r.email });   // back on the committee
    } else if (r.status === 'role') {
      if (S.data.pending.some(p => p.id === r.email)) ops.push({ op: 'update', col: 'pendingMembers', id: r.email, data: { role: r.role } });
      const m = S.data.members.find(x => str(x.email).toLowerCase() === r.email);
      if (m) { ops.push({ op: 'update', col: 'members', id: m.id, data: { role: r.role } }); ops.push(...noteOps(m.id, `Your position is now ${r.role}`, reason, { view: 'dashboard' })); }
      ops.push(logOp('role-changed', r.name, r.was, r.role, reason, r.email));
    }
  });
  const goneWhy = `Not on the committee sheet${I.term ? ' for ' + I.term : ''}`;
  if (gone === 'viewonly') plan.gone.forEach(g => {
    if (g.email && validEmail(g.email)) ops.push(...formerOps(g, str(s.termLabel), goneWhy));   // the term they served: the one before this import
    else { if (g.uid) ops.push({ op: 'delete', col: 'members', id: g.uid }); ops.push(logOp('removed', g.name, g.role, '', goneWhy, g.email)); }
  });
  else if (gone === 'remove') plan.gone.forEach(g => {
    if (g.email && S.data.pending.some(p => p.id === g.email)) ops.push({ op: 'delete', col: 'pendingMembers', id: g.email });
    if (g.uid) ops.push({ op: 'delete', col: 'members', id: g.uid });
    ops.push(logOp('removed', g.name, g.role, '', goneWhy, g.email));
  });
  const label = I.term || str(s.termLabel);
  const settings = { ...s, termLabel: label, ...withTermStart(s, label, /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : termStartOf(label)), committeeImportedAt: t, updatedAt: t, updatedBy: S.me.uid, updatedByName: S.me.name,
    ...(plan.advisors[0] ? { advisorName: plan.advisors[0].name } : {}), ...(plan.advisors[1] ? { advisor2Name: plan.advisors[1].name } : {}) };
  delete settings.id; delete settings.committeeSheetUrl;
  ops.push({ op: 'set', col: 'settings', id: 'links', data: settings });
  // The sheet lists names and emails, so its link stays in an Advisor-only doc.
  if (I.source === 'link') ops.push({ op: 'set', col: 'settings', id: 'admin', data: { committeeSheetUrl: I.url, updatedAt: t, updatedBy: S.me.uid, updatedByName: S.me.name } });
  await withBusy(btn, async () => {
    try {
      for (let i = 0; i < ops.length; i += 450) await Backend.batch(ops.slice(i, i + 450));
      const n = plan.rows.filter(r => r.status === 'new').length, c = plan.rows.filter(r => r.status === 'role').length;
      S.sheetImport = null; modalCleanup = null; closeModal();
      toast(`Done: ${n} invited, ${c} changed${removeGone && plan.gone.length ? `, ${plan.gone.length} ${gone === 'viewonly' ? 'made view only' : 'removed'}` : ''}`);
    } catch (e) { toast(friendlyError(e), true); }
  });
}

/* ---------------- preview & launch ---------------- */
function renderPreview() {
  const s = S.data.settings || {};
  const prev = s.previewed || {};
  const tiles = [...ALL_ROLES, 'Event crew'];
  return pageHead('Preview & launch', 'See the Hub exactly as each person sees it before you open it to the committee. Previews are read only: nothing you do in them is saved.') +
    `<div class="card launch-card" style="margin-bottom:18px"><div class="card-body row row-wrap" style="gap:14px;justify-content:space-between">
      <div style="min-width:220px;flex:1"><h3 style="margin:0 0 4px">${s.published ? 'The Hub is open to the committee' : 'The Hub isn’t open yet'}</h3><div class="small" style="color:var(--ink-2)">${s.published ? 'Everyone you’ve invited can sign in and use it.' : `Committee members who sign in see “The Hub isn’t open yet”. ${tiles.filter(r => prev[r]).length} of ${tiles.length} roles previewed.`}</div></div>
      ${s.published ? `<button class="btn btn-ghost" data-act="publish" data-on="0">Close it again</button>` : `<button class="btn btn-primary" data-act="publish" data-on="1">${ic('send', 15)} Publish to the committee</button>`}
    </div></div>
    <div class="role-grid" style="margin-bottom:18px">${tiles.map(r => {
      const h = r === 'Event crew' ? null : holdersOf(r);
      return `<button class="role-tile" data-act="viewas" data-role="${esc(r)}">
        <div class="top"><span class="role-ic">${r === 'Event crew' ? ic('tasks', 18) : roleIcon(r, 18)}</span><div style="min-width:0"><div class="rn">${esc(r === 'Event crew' ? 'Event committee (non-Exco)' : r)}</div><div class="holder ${h && !h.length ? 'vacant' : ''}">${r === 'Event crew' ? 'Sees only their events' : h.length ? esc(h.map(x => x.name).join(', ')) : 'Vacant'}</div></div></div>
        <div class="small ${prev[r] ? '' : 'muted'}" style="margin-top:8px">${prev[r] ? ic('check', 12) + ' Previewed ' + esc(fmtStamp(prev[r])) : 'Not previewed yet'}</div></button>`;
    }).join('')}</div>
    ${typeof fmPreviewTiles === 'function' ? fmPreviewTiles() : ''}${typeof mpPreviewTiles === 'function' ? mpPreviewTiles() : ''}<div class="section-title" style="margin-top:24px">Permission grid <span style="text-transform:none;letter-spacing:0;font-weight:500">· articles from the ${extLink(clubLinks().constitutionUrl, esc(constitutionName()), { icon: false, fallback: esc(constitutionName()) })}</span></div>
    <div class="card"><div class="table-wrap"><table class="grid-table">
      <thead><tr><th>Permission</th>${ALL_ROLES.map(r => `<th>${esc(r)}</th>`).join('')}<th>Advisor</th></tr></thead>
      <tbody>${PERMS.map(p => `<tr><td>${esc(p.label)}${permRef(p) ? `<div class="perm-ref" style="margin:2px 0 0">${esc(refLabel(permRef(p)))}</div>` : ''}</td>${ALL_ROLES.map(r => `<td>${p.roles.includes(r) ? `<span class="tick">${ic('check', 13)}</span>` : '<span class="dash">–</span>'}</td>`).join('')}<td><span class="tick">${ic('check', 13)}</span></td></tr>`).join('')}
      <tr><td>Current holder</td>${ALL_ROLES.map(r => `<td class="small" style="color:var(--ink-2)">${esc(holdersOf(r).map(h => callName(h.name)).join(', ') || '—')}</td>`).join('')}<td class="small" style="color:var(--ink-2)">${esc(adminPeople().map(a => callName(a.name || a.email || '')).join(', ') || '—')}</td></tr></tbody>
    </table></div></div>
    <p class="small muted" style="margin-top:8px">Event directors get the planning rights for their own event once the Advisor approves them.</p>`;
}

/* ---------------- account ---------------- */
function renderAccount() {
  const me = S.realMe || S.me, u = S.user || {};
  return pageHead('Account', '') + `<div class="grid g-2" style="align-items:start">
    <div class="card"><div class="card-head"><h3>Your details</h3></div><div class="card-body">
      <div class="row" style="margin-bottom:12px">${avatar(me.name, 46)}<div><div style="font-weight:700;font-size:16px">${esc(me.name)}</div><div class="muted small">${esc(me.type === 'admin' ? 'Advisor (Admin)' : me.type === 'crew' ? 'Event committee' : me.type === 'former' ? formerLabel(me) + ' · view only' : me.role)}</div></div></div>
      <dl class="kv" style="margin:0"><dt>Email</dt><dd>${esc(me.email)}</dd>${Backend.mode === 'firebase' ? `<dt>Email verified</dt><dd>${u.emailVerified ? 'Yes' : 'No'}</dd>` : ''}</dl>
      ${me.type === 'admin' && !S.viewAs ? `<form data-form="admin-name" style="margin-top:16px" class="field"><label for="a-name">Display name</label><div class="row"><input class="input" id="a-name" name="name" maxlength="60" value="${esc(me.name)}"><button class="btn btn-ghost" type="submit">Save</button></div></form>` : `<p class="small muted" style="margin-top:12px">Your name and position are set by the Advisor. Ask them if something is wrong.</p>`}
    </div></div>
    <div class="card"><div class="card-head"><h3>Security</h3></div><div class="card-body stack" style="gap:12px">
      ${Backend.mode === 'firebase' ? `<div><b>Password</b><p class="small muted" style="margin:3px 0 10px">We’ll email you a link to set a new password.</p><button class="btn btn-ghost btn-sm" data-act="reset-own">${ic('mail', 14)} Send reset link</button></div>` : `<p class="small muted">Password tools are available once the Hub is connected to Firebase.</p>`}
      ${hookHtml(HOOKS.securityItems)}
      ${S.viewAs ? '' : `<div><b>Sign out</b><p class="small muted" style="margin:3px 0 10px">Sign out of MPAC Hub on this device.</p><button class="btn btn-ghost btn-sm" data-act="signout">${ic('logout', 14)} ${Backend.mode === 'demo' ? 'Switch person' : 'Sign out'}</button></div>`}
    </div></div></div>${HOOKS.accountCards.length && !isFormer() ? `<div class="stack" style="margin-top:16px">${hookHtml(HOOKS.accountCards)}</div>` : isFormer() && typeof paAccountCard === 'function' && paAccountCard() ? `<div class="stack" style="margin-top:16px">${paAccountCard()}</div>` : ''}`;
}

/* ---------------- wiring ---------------- */
Object.assign(ACTS, {
  async publish(d, el) {
    const on = d.on === '1';
    const s = S.data.settings || {};
    const prev = s.previewed || {};
    const missing = [...ALL_ROLES, 'Event crew'].filter(r => !prev[r]);
    if (on && !(await confirmDialog({ title: 'Publish the Hub to the committee?', body: `${missing.length ? `<b>Not previewed yet:</b> ${missing.map(esc).join(', ')}.<br><br>` : ''}Everyone you’ve invited can then sign in and use it.`, confirm: missing.length ? 'Publish anyway' : 'Publish' }))) return;
    if (!on && !(await confirmDialog({ title: 'Close the Hub?', body: 'Committee members will see “The Hub isn’t open yet” until you publish again. Nothing is deleted.', confirm: 'Close it', danger: true }))) return;
    const data = { ...s, published: on, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name }; delete data.id;
    await withBusy(el, async () => { try { await Backend.setDoc('settings', 'links', data); toast(on ? 'Published. The committee can sign in now.' : 'Closed to the committee'); } catch (e) { toast(friendlyError(e), true); } });
  },
  'sheet-import': () => { S.sheetImport = null; openSheetImport(); },
  async 'si-link'(dd, el) {
    const I = S.sheetImport; if (!I) return;
    I.url = str(($('#si-url') || {}).value).trim();
    const csv = sheetCsvUrl(I.url);
    if (!csv) return siError('That isn’t a Google Sheets link. It should start with https://docs.google.com/spreadsheets/d/');
    await withBusy(el, async () => {
      try {
        const res = await fetch(csv, { credentials: 'omit' });
        const text = await res.text();
        if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) throw new Error('not shared');
        siUseText(text, 'link', '');
      } catch (_) { siError('Couldn’t read the sheet from the link. Check it’s shared as “Anyone with the link can view”, or copy the cells and paste them in 2.'); }
    });
  },
  'si-paste'() { const I = S.sheetImport; if (!I) return; I.paste = str(($('#si-paste') || {}).value); if (!I.paste.trim()) return siError('Paste the cells first.'); siUseText(I.paste, 'paste', ''); },
  'si-file'() {
    let inp = $('#si-csv');
    if (!inp) {
      inp = document.createElement('input'); inp.type = 'file'; inp.id = 'si-csv'; inp.accept = '.csv,.tsv,.txt,text/csv'; inp.hidden = true; document.body.appendChild(inp);
      inp.addEventListener('change', () => { const f = inp.files[0]; inp.value = ''; if (!f) return; if (f.size > 1e6) return siError('That file is too big for a committee list.'); const r = new FileReader(); r.onload = () => siUseText(String(r.result), 'file', f.name); r.readAsText(f); });
    }
    inp.click();
  },
  'si-back'() { const I = S.sheetImport; if (!I) return; I.result = null; modalCleanup = null; openSheetImport(); },
  'si-apply': (dd, el) => applySheetImport(el),
});

// Constitution update: someone still holds a renamed position (e.g. Public Relation Exco → Event Coordinator Exco).
HOOKS.overviewCards.push(() => {
  if (!isAdmin()) return '';
  const old = memberRows().filter(r => RENAMED_ROLES[r.role]);
  if (!old.length) return '';
  return `<div class="card" style="border-color:var(--pending-line)"><div class="card-head"><div><h3>Old position name</h3><div class="sub">Constitution update (Art. 5.1.7)</div></div></div>
    <div class="card-body stack" style="gap:10px"><p class="small">${esc(old.map(r => r.name).join(', '))} still ${old.length === 1 ? 'holds' : 'hold'} <b>${esc(old[0].role)}</b>, now <b>${esc(RENAMED_ROLES[old[0].role])}</b>. Change ${old.length === 1 ? 'it' : 'them'} on Manage Members so they can use the Hub again.</p>
    <div><button class="btn btn-primary btn-sm" data-act="nav" data-view="members">${ic('users', 14)} Manage Members</button></div></div></div>`;
});

// Programme (academic calendar) of each committee member, set here by an Advisor. Shown when the calendar has
// more than one programme (Diploma, UCSI); stored on the member and on their invite (copied when they sign up).
function memberProgSelect(r) {
  const ps = typeof calProgs === 'function' ? calProgs() : [];
  if (ps.length < 2) return '';
  const known = ps.some(p => p.key === r.prog);
  return `<select class="input input-sm member-prog" data-change="member-prog" data-email="${esc(r.email)}" data-uid="${esc(r.uid || '')}" aria-label="${esc('Programme of ' + r.name)}">
    <option value="" ${known ? '' : 'selected'}>Programme: not set</option>${ps.map(p => `<option value="${esc(p.key)}" ${p.key === r.prog ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select>`;
}
Object.assign(CHANGES, {
  async 'member-prog'(el) {
    if (!isAdmin() || S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    const { email, uid } = el.dataset;
    const row = memberRows().find(r => r.email === email && (r.uid || '') === (uid || ''));
    const ps = typeof calProgs === 'function' ? calProgs() : [];
    const prog = ps.some(p => p.key === el.value) ? el.value : '';
    if (!row) return;
    // The rules check the position on the same write: an old position name has to be changed first.
    if (RENAMED_ROLES[row.role]) { scheduleRender(); return toast(`Change ${callName(row.name)}’s position to ${RENAMED_ROLES[row.role]} first (old position name).`, true); }
    const ops = [];
    if (row.uid && row.active) ops.push({ op: 'update', col: 'members', id: row.uid, data: { prog } });
    if (row.hasInvite && email) ops.push({ op: 'update', col: 'pendingMembers', id: email, data: { prog } });
    if (!ops.length) return;
    try { await Backend.batch(ops); toast(`${callName(row.name)}: ${prog ? (ps.find(p => p.key === prog) || {}).label : 'programme not set'}`); }
    catch (e) { toast(friendlyError(e), true); scheduleRender(); }
  },
});
