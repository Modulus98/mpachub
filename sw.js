/* MPAC Hub service worker (since 5.0): lets the Hub be installed as an app, shows phone notifications while the app is
   closed, and keeps the last copy of the Hub for when the phone is offline.
   Registered by the Hub as /sw.js?cfg=<Firebase web config>&sdk=<version> (y5-phoneapp.js). */
const CACHE = 'mpac-hub-page';
const Q = new URL(self.location).searchParams;
let cfg = null, FCM = false;
try { cfg = JSON.parse(Q.get('cfg') || 'null'); } catch (_) { cfg = null; }
const SDK = /^[0-9.]{3,12}$/.test(Q.get('sdk') || '') ? Q.get('sdk') : '10.14.1';
if (cfg && cfg.apiKey && cfg.messagingSenderId) {
  try {
    importScripts(`https://www.gstatic.com/firebasejs/${SDK}/firebase-app-compat.js`, `https://www.gstatic.com/firebasejs/${SDK}/firebase-messaging-compat.js`);
    firebase.initializeApp(cfg);
    // Messages are data only (api/_lib.js sendToDevices: title, body, url, type, tag): this worker shows them.
    firebase.messaging().onBackgroundMessage((p) => show((p && p.data) || {}));
    FCM = true;
  } catch (_) { /* no Firebase here: the plain push handler below still shows them */ }
}
function show(d) {
  if (!d || !d.title) return undefined;
  return self.registration.showNotification(String(d.title).slice(0, 80), { body: String(d.body || '').slice(0, 200), icon: '/icons/icon-192.png?v=64', badge: '/icons/badge-72.png?v=64', tag: String(d.tag || d.type || 'mpac'), data: { url: String(d.url || '/') } });
}
if (!FCM) self.addEventListener('push', (e) => {
  let d = {}; try { const j = e.data ? e.data.json() : {}; d = j.data || j; } catch (_) { d = {}; }
  e.waitUntil(show(d.title ? d : { title: 'MPAC Hub', body: 'You have something new in the Hub.', url: '/' }) || Promise.resolve());
});
// Tapping a notification opens the Hub at its link (the page it is about), in the open app if there is one.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const raw = (e.notification.data && e.notification.data.url) || '/';
  const url = new URL(/^\/(?!\/)/.test(raw) ? raw : '/', self.location.origin).href;   // only the Hub's own pages
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (new URL(c.url).origin === self.location.origin && 'focus' in c) { if ('navigate' in c) c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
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
