/* =====================================================================
   CAMPUS MAP (module "ven") — the college's own map for rooms on campus, inside the campus.
   An Advisor adds a picture of the campus map or a floor plan (photo, image or PDF; up to 6) and pins
   each campus venue on it with one click in the venue form. The Club map then shows that picture with
   the pins (On campus) and keeps the street map for outside places (Outside); events and meetings at a
   campus venue show the picture with its pin, and open it full size with zoom.
   Data: campusMaps/{id}      = { name, w, h, order, ver, type, bytes, updatedAt, updatedBy, updatedByName }  (small, watched)
         campusMapImages/{id} = { type, data (base64, up to 950,000 characters), ver, updatedAt, updatedBy }  (read when shown)
         a venue in settings/venues gets cm (map id), cx, cy (0–1 across and down the picture).
   A picture is read only when a page shows it, then kept in this browser (Cache Storage, by version) so
   it isn't downloaded again on the next visit; signing out clears it. Staff read, Advisors write
   (src/rules/69-campusmaps.rules). The pictures are not in the backup file: keep the originals.
   ===================================================================== */
const CMAP_MAX = 6;
const CMAP_MAX_PX = 2000;          // longest side of the stored picture
const CMAP_MAX_CHARS = 900000;     // base64 characters kept (the rules allow 950,000; a Firestore document holds 1 MiB)
const CMAP_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const CMAP_SHOW_TYPES = [...CMAP_TYPES, 'image/svg+xml'];   // svg: only the made-up demo pictures (the rules refuse it)
const CMAP_ZOOMS = [1, 1.5, 2, 3, 4];
const CMAP_CACHE = 'mpac-campus-maps';
// Pictures (blob URLs) and view state live here, not in S: they must survive the app's re-renders.
const CMAP = { img: new Map(), tab: '', pickTab: '', zoom: {}, scroll: {}, center: {}, pend: null };
Object.assign(ICONS, {
  'cmap-full': '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  'cmap-minus': '<path d="M5 12h14"/>',
  'cmap-up': '<path d="M12 19V5M6 11l6-6 6 6"/>',
});

/* ---------------- data ---------------- */
HOOKS.data.campusMaps = () => [];
HOOKS.watch.push(({ w, me }) => {
  if (me.type === 'crew') return;          // crew pages have no venue cards
  w('campusMaps', 'campusMaps', undefined, { quiet: true, after: cmapListChanged });
});
const cmapNum = (n, lo, hi) => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi;
const cmapR = (n) => Math.round(n * 10000) / 10000;
function cmapList() {
  return arr(S.data.campusMaps).filter(m => m && m.id && str(m.name).trim() && cmapNum(m.w, 1, 10000) && cmapNum(m.h, 1, 10000))
    .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || str(a.name).localeCompare(str(b.name)));
}
const cmapActive = () => cmapList().length > 0;
const cmapById = (id) => (id ? cmapList().find(m => m.id === id) || null : null);
// A campus venue's place on a campus map, or null.
function cmapPinOf(v) {
  if (!v || v.kind === 'outside' || !v.cm) return null;
  const m = cmapById(v.cm);
  return m && cmapNum(v.cx, 0, 1) && cmapNum(v.cy, 0, 1) ? { m, x: v.cx, y: v.cy } : null;
}
const cmapVenuesOn = (m) => (m ? venList().filter(v => { const p = cmapPinOf(v); return p && p.m.id === m.id; }) : []);
const cmapCur = () => cmapById(CMAP.tab) || cmapList()[0] || null;
const cmapKB = (b) => (Number(b) >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round((Number(b) || 0) / 1000)) + ' KB');
const cmapMapLabel = (m) => (cmapList().length > 1 ? `the campus map: ${m.name}` : 'the campus map');

/* ---------------- the picture: read once, kept as a blob URL (and in Cache Storage) ---------------- */
function cmapB64Blob(type, b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type });
}
async function cmapCache() {
  try { return typeof caches !== 'undefined' && window.isSecureContext && location.origin !== 'null' ? await caches.open(CMAP_CACHE) : null; } catch (_) { return null; }
}
const cmapCacheKey = (id, ver) => `${location.origin}/__campus-map/${encodeURIComponent(id)}/${ver}`;
async function cmapPrune(cache) {
  try {
    const keep = new Set(cmapList().map(m => cmapCacheKey(m.id, m.ver)));
    for (const r of await cache.keys()) if (!keep.has(r.url)) await cache.delete(r);
  } catch (_) { /* fine */ }
}
// The picture's state for a map: { ver, state: 'loading' | 'ready' | 'failed', url, err }. Starts the download if needed.
function cmapImg(m) {
  const old = CMAP.img.get(m.id);
  if (old && old.ver === m.ver) return old;
  const e = { ver: m.ver, state: 'loading', url: old ? old.url : '', err: '' };   // the old picture stays until the new one arrives
  CMAP.img.set(m.id, e);
  cmapFetch(m, e, old);
  return e;
}
async function cmapFetch(m, e, old) {
  try {
    let blob = null;
    const cache = await cmapCache();
    if (cache) { try { const r = await cache.match(cmapCacheKey(m.id, m.ver)); if (r) blob = await r.blob(); } catch (_) { blob = null; } }
    if (!blob) {
      const d = await Backend.getDoc('campusMapImages', m.id);
      if (!d || typeof d.data !== 'string' || !d.data) throw Object.assign(new Error('missing'), { code: 'missing' });
      const type = CMAP_SHOW_TYPES.includes(d.type) ? d.type : 'image/jpeg';
      blob = cmapB64Blob(type, d.data);
      if (cache && d.ver === m.ver) { try { await cache.put(cmapCacheKey(m.id, m.ver), new Response(blob, { headers: { 'Content-Type': type } })); cmapPrune(cache); } catch (_) { /* fine */ } }
    }
    if (CMAP.img.get(m.id) !== e) return;            // replaced, or signed out, meanwhile
    if (old && old.url) { try { URL.revokeObjectURL(old.url); } catch (_) { /* fine */ } }
    e.url = URL.createObjectURL(blob); e.state = 'ready';
  } catch (err) {
    if (CMAP.img.get(m.id) !== e) return;
    e.state = 'failed'; e.err = err && err.code === 'missing' ? 'missing' : 'load';
    if (e.err !== 'missing') console.error('campus map', err);
  }
  scheduleRender();
  cmapSweep(m.id);
}
// Pop-ups aren't re-rendered with the page: put the picture into any that show it.
function cmapSweep(id) {
  const e = CMAP.img.get(id);
  if (!e) return;
  document.querySelectorAll('#modal-root img[data-cmap-img]').forEach(img => {
    if (img.dataset.cmapImg !== id) return;
    if (e.url) { img.src = e.url; img.hidden = false; }
    const w = img.parentNode && img.parentNode.querySelector('.cmap-wait');
    if (w) { if (e.state === 'failed') w.innerHTML = cmapWaitHtml(id, e); else if (e.url) w.remove(); }
  });
}
// A map was removed or replaced: let go of pictures no longer needed (memory and Cache Storage).
function cmapListChanged() {
  const ids = new Set(cmapList().map(m => m.id));
  CMAP.img.forEach((e, id) => { if (!ids.has(id)) { if (e.url) { try { URL.revokeObjectURL(e.url); } catch (_) { /* fine */ } } CMAP.img.delete(id); } });
  cmapCache().then(c => c && cmapPrune(c)).catch(() => {});
}
function cmapForget() {
  CMAP.img.forEach(e => { if (e.url) { try { URL.revokeObjectURL(e.url); } catch (_) { /* fine */ } } });
  CMAP.img.clear(); CMAP.tab = ''; CMAP.pickTab = ''; CMAP.zoom = {}; CMAP.scroll = {}; CMAP.center = {}; CMAP.pend = null;
  try { if (typeof caches !== 'undefined') caches.delete(CMAP_CACHE).catch(() => {}); } catch (_) { /* fine */ }
}
const cmapSignoutBase = ACTS.signout;
ACTS.signout = async function cmapSignout(...a) { cmapForget(); return cmapSignoutBase.apply(this, a); };

/* ---------------- one picture with pins (club map, event cards, full size, venue form) ---------------- */
function cmapWaitHtml(id, e) {
  if (e.state === 'failed') return e.err === 'missing'
    ? 'The picture of this map is missing. An Advisor can add it again under Venues → Campus maps.'
    : `The campus map couldn’t load. <button type="button" class="link-btn" data-act="cmap-retry" data-id="${esc(id)}">Try again</button>`;
  return 'Loading the campus map…';
}
function cmapImgTag(m, e) {
  return `<img data-cmap-img="${esc(m.id)}"${e.url ? ` src="${esc(e.url)}"` : ' hidden'} alt="${esc('Campus map: ' + m.name)}" draggable="false">`
    + (!e.url || e.state === 'failed' ? `<div class="cmap-wait small">${cmapWaitHtml(m.id, e)}</div>` : '');
}
const cmapPinBtn = (p) => `<button type="button" class="vmap-pin cmap-pin ${p.cls || ''}" style="left:${(p.x * 100).toFixed(3)}%;top:${(p.y * 100).toFixed(3)}%" ${p.attrs || ''}>${vmapPinHtml(p.v)}</button>`;
// o: { key, cls, pins: [{ v, x, y, cls, attrs }], zoom (buttons), full (venue id, or true), inAttrs, note, layer (HTML over the picture) }
function cmapView(m, o = {}) {
  const e = cmapImg(m);
  const z = o.zoom ? (CMAP.zoom[o.key] || 1) : 1;
  const zb = o.zoom ? `<button type="button" class="btn btn-subtle btn-icon btn-sm" data-act="cmap-z" data-d="1" aria-label="Zoom in" title="Zoom in"${z >= CMAP_ZOOMS[CMAP_ZOOMS.length - 1] ? ' disabled' : ''}>${ic('plus', 15)}</button>`
    + `<button type="button" class="btn btn-subtle btn-icon btn-sm" data-act="cmap-z" data-d="-1" aria-label="Zoom out" title="Zoom out"${z <= 1 ? ' disabled' : ''}>${ic('cmap-minus', 15)}</button>` : '';
  const fb = o.full ? `<button type="button" class="btn btn-subtle btn-icon btn-sm" data-act="cmap-full" data-id="${esc(m.id)}" data-v="${esc(o.full === true ? '' : o.full)}" aria-label="Show the campus map full size" title="Full size">${ic('cmap-full', 15)}</button>` : '';
  return `<div class="cmap ${o.cls || ''}${z === 1 ? ' cmap-fit' : ''}" data-cmap-view="${esc(o.key)}" style="--z:${z}"><div class="cmap-scroll"><div class="cmap-in" style="--ar:${(m.w / m.h).toFixed(5)}"${o.inAttrs || ''}>${cmapImgTag(m, e)}${o.layer || ''}${(o.pins || []).map(cmapPinBtn).join('')}</div></div>`
    + `${fb || zb ? `<div class="cmap-tools">${fb}${zb}</div>` : ''}${o.note ? `<span class="vmap-note">${esc(o.note)}</span>` : ''}</div>`;
}
function cmapTabs(maps, cur, act) {
  if (maps.length < 2) return '';
  return `<div class="cmap-tabs" role="tablist" aria-label="Campus maps">${maps.map(m => `<button type="button" role="tab" class="cmap-tab ${m.id === cur.id ? 'on' : ''}" aria-selected="${m.id === cur.id}" data-act="${act}" data-id="${esc(m.id)}"><span>${esc(m.name)}</span><span class="cmap-tab-n">${cmapVenuesOn(m).length}</span></button>`).join('')}</div>`;
}
// Keep zoom and scroll across re-renders; centre on a chosen pin.
function cmapRestore(view) {
  const key = view.dataset.cmapView, sc = view.querySelector('.cmap-scroll'), inn = view.querySelector('.cmap-in');
  if (!sc || !inn) return;
  const c = CMAP.center[key];
  if (c) { delete CMAP.center[key]; sc.scrollLeft = c.x * inn.offsetWidth - sc.clientWidth / 2; sc.scrollTop = c.y * inn.offsetHeight - sc.clientHeight / 2; CMAP.scroll[key] = { l: sc.scrollLeft, t: sc.scrollTop }; }
  else if (CMAP.scroll[key]) { sc.scrollLeft = CMAP.scroll[key].l; sc.scrollTop = CMAP.scroll[key].t; }
}
HOOKS.afterRender.push(() => { document.querySelectorAll('#app [data-cmap-view]').forEach(cmapRestore); });
document.addEventListener('scroll', (e) => {
  const s = e.target;
  if (!s || !s.classList || !s.classList.contains('cmap-scroll')) return;
  const v = s.closest('[data-cmap-view]');
  if (v) CMAP.scroll[v.dataset.cmapView] = { l: s.scrollLeft, t: s.scrollTop };
}, true);

/* ---------------- Club map card: On campus (the picture) | Outside (the street map) ---------------- */
function cmapFocus(v) {        // "Show" on a venue, or a pin: open the right view and map
  const p = cmapPinOf(v);
  if (p) { VMAP.filter = 'campus'; VMAP.panTo = ''; CMAP.tab = p.m.id; if ((CMAP.zoom['club:' + p.m.id] || 1) > 1) CMAP.center['club:' + p.m.id] = { x: p.x, y: p.y }; }
  else if (v.kind === 'outside') VMAP.filter = 'outside';
  else { VMAP.focus = ''; VMAP.panTo = ''; }   // a campus room not placed yet: nothing to show
}
function cmapClubCard() {
  const maps = cmapList(), all = venList();
  const placed = all.filter(v => cmapPinOf(v)), outside = vmapPinned().filter(v => v.kind === 'outside');
  const unplaced = all.filter(v => v.kind !== 'outside' && !cmapPinOf(v));
  const f = vmapFilterNow();
  const seg = `<div class="seg vmap-seg" role="group" aria-label="Which venues">${[['campus', 'On campus'], ['outside', 'Outside']].map(([k, l]) => `<button class="${f === k ? 'on' : ''}" data-act="vmap-filter" data-f="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>`;
  const sub = `${placed.length} on ${maps.length > 1 ? 'the campus maps' : 'the campus map'} · ${outside.length} on the street map`;
  let body = '', info = '', miss = '';
  if (f === 'campus') {
    const m = cmapCur(), list = cmapVenuesOn(m);
    const focus = list.find(v => v.id === VMAP.focus) || null;
    const pins = list.map(v => ({ v, x: v.cx, y: v.cy, cls: v.id === VMAP.focus ? 'on' : '', attrs: `data-act="vmap-focus" data-id="${esc(v.id)}" aria-label="${esc('Show ' + v.name)}"` }));
    body = cmapTabs(maps, m, 'cmap-tab') + cmapView(m, { key: 'club:' + m.id, cls: 'cmap-club', pins, zoom: true, full: focus ? focus.id : true });
    info = focus ? vmapInfoHtml(focus) : vmapInfoHtml(null, list.length ? 'Tap a pin to see the venue and its tips. Zoom in with +, or open it full size.' : 'No venue is pinned on this map yet.');
    if (isAdmin() && unplaced.length) miss = `<div class="cmap-miss small">${ic('info', 13)}<span>Not on the campus map yet: ${unplaced.map(v => `<button class="link-btn" data-act="ven-edit" data-id="${esc(v.id)}">${esc(v.name)}</button>`).join(', ')}. Edit a venue and click the picture to place it.</span></div>`;
  } else {
    const none = 'No outside place has a map pin yet.';
    const byAddr = all.filter(v => v.kind === 'outside' && !venHasPin(v)).length;
    const hint = `${none}${byAddr ? ` ${byAddr === 1 ? 'One is' : byAddr + ' are'} found by address only.` : ''}${isAdmin() ? ' Edit an outside venue and tap the map to place its pin.' : ''}`;
    body = outside.length || vmapSitePin() ? vmapMapBox(outside, none) : `<div class="card-body"><p class="small muted">${esc(hint)}</p></div>`;
    const focus = outside.find(v => v.id === VMAP.focus) || null;
    // With only the campus location on the map, the hint goes under it.
    info = focus ? vmapInfoHtml(focus) : outside.length ? vmapInfoHtml(null, 'Tap a pin to see the place, its tips and the route.') : vmapSitePin() ? vmapInfoHtml(null, hint) : '';
  }
  return `<div class="card vmap-card cmap-card"><div class="card-head"><div><h3>Club map</h3><div class="sub">${esc(sub)}</div></div>${seg}</div>${body}${info}${miss}</div>`;
}

/* ---------------- events and meetings at a campus venue ---------------- */
function cmapCardBox(v) {
  const p = cmapPinOf(v);
  if (!p) return null;
  const go = `data-act="cmap-full" data-id="${esc(p.m.id)}" data-v="${esc(v.id)}"`;
  return cmapView(p.m, { key: 'card:' + v.id, cls: 'cmap-box', inAttrs: ` ${go} title="Open full size"`, full: v.id, note: p.m.name,
    pins: [{ v, x: p.x, y: p.y, cls: 'on', attrs: `${go} aria-label="${esc(v.name + ' on the campus map, open full size')}"` }] });
}

/* ---------------- full size, with zoom ---------------- */
function cmapOpenFull(mapId, vid) {
  const maps = cmapList(), m = cmapById(mapId) || maps[0];
  if (!m) return toast('That campus map no longer exists.', true);
  const list = cmapVenuesOn(m), f = list.find(v => v.id === vid) || null, key = 'lb:' + m.id;
  if (CMAP.zoom[key] === undefined && window.innerWidth < 600 && m.w >= m.h) CMAP.zoom[key] = 2;   // a phone: open bigger than the card
  if ((CMAP.zoom[key] || 1) > 1) { if (f) CMAP.center[key] = { x: f.cx, y: f.cy }; else if (!CMAP.scroll[key]) CMAP.center[key] = { x: 0.5, y: 0.5 }; }
  const pins = list.map(v => ({ v, x: v.cx, y: v.cy, cls: f && v.id === f.id ? 'on' : '', attrs: `data-act="cmap-full" data-id="${esc(m.id)}" data-v="${esc(v.id)}" aria-label="${esc(v.name)}"` }));
  const walk = f && typeof cwalkBtn === 'function' ? cwalkBtn(f) : '';
  const line = f ? `<b>${esc(f.name)}</b> · ${esc(venDescribe(f))}${f.tips ? `<div class="ven-tips">${ic('info', 13)}<span>${esc(f.tips)}</span></div>` : ''}${walk ? `<div class="ven-btns" style="margin-top:8px">${walk}</div>` : ''}`
    : `<span class="muted">${list.length ? 'Tap a pin to see which venue it is. Zoom in with +.' : 'No venue is pinned on this map yet.'}</span>`;
  openModal(`${modalHead(esc(m.name))}<div class="modal-body cmap-lb-body">${cmapTabs(maps, m, 'cmap-full')}${cmapView(m, { key, cls: 'cmap-lb', pins, zoom: true })}<div class="cmap-lb-info small">${line}</div></div>`, { xwide: true, noFocus: true });
  const view = document.querySelector('#modal-root [data-cmap-view]');
  if (view) requestAnimationFrame(() => cmapRestore(view));
}

/* ---------------- placing a venue on the campus map (venue form) ---------------- */
function cmapPickVal() {
  const g = (id) => str((document.getElementById(id) || {}).value).trim();
  const m = cmapById(g('vn-cm')), x = Number(g('vn-cx')), y = Number(g('vn-cy'));
  return m && g('vn-cx') !== '' && g('vn-cy') !== '' && cmapNum(x, 0, 1) && cmapNum(y, 0, 1) ? { m, x, y } : null;
}
function cmapPickerInner(vid, name, cur = cmapPickVal()) {
  const maps = cmapList();
  const m = cmapById(CMAP.pickTab) || (cur && cur.m) || maps[0];
  const nm = name || str((document.getElementById('vn-name') || {}).value).trim() || 'This venue';
  const pins = cmapVenuesOn(m).filter(v => v.id !== vid).map(v => ({ v, x: v.cx, y: v.cy, cls: 'faint', attrs: 'tabindex="-1" aria-hidden="true"' }));
  if (cur && cur.m.id === m.id) pins.push({ v: { id: 'pick', name: nm, kind: 'campus' }, x: cur.x, y: cur.y, cls: 'drop on', attrs: 'aria-label="This venue’s place on the campus map"' });
  const status = cur
    ? `${ic('check', 13)}<span>Placed on <b>${esc(cur.m.name)}</b>${cur.m.id !== m.id ? ' (another tab)' : ''}.</span> <button type="button" class="link-btn" data-act="cmap-unpick">Take it off the campus map</button>`
    : `<span>Not placed yet.</span>`;
  return cmapTabs(maps, m, 'cmap-ptab') + cmapView(m, { key: 'pick:' + m.id, cls: 'cmap-pick', pins, zoom: true, inAttrs: ' data-cmap-pickarea' })
    + `<div class="cmap-pstatus small" id="vn-cmap-status">${status}</div>`;
}
// The venue form's campus field (n-venues.js venOpenForm). Hidden while the kind is "Outside place".
function cmapPickerField(v, kind) {
  if (!cmapActive()) return '';
  const p = v ? cmapPinOf(v) : null;
  CMAP.pickTab = p ? p.m.id : '';
  const hidden = `<input type="hidden" name="cm" id="vn-cm" value="${p ? esc(p.m.id) : ''}"><input type="hidden" name="cx" id="vn-cx" value="${p ? p.x : ''}"><input type="hidden" name="cy" id="vn-cy" value="${p ? p.y : ''}">`;
  return `<div class="field full" data-cmap-field${kind === 'outside' ? ' hidden' : ''}><span class="label">Place it on the campus map</span>${hidden}
    <div data-cmap-picker data-vid="${esc(v ? v.id : '')}">${cmapPickerInner(v ? v.id : '', v ? v.name : '', p)}</div>
    <span class="help">Click where the room is; click again to move it. Zoom in with + on a floor plan. A room on the campus map needs no map pin or address.</span></div>`;
}
function cmapPickRefresh() {
  const host = document.querySelector('[data-cmap-picker]');
  if (!host) return;
  host.innerHTML = cmapPickerInner(host.dataset.vid || '');
  const view = host.querySelector('[data-cmap-view]');
  if (view) cmapRestore(view);
}
document.addEventListener('click', (e) => {
  const area = e.target && e.target.closest && e.target.closest('[data-cmap-pickarea]');
  if (!area || e.target.closest('.vmap-pin:not(.faint), [data-act]')) return;
  const r = area.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const view = area.closest('[data-cmap-view]'), mid = str(view && view.dataset.cmapView).replace(/^pick:/, '');
  if (!cmapById(mid)) return;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set('vn-cm', mid);
  set('vn-cx', cmapR(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))));
  set('vn-cy', cmapR(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))));
  CMAP.pickTab = mid;
  cmapPickRefresh();
});
// Kind changes: a campus room gets the campus picture; an outside place gets the street map to place its pin.
document.addEventListener('change', (e) => {
  if (!e.target || e.target.id !== 'vn-kind') return;
  const campus = e.target.value !== 'outside';
  const cf = document.querySelector('[data-cmap-field]');
  if (cf) cf.hidden = !campus;
  const gf = document.querySelector('[data-gpick-field]');
  if (!gf || !cf) return;
  gf.hidden = campus;
  const slot = gf.querySelector('[data-gpick]');
  if (!campus && slot && !slot.innerHTML.trim() && typeof vmapPickerHtml === 'function') {
    const form = e.target.closest('form');
    slot.innerHTML = vmapPickerHtml(venList().find(x => x.id === (form && form.dataset.id)) || null);
    try { vmapMountAll(); } catch (err) { console.error('club map', err); }
  }
});
// ven-save (n-venues.js): the campus place from the form, or null.
function cmapFormPin(fd, kind) {
  if (kind === 'outside' || !cmapActive()) return null;
  const m = cmapById(val(fd, 'cm')), xs = val(fd, 'cx'), ys = val(fd, 'cy'), x = Number(xs), y = Number(ys);
  if (!m || xs === '' || ys === '' || !cmapNum(x, 0, 1) || !cmapNum(y, 0, 1)) return null;
  return { cm: m.id, cx: cmapR(x), cy: cmapR(y) };
}

/* ---------------- adding a picture: image or PDF → a smaller WebP/JPEG that fits one document ---------------- */
const CMAP_ERR = {
  type: 'Choose a picture (JPG, PNG or WebP) or a PDF.',
  huge: 'That file is over 40 MB. Choose a smaller one.',
  open: 'That picture couldn’t be opened. Try a JPG or PNG (iPhone HEIC photos may need converting).',
  small: 'That picture is too small to read. Use one at least 400 pixels across.',
  big: 'That picture has too much detail to fit the Hub, even made smaller. Crop it to the part the club uses and try again.',
  pdf: 'That PDF couldn’t be read. Save the map as a picture (JPG or PNG) and choose that instead.',
  pdfpw: 'That PDF is password-protected. Save a copy without the password, or use a picture of the map.',
  lib: 'Couldn’t load the PDF reader. Check the connection, or use a picture (JPG or PNG) instead.',
};
const cmapErr = (code) => Object.assign(new Error(CMAP_ERR[code] || CMAP_ERR.open), { code });
function cmapEncode(src, sw, sh) {
  if (!(sw > 0 && sh > 0)) throw cmapErr('open');
  if (Math.max(sw, sh) < 400) throw cmapErr('small');
  let long = Math.min(CMAP_MAX_PX, Math.max(sw, sh));
  for (let round = 0; round < 6 && long >= 600; round++) {
    const k = long / Math.max(sw, sh), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, w, h);
    for (const q of [0.86, 0.76, 0.66]) {
      let url = '', type = 'image/webp';
      try { url = c.toDataURL('image/webp', q); } catch (_) { throw cmapErr('open'); }
      if (!url.startsWith('data:image/webp')) { url = c.toDataURL('image/jpeg', q); type = 'image/jpeg'; }   // browsers without WebP saving
      const data = url.slice(url.indexOf(',') + 1);
      if (data.length <= CMAP_MAX_CHARS) return { type, data, w, h, bytes: Math.floor(data.length * 3 / 4) };
    }
    long = Math.round(long * 0.8);
  }
  throw cmapErr('big');
}
function cmapLoadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(cmapErr('open')); };
    img.src = url;
  });
}
async function cmapFromPdf(file) {
  if (typeof pdfjsLib === 'undefined') { try { await loadScript(CAL_PDF_URL); } catch (_) { throw cmapErr('lib'); } }
  pdfjsLib.GlobalWorkerOptions.workerSrc = CAL_PDF_WORKER;
  let doc;
  try { doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise; }
  catch (e) { throw cmapErr(e && e.name === 'PasswordException' ? 'pdfpw' : 'pdf'); }
  try {
    const page = await doc.getPage(1);
    const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(8, CMAP_MAX_PX / Math.max(v1.width, v1.height)) });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    return { ...cmapEncode(c, c.width, c.height), pages: doc.numPages };
  } catch (e) { throw e && e.code ? e : cmapErr('pdf'); }
  finally { try { doc.destroy(); } catch (_) { /* fine */ } }
}
async function cmapPrepare(file) {
  const name = str(file.name), type = str(file.type).toLowerCase();
  const pdf = type === 'application/pdf' || /\.pdf$/i.test(name);
  if (!pdf && !/^image\//.test(type) && !/\.(jpe?g|png|gif|webp|bmp|avif|svg)$/i.test(name)) throw cmapErr('type');
  if (file.size > 40 * 1024 * 1024) throw cmapErr('huge');
  if (pdf) return cmapFromPdf(file);
  const img = await cmapLoadImage(file);
  return { ...cmapEncode(img, img.naturalWidth, img.naturalHeight), pages: 0 };
}
function cmapSetPend(r) {
  if (CMAP.pend && CMAP.pend.url) { try { URL.revokeObjectURL(CMAP.pend.url); } catch (_) { /* fine */ } }
  CMAP.pend = r ? { ...r, url: URL.createObjectURL(cmapB64Blob(r.type, r.data)) } : null;
}
async function cmapFileChosen(inp) {
  const file = inp.files && inp.files[0];
  inp.value = '';
  const form = inp.closest('form');
  if (!file || !form) return;
  const prev = form.querySelector('[data-cmap-prev]'), sub = form.querySelector('[type=submit]'), errEl = form.querySelector('[data-err]');
  const before = prev.innerHTML;
  prev.innerHTML = `<p class="small muted cmap-busy"><span class="spinner" style="width:14px;height:14px;border-width:2px"></span> Preparing the picture…</p>`;
  if (errEl) errEl.hidden = true;
  if (sub) sub.disabled = true;
  try {
    const r = await cmapPrepare(file);
    if (!form.isConnected) return;
    cmapSetPend(r);
    prev.innerHTML = `<img class="cmap-prev-img" src="${esc(CMAP.pend.url)}" alt="The new picture"><p class="small muted">${r.w} × ${r.h} pixels · ${cmapKB(r.bytes)}${r.pages > 1 ? ` · page 1 of ${r.pages}` : ''} · ${esc(file.name)}</p>`;
    const nm = form.querySelector('#cm-name');
    if (nm && !nm.value.trim()) nm.value = str(file.name).replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 40);
  } catch (e) {
    if (!form.isConnected) return;
    prev.innerHTML = before;
    formErr(form, e && e.code ? e.message : CMAP_ERR.open);
    if (!(e && e.code)) console.error('campus map picture', e);
  } finally { if (sub && sub.isConnected) sub.disabled = false; }
}
document.addEventListener('change', (e) => { if (e.target && e.target.id === 'cm-file') cmapFileChosen(e.target); });

/* ---------------- Venues page: the Advisor's campus maps ---------------- */
function cmapManageCard() {
  if (!isAdmin()) return '';
  const maps = cmapList();
  const add = maps.length < CMAP_MAX ? `<button class="btn ${maps.length ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="cmap-add">${ic('plus', 15)} Add campus map</button>` : '';
  const rows = maps.map((m, i) => {
    const e = cmapImg(m), n = cmapVenuesOn(m).length;
    return `<div class="li cmap-li" data-cmap-id="${esc(m.id)}"><span class="cmap-thumb">${e.url ? `<img src="${esc(e.url)}" alt="">` : ic('image', 18)}</span>
      <div class="li-main"><div class="li-title">${esc(m.name)}</div><div class="li-sub">${n} venue${n === 1 ? '' : 's'} pinned · ${typeof cwalkSummary === 'function' ? esc(cwalkSummary(m)) + ' · ' : ''}${esc(m.w)} × ${esc(m.h)} pixels · ${esc(cmapKB(m.bytes))}${e.state === 'failed' ? ' · <b>picture missing</b>' : ''}</div></div>
      <div class="li-side"><span class="row-btns">${i ? `<button class="btn btn-ghost btn-icon btn-sm" data-act="cmap-up" data-id="${esc(m.id)}" aria-label="${esc('Move ' + m.name + ' up')}" title="Move up">${ic('cmap-up', 15)}</button>` : ''}
        <button class="btn btn-ghost btn-icon btn-sm" data-act="cmap-full" data-id="${esc(m.id)}" aria-label="${esc('View ' + m.name)}" title="View">${ic('eye', 15)}</button>
        ${typeof cwalkEdit === 'function' ? `<button class="btn btn-ghost btn-icon btn-sm" data-act="cwalk-edit" data-id="${esc(m.id)}" aria-label="${esc('Walkways on ' + m.name)}" title="Walkways: draw the paths, start points and scale">${ic('cwalk', 15)}</button>` : ''}
        <button class="btn btn-ghost btn-icon btn-sm" data-act="cmap-edit" data-id="${esc(m.id)}" aria-label="${esc('Edit ' + m.name)}" title="Rename or replace the picture">${ic('edit', 15)}</button>
        <button class="btn btn-ghost btn-icon btn-sm" data-act="cmap-del" data-id="${esc(m.id)}" aria-label="${esc('Remove ' + m.name)}" title="Remove">${ic('trash', 15)}</button></span></div></div>`;
  }).join('');
  const body = maps.length ? `<div class="list">${rows}</div>`
    : `<div class="card-body"><p class="small" style="color:var(--ink-2);margin:0">Add a picture of the college’s campus map or a floor plan (a photo, an image or a PDF), then edit each campus venue and click where it is. The club map and event pages then show your own map for rooms on campus, and the street map for outside places.</p></div>`;
  return `<div class="card cmap-manage" data-cmap-manage><div class="card-head"><div><h3>Campus maps</h3><div class="sub">${maps.length ? `${maps.length} of ${CMAP_MAX}. The first one opens first.` : 'Your own map for rooms on campus'}</div></div>${add}</div>${body}
    ${maps.length ? `<p class="small muted cmap-foot">Pictures are kept in the Hub but not in the backup file, so keep the originals.</p>` : ''}</div>`;
}
function cmapOpenForm(m) {
  if (!isAdmin()) return toast('Only an Advisor can change the campus maps.', true);
  if (!m && cmapList().length >= CMAP_MAX) return toast(`The Hub holds up to ${CMAP_MAX} campus maps. Remove one first.`, true);
  cmapSetPend(null);
  const n = m ? cmapVenuesOn(m).length : 0;
  const cur = m ? cmapImg(m) : null;
  openModal(`${modalHead(m ? 'Edit campus map' : 'Add a campus map')}
    <form data-form="cmap-save" data-id="${m ? esc(m.id) : ''}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field full"><label for="cm-name">Name<span class="req">*</span></label><input class="input" id="cm-name" name="name" maxlength="40" required value="${esc(m ? m.name : (cmapList().length ? '' : 'Campus'))}" placeholder="e.g. Campus, or Block B, level 2"><span class="help">Shown on its tab when there is more than one map.</span></div>
      <div class="field full"><span class="label">Picture${m ? '' : '<span class="req">*</span>'}</span>
        <div class="cmap-prev" data-cmap-prev>${m && cur && cur.url ? `<img class="cmap-prev-img" src="${esc(cur.url)}" alt="The current picture"><p class="small muted">${esc(m.w)} × ${esc(m.h)} pixels · ${esc(cmapKB(m.bytes))}</p>` : `<p class="small muted">${m ? 'The current picture is kept unless you choose a new one.' : 'No picture chosen yet.'}</p>`}</div>
        <label class="btn btn-ghost btn-sm cmap-file">${ic('upload', 14)} ${m ? 'Replace the picture' : 'Choose a picture or PDF'}<input type="file" id="cm-file" accept="image/*,.pdf,application/pdf" hidden></label>
        <span class="help">A photo or screenshot of the campus map, a floor plan, or a PDF (its first page). It is made smaller to fit the Hub, up to ${CMAP_MAX_PX} pixels across.${n ? ` ${n === 1 ? 'One venue is' : n + ' venues are'} pinned on this map: if a new picture is laid out differently, move ${n === 1 ? 'its pin' : 'their pins'} afterwards.` : ''}${m && typeof cwalkDoc === 'function' && cwalkDoc(m.id) ? ' Its walkways stay where they are on the picture: redraw them if the new picture is laid out differently.' : ''}</span></div>
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${m ? 'Save' : 'Add campus map'}</button></div></form>`,
  { wide: true, onClose: () => cmapSetPend(null) });
}
const cmapStamp = () => ({ updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });
Object.assign(FORMS, {
  async 'cmap-save'(form, fd, btn) {
    if (!isAdmin()) return formErr(form, 'Only an Advisor can change the campus maps.');
    const id = form.dataset.id || '';
    const name = val(fd, 'name').replace(/\s+/g, ' ');
    if (!name) return formErr(form, 'Give the map a name, such as Campus or Block B, level 2.');
    if (name.length > 40) return formErr(form, 'Keep the name to 40 characters.');
    const maps = cmapList(), cur = id ? maps.find(m => m.id === id) : null;
    if (id && !cur) return formErr(form, 'Someone removed this campus map while you were editing. Close this and add it again.');
    if (maps.some(m => m.id !== id && venNorm(m.name) === venNorm(name))) return formErr(form, `There’s already a campus map called “${name}”. Use a different name.`);
    const pic = CMAP.pend;
    if (!cur && !pic) return formErr(form, 'Choose a picture of the campus map or a floor plan first.');
    if (!cur && maps.length >= CMAP_MAX) return formErr(form, `The Hub holds up to ${CMAP_MAX} campus maps. Remove one first.`);
    const st = cmapStamp(), mid = id || Backend.newId('campusMaps');
    const order = cur ? (Number.isInteger(cur.order) ? cur.order : 0) : (maps.length ? Math.max(...maps.map(m => Number.isInteger(m.order) ? m.order : 0)) + 1 : 0);
    const meta = { name, w: pic ? pic.w : cur.w, h: pic ? pic.h : cur.h, order, ver: pic ? st.updatedAt : cur.ver, type: pic ? pic.type : cur.type, bytes: pic ? pic.bytes : (Number(cur.bytes) || 0), ...st };
    const ops = [{ op: 'set', col: 'campusMaps', id: mid, data: meta }];
    if (pic) ops.push({ op: 'set', col: 'campusMapImages', id: mid, data: { type: pic.type, data: pic.data, ver: st.updatedAt, updatedAt: st.updatedAt, updatedBy: st.updatedBy } });
    await withBusy(btn, async () => {
      try {
        await Backend.batch(ops);
        closeModal();
        if (!cur) CMAP.tab = mid;
        toast(cur ? 'Campus map saved' : `${name} added. Now edit each campus venue and click where it is.`);
      } catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
Object.assign(ACTS, {
  'cmap-add': () => cmapOpenForm(null),
  'cmap-edit'(d) { const m = cmapById(d.id); if (!m) return toast('That campus map no longer exists.', true); cmapOpenForm(m); },
  async 'cmap-del'(d) {
    if (!isAdmin()) return toast('Only an Advisor can change the campus maps.', true);
    const m = cmapById(d.id);
    if (!m) return toast('That campus map no longer exists.', true);
    const on = cmapVenuesOn(m);
    if (!(await confirmDialog({ title: `Remove ${m.name}?`, body: `${on.length ? `${on.length === 1 ? 'One venue is' : on.length + ' venues are'} pinned on it (${on.map(v => esc(v.name)).join(', ')}). ${on.length === 1 ? 'It loses that pin' : 'They lose those pins'}: edit ${on.length === 1 ? 'it' : 'them'} afterwards to place ${on.length === 1 ? 'it' : 'them'} on another map. ` : ''}The picture${typeof cwalkDoc === 'function' && cwalkDoc(m.id) ? ' and its walkways are' : ' is'} deleted from the Hub.`, confirm: 'Remove', danger: true }))) return;
    const ops = [{ op: 'delete', col: 'campusMaps', id: m.id }, { op: 'delete', col: 'campusMapImages', id: m.id }];
    if (typeof cwalkDoc === 'function' && cwalkDoc(m.id)) ops.push({ op: 'delete', col: 'campusWalks', id: m.id });
    if (on.length) {
      const ids = new Set(on.map(v => v.id));
      const venues = venList().map(v => { if (!ids.has(v.id)) return v; const { cm, cx, cy, ...rest } = v; return rest; });
      ops.push({ op: 'set', col: 'settings', id: 'venues', data: venDocData(venues) });
    }
    try { await Backend.batch(ops); if (CMAP.tab === m.id) CMAP.tab = ''; toast(`${m.name} removed`); }
    catch (e) { toast(friendlyError(e), true); }
  },
  async 'cmap-up'(d) {
    if (!isAdmin()) return;
    const maps = cmapList(), i = maps.findIndex(m => m.id === d.id);
    if (i < 1) return;
    const next = maps.slice(); [next[i - 1], next[i]] = [next[i], next[i - 1]];
    const st = cmapStamp();
    const ops = next.map((m, k) => (m.order === k ? null : { op: 'update', col: 'campusMaps', id: m.id, data: { order: k, ...st } })).filter(Boolean);
    try { await Backend.batch(ops); } catch (e) { toast(friendlyError(e), true); }
  },
  'cmap-full': (d) => cmapOpenFull(d.id, d.v || ''),
  'cmap-tab'(d) {
    CMAP.tab = d.id || '';
    if (VMAP.focus && !cmapVenuesOn(cmapCur()).some(v => v.id === VMAP.focus)) VMAP.focus = '';
    render();
  },
  'cmap-ptab'(d) { CMAP.pickTab = d.id || ''; cmapPickRefresh(); },
  'cmap-unpick'() { ['vn-cm', 'vn-cx', 'vn-cy'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; }); cmapPickRefresh(); },
  'cmap-retry'(d) { CMAP.img.delete(d.id); render(); const m = cmapById(d.id); if (m) { cmapImg(m); cmapSweep(d.id); } },
  'cmap-z'(d, el) {
    const view = el.closest('[data-cmap-view]');
    if (!view) return;
    const key = view.dataset.cmapView, sc = view.querySelector('.cmap-scroll'), inn = view.querySelector('.cmap-in');
    const z0 = CMAP.zoom[key] || 1, i = Math.max(0, CMAP_ZOOMS.indexOf(z0));
    const z = CMAP_ZOOMS[Math.max(0, Math.min(CMAP_ZOOMS.length - 1, i + (Number(d.d) > 0 ? 1 : -1)))];
    if (z === z0) return;
    const cx = (sc.scrollLeft + sc.clientWidth / 2) / (inn.offsetWidth || 1), cy = (sc.scrollTop + sc.clientHeight / 2) / (inn.offsetHeight || 1);
    CMAP.zoom[key] = z;
    view.style.setProperty('--z', z);
    view.classList.toggle('cmap-fit', z === 1);
    sc.scrollLeft = cx * inn.offsetWidth - sc.clientWidth / 2; sc.scrollTop = cy * inn.offsetHeight - sc.clientHeight / 2;
    CMAP.scroll[key] = { l: sc.scrollLeft, t: sc.scrollTop };
    view.querySelectorAll('[data-act="cmap-z"]').forEach(b => { b.disabled = Number(b.dataset.d) > 0 ? z >= CMAP_ZOOMS[CMAP_ZOOMS.length - 1] : z <= 1; });
  },
});

/* ---------------- demo data: a made-up campus and floor plan (drawn here, not a real college) ---------------- */
const CMAP_DEMO_CAMPUS = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000" font-family="Arial, Helvetica, sans-serif">
<rect width="1600" height="1000" fill="#eef2e6"/>
<g fill="none" stroke="#ffffff" stroke-linecap="round"><path d="M-20 845 H1620" stroke-width="64"/><path d="M780 845 V545 M60 545 H1540" stroke-width="26"/></g>
<path d="M-20 845 H1620" fill="none" stroke="#d8d4c6" stroke-width="3" stroke-dasharray="20 16"/>
<rect x="90" y="600" width="560" height="185" rx="24" fill="#cfe3c2"/><path d="M370 600 V785 M90 692 H650" stroke="#e6f1df" stroke-width="4"/><circle cx="370" cy="692" r="42" fill="none" stroke="#e6f1df" stroke-width="4"/>
<rect x="1100" y="600" width="400" height="185" rx="12" fill="#e2e1e7"/>
<path d="M1150 600 V650 M1200 600 V650 M1250 600 V650 M1300 600 V650 M1350 600 V650 M1400 600 V650 M1450 600 V650 M1150 735 V785 M1200 735 V785 M1250 735 V785 M1300 735 V785 M1350 735 V785 M1400 735 V785 M1450 735 V785" stroke="#ffffff" stroke-width="4"/>
<g fill="#e7e0fb" stroke="#8b7fd6" stroke-width="4"><rect x="90" y="110" width="290" height="390" rx="12"/><rect x="430" y="110" width="290" height="390" rx="12"/><rect x="820" y="110" width="300" height="310" rx="12"/><rect x="1170" y="110" width="320" height="310" rx="12"/></g>
<rect x="830" y="600" width="220" height="185" rx="12" fill="#fbe7d3" stroke="#d99a5b" stroke-width="4"/>
<g font-size="34" font-weight="700" fill="#3c3561" text-anchor="middle"><text x="235" y="165">Block A</text><text x="575" y="165">Main Building</text><text x="970" y="165">Block B</text><text x="1330" y="165">Block C</text><text x="940" y="700" fill="#7a4a1d">Cafeteria</text></g>
<g font-size="28" text-anchor="middle"><text x="370" y="702" fill="#5d6b4f">Field</text><text x="1300" y="702" fill="#5f5d6b">Car park</text><text x="780" y="965" fill="#6f6c7c">Main gate</text></g>
<path d="M780 890 l-18 32 h36 z" fill="#6f6c7c"/>
<text x="1570" y="975" font-size="22" fill="#8a8798" text-anchor="end">Made-up campus for the demo</text>
</svg>`;
const CMAP_DEMO_FLOOR = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="900" viewBox="0 0 1400 900" font-family="Arial, Helvetica, sans-serif">
<rect width="1400" height="900" fill="#fbfaf7"/>
<text x="60" y="56" font-size="30" font-weight="700" fill="#3c3561">Main Building, level 1</text>
<rect x="60" y="80" width="1280" height="720" fill="#ffffff" stroke="#3c3561" stroke-width="8"/>
<rect x="60" y="80" width="720" height="720" fill="#efeafd" stroke="#3c3561" stroke-width="6"/>
<rect x="100" y="120" width="640" height="110" fill="#d9cff8" stroke="#8b7fd6" stroke-width="3"/>
<path d="M150 330 H690 M150 380 H690 M150 430 H690 M150 480 H690 M150 530 H690 M150 580 H690 M150 630 H690 M150 680 H690 M150 730 H690" stroke="#d3caf3" stroke-width="12" stroke-linecap="round"/>
<g fill="#ffffff" stroke="#3c3561" stroke-width="6"><rect x="780" y="80" width="560" height="420" fill="#fff6ea"/><rect x="780" y="500" width="200" height="300" fill="#f3f3f6"/><rect x="980" y="500" width="160" height="300" fill="#f3f3f6"/><rect x="1140" y="500" width="200" height="150" fill="#eaf3fb"/><rect x="1140" y="650" width="200" height="150" fill="#eaf3fb"/></g>
<path d="M780 250 V350" stroke="#ffffff" stroke-width="12"/><path d="M1180 800 H1300" stroke="#fbfaf7" stroke-width="14"/>
<g font-size="30" font-weight="700" fill="#3c3561" text-anchor="middle"><text x="420" y="185">Stage</text><text x="420" y="295">Auditorium</text><text x="1060" y="300">Foyer</text></g>
<g font-size="24" fill="#4d4866" text-anchor="middle"><text x="880" y="655">Control room</text><text x="1060" y="655">Store</text><text x="1240" y="582">Toilets</text><text x="1240" y="732">Lifts</text><text x="1240" y="850">Entrance</text></g>
<text x="1340" y="885" font-size="20" fill="#8a8798" text-anchor="end">Made-up floor plan for the demo</text>
</svg>`;
HOOKS.seed.push((ctx) => {
  const adv = ctx.admins[0], t = ctx.t - 19 * ctx.D;
  [['cmap-campus', 'Campus', CMAP_DEMO_CAMPUS, 1600, 1000, 0], ['cmap-main', 'Main Building, level 1', CMAP_DEMO_FLOOR, 1400, 900, 1]].forEach(([id, name, svg, w, h, order]) => {
    const data = btoa(svg.replace(/\n/g, ''));
    ctx.put('campusMaps', id, { name, w, h, order, ver: t, type: 'image/svg+xml', bytes: svg.length, updatedAt: t, updatedBy: adv.uid, updatedByName: adv.name });
    ctx.put('campusMapImages', id, { type: 'image/svg+xml', data, ver: t, updatedAt: t, updatedBy: adv.uid });
  });
  // Pins for the demo venues (n-venues.js adds the venues first).
  const pins = { 'ven-lounge': ['cmap-campus', 0.1469, 0.4], 'ven-atrium': ['cmap-campus', 0.3594, 0.43], 'ven-music': ['cmap-campus', 0.6063, 0.36], 'ven-lab3': ['cmap-campus', 0.8313, 0.36], 'ven-audi': ['cmap-main', 0.3, 0.6222] };
  const doc = ctx.get('settings', 'venues');
  if (doc && Array.isArray(doc.venues)) ctx.put('settings', 'venues', { ...doc, venues: doc.venues.map(v => (pins[v.id] ? { ...v, cm: pins[v.id][0], cx: pins[v.id][1], cy: pins[v.id][2] } : v)) });
});
