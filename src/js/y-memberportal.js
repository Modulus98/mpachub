/* =====================================================================
   MEMBERS' PAGES (module "mp", since 4.0) — club members (Club members list) sign in and see their own pages.
   WHO: anyone active on the list with an email signs in with that email (verified), like the committee. Not the fee:
        since 2026-2027 no fee is needed, and members never see fee records.
   WHAT THEY SEE (type 'clubmember'): Home, Events (with "I'm going"), Club records (AGM / EGM notices, minutes,
        accounts the committee shares) and My membership (their details, their own QR, the events they checked in to).
        Nothing of the committee's working records: only what is shared with them, and their own entry on the list.
     memberAccess/{email}   = { memberId, key, name, active: true, updatedAt, by }    who may sign in as a club member.
                              Kept in step with clubMembers by the Secretary's / an Advisor's Hub (mpSync, automatic).
     memberPosts/{kind_refId} = { kind: 'event' | 'notice' | 'minutes' | 'accounts', refId, title, date, time, endTime,
                              venue, body, agenda[], link, rsvp, publishedAt, publishedBy, publishedByName, stamps }
     memberPosts/{id}/rsvps/{clubMembers id} = { name, at }     written by that member; read by them and the committee
   SHARED BY: events — the President, VP, Secretary, Publicity Exco, Advisors (activity page); notices and minutes — the
        President, VP, Secretary, Advisors; accounts — the Treasurer, Advisors (AGM / EGM meeting page).
   Rules: src/rules/65c-memberportal.rules; isClubMember() / mAccess() in 00-head.rules.
   ===================================================================== */
const MP_KINDS = { event: 'Event', notice: 'Notice of meeting', minutes: 'Minutes', accounts: 'Accounts' };
const MP_WRITERS = { event: ['President', 'Vice President', 'Secretary', 'Publicity Exco'], notice: ['President', 'Vice President', 'Secretary'], minutes: ['President', 'Vice President', 'Secretary'], accounts: ['Treasurer'] };
const MP_LINK_LABEL = { notice: 'Open the notice', minutes: 'Open the minutes', accounts: 'Open the accounts', event: 'More details' };
const mpCanShare = (kind) => !!S.me && (isAdmin() || (S.me.type === 'member' && MP_WRITERS[kind].includes(myRole())));
const mpPosts = () => arr(S.data.memberPosts).filter(p => p && MP_KINDS[p.kind] && str(p.title).trim());
const mpPost = (kind, refId) => mpPosts().find(p => p.id === kind + '_' + refId) || null;
const mpYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(str(v));
const mpUpcoming = (p) => !mpYmd(p.date) || p.date >= todayStr();
const mpByDate = (a, b) => str(a.date || '9999').localeCompare(str(b.date || '9999')) || num(a.publishedAt) - num(b.publishedAt);
// The club member signed in (or previewed): their entry on the list.
// Who sees the members' pages: club members, and former committee members (since 4.1; their own entry only if they're on the list).
const mpViewer = () => isClubMember() || isFormer();
const mpMine = () => (mpViewer() && S.me.clubId ? (S.data.mpMe && S.data.mpMe.id === S.me.clubId ? S.data.mpMe : arr(S.data.clubMembers).find(m => m.id === S.me.clubId) || null) : null);
const mpFormerNav = () => (isFormer() ? [{ label: 'Club member' }, { v: 'mevents', icon: 'calendar' }, { v: 'mrecords', icon: 'docs' }, ...(S.me.clubId ? [{ v: 'mcard', icon: 'clq-qr' }] : [])] : []);
const mpWhen = (p) => [mpYmd(p.date) ? fmtDate(p.date, { year: true }) : '', p.time ? timeRange(p.time, p.endTime) : '', str(p.venue)].filter(Boolean).join(' · ');

/* ---------------- data ---------------- */
HOOKS.data.memberPosts = () => [];
HOOKS.data.memberAccess = () => [];
HOOKS.data.mpMe = null;
HOOKS.data.mpRsvps = () => ({});       // committee: post id → [{ id: member id, name, at }]
HOOKS.data.mpMyRsvp = () => ({});      // club member: post id → their RSVP or null
const MP_RSVP_W = {};
function mpRsvpStop() { Object.keys(MP_RSVP_W).forEach(k => { try { MP_RSVP_W[k](); } catch (_) {} delete MP_RSVP_W[k]; }); }
// One listener per event that takes "I'm going": the whole list for the committee, their own answer for a member.
function mpRsvpSync(list) {
  const want = new Set(arr(list).filter(p => p.kind === 'event' && p.rsvp).map(p => p.id));
  Object.keys(MP_RSVP_W).forEach(k => { if (!want.has(k)) { try { MP_RSVP_W[k](); } catch (_) {} delete MP_RSVP_W[k]; } });
  want.forEach(pid => {
    if (MP_RSVP_W[pid] || !S.me) return;
    if (S.me.type !== 'admin' && S.me.type !== 'member') { if (S.me.clubId) MP_RSVP_W[pid] = Backend.watchDoc(`memberPosts/${pid}/rsvps`, S.me.clubId, (d) => { S.data.mpMyRsvp[pid] = d || null; scheduleRender(); }, () => {}); }
    else MP_RSVP_W[pid] = Backend.watchCol(`memberPosts/${pid}/rsvps`, (l) => { S.data.mpRsvps[pid] = l; scheduleRender(); }, null, () => { S.data.mpRsvps[pid] = []; scheduleRender(); });
  });
}
HOOKS.watch.push(({ w, wd, me }) => {   // the committee, the Advisors and former committee members
  S.mpCi = null; S.mpSyncErr = '';
  if (me.type === 'former') {   // view only: the members' pages too, and their own entry if they're on the list
    watchers.push(mpRsvpStop);
    w('memberPosts', 'memberPosts', null, { quiet: true, after: mpRsvpSync });
    if (me.clubId) wd('mpMe', 'clubMembers', me.clubId, { quiet: true });
    return;
  }
  if (me.type !== 'admin' && me.type !== 'member') return;
  watchers.push(mpRsvpStop);
  w('memberPosts', 'memberPosts', null, { quiet: true, after: mpRsvpSync });
  // Who may sign in: kept up to date quietly. Only the Club members page shows it, so other pages aren't redrawn
  // (and a form being filled in isn't disturbed) when the list of sign-ins changes.
  if (me.type === 'admin' || me.role === 'Secretary') watchers.push(Backend.watchCol('memberAccess', (list) => { S.data.memberAccess = list; S.loaded.memberAccess = true; mpSyncSoon(); if (S.view === 'register') scheduleRender(); }, null,
    () => { S.data.memberAccess = []; S.loaded.memberAccess = true; }));
});
// A club member's data (3-app.js startWatchers calls this instead of the committee's listeners).
function mpWatch({ w, wd, me }) {
  S.mpCi = null;
  watchers.push(mpRsvpStop);
  w('memberPosts', 'memberPosts', null, { quiet: true, after: mpRsvpSync });
  wd('mpMe', 'clubMembers', me.clubId, { quiet: true });
  // Taken off the list, or marked as left: the access goes at once.
  watchers.push(Backend.watchDoc('memberAccess', me.email, (d) => { if ((!d || d.active !== true) && S.boot === 'app' && !S.viewAs) revoke(); }));
}

/* ---------------- keeping memberAccess in step with the list (the Secretary's / an Advisor's Hub) ---------------- */
let mpSyncT = 0, mpSyncBusy = false;
function mpSyncSoon() { clearTimeout(mpSyncT); mpSyncT = setTimeout(mpSync, 700); }
function mpWant() {
  const out = new Map();
  clmList().forEach(m => {
    const e = str(m.email).toLowerCase();
    if (m.status !== 'left' && validEmail(e) && !e.includes('/') && !out.has(e)) out.set(e, { memberId: m.id, key: clmIdKey(m.studentId).slice(0, 30), name: str(m.name).slice(0, 80), active: true });
  });
  return out;
}
function mpSyncOps() {
  const want = mpWant(), have = new Map(arr(S.data.memberAccess).map(d => [d.id, d])), ops = [];
  want.forEach((v, e) => { const h = have.get(e); if (!h || h.memberId !== v.memberId || str(h.key) !== v.key || h.name !== v.name || h.active !== true) ops.push({ op: 'set', col: 'memberAccess', id: e, data: { ...v, updatedAt: now(), by: S.me.uid } }); });
  have.forEach((h, e) => { if (!want.has(e)) ops.push({ op: 'delete', col: 'memberAccess', id: e }); });
  return ops;
}
async function mpSync() {
  if (!S.me || S.viewAs || !clmCanEdit() || !S.loaded.clubMembers || !S.loaded.memberAccess || S.clmErr || mpSyncBusy) return;
  const ops = mpSyncOps(); if (!ops.length) { if (S.mpSyncErr) { S.mpSyncErr = ''; scheduleRender(); } return; }
  mpSyncBusy = true;
  try { for (let i = 0; i < ops.length; i += 400) await Backend.batch(ops.slice(i, i + 400)); S.mpSyncErr = ''; }
  catch (e) { S.mpSyncErr = friendlyError(e); scheduleRender(); }
  mpSyncBusy = false;
}
// Club members page: who can sign in.
function mpSigninCard() {
  if (!clmCanSee()) return '';
  const active = clmList().filter(m => m.status !== 'left'), withMail = active.filter(m => validEmail(str(m.email).toLowerCase()));
  const keeper = clmCanEdit(), pending = keeper && S.loaded.memberAccess ? mpSyncOps().length : 0;
  return `<div class="card" data-mp-signin><div class="card-head"><div><h3>Member sign-in</h3><div class="sub">Club members see their own pages in the Hub</div></div></div>
    <div class="card-body small" style="color:var(--ink-2);line-height:1.6">
      <p style="margin:0 0 8px"><b>${withMail.length} of ${active.length}</b> active members can sign in: they press <b>Create an account</b> with the email on this list. They see events, the notices, minutes and accounts the committee shares, their own QR and their check-ins. Never other members’ details, and no fees.</p>
      ${active.length > withMail.length ? `<p style="margin:0 0 8px">${clmPlural(active.length - withMail.length, 'member has', 'members have')} no email on the list, so ${active.length - withMail.length === 1 ? 'they' : 'they'} can’t sign in yet.</p>` : ''}
      <p style="margin:0">Someone marked as left loses access straight away.</p>
      ${keeper ? (S.mpSyncErr ? `<div class="notice" role="alert" style="margin-top:10px">${ic('alert', 17)}<div><b>Sign-in couldn’t be updated.</b> ${esc(S.mpSyncErr)} If the Hub was updated recently, an Advisor needs to publish the new <span class="mono">firestore.rules</span>.</div></div>` : pending ? `<p class="muted" style="margin:8px 0 0">Updating who can sign in…</p>` : '') : ''}
    </div></div>`;
}
// Advisors: preview the Hub as this member.
const mpRowPreview = (m) => (isAdmin() && !S.viewAs && m.status !== 'left' && validEmail(str(m.email).toLowerCase())
  ? `<button class="btn btn-subtle btn-sm" data-act="viewas" data-role="Club member" data-email="${esc(m.id)}" aria-label="${esc('Preview as ' + m.name)}">${ic('eye', 14)}</button>` : '');
function mpPreviewTiles() {
  const m = clmList().find(x => x.status !== 'left' && validEmail(str(x.email).toLowerCase()));
  if (!m) return '';
  const prev = (S.data.settings || {}).previewed || {};
  return `<div class="section-title">Club members</div><div class="role-grid" style="margin-bottom:18px" data-mp-tiles>
    <button class="role-tile" data-act="viewas" data-role="Club member" data-email="${esc(m.id)}"><div class="top"><span class="role-ic">${ic('clm-card', 18)}</span><div style="min-width:0"><div class="rn">Club member</div><div class="holder">For example ${esc(m.name)}</div></div></div>
      <div class="small ${prev['Club member'] ? '' : 'muted'}" style="margin-top:8px">${prev['Club member'] ? ic('check', 12) + ' Previewed ' + esc(fmtStamp(prev['Club member'])) : 'Not previewed yet'}</div></button></div>`;
}

/* =====================================================================
   THE MEMBER'S PAGES
   ===================================================================== */
const mpNav = () => [{ label: 'Club member' }, { v: 'mhome', icon: 'home' }, { v: 'mevents', icon: 'calendar' }, { v: 'mrecords', icon: 'docs' }, { v: 'mcard', icon: 'clq-qr' }];
const mpDateTile = (p) => {
  if (!mpYmd(p.date)) return `<div class="mp-date mp-date-none">${ic(p.kind === 'event' ? 'calendar' : 'docs', 18)}</div>`;
  const d = parseDate(p.date);
  return `<div class="mp-date"><b>${d.getDate()}</b><span>${MON3[d.getMonth()]}</span></div>`;
};
function mpGoing(pid) {
  if (!mpMine()) return false;
  if (S.viewAs) return arr(S.data.mpRsvps[pid]).some(r => r.id === S.me.clubId);
  return !!S.data.mpMyRsvp[pid];
}
function mpRsvpCtl(p) {
  if (typeof erPostReg === 'function' && erPostReg(p) && mpUpcoming(p)) return erMemberCtl(p);   // registration (y8-eventreg.js, since 6.0)
  if (p.kind !== 'event' || !p.rsvp || !mpUpcoming(p) || !mpMine()) return '';
  return mpGoing(p.id)
    ? `<div class="mp-rsvp"><span class="chip chip-approved plain">${ic('check', 12)} You’re going</span><button class="link-btn small" data-act="mp-rsvp" data-id="${esc(p.id)}" data-on="0">Can’t go any more</button></div>`
    : `<div class="mp-rsvp"><button class="btn btn-primary btn-sm" data-act="mp-rsvp" data-id="${esc(p.id)}" data-on="1">${ic('check', 14)} I’m going</button><span class="small muted">So the committee knows how many to expect</span></div>`;
}
function mpPostCard(p, o = {}) {
  const agenda = arr(p.agenda).filter(x => str(x).trim());
  const ci = o.ci && S.mpCi && S.mpCi.done ? S.mpCi.here[p.id] : undefined;
  return `<div class="mp-post" data-mp-post="${esc(p.id)}">${mpDateTile(p)}
    <div class="mp-post-main">
      <div class="mp-kind">${esc(MP_KINDS[p.kind])}</div>
      <div class="mp-title">${esc(p.title)}</div>
      ${mpWhen(p) ? `<div class="mp-when">${esc(mpWhen(p))}</div>` : ''}
      ${ci === true ? `<div style="margin-top:6px"><span class="chip chip-approved plain" style="margin-left:0">${ic('check', 11)} You checked in</span></div>` : ''}
      ${!o.compact && str(p.body).trim() ? `<p class="mp-body">${esc(p.body)}</p>` : ''}
      ${!o.compact && agenda.length ? `<div class="mp-agenda"><div class="small muted">Agenda</div><ol>${agenda.map(a => `<li>${esc(a)}</li>`).join('')}</ol></div>` : ''}
      ${/^https:\/\//i.test(str(p.link)) ? `<a class="btn btn-ghost btn-sm mp-link" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">${ic('external', 13)} ${esc(MP_LINK_LABEL[p.kind])}</a>` : ''}
      ${o.noRsvp ? '' : mpRsvpCtl(p)}
    </div></div>`;
}
function mpNoAccess() { return `<div class="card">${emptyState('clm-card', 'Your membership record isn’t available', 'Ask the club’s Secretary to check your entry on the list of members.')}</div>`; }
function mpHome() {
  if (!isClubMember()) return '';
  const me = mpMine(); if (!me) return pageHead('Home', '') + (S.loaded.mpMe || S.viewAs ? mpNoAccess() : `<div class="card"><div class="empty"><div class="spinner" style="margin:0 auto"></div></div></div>`);
  const up = mpPosts().filter(p => (p.kind === 'event' || p.kind === 'notice') && mpUpcoming(p)).sort(mpByDate);
  const recs = mpPosts().filter(p => p.kind !== 'event').sort((a, b) => str(b.date).localeCompare(str(a.date)) || num(b.publishedAt) - num(a.publishedAt));
  const since = clmYmd(me.joined) ? ` since ${clmDate(me.joined)}` : '';
  return `<div class="mp-hero" data-mp-hero><div><div class="mp-hello">Hi, ${esc(callName(me.name))}</div>
      <div class="mp-sub">Active member of ${esc(CLUB_FULL)}${esc(since)}</div></div>
      <button class="btn mp-hero-btn" data-act="nav" data-view="mcard">${ic('clq-qr', 16)} My QR</button></div>
    ${typeof paMemberNudge === 'function' ? paMemberNudge() : ''}
    <div class="grid g-main" style="align-items:start"><div class="stack">
      <div class="card"><div class="card-head"><div><h3>Coming up</h3><div class="sub">Events and general meetings</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="mevents">All events</button></div>
        <div class="mp-list">${up.length ? up.slice(0, 3).map(p => mpPostCard(p)).join('') : emptyState('calendar', 'Nothing planned yet', 'Events the committee shares with members appear here.')}</div></div></div>
      <div class="stack"><div class="card"><div class="card-head"><div><h3>Club records</h3><div class="sub">Notices, minutes and accounts</div></div>${recs.length ? `<button class="btn btn-subtle btn-sm" data-act="nav" data-view="mrecords">All</button>` : ''}</div>
        <div class="mp-list">${recs.length ? recs.slice(0, 3).map(p => mpPostCard(p, { compact: true })).join('') : emptyState('docs', 'Nothing shared yet', 'The notice of the AGM, its minutes and the accounts appear here once the committee shares them.')}</div></div></div>
    </div>`;
}
function mpEvents() {
  if (!mpViewer()) return '';
  if (!mpMine() && !isFormer()) return pageHead('Events', '') + mpNoAccess();
  const all = mpPosts().filter(p => p.kind === 'event' || p.kind === 'notice');
  const up = all.filter(mpUpcoming).sort(mpByDate), past = all.filter(p => !mpUpcoming(p)).sort((a, b) => mpByDate(b, a));
  mpLoadCi();
  return pageHead('Events', mpMine() ? 'What’s coming up, and the general meetings you’re called to. Press <b>I’m going</b> so the committee knows how many to expect.' : 'What the committee shares with club members. You’re not on the list of club members, so I’m going isn’t available to you.')
    + `<div class="card"><div class="card-head"><div><h3>Coming up</h3></div></div><div class="mp-list" data-mp-upcoming>${up.length ? up.map(p => mpPostCard(p)).join('') : emptyState('calendar', 'Nothing planned yet', 'Events the committee shares with members appear here.')}</div></div>`
    + (past.length ? `<div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Earlier</h3></div></div><div class="mp-list" data-mp-past>${past.slice(0, 20).map(p => mpPostCard(p, { compact: true, noRsvp: true, ci: true })).join('')}</div></div>` : '');
}
function mpRecords() {
  if (!mpViewer()) return '';
  if (!mpMine() && !isFormer()) return pageHead('Club records', '') + mpNoAccess();
  const by = (k) => mpPosts().filter(p => p.kind === k).sort((a, b) => str(b.date).localeCompare(str(a.date)) || num(b.publishedAt) - num(a.publishedAt));
  const sec = (k, title, sub, none) => `<div class="card" style="margin-bottom:16px" data-mp-sec="${k}"><div class="card-head"><div><h3>${title}</h3><div class="sub">${sub}</div></div></div>
    <div class="mp-list">${by(k).length ? by(k).map(p => mpPostCard(p, { noRsvp: true })).join('') : emptyState('docs', none, '')}</div></div>`;
  return pageHead('Club records', 'What the committee shares with members: notices of general meetings, their approved minutes and the accounts.')
    + sec('notice', 'Notices of general meetings', 'The AGM and any EGM: when, where and the agenda (Art. 7.1.2)', 'No notices shared yet')
    + sec('minutes', 'Minutes', 'Approved minutes of general meetings', 'No minutes shared yet')
    + sec('accounts', 'Accounts', 'The club’s accounts as presented to members', 'No accounts shared yet');
}
// Which shared events and general meetings this member checked in to (their own check-in entries, read one by one).
async function mpLoadCi() {
  if (!mpMine() || (S.mpCi && (S.mpCi.busy || S.mpCi.done && S.mpCi.n === mpPosts().length))) return;
  const me = mpMine(); if (!me) return;
  const past = mpPosts().filter(p => (p.kind === 'event' || p.kind === 'notice') && mpYmd(p.date) && p.date <= todayStr()).slice(0, 30);
  S.mpCi = { busy: true, done: false, here: {}, n: mpPosts().length };
  const key = clmIdKey(me.studentId).slice(0, 30);
  await Promise.all(past.map(async (p) => {
    const cid = (p.kind === 'notice' ? 'm_' : 'a_') + p.refId;
    try {
      const [a, b] = await Promise.all([key.length >= 3 ? Backend.getDoc(`checkins/${cid}/entries`, key) : null, Backend.getDoc(`checkins/${cid}/entries`, 'm_' + me.id)]);
      S.mpCi.here[p.id] = !!(a || b);
    } catch (_) { S.mpCi.here[p.id] = false; }
  }));
  S.mpCi.busy = false; S.mpCi.done = true; scheduleRender();
}
function mpCard() {
  if (!mpViewer()) return '';
  const me = mpMine(); if (!me) return pageHead('My membership', '') + mpNoAccess();
  mpLoadCi();
  const url = typeof window.QRCode === 'function' ? clqQrUrl(CLQ_MEMBER_TAG + me.id, 480) : '';
  if (!url && typeof clqLib === 'function' && !S.mpQrTried) { S.mpQrTried = true; clqLib().then(() => scheduleRender()).catch(() => {}); }
  S.clqDl = url ? { url, name: `MPAC QR - ${str(me.name).replace(/[^\w -]+/g, '').trim() || 'member'}.png` } : null;
  const rows = [['Name', me.name], ['Student ID', str(me.studentId)], ['Programme', clmProgLabel(me.prog)], ['Sings, plays or does', str(me.interest)], ['Member since', clmYmd(me.joined) ? clmDate(me.joined) : '']].filter(r => r[1]);
  const visits = mpPosts().filter(p => (p.kind === 'event' || p.kind === 'notice') && mpYmd(p.date) && p.date <= todayStr()).sort((a, b) => mpByDate(b, a));
  const ci = S.mpCi && S.mpCi.done ? visits.filter(p => S.mpCi.here[p.id]) : null;
  return pageHead('My membership', 'Your entry on the club’s list of members, and your QR for the registration desk.')
    + `<div class="grid g-main" style="align-items:start"><div class="stack">
      <div class="mp-member" data-mp-member><div class="mp-member-top"><div class="mp-member-club">${esc(CLUB_NAME)}</div><span class="mp-status">${ic('check', 12)} Active member</span></div>
        <div class="mp-member-body"><div class="mp-qrbox">${url ? `<img class="mp-qr" src="${url}" alt="Your QR code" width="200" height="200">` : `<div class="small muted" style="padding:18px">The QR picture couldn’t be made (no internet for the QR library).</div>`}</div>
          <div class="mp-member-text"><div class="mp-member-name">${esc(me.name)}</div>${str(me.studentId) ? `<div class="mp-member-id">${esc(me.studentId)}</div>` : ''}<p class="small" style="margin:10px 0 0">Show this at the registration desk: a committee member scans it to check you in.</p>
            ${url ? `<button class="btn btn-ghost btn-sm" style="margin-top:10px" data-act="clq-dl">${ic('clq-dl', 14)} Save the picture</button>` : ''}</div></div></div>
      <div class="card"><div class="card-head"><div><h3>Your details</h3><div class="sub">If something is wrong, tell the club’s Secretary</div></div></div>
        <div class="card-body"><dl class="kv" style="margin:0">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div></div></div>
      <div class="stack"><div class="card" data-mp-ci><div class="card-head"><div><h3>Your check-ins</h3><div class="sub">Shared events and general meetings</div></div></div>
        <div class="mp-list">${!ci ? `<div class="empty"><div class="spinner" style="margin:0 auto"></div></div>` : ci.length ? ci.map(p => mpPostCard(p, { compact: true, noRsvp: true })).join('') : emptyState('clq-qr', 'No check-ins yet', 'When you check in at an event or the AGM, it shows here.')}</div></div></div></div>`;
}
HOOKS.views.mhome = { title: 'Home', render: mpHome, crew: false, club: true };
HOOKS.views.mevents = { title: 'Events', render: mpEvents, crew: false, club: true };
HOOKS.views.mrecords = { title: 'Club records', render: mpRecords, crew: false, club: true };
HOOKS.views.mcard = { title: 'My membership', render: mpCard, crew: false, club: true };
Object.assign(ACTS, {
  async 'mp-rsvp'(d, el) {
    const mine = mpMine(); if (!mine) return;
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    const p = mpPosts().find(x => x.id === d.id); if (!p || !p.rsvp) return toast('This event isn’t taking names any more.', true);
    await withBusy(el, async () => {
      try {
        if (d.on === '1') { await Backend.setDoc(`memberPosts/${p.id}/rsvps`, S.me.clubId, { name: str(mine.name).slice(0, 80), at: now() }); toast('You’re on the list'); }   // the name on the list (the rules check it)
        else { await Backend.deleteDoc(`memberPosts/${p.id}/rsvps`, S.me.clubId); toast('Taken off the list'); }
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
});

/* =====================================================================
   SHARING — the committee's side: an activity's overview, an AGM / EGM meeting page
   ===================================================================== */
const mpLatestFile = (doc) => { const f = arr(doc && doc.files).filter(x => x && /^https:\/\//.test(str(x.url))); return f.length ? f[f.length - 1].url : ''; };
function mpDefaults(kind, refId) {
  const old = mpPost(kind, refId);
  if (old) return { ...old, agendaText: arr(old.agenda).join('\n') };
  if (kind === 'event') {
    const a = actById(refId) || {};
    return { title: str(a.title), date: str(a.date || a.proposedDate), time: str(a.startTime), endTime: str(a.endTime), venue: str(a.venue || a.proposedVenue), body: str(a.summary).slice(0, 2000), link: '', rsvp: true, agendaText: '' };
  }
  const m = meetingById(refId) || {};
  const docOf = (t) => (typeof docsFor === 'function' ? docsFor(refId, t) : [])[0] || null;
  if (kind === 'notice') return { title: str(m.title), date: str(m.date), time: str(m.time), endTime: str(m.endTime), venue: str(m.venue), body: '', link: mpLatestFile(docOf('notice')), rsvp: false, agendaText: arr(m.agenda).map(x => typeof x === 'string' ? x : str(x && (x.title || x.text))).filter(Boolean).join('\n') };
  if (kind === 'minutes') return { title: `Minutes: ${str(m.title)}`.slice(0, 120), date: str(m.date), time: '', endTime: '', venue: '', body: '', link: mpLatestFile(docOf('minutes')), rsvp: false, agendaText: '' };
  return { title: `Accounts presented at ${str(m.title)}`.slice(0, 120), date: str(m.date), time: '', endTime: '', venue: '', body: '', link: '', rsvp: false, agendaText: '' };
}
function mpShareForm(kind, refId) {
  if (!mpCanShare(kind)) return toast('You can’t share this with members.', true);
  const v = mpDefaults(kind, refId), old = mpPost(kind, refId);
  const needLink = kind === 'minutes' || kind === 'accounts';
  openModal(`${modalHead(old ? 'Update what members see' : `Share with members: ${esc(MP_KINDS[kind].toLowerCase())}`)}
    <form data-form="mp-share" data-kind="${kind}" data-ref="${esc(refId)}" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full small" style="color:var(--ink-2);margin:0">Every club member who signs in sees this. Only what you write here is shared, nothing else from the Hub.</p>
      <div class="field full"><label for="mp-title">Title<span class="req">*</span></label><input class="input" id="mp-title" name="title" maxlength="120" value="${esc(v.title)}"></div>
      <div class="field"><label for="mp-date">Date</label><input class="input" id="mp-date" name="date" type="date" value="${esc(mpYmd(v.date) ? v.date : '')}"></div>
      ${kind === 'event' || kind === 'notice' ? `<div class="field"><label for="mp-venue">Venue</label><input class="input" id="mp-venue" name="venue" maxlength="200" value="${esc(v.venue)}"></div>
      <div class="field"><label for="mp-time">Starts</label><input class="input" id="mp-time" name="time" type="time" value="${esc(v.time)}"></div>
      <div class="field"><label for="mp-end">Ends</label><input class="input" id="mp-end" name="endTime" type="time" value="${esc(v.endTime)}"></div>` : ''}
      ${kind === 'notice' ? `<div class="field full"><label for="mp-agenda">Agenda</label><textarea class="input" id="mp-agenda" name="agenda" rows="5" placeholder="One item per line">${esc(v.agendaText)}</textarea></div>` : ''}
      <div class="field full"><label for="mp-body">${kind === 'event' ? 'About the event' : 'Note for members'}</label><textarea class="input" id="mp-body" name="body" rows="${kind === 'event' ? 4 : 2}" maxlength="2000">${esc(v.body)}</textarea></div>
      <div class="field full"><label for="mp-link">${needLink ? 'Link to the file' : 'Link (optional)'}${needLink ? '<span class="req">*</span>' : ''}</label><input class="input" id="mp-link" name="link" type="url" maxlength="500" value="${esc(v.link)}" placeholder="https://drive.google.com/…"><span class="help">${needLink ? 'The approved copy on Google Drive, shared so members can open it.' : 'A poster, a form or the notice on Google Drive.'}</span></div>
      ${kind === 'event' ? `<label class="check full"><input type="checkbox" name="rsvp" ${v.rsvp ? 'checked' : ''}> <span>Members can press <b>I’m going</b></span></label>` : ''}
      ${kind === 'event' && typeof erShareFields === 'function' ? erShareFields(refId) : ''}
      <label class="check full" data-mp-notify><input type="checkbox" name="notify" ${old ? '' : 'checked'}> <span>Send a phone notification to club members${old ? ' (about this change)' : ''}</span></label>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot">${old ? `<div class="left"><button type="button" class="btn btn-danger" data-act="mp-unshare" data-kind="${kind}" data-ref="${esc(refId)}">Stop sharing</button></div>` : ''}<button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${old ? 'Save' : 'Share with members'}</button></div></form>`);
}
Object.assign(FORMS, {
  async 'mp-share'(form, fd, btn) {
    const kind = form.dataset.kind, refId = form.dataset.ref;
    if (!MP_KINDS[kind] || !mpCanShare(kind)) return formErr(form, 'You can’t share this with members.');
    const one = (k, n) => val(fd, k).replace(/[ \t]+/g, ' ').slice(0, n);
    const title = one('title', 120), date = val(fd, 'date'), time = val(fd, 'time'), endTime = val(fd, 'endTime'), venue = one('venue', 200), body = val(fd, 'body').slice(0, 2000), link = val(fd, 'link');
    const agenda = val(fd, 'agenda').split('\n').map(x => x.replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean);
    if (!title) return formErr(form, 'Give it a title.');
    if (date && !mpYmd(date)) return formErr(form, 'Check the date.');
    if (link && !/^https:\/\/[^ ]+$/i.test(link)) return formErr(form, 'The link should start with https://');
    if ((kind === 'minutes' || kind === 'accounts') && !link) return formErr(form, 'Paste the link to the approved copy, so members can open it.');
    if (agenda.length > 25) return formErr(form, 'Up to 25 agenda items.');
    const old = mpPost(kind, refId), t = now();
    const reg = kind === 'event' && typeof erFromForm === 'function' ? erFromForm(fd, old) : null;   // registration (y8-eventreg.js)
    if (reg && reg.err) return formErr(form, reg.err);
    const data = { kind, refId, title, date: date || '', time: /^\d{2}:\d{2}$/.test(time) ? time : '', endTime: /^\d{2}:\d{2}$/.test(endTime) ? endTime : '', venue, body, agenda: kind === 'notice' ? agenda : [], link, rsvp: kind === 'event' && !!fd.get('rsvp'),
      publishedAt: old ? num(old.publishedAt) : t, publishedBy: old ? str(old.publishedBy) : S.me.uid, publishedByName: old ? str(old.publishedByName) : str(S.me.name).slice(0, 120), updatedAt: t, lastEditedBy: S.me.uid, lastEditedByName: str(S.me.name).slice(0, 120) };
    await withBusy(btn, async () => {
      try {
        if (reg && reg.pubId) data.reg = { on: reg.on, pubId: reg.pubId };
        await Backend.setDoc('memberPosts', kind + '_' + refId, data);
        if (reg && reg.pubId) await erSave(reg, data);
        closeModal(); toast(old ? 'Updated for members' : 'Shared with members');
        if (fd.get('notify') && typeof paNotifyMembers === 'function') paNotifyMembers(kind + '_' + refId);   // phones (since 5.2)
      }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'mp-share': (d) => mpShareForm(d.kind, d.ref),
  async 'mp-unshare'(d) {
    const p = mpPost(d.kind, d.ref); if (!p || !mpCanShare(d.kind)) return;
    const going = arr(S.data.mpRsvps[p.id]);
    const yes = await confirmDialog({ title: 'Stop sharing with members?', danger: true, confirm: 'Stop sharing', body: `Members won’t see <b>${esc(p.title)}</b> any more.${going.length ? ` The list of ${going.length} going is deleted too.` : ''}` });
    if (!yes) return;
    try { await clmBatches([...going.map(r => ({ op: 'delete', col: `memberPosts/${p.id}/rsvps`, id: r.id })), { op: 'delete', col: 'memberPosts', id: p.id }], 400); closeModal(); toast('No longer shared'); }
    catch (e) { toast(friendlyError(e), true); }
  },
  'mp-rsvp-csv': (d) => {
    const p = mpPosts().find(x => x.id === d.id); if (!p) return;
    const rows = [['Name', 'Student ID', 'Said they’re going']];
    arr(S.data.mpRsvps[p.id]).slice().sort((a, b) => num(a.at) - num(b.at)).forEach(r => { const m = clmById(r.id); rows.push([str(r.name), m ? str(m.studentId) : '', fmtStamp(r.at)]); });
    recDownloadText(`MPAC going ${str(p.date)} ${str(p.title).replace(/[^\w -]+/g, '').slice(0, 40)}.csv`, recCsv(rows));
  },
});
const mpShareRow = (kind, refId, label, hint) => {
  const p = mpPost(kind, refId), can = mpCanShare(kind);
  return `<div class="li" data-mp-row="${kind}"><div class="li-main"><div class="li-title">${label}</div><div class="li-sub">${p ? `Shared ${esc(fmtStamp(p.publishedAt))}${p.updatedAt && p.updatedAt !== p.publishedAt ? ' · updated ' + esc(fmtStamp(p.updatedAt)) : ''}` : esc(hint)}</div></div>
    <div class="li-side">${p ? '<span class="chip chip-approved plain">Shared</span>' : ''}${can ? `<button class="btn ${p ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="mp-share" data-kind="${kind}" data-ref="${esc(refId)}">${p ? 'Update' : 'Share'}</button>` : ''}</div></div>`;
};
HOOKS.actCards.push((a, tab) => {
  if (tab !== 'overview' || !a || a.legacy || !S.me || isCrew() || isFormer() || !['approved', 'director', 'planning', 'held'].includes(a.stage)) return '';
  const p = mpPost('event', a.id), going = p ? arr(S.data.mpRsvps[p.id]) : [], can = mpCanShare('event');
  if (!p && !can) return '';
  return `<div class="card" style="margin-top:16px" data-mp-act><div class="card-head"><div><h3>Members’ page</h3><div class="sub">${p ? `Club members see this event${p.rsvp ? ' and can say they’re going' : ''}` : 'Not shared with club members yet'}</div></div>
      ${can ? `<button class="btn ${p ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="mp-share" data-kind="event" data-ref="${esc(a.id)}">${p ? 'Update' : `${ic('send', 14)} Share with members`}</button>` : ''}</div>
    ${p && p.rsvp ? `<div class="card-body"><div class="row row-wrap" style="justify-content:space-between;gap:10px"><div><b data-mp-going>${going.length}</b> ${going.length === 1 ? 'member is' : 'members are'} going${going.length ? `: <span class="small muted">${esc(going.slice(0, 8).map(r => r.name).join(', '))}${going.length > 8 ? ` and ${going.length - 8} more` : ''}</span>` : ''}</div>
      ${going.length ? `<button class="btn btn-subtle btn-sm" data-act="mp-rsvp-csv" data-id="${esc(p.id)}">${ic('file', 14)} List</button>` : ''}</div></div>` : ''}</div>`;
});
HOOKS.meetingCards.push((m) => {
  if (!m || m.legacy || !S.me || isCrew() || isFormer() || typeof agmIs !== 'function' || !agmIs(m) || m.status === 'cancelled') return '';
  if (!['notice', 'minutes', 'accounts'].some(k => mpPost(k, m.id) || mpCanShare(k))) return '';
  return `<div class="card" data-mp-meeting><div class="card-head"><div><h3>Members’ page</h3><div class="sub">What club members see of this meeting</div></div></div>
    <div class="list">${mpShareRow('notice', m.id, 'Notice of the meeting', 'Call members to it: date, venue and agenda (Art. 7.1.2)')}
      ${mpShareRow('minutes', m.id, 'Minutes', 'Once they’re approved: a link to the approved copy')}
      ${mpShareRow('accounts', m.id, 'Accounts', 'The Treasurer shares the accounts presented at the meeting')}</div></div>`;
});

/* ---------------- demo data ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, T, put, all } = ctx;
  const sec = ctx.people.find(p => p.role === 'Secretary') || ctx.people[0], tre = ctx.people.find(p => p.role === 'Treasurer') || ctx.people[0];
  const stamp = (by, days) => ({ publishedAt: t - days * D, publishedBy: by.uid, publishedByName: by.name, updatedAt: t - days * D, lastEditedBy: by.uid, lastEditedByName: by.name });
  // The member who signs in (demo-cm) is on the list as clm-1; the Secretary's Hub adds everyone else when it opens.
  put('memberAccess', 'lim.jun.hao@students.example.edu', { memberId: 'clm-1', key: 'VC250011', name: 'Lim Jun Hao', active: true, updatedAt: t - 5 * D, by: sec.uid });
  const acts = all('activities').map(([id, a]) => ({ id, ...a }));
  const ev = acts.find(a => a.stage === 'planning' && !a.legacy && a.date >= T) || acts.find(a => a.stage === 'planning' && !a.legacy);
  if (ev) put('memberPosts', 'event_' + ev.id, { kind: 'event', refId: ev.id, title: str(ev.title), date: str(ev.date), time: str(ev.startTime), endTime: str(ev.endTime), venue: str(ev.venue), body: str(ev.summary).slice(0, 2000), agenda: [], link: '', rsvp: true, ...stamp(sec, 3) });
  const agm = all('meetings').map(([id, m]) => ({ id, ...m })).find(m => m.id === 'mt-agm27');
  if (agm) put('memberPosts', 'notice_' + agm.id, { kind: 'notice', refId: agm.id, title: str(agm.title), date: str(agm.date), time: str(agm.time), endTime: str(agm.endTime), venue: str(agm.venue), body: 'All members are welcome. Bring your student card.', agenda: (arr(agm.agenda).length ? arr(agm.agenda).map(x => typeof x === 'string' ? x : str(x && (x.title || x.text))).filter(Boolean) : ['Confirmation of the minutes of the last AGM', 'President’s report', 'Treasurer’s report and the accounts', 'Election of the Executive Committee', 'Appointment of the auditor', 'Any other business']).slice(0, 25), link: '', rsvp: false, ...stamp(sec, 2) });
  const last = all('meetings').map(([id, m]) => ({ id, ...m })).find(m => m.id === 'mt-agm');
  if (last) {
    put('memberPosts', 'notice_' + last.id, { kind: 'notice', refId: last.id, title: str(last.title), date: str(last.date), time: str(last.time), endTime: str(last.endTime), venue: str(last.venue), body: '', agenda: [], link: '', rsvp: false, ...stamp(sec, 300) });
    put('memberPosts', 'minutes_' + last.id, { kind: 'minutes', refId: last.id, title: `Minutes: ${str(last.title)}`, date: str(last.date), time: '', endTime: '', venue: '', body: 'Approved by the Advisor.', agenda: [], link: 'https://drive.google.com/file/d/demo-minutes-2025/view', rsvp: false, ...stamp(sec, 280) });
    put('memberPosts', 'accounts_' + last.id, { kind: 'accounts', refId: last.id, title: `Accounts presented at ${str(last.title)}`, date: str(last.date), time: '', endTime: '', venue: '', body: 'Audited by the club’s auditor (Art. 12).', agenda: [], link: 'https://drive.google.com/file/d/demo-accounts-2025/view', rsvp: false, ...stamp(tre, 280) });
    // Lim Jun Hao was ticked in at last year's AGM.
    put('checkins', 'm_' + last.id, { kind: 'meeting', refId: last.id, title: str(last.title), date: str(last.date), open: false, rotate: true, code: 'DemoClosedCode1', prev: '', rotatedAt: t - 300 * D, openedAt: t - 300 * D, closedAt: t - 300 * D, createdAt: t - 300 * D, createdBy: sec.uid, createdByName: sec.name, updatedAt: t - 300 * D, lastEditedBy: sec.uid, lastEditedByName: sec.name });
    put('checkins/m_' + last.id + '/entries', 'm_clm-1', { memberId: 'clm-1', name: 'Lim Jun Hao', sid: 'VC250011', at: t - 300 * D, via: 'desk', by: sec.uid, byName: sec.name });
  }
});
