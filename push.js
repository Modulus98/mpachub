/* MPAC Hub phone notifications sender (since 5.0) — a Vercel function at /api/push.
   The Hub calls it right after it writes notifications (in-app inbox). It sends each one to the phones of the people it is
   for, and only if: the caller is signed in (Firebase ID token), the notification exists, the caller wrote it, it is recent
   and hasn't been sent before. So it can't be used to message anyone with anything else.
   Needs the Vercel environment variable FIREBASE_SERVICE_ACCOUNT: the Firebase service account key (JSON), which must
   never be put in the Hub's files or in GitHub.
   POST { ids: [notification ids] }  or  { test: true } (a test to the caller's own phones). */
const MAX_IDS = 50, MAX_AGE = 10 * 60 * 1000, CHUNK = 30;
const BAD_TOKEN = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument'];

function makeHandler(admin) {
  const db = admin.firestore();
  const tokensFor = async (uids) => {
    const out = [];
    for (let i = 0; i < uids.length; i += CHUNK) {
      const snap = await db.collection('pushTokens').where('uid', 'in', uids.slice(i, i + CHUNK)).get();
      snap.forEach((d) => { const t = d.data(); if (t && typeof t.token === 'string' && t.token) out.push({ id: d.id, token: t.token }); });
    }
    return out;
  };
  const send = async (list, msg) => {
    if (!list.length) return 0;
    const r = await admin.messaging().sendEachForMulticast({ tokens: list.map((t) => t.token), ...msg });
    const dead = [];
    r.responses.forEach((x, i) => { if (!x.success && x.error && BAD_TOKEN.includes(x.error.code)) dead.push(list[i].id); });
    await Promise.all(dead.map((id) => db.collection('pushTokens').doc(id).delete().catch(() => {})));
    return r.successCount;
  };
  const message = (n, id, origin) => ({
    notification: { title: String(n.title || 'MPAC Hub').slice(0, 140), body: String(n.body || '').slice(0, 180) },
    data: { id: String(id), view: String(n.view || ''), refId: String(n.refId || '') },
    webpush: { notification: { icon: '/icons/icon-192.png', badge: '/icons/badge-72.png', tag: String(id) }, fcmOptions: { link: `${origin}/?note=${encodeURIComponent(id)}` } },
  });
  return async function handler(req, res) {
    const reply = (code, body) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST') return reply(405, { error: 'POST only' });
    const auth = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || '');
    const m = /^Bearer (.+)$/.exec(auth);
    if (!m) return reply(401, { error: 'sign in first' });
    let uid;
    try { uid = (await admin.auth().verifyIdToken(m[1])).uid; } catch (_) { return reply(401, { error: 'sign in again' }); }
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (_) { body = {}; } }
    body = body || {};
    const host = String((req.headers && req.headers.host) || '');
    const origin = /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `https://${host}` : '';
    if (body.test === true) {
      const sent = await send(await tokensFor([uid]), message({ title: 'MPAC Hub', body: 'Phone notifications are working on this device.' }, 'test-' + Date.now(), origin));
      return reply(200, { ok: true, sent });
    }
    const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x)) : [];
    if (!ids.length || ids.length > MAX_IDS) return reply(400, { error: `1 to ${MAX_IDS} notification ids` });
    let admins = null, sent = 0, skipped = 0;
    for (const id of [...new Set(ids)]) {
      const ref = db.collection('notifications').doc(id);
      // Claim it (pushedAt) in a transaction, so two calls never send the same one twice.
      const n = await db.runTransaction(async (t) => {
        const s = await t.get(ref);
        if (!s.exists) return null;
        const d = s.data();
        if (!d || !d.from || d.from.uid !== uid || d.pushedAt || !(Date.now() - Number(d.at || 0) < MAX_AGE)) return null;
        t.update(ref, { pushedAt: Date.now() });
        return d;
      });
      if (!n) { skipped++; continue; }
      let to = [n.to];
      if (n.to === 'admins') { if (!admins) admins = (await db.collection('admins').get()).docs.map((d) => d.id); to = admins; }
      to = to.filter((x) => typeof x === 'string' && x && x !== uid);
      sent += await send(await tokensFor(to), message(n, id, origin));
    }
    return reply(200, { ok: true, sent, skipped });
  };
}

module.exports = async function (req, res) {
  const admin = require('firebase-admin');
  if (!admin.apps.length) {
    let key = null;
    try { key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || ''); } catch (_) { key = null; }
    if (!key) { res.statusCode = 503; res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ error: 'FIREBASE_SERVICE_ACCOUNT is not set in Vercel' })); }
    admin.initializeApp({ credential: admin.credential.cert(key) });
  }
  return makeHandler(admin)(req, res);
};
module.exports.makeHandler = makeHandler;
