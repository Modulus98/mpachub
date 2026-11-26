/* MPAC Hub service worker (since 5.0): lets the Hub be installed as an app, shows phone notifications while the app is
   closed, and keeps the last copy of the Hub for when the phone is offline.
   Registered by the Hub as /sw.js?cfg=<Firebase web config>&sdk=<version> (y5-phoneapp.js). */
const CACHE = 'mpac-hub-page';
const Q = new URL(self.location).searchParams;
let cfg = null;
try { cfg = JSON.parse(Q.get('cfg') || 'null'); } catch (_) { cfg = null; }
const SDK = /^[0-9.]{3,12}$/.test(Q.get('sdk') || '') ? Q.get('sdk') : '10.14.1';
if (cfg && cfg.apiKey && cfg.messagingSenderId) {
  try {
    importScripts(`https://www.gstatic.com/firebasejs/${SDK}/firebase-app-compat.js`, `https://www.gstatic.com/firebasejs/${SDK}/firebase-messaging-compat.js`);
    firebase.initializeApp(cfg);
    // Messages carry a "notification" part (api/push.js): Firebase shows it while the app is closed, and tapping it opens
    // the link it carries (/?note=<id>), which the Hub turns into the notification's page.
    firebase.messaging();
  } catch (_) { /* no phone notifications; the app still installs and opens */ }
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
// The Hub's page: from the network first (so a new version shows at once), the last copy when offline.
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || r.mode !== 'navigate' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(fetch(r).then((res) => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('/', copy)).catch(() => {}); }
    return res;
  }).catch(() => caches.open(CACHE).then((c) => c.match('/')).then((m) => m || Response.error())));
});
