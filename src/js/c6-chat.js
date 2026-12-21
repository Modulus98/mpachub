/* ================= Activity chats with AI summaries (since 9.0, prefix cht) =================
   One chat per activity for the committee, the Advisors and that event's crew. Former committee members read them.
   chats/{actId}/msgs/{id} = { text ≤ 1000, by, byName, byRole, at, reply?: { id, byName, text ≤ 140 }, edited? }
   chatMeta/{actId}       = { lastAt, lastBy, lastByName, lastText ≤ 140, lastId }  (written with each message, for the list)
   chatSums/{actId}       = written only by the Hub's server (api/chat-summary.js, an open model on Groq):
                            { overview, decisions[], todos[{ who, what, due }], questions[], at, by, byName, model, upTo, n,
                              newN, omitted, day, dayCount, older[≤ 5] }; Advisors may delete it.
   Unread: localStorage mpac-chat-seen:<uid> = { actId: newest message time seen }. No inbox notices for messages. */
const CHT_TEXT = 1000, CHT_PAGE = 150, CHT_OPEN = ['idea', 'recommended', 'approved', 'director', 'planning', 'held'];
const CHT = { act: '', me: null, unsub: [], metaW: {}, limit: CHT_PAGE, menu: '', reply: null, stick: true, count: -1, restore: null, tab: 'open', sumFull: false, older: false };

/* ---------------- who ---------------- */
const chtStaff = () => isAdmin() || (S.me && S.me.type === 'member');
const chtRole = () => (isAdmin() ? 'Advisor' : S.me.type === 'member' ? (myRole() || 'Committee') : 'Event crew');
const chtCanPost = (a) => !!a && !S.viewAs && (chtStaff() || isCrew()) && CHT_OPEN.includes(a.stage);
const chtCanSum = (a) => !!a && !S.viewAs && (chtStaff() || isCrew());
const chtIsMod = (a) => isAdmin() || PLANNER_ROLES.includes(myRole()) || (!!a && S.me.type === 'member' && !!a.director && a.director.uid === S.me.uid);
// the activities whose chats I see: all but withdrawn ideas and past records (crew: their events, from crewViews)
const chtActs = () => arr(S.data.activities).filter(a => a.stage !== 'withdrawn' && !a.legacy);
const chtAct = () => (S.chatId ? chtActs().find(a => a.id === S.chatId) || null : null);
const chtMeta = (id) => arr(S.data.chatMeta).find(m => m.id === id) || null;

/* ---------------- loading ---------------- */
HOOKS.watch.push(({ w, me }) => {
  CHT.metaW = {}; CHT.act = ''; CHT.unsub = [];
  if (me.type === 'clubmember') return;
  if (me.type !== 'crew') { w('chatMeta', 'chatMeta', null, { quiet: true }); return; }
  S.data.chatMeta = [];   // crew: one watcher per event of theirs (chtCrewMeta, after each render)
});
function chtCrewMeta() {
  if (!isCrew()) return;
  chtActs().forEach(a => {
    if (CHT.metaW[a.id]) return;
    const off = Backend.watchDoc('chatMeta', a.id, (d) => {
      const rest = arr(S.data.chatMeta).filter(m => m.id !== a.id);
      S.data.chatMeta = d ? rest.concat([d]) : rest; scheduleRender();
    }, () => {});
    CHT.metaW[a.id] = off; watchers.push(off);
  });
}
function chtStop() { CHT.unsub.forEach(f => { try { f(); } catch (_) {} }); CHT.unsub = []; CHT.act = ''; }
function chtStart(id) {
  chtStop();
  CHT.act = id; CHT.me = S.me; CHT.count = -1;
  S.data.chatMsgs = null; S.data.chatSum = null; CHT.err = '';
  const off1 = Backend.watchCol(`chats/${id}/msgs`, (list) => { if (CHT.act !== id) return; S.data.chatMsgs = list.slice().reverse(); CHT.err = ''; scheduleRender(); }, null,
    (e) => { if (CHT.act !== id) return; S.data.chatMsgs = []; CHT.err = friendlyError(e); scheduleRender(); }, { order: ['at', 'desc'], limit: CHT.limit });
  const off2 = Backend.watchDoc('chatSums', id, (d) => { if (CHT.act !== id) return; S.data.chatSum = d; scheduleRender(); }, () => {});
  CHT.unsub = [off1, off2]; watchers.push(off1, off2);
}
function chtOpen(id) {
  S.chatId = id; CHT.limit = CHT_PAGE; CHT.reply = null; CHT.menu = ''; CHT.stick = true; CHT.sumFull = false; CHT.older = false;
  if (CHT.act === id) CHT.count = -1;
  S.view = 'chat'; closeModal(); render();
}

/* ---------------- unread ---------------- */
const chtSeenKey = () => `mpac-chat-seen:${(S.me || {}).uid}`;
function chtSeen() { try { return JSON.parse(localStorage.getItem(chtSeenKey()) || '{}') || {}; } catch (_) { return {}; } }
function chtSetSeen(id, at) { const s = chtSeen(); if (num(s[id]) >= at) return false; s[id] = at; try { localStorage.setItem(chtSeenKey(), JSON.stringify(s)); } catch (_) {} return true; }
const chtIsNew = (id, seen) => { const m = chtMeta(id); return !!m && m.lastBy !== (S.me || {}).uid && num(m.lastAt) > num((seen || chtSeen())[id]); };
function chtUnreadN() { if (!S.me || S.me.type === 'clubmember') return 0; const seen = chtSeen(); return chtActs().filter(a => !(S.view === 'chat' && S.chatId === a.id) && chtIsNew(a.id, seen)).length; }

HOOKS.afterRender.push(() => {
  if (!S.me) return;
  chtCrewMeta();
  if (S.view !== 'chat') { if (CHT.act) chtStop(); return; }
  if (S.chatId && (CHT.act !== S.chatId || CHT.me !== S.me)) { chtStart(S.chatId); return; }
  const msgs = S.data.chatMsgs; if (!msgs) return;
  const m = chtMeta(S.chatId), last = Math.max(num(m && m.lastAt), ...msgs.map(x => num(x.at)), 0);
  if (last && chtSetSeen(S.chatId, last)) scheduleRender();   // clears the menu's count
  const H = () => document.documentElement.scrollHeight;
  if (CHT.restore != null) { window.scrollTo(0, H() - CHT.restore); CHT.restore = null; }
  else if (CHT.count !== msgs.length && (CHT.stick || CHT.count < 0)) window.scrollTo(0, H());
  CHT.count = msgs.length;
});
document.addEventListener('scroll', () => {
  if (S.view === 'chat') CHT.stick = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 140;
}, { passive: true });

/* ---------------- the Chats list ---------------- */
HOOKS.nav.push({ v: 'chats', icon: 'chat', who: 'both', after: 'wall', crew: true, former: true, badge: () => chtUnreadN() });
HOOKS.views.chats = { title: 'Chats', render: chtListRender };
HOOKS.views.chat = { title: 'Chat', render: chtRender, parent: 'chats' };

function chtListRender() {
  const seen = chtSeen(), all = chtActs();
  const open = all.filter(a => CHT_OPEN.includes(a.stage)), done = all.filter(a => !CHT_OPEN.includes(a.stage) && chtMeta(a.id));
  const list = (CHT.tab === 'closed' ? done : open).slice().sort((a, b) => {
    const ma = chtMeta(a.id), mb = chtMeta(b.id);
    return (num(mb && mb.lastAt) - num(ma && ma.lastAt)) || str(actDate(b)).localeCompare(str(actDate(a)));
  });
  const row = (a) => {
    const m = chtMeta(a.id), fresh = chtIsNew(a.id, seen);
    return `<button class="li li-click cht-row ${fresh ? 'new' : ''}" data-act="cht-open" data-id="${esc(a.id)}" data-cht-row="${esc(a.id)}">
      <span class="cht-avatar">${ic('chat', 17)}</span>
      <div class="li-main"><div class="li-title">${esc(a.title)}</div>
        <div class="li-sub">${m ? `<b>${esc(m.lastByName || '')}:</b> ${esc(m.lastText || '')}` : 'No messages yet'}</div></div>
      <div class="li-side">${m ? `<span class="small muted">${esc(chtWhen(m.lastAt))}</span>` : ''}${fresh ? '<span class="cht-dot" aria-label="New messages"></span>' : ''}${actChip(a)}</div></button>`;
  };
  const sub = isCrew() ? 'One chat for each event you help with: the committee, the Advisors and the event’s crew.'
    : 'One chat for each activity: the committee, the Advisors and that event’s crew. An AI summary is made when someone asks for one.';
  return pageHead('Chats', sub) +
    (isCrew() ? '' : `<div class="row row-wrap" style="margin-bottom:14px"><div class="seg" role="tablist">
      <button class="${CHT.tab !== 'closed' ? 'on' : ''}" data-act="cht-tab" data-k="open">Active <span class="muted">${open.length}</span></button>
      <button class="${CHT.tab === 'closed' ? 'on' : ''}" data-act="cht-tab" data-k="closed">Closed <span class="muted">${done.length}</span></button></div></div>`) +
    `<div class="card">${list.length ? `<div class="list">${list.map(row).join('')}</div>`
      : emptyState('chat', CHT.tab === 'closed' ? 'No closed chats' : 'No activities to chat about yet', CHT.tab === 'closed' ? 'Chats of closed activities stay here to read.' : 'Each activity gets its own chat once it’s proposed.')}</div>`;
}
function chtWhen(ms) {
  if (!ms) return '';
  const d = new Date(ms), day = toDateStr(d), t = fmtTime(pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
  if (day === todayStr()) return t;
  if (day === addDays(todayStr(), -1)) return 'Yesterday';
  return `${d.getDate()} ${MON3[d.getMonth()]}`;
}

/* ---------------- one chat ---------------- */
function chtLinkify(h) {
  // h is already escaped: only plain https links become links (opened in a new tab)
  return h.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
}
function chtMsgHtml(m, prev, a) {
  const mine = m.by === S.me.uid, d = new Date(num(m.at)), day = toDateStr(d);
  const pday = prev ? toDateStr(new Date(num(prev.at))) : '';
  const sep = day !== pday ? `<div class="cht-day"><span>${day === todayStr() ? 'Today' : day === addDays(todayStr(), -1) ? 'Yesterday' : esc(fmtDate(day))}</span></div>` : '';
  const grouped = !sep && prev && prev.by === m.by && num(m.at) - num(prev.at) < 5 * 60e3;
  const t = fmtTime(pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
  const canEdit = mine && chtCanPost(a), canDel = !S.viewAs && ((mine && (chtStaff() || isCrew())) || chtIsMod(a));
  const menu = CHT.menu === m.id ? `<div class="cht-menu" role="menu">
      ${chtCanPost(a) ? `<button class="btn btn-ghost btn-sm" data-act="cht-reply" data-id="${esc(m.id)}">${ic('undo', 13)} Reply</button>` : ''}
      ${canEdit ? `<button class="btn btn-ghost btn-sm" data-act="cht-edit" data-id="${esc(m.id)}">${ic('edit', 13)} Edit</button>` : ''}
      ${canDel ? `<button class="btn btn-ghost btn-sm" data-act="cht-del" data-id="${esc(m.id)}">${ic('trash', 13)} Delete</button>` : ''}
      <button class="btn btn-ghost btn-sm" data-act="cht-copy" data-id="${esc(m.id)}">${ic('copy', 13)} Copy</button></div>` : '';
  return `${sep}<div class="cht-msg ${mine ? 'me' : ''} ${grouped ? 'grp' : ''}" data-cht-msg="${esc(m.id)}">
    ${!grouped && !mine ? `<div class="cht-who"><b>${esc(m.byName || '')}</b> <span>${esc(m.byRole || '')}</span></div>` : ''}
    <div class="cht-line"><div class="cht-bubble">
      ${m.reply ? `<div class="cht-quote"><b>${esc(m.reply.byName || '')}</b>${esc(m.reply.text || '')}</div>` : ''}
      <div class="cht-text">${chtLinkify(esc(m.text))}</div>
      <div class="cht-time">${esc(t)}${m.edited ? ' · edited' : ''}</div></div>
      <button class="cht-more" data-act="cht-menu" data-id="${esc(m.id)}" aria-label="Message options" aria-expanded="${CHT.menu === m.id}"><span aria-hidden="true">⋯</span></button></div>
    ${menu}</div>`;
}
function chtSumCard(a, msgs) {
  const s = S.data.chatSum, n = msgs.length;
  const fresh = s ? msgs.filter(m => num(m.at) > num(s.upTo)).length : n;
  const can = chtCanSum(a);
  const btn = !can ? '' : s
    ? (fresh ? `<button class="btn btn-primary btn-sm" data-act="cht-sum">${ic('sparkle', 14)} Update summary (${fresh} new)</button>` : `<span class="chip">${ic('check', 12)} Up to date</span>`)
    : `<button class="btn btn-primary btn-sm" data-act="cht-sum" ${n < 2 ? 'disabled' : ''}>${ic('sparkle', 14)} Summarize this chat</button>`;
  if (!s) return `<div class="card cht-sum" data-cht-sum><div class="card-head"><div><h3>${ic('sparkle', 16)} AI summary</h3>
    <div class="sub">The decisions, to-dos and open questions so far, for anyone catching up. Messages go to an open AI model (on Groq) only when someone presses Summarize.</div></div>${btn}</div></div>`;
  const li = (xs) => `<ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const todos = arr(s.todos).map(t => `${t.who ? t.who + ': ' : ''}${t.what}${t.due ? ' (' + t.due + ')' : ''}`);
  const parts = [
    arr(s.decisions).length ? `<div class="cht-sum-h">Decisions</div>${li(arr(s.decisions))}` : '',
    todos.length ? `<div class="cht-sum-h">To-dos</div>${li(todos)}` : '',
    arr(s.questions).length ? `<div class="cht-sum-h">Open questions</div>${li(arr(s.questions))}` : '',
  ].join('');
  const older = arr(s.older);
  const demo = str(s.model).startsWith('demo');
  return `<div class="card cht-sum" data-cht-sum><div class="card-head"><div><h3>${ic('sparkle', 16)} AI summary</h3>
      <div class="sub">${num(s.n)} message${num(s.n) === 1 ? '' : 's'} up to ${esc(fmtStamp(s.upTo))} · asked by ${esc(s.byName || '')}</div></div>${btn}</div>
    <div class="card-body"><p class="cht-sum-ov">${esc(s.overview || '')}</p>
      ${parts ? (CHT.sumFull ? parts : '') + `<button class="link-btn small" data-act="cht-sum-full">${CHT.sumFull ? 'Show less' : 'Show decisions, to-dos and questions'}</button>` : ''}
      ${num(s.omitted) ? `<p class="small muted">${num(s.omitted)} older message${num(s.omitted) === 1 ? ' was' : 's were'} too many to include.</p>` : ''}
      <p class="small muted cht-sum-note">${demo ? 'Demo: made in your browser by simple rules, not by the AI.' : `Made by an AI model (${esc(s.model || 'open model')}); it can be wrong, so check before acting.`}</p>
      ${older.length ? `<button class="link-btn small" data-act="cht-older">${CHT.older ? 'Hide' : 'Show'} earlier summaries (${older.length})</button>${CHT.older ? older.map(o => `<div class="cht-sum-old"><div class="small muted">Up to ${esc(fmtStamp(o.upTo))} · ${esc(o.byName || '')}</div><p>${esc(o.overview || '')}</p></div>`).join('') : ''}` : ''}
      ${isAdmin() && !S.viewAs ? `<div><button class="link-btn small" data-act="cht-sum-del">Remove the summary</button></div>` : ''}</div></div>`;
}
function chtRender() {
  const a = chtAct();
  if (!a) return pageHead('Chat not found', 'The activity may have been withdrawn or deleted.', `<button class="btn btn-ghost" data-act="nav" data-view="chats">${ic('chevL', 16)} Chats</button>`);
  const msgs = S.data.chatMsgs;
  const crewN = arr(a.crew).length;
  const head = `<div class="doc-top cht-top"><button class="link-btn small" data-act="nav" data-view="chats">${ic('chevL', 14)} Chats</button>
      ${isCrew() ? '' : `<button class="link-btn small" data-act="open-activity" data-id="${esc(a.id)}">Open the activity ${ic('chevR', 14)}</button>`}</div>
    <div class="page-head" style="margin-bottom:12px"><div><div class="row row-wrap" style="gap:8px;margin-bottom:6px"><span class="kind-tag">Chat</span>${actChip(a)}</div>
      <h1>${esc(a.title)}</h1><p>The committee, the Advisors${crewN ? ` and ${crewN} event crew` : ''} · ${esc(actWhen(a))}</p></div></div>`;
  if (!msgs) return `<div class="cht-page">${head}<div class="card">${emptyState('chat', 'Loading the chat…')}</div></div>`;
  const more = msgs.length >= CHT.limit ? `<div class="cht-older"><button class="btn btn-ghost btn-sm" data-act="cht-more">Show earlier messages</button></div>` : '';
  const list = msgs.length ? msgs.map((m, i) => chtMsgHtml(m, msgs[i - 1], a)).join('')
    : `<div class="cht-empty">${ic('chat', 28)}<b>No messages yet</b><span>Say hello, or ask what needs doing.</span></div>`;
  const draft = str((S.chtDraft || {})[a.id]);
  const compose = chtCanPost(a) ? `<div class="cht-compose" data-cht-compose>
      ${CHT.reply ? `<div class="cht-replybar"><div><b>Replying to ${esc(CHT.reply.byName)}</b><span>${esc(CHT.reply.text)}</span></div><button class="icon-btn" data-act="cht-reply-x" aria-label="Cancel the reply">${ic('x', 14)}</button></div>` : ''}
      <div class="cht-compose-row"><textarea class="input" id="cht-text" data-cht-draft rows="${Math.min(6, Math.max(1, draft.split('\n').length))}" maxlength="${CHT_TEXT}" placeholder="Message" aria-label="Message">${esc(draft)}</textarea>
      <button class="btn btn-primary cht-send" data-act="cht-send" aria-label="Send">${ic('send', 16)}</button></div>
      <div class="small muted cht-count" data-cht-count ${draft.length > CHT_TEXT - 200 ? '' : 'hidden'}>${draft.length}/${CHT_TEXT}</div></div>`
    : `<div class="cht-compose cht-ro small muted">${isFormer() || S.viewAs ? 'View only.' : 'This activity is ' + esc((ACT_STAGES[a.stage] || { label: a.stage }).label.toLowerCase()) + ': the chat stays here to read.'}</div>`;
  return `<div class="cht-page">${head}${CHT.err ? `<div class="banner" role="alert">${ic('alert', 17)}<div>${esc(CHT.err)}</div></div>` : ''}` +
    chtSumCard(a, msgs) + `<div class="cht-list" data-cht-list>${more}${list}</div>${compose}</div>`;
}

/* ---------------- typing ---------------- */
document.addEventListener('input', (e) => {
  const t = e.target;
  if (!(t.matches && t.matches('[data-cht-draft]')) || !S.chatId) return;
  S.chtDraft = S.chtDraft || {}; S.chtDraft[S.chatId] = t.value;
  t.rows = Math.min(6, Math.max(1, t.value.split('\n').length));
  const c = document.querySelector('[data-cht-count]'); if (c) { c.textContent = `${t.value.length}/${CHT_TEXT}`; c.hidden = t.value.length <= CHT_TEXT - 200; }
});
document.addEventListener('keydown', (e) => {
  const t = e.target;
  if (!(t.matches && t.matches('[data-cht-draft]')) || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  // a keyboard sends with Enter (Shift+Enter for a new line); on a phone Enter is a new line and the button sends
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
  e.preventDefault(); chtSend();
});
const chtClean = (s) => str(s).replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, CHT_TEXT);
async function chtSend() {
  const a = chtAct(); if (!chtCanPost(a)) return;
  const text = chtClean((S.chtDraft || {})[a.id]); if (!text) return;
  const id = Backend.newId(`chats/${a.id}/msgs`);
  const msg = { text, by: S.me.uid, byName: str(S.me.name).slice(0, 120) || myEmail(), byRole: chtRole(), at: now() };
  if (CHT.reply) msg.reply = { id: CHT.reply.id, byName: str(CHT.reply.byName).slice(0, 120), text: str(CHT.reply.text).slice(0, 140) };
  const meta = { lastAt: msg.at, lastBy: msg.by, lastByName: msg.byName, lastText: text.replace(/\s+/g, ' ').slice(0, 140), lastId: id };
  const keepReply = CHT.reply;
  S.chtDraft[a.id] = ''; CHT.reply = null; CHT.stick = true; render();
  try { await Backend.batch([{ op: 'set', col: `chats/${a.id}/msgs`, id, data: msg }, { op: 'set', col: 'chatMeta', id: a.id, data: meta }]); }
  catch (e) { S.chtDraft[a.id] = text; CHT.reply = keepReply; render(); toast(friendlyError(e), true); }
}
const chtMsg = (id) => arr(S.data.chatMsgs).find(m => m.id === id) || null;

/* ---------------- the AI summary ---------------- */
const CHT_SUM_ERR = {
  'no-ai-key': 'AI summaries aren’t set up yet: an Advisor adds the Groq key (GROQ_API_KEY) in Vercel. See the README.',
  'not-configured': 'The Hub’s server has no Firebase key yet (FIREBASE_SERVICE_ACCOUNT in Vercel).',
  'daily-limit': 'This chat has had its summaries for today. Try again tomorrow.',
  'ai-busy': 'The free AI service is busy or at its limit. Try again in a few minutes.',
  'ai-failed': 'The AI couldn’t make a summary this time. Try again.',
  'ai-key-bad': 'Groq refused the key: check GROQ_API_KEY in Vercel, then redeploy.',
  'not-allowed': 'Only people in this chat can summarize it.',
  'too-few': 'Write a few messages first.',
  'no-answer': 'The Hub’s server didn’t answer: deploy from GitHub so api/chat-summary.js is on the site.',
  'sign-in-required': 'Sign in again, then try once more.',
};
async function chtSummarize(el) {
  const a = chtAct(); if (!chtCanSum(a)) return;
  if (Backend.mode !== 'firebase') return withBusy(el, async () => { await new Promise(r => setTimeout(r, 400)); await chtDemoSummary(a); toast('Summary updated (demo)'); });
  await withBusy(el, async () => {
    let r;
    try {
      const tok = await Backend.idToken();
      const res = await fetch('/api/chat-summary', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: JSON.stringify({ actId: a.id }) });
      r = await res.json().catch(() => ({ error: 'no-answer' }));
    } catch (_) { r = { error: 'no-answer' }; }
    if (r && r.ok) { CHT.sumFull = true; toast(r.note === 'nothing-new' ? 'Nothing new to summarize' : r.note === 'recent' ? 'It was summarized a moment ago' : 'Summary updated'); return; }
    toast(CHT_SUM_ERR[r && r.error] || 'The summary didn’t work: ' + str(r && r.error), true);
  });
}
// Demo mode has no server: a rough summary by simple rules, clearly labelled, so the page can be tried.
async function chtDemoSummary(a) {
  const prev = S.data.chatSum, msgs = arr(S.data.chatMsgs).filter(m => num(m.at) > num(prev && prev.upTo));
  if (!msgs.length) return;
  const cut = (s, n = 160) => { s = str(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const people = [...new Set(msgs.map(m => m.byName))];
  const decisions = msgs.filter(m => /\b(decided|agreed|confirmed?|final|booked|let'?s go with|we'?ll (use|go with))\b/i.test(m.text)).map(m => `${cut(m.text)} (${m.byName})`);
  const firstNames = Object.fromEntries(chtPeople(a).map(p => [str(p.name).split(' ')[0].toLowerCase(), p.name]));
  const todos = msgs.filter(m => /\b(i'?ll|i will|i can|can you|could you|please|need to|will do)\b/i.test(m.text)).map(m => {
    const tag = /^(\w+)[,:]/.exec(m.text) || /\b(\w+), can you\b/i.exec(m.text);
    const who = /\b(i'?ll|i will|i can|will do)\b/i.test(m.text) ? m.byName : (tag && firstNames[tag[1].toLowerCase()]) || (/please/i.test(m.text) ? 'Everyone' : '');
    const due = (/\bby ((?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|tonight|\d{1,2}(?:[.:]\d{2})? ?(?:am|pm))\b/i.exec(m.text) || [])[1] || '';
    return { who, what: cut(m.text, 140), due };
  });
  const answered = new Set(msgs.filter(m => m.reply).map(m => m.reply.id));
  const questions = msgs.filter(m => /\?\s*$/.test(m.text) && !answered.has(m.id)).map(m => `${cut(m.text)} (${m.byName})`);
  const sum = {
    overview: `${prev ? 'Since the last summary: ' : ''}${msgs.length} message${msgs.length === 1 ? '' : 's'} from ${people.slice(0, 4).join(', ')}${people.length > 4 ? ' and others' : ''} about ${a.title}.`,
    decisions: arr(prev && prev.decisions).concat(decisions).slice(-8),
    todos: arr(prev && prev.todos).concat(todos).slice(-10),
    questions: questions.slice(-6),
    at: now(), by: S.me.uid, byName: S.me.name, model: 'demo (in the browser)',
    upTo: num(msgs[msgs.length - 1].at), n: num(prev && prev.n) + msgs.length, newN: msgs.length, omitted: 0,
    older: prev ? [{ overview: prev.overview, upTo: prev.upTo, byName: prev.byName, at: prev.at }].concat(arr(prev.older)).slice(0, 5) : [],
  };
  await Backend.setDoc('chatSums', a.id, sum);
}
// everyone in an activity's chat (for names): the committee, the Advisors and the crew
function chtPeople(a) {
  const out = arr(S.data.members).map(m => ({ name: m.name })).concat(arr(S.data.admins).map(x => ({ name: x.name })), arr(a && a.crew).map(c => ({ name: c.name })));
  return out.filter(p => p.name);
}

/* ---------------- actions ---------------- */
Object.assign(ACTS, {
  'cht-open'(d) { chtOpen(d.id); },
  'cht-tab'(d) { CHT.tab = d.k === 'closed' ? 'closed' : 'open'; render(); },
  'cht-send'() { chtSend(); },
  'cht-menu'(d) { CHT.menu = CHT.menu === d.id ? '' : d.id; render(); },
  'cht-reply'(d) {
    const m = chtMsg(d.id); if (!m) return;
    CHT.reply = { id: m.id, byName: m.byName, text: str(m.text).replace(/\s+/g, ' ').slice(0, 140) }; CHT.menu = '';
    render(); const t = document.getElementById('cht-text'); if (t) t.focus();
  },
  'cht-reply-x'() { CHT.reply = null; render(); },
  async 'cht-copy'(d) { const m = chtMsg(d.id); CHT.menu = ''; render(); try { await navigator.clipboard.writeText(str(m && m.text)); toast('Copied'); } catch (_) { toast('Couldn’t copy', true); } },
  'cht-edit'(d) {
    const m = chtMsg(d.id); CHT.menu = ''; if (!m) return render();
    openModal(`${modalHead('Edit your message')}<form data-form="cht-edit" data-id="${esc(m.id)}"><div class="modal-body">
      <textarea class="input" name="text" id="cht-edit-text" rows="5" maxlength="${CHT_TEXT}" required>${esc(m.text)}</textarea></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
  },
  async 'cht-del'(d) {
    const a = chtAct(), m = chtMsg(d.id); CHT.menu = ''; if (!a || !m) return render();
    const ok = await confirmDialog({ title: 'Delete this message?', body: m.by === S.me.uid ? 'It’s removed for everyone in the chat.' : `${esc(m.byName)}’s message is removed for everyone in the chat.`, confirm: 'Delete', danger: true });
    if (!ok) return render();
    try { await Backend.deleteDoc(`chats/${a.id}/msgs`, m.id); toast('Deleted'); } catch (e) { toast(friendlyError(e), true); }
  },
  'cht-more'() {
    CHT.limit += CHT_PAGE; CHT.restore = document.documentElement.scrollHeight - window.scrollY;
    if (CHT.act) { const id = CHT.act; CHT.act = ''; chtStart(id); }
  },
  async 'cht-sum'(d, el) { await chtSummarize(el); },
  'cht-sum-full'() { CHT.sumFull = !CHT.sumFull; render(); },
  'cht-older'() { CHT.older = !CHT.older; render(); },
  async 'cht-sum-del'() {
    const a = chtAct(); if (!a || !isAdmin()) return;
    if (!(await confirmDialog({ title: 'Remove the summary?', body: 'The AI summary and the earlier ones are removed for everyone. The messages stay.', confirm: 'Remove', danger: true }))) return;
    try { await Backend.deleteDoc('chatSums', a.id); toast('Removed'); } catch (e) { toast(friendlyError(e), true); }
  },
});
FORMS['cht-edit'] = async (form, fd, btn) => {
  const a = chtAct(), m = chtMsg(form.dataset.id); if (!a || !m) return closeModal();
  const text = chtClean(fd.get('text')); if (!text) return formErr(form, 'Write something, or delete the message instead.');
  if (text === m.text) return closeModal();
  await withBusy(btn, async () => {
    try { await Backend.updateDoc(`chats/${a.id}/msgs`, m.id, { text, edited: now() }); closeModal(); toast('Saved'); }
    catch (e) { formErr(form, friendlyError(e)); }
  });
};

/* ---------------- on the activity page, and for the crew ---------------- */
HOOKS.actCards.push((a, tab) => {
  if (tab !== 'overview' || isCrew() || !a || a.legacy || a.stage === 'withdrawn' || !(chtStaff() || isFormer())) return '';
  const m = chtMeta(a.id), fresh = chtIsNew(a.id);
  return `<div class="card cht-card"><div class="card-head"><div><h3>${ic('chat', 16)} Chat</h3>
    <div class="sub">${m ? `<b>${esc(m.lastByName || '')}:</b> ${esc(m.lastText || '')} · ${esc(chtWhen(m.lastAt))}` : 'The committee, the Advisors and the event crew talk it through here. Nothing yet.'}</div></div>
    <button class="btn ${fresh ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="cht-open" data-id="${esc(a.id)}">${fresh ? 'New messages' : 'Open the chat'}</button></div></div>`;
});
function chtBtn(a) {
  if (!a || a.stage === 'withdrawn') return '';
  const fresh = chtIsNew(a.id);
  return `<button class="btn ${fresh ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="cht-open" data-id="${esc(a.id)}">${ic('chat', 14)} Chat${fresh ? ' · new' : ''}</button>`;
}

/* ---------------- Club settings: is the AI set up? ---------------- */
HOOKS.settingsCards.push(() => `<div class="card"><div class="card-head"><div><h3>${ic('sparkle', 16)} AI: chat summaries and reading documents</h3>
  <div class="sub">An open AI model on Groq (free tier) summarizes each activity’s chat, and sorts a document read with <b>Read a document</b> into the form. Set up once in Vercel: <b>GROQ_API_KEY</b> (from console.groq.com → API Keys), then redeploy. Messages are sent only when someone presses Summarize; a document’s text (never the picture) only when someone reads one. Without it, documents are still read and matched by their labels.</div></div>
  <button class="btn btn-ghost btn-sm" data-act="cht-check">${ic('check', 14)} Check the setup</button></div></div>`);
ACTS['cht-check'] = async (d, el) => {
  if (Backend.mode !== 'firebase') return toast('Demo: summaries are made in the browser by simple rules.');
  await withBusy(el, async () => {
    let r;
    try { const tok = await Backend.idToken(); const res = await fetch('/api/chat-summary', { headers: { Authorization: 'Bearer ' + tok } }); r = await res.json().catch(() => ({ error: 'no-answer' })); }
    catch (_) { r = { error: 'no-answer' }; }
    if (!r || !r.ok) return toast(CHT_SUM_ERR[r && r.error] || 'The check didn’t work: ' + str(r && r.error), true);
    const yes = (b, t) => b ? `<span class="good">${ic('check', 12)} ${t}</span>` : `<span class="bad">Not set: see the README</span>`;
    openModal(`${modalHead('AI chat summaries')}<div class="modal-body"><dl class="kv" style="margin:0">
      <dt>Firebase key (FIREBASE_SERVICE_ACCOUNT)</dt><dd>${yes(r.configured.serviceAccount, 'Set')}</dd>
      <dt>Groq key (GROQ_API_KEY)</dt><dd>${yes(r.configured.groqKey, 'Set')}</dd>
      <dt>Models, in order</dt><dd>${esc(arr(r.models).join(', '))}</dd></dl></div>
      <div class="modal-foot"><button class="btn btn-primary" data-act="close-modal">OK</button></div>`);
  });
};

/* ---------------- demo: chats on two events ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, put } = ctx, H = 3600e3, M = 60e3;
  const P = (uid) => ctx.people.find(p => p.uid === uid) || { uid, name: uid, role: '' };
  const who = (uid) => uid === 'demo-crew' ? { by: uid, byName: DEMO_CREW[0].name, byRole: 'Event crew' }
    : uid.startsWith('demo-adv') ? { by: uid, byName: (ctx.admins.find(a => a.uid === uid) || {}).name || 'Advisor', byRole: 'Advisor' }
    : { by: uid, byName: P(uid).name, byRole: P(uid).role };
  const chat = (act, rows) => {
    let last = null;
    rows.forEach(([id, uid, at, text, re]) => {
      const m = { text, ...who(uid), at };
      if (re) { const r = rows.find(x => x[0] === re); m.reply = { id: re, byName: who(r[1]).byName, text: r[3].slice(0, 140) }; }
      put(`chats/${act}/msgs`, id, m); last = { id, ...m };
    });
    put('chatMeta', act, { lastAt: last.at, lastBy: last.by, lastByName: last.byName, lastText: last.text.slice(0, 140), lastId: last.id });
  };
  const d2 = t - 2 * 24 * H, d1 = t - 24 * H;
  chat('act-openmic', [
    ['om1', 'demo-mm', d2, 'Hi all, this is the chat for Open Mic Night. Sign-ups so far: 9 performers. Target is 12.'],
    ['om2', 'demo-pub', d2 + 12 * M, 'Poster goes up tomorrow morning. Can someone confirm the start time is 7.30 pm?'],
    ['om3', 'demo-mm', d2 + 20 * M, 'Yes, 7.30 pm start, doors open at 7.', 'om2'],
    ['om4', 'demo-crew', d2 + 41 * M, 'I can handle the sign-up table at the door.'],
    ['om5', 'demo-pres', d2 + 3 * H, 'Decided: we’ll use the Student Lounge, not the cafeteria. Booking confirmed with Student Affairs.'],
    ['om6', 'demo-tre', d2 + 4 * H, 'Snack budget is RM 150. Please keep the receipts and claim in the Hub.'],
    ['om7', 'demo-mm', d1, 'Arjun, can you borrow two mic stands from the music room by Thursday?'],
    ['om8', 'demo-pr', d1 + 25 * M, 'Will do, I’ll collect them on Thursday after class.', 'om7'],
    ['om9', 'demo-crew', d1 + 2 * H, 'Do we need a sound check before 7? What time should the crew arrive?'],
    ['om10', 'demo-mm', d1 + 2 * H + 15 * M, 'Crew please arrive by 6 pm for the sound check.', 'om9'],
    ['om11', 'demo-pub', d1 + 5 * H, 'Instagram post is scheduled for Friday 9 am.'],
    ['om12', 'demo-sec', t - 5 * H, 'Should we collect the performers’ song lists in advance for the MC script?'],
    ['om13', 'demo-adv1', t - 3 * H, 'Please end by 10 pm, as the venue rules say.'],
    ['om14', 'demo-mm', t - 2 * H, 'Noted, the last performer goes on at 9.40 pm.', 'om13'],
  ]);
  const c0 = t - 9 * 24 * H;
  const crows = [
    ['cc1', 'demo-vp', c0, 'Run-through on Saturday at 2 pm in the hall. All performers please come.'],
    ['cc2', 'demo-mm', c0 + H, 'I’ll record the full show for the club’s YouTube.'],
    ['cc3', 'demo-sec', c0 + 3 * H, 'The programme booklet draft is in the shared folder. Please check your names are spelled right.'],
    ['cc4', 'demo-vp', c0 + 5 * H, 'Agreed: 8 performances, 10 minutes each.'],
    ['cc5', 'demo-tre', c0 + 24 * H, 'Ticket money so far: RM 640.'],
    ['cc6', 'demo-mm', t - 5 * 24 * H, 'Photos and videos are uploaded to Drive.'],
    ['cc7', 'demo-vp', t - 5 * 24 * H + 2 * H, 'Thanks everyone! Please send your feedback in the Hub by Friday.'],
  ];
  chat('act-concert', crows);
  put('chatSums', 'act-concert', {
    overview: 'Final preparations for the Mid-term Acoustic Concert: the run-through, recording the show, checking the programme booklet and ticket sales.',
    decisions: ['8 performances of 10 minutes each (Muhammad Irfan)', 'Run-through on Saturday at 2 pm in the hall'],
    todos: [{ who: P('demo-mm').name, what: 'Record the full show for the club’s YouTube', due: 'Concert day' }, { who: 'Everyone', what: 'Check names in the programme booklet draft', due: '' }],
    questions: [], at: crows[4][2] + H, by: 'demo-sec', byName: P('demo-sec').name, model: 'openai/gpt-oss-120b',
    upTo: crows[4][2], n: 5, newN: 5, omitted: 0, day: '', dayCount: 1, older: [],
  });
});
