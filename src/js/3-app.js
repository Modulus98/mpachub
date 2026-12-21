/* =====================================================================
   STATE, BOOT & ACCESS
   ===================================================================== */
const S = {
  boot: 'loading',          // loading | fatal | auth | verify | awaiting | revoked | app
  user: null,               // { uid, email, emailVerified }
  me: null,                 // { type:'admin'|'member'|'crew', uid, name, email, role }
  realMe: null,             // the admin while previewing another role
  viewAs: null,             // { role, uid, name, email } while an admin previews
  invite: null,
  view: 'dashboard',
  navOpen: false,
  authTab: 'signin',
  authError: '',
  accessError: '',
  fatal: '',
  data: null,
  loaded: {},
  errors: {},
  doc: null, docId: null, docFilter: { type: 'all', mine: false },
  act: null,                // { id, tab }
  meetingId: null,
  cal: null,
  lists: { activities: 'active', meetings: 'upcoming' },
  previewRole: 'President',
};
let watchers = [];
let taskWatchers = {};
let resolveSeq = 0;
const hookData = () => (typeof HOOKS === 'undefined' ? {} : Object.fromEntries(Object.entries(HOOKS.data).map(([k, v]) => [k, typeof v === 'function' ? v() : v])));
const emptyData = () => ({ members: [], pending: [], admins: [], activities: [], tasks: {}, meetings: [], documents: [], journal: [], evaluations: [], evalSummaries: [], evalPrivate: [], memberLog: [], formers: [], notifications: [], adminNotes: [], settings: null, accounts: null, evalItems: null, drive: null, google: null, adminSettings: null, ...hookData() });
S.data = emptyData();

const isAdmin = () => !!S.me && S.me.type === 'admin';
// The Advisors as people: one per email (the same Advisor can end up with two sign-in records, e.g. after an account
// was made again), the signed-in one's own record first. ids = every record of that person.
function adminPeople() {
  const me = (S.realMe || S.me || {}).uid, groups = new Map();
  arr(S.data.admins).forEach(a => {
    const id = a.id || a.uid; if (!id) return;
    const k = str(a.email).trim().toLowerCase() || 'n:' + nameKey(a.name) || 'i:' + id;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ ...a, id });
  });
  return [...groups.values()].map(g => {
    const main = g.find(x => x.id === me) || g.find(x => str(x.name).trim()) || g[0];
    return { ...main, name: str(main.name) || str(g.map(x => x.name).find(Boolean)), ids: g.map(x => x.id) };
  });
}
const isCrew = () => !!S.me && S.me.type === 'crew';
// A former committee member an Advisor made view only (formers/{email}): sees the Hub, changes nothing.
const isFormer = () => !!S.me && S.me.type === 'former';
// A club member (Club members list) signed in to their own pages (y-memberportal.js, since 4.0).
const isClubMember = () => !!S.me && S.me.type === 'clubmember';
const myRole = () => (S.me && S.me.type === 'member') ? S.me.role : null;
const myEmail = () => str(S.me && S.me.email).toLowerCase();
function can(perm, role) {
  if (role === undefined) { if (isAdmin()) return true; role = myRole(); }
  if (role === 'Admin') return true;
  const p = PERMS.find(x => x.key === perm);
  return !!(p && role && p.roles.includes(role));
}
const actorRole = () => isAdmin() ? 'Admin' : isCrew() ? 'Event crew' : myRole();
const hubPublished = () => !!(S.data.settings && S.data.settings.published === true);

async function boot() {
  const d = new Date();
  S.cal = { y: d.getFullYear(), m: d.getMonth(), sel: todayStr(), mode: 'month', acts: true, meetings: true, ideas: false };
  render();
  try { await Backend.init(); }
  catch (e) { S.boot = 'fatal'; S.fatal = 'Couldn’t load Firebase. Check your internet connection, then refresh. (' + esc(e.message) + ')'; render(); return; }
  Backend.onAuth(async (user) => {
    stopWatchers();
    S.user = user; S.me = null; S.realMe = null; S.viewAs = null; S.invite = null; S.accessError = '';
    if (!user) { S.boot = 'auth'; render(); return; }
    S.boot = 'loading'; render();
    await resolveAccess();
  });
}

async function resolveAccess() {
  const seq = ++resolveSeq;
  const u = S.user;
  const stale = () => seq !== resolveSeq;
  const ensureVerified = async () => {
    if (u.emailVerified) return true;
    // The cached user may be stale if they verified in another tab. Refresh once before asking.
    try { const fresh = await Backend.refreshUser(); if (fresh) { S.user = fresh; Object.assign(u, fresh); } } catch (_) {}
    return u.emailVerified;
  };
  try {
    const admin = await Backend.getDoc('admins', u.uid);
    if (stale()) return;
    if (admin) return enterApp({ type: 'admin', uid: u.uid, name: admin.name || u.email.split('@')[0], email: u.email, role: 'Admin' });

    // Advisors listed in ADMIN_EMAILS become admins the first time they sign in with a verified email.
    if (ADMIN_EMAILS.map(e => e.toLowerCase()).includes(u.email)) {
      if (!(await ensureVerified())) { if (!stale()) { S.boot = 'verify'; render(); } return; }
      const name = ADMIN_NAMES[u.email] || u.email.split('@')[0];
      await Backend.setDoc('admins', u.uid, { name, email: u.email });
      if (stale()) return;
      toast('Welcome. You’re signed in as an Advisor (Admin).');
      return enterApp({ type: 'admin', uid: u.uid, name, email: u.email, role: 'Admin' });
    }

    const member = await Backend.getDoc('members', u.uid);
    if (stale()) return;
    if (member) return enterApp({ type: 'member', uid: u.uid, name: member.name, email: member.email || u.email, role: member.role });

    // Invites and event-crew lists are only readable with a verified email, so nobody can
    // claim (or peek at) an invite just by typing someone else's address at sign-up.
    if (!(await ensureVerified())) { if (!stale()) { S.boot = 'verify'; render(); } return; }

    let invite = null;
    try { invite = await Backend.getDoc('pendingMembers', u.email); } catch (_) { invite = null; }
    if (stale()) return;
    if (invite && !invite.claimedBy) {
      const t = now();
      await Backend.batch([
        { op: 'set', col: 'members', id: u.uid, data: { name: invite.name, role: invite.role, email: u.email, studentId: invite.studentId || '', joinedAt: t, inviteEmail: u.email, ...(invite.prog ? { prog: invite.prog } : {}) } },
        { op: 'update', col: 'pendingMembers', id: u.email, data: { claimedBy: u.uid, claimedAt: t } },
      ]);
      if (stale()) return;
      toast(`Welcome to the committee, ${callName(invite.name)}!`);
      return enterApp({ type: 'member', uid: u.uid, name: invite.name, email: u.email, role: invite.role });
    }
    S.invite = invite; // may be claimed by another account

    // A former committee member with view-only access (an invite, above, brings them back onto the committee).
    let former = null;
    try { former = await Backend.getDoc('formers', u.email); } catch (_) { former = null; }
    if (stale()) return;
    if (former) {
      // Also on the Club members list? Then the members' pages are theirs too (y-memberportal.js, since 4.1).
      let acc = null;
      try { acc = await Backend.getDoc('memberAccess', u.email); } catch (_) { acc = null; }
      if (stale()) return;
      const club = !!(acc && acc.active === true && acc.memberId);
      return enterApp({ type: 'former', uid: u.uid, name: str(former.name) || u.email.split('@')[0], email: u.email, role: '', formerRole: str(former.role), formerTerm: str(former.term), clubId: club ? str(acc.memberId) : '', clubKey: club ? str(acc.key) : '' });
    }

    // Not on the committee: are they on an event committee?
    let crewOf = [];
    try { crewOf = await Backend.query('crewViews', [['crewEmails', 'array-contains', u.email]]); } catch (_) { crewOf = []; }
    if (stale()) return;
    if (crewOf.length) {
      const entry = crewOf.map(a => arr(a.crew).find(c => str(c.email).toLowerCase() === u.email)).find(Boolean) || {};
      return enterApp({ type: 'crew', uid: u.uid, name: entry.name || u.email.split('@')[0], email: u.email, role: 'Event crew' });
    }
    // A club member on the list (y-memberportal.js): their own pages. (Event crew, above, see their event instead.)
    let access = null;
    try { access = await Backend.getDoc('memberAccess', u.email); } catch (_) { access = null; }
    if (stale()) return;
    if (access && access.active === true && access.memberId) return enterApp({ type: 'clubmember', uid: u.uid, name: str(access.name) || u.email.split('@')[0], email: u.email, role: 'Club member', clubId: str(access.memberId), clubKey: str(access.key) });
    S.boot = 'awaiting'; render();
  } catch (e) {
    if (stale()) return;
    S.accessError = friendlyError(e); S.boot = 'awaiting'; render();
  }
}

const homeView = () => isAdmin() ? 'overview' : isCrew() ? 'crewhome' : isClubMember() ? 'mhome' : 'dashboard';
function enterApp(me) {
  S.me = me;
  S.view = homeView();
  S.boot = 'app';
  S.data = emptyData();
  S.doc = null; S.docId = null; S.act = null; S.meetingId = null;
  S.loaded = {}; S.errors = {};
  startWatchers();
  render();
}

/* ---------------- live data ---------------- */
function startWatchers() {
  stopWatchers();
  const me = S.me;
  const w = (key, col, where, opt = {}) => watchers.push(Backend.watchCol(col, (list) => { S.data[key] = list; S.loaded[key] = true; delete S.errors[key]; if (opt.after) opt.after(list); scheduleRender(); }, where,
    (e) => { if (opt.quiet) { S.data[key] = []; S.loaded[key] = true; } else { S.errors[key] = friendlyError(e); S.loaded[key] = true; } scheduleRender(); }));
  const wd = (key, col, id, opt = {}) => watchers.push(Backend.watchDoc(col, id, (d) => { S.data[key] = d; S.loaded[key] = true; scheduleRender(); }, () => { S.loaded[key] = true; if (!opt.quiet) S.errors[key] = 'Couldn’t load ' + key; scheduleRender(); }));
  wd('settings', 'settings', 'links', { quiet: true });
  const hookWatch = () => HOOKS.watch.forEach(f => hookCall(f, { w, wd, me }));
  if (me.type === 'clubmember') { if (typeof mpWatch === 'function') mpWatch({ w, wd, me }); return; }   // their own pages only
  if (me.type === 'crew') {
    // Crew see only the event slice in crewViews (same id as the activity), never the activity itself.
    w('activities', 'crewViews', [['crewEmails', 'array-contains', me.email]], { after: syncTaskWatchers });
    hookWatch();
    return;
  }
  w('members', 'members'); w('activities', 'activities', null, { after: syncTaskWatchers }); w('meetings', 'meetings'); w('documents', 'documents');
  w('journal', 'journal');
  wd('accounts', 'settings', 'accounts', { quiet: true });
  wd('drive', 'settings', 'drive', { quiet: true });
  wd('google', 'settings', 'google', { quiet: true });   // Drive keys from Club settings
  w('notifications', 'notifications', [['to', '==', me.uid]], { quiet: true });
  if (me.type === 'admin') {
    w('pending', 'pendingMembers'); w('admins', 'admins'); w('formers', 'formers', null, { quiet: true }); w('evaluations', 'evaluations'); w('evalSummaries', 'evalSummary', null, { quiet: true }); w('evalPrivate', 'evalPrivate', null, { quiet: true }); w('memberLog', 'memberLog');
    w('adminNotes', 'notifications', [['to', '==', 'admins']], { quiet: true });
    wd('evalItems', 'settings', 'evalItems', { quiet: true });
    wd('adminSettings', 'settings', 'admin', { quiet: true });
    watchers.push(Backend.watchDoc('admins', me.uid, (d) => { if (!d && S.boot === 'app' && !S.viewAs) revoke(); else if (d && d.name && d.name !== (S.realMe || S.me).name) { (S.realMe || S.me).name = d.name; scheduleRender(); } }));
  } else if (me.type === 'former') {
    // View only: access ends when an Advisor removes it (or brings them back onto the committee).
    w('evalSummaries', 'evalSummary', [['memberUid', '==', me.uid]], { quiet: true });
    watchers.push(Backend.watchDoc('formers', me.email, (d) => { if (!d && S.boot === 'app') revoke(); }));
  } else {
    // Members never read the evaluations themselves: only their averaged results (evalSummary).
    w('evalSummaries', 'evalSummary', [['memberUid', '==', me.uid]], { quiet: true });
    watchers.push(Backend.watchDoc('members', me.uid, (d) => {
      if (!d) { if (S.boot === 'app') revoke(); return; }
      if (d.role !== S.me.role || d.name !== S.me.name) { S.me.role = d.role; S.me.name = d.name; toast('Your committee position is now ' + d.role); scheduleRender(); }
    }));
  }
  hookWatch();
}
// Gantt tasks live under each activity; keep one listener per activity that has a plan.
function syncTaskWatchers(list) {
  // Crew may read tasks only once the plan is shared (rules), so they wait for that.
  const want = new Set(list.filter(a => ['planning', 'held', 'closed'].includes(a.stage) && (!isCrew() || (a.plan || {}).status === 'shared')).map(a => a.id));
  Object.keys(taskWatchers).forEach(id => { if (!want.has(id)) { try { taskWatchers[id](); } catch (_) {} delete taskWatchers[id]; delete S.data.tasks[id]; } });
  want.forEach(id => {
    if (taskWatchers[id]) return;
    taskWatchers[id] = Backend.watchCol(`activities/${id}/tasks`, (tasks) => { S.data.tasks[id] = tasks; scheduleRender(); }, null,
      // Denied or failed: forget the listener so the next activity update subscribes again.
      () => { const u = taskWatchers[id]; delete taskWatchers[id]; try { u && u(); } catch (_) {} S.data.tasks[id] = []; scheduleRender(); });
  });
}
function stopWatchers() {
  watchers.forEach(u => { try { u(); } catch (_) {} }); watchers = [];
  Object.values(taskWatchers).forEach(u => { try { u(); } catch (_) {} }); taskWatchers = {};
}
function revoke() { stopWatchers(); closeModal(); S.me = null; S.boot = 'revoked'; render(); }

/* ---------------- admin preview ("View as") ---------------- */
function startViewAs(role, email) {
  const real = S.realMe || S.me;
  if (!real || real.type !== 'admin') return;
  let me;
  if (role === 'Club member') {   // a member on the Club members list (y-memberportal.js); email = their list id
    const list = typeof clmList === 'function' ? clmList().filter(x => x.status !== 'left' && validEmail(str(x.email).toLowerCase())) : [];
    const m = list.find(x => x.id === email) || list[0];
    if (!m) return toast('There is no club member with an email to preview.', true);
    me = { type: 'clubmember', uid: 'preview-cm', name: str(m.name), email: str(m.email).toLowerCase(), role: 'Club member', clubId: m.id, clubKey: clmIdKey(m.studentId) };
    email = m.id;
  } else if (role === 'Former committee') {   // a view-only former committee member (x-formeredit.js)
    const list = typeof formerList === 'function' ? formerList() : [];
    const f = list.find(x => x.id === str(email).toLowerCase()) || list[0];
    if (!f) return toast('There is no former committee member to preview.', true);
    const acc = arr(S.data.memberAccess).find(a => a.id === f.id && a.active === true);   // also on the Club members list?
    me = { type: 'former', uid: str(f.uid) || 'preview-former', name: str(f.name), email: f.id, role: '', formerRole: str(f.role), formerTerm: str(f.term), clubId: acc ? str(acc.memberId) : '', clubKey: acc ? str(acc.key) : '' };
    email = f.id;
  } else if (role === 'Event crew') {
    const a = S.data.activities.find(x => arr(x.crew).length);
    const c = a ? arr(a.crew)[0] : { email: 'crew@example.edu', name: 'Event committee member' };
    me = { type: 'crew', uid: 'preview-crew', name: c.name || c.email, email: str(c.email).toLowerCase(), role: 'Event crew' };
  } else {
    const h = holdersOf(role)[0];
    me = { type: 'member', uid: h ? h.id : 'preview-' + slug(role), name: h ? h.name : role + ' (vacant)', email: h ? str(h.email) : '', role };
  }
  // Record that this role was previewed (launch checklist), before the read-only preview starts.
  const s = S.data.settings || {};
  const data = { ...s, previewed: { ...(s.previewed || {}), [role]: now() }, updatedAt: now(), updatedBy: real.uid, updatedByName: real.name };
  delete data.id;
  Backend.setDoc('settings', 'links', data).catch(() => {});
  S.realMe = real; S.me = me; S.viewAs = { role, email: role === 'Former committee' || role === 'Club member' ? email : '' };
  S.view = homeView(); S.doc = null; S.act = null; S.meetingId = null; S.navOpen = false;
  closeModal(); render(); window.scrollTo(0, 0);
}
function stopViewAs() {
  if (!S.realMe) return;
  S.me = S.realMe; S.realMe = null; S.viewAs = null;
  S.view = 'preview'; S.doc = null; S.act = null; S.meetingId = null;
  closeModal(); render(); window.scrollTo(0, 0);
}

/* =====================================================================
   RENDER ROOT, MODALS, TOASTS
   ===================================================================== */
let renderQueued = false;
function scheduleRender() { if (renderQueued) return; renderQueued = true; requestAnimationFrame(() => { renderQueued = false; render(); }); }

function render() {
  const app = $('#app');
  let html = '';
  switch (S.boot) {
    case 'loading': html = `<div class="center-screen"><div class="spinner" role="status" aria-label="Loading"></div></div>`; break;
    case 'fatal': html = renderCenter('alert', 'Can’t start MPAC Hub', `<p>${S.fatal}</p>`, `<button class="btn btn-primary" data-act="reload">${ic('refresh', 16)} Refresh</button>`); break;
    case 'auth': html = renderAuth(); break;
    case 'verify': html = renderVerify(); break;
    case 'awaiting': html = renderAwaiting(); break;
    case 'revoked': html = renderCenter('lock', 'Your access has been removed', `<p>An admin has removed your MPAC Hub access. If you think this is a mistake, contact the club advisor.</p>`, `<button class="btn btn-primary" data-act="signout">Sign out</button>`); break;
    case 'app': html = renderShell(); break;
  }
  // A QR's public page (w-clubqr.js: ?checkin=… or ?join=…) takes the screen whoever is signed in.
  if (typeof clqPubRoute === 'function' && clqPubRoute() && S.boot !== 'loading' && S.boot !== 'fatal') html = clqPubRender();
  if (typeof erPubRoute === 'function' && erPubRoute() && S.boot !== 'loading' && S.boot !== 'fatal') html = erPubRender();   // event registration (y8-eventreg.js)
  // Keep focus and caret when live updates re-render the page (e.g. while typing in a document).
  const ae = document.activeElement;
  const keep = ae && ae.id && app.contains(ae) ? { id: ae.id, s: (() => { try { return [ae.selectionStart, ae.selectionEnd]; } catch (_) { return null; } })() } : null;
  app.innerHTML = html;
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.focus({ preventScroll: true }); if (keep.s && keep.s[0] != null) { try { el.setSelectionRange(keep.s[0], keep.s[1]); } catch (_) {} } }
  }
  if (S.boot === 'app') { document.title = `${viewTitle(S.view) || 'MPAC Hub'} · MPAC Hub`; HOOKS.afterRender.forEach(f => hookCall(f)); }
}

function renderCenter(icon, title, body, actions = '') {
  return `<div class="center-screen"><div class="card center-card">
    <div class="big-ic">${ic(icon, 24)}</div><h2>${title}</h2>${body}
    <div class="row row-wrap" style="margin-top:20px">${actions}</div></div></div>`;
}

let modalCleanup = null;
function openModal(inner, opts = {}) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-back" data-backdrop="1"><div class="modal ${opts.wide ? 'wide' : ''} ${opts.xwide ? 'xwide' : ''}" role="dialog" aria-modal="true">${inner}</div></div>`;
  const first = root.querySelector('[autofocus], input:not([type=hidden]):not([readonly]), textarea, select');
  if (first && !opts.noFocus) setTimeout(() => first.focus(), 30);
  modalCleanup = opts.onClose || null;
  if (typeof refreshWeekHints === 'function') refreshWeekHints(root);
  HOOKS.modalOpen.forEach(f => hookCall(f, root));
}
function closeModal() {
  $('#modal-root').innerHTML = '';
  if (modalCleanup) { const f = modalCleanup; modalCleanup = null; f(); }
}
const modalHead = (title, extra = '') => `<div class="modal-head"><h3>${title}</h3>${extra}<button class="btn btn-ghost btn-icon btn-sm" data-act="close-modal" aria-label="Close">${ic('x', 16)}</button></div>`;

function confirmDialog({ title, body, confirm = 'Confirm', danger = false }) {
  return new Promise(res => {
    openModal(`${modalHead(esc(title))}<div class="modal-body"><p style="color:var(--ink-2)">${body}</p></div>
      <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="confirm-yes" autofocus>${esc(confirm)}</button></div>`,
      { noFocus: false, onClose: () => res(false) });
    const yes = $('#modal-root [data-act="confirm-yes"]');
    yes.addEventListener('click', (e) => { e.stopPropagation(); modalCleanup = null; closeModal(); res(true); }, { once: true });
  });
}

function toast(msg, isErr = false) {
  const root = $('#toast-root');
  const el = document.createElement('div');
  el.className = 'toast' + (isErr ? ' err' : '');
  el.setAttribute('role', 'status');
  el.innerHTML = `${ic(isErr ? 'alert' : 'check', 16)}<span>${esc(msg)}</span>`;
  root.appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 320); }, isErr ? 5200 : 2800);
}

async function withBusy(btn, fn) {
  if (btn) { btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px"></span>'; }
  try { return await fn(); }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = btn.dataset.label; } }
}

/* =====================================================================
   AUTH SCREENS
   ===================================================================== */
function authArt() {
  const bars = Array.from({ length: 14 }, (_, i) => `<span style="animation-delay:${(i * 0.11).toFixed(2)}s"></span>`).join('');
  return `<div class="auth-art">
    <div class="brand"><div class="brand-mark">${ic('music', 18)}</div><div><div class="brand-name">MPAC Hub</div><div class="brand-sub">${esc(COLLEGE_NAME)} · ${esc(CLUB_NAME)}</div></div></div>
    <div>
      <h1>Backstage for the whole committee.</h1>
      <p>Activity ideas, event plans, meetings, documents and the club accounts, from first idea to final report.</p>
      <div class="eq" aria-hidden="true">${bars}</div>
    </div>
    <div class="auth-roles">${ALL_ROLES.map(r => `<span>${esc(r)}</span>`).join('')}</div>
  </div>`;
}

function renderAuth() {
  if (Backend.mode === 'demo') {
    const hasCfg = typeof FB_CONFIG !== 'undefined' && !!FB_CONFIG.apiKey && !/^PASTE/.test(FB_CONFIG.apiKey);
    const ps = Backend.personas();
    const btn = (p) => `<button class="persona ${p.role === 'Admin' ? 'admin' : ''}" data-act="demo-login" data-uid="${esc(p.uid)}">
          <span class="role-ic">${p.role === 'Admin' ? ic('shield', 15) : p.role === 'Event crew' ? ic('tasks', 15) : roleIcon(p.role, 15)}</span>
          <span style="min-width:0"><b>${esc(p.role === 'Admin' ? 'Advisor (Admin)' : p.role)}</b><small>${esc(p.name)}</small></span></button>`;
    return `<div class="auth-wrap">${authArt()}<div class="auth-panel"><div class="auth-card">
      <span class="chip chip-pending">Demo mode</span>
      <h2 style="margin-top:12px">Pick someone to be</h2>
      <p class="lead">${hasCfg ? 'You opened the demo (<span class="mono">?demo</span>): made-up sample data in this tab only.' : 'No Firebase config is set yet, so the Hub runs on made-up sample data in this tab.'} Nothing is saved. Switch people any time from the sidebar.</p>
      <div class="persona-grid">${ps.map(btn).join('')}</div>
      <p class="small muted" style="margin-top:18px">${hasCfg ? 'Remove <span class="mono">?demo</span> from the address to sign in to the real Hub.' : 'To go live, paste your Firebase web config into the configuration block at the top of <span class="mono">index.html</span>. The setup guide has the steps.'}</p>
      ${typeof paAuthBtn === 'function' ? paAuthBtn() : ''}<p class="small muted hub-ver">Hub version ${esc(HUB_VERSION)}</p>
    </div></div></div>`;
  }
  const signin = S.authTab === 'signin';
  return `<div class="auth-wrap">${authArt()}<div class="auth-panel"><div class="auth-card">
    <h2>${signin ? 'Sign in' : 'Create your account'}</h2>
    <p class="lead">${signin ? 'Welcome back. Use the email you registered with.' : 'Committee members, event crew and club members can join with the exact email the club registered for them.'}</p>
    ${S.authError ? `<div class="form-error" style="margin-bottom:14px">${esc(S.authError)}</div>` : ''}
    <form data-form="${signin ? 'signin' : 'signup'}" novalidate>
      <div class="field"><label for="au-email">Email</label><input class="input" id="au-email" name="email" type="email" autocomplete="email" required></div>
      <div class="field"><label for="au-pw">Password</label><input class="input" id="au-pw" name="password" type="password" autocomplete="${signin ? 'current-password' : 'new-password'}" minlength="6" required></div>
      ${signin ? '' : `<div class="field"><label for="au-pw2">Confirm password</label><input class="input" id="au-pw2" name="password2" type="password" autocomplete="new-password" required></div>`}
      <button class="btn btn-primary btn-block" type="submit" style="height:42px">${signin ? 'Sign in' : 'Create account'}</button>
    </form>
    ${signin ? `<div style="text-align:right;margin-top:10px"><button class="link-btn small" data-act="forgot">Forgot password?</button></div>` : ''}
    <div class="auth-switch">${signin ? 'First time here?' : 'Already have an account?'} <button class="link-btn" data-act="auth-tab" data-tab="${signin ? 'signup' : 'signin'}">${signin ? 'Create an account' : 'Sign in'}</button></div>
    ${typeof paAuthBtn === 'function' ? paAuthBtn() : ''}<p class="small muted hub-ver">Hub version ${esc(HUB_VERSION)}</p>
  </div></div></div>`;
}

function renderVerify() {
  const u = S.user || {};
  return renderCenter('mail', 'Verify your email',
    `<p>Before we let you in, confirm that <b>${esc(u.email)}</b> belongs to you. This stops anyone else signing up with your address and taking your place.</p>
     <ol style="color:var(--ink-2);padding-left:20px;margin:14px 0 0;line-height:1.7"><li>Open the verification email we sent (check spam too).</li><li>Click the link in it.</li><li>Come back here and press <b>I've verified</b>.</li></ol>`,
    `<button class="btn btn-primary" data-act="verified">${ic('check', 16)} I've verified</button>
     <button class="btn btn-ghost" data-act="resend-verify">Resend email</button>
     <span class="spacer"></span><button class="btn btn-subtle" data-act="signout">Sign out</button>`);
}

function renderAwaiting() {
  const u = S.user || {};
  const claimedElsewhere = S.invite && S.invite.claimedBy && S.invite.claimedBy !== u.uid;
  return renderCenter('lock', claimedElsewhere ? 'This invite is already in use' : 'You’re signed in, but not on any list yet',
    `${S.accessError ? `<div class="form-error" style="margin:10px 0">${esc(S.accessError)}</div>` : ''}
     <p>${claimedElsewhere ? 'The committee invite for this email has already been claimed by another account. Ask the Advisor to remove and re-add you.' : 'The Advisor adds committee members, and event directors add their event committee. Ask them to add this exact email, then press <b>Check again</b>.'}</p>
     <dl class="kv"><dt>Email</dt><dd>${esc(u.email)}</dd><dt>Email verified</dt><dd>${u.emailVerified ? 'Yes' : 'Not yet'}</dd></dl>`,
    `<button class="btn btn-primary" data-act="check-again">${ic('refresh', 16)} Check again</button><span class="spacer"></span><button class="btn btn-subtle" data-act="signout">Sign out</button>`);
}

/* =====================================================================
   SHELL & NAV
   ===================================================================== */
const VIEW_TITLES = { overview: 'Overview', dashboard: 'Dashboard', crewhome: 'My events', approvals: 'Approvals', activities: 'Activities', activity: 'Activity', meetings: 'Meetings', meeting: 'Meeting', calendar: 'Calendar', documents: 'Documents', doc: 'Document', accounts: 'Club accounts', team: 'Committee', members: 'Manage Members', evaluations: 'Evaluations', eval: 'Evaluation', evalitems: 'Evaluation Items', myevals: 'My Evaluations', preview: 'Preview & Launch', account: 'Account', settings: 'Club Settings', inbox: 'Notifications' };

function navItems() {
  // Modules' items for event crew (n.crew) and club members (n.club), since 8.0
  const extra = (flag) => HOOKS.nav.filter(n => n[flag] && (!n.show || hookCall(n.show))).map(n => ({ v: n.v, icon: n.icon, badge: n.badge ? hookCall(n.badge) || 0 : 0 }));
  if (isCrew()) return [{ label: 'Event committee' }, { v: 'crewhome', icon: 'flag' }, { v: 'claims', icon: 'coins', badge: hookCall((HOOKS.nav.find(n => n.v === 'claims') || {}).badge || (() => 0)) || 0 }, ...extra('crew')];
  if (isClubMember()) return (typeof mpNav === 'function' ? mpNav() : []).concat(extra('club'));
  const unread = unreadCount();
  if (isAdmin()) {
    return withHookNav([
      { label: 'Club' },
      { v: 'overview', icon: 'home' },
      { v: 'approvals', icon: 'approvals', badge: advisorQueue().length },
      { v: 'activities', icon: 'flag' },
      { v: 'meetings', icon: 'chat' },
      { v: 'calendar', icon: 'calendar' },
      { v: 'documents', icon: 'docs' },
      { v: 'accounts', icon: 'book' },
      { v: 'inbox', icon: 'bell', badge: unread },
      { label: 'Advisor' },
      { v: 'members', icon: 'userPlus' },
      { v: 'evaluations', icon: 'star' },
      { v: 'preview', icon: 'eye' },
      { v: 'settings', icon: 'link' },
    ], 'admin');
  }
  if (isFormer()) {
    return withHookNav([
      { label: 'View only' },
      { v: 'dashboard', icon: 'home' }, { v: 'activities', icon: 'flag' }, { v: 'meetings', icon: 'chat' }, { v: 'calendar', icon: 'calendar' },
      { v: 'documents', icon: 'docs' }, { v: 'accounts', icon: 'book' }, { v: 'team', icon: 'users' }, { v: 'inbox', icon: 'bell', badge: unread },
      ...(myEvals().length ? [{ v: 'myevals', icon: 'star' }] : []),
    ], 'former').concat(typeof mpFormerNav === 'function' ? mpFormerNav() : []);   // the members' pages (y-memberportal.js)
  }
  return withHookNav([
    { label: 'Your role' },
    { v: 'dashboard', icon: 'home' },
    { v: 'activities', icon: 'flag', badge: myActivityTodos().length },
    { v: 'meetings', icon: 'chat' },
    { v: 'calendar', icon: 'calendar' },
    { v: 'documents', icon: 'docs', badge: S.data.documents.filter(docNeedsMe).length },
    { v: 'accounts', icon: 'book' },
    { v: 'team', icon: 'users' },
    { v: 'inbox', icon: 'bell', badge: unread },
    ...(myEvals().length ? [{ v: 'myevals', icon: 'star' }] : []),
  ], 'member');
}
const NAV_PARENT = { activity: 'activities', meeting: 'meetings', doc: 'documents', eval: 'evaluations', evalitems: 'evaluations' };
const viewTitle = (v) => VIEW_TITLES[v] || (HOOKS.views[v] || {}).title || '';
// Feature modules' nav items, placed after the view they name (or at the end of the group).
function withHookNav(list, who) {
  const out = list.slice();
  HOOKS.nav.filter(n => (n.who === 'both' || n.who === who) && (who !== 'former' || n.v === 'handover' || n.former) && (!n.show || hookCall(n.show))).forEach(n => {
    const item = { v: n.v, icon: n.icon, badge: n.badge ? hookCall(n.badge) || 0 : 0 };
    let at = n.after ? out.findIndex(x => x.v === n.after) : -1;
    if (at < 0) at = who === 'admin' ? out.findIndex(x => x.label === 'Advisor') - 1 : out.length - 1;
    out.splice(at + 1, 0, item);
  });
  return out;
}

function renderShell() {
  const me = S.me;
  if (!isAdmin() && !S.viewAs && S.loaded.settings && !hubPublished()) return renderGate();
  const active = NAV_PARENT[S.view] || (HOOKS.views[S.view] || {}).parent || S.view;
  const nav = navItems().map(n => n.label ? `<div class="nav-label">${n.label}</div>` :
    `<button class="nav-item ${active === n.v ? 'active' : ''}" data-act="nav" data-view="${n.v}" ${active === n.v ? 'aria-current="page"' : ''}>${ic(n.icon, 18)}<span>${viewTitle(n.v)}</span>${n.badge ? `<span class="nav-badge">${n.badge}</span>` : ''}</button>`).join('');
  const brand = `<div class="brand"><div class="brand-mark">${ic('music', 18)}</div><div><div class="brand-name">MPAC Hub</div><div class="brand-sub">${esc(CLUB_SHORT)} · ${esc(COLLEGE_NAME)}</div></div></div>`;
  const roleLabel = isAdmin() ? 'Advisor (Admin)' : isCrew() ? 'Event committee' : isFormer() ? 'View only' : me.role;
  const preview = S.viewAs ? `<div class="preview-banner">${ic('eye', 16)}<span><b>Previewing as ${esc(S.viewAs.role)}</b>${S.me.name ? ' · ' + esc(S.me.name) : ''}. Read only: nothing you do here is saved.</span>
    <select class="input input-sm" data-change="viewas-switch" aria-label="Preview another role">${[...ALL_ROLES, 'Event crew'].map(r => `<option value="${esc(r)}" ${r === S.viewAs.role ? 'selected' : ''}>${esc(r)}</option>`).join('')}${typeof formerList === 'function' && formerList().length ? `<optgroup label="Former committee (term ended)">${formerList().map(f => `<option value="former:${esc(f.id)}" ${S.viewAs.role === 'Former committee' && S.viewAs.email === f.id ? 'selected' : ''}>${esc(f.name)}${f.role ? ' · ' + esc(f.role) : ''}${f.term ? ' ' + esc(f.term) : ''}</option>`).join('')}</optgroup>` : ''}${typeof clmList === 'function' && clmList().some(x => x.status !== 'left' && validEmail(str(x.email).toLowerCase())) ? `<option value="club:${esc(S.viewAs.role === 'Club member' ? S.viewAs.email : '')}" ${S.viewAs.role === 'Club member' ? 'selected' : ''}>Club member${S.viewAs.role === 'Club member' ? ' · ' + esc(S.me.name) : ''}</option>` : ''}</select>
    <button class="btn btn-sm btn-primary" data-act="viewas-exit">Exit preview</button></div>`
    : isFormer() ? `<div class="preview-banner viewonly-banner">${ic('eye', 16)}<span><b>View only</b> · ${esc(formerLabel(me))}. You can look at the Hub and write your handover notes, but not change anything else.</span></div>` : '';
  return `${preview}<div class="shell ${S.navOpen ? 'nav-open' : ''} ${S.viewAs || isFormer() ? 'has-preview' : ''}">
    <aside class="side" aria-label="Main navigation">
      ${brand}
      <div class="side-user">${avatar(me.name, 34)}<div style="min-width:0"><div class="nm">${esc(me.name)}</div><div class="rl">${esc(roleLabel)}</div></div></div>
      ${Backend.mode === 'demo' ? `<div class="demo-flag"><b>Demo mode</b>Made-up sample data. Nothing is saved.</div>` : ''}
      <nav class="nav">${nav}</nav>
      <div class="side-foot">
        ${typeof drSideBtn === 'function' ? drSideBtn() : ''}${typeof paSideBtn === 'function' ? paSideBtn() : ''}<button class="nav-item ${S.view === 'account' ? 'active' : ''}" data-act="nav" data-view="account">${ic('user', 18)}<span>Account</span></button>
        ${S.viewAs ? '' : Backend.mode === 'demo' ? `<button class="nav-item" data-act="signout">${ic('swap', 18)}<span>Switch person</span></button>` : `<button class="nav-item" data-act="signout">${ic('logout', 18)}<span>Sign out</span></button>`}
        <div class="side-ver">Hub version ${esc(HUB_VERSION)}</div>
      </div>
    </aside>
    <div class="scrim" data-act="close-nav"></div>
    <div class="main">
      <header class="topbar"><button class="btn btn-icon btn-sm" style="background:transparent;color:inherit" data-act="open-nav" aria-label="Open menu">${ic('menu', 20)}</button>${brand}
        ${typeof drTopBtn === 'function' ? drTopBtn() : ''}${typeof paTopBtn === 'function' ? paTopBtn() : ''}${isCrew() || isClubMember() ? '' : `<button class="btn btn-icon btn-sm topbar-bell" style="background:transparent;color:inherit" data-act="nav" data-view="inbox" aria-label="Notifications">${ic('bell', 19)}${unreadCount() ? `<span class="dot-badge">${unreadCount()}</span>` : ''}</button>`}</header>
      <main class="page" id="page">${renderErrorsBanner()}${isCrew() || isClubMember() ? '' : hookHtml(HOOKS.banners)}${renderView()}</main>
    </div>
  </div>`;
}

// "Former Secretary (2025-2026)": how a view-only former member is described.
const formerLabel = (me) => `Former ${str(me.formerRole) ? str(me.formerRole) : 'committee member'}${str(me.formerTerm) ? ` (${str(me.formerTerm)})` : ''}`;
function renderGate() {
  return renderCenter('clock', 'The Hub isn’t open yet',
    `<p>The Advisor is still setting up MPAC Hub for this term. You’ll be able to use it as soon as it’s published. Your account is ready${isCrew() ? '' : isFormer() ? ' (view only)' : ' as <b>' + esc(S.me.role) + '</b>'}.</p>`,
    `<button class="btn btn-ghost" data-act="reload">${ic('refresh', 16)} Check again</button><span class="spacer"></span><button class="btn btn-subtle" data-act="signout">Sign out</button>`);
}

function renderErrorsBanner() {
  const keys = Object.keys(S.errors);
  if (!keys.length) return '';
  return `<div class="banner" role="alert">${ic('alert', 17)}<div><b>Some data couldn’t load.</b> ${keys.map(k => `${esc(k)}: ${esc(S.errors[k])}`).join(' · ')}</div></div>`;
}

function renderView() {
  const adminOnly = (fn) => isAdmin() ? fn() : '';
  // A club member sees their own pages and Account, nothing else.
  if (isClubMember() && S.view !== 'account' && !(HOOKS.views[S.view] || {}).club) S.view = 'mhome';
  switch (S.view) {
    case 'overview': return adminOnly(renderOverview);
    case 'dashboard': return renderRoleDashboard();
    case 'crewhome': return renderCrewHome();
    case 'approvals': return adminOnly(renderApprovals);
    case 'activities': return renderActivities();
    case 'activity': return renderActivityPage();
    case 'meetings': return renderMeetings();
    case 'meeting': return renderMeetingPage();
    case 'calendar': return renderCalendar();
    case 'documents': return renderDocuments();
    case 'doc': return renderDocPage();
    case 'accounts': return typeof renderAccounts === 'function' ? renderAccounts() : '';
    case 'team': return renderTeam();
    case 'inbox': return renderInbox();
    case 'members': return adminOnly(renderMembers);
    case 'evaluations': return adminOnly(renderEvalList);
    case 'eval': return adminOnly(renderEvalPage);
    case 'evalitems': return adminOnly(renderEvalItems);
    case 'myevals': return renderMyEvals();
    case 'preview': return adminOnly(renderPreview);
    case 'account': return renderAccount();
    case 'settings': return adminOnly(renderSettings);
    default: {
      const h = HOOKS.views[S.view];
      if (!h || (h.crew === false && isCrew())) return '';
      return h.admin ? adminOnly(h.render) : (hookCall(h.render) || '');
    }
  }
}

const pageHead = (title, sub, actions = '') => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="page-actions">${actions}</div>` : ''}</div>`;
const emptyState = (icon, title, sub = '') => `<div class="empty">${ic(icon, 34)}<b>${title}</b>${sub}</div>`;

// Sidebar with many items (Advisors): keep its scroll position across re-renders, keep the current page's item
// in view, and fade the bottom edge while more items are hidden below.
let navScrollTop = 0;
function navFit() {
  const n = document.querySelector('.side .nav');
  if (!n) return;
  n.scrollTop = navScrollTop;
  const cur = n.querySelector('.nav-item.active');
  if (cur) {   // clear of the bottom fade too
    const a = cur.getBoundingClientRect(), b = n.getBoundingClientRect();
    if (a.top < b.top) n.scrollTop += a.top - b.top - 8; else if (a.bottom > b.bottom - 36) n.scrollTop += a.bottom - b.bottom + 44;
  }
  const mark = () => { navScrollTop = n.scrollTop; n.classList.toggle('nav-more', n.scrollHeight - n.scrollTop - n.clientHeight > 4); };
  mark();
  if (!n.dataset.fit) { n.dataset.fit = '1'; n.addEventListener('scroll', mark, { passive: true }); }
}
HOOKS.afterRender.push(navFit);
window.addEventListener('resize', () => navFit());
