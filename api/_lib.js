/* Shared helpers for MPAC Hub's push functions (the leading underscore keeps Vercel from turning this file into a URL).
   Needs in Vercel: FIREBASE_SERVICE_ACCOUNT (the whole service-account JSON, or the same JSON as base64);
   CRON_SECRET for the daily reminder (/api/daily). Advisors are the Hub's own (admins/{uid} in Firestore), so no
   admin list is needed here. Phones are pushDevices/{id} = { uid, email, token, role: 'admin' | 'committee' | 'member',
   platform, prefs: { inbox, daily, events, eventday }, at, ua }. */
"use strict";
let SDK = null;   // { db, messaging, auth }: Firebase Admin, or a stand-in in the tests (use())

function serviceAccount(){
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if(!raw) return null;
  let txt = String(raw).trim();
  if(txt[0] !== "{"){ try{ txt = Buffer.from(txt, "base64").toString("utf8"); }catch(e){ return null; } }
  try{ const j = JSON.parse(txt); return (j && j.private_key && j.client_email && j.project_id) ? j : null; }catch(e){ return null; }
}
function configured(){ return !!SDK || !!serviceAccount(); }
function sdk(){
  if(SDK) return SDK;
  const { initializeApp, getApps, cert } = require("firebase-admin/app");
  if(!getApps().length){
    const sa = serviceAccount(); if(!sa) throw Object.assign(new Error("FIREBASE_SERVICE_ACCOUNT is missing or not valid JSON"), { code: "no-credentials" });
    initializeApp({ credential: cert(sa) });
  }
  SDK = { db: require("firebase-admin/firestore").getFirestore(), messaging: require("firebase-admin/messaging").getMessaging(), auth: require("firebase-admin/auth").getAuth() };
  return SDK;
}
function use(fake){ SDK = fake; }   // tests only
function db(){ return sdk().db; }
function messaging(){ return sdk().messaging; }
// The caller, from their Firebase ID token: { uid, email, verified, name, admin, role, memberName, adminName } (role = their committee position, or '').
async function verify(req){
  const h = String((req.headers && (req.headers.authorization || req.headers.Authorization)) || "");
  const m = /^Bearer\s+(.+)$/i.exec(h); if(!m) return null;
  let d;
  try{ d = await sdk().auth.verifyIdToken(m[1]); }catch(e){ return null; }
  const uid = String(d.uid || ""); if(!uid) return null;
  const [a, mem] = await Promise.all([db().collection("admins").doc(uid).get(), db().collection("members").doc(uid).get()]);
  return { uid, email: String(d.email || "").toLowerCase(), verified: d.email_verified === true, name: String(d.name || "").trim(), admin: !!a.exists, role: mem.exists ? String((mem.data() || {}).role || "") : "", memberName: mem.exists ? String((mem.data() || {}).name || "") : "", adminName: a.exists ? String((a.data() || {}).name || "") : "" };
}
function clean(s, max){ return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max); }
function safeUrl(u, fallback){
  const s = String(u || "").trim();
  return /^[a-z0-9._\-\/]{1,80}(\?[a-z0-9=&%._\-]{0,120})?(#[a-z0-9_\-]{0,40})?$/i.test(s) && s.indexOf("..") < 0 && s.indexOf("//") < 0 ? s : fallback;
}
function chunk(a, n){ const o = []; for(let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; }
const DEAD = ["messaging/registration-token-not-registered", "messaging/invalid-registration-token", "messaging/invalid-argument"];
const keep = (x, prefKey) => typeof x.token === "string" && x.token && (!prefKey || !x.prefs || x.prefs[prefKey] !== false);

// phones of these people (uids) that have this switch on (a missing switch counts as on)
async function devicesByUid(uids, prefKey){
  const out = [];
  for(const part of chunk([...new Set(uids)].filter(Boolean), 30)){
    const snap = await db().collection("pushDevices").where("uid", "in", part).get();
    snap.forEach((doc) => { const x = doc.data() || {}; if(keep(x, prefKey)) out.push({ id: doc.id, token: x.token, uid: x.uid }); });
  }
  return out;
}
// phones of everyone with this role ('admin' | 'committee' | 'member') that have this switch on
async function devicesByRole(role, prefKey){
  const out = [];
  const snap = await db().collection("pushDevices").where("role", "==", role).get();
  snap.forEach((doc) => { const x = doc.data() || {}; if(keep(x, prefKey)) out.push({ id: doc.id, token: x.token, uid: x.uid }); });
  return out;
}
// send one data-only message to many phones (the Hub's sw.js shows it); dead tokens are removed. Returns { sent, failed, removed }
async function sendToDevices(devs, msg){
  const seen = {}; const list = devs.filter((x) => (seen[x.token] ? false : (seen[x.token] = 1)));
  let sent = 0, failed = 0, removed = 0;
  for(const part of chunk(list, 500)){
    const resp = await messaging().sendEachForMulticast({
      tokens: part.map((x) => x.token),
      data: { title: msg.title, body: msg.body, url: msg.url, type: msg.type, tag: msg.tag || msg.type },
      webpush: { headers: { Urgency: "high", TTL: "86400" } }
    });
    sent += resp.successCount; failed += resp.failureCount;
    const dead = [];
    resp.responses.forEach((r, i) => { if(!r.success && r.error && DEAD.indexOf(r.error.code) >= 0) dead.push(part[i].id); });
    for(const id of dead){ try{ await db().collection("pushDevices").doc(id).delete(); removed++; }catch(e){} }
  }
  return { sent, failed, removed };
}
function readBody(req){ let b = req.body; if(typeof b === "string"){ try{ b = JSON.parse(b); }catch(e){ b = {}; } } return (b && typeof b === "object") ? b : {}; }
function send(res, code, obj){ res.statusCode = code; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(obj)); }
const myDate = (days = 0) => new Date(Date.now() + 8 * 3600000 + days * 864e5).toISOString().slice(0, 10);   // Malaysia date
module.exports = { serviceAccount, configured, use, db, messaging, verify, clean, safeUrl, chunk, devicesByUid, devicesByRole, sendToDevices, readBody, send, myDate, DEAD };
