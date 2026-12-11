/* =====================================================================
   CLAIMS (module "cx", since 7.0)
   Committee members and an activity's event crew claim back money they spent for the club, with photos of the receipts.
     submitted → checked (the Treasurer; the President when the Treasurer claims)
               → endorsed (the President; the Vice President when the President claims or checked it)
               → approved (an Advisor) → paid (the Treasurer or an Advisor: posted to the club accounts in the same write)
     Any step can send it back (returned, with a note); the claimant fixes it and submits again, or withdraws it.
   claims/{id} = { activityId ('' = a club expense), title, items: [{ desc, date, amount }], total, payBy: 'cash'|'transfer',
     payNote, status, claimantUid, claimantName, claimantRole ('crew' for event crew, 'Advisor' for Advisors),
     receipts: [{ id, name, w, h, bytes }], steps: { checked|endorsed|approved: { by, name, at } }, returned: { by, name,
     at, note, from } | null, paid: { at, by, name, date, account, method, ref, journalId } | null,
     drive: { id, url, name, at } | null, history: [{ at, by, name, what, note }], createdAt, updatedAt }
   claims/{id}/receipts/{rid} = { type, data (base64 picture), w, h, name, at }: the receipt photos, kept in the Hub; a copy
     of the claim form with its receipts goes to the club's Google Drive folder (Claims) with "Save to Drive".
   Paying posts a journal entry (source.kind 'claim'): an activity's claim debits 1150 "Claims paid, to post with their
   activity" (the activity's posting later takes the expenses from there instead of cash: c-accounts.js); a club expense
   debits the expense accounts directly. Rules: src/rules/41-claims.rules.
   ===================================================================== */
const CX_MAX_RECEIPTS = 8, CX_MAX_ITEMS = 20, CX_ACCT = '1150', CX_IMG_PX = 1800, CX_IMG_CHARS = 700000;
const CX_STATUS = {
  submitted: { label: 'Waiting for the Treasurer', chip: 'chip-pending' },
  checked: { label: 'Waiting for the President', chip: 'chip-pending' },
  endorsed: { label: 'Waiting for an Advisor', chip: 'chip-pending' },
  approved: { label: 'Approved · to pay', chip: 'chip-accent' },
  paid: { label: 'Paid', chip: 'chip-approved' },
  returned: { label: 'Returned', chip: 'chip-rejected' },
  withdrawn: { label: 'Withdrawn', chip: 'chip-draft' },
};
HOOKS.data.claims = () => [];
HOOKS.watch.push(({ w, me }) => {
  if (me.type === 'admin' || me.type === 'member') w('claims', 'claims');
  else if (me.type === 'crew') w('claims', 'claims', [['claimantUid', '==', me.uid]]);
});
const cxAll = () => arr(S.data.claims);
const cxById = (id) => cxAll().find(c => c.id === id) || null;
const cxMyRole = () => (isAdmin() ? 'Advisor' : isCrew() ? 'crew' : myRole() || '');
const cxCanClaim = () => !!S.me && !S.viewAs && (isAdmin() || S.me.type === 'member' || isCrew());
const cxStaff = () => !!S.me && (isAdmin() || S.me.type === 'member');
const cxSen = (x) => Math.round(num(x) * 100);
const cxTotalSen = (c) => arr(c.items).reduce((s, i) => s + cxSen(i.amount), 0);
const cxActTitle = (c) => { const a = c.activityId ? actById(c.activityId) : null; return a ? a.title : c.activityId ? 'An activity' : 'Club expense (no activity)'; };
// Who acts on each step (never the claimant; the President stands in for a Treasurer's own claim, the Vice President for
// the President's own, or when the President already checked it).
function cxStepRoles(c) {
  const checkRole = c.claimantRole === 'Treasurer' ? 'President' : 'Treasurer';
  const endorseRole = (c.claimantRole === 'President' || checkRole === 'President') ? 'Vice President' : 'President';
  return { checkRole, endorseRole };
}
function cxCanAct(c) {
  if (!c || !S.me || S.viewAs || c.claimantUid === S.me.uid) return '';
  const { checkRole, endorseRole } = cxStepRoles(c), r = myRole();
  if (c.status === 'submitted' && !isAdmin() && r === checkRole) return 'check';
  if (c.status === 'checked' && !isAdmin() && r === endorseRole && ((c.steps || {}).checked || {}).by !== S.me.uid) return 'endorse';
  if (c.status === 'endorsed' && isAdmin()) return 'approve';
  return '';
}
const cxCanPay = (c) => !!c && c.status === 'approved' && !S.viewAs && (isAdmin() || myRole() === 'Treasurer');
const cxMine = (c) => !!S.me && c.claimantUid === S.me.uid;
const cxEditable = (c) => cxMine(c) && !S.viewAs && ['submitted', 'returned'].includes(c.status);
const cxTodo = () => cxAll().filter(c => cxCanAct(c) || cxCanPay(c) || (cxMine(c) && c.status === 'returned'));
const cxWho = (c) => { const { checkRole, endorseRole } = cxStepRoles(c); return c.status === 'submitted' ? checkRole : c.status === 'checked' ? endorseRole : c.status === 'endorsed' ? 'an Advisor' : c.status === 'approved' ? 'the Treasurer' : ''; };
const cxHist = (c, what, note = '') => [...arr(c && c.history), { at: now(), by: S.me.uid, name: str(S.me.name).slice(0, 120), what, note: str(note).slice(0, 300) }].slice(-40);
// Event crew have no inbox, and the rules only let notifications go to the committee and Advisors (8.0 fix).
const cxTell = (c) => (c.claimantRole === 'crew' ? [] : [c.claimantUid]);
function cxNotifyTo(c, status) {   // who hears about the claim at this status
  const { checkRole, endorseRole } = cxStepRoles(c);
  if (status === 'submitted') return holderUids([checkRole]);
  if (status === 'checked') return holderUids([endorseRole]);
  if (status === 'endorsed') return ['admins'];
  if (status === 'approved') return [...holderUids(['Treasurer']), ...cxTell(c)];
  return cxTell(c);
}
HOOKS.nav.push({ v: 'claims', icon: 'coins', who: 'both', after: 'accounts', badge: () => cxTodo().length });
HOOKS.views.claims = { title: 'Claims', render: cxRenderList };
HOOKS.views.claim = { title: 'Claim', render: cxRenderOne, parent: 'claims' };
function cxOpen(id) { S.claimId = id; S.view = 'claim'; cxWatchReceipts(id); window.scrollTo(0, 0); render(); }

/* ---------------- receipts: pictures made small enough to keep in the Hub ---------------- */
const CX_W = {};
function cxWatchReceipts(id) {
  if (CX_W[id] || !id) return;
  S.cxRec = S.cxRec || {};
  CX_W[id] = Backend.watchCol(`claims/${id}/receipts`, (l) => { S.cxRec[id] = l; scheduleRender(); }, null, () => { S.cxRec[id] = S.cxRec[id] || []; scheduleRender(); });
  watchers.push(() => { try { CX_W[id](); } catch (_) {} delete CX_W[id]; });
}
async function cxEncode(file) {
  if (!/^image\//.test(file.type || '') && !/\.(jpe?g|png|webp|heic)$/i.test(file.name || '')) throw new Error('Choose a photo of the receipt (JPG, PNG or WebP). For an e-receipt, take a screenshot.');
  if (file.size > 40 * 1024 * 1024) throw new Error('That photo is over 40 MB.');
  const img = await new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('That photo couldn’t be opened. Try a JPG or PNG (iPhone HEIC photos may need converting).')); }; im.src = u; });
  const sw = img.naturalWidth, sh = img.naturalHeight;
  if (!(sw > 0 && sh > 0)) throw new Error('That photo couldn’t be opened.');
  let long = Math.min(CX_IMG_PX, Math.max(sw, sh));
  for (let round = 0; round < 6 && long >= 500; round++) {
    const k = long / Math.max(sw, sh), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
    for (const q of [0.82, 0.7, 0.6]) {
      const url = cv.toDataURL('image/jpeg', q), data = url.slice(url.indexOf(',') + 1);
      if (data.length <= CX_IMG_CHARS) return { type: 'image/jpeg', data, w, h, bytes: Math.floor(data.length * 3 / 4), name: str(file.name).slice(0, 80) || 'Receipt' };
    }
    long = Math.round(long * 0.8);
  }
  throw new Error('That photo has too much detail to keep. Crop it to the receipt and try again.');
}

/* ---------------- the list ---------------- */
function cxRow(c) {
  const st = CX_STATUS[c.status] || CX_STATUS.submitted;
  return `<div class="li" data-cx="${esc(c.id)}"><div class="li-main"><div class="li-title"><button class="link-btn" data-act="cx-open" data-id="${esc(c.id)}">${esc(c.title)}</button></div>
      <div class="li-sub">${esc(c.claimantName)}${c.claimantRole && c.claimantRole !== 'crew' ? ' · ' + esc(c.claimantRole) : c.claimantRole === 'crew' ? ' · event crew' : ''} · ${esc(cxActTitle(c))} · ${esc(fmtStamp(c.createdAt))}</div></div>
    <div class="li-side"><b class="cx-amt">RM ${money(cxTotalSen(c) / 100)}</b><span class="chip ${st.chip} plain">${esc(st.label)}</span></div></div>`;
}
function cxRenderList() {
  if (!S.me) return '';
  const can = cxCanClaim(), all = cxAll().slice().sort((a, b) => num(b.updatedAt) - num(a.updatedAt));
  const head = pageHead('Claims', cxStaff() ? 'Money spent for the club, claimed back with receipts. The Treasurer checks, the President and an Advisor approve, then the Treasurer pays.' : 'Claim back money you spent for your event, with photos of the receipts.',
    can ? `<button class="btn btn-primary" data-act="cx-new">${ic('plus', 16)} New claim</button>` : '');
  const tab = S.cxTab || (cxTodo().length ? 'todo' : cxStaff() ? 'open' : 'mine');
  const sets = {
    todo: cxTodo(),
    open: all.filter(c => !['paid', 'withdrawn'].includes(c.status)),
    paid: all.filter(c => c.status === 'paid'),
    mine: all.filter(cxMine),
    all,
  };
  const tabs = (cxStaff() ? [['todo', 'For you'], ['open', 'In progress'], ['paid', 'Paid'], ['mine', 'Mine'], ['all', 'All']] : [['todo', 'For you'], ['mine', 'Mine']]);
  const paidSen = sets.paid.reduce((s, c) => s + cxTotalSen(c), 0), openSen = sets.open.reduce((s, c) => s + cxTotalSen(c), 0);
  const stats = cxStaff() ? `<div class="agm-stats clm-stats"><div><b>${sets.open.length}</b><span>in progress (RM ${money(openSen / 100)})</span></div><div><b>${sets.paid.length}</b><span>paid (RM ${money(paidSen / 100)})</span></div><div><b>${cxTodo().length}</b><span>for you</span></div></div>` : '';
  const list = sets[tab] || [];
  return head + stats + `<div class="seg" style="margin-bottom:12px" role="tablist">${tabs.map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="cx-tab" data-tab="${k}">${l} <span class="muted">${sets[k].length}</span></button>`).join('')}</div>
    <div class="card"><div class="list" data-cx-list>${list.length ? list.map(cxRow).join('') : emptyState('coins', tab === 'todo' ? 'Nothing waiting for you' : 'No claims here', can && tab !== 'todo' ? 'Press New claim to claim back money you spent.' : '')}</div></div>`;
}

/* ---------------- one claim ---------------- */
function cxSteps(c) {
  const s = c.steps || {}, { checkRole, endorseRole } = cxStepRoles(c);
  const order = ['submitted', 'checked', 'endorsed', 'approved', 'paid'], at = order.indexOf(c.status);
  const step = (label, who, done) => `<div class="cx-step ${done ? 'done' : ''}"><span class="check-dot ${done ? 'on' : ''}">${done ? ic('check', 12) : ''}</span><div><b>${esc(label)}</b><div class="small muted">${done ? esc(done.name) + ' · ' + esc(fmtStamp(done.at)) : esc(who)}</div></div></div>`;
  return `<div class="cx-steps">${step('Submitted', c.claimantName, { name: c.claimantName, at: c.createdAt })}${step(`Checked by the ${checkRole}`, `The ${checkRole}`, s.checked)}${step(`Approved by the ${endorseRole}`, `The ${endorseRole}`, s.endorsed)}${step('Approved by an Advisor', 'An Advisor', s.approved)}${step('Paid', 'The Treasurer', c.paid ? { name: c.paid.name, at: c.paid.at } : null)}</div>${at < 0 ? '' : ''}`;
}
function cxRenderOne() {
  const c = cxById(S.claimId);
  const back = `<button class="btn btn-ghost" data-act="cx-back">${ic('chevL', 16)} Claims</button>`;
  if (!c) return pageHead('Claim', '', back) + `<div class="card"><div class="empty">This claim isn’t here (it may not be yours to see).</div></div>`;
  cxWatchReceipts(c.id);
  const st = CX_STATUS[c.status] || CX_STATUS.submitted, act = cxCanAct(c), recs = (S.cxRec || {})[c.id];
  const a = c.activityId ? actById(c.activityId) : null;
  const items = `<table class="tbl cx-items"><thead><tr><th>What</th><th>Date</th><th class="num">RM</th></tr></thead><tbody>${arr(c.items).map(i => `<tr><td>${esc(i.desc)}</td><td>${i.date ? esc(fmtDate(i.date)) : ''}</td><td class="num">${money(num(i.amount))}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th colspan="2">Total</th><th class="num">${money(cxTotalSen(c) / 100)}</th></tr></tfoot></table>`;
  const ret = c.status === 'returned' && c.returned ? `<div class="notice" style="margin-bottom:14px" data-cx-returned>${ic('undo', 17)}<div><b>Returned by ${esc(c.returned.name)}</b>: ${esc(c.returned.note)}${cxMine(c) ? ' Fix it and submit again.' : ''}</div></div>` : '';
  const buttons = [
    act ? `<button class="btn btn-primary" data-act="cx-step" data-id="${esc(c.id)}">${ic('check', 15)} ${act === 'check' ? 'Checked: receipts match' : 'Approve'}</button><button class="btn btn-ghost" data-act="cx-return" data-id="${esc(c.id)}">${ic('undo', 15)} Return</button>` : '',
    cxCanPay(c) ? `<button class="btn btn-primary" data-act="cx-pay" data-id="${esc(c.id)}">${ic('coins', 15)} Pay and post to the accounts</button>` : '',
    cxEditable(c) ? `<button class="btn btn-ghost" data-act="cx-edit" data-id="${esc(c.id)}">${ic('edit', 15)} ${c.status === 'returned' ? 'Fix and submit again' : 'Edit'}</button>` : '',
    cxMine(c) && !['paid', 'withdrawn'].includes(c.status) && !S.viewAs ? `<button class="btn btn-subtle" data-act="cx-withdraw" data-id="${esc(c.id)}">Withdraw</button>` : '',
    `<button class="btn btn-ghost" data-act="cx-print" data-id="${esc(c.id)}">${ic('printer', 15)} Claim form</button>`,
    cxStaff() && !S.viewAs && typeof dsRoot === 'function' ? `<button class="btn btn-ghost" data-act="cx-drive" data-id="${esc(c.id)}">${ic('folder', 15)} ${c.drive ? 'Save to Drive again' : 'Save to Drive'}</button>` : '',
  ].filter(Boolean).join('');
  const recHtml = recs === undefined ? '<div class="small muted">Loading the receipts…</div>' : recs.length
    ? `<div class="cx-recs">${recs.map(r => `<button class="cx-rec" data-act="cx-rec" data-id="${esc(c.id)}" data-rid="${esc(r.id)}" aria-label="Open ${esc(r.name || 'receipt')}"><img alt="${esc(r.name || 'Receipt')}" src="data:${esc(r.type)};base64,${r.data}"></button>`).join('')}</div>`
    : '<div class="small muted">No receipt photos.</div>';
  const paid = c.paid ? `<div class="small" style="margin-top:8px" data-cx-paid>Paid ${esc(fmtDate(c.paid.date))} by ${esc(c.paid.name)} · ${c.paid.method === 'transfer' ? 'bank transfer' : 'cash'} from ${esc(acctInfo(c.paid.account).name)}${c.paid.ref ? ' · ref ' + esc(c.paid.ref) : ''}${typeof acctCanView === 'function' && acctCanView() && c.paid.journalId ? ` · <button class="link-btn" data-act="acct-open-jv" data-id="${esc(c.paid.journalId)}">in the journal</button>` : ''}</div>` : '';
  return pageHead(esc(c.title), `${esc(c.claimantName)} · ${a ? `<button class="link-btn" data-act="open-activity" data-id="${esc(a.id)}">${esc(a.title)}</button>` : esc(cxActTitle(c))}`, back)
    + ret + `<div class="grid-2 cx-grid">
      <div class="card"><div class="card-head"><div><h3>RM ${money(cxTotalSen(c) / 100)}</h3><div class="sub"><span class="chip ${st.chip} plain" style="margin-left:0">${esc(st.label)}</span> Pay by ${c.payBy === 'transfer' ? 'bank transfer' : 'cash'}${c.payNote ? ' · ' + esc(c.payNote) : ''}</div></div></div>
        <div class="card-body">${items}${cxStaff() ? cxReadCheck(c) : ''}${paid}${c.drive ? `<div class="small" style="margin-top:6px">${ic('folder', 12)} <a href="${esc(c.drive.url)}" target="_blank" rel="noopener">${esc(c.drive.name || 'In Google Drive')}</a></div>` : ''}<div class="row row-wrap" style="gap:8px;margin-top:14px">${buttons}</div></div></div>
      <div class="card"><div class="card-head"><div><h3>Progress</h3></div></div><div class="card-body">${cxSteps(c)}</div></div>
    </div>
    <div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Receipts</h3><div class="sub">${arr(c.receipts).length} photo${arr(c.receipts).length === 1 ? '' : 's'}, kept in the Hub</div></div></div><div class="card-body">${recHtml}</div></div>
    <div class="card" style="margin-top:16px"><div class="card-head"><div><h3>History</h3></div></div><div class="list">${arr(c.history).slice().reverse().map(h => `<div class="li"><div class="li-main"><div class="li-title" style="white-space:normal">${esc(h.what)}${h.note ? ': ' + esc(h.note) : ''}</div><div class="li-sub">${esc(h.name)} · ${esc(fmtStamp(h.at))}</div></div></div>`).join('')}</div></div>`;
}

/* ---------------- making or fixing a claim ---------------- */
function cxActChoices(sel) {
  const acts = isCrew() ? S.data.activities.slice()   // event crew load only their own events
    : S.data.activities.filter(a => a.legacy || ['approved', 'director', 'planning', 'held', 'closed'].includes(a.stage)).slice().sort((x, y) => actDate(y).localeCompare(actDate(x)));
  return `${isCrew() ? '' : `<option value="" ${!sel ? 'selected' : ''}>Club expense (not for an activity)</option>`}${acts.map(a => `<option value="${esc(a.id)}" ${a.id === sel ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}`;
}
function cxItemRow(i, it = {}) {
  return `<div class="cx-item" data-cx-item="${i}"><input class="input" name="desc_${i}" maxlength="120" placeholder="What was bought, e.g. Drinks for rehearsal" value="${esc(str(it.desc))}" aria-label="What was bought">
    <input class="input" name="date_${i}" type="date" value="${esc(str(it.date))}" aria-label="Date on the receipt"><input class="input num" name="amt_${i}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${it.amount ? esc(String(it.amount)) : ''}" aria-label="Amount in RM"></div>`;
}
function cxForm(c) {
  if (!cxCanClaim()) return;
  if (isCrew() && !S.data.activities.length) return toast('Your event isn’t loaded yet. Try again in a moment.', true);
  const items = c ? arr(c.items) : [{}];
  S.cxFiles = [];
  openModal(`${modalHead(c ? 'Fix the claim' : 'New claim')}
    <form data-form="cx-save" data-id="${c ? esc(c.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="cx-act">For</label><select class="input" id="cx-act" name="act">${cxActChoices(c ? c.activityId : (isCrew() && S.data.activities[0] ? S.data.activities[0].id : ''))}</select></div>
      <div class="field full"><label for="cx-title">Title<span class="req">*</span></label><input class="input" id="cx-title" name="title" maxlength="120" value="${esc(c ? c.title : '')}" placeholder="e.g. Rehearsal snacks and props"></div>
      <div class="field full"><label>What you spent<span class="req">*</span></label><div class="cx-items-ed" data-cx-items>${items.map((it, i) => cxItemRow(i, it)).join('')}</div>
        <button type="button" class="btn btn-subtle btn-sm" data-act="cx-additem" style="margin-top:6px">${ic('plus', 13)} Another item</button><span class="help">One line per receipt or item; up to ${CX_MAX_ITEMS}.</span></div>
      <div class="field"><label for="cx-pay">Pay me by</label><select class="input" id="cx-pay" name="payBy"><option value="cash" ${!c || c.payBy !== 'transfer' ? 'selected' : ''}>Cash</option><option value="transfer" ${c && c.payBy === 'transfer' ? 'selected' : ''}>Bank transfer</option></select><span class="help">Don’t type account numbers here: the Treasurer will ask.</span></div>
      <div class="field"><label for="cx-note">Note</label><input class="input" id="cx-note" name="payNote" maxlength="200" value="${esc(c ? str(c.payNote) : '')}" placeholder="Anything the Treasurer should know"></div>
      <div class="field full"><label for="cx-files">Receipt photos${c ? ' (add more)' : '<span class="req">*</span>'}</label><input class="input" id="cx-files" type="file" accept="image/*,application/pdf,.pdf" multiple data-change="cx-files">
        <span class="help" data-cx-filecount>${c ? `${arr(c.receipts).length} kept. ` : ''}Up to ${CX_MAX_RECEIPTS} photos or PDF invoices. The Hub reads each one and fills in the shop, date and amount for you to check.</span>
        <div class="cx-reads" data-cx-reads></div></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${c ? 'Submit again' : 'Submit the claim'}</button></div></form>`);
}
Object.assign(CHANGES, {
  async 'cx-files'(el) {
    const files = [...(el.files || [])].slice(0, CX_MAX_RECEIPTS);
    const note = document.querySelector('[data-cx-filecount]'), box = document.querySelector('[data-cx-reads]');
    S.cxFiles = [];
    if (box) box.innerHTML = '';
    for (let k = 0; k < files.length; k++) {
      const f = files[k];
      if (note) note.textContent = `Reading ${files.length > 1 ? `receipt ${k + 1} of ${files.length}` : 'the receipt'}… (the first time takes longer: the reader is downloaded once)`;
      try {
        const prep = await cxPrepare(f);
        let read = null;
        try { read = cxParse(prep.text || await cxOcr(prep.canvas)); } catch (_) { read = null; }
        const enc = { ...prep.enc, read: read ? { vendor: read.vendor, date: read.date, total: read.total, items: read.items.length } : null, _items: read ? read.items : [] };
        S.cxFiles.push(enc);
        cxFillFromRead(read, S.cxFiles.length - 1);
        if (box) box.insertAdjacentHTML('beforeend', cxReadLine(f.name, read, S.cxFiles.length - 1));
      } catch (e) { toast(`${f.name}: ${e.message}`, true); }
    }
    if (note) note.textContent = `${S.cxFiles.length} receipt${S.cxFiles.length === 1 ? '' : 's'} ready. Check what was filled in.`;
  },
});
Object.assign(FORMS, {
  async 'cx-save'(form, fd, btn) {
    const old = form.dataset.id ? cxById(form.dataset.id) : null;
    if (old && !cxEditable(old)) return formErr(form, 'This claim can’t be changed now.');
    const act = val(fd, 'act'), title = val(fd, 'title').replace(/\s+/g, ' ').slice(0, 120);
    if (isCrew() && !act) return formErr(form, 'Choose your event.');
    if (title.length < 3) return formErr(form, 'Give the claim a title.');
    const items = [];
    for (let i = 0; i < CX_MAX_ITEMS; i++) {
      if (!form.querySelector(`[name="desc_${i}"]`)) break;
      const desc = val(fd, 'desc_' + i).replace(/\s+/g, ' ').slice(0, 120), date = val(fd, 'date_' + i), amt = Math.round(num(val(fd, 'amt_' + i)) * 100) / 100;
      if (!desc && !amt) continue;
      if (!desc) return formErr(form, `Say what item ${i + 1} was.`);
      if (!(amt > 0) || amt > 50000) return formErr(form, `Type the amount for “${desc}”.`);
      if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayStr())) return formErr(form, `The date for “${desc}” can’t be later than today.`);
      items.push({ desc, date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '', amount: amt });
    }
    if (!items.length) return formErr(form, 'Add what you spent: at least one item with its amount.');
    const files = S.cxFiles || [], kept = old ? arr(old.receipts) : [];
    if (!kept.length && !files.length) return formErr(form, 'Add a photo of each receipt.');
    if (kept.length + files.length > CX_MAX_RECEIPTS) return formErr(form, `Up to ${CX_MAX_RECEIPTS} receipt photos for one claim.`);
    const id = old ? old.id : Backend.newId('claims'), t = now(), total = items.reduce((s, i) => s + cxSen(i.amount), 0) / 100;
    const recs = files.map(f => ({ id: Backend.newId('claims'), ...f }));
    const receipts = [...kept, ...recs.map(r => ({ id: r.id, name: r.name, w: r.w, h: r.h, bytes: r.bytes, ...(r.read ? { read: r.read } : {}) }))];
    const base = { activityId: act, title, items, total, payBy: val(fd, 'payBy') === 'transfer' ? 'transfer' : 'cash', payNote: val(fd, 'payNote').replace(/\s+/g, ' ').slice(0, 200), receipts, updatedAt: t };
    const data = old ? { ...base, status: 'submitted', returned: null, history: cxHist(old, 'Submitted again') }
      : { ...base, status: 'submitted', claimantUid: S.me.uid, claimantName: str(S.me.name).slice(0, 120), claimantRole: cxMyRole(), steps: {}, returned: null, paid: null, drive: null, history: cxHist(null, 'Submitted'), createdAt: t };
    const c = old ? { ...old, ...data } : { id, ...data };
    const ops = [
      old ? { op: 'update', col: 'claims', id, data } : { op: 'set', col: 'claims', id, data },
      ...recs.map(r => ({ op: 'set', col: `claims/${id}/receipts`, id: r.id, data: { type: r.type, data: r.data, w: r.w, h: r.h, name: r.name, at: t } })),
      ...noteOps(cxNotifyTo(c, 'submitted'), `Claim to check: ${title}`, `${c.claimantName}: RM ${money(total)}${act ? ' for ' + cxActTitle(c) : ''}.`, { view: 'claim', id }),
    ];
    await withBusy(btn, async () => {
      try { await Backend.batch(ops); S.cxFiles = []; closeModal(); toast(old ? 'Submitted again' : 'Claim submitted'); cxOpen(id); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'cx-return'(form, fd, btn) {
    const c = cxById(form.dataset.id); if (!c || !cxCanAct(c)) return formErr(form, 'You can’t return this claim now.');
    const note = val(fd, 'note').replace(/\s+/g, ' ').slice(0, 300);
    if (note.length < 3) return formErr(form, 'Say what needs fixing.');
    const data = { status: 'returned', steps: {}, returned: { by: S.me.uid, name: str(S.me.name).slice(0, 120), at: now(), note, from: c.status }, history: cxHist(c, 'Returned', note), updatedAt: now() };
    await withBusy(btn, async () => {
      try { await Backend.batch([{ op: 'update', col: 'claims', id: c.id, data }, ...noteOps(cxTell(c), `Claim returned: ${c.title}`, note, { view: 'claim', id: c.id })]); closeModal(); toast('Returned'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'cx-pay'(form, fd, btn) {
    const c = cxById(form.dataset.id); if (!c || !cxCanPay(c)) return formErr(form, 'This claim can’t be paid now.');
    const date = val(fd, 'date'), cash = val(fd, 'cash'), method = val(fd, 'method') === 'transfer' ? 'transfer' : 'cash', ref = val(fd, 'ref').replace(/\s+/g, ' ').slice(0, 60);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayStr()) return formErr(form, 'Pick the date it was paid (not later than today).');
    if (!acctCash().some(a => a.code === cash)) return formErr(form, 'Choose the cash or bank account it was paid from.');
    const sen = cxTotalSen(c), lines = [];
    if (c.activityId) lines.push({ account: CX_ACCT, debit: sen / 100, credit: 0, note: `Claim: ${c.title}`.slice(0, 120) });
    else arr(c.items).forEach(i => lines.push({ account: acctGuess(i.desc, 'expense'), debit: cxSen(i.amount) / 100, credit: 0, note: str(i.desc).slice(0, 120) }));
    lines.push({ account: cash, debit: 0, credit: sen / 100, note: `Paid to ${c.claimantName}`.slice(0, 120) });
    const jid = Backend.newId('journal'), jref = acctNextRef(), t = now();
    const entry = acctNewEntry({ date, memo: `Claim: ${c.title} (${c.claimantName})`.slice(0, 300), lines, ref: jref, source: { kind: 'claim', id: c.id, title: str(c.title).slice(0, 150) } });
    const paid = { at: t, by: S.me.uid, name: str(S.me.name).slice(0, 120), date, account: cash, method, ref, journalId: jid };
    const ops = [...cxAcctOps(), { op: 'set', col: 'journal', id: jid, data: entry },
      { op: 'update', col: 'claims', id: c.id, data: { status: 'paid', paid, history: cxHist(c, `Paid (${jref})`, ref), updatedAt: t } },
      ...noteOps(cxTell(c), `Claim paid: ${c.title}`, `RM ${money(sen / 100)} paid by ${method === 'transfer' ? 'bank transfer' : 'cash'} on ${fmtDate(date)}.`, { view: 'claim', id: c.id })];
    await withBusy(btn, async () => {
      try { await Backend.batch(ops); closeModal(); toast(`Paid and posted as ${jref}`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
// The clearing account for activities' claims is added to a saved chart that doesn't have it yet.
function cxAcctOps() {
  if (acctKnown(CX_ACCT)) return [];
  const s = S.data.accounts;
  if (!s || !Array.isArray(s.accounts) || !s.accounts.length) return [];   // the default chart has it
  return [{ op: 'update', col: 'settings', id: 'accounts', data: { accounts: [...s.accounts, { code: CX_ACCT, name: 'Claims paid, to post with their activity', type: 'asset', cash: false }], updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name } }];
}
Object.assign(ACTS, {
  'cx-tab': (d) => { S.cxTab = d.tab; render(); },
  'cx-open': (d) => cxOpen(d.id),
  'cx-back': () => { S.view = 'claims'; render(); },
  'cx-new': () => cxForm(null),
  'cx-edit': (d) => cxForm(cxById(d.id)),
  'cx-additem': () => {
    const box = document.querySelector('[data-cx-items]'); if (!box) return;
    const n = box.querySelectorAll('[data-cx-item]').length;
    if (n >= CX_MAX_ITEMS) return toast(`Up to ${CX_MAX_ITEMS} items.`, true);
    box.insertAdjacentHTML('beforeend', cxItemRow(n)); box.querySelector(`[name="desc_${n}"]`).focus();
  },
  async 'cx-step'(d, el) {
    const c = cxById(d.id), act = cxCanAct(c); if (!act) return;
    const next = act === 'check' ? 'checked' : act === 'endorse' ? 'endorsed' : 'approved';
    const steps = { ...(c.steps || {}), [next]: { by: S.me.uid, name: str(S.me.name).slice(0, 120), at: now() } };
    const what = act === 'check' ? 'Checked: receipts match' : act === 'endorse' ? `Approved (${myRole()})` : 'Approved (Advisor)';
    await withBusy(el, async () => {
      try { await Backend.batch([{ op: 'update', col: 'claims', id: c.id, data: { status: next, steps, history: cxHist(c, what), updatedAt: now() } },
        ...noteOps(cxNotifyTo(c, next), next === 'approved' ? `Claim approved: ${c.title}` : `Claim to approve: ${c.title}`, `${c.claimantName}: RM ${money(cxTotalSen(c) / 100)}.`, { view: 'claim', id: c.id })]); toast(what); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  'cx-return': (d) => {
    const c = cxById(d.id); if (!c || !cxCanAct(c)) return;
    openModal(`${modalHead('Return the claim')}<form data-form="cx-return" data-id="${esc(c.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="cx-rnote">What needs fixing<span class="req">*</span></label><textarea class="input" id="cx-rnote" name="note" rows="3" maxlength="300" placeholder="e.g. The receipt for the drinks is missing"></textarea></div>
      <div class="form-error full" data-err hidden></div></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Return</button></div></form>`);
  },
  'cx-pay': (d) => {
    const c = cxById(d.id); if (!c || !cxCanPay(c)) return;
    const cash = acctCash();
    openModal(`${modalHead('Pay the claim')}<form data-form="cx-pay" data-id="${esc(c.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="margin:0"><b>RM ${money(cxTotalSen(c) / 100)}</b> to ${esc(c.claimantName)} (asked for ${c.payBy === 'transfer' ? 'a bank transfer' : 'cash'}). It is posted to the club accounts: ${c.activityId ? `held as <i>Claims paid, to post with their activity</i> until <b>${esc(cxActTitle(c))}</b> is posted` : 'as a club expense'}.</p>
      <div class="field"><label for="cx-pdate">Paid on</label><input class="input" id="cx-pdate" name="date" type="date" value="${todayStr()}" max="${todayStr()}"></div>
      <div class="field"><label for="cx-pcash">From</label><select class="input" id="cx-pcash" name="cash">${cash.map(a => `<option value="${esc(a.code)}" ${a.code === (c.payBy === 'transfer' ? '1010' : '1000') ? 'selected' : ''}>${esc(a.code)} ${esc(a.name)}</option>`).join('')}</select></div>
      <div class="field"><label for="cx-pmethod">How</label><select class="input" id="cx-pmethod" name="method"><option value="cash" ${c.payBy !== 'transfer' ? 'selected' : ''}>Cash</option><option value="transfer" ${c.payBy === 'transfer' ? 'selected' : ''}>Bank transfer</option></select></div>
      <div class="field"><label for="cx-pref">Reference</label><input class="input" id="cx-pref" name="ref" maxlength="60" placeholder="Transfer reference or voucher number"></div>
      <div class="form-error full" data-err hidden></div></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Pay and post</button></div></form>`);
  },
  async 'cx-withdraw'(d) {
    const c = cxById(d.id); if (!c || !cxMine(c)) return;
    if (!(await confirmDialog({ title: 'Withdraw the claim?', confirm: 'Withdraw', danger: true, body: 'It stays in the list as withdrawn. You can make a new claim later.' }))) return;
    try { await Backend.updateDoc('claims', c.id, { status: 'withdrawn', history: cxHist(c, 'Withdrawn'), updatedAt: now() }); toast('Withdrawn'); } catch (e) { toast(friendlyError(e), true); }
  },
  'cx-rec': (d) => {
    const r = ((S.cxRec || {})[d.id] || []).find(x => x.id === d.rid); if (!r) return;
    openModal(`${modalHead(esc(r.name || 'Receipt'))}<div class="modal-body clq-center"><img class="cx-big" alt="${esc(r.name || 'Receipt')}" src="data:${esc(r.type)};base64,${r.data}"></div>`, { wide: true });
  },
  'cx-print': async (d) => {
    const c = cxById(d.id); if (!c) return;
    openPrintPreview(await cxPrintHtml(c), { title: 'Claim form' });
  },
  async 'cx-drive'(d, el) {
    const c = cxById(d.id); if (!c) return;
    await withBusy(el, async () => {
      try {
        const html = await cxPrintHtml(c), blob = await dsHtmlPdf(html, `Claim - ${c.title}`);
        const name = `${str(c.paid ? c.paid.date : toDateStr(new Date(num(c.createdAt))))} Claim - ${str(c.title).replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60)} - ${str(c.claimantName).slice(0, 40)}.pdf`;
        const file = new File([blob], name, { type: 'application/pdf' });
        DS_TYPE_FOLDER.claims = 'Claims';   // (q-docshare.js loads after this file: set here, not at load)
        const dest = await dsDest({ type: 'claims', body: { date: c.paid ? c.paid.date : '' }, createdAt: c.createdAt });
        const job = { id: 'dj' + (++DRIVE.seq), actId: '', docId: '', uid: driveMeUid(), file, origName: name, size: file.size, mime: 'application/pdf', kind: 'doc', name, n: 0, sent: 0, state: 'queued', msg: '', session: '', result: null, cancel: false, poster: true, dest,
          record: async (j) => { const res = j.result || {}, id = str(res.id); const drive = { id, name: str(res.name) || name, url: driveSafeUrl(res.webViewLink) || `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`, at: now() };
            await Backend.updateDoc('claims', c.id, { drive, updatedAt: now() }); return drive; } };
        DRIVE.jobs.push(job); scheduleRender(); driveRun();
        toast('Saving the claim form and its receipts to Drive…');
      } catch (e) { toast(e && e.message ? e.message : friendlyError(e), true); }
    });
  },
});

/* ---------------- the claim form (print, PDF, Drive) ---------------- */
async function cxPrintHtml(c) {
  let recs = (S.cxRec || {})[c.id];
  if (!recs) { try { recs = await Backend.query(`claims/${c.id}/receipts`, []); } catch (_) { recs = []; } }
  const s = c.steps || {}, { checkRole, endorseRole } = cxStepRoles(c), a = c.activityId ? actById(c.activityId) : null;
  const sign = (label, x) => `<tr><td class="b" style="width:30%">${P(label)}</td><td>${x ? P(x.name) : ''}</td><td style="width:22%">${x ? P(fmtDate(toDateStr(new Date(num(x.at))))) : ''}</td></tr>`;
  const sheet1 = `<h1 class="t">CLAIM FORM</h1>
    <table class="f"><tr><td class="b" style="width:30%">Club &amp; Society</td><td>${P(CLUB_FULL)}</td></tr>
      <tr><td class="b">Claimed by</td><td>${P(c.claimantName)}${c.claimantRole ? ` (${P(c.claimantRole === 'crew' ? 'event crew' : c.claimantRole)})` : ''}</td></tr>
      <tr><td class="b">For</td><td>${P(a ? a.title : cxActTitle(c))}</td></tr><tr><td class="b">Claim</td><td>${P(c.title)}</td></tr>
      <tr><td class="b">Submitted</td><td>${P(fmtDate(toDateStr(new Date(num(c.createdAt)))))}</td></tr><tr><td class="b">Pay by</td><td>${c.payBy === 'transfer' ? 'Bank transfer' : 'Cash'}${c.payNote ? ' · ' + P(c.payNote) : ''}</td></tr></table>
    <table class="f"><tr><td class="b">No.</td><td class="b">Item</td><td class="b">Date</td><td class="b" style="text-align:right">Amount (RM)</td></tr>
      ${arr(c.items).map((i, k) => `<tr><td style="width:8%">${k + 1}</td><td>${P(i.desc)}</td><td style="width:20%">${i.date ? P(fmtDate(i.date)) : ''}</td><td style="width:20%;text-align:right">${money(num(i.amount))}</td></tr>`).join('')}
      <tr><td colspan="3" class="b" style="text-align:right">Total</td><td class="b" style="text-align:right">${money(cxTotalSen(c) / 100)}</td></tr></table>
    <table class="f"><tr><td class="b" colspan="3">Checks and approvals</td></tr>${sign(`Checked by the ${checkRole}`, s.checked)}${sign(`Approved by the ${endorseRole}`, s.endorsed)}${sign('Approved by the Advisor', s.approved)}
      ${c.paid ? `<tr><td class="b">Paid</td><td>${P(c.paid.name)} · ${c.paid.method === 'transfer' ? 'bank transfer' : 'cash'}${c.paid.ref ? ' · ref ' + P(c.paid.ref) : ''}</td><td>${P(fmtDate(c.paid.date))}</td></tr>` : ''}</table>
    <p class="sm">${arr(recs).length} receipt${arr(recs).length === 1 ? '' : 's'} attached.</p>`;
  const recSheets = arr(recs).map((r, k) => `<h2 class="part">Receipt ${k + 1}${r.name ? ': ' + P(r.name) : ''}</h2><img alt="Receipt ${k + 1}" style="max-width:100%;max-height:235mm;display:block;margin:0 auto" src="data:${P(r.type)};base64,${r.data}">`);
  return printShell(`Claim - ${c.title}`, [sheet1, ...recSheets], { watermark: c.status !== 'paid' && c.status !== 'approved' });
}

/* ---------------- the activity: budget against claims ---------------- */
const cxFor = (actId) => cxAll().filter(c => c.activityId === actId && c.status !== 'withdrawn');
// What has been paid through claims for an activity (sen), and not voided in the journal: c-accounts.js takes it from 1150.
function cxPaidSen(actId) {
  return cxFor(actId).filter(c => c.status === 'paid' && c.paid && S.data.journal.some(j => j.id === c.paid.journalId && j.status !== 'void')).reduce((s, c) => s + cxTotalSen(c), 0);
}
HOOKS.actCards.push((a, tab) => {
  if (tab !== 'overview' || !a || !S.me || isClubMember() || isFormer()) return '';
  const list = cxFor(a.id).filter(c => cxStaff() || cxMine(c));
  const prop = typeof actProposal === 'function' ? actProposal(a) : null, budget = prop ? financeTotals(prop.finance || {}).exp : 0;
  if (!list.length && !budget && !cxCanClaim()) return '';
  const paid = list.filter(c => c.status === 'paid').reduce((s, c) => s + cxTotalSen(c), 0), waiting = list.filter(c => !['paid', 'returned'].includes(c.status)).reduce((s, c) => s + cxTotalSen(c), 0);
  const left = budget ? Math.round(budget * 100) - paid - waiting : 0;
  return `<div class="card" style="margin-top:16px" data-cx-card><div class="card-head"><div><h3>Claims</h3><div class="sub">${budget ? `Budget (proposal Part C) RM ${money(budget)} · ` : ''}paid RM ${money(paid / 100)} · waiting RM ${money(waiting / 100)}${budget ? ` · <b class="${left < 0 ? 'bad' : ''}">${left < 0 ? 'over by' : 'left'} RM ${money(Math.abs(left) / 100)}</b>` : ''}</div></div>
    ${cxCanClaim() ? `<button class="btn btn-ghost btn-sm" data-act="cx-new-for" data-id="${esc(a.id)}">${ic('plus', 14)} Claim</button>` : ''}</div>
    ${list.length ? `<div class="list">${list.slice(0, 6).map(cxRow).join('')}</div>` : ''}</div>`;
});
ACTS['cx-new-for'] = (d) => { cxForm(null); const s = document.getElementById('cx-act'); if (s) s.value = d.id; };

/* ---------------- demo: three claims at different steps ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, put } = ctx, P_ = (r) => ctx.people.find(p => p.role === r) || ctx.people[0];
  const pub = P_('Publicity Exco'), tre = P_('Treasurer'), pres = P_('President');
  const recImg = (() => { try { const cv = document.createElement('canvas'); cv.width = 600; cv.height = 800; const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 800); g.fillStyle = '#222'; g.font = '28px sans-serif'; g.fillText('RECEIPT', 220, 80); g.font = '22px sans-serif'; ['Mineral water x 2 ctn  RM 24.00', 'Snacks              RM 18.50', 'TOTAL               RM 42.50'].forEach((l, i) => g.fillText(l, 60, 180 + i * 50)); const u = cv.toDataURL('image/jpeg', 0.7); return u.slice(u.indexOf(',') + 1); } catch (_) { return ''; } })();
  const mk = (id, o) => put('claims', id, { activityId: '', payBy: 'cash', payNote: '', receipts: [{ id: id + '-r1', name: 'receipt.jpg', w: 600, h: 800, bytes: 30000 }], steps: {}, returned: null, paid: null, drive: null, createdAt: t - 3 * D, updatedAt: t - D, ...o });
  mk('cx-demo-1', { activityId: 'act-openmic', title: 'Rehearsal drinks and snacks', items: [{ desc: 'Mineral water (2 cartons)', date: toDateStr(new Date(t - 4 * D)), amount: 24 }, { desc: 'Snacks', date: toDateStr(new Date(t - 4 * D)), amount: 18.5 }], total: 42.5,
    status: 'submitted', claimantUid: pub.uid, claimantName: pub.name, claimantRole: 'Publicity Exco', history: [{ at: t - 3 * D, by: pub.uid, name: pub.name, what: 'Submitted', note: '' }] });
  mk('cx-demo-2', { activityId: 'act-openmic', title: 'Printing posters', items: [{ desc: 'A3 colour posters x 10', date: toDateStr(new Date(t - 6 * D)), amount: 30 }], total: 30, payBy: 'transfer',
    status: 'checked', claimantUid: tre.uid, claimantName: tre.name, claimantRole: 'Treasurer', steps: { checked: { by: pres.uid, name: pres.name, at: t - 2 * D } },   // the Treasurer's own claim: checked by the President, now for the Vice President
    history: [{ at: t - 5 * D, by: tre.uid, name: tre.name, what: 'Submitted', note: '' }, { at: t - 2 * D, by: pres.uid, name: pres.name, what: 'Checked: receipts match', note: '' }] });
  if (recImg) { put('claims/clm-demo-1/receipts', 'cx-demo-1-r1', { type: 'image/jpeg', data: recImg, w: 600, h: 800, name: 'receipt.jpg', at: t - 3 * D }); put('claims/clm-demo-2/receipts', 'cx-demo-2-r1', { type: 'image/jpeg', data: recImg, w: 600, h: 800, name: 'receipt.jpg', at: t - 5 * D }); }
});

/* ---------------- reading receipts and invoices (since 7.1): free, on the phone ----------------
   A photo is read by Tesseract.js (text recognition in the browser, English; downloaded once from jsDelivr, then kept by
   the browser); a PDF e-invoice gives its text directly (pdf.js), or is read like a photo if it's a scan. cxParse finds the
   shop, the date (day first, as in Malaysia), the total (Grand total / Total / Jumlah …, never Subtotal, Cash, Change …)
   and the item lines. The claim's items are filled in for the person to check; what was read is kept with the receipt
   (receipts[i].read) so the Treasurer sees whether the receipts add up to the claim. Nothing leaves the phone. */
const CX_OCR_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
let cxWorker = null;
async function cxOcr(canvas) {
  if (!canvas) return '';
  if (typeof Tesseract === 'undefined') { try { await loadScript(CX_OCR_URL); } catch (_) { throw new Error('Couldn’t load the receipt reader. Check the connection, or type the amounts in.'); } }
  if (!cxWorker) cxWorker = await Tesseract.createWorker('eng');
  const r = await cxWorker.recognize(canvas);
  return str(r && r.data && r.data.text);
}
// A canvas made for reading (grey, larger contrast) from a picture.
function cxReadCanvas(src, sw, sh) {
  const k = Math.min(1, 1800 / Math.max(sw, sh)), w = Math.round(sw * k), h = Math.round(sh * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(src, 0, 0, w, h);
  try { const im = g.getImageData(0, 0, w, h), d = im.data; for (let i = 0; i < d.length; i += 4) { let v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; v = Math.max(0, Math.min(255, (v - 128) * 1.35 + 128)); d[i] = d[i + 1] = d[i + 2] = v; } g.putImageData(im, 0, 0); } catch (_) {}
  return cv;
}
// A file → { enc (the picture kept in the Hub), canvas (to read), text (a PDF's own text) }.
async function cxPrepare(file) {
  const pdf = /pdf$/i.test(file.type || '') || /\.pdf$/i.test(file.name || '');
  if (!pdf) {
    const enc = await cxEncode(file);
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('That photo couldn’t be opened.')); im.src = 'data:' + enc.type + ';base64,' + enc.data; });
    return { enc, canvas: cxReadCanvas(img, img.naturalWidth, img.naturalHeight), text: '' };
  }
  if (file.size > 20 * 1024 * 1024) throw new Error('That PDF is over 20 MB.');
  if (typeof pdfjsLib === 'undefined') { try { await loadScript(CAL_PDF_URL); } catch (_) { throw new Error('Couldn’t load the PDF reader. Check the connection, or add a photo of the invoice.'); } }
  pdfjsLib.GlobalWorkerOptions.workerSrc = CAL_PDF_WORKER;
  let doc;
  try { doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise; }
  catch (e) { throw new Error(/password/i.test(String(e && e.name)) ? 'That PDF is password-protected. Save a copy without the password.' : 'That PDF couldn’t be opened.'); }
  const page = await doc.getPage(1);
  // its text, line by line (items grouped by their height on the page)
  const tc = await page.getTextContent(), rows = new Map();
  tc.items.forEach(it => { const y = Math.round(it.transform[5] / 3); const r = rows.get(y) || []; r.push([it.transform[4], it.str]); rows.set(y, r); });
  const text = [...rows.entries()].sort((x, y) => y[0] - x[0]).map(([, r]) => r.sort((a, b) => a[0] - b[0]).map(z => z[1]).join(' ')).join('\n');
  // the first page as a picture, to keep with the claim
  const v1 = page.getViewport({ scale: 1 }), sc = Math.min(3, 1600 / Math.max(v1.width, v1.height)), vp = page.getViewport({ scale: sc });
  const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  const enc = await cxEncode(new File([blob], str(file.name).replace(/\.pdf$/i, '') + '.png', { type: 'image/png' }));
  enc.name = str(file.name).slice(0, 80);
  return { enc, canvas: text.replace(/\s/g, '').length >= 20 ? null : cxReadCanvas(cv, cv.width, cv.height), text: text.replace(/\s/g, '').length >= 20 ? text : '' };
}
const CX_MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, ogo: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dis: 12 };
const cxPad = (n) => String(n).padStart(2, '0');
function cxDateOk(y, m, d) {
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const s = `${y}-${cxPad(m)}-${cxPad(d)}`, dt = new Date(s + 'T00:00:00');
  if (isNaN(dt) || dt.getDate() !== d) return '';
  const age = (Date.now() - dt.getTime()) / 864e5;
  return age >= -1 && age <= 400 ? s : '';
}
// Text read from a receipt or invoice → { vendor, date, total, items: [{ desc, amount }] }.
function cxParse(raw) {
  const fix = (l) => l.replace(/(?<=[A-Za-z])0(?=[A-Za-z])/g, 'O').replace(/\bTOTA[1lI]\b/gi, 'TOTAL').replace(/(?<=\d)[oO]|[oO](?=\d)/g, '0').replace(/(?<=\d)[lI|]|[lI|](?=\d{2}\b)/g, '1').replace(/(\d)\s*[,.]\s*(\d{2})(?!\d)/g, '$1.$2');
  const lines = str(raw).split(/\r?\n/).map(l => fix(l.replace(/\s+/g, ' ').trim())).filter(l => l.length > 1);
  const amts = (l) => [...l.matchAll(/(?:RM|MYR)?\s*(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})(?!\d)/gi)].map(m => Number(m[1].replace(/,/g, '') + '.' + m[2]));
  const NOT = /\b(sub\s*-?\s*total|total\s*(qty|quantity|items?|disc\w*|savings?|tax|sst|gst|rounding)|rounding|cash|tunai|change|baki|tender\w*|paid|card|visa|master\w*|debit|credit|points?|bal(ance)?|deposit|service\s*tax\s*\d|sst\s*\d|gst\s*\d)\b/i;
  const TOTAL = /\b(grand\s*total|jumlah\s*besar|net\s*(total|amount|payable)|total\s*(amount|due|payable|incl\w*|rm|\(rm\)|\(myr\)|myr)?|jumlah|amount\s*(due|payable)|to\s*pay|bayaran)\b/i;
  const STRONG = /\b(grand\s*total|jumlah\s*besar|net\s*(total|amount|payable)|amount\s*(due|payable)|total\s*(amount|due|payable))\b/i;
  // the total
  let total = 0;
  const cand = lines.map((l, i) => ({ l, i, a: amts(l) })).filter(x => TOTAL.test(x.l) && !NOT.test(x.l));
  const take = (x) => (x.a.length ? x.a[x.a.length - 1] : (amts(lines[x.i + 1] || '')[0] || 0));
  const strong = cand.filter(x => STRONG.test(x.l)).map(take).filter(v => v > 0);
  const plain = cand.map(take).filter(v => v > 0);
  if (strong.length) total = strong[strong.length - 1];
  else if (plain.length) total = Math.max(...plain);
  else { const all = lines.filter(l => !NOT.test(l)).flatMap(amts).filter(v => v > 0 && v < 100000); total = all.length ? Math.max(...all) : 0; }
  // the date (day first; or year first; or with a month name)
  let date = '';
  for (const l of lines) {
    let m = l.match(/\b(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/);
    if (m && (date = cxDateOk(+m[1], +m[2], +m[3]))) break;
    m = l.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
    if (m) { date = cxDateOk(+m[3], +m[2], +m[1]) || (+m[2] > 12 ? cxDateOk(+m[3], +m[1], +m[2]) : ''); if (date) break; }
    m = l.match(/\b(\d{1,2})\s*[-\s]?\s*(jan|feb|mar|apr|may|mei|jun|jul|aug|ogo|sep|oct|okt|nov|dec|dis)[a-z]*\.?\s*[-\s,]?\s*(\d{2,4})\b/i);
    if (m && (date = cxDateOk(+m[3], CX_MON[m[2].toLowerCase().slice(0, 3)], +m[1]))) break;
  }
  // the shop: the first name-like line at the top
  const HEAD = /^(tax\s*invoice|invoice|receipt|resit|official\s*receipt|cash\s*(sale|bill)|bill|welcome|thank|simplified|e-?invoice|order|table|date|tarikh|no\.?\b)/i;
  const vendor = (lines.slice(0, 6).find(l => /[a-z]{3}/i.test(l) && !HEAD.test(l) && !/\d{5,}|tel|fax|@|www\.|https?:/i.test(l) && amts(l).length === 0) || '').replace(/[^\w&'().,\/\- ]+/g, '').trim().slice(0, 60);
  // the item lines: words and one amount at the end
  const items = [];
  lines.forEach(l => {
    if (TOTAL.test(l) || NOT.test(l) || /\b(tel|fax|gst|sst|reg|no\.|date|tarikh|time|masa|cashier|invoice|receipt)\b/i.test(l)) return;
    const a = amts(l); if (!a.length) return;
    const desc = l.replace(/(?:RM|MYR)?\s*\d{1,3}(?:,\d{3})*\.\d{2}(?!\d).*$/i, '').replace(/^[\d\s.x*@-]+/i, '').replace(/\s+\d+\s*[x@*]?\s*$/i, '').trim();
    if (!/[a-z]{3}/i.test(desc) || desc === vendor) return;
    const v = a[a.length - 1]; if (v <= 0 || (total && v > total + 0.001)) return;
    items.push({ desc: desc.slice(0, 120), amount: v });
  });
  const sum = items.reduce((s, x) => s + Math.round(x.amount * 100), 0);
  return { vendor, date, total, items: total && Math.abs(sum - Math.round(total * 100)) <= 5 ? items.slice(0, 15) : [] };
}
// Fill the claim's item rows from what was read: one line per receipt (its total), or its items if asked.
function cxFillFromRead(read, k) {
  if (!read || !read.total) return;
  const box = document.querySelector('[data-cx-items]'); if (!box) return;
  let rows = [...box.querySelectorAll('[data-cx-item]')];
  let row = rows.find(r => !r.querySelector('[name^="desc_"]').value.trim() && !r.querySelector('[name^="amt_"]').value);
  if (!row) { if (rows.length >= CX_MAX_ITEMS) return; box.insertAdjacentHTML('beforeend', cxItemRow(rows.length)); rows = [...box.querySelectorAll('[data-cx-item]')]; row = rows[rows.length - 1]; }
  row.querySelector('[name^="desc_"]').value = read.vendor ? `${read.vendor}${read.items.length === 1 ? ': ' + read.items[0].desc : ''}`.slice(0, 120) : `Receipt ${k + 1}`;
  if (read.date) row.querySelector('[name^="date_"]').value = read.date;
  row.querySelector('[name^="amt_"]').value = read.total.toFixed(2);
  row.dataset.cxFrom = String(k);
}
function cxReadLine(name, read, k) {
  if (!read || !read.total) return `<div class="cx-read bad" data-cx-read="${k}">${ic('alert', 13)} <b>${esc(name)}</b>: couldn’t read the total. Type it in.</div>`;
  return `<div class="cx-read" data-cx-read="${k}">${ic('check', 13)} <b>${esc(name)}</b>: ${read.vendor ? esc(read.vendor) + ' · ' : ''}${read.date ? esc(fmtDate(read.date)) + ' · ' : '<span class="muted">no date found</span> · '}<b>RM ${money(read.total)}</b>${read.items.length > 1 ? ` <button type="button" class="link-btn small" data-act="cx-itemise" data-k="${k}">use its ${read.items.length} items instead</button>` : ''}</div>`;
}
// The receipt's own item lines instead of one line with its total.
ACTS['cx-itemise'] = (d) => {
  const k = Number(d.k), enc = (S.cxFiles || [])[k]; if (!enc || !enc._items) return;
  const box = document.querySelector('[data-cx-items]'); if (!box) return;
  const row = box.querySelector(`[data-cx-from="${k}"]`); if (!row) return;
  const date = row.querySelector('[name^="date_"]').value;
  const fill = (r, it) => { r.querySelector('[name^="desc_"]').value = it.desc; r.querySelector('[name^="date_"]').value = date; r.querySelector('[name^="amt_"]').value = it.amount.toFixed(2); r.dataset.cxFrom = String(k); };
  fill(row, enc._items[0]);
  enc._items.slice(1).forEach(it => { const n = box.querySelectorAll('[data-cx-item]').length; if (n >= CX_MAX_ITEMS) return; box.insertAdjacentHTML('beforeend', cxItemRow(n)); fill(box.querySelector(`[data-cx-item="${n}"]`), it); });
  const btn = document.querySelector(`[data-cx-read="${k}"] [data-act="cx-itemise"]`); if (btn) btn.remove();
};
// The Treasurer's check: do the receipts add up to what is claimed?
function cxReadCheck(c) {
  const rs = arr(c.receipts).filter(r => r.read && r.read.total);
  if (!rs.length) return '';
  const sen = rs.reduce((s, r) => s + Math.round(r.read.total * 100), 0), claimed = cxTotalSen(c), all = rs.length === arr(c.receipts).length;
  const same = Math.abs(sen - claimed) <= 1;
  return `<div class="notice ${same && all ? 'info' : ''}" style="margin-top:12px" data-cx-readcheck>${ic(same && all ? 'check' : 'info', 16)}<div><b>Read from ${all ? 'the' : `${rs.length} of the ${arr(c.receipts).length}`} receipts: RM ${money(sen / 100)}.</b> ${same ? (all ? 'It matches the claim.' : 'Check the others by eye.') : `The claim is RM ${money(claimed / 100)}: ${claimed > sen ? 'RM ' + money((claimed - sen) / 100) + ' more' : 'RM ' + money((sen - claimed) / 100) + ' less'} than read. Check the receipts.`} <span class="muted">(Read automatically; it can be wrong.)</span></div></div>`;
}
