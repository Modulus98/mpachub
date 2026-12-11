/* =====================================================================
   LINKING DOCUMENTS TO THEIR ACTIVITY OR MEETING (since 5.4)
   A document shows on its activity (or meeting) only when it is linked to it (documents.linkId). Until 5.4 the New document
   dialog listed only activities being planned or after, so a proposal for an activity that was "Approved · needs a director"
   had to be created "Not linked", and the committee never saw it on the activity. Now:
   - New document lists every approved activity (and past records).
   - A document's page says what it is for, with Link (or Change) for the Secretary while it can be edited, and for Advisors.
   - An activity with no proposal (or report) yet offers "Link one" when there are documents of that type not linked anywhere.
   - The Documents page lists the documents that aren't linked, with Link.
   Rules: unchanged (the Secretary may change linkId while a document is a draft or returned; Advisors any time).
   ===================================================================== */
const DL_ACT_STAGES = ['approved', 'director', 'planning', 'held', 'closed'];
const dlTargetsAll = (type) => (DOC_TYPES[type].link === 'meeting'
  ? S.data.meetings.filter(m => m.status !== 'cancelled').slice().sort((a, b) => byDateTime(b, a))
  : S.data.activities.filter(a => a.legacy || DL_ACT_STAGES.includes(a.stage)).slice().sort((a, b) => actDate(b).localeCompare(actDate(a))));
// Activities or meetings this document could be linked to: none of the same type there yet (other than this one).
const dlTargets = (d) => dlTargetsAll(d.type).filter(x => x.id === d.linkId || !docsFor(x.id, d.type).some(o => o.id !== d.id));
const dlCan = (d) => !!d && !!S.me && !S.viewAs && (isAdmin() || (myRole() === 'Secretary' && ['draft', 'returned'].includes(d.status)));
const dlUnlinked = (type) => S.data.documents.filter(d => !d.linkId && (!type || d.type === type));
const dlKind = (d) => DOC_TYPES[d.type].link;   // 'activity' | 'meeting'
const dlA = (w) => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w;
// The likeliest match: the same date as the document, or a title that appears in it.
function dlGuess(d, list) {
  const b = d.body || {}, date = str(b.date), name = nameKey(str(b.activityName || d.title));
  return list.find(x => date && (x.date === date || x.proposedDate === date))
    || list.find(x => { const t = nameKey(x.title); return t.length > 2 && name && (name.includes(t) || t.includes(name)); }) || null;
}
const dlLabel = (x) => `${fmtDate(x.date || x.proposedDate || todayStr())} · ${x.title}${x.legacy ? ' (past record)' : ''}${x.stage && !x.legacy && ACT_STAGES[x.stage] ? ' · ' + ACT_STAGES[x.stage].label : ''}`;

function dlModal(docId) {
  const d = S.data.documents.find(x => x.id === docId); if (!d || !dlCan(d)) return;
  const k = dlKind(d), list = dlTargets(d), guess = d.linkId ? null : dlGuess(d, list);
  const sel = d.linkId || (guess ? guess.id : '');
  openModal(`${modalHead(`Link to ${dlA(k)}`)}
    <form data-form="doc-link" data-id="${esc(d.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="margin:0;color:var(--ink-2)"><b>${esc(docTitleFrom(d.type, d.body || {}))}</b> shows on the ${k} it is linked to, for everyone on the committee.</p>
      <div class="field full"><label for="dl-to">For which ${k}</label><select class="input" id="dl-to" name="to">
        <option value="">Not linked</option>${list.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(dlLabel(x))}</option>`).join('')}</select>
        <span class="help">${guess ? `Suggested: the same ${str((d.body || {}).date) && (guess.date === d.body.date || guess.proposedDate === d.body.date) ? 'date' : 'name'}. ` : ''}Only ${k === 'meeting' ? 'meetings' : 'approved activities'} without ${dlA(DOC_TYPES[d.type].label.toLowerCase())} yet are listed.</span></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
}
async function dlSave(d, to) {
  if (S.doc && S.doc.id === d.id && S.doc.dirty) throw new Error('Save your changes to the document first, then link it.');
  await Backend.updateDoc('documents', d.id, { linkId: to || null, ...docStamp() });
  if (S.doc && S.doc.id === d.id && S.doc.draft) S.doc.draft.linkId = to || null;
}
Object.assign(FORMS, {
  async 'doc-link'(form, fd, btn) {
    const d = S.data.documents.find(x => x.id === form.dataset.id);
    if (!d || !dlCan(d)) return formErr(form, 'Only the Secretary (while it’s a draft or returned) or an Advisor can change this.');
    const to = val(fd, 'to');
    if (to && !dlTargets(d).some(x => x.id === to)) return formErr(form, `That ${dlKind(d)} already has ${dlA(DOC_TYPES[d.type].label.toLowerCase())}.`);
    await withBusy(btn, async () => {
      try { await dlSave(d, to); closeModal(); const x = dlTargetsAll(d.type).find(y => y.id === to); toast(x ? `Linked to ${x.title}` : 'Not linked any more'); }
      catch (e) { formErr(form, e && e.message && !e.code ? e.message : friendlyError(e)); }
    });
  },
  async 'dl-pick'(form, fd, btn) {   // from an activity or meeting: link one of the unlinked documents to it
    const d = S.data.documents.find(x => x.id === val(fd, 'doc')), to = form.dataset.to;
    if (!d) return formErr(form, 'Choose a document.');
    if (!dlCan(d)) return formErr(form, 'Only the Secretary (while it’s a draft or returned) or an Advisor can link this one.');
    await withBusy(btn, async () => {
      try { await dlSave(d, to); closeModal(); toast('Linked: it shows on the ' + dlKind(d) + ' now'); }
      catch (e) { formErr(form, e && e.message && !e.code ? e.message : friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'doc-link': (d) => dlModal(d.id),
  'dl-pick': (d) => {
    const type = d.type, x = dlTargetsAll(type).find(y => y.id === d.to); if (!x) return;
    const list = dlUnlinked(type).filter(dlCan);
    if (!list.length) return toast(`There’s no ${DOC_TYPES[type].label.toLowerCase()} without a link that you can link.`, true);
    const guess = list.find(o => { const b = o.body || {}; return str(b.date) && (str(b.date) === x.date || str(b.date) === x.proposedDate); }) || list[0];
    openModal(`${modalHead(`Link ${dlA(DOC_TYPES[type].label.toLowerCase())} to ${esc(x.title)}`)}
      <form data-form="dl-pick" data-to="${esc(x.id)}" novalidate><div class="modal-body"><div class="form-grid">
        <div class="field full"><label for="dl-doc">Which ${esc(DOC_TYPES[type].label.toLowerCase())}</label><select class="input" id="dl-doc" name="doc">${list.map(o => `<option value="${esc(o.id)}" ${o.id === guess.id ? 'selected' : ''}>${esc(docTitleFrom(o.type, o.body || {}))} · ${esc(docStatusLabel(o))}</option>`).join('')}</select>
          <span class="help">${list.length === 1 ? 'The only one' : list.length + ' documents'} not linked to anything yet.</span></div>
        <div class="form-error full" data-err hidden></div>
      </div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Link</button></div></form>`);
  },
});
// The Documents page: documents that aren't linked, for those who can link them.
function dlUnlinkedCard() {
  if (!S.me || isCrew() || isFormer() || isClubMember()) return '';
  const list = dlUnlinked().filter(d => DOC_TYPES[d.type] && dlTargetsAll(d.type).length).sort((a, b) => num(b.updatedAt) - num(a.updatedAt));
  if (!list.length) return '';
  const can = list.some(dlCan);
  return `<div class="card" style="margin-bottom:16px" data-dl-unlinked><div class="card-head"><div><h3>${clmPlural(list.length, 'document isn’t', 'documents aren’t')} linked</h3>
      <div class="sub">${can ? 'Link each one to its activity or meeting, so the committee sees it there.' : 'They don’t show on any activity or meeting until the Secretary links them.'}</div></div></div>
    <div class="list">${list.slice(0, 8).map(d => `<div class="li" data-dl-doc="${esc(d.id)}"><div class="li-main"><div class="li-title" style="white-space:normal"><button class="link-btn" data-act="open-doc" data-id="${esc(d.id)}">${esc(DOC_TYPES[d.type].label)}: ${esc(docTitleFrom(d.type, d.body || {}))}</button></div>
        <div class="li-sub">${esc(docStatusLabel(d))} · not linked to ${dlA(dlKind(d))}</div></div>
      <div class="li-side">${dlCan(d) ? `<button class="btn btn-primary btn-sm" data-act="doc-link" data-id="${esc(d.id)}">${ic('link', 13)} Link</button>` : ''}</div></div>`).join('')}</div></div>`;
}
const _dlRenderDocuments = renderDocuments;
renderDocuments = function () {
  const html = _dlRenderDocuments.apply(this, arguments), card = dlUnlinkedCard();
  if (!card) return html;
  const j = html.indexOf('<div class="card', html.indexOf('page-head'));   // before the first card under the heading
  return j > 0 ? html.slice(0, j) + card + html.slice(j) : html + card;
};
