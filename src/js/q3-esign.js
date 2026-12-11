/* =====================================================================
   E-SIGNATURES (module "docs"): each committee member and Advisor draws or uploads their signature once on the
   Account page (signatures/{uid}: only that person reads it). When they sign off a document in the Hub, a copy goes on
   their line of the printed letter / PDF (docSigs/{documentId}: read by the committee and the Advisors):
     notice   — Signed by (the letter's signer), when it is issued
     minutes  — Prepared by (at submit), Checked by (President/VP), Approved by (Advisor)
     proposal — Confirmed by Advisor (Part D)
     report   — Prepared by Secretary (at submit), Verified by President, Reviewed by Advisor (Part G)
   A copy only counts on the line it was made for: it carries the line's sign-off time (lineAt), so after a return,
   a withdrawal or a re-issue the old copy no longer prints, and the next sign-off puts a fresh one. Whoever owns a
   line can also add, renew or remove their copy later from the document page (Signatures card).
   Kept apart from documents/{id} so the documents list stays light: copies load only with the document page or PDF.
   ===================================================================== */
const ESIG_W = 600, ESIG_H = 200, ESIG_MAX = 58000;          // saved picture: at most 600 × 200 px, under ~42 KB
const ESIG_PAD_W = 900, ESIG_PAD_H = 300, ESIG_PEN = 6;
const ESIG_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
const ESIG_KEYS = ['prepared', 'checked', 'approved'];
const ESIG_LINES = { notice: ['prepared'], minutes: ['prepared', 'checked', 'approved'], proposal: ['approved'], report: ['prepared', 'checked', 'approved'] };
const ESIG_LABEL = {
  notice: { prepared: 'Signed by' },
  minutes: { prepared: 'Prepared by', checked: 'Checked by', approved: 'Approved by' },
  proposal: { approved: 'Confirmed by Advisor' },
  report: { prepared: 'Prepared by Secretary', checked: 'Verified by President', approved: 'Reviewed by Advisor' },
};
const ESIG_INKS = [['#16161d', 'Black'], ['#1f2f86', 'Blue']];
// The Account editor (kept out of S so a re-render doesn't lose the drawing).
const ESIG = { mode: '', strokes: [], ink: ESIG_INKS[0][0], up: null, err: '', busy: false };

HOOKS.data.mySig = null;
HOOKS.data.docSigs = () => ({});
let esigWatching = {};
HOOKS.watch.push(({ wd, me }) => {
  esigWatching = {};                                         // startWatchers() has just stopped the old listeners
  Object.assign(ESIG, { mode: '', strokes: [], up: null, err: '', busy: false });   // a new sign-in starts clean
  if (me.type !== 'crew') wd('mySig', 'signatures', me.uid, { quiet: true });
});

/* ---------------- whose line, and is it signed ---------------- */
const esigUid = () => str((S.realMe || S.me || {}).uid);
const esigOff = () => typeof OFFLINE_MODE !== 'undefined' && OFFLINE_MODE;
function esigSaved() {
  const s = S.data.mySig;
  return s && ESIG_RE.test(str(s.img)) && s.img.length <= ESIG_MAX + 2000 ? s : null;
}
// Mirrors dsig_owner / dsig_open / dsig_time in the rules (37-esign.rules).
function esigOwner(d, k) {
  if (k === 'checked') return str(d.checkedBy);
  if (k === 'approved') return str(d.approvedBy);
  const s = (d.body || {}).signer;
  if ((d.type === 'notice' || d.type === 'minutes') && s && typeof s === 'object' && !Array.isArray(s)) return str(s.uid);
  return str(d.preparedBy);
}
function esigOpen(d, k) {
  if (!d || !(ESIG_LINES[d.type] || []).includes(k)) return false;
  if (k === 'prepared') return d.type === 'notice' ? d.status === 'issued' : ['submitted', 'checked', 'approved'].includes(d.status);
  if (k === 'checked') return ['checked', 'approved'].includes(d.status) && !!d.checkedBy;
  return d.status === 'approved' && !!d.approvedBy;
}
const esigTime = (d, k) => (k === 'prepared' ? d.preparedAt : k === 'checked' ? d.checkedAt : d.approvedAt);
const esigStage = (d) => !!d && (d.type === 'notice' ? d.status === 'issued' : ['submitted', 'checked', 'approved'].includes(d.status));
function esigWho(d, k) {
  if (k === 'checked') return str(d.checkedByName) + (d.checkedByRole === 'Vice President' ? ' (Vice President)' : '');
  if (k === 'approved') return str(d.approvedByName);
  return d.type === 'notice' || d.type === 'minutes' ? str(docSigner(d).name) : str(d.preparedByName);
}

/* ---------------- the copies on a document (loaded with its page) ---------------- */
// undefined while loading, null when there are none.
function esigAll(id) {
  if (!id || !S.me || isCrew()) return null;
  if (!esigWatching[id]) {
    esigWatching[id] = true;
    const set = (v) => { S.data.docSigs = { ...(S.data.docSigs || {}), [id]: v || null }; scheduleRender(); };
    watchers.push(Backend.watchDoc('docSigs', id, set, () => set(null)));
  }
  return (S.data.docSigs || {})[id];
}
// Before a preview or a PDF: make sure the copies are here.
async function esigEnsure(id) {
  if (!id || !S.me || isCrew() || esigOff()) return;
  esigAll(id);
  if ((S.data.docSigs || {})[id] !== undefined) return;
  try { const v = await Backend.getDoc('docSigs', id); S.data.docSigs = { ...(S.data.docSigs || {}), [id]: v || null }; }
  catch (_) { /* it prints without the pictures */ }
}
// The copy on line k, if it belongs to that line's owner and to this sign-off.
function esigOn(d, k) {
  if (!d || !d.id || esigOff() || !esigOpen(d, k)) return null;
  const all = (S.data.docSigs || {})[d.id], e = all && all[k];
  if (!e || typeof e !== 'object' || !ESIG_RE.test(str(e.img))) return null;
  if (!e.by || e.by !== esigOwner(d, k) || e.lineAt !== esigTime(d, k)) return null;
  return e;
}
// For the printed letter / PDF (8-docprint.js).
function esigImg(d, k, cls = 'esig') {
  const e = esigOn(d, k);
  return e ? `<img class="${cls}" src="${e.img}" alt="">` : '';
}

/* ---------------- adding, renewing and removing a copy ---------------- */
function esigEntry(d, k) {
  const s = esigSaved(), me = S.realMe || S.me;
  return s ? { img: s.img, by: me.uid, byName: str(me.name).slice(0, 120), at: now(), lineAt: esigTime(d, k) } : null;
}
async function esigPut(docId, k, entry) {
  const cur = await Backend.getDoc('docSigs', docId);
  if (entry && cur) await Backend.updateDoc('docSigs', docId, { [k]: entry, updatedAt: now() });
  else if (entry) await Backend.setDoc('docSigs', docId, { [k]: entry, updatedAt: now() });
  else if (cur) {
    const data = { updatedAt: now() };
    ESIG_KEYS.forEach(x => { if (x !== k && cur[x]) data[x] = cur[x]; });
    await Backend.setDoc('docSigs', docId, data);
  }
}
// After a sign-off (issue, submit, check, approve): put my signature on my line. Never fails the sign-off itself.
async function esigSignOff(docId, k) {
  if (esigOff() || S.viewAs || !esigSaved()) return 'none';
  try {
    const fresh = await Backend.getDoc('documents', docId);
    if (!fresh) return 'skip';
    const d = { ...fresh, id: docId };
    if (!esigOpen(d, k) || esigOwner(d, k) !== esigUid()) return 'skip';
    await esigPut(docId, k, esigEntry(d, k));
    return 'added';
  } catch (e) {
    toast(`Signed off, but your signature wasn’t put on it (${friendlyError(e)}). Add it from the Signatures card on the document.`, true);
    return 'error';
  }
}
// One line for the confirm pop-ups: what happens to the signature.
function esigNote(owner, k) {
  if (esigOff() || S.viewAs) return '';
  const me = esigUid();
  if (owner && owner !== me) return k === 'prepared' ? 'The person who signs it can add their signature from the document page.' : '';
  if (!owner) return '';
  return esigSaved() ? 'Your signature (from your Account page) goes on your line.' : 'Your line will have no signature picture: draw yours once on your Account page and the Hub adds it from then on.';
}
// Who will own the "prepared" line once this draft is issued or submitted (docFreezeSigner in 7-docs.js).
function esigPrepOwner(d) {
  if (d.type === 'notice' || d.type === 'minutes') {
    const s = ((S.doc && S.doc.id === d.id ? S.doc.draft.body : d.body) || {}).signer;
    if (s && typeof s === 'object' && str(s.name).trim()) return str(s.uid);
    const def = docDefaultSigner(d);
    if (def.name) return str(def.uid);
  }
  return esigUid();
}

/* ---------------- drawing and uploading ---------------- */
function esigStroke(g, strokes, ink, w) {
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = w;
  strokes.forEach(s => {
    if (!s.length) return;
    if (s.length === 1) { g.beginPath(); g.arc(s[0][0], s[0][1], w / 2, 0, Math.PI * 2); g.fill(); return; }
    g.beginPath(); g.moveTo(s[0][0], s[0][1]);
    for (let i = 1; i < s.length - 1; i++) g.quadraticCurveTo(s[i][0], s[i][1], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2);
    const l = s[s.length - 1]; g.lineTo(l[0], l[1]); g.stroke();
  });
}
// Crop to the ink (q: share of ink allowed outside, to drop stray specks on a photo), scale to fit 600 × 200, PNG.
function esigTrim(src, o = {}) {
  const W = src.width, H = src.height, p = src.getContext('2d').getImageData(0, 0, W, H).data;
  const colN = new Uint32Array(W), rowN = new Uint32Array(H);
  let n = 0;
  for (let y = 0, i = 3; y < H; y++) for (let x = 0; x < W; x++, i += 4) if (p[i] > 24) { colN[x]++; rowN[y]++; n++; }
  if (!n) return null;
  const lim = n * (o.q || 0);
  const span = (a) => {
    let s = 0, lo = 0, hi = a.length - 1;
    for (let i = 0; i < a.length; i++) { s += a[i]; if (s > lim) { lo = i; break; } }
    s = 0; for (let i = a.length - 1; i >= 0; i--) { s += a[i]; if (s > lim) { hi = i; break; } }
    return [lo, hi];
  };
  const pad = o.pad || 8, [x0a, x1a] = span(colN), [y0a, y1a] = span(rowN);
  const x0 = Math.max(0, x0a - pad), y0 = Math.max(0, y0a - pad), x1 = Math.min(W - 1, x1a + pad), y1 = Math.min(H - 1, y1a + pad);
  const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
  let s = Math.min(1, ESIG_W / cw, ESIG_H / ch);
  for (let tries = 0; tries < 8; tries++) {
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.min(ESIG_W, Math.round(cw * s))); out.height = Math.max(1, Math.min(ESIG_H, Math.round(ch * s)));
    const g = out.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, x0, y0, cw, ch, 0, 0, out.width, out.height);
    const img = out.toDataURL('image/png');
    if (img.length <= ESIG_MAX && ESIG_RE.test(img)) return { img, w: out.width, h: out.height };
    s *= 0.8;
  }
  return null;
}
function esigFromStrokes(strokes, ink) {
  const c = document.createElement('canvas'); c.width = ESIG_PAD_W; c.height = ESIG_PAD_H;
  esigStroke(c.getContext('2d'), strokes, ink, ESIG_PEN);
  return esigTrim(c, { pad: 6 });
}
async function esigDecode(file) {
  if (typeof createImageBitmap === 'function') { try { return await createImageBitmap(file); } catch (_) { /* try an <img> */ } }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('decode')); im.src = url; });
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
// A photo or scan of a signature on paper: the paper (lit unevenly, with shadows) becomes see-through, the ink stays.
function esigClean(p, W, H) {
  const B = Math.max(12, Math.round(Math.max(W, H) / 40)), gw = Math.ceil(W / B), gh = Math.ceil(H / B);
  const L = new Float32Array(W * H), top = new Float32Array(gw * gh);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const j = i * 4, l = 0.299 * p[j] + 0.587 * p[j + 1] + 0.114 * p[j + 2];
    L[i] = l; const b = ((y / B) | 0) * gw + ((x / B) | 0); if (l > top[b]) top[b] = l;
  }
  const bg = new Float32Array(gw * gh);                      // the paper's brightness near each block (3 × 3 max)
  for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
    let m = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = by + dy, xx = bx + dx; if (yy >= 0 && yy < gh && xx >= 0 && xx < gw && top[yy * gw + xx] > m) m = top[yy * gw + xx];
    }
    bg[by * gw + bx] = m;
  }
  for (let y = 0, i = 0; y < H; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) / B - 0.5)), y0 = Math.floor(fy), y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < W; x++, i++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / B - 0.5)), x0 = Math.floor(fx), x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0;
      const a = bg[y0 * gw + x0] * (1 - tx) + bg[y0 * gw + x1] * tx, b = bg[y1 * gw + x0] * (1 - tx) + bg[y1 * gw + x1] * tx;
      const paper = Math.max(40, a * (1 - ty) + b * ty), r = L[i] / paper, j = i * 4;
      const alpha = r >= 0.8 ? 0 : r <= 0.5 ? 255 : Math.round((0.8 - r) / 0.3 * 255);
      for (let c = 0; c < 3; c++) p[j + c] = Math.round(255 * Math.pow(Math.min(1, p[j + c] / paper), 1.6));
      p[j + 3] = alpha;
    }
  }
}
async function esigFromFile(file) {
  if (!file) throw new Error('Choose a picture first.');
  if (file.size > 15e6) throw new Error('That picture is too big. Use one under 15 MB.');
  let bmp;
  try { bmp = await esigDecode(file); } catch (_) { throw new Error('That picture couldn’t be opened. Save it as JPG or PNG first (an iPhone HEIC photo won’t open).'); }
  const sc = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const W = Math.max(1, Math.round(bmp.width * sc)), H = Math.max(1, Math.round(bmp.height * sc));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, W, H);
  if (bmp.close) try { bmp.close(); } catch (_) { /* fine */ }
  const im = g.getImageData(0, 0, W, H), p = im.data;
  let clear = 0; for (let i = 3; i < p.length; i += 4) if (p[i] < 250) clear++;
  if (clear < W * H * 0.05) esigClean(p, W, H);              // a see-through PNG is used as it is
  let ink = 0; for (let i = 3; i < p.length; i += 4) if (p[i] > 128) ink++;
  if (ink < Math.max(60, W * H * 0.0008)) throw new Error('No signature found in that picture. Sign in dark ink on plain white paper and take the photo close up.');
  if (ink > W * H * 0.3) throw new Error('Too much of that picture is dark. Crop it to just the signature on white paper, or draw it instead.');
  g.putImageData(im, 0, 0);
  const r = esigTrim(c, { q: 0.004, pad: 10 });
  if (!r) throw new Error('That signature has too much detail to save. Crop the picture closer, or draw it instead.');
  return r;
}
// The drawing pad: strokes live in ESIG.strokes (pad coordinates), so a re-render redraws them.
function esigPaint(c) {
  const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height);
  esigStroke(g, ESIG.strokes, ESIG.ink, ESIG_PEN);
}
function esigPadState() {
  const has = ESIG.strokes.some(s => s.length);
  document.querySelectorAll('[data-esig-needs]').forEach(b => { b.disabled = !has || ESIG.busy; });
  const hint = document.querySelector('[data-esig-hint]'); if (hint) hint.hidden = has;
}
function esigBindPad(c) {
  c._esig = true;
  esigPaint(c); esigPadState();
  let cur = null;
  const pt = (e) => { const r = c.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * ESIG_PAD_W * 10) / 10, Math.round((e.clientY - r.top) / r.height * ESIG_PAD_H * 10) / 10]; };
  const total = () => ESIG.strokes.reduce((n, s) => n + s.length, 0);
  c.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || total() > 20000) return;
    e.preventDefault();
    try { c.setPointerCapture(e.pointerId); } catch (_) { /* fine */ }
    cur = [pt(e)]; ESIG.strokes.push(cur); esigPaint(c); esigPadState();
  });
  c.addEventListener('pointermove', (e) => {
    if (!cur) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    (evs.length ? evs : [e]).forEach(x => cur.push(pt(x)));
    esigPaint(c);
  });
  const end = () => { cur = null; };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => c.addEventListener(t, end));
}
HOOKS.afterRender.push(() => { const c = document.querySelector('canvas[data-esig-pad]'); if (c && !c._esig) esigBindPad(c); });

/* ---------------- Account: your signature ---------------- */
function esigAccountCard() {
  if (!S.me || S.viewAs || isCrew() || esigOff()) return '';
  const s = esigSaved(), loading = !S.loaded.mySig;
  const mode = ESIG.mode || (!s && !loading ? 'draw' : '');
  const seg = (m, icon, label) => `<button type="button" class="btn btn-sm ${mode === m ? 'btn-primary' : 'btn-ghost'}" data-act="esig-mode" data-mode="${m}" aria-pressed="${mode === m}">${ic(icon, 14)} ${label}</button>`;
  let editor = '';
  if (mode === 'draw') editor = `<div class="esig-pad-wrap"><canvas class="esig-pad" data-esig-pad width="${ESIG_PAD_W}" height="${ESIG_PAD_H}" role="img" aria-label="Signature pad: sign with your finger, a pen or the mouse"></canvas><span class="esig-x" aria-hidden="true">×</span><span class="esig-hint" data-esig-hint>Sign here</span></div>
      <div class="row row-wrap esig-tools"><span class="small muted">Ink</span>${ESIG_INKS.map(([c, n]) => `<button type="button" class="esig-ink ${ESIG.ink === c ? 'on' : ''}" data-act="esig-ink" data-ink="${c}" aria-pressed="${ESIG.ink === c}" title="${n}"><span style="background:${c}"></span>${n}</button>`).join('')}
        <span class="esig-sp"></span><button type="button" class="btn btn-ghost btn-sm" data-act="esig-clear" data-esig-needs>${ic('undo', 14)} Clear</button>
        ${s ? '<button type="button" class="btn btn-ghost btn-sm" data-act="esig-cancel">Cancel</button>' : ''}
        <button type="button" class="btn btn-primary btn-sm" data-act="esig-save" data-esig-needs>${ic('check', 14)} Save signature</button></div>`;
  else if (mode === 'upload') editor = `<p class="small muted" style="margin:0">A photo or scan of your signature in dark ink on plain white paper. The Hub takes away the paper and trims it; check it below before saving.</p>
      <div class="row row-wrap" style="gap:8px"><label class="btn btn-ghost btn-sm esig-file">${ic('upload', 14)} ${ESIG.up ? 'Choose another picture' : 'Choose a picture'}<input type="file" accept="image/*" data-change="esig-file" hidden></label>
        ${s ? '<button type="button" class="btn btn-ghost btn-sm" data-act="esig-cancel">Cancel</button>' : ''}</div>
      ${ESIG.err ? `<div class="form-error">${esc(ESIG.err)}</div>` : ''}
      ${ESIG.up ? `<div class="esig-paper"><img class="esig-saved" src="${ESIG.up.img}" alt="Your signature from the picture"></div>
        <div class="row row-wrap" style="gap:8px"><button type="button" class="btn btn-primary btn-sm" data-act="esig-save" data-src="up">${ic('check', 14)} Save signature</button><span class="small muted">Shown on paper as it will print.</span></div>` : ''}`;
  const saved = s && !mode ? `<div class="esig-paper"><img class="esig-saved" src="${s.img}" alt="Your saved signature"></div>
      <div class="row row-wrap" style="gap:8px"><button type="button" class="btn btn-ghost btn-sm" data-act="esig-mode" data-mode="draw">${ic('pen', 14)} Draw a new one</button><button type="button" class="btn btn-ghost btn-sm" data-act="esig-mode" data-mode="upload">${ic('upload', 14)} Upload a photo</button><button type="button" class="btn btn-ghost btn-sm" data-act="esig-delete">${ic('trash', 14)} Remove</button><span class="small muted">Saved ${esc(fmtStamp(s.updatedAt))}</span></div>` : '';
  return `<div class="card esig-card" data-esig-account><div class="card-head"><div><h3>Your signature</h3><div class="sub">Put on documents when you sign them off in the Hub</div></div></div>
    <div class="card-body stack" style="gap:12px">
      ${loading && !s ? '<p class="small muted">Loading…</p>' : saved}
      ${mode ? `<div class="row row-wrap" style="gap:8px" role="group" aria-label="How to add your signature">${seg('draw', 'pen', 'Draw')}${seg('upload', 'image', 'Upload a photo')}</div>${editor}` : ''}
      <p class="small muted" style="margin:0">It goes on your line when you sign off: the Secretary (or the letter’s signer) when a notice is issued or a document is submitted, the President or Vice President when checking or verifying, the Advisor when approving. Only you can see your saved signature; the copy on a document is seen by the committee and the Advisors, like the document itself.</p>
    </div></div>`;
}
HOOKS.accountCards.unshift(esigAccountCard);

/* ---------------- the Signatures card on a document ---------------- */
function esigDocCard(d) {
  const lines = ESIG_LINES[d.type] || [];
  if (!lines.length || !esigStage(d) || esigOff() || isCrew()) return '';
  const all = esigAll(d.id), me = esigUid(), have = esigSaved();
  let latestAt = 0;
  const rows = lines.map(k => {
    const open = esigOpen(d, k), owner = open ? esigOwner(d, k) : '', e = open ? esigOn(d, k) : null, who = open ? esigWho(d, k) : '';
    if (e) latestAt = Math.max(latestAt, num(e.at));
    const mine = open && owner && owner === me && !S.viewAs;
    const state = !open ? '<span class="muted small">Not signed off yet</span>'
      : e ? `<span class="esig-thumb"><img src="${e.img}" alt="Signature of ${esc(who)}"></span>`
      : all === undefined ? '<span class="muted small">Loading…</span>'
      : `<span class="muted small">${owner ? 'No signature yet' : 'Sign the printed copy by hand'}</span>`;
    const b = (act, label, cls = 'btn-ghost', icon = '') => `<button type="button" class="btn ${cls} btn-sm" data-act="${act}" data-id="${esc(d.id)}" data-k="${k}">${icon ? ic(icon, 14) + ' ' : ''}${label}</button>`;
    let acts = '';
    if (mine && all !== undefined) {
      if (!e) acts = have ? b('esig-add', 'Add my signature', 'btn-primary', 'pen') : `<button type="button" class="btn btn-ghost btn-sm" data-act="nav" data-view="account">${ic('pen', 14)} Set up my signature</button>`;
      else acts = (have && have.img !== e.img ? b('esig-add', 'Use my new signature') : '') + b('esig-remove', 'Remove');
    }
    return `<div class="li esig-row" data-esig-line="${k}"><div class="li-main"><div class="li-title">${esc(ESIG_LABEL[d.type][k])}</div><div class="li-sub">${open ? esc(who || '(Name)') : '—'}${e ? ` · added ${esc(fmtStamp(e.at))}` : ''}</div></div>
      <div class="esig-state">${state}</div>${acts ? `<div class="li-side esig-acts">${acts}</div>` : ''}</div>`;
  }).join('');
  const files = typeof dsFiles === 'function' ? dsFiles(d) : [], last = files.slice(-1)[0];
  const stale = last && latestAt && num(last.at) < latestAt
    ? `<div class="notice info" style="margin-top:10px">${ic('info', 17)}<div>A signature was added after the last copy was saved. ${typeof dsCanManage === 'function' && dsCanManage(d) ? 'Save the PDF again (Finished copy) so the copy people get has it.' : 'The Secretary can save the PDF again so the copy people get has it.'}</div></div>` : '';
  return `<section class="card esig-doc" data-esig-doc="${esc(d.id)}"><div class="card-head"><div><h3>Signatures</h3><div class="sub">Each person draws theirs once on their Account page; it goes on their line when they sign off</div></div></div>
    <div class="card-body"><div class="list esig-list">${rows}</div>${stale}</div></section>`;
}
const _esigDocPage = renderDocPage;
renderDocPage = function () {
  const h = _esigDocPage.apply(this, arguments);
  const d = docById(S.docId);
  if (!d || !S.me || isCrew()) return h;
  const card = esigDocCard(d);
  if (!card) return h;
  return h.includes('<section class="card ds-card"') ? h.replace('<section class="card ds-card"', card + '<section class="card ds-card"') : h.replace('<div class="stack doc-form">', card + '<div class="stack doc-form">');
};

/* ---------------- actions ---------------- */
Object.assign(ACTS, {
  'esig-mode'(dd) { ESIG.mode = dd.mode === 'upload' ? 'upload' : 'draw'; ESIG.err = ''; render(); },
  'esig-ink'(dd) { if (ESIG_INKS.some(([c]) => c === dd.ink)) { ESIG.ink = dd.ink; render(); } },
  'esig-clear'() { ESIG.strokes = []; const c = document.querySelector('canvas[data-esig-pad]'); if (c) esigPaint(c); esigPadState(); },
  'esig-cancel'() { Object.assign(ESIG, { mode: '', strokes: [], up: null, err: '' }); render(); },
  async 'esig-save'(dd, el) {
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    let r = null;
    if (dd.src === 'up') r = ESIG.up;
    else {
      const pts = ESIG.strokes.reduce((n, s) => n + s.length, 0);
      if (pts < 6) return toast('Draw your signature in the box first.', true);
      r = esigFromStrokes(ESIG.strokes, ESIG.ink);
    }
    if (!r) return toast('That signature couldn’t be saved. Clear it and draw it again.', true);
    ESIG.busy = true;
    await withBusy(el, async () => {
      try {
        await Backend.setDoc('signatures', esigUid(), { img: r.img, w: r.w, h: r.h, updatedAt: now() });
        Object.assign(ESIG, { mode: '', strokes: [], up: null, err: '' });
        toast('Signature saved. It goes on your line when you sign off a document.'); render();
      } catch (e) { toast(friendlyError(e), true); }
    });
    ESIG.busy = false;
  },
  async 'esig-delete'() {
    if (S.viewAs) return;
    if (!(await confirmDialog({ title: 'Remove your saved signature?', body: 'Documents you already signed keep their copy (you can remove it on each document’s page). New sign-offs won’t have a signature picture until you add one again.', confirm: 'Remove', danger: true }))) return;
    try { await Backend.deleteDoc('signatures', esigUid()); Object.assign(ESIG, { mode: '', strokes: [], up: null, err: '' }); toast('Signature removed'); render(); }
    catch (e) { toast(friendlyError(e), true); }
  },
  async 'esig-add'(dd, el) {
    const d = docById(dd.id), k = dd.k;
    if (!d || !ESIG_KEYS.includes(k) || S.viewAs) return;
    if (!esigSaved()) return toast('Add your signature on your Account page first.', true);
    if (!esigOpen(d, k) || esigOwner(d, k) !== esigUid()) return toast('That line isn’t yours to sign.', true);
    await withBusy(el, async () => {
      try {
        await esigPut(d.id, k, esigEntry(d, k));
        const saved = typeof dsFiles === 'function' && dsFiles(d).length;
        toast(saved ? 'Your signature is on it. Save the PDF again so the copy people get has it.' : 'Your signature is on the document.');
      } catch (e) { toast(friendlyError(e), true); }
    });
  },
  async 'esig-remove'(dd) {
    const d = docById(dd.id), k = dd.k;
    if (!d || !ESIG_KEYS.includes(k) || S.viewAs) return;
    if (!(await confirmDialog({ title: 'Remove your signature from this document?', body: 'Your name stays on the line; only the signature picture is taken off. You can add it again later.', confirm: 'Remove', danger: true }))) return;
    try { await esigPut(d.id, k, null); toast('Signature removed from the document'); } catch (e) { toast(friendlyError(e), true); }
  },
});
Object.assign(CHANGES, {
  async 'esig-file'(el) {
    const f = el.files && el.files[0]; el.value = '';
    if (!f) return;
    ESIG.err = ''; ESIG.up = null; render();
    try { ESIG.up = await esigFromFile(f); } catch (e) { ESIG.err = (e && e.message) || 'That picture couldn’t be used.'; }
    render();
  },
});

/* ---------------- demo data: made-up scribbles, not anyone's signature ---------------- */
function esigDemoImg(seed, ink) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => ((h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296);
  const c = document.createElement('canvas'); c.width = ESIG_PAD_W; c.height = ESIG_PAD_H;
  const pts = []; let x = 70; const base = 190, n = 6 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const w = 55 + rnd() * 45, tall = (i === 0 ? 120 : 40 + rnd() * 70);
    for (let t = 0; t <= 1.001; t += 0.05) pts.push([x + t * w + Math.sin(t * Math.PI * 2) * w * 0.28, base - Math.sin(t * Math.PI) * tall + Math.cos(t * Math.PI * 2) * 6]);
    x += w * 0.8;
  }
  const tail = []; for (let t = 0; t <= 1.001; t += 0.05) tail.push([90 + t * (x - 70), 236 - Math.sin(t * Math.PI) * 14 - t * 22]);
  esigStroke(c.getContext('2d'), [pts, tail], ink, ESIG_PEN);
  return esigTrim(c, { pad: 6 });
}
HOOKS.seed.push((ctx) => {
  if (typeof document === 'undefined') return;
  const people = Object.fromEntries([...ctx.people, ...ctx.admins].map(p => [p.uid, p.name]));
  const mk = (uid, ink) => { const r = esigDemoImg('demo-scribble-' + uid, ink); if (r) ctx.put('signatures', uid, { ...r, updatedAt: ctx.t - 50 * ctx.D }); return r; };
  const sigs = { 'demo-sec': mk('demo-sec', ESIG_INKS[1][0]), 'demo-pres': mk('demo-pres', ESIG_INKS[0][0]), 'demo-adv1': mk('demo-adv1', ESIG_INKS[1][0]) };
  const d = ctx.get('documents', 'doc-m1');
  if (!d) return;
  const line = (uid, at) => (sigs[uid] ? { img: sigs[uid].img, by: uid, byName: people[uid], at, lineAt: at } : null);
  const data = { prepared: line(d.preparedBy, d.preparedAt), checked: line(d.checkedBy, d.checkedAt), approved: line(d.approvedBy, d.approvedAt), updatedAt: d.approvedAt };
  ESIG_KEYS.forEach(k => { if (!data[k]) delete data[k]; });
  ctx.put('docSigs', 'doc-m1', data);
});
