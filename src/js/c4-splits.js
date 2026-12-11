/* =====================================================================
   SPLIT BILLS (module "sb", since 8.0): things bought together while preparing (a shared lunch, a shop run).
   The person who paid records the bill and splits it among the people in it: equally, by amounts, or item by item
   (with tax or service charge shared in proportion). Each person sees what they owe; they press "I've paid" and the payer
   confirms "Received". When everyone has paid back, the bill is settled. These are debts between people, not the club's
   money: if part of the bill was for the club, the payer claims that part (Claims).
     splits/{id} = { title, activityId, date, total, payerUid, payerEmail, payerName, payerRole, mode: equal|amounts|items,
       items: [{ desc, amount, who: [key] }], extra, shares: { key: { name, email, uid, amount, self, sentAt, confirmedAt } },
       emails: [payer and people with an email], status: open|settled, last (the share key changed last), note,
       receipts: [{ id, name, w, h, bytes, read }], createdAt, updatedAt }
     splits/{id}/receipts/{rid}: the receipt photos (as for claims).
   Only the people in a bill (by their sign-in email) and its payer see it. Rules: src/rules/43-splits.rules.
   ===================================================================== */
const SB_MAX_PEOPLE = 30, SB_MAX_ITEMS = 40, SB_MAX_RECEIPTS = 4;
HOOKS.data.splits = () => [];
const sbWatch = (w, me) => { if (str(me.email)) w('splits', 'splits', [['emails', 'array-contains', str(me.email).toLowerCase()]], { quiet: true }); };
HOOKS.watch.push(({ w, me }) => sbWatch(w, me));
if (typeof mpWatch === 'function') { const _mpw2 = mpWatch; mpWatch = function (ctx) { _mpw2(ctx); sbWatch(ctx.w, ctx.me); }; }

const sbMyEmail = () => str((S.me || {}).email).toLowerCase();
const sbCanCreate = () => !!S.me && !S.viewAs && (isAdmin() || S.me.type === 'member' || isCrew() || isClubMember() || (isFormer() && !!S.me.clubId));
const sbRole = () => (typeof wlRole === 'function' ? wlRole() : isAdmin() ? 'Advisor' : myRole());
const sbAll = () => arr(S.data.splits);
const sbById = (id) => sbAll().find(s => s.id === id) || null;
const sbSen = (x) => Math.round(num(x) * 100);
const sbShares = (s) => Object.entries((s && s.shares) || {}).map(([key, v]) => ({ key, ...v })).sort((a, b) => (b.self ? 1 : 0) - (a.self ? 1 : 0) || a.key.localeCompare(b.key, undefined, { numeric: true }));
const sbIsPayer = (s) => !!S.me && s.payerUid === S.me.uid;
const sbMyShare = (s) => sbShares(s).find(x => !x.self && x.email && x.email === sbMyEmail()) || null;
const sbOwedTo = (s) => sbShares(s).filter(x => !x.self && !num(x.confirmedAt));
// Money in sen: what I owe others, and what others owe me (open bills only).
function sbTotals() {
  let owe = 0, owed = 0, nOwe = 0, nOwed = 0;
  sbAll().filter(s => s.status !== 'settled').forEach(s => {
    if (sbIsPayer(s)) { const o = sbOwedTo(s); if (o.length) { owed += o.reduce((t, x) => t + sbSen(x.amount), 0); nOwed++; } }
    else { const m = sbMyShare(s); if (m && !num(m.confirmedAt)) { owe += sbSen(m.amount); nOwe++; } }
  });
  return { owe, owed, nOwe, nOwed };
}
// To do: bills where I owe and haven't said I paid; bills of mine where someone says they paid.
const sbTodo = () => sbAll().filter(s => s.status !== 'settled' && ((!sbIsPayer(s) && (m => m && !num(m.sentAt) && !num(m.confirmedAt))(sbMyShare(s))) || (sbIsPayer(s) && sbShares(s).some(x => !x.self && num(x.sentAt) && !num(x.confirmedAt)))));
function sbOpen(id) { S.sbId = id; S.view = 'split'; sbWatchReceipts(id); window.scrollTo(0, 0); render(); }

HOOKS.nav.push({ v: 'splits', icon: 'wallet', who: 'former', club: true, badge: () => sbTodo().length });   // committee and crew: on the Claims page
HOOKS.views.splits = { title: 'Split bills', render: sbRenderList, parent: 'claims', club: true };
HOOKS.views.split = { title: 'Split bill', render: sbRenderOne, parent: 'claims', club: true };

/* ---------------- receipts ---------------- */
const SB_W = {};
function sbWatchReceipts(id) {
  if (SB_W[id] || !id) return;
  S.sbRec = S.sbRec || {};
  SB_W[id] = Backend.watchCol(`splits/${id}/receipts`, (l) => { S.sbRec[id] = l; scheduleRender(); }, null, () => { S.sbRec[id] = S.sbRec[id] || []; scheduleRender(); });
  watchers.push(() => { try { SB_W[id](); } catch (_) {} delete SB_W[id]; });
}

/* ---------------- the list ---------------- */
function sbRow(s) {
  const mine = sbMyShare(s), payer = sbIsPayer(s), out = sbOwedTo(s);
  let line = '', chip = '';
  if (s.status === 'settled') { chip = '<span class="chip chip-approved plain">Settled</span>'; line = payer ? 'Everyone has paid you back' : 'Paid back'; }
  else if (payer) { const o = out.reduce((t, x) => t + sbSen(x.amount), 0); chip = `<span class="chip chip-accent plain">Owed to you RM ${money(o / 100)}</span>`; line = `${out.length} of ${sbShares(s).filter(x => !x.self).length} still to pay you${sbShares(s).some(x => !x.self && num(x.sentAt) && !num(x.confirmedAt)) ? ' · someone says they paid: confirm it' : ''}`; }
  else if (mine) { chip = num(mine.confirmedAt) ? '<span class="chip chip-approved plain">You’ve paid</span>' : num(mine.sentAt) ? '<span class="chip chip-pending plain">Waiting for them to confirm</span>' : `<span class="chip chip-rejected plain">You owe RM ${money(sbSen(mine.amount) / 100)}</span>`; line = `Paid by ${s.payerName}`; }
  return `<div class="li" data-sb="${esc(s.id)}"><div class="li-main"><div class="li-title"><button class="link-btn" data-act="sb-open" data-id="${esc(s.id)}">${esc(s.title)}</button></div>
    <div class="li-sub">RM ${money(num(s.total))} · ${esc(fmtDate(s.date))} · ${esc(line)}</div></div><div class="li-side">${chip}</div></div>`;
}
function sbRenderList() {
  if (!S.me) return '';
  const tab = S.sbTab || 'open', t = sbTotals(), all = sbAll().slice().sort((a, b) => num(b.updatedAt) - num(a.updatedAt));
  const list = all.filter(s => (tab === 'open') === (s.status !== 'settled'));
  const head = (typeof mnyTabs === 'function' ? mnyTabs('splits') : '') + pageHead('Split bills', 'Things bought together while preparing: whoever paid splits the bill, and everyone pays them back. These are between people, not the club’s money.',
    sbCanCreate() ? `<button class="btn btn-primary" data-act="sb-new">${ic('plus', 16)} Split a bill</button>` : '');
  const stats = `<div class="agm-stats clm-stats" data-sb-totals><div><b>RM ${money(t.owe / 100)}</b><span>you owe${t.nOwe ? ` (${t.nOwe} bill${t.nOwe === 1 ? '' : 's'})` : ''}</span></div><div><b>RM ${money(t.owed / 100)}</b><span>owed to you${t.nOwed ? ` (${t.nOwed} bill${t.nOwed === 1 ? '' : 's'})` : ''}</span></div><div><b>${sbTodo().length}</b><span>for you to do</span></div></div>`;
  return head + stats + `<div class="seg" style="margin-bottom:12px">${[['open', 'Open'], ['settled', 'Settled']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-act="sb-tab" data-k="${k}">${l} <span class="muted">${all.filter(s => (k === 'open') === (s.status !== 'settled')).length}</span></button>`).join('')}</div>
    <div class="card"><div class="list" data-sb-list>${list.length ? list.map(sbRow).join('') : emptyState('wallet', tab === 'open' ? 'No open bills' : 'Nothing settled yet', sbCanCreate() && tab === 'open' ? 'Paid for something bought together? Press Split a bill.' : '')}</div></div>`;
}

/* ---------------- one bill ---------------- */
function sbRenderOne() {
  const s = sbById(S.sbId), back = `<button class="btn btn-ghost" data-act="sb-back">${ic('chevL', 16)} Split bills</button>`;
  if (!s) return pageHead('Split bill', '', back) + `<div class="card"><div class="empty">This bill isn’t here (it may have been deleted, or you’re not in it).</div></div>`;
  sbWatchReceipts(s.id);
  const payer = sbIsPayer(s), recs = (S.sbRec || {})[s.id], a = s.activityId && typeof actById === 'function' ? actById(s.activityId) : null;
  const rows = sbShares(s).map(x => {
    const me = !x.self && x.email && x.email === sbMyEmail();
    const st = x.self ? '<span class="chip plain">Paid the bill</span>' : num(x.confirmedAt) ? `<span class="chip chip-approved plain">${ic('check', 11)} Received</span>` : num(x.sentAt) ? '<span class="chip chip-pending plain">Says they’ve paid</span>' : '<span class="chip chip-rejected plain">Owes</span>';
    const btns = [
      me && !num(x.confirmedAt) && s.status !== 'settled' && !S.viewAs ? (num(x.sentAt) ? `<button class="btn btn-subtle btn-sm" data-act="sb-sent" data-id="${esc(s.id)}" data-k="${esc(x.key)}" data-on="0">Undo</button>` : `<button class="btn btn-primary btn-sm" data-act="sb-sent" data-id="${esc(s.id)}" data-k="${esc(x.key)}" data-on="1">${ic('check', 13)} I’ve paid</button>`) : '',
      payer && !x.self && !S.viewAs ? (num(x.confirmedAt) ? `<button class="btn btn-subtle btn-sm" data-act="sb-recv" data-id="${esc(s.id)}" data-k="${esc(x.key)}" data-on="0">Undo</button>` : `<button class="btn ${num(x.sentAt) ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="sb-recv" data-id="${esc(s.id)}" data-k="${esc(x.key)}" data-on="1">${ic('check', 13)} Received</button>`) : '',
    ].join('');
    return `<div class="li" data-sb-share="${esc(x.key)}">${avatar(x.name, 30)}<div class="li-main"><div class="li-title">${esc(x.name)}${x.self ? ' (paid)' : ''}${me ? ' · you' : ''}</div><div class="li-sub">RM ${money(num(x.amount))}${num(x.confirmedAt) && !x.self ? ' · received ' + esc(fmtStamp(x.confirmedAt)) : num(x.sentAt) ? ' · paid ' + esc(fmtStamp(x.sentAt)) : ''}</div></div><div class="li-side">${st}${btns}</div></div>`;
  }).join('');
  const items = s.mode === 'items' && arr(s.items).length ? `<div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Items</h3></div></div><div class="card-body"><table class="tbl cx-items"><thead><tr><th>Item</th><th>Shared by</th><th class="num">RM</th></tr></thead><tbody>
      ${arr(s.items).map(i => `<tr><td>${esc(i.desc)}</td><td>${esc(arr(i.who).map(k => ((s.shares || {})[k] || {}).name || '').filter(Boolean).join(', '))}</td><td class="num">${money(num(i.amount))}</td></tr>`).join('')}
      ${num(s.extra) ? `<tr><td colspan="2">Tax, service charge or rounding (shared in proportion)</td><td class="num">${money(num(s.extra))}</td></tr>` : ''}</tbody></table></div></div>` : '';
  const out = sbOwedTo(s).reduce((t, x) => t + sbSen(x.amount), 0);
  const acts = payer && !S.viewAs ? `<div class="row row-wrap" style="gap:8px;margin-top:12px">${out ? `<button class="btn btn-ghost btn-sm" data-act="sb-recv-all" data-id="${esc(s.id)}">${ic('check', 13)} Everyone has paid</button>` : ''}<button class="btn btn-ghost btn-sm" data-act="sb-edit" data-id="${esc(s.id)}">${ic('edit', 13)} Edit</button><button class="btn btn-subtle btn-sm" data-act="sb-del" data-id="${esc(s.id)}">${ic('trash', 13)} Delete</button>${typeof cxForm === 'function' && cxCanClaim() ? `<button class="btn btn-ghost btn-sm" data-act="sb-claim" data-id="${esc(s.id)}" title="If part of this was for the club">${ic('coins', 13)} Claim the club’s part</button>` : ''}</div>` : '';
  return (typeof mnyTabs === 'function' ? mnyTabs('splits') : '') + pageHead(esc(s.title), `Paid by ${esc(s.payerName)} · ${esc(fmtDate(s.date))}${a ? ` · <button class="link-btn" data-act="open-activity" data-id="${esc(a.id)}">${esc(a.title)}</button>` : ''}`, back)
    + `<div class="card"><div class="card-head"><div><h3>RM ${money(num(s.total))}</h3><div class="sub">${s.status === 'settled' ? '<span class="chip chip-approved plain" style="margin-left:0">Settled</span>' : `RM ${money(out / 100)} still to pay ${esc(payer ? 'you' : s.payerName)}`} · split ${s.mode === 'equal' ? 'equally' : s.mode === 'items' ? 'by item' : 'by amounts'}${s.note ? ' · ' + esc(s.note) : ''}</div></div></div>
      <div class="list" data-sb-shares>${rows}</div><div class="card-body" style="padding-top:0">${acts}</div></div>${items}
    ${arr(s.receipts).length ? `<div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Receipt</h3></div></div><div class="card-body">${recs === undefined ? '<div class="small muted">Loading…</div>' : `<div class="cx-recs">${arr(recs).map(r => `<button class="cx-rec" data-act="sb-rec" data-id="${esc(s.id)}" data-rid="${esc(r.id)}"><img alt="${esc(r.name || 'Receipt')}" src="data:${esc(r.type)};base64,${r.data}"></button>`).join('')}</div>`}</div></div>` : ''}`;
}

/* ---------------- making a bill ---------------- */
// The people to choose from: whoever this person can see (committee, the event's crew, club members).
function sbPeopleChoices(actId) {
  const out = [], seen = new Set([sbMyEmail()]);
  const add = (group, name, email, uid) => { const e = str(email).toLowerCase(); if (!name || (e && seen.has(e))) return; if (e) seen.add(e); out.push({ group, name: str(name), email: e, uid: str(uid) }); };
  if (isAdmin()) arr(S.data.admins).forEach(x => add('Advisors', x.name, x.email, x.id));
  arr(S.data.members).forEach(m => add('Committee', m.name, m.email || m.inviteEmail, m.id));
  const a = actId ? arr(S.data.activities).find(x => x.id === actId) : null;
  arr(a && a.crew).forEach(c => add('Event crew', c.name, c.email, ''));
  if (!actId) arr(S.data.activities).filter(x => isCrew()).forEach(x => arr(x.crew).forEach(c => add('Event crew', c.name, c.email, '')));
  arr(S.data.clubMembers).filter(m => m.status !== 'left').forEach(m => add('Club members', m.name, m.email, ''));
  return out;
}
function sbFormNew(s) {
  const me = { key: 'p0', name: str(S.me.name), email: sbMyEmail(), uid: S.me.uid, self: true };
  if (!s) return { id: '', title: '', date: todayStr(), activityId: isCrew() && arr(S.data.activities)[0] ? S.data.activities[0].id : '', note: '', mode: 'equal', total: '', extra: '', people: [me], amounts: {}, items: [], files: [], next: 1 };
  const people = sbShares(s).map(x => ({ key: x.key, name: x.name, email: x.email, uid: x.uid, self: !!x.self }));
  return { id: s.id, title: s.title, date: s.date, activityId: s.activityId, note: str(s.note), mode: s.mode, total: String(num(s.total)), extra: num(s.extra) ? String(num(s.extra)) : '',
    people, amounts: Object.fromEntries(people.map(p => [p.key, String(num(((s.shares || {})[p.key] || {}).amount))])), items: arr(s.items).map(i => ({ desc: i.desc, amount: String(num(i.amount)), who: arr(i.who).slice() })),
    files: [], next: people.reduce((m, p) => Math.max(m, Number(p.key.slice(1)) + 1), 1), keep: s };
}
// The shares (sen) for the form as it stands, or an error.
function sbCalc(F) {
  const ppl = F.people, res = Object.fromEntries(ppl.map(p => [p.key, 0]));
  const spread = (sen, keys) => { if (!keys.length) return; const base = Math.floor(sen / keys.length); let r = sen - base * keys.length; keys.forEach(k => { res[k] += base + (r > 0 ? 1 : 0); r--; }); };
  let total = sbSen(F.total);
  if (F.mode === 'equal') { if (!(total > 0)) return { err: 'Type the bill’s total.' }; spread(total, ppl.map(p => p.key)); }
  else if (F.mode === 'amounts') {
    ppl.forEach(p => { res[p.key] = Math.max(0, sbSen(F.amounts[p.key])); });
    const sum = Object.values(res).reduce((a, b) => a + b, 0);
    if (!(total > 0)) return { err: 'Type the bill’s total.', res };
    if (sum !== total) return { err: `The amounts add up to RM ${money(sum / 100)}, not RM ${money(total / 100)}: ${sum > total ? 'RM ' + money((sum - total) / 100) + ' too much' : 'RM ' + money((total - sum) / 100) + ' still to share'}.`, res };
  } else {
    const items = F.items.filter(i => sbSen(i.amount) > 0);
    if (!items.length) return { err: 'Add the items, with their prices.' };
    const bad = items.find(i => !i.who.length); if (bad) return { err: `Tick who shares “${bad.desc || 'an item'}”.` };
    items.forEach(i => spread(sbSen(i.amount), i.who.filter(k => k in res)));
    const sub = Object.values(res).reduce((a, b) => a + b, 0), extra = sbSen(F.extra);
    if (extra) {   // in proportion to each person's items; the last sen to the largest share
      let given = 0; const keys = ppl.map(p => p.key).filter(k => res[k] > 0);
      keys.forEach(k => { const e = Math.floor(extra * res[k] / sub); res[k] += e; given += e; });
      const big = keys.slice().sort((a, b) => res[b] - res[a])[0]; if (big) res[big] += extra - given;
    }
    total = sub + extra;
  }
  if (ppl.length < 2) return { err: 'Add the people who share the bill.', res, total };
  return { res, total };
}
function sbFormHtml() {
  const F = S.sbF, c = sbCalc(F), choices = sbPeopleChoices(F.activityId), groups = [...new Set(choices.map(x => x.group))];
  const acts = arr(S.data.activities).filter(a => isCrew() || a.legacy || ['approved', 'director', 'planning', 'held', 'closed'].includes(a.stage));
  const person = (p) => `<div class="sb-person" data-sb-p="${esc(p.key)}">${avatar(p.name, 26)}<span class="sb-pname">${esc(p.name)}${p.self ? ' (you paid)' : ''}${p.email && !p.self ? `<span class="small muted"> · ${esc(p.email)}</span>` : !p.self ? '<span class="small muted"> · no email: only you see it</span>' : ''}</span>
      ${F.mode === 'amounts' ? `<input class="input input-sm num sb-amt" id="sb-a-${esc(p.key)}" data-sb-amt="${esc(p.key)}" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(str(F.amounts[p.key]))}" aria-label="${esc(p.name)}’s share in RM">` : `<b class="sb-share">RM ${money(((c.res || {})[p.key] || 0) / 100)}</b>`}
      ${p.self ? '' : `<button type="button" class="link-btn small" data-act="sb-pdel" data-k="${esc(p.key)}" aria-label="Remove ${esc(p.name)}">Remove</button>`}</div>`;
  const itemRow = (i, n) => `<div class="sb-item" data-sb-item="${n}"><input class="input input-sm" id="sb-i-d-${n}" data-sb-idesc="${n}" maxlength="80" placeholder="Item" value="${esc(i.desc)}"><input class="input input-sm num" id="sb-i-a-${n}" data-sb-iamt="${n}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${esc(i.amount)}" aria-label="Price in RM">
      <div class="sb-who">${F.people.map(p => `<label class="sb-tick ${i.who.includes(p.key) ? 'on' : ''}"><input type="checkbox" data-sb-iwho="${n}" value="${esc(p.key)}" ${i.who.includes(p.key) ? 'checked' : ''}> ${esc(str(p.name).split(' ')[0])}</label>`).join('')}</div>
      <button type="button" class="link-btn small" data-act="sb-idel" data-n="${n}" aria-label="Remove this item">✕</button></div>`;
  return `<div class="form-grid">
    <div class="field full"><label for="sb-title">What was it?<span class="req">*</span></label><input class="input" id="sb-title" data-sb-f="title" maxlength="120" value="${esc(F.title)}" placeholder="e.g. Lunch at the poster shop; Props from Mr DIY"></div>
    <div class="field"><label for="sb-date">Date</label><input class="input" id="sb-date" data-sb-f="date" type="date" max="${todayStr()}" value="${esc(F.date)}"></div>
    <div class="field"><label for="sb-act">For</label><select class="input" id="sb-act" data-sb-f="activityId">${isCrew() ? '' : '<option value="">Not for an activity</option>'}${acts.map(a => `<option value="${esc(a.id)}" ${a.id === F.activityId ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}</select></div>
    <div class="field full"><span class="label">Read the receipt (optional)</span><input class="input" id="sb-files" type="file" accept="image/*,application/pdf,.pdf" multiple data-change="sb-files"><span class="help" data-sb-read>${F.files.length ? F.files.length + ' kept. ' : ''}The Hub reads it on this phone and fills in the total and items for you to check.</span></div>
    <div class="field full"><span class="label">Split</span><div class="seg" role="tablist">${[['equal', 'Equally'], ['amounts', 'By amounts'], ['items', 'By item']].map(([k, l]) => `<button type="button" class="${F.mode === k ? 'on' : ''}" data-act="sb-mode" data-k="${k}">${l}</button>`).join('')}</div></div>
    ${F.mode !== 'items' ? `<div class="field"><label for="sb-total">Total (RM)<span class="req">*</span></label><input class="input num" id="sb-total" data-sb-f="total" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(F.total)}" placeholder="0.00"></div>` : ''}
    <div class="field full"><span class="label">People in the bill</span><div class="sb-people">${F.people.map(person).join('')}</div>
      <div class="row row-wrap" style="gap:6px;margin-top:8px"><select class="input input-sm" id="sb-add" aria-label="Add someone"><option value="">Add someone…</option>${groups.map(g => `<optgroup label="${esc(g)}">${choices.filter(x => x.group === g && !F.people.some(p => p.email && p.email === x.email)).map((x, i) => `<option value="${esc(g)}|${esc(x.email)}|${esc(x.uid)}|${esc(x.name)}">${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}<option value="other">Someone else…</option></select>
        <button type="button" class="btn btn-ghost btn-sm" data-act="sb-padd">${ic('plus', 13)} Add</button></div>
      <div class="row row-wrap sb-other" data-sb-other hidden style="gap:6px;margin-top:6px"><input class="input input-sm" id="sb-oname" maxlength="80" placeholder="Name"><input class="input input-sm" id="sb-oemail" type="email" maxlength="120" placeholder="Their sign-in email (so they see it)"><button type="button" class="btn btn-ghost btn-sm" data-act="sb-oadd">Add</button></div></div>
    ${F.mode === 'items' ? `<div class="field full"><span class="label">Items</span><div class="sb-items">${F.items.map(itemRow).join('')}</div><button type="button" class="btn btn-subtle btn-sm" data-act="sb-iadd" style="margin-top:6px">${ic('plus', 13)} Item</button></div>
      <div class="field"><label for="sb-extra">Tax, service charge, rounding (RM)</label><input class="input num" id="sb-extra" data-sb-f="extra" type="number" step="0.01" inputmode="decimal" value="${esc(F.extra)}" placeholder="0.00"><span class="help">Shared in proportion to each person’s items.</span></div>` : ''}
    <div class="field full"><label for="sb-note">Note</label><input class="input" id="sb-note" data-sb-f="note" maxlength="300" value="${esc(F.note)}" placeholder="e.g. Pay me by DuitNow 012-…"></div>
    <div class="full sb-sum ${c.err ? 'bad' : ''}" data-sb-sum>${c.err ? esc(c.err) : `Total RM ${money((c.total != null ? c.total : sbSen(F.total)) / 100)} · ${F.people.filter(p => !p.self).length} ${F.people.filter(p => !p.self).length === 1 ? 'person pays' : 'people pay'} you back RM ${money(F.people.filter(p => !p.self).reduce((t, p) => t + ((c.res || {})[p.key] || 0), 0) / 100)}`}</div>
    <div class="form-error full" data-err hidden></div></div>`;
}
// Redraw the form (keeping the field being typed in).
function sbFormRender() {
  const body = document.querySelector('[data-sb-body]'); if (!body) return;
  const ae = document.activeElement, keep = ae && ae.id && body.contains(ae) ? { id: ae.id, s: (() => { try { return [ae.selectionStart, ae.selectionEnd]; } catch (_) { return null; } })() } : null;
  body.innerHTML = sbFormHtml();
  if (keep) { const el = document.getElementById(keep.id); if (el) { el.focus(); if (keep.s && keep.s[0] != null) { try { el.setSelectionRange(keep.s[0], keep.s[1]); } catch (_) {} } } }
}
function sbSumOnly() {   // while typing amounts: just the summary and the shares
  const F = S.sbF, c = sbCalc(F), box = document.querySelector('[data-sb-sum]');
  if (box) { box.classList.toggle('bad', !!c.err); box.textContent = c.err ? c.err : `Total RM ${money((c.total != null ? c.total : sbSen(F.total)) / 100)} · ${F.people.filter(p => !p.self).length} ${F.people.filter(p => !p.self).length === 1 ? 'person pays' : 'people pay'} you back RM ${money(F.people.filter(p => !p.self).reduce((t, p) => t + ((c.res || {})[p.key] || 0), 0) / 100)}`; }
  F.people.forEach(p => { const el = document.querySelector(`[data-sb-p="${p.key}"] .sb-share`); if (el) el.textContent = `RM ${money(((c.res || {})[p.key] || 0) / 100)}`; });
}
function sbForm(s) {
  if (!sbCanCreate()) return;
  S.sbF = sbFormNew(s);
  openModal(`${modalHead(s ? 'Edit the bill' : 'Split a bill')}<form data-form="sb-save" novalidate><div class="modal-body" data-sb-body>${sbFormHtml()}</div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${s ? 'Save' : 'Split it'}</button></div></form>`, { wide: true });
}
document.addEventListener('input', (e) => {
  const t = e.target, F = S.sbF; if (!F || !t.closest || !t.closest('[data-sb-body]')) return;
  if (t.dataset.sbF) { F[t.dataset.sbF] = t.value; if (t.dataset.sbF === 'total' || t.dataset.sbF === 'extra') sbSumOnly(); if (t.dataset.sbF === 'activityId') sbFormRender(); }
  else if (t.dataset.sbAmt) { F.amounts[t.dataset.sbAmt] = t.value; sbSumOnly(); }
  else if (t.dataset.sbIdesc != null) { F.items[Number(t.dataset.sbIdesc)].desc = t.value; }
  else if (t.dataset.sbIamt != null) { F.items[Number(t.dataset.sbIamt)].amount = t.value; sbSumOnly(); }
});
document.addEventListener('change', (e) => {
  const t = e.target, F = S.sbF; if (!F || !t.closest || !t.closest('[data-sb-body]')) return;
  if (t.dataset.sbIwho != null) { const i = F.items[Number(t.dataset.sbIwho)]; i.who = t.checked ? [...new Set([...i.who, t.value])] : i.who.filter(k => k !== t.value); sbFormRender(); }
  else if (t.id === 'sb-add') { const o = document.querySelector('[data-sb-other]'); if (o) o.hidden = t.value !== 'other'; }
  else if (t.dataset.sbF === 'activityId') { F.activityId = t.value; sbFormRender(); }
});
function sbAddPerson(name, email, uid) {
  const F = S.sbF; if (!F) return false;
  name = str(name).replace(/\s+/g, ' ').trim().slice(0, 80); email = str(email).trim().toLowerCase();
  if (!name) { toast('Type their name.', true); return false; }
  if (email && !validEmail(email)) { toast('That email doesn’t look right.', true); return false; }
  if (email && F.people.some(p => p.email === email)) { toast(`${name} is already in the bill.`, true); return false; }
  if (F.people.length >= SB_MAX_PEOPLE) { toast(`Up to ${SB_MAX_PEOPLE} people in one bill.`, true); return false; }
  const key = 'p' + F.next++;
  F.people.push({ key, name, email, uid: str(uid), self: false });
  F.items.forEach(i => { if (i.who.length === F.people.length - 1) i.who.push(key); });   // items everyone shared stay everyone's
  sbFormRender(); return true;
}
Object.assign(CHANGES, {
  async 'sb-files'(el) {
    const F = S.sbF; if (!F) return;
    const files = [...(el.files || [])].slice(0, SB_MAX_RECEIPTS), note = document.querySelector('[data-sb-read]');
    for (const f of files) {
      if (F.files.length >= SB_MAX_RECEIPTS) break;
      if (note) note.textContent = `Reading ${f.name}… (the first time takes longer: the reader is downloaded once)`;
      try {
        const prep = await cxPrepare(f);
        let read = null; try { read = cxParse(prep.text || await cxOcr(prep.canvas)); } catch (_) { read = null; }
        F.files.push({ ...prep.enc, read: read ? { vendor: read.vendor, date: read.date, total: read.total, items: read.items.length } : null });
        if (read && read.total) {
          if (!F.title && read.vendor) F.title = read.vendor.slice(0, 120);
          if (read.date) F.date = read.date;
          if (read.items.length >= 2) { F.mode = 'items'; F.items = read.items.map(i => ({ desc: i.desc.slice(0, 80), amount: i.amount.toFixed(2), who: F.people.map(p => p.key) })); F.extra = ''; F.total = read.total.toFixed(2); }
          else { F.total = read.total.toFixed(2); if (F.mode === 'items') F.mode = 'equal'; }
        }
        sbFormRender();
        const n2 = document.querySelector('[data-sb-read]');
        if (n2) n2.textContent = read && read.total ? `Read: ${read.vendor ? read.vendor + ' · ' : ''}RM ${money(read.total)}${read.items.length >= 2 ? `, ${read.items.length} items (each shared by everyone: untick to change)` : ''}. Check it.` : 'Couldn’t read the total: type it in.';
      } catch (e) { toast(`${f.name}: ${e.message}`, true); }
    }
  },
});
Object.assign(ACTS, {
  'sb-tab': (d) => { S.sbTab = d.k; render(); },
  'sb-open': (d) => sbOpen(d.id),
  'sb-back': () => { S.view = 'splits'; render(); },
  'sb-new': () => sbForm(null),
  'sb-edit': (d) => { const s = sbById(d.id); if (s && sbIsPayer(s)) sbForm(s); },
  'sb-mode': (d) => { const F = S.sbF; if (!F) return; F.mode = d.k; if (F.mode === 'items' && !F.items.length) F.items = [{ desc: '', amount: '', who: F.people.map(p => p.key) }]; if (F.mode === 'amounts') { const c = sbCalc({ ...F, mode: 'equal' }); F.people.forEach(p => { if (!str(F.amounts[p.key]) && c.res) F.amounts[p.key] = (c.res[p.key] / 100).toFixed(2); }); } sbFormRender(); },
  'sb-padd': () => {
    const sel = document.getElementById('sb-add'); if (!sel || !sel.value) return;
    if (sel.value === 'other') { const o = document.querySelector('[data-sb-other]'); if (o) { o.hidden = false; const n = document.getElementById('sb-oname'); if (n) n.focus(); } return; }
    const [, email, uid, ...rest] = sel.value.split('|'); sbAddPerson(rest.join('|'), email, uid);
  },
  'sb-oadd': () => { const n = document.getElementById('sb-oname'), e = document.getElementById('sb-oemail'); if (n) sbAddPerson(n.value, e ? e.value : '', ''); },
  'sb-pdel': (d) => { const F = S.sbF; if (!F) return; F.people = F.people.filter(p => p.key !== d.k || p.self); delete F.amounts[d.k]; F.items.forEach(i => { i.who = i.who.filter(k => k !== d.k); }); sbFormRender(); },
  'sb-iadd': () => { const F = S.sbF; if (!F || F.items.length >= SB_MAX_ITEMS) return; F.items.push({ desc: '', amount: '', who: F.people.map(p => p.key) }); sbFormRender(); const el = document.getElementById(`sb-i-d-${F.items.length - 1}`); if (el) el.focus(); },
  'sb-idel': (d) => { const F = S.sbF; if (!F) return; F.items.splice(Number(d.n), 1); sbFormRender(); },
  async 'sb-sent'(d, el) {
    const s = sbById(d.id), x = s && (s.shares || {})[d.k]; if (!x || x.email !== sbMyEmail()) return;
    const on = d.on === '1';
    const ops = [{ op: 'update', col: 'splits', id: s.id, data: { [`shares.${d.k}.sentAt`]: on ? now() : 0, last: d.k, updatedAt: now() } },
      ...(on && typeof wlInbox === 'function' && wlInbox(s.payerRole) ? noteOps([s.payerUid], `Paid back: ${s.title}`, `${S.me.name} says they’ve paid you RM ${money(num(x.amount))}. Confirm it when you’ve received it.`, { view: 'split', id: s.id }) : [])];
    await withBusy(el, async () => { try { await Backend.batch(ops); toast(on ? 'Marked as paid. They confirm it when they’ve received it.' : 'Undone'); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'sb-recv'(d, el) {
    const s = sbById(d.id); if (!s || !sbIsPayer(s) || !(s.shares || {})[d.k]) return;
    const on = d.on === '1', t = now();
    const after = sbShares(s).map(x => (x.key === d.k ? { ...x, confirmedAt: on ? t : 0 } : x));
    const settled = after.every(x => x.self || num(x.confirmedAt));
    await withBusy(el, async () => {
      try { await Backend.updateDoc('splits', s.id, { [`shares.${d.k}.confirmedAt`]: on ? t : 0, last: d.k, status: settled ? 'settled' : 'open', updatedAt: t }); toast(settled ? 'Everyone has paid you back: settled' : on ? 'Received' : 'Undone'); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'sb-recv-all'(d, el) {
    const s = sbById(d.id); if (!s || !sbIsPayer(s)) return;
    if (!(await confirmDialog({ title: 'Has everyone paid you back?', body: 'Every share is marked as received and the bill is settled.', confirm: 'Yes, settled' }))) return;
    const t = now(), upd = { status: 'settled', updatedAt: t };
    sbShares(s).forEach(x => { if (!x.self && !num(x.confirmedAt)) upd[`shares.${x.key}.confirmedAt`] = t; });
    try { await Backend.updateDoc('splits', s.id, upd); toast('Settled'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'sb-del'(d) {
    const s = sbById(d.id); if (!s || !sbIsPayer(s)) return;
    if (!(await confirmDialog({ title: 'Delete this bill?', body: 'It goes for everyone in it, with its receipt.', confirm: 'Delete', danger: true }))) return;
    let recs = (S.sbRec || {})[s.id]; if (!recs) { try { recs = await Backend.query(`splits/${s.id}/receipts`, []); } catch (_) { recs = []; } }
    try { await Backend.batch([...arr(recs).map(r => ({ op: 'delete', col: `splits/${s.id}/receipts`, id: r.id })), { op: 'delete', col: 'splits', id: s.id }]); S.view = 'splits'; render(); toast('Deleted'); }
    catch (e) { toast(friendlyError(e), true); }
  },
  'sb-rec': (d) => {
    const r = arr((S.sbRec || {})[d.id]).find(x => x.id === d.rid); if (!r) return;
    openModal(`${modalHead(esc(r.name || 'Receipt'))}<div class="modal-body clq-center"><img class="cx-big" alt="${esc(r.name || 'Receipt')}" src="data:${esc(r.type)};base64,${r.data}"></div>`, { wide: true });
  },
  // Part of the bill was for the club: a claim with the same receipt details, for the payer to adjust.
  'sb-claim': (d) => {
    const s = sbById(d.id); if (!s || !sbIsPayer(s) || typeof cxForm !== 'function') return;
    cxForm(null);
    const set = (sel, v) => { const el = document.querySelector(sel); if (el && v != null) el.value = v; };
    set('#cx-act', s.activityId); set('#cx-title', s.title);
    set('[name="desc_0"]', `${s.title} (the club’s part)`); set('[name="date_0"]', s.date);
    toast('Type the club’s part of the bill, and add the receipt photo.');
  },
});
Object.assign(FORMS, {
  async 'sb-save'(form, fd, btn) {
    const F = S.sbF; if (!F || !sbCanCreate()) return;
    const old = F.keep || null;
    if (old && !sbIsPayer(old)) return formErr(form, 'Only the person who paid can change it.');
    const title = str(F.title).replace(/\s+/g, ' ').trim().slice(0, 120);
    if (title.length < 2) return formErr(form, 'Say what the bill was for.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(F.date) || F.date > todayStr()) return formErr(form, 'Pick the date (not later than today).');
    if (isCrew() && !F.activityId) return formErr(form, 'Choose your event.');
    const c = sbCalc(F); if (c.err) return formErr(form, c.err);
    const total = (F.mode === 'items' ? c.total : sbSen(F.total));
    if (!(total > 0) || total > 10000000) return formErr(form, 'Check the total.');
    const t = now(), shares = {};
    F.people.forEach(p => {
      const was = old && (old.shares || {})[p.key], amount = (c.res[p.key] || 0) / 100;
      const same = was && sbSen(was.amount) === c.res[p.key];
      shares[p.key] = { name: p.name.slice(0, 80), email: p.email, uid: p.uid, amount, self: !!p.self,
        sentAt: same ? num(was.sentAt) : 0, confirmedAt: p.self ? (was ? num(was.confirmedAt) : t) || t : same ? num(was.confirmedAt) : 0 };
    });
    const emails = [...new Set([sbMyEmail(), ...F.people.map(p => p.email).filter(Boolean)])];
    const id = old ? old.id : Backend.newId('splits');
    const settled = Object.values(shares).every(x => x.self || x.confirmedAt);
    const data = { title, activityId: str(F.activityId), date: F.date, total: total / 100, payerUid: S.me.uid, payerEmail: sbMyEmail(), payerName: str(S.me.name).slice(0, 120), payerRole: sbRole(),
      mode: F.mode, items: F.mode === 'items' ? F.items.filter(i => sbSen(i.amount) > 0).map(i => ({ desc: str(i.desc).slice(0, 80) || 'Item', amount: sbSen(i.amount) / 100, who: i.who.slice() })) : [],
      extra: F.mode === 'items' ? sbSen(F.extra) / 100 : 0, shares, emails, status: settled ? 'settled' : 'open', last: '', note: str(F.note).replace(/\s+/g, ' ').trim().slice(0, 300),
      receipts: [...(old ? arr(old.receipts) : []), ...F.files.map((f, i) => ({ id: 'r' + (t + i).toString(36), name: f.name, w: f.w, h: f.h, bytes: f.bytes, ...(f.read ? { read: f.read } : {}) }))].slice(0, SB_MAX_RECEIPTS),
      createdAt: old ? old.createdAt : t, updatedAt: t };
    const newRecs = data.receipts.slice(old ? arr(old.receipts).length : 0);
    const ops = [{ op: 'set', col: 'splits', id, data },
      ...newRecs.map((r, i) => { const f = F.files[i]; return { op: 'set', col: `splits/${id}/receipts`, id: r.id, data: { type: f.type, data: f.data, w: f.w, h: f.h, name: f.name, at: t } }; }),
      ...(old ? [] : noteOps(F.people.filter(p => !p.self && p.uid && arr(S.data.members).some(m => m.id === p.uid)).map(p => p.uid), `Split bill: ${title}`, `${S.me.name} paid RM ${money(total / 100)}. Your share is in the Hub.`, { view: 'split', id }))];
    await withBusy(btn, async () => {
      try { await Backend.batch(ops); S.sbF = null; closeModal(); toast(old ? 'Saved' : 'Bill split: everyone in it can see their share'); sbOpen(id); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});

/* ---------------- demo ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, put } = ctx, P_ = (r) => ctx.people.find(p => p.role === r) || ctx.people[0];
  const pub = P_('Publicity Exco'), sec = P_('Secretary'), mm = P_('Multimedia Exco');
  const cm = (typeof DEMO_CLUB !== 'undefined' && DEMO_CLUB[0]) || { uid: 'demo-cm', name: 'Club member', email: 'cm@example.edu' };
  const day = (n) => toDateStr(new Date(t - n * D));
  put('splits', 'sb-demo-1', { title: 'Lunch at the poster shop', activityId: 'act-openmic', date: day(2), total: 54.6, payerUid: pub.uid, payerEmail: pub.email, payerName: pub.name, payerRole: 'Publicity Exco',
    mode: 'equal', items: [], extra: 0, emails: [pub.email, sec.email, mm.email, cm.email], status: 'open', last: '', note: 'DuitNow to my phone number is fine.', receipts: [], createdAt: t - 2 * D, updatedAt: t - D,
    shares: { p0: { name: pub.name, email: pub.email, uid: pub.uid, amount: 13.65, self: true, sentAt: 0, confirmedAt: t - 2 * D },
      p1: { name: sec.name, email: sec.email, uid: sec.uid, amount: 13.65, self: false, sentAt: t - D, confirmedAt: t - D },
      p2: { name: mm.name, email: mm.email, uid: mm.uid, amount: 13.65, self: false, sentAt: t - D / 2, confirmedAt: 0 },
      p3: { name: cm.name, email: cm.email, uid: '', amount: 13.65, self: false, sentAt: 0, confirmedAt: 0 } } });
});
