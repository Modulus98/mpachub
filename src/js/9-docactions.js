/* =====================================================================
   PHASE 4 — DOCUMENT ACTIONS & WIRING
   ===================================================================== */
const docStamp = () => ({ updatedAt: now(), lastEditedBy: S.me.uid, lastEditedByName: S.me.name });
const advisorDocs = () => S.data.documents.filter(d => isAdmin() && docCan(d, 'approve') && d.status === 'checked');

function cleanFinance(f) {
  const line = (r) => ({ item: str(r && r.item).slice(0, 120), unit: str(r && r.unit) === '' ? '' : num(r.unit), qty: str(r && r.qty) === '' ? '' : num(r.qty) });
  const out = { expenses: arr(f && f.expenses).slice(0, 60).map(line), income: arr(f && f.income).slice(0, 60).map(line), done: !!(f && f.done) };
  if (out.done) { out.doneBy = f.doneBy || null; out.doneByName = f.doneByName || null; out.doneAt = f.doneAt || null; }
  return out;
}

async function createDocument(type, linkId) {
  if (!canCreateDoc(type, linkId)) return toast('Only the Secretary (or the meeting’s assigned writer) can start this.', true);
  const existing = linkId ? docsFor(linkId, type)[0] : null;
  if (existing) { openDocEditor(existing.id); return; }
  const link = linkId ? (DOC_TYPES[type].link === 'meeting' ? S.data.meetings : S.data.activities).find(x => x.id === linkId) : null;
  const body = newDocBody(type, link);
  const t = now();
  const id = Backend.newId('documents');
  await Backend.setDoc('documents', id, { type, title: docTitleFrom(type, body), linkId: link ? link.id : null, status: 'draft', body, finance: {}, media: newDocMedia(type, link),
    createdBy: S.me.uid, createdByName: S.me.name, createdAt: t, updatedAt: t, lastEditedBy: S.me.uid, lastEditedByName: S.me.name });
  toast(`${DOC_TYPES[type].label} started`);
  openDocEditor(id);
}

// Three-way merge: keep my changes, take theirs where I didn't change anything.
// Objects merge per key, same-length lists per item (e.g. minutes rows); otherwise mine wins.
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cloneOpt = (v) => v === undefined ? undefined : clone(v);
function merge3(base, mine, theirs) {
  if (sameJSON(mine, base)) return cloneOpt(theirs);
  if (sameJSON(theirs, base) || sameJSON(mine, theirs)) return cloneOpt(mine);
  const isObj = (v) => v && typeof v === 'object';
  if (Array.isArray(mine) && Array.isArray(theirs) && Array.isArray(base) && mine.length === theirs.length && mine.length === base.length) return mine.map((m, i) => merge3(base[i], m, theirs[i]));
  if (isObj(mine) && isObj(theirs) && isObj(base) && !Array.isArray(mine) && !Array.isArray(theirs) && !Array.isArray(base)) {
    const out = {};
    new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)]).forEach(k => {
      const r = merge3(base[k], mine[k], theirs[k]);
      if (r !== undefined) out[k] = r;
    });
    return out;
  }
  return cloneOpt(mine);
}

// Build the update for the sections I'm allowed to edit, plus any status change.
function docUpdate(d, extra = {}) {
  const upd = { ...docStamp() };
  const secs = (S.doc && S.doc.secs) || new Set();
  const live = docById(d.id) || d;
  // Someone else saved since I started editing: merge my section onto theirs.
  const merged = (sec) => { const base = (S.doc.snap || {})[sec]; const mine = S.doc.draft[sec] || {}; return base && !sameJSON(base, live[sec] || {}) ? merge3(base, mine, live[sec] || {}) : clone(mine); };
  if (docCan(d, 'body') && secs.has('body')) {
    upd.body = merged('body');
    upd.title = docTitleFrom(d.type, upd.body);
    upd.linkId = S.doc.draft.linkId || null;
  }
  if (docCan(d, 'media') && secs.has('media')) upd.media = merged('media');
  if (docCan(d, 'finance') && secs.has('finance')) upd.finance = cleanFinance({ ...merged('finance'), done: !!(S.doc.draft.finance || {}).done, doneBy: (S.doc.draft.finance || {}).doneBy, doneByName: (S.doc.draft.finance || {}).doneByName, doneAt: (S.doc.draft.finance || {}).doneAt });
  return Object.assign(upd, extra);
}
async function writeDoc(d, extra) {
  const upd = docUpdate(d, extra);
  await Backend.updateDoc('documents', d.id, upd);
  if (S.doc && S.doc.id === d.id) {
    ['body', 'finance', 'media'].forEach(sec => { if (upd[sec]) { S.doc.draft[sec] = clone(upd[sec]); S.doc.snap = { ...(S.doc.snap || {}), [sec]: clone(upd[sec]) }; } });
    S.doc.dirty = false; S.doc.secs = new Set(); S.doc.remote = null; S.doc.base = upd.updatedAt;
  }
  return upd;
}
let autosaveTimer = null;
function scheduleAutosave() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(async () => {
    const d = S.doc && docById(S.doc.id);
    if (!d || d.type !== 'minutes' || !S.doc.dirty || !docCan(d, 'body') || S.viewAs) return;
    try { await writeDoc(d); const b = $('[data-save-btn]'); if (b) { b.classList.remove('btn-primary'); b.classList.add('btn-ghost'); b.innerHTML = `${ic('check', 16)} Saved`; } }
    catch (_) { /* keep it dirty; the Save button still works */ }
  }, 3500);
}
function markDirty(path) {
  if (!S.doc) return;
  if (path) S.doc.secs.add(String(path).split('.')[0]);
  const live = docById(S.doc.id);
  if (live && live.type === 'minutes') scheduleAutosave();
  if (S.doc.dirty) return;
  S.doc.dirty = true;
  const b = $('[data-save-btn]');
  if (b) { b.classList.remove('btn-ghost'); b.classList.add('btn-primary'); b.innerHTML = `${ic('check', 16)} Save changes`; }
}
function refreshComputed() {
  const d = docById(S.doc && S.doc.id);
  if (!d || !docCan(d, 'finance')) return;
  const f = S.doc.draft.finance || {};
  const tot = financeTotals(f);
  document.querySelectorAll('[data-line]').forEach(el => { const [k, i] = el.dataset.line.split('.'); el.textContent = money(tot.line(arr(f[k])[Number(i)])); });
  document.querySelectorAll('[data-sum]').forEach(el => { el.textContent = 'RM ' + money(el.dataset.sum === 'expenses' ? tot.exp : tot.inc); });
  document.querySelectorAll('[data-bal]').forEach(el => {
    const k = el.dataset.bal;
    el.textContent = k === 'inc' ? 'RM ' + money(tot.inc) : k === 'exp' ? 'RM ' + money(tot.exp) : (tot.net < 0 ? '(RM ' + money(-tot.net) + ')' : 'RM ' + money(tot.net));
  });
}
async function leaveDocOk() {
  // Other unsaved pages on the offline pages: committee list, evaluation, evaluation items.
  const other = S.view === 'roster' && S.rosterEdit && S.rosterEdit.dirty ? { what: 'the committee list', clear: () => { S.rosterEdit = null; } }
    : S.view === 'eval' && S.ev && S.ev.dirty ? { what: 'this evaluation', clear: () => { S.ev.dirty = false; } }
    : S.view === 'evalitems' && S.evItems && S.evItems.dirty ? { what: 'the evaluation items', clear: () => { S.evItems = null; } }
    : S.view === 'activity' && S.actEdit && S.actEdit.dirty ? { what: S.actEdit.section === 'itinerary' ? 'the itinerary' : 'the poster text', clear: () => { S.actEdit = null; } } : null;
  if (other) {
    const ok = await confirmDialog({ title: 'Leave without saving?', body: `You have unsaved changes to ${other.what}. They’ll be lost if you leave now.`, confirm: 'Discard changes', danger: true });
    if (ok) other.clear();
    return ok;
  }
  if (S.view !== 'doc' || !S.doc || !S.doc.dirty) return true;
  const ok = await confirmDialog({ title: 'Leave without saving?', body: 'You have unsaved changes on this document. They’ll be lost if you leave now.', confirm: 'Discard changes', danger: true });
  if (ok) { S.doc.dirty = false; S.doc.secs = new Set(); }
  return ok;
}
function currentDoc() {
  const d = docById(S.doc && S.doc.id);
  if (!d) toast('That document no longer exists.', true);
  return d;
}
function docViewForPrint(d) {
  const view = { ...d, body: secSrc(d, 'body'), finance: secSrc(d, 'finance'), media: secSrc(d, 'media') };
  view.title = docTitleFrom(d.type, view.body);
  return view;
}
function validateDocBody(d) {
  const b = S.doc.draft.body || d.body || {};
  if (d.type === 'notice' || d.type === 'minutes') {
    if (!str(b.meetingName).trim()) return 'Enter the name of the meeting.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(str(b.date))) return 'Enter the meeting date.';
    if (d.type === 'notice' && !arr(b.agenda).some(a => str(a).trim())) return 'Add at least one agenda item.';
    if (d.type === 'notice' && !str(b.venue).trim()) return 'Enter the venue.';
    if (b.signer && typeof b.signer === 'object' && !str(b.signer.name).trim()) return d.type === 'notice' ? 'Type the name of who signs the letter, or choose Automatic.' : 'Type the name of who prepared the minutes, or choose Automatic.';
  } else if (!str(b.activityName).trim()) return 'Enter the activity name.';
  return '';
}
const ROW_TEMPLATES = {
  text: () => '',
  person: () => ({ name: '', position: '' }),
  minrow: () => ({ agenda: '', details: '', actionBy: '' }),
  guest: () => ({ name: '', org: '', position: '' }),
  money: () => ({ item: '', unit: '', qty: 1 }),
};

function openNewDocModal(presetType) {
  const type = presetType || 'notice';
  const T = DOC_TYPES[type];
  const all = T.link === 'meeting'
    ? S.data.meetings.filter(m => m.status !== 'cancelled').slice().sort((a, b) => byDateTime(b, a))
    : S.data.activities.filter(a => a.legacy || ['approved', 'director', 'planning', 'held', 'closed'].includes(a.stage)).slice().sort((a, b) => actDate(b).localeCompare(actDate(a)));   // every approved activity (5.4)
  // Only those still without this document: none in the Hub, and (past records) no link to one either.
  const has = (x) => docsFor(x.id, type).length > 0 || (x.legacy && /^https:\/\//i.test(str((x.links || {})[type])));
  const items = all.filter(x => !has(x)), left = all.length - items.length;
  const what = { notice: 'a notice', minutes: 'minutes', proposal: 'a proposal', report: 'a report' }[type] || 'one';
  openModal(`${modalHead('New document')}
    <form data-form="new-doc" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><span class="label">Type</span><div class="type-grid">${Object.entries(DOC_TYPES).map(([k, t]) => `<label class="type-card ${k === type ? 'on' : ''}"><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''} data-change="newdoc-type"><span class="role-ic">${ic(t.icon, 17)}</span><b>${esc(t.label)}</b></label>`).join('')}</div></div>
      <div class="field full"><label for="nd-link">For which ${T.link}</label><select class="input" id="nd-link" name="link">
        <option value="">Not linked</option>${items.map(x => `<option value="${esc(x.id)}">${esc(fmtDate(x.date || x.proposedDate || todayStr()))} · ${esc(x.title)}${x.legacy ? ' (past record)' : ''}</option>`).join('')}</select>
        <span class="help">Only ${T.link === 'meeting' ? 'meetings' : 'activities'} without ${what} yet${left ? ` (${left} already ${left === 1 ? 'has' : 'have'} ${what} and ${left === 1 ? 'isn’t' : 'aren’t'} listed)` : ''}. Linking fills in the date, time, venue and agenda for you.</span></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Create</button></div></form>`);
}

function openDocPreview(d) {
  const view = docViewForPrint(d);
  openModal(`${modalHead('Preview')}
    <div class="modal-body"><iframe class="doc-frame" id="doc-frame" title="Document preview"></iframe>
    <p class="small muted" style="margin-top:8px">In the print window choose <b>Save as PDF</b> as the destination. Untick <b>Headers and footers</b> for a clean page.${view.status === 'draft' || view.status === 'returned' ? ' Drafts print with a light DRAFT watermark.' : ''} On a phone, use <b>Open full page</b> and print from there.</p></div>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Close</button><button class="btn btn-ghost" data-act="doc-open-tab">Open full page</button><button class="btn btn-primary" data-act="doc-print">${ic('printer', 16)} Print / Save as PDF</button></div>`, { xwide: true, noFocus: true });
  S.previewHTML = docPrintHTML(view);
  $('#doc-frame').srcdoc = S.previewHTML;
}

function openDocDecision(kind) {
  const d = currentDoc(); if (!d) return;
  const approve = kind === 'approve';
  const verb = approve ? (d.type === 'proposal' ? 'Confirm' : d.type === 'report' ? 'Mark reviewed' : 'Approve') : 'Return';
  const skipped = approve && d.type !== 'proposal' && d.status === 'submitted';
  openModal(`${modalHead(verb + ': ' + esc(d.title))}
    <form data-form="doc-decision" data-kind="${kind}" novalidate><div class="modal-body">
      ${skipped ? `<div class="notice" style="margin-bottom:12px">${ic('alert', 17)}<div>The President hasn’t ${d.type === 'report' ? 'verified' : 'checked'} this yet. The template expects their sign-off first.</div></div>` : ''}
      <div class="field"><label for="dd-note">${approve ? (d.type === 'proposal' ? 'Remarks (printed in Part D)' : 'Remarks (optional)') : 'What needs to change?<span class="req">*</span>'}</label>
      <textarea class="input" id="dd-note" name="note" maxlength="1000" rows="4" placeholder="${approve ? 'Optional' : 'Tell the Secretary what to fix'}"></textarea></div>
      ${approve && typeof esigNote === 'function' && esigNote(esigUid(), 'approved') ? `<p class="small muted" style="margin:10px 0 0">${ic('pen', 13)} ${esc(esigNote(esigUid(), 'approved'))}</p>` : ''}
      ${approve && typeof dsAutoNote === 'function' && dsAutoNote(d) ? `<p class="small muted" style="margin:10px 0 0">${ic('folder', 13)} ${esc(dsAutoNote(d))}</p>` : ''}
      <div class="form-error" data-err hidden style="margin-top:10px"></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button type="submit" class="btn ${approve ? 'btn-approve' : 'btn-danger'}">${approve ? ic('check', 14) + ' ' : ''}${verb}</button></div></form>`);
}

// Generic print preview (iframe + Print / Save as PDF + Open full page). Used by every module.
function openPrintPreview(html, o = {}) {
  openModal(`${modalHead(o.title || 'Preview', o.extra || '')}
    <div class="modal-body">${o.top || ''}<iframe class="doc-frame" id="doc-frame" title="Preview"></iframe>
    <p class="small muted" style="margin-top:8px">In the print window choose <b>Save as PDF</b>. Untick <b>Headers and footers</b> for a clean page.${o.note ? ' ' + o.note : ''} On a phone, use <b>Open full page</b> and print from there.</p></div>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Close</button><button class="btn btn-ghost" data-act="doc-open-tab">Open full page</button><button class="btn btn-primary" data-act="doc-print">${ic('printer', 16)} Print / Save as PDF</button></div>`, { xwide: true, noFocus: true });
  S.previewHTML = html;
  $('#doc-frame').srcdoc = html;
}

/* ---------------- actions ---------------- */
Object.assign(ACTS, {
  async 'open-doc'(dd) { if (S.doc && S.doc.id !== dd.id && !(await leaveDocOk())) return; openDocEditor(dd.id); },
  async 'create-doc'(dd, el) { if (!(await leaveDocOk())) return; await withBusy(el, () => createDocument(dd.type, dd.link || null).catch(e => toast(friendlyError(e), true))); },
  'new-doc': () => openNewDocModal(),
  'doc-filter': (dd) => { S.docFilter.type = dd.type; render(); },
  async 'doc-preview'() { const d = currentDoc(); if (!d) return; if (typeof esigEnsure === 'function') await esigEnsure(d.id); openDocPreview(d); },
  'doc-open-tab': () => {
    if (!S.previewHTML) return;
    const bar = '<div class="tb"><button onclick="window.print()">Print / Save as PDF</button><span>Choose \u201CSave as PDF\u201D as the printer.</span></div>';
    const url = URL.createObjectURL(new Blob([S.previewHTML.replace('<body>', '<body>' + bar)], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    if (!w) toast('Your browser blocked the new tab. Allow pop-ups for this page and try again.', true);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  'doc-print': () => { const f = $('#doc-frame'); if (f && f.contentWindow) { f.contentWindow.focus(); f.contentWindow.print(); } },
  async 'doc-save'(dd, el) {
    const d = currentDoc(); if (!d || !S.doc.dirty) return;
    await withBusy(el, async () => { try { await writeDoc(d); toast('Saved'); render(); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'doc-submit'(dd, el) {
    const d = currentDoc(); if (!d) return;
    const err = validateDocBody(d); if (err) return toast(err, true);
    if (!financeReady(d)) return toast('The Treasurer needs to complete Part C first.', true);
    const to = `the President to ${d.type === 'report' ? 'verify' : d.type === 'proposal' ? 'approve' : 'check'}`;
    // An AGM's / EGM's minutes: its record is part of them and is fixed with them (l-agm.js).
    const am = typeof agmMinutesMeeting === 'function' ? agmMinutesMeeting(d) : null;
    let agmCopy = null;
    if (am) {
      let rec = null;
      try { rec = await Backend.getDoc(`meetings/${am.id}/agm`, 'record'); } catch (_) { rec = null; }
      if (!rec) return toast(`Record the ${agmLabel(am)} first: registration and quorum, in the ${agmLabel(am)} record on this page.`, true);
      agmCopy = agmSnap(rec);
    }
    const sig = d.type !== 'proposal' && typeof esigNote === 'function' ? esigNote(esigPrepOwner(d), 'prepared') : '';
    const ok = await confirmDialog({ title: 'Submit this document?', body: `It goes to ${to}. You won’t be able to edit it unless you withdraw it or it’s returned.${am ? ` The ${agmLabel(am)} record (registration, quorum, motions${am.meetingType === 'agm' ? ', election' : ''}) is fixed with the minutes.` : ''}${sig ? ' ' + esc(sig) : ''}`, confirm: 'Submit' });
    if (!ok) return;
    if (agmCopy) { (S.doc.draft.body || (S.doc.draft.body = {})).agm = agmCopy; markDirty('body'); }
    docFreezeSigner(d);
    try {
      await writeDoc(d, { status: 'submitted', preparedBy: S.me.uid, preparedByName: S.me.name, preparedByRole: isAdmin() ? 'Advisor' : d.type === 'minutes' ? signerRole(d) : 'Secretary', preparedAt: now(), checkedBy: null, checkedByName: null, checkedByRole: null, checkedAt: null, approvedBy: null, approvedByName: null, approvedAt: null, approveNote: '' });
      await Backend.batch(noteOps(holderUids(DOC_CHECK_ROLES), `${d.type === 'report' ? 'Verify' : d.type === 'proposal' ? 'Approve' : 'Check'}: ${d.title}`, `${S.me.name} submitted it.`, { view: 'doc', id: d.id })).catch(() => {});
      toast('Submitted'); render();
      if (typeof esigSignOff === 'function') await esigSignOff(d.id, 'prepared');
    } catch (e) { toast(friendlyError(e), true); }
  },
  async 'doc-withdraw'() {
    const d = currentDoc(); if (!d) return;
    if (!(await confirmDialog({ title: 'Withdraw this submission?', body: 'It goes back to draft so you can edit it.', confirm: 'Withdraw' }))) return;
    try { await Backend.updateDoc('documents', d.id, { status: 'draft', ...docStamp() }); toast('Back to draft'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'doc-issue'() {
    const d = currentDoc(); if (!d) return;
    const err = validateDocBody(d); if (err) return toast(err, true);
    const b = S.doc.draft.body || {};
    const short = addDays(b.date, -7) < todayStr();
    const link = linkedItem(d);
    const notes = [];
    if (short) notes.push('<b>This is short notice.</b> Art. 7.1.2 and 7.3.2 ask for the notice to go out at least 7 days before the meeting.');
    if (link && link.status === 'cancelled') notes.push('The linked meeting has been cancelled.');
    const auto = typeof dsAutoNote === 'function' ? dsAutoNote(d, true) : '';
    const sig = typeof esigNote === 'function' ? esigNote(esigPrepOwner(d), 'prepared') : '';
    const ok = await confirmDialog({ title: 'Issue this notice?', body: `${notes.length ? notes.join('<br><br>') + '<br><br>' : ''}Issuing records today as the notice date and locks the letter. ${auto ? esc(auto) : 'Send the PDF to everyone invited.'}${sig ? ' ' + esc(sig) : ''}`, confirm: short ? 'Issue anyway' : 'Issue notice', danger: short });
    if (!ok) return;
    docFreezeSigner(d);
    const conn = typeof dsAutoConnect === 'function' ? dsAutoConnect(d) : null;   // still inside the click: Google's window may open
    if (conn) conn.catch(() => {});
    try {
      await writeDoc(d, { status: 'issued', issuedAt: now(), preparedBy: S.me.uid, preparedByName: S.me.name, preparedByRole: isAdmin() ? 'Advisor' : signerRole(d), preparedAt: now() });
      toast(conn ? 'Notice issued. Saving the PDF to Google Drive…' : 'Notice issued. Preview it to save the PDF, and send it to everyone invited and to the Advisor (Art. 13.3).'); render();
      if (typeof esigSignOff === 'function') await esigSignOff(d.id, 'prepared');   // before the PDF is made
      if (conn) dsAutoSave(d.id, conn);
    } catch (e) { toast(friendlyError(e), true); }
  },
  async 'doc-revise'() {
    const d = currentDoc(); if (!d) return;
    if (!(await confirmDialog({ title: 'Revise this notice?', body: 'It goes back to draft. If the meeting details change, issue it again so everyone gets the new version.', confirm: 'Revise' }))) return;
    try { await Backend.updateDoc('documents', d.id, { status: 'draft', issuedAt: null, ...docStamp() }); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'doc-check'() {
    const d = currentDoc(); if (!d) return;
    const verb = d.type === 'report' ? 'Verify' : d.type === 'proposal' ? 'Approve' : 'Mark as checked';
    const sig = d.type !== 'proposal' && typeof esigNote === 'function' ? esigNote(esigUid(), 'checked') : '';
    if (!(await confirmDialog({ title: verb + '?', body: (d.type === 'proposal' ? 'You approve the proposal and it goes to the Advisor to confirm (Part D).' : `Your name goes in the “${d.type === 'report' ? 'Verified by President' : 'Checked by'}” box and the document moves on to the Advisor.`) + (sig ? ' ' + esc(sig) : ''), confirm: verb }))) return;
    const did = `${verb === 'Approve' ? 'Approved' : verb === 'Verify' ? 'Verified' : 'Checked'} by ${S.me.name} (${S.me.role}).`;
    const who = typeof docMailWho === 'function' ? docMailWho({ ...d, checkedBy: S.me.uid }) : [];   // the people concerned (e2-mail.js)
    try { await Backend.batch([{ op: 'update', col: 'documents', id: d.id, data: { status: 'checked', checkedBy: S.me.uid, checkedByName: S.me.name, checkedByRole: S.me.role, checkedAt: now(), ...docStamp() } }, ...noteOps('admins', `${d.type === 'proposal' ? 'Confirm' : d.type === 'report' ? 'Review' : 'Approve'}: ${d.title}`, did, { view: 'doc', id: d.id }),
      ...noteOps(who, `${verb === 'Approve' ? 'Approved by the ' + S.me.role : verb === 'Verify' ? 'Verified' : 'Checked'}: ${d.title}`, `${did} It now goes to the Advisor.`, { view: 'doc', id: d.id })]); toast('Sent to the Advisor'); }
    catch (e) { return toast(friendlyError(e), true); }
    if (typeof mailNotify === 'function') mailNotify('doc', d.id, who);
    if (typeof esigSignOff === 'function') await esigSignOff(d.id, 'checked');
  },
  'doc-return': () => openDocDecision('return'),
  'doc-approve': () => openDocDecision('approve'),
  async 'doc-delete'() {
    const d = currentDoc(); if (!d) return;
    if (!(await confirmDialog({ title: 'Delete this document?', body: `<b>${esc(d.title)}</b> will be permanently deleted.`, confirm: 'Delete', danger: true }))) return;
    try { await Backend.deleteDoc('documents', d.id); if (isAdmin()) Backend.deleteDoc('docSigs', d.id).catch(() => {}); /* its signature copies (q3-esign.js) */ S.doc = null; S.view = 'documents'; toast('Document deleted'); render(); } catch (e) { toast(friendlyError(e), true); }
  },
  'row-add': (dd) => {
    const cur = arr(getPath(S.doc.draft, dd.path)).slice();
    cur.push(ROW_TEMPLATES[dd.tpl] ? ROW_TEMPLATES[dd.tpl]() : '');
    setPath(S.doc.draft, dd.path, cur); markDirty(dd.path); render();
    const last = document.querySelector(`[data-bind^="${dd.path}.${cur.length - 1}"]`); if (last) last.focus();
  },
  'row-del': (dd) => { const cur = arr(getPath(S.doc.draft, dd.path)).slice(); cur.splice(Number(dd.i), 1); setPath(S.doc.draft, dd.path, cur); markDirty(dd.path); render(); },
  'row-move': (dd) => {
    const cur = arr(getPath(S.doc.draft, dd.path)).slice(); const i = Number(dd.i), j = i + Number(dd.dir);
    if (j < 0 || j >= cur.length) return; [cur[i], cur[j]] = [cur[j], cur[i]];
    setPath(S.doc.draft, dd.path, cur); markDirty(dd.path); render();
  },
  'doc-rate': (dd) => { setPath(S.doc.draft, dd.path, Number(dd.n)); markDirty(dd.path); render(); },
  async 'doc-fin-done'(dd, el) {
    const d = currentDoc(); if (!d) return;
    const f = S.doc.draft.finance || (S.doc.draft.finance = {});
    if (dd.done === '1') Object.assign(f, { done: true, doneBy: S.me.uid, doneByName: S.me.name, doneAt: now() });
    else Object.assign(f, { done: false, doneBy: null, doneByName: null, doneAt: null });
    markDirty('finance');
    await withBusy(el, async () => { try { await writeDoc(d); toast(dd.done === '1' ? 'Part C marked complete' : 'Part C reopened'); render(); } catch (e) { toast(friendlyError(e), true); } });
  },
  'doc-copy-budget': (dd) => {
    const p = docById(dd.from); if (!p) return;
    const pf = p.finance || {};
    S.doc.draft.finance = { ...(S.doc.draft.finance || {}), expenses: clone(arr(pf.expenses)), income: clone(arr(pf.income)) };
    markDirty('finance'); render(); toast('Copied the budget lines. Update them to the actual amounts.');
  },
  async 'doc-preset-agenda'() {
    const b = S.doc.draft.body; const t = meetingTypeOf(b.meetingType);
    if (arr(b.agenda).some(a => str(a).trim()) && !(await confirmDialog({ title: 'Replace the agenda?', body: `The current agenda is replaced with the ${esc(t.label.toLowerCase())} agenda.`, confirm: 'Replace' }))) return;
    b.agenda = t.agenda.slice(); markDirty('body'); render();
  },
  async 'doc-load-roster'() {
    const b = S.doc.draft.body;
    if (arr(b.attendance).length && !(await confirmDialog({ title: 'Reload the committee list?', body: 'Everyone is reset to Present using the current committee.', confirm: 'Reload' }))) return;
    b.attendance = rosterAttendance(); markDirty('body'); render();
  },
  'doc-matters-arising': () => {
    const b = S.doc.draft.body;
    const prev = S.data.documents.filter(x => x.type === 'minutes' && x.id !== S.doc.id && docDate(x) && docDate(x) < str(b.date || '9999'))
      .sort((a, c) => docDate(c).localeCompare(docDate(a)))[0];
    if (!prev) return toast('No earlier minutes found to carry action items from.', true);
    const items = arr((prev.body || {}).rows).filter(r => r && str(r.actionBy).trim())
      .map(r => `- ${str(r.agenda)}: ${(str(r.details).split('\n').map(l => l.trim()).filter(Boolean)[0] || '').replace(/^[-–—•*·]+\s*/, '').slice(0, 160)} (Action by: ${str(r.actionBy)}). Status: `);
    if (!items.length) return toast(`The minutes of ${fmtDate(docDate(prev))} have no action items.`, true);
    const rows = arr(b.rows);
    let row = rows.find(r => /matter/i.test(str(r && r.agenda)));
    if (!row) { row = { agenda: 'Matters arising from previous meeting minutes', details: '', actionBy: '' }; rows.splice(Math.min(2, rows.length), 0, row); b.rows = rows; }
    row.details = [str(row.details).trim(), `From the meeting on ${fmtDate(docDate(prev), { long: true })}:`, ...items].filter(Boolean).join('\n');
    markDirty('body'); render(); toast(`Added ${items.length} action item${items.length > 1 ? 's' : ''}. Fill in the status of each.`);
  },
  async 'doc-rows-from-notice'() {
    const b = S.doc.draft.body;
    const n = S.doc.draft.linkId ? docsFor(S.doc.draft.linkId, 'notice')[0] : (b.fromId ? docById(b.fromId) : null);
    if (!n) return toast('There’s no notice for this meeting yet.', true);
    if (arr(b.rows).some(r => str(r && r.details).trim()) && !(await confirmDialog({ title: 'Replace the agenda rows?', body: 'Rows are replaced with the agenda from the notice. Details you’ve typed will be lost.', confirm: 'Replace', danger: true }))) return;
    b.rows = arr((n.body || {}).agenda).filter(a => str(a).trim()).map(a => ({ agenda: str(a), details: '', actionBy: '' }));
    markDirty('body'); render();
  },
});

// Wrap navigation so unsaved document edits aren't lost.
const _nav = ACTS.nav, _signout = ACTS.signout;
ACTS.nav = async (dd, el, e) => { if (!(await leaveDocOk())) return; if (dd.view !== 'doc') S.doc = null; if (dd.view !== 'eval') S.ev = null; if (dd.view !== 'evalitems') S.evItems = null; S.actEdit = null; _nav(dd, el, e); };
ACTS.signout = async (dd, el, e) => { if (!(await leaveDocOk())) return; S.doc = null; _signout(dd, el, e); };

Object.assign(CHANGES, {
  'doc-mine': (el) => { S.docFilter.mine = el.checked; render(); },
  'doc-rerender': () => render(),
  'doc-signer'(el) {
    if (!S.doc) return;
    const b = S.doc.draft.body || (S.doc.draft.body = {}), v = el.value, d = docById(S.doc.id);
    if (!v) delete b.signer;
    else if (v === 'other') b.signer = { uid: '', name: b.signer && !b.signer.uid ? str(b.signer.name) : '', role: str(b.signer && b.signer.role) || 'Secretary' };
    else { const m = S.data.members.find(x => x.id === v); if (m) b.signer = { uid: m.id, name: str(m.name), role: docRoleFor(m, d) }; }
    markDirty('body'); render();
    if (v === 'other') { const n = document.getElementById(fid('body.signer.name')); if (n) n.focus(); }
  },
  async 'doc-mtype'(el) {
    const b = S.doc.draft.body; const d = docById(S.doc.id); const t = meetingTypeOf(el.value);
    if (d && d.type === 'notice') {
      const isPreset = !arr(b.agenda).some(a => str(a).trim()) || Object.values(MEETING_TYPES).some(m => JSON.stringify(m.agenda) === JSON.stringify(arr(b.agenda)));
      if (isPreset) b.agenda = t.agenda.slice();
      if (!str(b.recipient).trim() || Object.values(MEETING_TYPES).some(m => m.recipient === b.recipient)) b.recipient = t.recipient;
    }
    if (d && d.type === 'minutes' && t.committee && !arr(b.attendance).length) b.attendance = rosterAttendance();
    render();
  },
  'doc-liaison': (el) => {
    const m = S.data.members.find(x => x.id === el.value); if (!m) return;
    const li = S.doc.draft.body.liaison || {};
    S.doc.draft.body.liaison = { ...li, name: m.name, studentId: str(m.studentId), email: str(m.email), position: m.role };
    markDirty('body'); render();
  },
  'newdoc-type': (el) => openNewDocModal(el.value),
  'warn7': (el) => {
    const box = el.closest('form').querySelector('[data-warn7]'); if (!box) return;
    const ok = !el.value || el.value >= addDays(todayStr(), 7);
    box.hidden = ok;
  },
});

Object.assign(FORMS, {
  async 'new-doc'(form, fd, btn) {
    const type = val(fd, 'type'), link = val(fd, 'link');
    if (!DOC_TYPES[type]) return;
    await withBusy(btn, async () => { try { await createDocument(type, link || null); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'doc-decision'(form, fd, btn) {
    const d = currentDoc(); if (!d) return;
    const note = val(fd, 'note');
    const approve = form.dataset.kind === 'approve';
    if (!approve && !note) return formErr(form, 'Say what needs to change so it can be fixed.');
    const conn = approve && typeof dsAutoConnect === 'function' ? dsAutoConnect(d) : null;   // inside the click: Google's window may open
    if (conn) conn.catch(() => {});
    await withBusy(btn, async () => {
      try {
        const t = now();
        const upd = approve
          ? { status: 'approved', approvedBy: S.me.uid, approvedByName: S.me.name, approvedAt: t, approveNote: note, ...docStamp() }
          : { status: 'returned', returnNote: note, returnedBy: S.me.uid, returnedByName: S.me.name, returnedByRole: isAdmin() ? 'Advisor' : S.me.role, returnedAt: t, ...docStamp() };
        const tell = typeof docMailWho === 'function' ? docMailWho(d) : [d.preparedBy || d.createdBy];   // the people concerned (e2-mail.js)
        await Backend.batch([{ op: 'update', col: 'documents', id: d.id, data: upd }, ...noteOps(tell, `${approve ? (d.type === 'proposal' ? 'Confirmed' : d.type === 'report' ? 'Reviewed' : 'Approved') : 'Returned'}: ${d.title}`, approve ? (note || 'By the Advisor.') : `${S.me.name}: ${note}`, { view: 'doc', id: d.id })]);
        if (typeof mailNotify === 'function') mailNotify('doc', d.id, tell);
        if (approve && typeof esigSignOff === 'function') await esigSignOff(d.id, 'approved');   // before the PDF is made
        closeModal(); toast(approve ? (conn ? 'Done. Saving the approved copy to Google Drive…' : 'Done. The names and date now print in the sign-off boxes.') : 'Returned for changes');
        if (conn) dsAutoSave(d.id, conn);
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});

/* ---------------- two-way binding for document fields ---------------- */
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-bind]');
  if (!el || !S.doc || S.view !== 'doc') return;
  let v = el.value;
  if (el.dataset.num) v = v === '' ? '' : Number(v);
  setPath(S.doc.draft, el.dataset.bind, v);
  markDirty(el.dataset.bind);
  refreshComputed();
});
window.addEventListener('beforeunload', (e) => {
  if ((S.view === 'doc' && S.doc && S.doc.dirty) || (S.view === 'activity' && S.actEdit && S.actEdit.dirty) || (S.view === 'eval' && S.ev && S.ev.dirty) || (S.view === 'evalitems' && S.evItems && S.evItems.dirty)) { e.preventDefault(); e.returnValue = ''; }
});

