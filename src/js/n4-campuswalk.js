/* =====================================================================
   CAMPUS WALKS (module "ven") — walking routes on the college's own campus map pictures.
   An Advisor draws the walkways on each campus map once: tap along a corridor or path, and tap a point or
   line already there to join paths. They mark named start points (Main gate, Car park…) and set the scale
   (two points and the real distance between them). The Hub then finds the shortest way along the walkways
   from a start point to a room placed on that picture (Dijkstra on the walkway network; each end walks
   straight to the nearest spot on a walkway), draws it on the picture and gives the distance and walking time.
   One picture at a time: a route stays on the picture where the room is placed.
   Data: campusWalks/{mapId} = { p: [x0, y0, x1, y1, …] (0–1 across and down the picture), e: [a0, b0, a1, b1, …]
         (point numbers, one line each), g: [{ n, x, y }] (start points, ≤ 12), scale?: { ax, ay, bx, by, m },
         updatedAt, updatedBy, updatedByName }   (staff read, Advisors write: src/rules/69-campusmaps.rules)
   ===================================================================== */
const CWALK_MAXP = 800, CWALK_MAXE = 1600, CWALK_MAXG = 12;
const CWALK_SPEED = 1.25;          // metres a second: an easy walk, about 75 m a minute
const CWALK_TOOLS = { draw: 'Draw paths', start: 'Start points', scale: 'Scale', fix: 'Fix' };
// ed: the walkways being drawn (kept if the pop-up is closed unsaved); start: the start point chosen per map.
const CWALK = { ed: null, start: {}, cache: new Map() };
Object.assign(ICONS, {
  cwalk: '<path d="M7.5 3C9 3 9.7 4.7 9.7 6.6S9 10 7.5 10 5.3 8.5 5.3 6.6 6 3 7.5 3z"/><path d="M5.8 12.5h3.4l-.3 2.7a1.7 1.7 0 0 1-3.4 0z"/><path d="M16.5 8c1.5 0 2.2 1.7 2.2 3.6s-.7 3.4-2.2 3.4-2.2-1.5-2.2-3.4S15 8 16.5 8z"/><path d="M14.8 17.5h3.4l-.3 2.7a1.7 1.7 0 0 1-3.4 0z"/>',
});

/* ---------------- data ---------------- */
HOOKS.data.campusWalks = () => [];
HOOKS.watch.push(({ w, me }) => {
  if (me.type === 'crew') return;          // crew pages have no venue cards
  w('campusWalks', 'campusWalks', undefined, { quiet: true });
});
const cwalkNum = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;
const cwalkClamp = (n) => cmapR(Math.min(1, Math.max(0, n)));
function cwalkDoc(mapId) { return arr(S.data.campusWalks).find(d => d && d.id === mapId) || null; }
// A saved document, checked: { p: [{ x, y } | null], e: [[a, b]], g: [{ n, x, y }], scale | null }. Bad entries are left out.
function cwalkParse(d) {
  const p = [], e = [], g = [], seen = new Set();
  const fp = arr(d && d.p), fe = arr(d && d.e);
  for (let i = 0; i + 1 < fp.length && p.length < CWALK_MAXP; i += 2) p.push(cwalkNum(fp[i]) && cwalkNum(fp[i + 1]) ? { x: fp[i], y: fp[i + 1] } : null);
  for (let i = 0; i + 1 < fe.length && e.length < CWALK_MAXE; i += 2) {
    const a = fe[i], b = fe[i + 1];
    if (!Number.isInteger(a) || !Number.isInteger(b) || a === b || !p[a] || !p[b]) continue;
    const k = Math.min(a, b) + ',' + Math.max(a, b);
    if (!seen.has(k)) { seen.add(k); e.push([a, b]); }
  }
  arr(d && d.g).slice(0, CWALK_MAXG).forEach(s => { if (s && cwalkNum(s.x) && cwalkNum(s.y)) g.push({ n: str(s.n).trim().slice(0, 40) || 'Start point', x: s.x, y: s.y }); });
  const sc = d && d.scale;
  const scale = sc && ['ax', 'ay', 'bx', 'by'].every(k => cwalkNum(sc[k])) && typeof sc.m === 'number' && sc.m > 0 && sc.m <= 100000 ? { ax: sc.ax, ay: sc.ay, bx: sc.bx, by: sc.by, m: sc.m } : null;
  return { p, e, g, scale };
}
// Distance in pixels of the picture (so a wide picture isn't squashed).
const cwalkPx = (m, a, b) => Math.hypot((a.x - b.x) * m.w, (a.y - b.y) * m.h);
// The walkways of a campus map, ready for routes (cached until they or the picture change), or null.
function cwalkOf(m) {
  const d = m && cwalkDoc(m.id);
  if (!d) return null;
  const key = `${d.updatedAt}:${m.w}x${m.h}`, c = CWALK.cache.get(m.id);
  if (c && c.key === key) return c;
  const w = cwalkParse(d);
  const px = w.scale ? cwalkPx(m, { x: w.scale.ax, y: w.scale.ay }, { x: w.scale.bx, y: w.scale.by }) : 0;
  const r = { key, m, ...w, mpp: px > 0 ? w.scale.m / px : 0, ok: w.e.length > 0 };
  CWALK.cache.set(m.id, r);
  return r;
}
function cwalkSummary(m) {
  const wk = cwalkOf(m);
  if (!wk || !wk.ok) return 'no walkways yet';
  return `walkways drawn, ${wk.g.length} start point${wk.g.length === 1 ? '' : 's'}${wk.mpp ? '' : ', no scale'}`;
}

/* ---------------- the shortest way along the walkways ---------------- */
// From s to t (both 0–1 on the picture): each end walks straight to the nearest spot on the nearest walkway, then the
// walkways are followed (Dijkstra). → { pts: [{ x, y }], px, m } | { none: true } (not joined) | null (no walkways)
function cwalkRoute(wk, s, t) {
  if (!wk || !wk.ok) return null;
  const m = wk.m, P = wk.p;
  const near = (q) => {
    let best = null;
    wk.e.forEach(([a, b], ei) => {
      const ax = P[a].x * m.w, ay = P[a].y * m.h, dx = P[b].x * m.w - ax, dy = P[b].y * m.h - ay, L2 = dx * dx + dy * dy;
      const qx = q.x * m.w, qy = q.y * m.h;
      const u = L2 ? Math.max(0, Math.min(1, ((qx - ax) * dx + (qy - ay) * dy) / L2)) : 0;
      const x = ax + u * dx, y = ay + u * dy, d = Math.hypot(qx - x, qy - y);
      if (!best || d < best.d) best = { ei, u, d, x: x / m.w, y: y / m.h };
    });
    return best;
  };
  const ns = near(s), nt = near(t);
  // The network: the walkway points, then the two spots; a line with a spot on it is split there.
  const nodes = P.slice(), iS = nodes.push({ x: ns.x, y: ns.y }) - 1, iT = nodes.push({ x: nt.x, y: nt.y }) - 1;
  const adj = nodes.map(() => []);
  const link = (a, b) => { const w = cwalkPx(m, nodes[a], nodes[b]); adj[a].push([b, w]); adj[b].push([a, w]); };
  wk.e.forEach(([a, b], ei) => {
    const on = [[ns, iS], [nt, iT]].filter(([n]) => n.ei === ei).sort((x, y) => x[0].u - y[0].u);
    let prev = a;
    on.forEach(([, i]) => { link(prev, i); prev = i; });
    link(prev, b);
  });
  const n = nodes.length, dist = new Array(n).fill(Infinity), from = new Array(n).fill(-1), done = new Array(n).fill(false);
  dist[iS] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === iT) break;
    done[u] = true;
    for (const [v, w] of adj[u]) if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; from[v] = u; }
  }
  if (dist[iT] === Infinity) return { none: true };
  const chain = [];
  for (let i = iT; i >= 0; i = from[i]) chain.unshift({ x: nodes[i].x, y: nodes[i].y });
  const px = ns.d + dist[iT] + nt.d;
  const pts = [{ x: s.x, y: s.y }, ...chain, { x: t.x, y: t.y }].filter((q, i, a) => !i || Math.abs(q.x - a[i - 1].x) > 1e-6 || Math.abs(q.y - a[i - 1].y) > 1e-6);
  return { pts, px, m: wk.mpp ? px * wk.mpp : 0 };
}
const cwalkDist = (metres) => (metres < 1000 ? `${Math.max(5, Math.round(metres / 5) * 5)} m` : `${(metres / 1000).toFixed(1)} km`);
const cwalkMins = (metres) => Math.max(1, Math.round(metres / CWALK_SPEED / 60));
// The route as a line over the picture (the picture's own pixels, stretched with it).
function cwalkSvg(m, pts) {
  const d = pts.map((q, i) => `${i ? 'L' : 'M'}${(q.x * m.w).toFixed(1)} ${(q.y * m.h).toFixed(1)}`).join(' ');
  return `<svg class="cwalk-svg" viewBox="0 0 ${m.w} ${m.h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" class="cwalk-casing"/><path d="${d}" class="cwalk-line"/></svg>`;
}

/* ---------------- Walk here (for everyone) ---------------- */
// A walking route needs the room on a campus map, walkways on that map and a start point.
function cwalkFor(v) {
  const p = typeof cmapPinOf === 'function' ? cmapPinOf(v) : null;
  if (!p) return null;
  const wk = cwalkOf(p.m);
  return wk && wk.ok && wk.g.length ? { p, wk } : null;
}
function cwalkBtn(v, cls = 'btn-ghost') {
  return v && cwalkFor(v) ? `<button class="btn ${cls} btn-sm" data-act="cwalk-open" data-v="${esc(v.id)}" aria-label="${esc('Walk to ' + v.name + ' on the campus map')}">${ic('cwalk', 14)} Walk here</button>` : '';
}
function cwalkOpen(vid, gi) {
  const v = venList().find(x => x.id === vid);
  if (!v) return toast('That venue no longer exists.', true);
  const f = cwalkFor(v);
  if (!f) return toast('There’s no walking route to this room on the campus map yet.', true);
  const { p, wk } = f, m = p.m;
  let i = gi !== undefined ? Number(gi) : CWALK.start[m.id];
  if (!(Number.isInteger(i) && i >= 0 && i < wk.g.length)) i = 0;
  CWALK.start[m.id] = i;
  const st = wk.g[i], r = cwalkRoute(wk, st, { x: p.x, y: p.y });
  const key = 'walk:' + m.id;
  const from = wk.g.length > 1
    ? `<div class="cwalk-from" role="group" aria-label="Start from"><span class="small muted">From</span>${wk.g.map((g, k) => `<button type="button" class="btn ${k === i ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="cwalk-open" data-v="${esc(v.id)}" data-g="${k}" aria-pressed="${k === i}">${esc(g.n)}</button>`).join('')}</div>`
    : '';
  const sum = r && r.none
    ? `<div class="notice">${ic('alert', 17)}<div>No walkway joins ${esc(st.n)} and ${esc(v.name)} yet.${isAdmin() ? ' Join the paths under Venues → Campus maps → Walkways.' : ' An Advisor can join the paths.'}</div></div>`
    : r.m ? `<div class="vmap-route-sum" data-walk-sum><b>${esc(cwalkDist(r.m))}</b><span>about ${cwalkMins(r.m)} min walk</span><span class="small muted">from ${esc(st.n)}, the shortest way</span></div>`
    : `<div class="vmap-route-sum" data-walk-sum><b>Shortest way</b><span class="small muted">from ${esc(st.n)}${isAdmin() ? '. Set the scale in Walkways to show metres and minutes.' : ''}</span></div>`;
  const pins = [{ v: { id: 'start', name: st.n, kind: 'start' }, x: st.x, y: st.y, cls: 'on start', attrs: 'tabindex="-1" aria-hidden="true"' },
    { v, x: p.x, y: p.y, cls: 'on', attrs: 'tabindex="-1" aria-hidden="true"' }];
  // Zoomed in: start centred on the route.
  if ((CMAP.zoom[key] || 1) > 1 && r && r.pts) { const xs = r.pts.map(q => q.x), ys = r.pts.map(q => q.y); CMAP.center[key] = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }; }
  openModal(`${modalHead('Walk to ' + esc(v.name))}<div class="modal-body cwalk-body"><div class="stack" style="gap:10px">${from}${sum}
      ${cmapView(m, { key, cls: 'cmap-lb cwalk-view', pins, zoom: true, layer: r && r.pts ? cwalkSvg(m, r.pts) : '', note: m.name })}
      <p class="small muted" style="margin:0">The shortest way along the walkways drawn on the campus map${wk.mpp ? ', at an easy walking pace' : ''}. ${v.place ? `${esc(v.name)}: ${esc(v.place)}.` : ''}</p></div></div>`,
    { xwide: true, noFocus: true });
  const view = document.querySelector('#modal-root [data-cmap-view]');
  if (view) requestAnimationFrame(() => cmapRestore(view));
}

/* ---------------- drawing the walkways (Advisor) ---------------- */
// Editable copy: points without gaps, lines as pairs.
function cwalkEditable(w) {
  const map = new Map(), p = [];
  w.p.forEach((q, i) => { if (q && w.e.some(([a, b]) => a === i || b === i)) { map.set(i, p.length); p.push({ x: q.x, y: q.y }); } });
  return { p, e: w.e.map(([a, b]) => [map.get(a), map.get(b)]), g: w.g.map(s => ({ ...s })), scale: w.scale ? { ...w.scale } : null };
}
const cwalkSnap = (E) => JSON.stringify({ p: E.p, e: E.e, g: E.g, scale: E.scale, last: E.last });
function cwalkPush(E) { E.undo.push(cwalkSnap(E)); if (E.undo.length > 60) E.undo.shift(); E.dirty = true; }
function cwalkEdit(mapId, fresh) {
  if (!isAdmin()) return toast('Only an Advisor can draw the walkways.', true);
  const m = cmapById(mapId);
  if (!m) return toast('That campus map no longer exists.', true);
  const d = cwalkDoc(m.id);
  const keep = !fresh && CWALK.ed && CWALK.ed.mapId === m.id && CWALK.ed.dirty;
  if (!keep) CWALK.ed = { mapId: m.id, ...cwalkEditable(cwalkParse(d)), tool: 'draw', last: -1, sel: null, scaleNext: 'a', undo: [], dirty: false, base: d ? d.updatedAt || 0 : 0 };
  const E = CWALK.ed;
  E.sel = null; E.last = -1;
  const draft = keep ? `<div class="notice info">${ic('info', 17)}<div>These are your unsaved walkways from before. <button type="button" class="link-btn" data-act="cwalk-discard" data-id="${esc(m.id)}">Start again from the saved ones</button></div></div>` : '';
  openModal(`${modalHead('Walkways: ' + esc(m.name))}<div class="modal-body cwalk-ed-body"><div class="stack" style="gap:10px">${draft}
      <div class="cwalk-bar" data-cwalk-bar>${cwalkBar()}</div>
      <div class="cwalk-help small" data-cwalk-help>${cwalkHelp(m)}</div>
      ${cmapView(m, { key: 'wed:' + m.id, cls: 'cmap-lb cwalk-ed', zoom: true, inAttrs: ' data-cwalk-area', layer: `<div class="cwalk-layer" data-cwalk-layer>${cwalkLayer(m)}</div>` })}
      <div class="small muted" data-cwalk-count>${cwalkCount(m)}</div>
      <div class="form-error" data-cwalk-err hidden></div></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="cwalk-clear" style="margin-right:auto">Clear all</button><button type="button" class="btn btn-ghost" data-act="close-modal">Close</button><button type="button" class="btn btn-primary" data-act="cwalk-save">Save walkways</button></div>`,
  { xwide: true, noFocus: true });
  const view = document.querySelector('#modal-root [data-cmap-view]');
  if (view) requestAnimationFrame(() => cmapRestore(view));
}
function cwalkBar() {
  const E = CWALK.ed;
  return `<div class="seg cwalk-tools" role="group" aria-label="Tool">${Object.entries(CWALK_TOOLS).map(([k, l]) => `<button type="button" class="${E.tool === k ? 'on' : ''}" data-act="cwalk-tool" data-t="${k}" aria-pressed="${E.tool === k}">${l}</button>`).join('')}</div>
    <button type="button" class="btn btn-ghost btn-sm" data-act="cwalk-undo"${E.undo.length ? '' : ' disabled'}>${ic('undo', 14)} Undo</button>`;
}
function cwalkHelp(m) {
  const E = CWALK.ed, sel = E.sel;
  if (E.tool === 'draw') {
    return `<p>Tap along a corridor or path: each tap adds a point joined to the last one. Tap a point or a line that’s already there to join the paths at that spot. Draw them through doors and corridors the way people really walk, and up to each room’s pin.</p>
      <div class="row row-wrap" style="gap:8px;align-items:center"><span class="cwalk-state">${E.last >= 0 ? `${ic('pen', 13)} Drawing a path: tap the next point.` : 'Tap where a path starts.'}</span>${E.last >= 0 ? '<button type="button" class="btn btn-ghost btn-sm" data-act="cwalk-end">End path</button>' : ''}</div>`;
  }
  if (E.tool === 'start') {
    const g = sel && sel.k === 'g' ? E.g[sel.i] : null;
    return `<p>Tap where people start walking, such as the main gate, the car park or the bus stop, and name it. Tap a start point to rename or remove it. Up to ${CWALK_MAXG}.</p>
      ${g ? `<div class="row row-wrap" style="gap:8px;align-items:center"><label for="cw-gname" class="small"><b>Name</b></label><input class="input cwalk-name" id="cw-gname" maxlength="40" value="${esc(g.n)}" placeholder="e.g. Main gate"><button type="button" class="btn btn-ghost btn-sm" data-act="cwalk-gdel">${ic('trash', 14)} Remove</button></div>` : `<span class="cwalk-state">${E.g.length ? E.g.map(s => esc(s.n || 'Start point')).join(' · ') : 'No start point yet.'}</span>`}`;
  }
  if (E.tool === 'scale') {
    const s = E.scale, both = s && cwalkNum(s.bx);
    const px = both ? Math.round(cwalkPx(m, { x: s.ax, y: s.ay }, { x: s.bx, y: s.by })) : 0;
    return `<p>Tap two points whose real distance you know, such as both ends of a building or a path you have paced out, then type the distance between them. Routes then show metres and walking minutes.</p>
      <div class="row row-wrap" style="gap:8px;align-items:center"><span class="cwalk-state">${!s ? 'Tap the first point (A).' : !both ? 'Now tap the second point (B).' : `A to B: ${px} pixels on the picture.`}</span>
      ${both ? `<label for="cw-metres" class="small"><b>Real distance</b></label><input class="input cwalk-metres" id="cw-metres" type="number" min="1" max="100000" step="any" inputmode="decimal" value="${s.m || ''}" placeholder="metres"><span class="small">m</span>` : ''}
      ${s ? '<button type="button" class="btn btn-ghost btn-sm" data-act="cwalk-scale-clear">Remove the scale</button>' : ''}</div>`;
  }
  const what = sel && sel.k === 'p' ? (sel.move ? `${ic('pin', 13)} Tap where this point should go.` : 'Point selected.') : sel && sel.k === 'e' ? 'Line selected.' : 'Tap a point or a line to select it.';
  return `<p>Fix mistakes: select a point to move or remove it (with its lines), or a line to remove it. Undo takes back the last change.</p>
    <div class="row row-wrap" style="gap:8px;align-items:center"><span class="cwalk-state">${what}</span>
    ${sel && sel.k === 'p' && !sel.move ? '<button type="button" class="btn btn-ghost btn-sm" data-act="cwalk-move">Move it</button><button type="button" class="btn btn-ghost btn-sm" data-act="cwalk-pdel">' + ic('trash', 14) + ' Remove point</button>' : ''}
    ${sel && sel.k === 'e' ? '<button type="button" class="btn btn-ghost btn-sm" data-act="cwalk-edel">' + ic('trash', 14) + ' Remove line</button>' : ''}</div>`;
}
function cwalkLayer(m) {
  const E = CWALK.ed, W = m.w, H = m.h, sel = E.sel || {};
  const at = (q) => `left:${(q.x * 100).toFixed(3)}%;top:${(q.y * 100).toFixed(3)}%`;
  const ln = (a, b, cls) => `<line x1="${(a.x * W).toFixed(1)}" y1="${(a.y * H).toFixed(1)}" x2="${(b.x * W).toFixed(1)}" y2="${(b.y * H).toFixed(1)}" class="${cls}"/>`;
  const s = E.scale, both = s && cwalkNum(s.bx);
  const deg = E.p.map(() => 0); E.e.forEach(([a, b]) => { deg[a]++; deg[b]++; });
  return `<svg class="cwalk-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      ${E.e.map(([a, b], i) => ln(E.p[a], E.p[b], 'cwalk-ed-line' + (sel.k === 'e' && sel.i === i ? ' sel' : ''))).join('')}
      ${both ? ln({ x: s.ax, y: s.ay }, { x: s.bx, y: s.by }, 'cwalk-ed-scale') : ''}</svg>
    ${cmapVenuesOn(m).map(v => cmapPinBtn({ v, x: v.cx, y: v.cy, cls: 'faint', attrs: 'tabindex="-1" aria-hidden="true"' })).join('')}
    ${E.p.map((q, i) => `<span class="cwalk-dot${i === E.last ? ' end' : ''}${sel.k === 'p' && sel.i === i ? ' sel' : ''}${deg[i] === 0 ? ' lone' : ''}" style="${at(q)}"></span>`).join('')}
    ${E.g.map((g, i) => cmapPinBtn({ v: { id: 'g' + i, name: g.n || 'Start point', kind: 'start' }, x: g.x, y: g.y, cls: 'cwalk-g start' + (sel.k === 'g' && sel.i === i ? ' on' : ''), attrs: 'tabindex="-1" aria-hidden="true"' })).join('')}
    ${s ? `<span class="cwalk-mark" style="${at({ x: s.ax, y: s.ay })}">A</span>` : ''}${both ? `<span class="cwalk-mark" style="${at({ x: s.bx, y: s.by })}">B</span>` : ''}`;
}
function cwalkCount(m) {
  const E = CWALK.ed, s = E.scale;
  return `${E.p.length} point${E.p.length === 1 ? '' : 's'} · ${E.e.length} line${E.e.length === 1 ? '' : 's'} · ${E.g.length} start point${E.g.length === 1 ? '' : 's'} · ${s && cwalkNum(s.bx) && s.m > 0 ? `scale: A to B is ${s.m} m` : 'no scale yet'}${E.dirty ? ' · not saved yet' : ''}`;
}
// Redraw the editor's parts (not the picture, so zoom and scroll stay). help: false keeps a field being typed in.
function cwalkRefresh(help = true) {
  const E = CWALK.ed, m = E && cmapById(E.mapId);
  if (!m) return;
  const q = (s) => document.querySelector('#modal-root ' + s);
  const layer = q('[data-cwalk-layer]');
  if (!layer) return;
  layer.innerHTML = cwalkLayer(m);
  q('[data-cwalk-bar]').innerHTML = cwalkBar();
  q('[data-cwalk-count]').textContent = cwalkCount(m);
  if (help) { q('[data-cwalk-help]').innerHTML = cwalkHelp(m); const f = q('#cw-gname'); if (f && E.focusName) { f.focus(); f.select(); } }
  E.focusName = false;
  const er = q('[data-cwalk-err]'); if (er) er.hidden = true;
}
// A tap on the picture, by tool. r: the picture's box on screen (for "near" in screen pixels, whatever the zoom).
function cwalkTap(q, r) {
  const E = CWALK.ed, sd = (a, b) => Math.hypot((a.x - b.x) * r.width, (a.y - b.y) * r.height);
  let hitP = -1, best = 15;
  E.p.forEach((p, i) => { const d = sd(p, q); if (d < best) { best = d; hitP = i; } });
  let hitE = null;
  if (hitP < 0) {
    let be = 11;
    E.e.forEach(([a, b], ei) => {
      const A = E.p[a], B = E.p[b], dx = (B.x - A.x) * r.width, dy = (B.y - A.y) * r.height, L2 = dx * dx + dy * dy;
      const u = L2 ? Math.max(0, Math.min(1, (((q.x - A.x) * r.width) * dx + ((q.y - A.y) * r.height) * dy) / L2)) : 0;
      const x = A.x + u * (B.x - A.x), y = A.y + u * (B.y - A.y), d = sd({ x, y }, q);
      if (d < be) { be = d; hitE = { ei, x: cwalkClamp(x), y: cwalkClamp(y) }; }
    });
  }
  let hitG = -1, bg = 22;
  E.g.forEach((g, i) => { const d = sd(g, q); if (d < bg) { bg = d; hitG = i; } });
  const addEdge = (a, b) => { if (a !== b && !E.e.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) E.e.push([a, b]); };
  if (E.tool === 'draw') {
    let i = hitP;
    if (i < 0 && E.p.length >= CWALK_MAXP) return toast(`A campus map holds up to ${CWALK_MAXP} points.`, true);
    if (E.e.length >= CWALK_MAXE) return toast(`A campus map holds up to ${CWALK_MAXE} lines.`, true);
    cwalkPush(E);
    if (i < 0 && hitE) {                                   // on a line: split it there (a junction)
      i = E.p.push({ x: hitE.x, y: hitE.y }) - 1;
      const [a, b] = E.e[hitE.ei];
      E.e[hitE.ei] = [a, i]; E.e.push([i, b]);
    } else if (i < 0) i = E.p.push({ x: q.x, y: q.y }) - 1;
    if (E.last === i) E.last = -1;                         // the end tapped again: the path is finished
    else { if (E.last >= 0) addEdge(E.last, i); E.last = i; }
  } else if (E.tool === 'start') {
    if (hitG >= 0) E.sel = { k: 'g', i: hitG };
    else {
      if (E.g.length >= CWALK_MAXG) return toast(`Up to ${CWALK_MAXG} start points.`, true);
      cwalkPush(E);
      E.g.push({ n: E.g.length ? '' : 'Main gate', x: q.x, y: q.y });
      E.sel = { k: 'g', i: E.g.length - 1 }; E.focusName = true;
    }
  } else if (E.tool === 'scale') {
    cwalkPush(E);
    if (!E.scale || E.scaleNext === 'a') { E.scale = { ax: q.x, ay: q.y, m: E.scale ? E.scale.m || 0 : 0 }; E.scaleNext = 'b'; }
    else { E.scale.bx = q.x; E.scale.by = q.y; E.scaleNext = 'a'; }
  } else {
    const s = E.sel;
    if (s && s.k === 'p' && s.move) { cwalkPush(E); E.p[s.i] = { x: q.x, y: q.y }; E.sel = { k: 'p', i: s.i }; }
    else if (hitP >= 0) E.sel = { k: 'p', i: hitP };
    else if (hitE) E.sel = { k: 'e', i: hitE.ei };
    else E.sel = null;
  }
  cwalkRefresh();
}
document.addEventListener('click', (e) => {
  const area = e.target && e.target.closest && e.target.closest('[data-cwalk-area]');
  if (!area || !CWALK.ed || e.target.closest('[data-act]')) return;
  const r = area.getBoundingClientRect();
  if (!r.width || !r.height) return;
  cwalkTap({ x: cwalkClamp((e.clientX - r.left) / r.width), y: cwalkClamp((e.clientY - r.top) / r.height) }, r);
});
document.addEventListener('input', (e) => {
  const E = CWALK.ed, id = e.target && e.target.id;
  if (!E || (id !== 'cw-gname' && id !== 'cw-metres')) return;
  if (id === 'cw-gname' && E.sel && E.sel.k === 'g' && E.g[E.sel.i]) E.g[E.sel.i].n = str(e.target.value).slice(0, 40);
  if (id === 'cw-metres' && E.scale) { const v = Number(e.target.value); E.scale.m = Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0; }
  E.dirty = true;
  cwalkRefresh(false);
});
// Saved form: flat lists; points not on any line are left out, start points get a name.
function cwalkPack(E) {
  const used = new Map(), p = [];
  E.e.forEach(([a, b]) => [a, b].forEach(i => { if (!used.has(i)) { used.set(i, p.length / 2); p.push(cwalkClamp(E.p[i].x), cwalkClamp(E.p[i].y)); } }));
  const e = [];
  E.e.forEach(([a, b]) => e.push(used.get(a), used.get(b)));
  const g = E.g.map((s, i) => ({ n: str(s.n).trim().replace(/\s+/g, ' ').slice(0, 40) || `Start point ${i + 1}`, x: cwalkClamp(s.x), y: cwalkClamp(s.y) }));
  const s = E.scale, data = { p, e, g, ...cmapStamp() };
  if (s && cwalkNum(s.bx) && s.m > 0 && s.m <= 100000 && (s.ax !== s.bx || s.ay !== s.by)) data.scale = { ax: cwalkClamp(s.ax), ay: cwalkClamp(s.ay), bx: cwalkClamp(s.bx), by: cwalkClamp(s.by), m: s.m };
  return data;
}
async function cwalkSave() {
  const E = CWALK.ed, m = E && cmapById(E.mapId);
  if (!m || !isAdmin()) return;
  const err = (t) => { const el = document.querySelector('#modal-root [data-cwalk-err]'); if (el) { el.textContent = t; el.hidden = false; } else toast(t, true); };
  const s = E.scale;
  if (s && cwalkNum(s.bx) && !(s.m > 0)) { E.tool = 'scale'; cwalkRefresh(); return err('Type the real distance between A and B, or remove the scale.'); }
  if (s && !cwalkNum(s.bx)) { E.tool = 'scale'; cwalkRefresh(); return err('Tap the second scale point (B), or remove the scale.'); }
  const data = cwalkPack(E);
  const cur = cwalkDoc(m.id);
  if (cur && (cur.updatedAt || 0) !== E.base) {
    const go = await confirmDialog({ title: 'Save over the newer walkways?', body: `${esc(cur.updatedByName || 'Another Advisor')} saved walkways for ${esc(m.name)} while you were drawing. Saving now replaces theirs with yours.`, confirm: 'Save mine' });
    if (!go) return cwalkEdit(m.id);
  }
  try {
    await Backend.setDoc('campusWalks', m.id, data);
    CWALK.ed = null;
    closeModal();
    toast(data.e.length ? (data.g.length ? 'Walkways saved' : 'Walkways saved. Add a start point so people can get a route.') : 'Walkways cleared');
  } catch (e) {
    if (!document.querySelector('#modal-root [data-cwalk-area]')) cwalkEdit(m.id);
    err(friendlyError(e));
  }
}
Object.assign(ACTS, {
  'cwalk-open': (d) => cwalkOpen(d.v, d.g),
  'cwalk-edit': (d) => cwalkEdit(d.id),
  'cwalk-discard': (d) => cwalkEdit(d.id, true),
  'cwalk-tool'(d) { const E = CWALK.ed; if (!E || !CWALK_TOOLS[d.t]) return; E.tool = d.t; E.sel = null; E.last = -1; cwalkRefresh(); },
  'cwalk-end'() { const E = CWALK.ed; if (E) { E.last = -1; cwalkRefresh(); } },
  'cwalk-undo'() {
    const E = CWALK.ed; if (!E || !E.undo.length) return;
    Object.assign(E, JSON.parse(E.undo.pop()));
    E.sel = null; E.dirty = true;
    cwalkRefresh();
  },
  'cwalk-move'() { const E = CWALK.ed; if (E && E.sel && E.sel.k === 'p') { E.sel.move = true; cwalkRefresh(); } },
  'cwalk-pdel'() {
    const E = CWALK.ed; if (!E || !E.sel || E.sel.k !== 'p') return;
    cwalkPush(E);
    const i = E.sel.i;
    E.p.splice(i, 1);
    E.e = E.e.filter(([a, b]) => a !== i && b !== i).map(([a, b]) => [a > i ? a - 1 : a, b > i ? b - 1 : b]);
    E.sel = null; E.last = -1;
    cwalkRefresh();
  },
  'cwalk-edel'() { const E = CWALK.ed; if (!E || !E.sel || E.sel.k !== 'e') return; cwalkPush(E); E.e.splice(E.sel.i, 1); E.sel = null; cwalkRefresh(); },
  'cwalk-gdel'() { const E = CWALK.ed; if (!E || !E.sel || E.sel.k !== 'g') return; cwalkPush(E); E.g.splice(E.sel.i, 1); E.sel = null; cwalkRefresh(); },
  'cwalk-scale-clear'() { const E = CWALK.ed; if (!E) return; cwalkPush(E); E.scale = null; E.scaleNext = 'a'; cwalkRefresh(); },
  'cwalk-clear'() { const E = CWALK.ed; if (!E || (!E.p.length && !E.g.length && !E.scale)) return; cwalkPush(E); E.p = []; E.e = []; E.g = []; E.scale = null; E.sel = null; E.last = -1; cwalkRefresh(); },
  'cwalk-save': () => cwalkSave(),
});

/* ---------------- demo data: walkways on the made-up campus and floor plan ---------------- */
HOOKS.seed.push((ctx) => {
  const adv = ctx.admins[0], t = ctx.t - 18 * ctx.D;
  const flat = (pts, W, H) => pts.flatMap(([x, y]) => [Math.round(x / W * 10000) / 10000, Math.round(y / H * 10000) / 10000]);
  const pt = ([x, y], W, H) => ({ x: Math.round(x / W * 10000) / 10000, y: Math.round(y / H * 10000) / 10000 });
  // Campus (1600 × 1000): main gate up to the walkway along the buildings, a spur to each door, the car park.
  const C = [[780, 930], [780, 845], [780, 545], [235, 545], [575, 545], [970, 545], [1330, 545], [235, 500], [575, 500], [970, 420], [1330, 420], [1330, 600]];
  ctx.put('campusWalks', 'cmap-campus', { p: flat(C, 1600, 1000), e: [0, 1, 1, 2, 3, 4, 4, 2, 2, 5, 5, 6, 3, 7, 4, 8, 5, 9, 6, 10, 6, 11],
    g: [{ n: 'Main gate', ...pt([780, 950], 1600, 1000) }, { n: 'Car park', ...pt([1330, 690], 1600, 1000) }],
    scale: { ...(([a, b]) => ({ ax: a.x, ay: a.y, bx: b.x, by: b.y }))([pt([90, 545], 1600, 1000), pt([1540, 545], 1600, 1000)]), m: 290 },
    updatedAt: t, updatedBy: adv.uid, updatedByName: adv.name });
  // Main Building, level 1 (1400 × 900): the entrance, the lift lobby, the foyer, the auditorium door.
  const F = [[1240, 800], [1240, 450], [900, 300], [790, 300], [420, 450]];
  ctx.put('campusWalks', 'cmap-main', { p: flat(F, 1400, 900), e: [0, 1, 1, 2, 2, 3, 3, 4],
    g: [{ n: 'Entrance', ...pt([1240, 860], 1400, 900) }],
    scale: { ...(([a, b]) => ({ ax: a.x, ay: a.y, bx: b.x, by: b.y }))([pt([60, 80], 1400, 900), pt([1340, 80], 1400, 900)]), m: 64 },
    updatedAt: t, updatedBy: adv.uid, updatedByName: adv.name });
});
