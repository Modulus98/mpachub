/* =====================================================================
   CASH ADVANCES (module "adv", since 8.0): cash someone took for the club before it was recorded (from the cash box,
   the bank or the Student Affairs fund). The Treasurer (or an Advisor) records who took how much, when, from where and
   for what: it is posted at once (Dr 1160 Cash advances to members, Cr the cash account). Later the person hands in what
   they spent, with receipt photos (or the Treasurer does it for them), and returns the change; the Treasurer settles it,
   in one go or in parts. Settling posts the spending (an activity's to 1150, cleared when the activity is posted, as for
   claims; a club expense to its expense account), the change back into cash, and clears 1160. If they spent more than
   they took, the extra is paid to them in the same settlement.
     advances/{id} = { personName, personEmail, personUid, personRole, activityId, purpose, amount, takenOn, account, status:
       open|settled|void, journalId, recordedBy, recordedByName, items: [{ desc, date, amount, by, byName, at }] (handed in,
       not settled yet), receipts: [{ id, name, w, h, bytes, read }], settlements: [{ at, by, byName, date, spent, returned,
       extra, cleared, account, journalId, items }], voidReason, history, createdAt, updatedAt }
     advances/{id}/receipts/{rid}: receipt photos.  Rules: src/rules/44-advances.rules.
   ===================================================================== */
const ADV_ACCT = '1160', ADV_OVERDUE_DAYS = 14, ADV_MAX_RECEIPTS = 12;
HOOKS.data.advances = () => [];
HOOKS.watch.push(({ w, me }) => {
  if (me.type === 'admin' || me.type === 'member') w('advances', 'advances', null, { quiet: true });
  else if (me.type === 'crew' && str(me.email)) w('advances', 'advances', [['personEmail', '==', str(me.email).toLowerCase()]], { quiet: true });
});
const advAll = () => arr(S.data.advances);
const advById = (id) => advAll().find(a => a.id === id) || null;
const advSen = (x) => Math.round(num(x) * 100);
const advCanRecord = () => !!S.me && !S.viewAs && (isAdmin() || myRole() === 'Treasurer');
const advMine = (a) => !!S.me && !!a.personEmail && a.personEmail === str(S.me.email).toLowerCase();
const advCleared = (a) => arr(a.settlements).reduce((t, s) => t + advSen(s.cleared), 0);
const advOutstanding = (a) => Math.max(0, advSen(a.amount) - advCleared(a));   // sen
const advPendingSen = (a) => arr(a.items).reduce((t, i) => t + advSen(i.amount), 0);
const advDays = (a) => Math.floor((Date.now() - new Date(a.takenOn + 'T00:00:00').getTime()) / 864e5);
const advOverdue = (a) => a.status === 'open' && advDays(a) > ADV_OVERDUE_DAYS;
// What an activity spent through cash advances (sen), settled with a live journal entry: c-accounts.js takes it from 1150.
function advSpentSen(actId) {
  return advAll().filter(a => a.activityId === actId && a.status !== 'void').reduce((t, a) => t + arr(a.settlements)
    .filter(s => S.data.journal.some(j => j.id === s.journalId && j.status !== 'void')).reduce((u, s) => u + advSen(s.spent), 0), 0);
}
// To do: the Treasurer settles what's been handed in, and follows up overdue ones; the holder hands in receipts.
const advTodo = () => advAll().filter(a => a.status === 'open' && ((advCanRecord() && (arr(a.items).length || advOverdue(a))) || (advMine(a) && !arr(a.items).length)));
function advOpen(id) { S.advId = id; S.view = 'advance'; advWatchReceipts(id); window.scrollTo(0, 0); render(); }
HOOKS.views.advances = { title: 'Cash advances', render: advRenderList, parent: 'claims' };
HOOKS.views.advance = { title: 'Cash advance', render: advRenderOne, parent: 'claims' };
// The Claims menu item counts these too (and split bills to settle).
(() => { const n = HOOKS.nav.find(x => x.v === 'claims'); if (!n) return; const b = n.badge; n.badge = () => (b ? b() : 0) + advTodo().length + (typeof sbTodo === 'function' ? sbTodo().length : 0); })();

/* ---------------- Claims · Cash advances · Split bills ---------------- */
function mnyTabs(cur) {
  if (!S.me || isClubMember() || isFormer()) return '';
  const tabs = [['claims', 'Claims', typeof cxTodo === 'function' ? cxTodo().length : 0], ['advances', 'Cash advances', advTodo().length], ['splits', 'Split bills', typeof sbTodo === 'function' ? sbTodo().length : 0]];
  return `<div class="seg mny-tabs" role="tablist" aria-label="Money">${tabs.map(([v, l, n]) => `<button class="${cur === v ? 'on' : ''}" data-act="nav" data-view="${v}" role="tab" aria-selected="${cur === v}">${l}${n ? ` <span class="nav-badge">${n}</span>` : ''}</button>`).join('')}</div>`;
}
if (HOOKS.views.claims) { const _cl = HOOKS.views.claims.render; HOOKS.views.claims.render = function () { return mnyTabs('claims') + _cl.apply(this, arguments); }; }

/* ---------------- receipts ---------------- */
const ADV_W = {};
function advWatchReceipts(id) {
  if (ADV_W[id] || !id) return;
  S.advRec = S.advRec || {};
  ADV_W[id] = Backend.watchCol(`advances/${id}/receipts`, (l) => { S.advRec[id] = l; scheduleRender(); }, null, () => { S.advRec[id] = S.advRec[id] || []; scheduleRender(); });
  watchers.push(() => { try { ADV_W[id](); } catch (_) {} delete ADV_W[id]; });
}

/* ---------------- the list ---------------- */
function advRow(a) {
  const out = advOutstanding(a);
  const chip = a.status === 'void' ? '<span class="chip chip-draft plain">Voided</span>' : a.status === 'settled' ? '<span class="chip chip-approved plain">Settled</span>'
    : `<span class="chip ${advOverdue(a) ? 'chip-rejected' : 'chip-pending'} plain">RM ${money(out / 100)} to account for${advOverdue(a) ? ' · overdue' : ''}</span>`;
  const act = a.activityId && typeof actById === 'function' ? actById(a.activityId) : null;
  return `<div class="li" data-adv="${esc(a.id)}"><div class="li-main"><div class="li-title"><button class="link-btn" data-act="adv-open" data-id="${esc(a.id)}">${esc(a.personName)}: RM ${money(num(a.amount))}</button></div>
    <div class="li-sub">${esc(a.purpose)} · ${act ? esc(act.title) + ' · ' : ''}taken ${esc(fmtDate(a.takenOn))}${a.status === 'open' ? ` (${advDays(a)} day${advDays(a) === 1 ? '' : 's'} ago)` : ''}${arr(a.items).length ? ` · RM ${money(advPendingSen(a) / 100)} of receipts handed in` : ''}</div></div>
    <div class="li-side">${chip}</div></div>`;
}
function advRenderList() {
  if (!S.me) return '';
  const tab = S.advTab || 'open', all = advAll().slice().sort((a, b) => str(b.takenOn).localeCompare(str(a.takenOn)) || num(b.createdAt) - num(a.createdAt));
  const sets = { open: all.filter(a => a.status === 'open'), settled: all.filter(a => a.status === 'settled'), void: all.filter(a => a.status === 'void') };
  const outSen = sets.open.reduce((t, a) => t + advOutstanding(a), 0);
  const head = mnyTabs('advances') + pageHead('Cash advances', 'Cash someone took for the club before it was recorded. The Treasurer records it; they hand in the receipts and any change, and the Treasurer settles it into the accounts.',
    advCanRecord() ? `<button class="btn btn-primary" data-act="adv-new">${ic('plus', 16)} Record cash taken</button>` : '');
  const stats = `<div class="agm-stats clm-stats" data-adv-totals><div><b>RM ${money(outSen / 100)}</b><span>still to account for (${sets.open.length})</span></div><div><b>${sets.open.filter(advOverdue).length}</b><span>over ${ADV_OVERDUE_DAYS} days</span></div><div><b>${advTodo().length}</b><span>for you to do</span></div></div>`;
  const list = sets[tab] || [];
  return head + stats + `<div class="seg" style="margin-bottom:12px">${[['open', 'Open'], ['settled', 'Settled'], ['void', 'Voided']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="adv-tab" data-k="${k}">${l} <span class="muted">${sets[k].length}</span></button>`).join('')}</div>
    <div class="card"><div class="list" data-adv-list>${list.length ? list.map(advRow).join('') : emptyState('wallet', tab === 'open' ? 'No cash out' : 'None', advCanRecord() && tab === 'open' ? 'Someone took cash for the club? Press Record cash taken.' : '')}</div></div>`;
}

/* ---------------- one advance ---------------- */
function advRenderOne() {
  const a = advById(S.advId), back = `<button class="btn btn-ghost" data-act="adv-back">${ic('chevL', 16)} Cash advances</button>`;
  if (!a) return mnyTabs('advances') + pageHead('Cash advance', '', back) + `<div class="card"><div class="empty">This advance isn’t here (it may not be yours to see).</div></div>`;
  advWatchReceipts(a.id);
  const out = advOutstanding(a), pend = advPendingSen(a), recs = (S.advRec || {})[a.id];
  const act = a.activityId && typeof actById === 'function' ? actById(a.activityId) : null;
  const canAdd = a.status === 'open' && !S.viewAs && (advCanRecord() || advMine(a));
  const st = a.status === 'void' ? `<span class="chip chip-draft plain" style="margin-left:0">Voided</span> ${esc(a.voidReason || '')}` : a.status === 'settled' ? '<span class="chip chip-approved plain" style="margin-left:0">Settled</span>'
    : `<span class="chip ${advOverdue(a) ? 'chip-rejected' : 'chip-pending'} plain" style="margin-left:0">RM ${money(out / 100)} to account for</span> taken ${advDays(a)} day${advDays(a) === 1 ? '' : 's'} ago`;
  const pending = arr(a.items).length ? `<table class="tbl cx-items"><thead><tr><th>Handed in, not settled yet</th><th>Date</th><th class="num">RM</th></tr></thead><tbody>${arr(a.items).map(i => `<tr><td>${esc(i.desc)} <span class="small muted">· ${esc(i.byName)}</span></td><td>${i.date ? esc(fmtDate(i.date)) : ''}</td><td class="num">${money(num(i.amount))}</td></tr>`).join('')}</tbody>
      <tfoot><tr><th colspan="2">Spent so far</th><th class="num">${money(pend / 100)}</th></tr><tr><th colspan="2">${pend <= out ? 'Change still to return' : 'Spent more than the advance'}</th><th class="num">${money(Math.abs(out - pend) / 100)}</th></tr></tfoot></table>` : `<p class="small muted" style="margin:0">No receipts handed in yet.${advMine(a) ? ' Add what you spent, with the receipts.' : ''}</p>`;
  const setts = arr(a.settlements).length ? `<div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Settled</h3></div></div><div class="list">${arr(a.settlements).map(s => `<div class="li"><div class="li-main"><div class="li-title">${esc(fmtDate(s.date))}: spent RM ${money(num(s.spent))}${num(s.returned) ? `, RM ${money(num(s.returned))} returned` : ''}${num(s.extra) ? `, RM ${money(num(s.extra))} paid to ${esc(a.personName)}` : ''}</div><div class="li-sub">${esc(s.byName)} · ${arr(s.items).map(i => esc(i.desc)).join(', ')}${typeof acctCanView === 'function' && acctCanView() && s.journalId ? ` · <button class="link-btn small" data-act="acct-open-jv" data-id="${esc(s.journalId)}">in the journal</button>` : ''}</div></div></div>`).join('')}</div></div>` : '';
  const btns = [
    canAdd ? `<button class="btn ${advMine(a) ? 'btn-primary' : 'btn-ghost'}" data-act="adv-add" data-id="${esc(a.id)}">${ic('upload', 15)} Hand in receipts</button>` : '',
    a.status === 'open' && advCanRecord() ? `<button class="btn ${pend ? 'btn-primary' : 'btn-ghost'}" data-act="adv-settle" data-id="${esc(a.id)}">${ic('check', 15)} Settle</button>` : '',
    a.status === 'open' && advCanRecord() && !arr(a.settlements).length ? `<button class="btn btn-subtle" data-act="adv-void" data-id="${esc(a.id)}">Void</button>` : '',
    `<button class="btn btn-ghost" data-act="adv-print" data-id="${esc(a.id)}">${ic('printer', 15)} Record</button>`,
  ].filter(Boolean).join('');
  return mnyTabs('advances') + pageHead(`${esc(a.personName)}: RM ${money(num(a.amount))}`, `${esc(a.purpose)}${act ? ` · <button class="link-btn" data-act="open-activity" data-id="${esc(act.id)}">${esc(act.title)}</button>` : ' · club expense'}`, back)
    + `<div class="card"><div class="card-head"><div><h3>Taken ${esc(fmtDate(a.takenOn))} from ${esc(acctInfo(a.account).name)}</h3><div class="sub">${st}</div></div></div>
      <div class="card-body">${pending}${typeof cxReadCheck === 'function' && arr(a.receipts).some(r => r.read) && advCanRecord() ? cxReadCheck({ receipts: a.receipts.filter(r => r.read), items: arr(a.items).concat(...arr(a.settlements).map(s => arr(s.items))) }) : ''}
        <p class="small muted" style="margin:10px 0 0">Recorded by ${esc(a.recordedByName)} · ${esc(fmtStamp(a.createdAt))}${typeof acctCanView === 'function' && acctCanView() && a.journalId ? ` · <button class="link-btn small" data-act="acct-open-jv" data-id="${esc(a.journalId)}">in the journal</button>` : ''}</p>
        <div class="row row-wrap" style="gap:8px;margin-top:14px">${btns}</div></div></div>${setts}
    ${arr(a.receipts).length ? `<div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Receipts</h3><div class="sub">${arr(a.receipts).length} photo${arr(a.receipts).length === 1 ? '' : 's'}</div></div></div><div class="card-body">${recs === undefined ? '<div class="small muted">Loading…</div>' : `<div class="cx-recs">${arr(recs).map(r => `<button class="cx-rec" data-act="adv-rec" data-id="${esc(a.id)}" data-rid="${esc(r.id)}"><img alt="${esc(r.name || 'Receipt')}" src="data:${esc(r.type)};base64,${r.data}"></button>`).join('')}</div>`}</div></div>` : ''}
    <div class="card" style="margin-top:16px"><div class="card-head"><div><h3>History</h3></div></div><div class="list">${arr(a.history).slice().reverse().map(h => `<div class="li"><div class="li-main"><div class="li-title" style="white-space:normal">${esc(h.what)}${h.note ? ': ' + esc(h.note) : ''}</div><div class="li-sub">${esc(h.name)} · ${esc(fmtStamp(h.at))}</div></div></div>`).join('')}</div></div>`;
}
const advHist = (a, what, note = '') => [...arr(a && a.history), { at: now(), by: S.me.uid, name: str(S.me.name).slice(0, 120), what, note: str(note).slice(0, 300) }].slice(-60);

/* ---------------- recording cash taken ---------------- */
function advPeople() {
  const out = [], seen = new Set();
  const add = (g, name, email, uid, role) => { const e = str(email).toLowerCase(); if (!name || (e && seen.has(e))) return; if (e) seen.add(e); out.push({ g, name: str(name), email: e, uid: str(uid), role: str(role) }); };
  arr(S.data.members).forEach(m => add('Committee', m.name, m.email || m.inviteEmail, m.id, m.role));
  arr(S.data.activities).forEach(a => arr(a.crew).forEach(c => add('Event crew', c.name, c.email, '', 'Event crew')));
  return out;
}
ACTS['adv-new'] = () => {
  if (!advCanRecord()) return;
  const ppl = advPeople(), groups = [...new Set(ppl.map(p => p.g))], cash = acctCash();
  const acts = S.data.activities.filter(a => a.legacy || ['approved', 'director', 'planning', 'held', 'closed'].includes(a.stage)).slice().sort((x, y) => actDate(y).localeCompare(actDate(x)));
  openModal(`${modalHead('Record cash taken')}<form data-form="adv-new" novalidate><div class="modal-body"><div class="form-grid">
    <p class="full small" style="margin:0">For cash someone already took for the club. It’s posted to the accounts now, and settled when they hand in the receipts and any change.</p>
    <div class="field full"><label for="adv-who">Who took it<span class="req">*</span></label><select class="input" id="adv-who" name="who" data-change="adv-who"><option value="">Choose…</option>${groups.map(g => `<optgroup label="${esc(g)}">${ppl.filter(p => p.g === g).map(p => `<option value="${esc(p.email)}|${esc(p.uid)}|${esc(p.role)}|${esc(p.name)}">${esc(p.name)}${p.role && p.role !== 'Event crew' ? ' · ' + esc(p.role) : ''}</option>`).join('')}</optgroup>`).join('')}<option value="other">Someone else…</option></select></div>
    <div class="field" data-adv-other hidden><label for="adv-oname">Their name</label><input class="input" id="adv-oname" name="oname" maxlength="80"></div>
    <div class="field" data-adv-other hidden><label for="adv-oemail">Their sign-in email (optional)</label><input class="input" id="adv-oemail" name="oemail" type="email" maxlength="120"><span class="help">So they can hand in the receipts themselves.</span></div>
    <div class="field"><label for="adv-amt">Amount (RM)<span class="req">*</span></label><input class="input num" id="adv-amt" name="amount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00"></div>
    <div class="field"><label for="adv-date">Taken on<span class="req">*</span></label><input class="input" id="adv-date" name="date" type="date" max="${todayStr()}" value="${todayStr()}"></div>
    <div class="field"><label for="adv-from">From</label><select class="input" id="adv-from" name="account">${cash.map(c => `<option value="${esc(c.code)}">${esc(c.code)} ${esc(c.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="adv-act">For</label><select class="input" id="adv-act" name="act"><option value="">Club expense (not for an activity)</option>${acts.map(a => `<option value="${esc(a.id)}">${esc(a.title)}</option>`).join('')}</select></div>
    <div class="field full"><label for="adv-purpose">What for<span class="req">*</span></label><input class="input" id="adv-purpose" name="purpose" maxlength="200" placeholder="e.g. Props and decorations for the concert"></div>
    <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Record and post</button></div></form>`);
};
CHANGES['adv-who'] = (el) => { document.querySelectorAll('[data-adv-other]').forEach(x => { x.hidden = el.value !== 'other'; }); };
// 1150 and 1160 are in the default chart; a saved chart gets them when first used.
function advAcctOps(codes) {
  const s = S.data.accounts; if (!s || !Array.isArray(s.accounts) || !s.accounts.length) return [];
  const want = { 1150: 'Claims paid, to post with their activity', 1160: 'Cash advances to members' };
  const add = codes.filter(c => !acctKnown(c) && want[c]).map(c => ({ code: c, name: want[c], type: 'asset', cash: false }));
  return add.length ? [{ op: 'update', col: 'settings', id: 'accounts', data: { accounts: [...s.accounts, ...add], updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name } }] : [];
}
Object.assign(FORMS, {
  async 'adv-new'(form, fd, btn) {
    if (!advCanRecord()) return formErr(form, 'Only the Treasurer or an Advisor records cash advances.');
    const who = val(fd, 'who');
    let name = '', email = '', uid = '', role = '';
    if (who === 'other') { name = val(fd, 'oname').replace(/\s+/g, ' ').trim().slice(0, 80); email = val(fd, 'oemail').trim().toLowerCase(); role = ''; }
    else if (who) { const [e, u, r, ...n] = who.split('|'); email = e; uid = u; role = r; name = n.join('|'); }
    if (!name) return formErr(form, 'Choose who took the cash.');
    if (email && !validEmail(email)) return formErr(form, 'That email doesn’t look right.');
    const amount = Math.round(num(val(fd, 'amount')) * 100) / 100, date = val(fd, 'date'), account = val(fd, 'account'), purpose = val(fd, 'purpose').replace(/\s+/g, ' ').trim().slice(0, 200), actId = val(fd, 'act');
    if (!(amount > 0) || amount > 100000) return formErr(form, 'Type the amount taken.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayStr()) return formErr(form, 'Pick the date it was taken (not later than today).');
    if (!acctCash().some(c => c.code === account)) return formErr(form, 'Choose the cash or bank account it came from.');
    if (purpose.length < 3) return formErr(form, 'Say what it was for.');
    const id = Backend.newId('advances'), jid = Backend.newId('journal'), ref = acctNextRef(), t = now(), sen = Math.round(amount * 100);
    const entry = acctNewEntry({ date, memo: `Cash advance to ${name}: ${purpose}`.slice(0, 300), ref, source: { kind: 'advance', id, title: `${name}: ${purpose}`.slice(0, 150) },
      lines: [{ account: ADV_ACCT, debit: sen / 100, credit: 0, note: `Advance to ${name}`.slice(0, 120) }, { account, debit: 0, credit: sen / 100, note: purpose.slice(0, 120) }] });
    const data = { personName: name, personEmail: email, personUid: uid, personRole: role, activityId: actId, purpose, amount, takenOn: date, account, status: 'open', journalId: jid,
      recordedBy: S.me.uid, recordedByName: str(S.me.name).slice(0, 120), items: [], receipts: [], settlements: [], voidReason: '', history: advHist(null, `Recorded (${ref})`), createdAt: t, updatedAt: t };
    const ops = [...advAcctOps([ADV_ACCT]), { op: 'set', col: 'journal', id: jid, data: entry }, { op: 'set', col: 'advances', id, data },
      ...noteOps([...(uid && arr(S.data.members).some(m => m.id === uid) ? [uid] : []), 'admins'], `Cash advance: ${name}, RM ${money(amount)}`, `${purpose}. Hand in the receipts and any change to the Treasurer.`, { view: 'advance', id })];
    await withBusy(btn, async () => { try { await Backend.batch(ops); closeModal(); toast(`Recorded and posted as ${ref}`); advOpen(id); } catch (e) { formErr(form, friendlyError(e)); } });
  },
});

/* ---------------- handing in receipts ---------------- */
ACTS['adv-add'] = (d) => {
  const a = advById(d.id); if (!a || a.status !== 'open' || !(advCanRecord() || advMine(a))) return;
  S.advFiles = [];
  openModal(`${modalHead('Hand in receipts')}<form data-form="adv-add" data-id="${esc(a.id)}" novalidate><div class="modal-body"><div class="form-grid">
    <p class="full small" style="margin:0">What was spent from the RM ${money(num(a.amount))} (RM ${money(advOutstanding(a) / 100)} still to account for). The Treasurer settles it.</p>
    <div class="field full"><label for="adv-files">Receipt photos or PDF invoices</label><input class="input" id="adv-files" type="file" accept="image/*,application/pdf,.pdf" multiple data-change="adv-files"><span class="help" data-adv-read>The Hub reads them on this phone and fills in the lines below for you to check.</span></div>
    <div class="field full"><span class="label">What was spent</span><div class="cx-items-ed" data-cx-items>${cxItemRow(0)}</div>
      <button type="button" class="btn btn-subtle btn-sm" data-act="cx-additem" style="margin-top:6px">${ic('plus', 13)} Another item</button></div>
    <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Hand in</button></div></form>`, { wide: true });
};
CHANGES['adv-files'] = async (el) => {
  const files = [...(el.files || [])], note = document.querySelector('[data-adv-read]');
  for (const f of files) {
    if (arr(S.advFiles).length >= ADV_MAX_RECEIPTS) break;
    if (note) note.textContent = `Reading ${f.name}… (the first time takes longer)`;
    try {
      const prep = await cxPrepare(f);
      let read = null; try { read = cxParse(prep.text || await cxOcr(prep.canvas)); } catch (_) { read = null; }
      S.advFiles.push({ ...prep.enc, read: read ? { vendor: read.vendor, date: read.date, total: read.total, items: read.items.length } : null });
      cxFillFromRead(read, S.advFiles.length - 1);
      if (note) note.textContent = read && read.total ? `Read ${f.name}: ${read.vendor ? read.vendor + ' · ' : ''}RM ${money(read.total)}. Check the lines below.` : `${f.name}: couldn’t read the total. Type it in.`;
    } catch (e) { toast(`${f.name}: ${e.message}`, true); }
  }
};
FORMS['adv-add'] = async function (form, fd, btn) {
  const a = advById(form.dataset.id); if (!a || a.status !== 'open' || !(advCanRecord() || advMine(a))) return formErr(form, 'This advance can’t take receipts now.');
  const items = [];
  for (let i = 0; i < 20; i++) {
    if (!form.querySelector(`[name="desc_${i}"]`)) break;
    const desc = val(fd, 'desc_' + i).replace(/\s+/g, ' ').trim().slice(0, 120), date = val(fd, 'date_' + i), amt = Math.round(num(val(fd, 'amt_' + i)) * 100) / 100;
    if (!desc && !amt) continue;
    if (!desc) return formErr(form, `Say what item ${i + 1} was.`);
    if (!(amt > 0) || amt > 100000) return formErr(form, `Type the amount for “${desc}”.`);
    items.push({ desc, date: /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= todayStr() ? date : '', amount: amt, by: S.me.uid, byName: str(S.me.name).slice(0, 120), at: now() });
  }
  if (!items.length) return formErr(form, 'Add what was spent: at least one line with its amount.');
  if (arr(a.items).length + items.length > 40) return formErr(form, 'Too many lines waiting: ask the Treasurer to settle what’s there first.');
  const files = arr(S.advFiles);
  if (arr(a.receipts).length + files.length > ADV_MAX_RECEIPTS) return formErr(form, `Up to ${ADV_MAX_RECEIPTS} receipt photos for one advance.`);
  const t = now(), recs = files.map((f, i) => ({ id: 'r' + (t + i).toString(36), ...f }));
  const sum = items.reduce((s, i) => s + advSen(i.amount), 0);
  const ops = [{ op: 'update', col: 'advances', id: a.id, data: { items: [...arr(a.items), ...items], receipts: [...arr(a.receipts), ...recs.map(r => ({ id: r.id, name: r.name, w: r.w, h: r.h, bytes: r.bytes, ...(r.read ? { read: r.read } : {}) }))], history: advHist(a, `Receipts handed in: RM ${money(sum / 100)}`), updatedAt: t } },
    ...recs.map(r => ({ op: 'set', col: `advances/${a.id}/receipts`, id: r.id, data: { type: r.type, data: r.data, w: r.w, h: r.h, name: r.name, at: t } })),
    ...(advCanRecord() ? [] : noteOps(holderUids(['Treasurer']), `Receipts for a cash advance: ${a.personName}`, `RM ${money(sum / 100)} handed in. Settle it in the Hub.`, { view: 'advance', id: a.id }))];
  await withBusy(btn, async () => { try { await Backend.batch(ops); S.advFiles = []; closeModal(); toast('Handed in. The Treasurer settles it.'); } catch (e) { formErr(form, friendlyError(e)); } });
};

/* ---------------- settling ---------------- */
ACTS['adv-settle'] = (d) => {
  const a = advById(d.id); if (!a || a.status !== 'open' || !advCanRecord()) return;
  const out = advOutstanding(a), spent = advPendingSen(a), cash = acctCash();
  openModal(`${modalHead('Settle the cash advance')}<form data-form="adv-settle" data-id="${esc(a.id)}" novalidate><div class="modal-body"><div class="form-grid">
    <p class="full" style="margin:0">${esc(a.personName)} has <b>RM ${money(out / 100)}</b> to account for. Receipts handed in: <b>RM ${money(spent / 100)}</b>${spent ? ` (${arr(a.items).length} line${arr(a.items).length === 1 ? '' : 's'})` : ''}.</p>
    <div class="field"><label for="adv-ret">Change returned (RM)</label><input class="input num" id="adv-ret" name="returned" type="number" min="0" step="0.01" inputmode="decimal" value="${spent < out ? ((out - spent) / 100).toFixed(2) : '0.00'}"><span class="help">${spent < out ? `RM ${money((out - spent) / 100)} would settle it in full. Less: the rest stays open.` : spent > out ? `They spent RM ${money((spent - out) / 100)} more than the advance: it’s paid to them now.` : 'Spent exactly the advance.'}</span></div>
    <div class="field"><label for="adv-sdate">Date</label><input class="input" id="adv-sdate" name="date" type="date" max="${todayStr()}" value="${todayStr()}"></div>
    <div class="field"><label for="adv-sacct">${spent > out ? 'Paid from' : 'Returned into'}</label><select class="input" id="adv-sacct" name="account">${cash.map(c => `<option value="${esc(c.code)}" ${c.code === (spent > out || !cash.some(x => x.code === '1000') ? a.account : '1000') ? 'selected' : ''}>${esc(c.code)} ${esc(c.name)}</option>`).join('')}</select></div>
    <p class="full small muted" style="margin:0">Posted to the club accounts: the spending ${a.activityId ? `held for <b>${esc((typeof actById === 'function' && actById(a.activityId) || {}).title || 'the activity')}</b> until it’s posted (as for claims)` : 'as club expenses'}, the change back into cash, and the advance cleared.</p>
    <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Settle and post</button></div></form>`);
};
FORMS['adv-settle'] = async function (form, fd, btn) {
  const a = advById(form.dataset.id); if (!a || a.status !== 'open' || !advCanRecord()) return formErr(form, 'This advance can’t be settled now.');
  const out = advOutstanding(a), spent = advPendingSen(a), returned = Math.round(num(val(fd, 'returned')) * 100), date = val(fd, 'date'), account = val(fd, 'account');
  if (!(returned >= 0)) return formErr(form, 'Type the change returned (0 if none).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayStr()) return formErr(form, 'Pick the date (not later than today).');
  if (!acctCash().some(c => c.code === account)) return formErr(form, 'Choose the cash or bank account.');
  if (!spent && !returned) return formErr(form, 'Nothing to settle: no receipts handed in and no change returned.');
  if (returned > Math.max(0, out - spent)) return formErr(form, `They can return at most RM ${money(Math.max(0, out - spent) / 100)}: that settles it in full.`);
  const extra = Math.max(0, spent - out), cleared = spent + returned - extra;
  const lines = [];
  if (spent) {
    if (a.activityId) lines.push({ account: '1150', debit: spent / 100, credit: 0, note: `Spent from the advance: ${a.purpose}`.slice(0, 120) });
    else arr(a.items).forEach(i => lines.push({ account: acctGuess(i.desc, 'expense'), debit: advSen(i.amount) / 100, credit: 0, note: str(i.desc).slice(0, 120) }));
  }
  if (returned) lines.push({ account, debit: returned / 100, credit: 0, note: `Change returned by ${a.personName}`.slice(0, 120) });
  if (cleared) lines.push({ account: ADV_ACCT, debit: 0, credit: cleared / 100, note: `Advance to ${a.personName} accounted for`.slice(0, 120) });
  if (extra) lines.push({ account, debit: 0, credit: extra / 100, note: `Paid to ${a.personName}: spent more than the advance`.slice(0, 120) });
  if (lines.length > 60) return formErr(form, 'Too many lines for one entry. Settle in two goes.');
  const jid = Backend.newId('journal'), ref = acctNextRef(), t = now();
  const entry = acctNewEntry({ date, memo: `Cash advance settled: ${a.personName}, ${a.purpose}`.slice(0, 300), lines, ref, source: { kind: 'advance', id: a.id, title: `${a.personName}: ${a.purpose}`.slice(0, 150) } });
  const done = cleared >= out;
  const sett = { at: t, by: S.me.uid, byName: str(S.me.name).slice(0, 120), date, spent: spent / 100, returned: returned / 100, extra: extra / 100, cleared: cleared / 100, account, journalId: jid, items: arr(a.items).map(i => ({ desc: i.desc, date: i.date, amount: i.amount })) };
  const ops = [...advAcctOps(a.activityId ? ['1150', ADV_ACCT] : [ADV_ACCT]), { op: 'set', col: 'journal', id: jid, data: entry },
    { op: 'update', col: 'advances', id: a.id, data: { items: [], settlements: [...arr(a.settlements), sett], status: done ? 'settled' : 'open', history: advHist(a, `${done ? 'Settled' : 'Part settled'} (${ref})`, `spent RM ${money(spent / 100)}${returned ? `, RM ${money(returned / 100)} returned` : ''}${extra ? `, RM ${money(extra / 100)} paid to them` : ''}`), updatedAt: t } },
    ...noteOps(a.personUid && arr(S.data.members).some(m => m.id === a.personUid) ? [a.personUid] : [], `Cash advance ${done ? 'settled' : 'part settled'}`, `${a.purpose}: ${done ? 'all accounted for' : `RM ${money((out - cleared) / 100)} still to account for`}.`, { view: 'advance', id: a.id })];
  await withBusy(btn, async () => { try { await Backend.batch(ops); closeModal(); toast(`${done ? 'Settled' : 'Part settled'} and posted as ${ref}`); } catch (e) { formErr(form, friendlyError(e)); } });
};
ACTS['adv-void'] = (d) => {
  const a = advById(d.id); if (!a || a.status !== 'open' || !advCanRecord() || arr(a.settlements).length) return;
  openModal(`${modalHead('Void this cash advance')}<form data-form="adv-void" data-id="${esc(a.id)}" novalidate><div class="modal-body"><div class="form-grid">
    <p class="full" style="margin:0">For a mistake: it was recorded wrongly, or the cash wasn’t taken. Its journal entry is voided too.</p>
    <div class="field full"><label for="adv-vr">Why<span class="req">*</span></label><input class="input" id="adv-vr" name="reason" maxlength="300"></div>
    <div class="form-error full" data-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-danger" type="submit">Void</button></div></form>`);
};
FORMS['adv-void'] = async function (form, fd, btn) {
  const a = advById(form.dataset.id); if (!a || a.status !== 'open' || !advCanRecord() || arr(a.settlements).length) return formErr(form, 'It can’t be voided now.');
  const reason = val(fd, 'reason').replace(/\s+/g, ' ').trim().slice(0, 300); if (reason.length < 3) return formErr(form, 'Say why.');
  const t = now();
  await withBusy(btn, async () => {
    try { await Backend.batch([{ op: 'update', col: 'journal', id: a.journalId, data: { status: 'void', voidReason: `Cash advance voided: ${reason}`.slice(0, 300), voidedBy: S.me.uid, voidedByName: S.me.name, voidedAt: t } },
      { op: 'update', col: 'advances', id: a.id, data: { status: 'void', voidReason: reason, history: advHist(a, 'Voided', reason), updatedAt: t } }]); closeModal(); toast('Voided'); }
    catch (e) { formErr(form, friendlyError(e)); }
  });
};
Object.assign(ACTS, {
  'adv-tab': (d) => { S.advTab = d.k; render(); },
  'adv-open': (d) => advOpen(d.id),
  'adv-back': () => { S.view = 'advances'; render(); },
  'adv-rec': (d) => {
    const r = arr((S.advRec || {})[d.id]).find(x => x.id === d.rid); if (!r) return;
    openModal(`${modalHead(esc(r.name || 'Receipt'))}<div class="modal-body clq-center"><img class="cx-big" alt="${esc(r.name || 'Receipt')}" src="data:${esc(r.type)};base64,${r.data}"></div>`, { wide: true });
  },
  async 'adv-print'(d) {
    const a = advById(d.id); if (!a) return;
    let recs = (S.advRec || {})[a.id]; if (!recs) { try { recs = await Backend.query(`advances/${a.id}/receipts`, []); } catch (_) { recs = []; } }
    const act = a.activityId && typeof actById === 'function' ? actById(a.activityId) : null;
    const sheet = `<h1 class="t">CASH ADVANCE RECORD</h1>
      <table class="f"><tr><td class="b" style="width:30%">Club &amp; Society</td><td>${P(CLUB_FULL)}</td></tr><tr><td class="b">Taken by</td><td>${P(a.personName)}${a.personRole ? ' (' + P(a.personRole) + ')' : ''}</td></tr>
        <tr><td class="b">Amount</td><td>RM ${money(num(a.amount))}</td></tr><tr><td class="b">Taken on</td><td>${P(fmtDate(a.takenOn))} from ${P(acctInfo(a.account).name)}</td></tr>
        <tr><td class="b">For</td><td>${P(a.purpose)}${act ? ' · ' + P(act.title) : ' · club expense'}</td></tr><tr><td class="b">Recorded by</td><td>${P(a.recordedByName)}, ${P(fmtStamp(a.createdAt))}</td></tr>
        <tr><td class="b">Status</td><td>${a.status === 'settled' ? 'Settled' : a.status === 'void' ? 'Voided: ' + P(a.voidReason) : `RM ${money(advOutstanding(a) / 100)} still to account for`}</td></tr></table>
      <table class="f"><tr><td class="b">Settled on</td><td class="b">Spent</td><td class="b" style="text-align:right">Returned</td><td class="b" style="text-align:right">Paid to them</td><td class="b">By</td></tr>
        ${arr(a.settlements).map(s => `<tr><td>${P(fmtDate(s.date))}</td><td>${arr(s.items).map(i => `${P(i.desc)} (${money(num(i.amount))})`).join('; ')}</td><td style="text-align:right">${money(num(s.returned))}</td><td style="text-align:right">${money(num(s.extra))}</td><td>${P(s.byName)}</td></tr>`).join('') || '<tr><td colspan="5">Not settled yet.</td></tr>'}</table>
      <div class="signs" style="grid-template-columns:1fr 1fr"><div><b>Taken by:</b><div class="line"></div>${P(a.personName)}</div><div><b>Treasurer:</b><div class="line"></div></div></div>`;
    const recSheets = arr(recs).map((r, k) => `<h2 class="part">Receipt ${k + 1}${r.name ? ': ' + P(r.name) : ''}</h2><img alt="Receipt ${k + 1}" style="max-width:100%;max-height:235mm;display:block;margin:0 auto" src="data:${P(r.type)};base64,${r.data}">`);
    openPrintPreview(printShell(`Cash advance - ${a.personName}`, [sheet, ...recSheets]), { title: 'Cash advance record' });
  },
});

/* ---------------- the activity ---------------- */
HOOKS.actCards.push((a, tab) => {
  if (tab !== 'overview' || !a || !S.me || isClubMember() || isFormer()) return '';
  const list = advAll().filter(x => x.activityId === a.id && x.status !== 'void' && (S.me.type !== 'crew' || advMine(x)));
  if (!list.length) return '';
  return `<div class="card" style="margin-top:16px" data-adv-card><div class="card-head"><div><h3>Cash advances</h3><div class="sub">RM ${money(list.reduce((t, x) => t + advSen(x.amount), 0) / 100)} taken · RM ${money(list.reduce((t, x) => t + (x.status === 'open' ? advOutstanding(x) : 0), 0) / 100)} still to account for</div></div></div>
    <div class="list">${list.map(advRow).join('')}</div></div>`;
});

/* ---------------- demo: one advance out, one settled ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, put } = ctx, P_ = (r) => ctx.people.find(p => p.role === r) || ctx.people[0];
  const mm = P_('Multimedia Exco'), tre = P_('Treasurer');
  const day = (n) => toDateStr(new Date(t - n * D));
  const jv = (id, ref, date, memo, lines, src, ago) => put('journal', id, { date, ref, memo, lines, totalDebit: lines.reduce((s, l) => s + l.debit, 0), totalCredit: lines.reduce((s, l) => s + l.credit, 0), source: src, status: 'posted', createdBy: tre.uid, createdByName: tre.name, createdAt: t - ago });
  // The demo books (c-accounts.js) have JV-0001 to JV-0004, the last 12 days ago: this is the next one, from the bank
  // (the cash box holds RM 53). One open advance; settle it to see the rest.
  jv('jv-adv-1', 'JV-0005', day(5), `Cash advance to ${mm.name}: props and decorations`, [{ account: '1160', debit: 200, credit: 0, note: `Advance to ${mm.name}` }, { account: '1010', debit: 0, credit: 200, note: 'Withdrawn for the advance' }], { kind: 'advance', id: 'adv-demo-1', title: `${mm.name}: props and decorations` }, 5 * D);
  put('advances', 'adv-demo-1', { personName: mm.name, personEmail: mm.email, personUid: mm.uid, personRole: 'Multimedia Exco', activityId: 'act-openmic', purpose: 'Props and decorations', amount: 200, takenOn: day(5), account: '1010', status: 'open', journalId: 'jv-adv-1',
    recordedBy: tre.uid, recordedByName: tre.name, items: [{ desc: 'Fairy lights x 4', date: day(3), amount: 64, by: mm.uid, byName: mm.name, at: t - 2 * D }, { desc: 'Backdrop cloth', date: day(3), amount: 85.5, by: mm.uid, byName: mm.name, at: t - 2 * D }],
    receipts: [], settlements: [], voidReason: '', history: [{ at: t - 5 * D, by: tre.uid, name: tre.name, what: 'Recorded (JV-0005)', note: '' }, { at: t - 2 * D, by: mm.uid, name: mm.name, what: 'Receipts handed in: RM 149.50', note: '' }], createdAt: t - 5 * D, updatedAt: t - 2 * D });
});
