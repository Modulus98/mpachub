/* =====================================================================
   CHANGE PASSWORD (module "ven")
   Signed-in users type their current password and a new one on the Account
   page. Backend.changePassword re-authenticates with the current password,
   then sets the new one (demo mode only simulates it). Nothing is stored.
   The form is a small modal so live updates re-rendering the page can't wipe
   what has been typed.
   ===================================================================== */
const PW_MIN = 8;
const PW_FIELDS = ['pw-cur', 'pw-new', 'pw-new2'];

HOOKS.securityItems.push(() => {
  if (S.viewAs) return '';          // previews are read-only and the password isn't the previewed person's
  const demo = Backend.mode === 'demo';
  return `<div data-pw-item><b>Change password</b><p class="small muted" style="margin:3px 0 10px">${demo ? 'Demo mode: this only simulates it. No password changes.' : 'Type your current password, then choose a new one.'}</p>
    <button class="btn btn-ghost btn-sm" data-act="pw-open">${ic('lock', 14)} Change password</button></div>`;
});

function pwOpenForm() {
  if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
  const me = S.realMe || S.me;
  const demo = Backend.mode === 'demo';
  const pwInput = (id, name, label, auto, extra = '') => `<div class="field"><label for="${id}">${label}</label><input class="input" id="${id}" name="${name}" type="password" autocomplete="${auto}" maxlength="128" required ${extra}></div>`;
  openModal(`${modalHead('Change password')}<form data-form="pw-change" novalidate><div class="modal-body"><div class="stack" style="gap:14px">
      ${demo ? `<div class="notice info">${ic('info', 17)}<div>Demo mode: nothing is changed. On the live Hub this sets the password you sign in with.</div></div>` : ''}
      <input type="text" name="username" autocomplete="username" value="${esc(me.email || '')}" hidden readonly tabindex="-1">
      ${pwInput('pw-cur', 'current', 'Current password', 'current-password', 'autofocus')}
      <div class="field"><label for="pw-new">New password</label><input class="input" id="pw-new" name="next" type="password" autocomplete="new-password" minlength="${PW_MIN}" maxlength="128" required aria-describedby="pw-new-help"><span class="help" id="pw-new-help">At least ${PW_MIN} characters, and different from your current one. A short phrase is easy to remember.</span></div>
      ${pwInput('pw-new2', 'next2', 'Type the new password again', 'new-password')}
      <div><button type="button" class="link-btn small pw-show" data-act="pw-show" aria-pressed="false" aria-controls="${PW_FIELDS.join(' ')}">${ic('eye', 14)} <span>Show passwords</span></button></div>
      <div class="form-error" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Change password</button></div></form>`);
}

// Firebase error → message, the field to fix, and fields to clear.
function pwError(e) {
  const c = String((e && (e.code || e.message)) || '');
  if (/auth\/(wrong-password|invalid-credential|invalid-login-credentials)/.test(c))
    return { msg: 'Your current password isn’t right. Try again, or use Send reset link on this page if you’ve forgotten it.', field: 'pw-cur', clear: ['pw-cur'] };
  if (/auth\/(weak-password|password-does-not-meet-requirements)/.test(c))
    return { msg: 'That new password is too weak. Make it longer, or mix in numbers and symbols.', field: 'pw-new', clear: ['pw-new', 'pw-new2'] };
  if (/auth\/too-many-requests/.test(c)) return { msg: 'Too many tries. Wait a few minutes, then try again.' };
  if (/auth\/(requires-recent-login|user-token-expired|user-mismatch|no-current-user|user-not-found)/.test(c))
    return { msg: 'For your safety, sign out and sign back in, then change your password.' };
  if (/auth\/network-request-failed|unavailable/.test(c)) return { msg: 'Can’t reach the server. Check your connection and try again.' };
  return { msg: friendlyError(e) };
}
function pwFail(form, msg, field, clear = []) {
  clear.forEach(id => { const el = form.querySelector('#' + id); if (el) el.value = ''; });
  formErr(form, msg);
  const el = field && form.querySelector('#' + field);
  if (el) el.focus();
}

Object.assign(FORMS, {
  async 'pw-change'(form, fd, btn) {
    if (S.viewAs) return formErr(form, friendlyError({ code: 'preview' }));
    // Passwords are taken exactly as typed (no trimming).
    const cur = String(fd.get('current') || ''), next = String(fd.get('next') || ''), next2 = String(fd.get('next2') || '');
    if (!cur) return pwFail(form, 'Type your current password.', 'pw-cur');
    if (next.length < PW_MIN) return pwFail(form, `Use at least ${PW_MIN} characters for the new password.`, 'pw-new');
    if (next === cur) return pwFail(form, 'The new password is the same as your current one. Choose a different one.', 'pw-new', ['pw-new', 'pw-new2']);
    if (next !== next2) return pwFail(form, 'The two new passwords don’t match. Type the new one again.', 'pw-new2', ['pw-new2']);
    await withBusy(btn, async () => {
      try {
        await Backend.changePassword(cur, next);
        closeModal();
        toast(Backend.mode === 'demo' ? 'Password change simulated. Demo mode doesn’t change anything.' : 'Password changed. Use the new one next time you sign in.');
      } catch (e) {
        const r = pwError(e);
        pwFail(form, r.msg, r.field, r.clear);
      }
    });
  },
});
Object.assign(ACTS, {
  'pw-open': () => pwOpenForm(),
  'pw-show'(d, el) {
    const on = el.getAttribute('aria-pressed') !== 'true';
    el.setAttribute('aria-pressed', String(on));
    PW_FIELDS.forEach(id => { const i = document.getElementById(id); if (i) i.type = on ? 'text' : 'password'; });
    el.innerHTML = `${ic(on ? 'ven-eyeoff' : 'eye', 14)} <span>${on ? 'Hide passwords' : 'Show passwords'}</span>`;
  },
});
