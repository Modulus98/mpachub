/* =====================================================================
   FINISHED DOCUMENTS (module "docs"): Google Drive copies and a ready email
   Once a notice is issued, or minutes / a proposal / a report is approved, the Secretary (or the
   meeting's writer) and the Advisors can:
   - save the Hub's PDF to the club's documents folder on Drive (a folder per term, then per type),
   - add the signed or stamped copy (upload a PDF or photo) or paste a link to it,
   each as the next version, listed on the document (documents/{id}.files, newest last); and
   - send it to Student Affairs from the club email, or open it in Gmail or the email app (q2-docsend.js).
   settings/docShare: { folderId, folderName, folderUrl, subs: { key: { id, name } }, saEmail, saName, toMore, repEmail,
   ccMore, clubEmail, share, sig, stamps } (toMore / ccMore: more addresses for To and Cc, comma-separated, up to 20 each).
   The PDF is drawn in the browser (html2canvas + jsPDF from cdnjs, loaded when first used).
   ===================================================================== */
const DS_H2C_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
const DS_PDF_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const DS_TYPE_FOLDER = { notice: 'Notices', minutes: 'Minutes', proposal: 'Proposals', report: 'Reports' };
const DS_KIND = { hub: 'Hub PDF', signed: 'Signed copy', link: 'Link' };
const DS_MAX_FILE = 25 * 1024 * 1024;
const DS_MAX_VERSIONS = 30;
const DS_SIGNED_EXT = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const DS = { busy: {}, input: null, inputFor: '', libs: null };
HOOKS.data.docShare = null;
HOOKS.watch.push(({ wd, me }) => { if (me.type !== 'crew') wd('docShare', 'settings', 'docShare', { quiet: true }); });

const dsFinal = (d) => !!d && ((d.type === 'notice' && d.status === 'issued') || (d.type !== 'notice' && d.status === 'approved'));
// The Secretary, the meeting's writer, the President, the Vice President (since 7.2) and the Advisors save copies and add the signed copy.
const dsCanManage = (d) => !!S.me && !isCrew() && (isAdmin() || ['Secretary', 'President', 'Vice President'].includes(myRole()) || isDocWriter(d));
const dsCanFolder = () => !!S.me && (isAdmin() || myRole() === 'Secretary');
const dsRoot = () => { const f = S.data.docShare; return f && str(f.folderId) ? f : null; };
const dsUrlOk = (u) => /^https:\/\/[^\s"'<>]+$/i.test(str(u));
function dsFiles(d) {
  return arr(d && d.files).filter(f => f && dsUrlOk(f.url) && DS_KIND[f.kind]).slice(-DS_MAX_VERSIONS);
}
const dsLatest = (d) => dsFiles(d).slice(-1)[0] || null;
const dsNextV = (d) => dsFiles(d).reduce((m, f) => Math.max(m, num(f.v)), 0) + 1;
// The term a document belongs to: the term that had started by its date (or when it was made).
function dsTermOf(d) {
  const s = S.data.settings || {}, m = s.termStarts && typeof s.termStarts === 'object' ? s.termStarts : {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(docDate(d)) ? docDate(d) : toDateStr(new Date(num(d.createdAt) || now()));
  const hit = Object.entries(m).filter(([, v]) => /^\d{4}-\d{2}-\d{2}$/.test(str(v)) && v <= date).sort((a, b) => b[1].localeCompare(a[1]))[0];
  return (hit ? hit[0] : str(s.termLabel)) || String(new Date().getFullYear());
}
function dsFileName(d, v, tail, ext) {
  const when = /^\d{4}-\d{2}-\d{2}$/.test(docDate(d)) ? docDate(d) : todayStr();
  const name = str(d.title || docTitleFrom(d.type, d.body || {})).replace(/^[^:]+:\s*/, '');
  return `${when} ${DOC_TYPES[d.type].short} - ${driveClean(name).slice(0, 120)} v${v}${tail ? ' ' + tail : ''}.${ext}`;
}

/* ---------------- the PDF, drawn from the print layout ---------------- */
function dsLibs() {
  if (typeof html2canvas === 'function' && window.jspdf && window.jspdf.jsPDF) return Promise.resolve();
  if (!DS.libs) {
    DS.libs = (typeof html2canvas === 'function' ? Promise.resolve() : loadScript(DS_H2C_SRC))
      .then(() => (window.jspdf && window.jspdf.jsPDF ? null : loadScript(DS_PDF_SRC)))
      .catch((e) => { DS.libs = null; throw new Error('Couldn’t load the PDF maker. Check your connection and try again.'); });
  }
  return DS.libs;
}
async function dsPdfBlob(d) {
  await dsLibs();
  if (typeof esigEnsure === 'function') await esigEnsure(d.id);   // signature copies (q3-esign.js)
  return dsHtmlPdf(docPrintHTML(docViewForPrint(d)), d.title);
}
// Any printout (printShell HTML) as a PDF: one A4 page per sheet (claims use it too, c2-claims.js).
async function dsHtmlPdf(html, title = '') {
  await dsLibs();
  const fr = document.createElement('iframe');
  fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
  fr.style.cssText = 'position:fixed;left:-12000px;top:0;width:1000px;height:1400px;border:0;opacity:0;pointer-events:none';
  document.body.appendChild(fr);
  try {
    await new Promise((res) => { fr.onload = () => res(); fr.srcdoc = html; });
    const doc = fr.contentDocument;
    try { if (doc.fonts && doc.fonts.ready) await doc.fonts.ready; } catch (_) { /* fonts load or not: carry on */ }
    // the page fits itself once its font is there (printShell, since 6.6): wait for that, at most 5 s
    try { if (fr.contentWindow && fr.contentWindow.__fit) await Promise.race([fr.contentWindow.__fit, new Promise((r) => setTimeout(r, 5000))]); } catch (_) {}
    const sheets = [...doc.querySelectorAll('.sheet')];
    if (!sheets.length) throw new Error('Nothing to put in the PDF.');
    const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    let pages = 0;
    for (const sh of sheets) {
      const r = sh.getBoundingClientRect();
      const mmPerPx = 210 / r.width;
      const canvas = await html2canvas(sh, { scale: 2, backgroundColor: '#ffffff', logging: false, useCORS: true });
      const k = canvas.height / r.height;                       // canvas pixels per CSS pixel
      const heightMm = r.height * mmPerPx;
      const cuts = dsCuts(sh, r, mmPerPx, heightMm);
      for (let i = 0; i < cuts.length - 1; i++) {
        const y0 = cuts[i], y1 = cuts[i + 1];                  // in CSS px from the sheet's top
        const part = document.createElement('canvas');
        part.width = canvas.width; part.height = Math.max(1, Math.round((y1 - y0) * k));
        const g = part.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, part.width, part.height);
        g.drawImage(canvas, 0, Math.round(y0 * k), canvas.width, part.height, 0, 0, part.width, part.height);
        if (pages++) pdf.addPage('a4', 'portrait');
        const top = i === 0 ? 0 : 18;                          // continued pages get the top margin back
        pdf.addImage(part.toDataURL('image/jpeg', 0.9), 'JPEG', 0, top, 210, (y1 - y0) * mmPerPx, undefined, 'FAST');
      }
    }
    pdf.setProperties({ title: str(title), creator: 'MPAC Hub' });   // (7.0 referred to d here, which broke every PDF: fixed in 7.2)
    return pdf.output('blob');
  } finally { fr.remove(); }
}
// Where a sheet longer than one A4 page is split: below a table row, paragraph or list item, never through one.
function dsCuts(sh, r, mmPerPx, heightMm) {
  const page = 297 / mmPerPx, bottom = 20 / mmPerPx, topCont = 18 / mmPerPx;
  const total = r.height;
  if (heightMm <= 297.5) return [0, total];
  // Since 6.2: a sheet that is only longer than A4 because of its empty bottom margin stays one page (the margin is cut),
  // never a second page with nothing on it.
  let used = 0;
  for (const c of sh.children) { if (getComputedStyle(c).position === 'absolute') continue; used = Math.max(used, c.getBoundingClientRect().bottom - r.top); }
  if ((used + bottom) * mmPerPx <= 297.5) return [0, Math.min(total, page)];
  const ends = [...sh.querySelectorAll('tr, p, li, h1, h2, h3, .np, table, img')].map(el => el.getBoundingClientRect().bottom - r.top).filter(y => y > 0 && y < total).sort((a, b) => a - b);
  const cuts = [0];
  let y = 0, first = true;
  while (total - y > (first ? page : page - topCont) + 1) {
    const room = (first ? page : page - topCont) - bottom;
    const max = y + room;
    const best = ends.filter(e => e <= max && e > y + room * 0.5).pop();
    y = best || max;
    cuts.push(y); first = false;
  }
  cuts.push(total);
  return cuts;
}
function dsDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/* ---------------- folders on Drive: documents folder › term › type ---------------- */
async function dsSaveSub(key, sub) {
  let fresh = null;
  try { fresh = await Backend.getDoc('settings', 'docShare'); } catch (_) { fresh = S.data.docShare; }
  const subs = { ...((fresh && fresh.subs) || {}) };
  if (subs[key] && str(subs[key].id)) return subs[key];          // someone else made it at the same moment: keep theirs
  subs[key] = sub;
  await Backend.updateDoc('settings', 'docShare', { subs, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });
  return sub;
}
async function dsMakeFolder(parent, name, again) {
  if (driveMode() === 'demo') { await driveSleep(120); const id = 'demo-folder-' + rid(); return { id, name }; }
  try {
    const r = await driveFetch(`${DRIVE_API}?fields=id,name,webViewLink&supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ name, mimeType: DRIVE_FOLDER_MIME, parents: [parent.id] }) });
    const f = await r.json();
    return { id: str(f.id), name: str(f.name) || name };
  } catch (e) {
    if (e.kind === 'access' && !again) { await driveGrant(parent.id, parent.name, parent.grantParent || '', parent.grantParent ? '' : parent.name); return dsMakeFolder(parent, name, true); }
    throw e;
  }
}
const dsSubOk = (s) => s && /^[A-Za-z0-9_-]{6,}$/.test(str(s.id));
async function dsDest(d) {
  const root = dsRoot();
  if (!root) throw new DriveError('fatal', dsCanFolder() ? 'Choose the club’s documents folder first.' : 'The documents folder hasn’t been chosen yet. Ask the Secretary or an Advisor.');
  const subs = (S.data.docShare && S.data.docShare.subs) || {};
  const term = dsTermOf(d), tKey = termKey(term) || 'term', key = `${tKey}__${d.type}`;
  let tf = subs[tKey];
  if (!dsSubOk(tf)) tf = await dsSaveSub(tKey, await dsMakeFolder({ id: root.folderId, name: root.folderName || 'the documents folder' }, term));
  let yf = subs[key];
  if (!dsSubOk(yf)) yf = await dsSaveSub(key, await dsMakeFolder({ id: tf.id, name: tf.name, grantParent: root.folderId }, DS_TYPE_FOLDER[d.type]));
  return { folderId: yf.id, folderName: `${tf.name} › ${yf.name}`, folderUrl: `https://drive.google.com/drive/folders/${yf.id}`, grantParent: tf.id };
}
// One upload through the Drive queue (d-drive.js); its record step adds the version to the document.
// o.share: make it "anyone with the link can view" first (settings/docShare.share); o.ready: then tell the senders (q2-docsend.js).
function dsQueue(d, file, kind, dest, note, o = {}) {
  const job = { id: 'dj' + (++DRIVE.seq), actId: '', docId: d.id, uid: driveMeUid(), file, origName: file.name, size: file.size, mime: file.type || 'application/pdf', kind: 'doc',
    name: file.name, n: 0, sent: 0, state: 'queued', msg: '', session: '', result: null, cancel: false, poster: true, dest,
    record: async (j) => {
      const res = j.result || {}, id = str(res.id);
      let shared = false, shareErr = '';
      if (o.share && typeof dsShareAnyone === 'function') { try { await dsShareAnyone(id); shared = true; } catch (e) { shareErr = e.message || friendlyError(e); } }
      const entry = await dsRecord(j.docId, { kind, id, name: str(res.name) || j.name, url: driveSafeUrl(res.webViewLink) || `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`, note, shared });
      if (shareErr) toast(`Saved to Drive, but not shared as “anyone with the link”: ${shareErr}`, true);
      if (o.ready && typeof dsendReady === 'function') dsendReady(j.docId, entry, shared);
      return entry;
    } };
  DRIVE.jobs.push(job);
  scheduleRender(); driveRun();
}
async function dsRecord(docId, f) {
  let fresh = null;
  try { fresh = await Backend.getDoc('documents', docId); } catch (_) { fresh = docById(docId); }
  if (!fresh) throw new DriveError('fatal', 'The document no longer exists. The file is in Google Drive.');
  const files = arr(fresh.files);
  if (files.length >= DS_MAX_VERSIONS) throw new DriveError('fatal', `A document keeps up to ${DS_MAX_VERSIONS} versions in the Hub. The file is in Google Drive.`);
  const entry = { v: files.reduce((m, x) => Math.max(m, num(x && x.v)), 0) + 1, kind: f.kind, id: str(f.id).slice(0, 200), name: str(f.name).slice(0, 300), url: str(f.url).slice(0, 1000), at: now(), by: S.me.uid, byName: S.me.name, ...(f.note ? { note: str(f.note).slice(0, 300) } : {}), ...(f.shared ? { shared: 'anyone' } : {}) };
  try { await Backend.updateDoc('documents', docId, { files: [...files, entry], ...docStamp() }); }
  catch (e) { throw new DriveError('fatal', `The file is in Google Drive, but the Hub couldn’t list it: ${friendlyError(e)}`); }
  return entry;
}

/* ---------------- the card on a finished document ---------------- */
function dsJobRows(d) {
  return DRIVE.jobs.filter(j => j.docId === d.id && j.uid === driveMeUid() && j.state !== 'cancelled' && !(j.state === 'done' && dsFiles(docById(d.id)).some(f => f.id === str((j.result || {}).id))))
    .map(j => driveJobRow(j).replace(ic('image', 16), ic('file', 16))).join('');
}
function dsCard(d) {
  const files = dsFiles(d), latest = files.slice(-1)[0], manage = dsCanManage(d), mode = typeof driveMode === 'function' ? driveMode() : 'off';
  const busy = DS.busy[d.id] || '';
  const rows = files.slice().reverse().map(f => `<div class="li ds-ver"><span class="role-ic">${ic(f.kind === 'link' ? 'link' : 'file', 15)}</span>
    <div class="li-main"><div class="li-title"><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.name || 'Version ' + f.v)}</a></div>
    <div class="li-sub">v${num(f.v)} · ${esc(DS_KIND[f.kind])}${f.shared === 'anyone' ? ' · anyone with the link can view' : ''} · ${esc(f.byName || '')}, ${esc(fmtStamp(f.at))}${f.note ? ' · ' + esc(f.note) : ''}</div></div>
    <div class="li-side">${f === latest ? '<span class="chip chip-approved plain">Latest</span>' : ''}</div></div>`).join('');
  const root = dsRoot();
  const folderLine = root ? `Saved in <a href="${esc(driveSafeUrl(root.folderUrl) || 'https://drive.google.com/drive/folders/' + root.folderId)}" target="_blank" rel="noopener noreferrer">${esc(root.folderName || 'the documents folder')}</a> › ${esc(dsTermOf(d))} › ${esc(DS_TYPE_FOLDER[d.type])}`
    : mode === 'off' ? 'Google Drive isn’t set up in Club settings: download the PDF, put it in Drive yourself, then paste the link.'
    : dsCanFolder() ? 'Choose the club’s documents folder once; the Hub makes a folder per term and type inside it.' : 'The Secretary or an Advisor chooses the documents folder first.';
  const btn = (act, icon, label, cls = 'btn-ghost', extra = '') => `<button class="btn ${cls} btn-sm" data-act="${act}" data-id="${esc(d.id)}" ${busy ? 'disabled' : ''} ${extra}>${ic(icon, 14)} ${label}</button>`;
  const actions = manage ? [
    mode !== 'off' && !root && dsCanFolder() ? btn('ds-folder', 'folder', 'Choose the documents folder', 'btn-primary') : '',
    mode !== 'off' && root ? btn('ds-save', 'upload', files.some(f => f.kind === 'hub') ? 'Save the PDF again' : 'Save PDF to Drive', files.length ? 'btn-ghost' : 'btn-primary') : '',
    mode !== 'off' && root ? btn('ds-signed', 'upload', 'Add signed copy') : '',
    btn('ds-link', 'link', 'Paste a link'),
    btn('ds-download', 'printer', 'Download PDF'),
  ].filter(Boolean) : [btn('ds-download', 'printer', 'Download PDF')];
  return `<section class="card ds-card" data-ds-card="${esc(d.id)}"><div class="card-head"><div><h3>Finished copy</h3><div class="sub">${d.type === 'notice' ? 'Issued' : 'Approved'}: save it to Google Drive, add the signed copy, and send it</div></div>
      <button class="btn ${latest && !arr(d.sent).length ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="ds-email" data-id="${esc(d.id)}">${ic('mail', 14)} ${typeof dsendCanSend === 'function' && dsendCanSend() ? 'Review and send' : 'Email it'}</button></div>
    <div class="card-body stack" style="gap:10px">
      <p class="small muted">${folderLine}</p>
      ${typeof dsendStatus === 'function' ? dsendStatus(d) : ''}
      ${busy ? `<div class="notice info">${ic('clock', 17)}<div>${esc(busy)}</div></div>` : ''}
      ${dsJobRows(d) ? `<div class="drv-jobs">${dsJobRows(d)}</div>` : ''}
      ${files.length ? `<div class="list ds-list">${rows}</div>` : `<p class="small">No copy saved yet.${manage ? ' Save the Hub’s PDF, add the signed copy when it comes back, or paste a link to it.' : ''}</p>`}
      <div class="row row-wrap ds-btns">${actions.join('')}</div></div></section>`;
}
const _dsDocPage = renderDocPage;
renderDocPage = function () {
  const h = _dsDocPage.apply(this, arguments);
  const d = docById(S.docId);
  if (!d || !dsFinal(d) || isCrew() || (typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE)) return h;
  if (dsCanManage(d) && typeof drivePreload === 'function' && driveMode() === 'live') drivePreload();
  return h.replace('<div class="stack doc-form">', dsCard(d) + '<div class="stack doc-form">');
};
const _dsDocRow = docRow;
docRow = function (d) {
  const h = _dsDocRow.apply(this, arguments);
  const n = dsFiles(d).length;
  const sent = arr(d.sent).length ? `<span class="chip chip-approved plain ds-sent-chip" title="Sent to Student Affairs">${ic('mail', 11)} Sent</span>` : '';
  return n || sent ? h.replace('<div class="li-side">', `<div class="li-side">${sent}${n ? `<span class="chip plain ds-chip" title="Copies saved">${ic('folder', 11)} v${n}</span>` : ''}`) : h;
};

/* ---------------- actions ---------------- */
const dsDoc = (id) => { const d = docById(id); return d && dsFinal(d) ? d : null; };
function dsGuard(d) {
  if (!d) { toast('That document isn’t finished yet.', true); return false; }
  if (S.viewAs) { toast(friendlyError({ code: 'preview' }), true); return false; }
  if (!dsCanManage(d)) { toast('Saving copies is for the Secretary, the President, the Vice President, the meeting’s writer and the Advisors.', true); return false; }
  return true;
}
async function dsBusy(d, msg, fn) {
  DS.busy[d.id] = msg; render();
  try { return await fn(); } finally { delete DS.busy[d.id]; render(); }
}
Object.assign(ACTS, {
  async 'ds-download'(x) {
    const d = dsDoc(x.id); if (!d) return;
    try { await dsBusy(d, 'Making the PDF…', async () => { const blob = await dsPdfBlob(d); dsDownload(blob, dsFileName(d, dsNextV(d), '', 'pdf')); }); toast('PDF downloaded'); }
    catch (e) { toast(e.message || friendlyError(e), true); }
  },
  'ds-folder'(x, el) {
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    if (!dsCanFolder() || driveMode() === 'off') return;
    const conn = driveConnected() ? Promise.resolve() : driveConnect();   // inside the click, for Google's pop-up
    return withBusy(el, async () => {
      try { await conn; } catch (e) { if (e.kind !== 'cancel') toast(e.message || friendlyError(e), true); return; }
      const cur = dsRoot();
      if (cur && !(await confirmDialog({ title: 'Change the documents folder?', body: `New copies go into the folder you choose. Copies already saved stay in <b>${esc(cur.folderName || 'the current folder')}</b>.`, confirm: 'Choose another folder' }))) return;
      try {
        const f = await drivePickFolder({ title: 'Choose the club’s documents folder' });
        if (!f) return;
        await Backend.setDoc('settings', 'docShare', dsShareData({ folderId: f.id, folderName: str(f.name).slice(0, 150), folderUrl: f.url, subs: {} }));
        toast(`Documents folder: ${f.name}`);
      } catch (e) { toast(e instanceof DriveError ? e.message : friendlyError(e), true); }
    });
  },
  'ds-save'(x, el) {
    const d = dsDoc(x.id); if (!dsGuard(d)) return;
    if (driveMode() === 'off') return toast('Google Drive isn’t set up yet. Download the PDF instead.', true);
    const conn = driveConnected() ? Promise.resolve() : driveConnect();
    return withBusy(el, async () => {
      try { await conn; } catch (e) { if (e.kind !== 'cancel') toast(e.message || friendlyError(e), true); return; }
      try {
        await dsBusy(d, 'Making the PDF and finding the folder…', async () => {
          const blob = await dsPdfBlob(d);
          const dest = await dsDest(d);
          const name = dsFileName(d, dsNextV(d), '', 'pdf');
          dsQueue(d, new File([blob], name, { type: 'application/pdf' }), 'hub', dest, '', { share: typeof dsendShare === 'function' && dsendShare(), ready: !arr(d.sent).length && !dsFiles(d).length });
        });
        toast('Saving the PDF to Google Drive…');
      } catch (e) { toast(e instanceof DriveError ? e.message : (e.message || friendlyError(e)), true); }
    });
  },
  'ds-signed'(x) {
    const d = dsDoc(x.id); if (!dsGuard(d)) return;
    if (driveMode() === 'off') return toast('Google Drive isn’t set up yet. Paste a link to the signed copy instead.', true);
    // Google's sign-in window and the file chooser each need their own click.
    if (!driveConnected()) {
      driveConnect().then(() => { if (driveMode() === 'demo') ACTS['ds-signed'](x); else toast('Google Drive is connected. Press “Add signed copy” again to choose the file.'); })
        .catch(e => { if (e.kind !== 'cancel') toast(e.message || friendlyError(e), true); });
      return;
    }
    if (!DS.input) {
      DS.input = document.createElement('input');
      DS.input.type = 'file'; DS.input.accept = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png'; DS.input.hidden = true;
      DS.input.addEventListener('change', () => { const f = DS.input.files && DS.input.files[0]; DS.input.value = ''; if (f) dsSigned(DS.inputFor, f); });
      document.body.appendChild(DS.input);
    }
    DS.inputFor = d.id; DS.input.click();
  },
  'ds-link'(x) {
    const d = dsDoc(x.id); if (!dsGuard(d)) return;
    openModal(`${modalHead('Paste a link: ' + esc(d.title))}
      <form data-form="ds-link" data-id="${esc(d.id)}" novalidate><div class="modal-body stack" style="gap:12px">
        <div class="field"><label for="ds-url">Link to the copy<span class="req">*</span></label><input class="input" id="ds-url" name="url" type="url" maxlength="1000" placeholder="https://drive.google.com/file/d/…"><span class="help">For example the signed copy someone already put in Drive. Make sure the committee can open it.</span></div>
        <div class="field"><label for="ds-note">What is it? (optional)</label><input class="input" id="ds-note" name="note" maxlength="300" placeholder="e.g. Signed and stamped by Student Affairs"></div>
        <div class="form-error" data-err hidden></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Add as v${dsNextV(d)}</button></div></form>`);
  },
});
async function dsSigned(docId, f) {
  const d = dsDoc(docId); if (!dsGuard(d)) return;
  const ext = (/\.([A-Za-z0-9]{1,5})$/.exec(f.name) || [])[1];
  const mime = DS_SIGNED_EXT[str(ext).toLowerCase()];
  if (!mime) return toast('Choose a PDF, JPG or PNG of the signed copy.', true);
  if (f.size > DS_MAX_FILE) return toast('That file is bigger than 25 MB. Scan it at a lower resolution, or paste a link.', true);
  try {
    if (!driveConnected()) return toast('Your Google sign-in has expired. Press “Add signed copy” again.', true);
    await dsBusy(d, 'Finding the folder…', async () => {
      const dest = await dsDest(d);
      const name = dsFileName(d, dsNextV(d), 'signed', str(ext).toLowerCase() === 'jpeg' ? 'jpg' : str(ext).toLowerCase());
      dsQueue(d, new File([f], name, { type: mime }), 'signed', dest, '');
    });
    toast('Uploading the signed copy…');
  } catch (e) { if (e.kind !== 'cancel') toast(e instanceof DriveError ? e.message : (e.message || friendlyError(e)), true); }
}
Object.assign(FORMS, {
  async 'ds-link'(form, fd) {
    const d = dsDoc(form.dataset.id); if (!dsGuard(d)) return;
    const url = val(fd, 'url');
    if (!dsUrlOk(url) || url.length > 1000) return formErr(form, 'Paste a full link starting with https://');
    const fileId = (/\/(?:file\/)?d\/([A-Za-z0-9_-]{10,})/.exec(url) || [])[1] || driveIdFromUrl(url) || '';
    try { await dsRecord(d.id, { kind: 'link', id: fileId, name: dsFileName(d, dsNextV(d), 'link', 'pdf').replace(/\.pdf$/, ''), url, note: val(fd, 'note') }); closeModal(); toast('Link added'); }
    catch (e) { formErr(form, e instanceof DriveError ? e.message : friendlyError(e)); }
  },
});

/* ---------------- the email ---------------- */
// Review and send (from the club email), or open it in Gmail or the email app: q2-docsend.js.
const DS_MORE_MAX = 20;   // more To / more Cc addresses saved in Club settings
const dsEmailsOk = (list) => [...new Set(list.map(e => str(e).trim().toLowerCase()).filter(e => /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(e)))];

/* ---------------- Club settings: documents folder, recipients, the club email and the signature ---------------- */
// settings/docShare as written: everything kept, the given fields changed.
function dsShareData(patch) {
  const s = S.data.docShare || {};
  const keep = { folderId: str(s.folderId), folderName: str(s.folderName), folderUrl: str(s.folderUrl), subs: s.subs && typeof s.subs === 'object' ? s.subs : {}, saEmail: str(s.saEmail), saName: str(s.saName) };
  ['repEmail', 'clubEmail', 'share', 'toMore', 'ccMore'].forEach(k => { if (k in s) keep[k] = str(s[k]); });
  if (s.sig && typeof s.sig === 'object') keep.sig = s.sig;
  return { ...keep, ...patch, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name };
}
function dsSettingsCard() {
  if (!isAdmin()) return '';
  const s = S.data.docShare || {}, root = dsRoot(), mode = typeof driveMode === 'function' ? driveMode() : 'off';
  const sig = typeof dsendSig === 'function' ? dsendSig() : {};
  const f = (id, name, label, value, o = {}) => `<div class="field${o.full ? ' full' : ''}"><label for="${id}">${label}</label>${o.area ? `<textarea class="input" id="${id}" name="${name}" maxlength="${o.max || 200}" rows="${o.area}">${esc(value)}</textarea>` : `<input class="input" id="${id}" name="${name}" type="${o.type || 'text'}" maxlength="${o.max || 200}" value="${esc(value)}" placeholder="${esc(o.ph || '')}">`}${o.help ? `<span class="help">${o.help}</span>` : ''}</div>`;
  return `<div class="card" data-ds-settings><div class="card-head"><div><h3>Finished documents</h3><div class="sub">Where approved notices, minutes, proposals and reports are saved on Drive, who they’re emailed to, and the club email that sends them</div></div></div>
    <div class="card-body stack" style="gap:12px">
      <div class="row row-wrap" style="justify-content:space-between;gap:10px"><div class="small">${root ? `Documents folder: <a href="${esc(driveSafeUrl(root.folderUrl) || '#')}" target="_blank" rel="noopener noreferrer">${esc(root.folderName || 'chosen')}</a> (a folder per term, then Notices, Minutes, Proposals, Reports)` : mode === 'off' ? 'Set up Google Drive above first; until then, people paste links to the copies.' : 'No documents folder yet. The Secretary or an Advisor chooses it once.'}</div>
        ${mode !== 'off' ? `<button class="btn btn-ghost btn-sm" data-act="ds-folder">${ic('folder', 14)} ${root ? 'Change folder' : 'Choose folder'}</button>` : ''}</div>
      <form data-form="ds-settings" novalidate><div class="form-grid">
        ${f('ds-sa-email', 'saEmail', 'Student Affairs email', s.saEmail || '', { type: 'email', ph: 'office@college.edu', help: 'The email goes to this address' })}
        ${f('ds-sa-name', 'saName', 'Greeting name', s.saName || '', { max: 120, ph: 'Student Affairs', help: '“Dear …,” at the top' })}
        ${f('ds-to-more', 'toMore', 'More To addresses', s.toMore || '', { max: 1000, full: true, ph: 'officer2@college.edu, officer3@college.edu', help: `Also in To every time, e.g. other Student Affairs officers. Separate them with commas; up to ${DS_MORE_MAX}.` })}
        ${f('ds-rep', 'repEmail', 'Student representative email', s.repEmail || '', { max: 500, ph: 'rep@college.edu', help: 'Copied (cc), with every committee member. Separate several with commas.' })}
        ${f('ds-cc-more', 'ccMore', 'More Cc addresses', s.ccMore || '', { max: 1000, ph: 'advisor@college.edu, hod@college.edu', help: `Also copied every time, e.g. the Advisors or a head of department. Up to ${DS_MORE_MAX}, separated by commas.` })}
        ${f('ds-club', 'clubEmail', 'Club email (sends the emails)', s.clubEmail || '', { type: 'email', ph: 'club@gmail.com', help: 'The club’s Google account. The President, Vice President or Secretary signs in to it when they send.' })}
        <label class="field full ds-check"><input type="checkbox" name="share" value="anyone"${s.share === 'off' ? '' : ' checked'}> <span>Share saved copies as <b>anyone with the link can view</b>, so Student Affairs can open the link</span></label>
        <div class="full section-title" style="margin:6px 0 0">Email signature: the club’s part</div>
        <p class="full small muted" style="margin:0">Each sender’s name and position come from the Hub, and their name in Chinese and mobile from their Account page (or the send pop-up). Left blank, the club line, phone, fax and links use the ViTrox defaults.</p>
        ${f('ds-sig-org', 'sig_org', 'Club line', sig.org || '', { max: 150, full: true, help: 'After the position, e.g. “President | …”' })}
        ${f('ds-sig-phone', 'sig_phone', 'Phone (T)', sig.phone || '', { max: 40, ph: '(60) 4-…' })}
        ${f('ds-sig-fax', 'sig_fax', 'Fax (F)', sig.fax || '', { max: 40, ph: '(60) 4-…' })}
        ${f('ds-sig-vitrox', 'sig_vitrox', 'ViTrox link', sig.vitrox || '', { max: 300, ph: 'https://…' })}
        ${f('ds-sig-facebook', 'sig_facebook', 'Facebook link', sig.facebook || '', { max: 300, ph: 'https://…' })}
        ${f('ds-sig-linkedin', 'sig_linkedin', 'LinkedIn link', sig.linkedin || '', { max: 300, ph: 'https://…' })}
        ${f('ds-sig-values', 'sig_values', 'Values line', sig.values || '', { max: 200, full: true })}
        ${f('ds-sig-disclaimer', 'sig_disclaimer', 'Disclaimer', sig.disclaimer || '', { max: 800, full: true, area: 3 })}
        ${f('ds-sig-eco', 'sig_eco', 'Last line', sig.eco || '', { max: 200, full: true })}
        <div class="form-error full" data-err hidden></div>
        <div class="full"><button class="btn btn-primary" type="submit">Save</button></div></div></form></div></div>`;
}
HOOKS.settingsCards.push(dsSettingsCard);
Object.assign(FORMS, {
  async 'ds-settings'(form, fd) {
    if (!isAdmin() || S.viewAs) return formErr(form, friendlyError({ code: 'preview' }));
    const saEmail = val(fd, 'saEmail').toLowerCase(), saName = val(fd, 'saName'), clubEmail = val(fd, 'clubEmail').toLowerCase();
    const rep = str(val(fd, 'repEmail')).split(/[,;\s]+/).filter(Boolean);
    if (saEmail && !dsEmailsOk([saEmail]).length) return formErr(form, 'The Student Affairs email doesn’t look like an email address.');
    if (clubEmail && !dsEmailsOk([clubEmail]).length) return formErr(form, 'The club email doesn’t look like an email address.');
    if (rep.length && dsEmailsOk(rep).length !== rep.length) return formErr(form, 'One of the student representative emails doesn’t look like an email address.');
    const more = {};
    for (const [k, label] of [['toMore', 'More To'], ['ccMore', 'More Cc']]) {
      const list = str(val(fd, k)).split(/[,;\s]+/).filter(Boolean), bad = list.find(e => !dsEmailsOk([e]).length), ok = dsEmailsOk(list);
      if (bad) return formErr(form, `“${bad.slice(0, 80)}” in ${label} doesn’t look like an email address.`);
      if (ok.length > DS_MORE_MAX) return formErr(form, `${label} has ${ok.length} addresses: up to ${DS_MORE_MAX}.`);
      more[k] = ok.join(', ');
      if (more[k].length > 1000) return formErr(form, `${label} is too long: use fewer addresses.`);
    }
    const sig = {};
    for (const k of (typeof DSEND_SIG_KEYS !== 'undefined' ? DSEND_SIG_KEYS : [])) {
      const v = val(fd, 'sig_' + k).replace(/\s+/g, ' ');
      if (['vitrox', 'facebook', 'linkedin'].includes(k) && v && !/^https:\/\/[^\s"'<>]+$/i.test(v)) return formErr(form, 'Links in the signature start with https://');
      sig[k] = v.slice(0, k === 'disclaimer' ? 800 : 300);
    }
    try {
      await Backend.setDoc('settings', 'docShare', dsShareData({ saEmail, saName: saName.slice(0, 120), ...more, repEmail: dsEmailsOk(rep).join(', ').slice(0, 500), clubEmail, share: fd.get('share') ? 'anyone' : 'off', sig }));
      toast('Saved');
    } catch (e) { formErr(form, friendlyError(e)); }
  },
});
