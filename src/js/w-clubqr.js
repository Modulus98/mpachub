/* =====================================================================
   CLUB QR (module "clq", since 3.1) — QR codes for the list of club members (v-clubmembers.js).
   1. CHECK-IN AT THE DOOR. A host opens check-in for an AGM / EGM or an activity; the Hub shows one QR on the screen.
      A member scans it with their own phone, types their student ID and name (no sign-in), and is marked present.
      The code inside the QR changes every minute, so a link passed on to someone outside soon stops working.
        checkins/{cid}             cid = 'm_' + meetingId | 'a_' + activityId
          { kind, refId, title, date, open, rotate, code, prev, rotatedAt, openedAt, closedAt, created…, stamps }
        checkins/{cid}/entries/{id}
          self: id = the student ID in capitals, letters and digits only  { key, sid, name, code, at, via: 'self' }
          desk: id = 'm_' + clubMembers id                                { memberId, name, sid, at, via: 'desk' | 'scan', by, byName }
   2. SIGN-UP. One QR for the recruitment booth opens a short form (no sign-in). What is sent waits in `signups`
      until the Secretary or an Advisor adds the person to the list.
        settings/join = { open, code, stamps }      signups/{studentIdKey} = { key, name, studentId, email, prog, interest, agree, code, at }
   3. A MEMBER'S OWN QR ('MPAC1:' + their id on the list: nothing personal in it). Shown or printed as a card from
      Club members; at the registration desk a committee member scans it with the Hub's camera.
   The two public pages (?checkin=…, ?join=…) only ever write one document and read nothing.
   Rules: src/rules/66-clubqr.rules. Hosts: the Advisors, President, Vice President and Secretary.
   ===================================================================== */
const CLQ_STEP = 60000;                  // the code on the screen changes every minute
const CLQ_QR_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';   // the library the posters use
const CLQ_SCAN_SRC = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';                 // reads a QR from the camera where the browser can't
const CLQ_MEMBER_TAG = 'MPAC1:';
const CLQ_HOST_ROLES = ['President', 'Vice President', 'Secretary'];
const CLQ_CARDS_PER_SHEET = 8;
Object.assign(ICONS, {
  'clq-qr': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v0M17 20h4M20 17v0"/>',
  'clq-cam': '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
  'clq-dl': '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>',
});

/* ---------------- shared ---------------- */
const clqRand = (n) => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', b = new Uint32Array(n); crypto.getRandomValues(b); return [...b].map(x => a[x % a.length]).join(''); };
const clqClock = (ms) => { const d = new Date(num(ms)); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const clqYmd = (ms) => { const d = new Date(num(ms)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const clqHere = () => location.href.split(/[?#]/)[0];
const clqLink = (query) => `${clqHere()}?${Backend.mode === 'demo' ? 'demo&' : ''}${query}`;
const clqLib = () => (typeof pstQrLib === 'function' ? pstQrLib() : (typeof window.QRCode === 'function' ? Promise.resolve() : loadScript(CLQ_QR_SRC)));
// A PNG data URL of the QR for this text, or '' when the library hasn't loaded.
function clqQrUrl(text, size = 320) {
  if (typeof window.QRCode !== 'function') return '';
  const box = document.createElement('div');
  for (const level of [window.QRCode.CorrectLevel.M, window.QRCode.CorrectLevel.L]) {
    try { box.innerHTML = ''; new window.QRCode(box, { text, width: size, height: size, correctLevel: level }); const c = box.querySelector('canvas'); if (c) return c.toDataURL('image/png'); } catch (_) { /* too long for this level: try the next */ }
  }
  return '';
}
const clqQrImg = (url, alt, px) => (url ? `<img class="clq-qr" src="${url}" alt="${esc(alt)}" width="${px}" height="${px}">` : `<div class="notice" style="text-align:left">${ic('alert', 17)}<div>The QR picture couldn’t be made (no internet for the QR library). Use the link instead, or try again.</div></div>`);
function clqDownload(url, name) { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
const clqCanHost = () => clmCanSee() && (isAdmin() || CLQ_HOST_ROLES.includes(myRole()));
const clqCid = (kind, refId) => (kind === 'meeting' ? 'm_' : 'a_') + refId;
const clqSess = (cid) => arr(S.data.checkins).find(s => s.id === cid) || null;
// The meeting or activity a check-in belongs to.
function clqRef(cid) {
  const kind = str(cid).startsWith('m_') ? 'meeting' : 'activity', refId = str(cid).slice(2);
  const x = kind === 'meeting' ? meetingById(refId) : actById(refId);
  if (!x) return null;
  return { kind, refId, x, title: str(x.title), date: clmYmd(x.date) ? x.date : todayStr(), gm: kind === 'meeting' && typeof agmIs === 'function' && agmIs(x) };
}

/* ---------------- data ---------------- */
HOOKS.data.checkins = () => [];
HOOKS.data.signups = () => [];
HOOKS.data.join = null;
HOOKS.watch.push(({ w, wd, me }) => {
  clqScanStop(); S.clq = null;
  if (me.type !== 'admin' && me.type !== 'member') return;   // never event crew or a view-only former member
  w('checkins', 'checkins', null, { quiet: true });
  wd('join', 'settings', 'join', { quiet: true });
  if (me.type === 'admin' || me.role === 'Secretary') w('signups', 'signups', null, { quiet: true });
});
// The entries of one check-in are listened to only while its page is open.
function clqWatch(cid) {
  if (S.clq && S.clq.cid === cid) return S.clq;
  if (S.clq && S.clq.unsub) { try { S.clq.unsub(); } catch (_) {} }
  const C = S.clq = { cid, entries: [], loaded: false, err: '', q: '', all: false, unsub: null };
  C.unsub = Backend.watchCol(`checkins/${cid}/entries`, (list) => { if (S.clq !== C) return; C.entries = list; C.loaded = true; C.err = ''; scheduleRender(); }, null,
    (e) => { if (S.clq !== C) return; C.entries = []; C.loaded = true; C.err = friendlyError(e); scheduleRender(); });
  watchers.push(() => { try { C.unsub(); } catch (_) {} });
  return C;
}
// Who is here: each member once (the earliest entry), and the entries that match nobody active on the list.
function clqPeople(cid, entries) {
  const list = clmList(), ref = clqRef(cid), date = ref ? ref.date : '';
  const byId = new Map(), others = [];
  arr(entries).slice().sort((a, b) => num(a.at) - num(b.at)).forEach(e => {
    const m = e.via === 'self' ? list.find(x => clmIdKey(x.studentId) && clmIdKey(x.studentId) === str(e.key)) : list.find(x => x.id === e.memberId);
    if (m && clmActiveOn(m, date)) { if (!byId.has(m.id)) byId.set(m.id, { m, e }); }
    else others.push({ e, m: m || null });
  });
  const active = clmActive(date);
  return { here: [...byId.values()], others, active, missing: active.filter(m => !byId.has(m.id)) };
}
const clqVia = (e) => (e.via === 'self' ? 'Checked in on their phone' : e.via === 'scan' ? `QR scanned by ${str(e.byName) || 'the desk'}` : `Ticked by ${str(e.byName) || 'the desk'}`);

/* =====================================================================
   1. CHECK-IN — the host's page (view "checkin")
   ===================================================================== */
function clqRenderCheckin() {
  if (!clmCanSee()) return '';
  const C = S.clq, ref = C ? clqRef(C.cid) : null;
  const back = `<button class="btn btn-ghost" data-act="clq-back">${ic('chevL', 16)} Back</button>`;
  if (!C || !ref) return pageHead('Check-in', '', '') + `<div class="card">${emptyState('clq-qr', 'Nothing to check in to', 'Open check-in from an AGM, an EGM or an activity.')}</div>`;
  const s = clqSess(C.cid), host = clqCanHost(), gm = ref.gm;
  const head = pageHead('Check-in', `${esc(ref.title)} · ${esc(fmtDate(ref.date, { year: true }))}`, back);
  if (!S.loaded.checkins || !S.loaded.clubMembers) return head + `<div class="card"><div class="empty"><div class="spinner" style="margin:0 auto"></div></div></div>`;
  if (!s) return head + `<div class="card" data-clq-none>${emptyState('clq-qr', 'Check-in hasn’t been opened',
    host ? `Members scan a QR on the screen and type their student ID, or the desk scans their own QR.<div style="margin-top:14px"><button class="btn btn-primary" data-act="clq-start">${ic('clq-qr', 16)} Open check-in</button></div>` : 'The President, Vice President, Secretary or an Advisor opens it.')}</div>`;
  const P = clqPeople(C.cid, C.entries), n = P.here.length, total = P.active.length, need = clmHalf(total);
  const q = nameKey(C.q);
  const missing = q ? P.missing.filter(m => `${m.name} ${str(m.studentId)}`.toLowerCase().includes(q)) : P.missing;
  const shownMissing = C.all || q ? missing : missing.slice(0, 8);
  const status = `<div class="card" data-clq-status style="margin-bottom:16px"><div class="card-body clq-status">
      <div><span class="chip ${s.open ? 'chip-approved' : 'chip-draft'} plain" style="margin-left:0">${s.open ? 'Open' : 'Closed'}</span>
        <span class="small muted" style="margin-left:8px">${s.open ? `Opened ${clqClock(s.openedAt)} by ${esc(str(s.createdByName))}` : `Closed${s.closedAt ? ' ' + clqClock(s.closedAt) : ''}`}</span></div>
      <div class="row row-wrap">
        ${s.open && host ? `<button class="btn btn-primary" data-act="clq-show">${ic('clq-qr', 16)} Show the QR</button>` : ''}
        ${s.open ? `<button class="btn btn-ghost" data-act="clq-scan">${ic('clq-cam', 16)} Scan a member’s QR</button>` : ''}
        ${host ? (s.open ? `<button class="btn btn-ghost" data-act="clq-close">Close check-in</button>` : `<button class="btn btn-primary" data-act="clq-reopen">Open again</button>`) : ''}
      </div>
      ${host && s.open ? `<label class="check clq-fixed"><input type="checkbox" data-change="clq-fixed" ${s.rotate ? '' : 'checked'}> <span>Keep one code, for a QR printed on paper <span class="muted">(otherwise it changes every minute)</span></span></label>` : ''}
    </div></div>`;
  const stats = `<div class="agm-stats clm-stats" data-clq-stats>
      <div><b>${n}</b><span>members checked in</span></div>
      <div><b>${total}</b><span>active members on the day</span></div>
      ${gm ? `<div><b>${total ? need : '—'}</b><span>needed for a quorum</span></div><div><b class="${total && n >= need ? 'good' : ''}">${total ? (n >= need ? 'Met' : `${need - n} more`) : '—'}</b><span>quorum</span></div>` : `<div><b>${P.others.length}</b><span>not on the list</span></div><div><b>${total ? Math.round(n / total * 100) + '%' : '—'}</b><span>of the members</span></div>`}
    </div>`;
  const hereRow = ({ m, e }) => `<div class="li clm-row" data-clq-here="${esc(m.id)}">${avatar(m.name, 34)}
      <div class="li-main"><div class="li-title">${esc(m.name)}</div><div class="li-sub">${esc([clqClock(e.at), clqVia(e), str(m.studentId)].filter(Boolean).join(' · '))}</div></div>
      <div class="li-side"><button class="btn btn-subtle btn-sm" data-act="clq-untick" data-eid="${esc(e.id)}" aria-label="${esc('Remove ' + m.name)}">Remove</button></div></div>`;
  const otherRow = ({ e, m }) => `<div class="li clm-row" data-clq-other="${esc(e.id)}">${avatar(str(e.name), 34)}
      <div class="li-main"><div class="li-title">${esc(str(e.name))} <span class="chip ${m ? 'chip-draft' : 'chip-pending'} plain">${m ? 'Not an active member that day' : 'Not on the list'}</span></div>
        <div class="li-sub">${esc([clqClock(e.at), str(e.sid) || str(e.key)].filter(Boolean).join(' · '))}</div></div>
      <div class="li-side">${!m && clmCanEdit() ? `<button class="btn btn-ghost btn-sm" data-act="clq-add-other" data-eid="${esc(e.id)}">${ic('userPlus', 14)} Add to the list</button>` : ''}<button class="btn btn-subtle btn-sm" data-act="clq-untick" data-eid="${esc(e.id)}">Remove</button></div></div>`;
  const missRow = (m) => `<div class="li clm-row" data-clq-miss="${esc(m.id)}">${avatar(m.name, 34)}
      <div class="li-main"><div class="li-title">${esc(m.name)}</div>${str(m.studentId) ? `<div class="li-sub">${esc(str(m.studentId))}</div>` : ''}</div>
      <div class="li-side">${s.open ? `<button class="btn btn-ghost btn-sm" data-act="clq-tick" data-id="${esc(m.id)}" aria-label="${esc('Check in ' + m.name)}">${ic('check', 14)} Here</button>` : ''}</div></div>`;
  const hereCard = `<div class="card"><div class="card-head"><div><h3>Checked in</h3><div class="sub">${n ? 'Latest first' : 'Nobody yet'}</div></div>
      ${n || P.others.length ? `<button class="btn btn-subtle btn-sm" data-act="clq-csv">${ic('file', 14)} Spreadsheet</button>` : ''}</div>
      <div class="list" data-clq-herelist>${n ? P.here.slice().reverse().map(hereRow).join('') : emptyState('clq-qr', 'Nobody has checked in yet', s.open ? 'Show the QR, scan a member’s QR, or press Here next to a name.' : '')}</div></div>`;
  const otherCard = P.others.length ? `<div class="card"><div class="card-head"><div><h3>Not counted</h3><div class="sub">Checked in, but not an active member on the list. They don’t count for the quorum.</div></div></div><div class="list">${P.others.map(otherRow).join('')}</div></div>` : '';
  const missCard = `<div class="card"><div class="card-head"><div><h3>Not here yet</h3><div class="sub">${P.missing.length} of ${total} active members</div></div></div>
      ${P.missing.length > 8 || C.q ? `<div class="card-body" style="padding-bottom:0"><input class="input" type="search" id="clq-q" maxlength="60" autocomplete="off" value="${esc(C.q)}" placeholder="Search a name or student ID" aria-label="Search members not here yet"></div>` : ''}
      <div class="list">${shownMissing.length ? shownMissing.map(missRow).join('') : emptyState('check', q ? 'Nobody matches' : 'Everyone is here', '')}</div>
      ${missing.length > shownMissing.length ? `<div class="li"><button class="btn btn-subtle btn-sm" data-act="clq-all">Show all ${missing.length}</button></div>` : ''}</div>`;
  const useCard = gm ? `<div class="card"><div class="card-head"><div><h3>For the record</h3></div></div><div class="card-body small" style="color:var(--ink-2);line-height:1.6">
      <p style="margin:0 0 10px">When check-in is done, open the AGM record and press <b>Use the check-in list</b> under <i>Members who attended</i>: it fills in the number and the names.</p>
      <button class="btn btn-ghost btn-sm" data-act="clq-back">${ic('calendar', 14)} Open the meeting</button></div></div>` : '';
  const err = C.err ? `<div class="notice" role="alert" style="margin-bottom:16px">${ic('alert', 17)}<div><b>The check-in list couldn’t load.</b> ${esc(C.err)} If the Hub was updated recently, an Advisor needs to publish the new <span class="mono">firestore.rules</span>.</div></div>` : '';
  return head + err + status + stats + `<div class="grid g-main" style="align-items:start"><div class="stack">${hereCard}${otherCard}</div><div class="stack">${missCard}${useCard}</div></div>`;
}
HOOKS.views.checkin = { title: 'Check-in', render: clqRenderCheckin, crew: false, parent: 'meetings' };
document.addEventListener('input', (e) => {
  if (!e.target || e.target.id !== 'clq-q' || S.view !== 'checkin' || !S.clq) return;
  S.clq.q = e.target.value; scheduleRender();
});
// Buttons that lead here: the AGM / EGM page of the meeting (inside v-clubmembers.js's card) and an activity's Itinerary tab.
function clqMeetingBtn(m) {
  if (!clmCanSee() || !m) return '';
  const s = clqSess(clqCid('meeting', m.id));
  return `<button class="btn ${s && s.open ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="clq-open" data-kind="meeting" data-ref="${esc(m.id)}">${ic('clq-qr', 14)} Check-in${s ? (s.open ? ' (open)' : ' (closed)') : ''}</button>`;
}
HOOKS.actCards.push((a, tab) => {
  if (tab !== 'itinerary' || !clmCanSee() || !a || a.legacy) return '';
  const s = clqSess(clqCid('activity', a.id));
  return `<div class="card" style="margin-top:16px" data-clq-act><div class="card-head"><div><h3>Check-in on the day</h3><div class="sub">Members scan a QR at the door, or the desk scans their own QR</div></div>
    <button class="btn ${s && s.open ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="clq-open" data-kind="activity" data-ref="${esc(a.id)}">${ic('clq-qr', 14)} Check-in${s ? (s.open ? ' (open)' : ' (closed)') : ''}</button></div></div>`;
});
async function clqDeskIn(cid, m, via) {
  const s = clqSess(cid);
  if (!s || !s.open) { toast('Check-in is closed.', true); return 'closed'; }
  await Backend.setDoc(`checkins/${cid}/entries`, 'm_' + m.id, { memberId: m.id, name: str(m.name).slice(0, 80), sid: str(m.studentId).slice(0, 30), at: now(), via, by: S.me.uid, byName: str(S.me.name).slice(0, 120) });
  return 'ok';
}
// The session's public link, as put in the QR.
const clqCheckinLink = (cid, s) => clqLink(`checkin=${encodeURIComponent(cid + '~' + s.code)}&t=${encodeURIComponent(str(s.title).slice(0, 40))}`);
const CLQ_SHOW = { timer: 0, code: '', busy: false };
function clqShowPaint(cid) {
  const box = $('#clq-show'); if (!box) return;
  const s = clqSess(cid), C = S.clq;
  if (!s || !s.open) { box.innerHTML = `<p class="clq-big">Check-in is closed.</p>`; CLQ_SHOW.code = ''; return; }
  if (CLQ_SHOW.code !== s.code) {
    CLQ_SHOW.code = s.code;
    const link = clqCheckinLink(cid, s);
    box.innerHTML = `${clqQrImg(clqQrUrl(link, 720), 'QR code to check in', 340)}
      <p class="clq-big">Scan with your phone’s camera, then type your student ID.</p>
      <p class="small muted" id="clq-show-sub"></p>
      <p class="small muted clq-link">${Backend.mode === 'demo' ? `<a href="${esc(link)}" target="_blank" rel="noopener">Open the check-in page (demo)</a>` : ''}</p>`;
  }
  const sub = $('#clq-show-sub');
  if (sub) {
    const n = C && C.cid === cid ? clqPeople(cid, C.entries).here.length : 0;
    const left = Math.max(0, Math.ceil((num(s.rotatedAt) + CLQ_STEP - now()) / 1000));
    sub.textContent = `${n} checked in · ${s.rotate ? `the code changes in ${left} s` : 'the code stays the same'}`;
  }
}
async function clqShowTick(cid) {
  const s = clqSess(cid);
  if (s && s.open && s.rotate && clqCanHost() && !CLQ_SHOW.busy && now() - num(s.rotatedAt) >= CLQ_STEP) {
    CLQ_SHOW.busy = true;
    try { await Backend.updateDoc('checkins', cid, { prev: s.code, code: clqRand(12), rotatedAt: now(), ...clmStamp() }); } catch (_) { /* keep the current code */ }
    CLQ_SHOW.busy = false;
  }
  clqShowPaint(cid);
}
async function clqShow(cid) {
  await clqLib().catch(() => {});
  CLQ_SHOW.code = ''; clearInterval(CLQ_SHOW.timer);
  const ref = clqRef(cid);
  openModal(`${modalHead(`Check-in: ${esc(ref ? ref.title : '')}`)}<div class="modal-body clq-center"><div id="clq-show"></div></div>
    <div class="modal-foot"><button class="btn btn-primary" data-act="close-modal">Done</button></div>`, { wide: true, onClose: () => { clearInterval(CLQ_SHOW.timer); CLQ_SHOW.timer = 0; } });
  clqShowTick(cid);
  CLQ_SHOW.timer = setInterval(() => clqShowTick(cid), 1000);
}

/* ---------------- the desk scanner (a member's own QR) ---------------- */
const CLQ_SCAN = { stream: null, timer: 0, last: '', lastAt: 0 };
function clqScanStop() {
  clearTimeout(CLQ_SCAN.timer); CLQ_SCAN.timer = 0;
  if (CLQ_SCAN.stream) { try { CLQ_SCAN.stream.getTracks().forEach(t => t.stop()); } catch (_) {} }
  CLQ_SCAN.stream = null;
}
function clqScanMsg(text, tone) { const el = $('#clq-scan-msg'); if (el) { el.textContent = text; el.className = 'clq-scan-msg' + (tone ? ' ' + tone : ''); } }
// What a scanned QR says: checks the member in. Returns 'ok' | 'already' | 'unknown' | 'left' | 'closed' | 'again' | 'error'.
async function clqScanned(cid, text) {
  const t = now();
  if (text === CLQ_SCAN.last && t - CLQ_SCAN.lastAt < 3500) return 'again';
  CLQ_SCAN.last = text; CLQ_SCAN.lastAt = t;
  const id = str(text).startsWith(CLQ_MEMBER_TAG) ? str(text).slice(CLQ_MEMBER_TAG.length) : '';
  const m = id ? clmById(id) : null, ref = clqRef(cid);
  if (!m) { clqScanMsg(/[?&]checkin=/.test(str(text)) ? 'That is the QR for the screen. Scan a member’s own QR here.' : 'That isn’t a member’s QR from the Hub.', 'bad'); return 'unknown'; }
  if (!clmActiveOn(m, ref ? ref.date : '')) { clqScanMsg(`${m.name} isn’t an active member on the list.`, 'bad'); return 'left'; }
  if (clqPeople(cid, S.clq && S.clq.cid === cid ? S.clq.entries : []).here.some(x => x.m.id === m.id)) { clqScanMsg(`${m.name} is already checked in.`, 'warn'); return 'already'; }
  try {
    const r = await clqDeskIn(cid, m, 'scan');
    if (r !== 'ok') { clqScanMsg('Check-in is closed.', 'bad'); return r; }
    clqScanMsg(`${m.name} is checked in.`, 'good');
    try { if (navigator.vibrate) navigator.vibrate(60); } catch (_) {}
    return 'ok';
  } catch (e) { clqScanMsg(friendlyError(e), 'bad'); return 'error'; }
}
async function clqScanOpen(cid) {
  clqScanStop(); CLQ_SCAN.last = '';
  openModal(`${modalHead('Scan a member’s QR')}<div class="modal-body">
      <div class="clq-scan"><video id="clq-video" playsinline muted></video></div>
      <p class="clq-scan-msg" id="clq-scan-msg" role="status">Starting the camera…</p>
      <p class="small muted" style="margin:6px 0 0">Hold the member’s QR in front of the camera. Each scan checks one person in; carry on with the next.</p></div>
    <div class="modal-foot"><button class="btn btn-primary" data-act="close-modal">Done</button></div>`, { onClose: clqScanStop });
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no camera'), { name: 'NotFoundError' });
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    const v = $('#clq-video');
    if (!v) { stream.getTracks().forEach(t => t.stop()); return; }
    CLQ_SCAN.stream = stream; v.srcObject = stream; await v.play();
    let detect = null;
    if ('BarcodeDetector' in window) { try { const det = new window.BarcodeDetector({ formats: ['qr_code'] }); detect = async () => { const r = await det.detect(v); return r[0] ? r[0].rawValue : ''; }; } catch (_) { detect = null; } }
    if (!detect) {
      if (typeof window.jsQR !== 'function') await loadScript(CLQ_SCAN_SRC);
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
      detect = async () => {
        const w = v.videoWidth, h = v.videoHeight; if (!w) return '';
        const k = Math.min(1, 640 / Math.max(w, h)); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        cx.drawImage(v, 0, 0, cv.width, cv.height);
        const r = window.jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
        return r ? r.data : '';
      };
    }
    clqScanMsg('Ready. Show a member’s QR.');
    const loop = async () => {
      if (!CLQ_SCAN.stream) return;
      try { const text = await detect(); if (text) await clqScanned(cid, text); } catch (_) { /* a frame that couldn't be read */ }
      if (CLQ_SCAN.stream) CLQ_SCAN.timer = setTimeout(loop, 220);
    };
    loop();
  } catch (e) {
    clqScanStop();
    clqScanMsg(e && e.name === 'NotAllowedError' ? 'The camera is blocked for this site. Allow it in the browser’s settings, or press Here next to a name instead.'
      : e && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') ? 'No camera was found on this device. Press Here next to a name instead.'
      : 'The camera couldn’t start. Press Here next to a name instead.', 'bad');
  }
}

Object.assign(CHANGES, {
  async 'clq-fixed'(el) {
    const C = S.clq, s = C ? clqSess(C.cid) : null; if (!s || !clqCanHost()) return;
    try { await Backend.updateDoc('checkins', C.cid, { rotate: !el.checked, ...clmStamp() }); toast(el.checked ? 'The code stays the same now: print the QR from Show the QR' : 'The code changes every minute again'); }
    catch (e) { toast(friendlyError(e), true); }
  },
  'clq-cards-ids': (el) => clqCardsOpen(el.checked),
});
Object.assign(ACTS, {
  'clq-open': (d) => {
    if (!clmCanSee()) return;
    closeModal(); clqWatch(clqCid(d.kind === 'activity' ? 'activity' : 'meeting', d.ref)); S.view = 'checkin'; window.scrollTo(0, 0); render();
  },
  'clq-back': () => { const ref = S.clq ? clqRef(S.clq.cid) : null; if (!ref) { S.view = 'meetings'; return render(); } if (ref.kind === 'meeting') openMeeting(ref.refId); else openActivity(ref.refId); },
  'clq-all': () => { if (S.clq) { S.clq.all = true; render(); } },
  async 'clq-start'(d, el) {
    const C = S.clq, ref = C ? clqRef(C.cid) : null;
    if (!ref) return;
    if (!clqCanHost()) return toast('The President, Vice President, Secretary or an Advisor opens check-in.', true);
    if (!clmList().length) return toast('The list of club members is empty. Add the members first (Club members).', true);
    const t = now();
    await withBusy(el, async () => {
      try {
        await Backend.setDoc('checkins', C.cid, { kind: ref.kind, refId: ref.refId, title: ref.title.slice(0, 120) || 'Check-in', date: ref.date, open: true, rotate: true, code: clqRand(12), prev: '', rotatedAt: t, openedAt: t,
          createdAt: t, createdBy: S.me.uid, createdByName: S.me.name, updatedAt: t, lastEditedBy: S.me.uid, lastEditedByName: S.me.name });
        toast('Check-in is open');
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'clq-close'(d, el) {
    const C = S.clq; if (!C || !clqSess(C.cid) || !clqCanHost()) return;
    await withBusy(el, async () => { try { await Backend.updateDoc('checkins', C.cid, { open: false, closedAt: now(), ...clmStamp() }); toast('Check-in is closed'); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'clq-reopen'(d, el) {
    const C = S.clq; if (!C || !clqSess(C.cid) || !clqCanHost()) return;
    await withBusy(el, async () => { try { await Backend.updateDoc('checkins', C.cid, { open: true, code: clqRand(12), prev: '', rotatedAt: now(), ...clmStamp() }); toast('Check-in is open again'); } catch (e) { toast(friendlyError(e), true); } });
  },
  'clq-show': () => { const C = S.clq; if (C && clqSess(C.cid) && clqCanHost()) clqShow(C.cid); },
  'clq-scan': () => { const C = S.clq; if (C && clmCanSee()) clqScanOpen(C.cid); },
  async 'clq-tick'(d, el) {
    const C = S.clq, m = clmById(d.id); if (!C || !m || !clmCanSee()) return;
    await withBusy(el, async () => { try { if (await clqDeskIn(C.cid, m, 'desk') === 'ok') toast(`${m.name} is checked in`); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'clq-untick'(d, el) {
    const C = S.clq; if (!C || !clmCanSee()) return;
    const e = C.entries.find(x => x.id === d.eid); if (!e) return;
    await withBusy(el, async () => { try { await Backend.deleteDoc(`checkins/${C.cid}/entries`, e.id); toast(`${str(e.name)} removed from check-in`); } catch (err) { toast(friendlyError(err), true); } });
  },
  async 'clq-add-other'(d, el) {
    const C = S.clq; if (!C || !clmCanEdit()) return;
    const e = C.entries.find(x => x.id === d.eid); if (!e) return;
    const sid = str(e.sid) || str(e.key);
    const dup = clmFindDup({ studentId: sid, email: '' });
    if (dup) return toast(`${dup.name} is on the list with this student ID${dup.status === 'left' ? ' (under Left)' : ''}.`, true);
    const yes = await confirmDialog({ title: `Add ${str(e.name)} to Club members?`, confirm: 'Add to the list', body: `Student ID <b>${esc(sid)}</b>, as they typed it at check-in. They then count as present for this check-in. Check the name and ID with them first.` });
    if (!yes) return;
    const ref = clqRef(C.cid);
    try { await Backend.setDoc('clubMembers', Backend.newId('clubMembers'), clmNewDoc({ name: str(e.name).replace(/\s+/g, ' ').trim().slice(0, 80), studentId: sid.slice(0, 30), joined: ref ? ref.date : todayStr() }, 'hand')); toast(`${str(e.name)} added to the list`); }
    catch (err) { toast(friendlyError(err), true); }
  },
  'clq-csv': () => {
    const C = S.clq, ref = C ? clqRef(C.cid) : null; if (!C || !ref) return;
    const P = clqPeople(C.cid, C.entries), how = (e) => (e.via === 'self' ? 'Own phone' : e.via === 'scan' ? 'QR scanned' : 'Ticked');
    const rows = [['Name', 'Student ID', 'On the list', 'How', 'Time', 'Checked in by']];
    P.here.forEach(({ m, e }) => rows.push([m.name, str(m.studentId), 'Yes', how(e), clqClock(e.at), str(e.byName)]));
    P.others.forEach(({ e, m }) => rows.push([str(e.name), str(e.sid) || str(e.key), m ? 'Not active that day' : 'No', how(e), clqClock(e.at), str(e.byName)]));
    recDownloadText(`MPAC check-in ${ref.date} ${ref.title.replace(/[^\w -]+/g, '').slice(0, 40)}.csv`, recCsv(rows));
  },
  // AGM record form (l-agm.js): "Use the check-in list" under Members who attended.
  async 'clq-use-agm'(d, el) {
    const cid = clqCid('meeting', d.id), num_ = $('#agm_attended'), names_ = $('#agm_attendeesText');
    if (!num_ || !names_) return;
    await withBusy(el, async () => {
      try {
        const entries = S.clq && S.clq.cid === cid && S.clq.loaded ? S.clq.entries : await Backend.query(`checkins/${cid}/entries`);
        const here = clqPeople(cid, entries).here.map(x => x.m.name).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
        if (!here.length) return toast('Nobody on the list has checked in yet.', true);
        const seen = new Set(here.map(nameKey));
        const extra = names_.value.split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && !seen.has(nameKey(x)) && seen.add(nameKey(x)));
        const all = [...here, ...extra];
        names_.value = all.join('\n'); names_.dispatchEvent(new Event('input', { bubbles: true }));
        num_.value = String(all.length); num_.dispatchEvent(new Event('input', { bubbles: true }));
        toast(`${here.length} from check-in${extra.length ? `, with ${extra.length} already typed` : ''}`);
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
});
// Shown under "Members who attended" in the AGM record form when check-in was used for the meeting.
function clqAgmHint(m) {
  if (!clmCanSee() || !m || !clqSess(clqCid('meeting', m.id))) return '';
  return `<span class="clm-hint" data-clq-hint>Check-in was used for this meeting. <button type="button" class="link-btn" data-act="clq-use-agm" data-id="${esc(m.id)}">Use the check-in list</button></span>`;
}

/* =====================================================================
   3. A MEMBER'S OWN QR — one picture, or cards to print
   ===================================================================== */
const clqRowBtn = (m) => (m.status === 'left' ? '' : `<button class="btn btn-subtle btn-sm" data-act="clq-member-qr" data-id="${esc(m.id)}" aria-label="${esc('QR of ' + m.name)}">${ic('clq-qr', 14)} QR</button>`);
const clqQuorumBtns = () => `<button class="btn btn-ghost btn-sm" data-act="clq-cards" ${clmCount() ? '' : 'disabled'}>${ic('clq-qr', 14)} Member QR cards</button>`;
const CLQ_CARDS_CSS = `.qc-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
.qc { border: 0.6pt solid #000; border-radius: 3mm; height: 54mm; padding: 4mm; display: flex; gap: 4mm; align-items: center; break-inside: avoid; overflow: hidden; }
.qc img { width: 34mm; height: 34mm; flex: none; } .qc .club { font-size: 7.5pt; letter-spacing: .02em; text-transform: uppercase; color: #444; }
.qc .nm { font-size: 12pt; font-weight: 700; line-height: 1.2; margin: 1.5mm 0 1mm; overflow-wrap: anywhere; } .qc .id { font-size: 9pt; } .qc .how { font-size: 7pt; color: #555; margin-top: 2mm; }`;
function clqCardsHTML(members, withIds) {
  const cards = members.map(m => `<div class="qc"><img src="${clqQrUrl(CLQ_MEMBER_TAG + m.id, 300)}" alt=""><div><div class="club">${P(CLUB_NAME)} member</div><div class="nm">${P(m.name)}</div>${withIds && str(m.studentId) ? `<div class="id">${P(m.studentId)}</div>` : ''}<div class="how">Show this at the registration desk.</div></div></div>`);
  const sheets = [];
  for (let i = 0; i < cards.length; i += CLQ_CARDS_PER_SHEET) sheets.push(`<div class="qc-grid">${cards.slice(i, i + CLQ_CARDS_PER_SHEET).join('')}</div>`);
  return printShell('Member QR cards', sheets, { css: CLQ_CARDS_CSS });
}
async function clqCardsOpen(withIds) {
  if (!clmCanSee()) return;
  const V = clmView(), list = clmFiltered().filter(m => m.status !== 'left');
  if (!list.length) return toast('There are no active members in this list.', true);
  await clqLib().catch(() => {});
  if (typeof window.QRCode !== 'function') return toast('The QR pictures couldn’t be made: there is no internet for the QR library. Try again.', true);
  const narrowed = !!(V.q.trim() || V.prog || V.fee);
  openPrintPreview(clqCardsHTML(list, !!withIds), { title: 'Member QR cards',
    top: `<div class="row row-wrap" style="margin-bottom:10px;gap:14px"><label class="check"><input type="checkbox" data-change="clq-cards-ids" ${withIds ? 'checked' : ''}> <span>Show student IDs</span></label><span class="small muted">${clmPlural(list.length, 'card')}${narrowed ? ' (the members shown by your search and filters)' : ''}, ${CLQ_CARDS_PER_SHEET} to a page. Cut along the lines.</span></div>` });
}
Object.assign(ACTS, {
  async 'clq-member-qr'(d) {
    const m = clmById(d.id); if (!m || !clmCanSee()) return;
    await clqLib().catch(() => {});
    const url = clqQrUrl(CLQ_MEMBER_TAG + m.id, 480);
    S.clqDl = url ? { url, name: `MPAC QR - ${m.name.replace(/[^\w -]+/g, '').trim() || 'member'}.png` } : null;
    openModal(`${modalHead(`QR of ${esc(m.name)}`)}<div class="modal-body clq-center">${clqQrImg(url, 'QR code of ' + m.name, 240)}
        <div class="clq-qr-name">${esc(m.name)}</div>${str(m.studentId) ? `<div class="small muted">${esc(str(m.studentId))}</div>` : ''}
        <p class="small muted" style="margin:12px 0 0">Send this picture to ${esc(m.name)}. At the registration desk they show it, and a committee member scans it in Check-in. It holds no personal details, only their place on the list.</p></div>
      <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Close</button>${url ? `<button class="btn btn-primary" data-act="clq-dl">${ic('clq-dl', 15)} Download the picture</button>` : ''}</div>`, { onClose: () => { S.clqDl = null; } });
  },
  'clq-dl': () => { if (S.clqDl) clqDownload(S.clqDl.url, S.clqDl.name); },
  'clq-cards': () => clqCardsOpen(false),
});

/* =====================================================================
   2. SIGN-UP — the QR for the booth, and the people waiting to be added
   ===================================================================== */
const clqJoin = () => (S.data.join && typeof S.data.join === 'object' ? S.data.join : null);
const clqSignups = () => arr(S.data.signups).filter(x => x && str(x.name).trim()).sort((a, b) => num(a.at) - num(b.at));
const clqJoinLink = (j) => clqLink(`join=${encodeURIComponent(j.code)}`);
// Someone on the list already with this sign-up's student ID or email.
const clqSignupDup = (x) => clmFindDup({ studentId: str(x.studentId), email: str(x.email) });
function clqSideCards() {
  if (!clmCanEdit()) return '';
  const j = clqJoin(), open = !!(j && j.open), n = clqSignups().length;
  return `<div class="card" data-clq-join><div class="card-head"><div><h3>Sign-up by QR</h3><div class="sub">For a recruitment booth or a poster</div></div><span class="chip ${open ? 'chip-approved' : 'chip-draft'} plain">${open ? 'Open' : 'Closed'}</span></div>
    <div class="card-body"><p class="small" style="margin:0 0 12px;color:var(--ink-2)">A new member scans the QR and fills in their name, student ID and email, without signing in. They wait here until you add them to the list.${n ? ` <b>${n} waiting.</b>` : ''}</p>
      <div class="row row-wrap">${open ? `<button class="btn btn-primary btn-sm" data-act="clq-join-show">${ic('clq-qr', 14)} Show the QR</button><button class="btn btn-ghost btn-sm" data-act="clq-join-toggle" data-on="0">Close sign-up</button>` : `<button class="btn btn-primary btn-sm" data-act="clq-join-toggle" data-on="1">Open sign-up</button>`}</div></div></div>`;
}
function clqSignupList() {
  if (!clmCanEdit()) return '';
  const list = clqSignups(); if (!list.length) return '';
  const fresh = list.filter(x => !clqSignupDup(x));
  return `<div class="card" data-clq-signups><div class="card-head"><div><h3>Signed up, waiting to be added</h3><div class="sub">${clmPlural(list.length, 'person', 'people')} from the sign-up QR</div></div>
      ${fresh.length > 1 ? `<button class="btn btn-subtle btn-sm" data-act="clq-su-all">${ic('userPlus', 14)} Add all ${fresh.length}</button>` : ''}</div>
    <div class="list">${list.map(x => { const dup = clqSignupDup(x); return `<div class="li clm-row" data-clq-su="${esc(x.id)}">${avatar(str(x.name), 34)}
      <div class="li-main"><div class="li-title">${esc(str(x.name))}${dup ? ` <span class="chip chip-draft plain">${dup.status === 'left' ? 'On the list under Left' : 'Already on the list'}</span>` : ''}</div>
        <div class="li-sub">${esc([str(x.studentId), str(x.email), clmProgLabel(x.prog), str(x.interest)].filter(Boolean).join(' · '))}</div><div class="li-sub">Signed up ${esc(clmDate(clqYmd(x.at)))}, ${clqClock(x.at)}</div></div>
      <div class="li-side">${dup ? '' : `<button class="btn btn-primary btn-sm" data-act="clq-su-add" data-id="${esc(x.id)}" aria-label="${esc('Add ' + str(x.name))}">${ic('check', 14)} Add</button>`}<button class="btn btn-subtle btn-sm" data-act="clq-su-del" data-id="${esc(x.id)}" aria-label="${esc('Remove ' + str(x.name))}">Remove</button></div></div>`; }).join('')}</div></div>`;
}
const clqSignupDoc = (x) => clmNewDoc({ name: str(x.name).replace(/\s+/g, ' ').trim().slice(0, 80), studentId: str(x.studentId).replace(/\s+/g, ' ').trim().slice(0, 30),
  email: validEmail(str(x.email).toLowerCase()) ? str(x.email).toLowerCase().slice(0, 120) : '', prog: clmProgs().some(p => p.key === x.prog) ? x.prog : '', interest: str(x.interest).replace(/\s+/g, ' ').trim().slice(0, 80), joined: clqYmd(x.at) }, 'signup');
Object.assign(ACTS, {
  async 'clq-join-toggle'(d, el) {
    if (!clmCanEdit()) return toast('Only the Secretary or an Advisor opens sign-up.', true);
    const j = clqJoin(), on = d.on === '1';
    await withBusy(el, async () => {
      try { await Backend.setDoc('settings', 'join', { open: on, code: j && /^[A-Za-z0-9]{8,40}$/.test(str(j.code)) ? j.code : clqRand(16), ...clmStamp() }); toast(on ? 'Sign-up is open' : 'Sign-up is closed: the QR stops working until you open it again'); if (!on) closeModal(); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'clq-join-show'() {
    const j = clqJoin(); if (!j || !j.open || !clmCanEdit()) return;
    await clqLib().catch(() => {});
    const link = clqJoinLink(j), url = clqQrUrl(link, 720);
    S.clqDl = url ? { url, name: 'MPAC sign-up QR.png' } : null; S.clqCopy = link;
    openModal(`${modalHead('Sign-up QR')}<div class="modal-body clq-center">${clqQrImg(url, 'QR code to sign up', 300)}
        <p class="clq-big">Scan to join ${esc(CLUB_NAME)}</p>
        <p class="small muted clq-link"><a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a></p>
        <p class="small muted" style="margin:10px 0 0">The same QR works on a poster for as long as sign-up is open. <b>New code</b> makes a new QR and stops the old one.</p></div>
      <div class="modal-foot"><div class="left"><button class="btn btn-ghost" data-act="clq-join-new">New code</button></div>
        <button class="btn btn-ghost" data-act="clq-copy">Copy the link</button>${url ? `<button class="btn btn-primary" data-act="clq-dl">${ic('clq-dl', 15)} Download the picture</button>` : ''}</div>`, { wide: true, onClose: () => { S.clqDl = null; S.clqCopy = ''; } });
  },
  async 'clq-join-new'() {
    if (!clmCanEdit()) return;
    const yes = await confirmDialog({ title: 'Make a new sign-up code?', confirm: 'New code', danger: true, body: 'The QR on any poster already printed stops working. People who have signed up stay in the waiting list.' });
    if (!yes) return;
    try { await Backend.setDoc('settings', 'join', { open: true, code: clqRand(16), ...clmStamp() }); toast('New code made. Show the QR again for the new picture.'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'clq-copy'() { try { await navigator.clipboard.writeText(str(S.clqCopy)); toast('Link copied'); } catch (_) { toast('Couldn’t copy. Select the link and copy it by hand.', true); } },
  async 'clq-su-add'(d, el) {
    if (!clmCanEdit()) return;
    const x = clqSignups().find(y => y.id === d.id); if (!x) return;
    if (clqSignupDup(x)) return toast('They are already on the list. Remove this sign-up.', true);
    if (clmList().length >= CLM_MAX) return toast(`The list holds up to ${CLM_MAX} members.`, true);
    await withBusy(el, async () => {
      try { await Backend.batch([{ op: 'set', col: 'clubMembers', id: Backend.newId('clubMembers'), data: clqSignupDoc(x) }, { op: 'delete', col: 'signups', id: x.id }]); toast(`${str(x.name)} added to the list`); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'clq-su-del'(d, el) {
    if (!clmCanEdit()) return;
    const x = clqSignups().find(y => y.id === d.id); if (!x) return;
    const yes = clqSignupDup(x) || await confirmDialog({ title: `Remove ${str(x.name)}’s sign-up?`, confirm: 'Remove', danger: true, body: 'They are not added to the list. They can sign up again with the QR.' });
    if (!yes) return;
    try { await Backend.deleteDoc('signups', x.id); toast('Sign-up removed'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'clq-su-all'(d, el) {
    if (!clmCanEdit()) return;
    const seen = new Set();
    const list = clqSignups().filter(x => !clqSignupDup(x) && !(str(x.email) && seen.has(str(x.email).toLowerCase())) && (str(x.email) ? seen.add(str(x.email).toLowerCase()) : true));
    if (!list.length) return;
    if (clmList().length + list.length > CLM_MAX) return toast(`The list holds up to ${CLM_MAX} members.`, true);
    const yes = await confirmDialog({ title: `Add ${clmPlural(list.length, 'person', 'people')} to the list?`, confirm: 'Add them', body: `${esc(list.slice(0, 6).map(x => str(x.name)).join(', '))}${list.length > 6 ? ` and ${list.length - 6} more` : ''}. Their joining date is the day they signed up.` });
    if (!yes) return;
    try {
      const ops = []; list.forEach(x => ops.push({ op: 'set', col: 'clubMembers', id: Backend.newId('clubMembers'), data: clqSignupDoc(x) }, { op: 'delete', col: 'signups', id: x.id }));
      await clmBatches(ops, 200); toast(`${clmPlural(list.length, 'member')} added to the list`);
    } catch (e) { toast(friendlyError(e), true); }
  },
});
HOOKS.todos.push(() => (clmCanEdit() && clqSignups().some(x => !clqSignupDup(x))
  ? [{ icon: 'clq-qr', title: `${clmPlural(clqSignups().filter(x => !clqSignupDup(x)).length, 'sign-up')} waiting to be added`, sub: 'From the sign-up QR', act: 'data-act="nav" data-view="register"', cta: 'Club members' }] : []));

/* =====================================================================
   THE TWO PUBLIC PAGES — opened by a QR, with no sign-in. Each writes one document and reads nothing.
     ?checkin=<cid>~<code>&t=<title>      ?join=<code>
   ===================================================================== */
function clqPubRoute() {
  if (S.clqPub !== undefined) return S.clqPub;
  let r = null;
  const ci = PARAMS.get('checkin'), jn = PARAMS.get('join');
  if (ci && /^[ma]_[A-Za-z0-9_-]{1,128}~[A-Za-z0-9]{8,40}$/.test(ci)) { const k = ci.lastIndexOf('~'); r = { kind: 'checkin', cid: ci.slice(0, k), code: ci.slice(k + 1), title: str(PARAMS.get('t')).slice(0, 80), done: null }; }
  else if (jn && /^[A-Za-z0-9]{8,40}$/.test(jn)) r = { kind: 'join', code: jn, done: null };
  if (r && r.kind === 'checkin') { try { const was = JSON.parse(localStorage.getItem('mpac-ci:' + r.cid) || 'null'); if (was && was.name) r.done = { name: str(was.name), at: num(was.at) }; } catch (_) {} }
  return (S.clqPub = r);
}
// Demo mode has no rules: refuse here what the rules refuse on the live Hub.
async function clqPubWrite(col, id, data, gate) {
  if (Backend.mode === 'demo') {
    const ok = await gate();
    if (!ok || await Backend.getDoc(col, id)) throw Object.assign(new Error('denied'), { code: 'permission-denied' });
  }
  return Backend.setDoc(col, id, data);
}
function clqPubRender() {
  const R = S.clqPub; if (!R) return '';
  const shell = (inner) => `<div class="center-screen clq-pub"><div class="card center-card clq-pub-card"><div class="clq-pub-club">${esc(CLUB_FULL)}</div>${inner}</div></div>`;
  if (R.kind === 'checkin') {
    if (R.done) return shell(`<div class="big-ic clq-ok">${ic('check', 26)}</div><h2>You’re checked in</h2>
      <p class="clq-pub-lead"><b>${esc(R.done.name)}</b>${R.title ? `<br>${esc(R.title)}` : ''}<br><span class="muted">${clqClock(R.done.at)}</span></p>
      <p class="small muted">You can close this page.</p><button class="link-btn small" data-act="clq-pub-again">Check in someone else</button>`);
    return shell(`<h2>Check in</h2>${R.title ? `<p class="clq-pub-lead">${esc(R.title)}</p>` : ''}
      <form data-form="clq-pub-checkin" novalidate><div class="clq-pub-form">
        <div class="field"><label for="clq-p-sid">Student ID<span class="req">*</span></label><input class="input" id="clq-p-sid" name="sid" maxlength="30" autocomplete="off" autocapitalize="characters" inputmode="text"></div>
        <div class="field"><label for="clq-p-name">Your name<span class="req">*</span></label><input class="input" id="clq-p-name" name="name" maxlength="80" autocomplete="name"></div>
        <div class="form-error" data-err hidden></div>
        <button class="btn btn-primary clq-pub-go" type="submit">Check in</button></div></form>`);
  }
  if (R.done) return shell(`<div class="big-ic clq-ok">${ic('check', 26)}</div><h2>Thank you, ${esc(R.done.name)}</h2>
    <p class="clq-pub-lead">Your details were sent to the club. A committee member will add you to the list of members.</p><p class="small muted">You can close this page.</p>`);
  const ps = (() => { try { return clmProgs(); } catch (_) { return [{ key: 'dip', label: 'Diploma' }, { key: 'ucsi', label: 'UCSI' }]; } })();
  return shell(`<h2>Join the club</h2><p class="clq-pub-lead">Fill this in and the committee will add you to the list of members.</p>
    <form data-form="clq-pub-join" novalidate><div class="clq-pub-form">
      <div class="field"><label for="clq-j-name">Name<span class="req">*</span></label><input class="input" id="clq-j-name" name="name" maxlength="80" autocomplete="name" placeholder="As on your student card"></div>
      <div class="field"><label for="clq-j-sid">Student ID<span class="req">*</span></label><input class="input" id="clq-j-sid" name="studentId" maxlength="30" autocomplete="off" autocapitalize="characters"></div>
      <div class="field"><label for="clq-j-email">Email<span class="req">*</span></label><input class="input" id="clq-j-email" name="email" type="email" maxlength="120" autocomplete="email"></div>
      <div class="field"><label for="clq-j-prog">Programme</label><select class="input" id="clq-j-prog" name="prog"><option value="">Choose</option>${ps.map(p => `<option value="${esc(p.key)}">${esc(p.label)}</option>`).join('')}</select></div>
      <div class="field"><label for="clq-j-int">What you sing, play or do</label><input class="input" id="clq-j-int" name="interest" maxlength="80" placeholder="e.g. Vocals, guitar, dance, stage crew"></div>
      <label class="check clq-pub-agree"><input type="checkbox" name="agree" id="clq-j-agree"> <span>I agree that the club keeps these details to run its membership. The committee and the club’s Advisors can see them.</span></label>
      <div class="form-error" data-err hidden></div>
      <button class="btn btn-primary clq-pub-go" type="submit">Send</button></div></form>`);
}
Object.assign(FORMS, {
  async 'clq-pub-checkin'(form, fd, btn) {
    const R = S.clqPub; if (!R || R.kind !== 'checkin') return;
    const sid = val(fd, 'sid').replace(/\s+/g, ' ').slice(0, 30), name = val(fd, 'name').replace(/\s+/g, ' ').slice(0, 80), key = clmIdKey(sid).slice(0, 30);
    if (key.length < 3) { formErr(form, 'Type your student ID.'); const f = $('#clq-p-sid'); if (f) f.focus(); return; }
    if (name.length < 2) { formErr(form, 'Type your name.'); const f = $('#clq-p-name'); if (f) f.focus(); return; }
    const at = now();
    await withBusy(btn, async () => {
      try {
        await clqPubWrite(`checkins/${R.cid}/entries`, key, { key, sid, name, code: R.code, at, via: 'self' },
          async () => { const s = await Backend.getDoc('checkins', R.cid); return !!(s && s.open && (s.code === R.code || (s.prev && s.prev === R.code))); });
        R.done = { name, at };
        try { localStorage.setItem('mpac-ci:' + R.cid, JSON.stringify(R.done)); } catch (_) {}
        render();
      } catch (e) {
        formErr(form, e && e.code === 'permission-denied'
          ? 'That didn’t go through. The code on the screen may have changed (scan the QR again), check-in may be closed, or this student ID has already checked in.'
          : 'That didn’t go through. Check your internet and try again.');
      }
    });
  },
  async 'clq-pub-join'(form, fd, btn) {
    const R = S.clqPub; if (!R || R.kind !== 'join') return;
    const one = (k, n) => val(fd, k).replace(/\s+/g, ' ').slice(0, n);
    const name = one('name', 80), studentId = one('studentId', 30), email = one('email', 120).toLowerCase(), interest = one('interest', 80), prog = /^[a-z0-9-]{0,20}$/.test(val(fd, 'prog')) ? val(fd, 'prog') : '';
    const key = clmIdKey(studentId).slice(0, 30);
    const bad = (msg, id) => { formErr(form, msg); const f = document.getElementById(id); if (f) f.focus(); };
    if (name.length < 2) return bad('Type your name.', 'clq-j-name');
    if (key.length < 3) return bad('Type your student ID.', 'clq-j-sid');
    if (!validEmail(email)) return bad('Type an email address we can reach you at.', 'clq-j-email');
    if (!fd.get('agree')) return bad('Tick the box to agree, so the club may keep your details.', 'clq-j-agree');
    await withBusy(btn, async () => {
      try {
        await clqPubWrite('signups', key, { key, name, studentId, email, prog, interest, agree: true, code: R.code, at: now() },
          async () => { const j = await Backend.getDoc('settings', 'join'); return !!(j && j.open && j.code === R.code); });
        R.done = { name }; render();
      } catch (e) {
        formErr(form, e && e.code === 'permission-denied'
          ? 'That didn’t go through. Sign-up may be closed, or this student ID has already signed up. Ask a committee member.'
          : 'That didn’t go through. Check your internet and try again.');
      }
    });
  },
});
Object.assign(ACTS, {
  'clq-pub-again': () => { const R = S.clqPub; if (!R) return; try { localStorage.removeItem('mpac-ci:' + R.cid); } catch (_) {} R.done = null; render(); },
});

/* ---------------- demo data ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, put } = ctx;
  const sec = ctx.people.find(p => p.role === 'Secretary') || ctx.people[0];
  put('settings', 'join', { open: true, code: 'DemoJoinCode2026', updatedAt: t - 3 * D, lastEditedBy: sec.uid, lastEditedByName: sec.name });
  [['Evelyn Chua', 'VC260101', 'dip', 'Vocals', 2], ['Haziq Farhan', 'VC260102', 'ucsi', 'Drums', 1], ['Lim Jun Hao', 'VC250011', 'dip', 'Guitar', 1]].forEach(([name, sid, prog, interest, days]) =>
    put('signups', sid, { key: sid, name, studentId: sid, email: name.toLowerCase().replace(/[^a-z]+/g, '.') + '@students.example.edu', prog, interest, agree: true, code: 'DemoJoinCode2026', at: t - days * D }));
});
