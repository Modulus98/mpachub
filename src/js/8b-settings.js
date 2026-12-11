/* =====================================================================
   CLUB SETTINGS — official template links, the constitution (per term),
   and the article numbers shown next to each permission.
   Stored in settings/links. Defaults come from DEFAULT_LINKS in the config block.
   ===================================================================== */
const TEMPLATE_LINKS = [
  { key: 'notice',    label: 'Notice of meeting',                 note: 'Committee meetings, AGM and EGM' },
  { key: 'noticeAgm', label: 'Notice of meeting (first meeting after AGM)', note: 'Used when the meeting type is “First meeting after AGM”' },
  { key: 'minutes',   label: 'Meeting minutes',                   note: 'All meeting types' },
  { key: 'proposal',  label: 'Student activity proposal',         note: 'Rev 01' },
  { key: 'report',    label: 'Student activity report',           note: 'Rev 01' },
];
const isHttps = (u) => /^https:\/\/[^\s"'<>]+$/i.test(str(u).trim());
function clubLinks() {
  const s = S.data.settings || {};
  const out = { ...DEFAULT_LINKS };
  Object.keys(DEFAULT_LINKS).forEach(k => { if (typeof s[k] === 'string' && s[k].trim()) out[k] = s[k].trim(); });
  if (typeof s.constitutionLabel === 'string') out.constitutionLabel = s.constitutionLabel;
  return out;
}
const constitutionName = () => { const l = clubLinks().constitutionLabel; return l ? `Constitution (${l})` : 'Club constitution'; };
function extLink(url, label, o = {}) {
  if (!isHttps(url)) return o.fallback || '';
  return `<a class="${o.cls || 'ext-link'}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${o.icon === false ? '' : ic(o.icon || 'link', o.size || 14)} ${label}</a>`;
}
// Google Docs can be copied straight into the viewer's Drive.
function copyUrl(url) {
  const m = /^https:\/\/docs\.google\.com\/document\/d\/([A-Za-z0-9_-]+)/.exec(str(url));
  return m && !/rtpof=true/.test(url) ? `https://docs.google.com/document/d/${m[1]}/copy` : '';
}
function templateKeyFor(d) {
  if (!d) return null;
  if (d.type === 'notice') return (d.body || {}).meetingType === 'first-after-agm' ? 'noticeAgm' : 'notice';
  return d.type;
}
// Article reference shown next to a permission: the Advisor's override, or the default.
function permRef(p) {
  const refs = (S.data.settings && S.data.settings.refs) || {};
  return typeof refs[p.key] === 'string' ? refs[p.key] : p.ref;
}
const refLabel = (r) => r ? `${/^\d/.test(r) ? 'Art. ' : ''}${r}` : '';

function referencesCard(o = {}) {
  const L = clubLinks();
  return `<div class="card"><div class="card-head"><div><h3>${o.title || 'Official templates & constitution'}</h3><div class="sub">${o.sub || 'Student Affairs originals. The Hub fills in its own copies; open these to check the latest version.'}</div></div>${isAdmin() ? `<button class="btn btn-subtle btn-sm" data-act="nav" data-view="settings">Change links</button>` : ''}</div>
    <div class="card-body"><div class="link-chips">
      ${extLink(L.constitutionUrl, esc(constitutionName()), { cls: 'link-chip strong', icon: 'shield' })}
      ${TEMPLATE_LINKS.map(t => extLink(L[t.key], esc(t.label), { cls: 'link-chip', icon: 'file' })).join('')}
    </div></div></div>`;
}

/* ---------------- settings page (Advisor) ---------------- */
function renderSettings() {
  const s = S.data.settings || {};
  const L = clubLinks();
  const hist = arr(s.history).slice().reverse();
  return pageHead('Club settings', OFFLINE_MODE ? 'Links to the official Student Affairs templates and the club constitution. Saved on this device.' : 'Templates, the constitution, Google keys, checklists, backups and more. Only the Advisors see this page; the committee sees the links.') + `<div class="jump-links" data-jumps></div>
  <div class="stack">
    <div class="card"><div class="card-head"><div><h3>Constitution</h3><div class="sub">Update this when a new constitution is adopted, e.g. each term or after the AGM</div></div>${extLink(L.constitutionUrl, 'Open', { cls: 'btn btn-ghost btn-sm' })}</div>
      <div class="card-body"><form data-form="settings-constitution" novalidate><div class="form-grid">
        <div class="field"><label for="c-label">Term or version</label><input class="input" id="c-label" name="label" maxlength="60" value="${esc(L.constitutionLabel)}" placeholder="e.g. 2026/27 or Sem 1 2026"></div>
        <div class="field full"><label for="c-url">Link<span class="req">*</span></label><input class="input" id="c-url" name="url" type="url" maxlength="500" value="${esc(L.constitutionUrl)}" placeholder="https://docs.google.com/…"><span class="help">Make sure the file is shared so committee members can open it.</span></div>
        <div class="form-error full" data-err hidden></div>
        <div class="full row"><button class="btn btn-primary" type="submit">Save constitution</button></div>
      </div></form>
      ${hist.length ? `<div class="label" style="margin-top:18px">Previous versions</div><div class="list hist-list">${hist.map(h => `<div class="li" style="padding:9px 0"><div class="li-main"><div class="li-title" style="font-size:13px">${esc(h.label || 'Untitled version')}</div><div class="li-sub">Replaced ${esc(fmtStamp(h.until))}${h.byName ? ' by ' + esc(h.byName) : ''}</div></div><div class="li-side">${extLink(h.url, 'Open', { cls: 'btn btn-ghost btn-sm' })}</div></div>`).join('')}</div>` : ''}
      </div></div>

    <div class="card"><div class="card-head"><div><h3>Student Affairs templates</h3><div class="sub">The originals each Hub document is based on</div></div></div>
      <div class="card-body"><form data-form="settings-templates" novalidate><div class="stack" style="gap:14px">
        ${TEMPLATE_LINKS.map(t => `<div class="field"><label for="t-${t.key}">${esc(t.label)} <span class="muted" style="font-weight:500">· ${esc(t.note)}</span></label>
          <div class="row"><input class="input" id="t-${t.key}" name="${t.key}" type="url" maxlength="500" value="${esc(L[t.key])}">${extLink(L[t.key], '', { cls: 'btn btn-ghost btn-icon', icon: 'link', size: 16 })}</div>
          ${L[t.key] !== DEFAULT_LINKS[t.key] ? `<button type="button" class="link-btn small" style="align-self:flex-start" data-act="settings-default" data-key="${t.key}">Use the original link</button>` : ''}</div>`).join('')}
        <div class="form-error" data-err hidden></div>
        <div class="row"><button class="btn btn-primary" type="submit">Save templates</button></div>
      </div></form></div></div>

    ${googleDriveCard()}
    ${hookHtml(HOOKS.settingsCards)}

    <div class="card"><div class="card-head"><div><h3>Article references</h3><div class="sub">The constitution article shown next to each permission in “What you can do”. Check these when the constitution changes.</div></div></div>
      <div class="card-body"><form data-form="settings-refs" novalidate>
        <div class="refs-grid">${PERMS.map(p => `<label for="r-${p.key}">${esc(p.label)}</label><input class="input" id="r-${p.key}" name="${p.key}" maxlength="60" value="${esc(permRef(p))}" placeholder="${esc(p.ref || 'none')}">`).join('')}</div>
        <p class="small muted" style="margin:10px 0 14px">Write the numbers only (e.g. <span class="mono">6.3.1–6.3.7</span>) and “Art.” is added for you. Leave a box empty to hide the reference.</p>
        <div class="form-error" data-err hidden></div>
        <div class="row"><button class="btn btn-primary" type="submit">Save references</button><button type="button" class="btn btn-ghost" data-act="settings-refs-reset">Restore defaults</button></div>
      </form></div></div>
  </div>`;
}

// Google Drive keys for photo and video uploads (settings/google). Advisor-only page.
function googleDriveCard() {
  if (OFFLINE_MODE) return '';
  const g = S.data.google || {};
  const k = driveKeys();
  const status = !k ? `<div class="notice">${ic('info', 17)}<div><b>Not set up.</b> Until it is, the Multimedia Exco pastes each event’s Drive folder link instead.</div></div>`
    : k.from === 'settings' ? `<div class="notice info">${ic('check', 17)}<div><b>Set up.</b> Uploaders press <b>Connect Google Drive</b> on an event’s <b>After the event</b> tab.${g.updatedByName ? ` Saved by ${esc(g.updatedByName)}, ${esc(fmtStamp(g.updatedAt))}.` : ''}</div></div>`
    : `<div class="notice info">${ic('check', 17)}<div><b>Set up in index.html.</b> Saving keys here replaces those values, with no redeploy needed.</div></div>`;
  const v = (key) => esc(str(g[key]));
  return `<div class="card"><div class="card-head"><div><h3>Google Drive for photos &amp; videos</h3><div class="sub">Three values from Google Cloud (setup guide, Part 2, steps C–F). They aren’t passwords: Google limits them to the Picker and the Hub’s address.</div></div></div>
    <div class="card-body">${status}
      <form data-form="settings-google" novalidate style="margin-top:14px"><div class="form-grid">
        <div class="field full"><label for="g-client">OAuth client ID</label><input class="input mono" id="g-client" name="clientId" maxlength="120" autocomplete="off" spellcheck="false" value="${v('clientId')}" placeholder="1234567890-abc123….apps.googleusercontent.com"><span class="help">Google Auth Platform → Clients. Ends in .apps.googleusercontent.com</span></div>
        <div class="field"><label for="g-key">API key</label><input class="input mono" id="g-key" name="apiKey" maxlength="60" autocomplete="off" spellcheck="false" value="${v('apiKey')}" placeholder="AIza…"><span class="help">APIs &amp; Services → Credentials. Starts with AIza</span></div>
        <div class="field"><label for="g-app">Project number</label><input class="input mono" id="g-app" name="appId" maxlength="20" inputmode="numeric" autocomplete="off" value="${v('appId')}" placeholder="e.g. 123456789012"><span class="help">Firebase → Project settings → General. Same number as <span class="mono">messagingSenderId</span> in the config</span></div>
        <div class="form-error full" data-err hidden></div>
        <div class="full row row-wrap"><button class="btn btn-primary" type="submit">Save Drive keys</button>${g.clientId || g.apiKey || g.appId ? '<button type="button" class="btn btn-ghost" data-act="settings-google-clear">Remove keys</button>' : ''}</div>
      </div></form></div></div>`;
}
const googleStamp = () => ({ updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });

async function saveSettings(changes) {
  const cur = S.data.settings || {};
  const next = { ...cur, ...changes, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name };
  delete next.id; delete next.committeeSheetUrl;
  await Backend.setDoc('settings', 'links', next);
}

Object.assign(FORMS, {
  async 'settings-constitution'(form, fd, btn) {
    const url = val(fd, 'url'), label = val(fd, 'label');
    if (!isHttps(url)) return formErr(form, 'Paste the full link, starting with https://');
    const L = clubLinks();
    const changes = { constitutionUrl: url, constitutionLabel: label };
    if (url !== L.constitutionUrl) {
      const hist = arr((S.data.settings || {}).history).slice(-19);
      hist.push({ label: L.constitutionLabel, url: L.constitutionUrl, until: now(), byName: S.me.name });
      changes.history = hist;
    }
    await withBusy(btn, async () => {
      try { await saveSettings(changes); toast(url !== L.constitutionUrl ? 'New constitution saved. The previous link is kept under Previous versions.' : 'Constitution details saved'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'settings-templates'(form, fd, btn) {
    const changes = {};
    for (const t of TEMPLATE_LINKS) {
      const u = val(fd, t.key);
      if (!isHttps(u)) return formErr(form, `${t.label}: paste the full link, starting with https://`);
      changes[t.key] = u;
    }
    await withBusy(btn, async () => { try { await saveSettings(changes); toast('Template links saved'); } catch (e) { formErr(form, friendlyError(e)); } });
  },
  async 'settings-google'(form, fd, btn) {
    const x = { clientId: val(fd, 'clientId').replace(/\s+/g, ''), apiKey: val(fd, 'apiKey').replace(/\s+/g, ''), appId: val(fd, 'appId').replace(/\s+/g, '') };
    if (!DRIVE_KEY_RE.clientId.test(x.clientId)) return formErr(form, 'The OAuth client ID looks wrong. Copy it again from Google Auth Platform → Clients; it ends in .apps.googleusercontent.com');
    if (!DRIVE_KEY_RE.apiKey.test(x.apiKey)) return formErr(form, 'The API key looks wrong. Copy it again from APIs & Services → Credentials; it starts with AIza and has 39 characters');
    if (!DRIVE_KEY_RE.appId.test(x.appId)) return formErr(form, 'The project number is digits only, from Firebase → Project settings → General');
    await withBusy(btn, async () => {
      try { await Backend.setDoc('settings', 'google', { ...x, ...googleStamp() }); toast('Drive keys saved. Uploaders can connect Google Drive now.'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'settings-refs'(form, fd, btn) {
    const refs = {};
    PERMS.forEach(p => { const v = val(fd, p.key).replace(/^art\.?\s*/i, ''); if (v !== p.ref) refs[p.key] = v; });
    await withBusy(btn, async () => { try { await saveSettings({ refs }); toast('Article references saved'); } catch (e) { formErr(form, friendlyError(e)); } });
  },
});
Object.assign(ACTS, {
  'settings-default': (dd) => { const el = $('#t-' + dd.key); if (el) { el.value = DEFAULT_LINKS[dd.key]; el.focus(); } toast('Original link restored. Press Save templates to keep it.'); },
  async 'settings-google-clear'() {
    if (!(await confirmDialog({ title: 'Remove the Drive keys?', body: 'Uploads stop until keys are added again (unless index.html has its own). Files already in Drive stay there.', confirm: 'Remove', danger: true }))) return;
    try { await Backend.setDoc('settings', 'google', { clientId: '', apiKey: '', appId: '', ...googleStamp() }); toast('Drive keys removed'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'settings-refs-reset'() {
    if (!(await confirmDialog({ title: 'Restore the default references?', body: 'Every permission goes back to the article numbers from the constitution the Hub was built with.', confirm: 'Restore' }))) return;
    try { await saveSettings({ refs: {} }); toast('Default references restored'); } catch (e) { toast(friendlyError(e), true); }
  },
});

// Quick links to each card on this long page (cards come from several modules).
HOOKS.afterRender.push(() => {
  if (S.view !== 'settings') return;
  const box = document.querySelector('#page [data-jumps]'); if (!box || box.childElementCount) return;
  const hs = [...document.querySelectorAll('#page .card > .card-head h3')];
  box.innerHTML = hs.map((h, i) => `<button type="button" class="chip plain jump" data-act="settings-jump" data-i="${i}">${esc(h.textContent.trim())}</button>`).join('');
});
Object.assign(ACTS, { 'settings-jump'(d) { const h = document.querySelectorAll('#page .card > .card-head h3')[Number(d.i)]; if (h) h.closest('.card').scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
