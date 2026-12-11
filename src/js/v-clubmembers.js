/* =====================================================================
   CLUB MEMBERS (module "clm") — the club's register of members.
   Until now the Hub knew the Executive Committee and each event's crew, and the number of
   "active members" that quorum is worked out from (Art. 8.1.1, 8.2) was typed by hand.
   This keeps one list of the club's members, so that number, the AGM registration list
   (Art. 4.2, 9.1.1) and who has a registration fee recorded all come from the same place.
     clubMembers/{id} = { name, studentId, email, prog, interest, joined, status: 'active' | 'left', leftAt, note,
                          fee: null | { term, at, by, byName }, source: 'hand' | 'import' | 'committee',
                          createdAt, createdBy, createdByName, updatedAt, lastEditedBy, lastEditedByName }
   Read: the committee and the Advisors (never event crew, nor a view-only former committee member).
   Write: the Secretary and the Advisors;
   the Treasurer may change `fee` only. Someone who leaves is marked as left with the date, never
   deleted, so the count for an earlier meeting stays what it was that day.
   Rules: src/rules/65-clubmembers.rules.
   ===================================================================== */
const CLM_MAX = 1000;          // members on the list (the app's limit)
const CLM_IMPORT_MAX = 500;    // rows taken from one file
const CLM_SHOW = 60;           // rows listed before "Show all"
const CLM_REG_FIRST = 18, CLM_REG_NEXT = 24;   // rows on the first / later sheets of the registration list
Object.assign(ICONS, {
  'clm-card': '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.2"/><path d="M5.6 16a3.4 3.4 0 0 1 6.8 0M15 10h3.5M15 13.5h2.5"/>',
});
// Who does what (shown on dashboards, Preview and Club settings, where the article numbers can be changed).
(() => {
  const at = PERMS.findIndex(p => p.key === 'accounts');
  PERMS.splice(at < 0 ? PERMS.length : at + 1, 0,
    { key: 'register', label: 'Keep the list of club members', roles: ['Secretary'], ref: '4.2' },
    { key: 'memberFees', label: 'Record members’ registration fees', roles: ['Treasurer', 'Secretary'], ref: '4.2' });
})();

/* ---------------- data ---------------- */
HOOKS.data.clubMembers = () => [];
HOOKS.watch.push(({ me }) => {
  S.clmErr = '';
  if (me.type === 'crew' || me.type === 'former') return;   // event crew and view-only former members never read the list
  // Its own listener (not the quiet one), so the page can say why the list didn't load.
  watchers.push(Backend.watchCol('clubMembers', (list) => { S.data.clubMembers = list; S.loaded.clubMembers = true; S.clmErr = ''; if (typeof mpSyncSoon === 'function') mpSyncSoon(); scheduleRender(); }, null,
    (e) => { S.data.clubMembers = []; S.loaded.clubMembers = true; S.clmErr = friendlyError(e); scheduleRender(); }));
});

const clmList = () => arr(S.data.clubMembers).filter(m => m && typeof m === 'object' && str(m.name).trim());
const clmById = (id) => clmList().find(m => m.id === id) || null;
const clmCanSee = () => !!S.me && !isCrew() && !isFormer();
const clmCanEdit = () => clmCanSee() && can('register');
const clmCanFee = () => clmCanSee() && can('memberFees');
const clmYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(str(v));
const clmIdKey = (s) => str(s).toUpperCase().replace(/[^A-Z0-9]+/g, '');
const clmSort = (a, b) => str(a.name).localeCompare(str(b.name), undefined, { sensitivity: 'base' });
const clmPlural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
const clmDate = (s) => (clmYmd(s) ? (() => { const d = parseDate(s); return `${d.getDate()} ${MON3[d.getMonth()]} ${d.getFullYear()}`; })() : '');
// Was this person an active member on that day (today when no date is given)?
function clmActiveOn(m, date) {
  const d = clmYmd(date) ? date : todayStr();
  if (clmYmd(m.joined) && m.joined > d) return false;
  if (m.status === 'left') return clmYmd(m.leftAt) && m.leftAt > d;
  return true;
}
const clmActive = (date) => clmList().filter(m => clmActiveOn(m, date)).sort(clmSort);
const clmCount = (date) => clmList().filter(m => clmActiveOn(m, date)).length;
// Members on the list now who joined after that day (so they don't count for it).
const clmJoinedAfter = (date) => (clmYmd(date) ? clmList().filter(m => m.status !== 'left' && clmYmd(m.joined) && m.joined > date).length : 0);
const clmHalf = (n) => Math.ceil(n / 2);   // AGM and EGM: one-half of the active members (Art. 8.1.1, 8.2)
const clmTerm = () => str((S.data.settings || {}).termLabel).trim().slice(0, 40);
const clmFeeNow = (m) => !!(m && m.fee && clmTerm() && str(m.fee.term) === clmTerm());
// The committee member this entry is (same email or student ID), if any.
function clmExco(m) {
  const e = str(m.email).toLowerCase(), k = clmIdKey(m.studentId);
  return S.data.members.find(x => (e && str(x.email).toLowerCase() === e) || (k && clmIdKey(x.studentId) === k)) || null;
}
// Someone already on the list with this student ID or email.
function clmFindDup(x, skipId) {
  const e = str(x.email).toLowerCase(), k = clmIdKey(x.studentId);
  if (!e && !k) return null;
  return clmList().find(m => m.id !== skipId && ((k && clmIdKey(m.studentId) === k) || (e && str(m.email).toLowerCase() === e))) || null;
}
const clmCommitteeMissing = () => committeeSorted().filter(c => !clmFindDup({ email: c.email, studentId: c.studentId }) && !clmList().some(m => nameKey(m.name) === nameKey(c.name)));
// Programmes: the academic calendar's (f-calendar.js), else the college's two.
function clmProgs() {
  const ps = typeof calProgs === 'function' ? calProgs().map(p => ({ key: p.key, label: p.label })) : [];
  return ps.length ? ps : [{ key: 'dip', label: 'Diploma' }, { key: 'ucsi', label: 'UCSI' }];
}
const clmProgLabel = (k) => (clmProgs().find(p => p.key === k) || {}).label || '';
function clmProgFrom(text) {   // "Diploma in …", "UCSI" → a programme key, or ''
  const t = str(text).toLowerCase().trim();
  if (!t) return '';
  const ps = clmProgs();
  const hit = ps.find(p => p.key === t || p.label.toLowerCase() === t) || ps.find(p => t.includes(p.label.toLowerCase()) || t.includes(p.key));
  return hit ? hit.key : '';
}
const clmView = () => S.clm || (S.clm = { tab: 'active', q: '', prog: '', fee: '', all: false });
function clmFiltered() {
  const V = clmView(), q = nameKey(V.q);
  return clmList().filter(m => {
    if (V.tab === 'active' && m.status === 'left') return false;
    if (V.tab === 'left' && m.status !== 'left') return false;
    if (V.prog && (V.prog === '-' ? !!clmProgLabel(m.prog) : m.prog !== V.prog)) return false;
    if (V.fee === 'yes' && !clmFeeNow(m)) return false;
    if (V.fee === 'no' && (clmFeeNow(m) || m.status === 'left')) return false;
    return !q || `${m.name} ${str(m.studentId)} ${str(m.email)} ${str(m.interest)}`.toLowerCase().includes(q);
  }).sort(clmSort);
}
const clmStamp = () => ({ updatedAt: now(), lastEditedBy: S.me.uid, lastEditedByName: S.me.name });
function clmNewDoc(x, source) {
  const t = now();
  return { name: x.name, studentId: x.studentId || '', email: x.email || '', prog: x.prog || '', interest: x.interest || '', joined: clmYmd(x.joined) ? x.joined : '',
    status: 'active', leftAt: '', note: x.note || '', fee: null, source,   // 'hand' | 'import' | 'committee' | 'signup' (w-clubqr.js)
    createdAt: t, createdBy: S.me.uid, createdByName: S.me.name, updatedAt: t, lastEditedBy: S.me.uid, lastEditedByName: S.me.name };
}
async function clmBatches(ops, size = 200) { for (let i = 0; i < ops.length; i += size) await Backend.batch(ops.slice(i, i + size)); }

/* =====================================================================
   PAGE: Club members
   ===================================================================== */
function clmFeeCell(m, term, canFee, inUse) {
  if (!term) return '';
  const by = m.fee ? `Recorded by ${str(m.fee.byName)}${m.fee.at ? ' on ' + stampDate(m.fee.at) : ''}` : '';
  if (clmFeeNow(m)) return `<span class="chip chip-approved plain" title="${esc(by)}">Fee ${esc(term)}</span>${canFee ? `<button class="link-btn small" data-act="clm-fee" data-id="${esc(m.id)}" data-on="0" aria-label="${esc('Remove the fee record of ' + m.name)}">Undo</button>` : ''}`;
  const earlier = m.fee && str(m.fee.term) ? `<span class="chip plain" title="${esc(by)}">Fee ${esc(str(m.fee.term))}</span>` : '';
  if (m.status === 'left') return earlier;
  if (canFee) return `${earlier}<button class="btn btn-subtle btn-sm" data-act="clm-fee" data-id="${esc(m.id)}" data-on="1" aria-label="${esc('Record the fee of ' + m.name)}">Record fee</button>`;
  return earlier || (inUse ? '<span class="chip chip-pending plain">No fee recorded</span>' : '');
}
function clmRow(m, o) {
  const ex = clmExco(m);
  const bits = [str(m.studentId), str(m.email), clmProgLabel(m.prog), str(m.interest)].filter(Boolean);
  const when = m.status === 'left' ? `Left ${clmDate(m.leftAt)}${str(m.note) ? ' · ' + str(m.note) : ''}` : [clmYmd(m.joined) ? `Joined ${clmDate(m.joined)}` : '', str(m.note)].filter(Boolean).join(' · ');
  return `<div class="li clm-row" data-clm-row="${esc(m.id)}">
    ${avatar(m.name, 34)}
    <div class="li-main"><div class="li-title">${esc(m.name)}${ex ? ` <span class="clm-exco">${esc(ex.role)}</span>` : ''}</div>
      ${bits.length ? `<div class="li-sub">${esc(bits.join(' · '))}</div>` : ''}${when ? `<div class="li-sub">${esc(when)}</div>` : ''}</div>
    <div class="li-side">${m.status === 'left' ? '<span class="chip plain">Left</span>' : ''}${clmFeeCell(m, o.term, o.fee, o.inUse)}
      ${typeof mpRowPreview === 'function' ? mpRowPreview(m) : ''}${typeof clqRowBtn === 'function' ? clqRowBtn(m) : ''}${o.ed ? `<button class="btn btn-ghost btn-sm" data-act="clm-edit" data-id="${esc(m.id)}" aria-label="${esc('Edit ' + m.name)}">${ic('edit', 14)} Edit</button>` : ''}</div>
  </div>`;
}
function clmQuorumCard() {
  const n = clmCount(), agm = typeof agmpCurrent === 'function' ? agmpCurrent() : null;
  const onDay = agm && agm.status === 'planned' ? clmCount(agm.date) : null;
  return `<div class="card" data-clm-quorum><div class="card-head"><div><h3>Quorum</h3><div class="sub">AGM and EGM: one-half of the active members (Art. 8.1.1, 8.2)</div></div></div>
    <div class="card-body"><div class="agm-stats clm-two"><div><b>${n}</b><span>active members today</span></div><div><b>${n ? clmHalf(n) : '—'}</b><span>needed for a quorum</span></div></div>
      ${agm ? `<p class="small" style="margin:12px 0 0;color:var(--ink-2)"><b>${esc(agm.title)}</b>, ${esc(fmtDate(agm.date, { year: true }))}${onDay != null && onDay !== n ? `: ${onDay} active on the day, so ${clmHalf(onDay)} needed.` : '.'} Its record (which the minutes carry) takes this number with <b>Use ${onDay != null ? onDay : n}</b> under “Active members in the club”.</p>` : '<p class="small muted" style="margin:12px 0 0">When an AGM or EGM is recorded, its record offers this number under “Active members in the club”.</p>'}
      <div class="row row-wrap" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-act="clm-reg" data-id="${agm ? esc(agm.id) : ''}" ${n ? '' : 'disabled'}>${ic('printer', 14)} Registration list</button>${typeof clqQuorumBtns === 'function' ? clqQuorumBtns() : ''}</div>
      <p class="small muted" style="margin:8px 0 0">A sign-in sheet of the active members for the registration desk (Art. 4.2, 9.1.1).</p></div></div>`;
}
function clmAboutCard() {
  const ed = clmCanEdit();
  return `<div class="card"><div class="card-head"><div><h3>About this list</h3></div></div>
    <div class="card-body small" style="color:var(--ink-2);line-height:1.6">
      <p style="margin:0 0 8px"><b>Who sees it.</b> The Executive Committee and the Advisors. Event crew and view-only former committee members can’t open it.</p>
      <p style="margin:0 0 8px"><b>Who changes it.</b> The Secretary and the Advisors. The Treasurer records the registration fee (Art. 4.2).</p>
      <p style="margin:0 0 8px"><b>When someone leaves.</b> Mark them as left with the date instead of deleting them, so the count for an earlier meeting stays what it was on that day.</p>
      <p style="margin:0">Keep only what the club needs: a name, and a student ID or email to tell two people apart. No phone numbers or home addresses.</p>
      ${ed || isAdmin() ? `<div class="row row-wrap" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-act="clm-export" ${clmList().length ? '' : 'disabled'}>${ic('file', 14)} Download as a spreadsheet (CSV)</button></div>` : ''}
    </div></div>`;
}
function renderClubMembers() {
  if (!clmCanSee()) return '';
  const V = clmView(), all = clmList(), ed = clmCanEdit(), fee = clmCanFee(), term = clmTerm();
  const active = all.filter(m => m.status !== 'left'), left = all.filter(m => m.status === 'left');
  const paid = active.filter(clmFeeNow).length;
  const head = pageHead('Club members', `The club’s list of members${term ? ' for term ' + esc(term) : ''}. The number of active members is what quorum at the AGM is worked out from.`,
    ed ? `<button class="btn btn-ghost" data-act="clm-import">${ic('list', 16)} Import a list</button><button class="btn btn-primary" data-act="clm-add">${ic('userPlus', 16)} Add a member</button>` : '');
  if (!S.loaded.clubMembers) return head + `<div class="card"><div class="empty"><div class="spinner" style="margin:0 auto"></div></div></div>`;
  if (S.clmErr) return head + `<div class="notice" role="alert" data-clm-err>${ic('alert', 17)}<div><b>The list couldn’t load.</b> ${esc(S.clmErr)} If the Hub was updated recently, an Advisor needs to publish the new <span class="mono">firestore.rules</span> in Firebase (Firestore → Rules).</div></div>`;
  const list = clmFiltered();
  const shown = V.all ? list : list.slice(0, CLM_SHOW);
  const o = { ed, fee, term, inUse: paid > 0 };
  const missing = ed ? clmCommitteeMissing() : [];
  const progsUsed = clmProgs().filter(p => all.some(m => m.prog === p.key));
  const unpaidShown = fee && term ? list.filter(m => m.status !== 'left' && !clmFeeNow(m)) : [];
  const filtering = !!(V.q.trim() || V.prog || V.fee);
  const stats = `<div class="agm-stats clm-stats" data-clm-stats>
      <div><b>${active.length}</b><span>active members</span></div>
      <div><b>${active.length ? clmHalf(active.length) : '—'}</b><span>needed for a quorum</span></div>
      <div><b>${term ? `${paid}<small> of ${active.length}</small>` : '—'}</b><span>${term ? 'fee recorded for ' + esc(term) : 'fee recorded (set the term first)'}</span></div>
      <div><b>${left.length}</b><span>left the club</span></div></div>`;
  const tabs = [['active', 'Active', active.length], ['left', 'Left', left.length], ['all', 'Everyone', all.length]];
  const tools = `<div class="clm-tools">
      <div class="seg" role="tablist">${tabs.map(([k, l, n]) => `<button class="${V.tab === k ? 'on' : ''}" data-act="clm-tab" data-tab="${k}">${l} <span class="muted">${n}</span></button>`).join('')}</div>
      <input class="input clm-q" type="search" id="clm-q" maxlength="60" autocomplete="off" value="${esc(V.q)}" placeholder="Search a name, student ID or email" aria-label="Search the list">
      ${progsUsed.length > 1 || V.prog ? `<select class="input input-sm" data-change="clm-prog" aria-label="Programme"><option value="">Every programme</option>${clmProgs().map(p => `<option value="${esc(p.key)}" ${V.prog === p.key ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}<option value="-" ${V.prog === '-' ? 'selected' : ''}>Programme not set</option></select>` : ''}
      ${term ? `<select class="input input-sm" data-change="clm-feef" aria-label="Fee"><option value="">Fee: everyone</option><option value="yes" ${V.fee === 'yes' ? 'selected' : ''}>Fee recorded for ${esc(term)}</option><option value="no" ${V.fee === 'no' ? 'selected' : ''}>No fee recorded for ${esc(term)}</option></select>` : ''}
    </div>`;
  const empty = !all.length
    ? emptyState('clm-card', 'No members on the list yet', ed ? 'Import the sign-up list, or add people one by one. The committee can be added in one go.' : 'The Secretary keeps this list.')
    : emptyState('clm-card', filtering ? 'Nobody matches' : V.tab === 'left' ? 'Nobody has left' : 'Nobody here', filtering ? '<button class="link-btn" data-act="clm-clear">Clear the search and filters</button>' : '');
  const main = `<div class="card"><div class="card-head"><div><h3>${V.tab === 'left' ? 'Left the club' : V.tab === 'all' ? 'Everyone on the list' : 'Active members'}</h3><div class="sub">${filtering ? `${list.length} of ${V.tab === 'left' ? left.length : V.tab === 'all' ? all.length : active.length} shown` : 'By name'}</div></div>
      ${unpaidShown.length > 1 ? `<button class="btn btn-subtle btn-sm" data-act="clm-fee-all">${ic('coins', 14)} Record the fee for all ${unpaidShown.length}</button>` : ''}</div>
    <div class="list" data-clm-list>${shown.length ? shown.map(m => clmRow(m, o)).join('') : empty}</div>
    ${list.length > shown.length ? `<div class="li"><button class="btn btn-subtle btn-sm" data-act="clm-all">Show all ${list.length}</button><span class="small muted">Showing the first ${shown.length}</span></div>` : ''}</div>`;
  const committeeNote = missing.length ? `<div class="notice info" style="margin-bottom:16px" data-clm-missing>${ic('info', 17)}<div><b>${clmPlural(missing.length, 'committee member isn’t', 'committee members aren’t')} on the list yet:</b> ${esc(missing.map(c => c.name).join(', '))}. They are club members too and count for the quorum. <button class="link-btn" data-act="clm-committee">Add ${missing.length === 1 ? 'them' : 'all ' + missing.length}</button></div></div>` : '';
  return head + stats + committeeNote + tools + `<div class="grid g-main" style="align-items:start"><div class="stack">${typeof clqSignupList === 'function' ? clqSignupList() : ''}${main}</div><div class="stack">${clmQuorumCard()}${typeof clqSideCards === 'function' ? clqSideCards() : ''}${typeof mpSigninCard === 'function' ? mpSigninCard() : ''}${clmAboutCard()}</div></div>`;
}
HOOKS.views.register = { title: 'Club members', render: renderClubMembers, crew: false };
HOOKS.nav.push({ v: 'register', icon: 'clm-card', who: 'admin', after: 'accounts' });
HOOKS.nav.push({ v: 'register', icon: 'clm-card', who: 'member', after: 'team' });
// Typing in the search box: keep the text and list as you type (render keeps the caret by the input's id).
document.addEventListener('input', (e) => {
  if (!e.target || e.target.id !== 'clm-q' || S.view !== 'register') return;
  const V = clmView(); V.q = e.target.value; V.all = false; scheduleRender();
});

/* ---------------- add / edit ---------------- */
function clmForm(m) {
  const x = m || {}, ps = clmProgs(), T = todayStr();
  openModal(`${modalHead(m ? 'Edit member' : 'Add a member')}
    <form data-form="clm-member" data-id="${m ? esc(m.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="clm-name">Name<span class="req">*</span></label><input class="input" id="clm-name" name="name" maxlength="80" value="${esc(x.name || '')}" placeholder="Full name, as on the student card" autocomplete="off"></div>
      <div class="field"><label for="clm-sid">Student ID</label><input class="input" id="clm-sid" name="studentId" maxlength="30" value="${esc(x.studentId || '')}" autocomplete="off"></div>
      <div class="field"><label for="clm-email">Email</label><input class="input" id="clm-email" name="email" type="email" maxlength="120" value="${esc(x.email || '')}" autocomplete="off"></div>
      <div class="field"><label for="clm-prog">Programme</label><select class="input" id="clm-prog" name="prog"><option value="">Not set</option>${ps.map(p => `<option value="${esc(p.key)}" ${x.prog === p.key ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div>
      <div class="field"><label for="clm-int">Section or instrument</label><input class="input" id="clm-int" name="interest" maxlength="80" value="${esc(x.interest || '')}" placeholder="e.g. Vocals, guitar, dance"></div>
      <div class="field"><label for="clm-joined">Joined the club</label><input class="input" id="clm-joined" name="joined" type="date" max="${T}" value="${esc(m ? str(x.joined) : T)}"><span class="help">They count as a member from this date. Leave it empty for someone who was a member before this list was started.</span></div>
      ${m && m.status === 'left' ? `<div class="field"><label for="clm-left">Left the club<span class="req">*</span></label><input class="input" id="clm-left" name="leftAt" type="date" max="${T}" value="${esc(str(x.leftAt))}"></div>` : ''}
      <div class="field full"><label for="clm-note">Note</label><input class="input" id="clm-note" name="note" maxlength="300" value="${esc(x.note || '')}" placeholder="Optional"></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot">${m ? `<div class="left">${m.status === 'left' ? `<button type="button" class="btn btn-ghost" data-act="clm-back" data-id="${esc(m.id)}">Back to active</button>` : `<button type="button" class="btn btn-ghost" data-act="clm-left" data-id="${esc(m.id)}">Mark as left</button>`}<button type="button" class="btn btn-danger" data-act="clm-delete" data-id="${esc(m.id)}">${ic('trash', 14)} Delete</button></div>` : ''}
      <button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${m ? 'Save' : 'Add to the list'}</button></div></form>`);
}
function clmLeftForm(m) {
  const T = todayStr();
  openModal(`${modalHead(`${esc(m.name)} has left the club`)}
    <form data-form="clm-left" data-id="${esc(m.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="color:var(--ink-2)">They stay on the list under <b>Left</b> and stop counting as an active member from this date. Meetings before it still count them.</p>
      <div class="field"><label for="clm-left-on">Left on<span class="req">*</span></label><input class="input" id="clm-left-on" name="leftAt" type="date" max="${T}" ${clmYmd(m.joined) ? `min="${esc(m.joined)}"` : ''} value="${T}"></div>
      <div class="field full"><label for="clm-left-note">Note</label><input class="input" id="clm-left-note" name="note" maxlength="300" value="${esc(str(m.note))}" placeholder="Optional, e.g. graduated"></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="clm-edit" data-id="${esc(m.id)}">Back</button><button class="btn btn-primary" type="submit">Mark as left</button></div></form>`);
}
// The form's fields, checked. Returns { data } or { err, focus }.
function clmClean(fd, old) {
  const one = (k, n) => val(fd, k).replace(/\s+/g, ' ').slice(0, n);
  const name = one('name', 80), studentId = one('studentId', 30), email = one('email', 120).toLowerCase(), interest = one('interest', 80), note = one('note', 300);
  const prog = clmProgs().some(p => p.key === val(fd, 'prog')) ? val(fd, 'prog') : '';
  const joined = val(fd, 'joined'), T = todayStr();
  if (!name) return { err: 'Enter the member’s name.', focus: 'clm-name' };
  if (email && !validEmail(email)) return { err: 'That doesn’t look like an email address.', focus: 'clm-email' };
  if (joined && (!clmYmd(joined) || joined > T)) return { err: 'The joining date can’t be after today.', focus: 'clm-joined' };
  const dup = clmFindDup({ email, studentId }, old ? old.id : '');
  if (dup) return { err: `${dup.name} is already on the list with this ${clmIdKey(studentId) && clmIdKey(dup.studentId) === clmIdKey(studentId) ? 'student ID' : 'email'}${dup.status === 'left' ? ' (under Left: open them and press Back to active)' : ''}.`, focus: clmIdKey(studentId) && clmIdKey(dup.studentId) === clmIdKey(studentId) ? 'clm-sid' : 'clm-email' };
  const data = { name, studentId, email, prog, interest, joined, note };
  if (old && old.status === 'left') {
    const leftAt = val(fd, 'leftAt');
    if (!clmYmd(leftAt) || leftAt > T) return { err: 'Enter the date they left (not after today).', focus: 'clm-left' };
    if (joined && leftAt < joined) return { err: 'They can’t have left before they joined.', focus: 'clm-left' };
    data.leftAt = leftAt;
  }
  return { data };
}
Object.assign(FORMS, {
  async 'clm-member'(form, fd, btn) {
    if (!clmCanEdit()) return formErr(form, 'Only the Secretary or an Advisor can change the list.');
    const old = form.dataset.id ? clmById(form.dataset.id) : null;
    if (form.dataset.id && !old) return formErr(form, 'This member is no longer on the list.');
    const res = clmClean(fd, old);
    if (res.err) { formErr(form, res.err); const f = document.getElementById(res.focus); if (f) f.focus(); return; }
    if (!old && clmList().length >= CLM_MAX) return formErr(form, `The list holds up to ${CLM_MAX} members.`);
    await withBusy(btn, async () => {
      try {
        if (old) await Backend.updateDoc('clubMembers', old.id, { ...res.data, ...clmStamp() });
        else await Backend.setDoc('clubMembers', Backend.newId('clubMembers'), clmNewDoc(res.data, 'hand'));
        closeModal(); toast(old ? 'Saved' : `${res.data.name} added to the list`);
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'clm-left'(form, fd, btn) {
    if (!clmCanEdit()) return formErr(form, 'Only the Secretary or an Advisor can change the list.');
    const m = clmById(form.dataset.id);
    if (!m) return formErr(form, 'This member is no longer on the list.');
    const leftAt = val(fd, 'leftAt'), note = val(fd, 'note').replace(/\s+/g, ' ').slice(0, 300);
    if (!clmYmd(leftAt) || leftAt > todayStr()) return formErr(form, 'Enter the date they left (not after today).');
    if (clmYmd(m.joined) && leftAt < m.joined) return formErr(form, `They joined on ${fmtDate(m.joined, { year: true })}, so they can’t have left before that.`);
    await withBusy(btn, async () => {
      try { await Backend.updateDoc('clubMembers', m.id, { status: 'left', leftAt, note, ...clmStamp() }); closeModal(); toast(`${m.name} marked as left`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(CHANGES, {
  'clm-prog': (el) => { const V = clmView(); V.prog = el.value; V.all = false; render(); },
  'clm-feef': (el) => { const V = clmView(); V.fee = el.value; V.all = false; render(); },
  'clm-reg-ids': (el) => clmRegOpen(el.dataset.id || '', el.checked),
});
Object.assign(ACTS, {
  'clm-tab': (d) => { const V = clmView(); V.tab = d.tab; V.all = false; render(); },
  'clm-all': () => { clmView().all = true; render(); },
  'clm-clear': () => { const V = clmView(); V.q = ''; V.prog = ''; V.fee = ''; render(); },
  'clm-add': () => { if (!clmCanEdit()) return toast('Only the Secretary or an Advisor can change the list.', true); clmForm(null); },
  'clm-edit': (d) => { const m = clmById(d.id); if (!m || !clmCanEdit()) return; modalCleanup = null; clmForm(m); },
  'clm-left': (d) => { const m = clmById(d.id); if (!m || !clmCanEdit()) return; modalCleanup = null; clmLeftForm(m); },
  async 'clm-back'(d, el) {
    const m = clmById(d.id); if (!m || !clmCanEdit()) return;
    const dup = clmFindDup({ email: m.email, studentId: m.studentId }, m.id);
    if (dup && dup.status !== 'left') return toast(`${dup.name} is on the list with the same student ID or email. Remove one of the two first.`, true);
    await withBusy(el, async () => {
      try { await Backend.updateDoc('clubMembers', m.id, { status: 'active', leftAt: '', ...clmStamp() }); closeModal(); toast(`${m.name} is an active member again`); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'clm-delete'(d) {
    const m = clmById(d.id); if (!m || !clmCanEdit()) return;
    const yes = await confirmDialog({ title: `Delete ${m.name} from the list?`, danger: true, confirm: 'Delete',
      body: `Only for an entry added by mistake. If ${esc(m.name)} has left the club, go back and press <b>Mark as left</b>, so the count for earlier meetings stays right. Deleting can’t be undone.` });
    if (!yes) return;
    try { await Backend.deleteDoc('clubMembers', m.id); toast(`${m.name} deleted from the list`); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'clm-fee'(d, el) {
    if (!clmCanFee()) return toast('The Treasurer, the Secretary or an Advisor records fees.', true);
    const m = clmById(d.id), term = clmTerm(); if (!m) return;
    if (!term) return toast('Set the term in Club settings first.', true);
    const on = d.on === '1';
    await withBusy(el, async () => {
      try { await Backend.updateDoc('clubMembers', m.id, { fee: on ? { term, at: now(), by: S.me.uid, byName: S.me.name } : null, ...clmStamp() }); toast(on ? `Fee recorded for ${m.name}` : `Fee record removed for ${m.name}`); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'clm-fee-all'(d, el) {
    if (!clmCanFee()) return toast('The Treasurer, the Secretary or an Advisor records fees.', true);
    const term = clmTerm(); if (!term) return;
    const list = clmFiltered().filter(m => m.status !== 'left' && !clmFeeNow(m));
    if (!list.length) return;
    const yes = await confirmDialog({ title: `Record the fee for ${clmPlural(list.length, 'member')}?`, confirm: 'Record the fee',
      body: `For term ${esc(term)}: ${esc(list.slice(0, 6).map(m => m.name).join(', '))}${list.length > 6 ? ` and ${list.length - 6} more` : ''}. Do this once the money has been received. Each one can be undone.` });
    if (!yes) return;
    const t = now();
    try { await clmBatches(list.map(m => ({ op: 'update', col: 'clubMembers', id: m.id, data: { fee: { term, at: t, by: S.me.uid, byName: S.me.name }, ...clmStamp() } }))); toast(`Fee recorded for ${clmPlural(list.length, 'member')}`); }
    catch (e) { toast(friendlyError(e), true); }
  },
  async 'clm-committee'(d, el) {
    if (!clmCanEdit()) return;
    const list = clmCommitteeMissing(); if (!list.length) return;
    if (clmList().length + list.length > CLM_MAX) return toast(`The list holds up to ${CLM_MAX} members.`, true);
    await withBusy(el, async () => {
      try {
        await clmBatches(list.map(c => ({ op: 'set', col: 'clubMembers', id: Backend.newId('clubMembers'),
          data: clmNewDoc({ name: str(c.name).slice(0, 80), studentId: str(c.studentId).slice(0, 30), email: validEmail(str(c.email).toLowerCase()) ? str(c.email).toLowerCase().slice(0, 120) : '', prog: /^[a-z0-9-]{0,20}$/.test(str(c.prog)) ? str(c.prog) : '' }, 'committee') })));
        toast(`${clmPlural(list.length, 'committee member')} added to the list`);
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
  'clm-export': () => { if (!clmCanEdit() && !isAdmin()) return; recDownloadText(`MPAC ${todayStr()} club-members.csv`, recCsv(clmExportRows())); },
  'clm-reg': (d) => clmRegOpen(d.id || '', false),
  // "Use 61" under Active members in the club: the AGM / EGM record (l-agm.js; an AGM's minutes carry that record)
  // and minutes of a general meeting that isn't linked to one (7-docs.js).
  'clm-use-agm': (d) => { const el = document.getElementById('agm_activeMembers'); if (!el) return; el.value = String(num(d.n)); el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); },
  'clm-use-doc': (d) => { if (!S.doc || S.view !== 'doc') return; setPath(S.doc.draft, 'body.activeMembers', num(d.n)); markDirty('body.activeMembers'); render(); },
});

/* ---------------- the number for the quorum (AGM record, minutes) ---------------- */
// Shown under "Active members in the club" while editing: the list's count on the meeting's day and a button to use it.
// Not offered for a past record of an earlier term (legacy): today's list can't speak for it.
function clmCountHint(date, act, current) {
  if (!clmCanSee() || !S.loaded.clubMembers || S.clmErr || !clmList().length) return '';
  const n = clmCount(date), same = str(current) !== '' && num(current) === n;
  const when = clmYmd(date) && date !== todayStr() ? ` on ${fmtDate(date, { year: true })}` : '';
  const later = clmJoinedAfter(date);
  return `<span class="clm-hint" data-clm-hint>Club members list: <b>${n}</b> active${esc(when)}${later ? ` (${later} more joined after that day)` : ''}.${same ? '' : ` <button type="button" class="link-btn" data-act="${esc(act)}" data-n="${n}">Use ${n}</button>`}</span>`;
}
// An AGM or EGM planned in the Hub: the number on the day and the registration list.
function clmMeetingCard(m) {
  if (!clmCanSee() || typeof agmIs !== 'function' || !agmIs(m) || m.legacy || m.status === 'cancelled' || !S.loaded.clubMembers || S.clmErr) return '';
  const n = clmCount(m.date);
  if (!clmList().length) return `<div class="card" data-clm-meeting><div class="card-head"><div><h3>Club members</h3><div class="sub">For registration and the quorum</div></div></div>
    <div class="card-body"><p class="small" style="margin:0 0 10px;color:var(--ink-2)">The list of club members is empty, so the number of active members has to be typed in by hand.</p><button class="btn btn-ghost btn-sm" data-act="nav" data-view="register">${ic('clm-card', 14)} Club members</button></div></div>`;
  return `<div class="card" data-clm-meeting><div class="card-head"><div><h3>Club members</h3><div class="sub">For registration and the quorum</div></div></div>
    <div class="card-body"><div class="agm-stats clm-two"><div><b>${n}</b><span>active members on ${esc(fmtDate(m.date))}</span></div><div><b>${n ? clmHalf(n) : '—'}</b><span>needed for a quorum</span></div></div>
      ${clmJoinedAfter(m.date) ? `<p class="small muted" style="margin:10px 0 0">${clmPlural(clmJoinedAfter(m.date), 'member')} on the list joined after that day and ${clmJoinedAfter(m.date) === 1 ? 'isn’t' : 'aren’t'} counted. If a joining date is wrong, correct it in Club members.</p>` : ''}
      <div class="row row-wrap" style="margin-top:12px">${typeof clqMeetingBtn === 'function' ? clqMeetingBtn(m) : ''}<button class="btn btn-ghost btn-sm" data-act="clm-reg" data-id="${esc(m.id)}" ${n ? '' : 'disabled'}>${ic('printer', 14)} Registration list</button><button class="btn btn-subtle btn-sm" data-act="nav" data-view="register">${ic('clm-card', 14)} Club members</button></div></div></div>`;
}
HOOKS.meetingCards.push(clmMeetingCard);
// AGM page checklist: the registration list item gets its button.
if (typeof AGMP_ITEMS !== 'undefined') {
  const it = AGMP_ITEMS.find(x => x.id === 'agm-reg');
  if (it) it.act = (m) => clmCanSee() && clmList().length ? `<button class="btn btn-ghost btn-sm" data-act="clm-reg" data-id="${esc(m.id)}">${ic('printer', 13)} Registration list</button>` : `<button class="btn btn-ghost btn-sm" data-act="nav" data-view="register">${ic('clm-card', 13)} Club members</button>`;
}
HOOKS.overviewCards.push(() => {
  if (!isAdmin() || !S.loaded.clubMembers || S.clmErr) return '';
  const n = clmCount(), term = clmTerm(), paid = clmList().filter(m => m.status !== 'left' && clmFeeNow(m)).length;
  return `<div class="card" data-clm-overview><div class="card-head"><div><h3>Club members</h3><div class="sub">${n ? `Quorum at a general meeting: ${clmHalf(n)}` : 'The list is empty'}</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="register">Open</button></div>
    <div class="card-body"><div class="agm-stats clm-two"><div><b>${n}</b><span>active members</span></div><div><b>${term ? paid : '—'}</b><span>${term ? 'fee recorded for ' + esc(term) : 'fee recorded'}</span></div></div></div></div>`;
});
// The Secretary is asked to start the list while it is empty.
HOOKS.todos.push(() => myRole() === 'Secretary' && S.loaded.clubMembers && !S.clmErr && !clmList().length
  ? [{ icon: 'clm-card', title: 'Start the list of club members', sub: 'Quorum at the AGM is worked out from the number of active members (Art. 8.1.1)', act: 'data-act="nav" data-view="register"', cta: 'Club members' }] : []);

/* ---------------- registration list (print) ---------------- */
const CLM_REG_CSS = `.rg-head { text-align: center; line-height: 1.4; } .rg-head .club { font-weight: 700; font-size: 11.5pt; }
h1.t.rg { text-align: center; margin: 5mm 0 5mm; }
table.rg td, table.rg th { padding: 3pt 6pt; vertical-align: middle; } table.rg td { height: 8.6mm; } table.rg { margin-bottom: 4mm; }
.rg-sum { font-size: 9.5pt; margin: 0 0 4mm; } .rg-foot { margin-top: 6mm; font-size: 9.5pt; line-height: 2.1; } .rg-pg { font-size: 8.5pt; color: #555; text-align: right; }`;
function clmRegHTML(m, withIds) {
  const date = m ? m.date : todayStr(), list = clmActive(date), n = list.length;
  const gm = m && typeof agmIs === 'function' && agmIs(m);
  const pages = []; let i = 0;
  while (i < n || !pages.length) { const size = pages.length ? CLM_REG_NEXT : CLM_REG_FIRST; pages.push(list.slice(i, i + size)); i += size; }
  const table = (rows, from) => `<table class="f rg"><tr><th class="b c" style="width:12mm">No.</th><th class="b">Name</th>${withIds ? '<th class="b" style="width:32mm">Student ID</th>' : ''}<th class="b" style="width:${withIds ? 52 : 68}mm">Signature</th></tr>
      ${rows.map((x, k) => `<tr><td class="c">${from + k + 1}</td><td>${P(x.name)}</td>${withIds ? `<td>${P(x.studentId)}</td>` : ''}<td></td></tr>`).join('')}</table>`;
  let from = 0;
  const sheets = pages.map((rows, p) => {
    const head = p === 0 ? `<div class="rg-head"><div class="club">${P(CLUB_FULL.toUpperCase())}</div></div>
      <h1 class="t rg">REGISTRATION LIST${m ? ': ' + P(str(m.title).toUpperCase()) : ''}</h1>
      <table class="kv" style="margin:0 0 4mm"><tr><td>Date</td><td>:</td><td>${P(longDate(date))}</td></tr>${m && m.time ? `<tr><td>Time</td><td>:</td><td>${P(timeRange(m.time, m.endTime))}</td></tr>` : ''}${m && m.venue ? `<tr><td>Venue</td><td>:</td><td>${P(m.venue)}</td></tr>` : ''}</table>
      <p class="rg-sum">Active members of the club on this date: <b>${n}</b>.${gm || !m ? ` A quorum is one-half of the active members: <b>${clmHalf(n)}</b> (Art. ${m && m.meetingType === 'egm' ? '8.2' : '8.1.1'}).` : ''} Members sign next to their name on arrival.</p>` : '';
    const out = `${head}${table(rows, from)}${p === pages.length - 1 ? `<div class="rg-foot">Members present: ____________ of ${n}${gm || !m ? `&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Quorum (${clmHalf(n)}): met / not met` : ''}<br>Counted by: ______________________________ (Secretary)&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Time: ____________</div>` : ''}${pages.length > 1 ? `<div class="rg-pg">Page ${p + 1} of ${pages.length}</div>` : ''}`;
    from += rows.length;
    return out;
  });
  return printShell(`Registration list${m ? ' - ' + m.title : ''}`, sheets, { css: CLM_REG_CSS });
}
function clmRegOpen(mid, withIds) {
  if (!clmCanSee()) return;
  const m = mid ? meetingById(mid) : null;
  const n = clmCount(m ? m.date : '');
  if (!n) return toast('There are no active members on the list for that date.', true);
  openPrintPreview(clmRegHTML(m, !!withIds), { title: 'Registration list',
    top: `<div class="row row-wrap" style="margin-bottom:10px;gap:14px"><label class="check"><input type="checkbox" data-change="clm-reg-ids" data-id="${esc(mid || '')}" ${withIds ? 'checked' : ''}> <span>Show student IDs</span></label><span class="small muted">${clmPlural(n, 'active member')}${m ? ' on ' + esc(fmtDate(m.date, { year: true })) : ' today'}, by name</span></div>` });
}

/* ---------------- spreadsheet (this page, and Club settings → Download spreadsheets) ---------------- */
function clmExportRows() {
  const rows = [['Name', 'Student ID', 'Email', 'Programme', 'Section or instrument', 'Joined', 'Status', 'Left on', 'Fee recorded for', 'Committee position', 'Note']];
  clmList().slice().sort((a, b) => (a.status === 'left') - (b.status === 'left') || clmSort(a, b)).forEach(m => {
    const ex = clmExco(m);
    rows.push([m.name, str(m.studentId), str(m.email), clmProgLabel(m.prog), str(m.interest), str(m.joined), m.status === 'left' ? 'Left' : 'Active', str(m.leftAt), m.fee ? str(m.fee.term) : '', ex ? ex.role : '', str(m.note)]);
  });
  return rows;
}
if (typeof EXP_CSV !== 'undefined') EXP_CSV.splice(1, 0, ['clubMembers', 'club-members.csv', 'The list of club members, with who has left and the fee recorded', clmExportRows]);
if (typeof EXP_COLS !== 'undefined') EXP_COLS.push(['clubMembers', 'clubMembers']);   // in the backup as its own list

/* =====================================================================
   IMPORT a list: the sign-up sheet, a form's responses, or HEXBEAT's export.
   Needs a Name column; Student ID, Email, Programme, Section or instrument and Joined are read when present.
   Nothing already on the list is overwritten: a row for someone on it only fills in what is empty.
   ===================================================================== */
const CLM_FILL = ['studentId', 'email', 'prog', 'interest', 'joined'];
const CLM_FILL_LABEL = { studentId: 'student ID', email: 'email', prog: 'programme', interest: 'section', joined: 'joining date' };
function clmImportParse(text) {
  const rows = recCsvRows(text);
  let hi = -1, col = null;
  for (let i = 0; i < Math.min(rows.length, 6) && !col; i++) {
    const h = rows[i].map(c => str(c).toLowerCase().trim());
    const used = [];
    const f = (re, not) => { const j = h.findIndex((x, k) => re.test(x) && !used.includes(k) && !(not && not.test(x))); if (j >= 0) used.push(j); return j; };
    const sid = f(/student\s*(id|no|number)|matric|^id$|\bid\s*(no|number)\.?$/), email = f(/e-?mail/);
    const name = f(/name|nama/, /user\s*name|file|event|club|activity/);
    if (name < 0) continue;
    col = { name, sid, email, prog: f(/program|course|^prog\b/), interest: f(/interest|instrument|section|talent|skill|plays?\b/), joined: f(/join/), type: f(/^(type|entry|kind)$/) };
    hi = i;
  }
  // A plain list of names, one per line, with no heading row.
  if (!col && rows.length && rows.every(r => r.filter(c => str(c).trim()).length === 1 && !/@|\d{4,}/.test(r.join(' ')))) {
    const j = rows[0].findIndex(c => str(c).trim());
    if (rows.every(r => str(r[j]).trim())) col = { name: j, sid: -1, email: -1, prog: -1, interest: -1, joined: -1, type: -1 };
  }
  if (!col) return { err: rows.length ? 'Couldn’t find a Name column. The first row should be the column headings, with one called Name.' : 'There is nothing in it.', people: [], blank: 0, merged: 0, over: 0 };
  const T = todayStr(), people = [], byKey = new Map();
  let blank = 0, merged = 0, over = 0;
  rows.slice(hi + 1).forEach((r, k) => {
    const cell = (j) => (j >= 0 ? str(r[j]).replace(/\s+/g, ' ').trim() : '');
    if (col.type >= 0 && /declin|not\s*interested/i.test(cell(col.type))) return;   // HEXBEAT's "not interested" rows
    const name = cell(col.name).slice(0, 80);
    if (!name) { if (r.some(c => str(c).trim())) blank++; return; }
    const x = { row: hi + k + 2, name, studentId: cell(col.sid).slice(0, 30), email: cell(col.email).toLowerCase().slice(0, 120), prog: clmProgFrom(cell(col.prog)), interest: cell(col.interest).slice(0, 80), joined: recDateFrom(cell(col.joined)), badEmail: false };
    if (x.email && !validEmail(x.email)) { x.email = ''; x.badEmail = true; }
    if (x.joined > T) x.joined = '';
    // The same person twice in the file (same student ID or email): one entry; later rows fill in what is missing.
    const keys = [clmIdKey(x.studentId) && 'id:' + clmIdKey(x.studentId), x.email && 'em:' + x.email].filter(Boolean);
    const first = keys.map(key => byKey.get(key)).find(Boolean);
    if (first) { CLM_FILL.forEach(fk => { if (!first[fk] && x[fk]) first[fk] = x[fk]; }); merged++; keys.forEach(key => byKey.set(key, first)); return; }
    if (people.length >= CLM_IMPORT_MAX) { over++; return; }
    keys.forEach(key => byKey.set(key, x)); people.push(x);
  });
  return { err: '', people, blank, merged, over };
}
// What would happen to each row, against the list as it is now.
function clmImportPlan(people) {
  const have = clmList(), seen = new Set();
  return people.map(x => {
    const idk = clmIdKey(x.studentId), nk = nameKey(x.name);
    let hit = have.find(m => (idk && clmIdKey(m.studentId) === idk) || (x.email && str(m.email).toLowerCase() === x.email));
    if (!hit) {
      // Same name and nothing says they're different people: the same person. A different student ID: someone else
      // (a new member). A different email only: can't tell, so the row is skipped and can be added by hand.
      const byName = have.filter(m => nameKey(m.name) === nk);
      const otherId = (m) => !!(idk && clmIdKey(m.studentId) && clmIdKey(m.studentId) !== idk);
      const otherMail = (m) => !!(x.email && str(m.email) && str(m.email).toLowerCase() !== x.email);
      hit = byName.find(m => !otherId(m) && !otherMail(m));
      if (!hit && byName.some(m => !otherId(m))) return { ...x, status: 'name', hit: byName.find(m => !otherId(m)) };
    }
    if (hit) {
      if (hit.status === 'left') return { ...x, status: 'left', hit };
      const add = {};
      CLM_FILL.forEach(fk => { if (!str(hit[fk]) && x[fk]) add[fk] = x[fk]; });
      if (add.email && have.some(m => m.id !== hit.id && str(m.email).toLowerCase() === add.email)) delete add.email;
      if (add.studentId && have.some(m => m.id !== hit.id && clmIdKey(m.studentId) === clmIdKey(add.studentId))) delete add.studentId;
      return Object.keys(add).length ? { ...x, status: 'fill', hit, add } : { ...x, status: 'same', hit };
    }
    if (!idk && !x.email) { if (seen.has(nk)) return { ...x, status: 'twice' }; seen.add(nk); }
    return { ...x, status: 'new' };
  });
}
const CLM_IMP_LABEL = { new: ['New member', 'chip-accent'], fill: ['Adds details', 'chip-pending'], same: ['Already on the list', 'chip-draft'], left: ['Left the club: not changed', 'chip-draft'], name: ['Same name as a member: skipped', 'chip-rejected'], twice: ['Listed twice: skipped', 'chip-rejected'] };
function clmImportTemplate() {
  return recCsv([['Name', 'Student ID', 'Email', 'Programme', 'Section or instrument', 'Joined'],
    ['Example: Lim Jun Hao', 'VC250011', 'lim.jun.hao@students.example.edu', 'Diploma', 'Guitar', todayStr()], ['Example: Nur Farah Hani', 'VC250012', '', 'UCSI', 'Vocals', '']]);
}
function clmImportModal() {
  const I = S.clmImp; if (!I) return;
  if (!I.res) {
    openModal(`${modalHead('Import a list of members')}
      <div class="modal-body">
        <p style="color:var(--ink-2);margin-bottom:14px">Bring in the sign-up sheet, a form’s responses or HEXBEAT’s export. It needs a <b>Name</b> column; <b>Student ID</b>, <b>Email</b>, <b>Programme</b>, <b>Section or instrument</b> and <b>Joined</b> are read when they’re there, and other columns are ignored. You see what happens to every row before anything is saved, and nobody already on the list is overwritten.</p>
        <div class="imp-opt"><div class="label">1. Paste a Google Sheet link</div>
          <div class="row" style="gap:8px"><input class="input" id="clm-imp-url" type="url" value="${esc(I.url)}" placeholder="https://docs.google.com/spreadsheets/d/…" style="flex:1;min-width:0"><button type="button" class="btn btn-primary" data-act="clm-imp-link">Load</button></div>
          <span class="help">The sheet must be shared as <b>Anyone with the link</b>. If it won’t load, use 2 or 3.</span></div>
        <div class="imp-opt"><div class="label">2. Or copy the cells and paste them here</div>
          <textarea class="input" id="clm-imp-paste" rows="4" placeholder="Select the table including the header row, copy, and paste here">${esc(I.paste)}</textarea>
          <div class="row" style="margin-top:8px"><button type="button" class="btn btn-ghost" data-act="clm-imp-paste">Use pasted cells</button></div></div>
        <div class="imp-opt"><div class="label">3. Or open a CSV file</div><div class="row row-wrap"><button type="button" class="btn btn-ghost" data-act="clm-imp-file">${ic('upload', 15)} Choose CSV file</button><button type="button" class="link-btn small" data-act="clm-imp-template">Download a template</button></div>
          <span class="help">In Google Sheets: File → Download → Comma-separated values (.csv). In Excel: Save As → CSV UTF-8.</span></div>
        <div class="form-error" data-clm-imp-err hidden style="margin-top:12px"></div>
      </div>
      <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Cancel</button></div>`, { wide: true, onClose: () => { S.clmImp = null; } });
    return;
  }
  const plan = clmImportPlan(I.res.people);
  const cnt = (s) => plan.filter(r => r.status === s).length;
  const nNew = cnt('new'), nFill = cnt('fill'), nSame = cnt('same') + cnt('left'), nSkip = cnt('name') + cnt('twice');
  const needDate = plan.some(r => r.status === 'new' && !r.joined);
  const room = CLM_MAX - clmList().length;
  const shown = plan.slice(0, 80);
  const notes = [I.res.merged ? `${clmPlural(I.res.merged, 'row')} repeated someone earlier in the file (same student ID or email) and ${I.res.merged === 1 ? 'was' : 'were'} joined to that row.` : '',
    I.res.blank ? `${clmPlural(I.res.blank, 'row')} had no name and ${I.res.blank === 1 ? 'was' : 'were'} left out.` : '',
    I.res.over ? `Only the first ${CLM_IMPORT_MAX} people are read from one file: ${I.res.over} more were left out. Import the rest from a second file.` : '',
    plan.some(r => r.badEmail) ? 'An email that doesn’t look right is left out (marked below); the person is still added.' : ''].filter(Boolean);
  const over = nNew > room;
  openModal(`${modalHead('Check the list')}
    <div class="modal-body">
      <p class="small muted" style="margin-bottom:10px">${esc(I.name || 'List')}</p>
      <div class="rec-imp-sum" data-clm-imp-sum><div><b>${nNew}</b><span>new member${nNew === 1 ? '' : 's'}</span></div><div><b>${nFill}</b><span>get details added</span></div><div><b>${nSame}</b><span>already on the list</span></div><div><b>${nSkip}</b><span>skipped</span></div></div>
      ${notes.length ? `<div class="notice info" style="margin:12px 0 0">${ic('info', 17)}<div>${notes.map(esc).join('<br>')}</div></div>` : ''}
      ${over ? `<div class="notice" role="alert" style="margin:12px 0 0">${ic('alert', 17)}<div>The list holds up to ${CLM_MAX} members and has room for ${room} more. Split the file, or mark people who have left.</div></div>` : ''}
      ${needDate ? `<div class="field" style="margin:14px 0 0;max-width:420px"><label for="clm-imp-joined">Joined the club on (optional)</label><input class="input" id="clm-imp-joined" type="date" max="${todayStr()}" value="${esc(I.joined)}"><span class="help">For new members with no date in the file: they count as members from this date. Leave it empty for people who were members already, so earlier meetings count them too.</span></div>` : ''}
      <div class="table-wrap" style="margin-top:14px"><table class="imp-table"><thead><tr><th>Name</th><th>What happens</th></tr></thead><tbody>
        ${shown.map(r => `<tr><td><b>${esc(r.name)}</b><div class="small muted" style="overflow-wrap:anywhere">${esc([r.studentId, r.email, clmProgLabel(r.prog), r.interest].filter(Boolean).join(' · ') || 'Name only')}</div>${r.badEmail ? '<div class="small bad">Email left out: it doesn’t look right</div>' : ''}</td>
          <td><span class="chip ${CLM_IMP_LABEL[r.status][1]}" style="margin-left:0">${CLM_IMP_LABEL[r.status][0]}</span>${r.status === 'fill' ? `<div class="small muted">${esc(Object.keys(r.add).map(k => CLM_FILL_LABEL[k]).join(', '))}</div>` : r.status === 'name' ? `<div class="small muted">Add them by hand if they’re a different person</div>` : ''}</td></tr>`).join('')}
      </tbody></table>${plan.length > shown.length ? `<p class="small muted" style="margin:8px 0 0">…and ${plan.length - shown.length} more rows.</p>` : ''}</div>
    </div>
    <div class="modal-foot"><button class="btn btn-ghost" data-act="clm-imp-back">Back</button><button class="btn btn-primary" data-act="clm-imp-go" ${nNew + nFill && !over ? '' : 'disabled'}>${ic('check', 15)} ${nNew + nFill ? `Add ${nNew ? clmPlural(nNew, 'member') : ''}${nNew && nFill ? ' and ' : ''}${nFill ? clmPlural(nFill, 'update') : ''}` : 'Nothing to add'}</button></div>`, { wide: true, noFocus: true, onClose: () => { S.clmImp = null; } });
}
function clmImpErr(msg) { const e = $('[data-clm-imp-err]'); if (e) { e.textContent = msg; e.hidden = false; } else toast(msg, true); }
function clmImportUse(text, name) {
  const I = S.clmImp; if (!I) return;
  if (!str(text).trim()) return clmImpErr('There is nothing in it.');
  const res = clmImportParse(text);
  if (res.err) return clmImpErr(res.err);
  if (!res.people.length) return clmImpErr('The headings are there, but no names under them.');
  I.res = res; I.name = name; I.text = text;
  modalCleanup = null; clmImportModal();
}
async function clmImportApply(btn) {
  const I = S.clmImp; if (!I || !I.res) return;
  if (!clmCanEdit()) return toast('Only the Secretary or an Advisor can change the list.', true);
  const jd = $('#clm-imp-joined'); if (jd) I.joined = jd.value;
  if (I.joined && (!clmYmd(I.joined) || I.joined > todayStr())) return toast('The joining date can’t be after today.', true);
  const plan = clmImportPlan(I.res.people);   // against the list as it is now
  const add = plan.filter(r => r.status === 'new'), fill = plan.filter(r => r.status === 'fill');
  if (!add.length && !fill.length) { modalCleanup = null; clmImportModal(); return toast('Nothing left to add: the list has changed.', true); }
  if (clmList().length + add.length > CLM_MAX) { modalCleanup = null; clmImportModal(); return; }
  const ops = [
    ...add.map(r => ({ op: 'set', col: 'clubMembers', id: Backend.newId('clubMembers'), data: clmNewDoc({ ...r, joined: r.joined || I.joined }, 'import') })),
    ...fill.map(r => ({ op: 'update', col: 'clubMembers', id: r.hit.id, data: { ...r.add, ...clmStamp() } })),
  ];
  let done = 0;
  await withBusy(btn, async () => {
    try {
      for (let i = 0; i < ops.length; i += 200) { await Backend.batch(ops.slice(i, i + 200)); done = Math.min(ops.length, i + 200); }
      if (!isAdmin()) await Backend.batch(noteOps('admins', 'Club members imported', `${S.me.name} added ${clmPlural(add.length, 'member')}${fill.length ? ' and details for ' + fill.length + ' more' : ''} from ${I.name || 'a list'}.`, { view: 'register' })).catch(() => {});
      S.clmImp = null; modalCleanup = null; closeModal();
      const V = clmView(); V.tab = 'active'; V.q = ''; V.prog = ''; V.fee = '';
      toast(`${add.length ? clmPlural(add.length, 'member') + ' added' : ''}${add.length && fill.length ? ', ' : ''}${fill.length ? clmPlural(fill.length, 'member') + ' updated' : ''}`);
    } catch (e) { toast(`${done ? `Stopped after ${done} of ${ops.length}. ` : ''}${friendlyError(e)}${done ? ' Open the file again: the ones already added show as “Already on the list”.' : ''}`, true); }
  });
}
Object.assign(ACTS, {
  'clm-import': () => {
    if (!clmCanEdit()) return toast('Only the Secretary or an Advisor can change the list.', true);
    S.clmImp = { url: '', paste: '', text: '', name: '', res: null, joined: '' }; clmImportModal();
  },
  'clm-imp-template': () => recDownloadText('MPAC club members template.csv', clmImportTemplate()),
  async 'clm-imp-link'(d, el) {
    const I = S.clmImp; if (!I) return;
    I.url = str(($('#clm-imp-url') || {}).value).trim();
    const csv = sheetCsvUrl(I.url);
    if (!csv) return clmImpErr('That isn’t a Google Sheets link. It should start with https://docs.google.com/spreadsheets/d/');
    await withBusy(el, async () => {
      try {
        const res = await fetch(csv, { credentials: 'omit' });
        const text = await res.text();
        if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) throw new Error('not shared');
        clmImportUse(text, 'Google Sheet');
      } catch (_) { clmImpErr('Couldn’t read the sheet from the link. Check it’s shared as “Anyone with the link can view”, or copy the cells and paste them in 2.'); }
    });
  },
  'clm-imp-paste': () => { const I = S.clmImp; if (!I) return; I.paste = str(($('#clm-imp-paste') || {}).value); if (!I.paste.trim()) return clmImpErr('Paste the cells first.'); clmImportUse(I.paste, 'Pasted cells'); },
  'clm-imp-file': () => {
    let inp = $('#clm-imp-csv');
    if (!inp) {
      inp = document.createElement('input'); inp.type = 'file'; inp.id = 'clm-imp-csv'; inp.accept = '.csv,.tsv,.txt,text/csv'; inp.hidden = true; document.body.appendChild(inp);
      inp.addEventListener('change', () => {
        const f = inp.files[0]; inp.value = ''; if (!f) return;
        if (f.size > 2e6) return clmImpErr('That file is too big (2 MB at most). Split it into several files.');
        const r = new FileReader(); r.onload = () => clmImportUse(String(r.result), f.name); r.readAsText(f);
      });
    }
    inp.click();
  },
  'clm-imp-back': () => { const I = S.clmImp; if (!I) return; const jd = $('#clm-imp-joined'); if (jd) I.joined = jd.value; I.res = null; modalCleanup = null; clmImportModal(); },
  'clm-imp-go': (d, el) => clmImportApply(el),
});

/* ---------------- demo data: a made-up membership ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, T, put } = ctx;
  const sec = ctx.people.find(p => p.role === 'Secretary') || ctx.people[0], tre = ctx.people.find(p => p.role === 'Treasurer') || ctx.people[0];
  const term = '2025-2026';
  const names = ['Lim Jun Hao', 'Nur Farah Hani', 'Tan Wei Jie', 'Priya Devi', 'Chong Mei Ling', 'Ahmad Danial', 'Wong Kai Xin', 'Siew Li Ting', 'Yap Zhen Yu', 'Nurul Syafiqah', 'Teh Yi Xuan', 'Darshan Kumar',
    'Ooi Jia Wen', 'Amir Hakim', 'Low Shu Min', 'Cheah Boon Hong', 'Farid Azman', 'Khoo Pei Shan', 'Vinod Raj', 'Ng Zi Qing', 'Aina Sofea', 'Loh Wen Jun', 'Sharvin Pillai', 'Chew Hui En',
    'Hafiz Rosli', 'Koh Jing Yi', 'Thinesh Rao', 'Lau Xin Ru', 'Adlina Zainal', 'Beh Chun Kit', 'Sim Kah Yee', 'Rajesh Menon', 'Foo Yong Sheng', 'Izzati Hassan', 'Chloe Wong', 'Goh Wei Ling', 'Marcus Teoh'];
  const parts = ['Vocals', 'Guitar', 'Keyboard', 'Drums', 'Dance', 'Emcee', 'Bass', 'Violin', 'Stage crew'];
  const mail = (n) => n.toLowerCase().replace(/[^a-z]+/g, '.') + '@students.example.edu';
  const base = (o) => ({ name: '', studentId: '', email: '', prog: '', interest: '', joined: '', status: 'active', leftAt: '', note: '', fee: null, source: 'import',
    createdAt: t - 150 * D, createdBy: sec.uid, createdByName: sec.name, updatedAt: t - 150 * D, lastEditedBy: sec.uid, lastEditedByName: sec.name, ...o });
  const paid = (days) => ({ term, at: t - days * D, by: tre.uid, byName: tre.name });
  ctx.people.forEach((p, i) => put('clubMembers', 'clm-exco-' + i, base({ name: p.name, studentId: 'VC2400' + (31 + i), email: p.email, prog: i % 3 === 2 ? 'ucsi' : 'dip', interest: parts[i % parts.length],
    joined: addDays(T, -380 + i * 4), fee: paid(170), source: 'committee' })));
  names.forEach((n, i) => {
    const left = n === 'Goh Wei Ling' || n === 'Marcus Teoh' || i === 7;
    put('clubMembers', 'clm-' + (i + 1), base({ name: n, studentId: 'VC2500' + (11 + i), email: i % 6 === 5 ? '' : mail(n), prog: i % 4 === 3 ? 'ucsi' : 'dip', interest: i % 5 === 4 ? '' : parts[(i * 2 + 1) % parts.length],
      joined: addDays(T, -185 + (i % 9) * 3), fee: i % 6 === 2 && !left ? null : paid(160 - (i % 7)),
      ...(left ? { status: 'left', leftAt: addDays(T, -(20 + i)), note: n === 'Goh Wei Ling' ? 'Graduated' : '' } : {}) }));
  });
});
