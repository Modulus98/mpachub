/* =====================================================================
   SENDING FINISHED DOCUMENTS (module "docs"): saved, shared, reviewed and sent from the club's email.
   1. When the Advisor approves minutes, a proposal or a report (or a notice is issued), the approver's browser
      saves the Hub's PDF to the club's documents folder on Drive and shares it as "anyone with the link can
      view" (settings/docShare.share), then tells the President, Vice President and Secretary it's ready.
   2. One of them reviews the email (to Student Affairs; cc the student representative and every committee
      member; the club's message with the link; their signature) and sends it from the club's Gmail: Google's
      window signs in to the club account (Gmail API, gmail.send only) and the Hub sends it. The send is recorded
      on the document (documents/{id}.sent: who, when, from, how many recipients; not the addresses).
   Signature (the club's format, since 13 Nov 2026 · 1):  Name  中文名 / Position | Club / T: … | M: … | F: … /
   ViTrox | Facebook | LinkedIn, then the values line, disclaimer and last line. The sender's name and position come
   from the Hub; their name in Chinese and mobile from emailSigs/{uid} (read by them and the Advisors; filled in on
   their Account page or in the send pop-up); the club's phone, fax and links from settings/docShare.sig (a blank one
   uses the ViTrox default).
   Without the Gmail set-up, the same email opens in Gmail (the club account) or the email app to send by hand.
   Demo mode never contacts Google.
   ===================================================================== */
const DSEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const DSEND_API = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const DSEND_ROLES = ['President', 'Vice President', 'Secretary'];
const DSEND_MAX = 20;
const DSEND_SIG_KEYS = ['org', 'phone', 'fax', 'vitrox', 'facebook', 'linkedin', 'values', 'disclaimer', 'eco'];
const DSEND_SIG_DEF = {
  org: CLUB_FULL,
  phone: '(60) 4-5459988', fax: '(60) 4-5459987',
  vitrox: 'https://www.vitrox.com/', facebook: 'https://www.facebook.com/ViTroxCorp', linkedin: 'https://www.linkedin.com/company/vitrox',
  values: 'Integrity. Accountability. Courage. Trust & Respect. Gratitude & Care',
  disclaimer: 'Private & Confidential. This message (including any attachment) contains confidential information intended for a specific individual and purpose, and is protected by law. If you are not the intended recipient, you should delete this message. You must not, directly or indirectly, use, disclose, distribute, print, copy any part of this message, or take any action based on it.',
  eco: 'Please consider the environment before printing this e-mail or attachment.',
};
// Gmail sign-in for this browser (kept out of S: survives re-renders), and problems with the automatic copy per document.
const DSEND = { token: '', exp: 0, email: '', client: null, clientKey: '', wait: null, auto: {} };
HOOKS.data.emailSig = null;
HOOKS.watch.push(({ wd, me }) => { if (me.type === 'admin' || DSEND_ROLES.includes(me.role)) wd('emailSig', 'emailSigs', me.uid, { quiet: true }); });

const dsendClub = () => str((S.data.docShare || {}).clubEmail).trim().toLowerCase();
const dsendShare = () => str((S.data.docShare || {}).share) !== 'off';
const dsendCanSend = () => !!S.me && !isCrew() && !S.viewAs && (isAdmin() || DSEND_ROLES.includes(myRole()));
// The club's part of the signature: as saved, or the starting text for a field never saved. The club line, phone,
// fax and links are part of the format: left blank, they use the default.
const DSEND_SIG_FILL = ['org', 'phone', 'fax', 'vitrox', 'facebook', 'linkedin'];
function dsendSig() {
  const s = (S.data.docShare || {}).sig, o = {};
  DSEND_SIG_KEYS.forEach(k => {
    const v = s && typeof s === 'object' && k in s ? str(s[k]).trim() : null;
    o[k] = v == null || (v === '' && DSEND_SIG_FILL.includes(k)) ? (DSEND_SIG_DEF[k] || '') : v;
  });
  return o;
}
// The sender's part: name and position from the Hub; name in Chinese and mobile as saved, or as typed in the open
// send pop-up (used for that email; "Save for next time" keeps them).
const DSEND_MOBILE_RE = /^[0-9+() #-]{6,30}$/;
const dsendAltOk = (v) => !v || (v.length <= 40 && !/[0-9@<>]/.test(v));
function dsendMe() {
  const me = S.realMe || S.me || {}, es = S.data.emailSig || {};
  const typed = (id) => { const el = document.querySelector('#modal-root #' + id); return el ? str(el.value).replace(/\s+/g, ' ').trim() : null; };
  const alt = typed('ds-me-alt'), mob = typed('ds-me-mobile');
  return { name: str(me.name), role: isAdmin() ? 'Advisor' : str(myRole()), email: str(me.email),
    altName: alt != null ? (dsendAltOk(alt) ? alt : '') : str(es.altName).trim(),
    mobile: mob != null ? (DSEND_MOBILE_RE.test(mob) ? mob : '') : str(es.mobile).trim() };
}
// What the sender typed in the pop-up, checked: '' when fine.
function dsendMeErr() {
  const v = (id) => { const el = document.querySelector('#modal-root #' + id); return el ? str(el.value).replace(/\s+/g, ' ').trim() : ''; };
  if (!dsendAltOk(v('ds-me-alt'))) return 'Your name in Chinese: up to 40 characters, no numbers.';
  if (v('ds-me-mobile') && !DSEND_MOBILE_RE.test(v('ds-me-mobile'))) return 'Your mobile: digits, spaces, +, ( ), - or #, like (60) 12-345 6789.';
  return '';
}

/* ---------------- 1. saved and shared when it's approved ---------------- */
const dsAutoApplies = (d) => !!d && typeof driveMode === 'function' && driveMode() !== 'off' && !!dsRoot() && dsCanManage(d) && !S.viewAs;
function dsAutoNote(d, issue) {
  if (!d) return '';
  if (!dsAutoApplies(d)) return '';
  return `When you ${issue ? 'issue it' : 'approve'}, the Hub saves the PDF to the club’s Drive${dsendShare() ? ' and shares it so anyone with the link can view' : ''}, then tells the President, Vice President and Secretary it’s ready to send. Google may ask you to sign in.`;
}
// Called inside the approve / issue click (Google's sign-in window needs the click).
function dsAutoConnect(d) {
  if (!dsAutoApplies(d)) return null;
  return driveConnected() ? Promise.resolve(true) : driveConnect().then(() => true);
}
async function dsAutoSave(docId, conn) {
  if (!conn) return;
  delete DSEND.auto[docId];
  try { await conn; } catch (e) {
    DSEND.auto[docId] = e && e.kind === 'cancel' ? '' : `The approved copy wasn’t saved to Drive (${(e && e.message) || 'Google didn’t connect'}). Press “Save PDF to Drive”.`;
    return render();
  }
  let d = null;
  try { d = await Backend.getDoc('documents', docId); } catch (_) { d = null; }
  d = d ? { ...d, id: docId } : docById(docId);
  if (!d || !dsFinal(d) || dsFiles(d).some(f => f.kind === 'hub')) return;
  try {
    await dsBusy(d, 'Saving the approved copy to Google Drive…', async () => {
      const blob = await dsPdfBlob(d);
      const dest = await dsDest(d);
      dsQueue(d, new File([blob], dsFileName(d, dsNextV(d), '', 'pdf'), { type: 'application/pdf' }), 'hub', dest, '', { share: dsendShare(), ready: true });
    });
  } catch (e) {
    DSEND.auto[docId] = `The approved copy wasn’t saved to Drive: ${(e && e.message) || friendlyError(e)} Press “Save PDF to Drive”.`;
    render();
  }
}
// Anyone with the link can view (the file was made by the Hub, so drive.file may share it).
async function dsShareAnyone(fileId) {
  if (driveMode() === 'demo') return driveSleep(120);
  if (!/^[A-Za-z0-9_-]{10,}$/.test(str(fileId))) throw new Error('the file isn’t known');
  try {
    await driveFetch(`${DRIVE_API}/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify({ role: 'reader', type: 'anyone', allowFileDiscovery: false }) });
  } catch (e) {
    if (e instanceof DriveError && (e.status === 403 || e.kind === 'access')) throw new Error('the Drive owner’s settings don’t allow “anyone with the link”. Share it in Drive with Student Affairs instead.');
    throw e;
  }
}
// The copy is in Drive: tell the President, Vice President and Secretary (not the person who saved it).
async function dsendReady(docId, entry, shared) {
  const d = docById(docId); if (!d) return;
  const to = S.data.members.filter(m => DSEND_ROLES.includes(m.role)).map(m => m.id);
  const ops = noteOps(to, `Ready to send: ${d.title}`, `Saved to Drive${shared ? ' and shared (anyone with the link can view)' : ''}. Review the email and send it to Student Affairs from the club email.`, { view: 'doc', id: docId });
  if (ops.length) { try { await Backend.batch(ops); } catch (e) { console.warn('ready note', e); } }
}
function dsendStatus(d) {
  const sent = arr(d.sent), last = sent[sent.length - 1], prob = DSEND.auto[d.id], latest = dsLatest(d);
  return `${prob ? `<div class="notice">${ic('alert', 17)}<div>${esc(prob)}</div></div>` : ''}
    ${last ? `<div class="notice info ds-sent">${ic('mail', 17)}<div>Sent to Student Affairs ${esc(fmtStamp(last.at))} by ${esc(last.byName)}${last.byRole ? ' (' + esc(last.byRole) + ')' : ''}${last.from ? ' from ' + esc(last.from) : ''}${sent.length > 1 ? ` · sent ${sent.length} times` : ''}.</div></div>`
      : latest && dsendCanSend() ? `<p class="small" style="margin:0;color:var(--ink-2)">${ic('mail', 13)} Not sent yet: press <b>Review and send</b> to email it to Student Affairs from the club email.</p>` : ''}`;
}

/* ---------------- 2. the email ---------------- */
// To: Student Affairs and the saved "More To"; Cc: the student representative(s), the saved "More Cc", then every
// committee member. An address appears once, and never in Cc when it's already in To.
function dsendTo() {
  const s = S.data.docShare || {}, list = (v) => dsEmailsOk(str(v).split(/[,;\s]+/));
  const sa = dsEmailsOk([s.saEmail]), toMore = list(s.toMore).filter(e => !sa.includes(e));
  const to = [...sa, ...toMore];
  const rep = list(s.repEmail), ccMore = list(s.ccMore).filter(e => !rep.includes(e) && !to.includes(e));
  const committee = dsEmailsOk(S.data.members.map(m => m.email || m.inviteEmail));
  const cc = [...new Set([...rep, ...ccMore, ...committee])].filter(e => !to.includes(e));
  return { to, cc, sa: sa.length, toMore: toMore.length, rep: rep.length, ccMore: ccMore.length, committee: committee.length, greet: str(s.saName).trim() || 'Student Affairs' };
}
const DSEND_WHAT = {
  proposal: (n) => `proposal for ${n}`,
  report: (n) => `activity report for ${n}`,
  minutes: (n, w) => `minutes of ${n}${w ? ', held on ' + w : ''}`,
  notice: (n, w) => `notice of ${n}${w ? ' on ' + w : ''}`,
};
function dsendDraft(d, me) {
  const r = dsendTo(), f = dsLatest(d), name = str(d.title).replace(/^[^:]+:\s*/, ''), when = docDate(d) ? longDate(docDate(d)) : '';
  const purpose = d.type === 'minutes' || d.type === 'notice' ? 'your records' : 'your review and consideration';
  const body = [`Dear ${r.greet},`, '', 'I hope this email finds you well.', '',
    `As ${me.role || 'a committee member'} of ${CLUB_NAME}, I am submitting our official ${DSEND_WHAT[d.type](name, when)} for ${purpose}.`, '',
    'We have compiled all complete details—', f ? f.url : '[the link goes here once the copy is saved to Drive]', '', 'Thanks & Best Regards,'].join('\n');
  return { ...r, subject: `${CLUB_SHORT}: ${DOC_TYPES[d.type].short} – ${name}${when ? ' (' + when + ')' : ''}`.slice(0, 180), body };
}
// The signature, in the club's format: name (and name in Chinese); position | club; T | M | F; links; values;
// disclaimer; last line.
function dsendSigParts(me) {
  const c = dsendSig();
  const phones = [c.phone ? `T: ${c.phone}` : '', me.mobile ? `M: ${me.mobile}` : '', c.fax ? `F: ${c.fax}` : ''].filter(Boolean);
  const links = [['ViTrox', c.vitrox], ['Facebook', c.facebook], ['LinkedIn', c.linkedin]].filter(([, u]) => /^https:\/\/[^\s"'<>]+$/i.test(str(u)));
  return { c, phones, links };
}
function dsendSigHtml(me) {
  const { c, phones, links } = dsendSigParts(me), a = 'color:#1155cc;text-decoration:underline';
  const contact = phones.map(esc).join(' | ');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:#222222">`
    + `<b style="font-size:14px">${esc(me.name)}${str(me.altName) ? '&nbsp;&nbsp;' + esc(me.altName) : ''}</b><br>${esc(me.role || 'Committee member')}${c.org ? ' | ' + esc(c.org) : ''}<br>`
    + (contact ? contact + '<br>' : '')
    + (links.length ? links.map(([l, u]) => `<a href="${esc(u)}" style="${a}">${l}</a>`).join(' | ') + '<br>' : '')
    + (c.values ? `<br><b><i style="font-size:14px">${esc(c.values)}</i></b><br>` : '')
    + (c.disclaimer ? `<br><i style="font-size:11px"><b>Disclaimer</b>: ${esc(c.disclaimer)}</i><br>` : '')
    + (c.eco ? `<span style="font-size:11px;color:#38761d">${esc(c.eco)}</span>` : '') + '</div>';
}
function dsendSigText(me) {
  const { c, phones, links } = dsendSigParts(me);
  return [`${me.name}${str(me.altName) ? '  ' + me.altName : ''}`, `${me.role || 'Committee member'}${c.org ? ' | ' + c.org : ''}`, phones.join(' | '),
    links.map(([l, u]) => `${l}: ${u}`).join(' | '), '', c.values, '', c.disclaimer ? `Disclaimer: ${c.disclaimer}` : '', c.eco].filter((l, i, a) => l !== '' || (a[i - 1] !== '' && i > 0)).join('\n').trim();
}
// The message as HTML: paragraphs kept, links clickable.
function dsendMsgHtml(text) {
  return str(text).split(/\n{2,}/).map(p => `<p style="margin:0 0 12px">${esc(p).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:#1155cc">$1</a>').replace(/\n/g, '<br>')}</p>`).join('');
}
const dsendFull = (text, me) => `${text}\n\n${dsendSigText(me)}`;

/* ---------------- Gmail: sign in as the club account, then send ---------------- */
function dsendB64(s) {
  const u = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(bin);
}
const dsendWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${dsendB64(s)}?=`);
function dsendMime(m) {
  const b = 'mpac-' + rid() + rid();
  const enc = (s) => dsendB64(s).replace(/.{1,76}/g, '$&\r\n');
  // A long address list is folded onto continuation lines (a header line must stay under 998 characters).
  const addrs = (name, list) => {
    const lines = [name + ': '];
    list.forEach((a, i) => {
      const n = lines.length - 1;
      if (i && lines[n].length + a.length + 2 > 76) { lines[n] += ','; lines.push(' ' + a); } else lines[n] += (i ? ', ' : '') + a;
    });
    return lines.join('\r\n');
  };
  const head = [`From: ${dsendWord(`${CLUB_SHORT} ${COLLEGE_NAME}`)} <${m.from}>`, addrs('To', m.to), m.cc.length ? addrs('Cc', m.cc) : '',
    `Subject: ${dsendWord(m.subject)}`, 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${b}"`].filter(Boolean).join('\r\n');
  const part = (type, s) => `--${b}\r\nContent-Type: ${type}; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${enc(s)}`;
  return `${head}\r\n\r\n${part('text/plain', m.text)}\r\n${part('text/html', m.html)}\r\n--${b}--\r\n`;
}
const dsendRaw = (mime) => dsendB64(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dsendTokenOk = () => !!DSEND.token && now() < DSEND.exp;
function dsendClient() {
  const k = driveKeys(), club = dsendClub();
  if (!k) throw new DriveError('fatal', 'Google isn’t set up yet: an Advisor adds the keys in Club settings → Google Drive.');
  const key = `${k.clientId}|${club}`;
  if (!DSEND.client || DSEND.clientKey !== key) {
    DSEND.client = google.accounts.oauth2.initTokenClient({ client_id: k.clientId, scope: `${DSEND_SCOPE} openid email`, hint: club,
      callback: (r) => { const w = DSEND.wait; DSEND.wait = null; if (!w) return;
        if (!r || r.error) return w.reject(new DriveError('auth', r && r.error === 'access_denied' ? 'Sending email wasn’t allowed, so nothing was sent.' : 'Google sign-in didn’t work. Try again.'));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, DSEND_SCOPE)) return w.reject(new DriveError('auth', 'Sending email wasn’t allowed. Press Send again and tick the box that lets MPAC Hub send email.'));
        DSEND.token = r.access_token; DSEND.exp = now() + Math.max(60, num(r.expires_in || 3600) - 120) * 1000; DSEND.email = '';
        w.resolve(); },
      error_callback: (e) => { const w = DSEND.wait; DSEND.wait = null; if (!w) return;
        w.reject(new DriveError(e && e.type === 'popup_closed' ? 'cancel' : 'auth', e && e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then press Send again.' : 'The Google sign-in window was closed before it finished.')); } });
    DSEND.clientKey = key; DSEND.token = ''; DSEND.exp = 0;
  }
  return DSEND.client;
}
// Must run inside the Send click: it opens Google's window (signed in to the club account).
function dsendConnect() {
  if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) { driveLoadGis().catch(() => {}); return Promise.reject(new DriveError('auth', 'Google sign-in is still loading. Press Send again in a moment.')); }
  let client;
  try { client = dsendClient(); } catch (e) { return Promise.reject(e); }
  return new Promise((resolve, reject) => {
    if (DSEND.wait) DSEND.wait.reject(new DriveError('cancel', ''));
    DSEND.wait = { resolve, reject };
    try { client.requestAccessToken({ prompt: DSEND.token ? '' : 'select_account' }); }
    catch (_) { DSEND.wait = null; reject(new DriveError('auth', 'Google sign-in didn’t open. Try again.')); }
  });
}
async function dsendWho() {
  if (DSEND.email) return DSEND.email;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + DSEND.token } });
  const j = r.ok ? await r.json() : {};
  DSEND.email = str(j.email).toLowerCase();
  return DSEND.email;
}
function dsendErr(status, body) {
  const e = (body && body.error) || {}, why = str(((e.errors || [])[0] || {}).reason || e.status) + ' ' + str(e.message);
  if (status === 401) return new DriveError('auth', 'The club email sign-in has expired. Press Send again.');
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used/i.test(why)) return new DriveError('fatal', 'The Gmail API isn’t turned on for the Hub yet. An Advisor turns it on in Google Cloud (setup guide, part 2).');
  if (status === 403 && /insufficient|scope/i.test(why)) return new DriveError('auth', 'Sending email wasn’t allowed. Press Send again and allow it.');
  if (status === 429 || /rateLimit|quota/i.test(why)) return new DriveError('fatal', 'Gmail says the club email has sent too many messages today. Try again tomorrow, or send it from Gmail.');
  if (status === 0) return new DriveError('fatal', 'Can’t reach Gmail. Check the connection and press Send again.');
  return new DriveError('fatal', `Gmail didn’t send it${e.message ? ': ' + str(e.message).slice(0, 160) : '.'}`);
}
async function dsendGmail(m) {
  if (Backend.mode === 'demo') { await driveSleep(300); return 'demo-' + rid(); }
  let r = null;
  try { r = await fetch(DSEND_API, { method: 'POST', headers: { Authorization: 'Bearer ' + DSEND.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: dsendRaw(dsendMime(m)) }) }); } catch (_) { r = null; }
  let j = null;
  if (r) { try { j = await r.json(); } catch (_) { j = null; } }
  if (!r || !r.ok) { const err = dsendErr(r ? r.status : 0, j); if (err.kind === 'auth') { DSEND.token = ''; DSEND.exp = 0; } throw err; }
  return str(j && j.id).slice(0, 100);
}

/* ---------------- the review pop-up ---------------- */
function dsendFields() {
  const v = (id) => str(($('#' + id) || {}).value);
  return { to: dsEmailsOk(v('ds-to').split(/[,;\s]+/)), cc: dsEmailsOk(v('ds-cc').split(/[,;\s]+/)), subject: v('ds-subject').trim(), text: v('ds-msg').trim() };
}
function dsendLinks() {
  const f = dsendFields(), me = dsendMe(), club = dsendClub();
  const q = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const body = dsendFull(f.text, me);
  return { gmail: `https://mail.google.com/mail/?${q({ authuser: club })}${club ? '&' : ''}view=cm&fs=1&${q({ to: f.to.join(','), cc: f.cc.join(','), su: f.subject, body })}`,
    app: `mailto:${f.to.map(encodeURIComponent).join(',')}?${q({ cc: f.cc.join(','), subject: f.subject, body })}`, n: f.to.length };
}
function dsendRefresh() {
  const l = dsendLinks(), g = $('#ds-gmail'), a = $('#ds-app');
  if (g) { g.href = l.gmail; g.classList.toggle('disabled', !l.n); }
  if (a) { a.href = l.app; a.classList.toggle('disabled', !l.n); }
}
document.addEventListener('input', (e) => {
  const id = (e.target && e.target.id) || '';
  if (/^ds-(to|cc|subject|msg)$/.test(id)) dsendRefresh();
  if (/^ds-me-(alt|mobile)$/.test(id)) {   // the sender's details: the preview and the email follow what's typed
    const box = document.querySelector('#modal-root [data-dsend-sig]'); if (box) box.innerHTML = dsendSigHtml(dsendMe());
    const err = document.querySelector('#modal-root [data-dsend-me-err]'), msg = dsendMeErr();
    if (err) { err.textContent = msg; err.hidden = !msg; }
    dsendRefresh();
  }
});
// The sender's own part of the signature: name in Chinese and mobile (Account page, and the send pop-up).
function dsendMeFields(me, o = {}) {
  const missing = [!me.altName ? 'your name in Chinese' : '', !me.mobile ? 'your mobile' : ''].filter(Boolean);
  const alt = `<div class="field" style="flex:1;min-width:180px;margin:0"><label for="${o.popup ? 'ds-me-alt' : 'es-alt'}">Your name in Chinese</label><input class="input" id="${o.popup ? 'ds-me-alt' : 'es-alt'}" name="altName" maxlength="40" value="${esc(me.altName)}" placeholder="Optional, e.g. 李明" lang="zh"></div>`;
  const mob = `<div class="field" style="flex:1;min-width:180px;margin:0"><label for="${o.popup ? 'ds-me-mobile' : 'es-mobile'}">Your mobile (M)</label><input class="input" id="${o.popup ? 'ds-me-mobile' : 'es-mobile'}" name="mobile" maxlength="30" inputmode="tel" value="${esc(me.mobile)}" placeholder="Optional, e.g. (60) 12-345 6789"></div>`;
  if (!o.popup) return `${alt}${mob}`;
  return `<div class="dsend-me" data-dsend-me>
      <p class="small" style="margin:0 0 8px;color:var(--ink-2)">${missing.length ? `Your signature is missing ${missing.join(' and ')}. Fill ${missing.length > 1 ? 'them' : 'it'} in here if you want ${missing.length > 1 ? 'them' : 'it'} in: this email uses what you type.` : 'Your part of the signature. Changes here are used for this email.'}</p>
      <div class="row row-wrap" style="gap:8px;align-items:flex-end">${alt}${mob}<button type="button" class="btn btn-ghost btn-sm" data-act="dsend-me-save">${ic('check', 14)} Save for next time</button></div>
      <div class="form-error" data-dsend-me-err hidden></div></div>`;
}
async function dsendMeSave(altName, mobile) {
  await Backend.setDoc('emailSigs', (S.realMe || S.me).uid, { altName, mobile, updatedAt: now() });
  S.data.emailSig = { ...(S.data.emailSig || {}), altName, mobile };
}
function openDsendPopup(d) {
  const me = dsendMe(), m = dsendDraft(d, me), f = dsLatest(d), club = dsendClub(), can = dsendCanSend();
  const sent = arr(d.sent), last = sent[sent.length - 1];
  const live = Backend.mode !== 'demo' && typeof driveMode === 'function' && driveMode() === 'live';
  if (live) driveLoadGis().catch(() => {});              // ready for the Send click
  const warn = [
    last ? `Already sent ${fmtStamp(last.at)} by ${last.byName}. Sending again sends it to everyone again.` : '',
    !f ? 'No copy is saved yet, so there’s no link to send. Save the PDF to Drive first (or paste a link to it).' : f.kind === 'hub' && f.shared !== 'anyone' ? 'The latest copy isn’t shared as “anyone with the link”, so Student Affairs may not be able to open it. Share it in Drive, or save the PDF again.' : '',
    !m.to.length ? `Type the Student Affairs email in <b>To</b>.${isAdmin() ? ' Save it in Club settings → Finished documents so it’s filled in next time.' : ' An Advisor can save it in Club settings.'}` : '',
    !club ? `${isAdmin() ? 'Set the club email in Club settings → Finished documents' : 'An Advisor sets the club email in Club settings'} to send from the Hub. Until then, open it in Gmail or the email app.` : '',
  ].filter(Boolean);
  const sendBtn = can ? `<button type="button" class="btn btn-primary" data-act="dsend-send" data-id="${esc(d.id)}"${!f || !club ? ' disabled' : ''}>${ic('send', 14)} Send from the club email</button>` : '';
  openModal(`${modalHead((can ? 'Review and send: ' : 'Email: ') + esc(d.title))}
    <div class="modal-body stack dsend-body" style="gap:12px">
      ${warn.map(w => `<div class="notice">${ic('info', 17)}<div>${w.includes('<b>') ? w : esc(w)}</div></div>`).join('')}
      ${club ? `<div class="small"><span class="muted">From</span> <b>${esc(club)}</b> <span class="muted">(the club email)</span></div>` : ''}
      <div class="field"><label for="ds-to">To</label><input class="input" id="ds-to" value="${esc(m.to.join(', '))}" maxlength="2000"><span class="help">Student Affairs${m.toMore ? ` and ${m.toMore} more from Club settings` : ''}. Add or remove addresses here for this email, separated by commas.</span></div>
      <div class="field"><label for="ds-cc">Cc</label><input class="input" id="ds-cc" value="${esc(m.cc.join(', '))}" maxlength="4000"><span class="help">The student representative${m.rep ? '' : ' (none saved yet)'}${m.ccMore ? `, ${m.ccMore} more from Club settings` : ''} and the ${m.committee} committee members.</span></div>
      <div class="field"><label for="ds-subject">Subject</label><input class="input" id="ds-subject" value="${esc(m.subject)}" maxlength="180"></div>
      <div class="field"><label for="ds-msg">Message</label><textarea class="input" id="ds-msg" rows="11" maxlength="3000">${esc(m.body)}</textarea></div>
      <div class="field"><span class="label">Signature</span><div class="dsend-sig" data-dsend-sig>${dsendSigHtml(me)}</div>
        <span class="help">Your name and position from the Hub, and the club’s phone, fax and links from Club settings.</span></div>
      ${can ? dsendMeFields(me, { popup: true }) : ''}
      <p class="small muted" style="margin:0">${can ? (club ? 'Check everything, then press Send: Google asks you to sign in to the club account, and the email goes out from it. ' : '') + 'Or open it in Gmail or your email app and send it there.' : 'The President, Vice President or Secretary sends it. You can open it in Gmail or your email app.'}</p></div>
    <div class="modal-foot dsend-foot"><button class="btn btn-ghost" data-act="ds-copy">${ic('copy', 14)} Copy</button><a class="btn btn-ghost" id="ds-app" href="#" target="_blank" rel="noopener" data-close-after>${ic('mail', 14)} Email app</a><a class="btn btn-ghost" id="ds-gmail" href="#" target="_blank" rel="noopener noreferrer" data-close-after>${ic('mail', 14)} Open in Gmail</a>${sendBtn}</div>`,
  { wide: true, noFocus: true });
  dsendRefresh();
}
async function dsendRecord(d, m, msgId, from) {
  let fresh = null;
  try { fresh = await Backend.getDoc('documents', d.id); } catch (_) { fresh = docById(d.id); }
  const sent = arr(fresh && fresh.sent).slice(-(DSEND_MAX - 1));
  const latest = dsLatest(fresh || d);
  const entry = { at: now(), by: S.me.uid, byName: S.me.name, byRole: isAdmin() ? 'Advisor' : str(myRole()), from, to: m.to.length, cc: m.cc.length, v: latest ? num(latest.v) : 0, msgId: str(msgId).slice(0, 100) };
  const ops = [{ op: 'update', col: 'documents', id: d.id, data: { sent: [...sent, entry], ...docStamp() } },
    ...noteOps('admins', `Sent to Student Affairs: ${d.title}`, `By ${S.me.name} from ${from}.`, { view: 'doc', id: d.id })];
  await Backend.batch(ops);
}
Object.assign(ACTS, {
  'ds-email'(x) { const d = dsDoc(x.id); if (d) openDsendPopup(d); },
  async 'dsend-me-save'(x, el) {
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    const e = dsendMeErr(); if (e) return toast(e, true);
    const me = dsendMe();
    await withBusy(el, async () => {
      try { await dsendMeSave(me.altName, me.mobile); toast('Saved to your signature'); }
      catch (err) { toast(friendlyError(err), true); }
    });
  },
  'ds-copy'() {
    const e = dsendMeErr(); if (e) return toast(e, true);
    const f = dsendFields(), text = `Subject: ${f.subject}\n\n${dsendFull(f.text, dsendMe())}`;
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Copied')).catch(() => { const t = $('#ds-msg'); if (t) t.select(); toast('Select the text and copy it.', true); });
  },
  'dsend-send'(x, el) {
    const d = dsDoc(x.id); if (!d) return;
    if (!dsendCanSend()) return toast(S.viewAs ? friendlyError({ code: 'preview' }) : 'The President, Vice President or Secretary sends it.', true);
    const m = dsendFields(), club = dsendClub(), latest = dsLatest(d);
    const err = dsendMeErr() || (!m.to.length ? 'Type the Student Affairs email in To.' : !m.subject ? 'Give the email a subject.' : !m.text ? 'The message is empty.' : !latest ? 'Save the PDF to Drive first, so the email has a link.' : !club ? 'An Advisor sets the club email in Club settings first.' : !latest.url || !m.text.includes(latest.url) ? 'Put the link to the copy in the message (it was taken out).' : '');
    if (err) return toast(err, true);
    const conn = Backend.mode === 'demo' || dsendTokenOk() ? Promise.resolve() : dsendConnect();   // inside the click
    return withBusy(el, async () => {
      try {
        await conn;
        if (Backend.mode !== 'demo') {
          const who = await dsendWho();
          if (who && who !== club) { DSEND.token = ''; DSEND.exp = 0; DSEND.email = ''; throw new DriveError('fatal', `Google signed in as ${who}. Press Send again and choose the club account (${club}).`); }
        }
        const me = dsendMe();
        const msgId = await dsendGmail({ from: club, to: m.to, cc: m.cc, subject: m.subject, text: dsendFull(m.text, me), html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222222">${dsendMsgHtml(m.text)}</div>${dsendSigHtml(me)}` });
        try { await dsendRecord(d, m, msgId, club); } catch (e) { toast(`Sent, but the Hub couldn’t record it: ${friendlyError(e)}`, true); }
        closeModal();
        toast(`Sent from ${club} to Student Affairs${m.cc.length ? `, cc ${m.cc.length}` : ''}`);
      } catch (e) {
        if (e && e.kind === 'cancel') return;
        toast(e instanceof DriveError ? e.message : friendlyError(e), true);
      }
    });
  },
});

/* ---------------- Account: the sender's name in Chinese and mobile for the signature ---------------- */
function dsendAccountCard() {
  if (!S.me || S.viewAs || isCrew() || !(isAdmin() || DSEND_ROLES.includes(myRole()))) return '';
  const me = dsendMe();
  return `<div class="card" data-dsend-account><div class="card-head"><div><h3>Email signature</h3><div class="sub">When you send a finished document from the club email</div></div></div>
    <div class="card-body stack" style="gap:12px"><div class="dsend-sig">${dsendSigHtml(me)}</div>
      <form data-form="dsend-mobile" class="row row-wrap" style="gap:8px;align-items:flex-end" novalidate>
        ${dsendMeFields(me)}
        <button class="btn btn-primary" type="submit">Save</button><div class="form-error" data-err hidden style="flex-basis:100%"></div></form>
      <p class="small muted" style="margin:0">Only you and the Advisors can see these. Your name and position come from the Hub; the club’s phone, fax and links are in Club settings (an Advisor can change them).</p></div></div>`;
}
HOOKS.accountCards.push(dsendAccountCard);
Object.assign(FORMS, {
  async 'dsend-mobile'(form, fd, btn) {
    if (S.viewAs) return formErr(form, friendlyError({ code: 'preview' }));
    const mobile = val(fd, 'mobile').replace(/\s+/g, ' '), altName = val(fd, 'altName').replace(/\s+/g, ' ');
    if (!dsendAltOk(altName)) return formErr(form, 'Your name in Chinese: up to 40 characters, no numbers.');
    if (mobile && !DSEND_MOBILE_RE.test(mobile)) return formErr(form, 'Use digits, spaces, +, ( ), - or #, like (60) 12-345 6789.');
    await withBusy(btn, async () => {
      try { await dsendMeSave(altName, mobile); toast('Saved to your signature'); render(); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
