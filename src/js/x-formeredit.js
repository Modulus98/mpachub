/* =====================================================================
   FORMER COMMITTEE (since 3.0) — three additions to view-only access (5-admin.js formers/{email}):
   1. EDIT RIGHTS. An Advisor gives someone whose term has ended edit rights again, in a position they choose: an invite
      (pendingMembers) that they claim the next time they sign in, so they work as that position; their formers document
      stays, so the Hub still shows that their term ended, and "Back to view only" takes the committee access away again.
   2. HANDOVER. A view-only former member may still write the handover notes of the position and term they served (the
      only thing they can write: 2-backend.js lets handovers through for them, the rules check the position and term).
   3. PREVIEW. An Advisor previews the Hub as a view-only former member (3-app.js startViewAs('Former committee', email)).
   ===================================================================== */
const fmPerson = (email) => {
  const e = str(email).toLowerCase();
  return { m: S.data.members.find(x => str(x.email).toLowerCase() === e) || null, p: S.data.pending.find(x => x.id === e) || null };
};
const fmLabel = (f) => [f.role, f.term].filter(Boolean).join(', ');

/* ---------------- Manage members: the former committee card and the members list ---------------- */
function fmRowSide(f, back) {
  const { m, p } = fmPerson(f.id);
  const chip = back
    ? `<span class="chip chip-accent plain" data-fm-edit title="Their term ended${f.term ? ' (' + esc(f.term) + ')' : ''}; an Advisor gave them committee access again">${m ? `Can edit as ${esc(m.role)}` : `Edit rights as ${esc(p ? p.role : '')}: not signed in yet`}</span>`
    : '<span class="chip plain">View only</span>';
  return `${chip}
    ${back ? `<button class="btn btn-ghost btn-sm" data-act="fm-edit-off" data-email="${esc(f.id)}">${ic('eye', 14)} Back to view only</button>`
      : `<button class="btn btn-ghost btn-sm" data-act="viewas" data-role="Former committee" data-email="${esc(f.id)}" aria-label="${esc('Preview as ' + f.name)}">${ic('eye', 14)} Preview</button>
         <button class="btn btn-ghost btn-sm" data-act="fm-edit-on" data-email="${esc(f.id)}">${ic('edit', 14)} Give edit rights</button>`}
    <button class="btn btn-danger btn-sm" data-act="former-remove" data-email="${esc(f.id)}">Remove access</button>`;
}
// On a member's row (Advisors): their term ended, they have edit rights for now.
function fmEditChip(r) {
  const f = typeof formerOf === 'function' && r && r.email ? formerOf(r.email) : null;
  return f ? `<span class="chip chip-pending" data-fm-chip title="Edit rights given after their term. Back to view only is on the Former committee card.">Term ended${f.term ? ' (' + esc(f.term) + ')' : ''} · edit rights</span> ` : '';
}
function fmEditOnForm(email) {
  const f = formerOf(email); if (!f) return;
  const role0 = ALL_ROLES.includes(f.role) ? f.role : '';
  openModal(`${modalHead('Give ' + esc(f.name) + ' edit rights?')}
    <form data-form="fm-edit-on" data-email="${esc(f.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="color:var(--ink-2);margin:0">The next time they open the Hub they work as the position you choose, with its rights, alongside whoever holds it now. Their term${f.term ? ' (' + esc(f.term) + ')' : ''} still shows as ended. When they’re done, press <b>Back to view only</b>.</p>
      <div class="field"><label for="fm-role">Position<span class="req">*</span></label><select class="input" id="fm-role" name="role"><option value="">Choose</option>${ALL_ROLES.map(r => `<option ${r === role0 ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
      <div class="field full"><label for="fm-reason">Reason<span class="req">*</span></label><input class="input" id="fm-reason" name="reason" maxlength="500" value="${esc('Edit rights after their term' + (f.term ? ' (' + f.term + ')' : '') + ' to finish their work')}"><span class="help">Kept in the change history (Art. 15.3).</span></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Give edit rights</button></div></form>`);
}
function fmEditOffForm(email) {
  const f = formerOf(email); if (!f) return;
  const { m, p } = fmPerson(f.id);
  openModal(`${modalHead('Back to view only?')}
    <form data-form="fm-edit-off" data-email="${esc(f.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="color:var(--ink-2);margin:0">${esc(f.name)} ${m ? `stops working as ${esc(m.role)}` : 'won’t get the edit rights you gave'}. They keep view-only access${f.term ? ' for ' + esc(f.term) : ''} and can still write their handover notes. What they did is kept.</p>
      <div class="field full"><label for="fm-off-reason">Reason<span class="req">*</span></label><input class="input" id="fm-off-reason" name="reason" maxlength="500" value="Edit rights ended"></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Back to view only</button></div></form>`);
}
Object.assign(FORMS, {
  async 'fm-edit-on'(form, fd, btn) {
    if (!isAdmin() || S.viewAs) return formErr(form, 'Only an Advisor can do this.');
    const f = formerOf(form.dataset.email); if (!f) return formErr(form, 'They no longer have view-only access.');
    const role = val(fd, 'role'), reason = val(fd, 'reason');
    if (!ALL_ROLES.includes(role)) return formErr(form, 'Choose a position.');
    if (!reason) return formErr(form, 'Give a reason. It’s kept in the change history (Art. 15.3).');
    const { m, p } = fmPerson(f.id);
    if (m || p) return formErr(form, 'They already have committee access (an invite or a place on the committee).');
    await withBusy(btn, async () => {
      try {
        await Backend.batch([
          { op: 'set', col: 'pendingMembers', id: f.id, data: { name: str(f.name).slice(0, 120), email: f.id, role, studentId: '', claimedBy: null, claimedAt: null, invitedAt: now(), invitedBy: S.me.uid, invitedByName: S.me.name, source: 'manual' } },
          logOp('added', f.name, 'View only', role, reason, f.id),
        ]);
        closeModal(); toast(`${callName(f.name)} can edit as ${role} the next time they open the Hub`);
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'fm-edit-off'(form, fd, btn) {
    if (!isAdmin() || S.viewAs) return formErr(form, 'Only an Advisor can do this.');
    const f = formerOf(form.dataset.email); if (!f) return formErr(form, 'They no longer have view-only access.');
    const reason = val(fd, 'reason');
    if (!reason) return formErr(form, 'Give a reason. It’s kept in the change history (Art. 15.3).');
    const { m, p } = fmPerson(f.id);
    const ops = [];
    if (p) ops.push({ op: 'delete', col: 'pendingMembers', id: p.id });
    if (m) ops.push({ op: 'delete', col: 'members', id: m.id });
    if (!ops.length) { closeModal(); return; }
    ops.push(logOp('view-only', f.name, (m || p).role, 'View only', reason, f.id));
    await withBusy(btn, async () => {
      try { await Backend.batch(ops); closeModal(); toast(`${callName(f.name)} is view only again`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'fm-edit-on': (d) => { if (isAdmin() && !S.viewAs) fmEditOnForm(d.email); },
  'fm-edit-off': (d) => { if (isAdmin() && !S.viewAs) fmEditOffForm(d.email); },
});
// Preview & launch: a tile per former member.
function fmPreviewTiles() {
  const list = typeof formerList === 'function' ? formerList() : [];
  if (!list.length) return '';
  const prev = (S.data.settings || {}).previewed || {};
  return `<div class="section-title">Former committee (term ended)</div>
    <div class="role-grid" style="margin-bottom:18px" data-fm-tiles>${list.slice(0, 12).map(f => `<button class="role-tile" data-act="viewas" data-role="Former committee" data-email="${esc(f.id)}">
      <div class="top"><span class="role-ic">${ic('eye', 18)}</span><div style="min-width:0"><div class="rn">${esc(f.name)}</div><div class="holder">${esc(fmLabel(f) || 'View only')}</div></div></div>
      <div class="small muted" style="margin-top:8px">${fmPerson(f.id).m || fmPerson(f.id).p ? 'Has edit rights now: previews show view only' : 'View only, and their handover notes'}</div></button>`).join('')}</div>
    ${prev['Former committee'] ? `<p class="small muted" style="margin:-8px 0 18px">${ic('check', 12)} A former member was last previewed ${esc(fmtStamp(prev['Former committee']))}</p>` : ''}`;
}

/* ---------------- the former's own handover page (p-term.js renderHandover) ---------------- */
function hoFormerPage() {
  const role = str(S.me.formerRole), term = str(S.me.formerTerm);
  const ok = ALL_ROLES.includes(role) && !!termKey(term);
  const h = ok ? hoFor(term, role) : null;
  const theirs = !h || h.fromUid === S.me.uid;
  const others = hoList().filter(x => x.fromUid === S.me.uid && (!h || x.id !== h.id)).sort((a, b) => num(b.updatedAt) - num(a.updatedAt));
  const read = (x) => `<p class="small muted" style="margin-top:12px">${ic('check', 13)} Read by ${esc(x.ackByName)} on ${esc(fmtStamp(x.ackAt))}${x.ackNote ? ': “' + esc(x.ackNote) + '”' : ''}</p>`;
  const main = !ok
    ? `<div class="card" data-fm-ho><div class="card-body"><div class="notice">${ic('info', 17)}<div>An Advisor needs to set the position and term you served (Manage members) before you can write handover notes here.</div></div></div></div>`
    : `<div class="card" data-fm-ho><div class="card-head"><div><h3>Your handover notes</h3><div class="sub">${esc(role)}, ${esc(term)}</div></div>${hoStatusChip(h)}</div>
      <div class="card-body">${h && h.status === 'acknowledged' ? hoView(h) + read(h)
        : !theirs ? hoView(h) + `<p class="small muted" style="margin-top:12px">Written by ${esc(h.fromName)}. Ask an Advisor to change them.</p>`
        : `<p class="small muted" style="margin-bottom:12px">For whoever holds ${esc(role)} after you. Only they, you and the Advisors can read it. You can keep improving it until they’ve read it.</p>` + hoForm(h, role, term)}</div></div>`;
  const rest = others.map(x => `<div class="card" style="margin-top:16px"><div class="card-head"><div><h3>${esc(x.role)}, ${esc(x.term)}</h3><div class="sub">${esc(fmtStamp(x.updatedAt))}</div></div>${hoStatusChip(x)}</div><div class="card-body">${hoView(x)}${x.status === 'acknowledged' ? read(x) : ''}</div></div>`).join('');
  return pageHead('Handover', 'Your term has ended, so the rest of the Hub is view only. You can still write the handover notes for the position you held.') + main + rest;
}

/* ---------------- someone whose term ended, working with edit rights: a reminder at the top ---------------- */
HOOKS.data.myFormer = null;
HOOKS.watch.push(({ wd, me }) => { if (me.type === 'member' && me.email) wd('myFormer', 'formers', str(me.email).toLowerCase(), { quiet: true }); });
HOOKS.banners.push(() => {
  const f = S.data.myFormer;
  if (!S.me || S.me.type !== 'member' || S.viewAs || !f || typeof f !== 'object' || !f.name) return '';
  return `<div class="notice info" style="margin-bottom:16px" data-fm-banner>${ic('info', 17)}<div><b>Your term${f.term ? ' (' + esc(f.term) + ')' : ''} has ended.</b> An Advisor has given you edit rights as ${esc(myRole())} for now; they’ll set you back to view only when you’re done.</div></div>`;
});
