/* =====================================================================
   DOCUMENTS FOR UNFINISHED WORK (module "docstatus")
   A document is ready only when it's finished AND kept somewhere: an approved proposal / report (or
   approved minutes, an issued notice) with a copy on Drive or a link (documents/{id}.files, q-docshare.js),
   or, for a past record, its link. For every unfinished activity the Documents page shows the proposal and
   the report with what's missing, and the Secretary gets a to-do for each document that isn't ready yet:
   start it, finish it, save it to Drive / paste its link, or (past records) add its link.
   ===================================================================== */
const DST_TYPES = [['proposal', 'Proposal'], ['report', 'Report']];
const dstIsPrep = () => !!S.me && !isCrew() && (isAdmin() || DOC_PREP_ROLES.includes(myRole()));
const dstArchived = (x) => typeof carryArchived === 'function' && carryArchived(x);
// Unfinished: approved and on its way, or held and not closed. A past record marked "held" too (its files are links).
function dstActs() {
  if (!S.me || isCrew()) return [];
  return arr(S.data.activities).filter(a => !dstArchived(a) && (a.legacy ? a.stage === 'held' : ['approved', 'director', 'planning', 'held'].includes(a.stage)))
    .sort((a, b) => (actDate(a) || '9999').localeCompare(actDate(b) || '9999'));
}
const dstHttps = (u) => /^https:\/\/[^\s"'<>]+$/i.test(str(u));
// One document of one activity: what state it's in and what to do next.
function dstCell(a, type) {
  if (a.legacy) {
    const u = str((a.links || {})[type]);
    return dstHttps(u) ? { st: 'ready', label: 'Link', url: u } : { st: 'missing', label: 'No link yet', legacy: true };
  }
  if (type === 'report' && a.stage !== 'held') return { st: 'later', label: 'After the event' };
  const d = docsFor(a.id, type)[0] || null;
  if (!d) return { st: 'missing', label: type === 'proposal' && ['approved', 'director'].includes(a.stage) ? 'Not started (can start now)' : 'Not started' };
  const files = typeof dsFiles === 'function' ? dsFiles(d) : [];
  if (d.status === 'approved') {
    const last = files.slice(-1)[0];
    return last ? { st: 'ready', label: `${last.kind === 'link' ? 'Link' : 'On Drive'} · v${num(last.v)}`, url: last.url, d } : { st: 'save', label: 'Approved · no file or link yet', d };
  }
  if (d.status === 'draft' || d.status === 'returned') return { st: 'progress', label: docStatusLabel(d), d };
  return { st: 'waiting', label: docStatusLabel(d), d };
}
const DST_CHIP = { ready: 'chip-approved', save: 'chip-pending', missing: 'chip-rejected', progress: 'chip-draft', waiting: 'chip-accent', later: '' };
function dstBtn(a, type, c) {
  const prep = dstIsPrep() && !S.viewAs;
  if (c.st === 'ready') return `<a class="btn btn-ghost btn-sm" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${ic('external', 13)} Open</a>`;
  if (c.legacy) return prep ? `<button class="btn btn-subtle btn-sm" data-act="dst-links" data-id="${esc(a.id)}">${ic('link', 13)} Add link</button>` : '';
  if (c.st === 'missing') return (prep && canCreateDoc(type, a.id) ? `<button class="btn btn-primary btn-sm" data-act="create-doc" data-type="${type}" data-link="${esc(a.id)}">${ic('plus', 13)} Start</button>` : '')
    + (typeof dlUnlinked === 'function' && dlUnlinked(type).some(dlCan) ? `<button class="btn btn-ghost btn-sm" data-act="dl-pick" data-type="${type}" data-to="${esc(a.id)}">${ic('link', 13)} Link one</button>` : '');
  if (c.d) return `<button class="btn ${c.st === 'save' && prep ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="open-doc" data-id="${esc(c.d.id)}">${c.st === 'save' && prep ? ic('upload', 13) + ' Save or link' : 'Open'}</button>`;
  return '';
}
function dstCard() {
  const acts = dstActs();
  if (!acts.length || !S.me || isCrew()) return '';
  const cells = acts.flatMap(a => DST_TYPES.map(([t]) => dstCell(a, t))).filter(c => c.st !== 'later');
  const ready = cells.filter(c => c.st === 'ready').length;
  const rows = acts.map(a => {
    const when = actDate(a);
    return `<div class="li dst-row" data-dst="${esc(a.id)}"><div class="li-main"><div class="li-title" style="white-space:normal"><button class="link-btn dst-title" data-act="open-activity" data-id="${esc(a.id)}">${esc(a.title)}</button></div>
        <div class="li-sub">${esc(a.legacy ? 'Past record' : (ACT_STAGES[a.stage] || { label: a.stage }).label)}${when ? ' · ' + esc(fmtDate(when)) : ''}</div></div>
      <div class="dst-cells">${DST_TYPES.map(([t, l]) => { const c = dstCell(a, t); return `<div class="dst-cell" data-dst-cell="${t}"><span class="small muted dst-k">${l}</span><span class="chip plain ${DST_CHIP[c.st]}">${esc(c.label)}</span>${dstBtn(a, t, c)}</div>`; }).join('')}</div></div>`;
  }).join('');
  return `<div class="card dst-card" style="margin-top:16px"><div class="card-head"><div><h3>Documents for unfinished activities</h3><div class="sub">${ready} of ${cells.length} ready · ready = approved and saved on Drive or linked</div></div></div>
    <div class="list">${rows}</div></div>`;
}
const _dstRenderDocuments = renderDocuments;
renderDocuments = function () {
  const h = _dstRenderDocuments.apply(this, arguments);
  if (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE) return h;
  const card = dstCard();
  return card ? h.replace('<div style="margin-top:16px">', card + '<div style="margin-top:16px">') : h;
};

/* ---------------- the Secretary's to-dos ---------------- */
// Finished documents with no copy on Drive and no link: for unfinished activities, and this term's meetings.
function dstUnsaved() {
  if (!S.me || isCrew() || isAdmin()) return [];
  const prep = DOC_PREP_ROLES.includes(myRole());
  const start = typeof termNow === 'function' ? termNow().start : '';
  const actIds = new Set(dstActs().filter(a => !a.legacy).map(a => a.id));
  return arr(S.data.documents).filter(d => typeof dsFinal === 'function' && dsFinal(d) && !dsFiles(d).length && (prep || isDocWriter(d)) && (() => {
    if (d.type === 'proposal' || d.type === 'report') return actIds.has(d.linkId);
    const m = d.linkId ? meetingById(d.linkId) : null;
    return !!m && !m.legacy && m.status !== 'cancelled' && (!start || m.date >= start);
  })());
}
// In docTodos, so they show in the Documents page's to-do card as well as on the dashboard.
function dstTodos() {
  if (!S.me || isCrew() || isAdmin()) return [];
  const out = dstUnsaved().map(d => ({ icon: 'upload', title: `Save to Drive or add the link: ${d.title}`, sub: `${d.type === 'notice' ? 'Issued' : 'Approved'}, but no file or link is kept yet`, act: `data-act="open-doc" data-id="${esc(d.id)}"`, cta: 'Save' }));
  // A proposal can be started as soon as the Advisor approves the activity (the usual to-do starts at planning).
  if (DOC_PREP_ROLES.includes(myRole())) dstActs().filter(a => !a.legacy && ['approved', 'director', 'held'].includes(a.stage) && !docsFor(a.id, 'proposal').length).forEach(a => {
    out.push({ icon: 'send', title: `Activity proposal: ${a.title}`, sub: a.stage === 'held' ? 'Held without a proposal in the Hub: add it for the record' : 'Approved by the Advisor: you can start it now; Part B fills in from the committee', act: `data-act="create-doc" data-type="proposal" data-link="${esc(a.id)}"`, cta: 'Start' });
  });
  if (DOC_PREP_ROLES.includes(myRole())) dstActs().filter(a => a.legacy).forEach(a => {
    const miss = DST_TYPES.filter(([t]) => dstCell(a, t).st !== 'ready').map(([, l]) => l.toLowerCase());
    if (miss.length) out.push({ icon: 'link', title: `Add the ${miss.join(' and ')} link${miss.length > 1 ? 's' : ''}: ${a.title}`, sub: 'Past record still open: keep its documents with it', act: `data-act="dst-links" data-id="${esc(a.id)}"`, cta: 'Add link' });
  });
  return out;
}
// A past record's documents are links, not Hub documents: no "write the report" to-do for it.
const _dstDocTodos = docTodos;
docTodos = function () {
  const legacy = new Set(arr(S.data.activities).filter(a => a.legacy).map(a => a.id));
  const out = _dstDocTodos.apply(this, arguments).filter(t => { const x = /data-act="create-doc"[^>]*data-link="([^"]+)"/.exec(str(t.act)); return !(x && legacy.has(x[1])); });
  const seen = new Set(out.map(t => t.title + '|' + t.act));
  return [...out, ...dstTodos().filter(t => !seen.has(t.title + '|' + t.act))];
};
// Documents badge and "Needs my action": finished but not saved counts too.
const _dstDocNeedsMe = docNeedsMe;
docNeedsMe = function (d) { return _dstDocNeedsMe.apply(this, arguments) || dstUnsaved().some(x => x.id === d.id); };

/* ---------------- a past record's links (Secretary or Advisor) ---------------- */
Object.assign(ACTS, {
  'dst-links'(x) {
    const a = actById(x.id); if (!a || !a.legacy) return;
    if (!dstIsPrep() || S.viewAs) return toast('The Secretary or an Advisor adds the links.', true);
    const l = a.links || {};
    openModal(`${modalHead('Links: ' + esc(a.title))}
      <form data-form="dst-links" data-id="${esc(a.id)}" novalidate><div class="modal-body stack" style="gap:12px">
        <p class="small muted">Past record: its documents are kept outside the Hub. Paste the links (Google Drive, a PDF…). Make sure the committee can open them.</p>
        ${REC_ACT_LINKS.map(([k, label]) => `<div class="field"><label for="dl-${k}">${esc(label)} link</label><input class="input" id="dl-${k}" name="link_${k}" type="url" maxlength="500" value="${esc(str(l[k]))}" placeholder="https://drive.google.com/…"></div>`).join('')}
        <div class="form-error" data-err hidden></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save links</button></div></form>`);
  },
});
Object.assign(FORMS, {
  async 'dst-links'(form, fd) {
    const a = actById(form.dataset.id);
    if (!a || !a.legacy) return formErr(form, 'This past record no longer exists.');
    if (!dstIsPrep() || S.viewAs) return formErr(form, 'The Secretary or an Advisor adds the links.');
    const links = recLinksFrom(form, fd, REC_ACT_LINKS); if (!links) return;
    try { await Backend.updateDoc('activities', a.id, { links, ...actStampData() }); closeModal(); toast('Links saved'); }
    catch (e) { formErr(form, friendlyError(e)); }
  },
});
