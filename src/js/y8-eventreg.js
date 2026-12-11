/* =====================================================================
   EVENT REGISTRATION (module "er", since 6.0)
   When the committee shares an event with members (y-memberportal.js), it can take registrations:
   - CLUB MEMBERS register in the Hub (members' pages), with their details from the list, and see their benefits: a lower
     fee or free, seats kept for members, members-only events, and freebies (written by the committee).
   - NON-MEMBERS register on a public page (?reg=<id>, link or QR, no account): name, student ID, email, phone, college or
     organisation, and "I'd like to join the club too". They get a ticket code to show at the door.
   - FEES per event (members / non-members, 0 = free); paid at the door, or online with a payment reference the committee
     checks. The committee marks who paid and who arrived, adds those who want to join to Club members, and downloads the list.
     publicEvents/{pid}  (pid: a random id, the public link)  = { postId, title, date, time, endTime, venue, about, open,
         membersOnly, closesAt (ms, 0 = no closing), cap (0 = no limit), reserved (seats kept for members), memberFee, guestFee,
         pay: '' | 'door' | 'online', payInfo, perks, n (registered), m (members), g (non-members), last, updatedAt, lastEditedBy }
         Anyone may read one by its id; registering adds 1 to the counts in the same write, which is how the rules enforce
         the limit, the members' seats and members-only.
     regs/{pid}/list/{rid}  rid 'm_' + clubMembers id (a member) or 'g_' + student ID in capitals (a non-member)
         member: { kind: 'member', memberId, name, sid, fee, paid, ticket, at }
         guest:  { kind: 'guest', name, sid, email, phone, org, join, fee, payRef, paid, ticket, at }
         + paidAt, paidBy, arrived, arrivedAt, note (the committee)
     memberPosts/{event_…}.reg = { on, pubId }
   Rules: src/rules/65d-eventreg.rules.
   ===================================================================== */
const ER_TICKET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const erTicket = () => { const b = new Uint32Array(6); crypto.getRandomValues(b); return [...b].map(x => ER_TICKET[x % ER_TICKET.length]).join(''); };
const erMoney = (n) => (num(n) > 0 ? `RM${num(n) % 1 ? num(n).toFixed(2) : num(n)}` : 'Free');
const erPe = (pid) => (S.data.erPe || {})[pid] || null;
const erPostReg = (p) => (p && p.kind === 'event' && p.reg && p.reg.on && p.reg.pubId ? p.reg.pubId : '');
const erIsOpen = (pe) => !!pe && pe.open === true && (!num(pe.closesAt) || Date.now() < num(pe.closesAt));
const erLeft = (pe, guest) => (num(pe.cap) ? Math.max(0, (guest ? num(pe.cap) - num(pe.reserved) - num(pe.g) : num(pe.cap) - num(pe.n))) : Infinity);
function erBenefits(pe) {
  const out = [];
  if (num(pe.memberFee) < num(pe.guestFee)) out.push(num(pe.memberFee) ? `Members pay ${erMoney(pe.memberFee)} (non-members ${erMoney(pe.guestFee)})` : `Free for members (non-members ${erMoney(pe.guestFee)})`);
  if (num(pe.reserved)) out.push(`${num(pe.reserved)} seats kept for members`);
  if (pe.membersOnly) out.push('For club members only');
  if (str(pe.perks).trim()) out.push(str(pe.perks).trim());
  return out;
}

/* ---------------- data: the public records of shared events, and a member's own registrations ---------------- */
HOOKS.data.erPe = () => ({});
HOOKS.data.erMine = () => ({});
const ER_W = {};
function erStop() { Object.keys(ER_W).forEach(k => { try { ER_W[k](); } catch (_) {} delete ER_W[k]; }); }
function erSync() {
  if (!S.me) return;
  const want = new Set(arr(S.data.memberPosts).map(erPostReg).filter(Boolean));
  Object.keys(ER_W).forEach(k => { if (!want.has(k.slice(2))) { try { ER_W[k](); } catch (_) {} delete ER_W[k]; } });
  want.forEach(pid => {
    if (!ER_W['p:' + pid]) ER_W['p:' + pid] = Backend.watchDoc('publicEvents', pid, (d) => { S.data.erPe[pid] = d || null; scheduleRender(); }, () => {});
    if (S.me.clubId && S.me.type !== 'admin' && S.me.type !== 'member' && !ER_W['m:' + pid]) ER_W['m:' + pid] = Backend.watchDoc(`regs/${pid}/list`, 'm_' + S.me.clubId, (d) => { S.data.erMine[pid] = d || null; scheduleRender(); }, () => {});
  });
}
// Follows the shared posts: y-memberportal.js passes mpRsvpSync as memberPosts' after-load step, for everyone who reads them.
if (typeof mpRsvpSync === 'function') { const _mpRs = mpRsvpSync; mpRsvpSync = function (list) { _mpRs(list); erSync(); }; }
HOOKS.watch.push(() => { watchers.push(erStop); });
if (typeof mpWatch === 'function') { const _mpWatch = mpWatch; mpWatch = function (ctx) { _mpWatch(ctx); watchers.push(erStop); }; }

/* ---------------- the share form (committee): registration settings ---------------- */
function erShareFields(refId) {
  const old = typeof mpPost === 'function' ? mpPost('event', refId) : null, pe = old && erPostReg(old) ? erPe(old.reg.pubId) || {} : {};
  const on = !!(old && old.reg && old.reg.on), closes = num(pe.closesAt) ? new Date(num(pe.closesAt) - 864e5 + 8 * 3600000).toISOString().slice(0, 10) : '';
  return `<div class="full er-box" data-er-share>
    <label class="check"><input type="checkbox" name="er_on" ${on ? 'checked' : ''}> <span><b>Take registrations</b>: members in the Hub, non-members by a link or QR</span></label>
    <div class="form-grid" style="margin-top:10px">
      <div class="field"><label for="er-mfee">Members’ fee (RM)</label><input class="input" id="er-mfee" name="er_mfee" type="number" min="0" step="0.5" value="${esc(String(num(pe.memberFee) || 0))}"><span class="help">0 = free</span></div>
      <div class="field"><label for="er-gfee">Non-members’ fee (RM)</label><input class="input" id="er-gfee" name="er_gfee" type="number" min="0" step="0.5" value="${esc(String(num(pe.guestFee) || 0))}"></div>
      <div class="field"><label for="er-pay">How they pay</label><select class="input" id="er-pay" name="er_pay"><option value="door" ${pe.pay !== 'online' ? 'selected' : ''}>At the door</option><option value="online" ${pe.pay === 'online' ? 'selected' : ''}>Online, then give the reference</option></select></div>
      <div class="field"><label for="er-cap">Places</label><input class="input" id="er-cap" name="er_cap" type="number" min="0" step="1" value="${esc(String(num(pe.cap) || 0))}"><span class="help">0 = no limit</span></div>
      <div class="field"><label for="er-res">Seats kept for members</label><input class="input" id="er-res" name="er_res" type="number" min="0" step="1" value="${esc(String(num(pe.reserved) || 0))}"><span class="help">Non-members can’t take these</span></div>
      <div class="field"><label for="er-close">Registration closes</label><input class="input" id="er-close" name="er_close" type="date" value="${esc(closes)}"><span class="help">At the end of that day. Empty: when you close it</span></div>
      <div class="field full"><label for="er-payinfo">Payment details (online)</label><input class="input" id="er-payinfo" name="er_payinfo" maxlength="300" value="${esc(str(pe.payInfo))}" placeholder="e.g. DuitNow / bank: account name and number"></div>
      <div class="field full"><label for="er-perks">Members’ benefits and freebies</label><input class="input" id="er-perks" name="er_perks" maxlength="300" value="${esc(str(pe.perks))}" placeholder="e.g. Free T-shirt and snacks for members; front-row seats"></div>
      <label class="check full"><input type="checkbox" name="er_mo" ${pe.membersOnly ? 'checked' : ''}> <span>For club members only (no non-member registration)</span></label>
    </div></div>`;
}
// Read and check the settings. Returns { on, pubId, pe } or { err }.
function erFromForm(fd, old) {
  const on = !!fd.get('er_on'), oldPid = old && old.reg && old.reg.pubId ? old.reg.pubId : '';
  if (!on && !oldPid) return { on: false, pubId: '', pe: null };
  const n = (k, max) => { const v = Number(val(fd, k) || 0); return isFinite(v) && v >= 0 ? Math.min(v, max) : -1; };
  const memberFee = n('er_mfee', 10000), guestFee = n('er_gfee', 10000), cap = Math.floor(n('er_cap', 5000)), reserved = Math.floor(n('er_res', 5000));
  if ([memberFee, guestFee, cap, reserved].some(x => x < 0)) return { err: 'Check the fees and numbers: they can’t be negative.' };
  if (cap && reserved > cap) return { err: 'Seats kept for members can’t be more than the places.' };
  const pay = val(fd, 'er_pay') === 'online' ? 'online' : 'door', payInfo = val(fd, 'er_payinfo').replace(/\s+/g, ' ').slice(0, 300);
  if (on && pay === 'online' && (memberFee > 0 || guestFee > 0) && !payInfo) return { err: 'Add the payment details, so people know where to pay online.' };
  const close = val(fd, 'er_close');
  const closesAt = /^\d{4}-\d{2}-\d{2}$/.test(close) ? Date.parse(close + 'T00:00:00+08:00') + 864e5 : 0;   // the end of that day, Malaysia
  return { on, pubId: oldPid || clqRand(16), pe: { open: on, membersOnly: !!fd.get('er_mo'), closesAt, cap, reserved, memberFee, guestFee, pay, payInfo, perks: val(fd, 'er_perks').replace(/\s+/g, ' ').slice(0, 300) } };
}
// Written after the post (y-memberportal.js mp-share): the public record, created with zero counts or updated in place.
async function erSave(reg, data) {
  if (!reg || !reg.pubId || !reg.pe) return;
  const base = { postId: data.kind + '_' + data.refId, title: data.title, date: data.date, time: data.time, endTime: data.endTime, venue: data.venue, about: str(data.body).slice(0, 600), ...reg.pe, updatedAt: now(), lastEditedBy: S.me.uid };
  if (erPe(reg.pubId) || await Backend.getDoc('publicEvents', reg.pubId)) await Backend.updateDoc('publicEvents', reg.pubId, base);
  else await Backend.setDoc('publicEvents', reg.pubId, { ...base, n: 0, m: 0, g: 0, last: '' });
}

/* ---------------- a member registers (members' pages) ---------------- */
function erMemberCtl(p) {
  const pid = erPostReg(p); if (!pid || !mpMine()) return '';
  const pe = erPe(pid); if (!pe) return '';
  const mine = S.viewAs ? null : (S.data.erMine || {})[pid], open = erIsOpen(pe), left = erLeft(pe, false);
  const ben = erBenefits(pe);
  const head = `<div class="er-mem" data-er-mem="${esc(pid)}"><div class="er-fees"><span><b>Members:</b> ${erMoney(pe.memberFee)}</span>${pe.membersOnly ? '' : `<span><b>Non-members:</b> ${erMoney(pe.guestFee)}</span>`}${num(pe.cap) ? `<span>${left === Infinity ? '' : left + ' of ' + num(pe.cap) + ' places left'}</span>` : ''}${num(pe.closesAt) ? `<span>Closes ${esc(fmtDate(new Date(num(pe.closesAt) - 864e5 + 8 * 3600000).toISOString().slice(0, 10)))}</span>` : ''}</div>
    ${ben.length ? `<div class="er-ben">${ben.map(b => `<span class="er-chip">${ic('star', 12)} ${esc(b)}</span>`).join('')}</div>` : ''}`;
  if (mine) return head + `<div class="mp-rsvp"><span class="chip chip-approved plain">${ic('check', 12)} Registered · ticket ${esc(mine.ticket)}</span>${num(mine.fee) ? `<span class="small">${mine.paid ? 'Paid' : `To pay: ${erMoney(mine.fee)}${pe.pay === 'online' ? ' online' : ' at the door'}`}</span>` : ''}${open ? `<button class="link-btn small" data-act="er-cancel" data-pid="${esc(pid)}">Cancel</button>` : ''}</div>${!mine.paid && num(mine.fee) && pe.pay === 'online' && pe.payInfo ? `<div class="small muted">Pay to: ${esc(pe.payInfo)}</div>` : ''}</div>`;
  if (!open) return head + '<div class="small muted" style="margin-top:8px">Registration is closed.</div></div>';
  if (left <= 0) return head + '<div class="small muted" style="margin-top:8px">Full.</div></div>';
  return head + `<div class="mp-rsvp"><button class="btn btn-primary btn-sm" data-act="er-join" data-pid="${esc(pid)}">${ic('check', 14)} Register</button>${num(pe.memberFee) ? `<span class="small muted">${erMoney(pe.memberFee)}, ${pe.pay === 'online' ? 'paid online' : 'paid at the door'}</span>` : ''}</div></div>`;
}
// Demo mode has no rules: refuse here what the rules refuse on the live Hub.
async function erDemoCheck(pid, rid, guest) {
  if (Backend.mode !== 'demo') return;
  const pe = await Backend.getDoc('publicEvents', pid), deny = () => { throw Object.assign(new Error('denied'), { code: 'permission-denied' }); };
  if (!pe || !erIsOpen(pe) || (guest && pe.membersOnly) || await Backend.getDoc(`regs/${pid}/list`, rid)) deny();
  if (num(pe.cap) && (num(pe.n) + 1 > num(pe.cap) || (guest && num(pe.g) + 1 > num(pe.cap) - num(pe.reserved)))) deny();
}
// Register: the registration and +1 on the counts, in one write (retried once if someone registered at the same moment).
async function erRegister(pid, rid, doc, guest) {
  for (let tries = 0; tries < 2; tries++) {
    const pe = await Backend.getDoc('publicEvents', pid);
    if (!pe) throw new Error('This event isn’t taking registrations.');
    await erDemoCheck(pid, rid, guest);
    try {
      await Backend.batch([{ op: 'set', col: `regs/${pid}/list`, id: rid, data: doc }, { op: 'update', col: 'publicEvents', id: pid, data: guest ? { n: num(pe.n) + 1, g: num(pe.g) + 1, last: rid } : { n: num(pe.n) + 1, m: num(pe.m) + 1, last: rid } }]);
      return;
    } catch (e) { if (tries || !(e && /permission|aborted|failed-precondition/i.test(String(e.code || e.message)))) throw e; }
  }
}
Object.assign(ACTS, {
  async 'er-join'(d, el) {
    const me = mpMine(); if (!me || !d.pid) return;
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    const pe = erPe(d.pid); if (!pe) return;
    await withBusy(el, async () => {
      try {
        await erRegister(d.pid, 'm_' + me.id, { kind: 'member', memberId: me.id, name: str(me.name).slice(0, 80), sid: str(me.studentId).slice(0, 30), fee: num(pe.memberFee), paid: false, ticket: erTicket(), at: now() }, false);
        toast('You’re registered');
      } catch (e) { toast(e && e.code === 'permission-denied' ? 'Couldn’t register: it may be full or closed now.' : (e && e.message && !e.code ? e.message : friendlyError(e)), true); }
    });
  },
  async 'er-cancel'(d, el) {
    const me = mpMine(); if (!me || !d.pid) return;
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    if (!(await confirmDialog({ title: 'Cancel your registration?', confirm: 'Cancel it', danger: true, body: 'Your place goes to someone else. You can register again while it’s open.' }))) return;
    try {
      const pe = await Backend.getDoc('publicEvents', d.pid);
      await Backend.batch([{ op: 'delete', col: `regs/${d.pid}/list`, id: 'm_' + me.id }, { op: 'update', col: 'publicEvents', id: d.pid, data: { n: Math.max(0, num(pe.n) - 1), m: Math.max(0, num(pe.m) - 1), last: 'm_' + me.id } }]);
      toast('Registration cancelled');
    } catch (e) { toast(friendlyError(e), true); }
  },
});

/* ---------------- non-members: the public page (?reg=<pid>) ---------------- */
function erPubRoute() {
  if (S.erPub !== undefined) return S.erPub;
  const id = PARAMS.get('reg');
  S.erPub = id && /^[A-Za-z0-9]{12,40}$/.test(id) ? { pid: id, pe: undefined, done: null } : null;
  if (S.erPub) {
    try { const was = JSON.parse(localStorage.getItem('mpac-reg:' + id) || 'null'); if (was && was.ticket) S.erPub.done = was; } catch (_) {}
    Backend.getDoc('publicEvents', id).then(d => { if (S.erPub) { S.erPub.pe = d || null; render(); } }).catch(() => { if (S.erPub) { S.erPub.pe = null; render(); } });
  }
  return S.erPub;
}
function erPubRender() {
  const R = S.erPub; if (!R) return '';
  const shell = (inner) => `<div class="center-screen clq-pub"><div class="card center-card clq-pub-card er-pub"><div class="clq-pub-club">${esc(CLUB_FULL)}</div>${inner}</div></div>`;
  if (R.pe === undefined) return shell('<div class="empty"><div class="spinner" style="margin:0 auto"></div></div>');
  const pe = R.pe;
  if (!pe) return shell('<h2>Registration</h2><p class="clq-pub-lead">This registration link isn’t valid any more. Ask the club for the latest one.</p>');
  const when = [pe.date ? fmtDate(pe.date, { long: true }) : '', pe.time ? timeRange(pe.time, pe.endTime) : '', str(pe.venue)].filter(Boolean).join(' · ');
  const top = `<h2>${esc(pe.title)}</h2>${when ? `<p class="clq-pub-lead" style="margin-bottom:8px">${esc(when)}</p>` : ''}${str(pe.about).trim() ? `<p class="small" style="color:var(--ink-2);white-space:pre-wrap;margin:0 0 12px">${esc(pe.about)}</p>` : ''}`;
  if (R.done) return shell(`${top}<div class="big-ic clq-ok">${ic('check', 26)}</div><h3 style="margin:8px 0">You’re registered, ${esc(R.done.name)}</h3>
    <p class="clq-pub-lead">Your ticket: <b class="er-ticket">${esc(R.done.ticket)}</b><br>Show it at the door.${num(R.done.fee) ? `<br>Fee: <b>${erMoney(R.done.fee)}</b> ${pe.pay === 'online' ? (R.done.payRef ? '(paid online: the committee checks your reference)' : 'online') : '(pay at the door)'}` : ''}</p>
    <p class="small muted">You can close this page. Keep the ticket code.</p>`);
  const ben = erBenefits(pe), left = erLeft(pe, true);
  const memNote = `<div class="er-memnote">${ic('star', 15)}<div><b>Club members</b> register in the MPAC Hub app${ben.length ? ' and get: ' + esc(ben.join(' · ')) : ''}.</div></div>`;
  if (pe.membersOnly) return shell(top + memNote + '<p class="clq-pub-lead" style="margin-top:12px">This event is for club members only.</p>');
  if (!erIsOpen(pe)) return shell(top + '<p class="clq-pub-lead">Registration is closed.</p>' + memNote);
  if (left <= 0) return shell(top + '<p class="clq-pub-lead">It’s full: no places left for non-members.</p>' + memNote);
  const fee = num(pe.guestFee);
  return shell(`${top}<div class="er-fees" style="margin-bottom:10px"><span><b>Fee:</b> ${erMoney(fee)}${fee ? (pe.pay === 'online' ? ', paid online' : ', paid at the door') : ''}</span>${num(pe.cap) ? `<span>${left} places left</span>` : ''}</div>
    ${memNote}
    <form data-form="er-pub" novalidate><div class="clq-pub-form" style="margin-top:14px">
      <div class="field"><label for="er-p-name">Name<span class="req">*</span></label><input class="input" id="er-p-name" name="name" maxlength="80" autocomplete="name"></div>
      <div class="field"><label for="er-p-sid">Student ID<span class="req">*</span></label><input class="input" id="er-p-sid" name="sid" maxlength="30" autocomplete="off" autocapitalize="characters"></div>
      <div class="field"><label for="er-p-email">Email<span class="req">*</span></label><input class="input" id="er-p-email" name="email" type="email" maxlength="120" autocomplete="email"></div>
      <div class="field"><label for="er-p-phone">Phone<span class="req">*</span></label><input class="input" id="er-p-phone" name="phone" type="tel" maxlength="20" autocomplete="tel" placeholder="e.g. 012-345 6789"></div>
      <div class="field"><label for="er-p-org">College or organisation<span class="req">*</span></label><input class="input" id="er-p-org" name="org" maxlength="120" placeholder="e.g. ViTrox College, or another college"></div>
      ${fee && pe.pay === 'online' ? `<div class="notice info" style="margin:0">${ic('info', 17)}<div>Pay <b>${erMoney(fee)}</b> to: ${esc(pe.payInfo)}</div></div>
      <div class="field"><label for="er-p-ref">Payment reference<span class="req">*</span></label><input class="input" id="er-p-ref" name="payRef" maxlength="60" placeholder="The transaction reference from your bank or e-wallet"></div>` : ''}
      <label class="check clq-pub-agree"><input type="checkbox" name="join"> <span>I’d like to join ${esc(CLUB_NAME)} too</span></label>
      <label class="check clq-pub-agree"><input type="checkbox" name="agree" id="er-p-agree"> <span>I agree that the club keeps these details to run this event. The committee and the club’s Advisors can see them.</span></label>
      <div class="form-error" data-err hidden></div>
      <button class="btn btn-primary clq-pub-go" type="submit">Register</button></div></form>`);
}
Object.assign(FORMS, {
  async 'er-pub'(form, fd, btn) {
    const R = S.erPub; if (!R || !R.pe) return;
    const one = (k, n) => val(fd, k).replace(/\s+/g, ' ').slice(0, n);
    const name = one('name', 80), sid = one('sid', 30), email = one('email', 120).toLowerCase(), phone = one('phone', 20), org = one('org', 120), payRef = one('payRef', 60);
    const key = clmIdKey(sid).slice(0, 30), fee = num(R.pe.guestFee);
    const bad = (msg, id) => { formErr(form, msg); const f = document.getElementById(id); if (f) f.focus(); };
    if (name.length < 2) return bad('Type your name.', 'er-p-name');
    if (key.length < 3) return bad('Type your student ID.', 'er-p-sid');
    if (!validEmail(email)) return bad('Type an email address we can reach you at.', 'er-p-email');
    if (!/^[0-9+() -]{6,20}$/.test(phone)) return bad('Type a phone number (digits, spaces, + or -).', 'er-p-phone');
    if (org.length < 2) return bad('Type your college or organisation.', 'er-p-org');
    if (fee && R.pe.pay === 'online' && payRef.length < 3) return bad('Type the payment reference after you pay.', 'er-p-ref');
    if (!fd.get('agree')) return bad('Tick the box to agree, so the club may keep your details.', 'er-p-agree');
    const doc = { kind: 'guest', name, sid, email, phone, org, join: !!fd.get('join'), fee, payRef: fee && R.pe.pay === 'online' ? payRef : '', paid: false, ticket: erTicket(), at: now() };
    await withBusy(btn, async () => {
      try {
        await erRegister(R.pid, 'g_' + key, doc, true);
        R.done = { name, ticket: doc.ticket, fee, payRef: doc.payRef };
        try { localStorage.setItem('mpac-reg:' + R.pid, JSON.stringify(R.done)); } catch (_) {}
        render();
      } catch (e) {
        formErr(form, e && e.code === 'permission-denied' ? 'That didn’t go through. This student ID may already be registered, or it’s full or closed now.' : 'That didn’t go through. Check your internet and try again.');
      }
    });
  },
});

/* ---------------- the committee: the registration list ---------------- */
const erCanManage = () => !!S.me && (isAdmin() || S.me.type === 'member') && !isCrew();
function erOpenList(pid) {
  if (!erCanManage()) return;
  if (S.erList && S.erList.pid === pid) { S.view = 'regs'; render(); return; }
  if (S.erList && S.erList.unsub) { try { S.erList.unsub(); } catch (_) {} }
  const L = S.erList = { pid, list: [], loaded: false, q: '', f: '' };
  L.unsub = Backend.watchCol(`regs/${pid}/list`, (l) => { if (S.erList !== L) return; L.list = l; L.loaded = true; scheduleRender(); }, null, () => { if (S.erList !== L) return; L.loaded = true; scheduleRender(); });
  watchers.push(() => { try { L.unsub(); } catch (_) {} });
  S.view = 'regs'; window.scrollTo(0, 0); render();
}
const erLink = (pid) => `${location.href.split(/[?#]/)[0]}?${Backend.mode === 'demo' ? 'demo&' : ''}reg=${pid}`;
function erRenderList() {
  const L = S.erList; if (!L || !erCanManage()) return pageHead('Registrations', '') + '<div class="card"><div class="empty">Open registrations from an event’s Members’ page card.</div></div>';
  const pe = erPe(L.pid), post = pe ? mpPosts().find(p => p.id === pe.postId) : null;
  const head = pageHead('Registrations', pe ? `${esc(pe.title)}${pe.date ? ' · ' + esc(fmtDate(pe.date, { year: true })) : ''}` : '', `<button class="btn btn-ghost" data-act="er-back">${ic('chevL', 16)} Back</button>`);
  if (!pe || !L.loaded) return head + '<div class="card"><div class="empty"><div class="spinner" style="margin:0 auto"></div></div></div>';
  const all = L.list.slice().sort((a, b) => num(a.at) - num(b.at));
  const q = nameKey(L.q), shown = all.filter(r => (!L.f || (L.f === 'member' ? r.kind === 'member' : L.f === 'guest' ? r.kind === 'guest' : L.f === 'owe' ? num(r.fee) && !r.paid : L.f === 'join' ? r.join : true)) && (!q || `${r.name} ${str(r.sid)} ${str(r.email)} ${str(r.ticket)} ${str(r.org)}`.toLowerCase().includes(q)));
  const owe = all.filter(r => num(r.fee) && !r.paid), joiners = all.filter(r => r.kind === 'guest' && r.join);
  const stats = `<div class="agm-stats clm-stats"><div><b>${num(pe.n)}</b><span>registered${num(pe.cap) ? ' of ' + num(pe.cap) : ''}</span></div><div><b>${num(pe.m)}</b><span>members</span></div><div><b>${num(pe.g)}</b><span>non-members</span></div><div><b>${owe.length}</b><span>still to pay</span></div></div>`;
  const ctl = `<div class="card" style="margin-bottom:16px"><div class="card-body clq-status">
      <div><span class="chip ${erIsOpen(pe) ? 'chip-approved' : 'chip-draft'} plain" style="margin-left:0">${erIsOpen(pe) ? 'Open' : 'Closed'}</span> <span class="small muted">Members ${erMoney(pe.memberFee)} · ${pe.membersOnly ? 'members only' : 'non-members ' + erMoney(pe.guestFee)}${num(pe.reserved) ? ' · ' + num(pe.reserved) + ' seats kept for members' : ''}</span></div>
      <div class="row row-wrap">${pe.membersOnly ? '' : `<button class="btn btn-primary btn-sm" data-act="er-qr">${ic('clq-qr', 14)} Non-members’ link and QR</button>`}<button class="btn btn-ghost btn-sm" data-act="er-open" data-on="${erIsOpen(pe) ? 0 : 1}">${erIsOpen(pe) ? 'Close registration' : 'Open again'}</button>${post && typeof mpShareForm === 'function' ? `<button class="btn btn-ghost btn-sm" data-act="mp-share" data-kind="event" data-ref="${esc(post.refId)}">Settings</button>` : ''}<button class="btn btn-subtle btn-sm" data-act="er-csv" ${all.length ? '' : 'disabled'}>${ic('file', 14)} Spreadsheet</button></div>
    </div></div>`;
  const row = (r) => `<div class="li clm-row" data-er-row="${esc(r.id)}">${avatar(r.name, 34)}
      <div class="li-main"><div class="li-title">${esc(r.name)} <span class="chip ${r.kind === 'member' ? 'chip-accent' : 'chip-draft'} plain">${r.kind === 'member' ? 'Member' : 'Non-member'}</span>${r.join ? ' <span class="chip chip-pending plain">Wants to join</span>' : ''}</div>
        <div class="li-sub">${esc([str(r.sid), r.kind === 'guest' ? str(r.org) : '', r.kind === 'guest' ? str(r.email) : '', r.kind === 'guest' ? str(r.phone) : '', 'Ticket ' + str(r.ticket)].filter(Boolean).join(' · '))}</div>
        ${num(r.fee) ? `<div class="li-sub">${erMoney(r.fee)} · ${r.paid ? `paid${r.paidBy ? '' : ''}` : 'not paid yet'}${r.payRef ? ' · reference ' + esc(r.payRef) : ''}</div>` : ''}</div>
      <div class="li-side">${num(r.fee) ? `<button class="btn ${r.paid ? 'btn-subtle' : 'btn-ghost'} btn-sm" data-act="er-paid" data-id="${esc(r.id)}" data-on="${r.paid ? 0 : 1}">${r.paid ? 'Paid ✓' : 'Mark paid'}</button>` : ''}
        <button class="btn ${r.arrived ? 'btn-subtle' : 'btn-ghost'} btn-sm" data-act="er-arrived" data-id="${esc(r.id)}" data-on="${r.arrived ? 0 : 1}">${r.arrived ? 'Here ✓' : 'Here'}</button>
        ${r.kind === 'guest' && r.join && clmCanEdit() && !clmFindDup({ studentId: r.sid, email: r.email }) ? `<button class="btn btn-ghost btn-sm" data-act="er-addmember" data-id="${esc(r.id)}">${ic('userPlus', 14)} Add to Club members</button>` : ''}
        <button class="btn btn-subtle btn-sm" data-act="er-remove" data-id="${esc(r.id)}" aria-label="${esc('Remove ' + r.name)}">Remove</button></div></div>`;
  const tools = `<div class="clm-tools"><div class="seg">${[['', 'Everyone', all.length], ['member', 'Members', num(pe.m)], ['guest', 'Non-members', num(pe.g)], ['owe', 'To pay', owe.length], ['join', 'Want to join', joiners.length]].map(([k, l, c]) => `<button class="${L.f === k ? 'on' : ''}" data-act="er-f" data-f="${k}">${l} <span class="muted">${c}</span></button>`).join('')}</div>
      <input class="input clm-q" type="search" id="er-q" maxlength="60" value="${esc(L.q)}" placeholder="Search a name, student ID or ticket" aria-label="Search registrations"></div>`;
  return head + stats + ctl + tools + `<div class="card"><div class="list" data-er-list>${shown.length ? shown.map(row).join('') : emptyState('check', all.length ? 'Nobody matches' : 'Nobody has registered yet', '')}</div></div>`;
}
HOOKS.views.regs = { title: 'Registrations', render: erRenderList, crew: false, parent: 'activities' };
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'er-q' && S.view === 'regs' && S.erList) { S.erList.q = e.target.value; scheduleRender(); } });
const erReg = (id) => (S.erList ? S.erList.list.find(r => r.id === id) : null);
Object.assign(ACTS, {
  'er-list': (d) => erOpenList(d.pid),
  'er-back': () => { const pe = S.erList && erPe(S.erList.pid); const ref = pe ? str(pe.postId).replace(/^event_/, '') : ''; if (ref && typeof openActivity === 'function' && actById(ref)) openActivity(ref, 'overview'); else { S.view = 'activities'; render(); } },
  'er-f': (d) => { if (S.erList) { S.erList.f = d.f; render(); } },
  async 'er-paid'(d, el) {
    const r = erReg(d.id); if (!r) return;
    await withBusy(el, async () => { try { await Backend.updateDoc(`regs/${S.erList.pid}/list`, r.id, d.on === '1' ? { paid: true, paidAt: now(), paidBy: str(S.me.name).slice(0, 120) } : { paid: false, paidAt: 0, paidBy: '' }); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'er-arrived'(d, el) {
    const r = erReg(d.id); if (!r) return;
    await withBusy(el, async () => { try { await Backend.updateDoc(`regs/${S.erList.pid}/list`, r.id, d.on === '1' ? { arrived: true, arrivedAt: now() } : { arrived: false, arrivedAt: 0 }); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'er-remove'(d) {
    const r = erReg(d.id), pid = S.erList && S.erList.pid; if (!r || !pid) return;
    if (!(await confirmDialog({ title: `Remove ${esc(r.name)}’s registration?`, confirm: 'Remove', danger: true, body: 'Their place is freed for someone else.' }))) return;
    try {
      const pe = await Backend.getDoc('publicEvents', pid), g = r.kind === 'guest';
      await Backend.batch([{ op: 'delete', col: `regs/${pid}/list`, id: r.id }, { op: 'update', col: 'publicEvents', id: pid, data: { n: Math.max(0, num(pe.n) - 1), ...(g ? { g: Math.max(0, num(pe.g) - 1) } : { m: Math.max(0, num(pe.m) - 1) }), last: r.id, updatedAt: now(), lastEditedBy: S.me.uid } }]);
      toast('Removed');
    } catch (e) { toast(friendlyError(e), true); }
  },
  async 'er-addmember'(d, el) {
    const r = erReg(d.id); if (!r || !clmCanEdit()) return;
    await withBusy(el, async () => {
      try { await Backend.setDoc('clubMembers', Backend.newId('clubMembers'), clmNewDoc({ name: str(r.name).slice(0, 80), studentId: str(r.sid).slice(0, 30), email: validEmail(str(r.email)) ? str(r.email).toLowerCase() : '', joined: todayStr(), note: `Joined at ${erPe(S.erList.pid) ? erPe(S.erList.pid).title : 'an event'}`.slice(0, 300) }, 'signup')); toast(`${r.name} added to Club members`); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'er-open'(d, el) {
    const pid = S.erList && S.erList.pid; if (!pid) return;
    await withBusy(el, async () => { try { await Backend.updateDoc('publicEvents', pid, d.on === '1' ? { open: true, closesAt: 0, updatedAt: now(), lastEditedBy: S.me.uid } : { open: false, updatedAt: now(), lastEditedBy: S.me.uid }); toast(d.on === '1' ? 'Registration is open' : 'Registration is closed'); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'er-qr'() {
    const pid = S.erList && S.erList.pid; if (!pid) return;
    await clqLib().catch(() => {});
    const link = erLink(pid), url = clqQrUrl(link, 720);
    S.clqDl = url ? { url, name: 'MPAC registration QR.png' } : null; S.clqCopy = link;
    openModal(`${modalHead('Non-members’ registration')}<div class="modal-body clq-center">${clqQrImg(url, 'QR code to register', 280)}
      <p class="clq-big">Scan to register</p><p class="small muted clq-link"><a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a></p>
      <p class="small muted" style="margin:10px 0 0">Share the link or put the QR on the poster. Club members register in the Hub instead.</p></div>
      <div class="modal-foot"><button class="btn btn-ghost" data-act="clq-copy">Copy the link</button>${url ? `<button class="btn btn-primary" data-act="clq-dl">${ic('clq-dl', 15)} Download the QR</button>` : ''}</div>`, { onClose: () => { S.clqDl = null; S.clqCopy = ''; } });
  },
  'er-csv': () => {
    const L = S.erList, pe = L && erPe(L.pid); if (!L || !pe) return;
    const rows = [['Name', 'Member or not', 'Student ID', 'Email', 'Phone', 'College or organisation', 'Wants to join', 'Fee (RM)', 'Paid', 'Payment reference', 'Ticket', 'Here', 'Registered at']];
    L.list.slice().sort((a, b) => num(a.at) - num(b.at)).forEach(r => rows.push([r.name, r.kind === 'member' ? 'Member' : 'Non-member', str(r.sid), str(r.email), str(r.phone), str(r.org), r.join ? 'Yes' : '', num(r.fee) || 0, r.paid ? 'Yes' : num(r.fee) ? 'No' : '', str(r.payRef), str(r.ticket), r.arrived ? 'Yes' : '', fmtStamp(r.at)]));
    recDownloadText(`MPAC registrations ${str(pe.date)} ${str(pe.title).replace(/[^\w -]+/g, '').slice(0, 40)}.csv`, recCsv(rows));
  },
});
// The activity's Members' page card: the registrations summary.
HOOKS.actCards.push((a, tab) => {
  if (tab !== 'overview' || !a || !erCanManage()) return '';
  const p = typeof mpPost === 'function' ? mpPost('event', a.id) : null, pid = erPostReg(p);
  if (!pid) return '';
  const pe = erPe(pid);
  return `<div class="card" style="margin-top:16px" data-er-card><div class="card-head"><div><h3>Registrations</h3><div class="sub">${pe ? `${num(pe.n)} registered${num(pe.cap) ? ' of ' + num(pe.cap) : ''} · ${num(pe.m)} members, ${num(pe.g)} non-members · ${erIsOpen(pe) ? 'open' : 'closed'}` : 'Loading…'}</div></div>
    <button class="btn btn-primary btn-sm" data-act="er-list" data-pid="${esc(pid)}">${ic('list', 14)} Open the list</button></div></div>`;
});

/* ---------------- demo: the open-mic night takes registrations ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, put, get } = ctx, sec = ctx.people.find(p => p.role === 'Secretary') || ctx.people[0];   // get: the demo store, as seeded so far
  // A second shared event that takes registrations (the open-mic night keeps "I'm going").
  const a = get('activities', 'act-appr'); if (!a) return;
  const pid = 'DemoRegApproved2027', date = str(a.proposedDate || a.date);
  const post = { kind: 'event', refId: 'act-appr', title: str(a.title), date, time: '19:30', endTime: '22:00', venue: str(a.proposedVenue || a.venue) || 'Auditorium', body: str(a.summary).slice(0, 2000), agenda: [], link: '', rsvp: false,
    publishedAt: t - 2 * D, publishedBy: sec.uid, publishedByName: sec.name, updatedAt: t - 2 * D, lastEditedBy: sec.uid, lastEditedByName: sec.name, reg: { on: true, pubId: pid } };
  put('memberPosts', 'event_act-appr', post);
  put('publicEvents', pid, { postId: 'event_act-appr', title: post.title, date: post.date, time: post.time, endTime: post.endTime, venue: post.venue, about: str(post.body).slice(0, 600),
    open: true, membersOnly: false, closesAt: 0, cap: 60, reserved: 20, memberFee: 0, guestFee: 5, pay: 'door', payInfo: '', perks: 'Free drink and a front-row seat for members', n: 2, m: 1, g: 1, last: 'g_VC990001', updatedAt: t - D, lastEditedBy: sec.uid });
  put(`regs/${pid}/list`, 'm_clm-3', { kind: 'member', memberId: 'clm-3', name: 'Tan Wei Jie', sid: 'VC250013', fee: 0, paid: false, ticket: 'K7MP2Q', at: t - D });
  put(`regs/${pid}/list`, 'g_VC990001', { kind: 'guest', name: 'Aisyah Rahman', sid: 'VC990001', email: 'aisyah.rahman@example.edu', phone: '012-345 6789', org: 'Penang Arts College', join: true, fee: 5, payRef: '', paid: false, ticket: 'R4TW9X', at: t - D / 2 });
});
