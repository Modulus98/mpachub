/* =====================================================================
   PHONE APP AND NOTIFICATIONS (module "pa", since 5.0)
   INSTALL: /manifest.webmanifest + /sw.js (src/static) make the Hub installable: Android (Chrome: Install app) and iPhone
     (Safari: Share → Add to Home Screen). It then opens full screen with its own icon.
   NOTIFICATIONS: everything that lands in someone's in-app inbox (notifications/{id}) also goes to their phones.
     · A phone signs up on the Account page (Turn on notifications): Firebase Cloud Messaging gives it a token, saved as
       pushDevices/{sha1(token)} = { uid, email, token, role, platform, prefs, at, ua } (only its owner reads or writes it;
       since 5.2, the same layout as the lecturer's Student Hub: api/_lib.js, api/push.js, api/daily.js, data-only messages
       that sw.js shows, per-phone switches).
     · Whenever the Hub writes notifications (noteOps, in a batch or one by one) it asks /api/push (Vercel function,
       api/push.js) to send them, with the writer's Firebase ID token; the sender checks each one (exists, theirs, recent,
       not sent before) and sends it to the recipients' phones.
     · settings/push = { vapidKey, on } (Club settings, Advisors): the web push key from Firebase, and the switch.
   iPhone: only after Add to Home Screen (iOS 16.4 or later). Demo mode: the switch is simulated, nothing is sent.
   ===================================================================== */
const PA_TOKEN_KEY = 'mpac-push';
const PA = { reg: null, deferred: null, msgReady: false, busy: false };
const paUa = () => navigator.userAgent || '';
const paIos = () => /iPhone|iPad|iPod/.test(paUa()) || (/Macintosh/.test(paUa()) && navigator.maxTouchPoints > 1);
const paAndroid = () => /Android/.test(paUa());
const paPlatform = () => (paIos() ? 'ios' : paAndroid() ? 'android' : 'desktop');
const paStandalone = () => { try { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (_) { return false; } };
const paSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const paCfg = () => (S.data.pushCfg && typeof S.data.pushCfg === 'object' ? S.data.pushCfg : null);
const paOn = () => !!(paCfg() && paCfg().on && /^[A-Za-z0-9_-]{80,100}$/.test(str(paCfg().vapidKey)));
const paMine = () => { try { return JSON.parse(localStorage.getItem(PA_TOKEN_KEY) || 'null'); } catch (_) { return null; } };
const paCanUse = () => !!S.me && (S.me.type === 'admin' || S.me.type === 'member' || paClub());
// A club member (members' pages), or a former committee member who is on the Club members list (since 5.2): phone
// notifications when the club shares a new event, AGM notice, minutes or accounts.
const paClub = () => !!S.me && (S.me.type === 'clubmember' || (S.me.type === 'former' && !!S.me.clubId));
async function paHash(s) {
  const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/* ---------------- install: the service worker, and Android's install prompt ---------------- */
async function paRegister() {
  // On any https copy of the Hub (installing needs it); the Firebase part only on the real Hub, so the demo contacts nothing.
  if (!('serviceWorker' in navigator) || !/^https:$/.test(location.protocol)) return null;
  try {
    const q = new URLSearchParams({ sdk: FIREBASE_SDK_VERSION });
    if (IS_CONFIGURED && Backend.mode === 'firebase') q.set('cfg', JSON.stringify({ apiKey: FB_CONFIG.apiKey, projectId: FB_CONFIG.projectId, messagingSenderId: FB_CONFIG.messagingSenderId, appId: FB_CONFIG.appId }));
    PA.reg = await navigator.serviceWorker.register('/sw.js?' + q.toString(), { scope: '/' });
  } catch (_) { PA.reg = null; }
  return PA.reg;
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); PA.deferred = e; if (typeof scheduleRender === 'function') scheduleRender(); });
window.addEventListener('appinstalled', () => { PA.deferred = null; if (typeof toast === 'function') toast('MPAC Hub is installed. Open it from your home screen.'); });
if (document.readyState === 'complete') paRegister(); else window.addEventListener('load', () => { paRegister(); });

/* ---------------- data ---------------- */
HOOKS.data.pushCfg = null;
HOOKS.watch.push(({ wd, me }) => {
  if (me.type !== 'admin' && me.type !== 'member') return;
  wd('pushCfg', 'settings', 'push', { quiet: true });
  if (Backend.mode === 'firebase' && paMine() && typeof Notification !== 'undefined' && Notification.permission === 'granted') paForeground();
});
// Opened from a notification (/?note=<id>): go to what it is about once the inbox has loaded.
const PA_NOTE = PARAMS.get('note');
let paNoteDone = false;
HOOKS.banners.push(() => {
  if (PA_NOTE && !paNoteDone && S.boot === 'app' && S.loaded.notifications) {
    paNoteDone = true;
    setTimeout(() => { try { history.replaceState(null, '', location.pathname + location.hash); } catch (_) {} if (ACTS['note-open']) ACTS['note-open']({ id: PA_NOTE }); }, 0);
  }
  return paBanner();
});

/* ---------------- notifications on this phone ---------------- */
async function paMessaging() {
  if (typeof firebase === 'undefined' || !firebase.apps || !firebase.apps.length) throw new Error('Firebase isn’t loaded.');
  if (!firebase.messaging) await loadScript(`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-messaging-compat.js`);
  return firebase.messaging();
}
// While the Hub is open, a notification shows as a toast (the inbox updates by itself).
async function paForeground() {
  if (PA.msgReady) return;
  try { const m = await paMessaging(); m.onMessage((p) => { const n = (p && (p.data || p.notification)) || {}; if (n.title) toast(str(n.title) + (n.body ? ': ' + str(n.body).slice(0, 80) : '')); }); PA.msgReady = true; } catch (_) {}
}
// 'on' | 'off' | 'blocked' | 'install' (iPhone not from the Home Screen) | 'unsupported' | 'notset' (Advisor hasn't turned it on)
function paStatus() {
  if (Backend.mode === 'demo') return paMine() ? 'on' : 'off';
  if (paIos() && !paStandalone()) return 'install';
  if (!paSupported()) return 'unsupported';
  if (!paOn()) return 'notset';
  if (Notification.permission === 'denied') return 'blocked';
  return paMine() && Notification.permission === 'granted' ? 'on' : 'off';
}
async function paEnable(btn) {
  if (!paCanUse()) return;
  if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
  await withBusy(btn, async () => {
    try {
      if (Backend.mode === 'demo') {   // simulated: nothing is sent in the demo
        const token = 'demo-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36) + '-phone-token';
        const id = await paHash(token);
        await Backend.setDoc('pushDevices', id, paDeviceDoc(token));
        localStorage.setItem(PA_TOKEN_KEY, JSON.stringify({ id, token, uid: S.me.uid, v: 2, prefs: paPrefsDefault() })); render();
        return toast('Notifications are on for this device (demo: nothing is sent)');
      }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { render(); return toast(perm === 'denied' ? 'Notifications are blocked for the Hub. Allow them in the phone’s settings.' : 'Notifications weren’t allowed.', true); }
      const reg = PA.reg || await paRegister() || await navigator.serviceWorker.ready;
      const m = await paMessaging();
      const token = await m.getToken({ vapidKey: str(paCfg().vapidKey), serviceWorkerRegistration: reg });
      if (!token) throw new Error('No token');
      const id = await paHash(token);
      await Backend.setDoc('pushDevices', id, paDeviceDoc(token));
      localStorage.setItem(PA_TOKEN_KEY, JSON.stringify({ id, token, uid: S.me.uid, v: 2, prefs: paPrefsDefault() }));
      paForeground(); render();
      toast('Notifications are on for this device');
    } catch (e) { toast(e && e.code ? friendlyError(e) : 'Couldn’t turn notifications on. Check your internet and try again.', true); }
  });
}
async function paDisable(btn) {
  const mine = paMine(); if (!mine) return;
  if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
  await withBusy(btn, async () => {
    try { await Backend.deleteDoc(mine.v === 2 ? 'pushDevices' : 'pushTokens', mine.id); } catch (_) { /* already gone */ }
    if (Backend.mode === 'firebase') { try { (await paMessaging()).deleteToken(); } catch (_) {} }
    localStorage.removeItem(PA_TOKEN_KEY); render();
    toast('Notifications are off for this device');
  });
}
// Signing out: this phone stops getting the person's notifications.
const paSignOut = ACTS.signout;
if (typeof paSignOut === 'function') ACTS.signout = async function (...a) {
  const mine = paMine();
  if (mine && !S.viewAs) { try { await Backend.deleteDoc(mine.v === 2 ? 'pushDevices' : 'pushTokens', mine.id); } catch (_) {} localStorage.removeItem(PA_TOKEN_KEY); }
  return paSignOut.apply(this, a);
};

/* ---------------- sending: after the Hub writes notifications ---------------- */
const paIds = (ops) => arr(ops).filter(o => o && o.op === 'set' && o.col === 'notifications' && o.id).map(o => o.id);
async function paSend(body) {
  try {
    const tok = await Backend.idToken();
    if (!tok) return false;
    const r = await fetch('/api/push', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify(body) });
    return r.ok ? await r.json().catch(() => ({ ok: true })) : false;
  } catch (_) { return false; }
}
const paAfter = (ids) => { if (ids.length && Backend.mode === 'firebase' && paOn()) for (let i = 0; i < ids.length; i += 50) paSend({ type: 'inbox', ids: ids.slice(i, i + 50) }); };
(() => {
  const batch = Backend.batch, setDoc = Backend.setDoc;
  Backend.batch = async function (ops, ...rest) { const r = await batch.call(this, ops, ...rest); paAfter(paIds(ops)); return r; };
  Backend.setDoc = async function (col, id, data, ...rest) { const r = await setDoc.call(this, col, id, data, ...rest); if (col === 'notifications') paAfter([id]); return r; };
})();

/* ---------------- Account: the app and notifications ---------------- */
function paInstallHelp() {
  if (paStandalone()) return `<p class="small" style="margin:0 0 10px">${ic('check', 13)} You’re using the installed app.</p>`;
  if (paShowInstall()) return `<p class="small" style="margin:0 0 10px">Install the Hub on this ${paIos() || paAndroid() ? 'phone' : 'computer'}: it opens like an app, with its own icon${paIos() ? ', and on an iPhone that’s what notifications need' : ''}.</p><button class="btn btn-primary btn-sm" data-act="pa-install">${ic('clq-dl', 14)} Install the app</button>`;
  return `<p class="small muted" style="margin:0 0 10px">On a phone: open the Hub in Chrome (Android) or Safari (iPhone) and press Install. On a computer, Chrome and Edge show an install button in the address bar.</p>`;
}
function paAccountCard() {
  if (!S.me || isCrew() || (isFormer() && !paClub())) return '';
  const st = paStatus(), can = paCanUse(), what = paClub() ? 'new events, AGM notices, minutes and accounts the club shares' : 'everything in your Hub inbox';
  const notif = !can ? '<p class="small muted" style="margin:0">Phone notifications are for the committee, the Advisors and club members.</p>'
    : st === 'on' ? `<p class="small" style="margin:0 0 10px"><span class="chip chip-approved plain" style="margin-left:0">${ic('check', 11)} On for this device</span> You’ll get ${what} on this ${paAndroid() || paIos() ? 'phone' : 'device'}.</p>${paPrefsHtml()}<div class="row row-wrap"><button class="btn btn-ghost btn-sm" data-act="pa-off">Turn off on this device</button>${Backend.mode === 'firebase' ? '<button class="btn btn-subtle btn-sm" data-act="pa-test">Send me a test</button>' : ''}</div>`
    : st === 'off' ? `<p class="small" style="margin:0 0 10px">Get a notification on this ${paAndroid() || paIos() ? 'phone' : 'device'} for ${paClub() ? what : 'everything in your Hub inbox: approvals, returns, decisions and more'}.</p><button class="btn btn-primary btn-sm" data-act="pa-on">${ic('bell', 14)} Turn on notifications</button>`
    : st === 'install' ? '<p class="small" style="margin:0">On an iPhone, notifications work only in the installed app: add the Hub to your Home Screen first (above), then open it from there.</p>'
    : st === 'blocked' ? '<p class="small" style="margin:0">Notifications are blocked for the Hub on this device. Allow them in the phone’s settings (Settings → Notifications, or the site’s settings in the browser), then come back.</p>'
    : st === 'notset' ? `<p class="small muted" style="margin:0">Phone notifications aren’t turned on for the club yet.${isAdmin() ? ' Turn them on in Club settings → Phone notifications.' : ' An Advisor turns them on.'}</p>`
    : '<p class="small muted" style="margin:0">This browser can’t receive notifications. Use Chrome on Android, or the installed app on an iPhone.</p>';
  return `<div class="card" data-pa-card><div class="card-head"><div><h3>Phone app and notifications</h3><div class="sub">Install the Hub like an app, and get its notifications</div></div></div>
    <div class="card-body"><div class="pa-sec"><b>The app</b>${paInstallHelp()}</div><div class="pa-sec" data-pa-status="${st}"><b>Notifications</b>${notif}</div></div></div>`;
}
HOOKS.accountCards.push(paAccountCard);
// A nudge on phones that haven't installed the Hub (once dismissed, gone on this device).
function paBanner() {
  if (!S.me || !paCanUse() || S.viewAs || S.view === 'account') return '';
  let off = ''; try { off = localStorage.getItem('mpac-pa-nudge') || ''; } catch (_) {}
  if (paShowInstall() && (paIos() || paAndroid())) {
    if (off === 'no') return '';
    return `<div class="notice info pa-nudge" style="margin-bottom:16px" data-pa-nudge>${ic('bell', 17)}<div style="flex:1"><b>Get the MPAC Hub app</b> on this phone, with notifications.</div><button class="btn btn-primary btn-sm" data-act="pa-install">${ic('clq-dl', 14)} Install</button><button class="btn btn-icon btn-sm" data-act="pa-nudge-off" aria-label="Don’t show again">${ic('x', 15)}</button></div>`;
  }
  // In the installed app (or a computer that can't install): one tap to turn notifications on.
  if (paStatus() === 'off' && off !== 'all' && (paStandalone() || !(paIos() || paAndroid()))) {
    return `<div class="notice info pa-nudge" style="margin-bottom:16px" data-pa-nudge="on">${ic('bell', 17)}<div style="flex:1"><b>Turn on notifications</b> to get everything in your Hub inbox on this device.</div><button class="btn btn-primary btn-sm" data-act="pa-on">${ic('bell', 14)} Turn on</button><button class="btn btn-icon btn-sm" data-act="pa-nudge-off" data-all="1" aria-label="Don’t show again">${ic('x', 15)}</button></div>`;
  }
  return '';
}
/* ---------------- the Install button: top bar (phones), menu (computers), sign-in screen ---------------- */
// Shown until the Hub is installed: on Android and computers with Chrome or Edge the browser's own Install dialog
// opens; on an iPhone (where no website can open it) a short guide shows the two taps.
const paShowInstall = () => !paStandalone() && (!!PA.deferred || paIos() || paAndroid());
// Opened inside WhatsApp, Instagram, Facebook, TikTok…: those browsers can't install apps ("This app cannot be installed").
const paInApp = () => /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|TikTok|musical_ly|Snapchat|Twitter|; wv\)/i.test(paUa());
// The app files beside index.html (5.0): without them no browser can install the Hub. Checked once on the real site.
const PA_FILES = { checked: false, missing: [] };
// Since 6.1 each file is also checked for what it is: a site that is missing a file often answers with the Hub's page instead
// (status 200), which no browser can use. detail: [{ name, ok, why }].
async function paCheckFiles(fetcher = fetch) {
  // the icons the page's manifest names (with their ?v=), as the browser fetches them
  const man = await fetcher('/manifest.webmanifest', { cache: 'no-store' }).then(r => (r && r.ok ? r.clone().json() : null)).catch(() => null);
  const iconUrl = (size, fallback) => { const i = man && Array.isArray(man.icons) ? man.icons.find(x => x && x.sizes === size && (!x.purpose || /\bany\b/.test(x.purpose)) && typeof x.src === 'string') : null; return i ? i.src : fallback; };
  const need = [['manifest.webmanifest', '/manifest.webmanifest', 'json'], ['sw.js', '/sw.js', 'js'], ['icons/icon-192.png', iconUrl('192x192', '/icons/icon-192.png'), 'png'], ['icons/icon-512.png', iconUrl('512x512', '/icons/icon-512.png'), 'png']];
  const detail = await Promise.all(need.map(async ([name, url, kind]) => {
    try {
      const r = await fetcher(url, { cache: 'no-store' });
      if (!r.ok) return { name, ok: false, why: `not on the site (${r.status})` };
      const type = String((r.headers && r.headers.get && r.headers.get('content-type')) || '');
      if (/text\/html/i.test(type)) return { name, ok: false, why: 'the site answers with a web page instead (the file isn’t there)' };
      if (kind === 'json') {
        const j = await r.clone().json().catch(() => null);
        if (!j) return { name, ok: false, why: 'not a valid manifest' };
        const sizes = (Array.isArray(j.icons) ? j.icons : []).map(i => String(i.sizes || ''));
        if (!sizes.includes('192x192') || !sizes.includes('512x512')) return { name, ok: false, why: 'its icons are missing' };
      }
      if (kind === 'png' && type && !/image\/png/i.test(type)) return { name, ok: false, why: 'not a PNG picture' };
      // Since 6.4: also as this browser sees it (its own saved copy), and that it opens as a picture of the right size.
      if (kind === 'png' && fetcher === fetch) {
        const plain = await fetch(url).catch(() => null);
        if (!plain || !plain.ok) return { name, ok: false, why: 'this browser kept an old “not found” for it: clear the site’s data, or deploy 6.4 (new icon addresses)' };
        const px = await new Promise((res) => { const im = new Image(); im.onload = () => res(Math.min(im.naturalWidth, im.naturalHeight)); im.onerror = () => res(0); im.src = url + (url.includes('?') ? '&' : '?') + 'check=' + Date.now(); });
        if (px < 144) return { name, ok: false, why: px ? 'too small (' + px + ' px)' : 'doesn’t open as a picture' };
      }
      if (kind === 'js' && type && !/javascript/i.test(type)) return { name, ok: false, why: 'not served as JavaScript' };
      return { name, ok: true, why: '' };
    } catch (_) { return { name, ok: false, why: 'couldn’t be fetched' }; }
  }));
  PA_FILES.checked = true; PA_FILES.detail = detail; PA_FILES.missing = detail.filter(d => !d.ok).map(d => d.name).sort();
  if (typeof scheduleRender === 'function') scheduleRender();
  return PA_FILES.missing;
}
if (/^https:$/.test(location.protocol)) { if (document.readyState === 'complete') paCheckFiles(); else window.addEventListener('load', () => paCheckFiles()); }
function paCantInstall() {
  const files = PA_FILES.missing;
  openModal(`${modalHead('This copy of the Hub can’t be installed yet')}<div class="modal-body" data-pa-broken>
    <p style="margin:0 0 10px">The website is missing the app’s files, so no phone or browser can install it (they say “This app cannot be installed”).</p>
    ${isAdmin() ? `<p class="small" style="margin:0 0 8px"><b>Missing:</b> <span class="mono">${files.map(esc).join(', ')}</span></p><p class="small" style="margin:0">Deploy all of version 5 from GitHub, not just <span class="mono">index.html</span>: <span class="mono">public/manifest.webmanifest</span>, <span class="mono">public/sw.js</span> and <span class="mono">public/icons/</span> must be on the site (README: Phone app and notifications).</p>`
      : '<p class="small muted" style="margin:0">Let an Advisor know: the club needs to put the app’s files on the website.</p>'}
  </div><div class="modal-foot"><button class="btn btn-primary" data-act="close-modal">OK</button></div>`);
}
const paTopBtn = () => (paShowInstall() ? `<button class="btn btn-sm pa-top" data-act="pa-install" aria-label="Install the MPAC Hub app">${ic('clq-dl', 15)}<span>Install</span></button>` : '');
const paSideBtn = () => (paShowInstall() ? `<button class="nav-item pa-side" data-act="pa-install">${ic('clq-dl', 18)}<span>Install the app</span></button>` : '');
const paAuthBtn = () => (paShowInstall() ? `<div class="pa-auth"><button class="btn btn-ghost pa-auth-btn" data-act="pa-install">${ic('clq-dl', 16)} Install the MPAC Hub app</button><div class="small muted">Opens like an app, with notifications</div></div>` : '');
// Wait (up to ms) for Chrome to offer the install; true when it has. Chrome keeps the tap's permission for about five
// seconds, so the wait stays shorter than that and Chrome's install box can still open from the same tap.
const PA_WAIT = 3500;
function paWaitPrompt(ms) {
  return new Promise((res) => {
    if (PA.deferred) return res(true);
    let t = 0;
    const on = () => setTimeout(() => done(!!PA.deferred), 0);   // after the Hub's own listener has kept the offer
    const done = (v) => { clearTimeout(t); window.removeEventListener('beforeinstallprompt', on); res(v); };
    t = setTimeout(() => done(!!PA.deferred), ms);
    window.addEventListener('beforeinstallprompt', on);
  });
}
function paGuide(waited) {
  const step = (n, html) => `<li><span class="pa-n">${n}</span><div>${html}</div></li>`;
  const share = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  const plus = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
  const notReady = waited && !paIos() && !paInApp() ? `<div class="notice" style="margin-bottom:14px" data-pa-notready>${ic('info', 17)}<div><b>Chrome isn’t ready to install yet.</b> This happens just after the Hub opens, after pressing <b>Cancel</b> in Chrome’s install box, or if the Hub is already installed. Reload the Hub, wait a few seconds, and press <b>Install</b> again. Or use the steps below.</div></div>` : '';
  const inApp = paInApp() ? `<div class="notice" style="margin-bottom:14px" data-pa-inapp>${ic('alert', 17)}<div><b>Open the Hub in ${paIos() ? 'Safari' : 'Chrome'} first.</b> It’s open inside another app (like WhatsApp or Instagram), which can’t install apps: tap the menu (⋯ or ⋮) and choose <b>Open in ${paIos() ? 'Safari' : 'Chrome'}</b> (or open in browser).</div></div>` : '';
  const body = notReady + inApp + (paIos()
    ? `<ol class="pa-guide">${step(1, `Tap <b>Share</b> <span class="pa-ic">${share}</span> in Safari’s toolbar.`)}${step(2, `Tap <b>Add to Home Screen</b> <span class="pa-ic">${plus}</span> (scroll down if you don’t see it).`)}${step(3, 'Tap <b>Add</b>. Then open <b>MPAC Hub</b> from your Home Screen and sign in.')}</ol>
       <p class="small muted" style="margin:12px 0 0">iPhones let websites be installed only this way. Use Safari (iOS 16.4 or later).</p>`
    : `<ol class="pa-guide">${step(1, 'Tap the menu <b>⋮</b> at the top right of Chrome.')}${step(2, 'Tap <b>Install app</b> (or <b>Add to Home screen</b>).')}${step(3, 'Tap <b>Install</b>. Then open <b>MPAC Hub</b> from your home screen.')}</ol>
       <p class="small muted" style="margin:12px 0 0">If Chrome says “This app cannot be installed”: open the Hub’s own address in Chrome (not a link inside another app), wait a few seconds after it loads, and press <b>Install</b> again. If it still says so, an Advisor should press <b>Check the app files</b> in Club settings.</p>`);
  openModal(`${modalHead('Install the MPAC Hub app')}<div class="modal-body" data-pa-guide>${body}</div><div class="modal-foot">${notReady ? '<button class="btn btn-ghost" data-act="pa-reload">Reload and try again</button>' : ''}<button class="btn btn-primary" data-act="close-modal">Got it</button></div>`);
}
Object.assign(ACTS, {
  'pa-on': (d, el) => paEnable(el),
  'pa-off': (d, el) => paDisable(el),
  async 'pa-test'(d, el) {
    await withBusy(el, async () => { const r = await paSend({ type: 'test' }); toast(r && r.ok ? (r.sent ? 'Test sent: it should arrive in a few seconds' : 'Sent, but no phone of yours is signed up') : 'The sender didn’t answer. An Advisor should check the Vercel setup (README: Phone app).', !(r && r.ok)); });
  },
  async 'pa-install'() {
    if (PA_FILES.checked && PA_FILES.missing.length) return paCantInstall();   // the site lacks the app files
    // Since 6.3: on Android (and Chrome or Edge on a computer), if Chrome hasn't offered the install yet, wait a moment for
    // it ("Getting ready…") and open Chrome's install box as soon as it does, instead of showing the steps.
    if (!PA.deferred && !paIos() && !paInApp() && 'onbeforeinstallprompt' in window) {   // (inside WhatsApp etc. it never comes)
      const btns = [...document.querySelectorAll('[data-act="pa-install"]')];
      btns.forEach(b => { b.disabled = true; b.dataset.paLabel = b.innerHTML; b.innerHTML = '<span class="spinner spinner-sm"></span> Getting ready…'; });
      await paWaitPrompt(PA_WAIT);
      btns.forEach(b => { b.disabled = false; if (b.dataset.paLabel) b.innerHTML = b.dataset.paLabel; delete b.dataset.paLabel; });
    }
    if (!PA.deferred) return paGuide(true);   // iPhone, or Chrome still hasn't offered it: the steps
    const ev = PA.deferred; PA.deferred = null;
    try { await ev.prompt(); const c = await ev.userChoice; if (c && c.outcome === 'accepted') toast('Installing MPAC Hub…'); } catch (_) { paGuide(true); }
    render();
  },
  'pa-reload': () => { try { location.reload(); } catch (_) {} },
  'pa-nudge-off': (d) => { try { localStorage.setItem('mpac-pa-nudge', d.all ? 'all' : 'no'); } catch (_) {} render(); },
});

/* ---------------- Club settings (Advisors): the web push key and the switch ---------------- */
function paSettingsCard() {
  if (!isAdmin()) return '';
  const c = paCfg() || {};
  return `<div class="card" data-pa-settings><div class="card-head"><div><h3>Phone notifications</h3><div class="sub">Everything in someone’s Hub inbox also goes to their phone, once they turn it on (Account page)</div></div><span class="chip ${paOn() ? 'chip-approved' : 'chip-draft'} plain">${paOn() ? 'On' : 'Off'}</span></div>
    <form class="card-body" data-form="pa-settings" novalidate><div class="form-grid">
      <div class="field full"><label for="pa-vapid">Web push key</label><input class="input mono" id="pa-vapid" name="vapidKey" maxlength="100" value="${esc(str(c.vapidKey))}" placeholder="Firebase → Project settings → Cloud Messaging → Web Push certificates → Key pair" autocomplete="off"><span class="help">The public key pair from Firebase (about 88 letters). Not a secret.</span></div>
      <label class="check full"><input type="checkbox" name="on" ${c.on ? 'checked' : ''}> <span>Send phone notifications</span></label>
      <p class="small muted full" style="margin:0">Also needed once, outside the Hub: in Vercel, FIREBASE_SERVICE_ACCOUNT (the service account key, as JSON or base64) and CRON_SECRET (any long random text), and deploying from GitHub. See the README, “Phone app and notifications”.</p>
      <div class="form-error full" data-err hidden></div>
      <div class="full row row-wrap"><button class="btn btn-primary btn-sm" type="submit">Save</button><button type="button" class="btn btn-ghost btn-sm" data-act="pa-check">Check the setup</button><button type="button" class="btn btn-ghost btn-sm" data-act="pa-files">Check the app files</button><button type="button" class="btn btn-ghost btn-sm" data-act="pa-daily" data-dry="1">Daily reminder: who would get it</button><button type="button" class="btn btn-subtle btn-sm" data-act="pa-daily">Send it now</button></div>
      <p class="small muted full" style="margin:0">The daily reminder runs by itself every morning at 9:00 (Vercel Cron; needs CRON_SECRET in Vercel): the committee get how many unread items they have, club members get tomorrow’s events.</p>
    </div></form></div>`;
}
HOOKS.settingsCards.push(paSettingsCard);
Object.assign(FORMS, {
  async 'pa-settings'(form, fd, btn) {
    if (!isAdmin()) return formErr(form, 'Only an Advisor can change this.');
    const vapidKey = val(fd, 'vapidKey').replace(/\s+/g, ''), on = !!fd.get('on');
    if (vapidKey && !/^[A-Za-z0-9_-]{80,100}$/.test(vapidKey)) return formErr(form, 'That doesn’t look like a web push key: copy the whole Key pair from Firebase (about 88 letters and numbers).');
    if (on && !vapidKey) return formErr(form, 'Paste the web push key first.');
    await withBusy(btn, async () => {
      try { await Backend.setDoc('settings', 'push', { vapidKey, on, updatedAt: now(), updatedBy: S.me.uid, updatedByName: str(S.me.name).slice(0, 120) }); toast(on ? 'Phone notifications are on' : 'Saved'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});

/* =====================================================================
   MEMBERS' NOTIFICATIONS (since 5.2): when the committee shares something with club members (y-memberportal.js) and
   leaves "Send a phone notification to club members" ticked, /api/push sends it to every club member's phone that has
   notifications on (pushTokens with club: true). Tapping it opens the members' page it is on.
   ===================================================================== */
const paNotifyMembers = (postId) => { if (Backend.mode === 'firebase' && paOn() && postId) return paSend({ type: 'post', post: postId }); return Promise.resolve(false); };
// Opened from a members' notification (/?post=<id>): their Events or Club records page (the committee: the activity or meeting).
const PA_POST = PARAMS.get('post') || (PARAMS.get('view') === 'inbox' ? 'inbox' : '');
if (PA_POST) {
  let tries = 0;
  const t = setInterval(() => {
    if (++tries > 80) return clearInterval(t);
    if (S.boot !== 'app' || !S.me) return;
    clearInterval(t);
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (_) {}
    if (PA_POST === 'inbox') { if (!isClubMember() && !isFormer() && !isCrew()) { S.view = 'inbox'; render(); } return; }
    const kind = PA_POST.split('_')[0], ref = PA_POST.slice(kind.length + 1);
    if (typeof isClubMember === 'function' && (isClubMember() || isFormer())) { S.view = kind === 'event' || kind === 'notice' ? 'mevents' : 'mrecords'; render(); }
    else if (kind === 'event' && typeof openActivity === 'function') openActivity(ref);
    else if (typeof openMeeting === 'function') openMeeting(ref);
  }, 250);
}
// Members' Home: install the app, then one tap to turn notifications on.
function paMemberNudge() {
  if (!paClub() || S.viewAs) return '';
  let off = ''; try { off = localStorage.getItem('mpac-pa-nudge') || ''; } catch (_) {}
  if (off === 'all') return '';
  if (paShowInstall() && (paIos() || paAndroid()) && off !== 'no')
    return `<div class="notice info pa-nudge" style="margin-bottom:16px" data-pa-nudge>${ic('bell', 17)}<div style="flex:1"><b>Get the MPAC Hub app</b> and hear about new events and AGM notices.</div><button class="btn btn-primary btn-sm" data-act="pa-install">${ic('clq-dl', 14)} Install</button><button class="btn btn-icon btn-sm" data-act="pa-nudge-off" aria-label="Don’t show again">${ic('x', 15)}</button></div>`;
  if (paStatus() === 'off' && (paStandalone() || !(paIos() || paAndroid())))
    return `<div class="notice info pa-nudge" style="margin-bottom:16px" data-pa-nudge="on">${ic('bell', 17)}<div style="flex:1"><b>Turn on notifications</b> to hear when the club shares a new event, AGM notice, minutes or accounts.</div><button class="btn btn-primary btn-sm" data-act="pa-on">${ic('bell', 14)} Turn on</button><button class="btn btn-icon btn-sm" data-act="pa-nudge-off" data-all="1" aria-label="Don’t show again">${ic('x', 15)}</button></div>`;
  return '';
}

/* ---------------- 5.2: the device record, its switches, and moving 5.0–5.1 phones over ---------------- */
const paRole = () => (S.me.type === 'admin' ? 'admin' : S.me.type === 'member' ? 'committee' : 'member');
const PA_PREFS = { committee: [['inbox', 'Everything in your Hub inbox'], ['daily', 'A morning reminder when something is unread']], member: [['events', 'New events, AGM notices, minutes and accounts'], ['eventday', 'A reminder the day before an event']] };
const paPrefList = () => PA_PREFS[paRole() === 'member' ? 'member' : 'committee'];
const paPrefsDefault = () => Object.fromEntries(paPrefList().map(([k]) => [k, true]));
const paDeviceDoc = (token) => ({ uid: S.me.uid, email: str(S.me.email).toLowerCase(), token, role: paRole(), platform: paPlatform(), prefs: paPrefsDefault(), at: now(), ua: paUa().slice(0, 200) });
function paPrefsHtml() {
  const mine = paMine(); if (!mine || mine.v !== 2) return '';
  const p = mine.prefs || {};
  return `<div class="pa-prefs" data-pa-prefs>${paPrefList().map(([k, label]) => `<label class="check"><input type="checkbox" data-change="pa-pref" data-k="${k}" ${p[k] !== false ? 'checked' : ''}> <span>${esc(label)}</span></label>`).join('')}</div>`;
}
Object.assign(CHANGES, {
  async 'pa-pref'(el) {
    const mine = paMine(); if (!mine || mine.v !== 2 || !paPrefList().some(([k]) => k === el.dataset.k)) return;
    const prefs = { ...paPrefsDefault(), ...(mine.prefs || {}), [el.dataset.k]: !!el.checked };
    try { await Backend.updateDoc('pushDevices', mine.id, { prefs }); localStorage.setItem(PA_TOKEN_KEY, JSON.stringify({ ...mine, prefs })); toast('Saved for this device'); }
    catch (e) { el.checked = !el.checked; toast(friendlyError(e), true); }
  },
});
// A phone that turned notifications on in 5.0–5.1 (pushTokens) moves to pushDevices by itself.
HOOKS.watch.push(({ me }) => {
  const mine = paMine();
  if (!mine || mine.v === 2 || mine.uid !== me.uid || !(me.type === 'admin' || me.type === 'member' || me.type === 'clubmember' || (me.type === 'former' && me.clubId))) return;
  setTimeout(async () => {
    try {
      await Backend.setDoc('pushDevices', mine.id, paDeviceDoc(mine.token));
      try { await Backend.deleteDoc('pushTokens', mine.id); } catch (_) {}
      localStorage.setItem(PA_TOKEN_KEY, JSON.stringify({ ...mine, v: 2, prefs: paPrefsDefault() }));
    } catch (_) { /* tried again next time */ }
  }, 1500);
});
/* ---------------- 5.2: Advisors check the setup and run the daily reminder ---------------- */
async function paApi(path, method, body) {
  try {
    const tok = await Backend.idToken(); if (!tok) return { error: 'sign-in-required' };
    const r = await fetch(path, { method, headers: { Authorization: 'Bearer ' + tok, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return await r.json().catch(() => ({ error: 'no-answer' }));
  } catch (_) { return { error: 'no-answer' }; }
}
function paShowResult(title, rows) {
  openModal(`${modalHead(esc(title))}<div class="modal-body" data-pa-result><dl class="kv" style="margin:0">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl></div><div class="modal-foot"><button class="btn btn-primary" data-act="close-modal">OK</button></div>`);
}
const paYes = (b, yes = 'Yes', no = 'No: see the README') => (b ? `<span class="good">${ic('check', 12)} ${esc(yes)}</span>` : `<span class="bad">${esc(no)}</span>`);
const paErr = (r) => (r && r.error === 'not-configured' ? 'The sender has no service account key: add FIREBASE_SERVICE_ACCOUNT in Vercel and redeploy.' : r && r.error === 'no-answer' ? 'The sender didn’t answer: deploy from GitHub (api/ and package.json must be on the site).' : 'The sender said: ' + str(r && r.error));
Object.assign(ACTS, {
  async 'pa-check'(d, el) {
    if (Backend.mode !== 'firebase') return toast('Only on the real Hub (not the demo).', true);
    await withBusy(el, async () => {
      const r = await paApi('/api/push', 'GET');
      if (!r || !r.ok) return paShowResult('Phone notifications: setup', [['Sender', esc(paErr(r))]]);
      const c = r.configured || {}, n = r.devices || {};
      paShowResult('Phone notifications: setup', [['Sender (Vercel)', paYes(c.serviceAccount, 'Working')], ['Web push key', paYes(c.webPushKey, 'Saved')], ['Switched on', paYes(c.switchedOn)], ['Daily reminder (CRON_SECRET)', paYes(c.cronSecret, 'Set', 'Not set: the daily reminder won’t run')], ['Phones signed up', `${num(n.people)} people: ${num(n.admin)} Advisor, ${num(n.committee)} committee, ${num(n.member)} club member phone${num(n.member) === 1 ? '' : 's'}`]]);
    });
  },
  async 'pa-daily'(d, el) {
    if (Backend.mode !== 'firebase') return toast('Only on the real Hub (not the demo).', true);
    const dry = d.dry === '1';
    if (!dry && !(await confirmDialog({ title: 'Send today’s reminders now?', confirm: 'Send now', body: 'The committee get how many unread items they have (if any); club members get tomorrow’s events. It also runs by itself every morning.' }))) return;
    await withBusy(el, async () => {
      const r = await paApi('/api/daily', 'POST', { dry });
      if (!r || !r.ok) return paShowResult('Daily reminder', [['Sender', esc(paErr(r))]]);
      if (r.off) return paShowResult('Daily reminder', [['Phone notifications', 'Switched off in this card']]);
      paShowResult(dry ? 'Daily reminder: who would get it' : 'Daily reminder: sent', [['Committee and Advisors', `${num(r.committee && r.committee.people)} with something unread${dry ? '' : `, ${num(r.committee && r.committee.sent)} sent`}`], ['Club members', `${num(r.members && r.members.events)} event${num(r.members && r.members.events) === 1 ? '' : 's'} tomorrow, ${num(r.members && r.members.devices)} phones${dry ? '' : `, ${num(r.members && r.members.sent)} sent`}`]]);
    });
  },
});

/* ---------------- 6.1: why "This app cannot be installed" ---------------- */
Object.assign(ACTS, {
  async 'pa-files'(d, el) {
    if (!/^https:$/.test(location.protocol)) return toast('Only on the real Hub (its https address).', true);
    await withBusy(el, async () => {
      await paCheckFiles();
      let sw = 'Not running';
      try { const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration('/'); if (r && (r.active || r.waiting || r.installing)) sw = 'Running'; } catch (_) {}
      const rows = (PA_FILES.detail || []).map(x => [x.name, x.ok ? `<span class="good">${ic('check', 12)} On the site</span>` : `<span class="bad">${esc(x.why)}</span>`]);
      rows.push(['Background script', sw === 'Running' ? `<span class="good">${ic('check', 12)} Running</span>` : '<span class="bad">Not running yet: reload the Hub once the files are on the site</span>']);
      rows.push(['Install offered here', PA.deferred ? `<span class="good">${ic('check', 12)} Yes</span>` : paStandalone() ? 'Already installed' : '<span class="muted">Not now (normal on a computer without Chrome or Edge, or on an iPhone)</span>']);
      paShowResult('The app files on this site', rows);
      const body = document.querySelector('[data-pa-result]');
      if (body && PA_FILES.missing.length) body.insertAdjacentHTML('beforeend', `<p class="small" style="margin:12px 0 0">Phones say <b>“This app cannot be installed”</b> until these are on the site. Deploy everything from GitHub (the whole <span class="mono">mpac-hub.zip</span>), not just <span class="mono">index.html</span>: <span class="mono">public/manifest.webmanifest</span>, <span class="mono">public/sw.js</span> and the <span class="mono">public/icons/</span> folder.</p>`);
    });
  },
});
