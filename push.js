/* POST /api/push   Authorization: Bearer <Firebase ID token>   body: { type, ... }
   types:  test                (to your own phones)
           inbox { ids }       (notifications you just wrote in the Hub, to their recipients' phones; each once, within 10 minutes)
           post  { post }      (something shared with club members: an event, an AGM notice, minutes or accounts;
                                from someone allowed to share it; at most once an hour per post)
   GET  /api/push   (Advisors) setup check: which settings exist and how many phones are registered. Never returns a secret. */
"use strict";
const L = require("./_lib");
const MAX_IDS = 50, MAX_AGE = 10 * 60 * 1000, POST_GAP = 60 * 60 * 1000;
// Who may share which kind with members (the Hub's y-memberportal.js MP_WRITERS; Advisors any).
const MP_WRITERS = { event: ["President", "Vice President", "Secretary", "Publicity Exco"], notice: ["President", "Vice President", "Secretary"], minutes: ["President", "Vice President", "Secretary"], accounts: ["Treasurer"] };
const POST_TITLE = { event: "New event", notice: "Notice of meeting", minutes: "Minutes shared", accounts: "Accounts shared" };

module.exports = async function handler(req, res){
  try{
    if(!L.configured()) return L.send(res, 500, { error: "not-configured" });
    const who = await L.verify(req);
    if(!who) return L.send(res, 401, { error: "sign-in-required" });
    const d = L.db();

    if(req.method === "GET"){
      if(!who.admin) return L.send(res, 403, { error: "admin-only" });
      const snap = await d.collection("pushDevices").get(); const n = { admin: 0, committee: 0, member: 0 }; const people = {};
      snap.forEach((x) => { const v = x.data() || {}; if(n[v.role] !== undefined) n[v.role]++; people[v.uid] = 1; });
      const ps = await d.collection("settings").doc("push").get(); const p = ps.exists ? ps.data() || {} : {};
      return L.send(res, 200, { ok: true, configured: { serviceAccount: true, cronSecret: !!process.env.CRON_SECRET, webPushKey: !!p.vapidKey, switchedOn: !!p.on }, devices: { ...n, people: Object.keys(people).length } });
    }
    if(req.method !== "POST") return L.send(res, 405, { error: "method-not-allowed" });
    const b = L.readBody(req), type = String(b.type || "");

    if(type === "test"){
      const devs = await L.devicesByUid([who.uid], null);
      if(!devs.length) return L.send(res, 200, { ok: true, sent: 0, devices: 0 });
      const r = await L.sendToDevices(devs, { title: "Test notification", body: "It works. You will see the MPAC Hub's notifications like this.", url: "/", type: "test", tag: "test" });
      return L.send(res, 200, { ok: true, devices: devs.length, sent: r.sent, failed: r.failed, removed: r.removed });
    }

    if(type === "inbox"){
      const ids = Array.isArray(b.ids) ? b.ids.filter((x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(x)) : [];
      if(!ids.length || ids.length > MAX_IDS) return L.send(res, 400, { error: "bad-ids" });
      let admins = null, sent = 0, skipped = 0, devices = 0;
      for(const id of [...new Set(ids)]){
        const ref = d.collection("notifications").doc(id);
        // claim it (pushedAt) in a transaction, so two calls never send the same one twice
        const n = await d.runTransaction(async (t) => {
          const s = await t.get(ref); if(!s.exists) return null;
          const x = s.data() || {};
          if(!x.from || x.from.uid !== who.uid || x.pushedAt || !(Date.now() - Number(x.at || 0) < MAX_AGE)) return null;
          t.update(ref, { pushedAt: Date.now() }); return x;
        });
        if(!n){ skipped++; continue; }
        let to = [n.to];
        if(n.to === "admins"){ if(!admins) admins = (await d.collection("admins").get()).docs.map((x) => x.id); to = admins; }
        const devs = await L.devicesByUid(to.filter((u) => typeof u === "string" && u && u !== who.uid), "inbox");
        devices += devs.length;
        if(devs.length) sent += (await L.sendToDevices(devs, { title: L.clean(n.title, 60) || "MPAC Hub", body: L.clean(n.body, 160) || "Open the MPAC Hub to see it.", url: L.safeUrl("/?note=" + id, "/"), type: "inbox", tag: "note-" + id })).sent;
      }
      return L.send(res, 200, { ok: true, devices, sent, skipped });
    }

    if(type === "post"){
      const pid = String(b.post || "");
      if(!/^(event|notice|minutes|accounts)_[A-Za-z0-9_-]{1,128}$/.test(pid)) return L.send(res, 400, { error: "bad-post" });
      const kind = pid.split("_")[0];
      if(!who.admin && MP_WRITERS[kind].indexOf(who.role) < 0) return L.send(res, 403, { error: "not-allowed" });
      const ref = d.collection("memberPosts").doc(pid);
      const p = await d.runTransaction(async (t) => {
        const s = await t.get(ref); if(!s.exists) return null;
        const x = s.data() || {};
        if(x.notifiedAt && Date.now() - Number(x.notifiedAt) < POST_GAP) return null;
        t.update(ref, { notifiedAt: Date.now() }); return x;
      });
      if(!p) return L.send(res, 200, { ok: true, sent: 0, skipped: 1 });
      const devs = (await L.devicesByRole("member", "events")).filter((x) => x.uid !== who.uid);
      if(!devs.length) return L.send(res, 200, { ok: true, sent: 0, devices: 0 });
      const when = [p.date ? String(p.date) : "", L.clean(p.venue, 60)].filter(Boolean).join(" · ");
      const r = await L.sendToDevices(devs, { title: L.clean(POST_TITLE[kind] + ": " + (p.title || ""), 60), body: when || "Open the MPAC Hub to see it.", url: L.safeUrl("/?post=" + pid, "/"), type: "post", tag: pid });
      return L.send(res, 200, { ok: true, devices: devs.length, sent: r.sent, failed: r.failed, removed: r.removed });
    }
    return L.send(res, 400, { error: "unknown-type" });
  }catch(e){
    return L.send(res, 500, { error: e && e.code === "no-credentials" ? "not-configured" : "server-error" });
  }
};
