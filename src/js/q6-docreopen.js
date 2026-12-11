/* =====================================================================
   OPENING AN APPROVED DOCUMENT FOR CHANGES (since 7.2)
   An approved proposal, report or minutes is locked. Only an Advisor can open it for changes (Allow changes), with a
   reason. It goes back to the Secretary as "Open for changes" (status 'returned'), the earlier sign-offs are cleared so
   nothing prints as approved, and it must go through the whole approval again: Submit → President/VP → Advisor.
   The earlier approval is kept in documents/{id}.reopens (≤ 20): { at, by, name, note, checkedByName, checkedAt,
   approvedByName, approvedAt, approveNote, v (the latest saved copy then) }. The copies already saved to Drive stay
   (listed while it's open); the next approval adds the next version. Optionally Part C goes back to the Treasurer.
   Rules: only Advisors write `reopens` (members' steps never list it); 35-documents.rules allows the key.
   ===================================================================== */
// Opened for changes after approval (and not since returned by someone else).
function docReopened(d) {
  const r = arr(d && d.reopens).slice(-1)[0];
  return !!r && d.status === 'returned' && num(r.at) === num(d.returnedAt);
}
function docReopenNote(d) {
  const r = arr(d.reopens).slice(-1)[0] || {};
  const files = typeof dsFiles === 'function' ? dsFiles(d) : [];
  const was = r.approvedByName ? `It was ${d.type === 'proposal' ? 'confirmed' : d.type === 'report' ? 'reviewed' : 'approved'} by ${esc(r.approvedByName)} on ${esc(fmtStamp(r.approvedAt))}.` : '';
  return `<div class="review-note reopened" style="margin:0 0 14px" data-doc-reopened>${ic('edit', 14)} <b style="display:inline">Opened for changes by ${esc(d.returnedByName || '')} (Advisor) · ${esc(fmtStamp(d.returnedAt))}</b>
    <div style="margin-top:4px">${esc(d.returnNote || '')}</div>
    <div class="small" style="margin-top:6px">${was} Make the changes, then <b>submit it again</b>: it goes to the President or Vice President, then the Advisor, as before.${(d.type === 'proposal' || d.type === 'report') && !(d.finance || {}).done ? ' The Treasurer confirms Part C again first.' : ''}</div>
    ${files.length ? `<div class="small" style="margin-top:6px">Copies saved before: ${files.map(f => `<a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">v${num(f.v)}</a>`).join(', ')} (they stay as they were; the next approval adds v${files.reduce((m, f) => Math.max(m, num(f.v)), 0) + 1}).</div>` : ''}</div>`;
}
// Earlier approvals, on an approved (or again submitted) document that was opened before.
function docReopenHistory(d) {
  const list = arr(d.reopens); if (!list.length || docReopened(d)) return '';
  return `<details class="doc-reopens small" style="margin:0 0 14px" data-doc-reopens><summary>Opened for changes ${list.length === 1 ? 'once' : list.length + ' times'} after approval</summary>
    <ul>${list.slice().reverse().map(r => `<li>${esc(fmtStamp(r.at))}: ${esc(r.name)} (Advisor): “${esc(r.note)}”${r.approvedByName ? ` · it had been approved by ${esc(r.approvedByName)} on ${esc(fmtStamp(r.approvedAt))}` : ''}${r.v ? ` (copy v${num(r.v)})` : ''}</li>`).join('')}</ul></details>`;
}
function openDocReopen() {
  const d = currentDoc(); if (!d || !docCan(d, 'reopen')) return;
  const fin = d.type === 'proposal' || d.type === 'report';
  const a = d.linkId && typeof actById === 'function' ? actById(d.linkId) : null;
  const posted = d.type === 'report' && a && typeof acctPostState === 'function' && acctPostState(a).posted;
  const shared = d.type === 'minutes' && typeof mpPosts === 'function' && mpPosts().some(p => p.kind === 'minutes' && p.refId === d.linkId);
  openModal(`${modalHead('Allow changes: ' + esc(d.title))}
    <form data-form="doc-reopen" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="margin:0">The ${esc(DOC_TYPES[d.type].label.toLowerCase())} goes back to the Secretary to change. Its sign-offs are cleared, and it must be <b>submitted and approved again</b>: President or Vice President, then an Advisor. The copies already saved stay as they are.</p>
      <div class="field full"><label for="dr-note">What should change?<span class="req">*</span></label><textarea class="input" id="dr-note" name="note" rows="3" maxlength="1000" placeholder="e.g. Update the date and venue; Student Affairs asked for the budget breakdown"></textarea></div>
      ${fin ? `<label class="check full"><input type="checkbox" name="partC"> <span>Part C (${d.type === 'proposal' ? 'budget' : 'financial report'}) changes too: the Treasurer confirms it again</span></label>` : ''}
      ${posted ? `<div class="notice full" style="margin:0">${ic('info', 17)}<div>This activity is already posted to the club accounts. If Part C changes, the Treasurer should correct the posting.</div></div>` : ''}
      ${shared ? `<div class="notice full" style="margin:0">${ic('info', 17)}<div>These minutes are shared with club members. Share them again after they're approved, so members see the new version.</div></div>` : ''}
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button type="submit" class="btn btn-primary">${ic('edit', 14)} Allow changes</button></div></form>`);
}
ACTS['doc-reopen'] = () => openDocReopen();
FORMS['doc-reopen'] = async function (form, fd, btn) {
  const d = currentDoc(); if (!d || !docCan(d, 'reopen')) return formErr(form, 'Only an Advisor can open an approved document for changes.');
  const note = val(fd, 'note').replace(/\s+/g, ' ').trim().slice(0, 1000);
  if (note.length < 3) return formErr(form, 'Say what should change, so the Secretary knows.');
  const t = now(), files = typeof dsFiles === 'function' ? dsFiles(d) : [];
  const entry = { at: t, by: S.me.uid, name: str(S.me.name).slice(0, 120), note: note.slice(0, 300), checkedByName: str(d.checkedByName), checkedAt: num(d.checkedAt),
    approvedByName: str(d.approvedByName), approvedAt: num(d.approvedAt), approveNote: str(d.approveNote).slice(0, 300), v: files.reduce((m, f) => Math.max(m, num(f.v)), 0) };
  const upd = { status: 'returned', returnNote: note, returnedBy: S.me.uid, returnedByName: S.me.name, returnedByRole: 'Advisor', returnedAt: t,
    checkedBy: null, checkedByName: null, checkedByRole: null, checkedAt: null, approvedBy: null, approvedByName: null, approvedAt: null, approveNote: '',
    reopens: [...arr(d.reopens), entry].slice(-20), ...docStamp() };
  if (fd.get('partC') && (d.type === 'proposal' || d.type === 'report')) { const f = d.finance || {}; upd.finance = { expenses: arr(f.expenses), income: arr(f.income), done: false }; }
  const tell = [...new Set([...(typeof docMailWho === 'function' ? docMailWho(d) : [d.preparedBy || d.createdBy]), ...(upd.finance ? holderUids(DOC_FINANCE_ROLES) : [])])].filter(Boolean);
  await withBusy(btn, async () => {
    try {
      await Backend.batch([{ op: 'update', col: 'documents', id: d.id, data: upd }, ...noteOps(tell, `Open for changes: ${d.title}`, `${S.me.name} (Advisor): ${note}`, { view: 'doc', id: d.id })]);
      if (typeof mailNotify === 'function') mailNotify('doc', d.id, tell);
      closeModal(); toast('Open for changes. It needs submitting and approving again.'); render();
    } catch (e) { formErr(form, friendlyError(e)); }
  });
};
