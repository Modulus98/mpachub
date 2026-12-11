/* =====================================================================
   NOTIFICATIONS — in-app inbox (bell). Written in the same batch as the
   change they report. `to` is a member's uid, or 'admins' for the Advisors.
   ===================================================================== */
const holderUids = (roles) => S.data.members.filter(m => roles.includes(m.role)).map(m => m.id);
// Ops that tell each recipient (uids and/or 'admins') about something. Never notifies yourself.
function noteOps(to, title, body, link = {}) {
  const me = S.me || {};
  // Only committee members and Advisors write notifications (70-notifications.rules): from anyone else, none (since 8.0;
  // before, event crew's claims carried one and the whole write was refused).
  if (me.type !== 'admin' && me.type !== 'member') return [];
  const list = [...new Set((Array.isArray(to) ? to : [to]).filter(Boolean))].filter(x => x !== me.uid);
  return list.map(t => ({ op: 'set', col: 'notifications', id: Backend.newId('notifications'), data: {
    to: t, title: str(title).slice(0, 140), body: str(body).slice(0, 600), view: link.view || '', refId: link.id || '',
    at: now(), read: false, readBy: [], from: { uid: me.uid, name: me.name || '' } } }));
}
function myNotes() {
  const mine = S.data.notifications.map(n => ({ ...n, unread: !n.read }));
  const adm = isAdmin() ? S.data.adminNotes.map(n => ({ ...n, unread: !arr(n.readBy).includes(S.me.uid), shared: true })) : [];
  return [...mine, ...adm].sort((a, b) => (b.at || 0) - (a.at || 0));
}
const unreadCount = () => S.viewAs ? 0 : myNotes().filter(n => n.unread).length;
const mailto = (email, subject, body) => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

function renderInbox() {
  if (S.viewAs) return pageHead('Notifications', '') + `<div class="card">${emptyState('bell', 'Not shown in preview', 'Notifications belong to each person, so they aren’t shown while you preview a role.')}</div>`;
  const list = myNotes();
  const unread = list.filter(n => n.unread).length;
  return pageHead('Notifications', 'Decisions, assignments and hand-overs that involve you.',
    unread ? `<button class="btn btn-ghost" data-act="notes-read-all">${ic('check', 16)} Mark all as read</button>` : '') +
    `<div class="card"><div class="list">${list.length ? list.slice(0, 100).map(n => `<button class="li li-click note-row ${n.unread ? 'unread' : ''}" data-act="note-open" data-id="${esc(n.id)}" data-shared="${n.shared ? 1 : 0}">
      <span class="role-ic" style="width:34px;height:34px">${ic(noteIcon(n), 16)}</span>
      <div class="li-main"><div class="li-title" style="white-space:normal">${esc(n.title)}</div>${n.body ? `<div class="li-sub" style="white-space:normal">${esc(n.body)}</div>` : ''}
        <div class="li-sub">${esc(fmtStamp(n.at))}${n.from && n.from.name ? ' · from ' + esc(n.from.name) : ''}${n.shared ? ' · to the Advisors' : ''}</div></div>
      ${n.unread ? '<span class="unread-dot" aria-label="Unread"></span>' : ''}</button>`).join('') : emptyState('bell', 'Nothing yet', 'When someone needs you, or decides on something of yours, it shows up here.')}</div></div>`;
}
const noteIcon = (n) => ({ activity: 'flag', meeting: 'chat', doc: 'docs', accounts: 'book', myevals: 'star' }[n.view] || 'bell');

async function markNoteRead(n) {
  try {
    if (n.to === 'admins') { if (!arr(n.readBy).includes(S.me.uid)) await Backend.updateDoc('notifications', n.id, { readBy: Backend.arrayUnion(S.me.uid) }); }
    else if (!n.read) await Backend.updateDoc('notifications', n.id, { read: true });
  } catch (_) { /* not important */ }
}
Object.assign(ACTS, {
  async 'note-open'(dd) {
    const n = myNotes().find(x => x.id === dd.id); if (!n) return;
    markNoteRead(n);
    if (n.view === 'activity' && n.refId) return openActivity(n.refId);
    if (n.view === 'meeting' && n.refId) return openMeeting(n.refId);
    if (n.view === 'doc' && n.refId) return openDocEditor(n.refId);
    if (n.view === 'claim' && n.refId && typeof cxOpen === 'function') return cxOpen(n.refId);   // claims (since 7.0)
    if (n.view === 'wall') { S.view = 'wall'; if (n.refId) S.wlOpen = { ...(S.wlOpen || {}), [n.refId]: true }; render(); return; }   // brainstorm wall (8.0)
    if (n.view === 'split' && n.refId && typeof sbOpen === 'function') return sbOpen(n.refId);   // split bills (8.0)
    if (n.view === 'advance' && n.refId && typeof advOpen === 'function') return advOpen(n.refId);   // cash advances (8.0)
    if (n.view && viewTitle(n.view)) { S.view = n.view; render(); window.scrollTo(0, 0); }
  },
  async 'notes-read-all'(dd, el) {
    const list = myNotes().filter(n => n.unread);
    const ops = list.map(n => n.to === 'admins' ? { op: 'update', col: 'notifications', id: n.id, data: { readBy: Backend.arrayUnion(S.me.uid) } } : { op: 'update', col: 'notifications', id: n.id, data: { read: true } });
    await withBusy(el, async () => { try { for (let i = 0; i < ops.length; i += 400) await Backend.batch(ops.slice(i, i + 400)); toast('All caught up'); } catch (e) { toast(friendlyError(e), true); } });
  },
});
