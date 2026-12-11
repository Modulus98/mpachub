/* =====================================================================
   CLUB ACCOUNTS — double entry, kept by the Treasurer (Art. 6.4)
   Journal → cashbook, general ledger, trial balance, income & expenditure,
   financial position. Entries are never deleted: they are voided with a reason.
   Amounts are worked out in sen (whole numbers) so totals always agree.
   ===================================================================== */
const ACCT_DEFAULT = [
  { code: '1000', name: 'Cash in hand', type: 'asset', cash: true },
  { code: '1010', name: 'Bank account', type: 'asset', cash: true },
  { code: '1020', name: 'Club fund held by Student Affairs', type: 'asset', cash: true },
  { code: '1100', name: 'Amounts receivable', type: 'asset', cash: false },
  { code: '1150', name: 'Claims paid, to post with their activity', type: 'asset', cash: false },   // claims (c2-claims.js, since 7.0)
  { code: '1160', name: 'Cash advances to members', type: 'asset', cash: false },   // cash advances (c5-advances.js, since 8.0)
  { code: '2000', name: 'Amounts payable', type: 'liability', cash: false },
  { code: '2010', name: 'Start-up deposit from Student Affairs', type: 'liability', cash: false },
  { code: '2020', name: 'Members’ claims to reimburse', type: 'liability', cash: false },
  { code: '3000', name: 'Accumulated fund', type: 'equity', cash: false },
  { code: '4000', name: 'Membership fees', type: 'income', cash: false },
  { code: '4100', name: 'Event income (tickets, registration)', type: 'income', cash: false },
  { code: '4200', name: 'Sponsorships & donations', type: 'income', cash: false },
  { code: '4300', name: 'College allocation & grants', type: 'income', cash: false },
  { code: '4900', name: 'Other income', type: 'income', cash: false },
  { code: '5000', name: 'Food & refreshments', type: 'expense', cash: false },
  { code: '5010', name: 'Venue & equipment', type: 'expense', cash: false },
  { code: '5020', name: 'Printing & publicity', type: 'expense', cash: false },
  { code: '5030', name: 'Transport', type: 'expense', cash: false },
  { code: '5040', name: 'Prizes, gifts & certificates', type: 'expense', cash: false },
  { code: '5050', name: 'Performers & honoraria', type: 'expense', cash: false },
  { code: '5900', name: 'Other expenses', type: 'expense', cash: false },
];
const ACCT_TYPES = [['asset', 'Assets'], ['liability', 'Liabilities'], ['equity', 'Accumulated fund'], ['income', 'Income'], ['expense', 'Expenses']];
const ACCT_TYPE_LABEL = Object.fromEntries(ACCT_TYPES);
const ACCT_TYPE_ONE = { asset: 'Asset', liability: 'Liability', equity: 'Fund', income: 'Income', expense: 'Expense' };
const ACCT_TYPE_ORDER = ACCT_TYPES.map(t => t[0]);
const ACCT_TABS = [['overview', 'Overview', 'home'], ['journal', 'Journal', 'book'], ['cashbook', 'Cashbook', 'wallet'], ['ledger', 'General ledger', 'list'],
  ['trial', 'Trial balance', 'approvals'], ['income', 'Income & expenditure', 'coins'], ['position', 'Financial position', 'file'], ['chart', 'Chart of accounts', 'tasks']];
// Part C wording → account (first match wins). Expense lines and income lines have their own lists.
const ACCT_KEYWORDS = {
  expenses: [[/refresh|food|drink|meal|snack|catering/i, '5000'], [/venue|sound|light|rental|rent\b|equipment|hall/i, '5010'], [/poster|print|banner|publicity|flyer|sticker|name ?tag/i, '5020'],
    [/transport|bus|grab|taxi|petrol|toll/i, '5030'], [/prize|gift|cert|token|souvenir|trophy/i, '5040'], [/performer|honorari|fee|speaker/i, '5050']],
  income: [[/ticket|registration|entry|admission/i, '4100'], [/sponsor|donation/i, '4200'], [/allocation|college|grant|fund/i, '4300']],
};

/* ---------------- who, chart, money ---------------- */
const acctCanView = () => isAdmin() || !!myRole();
const acctCanEdit = () => isAdmin() || myRole() === 'Treasurer';
const acctIsYmd = (v) => /^\d{4}-\d{2}-\d{2}$/.test(str(v));
const acctTypeFromCode = (code) => ({ 1: 'asset', 2: 'liability', 3: 'equity', 4: 'income' }[str(code)[0]] || 'expense');
let acctCache = { src: undefined, list: null, map: null };
function acctChart() {
  if (acctCache.src !== S.data.accounts || !acctCache.list) {
    const s = S.data.accounts;
    const raw = s && Array.isArray(s.accounts) && s.accounts.length ? s.accounts : ACCT_DEFAULT;
    const list = raw.filter(a => a && str(a.code)).map(a => {
      const type = ACCT_TYPE_LABEL[a.type] ? a.type : acctTypeFromCode(a.code);
      return { code: str(a.code), name: str(a.name) || str(a.code), type, cash: type === 'asset' && !!a.cash };
    }).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
    acctCache = { src: S.data.accounts, list, map: new Map(list.map(a => [a.code, a])) };
  }
  return acctCache.list;
}
const acctKnown = (code) => { acctChart(); return acctCache.map.has(str(code)); };
function acctInfo(code) { acctChart(); return acctCache.map.get(str(code)) || { code: str(code), name: 'Account not in the chart', type: acctTypeFromCode(code), cash: false, unknown: true }; }
const acctLabel = (code) => { const a = acctInfo(code); return `${a.code} ${a.name}`; };
const acctCash = () => acctChart().filter(a => a.cash);
const acctDefaultCash = () => { const c = acctCash(); return (c.find(a => a.code === '1010') || c[0] || {}).code || ''; };
const acctDebitNormal = (type) => type === 'asset' || type === 'expense';
const acctNatural = (type, drMinusCr) => acctDebitNormal(type) ? drMinusCr : -drMinusCr;
const acctCents = (v) => Math.round(num(v) * 100);
const acctMoney = (c) => money(c / 100);
const acctSigned = (c) => c < 0 ? `(${acctMoney(-c)})` : acctMoney(c);
const acctDrCr = (c) => c > 0 ? `${acctMoney(c)} Dr` : c < 0 ? `${acctMoney(-c)} Cr` : '0.00';
const acctSum = (rows, k = 'amt') => rows.reduce((s, r) => s + r[k], 0);
const acctDate = (s) => { if (!acctIsYmd(s)) return str(s); const d = parseDate(s); return `${d.getDate()} ${MON3[d.getMonth()]} ${d.getFullYear()}`; };

// Financial year (Art. 11.1: from one AGM to the next). It starts on the last AGM held, in the Hub or recorded under
// Past records, so it rolls over by itself after each AGM. A date the Treasurer saved counts only if it's later
// (e.g. an AGM that isn't in the Hub); with neither, the term start, else 1 January.
function acctLastAgm(T = todayStr()) {
  return arr(S.data.meetings).filter(m => m.meetingType === 'agm' && m.status !== 'cancelled' && (m.status === 'held' || m.legacy) && acctIsYmd(m.date) && m.date <= T)
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
function acctFyStart() {
  const a = S.data.accounts, s = S.data.settings, agm = acctLastAgm();
  const saved = a && acctIsYmd(a.fyStart) ? a.fyStart : '';
  if (agm && (!saved || agm.date >= saved)) return agm.date;
  if (saved) return saved;
  if (s && acctIsYmd(s.termStart)) return s.termStart;
  return new Date().getFullYear() + '-01-01';
}
const acctFyAgm = () => { const agm = acctLastAgm(); return agm && acctFyStart() === agm.date ? agm : null; };
// Year-to-date figures for a date start at the financial year start ('' = from the very first entry).
const acctYearFrom = (date) => { const fy = acctFyStart(); return date >= fy ? fy : ''; };
// Filters for the statement tabs. Until someone picks dates, the period is this financial year to date.
function acctF() {
  if (!S.acctF) S.acctF = { picked: false, asAt: todayStr(), cash: acctDefaultCash(), gl: acctDefaultCash() || (acctChart()[0] || {}).code || '' };
  if (!S.acctF.picked) { S.acctF.from = acctFyStart(); S.acctF.to = todayStr(); }
  return S.acctF;
}

/* ---------------- journal ---------------- */
const acctLive = (j) => j.status !== 'void';
// Spending already paid out for an activity (sen): claims (c2-claims.js) and cash advances (c5-advances.js), held in 1150.
const acctPaidOut = (actId) => (typeof cxPaidSen === 'function' ? cxPaidSen(actId) : 0) + (typeof advSpentSen === 'function' ? advSpentSen(actId) : 0);
const acctJvById = (id) => S.data.journal.find(j => j.id === id) || null;
const acctJvOrder = (a, b) => str(a.date).localeCompare(str(b.date)) || str(a.ref).localeCompare(str(b.ref), undefined, { numeric: true }) || (a.createdAt || 0) - (b.createdAt || 0);
const acctJvSorted = () => S.data.journal.slice().sort(acctJvOrder);  // oldest first
function acctNextRef() {
  // Entries imported from a CSV file (k-records.js) keep their own refs; only JV-numbers count here.
  const refs = S.data.journal.filter(j => !(j.source || {}).import || /^JV-\d+$/i.test(str(j.ref).trim()));
  const n = Math.max(0, ...refs.map(j => parseInt(str(j.ref).replace(/\D/g, ''), 10) || 0));
  return 'JV-' + String(n + 1).padStart(4, '0');
}
const acctUseCount = (code) => S.data.journal.filter(j => arr(j.lines).some(l => str(l.account) === code)).length;
function acctNewEntry({ date, memo, lines, ref, source }) {
  const td = lines.reduce((s, l) => s + acctCents(l.debit), 0), tc = lines.reduce((s, l) => s + acctCents(l.credit), 0);
  return { date, ref, memo, lines, totalDebit: td / 100, totalCredit: tc / 100, source, status: 'posted', createdBy: S.me.uid, createdByName: S.me.name, createdAt: now() };
}
// Net movement per account (debit − credit, in sen) over live entries.
function acctMovements(dateTest, entryTest) {
  const m = new Map();
  S.data.journal.forEach(j => {
    if (!acctLive(j) || !dateTest(str(j.date)) || (entryTest && !entryTest(j))) return;
    arr(j.lines).forEach(l => { const k = str(l.account); m.set(k, (m.get(k) || 0) + acctCents(l.debit) - acctCents(l.credit)); });
  });
  return m;
}
// The chart, plus any account code that appears in the entries but isn't in the chart.
function acctAccountsIn(mv) {
  const list = acctChart().slice();
  mv.forEach((_, code) => { if (!acctKnown(code)) list.push(acctInfo(code)); });
  return list;
}
// Credit-side total over some account types: equity + income − expenses gives what the fund gained.
const acctCreditSum = (mv, types) => { let s = 0; mv.forEach((v, code) => { if (types.includes(acctInfo(code).type)) s -= v; }); return s; };
// Which accounts a line is set against (for cashbook and ledger particulars).
function acctContra(j, l) {
  const dr = acctCents(l.debit) > 0;
  return [...new Set(arr(j.lines).filter(x => x !== l && str(x.account) !== str(l.account) && (dr ? acctCents(x.credit) > 0 : acctCents(x.debit) > 0)).map(x => acctInfo(x.account).name))].join(', ');
}
function acctJvSummary(j) {
  const side = (k) => [...new Set(arr(j.lines).filter(l => acctCents(l[k]) > 0).map(l => acctInfo(l.account).name))].join(', ');
  return `Dr ${side('debit')} · Cr ${side('credit')}`;
}

/* ---------------- statements (pure: used by the pages, the PDFs and the tests) ---------------- */
function acctIncomeStatement(from, to) {
  const mv = acctMovements(d => d >= from && d <= to);
  const rows = (type) => acctAccountsIn(mv).filter(a => a.type === type).map(a => ({ code: a.code, name: a.name, amt: acctNatural(type, mv.get(a.code) || 0) })).filter(r => r.amt);
  const inc = rows('income'), exp = rows('expense');
  const ti = acctSum(inc), te = acctSum(exp);
  return { from, to, inc, exp, ti, te, net: ti - te };
}
function acctPosition(asAt) {
  const from = acctYearFrom(asAt);
  const bs = acctMovements(d => d <= asAt);
  const rows = (type) => acctAccountsIn(bs).filter(a => a.type === type).map(a => ({ code: a.code, name: a.name, cash: a.cash, amt: acctNatural(type, bs.get(a.code) || 0) })).filter(r => r.amt);
  const assets = rows('asset'), liabs = rows('liability');
  const ta = acctSum(assets), tl = acctSum(liabs);
  const isOpening = (j) => (j.source || {}).kind === 'opening';
  const inYear = (d) => d >= from && d <= asAt;
  // Accumulated fund = brought forward (earlier entries, earlier surpluses, opening balances) + this year's surplus.
  const bf = acctCreditSum(acctMovements(d => d < from), ['equity', 'income', 'expense']) + acctCreditSum(acctMovements(inYear, isOpening), ['equity']);
  const other = acctCreditSum(acctMovements(inYear, j => !isOpening(j)), ['equity']);
  const surplus = acctIncomeStatement(from, asAt).net;
  const cf = bf + other + surplus;
  return { asAt, from, assets, liabs, ta, tl, net: ta - tl, bf, other, surplus, cf, ok: ta - tl === cf };
}
function acctTrialBalance(asAt) {
  const from = acctYearFrom(asAt);
  const bs = acctMovements(d => d <= asAt), yr = acctMovements(d => d >= from && d <= asAt), prior = acctMovements(d => d < from);
  const rows = [];
  let priorPl = 0;
  acctAccountsIn(bs).forEach(a => {
    const pl = a.type === 'income' || a.type === 'expense';
    const m = (pl ? yr : bs).get(a.code) || 0;
    if (pl) priorPl += prior.get(a.code) || 0;
    if (m) rows.push({ code: a.code, name: a.name, type: a.type, dr: m > 0 ? m : 0, cr: m < 0 ? -m : 0 });
  });
  // Earlier years' income and expenses are part of the accumulated fund (there are no closing entries).
  if (priorPl) rows.push({ code: '', name: 'Surplus or deficit of earlier years (accumulated fund)', type: 'equity', dr: priorPl > 0 ? priorPl : 0, cr: priorPl < 0 ? -priorPl : 0, prior: true });
  rows.sort((x, y) => (ACCT_TYPE_ORDER.indexOf(x.type) - ACCT_TYPE_ORDER.indexOf(y.type)) || (x.code || '~').localeCompare(y.code || '~', undefined, { numeric: true }));
  const tdr = acctSum(rows, 'dr'), tcr = acctSum(rows, 'cr');
  return { asAt, from, rows, tdr, tcr, ok: tdr === tcr };
}
function acctLedger(code, from, to) {
  const a = acctInfo(code), pl = a.type === 'income' || a.type === 'expense';
  const openFrom = pl ? acctYearFrom(from) : '';
  let open = 0;
  const rows = [];
  acctJvSorted().forEach(j => {
    if (!acctLive(j)) return;
    const d = str(j.date);
    arr(j.lines).forEach(l => {
      if (str(l.account) !== a.code) return;
      const dr = acctCents(l.debit), cr = acctCents(l.credit);
      if (d < from) { if (d >= openFrom) open += dr - cr; } else if (d <= to) rows.push({ j, l, dr, cr });
    });
  });
  let bal = open, tdr = 0, tcr = 0;
  rows.forEach(r => { bal += r.dr - r.cr; r.bal = bal; tdr += r.dr; tcr += r.cr; });
  return { acct: a, from, to, open, rows, tdr, tcr, close: bal };
}

/* ---------------- activities → accounts ---------------- */
function acctGuess(item, side, chart) {
  const list = chart || acctChart();
  const type = side === 'income' ? 'income' : 'expense';
  const has = (c) => list.some(a => a.code === c && a.type === type);
  const hit = (ACCT_KEYWORDS[side] || []).find(([re]) => re.test(str(item)));
  const want = hit ? hit[1] : (type === 'income' ? '4900' : '5900');
  if (has(want)) return want;
  const fall = type === 'income' ? '4900' : '5900';
  return has(fall) ? fall : ((list.find(a => a.type === type) || {}).code || '');
}
const acctLineNote = (r) => `${str(r.item).trim() || 'Item'}${num(r.qty) !== 1 ? ` (${money(r.unit)} × ${num(r.qty)})` : ''}`.slice(0, 120);
// Journal lines for an activity's Part C: each expense debited, each income credited, and the
// cash account debited with the income received and credited with the spending paid (gross, for the cashbook).
// claims (sen): what was already paid out through claims for this activity (c2-claims.js): that part of the spending is
// taken from 1150 "Claims paid, to post with their activity" instead of the cash account.
function acctActivityLines(fin, pick, cash, claims = 0) {
  const line = financeTotals(fin).line;
  const dr = [], cr = [];
  let ti = 0, te = 0;
  arr(fin && fin.expenses).forEach((r, i) => { const c = Math.round(line(r) * 100); if (c <= 0) return; te += c; dr.push({ account: pick('expenses', i, r), debit: c / 100, credit: 0, note: acctLineNote(r) }); });
  arr(fin && fin.income).forEach((r, i) => { const c = Math.round(line(r) * 100); if (c <= 0) return; ti += c; cr.push({ account: pick('income', i, r), debit: 0, credit: c / 100, note: acctLineNote(r) }); });
  if (ti) dr.push({ account: cash, debit: ti / 100, credit: 0, note: 'Income received' });
  const fromClaims = Math.min(te, Math.max(0, claims)), fromCash = te - fromClaims;
  if (fromCash) cr.push({ account: cash, debit: 0, credit: fromCash / 100, note: 'Spending paid' });
  if (fromClaims) cr.push({ account: '1150', debit: 0, credit: fromClaims / 100, note: 'Spending paid through claims' });
  return { lines: [...dr, ...cr], ti, te };
}
// Posted = has a posting whose entry isn't void. A voided posting can be posted again.
function acctPostState(a) {
  if (!a || !a.posting) return { posted: false };
  const j = acctJvById(a.posting.journalId);
  if (j && !acctLive(j)) return { posted: false, voided: j };
  return { posted: true, j };
}
const acctToPost = () => S.data.activities.filter(a => ['held', 'closed'].includes(a.stage) && ((actReport(a) || {}).finance || {}).done && !acctPostState(a).posted)
  .sort((x, y) => str(x.date).localeCompare(str(y.date)));

/* =====================================================================
   PAGE
   ===================================================================== */
function renderAccounts() {
  if (!acctCanView()) return pageHead('Club accounts', '') + `<div class="card">${emptyState('lock', 'Only for the committee', 'The club accounts are open to the Executive Committee and the Advisors.')}</div>`;
  const tab = ACCT_TABS.some(t => t[0] === S.acctTab) ? S.acctTab : 'overview';
  const ed = acctCanEdit();
  const head = pageHead('Club accounts', `Kept by the Treasurer (Art. 6.4). Financial year from ${esc(acctDate(acctFyStart()))}${acctFyAgm() ? ', the AGM' : ''} (Art. 11.1: from one AGM to the next).`,
    ed ? `<button class="btn btn-ghost" data-act="rec-import">${ic('upload', 16)} Import past entries</button><button class="btn btn-primary" data-act="acct-new">${ic('plus', 16)} New entry</button>` : '');
  const tabs = `<div class="tabs" role="tablist">${ACCT_TABS.map(([k, l, i]) => `<button class="tab ${tab === k ? 'on' : ''}" role="tab" aria-selected="${tab === k}" data-act="acct-tab" data-tab="${k}">${ic(i, 15)} ${l}</button>`).join('')}</div>`;
  if (!S.loaded.journal || !S.loaded.accounts) return head + tabs + `<div class="card">${emptyState('book', 'Loading the accounts…', '')}</div>`;
  const body = { overview: acctOverviewTab, journal: acctJournalTab, cashbook: acctCashbookTab, ledger: acctLedgerTab, trial: acctTrialTab, income: acctIncomeTab, position: acctPositionTab, chart: acctChartTab }[tab]();
  return head + tabs + body;
}

function acctStat(icon, label, c, hint, o = {}) {
  return `<div class="card stat acct-stat ${o.attn ? 'attn' : ''}"><div class="lbl">${ic(icon, 14)} ${label}</div><div class="val ${c < 0 ? 'neg' : ''}"><span class="cur">RM</span>${acctSigned(c)}</div>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
}
function acctJvRow(j) {
  const v = !acctLive(j), src = j.source || {};
  return `<button class="li li-click jv-row ${v ? 'is-void' : ''}" data-act="acct-jv" data-id="${esc(j.id)}">
    <div class="li-main"><div class="li-title">${esc(j.memo)}</div><div class="li-sub"><span class="mono">${esc(j.ref)}</span> · ${esc(acctDate(j.date))} · ${esc(acctJvSummary(j))}</div></div>
    <div class="li-side"><span class="jv-amt">RM ${acctMoney(acctCents(j.totalDebit))}</span>${v ? '<span class="chip chip-rejected">Void</span>' : src.kind === 'activity' ? '<span class="chip chip-accent plain">Activity</span>' : src.kind === 'opening' ? '<span class="chip plain">Opening</span>' : src.import ? '<span class="chip plain">Imported</span>' : ''}</div></button>`;
}
function acctPostRow(a) {
  const f = (actReport(a) || {}).finance || {}, t = financeTotals(f), st = acctPostState(a);
  return `<div class="li"><div class="li-main"><div class="li-title" style="white-space:normal">${esc(a.title)}</div>
    <div class="li-sub" style="white-space:normal">${a.date ? esc(acctDate(a.date)) + ' · ' : ''}income RM ${money(t.inc)} · expenses RM ${money(t.exp)}${st.voided ? ` · ${esc(st.voided.ref)} was voided` : ''}</div></div>
    <div class="li-side">${acctCanEdit() ? `<button class="btn btn-primary btn-sm" data-act="acct-post" data-id="${esc(a.id)}">Post</button>` : '<span class="chip chip-pending plain">With the Treasurer</span>'}</div></div>`;
}

function acctOverviewTab() {
  const fy = acctFyStart(), today = todayStr();
  const ie = acctIncomeStatement(fy, today);
  const all = acctMovements(d => d <= today);
  const cash = acctCash().map(a => ({ ...a, amt: all.get(a.code) || 0 }));
  const totalCash = acctSum(cash);
  const toPost = acctToPost();
  const recent = acctJvSorted().reverse().slice(0, 6);
  const dep = acctChart().find(a => a.code === '2010' && a.type === 'liability');
  const depBal = dep ? acctNatural('liability', all.get(dep.code) || 0) : 0;
  const depSince = dep && depBal > 0 ? acctJvSorted().filter(j => acctLive(j) && arr(j.lines).some(l => str(l.account) === dep.code && acctCents(l.credit) > 0)).map(j => j.date)[0] : '';
  return `${acctCanEdit() ? '' : `<div class="notice info" style="margin-bottom:16px">${ic('info', 17)}<div>You can see and print the accounts. Only the Treasurer and the Advisors can make entries.</div></div>`}
  <div class="grid g-4">
    ${acctStat('wallet', 'Cash & bank', totalCash, `${cash.length} account${cash.length === 1 ? '' : 's'}`)}
    ${acctStat('coins', 'Income this year', ie.ti, 'Since ' + esc(acctDate(fy)))}
    ${acctStat('coins', 'Expenses this year', ie.te, 'Since ' + esc(acctDate(fy)))}
    ${acctStat('approvals', ie.net < 0 ? 'Deficit this year' : 'Surplus this year', ie.net, 'Income less expenses')}
  </div>
  <div class="grid g-main" style="margin-top:16px;align-items:start">
    <div class="stack">
      <div class="card"><div class="card-head"><div><h3>Recent entries</h3><div class="sub">Newest first</div></div><button class="btn btn-subtle btn-sm" data-act="acct-tab" data-tab="journal">Journal</button></div>
        <div class="list">${recent.length ? recent.map(acctJvRow).join('') : emptyState('book', 'No entries yet', acctCanEdit() ? 'Start with the opening balances: press New entry.' : '')}</div></div>
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><div><h3>Cash and bank</h3><div class="sub">Balances today</div></div><button class="btn btn-subtle btn-sm" data-act="acct-tab" data-tab="cashbook">Cashbook</button></div>
        <div class="list">${cash.map(a => `<div class="li"><span class="role-ic" style="width:30px;height:30px;border-radius:8px">${ic('wallet', 15)}</span><div class="li-main"><div class="li-title" style="white-space:normal;font-size:13.5px">${esc(a.name)}</div><div class="li-sub mono">${esc(a.code)}</div></div><div class="li-side"><b class="jv-amt ${a.amt < 0 ? 'acct-bad' : ''}">RM ${acctSigned(a.amt)}</b></div></div>`).join('') || `<div class="li small muted">No cash or bank accounts in the chart.</div>`}</div></div>
      <div class="card ${toPost.length && acctCanEdit() ? 'action-card' : ''}"><div class="card-head"><div><h3>Activities to post</h3><div class="sub">Report Part C done, not in the accounts yet</div></div></div>
        <div class="list">${toPost.length ? toPost.map(acctPostRow).join('') : `<div class="li small muted">Nothing to post.</div>`}</div></div>
      ${depBal > 0 ? `<div class="notice">${ic('alert', 17)}<div><b>Start-up deposit: RM ${acctMoney(depBal)}</b> to refund to Student Affairs${depSince ? ` by ${esc(acctDate(addDays(depSince, 365)))}` : ''} (within a year of receiving it).</div></div>` : ''}
    </div>
  </div>`;
}

function acctBar(kind, pdf, extra = '') {
  const f = acctF();
  const dates = kind === 'asat'
    ? `<div class="field"><label for="af-asAt">As at</label><input class="input" type="date" id="af-asAt" value="${esc(f.asAt)}" data-change="acct-f" data-k="asAt"></div>`
    : `<div class="field"><label for="af-from">From</label><input class="input" type="date" id="af-from" value="${esc(f.from)}" data-change="acct-f" data-k="from"></div><div class="field"><label for="af-to">To</label><input class="input" type="date" id="af-to" value="${esc(f.to)}" data-change="acct-f" data-k="to"></div>`;
  return `<div class="card acct-bar"><div class="acct-filters">${extra}${dates}<div class="acct-bar-btns">
    <button class="btn btn-ghost btn-sm" data-act="acct-fy">${kind === 'asat' ? 'Today' : 'This year'}</button>
    <button class="btn btn-primary btn-sm" data-act="acct-pdf" data-what="${pdf}">${ic('printer', 14)} PDF</button></div></div></div>`;
}
const acctPeriodText = (from, to) => `${from ? acctDate(from) : 'the first entry'} to ${acctDate(to)}`;

function acctJournalTab() {
  const f = acctF();
  const list = acctJvSorted().reverse().filter(j => j.date >= f.from && j.date <= f.to);
  const live = list.filter(acctLive);
  const older = S.data.journal.filter(j => j.date < f.from).length;
  return acctBar('period', 'journal') + `<div class="card"><div class="card-head"><div><h3>Journal</h3><div class="sub">${list.length} entr${list.length === 1 ? 'y' : 'ies'}, newest first · RM ${acctMoney(live.reduce((s, j) => s + acctCents(j.totalDebit), 0))} posted${list.length > live.length ? ` · ${list.length - live.length} void` : ''}</div></div></div>
    <div class="list">${list.length ? list.map(acctJvRow).join('') : emptyState('book', 'No entries in these dates', '')}</div>
    ${older ? `<div class="card-body small muted" style="border-top:1px solid var(--line)">${older} older entr${older === 1 ? 'y is' : 'ies are'} before ${esc(acctDate(f.from))}. Change From to see ${older === 1 ? 'it' : 'them'}.</div>` : ''}</div>`;
}

// Ledger and cashbook share one table: kind 'cash' = receipts/payments, 'ledger' = debit/credit with Dr/Cr balance.
function acctLedgerHtml(L, cls, kind) {
  const cash = kind === 'cash';
  const bal = (c) => cash ? acctSigned(c) : acctDrCr(c);
  const part = (r) => `${esc(r.j.memo)}<span class="sub">${esc([r.l.note, acctContra(r.j, r.l)].filter(Boolean).join(' · '))}</span>`;
  return `<table class="${cls}"><thead><tr><th>Date</th><th>Ref</th><th>Particulars</th><th class="r">${cash ? 'Receipts' : 'Debit'} (RM)</th><th class="r">${cash ? 'Payments' : 'Credit'} (RM)</th><th class="r">Balance (RM)</th></tr></thead><tbody>
    <tr class="sub-row"><td>${esc(acctDate(L.from))}</td><td></td><td><i>Balance brought forward</i></td><td></td><td></td><td class="r">${bal(L.open)}</td></tr>
    ${L.rows.map(r => `<tr><td class="nw">${esc(acctDate(r.j.date))}</td><td class="mono">${esc(r.j.ref)}</td><td>${part(r)}</td><td class="r">${r.dr ? acctMoney(r.dr) : ''}</td><td class="r">${r.cr ? acctMoney(r.cr) : ''}</td><td class="r">${bal(r.bal)}</td></tr>`).join('')}
    <tr class="tot"><td colspan="3">${cash ? 'Total receipts and payments' : 'Total for the period'}</td><td class="r">${acctMoney(L.tdr)}</td><td class="r">${acctMoney(L.tcr)}</td><td></td></tr>
    <tr class="gt"><td>${esc(acctDate(L.to))}</td><td></td><td>Balance carried forward</td><td></td><td></td><td class="r">${bal(L.close)}</td></tr>
  </tbody></table>`;
}
function acctCashbookTab() {
  const f = acctF(), cash = acctCash();
  if (!cash.length) return `<div class="card">${emptyState('wallet', 'No cash or bank accounts', 'Mark an asset account as cash or bank in the Chart of accounts.')}</div>`;
  if (!cash.some(a => a.code === f.cash)) f.cash = acctDefaultCash();
  const L = acctLedger(f.cash, f.from, f.to);
  const sel = `<div class="field wide"><label for="af-cash">Cash or bank account</label><select class="input" id="af-cash" data-change="acct-f" data-k="cash">${cash.map(a => `<option value="${esc(a.code)}" ${a.code === f.cash ? 'selected' : ''}>${esc(a.code)} ${esc(a.name)}</option>`).join('')}</select></div>`;
  return acctBar('period', 'cashbook', sel) + `<div class="card"><div class="card-head"><div><h3>Cashbook: ${esc(L.acct.name)}</h3><div class="sub">Receipts and payments, ${esc(acctPeriodText(L.from, L.to))}</div></div></div>
    <div class="table-wrap">${acctLedgerHtml(L, 'acct-tbl ledger', 'cash')}</div>
    ${L.rows.length ? '' : '<div class="card-body small muted">No receipts or payments in these dates.</div>'}</div>`;
}
function acctOptions(sel, types, blank = 'Choose an account…') {
  const chart = acctChart();
  const groups = ACCT_TYPES.filter(([t]) => !types || types.includes(t)).map(([t, l]) => {
    const xs = chart.filter(a => a.type === t);
    return xs.length ? `<optgroup label="${esc(l)}">${xs.map(a => `<option value="${esc(a.code)}" ${a.code === sel ? 'selected' : ''}>${esc(a.code)} ${esc(a.name)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  const unknown = sel && !acctKnown(sel) ? `<option value="${esc(sel)}" selected>${esc(sel)} (not in the chart)</option>` : '';
  return (blank ? `<option value="">${esc(blank)}</option>` : '') + unknown + groups;
}
function acctLedgerTab() {
  const f = acctF();
  if (!f.gl || (!acctKnown(f.gl) && !acctUseCount(f.gl))) f.gl = acctDefaultCash() || (acctChart()[0] || {}).code || '';
  const L = acctLedger(f.gl, f.from, f.to);
  const sel = `<div class="field wide"><label for="af-gl">Account</label><select class="input" id="af-gl" data-change="acct-f" data-k="gl">${acctOptions(f.gl, null, '')}</select></div>`;
  return acctBar('period', 'ledger', sel) + `<div class="card"><div class="card-head"><div><h3>${esc(L.acct.code)} ${esc(L.acct.name)}</h3><div class="sub">${esc(ACCT_TYPE_ONE[L.acct.type])} account · ${esc(acctPeriodText(L.from, L.to))}</div></div></div>
    <div class="table-wrap">${acctLedgerHtml(L, 'acct-tbl ledger', 'ledger')}</div>
    ${L.rows.length ? '' : '<div class="card-body small muted">No entries on this account in these dates.</div>'}</div>`;
}

function acctTbHtml(T, cls) {
  return `<table class="${cls}"><thead><tr><th>Code</th><th>Account</th><th class="r">Debit (RM)</th><th class="r">Credit (RM)</th></tr></thead><tbody>
    ${T.rows.map(r => `<tr><td class="mono">${esc(r.code)}</td><td>${esc(r.name)}</td><td class="r">${r.dr ? acctMoney(r.dr) : ''}</td><td class="r">${r.cr ? acctMoney(r.cr) : ''}</td></tr>`).join('') || '<tr><td colspan="4">No balances yet.</td></tr>'}
    <tr class="gt"><td></td><td>Total</td><td class="r">${acctMoney(T.tdr)}</td><td class="r">${acctMoney(T.tcr)}</td></tr></tbody></table>`;
}
const acctCheck = (ok, good, bad) => `<span class="${ok ? 'acct-ok' : 'acct-bad'}">${ic(ok ? 'check' : 'alert', 15)} ${ok ? good : bad}</span>`;
function acctTrialTab() {
  const T = acctTrialBalance(acctF().asAt);
  return acctBar('asat', 'trial') + `<div class="card"><div class="card-head"><div><h3>Trial balance as at ${esc(acctDate(T.asAt))}</h3><div class="sub">Income and expenses from ${esc(T.from ? acctDate(T.from) : 'the first entry')}</div></div>${acctCheck(T.ok, 'Debits equal credits', 'Out of balance by RM ' + acctMoney(Math.abs(T.tdr - T.tcr)))}</div>
    <div class="table-wrap">${acctTbHtml(T, 'acct-tbl')}</div></div>`;
}

function acctIeHtml(s, cls) {
  const rows = (list) => list.map(r => `<tr><td class="ind">${esc(r.name)}</td><td class="r">${acctSigned(r.amt)}</td></tr>`).join('') || '<tr><td class="ind"><i>None</i></td><td class="r">-</td></tr>';
  return `<table class="${cls}"><thead><tr><th></th><th class="r">RM</th></tr></thead><tbody>
    <tr class="sec"><td colspan="2">Income</td></tr>${rows(s.inc)}<tr class="tot"><td>Total income</td><td class="r">${acctSigned(s.ti)}</td></tr>
    <tr class="sec"><td colspan="2">Less: Expenditure</td></tr>${rows(s.exp)}<tr class="tot"><td>Total expenditure</td><td class="r">${acctSigned(s.te)}</td></tr>
    <tr class="gt"><td>${s.net < 0 ? 'Deficit' : 'Surplus'} for the period</td><td class="r">${acctSigned(s.net)}</td></tr></tbody></table>`;
}
function acctIncomeTab() {
  const f = acctF(), s = acctIncomeStatement(f.from, f.to);
  return acctBar('period', 'income') + `<div class="card"><div class="card-head"><div><h3>Income and expenditure</h3><div class="sub">${esc(acctPeriodText(f.from, f.to))}</div></div></div>
    <div class="table-wrap">${acctIeHtml(s, 'acct-tbl stmt')}</div></div>`;
}

function acctFpHtml(s, cls) {
  const rows = (list) => list.map(r => `<tr><td class="ind">${esc(r.name)}</td><td class="r">${acctSigned(r.amt)}</td></tr>`).join('') || '<tr><td class="ind"><i>None</i></td><td class="r">-</td></tr>';
  return `<table class="${cls}"><thead><tr><th></th><th class="r">RM</th></tr></thead><tbody>
    <tr class="sec"><td colspan="2">Assets</td></tr>${rows(s.assets)}<tr class="tot"><td>Total assets</td><td class="r">${acctSigned(s.ta)}</td></tr>
    <tr class="sec"><td colspan="2">Less: Liabilities</td></tr>${rows(s.liabs)}<tr class="tot"><td>Total liabilities</td><td class="r">${acctSigned(s.tl)}</td></tr>
    <tr class="gt"><td>Net assets</td><td class="r">${acctSigned(s.net)}</td></tr>
    <tr class="sec"><td colspan="2">Financed by: Accumulated fund</td></tr>
    <tr><td class="ind">Balance brought forward${s.from ? ' at ' + esc(acctDate(s.from)) : ''}</td><td class="r">${acctSigned(s.bf)}</td></tr>
    ${s.other ? `<tr><td class="ind">Other changes in the fund</td><td class="r">${acctSigned(s.other)}</td></tr>` : ''}
    <tr><td class="ind">Add: ${s.surplus < 0 ? 'Deficit' : 'Surplus'} for the period</td><td class="r">${acctSigned(s.surplus)}</td></tr>
    <tr class="gt"><td>Accumulated fund carried forward</td><td class="r">${acctSigned(s.cf)}</td></tr></tbody></table>`;
}
function acctPositionTab() {
  const s = acctPosition(acctF().asAt);
  return acctBar('asat', 'position') + `<div class="card"><div class="card-head"><div><h3>Financial position as at ${esc(acctDate(s.asAt))}</h3><div class="sub">Surplus counted from ${esc(s.from ? acctDate(s.from) : 'the first entry')}</div></div>${acctCheck(s.ok, 'Net assets equal the accumulated fund', 'Doesn’t balance: check the entries')}</div>
    <div class="table-wrap">${acctFpHtml(s, 'acct-tbl stmt')}</div></div>`;
}

function acctChartTab() {
  const ed = acctCanEdit(), chart = acctChart();
  const fy = acctFyStart(), fySet = !!(S.data.accounts && acctIsYmd(S.data.accounts.fyStart));
  return `<div class="grid g-main" style="align-items:start"><div class="stack">${ACCT_TYPES.map(([t, l]) => {
    const xs = chart.filter(a => a.type === t);
    return `<div class="card"><div class="card-head"><div><h3>${esc(l)}</h3><div class="sub">${esc(acctDebitNormal(t) ? 'Increases on the debit side' : 'Increases on the credit side')}</div></div></div>
      <div class="list">${xs.map(a => { const n = acctUseCount(a.code); return `<div class="li"><span class="mono acct-code">${esc(a.code)}</span><div class="li-main"><div class="li-title" style="white-space:normal">${esc(a.name)}</div><div class="li-sub">${n ? `${n} entr${n === 1 ? 'y' : 'ies'}` : 'No entries'}</div></div>
        <div class="li-side">${a.cash ? '<span class="chip chip-accent plain">Cash or bank</span>' : ''}${ed ? `<button class="btn btn-ghost btn-sm" data-act="acct-acc-edit" data-code="${esc(a.code)}" aria-label="Edit ${esc(a.name)}">${ic('edit', 14)}</button>${n ? '' : `<button class="btn btn-ghost btn-sm" data-act="acct-acc-del" data-code="${esc(a.code)}" aria-label="Delete ${esc(a.name)}">${ic('trash', 14)}</button>`}` : ''}</div></div>`; }).join('') || '<div class="li small muted">None</div>'}</div></div>`;
  }).join('')}</div>
  <div class="stack">
    ${ed ? `<div class="card"><div class="card-head"><div><h3>Add an account</h3><div class="sub">Codes: 1xxx assets, 2xxx liabilities, 3xxx fund, 4xxx income, 5xxx expenses</div></div></div><div class="card-body"><button class="btn btn-primary" data-act="acct-acc-new">${ic('plus', 16)} New account</button></div></div>` : ''}
    <div class="card"><div class="card-head"><div><h3>Financial year</h3><div class="sub">From one AGM to the next (Art. 11.1)</div></div></div><div class="card-body">
      ${(() => { const agm = acctFyAgm(); return agm ? `<div class="notice info" style="margin-bottom:${ed ? 12 : 0}px">${ic('check', 17)}<div>Starts on <b>${esc(acctDate(fy))}</b>, the day of <button class="link-btn" data-act="open-meeting" data-id="${esc(agm.id)}">${esc(agm.title)}</button>. The next AGM starts a new financial year by itself.</div></div>` : ''; })()}
      ${ed ? `<form data-form="acct-fy" novalidate><div class="field"><label for="acct-fy">${acctFyAgm() ? 'Or set a later start' : 'Starts on'}</label><input class="input" type="date" id="acct-fy" name="fyStart" value="${esc(fy)}"><span class="help">The year starts on the last AGM held in the Hub or recorded under Past records. Set a date here only if the AGM isn’t in the Hub. “This year” figures start here; earlier surpluses stay in the accumulated fund.${fySet || acctFyAgm() ? '' : ' Now using the term start.'}</span></div>
        <div class="form-error" data-err hidden style="margin-top:10px"></div><button class="btn btn-ghost btn-sm" type="submit" style="margin-top:12px">Save</button></form>`
      : acctFyAgm() ? '' : `<dl class="kv" style="margin:0"><dt>Starts on</dt><dd style="word-break:normal">${esc(acctDate(fy))}</dd></dl>`}
    </div></div>
    <div class="card"><div class="card-body small muted" style="line-height:1.6">Each entry debits one or more accounts and credits others by the same amount. Cash or bank accounts appear in the cashbook. An account with entries can be renamed but not deleted.</div></div>
  </div></div>`;
}

/* ---------------- posting card (activity “After the event”) & Advisor snapshot ---------------- */
function renderPostingCard(a) {
  if (!a || !acctCanView()) return '';
  const r = actReport(a), f = (r && r.finance) || {}, t = financeTotals(f);
  const st = acctPostState(a), ed = acctCanEdit();
  const head = `<div class="card-head"><div><h3>Club accounts</h3><div class="sub">The Treasurer posts the report’s actual figures (Part C) to the club accounts</div></div></div>`;
  const partC = !r ? 'No activity report yet. The Secretary starts it, then the Treasurer fills in Part C.'
    : !f.done ? 'Part C of the report (actual income and expenses) isn’t marked complete yet.'
    : `Part C complete: income RM ${money(t.inc)}, expenses RM ${money(t.exp)}, ${t.net < 0 ? 'deficit' : 'surplus'} RM ${money(Math.abs(t.net))}.`;
  const partCLine = `<div class="row" style="gap:10px;align-items:flex-start"><span class="check-dot ${r && f.done ? 'on' : ''}">${r && f.done ? ic('check', 13) : ''}</span><div class="small" style="flex:1;min-width:0;padding-top:3px">${esc(partC)}</div></div>`;
  if (st.posted) {
    const j = st.j, p = a.posting || {};
    return `<div class="card">${head}<div class="card-body stack" style="gap:12px">${partCLine}
      <div class="row row-wrap" style="gap:10px"><span class="check-dot on">${ic('check', 13)}</span><div style="flex:1;min-width:160px"><b>Posted${j ? ' as ' + esc(j.ref) : ''}</b><div class="small muted">${j ? esc(acctDate(j.date)) + ' · ' : ''}by ${esc(p.byName || '')}${p.at ? ' · ' + esc(fmtStamp(p.at)) : ''}</div></div>
      ${j ? `<button class="btn btn-ghost btn-sm" data-act="acct-open-jv" data-id="${esc(j.id)}">${ic('book', 14)} Open in journal</button>` : ''}</div></div></div>`;
  }
  const voided = st.voided ? `<div class="notice">${ic('alert', 17)}<div><b>${esc(st.voided.ref)} was voided.</b> ${esc(st.voided.voidReason || '')} Post the figures again.</div></div>` : '';
  const can = ed && r && f.done && ['held', 'closed'].includes(a.stage);
  const action = can ? `<div class="row row-wrap" style="justify-content:flex-end"><button class="btn btn-primary" data-act="acct-post" data-id="${esc(a.id)}">${ic('book', 16)} Post to club accounts</button></div>`
    : `<p class="small muted">${r && f.done ? 'Not posted yet. The Treasurer posts it.' : ed ? 'You can post once Part C is complete.' : 'Not posted yet.'}</p>`;
  return `<div class="card">${head}<div class="card-body stack" style="gap:12px">${partCLine}${voided}${action}</div></div>`;
}
function accountsSnapshotCard() {
  if (!S.me || !acctCanView() || !S.loaded.journal) return '';
  const fy = acctFyStart(), today = todayStr();
  const all = acctMovements(d => d <= today), ie = acctIncomeStatement(fy, today), n = acctToPost().length;
  const cash = acctCash().map(a => ({ ...a, amt: all.get(a.code) || 0 }));
  return `<div class="card"><div class="card-head"><div><h3>Club accounts</h3><div class="sub">Financial year from ${esc(acctDate(fy))}</div></div><button class="btn btn-subtle btn-sm" data-act="nav" data-view="accounts">Open</button></div>
    <div class="list">${cash.map(a => `<div class="li" style="padding-top:10px;padding-bottom:10px"><div class="li-main"><div class="li-title" style="font-size:13px;white-space:normal">${esc(a.name)}</div></div><div class="li-side"><span class="jv-amt">RM ${acctSigned(a.amt)}</span></div></div>`).join('')}
      <div class="li" style="padding-top:10px;padding-bottom:10px"><div class="li-main"><div class="li-title" style="font-size:13px">${ie.net < 0 ? 'Deficit' : 'Surplus'} this year</div><div class="li-sub">Income RM ${acctMoney(ie.ti)} · expenses RM ${acctMoney(ie.te)}</div></div><div class="li-side"><b class="jv-amt ${ie.net < 0 ? 'acct-bad' : ''}">RM ${acctSigned(ie.net)}</b></div></div>
      ${n ? `<div class="li small" style="color:var(--pending)">${ic('clock', 14)} ${n} activit${n === 1 ? 'y' : 'ies'} waiting to be posted</div>` : ''}</div></div>`;
}

/* =====================================================================
   PDFs — formal statements with sign-off lines (Art. 6.4.2, Art. 12)
   ===================================================================== */
const ACCT_PRINT_CSS = `.st-head { text-align: center; line-height: 1.4; margin: 0 0 7mm; }
.st-head .club { font-weight: 700; font-size: 12pt; }
.st-head .t { font-weight: 700; font-size: 11.5pt; margin-top: 3mm; text-transform: uppercase; text-decoration: underline; }
.st-head .sub { margin-top: 1mm; }
table.st { width: 100%; border-collapse: collapse; margin: 0 0 5mm; font-size: 9.8pt; }
table.st th, table.st td { padding: 2.6pt 5pt; text-align: left; vertical-align: top; }
table.st thead th { border-bottom: .9pt solid #000; font-weight: 700; }
table.st .r { text-align: right; white-space: nowrap; }
table.st .nw, table.st .mono { white-space: nowrap; }
table.st .sub { display: block; font-size: 8.5pt; color: #444; }
table.st tr.sec td { font-weight: 700; padding-top: 8pt; }
table.st tr.tot td { font-weight: 700; }
table.st tr.tot td.r { border-top: .8pt solid #000; }
table.st tr.gt td { font-weight: 700; }
table.st tr.gt td.r { border-top: .8pt solid #000; border-bottom: 2.6pt double #000; }
table.st td.ind { padding-left: 16pt; }
table.st tr.void td { color: #666; text-decoration: line-through; }
table.st tr.vnote td { color: #444; font-style: italic; }
table.st tr.je td { border-top: .5pt solid #bbb; }
table.st.bx th, table.st.bx td { border: .6pt solid #000; }
table.kvs { border-collapse: collapse; margin: 0 0 6mm; } table.kvs td { padding: 1.5pt 10pt 1.5pt 0; vertical-align: top; }
.st-check { font-size: 9pt; margin: -2mm 0 4mm; }
.signs3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8mm; margin-top: 14mm; font-size: 9.5pt; break-inside: avoid; }
.signs3 .line { border-bottom: .8pt solid #000; height: 13mm; margin: 2pt 0 3pt; }
.st-note { font-size: 8.5pt; color: #333; margin-top: 7mm; }`;
function acctSigns() {
  const tre = holdersOf('Treasurer')[0];
  const adv = str((S.data.settings || {}).advisorName);
  const box = (lbl, name, role) => `<div><b>${lbl}</b><div class="line"></div>${name ? P(name) : '(Name)'}<br>${role} of ${P(CLUB_FULL)}<br>Date:</div>`;
  return `<div class="signs3">${box('Prepared by:', tre && tre.name, 'Treasurer')}${box('Audited by:', '', 'Auditor')}${box('Verified by:', adv, 'Advisor')}</div>`;
}
function acctPdfOpen(title, sub, body, o = {}) {
  const html = printShell(`${title} - ${CLUB_SHORT}`, [`<div class="st-head"><div class="club">${P(CLUB_FULL.toUpperCase())}</div><div class="t">${P(title)}</div>${sub ? `<div class="sub">${P(sub)}</div>` : ''}</div>${body}${acctSigns()}
    <p class="st-note">Amounts in Ringgit Malaysia (RM); brackets show negative amounts. Voided entries are not counted. Printed ${P(longDate(todayStr()))} from MPAC Hub.${o.note ? ' ' + P(o.note) : ''}</p>`], { css: ACCT_PRINT_CSS, landscape: !!o.landscape });
  openPrintPreview(html, { title: o.short || title });
}
const acctPeriodLong = (from, to) => `For the period ${from ? longDate(from) : 'from the first entry'} to ${longDate(to)}`;
function acctJournalPrintHtml(list) {
  const live = list.filter(acctLive);
  const td = live.reduce((s, j) => s + acctCents(j.totalDebit), 0), tc = live.reduce((s, j) => s + acctCents(j.totalCredit), 0);
  return `<table class="st"><thead><tr><th>Date</th><th>Ref</th><th>Particulars</th><th class="r">Debit (RM)</th><th class="r">Credit (RM)</th></tr></thead><tbody>
    ${list.map(j => { const v = !acctLive(j) ? 'void' : ''; return `<tr class="je ${v}"><td class="nw">${P(acctDate(j.date))}</td><td class="mono">${P(j.ref)}</td><td><b>${P(j.memo)}</b></td><td></td><td></td></tr>
      ${arr(j.lines).map(l => `<tr class="${v}"><td></td><td></td><td class="${acctCents(l.credit) > 0 ? 'ind' : ''}">${P(acctLabel(l.account))}${l.note ? `<span class="sub">${P(l.note)}</span>` : ''}</td><td class="r">${acctCents(l.debit) ? acctMoney(acctCents(l.debit)) : ''}</td><td class="r">${acctCents(l.credit) ? acctMoney(acctCents(l.credit)) : ''}</td></tr>`).join('')}
      ${v ? `<tr class="vnote"><td></td><td></td><td colspan="3">VOID: ${P(j.voidReason)} (${P(j.voidedByName || '')}${j.voidedAt ? ', ' + P(stampDate(j.voidedAt)) : ''})</td></tr>` : ''}`; }).join('') || '<tr><td colspan="5">No entries.</td></tr>'}
    <tr class="gt"><td></td><td></td><td>Total of posted entries</td><td class="r">${acctMoney(td)}</td><td class="r">${acctMoney(tc)}</td></tr></tbody></table>`;
}
function acctPdf(what) {
  const f = acctF();
  if (what === 'journal') {
    const list = acctJvSorted().filter(j => j.date >= f.from && j.date <= f.to);
    return acctPdfOpen('Journal', acctPeriodLong(f.from, f.to), acctJournalPrintHtml(list));
  }
  if (what === 'cashbook') {
    const L = acctLedger(f.cash || acctDefaultCash(), f.from, f.to);
    return acctPdfOpen(`Cashbook: ${L.acct.name}`, `${L.acct.code} · ${acctPeriodLong(f.from, f.to)}`, acctLedgerHtml(L, 'st', 'cash'), { short: 'Cashbook' });
  }
  if (what === 'ledger') {
    const L = acctLedger(f.gl, f.from, f.to);
    return acctPdfOpen(`General Ledger: ${L.acct.code} ${L.acct.name}`, acctPeriodLong(f.from, f.to), acctLedgerHtml(L, 'st', 'ledger'), { short: 'General ledger' });
  }
  if (what === 'trial') {
    const T = acctTrialBalance(f.asAt);
    return acctPdfOpen('Trial Balance', `As at ${longDate(T.asAt)}`, acctTbHtml(T, 'st') + `<p class="st-check">${T.ok ? 'Total debits equal total credits.' : 'Out of balance by RM ' + acctMoney(Math.abs(T.tdr - T.tcr)) + '.'}</p>`,
      { note: `Income and expenses are from ${T.from ? longDate(T.from) : 'the first entry'}; earlier years are in the accumulated fund.` });
  }
  if (what === 'income') return acctPdfOpen('Statement of Income and Expenditure', acctPeriodLong(f.from, f.to), acctIeHtml(acctIncomeStatement(f.from, f.to), 'st'));
  if (what === 'position') {
    const s = acctPosition(f.asAt);
    return acctPdfOpen('Statement of Financial Position', `As at ${longDate(s.asAt)}`, acctFpHtml(s, 'st') + (s.ok ? '' : '<p class="st-check">Net assets do not equal the accumulated fund. Check the entries.</p>'),
      { note: s.from ? `Surplus for the period from ${longDate(s.from)}.` : '' });
  }
}
function acctVoucherPdf(j) {
  const src = j.source || {};
  const td = acctCents(j.totalDebit), tc = acctCents(j.totalCredit);
  const body = `<table class="kvs"><tr><td><b>Reference</b></td><td>${P(j.ref)}</td></tr><tr><td><b>Date</b></td><td>${P(longDate(j.date))}</td></tr><tr><td><b>Description</b></td><td>${P(j.memo)}</td></tr>
    <tr><td><b>Source</b></td><td>${P(src.kind === 'activity' ? 'Activity: ' + str(src.title) : src.kind === 'opening' ? 'Opening balances' : src.import ? 'Imported from a CSV file' : 'Entered by hand')}</td></tr><tr><td><b>Recorded by</b></td><td>${P(j.createdByName || '')}${j.createdAt ? ', ' + P(stampDate(j.createdAt)) : ''}</td></tr>
    ${acctLive(j) ? '' : `<tr><td><b>VOID</b></td><td>${P(j.voidReason)} (${P(j.voidedByName || '')}${j.voidedAt ? ', ' + P(stampDate(j.voidedAt)) : ''})</td></tr>`}</table>
    <table class="st bx"><thead><tr><th>Account</th><th>Note</th><th class="r">Debit (RM)</th><th class="r">Credit (RM)</th></tr></thead><tbody>
    ${arr(j.lines).map(l => `<tr class="${acctLive(j) ? '' : 'void'}"><td>${P(acctLabel(l.account))}</td><td>${P(l.note)}</td><td class="r">${acctCents(l.debit) ? acctMoney(acctCents(l.debit)) : ''}</td><td class="r">${acctCents(l.credit) ? acctMoney(acctCents(l.credit)) : ''}</td></tr>`).join('')}
    <tr class="tot"><td colspan="2">Total</td><td class="r">${acctMoney(td)}</td><td class="r">${acctMoney(tc)}</td></tr></tbody></table>
    <p class="st-check">Attach the receipts and the bank-in or transfer slips (Art. 6.4.1).</p>`;
  acctPdfOpen(`Journal Voucher ${j.ref}`, '', body, { short: 'Journal voucher' });
}

/* =====================================================================
   MODALS
   ===================================================================== */
function acctJvDetail(id) {
  const j = acctJvById(id); if (!j) return toast('That entry no longer exists.', true);
  const v = !acctLive(j), src = j.source || {};
  const act = src.kind === 'activity' && src.id ? actById(src.id) : null;
  const td = acctCents(j.totalDebit), tc = acctCents(j.totalCredit);
  openModal(`${modalHead(`<span class="mono">${esc(j.ref)}</span> · ${esc(acctDate(j.date))}`, v ? '<span class="chip chip-rejected">Void</span>' : '')}
    <div class="modal-body">
      <p style="margin-bottom:12px" class="${v ? 'acct-strike' : ''}"><b>${esc(j.memo)}</b></p>
      ${v ? `<div class="notice" style="margin-bottom:12px">${ic('alert', 17)}<div><b>Voided by ${esc(j.voidedByName || '')} · ${esc(fmtStamp(j.voidedAt))}</b><br>${esc(j.voidReason)}</div></div>` : ''}
      <div class="table-wrap"><table class="acct-tbl ${v ? 'is-void' : ''}"><thead><tr><th>Account</th><th class="r">Debit (RM)</th><th class="r">Credit (RM)</th></tr></thead><tbody>
        ${arr(j.lines).map(l => `<tr><td${acctCents(l.credit) > 0 ? ' class="ind"' : ''}>${esc(acctLabel(l.account))}${l.note ? `<span class="sub">${esc(l.note)}</span>` : ''}</td><td class="r">${acctCents(l.debit) ? acctMoney(acctCents(l.debit)) : ''}</td><td class="r">${acctCents(l.credit) ? acctMoney(acctCents(l.credit)) : ''}</td></tr>`).join('')}
        <tr class="tot"><td>Total</td><td class="r">${acctMoney(td)}</td><td class="r">${acctMoney(tc)}</td></tr></tbody></table></div>
      <dl class="kv"><dt>Source</dt><dd style="word-break:normal">${src.kind === 'activity' ? 'Activity: ' + esc(src.title || '') : src.kind === 'opening' ? 'Opening balances' : src.import ? 'Imported from a CSV file' : 'Entered by hand'}${src.import && src.kind === 'opening' ? ' (imported from a CSV file)' : ''}</dd>
        <dt>Recorded by</dt><dd style="word-break:normal">${esc(j.createdByName || '')} · ${esc(fmtStamp(j.createdAt))}</dd></dl>
    </div>
    <div class="modal-foot">${acctCanEdit() && !v ? `<div class="left"><button class="btn btn-danger" data-act="acct-void" data-id="${esc(j.id)}">Void…</button></div>` : ''}
      ${act ? `<button class="btn btn-ghost" data-act="open-activity" data-id="${esc(act.id)}" data-tab="after">${ic('flag', 14)} Activity</button>` : ''}
      <button class="btn btn-ghost" data-act="acct-voucher" data-id="${esc(j.id)}">${ic('printer', 14)} Voucher PDF</button>
      <button class="btn btn-primary" data-act="close-modal">Close</button></div>`, { wide: true, noFocus: true });
}
function acctVoidForm(j) {
  const src = j.source || {};
  openModal(`${modalHead('Void ' + esc(j.ref))}
    <form data-form="acct-void" data-id="${esc(j.id)}" novalidate><div class="modal-body">
      <p style="margin-bottom:12px"><b>${esc(j.memo)}</b><br><span class="small muted">${esc(acctDate(j.date))} · RM ${acctMoney(acctCents(j.totalDebit))}</span></p>
      <div class="notice" style="margin-bottom:12px">${ic('alert', 17)}<div>The entry stays in the journal, struck through, but no longer counts in any balance or statement. This can’t be undone.${src.kind === 'activity' ? ' The activity can then be posted again.' : ' To correct it, post a new entry.'}</div></div>
      <div class="field"><label for="jv-reason">Reason<span class="req">*</span></label><textarea class="input" id="jv-reason" name="reason" maxlength="300" rows="3" placeholder="e.g. Wrong amount keyed in"></textarea><span class="help">The Advisors are told. The Auditor sees it in the journal.</span></div>
      <div class="form-error" data-err hidden style="margin-top:10px"></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-danger" type="submit">Void entry</button></div></form>`);
}

// New journal entry. The draft lives in S.acctDraft while the modal is open.
const acctBlankLine = () => ({ account: '', debit: '', credit: '', note: '' });
function acctDraftTotals(d) {
  const dr = d.lines.reduce((s, l) => s + Math.max(0, acctCents(l.debit)), 0), cr = d.lines.reduce((s, l) => s + Math.max(0, acctCents(l.credit)), 0);
  const ok = dr === cr && dr > 0;
  return `<span>Debits <b>RM ${acctMoney(dr)}</b></span><span>Credits <b>RM ${acctMoney(cr)}</b></span><span class="${ok ? 'acct-ok' : 'acct-bad'}">${ok ? 'Balanced' : dr || cr ? 'Difference RM ' + acctMoney(Math.abs(dr - cr)) : 'Enter the amounts'}</span>`;
}
function acctEntryForm(focus) {
  if (!S.acctDraft) S.acctDraft = { date: todayStr(), memo: '', lines: [acctBlankLine(), acctBlankLine()] };
  const d = S.acctDraft;
  const row = (l, i) => `<div class="je-row">
    <select class="input" id="je_${i}_account" data-jbind="lines.${i}.account" aria-label="Account, line ${i + 1}">${acctOptions(l.account)}</select>
    <input class="input" id="je_${i}_debit" data-jbind="lines.${i}.debit" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(l.debit)}" placeholder="Debit" aria-label="Debit RM, line ${i + 1}">
    <input class="input" id="je_${i}_credit" data-jbind="lines.${i}.credit" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(l.credit)}" placeholder="Credit" aria-label="Credit RM, line ${i + 1}">
    <input class="input" id="je_${i}_note" data-jbind="lines.${i}.note" maxlength="120" value="${esc(l.note)}" placeholder="Note (optional)" aria-label="Note, line ${i + 1}">
    <button type="button" class="btn btn-ghost btn-icon btn-sm" data-act="acct-line-del" data-i="${i}" aria-label="Remove line ${i + 1}" ${d.lines.length <= 2 ? 'disabled' : ''}>${ic('trash', 14)}</button></div>`;
  openModal(`${modalHead('New journal entry')}
    <form data-form="acct-entry" id="je-form" novalidate><div class="modal-body">
      <div class="form-grid">
        <div class="field"><label for="je-date">Date<span class="req">*</span></label><input class="input" type="date" id="je-date" data-jbind="date" value="${esc(d.date)}" max="${todayStr()}"></div>
        <div class="field"><span class="label">Reference</span><div class="ro-val mono">${esc(acctNextRef())}</div></div>
        <div class="field full"><label for="je-memo">Description<span class="req">*</span></label><input class="input" id="je-memo" data-jbind="memo" maxlength="300" value="${esc(d.memo)}" placeholder="e.g. Guitar strings, paid in cash"></div>
      </div>
      <div class="je-head"><span>Account</span><span>Debit (RM)</span><span>Credit (RM)</span><span>Note</span><span></span></div>
      <div class="je-lines">${d.lines.map(row).join('')}</div>
      <button type="button" class="btn btn-ghost btn-sm" data-act="acct-line-add">${ic('plus', 14)} Add a line</button>
      <div class="je-tot" id="je-tot" aria-live="polite">${acctDraftTotals(d)}</div>
      <p class="small muted">Each line is a debit or a credit. Total debits must equal total credits. Keep the receipts and the bank-in or transfer slips for the Auditor (Art. 6.4.1).</p>
      <div class="form-error" data-err hidden style="margin-top:10px"></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Post entry</button></div></form>`, { wide: true, noFocus: !!focus });
  if (focus) { const el = document.getElementById(focus); if (el) el.focus(); }
}

function acctAccountForm(code) {
  const a = code ? acctChart().find(x => x.code === code) : null;
  if (code && !a) return toast('That account no longer exists.', true);
  const used = a ? acctUseCount(a.code) > 0 : false;
  const x = a || { code: '', name: '', type: 'expense', cash: false };
  openModal(`${modalHead(a ? 'Edit account' : 'New account')}
    <form data-form="acct-account" data-code="${esc(a ? a.code : '')}" novalidate><div class="modal-body"><div class="form-grid">
      <div class="field"><label for="aa-code">Code<span class="req">*</span></label><input class="input mono" id="aa-code" name="code" inputmode="numeric" maxlength="6" value="${esc(x.code)}" ${used ? 'readonly' : ''} placeholder="e.g. 5060"></div>
      <div class="field"><label for="aa-type">Type<span class="req">*</span></label><select class="input" id="aa-type" name="type" ${used ? 'disabled' : ''}>${ACCT_TYPES.map(([t, l]) => `<option value="${t}" ${t === x.type ? 'selected' : ''}>${esc(ACCT_TYPE_ONE[t])} (${esc(l)})</option>`).join('')}</select></div>
      <div class="field full"><label for="aa-name">Name<span class="req">*</span></label><input class="input" id="aa-name" name="name" maxlength="80" value="${esc(x.name)}" placeholder="e.g. Costumes & props"></div>
      <label class="field full" style="flex-direction:row;align-items:center;gap:10px"><input type="checkbox" name="cash" value="1" ${x.cash ? 'checked' : ''}> <span>Cash or bank account (assets only): shows in the cashbook</span></label>
      ${used ? `<div class="notice info full">${ic('info', 17)}<div>This account has entries, so its code and type stay the same. You can rename it.</div></div>` : ''}
      <div class="form-error full" data-err hidden></div>
    </div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`);
}
function acctSaveChart(list, fyStart) {
  const cur = S.data.accounts || {};
  const fy = fyStart !== undefined ? fyStart : (acctIsYmd(cur.fyStart) ? cur.fyStart : '');
  const data = { accounts: list.map(a => ({ code: a.code, name: a.name, type: a.type, cash: a.type === 'asset' && !!a.cash })).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    ...(fy ? { fyStart: fy } : {}), updatedAt: now(), updatedBy: S.me.uid, updatedByName: S.me.name };
  return Backend.setDoc('settings', 'accounts', data);
}

function acctPostForm(a) {
  const r = actReport(a), fin = r && r.finance;
  if (!fin || !fin.done) return toast('Part C of the activity report isn’t complete yet.', true);
  const st = acctPostState(a); if (st.posted) return toast(`Already posted${st.j ? ' as ' + st.j.ref : ''}.`, true);
  const cash = acctCash(); if (!cash.length) return toast('Add a cash or bank account to the chart first.', true);
  const line = financeTotals(fin).line;
  const def = a.date && a.date <= todayStr() ? a.date : todayStr();
  const rows = (side) => arr(fin[side]).map((x, i) => ({ x, i, c: Math.round(line(x) * 100) })).filter(o => o.c > 0);
  const sec = (side, label) => { const xs = rows(side); return xs.length ? `<div class="label" style="margin-top:14px">${label}</div>${xs.map(o => `<div class="post-line"><span>${esc(str(o.x.item) || 'Item')}<span class="small muted"> ${num(o.x.qty) !== 1 ? esc(money(o.x.unit) + ' × ' + num(o.x.qty)) : ''}</span></span><span class="amt">RM ${acctMoney(o.c)}</span>
      <select class="input" name="acc_${side}_${o.i}" data-post-acct aria-label="Account for ${esc(str(o.x.item))}">${acctOptions(acctGuess(o.x.item, side), [side === 'income' ? 'income' : 'expense'], '')}</select></div>`).join('')}` : ''; };
  const skipped = arr(fin.expenses).length + arr(fin.income).length - rows('expenses').length - rows('income').length;
  openModal(`${modalHead('Post to club accounts')}
    <form data-form="acct-post" id="post-form" data-id="${esc(a.id)}" novalidate><div class="modal-body">
      <p style="margin-bottom:12px"><b>${esc(a.title)}</b><br><span class="small muted">From the activity report, Part C (actual figures)</span></p>
      <div class="form-grid">
        <div class="field"><label for="ap-date">Date<span class="req">*</span></label><input class="input" type="date" id="ap-date" name="date" value="${esc(def)}" max="${todayStr()}"></div>
        <div class="field"><label for="ap-cash">Paid from / received into<span class="req">*</span></label><select class="input" id="ap-cash" name="cash" data-post-acct>${cash.map(c => `<option value="${esc(c.code)}" ${c.code === acctDefaultCash() ? 'selected' : ''}>${esc(c.code)} ${esc(c.name)}</option>`).join('')}</select></div>
        <div class="field full"><label for="ap-memo">Description<span class="req">*</span></label><input class="input" id="ap-memo" name="memo" maxlength="300" value="${esc(`${a.title}: actual income and expenses (report Part C)`.slice(0, 300))}"></div>
      </div>
      ${sec('expenses', 'Expenses')}${sec('income', 'Income')}
      ${skipped > 0 ? `<p class="small muted" style="margin-top:8px">${skipped} line${skipped === 1 ? '' : 's'} with no amount left out.</p>` : ''}
      <div class="label" style="margin-top:16px">Journal entry</div>
      <div id="post-preview">${acctPostPreview(a)}</div>
      ${acctPaidOut(a.id) ? `<p class="small" style="margin-top:8px" data-clm-post>RM ${acctMoney(acctPaidOut(a.id))} of the spending was already paid out through claims and cash advances: it is taken from <i>1150 Claims paid, to post with their activity</i>, not from the cash account.${acctPaidOut(a.id) > Math.round(financeTotals((actReport(a) || {}).finance || {}).exp * 100) ? ' <b>That is more than the report’s expenses: check Part C.</b>' : ''}</p>` : ''}
      <p class="small muted" style="margin-top:8px">One journal entry is recorded and the activity is marked as posted. The Advisors are told.</p>
      <div class="form-error" data-err hidden style="margin-top:10px"></div></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${ic('book', 15)} Post entry</button></div></form>`, { wide: true });
  const pv = $('#post-preview'); if (pv) pv.innerHTML = acctPostPreview(a, $('#post-form'));
}
function acctPostLines(a, form) {
  const fin = (actReport(a) || {}).finance || {};
  const get = (n) => { const el = form && form.querySelector(`[name="${n}"]`); return el ? el.value : null; };
  const cash = get('cash') || acctDefaultCash();
  return acctActivityLines(fin, (side, i, r) => { const v = get(`acc_${side}_${i}`); return v !== null ? v : acctGuess(r.item, side); }, cash, acctPaidOut(a.id));
}
function acctPostPreview(a, form) {
  const { lines } = acctPostLines(a, form);
  const td = lines.reduce((s, l) => s + acctCents(l.debit), 0), tc = lines.reduce((s, l) => s + acctCents(l.credit), 0);
  return `<div class="table-wrap"><table class="acct-tbl"><thead><tr><th>Account</th><th class="r">Debit (RM)</th><th class="r">Credit (RM)</th></tr></thead><tbody>
    ${lines.map(l => `<tr><td${acctCents(l.credit) > 0 ? ' class="ind"' : ''}>${esc(l.account ? acctLabel(l.account) : 'Choose an account')}<span class="sub">${esc(l.note)}</span></td><td class="r">${acctCents(l.debit) ? acctMoney(acctCents(l.debit)) : ''}</td><td class="r">${acctCents(l.credit) ? acctMoney(acctCents(l.credit)) : ''}</td></tr>`).join('')}
    <tr class="tot"><td>Total</td><td class="r">${acctMoney(td)}</td><td class="r">${acctMoney(tc)}</td></tr></tbody></table></div>`;
}

/* =====================================================================
   ACTIONS & FORMS
   ===================================================================== */
const acctEditGuard = () => { if (acctCanEdit()) return true; toast('Only the Treasurer or an Advisor can change the accounts.', true); return false; };
function acctOpenJv(id) {
  const j = acctJvById(id); if (!j) return toast('That entry no longer exists.', true);
  const f = acctF();
  if (j.date < f.from || j.date > f.to) { f.picked = true; if (j.date < f.from) f.from = j.date; if (j.date > f.to) f.to = j.date; }
  S.view = 'accounts'; S.acctTab = 'journal'; S.navOpen = false; closeModal(); render(); window.scrollTo(0, 0);
  acctJvDetail(id);
}
Object.assign(ACTS, {
  'acct-tab': (d) => { S.acctTab = d.tab; render(); },
  'acct-new': () => { if (!acctEditGuard()) return; S.acctDraft = null; acctEntryForm(); },
  'acct-line-add': () => { const d = S.acctDraft; if (!d) return; if (d.lines.length >= 60) return toast('An entry can have up to 60 lines.', true); d.lines.push(acctBlankLine()); acctEntryForm(`je_${d.lines.length - 1}_account`); },
  'acct-line-del': (dd) => { const d = S.acctDraft; if (!d || d.lines.length <= 2) return; d.lines.splice(Number(dd.i), 1); acctEntryForm(`je_${Math.max(0, Number(dd.i) - 1)}_account`); },
  'acct-jv': (d) => acctJvDetail(d.id),
  'acct-open-jv': (d) => acctOpenJv(d.id),
  'acct-void': (d) => { if (!acctEditGuard()) return; const j = acctJvById(d.id); if (!j) return toast('That entry no longer exists.', true); if (!acctLive(j)) return toast('Already void.', true); acctVoidForm(j); },
  'acct-voucher': (d) => { const j = acctJvById(d.id); if (j) acctVoucherPdf(j); },
  'acct-post': (d) => { if (!acctEditGuard()) return; const a = actById(d.id); if (!a) return toast('That activity no longer exists.', true); acctPostForm(a); },
  'acct-pdf': (d) => acctPdf(d.what),
  'acct-fy': () => { const f = acctF(); if (['trial', 'position'].includes(S.acctTab)) f.asAt = todayStr(); else f.picked = false; render(); },
  'acct-acc-new': () => { if (acctEditGuard()) acctAccountForm(null); },
  'acct-acc-edit': (d) => { if (acctEditGuard()) acctAccountForm(d.code); },
  async 'acct-acc-del'(d) {
    if (!acctEditGuard()) return;
    const a = acctChart().find(x => x.code === d.code); if (!a) return;
    if (acctUseCount(a.code)) return toast('This account has entries, so it can’t be deleted.', true);
    if (!(await confirmDialog({ title: 'Delete this account?', body: `<b>${esc(a.code)} ${esc(a.name)}</b> is removed from the chart.`, confirm: 'Delete', danger: true }))) return;
    try { await acctSaveChart(acctChart().filter(x => x.code !== a.code)); toast('Account deleted'); } catch (e) { toast(friendlyError(e), true); }
  },
});
Object.assign(CHANGES, {
  'acct-f': (el) => {
    const f = acctF(), k = el.dataset.k, v = el.value;
    if (['from', 'to', 'asAt'].includes(k)) {
      if (!acctIsYmd(v)) { render(); return; }
      f[k] = v; if (k !== 'asAt') f.picked = true;
      if (k === 'from' && f.to < v) f.to = v;
      if (k === 'to' && f.from > v) f.from = v;
    } else f[k] = v;
    render();
  },
});
Object.assign(FORMS, {
  async 'acct-entry'(form, fd, btn) {
    if (!acctCanEdit()) return formErr(form, 'Only the Treasurer or an Advisor can post entries.');
    const d = S.acctDraft; if (!d) return formErr(form, 'Start the entry again.');
    const date = str(d.date).trim(), memo = str(d.memo).trim().replace(/\s+/g, ' ');
    if (!acctIsYmd(date)) return formErr(form, 'Pick the date.');
    if (date > todayStr()) return formErr(form, 'The date can’t be later than today.');
    if (!memo) return formErr(form, 'Describe the entry.');
    const lines = [];
    for (let i = 0; i < d.lines.length; i++) {
      const l = d.lines[i], n = i + 1;
      const acc = str(l.account), dr = acctCents(l.debit), cr = acctCents(l.credit), note = str(l.note).trim().slice(0, 120);
      if (!acc && !dr && !cr && !note) continue;              // empty line
      if (!acc) return formErr(form, `Choose the account on line ${n}.`);
      if (!acctKnown(acc)) return formErr(form, `The account on line ${n} isn’t in the chart.`);
      if (dr < 0 || cr < 0) return formErr(form, `Amounts can’t be negative (line ${n}).`);
      if (dr && cr) return formErr(form, `Line ${n} has a debit and a credit. Use one per line.`);
      if (!dr && !cr) return formErr(form, `Enter a debit or a credit on line ${n}.`);
      if (dr > 1e8 || cr > 1e8) return formErr(form, `Check the amount on line ${n}.`);
      lines.push({ account: acc, debit: dr / 100, credit: cr / 100, note });
    }
    if (lines.length < 2) return formErr(form, 'An entry needs at least two lines: a debit and a credit.');
    if (lines.length > 60) return formErr(form, 'An entry can have up to 60 lines.');
    if (new Set(lines.map(l => l.account)).size < 2) return formErr(form, 'Use at least two different accounts.');
    const td = lines.reduce((s, l) => s + acctCents(l.debit), 0), tc = lines.reduce((s, l) => s + acctCents(l.credit), 0);
    if (td !== tc) return formErr(form, `Debits (RM ${acctMoney(td)}) and credits (RM ${acctMoney(tc)}) must be equal.`);
    const ref = acctNextRef();
    const entry = acctNewEntry({ date, memo: memo.slice(0, 300), lines, ref, source: { kind: 'manual', id: '', title: '' } });
    await withBusy(btn, async () => {
      try { await Backend.setDoc('journal', Backend.newId('journal'), entry); S.acctDraft = null; closeModal(); toast(`Posted as ${ref}`); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
  async 'acct-void'(form, fd, btn) {
    if (!acctCanEdit()) return formErr(form, 'Only the Treasurer or an Advisor can void entries.');
    const j = acctJvById(form.dataset.id); if (!j) return formErr(form, 'That entry no longer exists.');
    if (!acctLive(j)) return formErr(form, 'This entry is already void.');
    const reason = val(fd, 'reason').replace(/\s+/g, ' ').slice(0, 300);
    if (!reason) return formErr(form, 'Give a reason. It stays with the entry for the Auditor.');
    const ops = [{ op: 'update', col: 'journal', id: j.id, data: { status: 'void', voidReason: reason, voidedBy: S.me.uid, voidedByName: S.me.name, voidedAt: now() } },
      ...noteOps('admins', `Journal entry voided: ${j.ref}`, `${j.memo} (RM ${acctMoney(acctCents(j.totalDebit))}). Reason: ${reason}`, { view: 'accounts' })];
    await withBusy(btn, async () => { try { await Backend.batch(ops); closeModal(); toast(`${j.ref} voided`); } catch (e) { formErr(form, friendlyError(e)); } });
  },
  async 'acct-post'(form, fd, btn) {
    if (!acctCanEdit()) return formErr(form, 'Only the Treasurer or an Advisor can post to the accounts.');
    const a = actById(form.dataset.id); if (!a) return formErr(form, 'This activity no longer exists.');
    const r = actReport(a), fin = r && r.finance;
    if (!fin || !fin.done) return formErr(form, 'Part C of the report isn’t complete.');
    if (!['held', 'closed'].includes(a.stage)) return formErr(form, 'Mark the event as held first.');
    const st = acctPostState(a); if (st.posted) return formErr(form, `Already posted${st.j ? ' as ' + st.j.ref : ''}.`);
    const date = val(fd, 'date'), memo = val(fd, 'memo').replace(/\s+/g, ' ').slice(0, 300), cash = val(fd, 'cash');
    if (!acctIsYmd(date)) return formErr(form, 'Pick the date.');
    if (date > todayStr()) return formErr(form, 'The date can’t be later than today.');
    if (!memo) return formErr(form, 'Describe the entry.');
    if (!acctCash().some(c => c.code === cash)) return formErr(form, 'Choose the cash or bank account.');
    const { lines, ti, te } = acctPostLines(a, form);
    if (!lines.length) return formErr(form, 'Part C has no amounts to post.');
    if (lines.some(l => !acctKnown(l.account))) return formErr(form, 'Choose an account for every line.');
    if (lines.length > 60) return formErr(form, 'Too many lines for one entry (60 at most). Combine some lines in Part C.');
    const id = Backend.newId('journal'), ref = acctNextRef(), t = now();
    const entry = acctNewEntry({ date, memo, lines, ref, source: { kind: 'activity', id: a.id, title: str(a.title).slice(0, 150) } });
    const net = ti - te;
    const ops = [
      { op: 'set', col: 'journal', id, data: entry },
      { op: 'update', col: 'activities', id: a.id, data: { posting: { journalId: id, at: t, by: S.me.uid, byName: S.me.name }, updatedAt: t, lastEditedBy: S.me.uid, lastEditedByName: S.me.name } },
      ...noteOps('admins', `Posted to the accounts: ${a.title}`, `${ref}: income RM ${acctMoney(ti)}, expenses RM ${acctMoney(te)}, ${net < 0 ? 'deficit' : 'surplus'} RM ${acctMoney(Math.abs(net))}.`, { view: 'activity', id: a.id }),
    ];
    await withBusy(btn, async () => { try { await Backend.batch(ops); closeModal(); toast(`Posted as ${ref}`); } catch (e) { formErr(form, friendlyError(e)); } });
  },
  async 'acct-account'(form, fd, btn) {
    if (!acctCanEdit()) return formErr(form, 'Only the Treasurer or an Advisor can change the chart.');
    const orig = form.dataset.code;
    const list = acctChart().map(a => ({ ...a }));
    const old = orig ? list.find(a => a.code === orig) : null;
    if (orig && !old) return formErr(form, 'This account no longer exists.');
    const used = old ? acctUseCount(old.code) > 0 : false;
    const code = used ? old.code : val(fd, 'code');
    const type = used ? old.type : val(fd, 'type');
    const name = val(fd, 'name').replace(/\s+/g, ' ').slice(0, 80);
    const cash = type === 'asset' && fd.get('cash') === '1';
    if (!/^\d{3,6}$/.test(code)) return formErr(form, 'Use a code of 3 to 6 digits, e.g. 5060.');
    if (!ACCT_TYPE_LABEL[type]) return formErr(form, 'Choose the type.');
    if (!name) return formErr(form, 'Name the account.');
    if (list.some(a => a.code === code && a !== old)) return formErr(form, `Code ${code} is already used.`);
    if (list.some(a => a.name.toLowerCase() === name.toLowerCase() && a !== old)) return formErr(form, 'Another account already has that name.');
    if (!old && list.length >= 80) return formErr(form, 'The chart can have up to 80 accounts.');
    if (fd.get('cash') === '1' && type !== 'asset') return formErr(form, 'Only asset accounts can be cash or bank accounts.');
    const next = { code, name, type, cash };
    if (old) Object.assign(old, next); else list.push(next);
    await withBusy(btn, async () => { try { await acctSaveChart(list); closeModal(); toast(old ? 'Account saved' : 'Account added'); } catch (e) { formErr(form, friendlyError(e)); } });
  },
  async 'acct-fy'(form, fd, btn) {
    if (!acctCanEdit()) return formErr(form, 'Only the Treasurer or an Advisor can change this.');
    const fy = val(fd, 'fyStart');
    if (!acctIsYmd(fy)) return formErr(form, 'Pick the date.');
    const agm = acctLastAgm();
    if (agm && fy < agm.date) return formErr(form, `The financial year runs from the last AGM (${acctDate(agm.date)}), Art. 11.1. Pick that date or a later one.`);
    await withBusy(btn, async () => {
      try { await acctSaveChart(acctChart(), fy); S.acctF && (S.acctF.picked = false); toast('Financial year start saved'); }
      catch (e) { formErr(form, friendlyError(e)); }
    });
  },
});
// Live totals in the entry form, live preview in the posting form.
function acctLiveInput(e) {
  const el = e.target && e.target.closest ? e.target.closest('[data-jbind]') : null;
  if (el && S.acctDraft && el.closest('#je-form')) {
    setPath(S.acctDraft, el.dataset.jbind, el.value);
    const t = $('#je-tot'); if (t) t.innerHTML = acctDraftTotals(S.acctDraft);
    return;
  }
  const pf = e.target && e.target.closest ? e.target.closest('#post-form') : null;
  if (pf && e.target.matches('[data-post-acct]')) {
    const a = actById(pf.dataset.id), pv = $('#post-preview');
    if (a && pv) pv.innerHTML = acctPostPreview(a, pf);
  }
}
document.addEventListener('input', acctLiveInput);
document.addEventListener('change', acctLiveInput);

/* ---------------- demo data ---------------- */
function seedAccounts(ctx) {
  const { t, D, T, put } = ctx;
  const tre = DEMO_PEOPLE.find(p => p.uid === 'demo-tre');
  const links = ctx.get('settings', 'links') || {};
  const fy = /^\d{4}-\d{2}-\d{2}$/.test(String(links.termStart || '')) ? links.termStart : addDays(T, -200);
  put('settings', 'accounts', { accounts: ACCT_DEFAULT.map(a => ({ ...a })), fyStart: fy, updatedAt: t - 199 * D, updatedBy: tre.uid, updatedByName: tre.name });
  const L = (account, debit, credit, note) => ({ account, debit, credit, note: note || '' });
  // Welcome Tea: the same lines the Post button makes from its report's Part C.
  const wDoc = ctx.get('documents', 'doc-r-welcome');
  const wFin = (wDoc && wDoc.finance) || { expenses: [{ item: 'Refreshments', unit: 2.5, qty: 50 }, { item: 'Name tags', unit: 0.3, qty: 60 }], income: [{ item: 'Club fund allocation', unit: 150, qty: 1 }] };
  const wMap = { expenses: ['5000', '5020'], income: ['4300'] };
  const welcome = acctActivityLines(wFin, (side, i) => wMap[side][i] || (side === 'income' ? '4900' : '5900'), '1010');
  const entries = [
    { id: 'jv-opening', date: fy, memo: 'Opening balances brought forward from the last financial year', source: { kind: 'opening', id: '', title: 'Opening balances' },
      lines: [L('1010', 1240.5, 0, 'Bank statement'), L('1000', 85, 0, 'Cash count'), L('1020', 300, 0, 'Student Affairs statement'), L('3000', 0, 1625.5, 'Accumulated fund brought forward')] },
    { id: 'jv-fees', date: addDays(fy, 30) < addDays(T, -31) ? addDays(fy, 30) : addDays(T, -31), memo: 'Registration fees: 38 new members × RM 10 (Art. 4.2)', source: { kind: 'manual', id: '', title: '' },
      lines: [L('1010', 380, 0, 'Bank-in slip'), L('4000', 0, 380, '38 members × RM 10')] },
    { id: 'jv-welcome', date: addDays(T, -30), memo: 'Welcome Tea for New Members: actual income and expenses (report Part C)', source: { kind: 'activity', id: 'act-welcome', title: 'Welcome Tea for New Members' }, lines: welcome.lines },
    { id: 'jv-strings', date: addDays(T, -12), memo: 'Guitar strings for the club guitar, paid in cash', source: { kind: 'manual', id: '', title: '' },
      lines: [L('5010', 32, 0, 'Two sets of strings'), L('1000', 0, 32, 'Receipt kept')] },
  ].sort((a, b) => a.date.localeCompare(b.date));
  entries.forEach((e, i) => {
    const td = e.lines.reduce((s, l) => s + Math.round(l.debit * 100), 0), tc = e.lines.reduce((s, l) => s + Math.round(l.credit * 100), 0);
    const at = e.id === 'jv-welcome' ? t - 30 * D : parseDate(e.date).getTime() + 10 * 3600e3;
    put('journal', e.id, { date: e.date, ref: 'JV-' + String(i + 1).padStart(4, '0'), memo: e.memo, lines: e.lines, totalDebit: td / 100, totalCredit: tc / 100, source: e.source, status: 'posted', createdBy: tre.uid, createdByName: tre.name, createdAt: Math.min(at, t) });
  });
}
