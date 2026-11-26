/* GET /api/daily   run once a day by Vercel Cron (see vercel.json; Authorization: Bearer <CRON_SECRET>)
   POST /api/daily  (Advisors, with a Firebase ID token)  body { dry: true } counts who would get it, otherwise sends now.
   Committee and Advisors: how many unread notifications wait in their Hub inbox (only if some do; switch "daily").
   Club members: the events and general meetings shared with them that are tomorrow (switch "eventday"). */
"use strict";
const L = require("./_lib");

async function unreadFor(d, uid, isAdmin, adminNotes){
  const mine = await d.collection("notifications").where("to", "==", uid).where("read", "==", false).get();
  let n = mine.size;
  if(isAdmin) n += adminNotes.filter((x) => !(Array.isArray(x.readBy) && x.readBy.indexOf(uid) >= 0)).length;
  return n;
}

module.exports = async function handler(req, res){
  try{
    if(!L.configured()) return L.send(res, 500, { error: "not-configured" });
    let dry = false;
    if(req.method === "GET"){
      const secret = process.env.CRON_SECRET;
      if(!secret || String(req.headers.authorization || "") !== "Bearer " + secret) return L.send(res, 401, { error: "unauthorized" });
    }else if(req.method === "POST"){
      const who = await L.verify(req); if(!who) return L.send(res, 401, { error: "sign-in-required" }); if(!who.admin) return L.send(res, 403, { error: "admin-only" });
      dry = L.readBody(req).dry === true;
    }else return L.send(res, 405, { error: "method-not-allowed" });
    const d = L.db();
    const ps = await d.collection("settings").doc("push").get();
    if(!ps.exists || !(ps.data() || {}).on) return L.send(res, 200, { ok: true, off: true, sent: 0 });

    // 1. the committee and the Advisors: unread in their inbox
    const staff = [...(await L.devicesByRole("admin", "daily")).map((x) => ({ ...x, admin: true })), ...(await L.devicesByRole("committee", "daily"))];
    const since = Date.now() - 30 * 864e5;
    const adminNotes = []; (await d.collection("notifications").where("to", "==", "admins").where("read", "==", false).get()).forEach((x) => { const v = x.data() || {}; if(Number(v.at || 0) >= since) adminNotes.push(v); });
    const byUid = {}; staff.forEach((x) => { (byUid[x.uid] = byUid[x.uid] || { admin: !!x.admin, devs: [] }).devs.push(x); });
    let staffPeople = 0, staffSent = 0;
    for(const uid of Object.keys(byUid)){
      const n = await unreadFor(d, uid, byUid[uid].admin, adminNotes);
      if(!n) continue;
      staffPeople++;
      if(!dry) staffSent += (await L.sendToDevices(byUid[uid].devs, { title: n === 1 ? "1 unread in the MPAC Hub" : n + " unread in the MPAC Hub", body: "Approvals, returns and other things are waiting for you.", url: "/?view=inbox", type: "daily", tag: "daily" })).sent;
    }

    // 2. club members: what is on tomorrow
    const tomorrow = L.myDate(1), events = [];
    (await d.collection("memberPosts").where("date", "==", tomorrow).get()).forEach((x) => { const v = x.data() || {}; if(v.kind === "event" || v.kind === "notice") events.push({ id: x.id, ...v }); });
    let memberDevices = 0, memberSent = 0;
    if(events.length){
      const devs = await L.devicesByRole("member", "eventday"); memberDevices = devs.length;
      const e = events.sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")))[0];
      const body = [e.time ? String(e.time) : "", L.clean(e.venue, 60)].filter(Boolean).join(" · ") + (events.length > 1 ? " (and " + (events.length - 1) + " more)" : "");
      if(!dry && devs.length) memberSent = (await L.sendToDevices(devs, { title: L.clean("Tomorrow: " + (e.title || ""), 60), body: body || "Open the MPAC Hub to see it.", url: L.safeUrl(events.length === 1 ? "/?post=" + e.id : "/", "/"), type: "eventday", tag: "eventday-" + tomorrow })).sent;
    }
    return L.send(res, 200, { ok: true, dry, committee: { people: staffPeople, sent: staffSent }, members: { events: events.length, devices: memberDevices, sent: memberSent } });
  }catch(e){
    return L.send(res, 500, { error: e && e.code === "no-credentials" ? "not-configured" : "server-error" });
  }
};
