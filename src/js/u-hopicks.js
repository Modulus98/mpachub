/* =====================================================================
   HANDOVER FROM THE RECORDS (module "hopicks")
   The handover's ongoing work and contacts are offered as choices built from what the Hub already
   knows about the position: unfinished activities, meetings not closed, documents not ready,
   checklist and AGM items for the position, Gantt tasks, the Treasurer's open balances, Student
   Affairs, the Advisors and the venues in use. Everything starts ticked with a suggested next step;
   the outgoing Exco unticks what isn't needed, changes the next step and adds a short note.
   handovers/{id}.picks  = [{ k, g, t, s, next: 'continue'|'finish'|'ref'|'skip', note, ref?: { v, id, tab? } }] (≤ 60)
   handovers/{id}.cpicks = [{ k, t, s, on, note }] (≤ 20)
   t and s are copied when saved, so the next holder reads them even after the record changes; what
   the record says now is worked out again when they read it (hopNow).
   ===================================================================== */
const HOP_NEXT = [['continue', 'Next holder continues'], ['finish', 'I’ll finish it before I go'], ['ref', 'For reference only']];
const HOP_GROUPS = [['act', 'Activities'], ['meet', 'Meetings'], ['doc', 'Documents'], ['chk', 'Event checklist items'], ['agm', 'AGM checklist'], ['task', 'Tasks in event plans'], ['acct', 'Club accounts']];
const HOP_MAX = 60, HOPC_MAX = 20, HOP_NOTE = 300;
const HOP_OPEN_STAGES = ['idea', 'recommended', 'approved', 'director', 'planning', 'held'];
const hopArchived = (x) => typeof carryArchived === 'function' && carryArchived(x);

// The person (or people) the notes are about: the outgoing holder when known, else whoever holds the position now.
function hopPeople(role, fromName, cur = true) {
  const n = str(fromName).trim().toLowerCase();
  const named = n ? S.data.members.filter(m => str(m.name).trim().toLowerCase() === n) : [];
  return named.length ? named : cur ? holdersOf(role) : [];     // last term's holder may have left: then nobody's tasks
}

/* ---------------- ongoing work: what the records show for the position ---------------- */
function hopCandidates(role, people) {
  if (!role || !S.me || isCrew()) return [];
  const T = todayStr(), out = [];
  const uids = new Set(arr(people).map(p => p.id)), emails = new Set(arr(people).map(p => str(p.email).toLowerCase()).filter(Boolean));
  const lead = PLANNER_ROLES.includes(role), sec = DOC_PREP_ROLES.includes(role);
  const agm = typeof agmpCurrent === 'function' ? agmpCurrent() : null;
  const cut = agm && agm.status === 'planned' ? agm.date : addDays(T, 21);     // what's due before the handover, the outgoing holder finishes
  const add = (x) => { if (!out.some(o => o.k === x.k)) out.push(x); };
  const acts = S.data.activities.filter(a => !a.legacy && !hopArchived(a) && HOP_OPEN_STAGES.includes(a.stage))
    .sort((a, b) => (actDate(a) || '9999').localeCompare(actDate(b) || '9999'));
  const when = (a) => actDate(a) ? ' · ' + fmtDate(actDate(a)) : '';
  const actRef = (a, tab) => ({ v: 'activity', id: a.id, ...(tab ? { tab } : {}) });

  // Activities: all of them for the President and VP; otherwise the ones they proposed or direct.
  acts.forEach(a => {
    if (!(lead || (a.director && uids.has(a.director.uid)) || (a.proposer && uids.has(a.proposer.uid)))) return;
    const st = (ACT_STAGES[a.stage] || { label: a.stage }).label;
    add({ k: 'act:' + a.id, g: 'act', t: a.title, s: st + when(a), ref: actRef(a), next: a.stage === 'held' || ['idea', 'recommended', 'approved', 'director'].includes(a.stage) && actDate(a) && actDate(a) < cut ? 'finish' : 'continue', d: actDate(a) });
  });
  // The position's own part of each event.
  acts.forEach(a => {
    if (PUBLICITY_ROLES.includes(role) && role !== 'Multimedia Exco' && a.stage === 'planning' && !(a.publicity || {}).done)
      add({ k: 'pub:' + a.id, g: 'act', t: `Poster and ads text: ${a.title}`, s: 'Not marked ready yet' + when(a), ref: actRef(a, 'publicity'), next: actDate(a) && actDate(a) < cut ? 'finish' : 'continue', d: actDate(a) });
    if (MEDIA_ROLES.includes(role) && a.stage === 'held' && !arr((a.media || {}).files).length && !(a.media || {}).folderUrl)
      add({ k: 'media:' + a.id, g: 'act', t: `Photos and videos: ${a.title}`, s: 'Held; nothing on Drive yet' + when(a), ref: actRef(a, 'after'), next: 'finish', d: actDate(a) });
    if (role === 'Treasurer' && a.stage === 'held' && !a.posting)
      add({ k: 'post:' + a.id, g: 'acct', t: `Event accounts: ${a.title}`, s: 'Held; income and spending not posted yet' + when(a), ref: actRef(a, 'after'), next: 'finish', d: actDate(a) });
  });
  // Meetings: not closed, or coming up. All of them for the President, VP and Secretary; otherwise the ones they called or write for.
  S.data.meetings.filter(m => !m.legacy && !hopArchived(m) && m.status !== 'cancelled' && ((typeof moState === 'function' && !!moState(m)) || (m.status === 'planned' && m.date >= T)))
    .sort(byDateTime).forEach(m => {
      const mine = (m.initiatedBy && uids.has(m.initiatedBy.uid)) || arr(m.noticeWriters).some(u => uids.has(u)) || arr(m.minuteWriters).some(u => uids.has(u));
      if (!(lead || sec || mine)) return;
      const st = typeof moState === 'function' ? moState(m) : null;
      add({ k: 'mt:' + m.id, g: 'meet', t: m.title, s: `${fmtDate(m.date)} · ${st ? st.text : 'Planned'}`, ref: { v: 'meeting', id: m.id }, next: st ? 'finish' : m.date < cut ? 'finish' : 'continue', d: m.date });
    });
  // Documents (the Secretary): proposals and reports of unfinished activities, and finished documents with no copy kept.
  if (sec) {
    acts.filter(a => ['approved', 'director', 'planning', 'held'].includes(a.stage)).forEach(a => {
      [['proposal', 'Proposal'], ['report', 'Report']].forEach(([type, label]) => {
        const c = typeof dstCell === 'function' ? dstCell(a, type) : null;
        if (!c || c.st === 'ready' || c.st === 'later') return;
        add({ k: `doc:${a.id}:${type}`, g: 'doc', t: `${label}: ${a.title}`, s: c.label, ref: c.d ? { v: 'doc', id: c.d.id } : actRef(a), next: type === 'report' || c.st === 'save' ? 'finish' : 'continue', d: actDate(a) });
      });
    });
    const start = typeof termNow === 'function' ? termNow().start : '';
    S.data.documents.filter(d => typeof dsFinal === 'function' && dsFinal(d) && !(typeof dsFiles === 'function' ? dsFiles(d) : []).length && ['notice', 'minutes'].includes(d.type)).forEach(d => {
      const m = d.linkId ? meetingById(d.linkId) : null;
      if (!m || m.legacy || m.status === 'cancelled' || (start && m.date < start)) return;
      add({ k: 'save:' + d.id, g: 'doc', t: `${d.type === 'notice' ? 'Notice' : 'Minutes'}: ${m.title}`, s: 'Finished; no Drive copy or link kept yet', ref: { v: 'doc', id: d.id }, next: 'finish', d: m.date });
    });
  }
  // Event checklist items with this position as person in charge, one choice per event (the ones the Hub tracks
  // elsewhere are left out; once the event is held, only the after-event items still matter).
  acts.filter(a => ['planning', 'held'].includes(a.stage) && typeof chkAllItems === 'function').forEach(a => {
    const list = hopChkOpen(a, role);
    if (!list.length) return;
    const dues = list.map(it => (it.st || {}).due).filter(Boolean).sort();
    const names = list.slice(0, 3).map(it => it.text).join('; ') + (list.length > 3 ? `; and ${list.length - 3} more` : '');
    add({ k: 'chk:' + a.id, g: 'chk', t: `${a.title}: ${list.length} checklist item${list.length === 1 ? '' : 's'}`, s: `${dues.length ? 'First due ' + fmtDate(dues[0]) + ' · ' : ''}${names}`, ref: actRef(a, 'checklist'), next: dues.length && dues[0] < cut ? 'finish' : 'continue', d: dues[0] || actDate(a) });
  });
  // AGM checklist items for this position (the handover notes themselves are this page).
  if (agm && typeof agmpItems === 'function') agmpItems(agm).filter(it => !it.done && !it.past && arr(it.pic).includes(role)).forEach(it => {
    add({ k: `agm:${agm.id}:${it.id}`, g: 'agm', t: it.text, s: `${agm.title} · ${it.due === 0 ? 'on the day' : 'by ' + fmtDate(it.dueDate)}${it.ref ? ' · Art. ' + it.ref : ''}`, ref: { v: 'agm', id: agm.id }, next: it.ph === 'after' && it.id !== 'agm-sa' ? 'continue' : 'finish', d: it.dueDate });   // the AGM minutes go from whoever took them
  });
  // Gantt tasks the outgoing holder owns.
  if (emails.size) acts.forEach(a => (typeof actTasks === 'function' ? actTasks(a) : []).filter(t => !t.done && emails.has(str(t.ownerEmail).toLowerCase())).forEach(t => {
    add({ k: `task:${a.id}:${t.id}`, g: 'task', t: t.name, s: `${a.title}${t.end ? ' · due ' + fmtDate(t.end) : ''}`, ref: actRef(a, 'plan'), next: t.end && t.end < cut ? 'finish' : 'continue', d: t.end || actDate(a) });
  }));
  // The Treasurer: balances still open in the club accounts, and the cash at hand for reference.
  if (role === 'Treasurer' && typeof acctPosition === 'function') {
    try {
      const p = acctPosition(T);
      [...p.liabs, ...p.assets.filter(r => !r.cash)].filter(r => r.amt).forEach(r => add({ k: 'acct:' + r.code, g: 'acct', t: `${r.name}: RM ${acctMoney(r.amt)}`, s: 'Still open in the club accounts', ref: { v: 'view', id: 'accounts' }, next: 'continue' }));
      const cash = p.assets.filter(r => r.cash && r.amt);
      if (cash.length) add({ k: 'acct:cash', g: 'acct', t: `Cash and bank: RM ${acctMoney(cash.reduce((s, r) => s + r.amt, 0))}`, s: cash.map(r => `${r.name} RM ${acctMoney(r.amt)}`).join(' · '), ref: { v: 'view', id: 'accounts' }, next: 'ref' });
    } catch (_) { /* accounts not loaded */ }
  }
  const order = Object.fromEntries(HOP_GROUPS.map(([g], i) => [g, i]));
  return out.sort((a, b) => order[a.g] - order[b.g] || str(a.d || '9999').localeCompare(str(b.d || '9999'))).slice(0, HOP_MAX);
}

// The checklist items of one event still open for a position.
const hopChkOpen = (a, role) => chkAllItems(a).filter(it => !(it.st && it.st.done) && arr(it.pic).includes(role) && (a.stage !== 'held' || it.phase === 'after')
  && !(typeof CHK_HUB_TRACKED !== 'undefined' && CHK_HUB_TRACKED.has(it.id)));

/* ---------------- contacts the Hub knows ---------------- */
function hopContacts(role) {
  const out = [];
  const ds = S.data.docShare || {};
  const saFor = { President: 'event approvals and invitations from outside parties', 'Vice President': 'event approvals', Secretary: 'documents, AGM minutes and the Registration / Renewal Form (Art. 6.3.4, 10.3.1)', Treasurer: 'payment matters (Art. 6.4.3)' }[role] || 'club matters and event approvals';
  out.push({ k: 'c:sa', t: str(ds.saName).trim() && !/^student affairs$/i.test(str(ds.saName).trim()) ? `Student Affairs (${str(ds.saName).trim()})` : 'Student Affairs, Clubs and Societies Unit', s: `For ${saFor}${str(ds.saEmail) ? ' · ' + str(ds.saEmail) : ''}` });
  const advisors = Backend.mode === 'demo' ? DEMO_ADMINS.map(a => ({ name: a.name, email: a.email }))
    : (typeof ADMIN_EMAILS !== 'undefined' ? ADMIN_EMAILS.map(e => ({ name: (typeof ADMIN_NAMES !== 'undefined' && ADMIN_NAMES[e]) || '', email: e })) : []);
  const names = typeof advisorNames === 'function' ? advisorNames() : [];
  (advisors.length ? advisors : names.map(n => ({ name: n, email: '' }))).slice(0, 4).forEach((a, i) => {
    out.push({ k: 'c:adv' + i, t: `Advisor: ${a.name || names[i] || a.email}`, s: `Approvals; told of every meeting and activity 7 days ahead (Art. 13.3)${a.email ? ' · ' + a.email : ''}` });
  });
  // Venues of unfinished activities and upcoming meetings, with what the venue list says about booking them.
  if (typeof venFind === 'function') {
    const T = todayStr();
    const names2 = [...S.data.activities.filter(a => !a.legacy && !hopArchived(a) && HOP_OPEN_STAGES.includes(a.stage)).map(a => a.venue || a.proposedVenue),
      ...S.data.meetings.filter(m => m.status === 'planned' && m.date >= T).map(m => m.venue)];
    const seen = new Set();
    names2.map(n => venFind(n)).filter(Boolean).forEach(v => {
      if (seen.has(v.id || v.name)) return; seen.add(v.id || v.name);
      const tip = str(v.tips).trim().replace(/\s+/g, ' ');
      out.push({ k: 'c:ven:' + str(v.id || v.name).slice(0, 60), def: [...PLANNER_ROLES, 'Event Coordinator Exco'].includes(role), t: `Venue: ${v.name}`, s: tip ? tip.slice(0, 140) + (tip.length > 140 ? '…' : '') : (str(v.address).trim() || (typeof VEN_KINDS !== 'undefined' ? VEN_KINDS[v.kind] : '') || 'In the venue list') });
    });
  }
  return out.slice(0, HOPC_MAX);
}

/* ---------------- the form ---------------- */
// What each choice is now: the editor's unsaved state, else the saved handover, else the Hub's suggestion.
function hopState(h, cands, contacts, id) {
  const ed = HO.edit && HO.edit.id === id && HO.edit.hop ? HO.edit.hop : null;
  const saved = h && Array.isArray(h.picks) ? new Map(h.picks.map(p => [p.k, p])) : null;
  const csaved = h && Array.isArray(h.cpicks) ? new Map(h.cpicks.map(p => [p.k, p])) : null;
  const items = cands.map(c => {
    const e = ed && ed.p[c.k], s = saved && saved.get(c.k);
    if (e) return { ...c, on: e.on, next: e.next || c.next, note: e.note || '', fresh: !!(saved && !s) };
    if (s) return { ...c, on: s.next !== 'skip', next: s.next === 'skip' ? c.next : s.next, note: str(s.note), fresh: false };
    return { ...c, on: true, note: '', fresh: !!saved };
  });
  const cs = contacts.map(c => {
    const e = ed && ed.c[c.k], s = csaved && csaved.get(c.k);
    if (e) return { ...c, on: e.on, note: e.note || '' };
    if (s) return { ...c, on: !!s.on, note: str(s.note) };
    return { ...c, on: c.def !== false, note: '' };
  });
  return { items, cs };
}
const hopKeyAttr = (k) => esc(k);
// A note is optional: a small button opens its box (one stays open once it has text).
const hopNoteBtn = (note) => note ? '' : `<button type="button" class="link-btn small hop-addnote" data-hop-addnote>${ic('plus', 12)} Note</button>`;
document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest && e.target.closest('[data-hop-addnote]'); if (!b) return;
  const box = b.closest('.hop-more'), inp = box && box.querySelector('.hop-note'); if (!inp) return;
  inp.hidden = false; b.remove(); inp.focus();
});
function hopItemRow(it) {
  const k = hopKeyAttr(it.k);
  return `<div class="hop-item ${it.on ? 'on' : ''}" data-hop="${k}">
    <label class="hop-tick"><input type="checkbox" data-hop-on="${k}" ${it.on ? 'checked' : ''}><span class="hop-tt"><span class="hop-t">${esc(it.t)}</span>${it.fresh ? ' <span class="chip plain chip-accent">New since you saved</span>' : ''}<span class="hop-s small muted">${esc(it.s)}</span></span></label>
    <div class="hop-more">
      <div class="hop-next" role="radiogroup" aria-label="${esc('Next step: ' + it.t)}">${HOP_NEXT.map(([v, l]) => `<label class="hop-opt ${it.next === v ? 'on' : ''}"><input type="radio" name="hopn-${k}" value="${v}" data-hop-next="${k}" ${it.next === v ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}${hopNoteBtn(it.note)}</div>
      <input class="input input-sm hop-note" data-hop-note="${k}" maxlength="${HOP_NOTE}" value="${esc(it.note)}" placeholder="Note for the next holder" aria-label="${esc('Note: ' + it.t)}" ${it.note ? '' : 'hidden'}>
    </div></div>`;
}
function hopContactRow(c) {
  const k = hopKeyAttr(c.k);
  return `<div class="hop-item ${c.on ? 'on' : ''}" data-hopc="${k}">
    <label class="hop-tick"><input type="checkbox" data-hopc-on="${k}" ${c.on ? 'checked' : ''}><span class="hop-tt"><span class="hop-t">${esc(c.t)}</span><span class="hop-s small muted">${esc(c.s)}</span></span></label>
    <div class="hop-more">${c.note ? '' : `<div class="hop-next">${hopNoteBtn('')}</div>`}<input class="input input-sm hop-note" data-hopc-note="${k}" maxlength="${HOP_NOTE}" value="${esc(c.note)}" placeholder="What to contact them about, or a note" aria-label="${esc('Note: ' + c.t)}" ${c.note ? '' : 'hidden'}></div></div>`;
}
// The record-based part of the form: ongoing work, then contacts. Returns { ongoing, contacts } html.
function hopFormParts(h, role, fromName, id, cur = true) {
  const cands = hopCandidates(role, hopPeople(role, fromName, cur));
  const { items, cs } = hopState(h, cands, hopContacts(role), id);
  const groups = HOP_GROUPS.map(([g, label]) => ({ g, label, list: items.filter(i => i.g === g) })).filter(x => x.list.length);
  const on = items.filter(i => i.on).length;
  const ongoing = `<div class="field hop-sec" data-hop-sec="ongoing"><label>Ongoing work</label>
      <span class="help" style="margin-top:-3px">From the Hub’s records for ${esc(role)}. Untick what the next holder doesn’t need, and choose what happens next for the rest.</span>
      ${items.length ? `<div class="small muted hop-count" data-hop-count>${on} of ${items.length} handed over</div>${groups.map(gr => `<div class="hop-group"><div class="hop-gh">${esc(gr.label)}</div>${gr.list.map(hopItemRow).join('')}</div>`).join('')}`
        : `<div class="hop-empty small muted">Nothing open in the Hub for ${esc(role)} right now.</div>`}</div>`;
  const contacts = `<div class="field hop-sec" data-hop-sec="contacts"><label>Contacts</label>
      <span class="help" style="margin-top:-3px">From Club settings, the Advisors and the venues in use. Work contacts only.</span>
      ${cs.map(hopContactRow).join('')}</div>`;
  return { ongoing, contacts, items, cs };
}
// Read the choices back from the form (on save): every offered item with its decision, so a later edit knows what was unticked.
function hopFromForm(form, role, fromName, cur = true) {
  const cands = hopCandidates(role, hopPeople(role, fromName, cur)), contacts = hopContacts(role);
  const q = (sel) => form.querySelector(sel);
  const cssKey = (k) => (window.CSS && CSS.escape ? CSS.escape(k) : k.replace(/["\\]/g, '\\$&'));
  const picks = cands.map(c => {
    const box = q(`[data-hop-on="${cssKey(c.k)}"]`); if (!box) return null;
    const r = q(`[data-hop-next="${cssKey(c.k)}"]:checked`), n = q(`[data-hop-note="${cssKey(c.k)}"]`);
    const next = box.checked ? (r && HOP_NEXT.some(([v]) => v === r.value) ? r.value : c.next) : 'skip';
    return { k: c.k.slice(0, 160), g: c.g, t: str(c.t).slice(0, 200), s: str(c.s).slice(0, 240), next, note: str(n && n.value).trim().slice(0, HOP_NOTE), ...(c.ref ? { ref: c.ref } : {}) };
  }).filter(Boolean);
  const cpicks = contacts.map(c => {
    const box = q(`[data-hopc-on="${cssKey(c.k)}"]`); if (!box) return null;
    const n = q(`[data-hopc-note="${cssKey(c.k)}"]`);
    return { k: c.k.slice(0, 160), t: str(c.t).slice(0, 200), s: str(c.s).slice(0, 240), on: !!box.checked, note: str(n && n.value).trim().slice(0, HOP_NOTE) };
  }).filter(Boolean);
  return { picks, cpicks };
}
// Keep the choices across live re-renders, and show / hide each item's next step as it's ticked.
function hopRemember(form) {
  if (!HO.edit) return;
  const hop = HO.edit.hop || (HO.edit.hop = { p: {}, c: {} });
  form.querySelectorAll('[data-hop-on]').forEach(b => {
    const k = b.dataset.hopOn, r = form.querySelector(`[data-hop-next="${CSS.escape(k)}"]:checked`), n = form.querySelector(`[data-hop-note="${CSS.escape(k)}"]`);
    hop.p[k] = { on: b.checked, next: r ? r.value : '', note: n ? n.value : '' };
    const row = b.closest('.hop-item'); if (row) row.classList.toggle('on', b.checked);
  });
  form.querySelectorAll('[data-hopc-on]').forEach(b => {
    const k = b.dataset.hopcOn, n = form.querySelector(`[data-hopc-note="${CSS.escape(k)}"]`);
    hop.c[k] = { on: b.checked, note: n ? n.value : '' };
    const row = b.closest('.hop-item'); if (row) row.classList.toggle('on', b.checked);
  });
  form.querySelectorAll('.hop-opt').forEach(l => { const r = l.querySelector('input'); l.classList.toggle('on', !!(r && r.checked)); });
  const cnt = form.querySelector('[data-hop-count]');
  if (cnt) { const all = form.querySelectorAll('[data-hop-on]'); cnt.textContent = `${[...all].filter(b => b.checked).length} of ${all.length} handed over`; }
}

/* ---------------- reading it ---------------- */
// What the record says now, for the next holder: done, or still open (with its state).
function hopNow(p) {
  const [kind, a1, a2] = str(p.k).split(':');
  const act = (id) => actById(id);
  try {
    if (kind === 'act') { const a = act(a1); return !a ? null : { done: ['closed', 'rejected', 'withdrawn'].includes(a.stage), text: (ACT_STAGES[a.stage] || { label: a.stage }).label }; }
    if (kind === 'mt') { const m = meetingById(a1); if (!m) return null; const st = typeof moState === 'function' ? moState(m) : null; return m.status === 'cancelled' ? { done: true, text: 'Cancelled' } : st ? { done: false, text: st.text } : { done: m.status === 'held', text: m.status === 'held' ? 'Held and closed' : 'Planned' }; }
    if (kind === 'pub') { const a = act(a1); return a ? { done: !!(a.publicity || {}).done, text: (a.publicity || {}).done ? 'Marked ready' : 'Not ready yet' } : null; }
    if (kind === 'media') { const a = act(a1); const ok = a && (arr((a.media || {}).files).length || (a.media || {}).folderUrl); return a ? { done: !!ok, text: ok ? 'On Drive' : 'Nothing on Drive yet' } : null; }
    if (kind === 'post') { const a = act(a1); return a ? { done: !!a.posting, text: a.posting ? 'Posted' : 'Not posted yet' } : null; }
    if (kind === 'doc') { const a = act(a1); const c = a && typeof dstCell === 'function' ? dstCell(a, a2) : null; return c ? { done: c.st === 'ready', text: c.label } : null; }
    if (kind === 'save') { const d = S.data.documents.find(x => x.id === a1); const n = d && typeof dsFiles === 'function' ? dsFiles(d).length : 0; return d ? { done: n > 0, text: n ? 'Copy kept' : 'No copy kept yet' } : null; }
    if (kind === 'chk') { const a = act(a1); if (!a || typeof chkAllItems !== 'function' || !Array.isArray((S.data.chkAct || {})[a1])) return null; const n = hopChkOpen(a, p.role || '').length; return p.role ? { done: !n, text: n ? `${n} still open` : 'All ticked' } : null; }
    if (kind === 'agm') { const m = meetingById(a1); const it = m && typeof agmpItems === 'function' ? agmpItems(m).find(x => x.id === a2) : null; return it ? { done: !!it.done, text: it.done ? 'Done' : 'Not done yet' } : null; }
    if (kind === 'task') { const t = arr(S.data.tasks[a1]).find(x => x.id === a2); return t ? { done: !!t.done, text: t.done ? 'Done' : 'Not done yet' } : null; }
  } catch (_) { /* record not readable */ }
  return null;
}
function hopOpenBtn(p) {
  const r = p.ref; if (!r || !r.id) return '';
  if (r.v === 'activity' && actById(r.id)) return `<button class="btn btn-ghost btn-sm" data-act="open-activity" data-id="${esc(r.id)}"${r.tab ? ` data-tab="${esc(r.tab)}"` : ''}>Open</button>`;
  if (r.v === 'meeting' && meetingById(r.id)) return `<button class="btn btn-ghost btn-sm" data-act="open-meeting" data-id="${esc(r.id)}">Open</button>`;
  if (r.v === 'doc' && S.data.documents.some(d => d.id === r.id)) return `<button class="btn btn-ghost btn-sm" data-act="open-doc" data-id="${esc(r.id)}">Open</button>`;
  if (r.v === 'agm') return '<button class="btn btn-ghost btn-sm" data-act="nav" data-view="agm">AGM page</button>';
  if (r.v === 'view' && /^[a-z]+$/.test(r.id)) return `<button class="btn btn-ghost btn-sm" data-act="nav" data-view="${esc(r.id)}">Open</button>`;
  return '';
}
// Done: say so. Changed since it was handed over: what it is now. Unchanged: only for what was to be finished first.
function hopNowChip(p, now) {
  if (!now) return '';
  if (now.done) return `<span class="chip plain chip-approved">${ic('check', 12)} ${esc(now.text)}</span>`;
  if (!str(p.s).includes(now.text)) return `<span class="chip plain chip-pending">Now: ${esc(now.text)}</span>`;
  return p.next === 'finish' ? '<span class="chip plain chip-pending">Not finished yet</span>' : '';
}
function hopView(h) {
  const picks = arr(h.picks).filter(p => p && p.next && p.next !== 'skip');
  const cps = arr(h.cpicks).filter(c => c && c.on);
  const who = callName(h.fromName || '') || 'The outgoing holder';
  const heads = { continue: 'For you to continue', finish: `${who} said they’d finish these before handing over`, ref: 'For reference' };
  const row = (p) => {
    const now = hopNow({ ...p, role: h.role });
    return `<div class="li hop-read"><div class="li-main"><div class="li-title" style="white-space:normal">${esc(p.t)}</div><div class="li-sub" style="white-space:normal">${esc(p.s)}</div>
      ${p.note ? `<div class="chk-note">${esc(p.note)}</div>` : ''}</div>
      <div class="li-side">${hopNowChip(p, now)}${hopOpenBtn(p)}</div></div>`;
  };
  const work = HOP_NEXT.map(([v]) => ({ v, list: picks.filter(p => p.next === v) })).filter(x => x.list.length)
    .map(x => `<div class="hop-group"><div class="hop-gh">${esc(heads[x.v])} <span class="muted">${x.list.length}</span></div><div class="list">${x.list.map(row).join('')}</div></div>`).join('');
  const contacts = cps.map(c => `<div class="li"><div class="li-main"><div class="li-title" style="white-space:normal">${esc(c.t)}</div><div class="li-sub" style="white-space:normal">${esc(c.s)}</div>${c.note ? `<div class="chk-note">${esc(c.note)}</div>` : ''}</div></div>`).join('');
  return { work, contacts, has: Array.isArray(h.picks) || Array.isArray(h.cpicks) };
}
