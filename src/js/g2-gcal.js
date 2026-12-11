/* =====================================================================
   GOOGLE CALENDAR BUSY TIMES (module "cal") — a committee member connects their main Google Calendar on
   My timetable. Their own browser asks Google for their free/busy times (Calendar API freeBusy, permission
   calendar.freebusy: when they are busy, never what the events are) for the next 6 weeks, and keeps only the
   busy times in calBusy/{uid} = { blocks: 'YYMMDD:HHMM-HHMM,…' (club time, Malaysia), from, to, n, syncedAt }.
   Who's free and Suggest times in the Call-a-meeting form count them with the timetable, club meetings and
   events. Read by the committee and Advisors (like timetables), written only by the owner. Google's window
   needs a click, so it's refreshed when the owner presses Sync; the dashboard reminds them after 7 days.
   Uses the Google keys from Club settings (the same OAuth client as Drive). Demo mode makes up busy times and
   never contacts Google.
   ===================================================================== */
const GC_SCOPE = 'https://www.googleapis.com/auth/calendar.freebusy';
const GC_API = 'https://www.googleapis.com/calendar/v3/freeBusy';
const GC_TZ = 'Asia/Kuala_Lumpur', GC_OFFSET = '+08:00';   // the club's time (no daylight saving)
const GC_DAYS = 42, GC_MAX = 350, GC_STALE = 7;
const GC = { token: '', exp: 0, client: null, clientKey: '', wait: null, err: '', cache: {} };

HOOKS.data.calBusy = [];
HOOKS.data.myCalBusy = null;
HOOKS.watch.push(({ w, wd, me }) => {
  GC.err = ''; GC.cache = {};
  if (me.type === 'crew') return;
  wd('myCalBusy', 'calBusy', me.uid, { quiet: true });
  if (me.type === 'admin') w('calBusy', 'calBusy', null, { quiet: true, after: () => setTimeout(ttFreeRefresh, 0) });
});
// Like timetables: a member loads everyone's busy times only once they can call a meeting.
HOOKS.afterRender.push(() => {
  if (!S.me || S.me.type !== 'member' || S.viewAs || S.data.gcAllOn || typeof canCallMeeting !== 'function' || !canCallMeeting()) return;
  S.data.gcAllOn = true;
  const data = S.data;
  watchers.push(Backend.watchCol('calBusy', (list) => { if (S.data !== data) return; S.data.calBusy = list; S.loaded.calBusy = true; scheduleRender(); setTimeout(ttFreeRefresh, 0); }, null,
    () => { if (S.data !== data) return; S.data.calBusy = []; S.loaded.calBusy = true; setTimeout(ttFreeRefresh, 0); }));
});
// Google's sign-in script ready before the Connect / Sync click.
HOOKS.afterRender.push(() => { if (S.view === 'timetable' && typeof driveMode === 'function' && driveMode() === 'live') driveLoadGis().catch(() => {}); });

/* ---------------- stored busy times ---------------- */
const gcHM = (m) => pad2(Math.floor(m / 60)) + pad2(m % 60);
const gcEncode = (blocks) => blocks.map(b => `${b.date.slice(2).replace(/-/g, '')}:${gcHM(b.s)}-${gcHM(b.e)}`).join(',');
function gcDecode(s) {
  return str(s).split(',').map(x => /^(\d{2})(\d{2})(\d{2}):(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(x.trim())).filter(Boolean)
    .map(m => ({ date: `20${m[1]}-${m[2]}-${m[3]}`, s: Number(m[4]) * 60 + Number(m[5]), e: Number(m[6]) * 60 + Number(m[7]) }))
    .filter(b => calIsDate(b.date) && b.s < b.e && b.e <= 1440 && parseDate(b.date).getDate() === Number(b.date.slice(8)) && parseDate(b.date).getMonth() + 1 === Number(b.date.slice(5, 7)));
}
function gcDocOf(uid) {
  const raw = arr(S.data.calBusy).find(d => d.id === uid) || (S.data.myCalBusy && S.data.myCalBusy.id === uid ? S.data.myCalBusy : null);
  if (!raw || !calIsDate(raw.from) || !calIsDate(raw.to)) return null;
  const key = `${raw.syncedAt}|${raw.from}|${raw.to}|${str(raw.blocks).length}`;
  const c = GC.cache[uid];
  if (c && c.key === key) return c.val;
  const val = { from: raw.from, to: raw.to, syncedAt: num(raw.syncedAt), n: num(raw.n), blocks: gcDecode(raw.blocks) };
  GC.cache[uid] = { key, val };
  return val;
}
const gcConnected = (uid) => !!gcDocOf(uid);
const gcCovers = (uid, date) => { const d = gcDocOf(uid); return !!d && date >= d.from && date <= d.to; };
// Busy intervals [[startMin, endMin]] on a date, from the person's Google Calendar (empty outside the synced weeks).
function gcBusyOn(uid, date) {
  const d = gcDocOf(uid);
  return d && date >= d.from && date <= d.to ? d.blocks.filter(b => b.date === date).map(b => [b.s, b.e]) : [];
}
const gcStale = (d) => !!d && (now() - d.syncedAt > GC_STALE * 864e5 || d.to < addDays(todayStr(), 13));

/* ---------------- from Google's answer to per-day blocks ---------------- */
const gcFmt = typeof Intl !== 'undefined' ? new Intl.DateTimeFormat('en-CA', { timeZone: GC_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : null;
function gcWall(ms) {
  const p = {};
  gcFmt.formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
  return { date: `${p.year}-${p.month}-${p.day}`, min: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}
// periods [{ start, end }] (instants) → [{ date, s, e }] in club time, split at midnight, merged, inside from…to.
function gcBlocks(periods, from, to) {
  const days = {};
  arr(periods).forEach(p => {
    const a = Date.parse(p && p.start), b = Date.parse(p && p.end);
    if (!(a < b)) return;
    let s = gcWall(a);
    const e = gcWall(b);
    for (let i = 0; i < GC_DAYS + 2; i++) {
      const last = s.date === e.date, end = last ? e.min : 1440;
      if (s.date >= from && s.date <= to && end > s.min) (days[s.date] = days[s.date] || []).push([s.min, end]);
      if (last || s.date > to) break;
      s = { date: addDays(s.date, 1), min: 0 };
    }
  });
  const out = [];
  Object.keys(days).sort().forEach(date => {
    const merged = [];
    days[date].sort((x, y) => x[0] - y[0]).forEach(([s, e]) => { const l = merged[merged.length - 1]; if (l && s <= l[1]) l[1] = Math.max(l[1], e); else merged.push([s, e]); });
    merged.forEach(([s, e]) => out.push({ date, s, e }));
  });
  return out;
}
// At most GC_MAX blocks: keep whole days only, and say how far the busy times go.
function gcCap(blocks, to) {
  if (blocks.length <= GC_MAX) return { blocks, to };
  const cut = blocks[GC_MAX].date;
  return { blocks: blocks.filter(b => b.date < cut), to: addDays(cut, -1) };
}

/* ---------------- Google sign-in and the free/busy request ---------------- */
function gcClient() {
  const k = driveKeys();
  if (!k) throw new DriveError('fatal', 'Google isn’t set up yet: an Advisor adds the Google keys in Club settings.');
  const hint = str((S.realMe || S.me || {}).email);
  const key = `${k.clientId}|${hint}`;
  if (!GC.client || GC.clientKey !== key) {
    GC.client = google.accounts.oauth2.initTokenClient({ client_id: k.clientId, scope: GC_SCOPE, hint,
      callback: (r) => { const w = GC.wait; GC.wait = null; if (!w) return;
        if (!r || r.error) return w.reject(new DriveError('auth', r && r.error === 'access_denied' ? 'Google Calendar wasn’t connected: reading your free/busy times wasn’t allowed.' : 'Google sign-in didn’t work. Try again.'));
        if (!google.accounts.oauth2.hasGrantedAllScopes(r, GC_SCOPE)) return w.reject(new DriveError('auth', 'Reading your free/busy times wasn’t allowed. Press the button again and tick the box.'));
        GC.token = r.access_token; GC.exp = now() + Math.max(60, num(r.expires_in || 3600) - 120) * 1000;
        w.resolve(); },
      error_callback: (e) => { const w = GC.wait; GC.wait = null; if (!w) return;
        w.reject(new DriveError(e && e.type === 'popup_closed' ? 'cancel' : 'auth', e && e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then press the button again.' : 'Google sign-in was closed.')); } });
    GC.clientKey = key;
  }
  return GC.client;
}
// Must run inside the click: it opens Google's window.
function gcConnect() {
  if (GC.token && now() < GC.exp) return Promise.resolve();
  if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) { driveLoadGis().catch(() => {}); return Promise.reject(new DriveError('auth', 'Google sign-in is still loading. Press the button again in a moment.')); }
  let client;
  try { client = gcClient(); } catch (e) { return Promise.reject(e); }
  return new Promise((resolve, reject) => {
    if (GC.wait) GC.wait.reject(new DriveError('cancel', ''));
    GC.wait = { resolve, reject };
    try { client.requestAccessToken({ prompt: '' }); }
    catch (_) { GC.wait = null; reject(new DriveError('auth', 'Google sign-in didn’t open. Try again.')); }
  });
}
function gcErr(status, body) {
  const e = (body && body.error) || {}, why = str(((e.errors || [])[0] || {}).reason || e.status) + ' ' + str(e.message);
  if (status === 401) { GC.token = ''; GC.exp = 0; return new DriveError('auth', 'Your Google sign-in has expired. Press Sync again.'); }
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(why)) return new DriveError('fatal', 'The Google Calendar API isn’t turned on for the Hub yet. An Advisor turns it on in Google Cloud (setup guide, part 2, section L).');
  if (status === 403 && /insufficient|scope|PERMISSION/i.test(why)) { GC.token = ''; GC.exp = 0; return new DriveError('auth', 'Reading your free/busy times wasn’t allowed. Press Sync again and tick the box.'); }
  if (status === 429 || status >= 500) return new DriveError('retry', 'Google Calendar is busy just now. Try again in a minute.');
  return new DriveError('fatal', `Google Calendar said no (${status || 'no answer'}${why.trim() ? ': ' + why.trim().slice(0, 120) : ''}).`);
}
async function gcFetch(from, to) {
  let r;
  try {
    r = await fetch(GC_API, { method: 'POST', headers: { Authorization: 'Bearer ' + GC.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeMin: `${from}T00:00:00${GC_OFFSET}`, timeMax: `${addDays(to, 1)}T00:00:00${GC_OFFSET}`, timeZone: GC_TZ, items: [{ id: 'primary' }] }) });
  } catch (_) { throw new DriveError('retry', 'Can’t reach Google Calendar. Check the connection and try again.'); }
  let j = null;
  try { j = await r.json(); } catch (_) { j = null; }
  if (!r.ok) throw gcErr(r.status, j);
  const c = j && j.calendars && j.calendars.primary;
  if (!c) throw new DriveError('fatal', 'Google didn’t send your calendar. Try again.');
  if (arr(c.errors).length) throw new DriveError('fatal', `Google couldn’t read your main calendar (${str(c.errors[0] && c.errors[0].reason) || 'unknown'}).`);
  return arr(c.busy);
}
// Made-up busy times for demo mode (a weekly practice, a weekly class club, some one-off evenings).
function gcDemoPeriods(uid, from, days) {
  let h = 2166136261;
  for (const ch of 'demo-cal-' + uid) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rnd = () => ((h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296);
  const at = (date, hm) => `${date}T${hm}:00${GC_OFFSET}`, out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i), dow = (parseDate(date).getDay() + 6) % 7 + 1;
    if (dow === 2) out.push({ start: at(date, '19:00'), end: at(date, '21:00') });
    if (dow === 4) out.push({ start: at(date, '20:00'), end: at(date, '21:30') });
    if (dow === 6) out.push({ start: at(date, '10:00'), end: at(date, '13:00') });
    if (dow <= 5 && rnd() < 0.15) out.push({ start: at(date, '17:30'), end: at(date, '19:00') });
  }
  return out;
}
// Ask Google (or make up, in demo mode), keep the busy times only, save them.
async function gcSync() {
  const uid = str((S.realMe || S.me).uid), from = todayStr(), to = addDays(from, GC_DAYS - 1);
  let periods;
  if (Backend.mode === 'demo') periods = gcDemoPeriods(uid, from, GC_DAYS);
  else { await gcConnect(); periods = await gcFetch(from, to); }
  const c = gcCap(gcBlocks(periods, from, to), to);
  const data = { blocks: gcEncode(c.blocks), from, to: c.to, n: c.blocks.length, syncedAt: now() };
  await Backend.setDoc('calBusy', uid, data);
  return data;
}

/* ---------------- My timetable: the Google Calendar card ---------------- */
const gcTime = (m) => (m >= 1440 ? 'midnight' : fmtTime(ttHHMM(m)));
function gcCard() {
  if (!S.me || isCrew() || S.viewAs) return '';
  const d = gcDocOf(str((S.realMe || S.me).uid)), mode = typeof driveMode === 'function' ? driveMode() : 'off', off = mode === 'off';
  const T = todayStr();
  const next = d ? d.blocks.filter(b => b.date >= T).slice(0, 5) : [];
  const btn = (act, label, cls, icon) => `<button type="button" class="btn ${cls} btn-sm" data-act="${act}"${off && act === 'gc-sync' ? ' disabled' : ''}>${icon ? ic(icon, 14) + ' ' : ''}${label}</button>`;
  const body = !d
    ? `<p class="small" style="margin:0">Connect your main Google Calendar and Who’s free counts its busy times too, for the next ${GC_DAYS / 7} weeks. The Hub copies only <b>when</b> you’re busy, never what the events are.</p>
      <div class="row row-wrap" style="gap:8px">${btn('gc-sync', 'Connect Google Calendar', 'btn-primary', 'calendar')}</div>
      ${off ? '<p class="small muted" style="margin:0">An Advisor sets up the Google keys in Club settings first.</p>' : ''}`
    : `${gcStale(d) ? `<div class="notice">${ic('alert', 17)}<div>Synced ${esc(fmtStamp(d.syncedAt))}. Press <b>Sync now</b> so meeting callers see your current weeks.</div></div>` : ''}
      <p class="small" style="margin:0"><b>${d.n} busy time${d.n === 1 ? '' : 's'}</b> from ${esc(fmtDate(d.from))} to ${esc(fmtDate(d.to))}, counted in Who’s free with your class times.</p>
      ${next.length ? `<div class="list gc-next">${next.map(b => `<div class="li"><div class="li-main"><div class="li-title" style="font-size:13.5px">${esc(fmtDate(b.date))} · ${esc(gcTime(b.s))} – ${esc(gcTime(b.e))}</div></div><span class="chip plain chip-pending">Busy</span></div>`).join('')}</div>` : '<p class="small muted" style="margin:0">No busy times coming up.</p>'}
      <div class="row row-wrap" style="gap:8px">${btn('gc-sync', 'Sync now', gcStale(d) ? 'btn-primary' : 'btn-ghost', 'refresh')}${btn('gc-off', 'Disconnect', 'btn-ghost', '')}</div>`;
  return `<div class="card" data-gcal><div class="card-head"><div><h3>Google Calendar</h3><div class="sub">${d ? `Connected · synced ${esc(fmtStamp(d.syncedAt))}` : 'Not connected'}</div></div></div>
    <div class="card-body stack" style="gap:10px">${body}
      ${GC.err ? `<div class="form-error">${esc(GC.err)}</div>` : ''}
      <p class="small muted" style="margin:0">The committee and Advisors see these times only as busy in Who’s free. Disconnect removes them from the Hub.</p></div></div>`;
}

Object.assign(ACTS, {
  async 'gc-sync'(dd, el) {
    if (S.viewAs) return toast(friendlyError({ code: 'preview' }), true);
    if (typeof driveMode !== 'function' || driveMode() === 'off') return toast('Google isn’t set up yet: an Advisor adds the Google keys in Club settings.', true);
    GC.err = '';
    await withBusy(el, async () => {
      try {
        const d = await gcSync();
        toast(d.n ? `Synced: ${d.n} busy time${d.n === 1 ? '' : 's'} up to ${fmtDate(d.to)}` : 'Synced: no busy times in the next 6 weeks');
      } catch (e) {
        if (e && e.kind === 'cancel') return;
        GC.err = e instanceof DriveError ? e.message : friendlyError(e);
        toast(GC.err, true);
      }
    });
    render();
  },
  async 'gc-off'() {
    if (S.viewAs) return;
    if (!(await confirmDialog({ title: 'Disconnect Google Calendar?', body: 'Your Google busy times are removed from the Hub. Your calendar itself isn’t changed.', confirm: 'Disconnect', danger: true }))) return;
    try {
      await Backend.deleteDoc('calBusy', str((S.realMe || S.me).uid));
      if (GC.token && typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) { try { google.accounts.oauth2.revoke(GC.token, () => {}); } catch (_) { /* fine */ } }
      GC.token = ''; GC.exp = 0; GC.err = '';
      toast('Google Calendar disconnected'); render();
    } catch (e) { toast(friendlyError(e), true); }
  },
});

// Reminder once the synced busy times are a week old (or run out within two weeks).
HOOKS.todos.push(() => {
  if (!S.me || S.me.type !== 'member' || S.viewAs || !S.loaded.myCalBusy) return [];
  const d = gcDocOf(S.me.uid);
  if (!d || !gcStale(d)) return [];
  const days = Math.floor((now() - d.syncedAt) / 864e5);
  return [{ icon: 'calendar', title: 'Sync your Google Calendar', sub: `Last synced ${days === 1 ? 'yesterday' : days + ' days ago'}. Meeting callers see your busy times up to ${fmtDate(d.to)}.`, cta: 'Sync', act: 'data-act="gc-sync"', hot: false }];
});

/* ---------------- demo data: the VP has connected a (made-up) calendar ---------------- */
HOOKS.seed.push((ctx) => {
  if (typeof Intl === 'undefined') return;
  const from = ctx.T, to = addDays(from, GC_DAYS - 1);
  const c = gcCap(gcBlocks(gcDemoPeriods('demo-vp', from, GC_DAYS), from, to), to);
  ctx.put('calBusy', 'demo-vp', { blocks: gcEncode(c.blocks), from, to: c.to, n: c.blocks.length, syncedAt: ctx.t - 2 * ctx.D });
});
