/* =====================================================================
   CLUB MAP (module "ven") — free OpenStreetMap maps, the way a driving app such as Lapan does it: no Google
   key, no billing. The map is MapLibre GL JS (loaded from jsDelivr on first use) drawing OpenFreeMap tiles
   in light colours, with the Hub's own pins for every venue. The Advisor places a pin by tapping the map,
   dragging the pin or searching for the place (Photon, OpenStreetMap data).
   Route: from the viewer's location (or a point they tap) to the venue, drawn on the map with the time and
   distance (OSRM, by car or on foot), then Google Maps or Waze for turn-by-turn. A campus room without a pin
   of its own goes to the campus location (settings/venues.campus, n-venues.js). The viewer's location is used
   only on this device for that route (sent to the route service as two numbers) and is never saved.
   Demo mode never contacts these services: it draws a sketch of the same pins.
   ===================================================================== */
const VMAP_VER = '5.24.0';
const VMAP_JS = `https://cdn.jsdelivr.net/npm/maplibre-gl@${VMAP_VER}/dist/maplibre-gl.js`;
const VMAP_CSS = `https://cdn.jsdelivr.net/npm/maplibre-gl@${VMAP_VER}/dist/maplibre-gl.css`;
const VMAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
// OSRM: the OpenStreetMap community servers (car, foot), then the OSRM demo server for cars.
const VMAP_ROUTERS = {
  car: ['https://routing.openstreetmap.de/routed-car/route/v1/driving/', 'https://router.project-osrm.org/route/v1/driving/'],
  foot: ['https://routing.openstreetmap.de/routed-foot/route/v1/driving/'],
};
const VMAP_SEARCH = 'https://photon.komoot.io/api/';
const VMAP_MODES = { car: ['Car', 'by car', 'driving'], foot: ['Walk', 'on foot', 'walking'] };
const VMAP_DEFAULT = { lat: 5.2765, lng: 100.4321 };   // only when nothing has a pin yet: zoom in and tap
const VMAP_FILTERS = { all: 'All', campus: 'On campus', outside: 'Outside' };
// Map state lives here (not in S): the map objects must survive the app's re-renders.
const VMAP = { state: 'idle', err: '', promise: null, inst: new Map(), filter: 'all', focus: '', panTo: '', route: null, search: {} };
Object.assign(ICONS, { 'ven-search': '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>' });
const vmapRound = (x) => Math.round(x * 1e6) / 1e6;
const vmapPinned = () => venList().filter(venHasPin);

/* ---------------- loading MapLibre (live Hub only) ---------------- */
const vmapLive = () => venLive() || window.__vmapTestLive === true;   // the test flag lets tests use the map without Firebase
const vmapStyle = () => window.__vmapStyle || VMAP_STYLE;            // tests give a small style of their own (no tiles)
function vmapLoad() {
  if (VMAP.state === 'ready') return Promise.resolve();
  if (VMAP.promise) return VMAP.promise;
  VMAP.state = 'loading';
  if (!document.querySelector('link[data-vmap-css]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = VMAP_CSS; l.dataset.vmapCss = '1'; document.head.appendChild(l);
  }
  VMAP.promise = (window.maplibregl ? Promise.resolve() : loadScript(VMAP_JS))
    .then(() => { if (!window.maplibregl || !window.maplibregl.Map) throw new Error('lib'); VMAP.state = 'ready'; scheduleRender(); setTimeout(vmapMountAll, 0); })
    .catch((e) => { VMAP.state = 'failed'; VMAP.err = 'load'; VMAP.promise = null; console.error('club map', e); scheduleRender(); vmapFailModal(); });
  return VMAP.promise;
}
const vmapErrText = () => VMAP.err === 'webgl'
  ? 'This browser can’t draw the map (WebGL is off). The Route, Google Maps and Waze buttons still work.'
  : 'The map couldn’t load. Check the connection and reload the page. The Google Maps and Waze buttons still work.';
// Pop-ups aren't re-rendered with the page: say so in any map box there when the map can't load.
function vmapFailModal() {
  document.querySelectorAll('#modal-root [data-vmap-host]').forEach(h => { h.innerHTML = `<div class="vmap-empty small">${esc(vmapErrText())}</div>`; });
}

/* ---------------- pins (the Hub's own markers) ---------------- */
function vmapPinHtml(v) {
  const icon = v.kind === 'outside' ? 'ven-map' : v.kind === 'site' ? 'grad' : v.kind === 'start' ? 'user' : 'music';
  return `<span class="vmap-lbl">${esc(v.name)}</span><span class="vmap-dot">${ic(icon, 14)}</span>`;
}
const vmapPinCls = (v, o = {}) => `vmap-pin ${v.kind === 'outside' ? 'out' : ''} ${v.kind === 'site' ? 'site' : ''} ${v.kind === 'start' ? 'start' : ''} ${o.drop ? 'drop' : ''} ${o.on ? 'on' : ''} ${o.faint ? 'faint' : ''}`;
function vmapMarker(v, o = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'vmap-mk';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = vmapPinCls(v, o);
  b.innerHTML = vmapPinHtml(v);
  b.setAttribute('aria-label', o.drop ? 'Pin for this place: drag it, or tap the map' : 'Show ' + v.name);
  if (o.faint || o.still) { b.tabIndex = -1; wrap.classList.add('still'); }
  if (v.id) b.dataset.vmapPin = v.id;
  if (o.onClick) b.addEventListener('click', (e) => { e.stopPropagation(); o.onClick(v); });
  wrap.appendChild(b);
  const mk = new window.maplibregl.Marker({ element: wrap, anchor: 'bottom', draggable: !!o.draggable }).setLngLat([v.lng, v.lat]);
  mk.v = v; mk.btn = b;
  return mk;
}

/* ---------------- one map per place on screen, kept across re-renders ---------------- */
function vmapMake(key, host, o) {
  const L = window.maplibregl;
  const el = document.createElement('div');
  el.className = 'vmap-canvas';
  host.querySelectorAll('.vmap-empty').forEach(x => x.remove());
  host.appendChild(el);
  let map;
  try {
    map = new L.Map({ container: el, style: vmapStyle(), center: [o.center.lng, o.center.lat], zoom: o.zoom || 15,
      attributionControl: { compact: true }, cooperativeGestures: !!o.coop, dragRotate: false, pitchWithRotate: false, touchPitch: false });
  } catch (e) {
    el.remove(); console.warn('club map: no WebGL', e);   // the browser's doing, not the Hub's
    VMAP.state = 'failed'; VMAP.err = 'webgl'; scheduleRender(); vmapFailModal();
    return null;
  }
  if (map.touchZoomRotate && map.touchZoomRotate.disableRotation) map.touchZoomRotate.disableRotation();
  map.addControl(new L.NavigationControl({ showCompass: false }), 'top-right');
  const inst = { key, el, map, pins: [], sig: '', loaded: false, onLoad: [] };
  map.on('load', () => { inst.loaded = true; inst.onLoad.splice(0).forEach(f => { try { f(); } catch (e) { console.error('club map', e); } }); });
  map.on('error', (e) => console.warn('map', e && e.error ? e.error.message : e));
  VMAP.inst.set(key, inst);
  // Keep at most 8 maps: drop ones no longer on the page.
  if (VMAP.inst.size > 8) [...VMAP.inst.keys()].filter(k => k !== key && !document.contains(VMAP.inst.get(k).el)).slice(0, VMAP.inst.size - 8).forEach(k => { try { VMAP.inst.get(k).map.remove(); } catch (_) { /* gone */ } VMAP.inst.delete(k); });
  return inst;
}
const vmapWhenLoaded = (inst, f) => (inst.loaded ? f() : inst.onLoad.push(f));
function vmapAttach(inst, h) {
  h.querySelectorAll('.vmap-empty').forEach(x => x.remove());
  if (inst.el.parentNode !== h) h.appendChild(inst.el);
  inst.map.resize();
}
function vmapGet(key, h, o) {
  const inst = VMAP.inst.get(key);
  if (inst) { vmapAttach(inst, h); return inst; }
  return vmapMake(key, h, o);
}
function vmapSetPins(inst, list, o = {}) {
  const sig = list.map(v => `${v.id}:${v.lat},${v.lng}:${v.name}:${v.kind}`).join('|') + (o.faint ? ':f' : '');
  if (sig === inst.sig) return false;
  inst.pins.forEach(p => p.remove());
  inst.pins = list.map(v => vmapMarker(v, { onClick: o.onClick, faint: o.faint, still: v.kind === 'site' || v.kind === 'start' }).addTo(inst.map));
  inst.sig = sig;
  return true;
}
function vmapFit(inst, list) {
  if (!list.length) return;
  if (list.length === 1) { inst.map.jumpTo({ center: [list[0].lng, list[0].lat], zoom: 16 }); return; }
  const b = new window.maplibregl.LngLatBounds();
  list.forEach(v => b.extend([v.lng, v.lat]));
  inst.map.fitBounds(b, { padding: 56, maxZoom: 17, duration: 0 });
}
function vmapCentre(list = vmapPinned()) {
  if (!list.length) { const s = venCampusSite(); return s ? { lat: s.lat, lng: s.lng } : { ...VMAP_DEFAULT }; }
  return { lat: list.reduce((a, v) => a + v.lat, 0) / list.length, lng: list.reduce((a, v) => a + v.lng, 0) / list.length };
}
// The campus location as a pin (not a venue): shown with the outside places, and as the end of a campus room's route.
const vmapSitePin = () => { const s = venCampusSite(); return s ? { id: '__campus', name: s.label, kind: 'site', lat: s.lat, lng: s.lng } : null; };

// With a campus map (n3-campusmap.js) the club map has two views: On campus (the picture, rooms placed on it) and
// Outside (the map, outside places with a pin). Without one: All | On campus | Outside, all on the map.
const vmapCampus = () => typeof cmapActive === 'function' && cmapActive();
function vmapFilterNow() {
  if (vmapCampus()) return VMAP.filter === 'outside' ? 'outside' : 'campus';
  return VMAP_FILTERS[VMAP.filter] ? VMAP.filter : 'all';
}
function vmapClubList() {
  const f = vmapFilterNow();
  if (vmapCampus()) return f === 'outside' ? vmapPinned().filter(v => v.kind === 'outside') : venList().filter(v => cmapPinOf(v));
  return vmapPinned().filter(v => f === 'all' || (v.kind === 'outside' ? 'outside' : 'campus') === f);
}
const vmapShowSite = () => vmapFilterNow() !== 'campus' && !!vmapSitePin();

// After every render (and when a pop-up with a map opens): put each map into its place on the page.
function vmapMountAll() {
  const hosts = [...document.querySelectorAll('[data-vmap-host]')];
  if (!hosts.length || !vmapLive()) return;
  if (VMAP.state !== 'ready') { if (VMAP.state === 'idle') vmapLoad(); return; }
  hosts.forEach(h => {
    try {
      const kind = h.dataset.vmapHost;
      if (kind === 'club') vmapMountClub(h);
      else if (kind === 'card') vmapMountCard(h);
      else if (kind === 'pick') vmapMountPicker(h);
      else if (kind === 'route') vmapMountRoute(h);
    } catch (e) { console.error('club map', e); }
  });
}
function vmapMountClub(h) {
  const list = vmapClubList().filter(venHasPin), site = vmapShowSite() ? vmapSitePin() : null;
  const inst = vmapGet('club', h, { center: vmapCentre(list), zoom: 15, coop: true }); if (!inst) return;
  const all = site ? [...list, site] : list;
  if (vmapSetPins(inst, all, { onClick: (v) => { if (v.kind === 'site') return; VMAP.focus = v.id; VMAP.panTo = ''; render(); } })) vmapFit(inst, all);
  inst.pins.forEach(p => p.btn.classList.toggle('on', p.v.id === VMAP.focus));
  if (VMAP.panTo) {
    const v = list.find(x => x.id === VMAP.panTo);
    if (v) inst.map.easeTo({ center: [v.lng, v.lat], zoom: Math.max(inst.map.getZoom(), 16), duration: 300 });
    VMAP.panTo = '';
  }
}
function vmapMountCard(h) {
  const v = venList().find(x => x.id === h.dataset.vid); const t = v && venTarget(v);
  if (!t) return;
  const key = `card:${v.id}:${t.lat},${t.lng}`;
  const inst = vmapGet(key, h, { center: t, zoom: 16, coop: true }); if (!inst) return;
  if (vmapSetPins(inst, [{ id: v.id, name: t.site ? `${v.name} (${t.label})` : v.name, kind: t.site ? 'site' : v.kind, lat: t.lat, lng: t.lng }])) vmapFit(inst, [t]);
  inst.pins.forEach(p => p.btn.classList.add('on'));
}

/* ---------------- placing a pin: venue form (#vn-pin) and campus location (#vs-pin) ---------------- */
function vmapPickValue(inputId = 'vn-pin') { const r = venParsePin((document.getElementById(inputId) || {}).value); return r.kind === 'pin' ? r : null; }
function vmapSetPickInput(lat, lng, inputId = 'vn-pin') {
  const inp = document.getElementById(inputId); if (!inp) return;
  inp.value = `${vmapRound(lat)}, ${vmapRound(lng)}`;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
}
function vmapMountPicker(h) {
  const inputId = h.dataset.pinInput || 'vn-pin', cur = vmapPickValue(inputId);
  const key = 'pick:' + inputId;
  const others = inputId === 'vn-pin' ? vmapPinned().filter(v => v.id !== (h.dataset.vid || '')) : [];
  const site = inputId === 'vn-pin' ? vmapSitePin() : null;
  const centre = cur || (others.length ? vmapCentre(others) : site || VMAP_DEFAULT);
  let inst = VMAP.inst.get(key);
  if (!inst || inst.el.parentNode !== h) {
    const fresh = !inst;
    inst = vmapGet(key, h, { center: centre, zoom: cur ? 17 : 15 }); if (!inst) return;
    if (fresh) inst.map.on('click', (e) => { if (e && e.lngLat) vmapSetPickInput(e.lngLat.lat, e.lngLat.lng, inst.inputId); });
    inst.inputId = inputId;
    if (inst.drop) { inst.drop.remove(); inst.drop = null; }
    inst.map.jumpTo({ center: [centre.lng, centre.lat], zoom: cur ? 17 : 15 });
  }
  vmapSetPins(inst, site ? [...others, site] : others, { faint: true });
  vmapPickDraw(inst, cur, h.dataset.pinName);
}
// The pin being placed: draggable; dropping it fills the field.
function vmapPickDraw(inst, cur, name) {
  if (!cur) { if (inst.drop) { inst.drop.remove(); inst.drop = null; } return; }
  if (inst.drop) { inst.drop.setLngLat([cur.lng, cur.lat]); return; }
  const isSite = inst.inputId === 'vs-pin';
  const label = str(name || (document.getElementById(isSite ? 'vs-label' : 'vn-name') || {}).value).trim() || (isSite ? 'Campus' : 'This venue');
  inst.drop = vmapMarker({ id: 'pick', name: label, kind: isSite ? 'site' : 'campus', lat: cur.lat, lng: cur.lng }, { drop: true, on: true, draggable: true }).addTo(inst.map);
  inst.drop.on('dragend', () => { const ll = inst.drop.getLngLat(); vmapSetPickInput(ll.lat, ll.lng, inst.inputId); });
}
// The pin field changed (search result, pasted link, typed coordinates, a tap or a drag): move the pin.
function vmapPickerSync(inputId = 'vn-pin') {
  const h = document.querySelector(`[data-vmap-host="pick"][data-pin-input="${inputId}"]`);
  if (h && vmapLive()) {
    const inst = VMAP.inst.get('pick:' + inputId), cur = vmapPickValue(inputId);
    if (!inst || VMAP.state !== 'ready') return vmapMountAll();
    vmapPickDraw(inst, cur);
    if (cur) inst.map.easeTo({ center: [cur.lng, cur.lat], duration: 250 });
    return;
  }
  const sk = document.querySelector(`[data-vmap-pickarea][data-pin-input="${inputId}"]`);
  if (sk) sk.outerHTML = vmapSketch(inputId === 'vn-pin' ? vmapPinned().filter(v => v.id !== (sk.dataset.vid || '')) : [], { pick: vmapPickValue(inputId), vid: sk.dataset.vid || '', h: 240, inputId, pickName: sk.dataset.pinName || '', site: inputId === 'vn-pin' ? vmapSitePin() : null });
}
document.addEventListener('input', (e) => { if (e.target && (e.target.id === 'vn-pin' || e.target.id === 'vs-pin')) vmapPickerSync(e.target.id); });
// The map to place a pin: the live map, or the sketch in demo mode.
function vmapPickerHtml(v, o = {}) {
  const inputId = o.inputId || 'vn-pin';
  const cur = o.cur !== undefined ? o.cur : v && venHasPin(v) ? { lat: v.lat, lng: v.lng } : null;
  const name = o.name || (v ? v.name : '');
  if (!vmapLive()) return vmapSketch(inputId === 'vn-pin' ? vmapPinned().filter(x => !v || x.id !== v.id) : [], { pick: cur, vid: v ? v.id : '', h: 240, pickName: name, inputId, site: inputId === 'vn-pin' ? vmapSitePin() : null });
  if (VMAP.state === 'failed') return `<p class="small muted">${esc(vmapErrText())} Paste a link or coordinates above instead.</p>`;
  return `<div class="vmap vmap-pick" data-vmap-host="pick" data-pin-input="${esc(inputId)}" data-pin-name="${esc(name)}" data-vid="${esc(v ? v.id : '')}">${VMAP.state === 'ready' ? '' : '<div class="vmap-empty small">Loading the map…</div>'}</div>`;
}

/* ---------------- finding a place by name (Photon, OpenStreetMap data) ---------------- */
function vmapSearchHtml(inputId, o = {}) {
  return `<div class="vmap-search" data-vmap-search="${esc(inputId)}"><input class="input" type="search" id="${esc(inputId)}-q" maxlength="120" autocomplete="off" value="${esc(o.value || '')}" placeholder="${esc(o.placeholder || 'Search for a place, e.g. Dewan Batu Kawan')}" aria-label="${esc(o.label || 'Search for a place')}">
    <button type="button" class="btn btn-ghost" data-act="vmap-search" data-for="${esc(inputId)}">${ic('ven-search', 15)} Search</button></div>
    <div class="vmap-results" data-vmap-results="${esc(inputId)}" aria-live="polite"></div>`;
}
function vmapAddr(pr) {
  return [pr.housenumber && pr.street ? `${pr.housenumber} ${pr.street}` : pr.street, pr.district || pr.locality, pr.city || pr.county, pr.postcode, pr.state]
    .filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(', ');
}
async function vmapSearch(inputId) {
  const q = str((document.getElementById(inputId + '-q') || {}).value).trim();
  const box = document.querySelector(`[data-vmap-results="${inputId}"]`); if (!box) return;
  if (q.length < 2) { box.innerHTML = '<p class="small muted">Type at least two letters.</p>'; return; }
  if (!vmapLive()) { box.innerHTML = `<p class="small muted">Demo mode doesn’t search online${inputId === 'vr-start' ? '' : ': tap the sketch instead'}.</p>`; return; }
  box.innerHTML = '<p class="small muted">Searching…</p>';
  const near = vmapPickValue(inputId) || venCampusSite() || VMAP_DEFAULT;
  try {
    const r = await fetch(`${VMAP_SEARCH}?q=${encodeURIComponent(q)}&limit=6&lang=en&lat=${near.lat}&lon=${near.lng}`);
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    const list = arr(j && j.features).filter(f => f && f.geometry && Array.isArray(f.geometry.coordinates)).slice(0, 6).map(f => {
      const pr = f.properties || {}, [lng, lat] = f.geometry.coordinates;
      return { name: str(pr.name || pr.street || q).slice(0, 120), addr: vmapAddr(pr).slice(0, 200), lat: vmapRound(Number(lat)), lng: vmapRound(Number(lng)) };
    }).filter(x => Number.isFinite(x.lat) && Number.isFinite(x.lng));
    VMAP.search[inputId] = list;
    box.innerHTML = list.length ? `<div class="list vmap-res-list">${list.map((x, i) => `<button type="button" class="li vmap-res" data-act="vmap-search-use" data-for="${esc(inputId)}" data-i="${i}"><span class="role-ic">${ic('pin', 15)}</span><span class="li-main"><span class="li-title">${esc(x.name)}</span>${x.addr ? `<span class="li-sub">${esc(x.addr)}</span>` : ''}</span></button>`).join('')}</div><p class="small muted" style="margin:6px 0 0">Search by Photon · © OpenStreetMap contributors</p>`
      : `<p class="small muted">Nothing found. Try another name${inputId === 'vr-start' ? ' or a nearby town' : ''}, or tap the map.</p>`;
  } catch (e) {
    console.warn('place search', e);
    box.innerHTML = '<p class="small muted">The search couldn’t be reached. Tap the map, or paste a link or coordinates instead.</p>';
  }
}
document.addEventListener('keydown', (e) => {
  const el = e.target;
  if (e.key !== 'Enter' || !el || !el.id || !/-q$/.test(el.id) || !el.closest('[data-vmap-search]')) return;
  e.preventDefault(); vmapSearch(el.id.slice(0, -2));
});

/* ---------------- demo sketch: the same pins without any map service ---------------- */
// Equirectangular projection fitted to the pins. data-vb keeps it so a tap can be turned back into coordinates.
function vmapFrame(pts, W, H) {
  const pad = 46;
  const lats = pts.map(p => p.lat), lngs = pts.map(p => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const mid = (minLat + maxLat) / 2, k = Math.cos(mid * Math.PI / 180);
  const spanLat = Math.max(maxLat - minLat, 0.0016), spanLng = Math.max((maxLng - minLng) * k, 0.0016);
  const sc = Math.min((W - 2 * pad) / spanLng, (H - 2 * pad) / spanLat);
  const cLat = (minLat + maxLat) / 2, cLng = (minLng + maxLng) / 2;
  return { W, H, sc, k, cLat, cLng };
}
const vmapXY = (f, lat, lng) => ({ x: f.W / 2 + (lng - f.cLng) * f.k * f.sc, y: f.H / 2 - (lat - f.cLat) * f.sc });
function vmapSketch(list, o = {}) {
  const W = 640, H = o.h || 300, picking = o.pick !== undefined;
  const pts = list.filter(venHasPin);
  const site = o.site || null, start = o.start || null;
  const all = [...pts, ...(o.pick ? [o.pick] : []), ...(site ? [site] : []), ...(start ? [start] : [])];
  const cls = `vmap vmap-sketch ${o.club ? 'vmap-club' : ''} ${picking ? 'vmap-pick' : ''} ${o.cls || ''}`;
  const attrs = picking ? ` data-vmap-pickarea data-pin-input="${esc(o.inputId || 'vn-pin')}" data-pin-name="${esc(o.pickName || '')}" data-vid="${esc(o.vid || '')}"` : '';
  const note = `<span class="vmap-note">${esc(o.note || 'Demo sketch: the live Hub draws this on the OpenStreetMap map')}</span>`;
  if (!all.length) {
    const f0 = vmapFrame([VMAP_DEFAULT], W, H);
    return `<div class="${cls}"${attrs} data-vb="${esc(JSON.stringify(f0))}" style="height:${H}px"><div class="vmap-empty small">${picking ? 'Tap to drop the pin' : esc(o.empty || 'No venue has a pin yet')}</div>${note}</div>`;
  }
  const f = vmapFrame(all, W, H);
  const at = (v) => { const p = vmapXY(f, v.lat, v.lng); return `left:${(p.x / W * 100).toFixed(2)}%;top:${(p.y / H * 100).toFixed(2)}%`; };
  const pin = (v, extra, act) => `<button type="button" class="${vmapPinCls(v)} ${extra}" style="${at(v)}" ${act ? `data-act="vmap-focus" data-id="${esc(v.id)}"` : 'tabindex="-1"'} aria-label="${esc('Show ' + v.name)}">${vmapPinHtml(v)}</button>`;
  const line = start && o.line ? (() => { const a = vmapXY(f, start.lat, start.lng), b = vmapXY(f, o.line.lat, o.line.lng); return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="vmap-sk-route"/>`; })() : '';
  return `<div class="${cls}"${attrs} data-vb="${esc(JSON.stringify(f))}" style="height:${H}px">
    <svg class="vmap-sk-bg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${H * 0.62} C ${W * 0.3} ${H * 0.55}, ${W * 0.55} ${H * 0.78}, ${W} ${H * 0.66}" class="vmap-sk-road"/><path d="M${W * 0.34} 0 L ${W * 0.4} ${H}" class="vmap-sk-road thin"/>${line}</svg>
    ${pts.map(v => pin(v, `${picking ? 'faint' : ''} ${v.id === o.focus ? 'on' : ''}`, o.club)).join('')}
    ${site ? pin(site, `${picking ? 'faint' : ''} ${o.siteOn ? 'on' : ''}`, false) : ''}
    ${start ? pin(start, 'on', false) : ''}
    ${o.pick ? pin({ id: 'pick', name: o.pickName || (o.inputId === 'vs-pin' ? 'Campus' : 'This venue'), kind: o.inputId === 'vs-pin' ? 'site' : 'campus', lat: o.pick.lat, lng: o.pick.lng }, 'drop on', false) : ''}
    ${note}</div>`;
}
// Demo picker: a tap on the sketch becomes coordinates.
document.addEventListener('click', (e) => {
  const area = e.target && e.target.closest && e.target.closest('[data-vmap-pickarea]');
  if (!area || e.target.closest('.vmap-pin:not(.faint)')) return;
  let f; try { f = JSON.parse(area.dataset.vb); } catch (_) { return; }
  const r = area.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width * f.W, y = (e.clientY - r.top) / r.height * f.H;
  vmapSetPickInput(f.cLat - (y - f.H / 2) / f.sc, f.cLng + (x - f.W / 2) / (f.k * f.sc), area.dataset.pinInput || 'vn-pin');
});

/* ---------------- the route (like a driving app: from where I am to the venue) ---------------- */
function vmapRouteOpen(vid, obj) {
  const v = obj || venList().find(x => x.id === vid);
  if (!v) return toast('That venue no longer exists.', true);
  const t = venTarget(v);
  VMAP.route = { vid: v.id, v, mode: 'car', from: null, res: null, err: '', busy: '', picking: false, dest: t, geo: t ? 'ok' : !str(v.address).trim() ? 'none' : vmapLive() ? 'todo' : 'demo' };
  openModal(`${modalHead('Route to ' + esc(v.name))}<div class="modal-body vmap-route-body" data-vmap-routebox><div data-route-top>${vmapRouteTop()}</div>${t ? vmapRouteMapHtml() : ''}<p class="small muted vmap-route-foot">${vmapLive() ? 'Your location is used only to draw this route, on this device, and isn’t saved. The Hub shows the shortest of the routes found; times are without live traffic. Map © OpenStreetMap contributors · OpenFreeMap; route by OSRM.' : 'Demo mode: no map or route service is contacted.'}</p></div>`,
    { wide: true, noFocus: true, onClose: () => { VMAP.route = null; } });
  vmapMountAll();
  if (VMAP.route.geo === 'todo' && vmapLive()) vmapGeocodeDest(v);
}
function vmapRouteMapHtml() {
  const R = VMAP.route; if (!R) return '';
  if (!vmapLive()) return `<div data-route-sketch>${vmapRouteSketch()}</div>`;
  if (VMAP.state === 'failed') return `<div class="vmap vmap-route"><div class="vmap-empty small">${esc(vmapErrText())}</div></div>`;
  return `<div class="vmap vmap-route" data-vmap-host="route">${VMAP.state === 'ready' ? '' : '<div class="vmap-empty small">Loading the map…</div>'}</div>`;
}
function vmapRouteSketch() {
  const R = VMAP.route, d = R && R.dest; if (!d) return '';
  const end = { id: 'dest', name: d.site ? d.label : (R.v || {}).name || 'Venue', kind: d.site ? 'site' : 'outside', lat: d.lat, lng: d.lng };
  return vmapSketch([], { h: 260, site: end, siteOn: true, start: R.from ? { id: 'start', name: 'Start', kind: 'start', lat: R.from.lat, lng: R.from.lng } : null, line: d, cls: 'vmap-route', note: 'Demo sketch: the live Hub draws the road route here' });
}
const vmapGmUrl = (R) => `https://www.google.com/maps/dir/?api=1${R.from ? `&origin=${R.from.lat},${R.from.lng}` : ''}&destination=${R.dest.lat},${R.dest.lng}&travelmode=${VMAP_MODES[R.mode][2]}`;
const vmapWazeUrl = (d) => `https://waze.com/ul?ll=${d.lat},${d.lng}&navigate=yes&zoom=17`;
const vmapFmtTime = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`; };
const vmapFmtDist = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);
function vmapRouteTop() {
  const R = VMAP.route; if (!R) return '';
  const v = R.v || {};
  const c = typeof cmapPinOf === 'function' ? cmapPinOf(v) : null;
  const walk = typeof cwalkFor === 'function' && cwalkFor(v);
  const where = R.dest && R.dest.site ? `<p class="small" style="margin:0;color:var(--ink-2)">${ic('grad', 14)} Goes to the campus (${esc(R.dest.label)}).${walk ? ` <button type="button" class="link-btn" data-act="cwalk-open" data-v="${esc(v.id)}">Then walk to ${esc(v.name)} on the campus map</button>` : c ? ` <button type="button" class="link-btn" data-act="cmap-full" data-id="${esc(c.m.id)}" data-v="${esc(v.id)}">Where ${esc(v.name)} is on campus</button>` : ''}</p>`
    : R.dest && R.dest.guessed ? `<p class="small muted" style="margin:0">Found from the address: check the pin is in the right place.</p>` : '';
  if (!R.dest) {
    const msg = R.geo === 'todo' || R.geo === 'busy' ? 'Finding the address on the map…' : R.geo === 'none' ? 'This venue has no map pin or address yet.' : R.geo === 'demo' ? 'Demo mode doesn’t look addresses up on the map.' : 'The address couldn’t be found on the map.';
    const q = str(v.address).trim() || str(v.name);
    return `<div class="notice">${ic('info', 17)}<div>${esc(msg)}${q && R.geo !== 'todo' && R.geo !== 'busy' ? ' Google Maps and Waze can still look it up.' : ''}${isAdmin() && R.geo !== 'todo' && R.geo !== 'busy' ? ' Edit the venue to place its pin.' : ''}</div></div>
      ${q ? `<div class="ven-btns" style="margin-top:10px">${venExtBtn(venDirUrl(q), 'Google Maps', 'external', 'btn-primary')}${venExtBtn(`https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`, 'Waze', 'external')}</div>` : ''}`;
  }
  const seg = `<div class="seg" role="group" aria-label="Travel by">${Object.entries(VMAP_MODES).map(([k, m]) => `<button type="button" class="${R.mode === k ? 'on' : ''}" data-act="vmap-route-mode" data-m="${k}" aria-pressed="${R.mode === k}">${m[0]}</button>`).join('')}</div>`;
  const from = `<div class="row row-wrap" style="gap:8px">
      <button type="button" class="btn ${R.from && R.from.me ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="vmap-route-me">${ic('pin', 14)} ${R.from && R.from.me ? 'Update my location' : 'From my location'}</button>
      <button type="button" class="btn ${R.picking ? 'btn-subtle' : 'btn-ghost'} btn-sm" data-act="vmap-route-pick" aria-pressed="${!!R.picking}">${ic('flag', 14)} ${R.picking ? 'Tap the map for the start…' : 'Choose start on the map'}</button></div>`;
  // Or type where you start (a town, a road, a building): for computers that can't tell where they are.
  const typed = `<div class="vmap-start">${vmapSearchHtml('vr-start', { value: R.q || '', placeholder: 'Or type where you start, e.g. Bukit Mertajam', label: 'Where you start' })}</div>`;
  const sum = R.busy ? `<div class="vmap-route-sum small muted">${esc(R.busy)}</div>`
    : R.err ? `<div class="notice">${ic('alert', 17)}<div>${esc(R.err)}${R.errMore ? `<div class="small muted" style="margin-top:4px">The browser said: ${esc(R.errMore)}</div>` : ''}</div></div>`
    : R.res ? `<div class="vmap-route-sum" data-route-sum><b>${esc(vmapFmtTime(R.res.duration))}</b><span>${esc(VMAP_MODES[R.mode][1])} · ${esc(vmapFmtDist(R.res.distance))}</span><span class="small muted">${R.from && R.from.me ? 'from your location' : R.from && R.from.label ? 'from ' + esc(R.from.label) : 'from the point you chose'}</span></div>`
    : R.from && !vmapLive() ? `<div class="vmap-route-sum small muted">Demo mode: the live Hub shows the road route here with the time and distance.</div>`
    : `<div class="vmap-route-sum small muted">Choose where you start: your location, or a point on the map.</div>`;
  const btns = `<div class="ven-btns">${venExtBtn(vmapGmUrl(R), 'Google Maps', 'external', 'btn-primary')}${venExtBtn(vmapWazeUrl(R.dest), 'Waze', 'external')}</div>`;
  return `<div class="stack" style="gap:10px">${where}<div class="row row-wrap" style="gap:10px;align-items:center">${seg}${from}</div>${typed}${sum}${btns}</div>`;
}
function vmapRouteRefresh() {
  const top = document.querySelector('#modal-root [data-route-top]'); if (!top || !VMAP.route) return;
  top.innerHTML = vmapRouteTop();
  const sk = document.querySelector('#modal-root [data-route-sketch]'); if (sk) sk.innerHTML = vmapRouteSketch();
  const inst = VMAP.inst.get('route'); if (inst && VMAP.route.dest && document.contains(inst.el)) vmapRouteDraw(inst);
}
function vmapMountRoute(h) {
  const R = VMAP.route; if (!R || !R.dest) return;
  const fresh = !VMAP.inst.get('route');
  const inst = vmapGet('route', h, { center: R.dest, zoom: 15 }); if (!inst) return;
  if (fresh) inst.map.on('click', (e) => { const r = VMAP.route; if (!r || !r.picking || !e || !e.lngLat) return; r.picking = false; r.from = { lat: vmapRound(e.lngLat.lat), lng: vmapRound(e.lngLat.lng), me: false }; vmapRouteGo(); });
  if (inst.forRoute !== R) { inst.forRoute = R; inst.fitted = ''; inst.map.jumpTo({ center: [R.dest.lng, R.dest.lat], zoom: 15 }); }
  vmapRouteDraw(inst);
}
// Markers for the start and the end, and the route line (a GeoJSON source added once the style has loaded).
function vmapRouteDraw(inst) {
  const R = VMAP.route; if (!R || !R.dest) return;
  const v = R.v || {};
  const end = { id: 'dest', name: R.dest.site ? R.dest.label : v.name || 'Venue', kind: R.dest.site ? 'site' : v.kind || 'outside', lat: R.dest.lat, lng: R.dest.lng };
  const pts = [end, ...(R.from ? [{ id: 'start', name: R.from.me ? 'You' : 'Start', kind: 'start', lat: R.from.lat, lng: R.from.lng }] : [])];
  if (vmapSetPins(inst, pts)) inst.pins.forEach(p => p.btn.classList.add('on'));
  vmapWhenLoaded(inst, () => {
    const map = inst.map, data = { type: 'FeatureCollection', features: R.res ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: R.res.coords } }] : [] };
    if (map.getSource('route')) map.getSource('route').setData(data);
    else {
      map.addSource('route', { type: 'geojson', data });
      map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9 } });
      map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#5B3FD9', 'line-width': 5 } });
    }
    const fitKey = R.res ? R.res.key : R.from ? `pts:${R.from.lat},${R.from.lng}` : '';
    if (fitKey && inst.fitted !== fitKey) {
      inst.fitted = fitKey;
      const b = new window.maplibregl.LngLatBounds();
      (R.res ? R.res.coords : pts.map(p => [p.lng, p.lat])).forEach(c => b.extend(c));
      map.fitBounds(b, { padding: 56, maxZoom: 17, duration: 0 });
    }
  });
}
async function vmapRouteFetch(from, to, mode) {
  let lastErr = null;
  for (const base of VMAP_ROUTERS[mode] || VMAP_ROUTERS.car) {
    try {
      const r = await fetch(`${base}${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&alternatives=3&steps=false`);
      if (r.status === 400) { const j = await r.json().catch(() => ({})); return { none: true, code: j.code }; }
      if (!r.ok) throw new Error('http ' + r.status);
      const j = await r.json();
      // The shortest of the routes offered (the service puts the fastest first).
      const all = j && j.code === 'Ok' ? arr(j.routes).filter(x => x && x.geometry && arr(x.geometry.coordinates).length && Number.isFinite(Number(x.distance))) : [];
      if (!all.length) return { none: true, code: j && j.code };
      const rt = all.reduce((a, b) => (num(b.distance) < num(a.distance) ? b : a));
      return { coords: rt.geometry.coordinates, duration: num(rt.duration), distance: num(rt.distance), count: all.length, key: `${from.lat},${from.lng}>${to.lat},${to.lng}:${mode}` };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('route');
}
async function vmapRouteGo() {
  const R = VMAP.route; if (!R || !R.dest || !R.from) { vmapRouteRefresh(); return; }
  if (!vmapLive()) { R.res = null; R.err = ''; R.busy = ''; vmapRouteRefresh(); return; }
  R.busy = 'Finding the route…'; R.err = ''; R.res = null; vmapRouteRefresh();
  const ask = `${R.from.lat},${R.from.lng}:${R.mode}:${R.vid}`; R.ask = ask;
  try {
    const res = await vmapRouteFetch(R.from, R.dest, R.mode);
    if (VMAP.route !== R || R.ask !== ask) return;
    R.busy = '';
    if (res.none) { R.res = null; R.err = 'No road route was found between those points. Try another start, or Google Maps or Waze.'; }
    else { R.res = res; R.err = ''; }
  } catch (e) {
    if (VMAP.route !== R || R.ask !== ask) return;
    console.warn('route', e);
    R.busy = ''; R.res = null; R.err = 'The route service couldn’t be reached. Google Maps and Waze below still work.';
  }
  vmapRouteRefresh();
}
async function vmapGeocodeDest(v) {
  const R = VMAP.route; if (!R) return;
  R.geo = 'busy'; vmapRouteRefresh();
  try {
    const near = venCampusSite() || VMAP_DEFAULT;
    const r = await fetch(`${VMAP_SEARCH}?q=${encodeURIComponent(str(v.address).trim())}&limit=1&lang=en&lat=${near.lat}&lon=${near.lng}`);
    const j = r.ok ? await r.json() : null;
    const f = j && arr(j.features)[0];
    if (VMAP.route !== R) return;
    if (f && f.geometry && Array.isArray(f.geometry.coordinates)) {
      R.dest = { lat: vmapRound(Number(f.geometry.coordinates[1])), lng: vmapRound(Number(f.geometry.coordinates[0])), label: v.name, site: false, guessed: true };
      R.geo = 'ok';
      const box = document.querySelector('#modal-root [data-vmap-routebox]');
      if (box && !box.querySelector('.vmap-route')) box.querySelector('[data-route-top]').insertAdjacentHTML('afterend', vmapRouteMapHtml());
      vmapMountAll();
    } else R.geo = 'failed';
  } catch (e) { if (VMAP.route === R) R.geo = 'failed'; console.warn('address search', e); }
  vmapRouteRefresh();
}
// What to say when the browser can't give a position (code 2: unavailable, 3: too slow). A computer usually gets it
// from the operating system's location service, which is often off on work PCs; a phone from its GPS.
function vmapGeoHelp(code) {
  const ua = navigator.userAgent || '';
  const phone = /Android|iPhone|iPad|Mobile/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);
  const then = ' Or type where you start, or choose it on the map.';
  if (code === 1) return 'Location is off for the Hub. Allow it for this site in the browser (the icon next to the web address).' + then;
  const slow = code === 3 ? 'Finding your location took too long. ' : '';
  if (phone) return `${slow || 'Your location couldn’t be found. '}Turn on Location (GPS) on the phone and try again, or step outside or near a window.${then}`;
  if (/Windows/.test(ua)) return `${slow}This computer couldn’t work out where it is. In Windows Settings → Privacy & security → Location, turn on Location services and “Let desktop apps access your location”, then try again. A college-managed PC may have it turned off.${then}`;
  if (/Macintosh|Mac OS/.test(ua)) return `${slow}This Mac couldn’t work out where it is. In System Settings → Privacy & Security → Location Services, turn it on for this browser, then try again.${then}`;
  return `${slow || 'Your location couldn’t be found just now. '}Check that the device’s location service is on, then try again.${then}`;
}
function vmapRouteMe() {
  const R = VMAP.route; if (!R) return;
  if (!navigator.geolocation) { R.err = 'This browser can’t share your location. Type where you start, or choose it on the map.'; R.errMore = ''; return vmapRouteRefresh(); }
  R.busy = 'Finding where you are…'; R.err = ''; R.errMore = ''; R.picking = false; vmapRouteRefresh();
  const got = (pos) => {
    if (VMAP.route !== R) return;
    R.from = { lat: vmapRound(pos.coords.latitude), lng: vmapRound(pos.coords.longitude), me: true };
    vmapRouteGo();
  };
  const failed = (err, again) => {
    if (VMAP.route !== R) return;
    const code = err && err.code;
    console.warn('location', code, err && err.message);
    // One more go for "unavailable" or "too slow": GPS allowed, a longer wait, an older position is fine.
    if (code !== 1 && !again) {
      R.busy = 'Still looking for where you are…'; vmapRouteRefresh();
      return navigator.geolocation.getCurrentPosition(got, (e) => failed(e, true), { enableHighAccuracy: true, timeout: 20000, maximumAge: 600000 });
    }
    R.busy = '';
    R.err = vmapGeoHelp(code);
    R.errMore = code === 1 ? '' : str(err && err.message).trim().slice(0, 160);
    vmapRouteRefresh();
  };
  navigator.geolocation.getCurrentPosition(got, (e) => failed(e, false), { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 });
}
// Remember what is typed in "where you start" (the pop-up's top part is redrawn when the route changes).
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'vr-start-q' && VMAP.route) VMAP.route.q = e.target.value; });

/* ---------------- what the pages show ---------------- */
// Buttons for a venue: Route (in the Hub), then Google Maps and Waze for turn-by-turn.
function vmapGoBtns(v, o = {}) {
  const t = venTarget(v), q = venQuery(v);
  if (!t && !str(v.address).trim()) return '';
  const route = `<button class="btn ${o.primary === false ? 'btn-ghost' : 'btn-primary'} btn-sm" data-act="vmap-route" data-id="${esc(v.id)}">${ic('ven-dir', 14)} Route</button>`;
  const gm = venExtBtn(t ? `https://www.google.com/maps/dir/?api=1&destination=${t.lat},${t.lng}` : venDirUrl(q), 'Google Maps', 'external');
  const wz = venExtBtn(t ? vmapWazeUrl(t) : `https://waze.com/ul?q=${encodeURIComponent(q)}&navigate=yes`, 'Waze', 'external');
  return route + gm + wz;
}
// The map box on an event or meeting card: the campus picture for a room placed on it, else the map with its pin.
function vmapCardBox(v) {
  const campus = typeof cmapCardBox === 'function' ? cmapCardBox(v) : null;
  if (campus) return campus;
  const t = venTarget(v);
  if (!t) return null;                       // address only: the Route button finds it
  if (!vmapLive()) return vmapSketch([], { h: 240, site: { id: v.id, name: t.site ? `${v.name} (${t.label})` : v.name, kind: t.site ? 'site' : v.kind, lat: t.lat, lng: t.lng }, siteOn: true });
  if (VMAP.state === 'failed') return null;
  return `<div class="vmap" data-vmap-host="card" data-vid="${esc(v.id)}">${VMAP.state === 'ready' ? '' : '<div class="vmap-empty small">Loading the map…</div>'}</div>`;
}
// The map part of the club card (or the demo sketch), for the given venues.
function vmapMapBox(list, none) {
  const site = vmapShowSite() ? vmapSitePin() : null;
  if (!vmapLive()) return `<div class="vmap-wrap">${vmapSketch(list, { club: true, focus: VMAP.focus, h: 360, empty: none, site })}</div>`;
  if (VMAP.state === 'failed') return `<div class="card-body"><div class="notice">${ic('alert', 17)}<div>${esc(vmapErrText())}</div></div></div>`;
  return `<div class="vmap-wrap"><div class="vmap vmap-club" data-vmap-host="club">${VMAP.state === 'ready' ? '' : '<div class="vmap-empty small">Loading the map…</div>'}</div></div>`;
}
// Under the club map: the chosen venue (tips, route, edit), or a hint (plain text).
function vmapInfoHtml(f, hint = '') {
  if (!f) return hint ? `<div class="vmap-info small muted">${esc(hint)}</div>` : '';
  const cp = typeof cmapPinOf === 'function' ? cmapPinOf(f) : null;
  return `<div class="vmap-info"><div class="vmap-info-h"><span class="role-ic">${ic(f.kind === 'outside' ? 'ven-map' : 'pin', 16)}</span><div style="min-width:0"><b>${esc(f.name)}</b><div class="small muted">${esc(venDescribe(f))}</div></div>
      <button class="btn btn-ghost btn-icon btn-sm" data-act="vmap-focus" data-id="" aria-label="Close">${ic('x', 15)}</button></div>
      ${f.tips ? `<div class="ven-tips small">${ic('info', 13)}<span>${esc(f.tips)}</span></div>` : ''}
      <div class="ven-btns">${vmapGoBtns(f)}${typeof cwalkBtn === 'function' ? cwalkBtn(f) : ''}${cp ? `<button class="btn btn-subtle btn-sm" data-act="cmap-full" data-id="${esc(cp.m.id)}" data-v="${esc(f.id)}">${ic('cmap-full', 14)} Full size</button>` : ''}${isAdmin() ? `<button class="btn btn-subtle btn-sm" data-act="ven-edit" data-id="${esc(f.id)}">${ic('edit', 14)} Edit</button>` : ''}</div></div>`;
}
function vmapClubCard() {
  if (vmapCampus()) return cmapClubCard();
  const pinned = vmapPinned(), unpinned = venList().filter(v => !venTarget(v)).length;
  const list = vmapClubList(), filter = vmapFilterNow();
  const seg = `<div class="seg vmap-seg" role="group" aria-label="Which venues">${Object.entries(VMAP_FILTERS).map(([k, l]) => `<button class="${filter === k ? 'on' : ''}" data-act="vmap-filter" data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}</div>`;
  const none = filter === 'outside' ? 'No outside venue has a map pin yet.' : 'No campus venue has a map pin yet.';
  const box = pinned.length || vmapSitePin() ? vmapMapBox(list, none) : `<div class="card-body"><p class="small muted">No venue has a map pin yet. Set the campus location, or edit a venue and tap the map to place its pin.</p></div>`;
  const f = list.find(v => v.id === VMAP.focus) || null;
  const info = f ? vmapInfoHtml(f) : pinned.length ? vmapInfoHtml(null, list.length ? 'Tap a pin to see the venue, its tips and the route.' : none) : '';
  return `<div class="card vmap-card"><div class="card-head"><div><h3>Club map</h3><div class="sub">${pinned.length} venue${pinned.length === 1 ? '' : 's'} on the map${unpinned ? ` · ${unpinned} found by address only` : ''}</div></div>${pinned.length ? seg : ''}</div>${box}${info}</div>`;
}
Object.assign(ACTS, {
  'vmap-filter'(d) { VMAP.filter = VMAP_FILTERS[d.f] ? d.f : 'all'; if (!vmapClubList().some(v => v.id === VMAP.focus)) VMAP.focus = ''; render(); },
  'vmap-focus'(d) {
    VMAP.focus = d.id || ''; VMAP.panTo = d.id || '';
    const v = venList().find(x => x.id === d.id);
    if (v && vmapCampus()) cmapFocus(v);
    else if (v && !vmapClubList().some(x => x.id === v.id)) VMAP.filter = 'all';
    render();
    if (d.id) { const card = document.querySelector('.vmap-card'); if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  },
  'vmap-route': (d) => vmapRouteOpen(d.id),
  'vmap-route-mode'(d) { const R = VMAP.route; if (!R || !VMAP_MODES[d.m] || R.mode === d.m) return; R.mode = d.m; R.res = null; if (R.from) vmapRouteGo(); else vmapRouteRefresh(); },
  'vmap-route-me': () => vmapRouteMe(),
  'vmap-route-pick'() {
    const R = VMAP.route; if (!R) return;
    if (!vmapLive()) { R.err = 'Demo mode: on the live Hub you tap the map to choose the start.'; return vmapRouteRefresh(); }
    R.picking = !R.picking; R.err = ''; vmapRouteRefresh();
  },
  'vmap-search': (d) => vmapSearch(d.for),
  'vmap-search-use'(d) {
    const x = arr(VMAP.search[d.for])[Number(d.i)]; if (!x) return;
    if (d.for === 'vr-start') {   // the route's start, typed
      const R = VMAP.route; if (!R) return;
      R.from = { lat: x.lat, lng: x.lng, me: false, label: x.name }; R.picking = false; R.q = x.name;
      return vmapRouteGo();
    }
    vmapSetPickInput(x.lat, x.lng, d.for);
    // An outside venue with no address yet takes the one found.
    const addr = d.for === 'vn-pin' ? document.getElementById('vn-addr') : null;
    if (addr && !addr.value.trim() && x.addr) addr.value = x.addr.slice(0, 200);
    const box = document.querySelector(`[data-vmap-results="${d.for}"]`); if (box) box.innerHTML = `<p class="small">${ic('check', 13)} Pin placed at <b>${esc(x.name)}</b>. Drag it to fine-tune.</p>`;
  },
});
