/* =====================================================================
   FORMS, ACTIONS & DISPATCH (auth, members, navigation)
   ===================================================================== */
function actorStamp() { return { updatedAt: now(), lastEditedBy: S.me.uid, lastEditedByName: S.me.name }; }

// Art. 15.3: every reassignment/removal is recorded with its reason, in the same batch.
function logOp(action, memberName, fromRole, toRole, reason, email) {
  return { op: 'set', col: 'memberLog', id: Backend.newId('memberLog'), data: { action, memberName, email: email || '', fromRole: fromRole || '', toRole: toRole || '', reason: reason || '', byUid: S.me.uid, byName: S.me.name, at: now() } };
}

function formErr(form, msg) {
  const el = form.querySelector('[data-err]');
  if (el) { el.hidden = !msg; el.textContent = msg || ''; if (msg) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  else if (msg) toast(msg, true);
}
const val = (fd, k) => String(fd.get(k) ?? '').trim();

const FORMS = {
  async signin(form, fd, btn) {
    const email = val(fd, 'email').toLowerCase(), pw = String(fd.get('password') || '');
    if (!email || !pw) { S.authError = 'Enter your email and password.'; return render(); }
    S.authError = '';
    await withBusy(btn, async () => {
      try { await Backend.signIn(email, pw); }
      catch (e) { S.authError = friendlyError(e); render(); const f = $('#au-email'); if (f) f.value = email; }
    });
  },
  async signup(form, fd, btn) {
    const email = val(fd, 'email').toLowerCase(), pw = String(fd.get('password') || ''), pw2 = String(fd.get('password2') || '');
    const keep = () => { const f = $('#au-email'); if (f) f.value = email; };
    if (!isEmail(email)) { S.authError = 'Enter a valid email address.'; render(); return keep(); }
    if (pw.length < 6) { S.authError = 'Use a password with at least 6 characters.'; render(); return keep(); }
    if (pw !== pw2) { S.authError = 'The two passwords don’t match.'; render(); return keep(); }
    S.authError = '';
    await withBusy(btn, async () => {
      try { await Backend.signUp(email, pw); }
      catch (e) { S.authError = friendlyError(e); render(); keep(); }
    });
  },
  async forgot(form, fd, btn) {
    const email = val(fd, 'email').toLowerCase();
    if (!isEmail(email)) return formErr(form, 'Enter a valid email address.');
    await withBusy(btn, async () => {
      try { await Backend.resetPassword(email); closeModal(); toast('If that email has an account, a reset link is on its way.'); }
      catch (e) { if (String(e.code).includes('user-not-found')) { closeModal(); toast('If that email has an account, a reset link is on its way.'); } else formErr(form, friendlyError(e)); }
    });
  },
  async invite(form, fd, btn) {
    const name = val(fd, 'name').replace(/\s+/g, ' '), email = val(fd, 'email').toLowerCase(), role = val(fd, 'role'), studentId = val(fd, 'studentId');
    const prog = typeof calProgs === 'function' && calProgs().some(p => p.key === val(fd, 'prog')) ? val(fd, 'prog') : '';
    if (!name) return formErr(form, 'Enter their full name.');
    if (!isEmail(email)) return formErr(form, 'Enter a valid email address.');
    if (email.includes('/')) return formErr(form, 'Email addresses can’t contain "/".');
    if (!ALL_ROLES.includes(role)) return formErr(form, 'Choose a position.');
    if (S.data.pending.some(p => p.id === email)) return formErr(form, 'That email is already on the list. Use Change position if it’s wrong.');
    if (S.data.members.some(m => (m.email || '').toLowerCase() === email)) return formErr(form, 'Someone with that email is already an active member.');
    await withBusy(btn, async () => {
      try {
        await Backend.batch([
          { op: 'set', col: 'pendingMembers', id: email, data: { name, email, role, studentId, claimedBy: null, claimedAt: null, invitedAt: now(), invitedBy: S.me.uid, invitedByName: S.me.name, source: 'manual', ...(prog ? { prog } : {}) } },
          logOp('added', name, '', role, val(fd, 'note'), email),
          ...(typeof formerOf === 'function' && formerOf(email) ? [{ op: 'delete', col: 'formers', id: email }] : []),   // view only until now: back on the committee
        ]);
        closeModal(); toast(`${callName(name)} can now sign up as ${role}`);
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async role(form, fd, btn) {
    const { email, uid } = form.dataset;
    const role = val(fd, 'role'), reason = val(fd, 'reason');
    const row = memberRows().find(r => r.email === email && (r.uid || '') === (uid || ''));
    if (!row) return formErr(form, 'This member no longer exists.');
    if (role === row.role) return formErr(form, 'Choose a different position.');
    if (!reason) return formErr(form, 'Give a reason. Art. 15.3 asks for the justification to be recorded.');
    const ops = [];
    if (email && S.data.pending.some(p => p.id === email)) ops.push({ op: 'update', col: 'pendingMembers', id: email, data: { role } });
    if (uid && S.data.members.some(m => m.id === uid)) ops.push({ op: 'update', col: 'members', id: uid, data: { role } });
    if (!ops.length) return formErr(form, 'This member no longer exists.');
    ops.push(logOp('role-changed', row.name, row.role, role, reason, email));
    if (uid) ops.push(...noteOps(uid, `Your position is now ${role}`, reason, { view: 'dashboard' }));
    await withBusy(btn, async () => {
      try { await Backend.batch(ops); closeModal(); toast('Position updated to ' + role); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async remove(form, fd, btn) {
    const { email, uid, name } = form.dataset;
    const reason = val(fd, 'reason');
    if (!reason) return formErr(form, 'Give a reason. It’s kept in the change history (Art. 15.3).');
    const row = memberRows().find(r => r.email === email && (r.uid || '') === (uid || ''));
    const ops = [];
    if (email && S.data.pending.some(p => p.id === email)) ops.push({ op: 'delete', col: 'pendingMembers', id: email });
    if (uid) ops.push({ op: 'delete', col: 'members', id: uid });
    if (!ops.length) return formErr(form, 'This member no longer exists.');
    ops.push(logOp('removed', name, row ? row.role : '', '', reason, email));
    await withBusy(btn, async () => {
      try { await Backend.batch(ops); closeModal(); toast(`${callName(name)}’s access has been removed`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async viewonly(form, fd, btn) {
    const { email, uid } = form.dataset;
    const row = memberRows().find(r => r.email === email && (r.uid || '') === (uid || ''));
    if (!row) return formErr(form, 'This member no longer exists.');
    if (!validEmail(row.email)) return formErr(form, 'There’s no email on record for them. Remove them instead.');
    const reason = val(fd, 'reason'), term = val(fd, 'term');
    if (!reason) return formErr(form, 'Give a reason. It’s kept in the change history (Art. 15.3).');
    if (!/^[A-Za-z0-9 \/-]{0,40}$/.test(term)) return formErr(form, 'Term: like 2025-2026.');
    await withBusy(btn, async () => {
      try { await Backend.batch(formerOps(row, term, reason)); closeModal(); toast(`${callName(row.name)} now has view-only access`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'member-term'(form, fd, btn) {
    const s = S.data.settings || {}, cur = str(s.termLabel).trim();
    const rows = arr(S.termRows), chosen = fd.getAll('who').map(i => rows[Number(i)]).filter(Boolean);
    if (!chosen.length) return formErr(form, 'Tick who served in that term.');
    const sel = val(fd, 'term'), term = (sel === 'other' ? val(fd, 'other') : sel).replace(/\s+/g, ' ').trim();
    if (!term || !TERM_LABEL_RE.test(term)) return formErr(form, 'Write the term like 2025-2026.');
    if (cur && term === cur) return formErr(form, `${cur} is the current term: they’re already on the committee for it. Choose an earlier term to make them view only.`);
    if (cur && term > cur) return formErr(form, `${term} is after the current term (${cur}). Import the committee sheet for a new term instead.`);
    const noMail = chosen.filter(r => !validEmail(r.email));
    if (noMail.length) return formErr(form, `${noMail.map(r => r.name).join(', ')}: no email on record, so view-only access can’t be set. Remove them instead.`);
    const reason = val(fd, 'reason') || `Served in ${term}`;
    const ops = chosen.flatMap(r => formerOps(r, term, reason));
    await withBusy(btn, async () => {
      try {
        for (let i = 0; i < ops.length; i += 400) await Backend.batch(ops.slice(i, i + 400));
        closeModal(); S.termRows = null;
        toast(`${chosen.length === 1 ? callName(chosen[0].name) : chosen.length + ' people'}: ${term}, view only`);
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'former-add'(form, fd, btn) {
    const name = val(fd, 'name').replace(/\s+/g, ' '), email = val(fd, 'email').toLowerCase(), role = val(fd, 'role'), term = val(fd, 'term'), reason = val(fd, 'reason');
    if (!name) return formErr(form, 'Enter their full name.');
    if (!isEmail(email) || email.includes('/')) return formErr(form, 'Enter a valid email address.');
    if (role && !ALL_ROLES.includes(role)) return formErr(form, 'Choose a position.');
    if (!/^[A-Za-z0-9 \/-]{0,40}$/.test(term)) return formErr(form, 'Term: like 2025-2026.');
    if (!reason) return formErr(form, 'Give a reason. It’s kept in the change history (Art. 15.3).');
    if (S.data.members.some(m => str(m.email).toLowerCase() === email) || S.data.pending.some(p => p.id === email)) return formErr(form, 'That email is on the committee now. Use View only on their row instead.');
    if (formerOf(email)) return formErr(form, 'They already have view-only access.');
    await withBusy(btn, async () => {
      try { await Backend.batch(formerOps({ name, email, role }, term, reason)); closeModal(); toast(`${callName(name)} now has view-only access`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'former-remove'(form, fd, btn) {
    const f = formerOf(form.dataset.email); if (!f) return formErr(form, 'They no longer have view-only access.');
    const reason = val(fd, 'reason');
    if (!reason) return formErr(form, 'Give a reason. It’s kept in the change history (Art. 15.3).');
    await withBusy(btn, async () => {
      try { await Backend.batch([{ op: 'delete', col: 'formers', id: f.id }, logOp('removed', f.name, 'View only', '', reason, f.id)]); closeModal(); toast(`${callName(f.name)}’s view-only access has been removed`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'admin-name'(form, fd, btn) {
    const name = val(fd, 'name');
    if (!name) return toast('Enter a name.', true);
    await withBusy(btn, async () => {
      try { await Backend.updateDoc('admins', S.me.uid, { name }); S.me.name = name; toast('Name updated'); render(); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
};

const ACTS = {
  reload: () => location.reload(),
  async signout() { closeModal(); stopWatchers(); S.viewAs = null; S.realMe = null; await Backend.signOut(); },
  'auth-tab': (d) => { S.authTab = d.tab; S.authError = ''; render(); },
  'demo-login': (d, el) => withBusy(el, () => Backend.signInAs(d.uid)),
  forgot() {
    const cur = ($('#au-email') || {}).value || '';
    openModal(`${modalHead('Reset your password')}<form data-form="forgot" novalidate><div class="modal-body">
      <p class="muted" style="margin-bottom:12px">Enter your account email and we’ll send you a link to choose a new password.</p>
      <div class="field"><label for="fp-email">Email</label><input class="input" id="fp-email" name="email" type="email" value="${esc(cur)}" required></div>
      <div class="form-error" data-err hidden style="margin-top:10px"></div></div>
      <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Send reset link</button></div></form>`);
  },
  async 'reset-own'(d, el) {
    await withBusy(el, async () => { try { await Backend.resetPassword(S.me.email); toast('Reset link sent to ' + S.me.email); } catch (e) { toast(friendlyError(e), true); } });
  },
  async verified(d, el) {
    await withBusy(el, async () => {
      try {
        const u = await Backend.refreshUser();
        if (!u || !u.emailVerified) { toast('Not verified yet. Click the link in the email first.', true); return; }
        S.user = u; S.boot = 'loading'; render(); await resolveAccess();
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'resend-verify'(d, el) {
    await withBusy(el, async () => { try { await Backend.sendVerification(); toast('Verification email sent to ' + S.user.email); } catch (e) { toast(friendlyError(e), true); } });
  },
  async 'check-again'(d, el) {
    await withBusy(el, async () => {
      try { const u = await Backend.refreshUser(); if (u) S.user = u; } catch (_) {}
      S.boot = 'loading'; render(); await resolveAccess();
      if (S.boot === 'awaiting') toast('Still not on any list. Ask for ' + S.user.email + ' to be added.', true);
    });
  },
  async copy(d) { try { await navigator.clipboard.writeText(d.text); toast('Copied'); } catch (_) { toast('Couldn’t copy. Select the text and copy it manually.', true); } },

  nav: (d) => { S.view = d.view; S.navOpen = false; closeModal(); render(); window.scrollTo(0, 0); },
  'open-nav': () => { S.navOpen = true; render(); },
  'close-nav': () => { S.navOpen = false; render(); },
  'close-modal': () => closeModal(),
  'viewas': (d) => startViewAs(d.role, d.email),
  'viewas-exit': () => stopViewAs(),

  invite: () => openInviteForm(),
  'change-role': (d) => openRoleForm(d.email, d.uid),
  'remove-member': (d) => openRemoveForm(d.email, d.uid, d.name),
  'make-viewonly': (d) => openViewOnlyForm(d.email, d.uid),
  'member-term': (d) => openTermForm(d.email, d.uid),
  'former-add': () => openFormerAddForm(),
  'former-remove': (d) => openFormerRemoveForm(d.email),

  'cal-prev': () => { let { y, m } = S.cal; m--; if (m < 0) { m = 11; y--; } Object.assign(S.cal, { y, m }); render(); },
  'cal-next': () => { let { y, m } = S.cal; m++; if (m > 11) { m = 0; y++; } Object.assign(S.cal, { y, m }); render(); },
  'cal-today': () => { const d = new Date(); Object.assign(S.cal, { y: d.getFullYear(), m: d.getMonth(), sel: todayStr() }); render(); },
  'cal-mode': (d) => { S.cal.mode = d.mode; render(); },
  'cal-select': (d) => { const dt = parseDate(d.date); S.cal.sel = d.date; S.cal.y = dt.getFullYear(); S.cal.m = dt.getMonth(); render(); },
  'cal-open': (d) => d.kind === 'meeting' ? openMeeting(d.id) : openActivity(d.id),
  'list-tab': (d) => { S.lists[d.list] = d.tab; render(); },
};

const CHANGES = {
  'cal-filter': (el) => { S.cal[el.value] = el.checked; render(); },
  'viewas-switch': (el) => { const r = el.value; S.me = S.realMe; S.realMe = null; S.viewAs = null; if (r.startsWith('former:')) startViewAs('Former committee', r.slice(7)); else if (r.startsWith('club:')) startViewAs('Club member', r.slice(5)); else startViewAs(r); },
};

document.addEventListener('click', (e) => {
  const back = e.target.closest('[data-backdrop]');
  if (back && e.target === back) { closeModal(); return; }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = ACTS[el.dataset.act];
  if (!fn) return;
  e.preventDefault();
  Promise.resolve(fn(el.dataset, el, e)).catch(err => { console.error(err); toast(friendlyError(err), true); });
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && CHANGES[el.dataset.change]) Promise.resolve(CHANGES[el.dataset.change](el)).catch(err => { console.error(err); toast(friendlyError(err), true); });
});
document.addEventListener('submit', (e) => {
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  const fn = FORMS[form.dataset.form];
  const btn = e.submitter || form.querySelector('button[type=submit], button:not([type])');
  if (fn) Promise.resolve(fn(form, new FormData(form), btn)).catch(err => { console.error(err); formErr(form, friendlyError(err)); });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if ($('#modal-root').children.length) closeModal();
    else if (S.navOpen) { S.navOpen = false; render(); }
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button][data-act]')) { e.preventDefault(); e.target.click(); }
});

/* ---------------- soft warnings (calendar weeks, club hours…) ----------------
   Feature modules add checks to HOOKS.softChecks. A form shows them once inside itself;
   pressing Save again with the same warnings goes ahead. Nothing is ever blocked. */
function softWarnings(kind, info) { return hookFlat(HOOKS.softChecks, kind, info || {}); }
function formWarnOk(form, kind, info) {
  const list = softWarnings(kind, info);
  let box = form.querySelector('[data-warn]');
  if (!list.length) { if (box) box.hidden = true; delete form.dataset.ack; return true; }
  const key = list.map(w => w.title + '|' + w.body).join('||');
  if (form.dataset.ack === key) return true;
  form.dataset.ack = key;
  if (!box) {
    box = document.createElement('div'); box.setAttribute('data-warn', ''); box.className = 'full';
    const err = form.querySelector('[data-err]');
    if (err && err.parentNode) err.parentNode.insertBefore(box, err); else form.prepend(box);
  }
  const stop = list.some(w => w.level === 'stop');
  box.hidden = false;
  const btnText = esc(((form.querySelector('[type=submit]') || {}).textContent || 'Save').trim());
  box.innerHTML = `<div class="notice ${stop ? 'danger' : ''} soft-warn" role="alert">${ic('alert', 17)}<div>${list.map(w => `<div class="soft-item"><b>${esc(w.title)}</b>${w.body ? `<div class="small">${w.body}</div>` : ''}</div>`).join('')}<div class="small soft-foot">${stop ? `Change the date, or press <b>${btnText}</b> again only if the Advisor has agreed.` : `Press <b>${btnText}</b> again to go ahead anyway, or change the details.`}</div></div></div>`;
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return false;
}
// Week label under date fields marked data-weekhint (filled by the calendar module).
function weekHintHtml(v) { const t = v && HOOKS.dateHint ? hookCall(HOOKS.dateHint, v) : ''; return t ? esc(t) : ''; }
function refreshWeekHints(root = document) {
  root.querySelectorAll('input[data-weekhint]').forEach(inp => {
    let h = inp.parentNode.querySelector(`[data-hint-for="${inp.id}"]`);
    const t = weekHintHtml(inp.value);
    if (!h && t) { h = document.createElement('span'); h.className = 'help week-hint'; h.dataset.hintFor = inp.id; inp.insertAdjacentElement('afterend', h); }
    if (h) { h.innerHTML = t; h.hidden = !t; }
  });
}
document.addEventListener('change', (e) => { if (e.target.matches && e.target.matches('input[data-weekhint]')) refreshWeekHints(e.target.form || document); });
