/* =====================================================================
   BRAINSTORM WALL (module "wl", since 8.0)
   One wall of sticky notes for everyone in the club: committee, Advisors, event crew and club members (view-only former
   committee members read it; those also on the members' list post as club members). A note is an idea, a question or a
   thought; others like it (★) and reply to it. The President, Vice President and Advisors pin notes, set the wall's
   topic, and clear the wall (keeping pinned notes if they like, after downloading a copy). Everyone removes their own.
   The committee turns a note into an activity idea (the Propose an idea form, filled in).
     wallNotes/{id}   = { text (≤ 500), color, by, byName, byRole, at, likes: [uid], pinned, edited (0 | ms) }
     wallReplies/{id} = { noteId, text (≤ 300), by, byName, byRole, at }
     wallMeta/main    = { topic, clearedAt, clearedBy, clearedByName, updatedAt, updatedBy, updatedByName }
     wallPass/{email} = { actId, at }: event crew prove they crew an event (the rules check it again on every read)
   Rules: src/rules/42-wall.rules.
   ===================================================================== */
const WL_MAX = 300, WL_TEXT = 500, WL_REPLY = 300;
const WL_COLORS = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'];
HOOKS.data.wallNotes = () => [];
HOOKS.data.wallReplies = () => [];
HOOKS.data.wallMeta = null;

/* ---------------- who ---------------- */
const wlMember = () => !!S.me && (isClubMember() || (isFormer() && !!S.me.clubId));   // posts as a club member
const wlCanPost = () => !!S.me && !S.viewAs && (isAdmin() || S.me.type === 'member' || isCrew() || wlMember());
const wlIsMod = () => !!S.me && !S.viewAs && (isAdmin() || ['President', 'Vice President'].includes(myRole()));
function wlRole() {
  if (isAdmin()) return 'Advisor';
  if (S.me.type === 'member') return myRole() || 'Committee';
  return wlMember() ? 'Club member' : 'Event crew';
}
// Committee members and Advisors have an inbox; event crew and club members don't (70-notifications.rules).
const wlInbox = (role) => !!role && role !== 'Event crew' && role !== 'Club member';

/* ---------------- loading ---------------- */
function wlWatchAll(w, wd) {
  w('wallNotes', 'wallNotes', null, { quiet: true });
  w('wallReplies', 'wallReplies', null, { quiet: true });
  wd('wallMeta', 'wallMeta', 'main', { quiet: true });
}
HOOKS.watch.push(({ w, wd, me }) => {
  if (me.type !== 'crew') { wlWatchAll(w, wd); return; }
  // Event crew: first their pass (which event they crew), then the wall.
  let done = false;
  const t = setInterval(async () => {
    if (done || !S.loaded.activities) return;
    const a = arr(S.data.activities)[0];
    done = true; clearInterval(t);
    if (!a) { S.data.wallNotes = []; S.data.wallReplies = []; S.loaded.wallNotes = true; scheduleRender(); return; }
    try { await Backend.setDoc('wallPass', str(me.email).toLowerCase(), { actId: a.id, at: now() }); } catch (_) { /* the wall stays empty */ }
    if (S.me === me) wlWatchAll(w, wd);
  }, 400);
  watchers.push(() => clearInterval(t));
});
if (typeof mpWatch === 'function') { const _mpw = mpWatch; mpWatch = function (ctx) { _mpw(ctx); wlWatchAll(ctx.w, ctx.wd); }; }

/* ---------------- what's new ---------------- */
const wlSeenKey = () => `mpac-wall-seen:${(S.me || {}).uid}`;
function wlSeen() { try { return num(localStorage.getItem(wlSeenKey())); } catch (_) { return 0; } }
const wlUnseen = () => (S.view === 'wall' ? 0 : arr(S.data.wallNotes).filter(n => n.by !== (S.me || {}).uid && num(n.at) > wlSeen()).length);
HOOKS.afterRender.push(() => {
  if (S.view !== 'wall' || !S.me) return;
  const last = arr(S.data.wallNotes).reduce((m, n) => Math.max(m, num(n.at)), 0);
  if (last > wlSeen()) { try { localStorage.setItem(wlSeenKey(), String(last)); } catch (_) {} }
});

HOOKS.nav.push({ v: 'wall', icon: 'bulb', who: 'both', after: 'meetings', crew: true, club: true, former: true, badge: () => wlUnseen() });
HOOKS.views.wall = { title: 'Brainstorm', render: wlRender, club: true };

/* ---------------- the page ---------------- */
function wlNoteHtml(n, replies) {
  const me = S.me.uid, mine = n.by === me, liked = arr(n.likes).includes(me), open = !!(S.wlOpen || {})[n.id];
  const color = WL_COLORS.includes(n.color) ? n.color : 'yellow';
  const rs = replies.filter(r => r.noteId === n.id).sort((a, b) => num(a.at) - num(b.at));
  const acts = [
    `<button class="wl-btn ${liked ? 'on' : ''}" data-act="wl-like" data-id="${esc(n.id)}" aria-pressed="${liked}" ${wlCanPost() ? '' : 'disabled'} title="${liked ? 'Unlike' : 'Like'}">${ic('star', 13)} ${arr(n.likes).length || ''}</button>`,
    `<button class="wl-btn" data-act="wl-open" data-id="${esc(n.id)}" aria-expanded="${open}">${ic('chat', 13)} ${rs.length ? rs.length + (rs.length === 1 ? ' reply' : ' replies') : 'Reply'}</button>`,
    !S.viewAs && (isAdmin() || S.me.type === 'member') ? `<button class="wl-btn" data-act="wl-idea" data-id="${esc(n.id)}" title="Propose it as an activity idea">${ic('flag', 13)} Make it an idea</button>` : '',
    wlIsMod() ? `<button class="wl-btn wl-ico${n.pinned ? ' on' : ''}" data-act="wl-pin" data-id="${esc(n.id)}" title="${n.pinned ? 'Unpin' : 'Pin to the top'}" aria-label="${n.pinned ? 'Unpin this note' : 'Pin this note to the top'}">${ic('pin', 13)}</button>` : '',
    mine && !S.viewAs ? `<button class="wl-btn wl-ico" data-act="wl-edit" data-id="${esc(n.id)}" title="Edit" aria-label="Edit your note">${ic('edit', 13)}</button>` : '',
    (mine || wlIsMod()) && !S.viewAs ? `<button class="wl-btn wl-ico" data-act="wl-del" data-id="${esc(n.id)}" title="Remove" aria-label="Remove this note">${ic('trash', 13)}</button>` : '',
  ].filter(Boolean).join('');
  const thread = open ? `<div class="wl-thread">${rs.map(r => `<div class="wl-reply" data-wl-reply="${esc(r.id)}"><div><b>${esc(r.byName)}</b> <span class="muted">${esc(r.byRole)} · ${esc(fmtStamp(r.at))}</span>${(r.by === me || wlIsMod()) && !S.viewAs ? ` <button class="link-btn small" data-act="wl-rdel" data-id="${esc(r.id)}" aria-label="Remove this reply">Remove</button>` : ''}</div><div class="wl-rtext">${esc(r.text)}</div></div>`).join('')}
      ${wlCanPost() ? `<form class="wl-rform" data-form="wl-reply" data-id="${esc(n.id)}" novalidate><input class="input input-sm" id="wl-r-${esc(n.id)}" data-wl-rdraft="${esc(n.id)}" maxlength="${WL_REPLY}" placeholder="Reply…" value="${esc(str((S.wlRd || {})[n.id]))}" aria-label="Reply to this note"><button class="btn btn-primary btn-sm" type="submit">${ic('send', 13)}<span class="sr-only">Send</span></button></form>` : ''}</div>` : '';
  return `<article class="wl-note wl-c-${color} ${n.pinned ? 'pinned' : ''}" data-wl-note="${esc(n.id)}">
    ${n.pinned ? `<div class="wl-pinned">${ic('pin', 12)} Pinned</div>` : ''}
    <div class="wl-text">${esc(n.text)}</div>
    <div class="wl-meta">${avatar(n.byName, 22)}<span><b>${esc(n.byName)}</b> · ${esc(n.byRole)} · ${esc(fmtStamp(n.at))}${num(n.edited) ? ' · edited' : ''}</span></div>
    <div class="wl-acts">${acts}</div>${thread}</article>`;
}
function wlRender() {
  if (!S.me) return '';
  const meta = S.data.wallMeta || {}, notes = arr(S.data.wallNotes), replies = arr(S.data.wallReplies);
  const sort = S.wlSort || 'new';
  const shown = notes.filter(n => sort !== 'mine' || n.by === S.me.uid).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)
    || (sort === 'liked' ? arr(b.likes).length - arr(a.likes).length : 0) || num(b.at) - num(a.at));
  const mod = wlIsMod();
  const head = pageHead('Brainstorm', 'One wall for the whole club: ideas, questions and thoughts. Like the ones you agree with and reply to talk them through.',
    mod ? `<button class="btn btn-ghost" data-act="wl-topic">${ic('edit', 15)} Topic</button><button class="btn btn-ghost" data-act="wl-clear" ${notes.length ? '' : 'disabled'}>${ic('trash', 15)} Clear the wall</button>` : '');
  const topic = str(meta.topic) ? `<div class="wl-topic" data-wl-topic>${ic('bulb', 16)}<div><span class="small muted">Topic</span><b>${esc(meta.topic)}</b></div></div>` : '';
  const full = notes.length >= WL_MAX;
  const compose = wlCanPost() ? `<div class="card wl-compose"><div class="card-body">
      <textarea class="input" id="wl-text" data-wl-draft rows="3" maxlength="${WL_TEXT}" placeholder="${full ? 'The wall is full: the President, Vice President or an Advisor can clear it.' : 'Write an idea, a question or a thought…'}" ${full ? 'disabled' : ''}>${esc(str(S.wlDraft))}</textarea>
      <div class="row row-wrap wl-compose-row"><div class="wl-swatches" role="radiogroup" aria-label="Note colour">${WL_COLORS.map(c => `<button type="button" class="wl-sw wl-c-${c} ${(S.wlColor || 'yellow') === c ? 'on' : ''}" data-act="wl-color" data-c="${c}" role="radio" aria-checked="${(S.wlColor || 'yellow') === c}" aria-label="${c}"></button>`).join('')}</div>
        <span class="small muted" data-wl-count>${str(S.wlDraft).length}/${WL_TEXT}</span><span class="spacer"></span>
        <button class="btn btn-primary" data-act="wl-post" ${full ? 'disabled' : ''}>${ic('send', 15)} Post</button></div></div></div>`
    : `<div class="notice info" style="margin-bottom:14px">${ic('eye', 17)}<div>You can read the wall. Posting is for the committee, the Advisors, event crew and club members.</div></div>`;
  const cleared = num(meta.clearedAt) ? `<p class="small muted" style="margin:6px 0 0">Cleared by ${esc(meta.clearedByName || '')} on ${esc(fmtStamp(meta.clearedAt))}.</p>` : '';
  const tabs = `<div class="seg" style="margin:4px 0 12px" role="tablist">${[['new', 'Newest'], ['liked', 'Most liked'], ['mine', 'Mine']].map(([k, l]) => `<button class="${sort === k ? 'on' : ''}" data-act="wl-sort" data-k="${k}">${l}</button>`).join('')}</div>`;
  const loading = !S.loaded.wallNotes ? `<div class="card"><div class="empty"><div class="spinner" style="margin:0 auto"></div></div></div>` : '';
  return head + topic + compose + cleared + tabs + (loading || (shown.length ? `<div class="wl-grid" data-wl-grid>${shown.map(n => wlNoteHtml(n, replies)).join('')}</div>`
    : `<div class="card">${emptyState('bulb', sort === 'mine' ? 'You haven’t posted yet' : 'The wall is empty', wlCanPost() ? 'Be the first: write an idea above.' : '')}</div>`));
}
// Keep what's being typed across live updates (the page is redrawn when anyone posts).
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.matches && t.matches('[data-wl-draft]')) { S.wlDraft = t.value; const c = document.querySelector('[data-wl-count]'); if (c) c.textContent = `${t.value.length}/${WL_TEXT}`; }
  else if (t.matches && t.matches('[data-wl-rdraft]')) { S.wlRd = { ...(S.wlRd || {}), [t.dataset.wlRdraft]: t.value }; }
});

/* ---------------- actions ---------------- */
const wlNote = (id) => arr(S.data.wallNotes).find(n => n.id === id) || null;
Object.assign(ACTS, {
  'wl-sort': (d) => { S.wlSort = d.k; render(); },
  'wl-color': (d) => { S.wlColor = WL_COLORS.includes(d.c) ? d.c : 'yellow'; render(); },
  'wl-open': (d) => { S.wlOpen = { ...(S.wlOpen || {}), [d.id]: !(S.wlOpen || {})[d.id] }; render(); const i = document.getElementById('wl-r-' + d.id); if (i && S.wlOpen[d.id]) i.focus(); },
  async 'wl-post'(d, el) {
    if (!wlCanPost()) return;
    const text = str(S.wlDraft).replace(/[ \t]+\n/g, '\n').trim().slice(0, WL_TEXT);
    if (text.length < 2) return toast('Write something first.', true);
    if (arr(S.data.wallNotes).length >= WL_MAX) return toast('The wall is full. Ask the President, Vice President or an Advisor to clear it.', true);
    const data = { text, color: S.wlColor || 'yellow', by: S.me.uid, byName: str(S.me.name).slice(0, 120), byRole: wlRole(), at: now(), likes: [], pinned: false, edited: 0 };
    await withBusy(el, async () => {
      try { await Backend.setDoc('wallNotes', Backend.newId('wallNotes'), data); S.wlDraft = ''; render(); toast('Posted'); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'wl-like'(d) {
    const n = wlNote(d.id); if (!n || !wlCanPost()) return;
    const on = arr(n.likes).includes(S.me.uid);
    try { await Backend.updateDoc('wallNotes', n.id, { likes: on ? Backend.arrayRemove(S.me.uid) : Backend.arrayUnion(S.me.uid) }); }
    catch (e) { toast(friendlyError(e), true); }
  },
  async 'wl-pin'(d) {
    const n = wlNote(d.id); if (!n || !wlIsMod()) return;
    try { await Backend.updateDoc('wallNotes', n.id, { pinned: !n.pinned }); toast(n.pinned ? 'Unpinned' : 'Pinned to the top'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'wl-del'(d) {
    const n = wlNote(d.id); if (!n || (n.by !== S.me.uid && !wlIsMod())) return;
    if (!(await confirmDialog({ title: 'Remove this note?', body: 'It goes from the wall with its replies.', confirm: 'Remove', danger: true }))) return;
    const ops = [{ op: 'delete', col: 'wallNotes', id: n.id }, ...arr(S.data.wallReplies).filter(r => r.noteId === n.id).map(r => ({ op: 'delete', col: 'wallReplies', id: r.id }))];
    try { await wlBatches(ops); toast('Removed'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'wl-rdel'(d) {
    const r = arr(S.data.wallReplies).find(x => x.id === d.id); if (!r) return;
    try { await Backend.deleteDoc('wallReplies', r.id); } catch (e) { toast(friendlyError(e), true); }
  },
  'wl-edit': (d) => {
    const n = wlNote(d.id); if (!n || n.by !== S.me.uid) return;
    openModal(`${modalHead('Edit your note')}<form data-form="wl-edit" data-id="${esc(n.id)}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="wl-etext">Your note</label><textarea class="input" id="wl-etext" name="text" rows="4" maxlength="${WL_TEXT}">${esc(n.text)}</textarea></div>
      <div class="field full"><span class="label">Colour</span><div class="wl-swatches">${WL_COLORS.map(c => `<label class="wl-sw wl-c-${c}"><input type="radio" name="color" value="${c}" ${n.color === c ? 'checked' : ''} aria-label="${c}"></label>`).join('')}</div></div>
      <div class="form-error full" data-err hidden></div></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
  },
  'wl-idea': (d) => {
    const n = wlNote(d.id); if (!n || typeof openIdeaForm !== 'function') return;
    openIdeaForm(null);
    const first = str(n.text).split('\n')[0].replace(/[.!?]+$/, '').slice(0, 80);
    const t = document.getElementById('i-title'), s = document.getElementById('i-sum');
    if (t && !t.value) t.value = first;
    if (s && !s.value) s.value = `${n.text}\n\n(From the brainstorm wall: ${n.byName}, ${n.byRole}.)`.slice(0, 2000);
  },
  'wl-topic': () => {
    if (!wlIsMod()) return;
    const meta = S.data.wallMeta || {};
    openModal(`${modalHead('The wall’s topic')}<form data-form="wl-topic" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="wl-topic">Topic</label><input class="input" id="wl-topic" name="topic" maxlength="120" value="${esc(str(meta.topic))}" placeholder="e.g. Ideas for the year-end concert"><span class="help">Shown at the top of the wall. Leave it empty for none.</span></div>
      <div class="form-error full" data-err hidden></div></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
  },
  'wl-clear': () => {
    if (!wlIsMod()) return;
    const notes = arr(S.data.wallNotes), pinned = notes.filter(n => n.pinned).length;
    openModal(`${modalHead('Clear the wall')}<form data-form="wl-clear" novalidate><div class="modal-body"><div class="form-grid">
      <p class="full" style="margin:0">This removes <b>${notes.length - (pinned ? pinned : 0)} of the ${notes.length} notes</b> and their replies, for everyone. It can’t be undone.</p>
      ${pinned ? `<label class="check full"><input type="checkbox" name="keepPinned" checked> <span>Keep the ${pinned} pinned note${pinned === 1 ? '' : 's'}</span></label>` : ''}
      <label class="check full"><input type="checkbox" name="topic"> <span>Clear the topic too</span></label>
      <div class="full"><button type="button" class="btn btn-ghost btn-sm" data-act="wl-download">${ic('file', 14)} Download a copy first</button></div>
      <div class="form-error full" data-err hidden></div></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-danger" type="submit">${ic('trash', 14)} Clear the wall</button></div></form>`);
  },
  'wl-download': () => {
    const replies = arr(S.data.wallReplies);
    const rows = [['Note', 'By', 'Role', 'Posted', 'Likes', 'Pinned', 'Replies']];
    arr(S.data.wallNotes).slice().sort((a, b) => num(a.at) - num(b.at)).forEach(n => rows.push([n.text, n.byName, n.byRole, fmtStamp(n.at), arr(n.likes).length, n.pinned ? 'Yes' : '',
      replies.filter(r => r.noteId === n.id).sort((a, b) => num(a.at) - num(b.at)).map(r => `${r.byName}: ${r.text}`).join(' | ')]));
    recDownloadText(`MPAC brainstorm wall ${todayStr()}.csv`, recCsv(rows));
  },
});
// Writes in groups of 400 (a Firestore write holds at most 500).
async function wlBatches(ops) { for (let i = 0; i < ops.length; i += 400) await Backend.batch(ops.slice(i, i + 400)); }
Object.assign(FORMS, {
  async 'wl-reply'(form, fd, btn) {
    const n = wlNote(form.dataset.id); if (!n || !wlCanPost()) return;
    const text = str((S.wlRd || {})[n.id] || (form.querySelector('input') || {}).value).trim().slice(0, WL_REPLY);
    if (text.length < 1) return;
    const ops = [{ op: 'set', col: 'wallReplies', id: Backend.newId('wallReplies'), data: { noteId: n.id, text, by: S.me.uid, byName: str(S.me.name).slice(0, 120), byRole: wlRole(), at: now() } },
      ...(n.by !== S.me.uid && wlInbox(n.byRole) ? noteOps([n.by], `Reply on the brainstorm wall`, `${S.me.name}: ${text}`.slice(0, 600), { view: 'wall', id: n.id }) : [])];
    await withBusy(btn, async () => {
      try { await Backend.batch(ops); S.wlRd = { ...(S.wlRd || {}), [n.id]: '' }; render(); const i = document.getElementById('wl-r-' + n.id); if (i) i.focus(); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'wl-edit'(form, fd, btn) {
    const n = wlNote(form.dataset.id); if (!n || n.by !== S.me.uid) return;
    const text = val(fd, 'text').trim().slice(0, WL_TEXT), color = WL_COLORS.includes(val(fd, 'color')) ? val(fd, 'color') : n.color;
    if (text.length < 2) return formErr(form, 'Write something first.');
    await withBusy(btn, async () => { try { await Backend.updateDoc('wallNotes', n.id, { text, color, edited: now() }); closeModal(); toast('Saved'); } catch (e) { formErr(form, friendlyError(e)); } });
  },
  async 'wl-topic'(form, fd, btn) {
    if (!wlIsMod()) return;
    const topic = val(fd, 'topic').replace(/\s+/g, ' ').trim().slice(0, 120), m = S.data.wallMeta || {};
    await withBusy(btn, async () => {
      try { await Backend.setDoc('wallMeta', 'main', { topic, clearedAt: num(m.clearedAt), clearedBy: str(m.clearedBy), clearedByName: str(m.clearedByName), updatedAt: now(), updatedBy: S.me.uid, updatedByName: str(S.me.name).slice(0, 120) }); closeModal(); toast('Topic saved'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'wl-clear'(form, fd, btn) {
    if (!wlIsMod()) return;
    const keep = !!fd.get('keepPinned'), notes = arr(S.data.wallNotes).filter(n => !(keep && n.pinned)), ids = new Set(notes.map(n => n.id));
    const ops = [...notes.map(n => ({ op: 'delete', col: 'wallNotes', id: n.id })), ...arr(S.data.wallReplies).filter(r => ids.has(r.noteId) || !wlNote(r.noteId)).map(r => ({ op: 'delete', col: 'wallReplies', id: r.id }))];
    const m = S.data.wallMeta || {}, t = now();
    await withBusy(btn, async () => {
      try {
        await wlBatches(ops);
        await Backend.setDoc('wallMeta', 'main', { topic: fd.get('topic') ? '' : str(m.topic), clearedAt: t, clearedBy: S.me.uid, clearedByName: str(S.me.name).slice(0, 120), updatedAt: t, updatedBy: S.me.uid, updatedByName: str(S.me.name).slice(0, 120) });
        closeModal(); toast(`The wall is cleared${keep && arr(S.data.wallNotes).some(n => n.pinned) ? ' (pinned notes kept)' : ''}`);
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});

/* ---------------- demo: a wall in use ---------------- */
HOOKS.seed.push((ctx) => {
  const { t, D, put } = ctx, P_ = (r) => ctx.people.find(p => p.role === r) || ctx.people[0];
  const pres = P_('President'), pub = P_('Publicity Exco'), sec = P_('Secretary'), mm = P_('Multimedia Exco');
  const cm = (typeof DEMO_CLUB !== 'undefined' && DEMO_CLUB[0]) || { uid: 'demo-cm', name: 'Club member' };
  const crew = (typeof DEMO_CREW !== 'undefined' && DEMO_CREW[0]) || { uid: 'demo-crew', name: 'Event crew' };
  const adv = ctx.admins[0];
  put('wallMeta', 'main', { topic: 'Ideas for the year-end concert', clearedAt: 0, clearedBy: '', clearedByName: '', updatedAt: t - 6 * D, updatedBy: pres.uid, updatedByName: pres.name });
  const note = (id, who, role, text, color, ago, likes, pinned) => put('wallNotes', id, { text, color, by: who.uid, byName: who.name, byRole: role, at: t - ago, likes, pinned: !!pinned, edited: 0 });
  note('wl-1', pres, 'President', 'Theme idea: “Songs from our hometowns”. Each act plays a song from where they grew up, with a short story before it.', 'yellow', 5 * D, [pub.uid, sec.uid, cm.uid, adv.uid], true);
  note('wl-2', cm, 'Club member', 'Could we have a jam corner after the show where anyone can join in? I can bring my cajón.', 'green', 3 * D, [pres.uid, crew.uid]);
  note('wl-3', pub, 'Publicity Exco', 'Poster draft is in the Drive folder. Purple or dark blue for the background?', 'pink', 2 * D, [mm.uid]);
  note('wl-4', crew, 'Event crew', 'For the sound check we need two more XLR cables and a DI box.', 'blue', D, []);
  note('wl-5', adv, 'Advisor', 'Remember the hall closes at 10:30 pm. Plan the last act to end by 10:00.', 'purple', D / 2, [pres.uid, sec.uid]);
  const reply = (id, noteId, who, role, text, ago) => put('wallReplies', id, { noteId, text, by: who.uid, byName: who.name, byRole: role, at: t - ago });
  reply('wlr-1', 'wl-1', sec.uid ? sec : pres, 'Secretary', 'Love it. I can collect the stories in a form.', 4 * D);
  reply('wlr-2', 'wl-1', cm, 'Club member', 'I’d play a Sabahan folk song!', 4 * D - 3600000);
  reply('wlr-3', 'wl-3', mm, 'Multimedia Exco', 'Dark blue: the stage lights will be purple.', D);
  reply('wlr-4', 'wl-2', pres, 'President', 'Yes, let’s plan 30 minutes for it.', 2 * D);
});
