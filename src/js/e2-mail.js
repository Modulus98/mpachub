/* =====================================================================
   EMAIL NOTICES (since 13 Nov 2026 · 3): when a document or an activity idea is approved, reviewed or returned,
   the people concerned (the same people the Hub's bell tells: whoever prepared it or proposed it, and the officers in
   charge of it) get an email from the club's Google account.
   How: the Hub posts which item was decided, and to whom, to a small Google Apps Script web app that an Advisor puts
   in the club's Google account (Club settings → Email notices; the script is MAIL_GS below, filled in when copied).
   With the decider's own Hub sign-in, the script reads that item from Firestore and checks they made that decision in
   the last 30 minutes, then emails a standard notice to those people if they're on the committee. It sends nothing
   else and to no one else, and keeps nothing but a 6-hour note so each notice goes once.
   Data: settings/mail = { url, on, updatedAt, updatedBy, updatedByName } (committee read, Advisors write).
   Demo mode contacts nothing: MAIL.log keeps what would have gone.
   ===================================================================== */
// A deployed Apps Script web app: …/macros/s/ID/exec, or an organisation's …/a/DOMAIN/macros/s/… or …/a/macros/DOMAIN/s/….
const MAIL_URL_RE = /^https:\/\/script\.google\.com\/((a\/[A-Za-z0-9.-]+\/)?macros|a\/macros\/[A-Za-z0-9.-]+)\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
// The script belongs to an organisation's Google account (…/a/…): such accounts often may only share with their own
// people, so the committee's browsers can't reach it.
const mailOrgUrl = (u) => /^https:\/\/script\.google\.com\/a\//.test(str(u));
// When the browser can't read the script's answer at all ("Failed to fetch"): what to check.
const MAIL_NET_ERR = 'the Hub couldn’t reach the email script. Open the Web app URL in a private (incognito) window: it should show {"ok":true,"service":"MPAC Hub email notices"}. If Google asks you to sign in instead, open the script, Deploy → Manage deployments → Edit (pencil), set Execute as: Me and Who has access: Anyone, and Deploy. If “Anyone” isn’t offered, the account belongs to an organisation that doesn’t allow it: put the script in the club’s own Gmail account instead. If it says “Script function not found”, the script wasn’t saved before it was deployed: paste it again, Save, then Deploy → Manage deployments → Edit → Version: New version → Deploy.';
const MAIL = { log: [], test: '' };
HOOKS.data.mail = null;
HOOKS.watch.push(({ wd, me }) => { if (me.type === 'admin' || me.type === 'member') wd('mail', 'settings', 'mail', { quiet: true }); });
const mailSet = () => { const m = S.data.mail || {}; return MAIL_URL_RE.test(str(m.url)) ? str(m.url) : ''; };
const mailOn = () => !!mailSet() && (S.data.mail || {}).on !== false;
// Committee members to email: no Advisors (they keep their bell notices), never the person who decided.
function mailWho(uids) {
  const me = (S.realMe || S.me || {}).uid;
  return [...new Set(arr(uids))].filter(u => u && u !== 'admins' && u !== me && S.data.members.some(m => m.id === u));
}
// Who a document's decision concerns: whoever prepared it, whoever checked it, the President, VP and Secretary,
// and the event director (proposal, report) or the meeting's writers (notice, minutes).
function docMailWho(d) {
  const ids = [d.preparedBy || d.createdBy, d.checkedBy, ...holderUids(['President', 'Vice President', 'Secretary'])];
  const a = d.linkId && typeof actById === 'function' ? actById(d.linkId) : null;
  if (a && a.director && a.director.uid) ids.push(a.director.uid);
  const m = d.linkId && typeof meetingById === 'function' ? meetingById(d.linkId) : null;
  if (m) ids.push(...arr(d.type === 'notice' ? m.noticeWriters : d.type === 'minutes' ? m.minuteWriters : []));
  return [...new Set(ids.filter(Boolean))];
}
const noteTargets = (ops) => arr(ops).map(o => o && o.data && o.data.to).filter(Boolean);
async function mailPost(body) {
  const url = mailSet();
  if (!url) throw new Error('Email notices aren’t set up.');
  const idToken = await Backend.idToken();
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, idToken }) }); }
  catch (_) { throw new Error(MAIL_NET_ERR); }   // a sign-in page or an error page has no CORS headers, so the browser can't read it
  let j = null; try { j = await r.json(); } catch (_) { j = null; }
  if (!j) throw new Error(`the email script answered ${r.status || 'nothing'} instead of the Hub’s reply. ${MAIL_NET_ERR.replace(/^the Hub couldn’t reach the email script\. /, '')}`);
  if (!j.ok) throw new Error(str(j.error) || 'not sent');
  return j;
}
// After a decision is saved: email the people concerned. It never holds up or undoes the decision.
function mailNotify(kind, id, uids) {
  if (S.viewAs) return;
  const to = mailWho(uids);
  if (!to.length) return;
  if (Backend.mode === 'demo') { MAIL.log.push({ kind, id, to, at: now() }); return; }
  if (!mailOn()) return;
  mailPost({ kind, id, to })
    .then(j => { if (j.sent) toast(`Emailed ${j.sent} committee member${j.sent === 1 ? '' : 's'}`); })
    .catch(e => toast(`The email notice wasn’t sent: ${str(e && e.message).slice(0, 160)}`, true));
}

/* ---------------- Club settings: Email notices (Advisors) ---------------- */
function mailSettingsCard() {
  if (!isAdmin() || S.viewAs) return '';
  const m = S.data.mail || {}, url = str(m.url), set = !!mailSet(), on = mailOn();
  const club = typeof dsendClub === 'function' ? dsendClub() : '';
  return `<div class="card" data-mail-settings><div class="card-head"><div><h3>Email notices</h3><div class="sub">Email the people concerned when a document or an activity idea is approved, reviewed or returned</div></div>
      <span class="chip ${on ? 'chip-approved' : set ? 'chip-pending' : 'plain'}">${on ? 'On' : set ? 'Off' : 'Not set up'}</span></div>
    <div class="card-body stack" style="gap:12px">
      <p class="small" style="margin:0;color:var(--ink-2)">The emails go from the club’s Google account to the committee members concerned: whoever prepared the document or proposed the idea, whoever checked it, the officers in charge (President, VP, Secretary) and the event director or the meeting’s writers. Advisors keep their bell notices. Set it up once:</p>
      <ol class="small mail-steps" style="margin:0;padding-left:20px;color:var(--ink-2)">
        <li>Open <a href="https://script.google.com/home" target="_blank" rel="noopener noreferrer">script.google.com</a> signed in as the club’s Google account${club ? ` (<b>${esc(club)}</b>)` : ''} and press <b>New project</b>.</li>
        <li>Delete what’s there and paste the script: <button type="button" class="btn btn-ghost btn-sm" data-act="mail-copy">${ic('copy', 14)} Copy the script</button></li>
        <li><b>Deploy → New deployment</b>, type <b>Web app</b>, <b>Execute as: Me</b>, <b>Who has access: Anyone</b>, then <b>Deploy</b> and allow it (Google asks once).</li>
        <li>Copy the <b>Web app URL</b> into the box below, save, then press <b>Send a test email</b>.</li></ol>
      <form data-form="mail-settings" novalidate><div class="form-grid">
        <div class="field full"><label for="mail-url">Web app URL</label><input class="input mono" id="mail-url" name="url" maxlength="300" autocomplete="off" spellcheck="false" value="${esc(url)}" placeholder="https://script.google.com/macros/s/…/exec"></div>
        <label class="check full" style="justify-self:start"><input type="checkbox" name="on" value="1"${m.on === false ? '' : ' checked'}> <span>Send email notices</span></label>
        <div class="form-error full" data-err hidden></div>
        <div class="full row row-wrap" style="gap:8px"><button class="btn btn-primary" type="submit">Save</button>${set ? `<button type="button" class="btn btn-ghost" data-act="mail-test">${ic('mail', 14)} Send a test email</button><a class="btn btn-ghost" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-mail-check>${ic('external', 14)} Check the web app</a>` : ''}</div>
        ${set ? `<p class="full small muted" style="margin:0">Check the web app opens it: you should see <code>{"ok":true,"service":"MPAC Hub email notices"}</code>. A Google sign-in page means its access isn’t <b>Anyone</b> yet; “Script function not found” means the script wasn’t saved before deploying (save it, then deploy a <b>New version</b>).</p>` : ''}
        ${set && mailOrgUrl(url) ? `<div class="notice full">${ic('alert', 17)}<div>This script is in an organisation’s Google account. Organisations often let a web app be used only by their own people, which stops the committee’s browsers from reaching it. If the test fails, put the script in the club’s own Gmail account instead.</div></div>` : ''}
      </div></form>
      ${MAIL.test ? `<div class="notice ${/^Sent/.test(MAIL.test) ? 'info' : ''}" data-mail-test>${ic(/^Sent/.test(MAIL.test) ? 'check' : 'alert', 17)}<div>${esc(MAIL.test)}</div></div>` : ''}
      <p class="small muted" style="margin:0">The script can only send the Hub’s standard notices, about a decision the person really made in the last 30 minutes, to committee members. Changing the script later: deploy a new version under <b>Manage deployments</b> so the URL stays the same.</p>
    </div></div>`;
}
HOOKS.settingsCards.push(mailSettingsCard);
Object.assign(FORMS, {
  async 'mail-settings'(form, fd, btn) {
    if (!isAdmin() || S.viewAs) return formErr(form, friendlyError({ code: 'preview' }));
    const url = val(fd, 'url').trim(), on = fd.get('on') === '1';
    if (url && !MAIL_URL_RE.test(url)) return formErr(form, /\/dev$/.test(url) ? 'That’s the test URL (…/dev). Use the Web app URL from Deploy → Manage deployments: it ends with /exec.' : 'Paste the Web app URL from Deploy: it starts with https://script.google.com/ and ends with /exec.');
    await withBusy(btn, async () => {
      try { await Backend.setDoc('settings', 'mail', { url, on, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name }); MAIL.test = ''; toast(url ? (on ? 'Email notices are on' : 'Saved; email notices are off') : 'Email notices removed'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'mail-copy'() {
    const text = mailScript();
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Script copied. Paste it into the Apps Script project.'))
      .catch(() => { openModal(`${modalHead('Copy the script')}<div class="modal-body"><p class="small" style="margin:0 0 8px">Select all of it (Ctrl+A) and copy (Ctrl+C).</p><textarea class="input mono" rows="16" readonly data-mail-script>${esc(text)}</textarea></div>`, { wide: true }); });
  },
  async 'mail-test'(d, el) {
    if (Backend.mode === 'demo') { MAIL.test = 'Demo mode: no email is sent.'; render(); return; }
    await withBusy(el, async () => {
      try { await mailPost({ kind: 'test' }); MAIL.test = `Sent: check ${S.me.email}’s inbox (and spam).`; toast('Test email sent'); }
      catch (e) { MAIL.test = `Not sent: ${str(e && e.message)}`; toast('The test email wasn’t sent. See Email notices for what to check.', true); }
      render();
    });
  },
});
// The script, filled in for this Hub (project, address, club).
function mailScript() {
  const hub = /^https:\/\//.test(location.href) ? location.origin + location.pathname.replace(/index\.html$/, '') : 'https://mpachub-eight.vercel.app/';
  return MAIL_GS.replace(/__PROJECT__/g, FIREBASE_CONFIG.projectId).replace(/__HUB__/g, hub.replace(/'/g, '')).replace(/__CLUB__/g, CLUB_FULL.replace(/'/g, '’'));
}

/* ---------------- the Apps Script (Google's JavaScript), copied from Club settings ---------------- */
const MAIL_GS = String.raw`/* MPAC Hub: email notices. A Google Apps Script for the club's Google account.
   Deploy: Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Paste the Web app URL in the
   Hub (Club settings > Email notices) and press Send a test email.
   What it does: the Hub tells it which document or activity was just decided and who should hear about it. With the
   decider's own Hub sign-in it reads that item from Firestore and checks they made the decision in the last
   30 minutes, then emails a standard notice from this account to those people if they are on the committee.
   It sends nothing else and to no one else. It keeps only a 6-hour note of what was sent, so a notice goes once. */
var PROJECT_ID = '__PROJECT__';
var HUB_URL = '__HUB__';
var CLUB = '__CLUB__';
var TZ = 'Asia/Kuala_Lumpur';
var DB = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/';

function doGet() { return out_({ ok: true, service: 'MPAC Hub email notices' }); }
function doPost(e) {
  try { return out_(handle_(JSON.parse(e.postData.contents))); }
  catch (err) { return out_({ ok: false, error: String((err && err.message) || err).slice(0, 300) }); }
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function handle_(req) {
  var token = String(req.idToken || '');
  var me = who_(token);
  if (req.kind === 'test') {
    if (!get_('admins/' + me.uid, token)) throw new Error('Only an Advisor can send a test email.');
    send_([me.email], 'Email notices work', ['Email notices from MPAC Hub are set up.',
      'When a document or an activity idea is approved, reviewed or returned, the committee members concerned get an email like this one from this account.']);
    return { ok: true, sent: 1 };
  }
  var id = String(req.id || '');
  if (['doc', 'act'].indexOf(req.kind) < 0 || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) throw new Error('Unknown item.');
  var item = get_((req.kind === 'doc' ? 'documents/' : 'activities/') + id, token);
  if (!item) throw new Error('That item no longer exists.');
  var ev = req.kind === 'doc' ? docEvent_(item) : actEvent_(item);
  if (!ev) throw new Error('There is no decision on it to email about.');
  if (ev.by !== me.uid) throw new Error('Only the person who made the decision can send its notice.');
  var age = Date.now() - Number(ev.at || 0);
  if (!(age < 30 * 60 * 1000 && age > -10 * 60 * 1000)) throw new Error('That decision was made too long ago to email about.');
  var key = ['n', req.kind, id, ev.key, ev.at].join(':');
  var cache = CacheService.getScriptCache();
  if (cache.get(key)) return { ok: true, sent: 0, already: true };
  var members = members_(token), to = [];
  (Array.isArray(req.to) ? req.to : []).slice(0, 40).forEach(function (u) {
    var m = members[String(u)];
    if (String(u) !== me.uid && m && /^[^@\s]+@[^@\s]+$/.test(m.email) && to.indexOf(m.email) < 0) to.push(m.email);
  });
  if (!to.length) return { ok: true, sent: 0 };
  send_(to, ev.subject, ev.lines);
  cache.put(key, '1', 21600);
  return { ok: true, sent: to.length };
}

// The signed-in person, from their Hub sign-in token. Firestore checks the token itself on every read below, so
// nothing is sent unless it is genuine.
function who_(token) {
  var p = token.split('.');
  if (p.length !== 3) throw new Error('Sign in to the Hub again.');
  var s = p[1].replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  var c = JSON.parse(Utilities.newBlob(Utilities.base64Decode(s)).getDataAsString());
  if (c.aud !== PROJECT_ID || c.iss !== 'https://securetoken.google.com/' + PROJECT_ID || !c.sub || Number(c.exp) * 1000 < Date.now()) throw new Error('Sign in to the Hub again.');
  return { uid: String(c.sub), email: String(c.email || '').toLowerCase() };
}
function fetch_(path, token) {
  return UrlFetchApp.fetch(DB + path, { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true });
}
function get_(path, token) {
  var r = fetch_(path, token), code = r.getResponseCode();
  if (code === 404) return null;
  if (code === 401 || code === 403) throw new Error('The Hub sign-in was refused. Sign in again.');
  if (code !== 200) throw new Error('Firestore answered ' + code + '.');
  return fields_(JSON.parse(r.getContentText()).fields || {});
}
function members_(token) {
  var out = {}, page = '';
  for (var i = 0; i < 10; i++) {
    var r = fetch_('members?pageSize=300' + (page ? '&pageToken=' + encodeURIComponent(page) : ''), token);
    if (r.getResponseCode() !== 200) throw new Error('Could not read the committee list (' + r.getResponseCode() + ').');
    var j = JSON.parse(r.getContentText());
    (j.documents || []).forEach(function (d) {
      var f = fields_(d.fields || {});
      out[String(d.name).split('/').pop()] = { email: String(f.email || '').toLowerCase().trim(), name: String(f.name || '') };
    });
    page = j.nextPageToken || '';
    if (!page) break;
  }
  return out;
}
function val_(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return fields_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(val_);
  return null;
}
function fields_(f) { var o = {}; Object.keys(f).forEach(function (k) { o[k] = val_(f[k]); }); return o; }
function when_(ms) { return Utilities.formatDate(new Date(Number(ms)), TZ, 'd MMM yyyy, h:mm a'); }

// A document's latest decision: checked (President or VP), approved (Advisor), or returned for changes.
function docEvent_(d) {
  var t = String(d.title || 'A document'), type = String(d.type || '');
  if (d.status === 'approved') {
    var w = type === 'proposal' ? 'confirmed' : type === 'report' ? 'reviewed' : 'approved';
    return { key: 'approved', by: d.approvedBy, at: d.approvedAt, subject: w.charAt(0).toUpperCase() + w.slice(1) + ': ' + t,
      lines: [t + ' was ' + w + ' by ' + (d.approvedByName || 'the Advisor') + ' (Advisor) on ' + when_(d.approvedAt) + '.',
        d.approveNote ? 'Note: ' + d.approveNote : '', 'It is finished: the PDF with the names and dates is in the Hub.'] };
  }
  if (d.status === 'checked') {
    var c = type === 'proposal' ? 'approved' : type === 'report' ? 'verified' : 'checked';
    return { key: 'checked', by: d.checkedBy, at: d.checkedAt, subject: c.charAt(0).toUpperCase() + c.slice(1) + ': ' + t,
      lines: [t + ' was ' + c + ' by ' + (d.checkedByName || 'the President') + ' (' + (d.checkedByRole || 'President') + ') on ' + when_(d.checkedAt) + '.',
        'It now goes to the Advisor.'] };
  }
  if (d.status === 'returned') {
    return { key: 'returned', by: d.returnedBy, at: d.returnedAt, subject: 'Returned for changes: ' + t,
      lines: [t + ' was returned for changes by ' + (d.returnedByName || 'a reviewer') + ' (' + (d.returnedByRole || 'reviewer') + ') on ' + when_(d.returnedAt) + '.',
        d.returnNote ? 'What to change: ' + d.returnNote : '', 'Make the changes in the Hub and submit it again.'] };
  }
  return null;
}
// An activity's latest decision: the President's or VP's review of the idea, the Advisor's decision, or the
// Advisor's decision on the event director.
function actEvent_(a) {
  var t = String(a.title || 'An activity'), all = [];
  if (a.review && a.review.at) all.push({ k: 'review', r: a.review });
  if (a.decision && a.decision.at) all.push({ k: 'decision', r: a.decision });
  if (a.directorApproval && a.directorApproval.at) all.push({ k: 'director', r: a.directorApproval });
  if (!all.length) return null;
  all.sort(function (x, y) { return Number(y.r.at) - Number(x.r.at); });
  var e = all[0], r = e.r, no = r.decision === 'reject', name = r.byName || 'Someone', when = when_(r.at), note = r.note ? 'Note: ' + r.note : '';
  var base = { key: e.k + '-' + r.decision, by: r.by, at: r.at };
  if (e.k === 'review') {
    base.subject = (no ? 'Idea not taken forward: ' : 'Idea recommended: ') + t;
    base.lines = [no ? 'The idea "' + t + '" was not taken forward by ' + name + ' (' + (r.byRole || 'President or VP') + ') on ' + when + '.'
      : 'The idea "' + t + '" was recommended to the Advisor by ' + name + ' (' + (r.byRole || 'President or VP') + ') on ' + when + '.',
      note, no ? 'The proposer can change it and resubmit it in the Hub.' : 'The Advisor decides next.'];
  } else if (e.k === 'decision') {
    base.subject = (no ? 'Not approved: ' : 'Approved: ') + t;
    base.lines = [(no ? 'The idea "' + t + '" was not approved' : 'The idea "' + t + '" was approved') + ' by ' + name + ' (Advisor) on ' + when + '.',
      note, no ? '' : 'Next, the President or VP assigns the event director.'];
  } else {
    var dn = (a.director && a.director.name) || 'The event director';
    base.subject = (no ? 'Choose another director: ' : 'Planning starts: ') + t;
    base.lines = [no ? 'The Advisor (' + name + ') did not approve ' + dn + ' as event director of "' + t + '" on ' + when + '. The President or VP chooses someone else.'
      : dn + ' was approved as event director of "' + t + '" by ' + name + ' (Advisor) on ' + when + '. Planning starts: Gantt chart, itinerary, proposal, budget and publicity.', note];
  }
  return base;
}
function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function send_(to, subject, lines) {
  lines = lines.filter(function (l) { return !!l; });
  var tail = 'An automatic notice from MPAC Hub, ' + CLUB + '.';
  MailApp.sendEmail({
    to: to.join(','), subject: 'MPAC Hub: ' + subject, name: 'MPAC Hub',
    body: lines.concat(['', 'Open MPAC Hub: ' + HUB_URL, '', tail]).join('\n'),
    htmlBody: '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222222">'
      + lines.map(function (l) { return '<p style="margin:0 0 10px">' + esc_(l) + '</p>'; }).join('')
      + '<p style="margin:18px 0"><a href="' + esc_(HUB_URL) + '" style="background:#5B3FD9;color:#ffffff;padding:9px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Open MPAC Hub</a></p>'
      + '<p style="margin:0;font-size:12px;color:#777777">' + esc_(tail) + '</p></div>'
  });
}
`;
