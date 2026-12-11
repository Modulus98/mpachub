/* =====================================================================
   VENUES & MAPS (module "ven")
   The Advisor keeps a list of venues (campus rooms and outside places) with
   map pins, and the campus location. Planners pick a venue in the idea, event-details
   and meeting forms; event and meeting pages then show the map (free OpenStreetMap
   maps, n2-clubmap.js) with Route, Google Maps and Waze.
   Data: settings/venues = { venues: [{ id, name, kind, place, address, lat?, lng?, tips, capacity?, book?, cm?, cx?, cy? }],
                             campus?: { lat, lng, label }, updatedAt, updatedBy, updatedByName }   (staff read, Advisors write)
         campus: where the college is; campus rooms without a pin of their own get their route there.
         cm, cx, cy: the venue's place on a campus map picture (n3-campusmap.js), 0–1 across and down.
         book: the venue's page in the college's booking system (https://, since 13 Nov 2026 · 2): a Booking page
           button on its cards, the Venues page and the venue picker.
         settings/maps   = { key, … } the Google Maps key of earlier versions: no longer used (Club settings can remove it).
   Rules: src/rules/68-venues.rules.
   ===================================================================== */
const VEN_MAX = 150;
const VEN_KEY_RE = /^AIza[0-9A-Za-z_-]{35}$/;
const VEN_KINDS = { campus: 'On campus', outside: 'Outside place' };
Object.assign(ICONS, {
  'ven-map': '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>',
  'ven-dir': '<path d="M12 2.5l9.5 9.5-9.5 9.5L2.5 12 12 2.5z"/><path d="M9 14.5v-2.5a1.5 1.5 0 0 1 1.5-1.5H15"/><path d="M13 8.5l2 2-2 2"/>',
  'ven-eyeoff': '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1"/><path d="M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
});

/* ---------------- data ---------------- */
HOOKS.data.venues = null;
HOOKS.data.maps = null;
HOOKS.watch.push(({ wd, me }) => {
  if (me.type === 'crew') return;          // crew never read settings; their pages have no venue cards
  wd('venues', 'settings', 'venues', { quiet: true });
  wd('maps', 'settings', 'maps', { quiet: true });
});

const venList = () => arr((S.data.venues || {}).venues).filter(v => v && typeof v === 'object' && str(v.name).trim());
const venNorm = (s) => str(s).trim().replace(/\s+/g, ' ').toLowerCase();
const venSort = (a, b) => (a.kind === 'outside') - (b.kind === 'outside') || str(a.name).localeCompare(str(b.name));
function venFind(text) { const k = venNorm(text); return k ? venList().find(v => venNorm(v.name) === k) || null : null; }
const venHasPin = (v) => typeof v.lat === 'number' && typeof v.lng === 'number' && Number.isFinite(v.lat) && Number.isFinite(v.lng);
const venCampusPin = (v) => (typeof cmapPinOf === 'function' ? cmapPinOf(v) : null);
// The campus location (settings/venues.campus), or null.
function venCampusSite() {
  const c = (S.data.venues || {}).campus;
  return c && typeof c === 'object' && venHasPin(c) ? { lat: c.lat, lng: c.lng, label: str(c.label).trim() || 'Campus' } : null;
}
// Where a venue's route and map pin are: its own pin, else (a campus room) the campus location, else null (address only).
function venTarget(v) {
  if (!v) return null;
  if (venHasPin(v)) return { lat: v.lat, lng: v.lng, label: str(v.name), site: false };
  const c = v.kind !== 'outside' ? venCampusSite() : null;
  return c ? { ...c, site: true } : null;
}
// Something a map app can find: a pin, the campus, or an address (or neither, for a room only on the campus picture).
const venGoogleOk = (v) => !!venTarget(v) || !!str(v.address).trim() || !venCampusPin(v);
const venQuery = (v) => { const t = venTarget(v); return t ? `${t.lat},${t.lng}` : (str(v.address).trim() || str(v.name).trim()); };
const venSearchUrl = (q) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const venDirUrl = (q) => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q);
// The Google Maps key of earlier versions (settings/maps): kept only so Club settings can remove it.
function venMapsKey() { const k = str((S.data.maps || {}).key).trim(); return VEN_KEY_RE.test(k) ? k : ''; }
// Real maps only on the live Hub. Demo mode draws a sketch so nothing is fetched from any map service.
function venLive() { return Backend.mode !== 'demo'; }
// How many activities and meetings use this venue (by name).
function venUses(name) {
  const k = venNorm(name);
  return S.data.activities.filter(a => venNorm(a.venue || a.proposedVenue) === k).length + S.data.meetings.filter(m => venNorm(m.venue) === k).length;
}
// settings/venues as written: the list, and the campus location kept as it is unless given.
function venDocData(list, campus) {
  const c = campus === undefined ? (S.data.venues || {}).campus : campus;
  const d = { venues: list, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name };
  if (c && venHasPin(c)) d.campus = { lat: c.lat, lng: c.lng, label: str(c.label).trim().slice(0, 120) || 'Campus' };
  return d;
}
async function venSave(list, campus) {
  await Backend.setDoc('settings', 'venues', venDocData(list, campus));
}

/* ---------------- reading a Google Maps link or coordinates ----------------
   → { kind: 'empty' } | { kind: 'pin', lat, lng } | { kind: 'name', text } | { kind: 'error', code } */
function venParsePin(raw) {
  const s = str(raw).trim();
  if (!s) return { kind: 'empty' };
  const pin = (la, ln) => {
    const lat = Number(la), lng = Number(ln);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return { kind: 'error', code: 'range' };
    return { kind: 'pin', lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 };
  };
  // Typed coordinates: "5.2765, 100.4321" or "5.2765 100.4321"
  let m = /^\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*(?:,|\s)\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/.exec(s);
  if (m) return pin(m[1], m[2]);
  // Degrees, minutes, seconds as Google Maps shows them: 5°16'35.4"N 100°25'55.6"E
  m = /^(\d{1,2})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)(?:"|″|'')\s*([NS])[\s,]+(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)(?:"|″|'')\s*([EW])$/i.exec(s);
  if (m) {
    const dd = (d, mi, se, h) => (Number(d) + Number(mi) / 60 + Number(se) / 3600) * (/[SW]/i.test(h) ? -1 : 1);
    return pin(dd(m[1], m[2], m[3], m[4]), dd(m[5], m[6], m[7], m[8]));
  }
  if (/^(https?:\/\/)?(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)(\/|$)/i.test(s)) return { kind: 'error', code: 'short' };
  if (!/^https?:\/\//i.test(s) && !/^(www\.|maps\.)?google\.[a-z.]+\//i.test(s)) return { kind: 'error', code: 'text' };
  let host = '';
  try { host = new URL(/^https?:/i.test(s) ? s : 'https://' + s).hostname.toLowerCase(); } catch (_) { return { kind: 'error', code: 'text' }; }
  let d = s;
  try { d = decodeURIComponent(s.replace(/\+/g, ' ')); } catch (_) { /* keep it encoded */ }
  m = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(d)                                            // the place's own pin
    || /[?&](?:q|query|ll|destination|center|sll)=(?:loc:)?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i.exec(d)
    || /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/.exec(d)                                             // map centre
    || /\/maps\/(?:place|search)\/\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/.exec(d);
  if (m) return pin(m[1], m[2]);
  const google = /(^|\.)google\.[a-z.]+$/.test(host);
  if (!google) return { kind: 'error', code: 'notmaps' };
  const nm = /\/maps\/place\/([^/@?#]+)/.exec(d) || /[?&](?:q|query)=([^&#]+)/.exec(d);
  const text = nm ? nm[1].replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  return text ? { kind: 'name', text } : { kind: 'error', code: 'nocoords' };
}
const VEN_PIN_ERR = {
  short: 'Short links (maps.app.goo.gl) can’t be read here. On a computer: open the link and copy the full address from the browser’s address bar. On a phone: in Google Maps, press and hold the spot until a pin drops, then copy the numbers shown (like 5.2766, 100.4380) and paste them here.',
  nocoords: 'There are no coordinates in this link. In Google Maps, right-click the spot and click the numbers at the top of the menu to copy them, then paste them here.',
  notmaps: 'That link has no coordinates in it. Paste a Google Maps link, or type the coordinates.',
  text: 'That isn’t a link or coordinates. Put a street address in Address instead, or type coordinates such as 5.2765, 100.4321.',
  range: 'Those aren’t valid coordinates. Latitude goes from -90 to 90 and longitude from -180 to 180.',
};
function venPinHintHtml(r) {
  if (r.kind === 'pin') return `${ic('check', 13)} Pin found: <span class="mono">${esc(r.lat)}, ${esc(r.lng)}</span> · <a class="ext-link" href="${esc(venSearchUrl(r.lat + ',' + r.lng))}" target="_blank" rel="noopener noreferrer">Check on Google Maps</a>`;
  if (r.kind === 'name') return `No pin in this link, only the place name “${esc(r.text)}”. It is used as the address unless you type one. For an exact pin, right-click the spot in Google Maps and copy the coordinates.`;
  if (r.kind === 'error') return esc(VEN_PIN_ERR[r.code] || VEN_PIN_ERR.text);
  return 'Tap the map below, drag the pin, or search for the place. You can also paste a Google Maps link or type coordinates such as 5.2765, 100.4321. Leave it empty to use the address (a campus room without a pin uses the campus location).';
}
function venPinHint(input) {
  const h = document.getElementById('vn-pin-hint');
  if (!h) return;
  const r = venParsePin(input.value);
  h.innerHTML = venPinHintHtml(r);
  h.classList.toggle('ven-bad', r.kind === 'error');
}

/* ---------------- venue picker (idea, event details, meeting forms) ---------------- */
// The venue's booking page (the college's booking system): an https:// link, or '' when not set or not usable.
const VEN_BOOK_MAX = 500;
const venBookOk = (u) => /^https:\/\/[^\s"'<>]+$/i.test(str(u)) && str(u).length <= VEN_BOOK_MAX;
const venBook = (v) => (v && venBookOk(v.book) ? str(v.book) : '');
const venBookBtn = (v, cls = 'btn-ghost') => venBook(v) ? `<a class="btn ${cls} btn-sm" href="${esc(venBook(v))}" target="_blank" rel="noopener noreferrer" data-ven-book="${esc(v.id)}" aria-label="${esc('Booking page for ' + v.name)}">${ic('calendar', 14)} Booking page</a>` : '';
const venLinkIn = (t) => (/https:\/\/[^\s"'<>]+/i.exec(str(t)) || [])[0] || '';
const venLooksOnline = (t) => /^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /\b(google meet|meet|zoom|teams|webex|skype|discord|online)\b/i.test(t);
function venDescribe(v) {
  return [VEN_KINDS[v.kind] || VEN_KINDS.campus, v.place, v.capacity ? `up to ${v.capacity} people` : ''].filter(Boolean).join(' · ');
}
function venPickTip(text) {
  const t = str(text).trim();
  if (!t) return '';
  const v = venFind(t);
  if (v) return `${ic('pin', 13)}<span><b>Saved venue</b> · ${esc(venDescribe(v))}${v.tips ? `. <b>Tip:</b> ${esc(v.tips)}` : ''}${venBook(v) ? `. <a href="${esc(venBook(v))}" target="_blank" rel="noopener noreferrer" data-ven-book="${esc(v.id)}">Book it on the booking page</a>` : ''}</span>`;
  if (venLooksOnline(t) || !venList().length) return '';
  return `${ic('info', 13)}<span>Not on the venue list, so the page shows a Google Maps search link instead of a map.</span>`;
}
HOOKS.venueInput = (o) => {
  const list = venList().slice().sort(venSort);
  const lid = o.id + '-venues';
  const tip = venPickTip(o.value);
  return `<input class="input" id="${esc(o.id)}" name="${esc(o.name)}" maxlength="${Number(o.maxlength) || 120}" value="${esc(o.value || '')}" placeholder="${esc(o.placeholder || (list.length ? 'Pick a saved venue or type one' : ''))}"${list.length ? ` list="${esc(lid)}"` : ''} autocomplete="off" data-ven-input>`
    + (list.length ? `<datalist id="${esc(lid)}">${list.map(v => `<option value="${esc(v.name)}">${esc(venDescribe(v))}</option>`).join('')}</datalist>` : '')
    + `<span class="help ven-pick-tip" data-ven-tip="${esc(o.id)}"${tip ? '' : ' hidden'}>${tip}</span>`;
};
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el || !el.matches) return;
  if (el.matches('[data-ven-input]')) {
    const h = document.querySelector(`[data-ven-tip="${CSS.escape(el.id)}"]`);
    if (h) { const t = venPickTip(el.value); h.innerHTML = t; h.hidden = !t; }
  } else if (el.id === 'vn-pin') venPinHint(el);
});

/* ---------------- map cards on events and meetings ---------------- */
const venExtBtn = (href, label, icon, cls = 'btn-ghost') => `<a class="btn ${cls} btn-sm" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${ic(icon, 14)} ${label}</a>`;
function venMapBox(v) {
  const box = typeof vmapCardBox === 'function' ? vmapCardBox(v) : null;   // the campus picture, or the map (n2-clubmap.js)
  if (box) return box;
  if (!venLive() && str(v.address).trim()) {
    return `<div class="ven-map ven-ph" role="img" aria-label="${esc('Map placeholder for ' + v.name)}"><div>${ic('pin', 22)}<b>Map preview</b><span class="small">Demo mode: no map is loaded here.<br>Address: ${esc(v.address)}</span></div></div>`;
  }
  return '';
}
function venPlaceCard(v, label) {
  const map = venMapBox(v);
  const cp = venCampusPin(v), t = venTarget(v);
  const keyHint = !t && !cp && isAdmin()
    ? `<p class="small muted">No map pin yet${v.address ? ': Route finds it from the address' : ''}. <button class="link-btn" data-act="ven-edit" data-id="${esc(v.id)}">Edit the venue</button> to place it${v.kind !== 'outside' && !venCampusSite() ? ', or set the campus location on the Venues page' : ''}.</p>` : '';
  const meta = [
    v.place ? `<dt>${ic('pin', 15)} Where</dt><dd>${esc(v.place)}</dd>` : '',
    v.address ? `<dt>${ic('ven-map', 15)} Address</dt><dd>${esc(v.address)}</dd>` : '',
    v.capacity ? `<dt>${ic('users', 15)} Capacity</dt><dd>Up to ${esc(v.capacity)} people</dd>` : '',
  ].join('');
  const where = cp ? ` · on ${esc(cmapMapLabel(cp.m))}` : t && t.site ? ' · route to the campus' : venHasPin(v) ? '' : v.address ? ' · found by address' : '';
  const go = typeof vmapGoBtns === 'function' ? vmapGoBtns(v) : '';
  const walk = typeof cwalkBtn === 'function' ? cwalkBtn(v) : '';
  const btns = go + walk + (cp ? `<button class="btn ${go || walk ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="cmap-full" data-id="${esc(cp.m.id)}" data-v="${esc(v.id)}">${ic('cmap-full', 14)} Campus map full size</button>` : '') + venBookBtn(v);
  return `<div class="card ven-card" data-ven-card="${esc(v.id)}"><div class="card-head"><div><h3>${esc(label)}: ${esc(v.name)}</h3><div class="sub">${esc(VEN_KINDS[v.kind] || VEN_KINDS.campus)}${where}</div></div></div>
    <div class="card-body ${map ? 'ven-body' : ''}">${map}<div class="ven-info">
      ${meta ? `<dl class="detail-meta">${meta}</dl>` : ''}
      ${v.tips ? `<div class="notice">${ic('info', 17)}<div><b>Tip:</b> ${esc(v.tips)}</div></div>` : ''}
      ${btns ? `<div class="ven-btns">${btns}</div>` : ''}
      ${keyHint}
    </div></div></div>`;
}
// Map card for whatever venue text an event or meeting has.
function venCard(text, label = 'Venue') {
  const t = str(text).trim();
  if (!t) return '';
  const v = venFind(t);
  if (v) return venPlaceCard(v, label);
  const head = (sub) => `<div class="card-head"><div><h3>${esc(label)}</h3><div class="sub">${sub}</div></div></div>`;
  const url = venLinkIn(t);
  if (url) {
    let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { host = ''; }
    return `<div class="card ven-card ven-online" data-ven-card="online">${head('Online')}<div class="card-body"><div class="ven-btns" style="align-items:center">${venExtBtn(url, 'Join link', 'video', 'btn-primary')}${host ? `<span class="small muted">${esc(host)}</span>` : ''}</div></div></div>`;
  }
  if (venLooksOnline(t)) {
    const note = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? 'This link doesn’t start with https://, so there’s no Join button. Ask whoever set it to paste the full https:// link.' : 'No join link yet. Put the Meet or Zoom link in the venue so people can join from here.';
    return `<div class="card ven-card ven-online" data-ven-card="online">${head('Online')}<div class="card-body"><p class="small" style="color:var(--ink-2)">${esc(note)}</p></div></div>`;
  }
  return `<div class="card ven-card" data-ven-card="free">${head('Not on the club’s venue list')}<div class="card-body ven-info">
    <p style="overflow-wrap:anywhere">${ic('pin', 15)} ${esc(t)}</p>
    <div class="ven-btns">${venExtBtn(venSearchUrl(t), 'Open in Google Maps', 'external')}${isAdmin() ? `<button class="btn btn-subtle btn-sm" data-act="ven-add" data-name="${esc(t.slice(0, 80))}">${ic('plus', 14)} Add to venue list</button>` : ''}</div></div></div>`;
}
HOOKS.actCards.push((a, tab) => {
  if (tab !== 'overview') return '';
  const c = venCard(a.venue || a.proposedVenue, a.venue ? 'Venue' : 'Venue idea');
  return c ? `<div class="ven-after">${c}</div>` : '';
});
HOOKS.meetingCards.push((m) => m.status === 'cancelled' || m.legacy ? '' : venCard(m.venue));   // no directions for past records

// After every render, put the maps back into their places (n2-clubmap.js keeps them, so they aren't reloaded).
// This wraps render() because the maps must also follow re-renders of pages with no hook of their own.
const venRenderBase = render;
render = function venRender(...args) {
  const out = venRenderBase.apply(this, args);
  try { if (typeof vmapMountAll === 'function') vmapMountAll(); } catch (e) { console.error('club map', e); }
  return out;
};

/* ---------------- Venues page ---------------- */
function venRow(v, admin) {
  const uses = venUses(v.name);
  const cp = venCampusPin(v);
  const sub = [v.place, v.address && v.address !== v.place ? v.address : '', v.capacity ? `up to ${v.capacity} people` : '',
    cp ? 'on ' + cmapMapLabel(cp.m) : venHasPin(v) ? '' : venTarget(v) ? 'route to the campus location' : v.address ? 'no pin, found by address' : 'no pin yet'].filter(Boolean).join(' · ');
  return `<div class="li ven-li" data-ven-id="${esc(v.id)}"><span class="role-ic">${ic(v.kind === 'outside' ? 'ven-map' : 'pin', 16)}</span>
    <div class="li-main"><div class="li-title">${esc(v.name)}</div>${sub ? `<div class="li-sub">${esc(sub)}</div>` : ''}${v.tips ? `<div class="ven-tips small">${ic('info', 13)}<span>${esc(v.tips)}</span></div>` : ''}</div>
    <div class="li-side">${uses ? `<span class="chip plain" title="Activities and meetings with this venue">Used by ${uses}</span>` : ''}
      ${cp || (venHasPin(v) && !(v.kind !== 'outside' && typeof cmapActive === 'function' && cmapActive())) ? `<button class="btn btn-ghost btn-sm" data-act="vmap-focus" data-id="${esc(v.id)}" aria-label="${esc('Show ' + v.name + ' on the club map')}">${ic('pin', 14)} Show</button>` : ''}
      ${venTarget(v) || str(v.address).trim() ? `<button class="btn btn-ghost btn-sm" data-act="vmap-route" data-id="${esc(v.id)}" aria-label="${esc('Route to ' + v.name)}">${ic('ven-dir', 14)} Route</button>` : ''}
      ${venBookBtn(v)}
      ${admin ? `<span class="row-btns"><button class="btn btn-ghost btn-icon btn-sm" data-act="ven-edit" data-id="${esc(v.id)}" aria-label="${esc('Edit ' + v.name)}">${ic('edit', 15)}</button><button class="btn btn-ghost btn-icon btn-sm" data-act="ven-del" data-id="${esc(v.id)}" aria-label="${esc('Remove ' + v.name)}">${ic('trash', 15)}</button></span>` : ''}</div></div>`;
}
function renderVenues() {
  const admin = isAdmin();
  const list = venList().slice().sort(venSort);
  const doc = S.data.venues || {};
  const head = pageHead('Venues', admin
    ? 'Campus rooms and outside places the club uses. Planners pick these when they set a venue, and events and meetings there show the map and the route.'
    : 'Places the club uses. Pick one when you set a venue, and the event or meeting page shows the map and the route.',
    admin ? `<button class="btn btn-primary" data-act="ven-add">${ic('plus', 16)} Add venue</button>` : '');
  let status = '';
  if (admin && !venLive()) status = `<div class="notice info">${ic('info', 17)}<div>Demo mode: ${typeof cmapActive === 'function' && cmapActive() ? 'the campus maps are made-up pictures, the street map is a sketch' : 'the club map is a sketch of the same pins'}, and no map or route service is contacted.</div></div>`;
  if (!S.loaded.venues) return head + `<div class="card">${emptyState('pin', 'Loading venues…')}</div>`;
  const section = (kind, title) => {
    const rows = list.filter(v => (v.kind === 'outside' ? 'outside' : 'campus') === kind);
    return rows.length ? `<div class="section-title">${title} <span class="count-pill">${rows.length}</span></div><div class="card"><div class="list">${rows.map(v => venRow(v, admin)).join('')}</div></div>` : '';
  };
  const body = list.length ? section('campus', 'On campus') + section('outside', 'Outside places')
    : `<div class="card">${emptyState('pin', 'No venues yet', admin ? 'Set the campus location, then press Add venue for each room or place the club uses.' : 'The Advisor hasn’t added any venues yet.')}</div>`;
  const cmaps = typeof cmapManageCard === 'function' ? cmapManageCard() : '';
  const site = admin || venCampusSite() ? venSiteCard(admin) : '';
  return head + `${status ? `<div style="margin-bottom:16px">${status}</div>` : ''}${list.length && typeof vmapClubCard === 'function' ? `<div style="margin-bottom:6px">${vmapClubCard()}</div>` : ''}${site ? `<div style="margin:16px 0 6px">${site}</div>` : ''}${cmaps ? `<div style="margin:16px 0 6px">${cmaps}</div>` : ''}${body}
    ${doc.updatedByName ? `<p class="small muted" style="margin-top:12px">Last changed by ${esc(doc.updatedByName)}, ${esc(fmtStamp(doc.updatedAt))}. ${list.length} of ${VEN_MAX} venues.</p>` : ''}`;
}
HOOKS.views.venues = { title: 'Venues', render: renderVenues, crew: false };
HOOKS.nav.push({ v: 'venues', icon: 'pin', who: 'admin', after: 'settings' });


/* ---------------- add / edit / remove (Advisor) ---------------- */
function venOpenForm(v, preset = {}) {
  if (!isAdmin()) return toast('Only the Advisor can change the venue list.', true);
  const x = v || { name: preset.name || '', kind: 'campus', place: '', address: '', tips: '', capacity: '', book: '' };
  const pin = v && venHasPin(v) ? `${v.lat}, ${v.lng}` : '';
  const uses = v ? venUses(v.name) : 0;
  // With a campus map, a campus room is placed on that picture; the street map to place a pin is for outside places
  // (drawn when the kind changes to Outside).
  const campus = typeof cmapActive === 'function' && cmapActive(), kindNow = x.kind === 'outside' ? 'outside' : 'campus';
  const gpick = typeof vmapPickerHtml !== 'function' ? null : campus && kindNow === 'campus' ? '' : vmapPickerHtml(v);
  openModal(`${modalHead(v ? 'Edit venue' : 'Add a venue')}
    <form data-form="ven-save" data-id="${v ? esc(v.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="vn-name">Name<span class="req">*</span></label><input class="input" id="vn-name" name="name" maxlength="80" required value="${esc(x.name)}" placeholder="e.g. Music Room, Block B"><span class="help">Planners pick this name. Events and meetings with exactly this venue show the map.</span></div>
      <div class="field"><label for="vn-kind">Kind</label><select class="input" id="vn-kind" name="kind">${Object.entries(VEN_KINDS).map(([k, l]) => `<option value="${k}" ${(x.kind === 'outside' ? 'outside' : 'campus') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label for="vn-cap">Capacity</label><input class="input" id="vn-cap" name="capacity" type="number" min="1" max="100000" step="1" inputmode="numeric" value="${esc(x.capacity || '')}" placeholder="Optional"></div>
      <div class="field full"><label for="vn-place">Building and room, or area</label><input class="input" id="vn-place" name="place" maxlength="120" value="${esc(x.place)}" placeholder="e.g. Block B, level 2"></div>
      ${campus ? cmapPickerField(v, kindNow) : ''}
      <div class="field full"><label for="vn-pin">Map pin${campus ? ' (street map)' : ''}</label><input class="input mono" id="vn-pin" name="pin" maxlength="2000" autocomplete="off" spellcheck="false" value="${esc(pin)}" placeholder="Tap the map below, search, or paste a Google Maps link or 5.2765, 100.4321"><span class="help" id="vn-pin-hint" aria-live="polite">${venPinHintHtml(venParsePin(pin))}</span></div>
      ${gpick !== null ? `<div class="field full" data-gpick-field${gpick ? '' : ' hidden'}><span class="label">Place the pin</span>${typeof vmapSearchHtml === 'function' ? vmapSearchHtml('vn-pin') : ''}<div data-gpick>${gpick}</div><span class="help">Tap where the venue is, or drag the pin. The other venues${venCampusSite() ? ' and the campus' : ''} are shown faintly.</span></div>` : ''}
      <div class="field full"><label for="vn-addr">Address</label><input class="input" id="vn-addr" name="address" maxlength="200" value="${esc(x.address)}" placeholder="Street address"><span class="help">Used for the map when there’s no pin.</span></div>
      <div class="field full"><label for="vn-book">Booking page</label><input class="input mono" id="vn-book" name="book" maxlength="${VEN_BOOK_MAX}" autocomplete="off" spellcheck="false" value="${esc(str(x.book))}" placeholder="https://… (the venue’s page in the college booking system)"><span class="help">Paste the link to this venue in the booking system. Its cards, the Venues page and the venue picker then show a Booking page button.</span></div>
      <div class="field full"><label for="vn-tips">Tips for planners</label><textarea class="input" id="vn-tips" name="tips" maxlength="300" rows="3" placeholder="e.g. Switch the alarm off a day before">${esc(x.tips)}</textarea><span class="help">Shown under the venue field and on event and meeting pages.</span></div>
      ${uses ? `<div class="notice info full">${ic('info', 17)}<div>${uses === 1 ? 'One activity or meeting uses' : uses + ' activities and meetings use'} this venue. They match it by name, so a new name only applies to the ones you change.</div></div>` : ''}
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${v ? 'Save' : 'Add venue'}</button></div></form>`, { wide: true });
  if (typeof vmapMountAll === 'function') { try { vmapMountAll(); } catch (e) { console.error('club map', e); } }
}
Object.assign(FORMS, {
  async 'ven-save'(form, fd, btn) {
    if (!isAdmin()) return formErr(form, 'Only the Advisor can change the venue list.');
    const id = form.dataset.id || '';
    const name = val(fd, 'name').replace(/\s+/g, ' ');
    const kind = val(fd, 'kind') === 'outside' ? 'outside' : 'campus';
    const place = val(fd, 'place'), tips = val(fd, 'tips'), capRaw = val(fd, 'capacity'), book = val(fd, 'book').trim();
    let address = val(fd, 'address').replace(/\s+/g, ' ');
    if (!name) return formErr(form, 'Give the venue a name.');
    if (name.length > 80) return formErr(form, 'Keep the name to 80 characters.');
    const cur = venList();
    const dup = cur.find(v => v.id !== id && venNorm(v.name) === venNorm(name));
    if (dup) return formErr(form, `There’s already a venue called “${dup.name}”. Use a different name or edit that one.`);
    if (place.length > 120 || address.length > 200 || tips.length > 300) return formErr(form, 'One of the fields is too long.');
    if (book && !venBookOk(book)) return formErr(form, book.length > VEN_BOOK_MAX ? 'The booking page link is too long.' : 'The booking page link starts with https:// and has no spaces.');
    let capacity = 0;
    if (capRaw !== '') {
      capacity = Number(capRaw);
      if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000) return formErr(form, 'Capacity is a whole number of people, or leave it empty.');
    }
    const pin = venParsePin(val(fd, 'pin'));
    if (pin.kind === 'error') return formErr(form, VEN_PIN_ERR[pin.code] || VEN_PIN_ERR.text);
    if (!address && pin.kind === 'name') address = pin.text;
    const cpin = typeof cmapFormPin === 'function' ? cmapFormPin(fd, kind) : null;
    if (pin.kind !== 'pin' && !address && !cpin && !(kind === 'campus' && venCampusSite())) {
      return formErr(form, kind === 'campus' && typeof cmapActive === 'function' && cmapActive()
        ? 'Click where it is on the campus map, or place a map pin or add an address.'
        : kind === 'campus' ? 'Place its pin on the map or add an address, or set the campus location on the Venues page first.'
        : 'Place its pin on the map (tap the map or search), or add an address, so the map knows where to look.');
    }
    const v = { id: id || rid(), name, kind, place, address, tips };
    if (pin.kind === 'pin') { v.lat = pin.lat; v.lng = pin.lng; }
    if (cpin) Object.assign(v, cpin);
    if (capacity) v.capacity = capacity;
    if (book) v.book = book;
    if (id && !cur.some(x => x.id === id)) return formErr(form, 'Someone removed this venue while you were editing. Close this and add it again.');
    if (!id && cur.length >= VEN_MAX) return formErr(form, `The list holds up to ${VEN_MAX} venues. Remove one the club no longer uses first.`);
    const next = id ? cur.map(x => x.id === id ? v : x) : [...cur, v];
    await withBusy(btn, async () => {
      try { await venSave(next); closeModal(); toast(id ? 'Venue saved' : `${name} added to the venue list`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'ven-add': (d) => venOpenForm(null, { name: d.name || '' }),
  'ven-edit'(d) {
    const v = venList().find(x => x.id === d.id);
    if (!v) return toast('That venue no longer exists.', true);
    venOpenForm(v);
  },
  async 'ven-del'(d, el) {
    if (!isAdmin()) return toast('Only the Advisor can change the venue list.', true);
    const v = venList().find(x => x.id === d.id);
    if (!v) return toast('That venue no longer exists.', true);
    const uses = venUses(v.name);
    if (!(await confirmDialog({ title: `Remove ${v.name}?`, body: `${uses ? `${uses === 1 ? 'One activity or meeting uses' : uses + ' activities and meetings use'} this venue. They keep the venue name but no longer show the map or tips. ` : ''}Planners can’t pick it any more.`, confirm: 'Remove', danger: true }))) return;
    try { await venSave(venList().filter(x => x.id !== v.id)); toast(`${v.name} removed`); }
    catch (e) { toast(friendlyError(e), true); }
  },
});

/* ---------------- the campus location (Advisor): where every campus room's route goes ---------------- */
function venSiteCard(admin) {
  const c = venCampusSite();
  const body = c
    ? `<div class="card-body ven-site-body"><div class="ven-site-row"><span class="role-ic">${ic('grad', 16)}</span><div style="min-width:0"><b>${esc(c.label)}</b><div class="small muted mono">${esc(c.lat)}, ${esc(c.lng)}</div></div></div>
        <p class="small muted" style="margin:8px 0 0">Campus rooms without a map pin of their own get their map and Route here, so you don’t need a pin for every room.</p>
        <div class="ven-btns" style="margin-top:10px">${typeof vmapRouteOpen === 'function' ? `<button class="btn btn-ghost btn-sm" data-act="ven-site-route">${ic('ven-dir', 14)} Route</button>` : ''}${admin ? `<button class="btn btn-ghost btn-sm" data-act="ven-site-edit">${ic('edit', 14)} Change</button>` : ''}</div></div>`
    : `<div class="card-body"><p class="small" style="margin:0 0 10px;color:var(--ink-2)">Set where the college is once: tap the map or search for it. Every campus room then gets a map and a <b>Route</b> to the campus, with Google Maps and Waze, without a pin of its own.</p>
        <button class="btn btn-primary btn-sm" data-act="ven-site-edit">${ic('pin', 14)} Set the campus location</button></div>`;
  return `<div class="card" data-ven-site><div class="card-head"><div><h3>Campus location</h3><div class="sub">Where the route to a campus room goes</div></div></div>${body}</div>`;
}
function venSiteForm() {
  if (!isAdmin()) return toast('Only an Advisor can set the campus location.', true);
  const c = venCampusSite();
  const pin = c ? `${c.lat}, ${c.lng}` : '';
  openModal(`${modalHead(c ? 'Change the campus location' : 'Set the campus location')}
    <form data-form="ven-site" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="vs-label">Name</label><input class="input" id="vs-label" name="label" maxlength="120" value="${esc(c ? c.label : (typeof COLLEGE_NAME !== 'undefined' ? COLLEGE_NAME : 'Campus'))}" placeholder="e.g. ViTrox College, main entrance"></div>
      <div class="field full"><span class="label">Place the pin</span>${typeof vmapSearchHtml === 'function' ? vmapSearchHtml('vs-pin') : ''}${typeof vmapPickerHtml === 'function' ? vmapPickerHtml(null, { inputId: 'vs-pin', cur: c ? { lat: c.lat, lng: c.lng } : null, name: c ? c.label : '' }) : ''}
        <span class="help">Tap the main entrance or the car park visitors use, or drag the pin. Routes end here.</span></div>
      <div class="field full"><label for="vs-pin">Pin</label><input class="input mono" id="vs-pin" name="pin" maxlength="2000" autocomplete="off" spellcheck="false" value="${esc(pin)}" placeholder="Tap the map, search, or paste a Google Maps link or 5.2765, 100.4321"></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot">${c ? '<button type="button" class="btn btn-ghost" data-act="ven-site-clear" style="margin-right:auto">Remove</button>' : ''}<button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`, { wide: true });
  if (typeof vmapMountAll === 'function') { try { vmapMountAll(); } catch (e) { console.error('club map', e); } }
}

/* ---------------- Club settings: maps (nothing to set up now) ---------------- */
function venMapsCard() {
  const c = venCampusSite(), n = venList().length, oldKey = !!str((S.data.maps || {}).key).trim();
  return `<div class="card" data-ven-settings><div class="card-head"><div><h3>Maps</h3><div class="sub">Free OpenStreetMap maps: no key or billing. ${n} venue${n === 1 ? '' : 's'} saved · <button class="link-btn" data-act="nav" data-view="venues">Manage venues</button></div></div></div>
    <div class="card-body stack" style="gap:12px">
      <div class="notice info">${ic('check', 17)}<div><b>Nothing to set up.</b> The Venues page and events show the club map, and <b>Route</b> draws the way there with the time; Google Maps and Waze take over for turn-by-turn. ${c ? `Campus location: <b>${esc(c.label)}</b>.` : 'Set the campus location on the Venues page so every campus room gets a route.'}</div></div>
      ${oldKey ? `<div class="notice">${ic('info', 17)}<div>A Google Maps key from an earlier version is still saved. The Hub no longer uses it: remove it here, then delete the key (and the Maps APIs, if nothing else uses them) in the Google Cloud console so it can’t be billed.<div class="row row-wrap" style="margin-top:8px"><button type="button" class="btn btn-ghost btn-sm" data-act="ven-maps-clear">Remove the old key</button></div></div></div>` : ''}
      <p class="small muted" style="margin:0">Map data © OpenStreetMap contributors · tiles OpenFreeMap · routes OSRM · search Photon. A person’s location is used only to draw their route, on their device, and is never saved.</p>
    </div></div>`;
}
HOOKS.settingsCards.push(() => venMapsCard());
const venStamp = () => ({ updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });
Object.assign(FORMS, {
  async 'ven-site'(form, fd, btn) {
    if (!isAdmin()) return formErr(form, 'Only an Advisor can set the campus location.');
    const label = val(fd, 'label').replace(/\s+/g, ' ').slice(0, 120) || 'Campus';
    const pin = venParsePin(val(fd, 'pin'));
    if (pin.kind === 'empty') return formErr(form, 'Tap the map where the campus is, or search for it.');
    if (pin.kind !== 'pin') return formErr(form, pin.kind === 'name' ? 'That link has no pin in it. Tap the map or search instead.' : VEN_PIN_ERR[pin.code] || VEN_PIN_ERR.text);
    await withBusy(btn, async () => {
      try { await venSave(venList(), { lat: pin.lat, lng: pin.lng, label }); closeModal(); toast('Campus location saved'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'ven-site-edit': () => venSiteForm(),
  'ven-site-route'() {
    const c = venCampusSite(); if (!c || typeof vmapRouteOpen !== 'function') return;
    vmapRouteOpen('__campus', { id: '__campus', name: c.label, kind: 'campus', lat: c.lat, lng: c.lng });   // the campus itself (not a saved venue)
  },
  async 'ven-site-clear'() {
    if (!isAdmin()) return;
    if (!(await confirmDialog({ title: 'Remove the campus location?', body: 'Campus rooms without a pin of their own lose their map and Route until you set it again.', confirm: 'Remove', danger: true }))) return;
    try { await venSave(venList(), null); toast('Campus location removed'); } catch (e) { toast(friendlyError(e), true); }
  },
  async 'ven-maps-clear'() {
    if (!(await confirmDialog({ title: 'Remove the old Google Maps key?', body: 'The Hub no longer uses it. Delete the key in the Google Cloud console too.', confirm: 'Remove', danger: true }))) return;
    try { await Backend.setDoc('settings', 'maps', { key: '', ...venStamp() }); toast('Old Maps key removed'); } catch (e) { toast(friendlyError(e), true); }
  },
});

/* ---------------- demo data (made-up places near Batu Kawan) ---------------- */
HOOKS.seed.push((ctx) => {
  const adv = ctx.admins[0];
  const venues = [
    { id: 'ven-lounge', name: 'Student Lounge', kind: 'campus', place: 'Block A, ground floor', address: '', lat: 5.27652, lng: 100.43188, capacity: 80, tips: 'Book through Student Affairs a week ahead. Only two sockets near the stage, so bring extension cords.' },
    { id: 'ven-music', name: 'Music Room, Block B', kind: 'campus', place: 'Block B, level 2', address: '', lat: 5.27681, lng: 100.43241, capacity: 25, tips: 'Collect the key from the security desk and return it by 10 pm.' },
    { id: 'ven-audi', name: 'Auditorium', kind: 'campus', place: 'Main building, level 1', address: '', lat: 5.27618, lng: 100.43215, capacity: 300, tips: 'Switch the smoke alarm off a day before if you use a haze machine (ask Facilities).' },
    { id: 'ven-atrium', name: 'Main Atrium', kind: 'campus', place: 'Main building, ground floor', address: '', lat: 5.2763, lng: 100.43169, capacity: 150, tips: 'Busy at lunch: keep the walkway to the lifts clear.' },
    { id: 'ven-lab3', name: 'Computer Lab 3', kind: 'campus', place: 'Block C, level 3', address: '', lat: 5.27597, lng: 100.43262, capacity: 40, tips: 'No food or drinks. Ask IT two days ahead to install software.' },
    { id: 'ven-harmony', name: 'Harmony Hall, Bandar Cassia', kind: 'outside', place: 'Community hall', address: '12 Jalan Seruling, 14110 Bandar Cassia, Pulau Pinang', tips: 'Hire includes chairs for 120. Parking at the back.' },
  ];
  ctx.put('settings', 'venues', { venues, campus: { lat: 5.27604, lng: 100.43128, label: 'Campus main entrance (demo)' }, updatedAt: ctx.t - 20 * ctx.D, updatedBy: adv.uid, updatedByName: adv.name });
});
