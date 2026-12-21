/* ---------------- constants ---------------- */
// Executive Committee positions, as in the club constitution (Art. 5.1).
const ALL_ROLES = ['President', 'Vice President', 'Secretary', 'Treasurer', 'Publicity Exco', 'Multimedia Exco', 'Event Coordinator Exco'];
// Positions renamed by a constitution update: old name → new name. People still holding an old name are flagged
// on Manage Members so an Advisor can change them (the rules only accept the current positions).
const RENAMED_ROLES = { 'Public Relation Exco': 'Event Coordinator Exco', 'Public Relations Exco': 'Event Coordinator Exco' };
const EVENT_COORD_ROLES = ['Event Coordinator Exco'];   // Art. 6.7.6: drafts the event-day timetable (itinerary)
// Shown on the sign-in screen and in the sidebar, so anyone can tell which build the website is serving.
// Since 3.0: MAJOR.MINOR · the date of the build. MAJOR goes up for a new part of the Hub (3.0 = Club members and QR codes,
// 4.0 = members' pages, 5.0 = phone app and notifications, 6.0 = event registration, 7.0 = claims) and
// MINOR restarts at 0; MINOR goes up for every other update (improvements, fixes). History: docs/CHANGELOG.md.
const HUB_VERSION = '9.1 · 21 Dec 2026';
const PLANNER_ROLES = ['President', 'Vice President'];       // plus each activity's approved Event Director
const DOC_PREP_ROLES = ['Secretary'];
const DOC_FINANCE_ROLES = ['Treasurer'];
const DOC_MEDIA_ROLES = ['Multimedia Exco'];
const DOC_CHECK_ROLES = ['President', 'Vice President'];
const PUBLICITY_ROLES = ['Publicity Exco', 'Multimedia Exco'];
const MEDIA_ROLES = ['Multimedia Exco'];

const ROLES = {
  'President': { icon: 'crown', blurb: 'Leads the club. Reviews activity ideas, assigns event directors, chairs meetings and approves proposals before they go to the Advisor.' },
  'Vice President': { icon: 'medal', blurb: 'Stands in for the President and shares the work: reviews ideas, plans events with the director and runs internal activities.' },
  'Secretary': { icon: 'pen', blurb: 'Keeps the club’s records: notices of meeting, minutes, activity proposals and reports for Student Affairs.' },
  'Treasurer': { icon: 'coins', blurb: 'Looks after the club’s money: event budgets, financial reports, the cashbook and the statements for the AGM.' },
  'Publicity Exco': { icon: 'megaphone', blurb: 'Gets the word out: poster and advertisement text, registration forms and posts for every event.' },
  'Multimedia Exco': { icon: 'camera', blurb: 'Covers events in photos and video, keeps the club’s media organised on Google Drive and helps with reports.' },
  'Event Coordinator Exco': { icon: 'clipboard', blurb: 'Plans the event-day timetable and keeps the team on schedule; finds sponsors and partners, and works with other clubs on joint events.' },
};

// Who does what. `ref` = the constitution article it comes from ("Hub rule" = a Hub decision
// the constitution doesn't cover; "Template" = the Student Affairs form's sign-off boxes).
const PERMS = [
  { key: 'proposeIdea',     label: 'Propose activity ideas',                                     roles: ALL_ROLES,         ref: '5.3.1' },
  { key: 'reviewIdea',      label: 'Review ideas: recommend to the Advisor or reject',           roles: PLANNER_ROLES,     ref: '6.1.4, 6.2.2' },
  { key: 'assignDirector',  label: 'Assign the event director',                                  roles: PLANNER_ROLES,     ref: '6.1.4, 6.2.4' },
  { key: 'planEvent',       label: 'Plan events with the director: Gantt chart, itinerary, event committee', roles: PLANNER_ROLES, ref: '6.1.8, 6.2.4' },
  { key: 'itinerary',       label: 'Draft the event-day timetable (itinerary) of each event',     roles: EVENT_COORD_ROLES, ref: '6.7.6' },
  { key: 'callMeeting',     label: 'Call meetings (event directors can too)',                    roles: PLANNER_ROLES,     ref: '6.1.2, 6.2.1' },
  { key: 'prepareDocs',     label: 'Write notices, minutes, proposals & reports',                roles: DOC_PREP_ROLES,    ref: '6.3.1–6.3.7' },
  { key: 'financeDocs',     label: 'Event budget & financial report (Part C)',                   roles: DOC_FINANCE_ROLES, ref: '6.4.2' },
  { key: 'accounts',        label: 'Keep the club accounts and statements',                      roles: DOC_FINANCE_ROLES, ref: '6.4.1–6.4.2' },
  { key: 'publicity',       label: 'Write poster & advertisement text',                          roles: PUBLICITY_ROLES,   ref: '6.5.1–6.5.4' },
  { key: 'mediaUpload',     label: 'Upload event photos & videos to Google Drive',               roles: MEDIA_ROLES,       ref: '6.6.2–6.6.3' },
  { key: 'checkDocs',       label: 'Approve proposals, check minutes, verify reports',           roles: DOC_CHECK_ROLES,   ref: 'Template, 6.2.1' },
  { key: 'feedback',        label: 'Give feedback after an event (with the director)',           roles: PLANNER_ROLES,     ref: '6.1.8' },
  { key: 'view',            label: 'See activities, meetings, documents & accounts',             roles: ALL_ROLES,         ref: '' },
  { key: 'approve',         label: 'Approve ideas, directors and documents',                     roles: [],                ref: '13.2–13.3' },
  { key: 'manageMembers',   label: 'Add, reassign or remove committee members',                  roles: [],                ref: '15.1, 15.3, 16.1' },
  { key: 'evaluations',     label: 'Evaluate the committee',                                     roles: [],                ref: '15.1' },
];

/* ---------------- icons ---------------- */
const ICONS = {
  home:'<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2a5 5 0 0 1 6 4.8"/>',
  approvals:'<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
  userPlus:'<circle cx="10" cy="8" r="4"/><path d="M2.5 21a7.5 7.5 0 0 1 15 0"/><path d="M19 8v6M16 11h6"/>',
  star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z"/>',
  eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  logout:'<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4"/><path d="M10 17l5-5-5-5M15 12H3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  chevL:'<path d="M15 6l-6 6 6 6"/>',
  chevR:'<path d="M9 6l6 6-6 6"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>',
  edit:'<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin:'<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 12 2.5a7 7 0 0 1 7 7C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  alert:'<path d="M12 3.5l9.5 17h-19L12 3.5z"/><path d="M12 10v4.5M12 17.5v.3"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.3"/>',
  check:'<path d="M5 12.5l4.5 4.5L19 7"/>',
  lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  file:'<path d="M6 3h8l5 5v13H6V3z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  wallet:'<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><circle cx="16.5" cy="15" r="1.2"/>',
  sparkle:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2z"/>',
  refresh:'<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  music:'<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  send:'<path d="M4 12l16-8-6 16-3-7-7-1z"/>',
  shield:'<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/>',
  list:'<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r=".8"/><circle cx="4.5" cy="12" r=".8"/><circle cx="4.5" cy="18" r=".8"/>',
  printer:'<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  docs:'<path d="M8 3h7l4 4v11H8z"/><path d="M15 3v4h4"/><path d="M5 7v14h11"/>',
  undo:'<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  link:'<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  swap:'<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  // role icons
  crown:'<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z"/>',
  medal:'<circle cx="12" cy="9" r="5.5"/><path d="M8.6 13.5L7 21l5-2.6 5 2.6-1.6-7.5"/>',
  pen:'<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  coins:'<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
  camera:'<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  megaphone:'<path d="M3 10v4a1 1 0 0 0 1 1h3l8 5V4L7 9H4a1 1 0 0 0-1 1z"/><path d="M19 9a4 4 0 0 1 0 6"/>',
  clipboard:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6M9 14h6M9 18h3"/>',
  video:'<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
  bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  gantt:'<path d="M4 5h9M7 10h11M5 15h7M10 20h10"/>',
  upload:'<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
  book:'<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  flag:'<path d="M5 21V4h11l-2 4 2 4H5"/>',
  tasks:'<path d="M4 6l1.5 1.5L8 5M4 12l1.5 1.5L8 11M4 18l1.5 1.5L8 17"/><path d="M11 6h9M11 12h9M11 18h9"/>',
  image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="M21 16l-5-5-9 9"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
  archive:'<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
  hourglass:'<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/>',
  grad:'<path d="M2 9l10-5 10 5-10 5L2 9z"/><path d="M6 11v5c3 2 9 2 12 0v-5M22 9v6"/>',
  bulb:'<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V17h5v-1.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  play:'<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5 3.5-5 3.5z"/>',
  external:'<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
function ic(name, size = 18, extra = '') {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICONS[name] || ''}</svg>`;
}
function starIcon(on, size = 14) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="${on ? '' : 'off'}" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true">${ICONS.star}</svg>`;
}
// Positions in the club constitution (Art. 5.1). The offline pages take whatever positions the committee sheet lists.
const CONSTITUTION_POSITIONS = ['President', 'Vice President', 'Secretary', 'Treasurer', 'Publicity Exco', 'Multimedia Exco', 'Event Coordinator Exco'];
const EXTRA_ROLE_ICONS = { 'Multimedia Exco': 'camera', 'Event Coordinator Exco': 'clipboard', 'Public Relation Exco': 'chat', 'Public Relations Exco': 'chat', 'Advisor': 'shield' };
const roleIcon = (role, size) => ic((ROLES[role] || {}).icon || EXTRA_ROLE_ICONS[role] || 'user', size);

/* ---------------- utilities ---------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now = () => Date.now();
const pad2 = (n) => String(n).padStart(2, '0');
const toDateStr = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const todayStr = () => toDateStr(new Date());
const parseDate = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return toDateStr(d); };
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MON3 = MONTHS.map(m => m.slice(0, 3));
const DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const DOW_LONG = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function fmtDate(s, opts = {}) {
  if (!s) return '';
  const d = parseDate(s);
  const base = `${d.getDate()} ${MON3[d.getMonth()]}`;
  const year = (opts.year || d.getFullYear() !== new Date().getFullYear()) ? ` ${d.getFullYear()}` : '';
  return opts.long ? `${DOW_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}${year}` : `${DOW[d.getDay()]}, ${base}${year}`;
}
function fmtTime(t) {
  if (typeof t !== 'string' || !/^\d{1,2}:\d{2}/.test(t)) return '';
  const [h, m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'pm' : 'am';
  const hh = ((h + 11) % 12) + 1;
  return `${hh}:${pad2(m)} ${ap}`;
}
function fmtStamp(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getDate()} ${MON3[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}, ${fmtTime(pad2(d.getHours()) + ':' + pad2(d.getMinutes()))}`;
}
function relDay(s) {
  const diff = Math.round((parseDate(s) - parseDate(todayStr())) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return `In ${diff} days`;
  if (diff < 0 && diff > -7) return `${-diff} days ago`;
  return '';
}
// Malaysian names don't reliably put the given name first, so address people by their full name.
const callName = (n) => String(n || '').trim();
function initials(n) {
  const parts = String(n || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}
function hueOf(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
const avatar = (name, size = 34) => `<span class="avatar" style="width:${size}px;height:${size}px;background:hsl(${hueOf(name)} 45% 42%);font-size:${Math.round(size * .38)}px">${esc(initials(name))}</span>`;
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'term';
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clone = (o) => JSON.parse(JSON.stringify(o));
const statusChip = (s) => `<span class="chip chip-${esc(s)}">${esc(s ? s[0].toUpperCase() + s.slice(1) : '')}</span>`;
const byDateTime = (a, b) => (a.date + (a.startTime || a.time || '')).localeCompare(b.date + (b.startTime || b.time || ''));
function starsRO(n) { let o = '<span class="stars-ro" aria-label="' + n + ' out of 5">'; for (let i = 1; i <= 5; i++) o += starIcon(i <= n); return o + '</span>'; }
function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Failed to load ' + src)); document.head.appendChild(s); });
}
function friendlyError(e) {
  const code = (e && (e.code || e.message)) || '';
  const map = {
    'auth/invalid-credential':'That email and password don’t match an account.',
    'auth/invalid-login-credentials':'That email and password don’t match an account.',
    'auth/wrong-password':'That email and password don’t match an account.',
    'auth/user-not-found':'That email and password don’t match an account.',
    'auth/email-already-in-use':'An account with this email already exists. Sign in instead.',
    'auth/weak-password':'Use a password with at least 6 characters.',
    'auth/invalid-email':'That doesn’t look like a valid email address.',
    'auth/too-many-requests':'Too many attempts. Wait a few minutes and try again.',
    'auth/network-request-failed':'Can’t reach the server. Check your connection.',
    'auth/requires-recent-login':'Please sign out and sign back in, then try again.',
    'auth/operation-not-allowed':'Email/password sign-in isn’t switched on for this Firebase project yet (Authentication → Sign-in method).',
    'auth/unauthorized-domain':'This website’s domain isn’t on the Firebase authorised domains list yet (Authentication → Settings).',
    'permission-denied':'You don’t have permission to do that. If this keeps happening, check the Firestore rules are published.',
    'unavailable':'Can’t reach the database right now. Check your connection.',
    'not-found':'That item no longer exists. It may have been deleted.',
    'preview':'You’re previewing another role, so nothing is saved. Exit the preview to make changes.',
    'viewonly':'You have view-only access as a former committee member, so nothing can be changed.',
  };
  for (const k in map) if (String(code).includes(k)) return map[k];
  return (e && e.message) ? e.message.replace(/^Firebase:\s*/, '') : 'Something went wrong.';
}

/* =====================================================================
   EXTENSION HOOKS — feature modules (f-… to o-…) register here instead of
   editing core files. Every hook is optional; a failing hook is logged and skipped.
   ===================================================================== */
const HOOKS = {
  views: {},          // view → { title, render(), admin?: true, parent?: 'meetings' }
  nav: [],            // { v, icon, who: 'admin'|'member'|'both', after?: view, badge?: () => n, show?: () => bool }
  watch: [],          // ({ w, wd, me }) → add Firestore listeners (w(key, col, where, opt), wd(key, col, id, opt)); me.type: admin|member|crew
  data: {},           // key → initial S.data value (or a function returning one)
  softChecks: [],     // (kind, info) → [{ level: 'warn'|'stop', title, body }] · kind: 'activity'|'meeting'|'task'
  dateHint: null,     // (dateStr) → short text shown under date fields marked data-weekhint (e.g. "Week 11 · end of semester")
  weekChip: null,     // (dateStr) → small html chip for lists (calendar rows, page headers)
  venueInput: null,   // ({ id, name, value, placeholder, maxlength }) → html replacing the plain venue <input>
  actTabs: [],        // (activity) → [[key, label, icon]] extra tabs for committee (not crew)
  actTabRender: {},   // key → (activity) → html
  actCards: [],       // (activity, tab) → html appended to that tab
  ganttMarks: [],     // (activity) → [{ date, label }] milestone diamonds on the Gantt chart
  meetingCards: [],   // (meeting) → html on the meeting page
  meetingFormExtras: [], // (meeting, activity) → html inside the meeting form (above the error line)
  dashCards: [],      // () → html on a member's dashboard (right column)
  overviewCards: [],  // () → html on the Advisor overview (right column)
  settingsCards: [],  // () → html in Club settings
  accountCards: [],   // () → html cards below the Account page
  securityItems: [],  // () → html items inside the Account page's Security card (e.g. change password)
  banners: [],        // () → html at the top of every page (not for event crew)
  todos: [],          // () → [{ title, sub, act, data, label, hot }] added to "Waiting for you"
  afterRender: [],    // () → called after every app render (e.g. a once-a-week pop-up)
  modalOpen: [],      // (modalRoot) → called after every pop-up window opens (e.g. the document reader's bar in forms)
  seed: [],           // (ctx) → demo data: ctx.put(col, id, data), ctx.t (now ms), ctx.D (day ms), ctx.T (today 'YYYY-MM-DD'), ctx.get(col, id), ctx.all(col)
};
const hookCall = (fn, ...a) => { try { return fn(...a); } catch (e) { console.error('hook', e); return undefined; } };
const hookHtml = (list, ...a) => list.map(f => hookCall(f, ...a) || '').join('');
const hookFlat = (list, ...a) => list.flatMap(f => { const r = hookCall(f, ...a); return Array.isArray(r) ? r : []; });
const weekChip = (d) => (d && HOOKS.weekChip ? hookCall(HOOKS.weekChip, d) || '' : '');
function venueInput(o) {
  if (HOOKS.venueInput) { const h = hookCall(HOOKS.venueInput, o); if (h) return h; }
  return `<input class="input" id="${o.id}" name="${o.name}" maxlength="${o.maxlength || 120}" value="${esc(o.value || '')}" placeholder="${esc(o.placeholder || '')}">`;
}
