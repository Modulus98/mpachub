/* =====================================================================
   PHOTOS & VIDEOS — straight to the club's Google Drive
   Scope drive.file: the Hub only sees folders it made itself or that the person picked in
   Google's folder picker. The club folder is picked once (settings/drive); each event gets its
   own sub-folder (activity.media.folderId) and every file is renamed "DATE TITLE 001.ext".
   Demo mode simulates Google. With no GOOGLE_* config the panel takes a Drive folder link.
   ===================================================================== */
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
const DRIVE_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const DRIVE_CHUNK = 8 * 1024 * 1024;             // 8 MiB, a multiple of 256 KiB
const DRIVE_MAX = 5 * 1024 * 1024 * 1024;         // 5 GB per file
const DRIVE_MAX_FILES = 500;                       // per event; the Firestore rules allow up to 500 entries
const DRIVE_IMG_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'tif', 'tiff', 'bmp', 'dng', 'raw', 'cr2', 'cr3', 'nef', 'arw'];
const DRIVE_VID_EXT = ['mp4', 'mov', 'm4v', 'avi', 'mkv', 'webm', '3gp', 'mts', 'm2ts', 'wmv'];
const DRIVE_MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-matroska': 'mkv', 'video/3gpp': '3gp' };
const DRIVE_EXT_MIME = { heic: 'image/heic', heif: 'image/heif', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', mov: 'video/quicktime', mp4: 'video/mp4', m4v: 'video/mp4', mkv: 'video/x-matroska', webm: 'video/webm', '3gp': 'video/3gpp', avi: 'video/x-msvideo' };
const DRIVE_DEMO_FOLDERS = [
  { id: 'demo-root-media', name: 'MPAC Photos & Videos' },
  { id: 'demo-root-club', name: 'VC-MPAC Club Drive' },
  { id: 'demo-root-posters', name: 'MPAC Publicity – Posters' },
];

// Upload state lives here, not in S: the app re-renders often and the uploads must survive that.
const DRIVE = {
  token: '', tokenExp: 0, tokenUid: '', granted: false, tokenClient: null, tokenWait: null,
  gis: null, picker: null, preloaded: false,
  jobs: [], seq: 0, running: false,
  folders: {},              // actId → { folderId, folderUrl, folderName } checked this session
  showAll: {}, linkOpen: {},
  input: null, inputFor: null, demoPick: null,
  demoFail: 0,              // test hook (demo only): fail this many uploads halfway, to try Retry
};

class DriveError extends Error {
  constructor(kind, message, status) { super(message); this.kind = kind; this.status = status || 0; }
}

/* ---------------- who, what, where ---------------- */
// Drive keys: Club settings (settings/google, saved by an Advisor) first, else the values in index.html.
const DRIVE_KEY_RE = { clientId: /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/, apiKey: /^AIza[0-9A-Za-z_-]{35}$/, appId: /^[0-9]{5,20}$/ };
function driveKeys() {
  const g = (S.data && S.data.google) || {};
  if (Object.keys(DRIVE_KEY_RE).every(k => DRIVE_KEY_RE[k].test(str(g[k])))) return { clientId: g.clientId, apiKey: g.apiKey, appId: g.appId, from: 'settings' };
  const f = { clientId: GOOGLE_CLIENT_ID, apiKey: GOOGLE_API_KEY, appId: GOOGLE_APP_ID };
  if (Object.values(f).every(v => !!v && !/^PASTE/i.test(String(v)))) return { ...f, from: 'file' };
  return null;
}
const driveConfigured = () => !!driveKeys();
// 'live' = real Google · 'demo' = simulated (demo backend) · 'off' = folder link only. "?nodrive" shows 'off' in demo.
function driveMode() {
  if (Backend.mode === 'demo') return PARAMS.has('nodrive') ? 'off' : 'demo';
  return driveConfigured() ? 'live' : 'off';
}
const driveOpenStage = (a) => !!a && ['planning', 'held'].includes(a.stage);
const driveCanUpload = (a) => !!S.me && !isCrew() && driveOpenStage(a) && (isAdmin() || myRole() === 'Multimedia Exco' || isActPlanner(a));
const driveCanSetRoot = () => !!S.me && (isAdmin() || ['Multimedia Exco', 'Publicity Exco'].includes(myRole()));
const driveRoot = () => (S.data.drive && S.data.drive.rootId) ? S.data.drive : null;
const driveConnected = () => !!DRIVE.token && now() < DRIVE.tokenExp;
const driveMeUid = () => (S.realMe || S.me || {}).uid || '';
const driveSleep = (ms) => new Promise(r => setTimeout(r, ms));
const driveSafeUrl = (u) => /^https:\/\/[^\s"'<>]+$/i.test(str(u)) ? str(u) : '';
const driveClean = (s) => str(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim();
const driveFolderName = (a) => `${(a && a.date) || todayStr()} ${driveClean(a && a.title).slice(0, 100)}`.trim();
function driveExt(file) {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(str(file && file.name));
  if (m) return m[1].toLowerCase();
  const t = str(file && file.type).toLowerCase();
  return DRIVE_MIME_EXT[t] || (t.startsWith('video/') ? 'mp4' : 'jpg');
}
const driveFileName = (a, n, file) => `${driveFolderName(a)} ${String(n).padStart(3, '0')}.${driveExt(file)}`;
function driveKind(file) {
  const t = str(file.type).toLowerCase(), x = driveExt(file);
  if (t.startsWith('image/') || (!t && DRIVE_IMG_EXT.includes(x))) return 'image';
  if (t.startsWith('video/') || (!t && DRIVE_VID_EXT.includes(x))) return 'video';
  if (t === 'application/octet-stream' && (DRIVE_IMG_EXT.includes(x) || DRIVE_VID_EXT.includes(x))) return DRIVE_VID_EXT.includes(x) ? 'video' : 'image';
  return '';
}
const driveMime = (file) => (str(file.type) && file.type !== 'application/octet-stream') ? file.type : (DRIVE_EXT_MIME[driveExt(file)] || '');
function driveSize(n) {
  n = num(n);
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
  do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
  return `${n >= 100 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
}
function driveIdFromUrl(u) {
  const m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(str(u)) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(str(u));
  return m ? m[1] : '';
}
// Next number for "DATE TITLE 001.ext": continues after the files already recorded (and this
// device's uploads that already have a name), so numbers don't repeat.
function driveNextNumber(actId) {
  const a = actById(actId) || {};
  const names = [...arr((a.media || {}).files).map(f => str(f && f.name)), ...DRIVE.jobs.filter(j => j.actId === actId && j.name && j.state !== 'cancelled').map(j => j.name)];
  let max = arr((a.media || {}).files).length;
  names.forEach(n => { const m = /\s(\d{3,})\.[A-Za-z0-9]{1,8}$/.exec(n); if (m) max = Math.max(max, Number(m[1])); });
  return max + 1;
}
// The newest copy of the activity, read just before a write so two uploaders don't overwrite each other's file lists.
async function driveFresh(actId) {
  try { const d = await Backend.getDoc('activities', actId); if (d) return d; } catch (_) { /* fall back to the live copy */ }
  const a = actById(actId);
  if (!a) throw new DriveError('fatal', 'This activity no longer exists.');
  return a;
}

/* ---------------- Google sign-in (token model) and the folder picker ---------------- */
function driveInitTokenClient() {
  const k = driveKeys();
  if (!k) throw new DriveError('fatal', 'Google Drive isn’t set up yet. An Advisor adds the keys in Club settings.');
  DRIVE.tokenClient = google.accounts.oauth2.initTokenClient({ client_id: k.clientId, scope: DRIVE_SCOPE, callback: driveOnToken, error_callback: driveOnTokenError });
  DRIVE.tokenClientId = k.clientId;
}
function driveLoadGis() {
  if (!DRIVE.gis) {
    DRIVE.gis = loadScript('https://accounts.google.com/gsi/client').then(() => driveInitTokenClient()).catch(() => { DRIVE.gis = null; throw new DriveError('fatal', 'Couldn’t load Google sign-in. Check your connection and try again.'); });
  }
  return DRIVE.gis;
}
function driveLoadPicker() {
  if (!DRIVE.picker) {
    DRIVE.picker = loadScript('https://apis.google.com/js/api.js')
      .then(() => new Promise((res, rej) => gapi.load('picker', { callback: res, onerror: rej, timeout: 20000, ontimeout: rej })))
      .catch(() => { DRIVE.picker = null; throw new DriveError('fatal', 'Couldn’t open Google’s folder picker. Check your connection and try again.'); });
  }
  return DRIVE.picker;
}
// Load both in the background once an uploader sees the panel, so the sign-in popup opens
// straight from the click (browsers block popups opened after a delay).
function drivePreload() {
  if (DRIVE.preloaded) return;
  DRIVE.preloaded = true;
  setTimeout(() => { driveLoadGis().catch(() => {}); driveLoadPicker().catch(() => {}); }, 0);
}
function driveSetToken(token, seconds) {
  DRIVE.token = token;
  DRIVE.tokenExp = now() + Math.max(60, num(seconds || 3600) - 120) * 1000;   // renew 2 minutes early
  DRIVE.tokenUid = driveMeUid();
  DRIVE.granted = true;
}
function driveForgetToken() { DRIVE.token = ''; DRIVE.tokenExp = 0; }
function driveOnToken(resp) {
  const w = DRIVE.tokenWait; DRIVE.tokenWait = null;
  if (!w) return;
  if (!resp || resp.error) {
    return w.reject(new DriveError('auth', resp && resp.error === 'access_denied'
      ? 'You didn’t allow MPAC Hub to use Google Drive, so nothing was connected.'
      : `Google sign-in didn’t work${resp && resp.error ? ' (' + resp.error + ')' : ''}. Try again.`));
  }
  if (!google.accounts.oauth2.hasGrantedAllScopes(resp, DRIVE_SCOPE)) {
    return w.reject(new DriveError('auth', 'Google Drive wasn’t allowed. Connect again and tick the box that lets MPAC Hub see, edit and create the Drive files it uses.'));
  }
  driveSetToken(resp.access_token, resp.expires_in);
  w.resolve(DRIVE.token);
}
function driveOnTokenError(err) {
  const w = DRIVE.tokenWait; DRIVE.tokenWait = null;
  if (!w) return;
  const type = err && err.type;
  w.reject(type === 'popup_failed_to_open' ? new DriveError('auth', 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then press the button again.')
    : type === 'popup_closed' ? new DriveError('auth', 'The Google sign-in window was closed before it finished.')
    : new DriveError('auth', 'Google sign-in didn’t work. Try again.'));
}
// Must run inside the click that asked for it: requestAccessToken opens Google's popup.
function driveRequestToken() {
  return new Promise((resolve, reject) => {
    if (DRIVE.tokenWait) DRIVE.tokenWait.reject(new DriveError('cancel', ''));
    let t = null;
    const w = { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } };
    t = setTimeout(() => { if (DRIVE.tokenWait === w) { DRIVE.tokenWait = null; reject(new DriveError('auth', 'Google sign-in didn’t finish. Try again.')); } }, 180000);
    DRIVE.tokenWait = w;
    try { DRIVE.tokenClient.requestAccessToken({ prompt: DRIVE.granted ? '' : 'select_account' }); }
    catch (_) { DRIVE.tokenWait = null; w.reject(new DriveError('auth', 'Google sign-in didn’t open. Try again.')); }
  });
}
function driveConnect() {
  if (driveMode() === 'demo') return driveSleep(250).then(() => driveSetToken('demo-token', 3600));
  const k = driveKeys();
  if (!k) return Promise.reject(new DriveError('fatal', 'Google Drive isn’t set up yet. An Advisor adds the keys in Club settings.'));
  if (DRIVE.tokenClient && DRIVE.tokenClientId !== k.clientId) {   // an Advisor changed the client ID: start over
    DRIVE.token = ''; DRIVE.tokenExp = 0; DRIVE.granted = false;
    try { driveInitTokenClient(); } catch (e) { return Promise.reject(e); }
  }
  if (DRIVE.tokenClient) return driveRequestToken();          // still inside the click
  return driveLoadGis().then(() => driveRequestToken());      // first click before the script loaded
}

// Google's folder picker. Picking a folder also gives the Hub (drive.file) access to it.
async function drivePickFolder({ parent = '', query = '', title = 'Choose a folder' } = {}) {
  if (driveMode() === 'demo') return driveDemoPicker(title);
  await driveLoadPicker();
  if (!driveConnected()) throw new DriveError('auth', 'Your Google sign-in has expired. Sign in again to carry on.');
  return new Promise((resolve) => {
    const P = google.picker;
    const folders = () => new P.DocsView(P.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true).setMimeTypes(DRIVE_FOLDER_MIME);
    const view = folders();
    if (parent) view.setParent(parent);
    else if (query && typeof view.setQuery === 'function') view.setQuery(query);
    const b = new P.PickerBuilder().setTitle(title).addView(view)
      .setOAuthToken(DRIVE.token).setDeveloperKey((driveKeys() || {}).apiKey).setAppId((driveKeys() || {}).appId)
      .setCallback((data) => {
        const action = data[P.Response.ACTION];
        if (action === P.Action.PICKED) {
          const d = (data[P.Response.DOCUMENTS] || [])[0] || {};
          const id = str(d[P.Document.ID]);
          resolve(id ? { id, name: str(d[P.Document.NAME]) || 'Folder', url: driveSafeUrl(d[P.Document.URL]) || `https://drive.google.com/drive/folders/${id}` } : null);
        } else if (action === P.Action.CANCEL) resolve(null);
      });
    // Shared drives get their own tab (setEnableDrives can't be combined with setParent).
    if (!parent && typeof P.DocsView.prototype.setEnableDrives === 'function') b.addView(folders().setEnableDrives(true));
    b.build().setVisible(true);
  });
}
function driveDemoPicker(title) {
  return new Promise((resolve) => {
    DRIVE.demoPick = resolve;
    openModal(`${modalHead(esc(title))}<div class="modal-body">
      <p class="small muted" style="margin-bottom:10px">Demo mode: in the real Hub, Google’s folder picker opens here.</p>
      <div class="list drv-demo-pick">${DRIVE_DEMO_FOLDERS.map(f => `<button class="li li-click" data-act="drive-demo-pick" data-id="${esc(f.id)}" data-name="${esc(f.name)}"><span class="role-ic drv-ic">${ic('folder', 16)}</span><div class="li-main"><div class="li-title">${esc(f.name)}</div><div class="li-sub">My Drive</div></div></button>`).join('')}</div></div>
      <div class="modal-foot"><button class="btn btn-ghost" data-act="close-modal">Cancel</button></div>`, { noFocus: true, onClose: () => { if (DRIVE.demoPick === resolve) DRIVE.demoPick = null; resolve(null); } });
  });
}

/* ---------------- Drive REST calls ---------------- */
function driveErrorFrom(status, body) {
  const e = (body && body.error) || {};
  const reason = str(((e.errors || [])[0] || {}).reason || e.status);
  const msg = str(e.message).slice(0, 200);
  if (status === 0) return new DriveError('retry', navigator.onLine ? 'Can’t reach Google Drive. Check your connection, then press Retry.' : 'You’re offline. Reconnect to the internet, then press Retry.', 0);
  if (status === 401 || (status === 403 && /insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(reason))) return new DriveError('auth', 'Your Google sign-in has expired. Sign in again to carry on.', status);
  if (status === 403 && /storageQuotaExceeded|quotaExceeded/i.test(reason)) return new DriveError('fatal', 'Google Drive storage is full. Files use the uploader’s own Google storage (or the shared drive’s). Free up space, then press Retry.', 403);
  if (status === 429 || (status === 403 && /rateLimit|RateLimitExceeded/i.test(reason))) return new DriveError('retry', 'Google Drive is busy. Wait a minute, then press Retry.', status);
  if (status === 404 || (status === 403 && /appNotAuthorizedToFile|appNotAuthorizedToChild|notFound/i.test(reason))) return new DriveError('access', 'The Hub can’t open the Drive folder from your Google account. Check it’s shared with you as Editor, then press Retry.', status);
  if (status === 403) return new DriveError('fatal', 'Google Drive says you can’t add files to this folder. Ask the folder’s owner to share it with your Google account as Editor, then press Retry.', 403);
  if (status >= 500) return new DriveError('retry', 'Google Drive had a problem. Press Retry in a minute.', status);
  return new DriveError('fatal', 'Google Drive refused the upload' + (msg ? ': ' + msg : '.'), status);
}
const driveJson = (t) => { try { return JSON.parse(t); } catch (_) { return null; } };
function driveBackoff(n) {
  const ms = Math.min(16000, 1000 * 2 ** (n - 1)) + Math.random() * 400;
  return new Promise((res) => {
    let done = false;
    const finish = () => { if (done) return; done = true; clearTimeout(t); window.removeEventListener('online', on); res(); };
    const on = () => setTimeout(finish, 800);
    const t = setTimeout(finish, navigator.onLine ? ms : 30000);   // offline: wait for the connection (up to 30 s)
    window.addEventListener('online', on);
  });
}
// fetch with the token; retries busy/server/network errors a few times.
async function driveFetch(url, opts = {}) {
  for (let attempt = 1; ; attempt++) {
    let res = null;
    try { res = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + DRIVE.token } }); } catch (_) { res = null; }
    if (res && res.ok) return res;
    let body = null;
    if (res) { try { body = await res.json(); } catch (_) { body = null; } }
    const err = driveErrorFrom(res ? res.status : 0, body);
    if (err.kind === 'retry' && attempt < 4) { await driveBackoff(attempt); continue; }
    throw err;
  }
}
// One PUT to the resumable session. XHR, not fetch, for upload progress.
function drivePut(job, blob, range, base) {
  return new Promise((resolve) => {
    const x = new XMLHttpRequest();
    job.xhr = x;
    x.open('PUT', job.session, true);
    x.setRequestHeader('Content-Range', range);
    // The session URL itself authorises the upload; add the token only while it's still fresh.
    if (driveConnected()) x.setRequestHeader('Authorization', 'Bearer ' + DRIVE.token);
    if (blob) x.upload.onprogress = (e) => { job.sent = base + e.loaded; drivePaint(job); };
    x.onload = () => { job.xhr = null; resolve({ status: x.status, range: x.getResponseHeader('Range'), body: x.responseText }); };
    x.onerror = x.ontimeout = () => { job.xhr = null; resolve({ status: 0 }); };
    x.onabort = () => { job.xhr = null; resolve({ status: -1 }); };
    x.send(blob || null);
  });
}
const driveRangeEnd = (range) => { const m = /-(\d+)\s*$/.exec(str(range)); return m ? Number(m[1]) + 1 : 0; };
// Ask the session how much arrived (after a network error).
async function driveQuery(job) {
  const r = await drivePut(job, null, `bytes */${job.size}`, 0);
  if (r.status === 200 || r.status === 201) return { done: true, file: driveJson(r.body) };
  if (r.status === 308) return { offset: driveRangeEnd(r.range) };
  if (r.status === 404 || r.status === 410) throw new DriveError('session', 'The upload session expired.', r.status);
  if (r.status === -1) throw new DriveError('cancel', 'Cancelled');
  throw driveErrorFrom(r.status, driveJson(r.body));
}

// Ask the person to pick a folder once so the Hub (drive.file) may use it.
async function driveGrant(expectId, folderName, parent, query) {
  toast(`Google needs you to choose “${folderName}” once, so the Hub can upload into it.`);
  const f = await drivePickFolder({ parent, query, title: `Choose the folder “${folderName}”` });
  if (!f) throw new DriveError('fatal', `“${folderName}” wasn’t chosen, so nothing was uploaded. Press Retry and choose it in Google’s window.`);
  if (f.id !== expectId) throw new DriveError('fatal', `That was a different folder. Press Retry and choose “${folderName}”.`);
}
const driveGrantRoot = (root) => driveGrant(root.rootId, root.rootName || 'the club folder', '', root.rootName || '');

// The event's folder: checked, or made inside the club folder and saved on the activity.
async function driveEventFolder(actId) {
  const a = actById(actId);
  if (!a) throw new DriveError('fatal', 'This activity no longer exists.');
  const m = a.media || {};
  const cached = DRIVE.folders[actId];
  if (m.folderId && cached && cached.folderId === m.folderId) return cached;
  if (m.folderId) {
    const known = { folderId: m.folderId, folderUrl: driveSafeUrl(m.folderUrl) || `https://drive.google.com/drive/folders/${m.folderId}`, folderName: m.folderName || driveFolderName(a) };
    if (driveMode() === 'demo') return (DRIVE.folders[actId] = known);
    try {
      const r = await driveFetch(`${DRIVE_API}/${encodeURIComponent(m.folderId)}?fields=id,name,webViewLink,trashed&supportsAllDrives=true`);
      const f = await r.json();
      if (!f.trashed) return (DRIVE.folders[actId] = known);
      // In the bin: make a new one below.
    } catch (e) {
      if (e.kind !== 'access') throw e;
      const root = driveRoot();
      await driveGrant(m.folderId, known.folderName, root ? root.rootId : '', root ? '' : known.folderName);
      return (DRIVE.folders[actId] = known);
    }
  }
  return (DRIVE.folders[actId] = await driveCreateFolder(actId, false));
}
async function driveCreateFolder(actId, again) {
  const root = driveRoot();
  if (!root) throw new DriveError('fatal', driveCanSetRoot() ? 'Choose the club folder first.' : 'The club folder hasn’t been chosen yet. Ask the Multimedia Exco or the Advisor to choose it.');
  const a = actById(actId) || {};
  const name = driveFolderName(a);
  let made;
  if (driveMode() === 'demo') {
    await driveSleep(150);
    const id = 'demo-folder-' + rid();
    made = { folderId: id, folderUrl: `https://drive.google.com/drive/folders/${id}`, folderName: name };
  } else {
    let f;
    try {
      const r = await driveFetch(`${DRIVE_API}?fields=id,name,webViewLink&supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ name, mimeType: DRIVE_FOLDER_MIME, parents: [root.rootId] }) });
      f = await r.json();
    } catch (e) {
      if (e.kind === 'access' && !again) { await driveGrantRoot(root); return driveCreateFolder(actId, true); }
      throw e;
    }
    made = { folderId: f.id, folderUrl: driveSafeUrl(f.webViewLink) || `https://drive.google.com/drive/folders/${f.id}`, folderName: f.name || name };
  }
  // Someone else may have made the folder at the same moment: keep theirs.
  const fresh = await driveFresh(actId);
  const m = fresh.media || {};
  if (m.folderId) {
    if (driveMode() === 'live') driveFetch(`${DRIVE_API}/${encodeURIComponent(made.folderId)}?supportsAllDrives=true`, { method: 'DELETE' }).catch(() => {});
    return { folderId: m.folderId, folderUrl: driveSafeUrl(m.folderUrl) || `https://drive.google.com/drive/folders/${m.folderId}`, folderName: m.folderName || name };
  }
  await Backend.updateDoc('activities', actId, { media: { ...m, ...made, files: arr(m.files) }, updatedAt: now(), lastEditedBy: S.me.uid, lastEditedByName: S.me.name });
  return made;
}
async function driveStartSession(job, folder, again) {
  const headers = { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(job.size) };
  if (job.mime) headers['X-Upload-Content-Type'] = job.mime;
  const meta = { name: job.name, parents: [folder.folderId], ...(job.mime ? { mimeType: job.mime } : {}) };
  try {
    const res = await driveFetch(`${DRIVE_UPLOAD}?uploadType=resumable&supportsAllDrives=true&fields=id,name,webViewLink,mimeType,size`, { method: 'POST', headers, body: JSON.stringify(meta) });
    const loc = res.headers.get('Location');
    if (!loc) throw new DriveError('fatal', 'Google Drive didn’t start the upload. Press Retry.');
    return loc;
  } catch (e) {
    if (e.kind === 'access' && !again) {
      const root = driveRoot();
      const parent = 'grantParent' in folder ? folder.grantParent : (root ? root.rootId : '');   // a folder outside the club folder: search by name
      await driveGrant(folder.folderId, folder.folderName, parent, parent ? '' : folder.folderName);
      return driveStartSession(job, folder, true);
    }
    throw e;
  }
}
async function driveSendChunks(job, folder) {
  let offset = 0, fails = 0, restarted = false;
  // A session lasts a week; if it has expired, start a new one from the first byte (once).
  const restart = async () => {
    if (restarted) throw new DriveError('fatal', 'The upload session expired. Press Retry.');
    restarted = true; job.session = await driveStartSession(job, folder); offset = 0;
  };
  if (job.sent > 0) {                                   // carrying on after an error: ask where we got to
    try { const q = await driveQuery(job); if (q.done) return q.file || {}; offset = q.offset; }
    catch (e) { if (e.kind !== 'session') throw e; await restart(); }
  }
  for (;;) {
    if (job.cancel) throw new DriveError('cancel', 'Cancelled');
    job.sent = offset; drivePaint(job);
    const end = Math.min(offset + DRIVE_CHUNK, job.size);
    const r = await drivePut(job, job.file.slice(offset, end), `bytes ${offset}-${end - 1}/${job.size}`, offset);
    if (job.cancel || r.status === -1) throw new DriveError('cancel', 'Cancelled');
    if (r.status === 200 || r.status === 201) { job.sent = job.size; return driveJson(r.body) || {}; }
    if (r.status === 308) { offset = driveRangeEnd(r.range); fails = 0; job.msg = ''; continue; }
    if (r.status === 404 || r.status === 410) { await restart(); continue; }
    const err = driveErrorFrom(r.status, driveJson(r.body));
    if (err.kind === 'retry' && ++fails <= 5) {           // network or server trouble: back off, then resume
      job.msg = navigator.onLine ? 'Connection problem. Trying again…' : 'Offline. Waiting for the connection…';
      drivePaint(job);
      await driveBackoff(fails);
      if (job.cancel) throw new DriveError('cancel', 'Cancelled');
      let expired = false;
      try { const q = await driveQuery(job); if (q.done) return q.file || {}; offset = q.offset; job.msg = ''; }
      catch (e) { if (e.kind === 'session') expired = true; else if (e.kind !== 'retry') throw e; }
      if (expired) await restart();
      continue;
    }
    throw err;
  }
}

/* ---------------- the upload queue (one file at a time) ---------------- */
function driveAddFiles(actId, files) {
  const a = actById(actId);
  if (!a || !driveCanUpload(a) || !files.length) return;
  const bad = [];
  let room = DRIVE_MAX_FILES - arr((a.media || {}).files).length - DRIVE.jobs.filter(j => j.actId === actId && !j.poster && !['done', 'cancelled'].includes(j.state)).length;
  files.forEach(f => {
    const kind = driveKind(f);
    if (room <= 0) return bad.push(`${f.name}: an event can hold up to ${DRIVE_MAX_FILES} files in the Hub. Put the rest straight into the Drive folder.`);
    if (!kind) return bad.push(`${f.name}: only photos and videos can be uploaded.`);
    if (!f.size) return bad.push(`${f.name}: the file is empty.`);
    if (f.size > DRIVE_MAX) return bad.push(`${f.name}: bigger than 5 GB.`);
    room--;
    DRIVE.jobs.push({ id: 'dj' + (++DRIVE.seq), actId, uid: driveMeUid(), file: f, origName: f.name, size: f.size, mime: driveMime(f), kind, name: '', n: 0, sent: 0, state: 'queued', msg: '', session: '', result: null, cancel: false });
  });
  if (bad.length) toast(bad.length === 1 ? bad[0] : `${bad.length} files skipped. ${bad[0]}`, true);
  scheduleRender();
  driveRun();
}
async function driveRun() {
  if (DRIVE.running) return;
  DRIVE.running = true;
  let done = 0;
  try {
    for (;;) {
      const job = DRIVE.jobs.find(j => j.state === 'queued');
      if (!job) break;
      await driveJob(job);
      if (job.state === 'done') done++;
      if (job.state === 'auth') { DRIVE.jobs.forEach(j => { if (j.state === 'queued') { j.state = 'auth'; j.msg = ''; } }); break; }
    }
  } finally { DRIVE.running = false; scheduleRender(); }
  if (done) toast(`${done} file${done === 1 ? '' : 's'} uploaded to Google Drive`);
}
async function driveJob(job) {
  job.cancel = false; job.msg = '';
  if (!S.me || driveMeUid() !== job.uid) { job.state = 'cancelled'; job.msg = 'Signed out'; return; }
  if (S.viewAs) { job.state = 'error'; job.msg = friendlyError({ code: 'preview' }); return drivePaint(job, true); }
  job.state = 'uploading'; drivePaint(job, true);
  try {
    if (!job.result) {
      if (!driveConnected()) throw new DriveError('auth', 'Your Google sign-in has expired. Sign in again to carry on.');
      const folder = job.dest || await driveEventFolder(job.actId);   // posters bring their own folder
      if (job.cancel) throw new DriveError('cancel', 'Cancelled');
      if (!job.name) { job.n = driveNextNumber(job.actId); job.name = driveFileName(actById(job.actId) || {}, job.n, job.file); drivePaint(job, true); }
      job.folder = folder;
      job.result = driveMode() === 'demo' ? await driveDemoSend(job) : await driveLiveSend(job, folder);
    }
    job.state = 'saving'; drivePaint(job, true);
    await (job.record ? job.record(job) : driveRecord(job));
    job.state = 'done'; job.msg = ''; job.file = null;
  } catch (e) {
    if (job.cancel || e.kind === 'cancel') { job.state = 'cancelled'; job.msg = ''; }
    else if (e.kind === 'auth') { job.state = 'auth'; job.msg = e.message; driveForgetToken(); }
    else { job.state = 'error'; job.msg = (e instanceof DriveError ? e.message : friendlyError(e)) || 'Something went wrong. Press Retry.'; }
  }
  drivePaint(job, true);
}
async function driveLiveSend(job, folder) {
  if (!job.session) { job.session = await driveStartSession(job, folder); job.sent = 0; }
  return driveSendChunks(job, folder);
}
// Demo: timed progress, no Google.
async function driveDemoSend(job) {
  const steps = 10;
  for (let i = Math.round((job.sent / job.size) * steps) + 1; i <= steps; i++) {
    await driveSleep(90);
    if (job.cancel) throw new DriveError('cancel', 'Cancelled');
    if (i === 6 && DRIVE.demoFail > 0) { DRIVE.demoFail--; throw new DriveError('retry', 'Can’t reach Google Drive. Check your connection, then press Retry.'); }
    job.sent = Math.min(job.size, Math.round((job.size * i) / steps));
    drivePaint(job);
  }
  const id = 'demo-file-' + rid();
  return { id, name: job.name, webViewLink: `https://drive.google.com/file/d/${id}/view`, mimeType: job.mime, size: String(job.size) };
}
// Record the uploaded file on the activity (newest copy, merged by file id).
async function driveRecord(job) {
  if (!S.me || driveMeUid() !== job.uid) throw new DriveError('fatal', 'Signed out before the file was recorded in the Hub. It is in Google Drive.');
  const res = job.result || {};
  const fresh = await driveFresh(job.actId);
  const m = fresh.media || {};
  const entry = { id: str(res.id), name: str(res.name) || job.name, url: driveSafeUrl(res.webViewLink) || `https://drive.google.com/file/d/${encodeURIComponent(str(res.id))}/view`, mime: str(res.mimeType) || job.mime, size: num(res.size) || job.size, by: S.me.uid, byName: S.me.name, at: now() };
  const media = { ...m, files: [...arr(m.files).filter(f => f && f.id !== entry.id), entry] };
  if (!media.folderId && job.folder) Object.assign(media, job.folder);
  await Backend.updateDoc('activities', job.actId, { media, updatedAt: now(), lastEditedBy: S.me.uid, lastEditedByName: S.me.name });
  await driveLinkReport(job.actId, media.folderUrl);
}
// Fill the report's "Photos: Google Drive link" (Part F) if it's still empty and editable.
async function driveLinkReport(actId, url) {
  url = driveSafeUrl(url);
  const a = actById(actId), r = a && actReport(a);
  if (!url || !r || !['draft', 'returned'].includes(r.status) || str((r.media || {}).photosLink) || !docCan(r, 'media')) return;
  try { await Backend.updateDoc('documents', r.id, { media: { ...(r.media || {}), photosLink: url }, ...docStamp() }); } catch (_) { /* not allowed for this person: skip */ }
}

/* ---------------- painting ---------------- */
const driveActive = (j) => ['queued', 'uploading', 'saving'].includes(j.state);
const drivePct = (j) => j.state === 'done' ? 100 : j.size ? Math.min(100, Math.floor((j.sent / j.size) * 100)) : 0;
function driveJobStatus(j) {
  const from = j.name && j.name !== j.origName ? `From ${j.origName} · ` : '';
  switch (j.state) {
    case 'queued': return `${from}Waiting · ${driveSize(j.size)}`;
    case 'uploading': return j.msg || `${from}${driveSize(j.sent)} of ${driveSize(j.size)} · ${drivePct(j)}%`;
    case 'saving': return 'Saving to the Hub…';
    case 'done': return `Uploaded · ${driveSize(j.size)}`;
    case 'auth': return j.msg || 'Waiting for Google sign-in';
    case 'cancelled': return 'Cancelled';
    default: return j.msg || 'Didn’t upload. Press Retry.';
  }
}
// Progress is updated in place; state changes re-render the page.
function drivePaint(job, full) {
  if (full) { scheduleRender(); return; }
  const el = document.querySelector(`[data-drvjob="${job.id}"]`);
  if (!el) return;
  const pct = drivePct(job);
  const bar = el.querySelector('.drv-bar');
  if (bar) { bar.setAttribute('aria-valuenow', String(pct)); const i = bar.querySelector('i'); if (i) i.style.width = pct + '%'; }
  const t = el.querySelector('.drv-status'); if (t) t.textContent = driveJobStatus(job);
}
function driveJobRow(j) {
  const pct = drivePct(j);
  const btns = [];
  if (driveActive(j) && j.state !== 'saving' || j.state === 'auth') btns.push(`<button class="btn btn-ghost btn-sm btn-icon" data-act="drive-cancel" data-id="${esc(j.id)}" aria-label="Cancel upload: ${esc(j.name || j.origName)}">${ic('x', 14)}</button>`);
  if (j.state === 'error') btns.push(`<button class="btn btn-subtle btn-sm" data-act="drive-retry" data-id="${esc(j.id)}">${ic('refresh', 14)} Retry</button><button class="btn btn-ghost btn-sm btn-icon" data-act="drive-cancel" data-id="${esc(j.id)}" aria-label="Remove: ${esc(j.name || j.origName)}">${ic('x', 14)}</button>`);
  return `<div class="drv-job is-${esc(j.state)}" data-drvjob="${esc(j.id)}">
    <span class="role-ic drv-ic">${ic(j.kind === 'video' ? 'video' : 'image', 16)}</span>
    <div class="drv-job-main"><div class="drv-job-name">${esc(j.name || j.origName)}</div>
      <div class="drv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Upload progress: ${esc(j.name || j.origName)}"><i style="width:${pct}%"></i></div>
      <div class="drv-status small muted">${esc(driveJobStatus(j))}</div></div>
    ${btns.length ? `<div class="drv-job-side">${btns.join('')}</div>` : ''}</div>`;
}
function driveFileRow(f) {
  const url = driveSafeUrl(f.url);
  const video = str(f.mime).startsWith('video/') || DRIVE_VID_EXT.includes(driveExt({ name: f.name }));
  const sub = [f.size ? driveSize(f.size) : '', f.byName, f.at ? fmtStamp(f.at) : ''].filter(Boolean).join(' · ');
  return `<div class="li drv-file"><span class="role-ic drv-ic">${ic(video ? 'video' : 'image', 16)}</span>
    <div class="li-main"><div class="li-title">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(f.name)}</a>` : esc(f.name)}</div><div class="li-sub">${esc(sub)}</div></div></div>`;
}
function driveLinkForm(a, cancel) {
  const m = a.media || {};
  const id = esc(a.id);
  return `<form class="drv-link-form" data-form="drive-link" data-id="${id}" novalidate>
    <div class="field"><label for="drv-url-${id}">Google Drive folder link</label><input class="input" id="drv-url-${id}" name="url" type="url" inputmode="url" maxlength="500" placeholder="https://drive.google.com/drive/folders/…" value="${esc(str(m.folderUrl))}"><span class="help">Open the event’s folder in Google Drive, press Share, then Copy link.</span></div>
    <div class="field"><label for="drv-fname-${id}">Folder name (optional)</label><input class="input" id="drv-fname-${id}" name="name" maxlength="150" placeholder="${esc(driveFolderName(a))}" value="${esc(str(m.folderName))}"></div>
    <div class="form-error" data-err hidden></div>
    <div class="row row-wrap"><button class="btn btn-primary btn-sm" type="submit">${ic('check', 14)} Save link</button>${cancel ? `<button type="button" class="btn btn-ghost btn-sm" data-act="drive-link-toggle" data-id="${id}">Cancel</button>` : ''}</div></form>`;
}

/* ---------------- the card on the activity's "After the event" tab ---------------- */
function renderMediaPanel(a) {
  if (!a || !S.me || isCrew()) return '';
  const mode = driveMode(), m = a.media || {}, me = driveMeUid();
  if (DRIVE.tokenUid && DRIVE.tokenUid !== me) { driveForgetToken(); DRIVE.tokenUid = ''; DRIVE.granted = false; }
  const files = arr(m.files).filter(f => f && typeof f === 'object' && f.name);
  const open = driveOpenStage(a);
  const can = driveCanUpload(a), setter = open && driveCanSetRoot();
  const ctlOn = mode !== 'off' && (can || setter);
  if (ctlOn && mode === 'live') drivePreload();
  const root = driveRoot(), connected = driveConnected();
  const jobs = DRIVE.jobs.filter(j => j.actId === a.id && j.uid === me && !j.poster);   // posters show on the poster maker
  const folderUrl = driveSafeUrl(m.folderUrl);
  const id = esc(a.id);
  const out = [];

  out.push(folderUrl
    ? `<div><a class="link-chip strong drv-folder" href="${esc(folderUrl)}" target="_blank" rel="noopener">${ic('folder', 15)}<span>${esc(m.folderName || 'Event folder')}</span>${ic('external', 13)}</a></div>`
    : `<p class="small muted">${mode === 'off' ? 'No folder link yet.' : 'No folder yet. The Hub makes one inside the club folder when the first file is uploaded.'}</p>`);
  if (ctlOn && mode === 'demo') out.push(`<p class="small muted">Demo mode: Google sign-in, the folder picker and the uploads are simulated.</p>`);

  if (ctlOn) {
    if (!connected) {
      out.push(`<div class="drv-ctl"><button class="btn btn-primary" data-act="drive-connect">${ic('link', 16)} Connect Google Drive</button><span class="small muted">Sign in with Google once. Files go straight to the club’s Drive folder and are renamed for you.</span></div>`);
    } else if (!root) {
      out.push(setter ? `<div class="drv-ctl"><button class="btn btn-primary" data-act="drive-root">${ic('folder', 16)} Choose club folder</button><span class="small muted">Pick the club’s main photos and videos folder once. Each event gets its own folder inside it.</span></div>`
        : `<div class="notice">${ic('info', 17)}<div>The club folder hasn’t been chosen yet. Ask the Multimedia Exco or the Advisor to choose it.</div></div>`);
    } else if (can) {
      const example = driveFileName(a, driveNextNumber(a.id), { name: 'x.jpg' });
      out.push(`<div class="drv-ctl"><button class="btn btn-primary" data-act="drive-upload" data-id="${id}">${ic('upload', 16)} Upload photos & videos</button><span class="small muted">Up to 5 GB each. The next one is saved as “${esc(example)}”.</span></div>`);
    }
    if (root) {
      const rUrl = driveSafeUrl(root.rootUrl);
      out.push(`<div class="drv-root small">Club folder: ${rUrl ? `<a class="ext-link" href="${esc(rUrl)}" target="_blank" rel="noopener">${esc(root.rootName || 'Club folder')}</a>` : esc(root.rootName || 'Club folder')}${setter && connected ? ` · <button class="link-btn" data-act="drive-root">Change</button>` : ''}</div>`);
    }
  }

  const waiting = jobs.filter(j => j.state === 'auth');
  if (waiting.length) out.push(`<div class="notice">${ic('alert', 17)}<div><b>Google sign-in needed.</b> ${esc(waiting[0].msg || 'Your Google sign-in has expired.')} ${waiting.length} file${waiting.length === 1 ? ' is' : 's are'} waiting.
    <div style="margin-top:8px"><button class="btn btn-primary btn-sm" data-act="drive-reauth">${ic('refresh', 14)} Sign in again</button></div></div></div>`);
  if (jobs.length) {
    const active = jobs.some(driveActive), doneN = jobs.filter(j => j.state === 'done').length;
    out.push(`<div class="drv-jobs"><div class="drv-jobs-head"><div><b>Uploads from this device</b><div class="small muted">${doneN} of ${jobs.length} done</div></div>
      ${active ? '' : `<button class="btn btn-ghost btn-sm" data-act="drive-clear" data-id="${id}">Clear</button>`}</div>
      ${jobs.map(driveJobRow).join('')}
      ${active ? '<div class="drv-jobs-foot small muted">Keep this page open until the uploads finish.</div>' : ''}</div>`);
  }

  // Folder link by hand: the fallback when Drive upload isn't set up, or an extra option before the first upload.
  if (can) {
    if (mode === 'off') out.push(folderUrl && !DRIVE.linkOpen[a.id] ? `<div><button class="link-btn small" data-act="drive-link-toggle" data-id="${id}">${ic('edit', 13)} Change the folder link</button></div>` : driveLinkForm(a, !!folderUrl));
    else if ((!m.folderId || !files.length) && !jobs.some(j => driveActive(j) || j.state === 'auth')) out.push(DRIVE.linkOpen[a.id] ? driveLinkForm(a, true) : `<div><button class="link-btn small" data-act="drive-link-toggle" data-id="${id}">${folderUrl ? 'Change the folder link' : 'Or paste a Drive folder link instead'}</button></div>`);
  }
  if (mode === 'off' && isAdmin() && open) out.push(`<div class="notice info">${ic('info', 17)}<div>Drive upload isn’t set up yet. Add the Google keys in <button class="link-btn" data-act="nav" data-view="settings">Club settings</button> (setup guide, Part 2). Until then, the Multimedia Exco pastes each event’s folder link here.</div></div>`);

  const list = files.slice().reverse();
  const lim = DRIVE.showAll[a.id] ? list.length : 10;
  const filesHtml = list.length
    ? `<div class="list drv-files">${list.slice(0, lim).map(driveFileRow).join('')}${list.length > lim ? `<div class="li"><button class="link-btn small" data-act="drive-more" data-id="${id}">Show all ${list.length} files</button></div>` : ''}</div>`
    : mode !== 'off' ? `<div class="card-body drv-files small muted">No photos or videos yet.${can ? '' : ' The Multimedia Exco uploads them after the event.'}</div>` : '';
  const count = files.length || mode !== 'off' ? `<span class="chip ${files.length ? 'chip-accent' : 'chip-draft'} plain">${files.length} file${files.length === 1 ? '' : 's'}</span>` : '';

  return `<div class="card drv-card" data-drvcard="${id}"><div class="card-head"><div><h3>Photos & videos</h3><div class="sub">${mode === 'off' ? 'Kept in the club’s Google Drive' : 'Uploaded straight to the club’s Google Drive, one folder per event'}</div></div>${count}</div>
    <div class="card-body stack drv-body">${out.join('')}</div>${filesHtml}</div>`;
}

/* ---------------- actions ---------------- */
// One file input outside #app, so a re-render while the file dialog is open can't lose the selection.
function driveInput() {
  if (DRIVE.input && DRIVE.input.isConnected) return DRIVE.input;
  const inp = document.createElement('input');
  inp.type = 'file'; inp.multiple = true; inp.accept = 'image/*,video/*';
  inp.id = 'drv-file-input'; inp.className = 'drv-file-input'; inp.tabIndex = -1;
  inp.setAttribute('aria-hidden', 'true');
  inp.addEventListener('change', () => { const files = [...(inp.files || [])]; const id = DRIVE.inputFor; inp.value = ''; driveAddFiles(id, files); });
  document.body.appendChild(inp);
  return (DRIVE.input = inp);
}
const drivePreviewBlocked = () => { if (S.viewAs) { toast(friendlyError({ code: 'preview' }), true); return true; } return false; };

Object.assign(ACTS, {
  'drive-connect'(d, el) {
    if (drivePreviewBlocked()) return;
    return withBusy(el, async () => {
      try { await driveConnect(); toast('Connected to Google Drive'); scheduleRender(); }
      catch (e) { if (e.kind !== 'cancel') toast(e.message || friendlyError(e), true); }
    });
  },
  'drive-reauth'(d, el) {
    if (drivePreviewBlocked()) return;
    return withBusy(el, async () => {
      try {
        await driveConnect();
        DRIVE.jobs.forEach(j => { if (j.state === 'auth' && j.uid === driveMeUid()) { j.state = 'queued'; j.msg = ''; } });
        scheduleRender(); driveRun();
      } catch (e) { if (e.kind !== 'cancel') toast(e.message || friendlyError(e), true); }
    });
  },
  async 'drive-root'(d, el) {
    if (drivePreviewBlocked() || !driveCanSetRoot()) return;
    const cur = driveRoot();
    if (cur && !(await confirmDialog({ title: 'Change the club folder?', body: `New event folders will go into the folder you choose. Folders already made stay in <b>${esc(cur.rootName || 'the current folder')}</b>.`, confirm: 'Choose another folder' }))) return;
    if (!driveConnected()) return toast('Connect Google Drive first.', true);
    try {
      const f = await drivePickFolder({ title: 'Choose the club’s photos and videos folder' });
      if (!f) return;
      await Backend.setDoc('settings', 'drive', { rootId: f.id, rootName: str(f.name).slice(0, 150), rootUrl: f.url, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });
      toast(`Club folder: ${f.name}`);
    } catch (e) { toast(e instanceof DriveError ? e.message : friendlyError(e), true); }
  },
  'drive-demo-pick'(d) {
    const res = DRIVE.demoPick; DRIVE.demoPick = null;
    if (res) res({ id: d.id, name: d.name, url: `https://drive.google.com/drive/folders/${d.id}` });
    closeModal();
  },
  'drive-upload'(d) {
    const a = actById(d.id);
    if (!a || !driveCanUpload(a) || drivePreviewBlocked()) return;
    if (driveMode() !== 'off' && !driveConnected()) { toast('Connect Google Drive first.', true); scheduleRender(); return; }
    const inp = driveInput();
    DRIVE.inputFor = a.id;
    inp.value = '';
    inp.click();
  },
  'drive-cancel'(d) {
    const j = DRIVE.jobs.find(x => x.id === d.id);
    if (!j) return;
    if (j.state === 'error' || j.state === 'cancelled' || j.state === 'done') { DRIVE.jobs = DRIVE.jobs.filter(x => x !== j); scheduleRender(); return; }
    if (j.state === 'saving') return;
    j.cancel = true;
    if (j.xhr) { try { j.xhr.abort(); } catch (_) { /* already finished */ } }
    if (j.state === 'queued' || j.state === 'auth') { j.state = 'cancelled'; j.msg = ''; }
    scheduleRender();
  },
  'drive-retry'(d) {
    const j = DRIVE.jobs.find(x => x.id === d.id);
    if (!j || j.state !== 'error' || drivePreviewBlocked()) return;
    if (!j.file && !j.result) { toast('Choose the file again to upload it.', true); return; }
    j.state = 'queued'; j.msg = ''; j.cancel = false;
    scheduleRender(); driveRun();
  },
  'drive-clear'(d) { DRIVE.jobs = DRIVE.jobs.filter(j => !(j.actId === d.id && ['done', 'cancelled'].includes(j.state))); scheduleRender(); },
  'drive-more'(d) { DRIVE.showAll[d.id] = true; render(); },
  'drive-link-toggle'(d) { DRIVE.linkOpen[d.id] = !DRIVE.linkOpen[d.id]; render(); const f = document.getElementById('drv-url-' + d.id); if (f && DRIVE.linkOpen[d.id]) f.focus(); },
});

Object.assign(FORMS, {
  async 'drive-link'(form, fd, btn) {
    const a = actById(form.dataset.id);
    if (!a) return formErr(form, 'This activity no longer exists.');
    if (!driveCanUpload(a)) return formErr(form, 'You can’t change this event’s folder.');
    const url = val(fd, 'url'), name = driveClean(val(fd, 'name')).slice(0, 150);
    if (!/^https:\/\/drive\.google\.com\/[^\s"'<>]+$/i.test(url) || url.length > 500) return formErr(form, 'Paste a Google Drive link. It starts with https://drive.google.com/');
    await withBusy(btn, async () => {
      try {
        const fresh = await driveFresh(a.id);
        const { folderId: _old, ...m } = fresh.media || {};
        const fid = driveIdFromUrl(url);
        const media = { ...m, folderUrl: url, folderName: name || driveFolderName(fresh), files: arr(m.files), ...(fid ? { folderId: fid } : {}) };
        await Backend.updateDoc('activities', a.id, { media, updatedAt: now(), lastEditedBy: S.me.uid, lastEditedByName: S.me.name });
        delete DRIVE.folders[a.id];
        DRIVE.linkOpen[a.id] = false;
        await driveLinkReport(a.id, url);
        toast('Folder link saved');
        render();
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});

// Warn before closing the tab while files are still going up.
window.addEventListener('beforeunload', (e) => { if (DRIVE.jobs.some(driveActive)) { e.preventDefault(); e.returnValue = ''; } });
