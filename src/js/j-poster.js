/* =====================================================================
   POSTER MAKER (module chk) — a canvas poster built from the activity's Publicity text and
   event details. Pick a size, template and colours, add a photo from this device (never
   uploaded or stored on its own), add a QR code of the registration link, then download a PNG
   or save it to the club's posters folder on Google Drive (settings/posterDrive, chosen once by the
   Publicity / Multimedia Exco or an Advisor; kept apart from the events' photo folders). The design
   (no photo) and the list of copies saved to Drive are in posters/{activityId}.
   ===================================================================== */
const PST_SIZES = {
  a4: { w: 1240, h: 1754, label: 'A4 portrait' },
  square: { w: 1080, h: 1080, label: 'Square' },
  story: { w: 1080, h: 1920, label: 'Story' },
  post: { w: 1080, h: 1350, label: 'Instagram post' },   // 4:5, since 5.3
};
const PST_TEMPLATES = { gradient: 'Gradient bold', phototop: 'Photo top', minimal: 'Minimal light', retro: 'Retro stripes', spotlight: 'Stage spotlight' };
const PST_THEMES = {
  mpac: { label: 'MPAC Hub', main: '#7A2BD3', accent: '#FF6FB5' },   // the app's purple and pink (since 5.3)
  purple: { label: 'Club purple', main: '#5B3FD9', accent: '#FFB547' },
  sunset: { label: 'Sunset', main: '#D9483B', accent: '#FFD166' },
  ocean: { label: 'Ocean', main: '#0E7490', accent: '#7EE0D2' },
  forest: { label: 'Forest', main: '#2F7D4F', accent: '#F2C14E' },
  midnight: { label: 'Midnight', main: '#1E2A4A', accent: '#F06C8B' },
};
// [key, label, max length, textarea?] — `when` and `venue` come from the event details, the rest from the Publicity tab.
const PST_FIELDS = [['headline', 'Headline', 80], ['tagline', 'Tagline', 120], ['when', 'Date and time', 120], ['venue', 'Venue', 120], ['body', 'Poster text', 600, true], ['cta', 'Call to action', 120], ['link', 'Registration link', 300]];
const PST_QR_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
const PST_FONT_D = '"Bricolage Grotesque", Inter, system-ui, sans-serif';
const PST_FONT = 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif';
const PST_CLUB = `${CLUB_SHORT} · ${COLLEGE_NAME}`;
if (!ICONS.download) ICONS.download = '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>';

// Maker state lives here (not in S): the canvas and the photo must survive the app's re-renders.
const PST = { actId: '', design: null, dirty: false, base: 0, photo: null, canvas: null, drawn: '', queued: false,
  qr: {}, qrLoad: null, qrFailed: false, fonts: null, fontsReady: false, thumbs: {}, input: null, needFolder: false };
HOOKS.data.posters = () => [];
HOOKS.data.posterDrive = null;
HOOKS.watch.push(({ w, wd, me }) => {
  // A new sign-in (or another person in demo mode): forget the last person's photo and unsaved design.
  pstClearPhoto(); PST.actId = ''; PST.design = null; PST.dirty = false; PST.needFolder = false; PST.drawn = '';
  if (me.type !== 'crew') { w('posters', 'posters', null, { quiet: true }); wd('posterDrive', 'settings', 'posterDrive', { quiet: true }); }
  watchers.push(pstClearPhoto);   // and on sign-out (the app stops its listeners)
});

/* ---------------- design ---------------- */
const pstIsHex = (c) => /^#[0-9a-f]{6}$/i.test(str(c));
const pstSaved = (aid) => arr(S.data.posters).find(p => p.id === aid) || null;
const pstCanSave = (a) => !!a && !!S.me && !isCrew() && ['planning', 'held'].includes(a.stage) && (isAdmin() || PUBLICITY_ROLES.includes(myRole()) || isActPlanner(a));
// Posters go to their own Drive folder, not the event's photos folder. Whoever saves the design can save a copy there.
const pstFolder = () => { const f = S.data.posterDrive; return f && str(f.folderId) ? f : null; };
const pstCanDrive = (a) => pstCanSave(a);
const pstCanSetFolder = () => !!S.me && !isCrew() && (isAdmin() || PUBLICITY_ROLES.includes(myRole()));
const pstDesignData = (x) => ({ size: x.size, template: x.template, theme: x.theme, ...(x.theme === 'custom' ? { color: x.color } : {}),
  fields: Object.fromEntries(PST_FIELDS.map(([k, , max]) => [k, str(x.fields[k]).slice(0, max)])), qr: !!x.qr });
// Copies saved to Drive (newest last, at most 20): shape checked here because rules can't loop over a list.
const pstCleanFiles = (list) => arr(list).filter(f => f && typeof f === 'object' && str(f.id) && pstUrlOk(f.url))
  .map(f => ({ id: str(f.id).slice(0, 200), name: str(f.name).slice(0, 300) || 'Poster', url: str(f.url), at: num(f.at) || 0, byName: str(f.byName).slice(0, 120) })).slice(-20);
const pstUrlOk = (u) => /^https:\/\/(drive|docs)\.google\.com\/[^\s"'<>]*$/.test(str(u));
function pstWhenText(a) {
  const d = a.date || a.proposedDate;
  if (!d) return '';
  const day = fmtDate(d, { long: true }) + (a.date && a.endDate && a.endDate !== a.date ? ' – ' + fmtDate(a.endDate, { long: true }) : '');
  return [day, timeRange(a.startTime, a.endTime)].filter(Boolean).join(' · ');
}
// What each field says when the maker doesn't override it.
function pstSource(a) {
  const p = a.publicity || {};
  return { headline: str(p.headline) || str(a.title), tagline: str(p.tagline), when: pstWhenText(a), venue: str(a.venue || a.proposedVenue),
    body: str(p.body), cta: str(p.cta), link: str(p.regLink) };
}
const pstEmptyFields = () => Object.fromEntries(PST_FIELDS.map(([k]) => [k, '']));
// Stored fields are overrides: '' = use the source text, ' ' = left blank on purpose, anything else = this text.
function pstNorm(x) {
  x = x || {};
  const f = x.fields || {};
  return { size: PST_SIZES[x.size] ? x.size : 'a4', template: PST_TEMPLATES[x.template] ? x.template : 'gradient',
    theme: PST_THEMES[x.theme] || (x.theme === 'custom' && pstIsHex(x.color)) ? x.theme : 'purple', color: pstIsHex(x.color) ? x.color : '',
    fields: Object.fromEntries(PST_FIELDS.map(([k, , max]) => [k, str(f[k]).slice(0, max)])), qr: x.qr !== false };
}
const pstDefault = (a) => ({ ...pstNorm({}), qr: !!pstSource(a).link });
function pstFields(a, d) {
  const src = pstSource(a), out = {};
  PST_FIELDS.forEach(([k, , max]) => { const o = str(d.fields[k]); out[k] = (o === '' ? src[k] : o).trim().slice(0, max); });
  return out;
}
const pstQrText = (link) => { const l = str(link).trim(); return !l ? '' : /^https?:\/\//i.test(l) ? l : 'https://' + l; };
const pstShortLink = (link) => str(link).trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
const pstFileName = (a) => `${slug(a.title || 'activity')}-poster-${PST.design ? PST.design.size : 'a4'}.png`;
// On Drive: "2026-11-09 Open Mic Night poster (A4 portrait).png" (same date-title start as the event's photos).
const pstDriveName = (a) => `${driveFolderName(a)} poster (${(PST_SIZES[(PST.design || {}).size] || PST_SIZES.a4).label}).png`;

// Start from the saved design when opening; take a newer save from someone else unless I have unsaved changes.
function pstSyncDesign(a) {
  const saved = pstSaved(a.id);
  if (PST.actId !== a.id || !PST.design) {
    PST.actId = a.id; PST.design = saved ? pstNorm(saved) : pstDefault(a); PST.dirty = false; PST.base = saved ? num(saved.updatedAt) : 0; PST.drawn = '';
    return;
  }
  if (!PST.dirty && saved && num(saved.updatedAt) !== PST.base) { PST.design = pstNorm(saved); PST.base = num(saved.updatedAt); PST.drawn = ''; }
}

/* ---------------- colours ---------------- */
function pstRgb(h) { const m = /^#?([0-9a-f]{6})$/i.exec(str(h)); const n = m ? parseInt(m[1], 16) : 0x5B3FD9; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const pstHexOf = (c) => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const pstMix = (a, b, t) => { const x = pstRgb(a), y = pstRgb(b); return pstHexOf(x.map((v, i) => v + (y[i] - v) * t)); };
const pstA = (h, al) => { const c = pstRgb(h); return `rgba(${c[0]},${c[1]},${c[2]},${al})`; };
function pstLum(h) { const c = pstRgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
// A warm accent for a custom colour: the opposite hue, bright.
function pstAccentFor(main) {
  const [r, g, b] = pstRgb(main).map(v => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0;
  if (mx !== mn) { const d = mx - mn; h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  h = (h + 180 + 360) % 360;
  const s = 0.85, l = 0.62, c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return pstHexOf([(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255]);
}
const pstOn = (bg) => pstLum(bg) > 0.3 ? '#16141C' : '#FFFFFF';
function pstColors(d) {
  const th = PST_THEMES[d.theme];
  const main = d.theme === 'custom' && pstIsHex(d.color) ? d.color : (th || PST_THEMES.purple).main;
  const accent = th ? th.accent : pstAccentFor(main);
  const dark = pstMix(main, '#0B0912', 0.55), deep = pstMix(main, '#0B0912', 0.3);
  return { main, accent, dark, deep, head: pstLum(deep) < 0.16 ? deep : dark, onMain: pstOn(main), onDark: pstOn(dark),
    strong: pstLum(main) < 0.25 ? main : deep, ink: '#1B1922', ink2: '#4A4754', paper: '#FFFDF8', cream: '#F5E9D3' };
}
const pstThemeLabel = (d) => d.theme === 'custom' ? 'Custom colour' : (PST_THEMES[d.theme] || PST_THEMES.purple).label;

/* ---------------- drawing helpers (poster pixels) ---------------- */
const pstFD = (wt) => (s) => `${wt} ${Math.round(s)}px ${PST_FONT_D}`;
const pstFI = (wt) => (s) => `${wt} ${Math.round(s)}px ${PST_FONT}`;
function pstRR(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
// Cover-fit a photo into a box (cropped from the centre, a little above for faces).
function pstCover(ctx, img, x, y, w, h, r) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih || w <= 0 || h <= 0) return;
  const s = Math.max(w / iw, h / ih), sw = w / s, sh = h / s;
  ctx.save(); pstRR(ctx, x, y, w, h, r || 0); ctx.clip();
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) * 0.4, sw, sh, x, y, w, h);
  ctx.restore();
}
function pstWrap(ctx, text, maxW) {
  const out = [];
  str(text).split(/\n/).forEach(par => {
    const words = par.split(/\s+/).filter(Boolean);
    let line = '';
    words.forEach(w0 => {
      let w = w0;
      while (ctx.measureText(w).width > maxW && w.length > 1) {      // a word wider than the box: break it
        let i = w.length - 1;
        while (i > 1 && ctx.measureText(w.slice(0, i)).width > maxW) i--;
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, i)); w = w.slice(i);
      }
      const t = line ? line + ' ' + w : w;
      if (!line || ctx.measureText(t).width <= maxW) line = t; else { out.push(line); line = w; }
    });
    if (line) out.push(line);
  });
  return out;
}
// Largest size (max → min) at which the text fits the box; at the minimum, extra lines are cut with "…".
function pstFit(ctx, text, o) {
  text = str(text).trim();
  if (!text || o.w <= 0 || o.h <= 0) return null;
  let s = o.max, lines;
  for (;;) {
    ctx.font = o.font(s);
    lines = pstWrap(ctx, text, o.w);
    if ((lines.length <= (o.lines || 99) && lines.length * s * o.lh <= o.h) || s <= o.min) break;
    s = Math.max(o.min, Math.floor(s * 0.93));
  }
  const maxL = Math.max(1, Math.min(o.lines || 99, Math.floor(o.h / (s * o.lh)) || 1));
  if (lines.length > maxL) {
    lines = lines.slice(0, maxL);
    let last = lines[maxL - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > o.w) last = last.slice(0, -1);
    lines[maxL - 1] = last.replace(/\s+$/, '') + '…';
  }
  return { s, lines, lh: o.lh, font: o.font(s), h: lines.length * s * o.lh };
}
function pstPut(ctx, f, x, y, w, o = {}) {
  if (!f) return;
  ctx.font = f.font; ctx.textAlign = o.align || 'left'; ctx.textBaseline = 'alphabetic';
  const ax = o.align === 'center' ? x + w / 2 : o.align === 'right' ? x + w : x;
  f.lines.forEach((l, i) => {
    const by = y + f.s * (i * f.lh + (f.lh - 1) / 2 + 0.8);
    if (o.shadow) { ctx.fillStyle = o.shadow; ctx.fillText(l, ax + o.sd, by + o.sd); }
    ctx.fillStyle = o.color || '#000'; ctx.fillText(l, ax, by);
  });
}
// Blocks for the vertical flow: measure(w, maxH) → height, draw(x, y, w, h).
function pstTextB(P, text, o, put, gap) {
  if (!str(text).trim()) return null;
  return { gap, max: o.maxH, measure(w, h) { this.f = pstFit(P.ctx, text, { ...o, w, h }); return this.f ? this.f.h : 0; }, draw(x, y, w) { pstPut(P.ctx, this.f, x, y, w, put); } };
}
function pstPhotoB(P, o, gap) {
  return { gap, grow: 2, growMax: o.growMax, max: o.base, measure(w, h) { return Math.min(o.base, h); },
    draw(x, y, w, h) {
      if (h < 6 * P.u) return;
      pstCover(P.ctx, P.photo, x, y, w, h, o.r);
      if (o.border) { P.ctx.lineWidth = o.border.w; P.ctx.strokeStyle = o.border.color; pstRR(P.ctx, x, y, w, h, o.r); P.ctx.stroke(); }
    } };
}
function pstEqB(P, o, gap) {      // equaliser bars, when there's no photo
  return { gap, grow: 1, growMax: o.growMax, max: o.base, measure(w, h) { return Math.min(o.base, h); },
    draw(x, y, w, h) {
      if (h < 2 * P.u) return;
      const n = Math.max(12, Math.round(w / (2.8 * P.u))), bw = w / n;
      P.ctx.fillStyle = o.color;
      for (let i = 0; i < n; i++) { const hh = h * (0.22 + 0.78 * Math.abs(Math.sin(i * 1.7 + 0.6) * Math.cos(i * 0.45))); pstRR(P.ctx, x + i * bw + bw * 0.2, y + h - hh, bw * 0.6, hh, bw * 0.3); P.ctx.fill(); }
    } };
}
function pstStripesB(P, o, gap) {  // full-bleed retro stripes
  return { gap, max: o.h, measure(w, h) { return Math.min(o.h, h); }, draw(x, y, w, h) { pstStripes(P, y, h, o.colors); } };
}
function pstStripes(P, y, h, colors) {
  const n = colors.length, t = h / (n + (n - 1) * 0.35);
  colors.forEach((c, i) => { P.ctx.fillStyle = c; P.ctx.fillRect(0, y + i * t * 1.35, P.W, t); });
}
// When + where, with small bullets (or WHEN / WHERE labels, or centred).
function pstInfoB(P, o, gap) {
  const { ctx, u, f } = P;
  if (!f.when && !f.venue) return null;
  const ind = o.bullets ? 4.2 * u : 0, lab = o.labels ? 3 * u : 0;
  const rows = [['When', f.when, pstFI(700), o.size || 4], ['Where', f.venue, pstFI(500), o.size2 || 3.5]].filter(r => r[1]);
  return { gap, max: o.maxH,
    measure(w, h) {
      const each = (h - (rows.length - 1) * 1.6 * u) / rows.length - lab;
      this.fits = rows.map(r => pstFit(ctx, r[1], { font: r[2], max: r[3] * u, min: 2.2 * u, lh: 1.2, lines: 2, w: w - ind, h: Math.max(2.4 * u, each) }));
      return this.fits.reduce((s, x) => s + (x ? x.h : 0) + lab, 0) + (rows.length - 1) * 1.6 * u;
    },
    draw(x, y, w) {
      this.fits.forEach((fit, i) => {
        if (!fit) return;
        if (lab) { ctx.font = pstFI(700)(1.9 * u); ctx.fillStyle = o.labelColor; ctx.textAlign = o.align === 'center' ? 'center' : 'left'; ctx.fillText(rows[i][0].toUpperCase(), o.align === 'center' ? x + w / 2 : x, y + 1.9 * u); y += lab; }
        if (ind) { ctx.fillStyle = o.accent; ctx.beginPath(); ctx.arc(x + 1.3 * u, y + fit.s * fit.lh / 2, 0.95 * u, 0, Math.PI * 2); ctx.fill(); }
        pstPut(ctx, fit, x + ind, y, w - ind, { color: i === 0 ? o.color : (o.color2 || o.color), align: o.align });
        y += fit.h + 1.6 * u;
      });
    } };
}
// Lay blocks out top to bottom in an area: text shrinks to fit, photos grow into spare room.
function pstFlow(blocks, area, o = {}) {
  blocks = blocks.filter(Boolean);
  if (!blocks.length || area.h <= 0) return;
  const gaps = blocks.slice(0, -1).reduce((s, b) => s + (b.gap || 0), 0);
  const avail = Math.max(0, area.h - gaps);
  let hs = blocks.map(b => b.measure(area.w, b.max));
  let sum = hs.reduce((s, h) => s + h, 0);
  if (sum > avail && sum > 0) { const k = avail / sum; hs = blocks.map(b => b.measure(area.w, b.max * k)); sum = hs.reduce((s, h) => s + h, 0); }
  let extra = Math.max(0, avail - sum);
  const grow = blocks.reduce((s, b) => s + (b.grow || 0), 0);
  if (grow) { const pool = extra; blocks.forEach((b, i) => { if (!b.grow) return; const add = Math.min(pool * b.grow / grow, (b.growMax || 0) - hs[i]); if (add > 0) { hs[i] += add; extra -= add; } }); }
  let y = area.y, between = 0;
  if (o.align === 'spread' && blocks.length > 1) { between = Math.min(extra / (blocks.length - 1), o.maxGap || Infinity); y += (extra - between * (blocks.length - 1)) / 2; }
  else if (o.align === 'center') y += extra / 2;
  blocks.forEach((b, i) => { b.draw(area.x, y, area.w, hs[i]); y += hs[i] + (b.gap || 0) + between; });
}
// The club's mark: two beamed notes, like the Hub's icon, s tall, top-left at x, y.
function pstNote(ctx, x, y, s, color) {
  const st = s * 0.12, r = s * 0.19, x0 = x + r * 1.1, x1 = x + s * 0.92 - st;
  ctx.save(); ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x0, y + s * 0.1); ctx.lineTo(x1 + st, y); ctx.lineTo(x1 + st, y + s * 0.17); ctx.lineTo(x0, y + s * 0.27); ctx.closePath(); ctx.fill();
  ctx.fillRect(x0, y + s * 0.1, st, s * 0.72); ctx.fillRect(x1, y, st, s * 0.66);
  ctx.beginPath(); ctx.ellipse(x0 - r * 0.62 + st * 0.5, y + s * 0.84, r, r * 0.76, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x1 - r * 0.62 + st * 0.5, y + s * 0.76, r, r * 0.76, -0.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function pstClub(P, x, y, w, o) {
  const { ctx, u } = P, s = o.size || 2.4 * u;
  ctx.font = pstFI(700)(s);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(s * 0.12)}px`;
  // Since 5.3 the club's mark (the Hub's music note) comes before its name.
  const tw = ctx.measureText(PST_CLUB).width, mk = s * 1.2, gap = s * 0.55, total = mk + gap + tw;
  let bx = o.align === 'center' ? x + (w - total) / 2 : x;
  if (o.pill) { const pw = total + 2.6 * s, ph = s * 2.1, px = o.align === 'center' ? x + (w - pw) / 2 : x; ctx.fillStyle = o.pill; pstRR(ctx, px, y, pw, ph, ph / 2); ctx.fill(); bx = px + 1.3 * s; y += (ph - s) / 2; }
  pstNote(ctx, bx, y - s * 0.14, mk, o.color);
  const tx = bx + mk + gap;
  ctx.fillStyle = o.color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(PST_CLUB, tx, y + s * 0.82);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
const pstQrSize = (P) => (P.story ? 20 : P.square ? 16 : 18) * P.u;
function pstFooterH(P) {
  const u = P.u, left = (P.f.cta ? 8.2 * u : 0) + (P.f.link ? 4.2 * u : 0);
  return Math.max(P.qrImg ? pstQrSize(P) + 3.4 * u : 0, left);
}
function pstQrBox(P, x, y, q, o) {
  const { ctx, u } = P, h = q + 3.4 * u, pad = q * 0.09, s = q - 2 * pad;
  ctx.fillStyle = '#FFFFFF'; pstRR(ctx, x, y, q, h, 1.6 * u); ctx.fill();
  if (o.qrBorder) { ctx.strokeStyle = o.qrBorder; ctx.lineWidth = 0.35 * u; ctx.stroke(); }
  if (P.qrImg && P.qrImg !== 'wait') { ctx.imageSmoothingEnabled = false; ctx.drawImage(P.qrImg, x + pad, y + pad, s, s); ctx.imageSmoothingEnabled = true; }
  else { ctx.fillStyle = '#ECE8E0'; pstRR(ctx, x + pad, y + pad, s, s, u); ctx.fill(); ctx.fillStyle = '#7A7684'; ctx.font = pstFI(600)(2 * u); ctx.textAlign = 'center'; ctx.fillText('QR code', x + q / 2, y + pad + s / 2 + 0.7 * u); }
  ctx.fillStyle = '#1B1922'; ctx.font = pstFI(700)(1.8 * u); ctx.textAlign = 'center'; ctx.fillText('Scan to register', x + q / 2, y + q - pad + 2.8 * u);
}
// Call to action (pill), registration link and QR code along the bottom.
function pstFooter(P, o) {
  const { ctx, W, H, u, m, f } = P, q = pstQrSize(P), hasQr = !!P.qrImg;
  const bottom = H - m, leftW = W - 2 * m - (hasQr ? q + 4 * u : 0);
  if (hasQr) pstQrBox(P, W - m - q, bottom - (q + 3.4 * u), q, o);
  let y = bottom;
  if (f.link) {
    const lf = pstFit(ctx, pstShortLink(f.link), { font: pstFI(600), max: 2.6 * u, min: 1.8 * u, lh: 1.2, lines: 1, w: leftW, h: 4 * u });
    if (lf) { y -= lf.h; pstPut(ctx, lf, m, y, leftW, { color: o.link, align: o.align }); y -= 1.4 * u; }
  }
  const cf = f.cta ? pstFit(ctx, f.cta, { font: pstFI(700), max: 3.4 * u, min: 2 * u, lh: 1.15, lines: 1, w: leftW - 6 * u, h: 5 * u }) : null;
  if (cf) {
    ctx.font = cf.font;
    const tw = ctx.measureText(cf.lines[0]).width, pw = Math.min(leftW, tw + 6 * u), ph = cf.s * 2.1;
    const px = o.align === 'center' ? m + (leftW - pw) / 2 : m, py = y - ph;
    pstRR(ctx, px, py, pw, ph, ph / 2);
    if (o.pillLine) { ctx.lineWidth = 0.45 * u; ctx.strokeStyle = o.pillLine; ctx.stroke(); } else { ctx.fillStyle = o.pillBg; ctx.fill(); }
    ctx.fillStyle = o.pillInk; ctx.textAlign = 'center'; ctx.font = cf.font; ctx.fillText(cf.lines[0], px + pw / 2, py + ph / 2 + cf.s * 0.36);
  }
}
// Placeholder art for the photo area: a record and equaliser bars.
function pstArt(P, x, y, w, h) {
  const { ctx, u, C } = P;
  const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, C.main); g.addColorStop(1, C.dark);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  const r = Math.min(w, h) * 0.42, cx = x + w * 0.7, cy = y + h * 0.52;
  ctx.fillStyle = pstA('#0B0912', 0.55); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = pstA('#FFFFFF', 0.1); ctx.lineWidth = 0.35 * u;
  for (let k = 0.45; k < 0.97; k += 0.07) { ctx.beginPath(); ctx.arc(cx, cy, r * k, 0, Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = C.accent; ctx.beginPath(); ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = C.dark; ctx.beginPath(); ctx.arc(cx, cy, r * 0.05, 0, Math.PI * 2); ctx.fill();
  pstEqB(P, { color: pstA('#FFFFFF', 0.28), base: h * 0.3 }, 0).draw(x + P.m, y + h * 0.62, w * 0.42, h * 0.3);
}

/* ---------------- templates ---------------- */
const PST_DRAW = {
  spotlight(P) {   // since 5.3: a dark stage, two spotlights meeting in the middle, everything centred
    const { ctx, W, H, u, m, C, f } = P;
    ctx.fillStyle = pstMix(C.dark, '#000000', 0.6); ctx.fillRect(0, 0, W, H);
    [[W * 0.16, C.accent], [W * 0.84, pstMix(C.main, '#FFFFFF', 0.4)]].forEach(([x0, col]) => {
      const g = ctx.createLinearGradient(x0, 0, W / 2, H * 0.8); g.addColorStop(0, pstA(col, 0.5)); g.addColorStop(1, pstA(col, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0 - 2.5 * u, 0); ctx.lineTo(x0 + 2.5 * u, 0); ctx.lineTo(W * 0.82, H * 0.82); ctx.lineTo(W * 0.18, H * 0.82); ctx.closePath(); ctx.fill();
    });
    const rg = ctx.createRadialGradient(W / 2, H * 0.84, 0, W / 2, H * 0.84, W * 0.6); rg.addColorStop(0, pstA(C.accent, 0.3)); rg.addColorStop(1, pstA(C.accent, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    const ink = '#FFFFFF', soft = pstA('#FFFFFF', 0.82);
    pstClub(P, m, m, W - 2 * m, { color: soft, align: 'center' });
    const top = m + 7 * u, bottom = H - m - pstFooterH(P) - 4 * u, A = bottom - top;
    pstFlow([
      pstTextB(P, f.headline, { font: pstFD(800), max: (P.story ? 15 : P.square ? 11 : 14) * u, min: 5 * u, lh: 0.98, lines: 4, maxH: A * 0.38 }, { color: ink, align: 'center', shadow: C.main, sd: 0.6 * u }, 2.6 * u),
      pstTextB(P, f.tagline, { font: pstFI(600), max: 4.4 * u, min: 2.6 * u, lh: 1.2, lines: 2, maxH: A * 0.13 }, { color: pstLum(C.accent) > 0.2 ? C.accent : soft, align: 'center' }, 4 * u),
      P.photo ? pstPhotoB(P, { base: A * 0.2, growMax: A * (P.square ? 0.34 : 0.44), r: 3 * u, border: { color: pstA(C.accent, 0.9), w: 0.7 * u } }, 4 * u)
        : pstEqB(P, { base: 5 * u, growMax: 14 * u, color: pstA(C.accent, 0.9) }, 4 * u),
      pstInfoB(P, { color: ink, color2: soft, align: 'center', size: 3.8, size2: 3.3, maxH: A * 0.18 }, 3.2 * u),
      pstTextB(P, f.body, { font: pstFI(400), max: 3.2 * u, min: 2.2 * u, lh: 1.35, lines: 5, maxH: A * 0.18 }, { color: soft, align: 'center' }, 0),
    ], { x: m, y: top, w: W - 2 * m, h: A }, { align: 'spread', maxGap: 5 * u });
    pstFooter(P, { pillBg: C.accent, pillInk: pstOn(C.accent), link: soft, align: 'center', qrBorder: '#FFFFFF' });
  },
  gradient(P) {
    const { ctx, W, H, u, m, C, f } = P;
    const g = ctx.createLinearGradient(0, 0, W * 0.6, H); g.addColorStop(0, pstMix(C.main, '#FFFFFF', 0.1)); g.addColorStop(0.55, C.main); g.addColorStop(1, C.dark);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const rg = ctx.createRadialGradient(W * 0.9, H * 0.08, 0, W * 0.9, H * 0.08, W * 0.75); rg.addColorStop(0, pstA(C.accent, 0.42)); rg.addColorStop(1, pstA(C.accent, 0));
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = pstA('#FFFFFF', 0.08); ctx.lineWidth = 1.4 * u;
    [34, 48, 62].forEach(r => { ctx.beginPath(); ctx.arc(W * 0.04, H * 0.93, r * u, 0, Math.PI * 2); ctx.stroke(); });
    const ink = pstOn(pstMix(C.main, C.dark, 0.4)), soft = pstA(ink, 0.84);
    pstClub(P, m, m, W - 2 * m, { color: soft });
    const top = m + 7 * u, bottom = H - m - pstFooterH(P) - 4 * u, A = bottom - top;
    pstFlow([
      pstTextB(P, f.headline, { font: pstFD(700), max: (P.story ? 15 : P.square ? 11 : 14) * u, min: 5 * u, lh: 0.98, lines: 4, maxH: A * 0.38 }, { color: ink }, 2.6 * u),
      pstTextB(P, f.tagline, { font: pstFI(600), max: 4.6 * u, min: 2.6 * u, lh: 1.2, lines: 2, maxH: A * 0.13 }, { color: pstLum(C.accent) > 0.25 ? C.accent : soft }, 4 * u),
      P.photo ? pstPhotoB(P, { base: A * 0.2, growMax: A * (P.square ? 0.36 : 0.48), r: 3 * u, border: { color: pstA('#FFFFFF', 0.9), w: 0.7 * u } }, 4 * u)
        : pstEqB(P, { base: 5 * u, growMax: 14 * u, color: pstA(C.accent, 0.9) }, 4 * u),
      pstInfoB(P, { color: ink, color2: soft, accent: C.accent, bullets: true, maxH: A * 0.17 }, 3.4 * u),
      pstTextB(P, f.body, { font: pstFI(400), max: 3.3 * u, min: 2.2 * u, lh: 1.35, lines: 6, maxH: A * 0.2 }, { color: soft }, 0),
    ], { x: m, y: top, w: W - 2 * m, h: A }, { align: 'spread', maxGap: 5 * u });
    pstFooter(P, { pillBg: '#FFFFFF', pillInk: pstLum(C.main) < 0.3 ? C.main : C.ink, link: soft });
  },
  phototop(P) {
    const { ctx, W, H, u, m, C, f } = P;
    ctx.fillStyle = C.paper; ctx.fillRect(0, 0, W, H);
    const ph = H * (P.story ? 0.47 : P.square ? 0.42 : 0.45);
    if (P.photo) pstCover(ctx, P.photo, 0, 0, W, ph + 4 * u, 0); else pstArt(P, 0, 0, W, ph + 4 * u);
    ctx.fillStyle = C.paper; ctx.beginPath(); ctx.moveTo(0, ph + 2 * u); ctx.lineTo(W, ph - 4 * u); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = C.main; ctx.beginPath(); ctx.moveTo(0, ph + 2 * u); ctx.lineTo(W, ph - 4 * u); ctx.lineTo(W, ph - 2.6 * u); ctx.lineTo(0, ph + 3.4 * u); ctx.closePath(); ctx.fill();
    pstClub(P, m, m, W - 2 * m, { pill: 'rgba(15,12,25,.6)', color: '#FFFFFF', size: 2.2 * u });
    const top = ph + 6 * u, bottom = H - m - pstFooterH(P) - 3.5 * u, A = bottom - top;
    pstFlow([
      pstTextB(P, f.headline, { font: pstFD(700), max: (P.story ? 12 : P.square ? 8.5 : 11) * u, min: 4.4 * u, lh: 1, lines: 3, maxH: A * 0.42 }, { color: C.head }, 1.8 * u),
      pstTextB(P, f.tagline, { font: pstFI(600), max: 4 * u, min: 2.4 * u, lh: 1.2, lines: 2, maxH: A * 0.15 }, { color: C.strong }, 3.4 * u),
      pstInfoB(P, { color: C.ink, color2: C.ink2, accent: C.main, bullets: true, size: 3.6, size2: 3.2, maxH: A * 0.24 }, 3 * u),
      pstTextB(P, f.body, { font: pstFI(400), max: 3.1 * u, min: 2.1 * u, lh: 1.38, lines: 6, maxH: A * 0.3 }, { color: C.ink2 }, 0),
    ], { x: m, y: top, w: W - 2 * m, h: A }, { align: 'spread', maxGap: 4 * u });
    pstFooter(P, { pillBg: C.main, pillInk: C.onMain, link: C.ink2, qrBorder: '#E2DED6' });
  },
  minimal(P) {
    const { ctx, W, H, u, m, C, f } = P;
    ctx.fillStyle = pstMix('#F8F6F1', C.main, 0.04); ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = C.main; ctx.lineWidth = 0.5 * u; ctx.strokeRect(m * 0.45, m * 0.45, W - m * 0.9, H - m * 0.9);
    pstClub(P, m, m, W - 2 * m, { color: C.strong, size: 2.2 * u });
    const top = m + 8 * u, bottom = H - m - pstFooterH(P) - 4 * u, A = bottom - top;
    const bar = { gap: 3.6 * u, max: 1.1 * u, measure: () => 1.1 * u, draw: (x, y) => { ctx.fillStyle = C.main; ctx.fillRect(x, y, 16 * u, 1.1 * u); } };
    pstFlow([
      pstTextB(P, f.headline, { font: pstFD(700), max: (P.story ? 14 : P.square ? 10 : 13) * u, min: 5 * u, lh: 0.98, lines: 4, maxH: A * 0.36 }, { color: C.ink }, 2.6 * u),
      f.headline ? bar : null,
      pstTextB(P, f.tagline, { font: pstFI(500), max: 4 * u, min: 2.4 * u, lh: 1.25, lines: 2, maxH: A * 0.12 }, { color: C.ink2 }, 4 * u),
      P.photo ? pstPhotoB(P, { base: A * 0.22, growMax: A * (P.square ? 0.34 : 0.44), r: 1.4 * u }, 4 * u) : null,
      pstInfoB(P, { color: C.ink, color2: C.ink, labels: true, labelColor: C.strong, size: 3.6, size2: 3.4, maxH: A * 0.24 }, 3.4 * u),
      pstTextB(P, f.body, { font: pstFI(400), max: 3.1 * u, min: 2.1 * u, lh: 1.4, lines: 6, maxH: A * 0.24 }, { color: C.ink2 }, 0),
    ], { x: m, y: top, w: W - 2 * m, h: A }, { align: 'spread', maxGap: 5 * u });
    pstFooter(P, { pillLine: C.main, pillInk: C.strong, link: C.ink2, qrBorder: pstA(C.main, 0.4) });
  },
  retro(P) {
    const { ctx, W, H, u, m, C, f } = P;
    ctx.fillStyle = C.cream; ctx.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H * 0.16, R = Math.hypot(W, H);
    ctx.fillStyle = pstA(C.main, 0.06);
    for (let i = 0; i < 28; i += 2) { const a0 = (i / 28) * Math.PI * 2, a1 = ((i + 1) / 28) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * Math.cos(a0), cy + R * Math.sin(a0)); ctx.lineTo(cx + R * Math.cos(a1), cy + R * Math.sin(a1)); ctx.closePath(); ctx.fill(); }
    const stripes = [C.accent, pstMix(C.accent, C.main, 0.5), C.main, C.dark];
    pstStripes(P, H - 3.2 * u, 3.2 * u, stripes.slice(1));
    pstClub(P, m, m, W - 2 * m, { color: C.dark, size: 2.3 * u, align: 'center' });
    const top = m + 7 * u, bottom = H - m - pstFooterH(P) - 4 * u, A = bottom - top;
    pstFlow([
      pstTextB(P, f.headline, { font: pstFD(700), max: (P.story ? 14 : P.square ? 10 : 13) * u, min: 5 * u, lh: 1, lines: 4, maxH: A * 0.34 }, { color: C.dark, align: 'center', shadow: C.accent, sd: 0.7 * u }, 2.4 * u),
      pstTextB(P, f.tagline, { font: pstFI(700), max: 4 * u, min: 2.4 * u, lh: 1.2, lines: 2, maxH: A * 0.12 }, { color: C.strong, align: 'center' }, 3.2 * u),
      pstStripesB(P, { h: 7 * u, colors: stripes }, 3.2 * u),
      P.photo ? pstPhotoB(P, { base: A * 0.2, growMax: A * (P.square ? 0.3 : 0.4), r: 3 * u, border: { color: C.dark, w: 0.7 * u } }, 3.2 * u) : null,
      pstInfoB(P, { color: C.dark, color2: C.ink2, align: 'center', size: 3.8, size2: 3.3, maxH: A * 0.2 }, 3 * u),
      pstTextB(P, f.body, { font: pstFI(500), max: 3.1 * u, min: 2.1 * u, lh: 1.38, lines: 5, maxH: A * 0.2 }, { color: C.ink2, align: 'center' }, 0),
    ], { x: m, y: top, w: W - 2 * m, h: A }, { align: 'spread', maxGap: 5 * u });
    pstFooter(P, { pillBg: C.dark, pillInk: C.cream, link: C.ink2, align: 'center', qrBorder: C.dark });
  },
};
// Paint a design onto a context sized W × H (poster pixels; thumbnails scale the context).
function pstPaint(ctx, W, H, d, f, x = {}) {
  const u = Math.min(W, H) / 100;
  const want = d.qr && !!f.link && !PST.qrFailed;
  const P = { ctx, W, H, u, m: 6.5 * u, C: pstColors(d), f, photo: x.photo || null, qrImg: want ? (x.qr || 'wait') : null, story: H / W > 1.6, square: Math.abs(H - W) < 2 };
  ctx.save(); ctx.textBaseline = 'alphabetic';
  (PST_DRAW[d.template] || PST_DRAW.gradient)(P);
  ctx.restore();
}

/* ---------------- fonts, QR code, canvases ---------------- */
function pstFonts() {
  if (PST.fonts) return PST.fonts;
  const list = ['700 64px "Bricolage Grotesque"', '600 64px "Bricolage Grotesque"', '400 32px Inter', '500 32px Inter', '600 32px Inter', '700 32px Inter'];
  const load = (document.fonts && document.fonts.load) ? Promise.all(list.map(fn => document.fonts.load(fn).catch(() => null))) : Promise.resolve();
  PST.fonts = Promise.race([load, new Promise(r => setTimeout(r, 2500))]).then(() => {
    PST.fontsReady = true; PST.thumbs = {}; PST.drawn = '';
    if (S.view === 'poster') pstQueueDraw();
    if (S.view === 'poster' || (S.view === 'activity' && S.act && S.act.tab === 'publicity')) scheduleRender();
  });
  return PST.fonts;
}
// qrcodejs from cdnjs (exact version), loaded the first time a QR code is wanted.
function pstQrLib() {
  if (typeof window.QRCode === 'function') return Promise.resolve();
  if (!PST.qrLoad) {
    PST.qrLoad = loadScript(PST_QR_SRC).then(() => { if (typeof window.QRCode !== 'function') throw new Error('QR'); PST.qrFailed = false; })
      .catch((e) => { PST.qrLoad = null; PST.qrFailed = true; throw e; });
  }
  return PST.qrLoad;
}
function pstQrCanvas(link) {
  const text = pstQrText(link);
  if (!text || typeof window.QRCode !== 'function') return null;
  if (PST.qr[text]) return PST.qr[text];
  try {
    const div = document.createElement('div');
    new window.QRCode(div, { text, width: 512, height: 512, colorDark: '#000000', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M });
    const c = div.querySelector('canvas');
    if (c && c.width) return (PST.qr[text] = c);
  } catch (e) { console.warn('QR code', e); }
  return null;
}
function pstCanvasEl() {
  if (!PST.canvas) {
    const c = document.createElement('canvas');
    c.className = 'pst-canvas'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Poster preview');
    PST.canvas = c;
  }
  return PST.canvas;
}
// Draw the maker's full-size canvas now.
function pstDrawMain() {
  const a = actById(PST.actId);
  if (!a || !PST.design) return null;
  const d = PST.design, f = pstFields(a, d), sz = PST_SIZES[d.size];
  if (d.qr && f.link && !PST.qrFailed && typeof window.QRCode !== 'function') pstQrLib().then(() => pstQueueDraw(true), () => { PST.drawn = ''; scheduleRender(); });
  const c = pstCanvasEl();
  if (c.width !== sz.w || c.height !== sz.h) { c.width = sz.w; c.height = sz.h; }
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, sz.w, sz.h);
  const qr = d.qr && f.link ? pstQrCanvas(f.link) : null;
  pstPaint(ctx, sz.w, sz.h, d, f, { photo: PST.photo && PST.photo.actId === a.id ? PST.photo.img : null, qr });
  PST.drawn = pstKey(a);
  return c;
}
const pstKey = (a) => JSON.stringify([a.id, PST.design, pstFields(a, PST.design), PST.photo ? PST.photo.url : '', typeof window.QRCode === 'function', PST.qrFailed, PST.fontsReady]);
function pstQueueDraw(force) {
  if (force) PST.drawn = '';
  if (PST.queued) return;
  PST.queued = true;
  requestAnimationFrame(() => { PST.queued = false; if (S.view === 'poster') pstDrawMain(); });
}
// A small picture of a design for the activity card and the template buttons (cached).
function pstThumb(a, d, cssW) {
  const f = pstFields(a, d), sz = PST_SIZES[d.size], w = cssW * 2, s = w / sz.w;
  const key = JSON.stringify([d, f, w, PST.fontsReady, PST.qrFailed]);
  if (PST.thumbs[key]) return PST.thumbs[key];
  const c = document.createElement('canvas');
  c.width = Math.round(sz.w * s); c.height = Math.round(sz.h * s);
  const ctx = c.getContext('2d');
  ctx.scale(s, s);
  pstPaint(ctx, sz.w, sz.h, d, f, { qr: d.qr && f.link ? pstQrCanvas(f.link) : null });
  const url = c.toDataURL('image/png');
  if (Object.keys(PST.thumbs).length > 60) PST.thumbs = {};
  return (PST.thumbs[key] = url);
}
// Fonts and the QR code ready, then the PNG.
async function pstExport(a) {
  await pstFonts();
  if (PST.design.qr && pstFields(a, PST.design).link) {
    try { await pstQrLib(); } catch (_) { toast('The QR code couldn’t be made (no connection to the QR code maker), so this copy has no QR code.', true); }
  }
  const c = pstDrawMain();
  if (!c) throw new Error('Open the poster maker first.');
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Couldn’t make the PNG. Try again.'))), 'image/png'));
}
function pstSaveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = name; link.rel = 'noopener';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ---------------- photo (stays on this device) ---------------- */
function pstPhotoInput() {
  if (PST.input && PST.input.isConnected) return PST.input;
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.id = 'pst-photo-input'; inp.className = 'pst-file-input'; inp.tabIndex = -1;
  inp.setAttribute('aria-hidden', 'true');
  inp.addEventListener('change', () => { const file = inp.files && inp.files[0]; inp.value = ''; if (file) pstSetPhoto(file); });
  document.body.appendChild(inp);
  return (PST.input = inp);
}
function pstClearPhoto() { if (PST.photo) { try { URL.revokeObjectURL(PST.photo.url); } catch (_) { /* fine */ } } PST.photo = null; }
function pstSetPhoto(file) {
  if (!/^image\//i.test(str(file.type)) && !/\.(jpe?g|png|gif|webp|bmp|avif)$/i.test(str(file.name))) return toast('Choose a photo (JPG, PNG or WebP).', true);
  if (file.size > 40 * 1024 * 1024) return toast('That photo is over 40 MB. Choose a smaller one.', true);
  const url = URL.createObjectURL(file), img = new Image(), actId = PST.actId;
  img.onload = () => { pstClearPhoto(); PST.photo = { img, url, name: str(file.name) || 'photo', actId }; PST.drawn = ''; render(); pstQueueDraw(true); };
  img.onerror = () => { URL.revokeObjectURL(url); toast('That photo couldn’t be opened. Try a JPG or PNG (iPhone HEIC photos may need converting).', true); };
  img.src = url;
}

/* ---------------- the card on the Publicity tab ---------------- */
function pstCard(a) {
  if (!a || isCrew() || !['planning', 'held', 'closed'].includes(a.stage)) return '';
  pstFonts();
  const saved = pstSaved(a.id), d = saved ? pstNorm(saved) : pstDefault(a), can = pstCanSave(a);
  const thumb = pstThumb(a, d, 120);
  return `<div class="card pst-card"><div class="card-head"><div><h3>Poster</h3><div class="sub">Made here from the text above: choose a template, add a photo, then download it or save it to the club’s posters folder on Drive</div></div>${saved ? '<span class="chip chip-approved plain">Design saved</span>' : ''}</div>
    <div class="card-body pst-card-body"><img class="pst-thumb" src="${thumb}" alt="Poster design preview">
      <div class="stack" style="gap:10px;min-width:0;flex:1">
        <p class="small" style="color:var(--ink-2)">${saved ? `${esc(PST_TEMPLATES[d.template])} · ${esc(PST_SIZES[d.size].label)} · ${esc(pstThemeLabel(d))}<br><span class="muted">Saved by ${esc(saved.lastEditedByName || '')}, ${esc(fmtStamp(saved.updatedAt))}</span>` : 'No design saved yet. The maker starts from the Publicity text and the event details.'}</p>
        <div class="row row-wrap"><button class="btn ${can ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="pst-open" data-id="${esc(a.id)}">${ic('image', 14)} ${can ? 'Design the poster' : 'Open the poster maker'}</button></div>
        ${can ? '' : `<p class="small muted">${a.stage === 'closed' ? 'This activity is closed. You can still download a copy.' : 'Publicity, Multimedia, the director, President or VP save the design. You can still download a copy.'}</p>`}
      </div></div></div>`;
}
HOOKS.actCards.push((a, tab) => tab === 'publicity' ? pstCard(a) : '');

/* ---------------- the maker (page view) ---------------- */
function pstOpen(aid) {
  const a = actById(aid);
  if (!a) return toast('That activity no longer exists.', true);
  if (PST.actId !== aid) { PST.design = null; PST.needFolder = false; }
  if (PST.photo && PST.photo.actId !== aid) pstClearPhoto();
  pstSyncDesign(a);
  pstPhotoInput();
  pstFonts();
  if (typeof driveMode === 'function' && driveMode() === 'live' && pstCanDrive(a)) drivePreload();
  S.view = 'poster'; S.navOpen = false; closeModal(); render(); window.scrollTo(0, 0);
}
function pstDriveHtml(a) {
  if (typeof driveMode !== 'function') return '';
  const mode = driveMode(), open = ['planning', 'held'].includes(a.stage);
  const jobs = DRIVE.jobs.filter(j => j.actId === a.id && j.poster && j.uid === driveMeUid());
  const onDrive = pstCleanFiles((pstSaved(a.id) || {}).files);
  const out = [];
  if (mode === 'off') out.push(`<p class="small muted">Google Drive upload isn’t set up yet, so download the PNG and put it in the club’s posters folder yourself.</p>`);
  else if (!open) out.push(`<p class="small muted">This activity is closed. Download the PNG instead.</p>`);
  else if (!pstCanDrive(a)) out.push(`<p class="small muted">Saving posters to Drive is for the Publicity and Multimedia Exco, the director, President, VP and Advisors. Download the PNG instead.</p>`);
  else {
    const f = pstFolder(), fUrl = f ? driveSafeUrl(f.folderUrl) : '';
    if (!f) out.push(`<div class="notice info">${ic('folder', 17)}<div><b>${PST.needFolder ? 'Choose the posters folder first.' : 'Posters have their own Drive folder.'}</b> They’re kept apart from the events’ photos and videos.${pstCanSetFolder() ? ` Choose it once; make a folder called “Posters” in Drive first if there isn’t one.<div style="margin-top:8px"><button class="btn btn-primary btn-sm" data-act="pst-folder">${ic('folder', 14)} Choose posters folder</button></div>` : ' Ask the Publicity Exco or an Advisor to choose it.'}</div></div>`);
    else out.push(`<p class="small muted">${mode === 'demo' ? 'Demo mode: Google sign-in and the upload are simulated. ' : ''}Saves a copy in the posters folder ${fUrl ? `<a class="ext-link" href="${esc(fUrl)}" target="_blank" rel="noopener noreferrer">${esc(f.folderName || 'Posters')}</a>` : `<b>${esc(f.folderName || 'Posters')}</b>`}, not the event’s photos folder.${pstCanSetFolder() ? ` <button class="link-btn" data-act="pst-folder">Change folder</button>` : ''}</p>`);
  }
  if (onDrive.length) out.push(`<div class="pst-ondrive small"><b>Saved on Drive</b>${onDrive.slice(-5).reverse().map(x => `<div><a class="ext-link" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.name)}</a> <span class="muted">· ${esc(x.byName)}${x.at ? ` · ${esc(fmtStamp(x.at))}` : ''}</span></div>`).join('')}</div>`);
  if (jobs.length) out.push(`<div class="drv-jobs">${jobs.map(driveJobRow).join('')}</div>`);
  return `<div class="pst-drive">${out.join('')}</div>`;
}
// After the upload: add the copy to the poster record. The design saved with it is the one exported,
// if it had unsaved changes; otherwise the saved design is kept as it is.
async function pstDriveRecord(job) {
  const res = job.result || {};
  const entry = { id: str(res.id).slice(0, 200), name: (str(res.name) || job.name).slice(0, 300),
    url: pstUrlOk(res.webViewLink) ? str(res.webViewLink) : `https://drive.google.com/file/d/${encodeURIComponent(str(res.id))}/view`,
    at: now(), byName: str(S.me.name).slice(0, 120) };
  let saved = null;
  try { saved = await Backend.getDoc('posters', job.actId); } catch (_) { saved = pstSaved(job.actId); }
  const design = (job.dirty || !saved) ? job.design : pstNorm(saved);
  const files = [...pstCleanFiles(saved && saved.files).filter(f => f.id !== entry.id), entry].slice(-20);
  const data = { ...pstDesignData(design), files, ...actStampData() };
  try { await Backend.setDoc('posters', job.actId, data); }
  catch (e) { throw new DriveError('fatal', `The poster is in Google Drive, but the Hub couldn’t note it: ${friendlyError(e)}`); }
  if (PST.actId === job.actId && job.dirty) { PST.dirty = false; PST.base = data.updatedAt; }
}
function pstFieldHint(a, k) {
  const o = str((PST.design || {}).fields[k]);
  if (o === '') return `<span class="help">${k === 'when' || k === 'venue' ? 'From the event details' : 'From the Publicity tab'}</span>`;
  return `<button type="button" class="link-btn small pst-reset" data-act="pst-reset" data-k="${k}">${ic('undo', 12)} Use the ${k === 'when' || k === 'venue' ? 'event details' : 'Publicity text'}</button>`;
}
function renderPosterMaker() {
  const a = actById(PST.actId);
  if (!a || isCrew() || !['planning', 'held', 'closed'].includes(a.stage)) {
    return pageHead('Poster maker', 'Open an activity’s Publicity tab to make its poster.', `<button class="btn btn-ghost" data-act="nav" data-view="activities">${ic('chevL', 16)} Activities</button>`);
  }
  pstSyncDesign(a);
  pstFonts();
  const d = PST.design, f = pstFields(a, d), can = pstCanSave(a), saved = pstSaved(a.id), sz = PST_SIZES[d.size];
  const mode = typeof driveMode === 'function' ? driveMode() : 'off';
  const driveBtn = mode !== 'off' && ['planning', 'held'].includes(a.stage) && pstCanDrive(a);
  const tiles = Object.entries(PST_TEMPLATES).map(([k, l]) => `<button type="button" class="pst-tile ${d.template === k ? 'on' : ''}" data-act="pst-tpl" data-t="${k}" aria-pressed="${d.template === k}"><img src="${pstThumb(a, { ...d, template: k, qr: false }, 70)}" alt=""><span>${esc(l)}</span></button>`).join('');
  const sws = Object.entries(PST_THEMES).map(([k, t]) => `<button type="button" class="pst-sw ${d.theme === k ? 'on' : ''}" style="--sw:${t.main};--sw2:${t.accent}" data-act="pst-theme" data-t="${k}" aria-pressed="${d.theme === k}" aria-label="${esc(t.label)}" title="${esc(t.label)}"></button>`).join('');
  const custom = d.theme === 'custom' && pstIsHex(d.color) ? d.color : '#C2185B';
  const fields = PST_FIELDS.map(([k, label, max, area]) => {
    const v = f[k], id = `pst-f-${k}`;
    return `<div class="field ${k === 'when' || k === 'venue' ? '' : 'full'}"><label for="${id}">${esc(label)}</label>${area
      ? `<textarea class="input" id="${id}" data-pstf="${k}" rows="4" maxlength="${max}">${esc(v)}</textarea>`
      : `<input class="input" id="${id}" data-pstf="${k}" maxlength="${max}" value="${esc(v)}" ${k === 'link' ? 'inputmode="url" spellcheck="false"' : ''}>`}<span data-pst-hint="${k}">${pstFieldHint(a, k)}</span></div>`;
  }).join('');
  return `<div class="doc-top"><button class="link-btn small" data-act="pst-back">${ic('chevL', 14)} ${esc(a.title)}</button></div>
  ${pageHead('Poster maker', `${esc(a.title)}. Pick a size and a template, check the text, add a photo, then download it or save it to the club’s posters folder on Drive.`)}
  <div class="pst-grid">
    <div class="pst-left"><div class="card pst-preview">
      <div class="pst-stage" data-pst-stage></div>
      <div class="pst-actions">
        <button class="btn btn-primary" data-act="pst-download">${ic('clq-dl', 16)} Download PNG</button>
        <button class="btn btn-ghost" data-act="pst-canva" data-pst-canva>${ic('external', 16)} Edit in Canva</button>
        ${driveBtn ? `<button class="btn btn-ghost" data-act="pst-drive">${ic('upload', 16)} Save to Drive</button>` : ''}
        ${can ? `<button class="btn ${PST.dirty ? 'btn-primary' : 'btn-ghost'}" data-act="pst-save" data-pstsave>${ic('check', 16)} ${PST.dirty ? 'Save design' : saved ? 'Design saved' : 'Save design'}</button>` : ''}
      </div>
      ${pstDriveHtml(a)}
      <p class="small muted">${sz.w} × ${sz.h} px PNG${saved ? ` · design saved by ${esc(saved.lastEditedByName || '')}, ${esc(fmtStamp(saved.updatedAt))}` : ''}${can ? '' : ' · you can download a copy; the design is saved by Publicity, Multimedia, the director, President or VP'}</p>
    </div></div>
    <div class="pst-right stack">
      <div class="card"><div class="card-head"><div><h3>Size</h3></div></div><div class="card-body"><div class="seg pst-seg" role="group" aria-label="Poster size">${Object.entries(PST_SIZES).map(([k, s]) => `<button type="button" class="${d.size === k ? 'on' : ''}" data-act="pst-size" data-s="${k}" aria-pressed="${d.size === k}">${esc(s.label)}</button>`).join('')}</div></div></div>
      <div class="card"><div class="card-head"><div><h3>Template</h3></div></div><div class="card-body"><div class="pst-tiles">${tiles}</div></div></div>
      <div class="card"><div class="card-head"><div><h3>Colours</h3><div class="sub">${esc(pstThemeLabel(d))}</div></div></div><div class="card-body"><div class="pst-sws">${sws}
        <label class="pst-sw pst-sw-custom ${d.theme === 'custom' ? 'on' : ''}" style="--sw:${custom}" title="Custom colour"><input type="color" id="pst-color" data-pst-color value="${custom}" aria-label="Custom colour"></label></div></div></div>
      <div class="card"><div class="card-head"><div><h3>Photo & QR code</h3></div></div><div class="card-body stack" style="gap:12px">
        <div class="row row-wrap">${PST.photo && PST.photo.actId === a.id
          ? `<span class="chip chip-accent plain pst-photo-name">${ic('image', 12)} ${esc(PST.photo.name)}</span><button type="button" class="btn btn-ghost btn-sm" data-act="pst-photo">Change</button><button type="button" class="btn btn-ghost btn-sm" data-act="pst-photo-clear">${ic('x', 13)} Remove</button>`
          : `<button type="button" class="btn btn-subtle btn-sm" data-act="pst-photo">${ic('image', 14)} Add a photo</button>`}</div>
        <p class="small muted" style="margin-top:-4px">The photo stays on this device. It isn’t uploaded or saved with the design, only drawn into the PNG.</p>
        <label class="check"><input type="checkbox" id="pst-qr" data-change="pst-qr" ${d.qr && f.link ? 'checked' : ''} ${f.link ? '' : 'disabled'}> QR code of the registration link</label>
        ${!f.link ? '<p class="small muted" style="margin-top:-4px">Add the registration link below to use a QR code.</p>' : PST.qrFailed && d.qr ? '<p class="small" style="color:var(--rejected);margin-top:-4px">The QR code maker couldn’t load. Check your connection; the poster works without it.</p>' : ''}
      </div></div>
      <div class="card"><div class="card-head"><div><h3>Text</h3><div class="sub">Starts from the Publicity tab and the event details; changes here only affect the poster</div></div></div>
        <div class="card-body"><div class="form-grid">${fields}</div></div></div>
    </div>
  </div>`;
}
HOOKS.views.poster = { title: 'Poster maker', render: renderPosterMaker, parent: 'activities', crew: false };
HOOKS.afterRender.push(() => {
  if (S.view !== 'poster') return;
  const slot = document.querySelector('[data-pst-stage]');
  if (!slot) return;
  const c = pstCanvasEl();
  if (c.parentNode !== slot) slot.appendChild(c);
  const a = actById(PST.actId);
  if (a && PST.design && PST.drawn !== pstKey(a)) pstDrawMain();
});

function pstDirty() {
  PST.dirty = true;
  const b = document.querySelector('[data-pstsave]');
  if (b && !b.classList.contains('btn-primary')) { b.classList.remove('btn-ghost'); b.classList.add('btn-primary'); b.innerHTML = `${ic('check', 16)} Save design`; }
}
function pstSet(patch) { Object.assign(PST.design, patch); pstDirty(); render(); pstQueueDraw(true); }
// Typing in a text field: keep it as an override only if it differs from the source.
document.addEventListener('input', (e) => {
  const el = e.target;
  if (!el || !el.matches || S.view !== 'poster' || !PST.design) return;
  if (el.matches('[data-pstf]')) {
    const a = actById(PST.actId); if (!a) return;
    const k = el.dataset.pstf, src = pstSource(a)[k], v = el.value, hadLink = !!pstFields(a, PST.design).link;
    PST.design.fields[k] = v === src ? '' : v.trim() === '' ? ' ' : v;
    pstDirty(); pstQueueDraw();
    const h = document.querySelector(`[data-pst-hint="${k}"]`); if (h) h.innerHTML = pstFieldHint(a, k);
    if (k === 'link' && hadLink !== !!pstFields(a, PST.design).link) scheduleRender();
  } else if (el.matches('[data-pst-color]') && pstIsHex(el.value)) {
    PST.design.theme = 'custom'; PST.design.color = el.value.toLowerCase();
    pstDirty(); pstQueueDraw();
  }
});
document.addEventListener('change', (e) => { if (e.target && e.target.matches && e.target.matches('[data-pst-color]') && S.view === 'poster') render(); });

Object.assign(ACTS, {
  'pst-open'(d) { pstOpen(d.id); },
  async 'pst-back'() {
    const a = actById(PST.actId);
    if (PST.dirty && a && pstCanSave(a) && !(await confirmDialog({ title: 'Leave without saving the design?', body: 'Your changes to the poster design aren’t saved yet. The next person will start from the last saved design.', confirm: 'Leave', danger: true }))) return;
    if (PST.dirty) { PST.design = null; PST.dirty = false; }
    if (a) openActivity(a.id, 'publicity'); else { S.view = 'activities'; render(); }
  },
  'pst-size'(d) { if (PST_SIZES[d.s]) pstSet({ size: d.s }); },
  'pst-tpl'(d) { if (PST_TEMPLATES[d.t]) pstSet({ template: d.t }); },
  'pst-theme'(d) { if (PST_THEMES[d.t]) pstSet({ theme: d.t }); },
  'pst-reset'(d) { if (PST.design && PST.design.fields[d.k] != null) { PST.design.fields[d.k] = ''; pstDirty(); render(); pstQueueDraw(true); } },
  'pst-photo'() { pstPhotoInput().click(); },
  'pst-photo-clear'() { pstClearPhoto(); PST.drawn = ''; render(); pstQueueDraw(true); },
  async 'pst-download'(d, el) {
    const a = actById(PST.actId); if (!a || !PST.design) return;
    await withBusy(el, async () => {
      try { const blob = await pstExport(a); pstSaveBlob(blob, pstFileName(a)); toast('Poster downloaded'); }
      catch (e) { toast(e.message || friendlyError(e), true); }
    });
  },
  async 'pst-save'(d, el) {
    const a = actById(PST.actId); if (!a || !PST.design) return;
    if (!pstCanSave(a)) return toast('Publicity, Multimedia, the director, President, VP or an Advisor save the design, while the activity is being planned or just held.', true);
    const kept = pstCleanFiles((pstSaved(a.id) || {}).files);   // copies already on Drive stay listed
    const data = { ...pstDesignData(PST.design), ...(kept.length ? { files: kept } : {}), ...actStampData() };
    await withBusy(el, async () => {
      try { await Backend.setDoc('posters', a.id, data); PST.dirty = false; PST.base = data.updatedAt; toast('Design saved. The next person carries on from here.'); render(); }
      catch (e) { toast(friendlyError(e), true); }
    });
  },
  'pst-drive'(d, el) {
    const a = actById(PST.actId); if (!a || !PST.design) return;
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    if (typeof driveMode !== 'function' || driveMode() === 'off') return toast('Google Drive upload isn’t set up yet. Download the PNG instead.', true);
    if (!pstCanDrive(a)) return toast('Saving posters to Drive is for the Publicity and Multimedia Exco, the director, President, VP and Advisors.', true);
    if (!pstFolder()) { PST.needFolder = true; render(); return toast(pstCanSetFolder() ? 'Choose the posters folder first.' : 'The posters folder hasn’t been chosen yet. Ask the Publicity Exco or an Advisor.', true); }
    const conn = driveConnected() ? Promise.resolve() : driveConnect();   // started inside the click: Google opens a pop-up
    return withBusy(el, async () => {
      try { await conn; } catch (e) { if (e.kind !== 'cancel') toast(e.message || friendlyError(e), true); return; }
      const dest = pstFolder(), now_ = actById(a.id) || a;
      if (!dest) return;
      PST.needFolder = false;
      try {
        const blob = await pstExport(now_);
        const name = pstDriveName(now_);
        const file = new File([blob], name, { type: 'image/png' });
        DRIVE.jobs.push({ id: 'dj' + (++DRIVE.seq), actId: now_.id, uid: driveMeUid(), file, origName: name, size: file.size, mime: 'image/png', kind: 'image', name, n: 0,
          sent: 0, state: 'queued', msg: '', session: '', result: null, cancel: false, poster: true,
          dest: { folderId: dest.folderId, folderName: str(dest.folderName) || 'Posters', folderUrl: driveSafeUrl(dest.folderUrl), grantParent: '' },
          record: pstDriveRecord, design: JSON.parse(JSON.stringify(PST.design)), dirty: PST.dirty });
        toast('Saving the poster to Google Drive…'); scheduleRender(); driveRun();
      } catch (e) { toast(e.message || friendlyError(e), true); }
    });
  },
  'pst-folder'(d, el) {
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    if (!pstCanSetFolder() || typeof driveMode !== 'function' || driveMode() === 'off') return;
    const conn = driveConnected() ? Promise.resolve() : driveConnect();   // inside the click, for Google's pop-up
    return withBusy(el, async () => {
      try { await conn; } catch (e) { if (e.kind !== 'cancel') toast(e.message || friendlyError(e), true); return; }
      const cur = pstFolder();
      if (cur && !(await confirmDialog({ title: 'Change the posters folder?', body: `New posters will be saved in the folder you choose. Posters already saved stay in <b>${esc(cur.folderName || 'the current folder')}</b>.`, confirm: 'Choose another folder' }))) return;
      try {
        const f = await drivePickFolder({ title: 'Choose the folder for posters' });
        if (!f) return;
        await Backend.setDoc('settings', 'posterDrive', { folderId: f.id, folderName: str(f.name).slice(0, 150), folderUrl: f.url, updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name });
        PST.needFolder = false;
        toast(`Posters folder: ${f.name}`); render();
      } catch (e) { toast(e instanceof DriveError ? e.message : friendlyError(e), true); }
    });
  },
});
Object.assign(CHANGES, {
  'pst-qr'(el) { if (PST.design) pstSet({ qr: !!el.checked }); },
});

/* ---------------- demo data ---------------- */
HOOKS.seed.push((ctx) => {
  const om = ctx.get('activities', 'act-openmic');
  const pub = ctx.people.find(p => p.uid === 'demo-pub');
  if (!om || !pub) return;
  ctx.put('posters', 'act-openmic', { size: 'a4', template: 'gradient', theme: 'purple', fields: { ...pstEmptyFields(), tagline: 'Your stage. Your song. Every month.' }, qr: true,
    updatedAt: ctx.t - 1 * ctx.D, lastEditedBy: pub.uid, lastEditedByName: pub.name });
});

/* =====================================================================
   EDIT IN CANVA (since 5.3) — no Canva account link or API: the poster, its background without words, its QR code and its
   words, ready to finish in Canva (free or Pro) at the same size.
   ===================================================================== */
async function pstCanvaBlob(kind) {
  const a = actById(PST.actId); if (!a || !PST.design) throw new Error('Open the poster maker first.');
  const d = PST.design, f = pstFields(a, d), sz = PST_SIZES[d.size];
  await pstFonts();
  if (kind === 'qr') {
    await pstQrLib();
    const q = pstQrCanvas(f.link); if (!q) throw new Error('There is no QR code: add the registration link first.');
    const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const x = c.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, 1024, 1024); x.imageSmoothingEnabled = false; x.drawImage(q, 64, 64, 896, 896);
    return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Couldn’t make the picture.'))), 'image/png'));
  }
  if (kind === 'poster') return pstExport(a);
  // the background: the same design with no words and no QR code, to add your own text in Canva
  const c = document.createElement('canvas'); c.width = sz.w; c.height = sz.h;
  pstPaint(c.getContext('2d'), sz.w, sz.h, { ...d, qr: false }, { ...pstEmptyFields(), when: '', venue: '' }, { photo: PST.photo && PST.photo.actId === a.id ? PST.photo.img : null, qr: null });
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Couldn’t make the picture.'))), 'image/png'));
}
function pstCanvaText(a) {
  const f = pstFields(a, PST.design);
  return [f.headline, f.tagline, f.when, f.venue, f.body, f.cta, pstShortLink(f.link)].map(x => str(x).trim()).filter(Boolean).join('\n');
}
function pstCanvaModal() {
  const a = actById(PST.actId); if (!a || !PST.design) return;
  const sz = PST_SIZES[PST.design.size], f = pstFields(a, PST.design);
  openModal(`${modalHead('Edit in Canva')}<div class="modal-body" data-pst-canva-modal>
    <p style="margin:0 0 12px;color:var(--ink-2)">Finish the poster in Canva, free or Pro. Canva can’t change the words inside a picture, so either change them here first, or use the background and type them in Canva.</p>
    <div class="pst-canva-dl">
      <button class="btn btn-primary btn-sm" data-act="pst-canva-dl" data-k="poster">${ic('clq-dl', 14)} The poster</button>
      <button class="btn btn-ghost btn-sm" data-act="pst-canva-dl" data-k="bg">${ic('clq-dl', 14)} Background only (no words)</button>
      ${PST.design.qr && f.link ? `<button class="btn btn-ghost btn-sm" data-act="pst-canva-dl" data-k="qr">${ic('clq-dl', 14)} The QR code</button>` : ''}
      <button class="btn btn-subtle btn-sm" data-act="pst-canva-copy">${ic('copy', 14)} Copy the words</button>
    </div>
    <ol class="pa-guide" style="margin-top:16px">
      <li><span class="pa-n">1</span><div>In Canva, <b>Create a design</b> → <b>Custom size</b> → <b>${sz.w} × ${sz.h} px</b> → <b>Create new design</b>.</div></li>
      <li><span class="pa-n">2</span><div><b>Uploads</b> → upload what you downloaded, then drag it onto the page so it fills it.</div></li>
      <li><span class="pa-n">3</span><div>Add text (paste the words), stickers or photos on top, then <b>Share → Download</b> as PNG or PDF.</div></li>
    </ol>
  </div><div class="modal-foot"><a class="btn btn-primary" href="https://www.canva.com/" target="_blank" rel="noopener noreferrer">${ic('external', 15)} Open Canva</a></div>`);
}
Object.assign(ACTS, {
  'pst-canva': () => pstCanvaModal(),
  async 'pst-canva-dl'(d, el) {
    const a = actById(PST.actId); if (!a) return;
    const names = { poster: pstFileName(a), bg: pstFileName(a).replace(/\.png$/, '-background.png'), qr: `${slug(a.title || 'activity')}-qr-code.png` };
    await withBusy(el, async () => { try { pstSaveBlob(await pstCanvaBlob(d.k), names[d.k] || names.poster); toast('Downloaded'); } catch (e) { toast(e.message || 'Couldn’t make the picture.', true); } });
  },
  async 'pst-canva-copy'() {
    const a = actById(PST.actId); if (!a) return;
    try { await navigator.clipboard.writeText(pstCanvaText(a)); toast('The words are copied: paste them in Canva'); }
    catch (_) { toast('Couldn’t copy here. Select the words in the poster maker and copy them by hand.', true); }
  },
});
