/* =====================================================================
   PROPOSAL: THE 17 SUSTAINABLE DEVELOPMENT GOALS (since 5.5; replaces 4.2's ESG section in new proposals)
   The Secretary picks the UN Sustainable Development Goals the activity serves (up to SDG_MAX) and explains, for each, how.
   Every goal shows what it means, so students can choose well.
     body.sdg = { goals: [4, 3], why: { g4: '…', g3: '…' } }      ('g' + number: plain numbers would become list indexes)
   Since 5.6 printed inside the proposal's Expected Outcome and, in the report (where the goals come from the proposal and
   say what was achieved), under Additional Comments; on a page of their own after it when they don't fit.
   A proposal from 4.2–5.4 that has ESG text and no goals still prints its ESG rows. No rule change.
   ===================================================================== */
const SDG_MAX = 4;
// [number, name, what the goal means (the UN's goal statement, shortened), colour, an example for a club activity]
const SDGS = [
  [1, 'No Poverty', 'End poverty in all its forms everywhere.', '#E5243B', 'e.g. part of the proceeds go to a charity helping low-income families'],
  [2, 'Zero Hunger', 'End hunger, achieve food security and better nutrition, and promote sustainable farming.', '#DDA63A', 'e.g. a food drive at the concert; leftover food donated, not thrown away'],
  [3, 'Good Health and Well-being', 'Healthy lives and well-being for everyone, at every age.', '#4C9F38', 'e.g. music and performing as a way to relax, build confidence and look after mental health'],
  [4, 'Quality Education', 'Inclusive, fair, quality education and chances to keep learning for everyone.', '#C5192D', 'e.g. members learn stage, sound and event skills from workshops and each other'],
  [5, 'Gender Equality', 'Equal rights and opportunities for women and girls, and an end to discrimination.', '#FF3A21', 'e.g. lead roles, solos and the organising team open to everyone, balanced across genders'],
  [6, 'Clean Water and Sanitation', 'Clean water and sanitation for all, managed sustainably.', '#26BDE2', 'e.g. water refill points instead of bottled water; clean facilities for the audience'],
  [7, 'Affordable and Clean Energy', 'Affordable, reliable, sustainable and modern energy for all.', '#FCC30B', 'e.g. LED lighting, and lights, sound and air-conditioning off when not in use'],
  [8, 'Decent Work and Economic Growth', 'Sustainable economic growth and decent work for all.', '#A21942', 'e.g. students gain event-management and teamwork experience they can use at work'],
  [9, 'Industry, Innovation and Infrastructure', 'Resilient infrastructure, sustainable industry and innovation.', '#FD6925', 'e.g. digital tickets, online sign-up and a livestream instead of paper and travel'],
  [10, 'Reduced Inequalities', 'Less inequality within and between countries.', '#DD1367', 'e.g. free entry, so every student can come regardless of background or income'],
  [11, 'Sustainable Cities and Communities', 'Inclusive, safe, resilient and sustainable cities and communities.', '#FD9D24', 'e.g. celebrating local culture and festivals, bringing the campus and community together'],
  [12, 'Responsible Consumption and Production', 'Sustainable ways of consuming and producing.', '#BF8B2E', 'e.g. reusing props and decorations, e-posters instead of printing, sorting waste'],
  [13, 'Climate Action', 'Urgent action against climate change and its effects.', '#3F7E44', 'e.g. car-pooling and public transport encouraged; less printing and single-use plastic'],
  [14, 'Life Below Water', 'Protect and sustainably use the oceans, seas and marine resources.', '#0A97D9', 'e.g. no balloons or plastic confetti that end up in drains and the sea'],
  [15, 'Life on Land', 'Protect and restore ecosystems and forests, and halt the loss of biodiversity.', '#56C02B', 'e.g. a tree-planting or campus clean-up activity alongside the event'],
  [16, 'Peace, Justice and Strong Institutions', 'Peaceful, inclusive societies, justice for all and accountable institutions.', '#00689D', 'e.g. an open, accountable process: approval, receipts and a report to members'],
  [17, 'Partnerships for the Goals', 'Partnerships working together to achieve the goals.', '#19486A', 'e.g. organised with other clubs, colleges or community groups'],
];
const sdgOf = (n) => SDGS.find(g => g[0] === n) || null;
const sdgData = (b) => { const s = (b && b.sdg && typeof b.sdg === 'object') ? b.sdg : {}; return { goals: arr(s.goals).map(Number).filter(n => sdgOf(n)).slice(0, SDG_MAX), why: s.why && typeof s.why === 'object' ? s.why : {} }; };
const sdgHasEsg = (b) => { const e = (b && b.esg) || {}; return ['env', 'soc', 'gov'].some(k => str(e[k]).trim()); };

function docSdgCard(d, b, ed) {
  const s = sdgData(b), full = s.goals.length >= SDG_MAX, rep = d && d.type === 'report';
  const tile = ([n, name, what, col]) => {
    const on = s.goals.includes(n);
    return `<button type="button" class="sdg-tile ${on ? 'on' : ''}" style="--sdg:${col}" ${ed ? `data-act="doc-sdg" data-n="${n}"` : 'disabled'} aria-pressed="${on}" ${!on && full && ed ? 'data-full="1"' : ''}>
      <span class="sdg-n">${n}</span><span class="sdg-t"><b>${esc(name)}</b><span>${esc(what)}</span></span>${on ? `<span class="sdg-ok">${ic('check', 14)}</span>` : ''}</button>`;
  };
  const chosen = s.goals.map(n => { const g = sdgOf(n); return fArea('body.sdg.why.g' + n, `SDG ${n}: ${esc(g[1])} — ${rep ? 'what the activity achieved for it' : 'how this activity serves it'}`, s.why['g' + n], { ro: !ed, rows: 3, max: 400, ph: rep ? 'What actually happened, e.g. how many took part, what they learnt or saved' : g[4], hint: esc(g[2]) }); }).join('');
  const legacy = sdgHasEsg(b) ? `<div class="notice info full" style="margin:0">${ic('info', 17)}<div><b>Earlier ESG notes</b> (printed until you choose goals): ${esc(['env', 'soc', 'gov'].map(k => str((b.esg || {})[k]).trim()).filter(Boolean).join(' · ')).slice(0, 400)}</div></div>` : '';
  return secCard('Sustainable Development Goals (SDGs)', 'Secretary', ed, `<div class="form-grid" data-doc-sdg>
    <p class="small muted full" style="margin:0">The United Nations’ 17 goals for a better world. ${ed ? (rep ? `The goals from the proposal: say what the activity actually achieved for each (change them if needed, up to ${SDG_MAX}). ` : `Choose the ones this activity really serves (up to ${SDG_MAX}), then explain how for each. `) : ''}Printed ${rep ? 'under Additional Comments' : 'in Expected Outcome'}.</p>
    ${legacy}
    ${ed || s.goals.length ? `<div class="full sdg-grid" role="group" aria-label="Sustainable Development Goals">${(ed ? SDGS : SDGS.filter(g => s.goals.includes(g[0]))).map(tile).join('')}</div>` : '<p class="small muted full" style="margin:0">No goals chosen yet.</p>'}
    ${chosen}
  </div>`);
}
// Since 5.6 the goals print inside a cell: Expected Outcome (proposal) or Additional Comments (report), each goal on its
// own line. When the text would not fit on that page they go on a page of their own right after it, and the cell says so.
// Since 6.1 each page shrinks its content column's text to fit (printShell), so the goals stay in the cell unless very long.
const SDG_FIT = { proposal: 400, report: 400 };   // since 6.6 the box fits its text (printShell): the goals stay in their cell
function sdgEstimate(s) {
  return 6 + s.goals.reduce((t, n) => {
    const g = sdgOf(n), txt = `SDG ${n} ${g[1]}: ` + str(s.why['g' + n]);
    // a Chinese (or other wide) character takes about two letters' room
    const lines = txt.split('\n').reduce((x, l) => x + Math.max(1, Math.ceil((l.length + (l.match(/[\u2E80-\uFFEF]/g) || []).length) / 84)), 0);
    return t + lines * 4.8 + 1.5;
  }, 0);
}
const sdgFits = (b, kind) => { const s = sdgData(b); return !s.goals.length || sdgEstimate(s) <= SDG_FIT[kind]; };
const sdgLines = (s) => s.goals.map(n => { const g = sdgOf(n); return `<div class="sdg-l"><b>SDG ${n} ${P(g[1])}:</b> ${P(s.why['g' + n])}</div>`; }).join('');
// What goes after the cell's own text (already escaped): the goals, or a pointer to their page.
function sdgInCell(b, kind) {
  const s = sdgData(b); if (!s.goals.length) return '';
  const head = `<div class="sdg-h">${kind === 'report' ? 'Sustainable Development Goals (SDGs) achieved' : 'Sustainable Development Goals (SDGs) this activity supports'}</div>`;
  // data-sdg-move: if the page still can't fit at the smallest text (printShell), the goals move to a page of their own
  const move = kind === 'report' ? 'Additional Comments (continued): Sustainable Development Goals (SDGs) achieved' : 'Expected Outcome (continued): Sustainable Development Goals (SDGs) this activity supports';
  return sdgFits(b, kind) ? `<div class="sdg-in" data-sdg-move="${P(move)}" data-goals="SDG ${s.goals.join(', ')}">${head}${sdgLines(s)}</div>` : `<div class="sdg-in">${head}<div class="sdg-l">SDG ${s.goals.join(', ')}: see the next page.</div></div>`;
}
const docSdgOutcome = (b) => `${P(b.outcome)}${sdgInCell(b, 'proposal')}`;
const docSdgComments = (b) => `<tr><td class="b h20" style="width:23%">Additional Comments</td><td class="pre">${P(b.comments)}${sdgInCell(b, 'report')}</td></tr>`;
// A page of its own, when the goals don't fit.
function docSdgSheet(b, kind) {
  const s = sdgData(b);
  if (!s.goals.length || sdgFits(b, kind)) return [];
  const t = kind === 'report' ? 'Part B (continued): Sustainable Development Goals (SDGs) achieved' : 'Part A (continued): Sustainable Development Goals (SDGs) in the Expected Outcome';
  return [`<h2 class="part">${t}</h2>
    <table class="f"><tr><td style="width:34%" class="b">Goal</td><td class="b">${kind === 'report' ? 'What the activity achieved for it' : 'How this activity serves it'}</td></tr>${s.goals.map(n => { const g = sdgOf(n); return `<tr><td><b>SDG ${n}: ${P(g[1])}</b><br><span class="i sm">${P(g[2])}</span></td><td class="pre">${P(s.why['g' + n])}</td></tr>`; }).join('')}</table>`];
}
// A proposal written with 4.2's ESG (and no goals yet) still prints its ESG rows in Part A.
const docSdgPrint = (b) => (!sdgData(b).goals.length && sdgHasEsg(b) && typeof docEsgPrint === 'function' ? docEsgPrint(b) : '');
Object.assign(ACTS, {
  'doc-sdg': (d) => {
    if (!S.doc || S.view !== 'doc') return;
    const n = Number(d.n); if (!sdgOf(n)) return;
    const s = sdgData(S.doc.draft.body), goals = s.goals.slice();
    const i = goals.indexOf(n);
    if (i >= 0) goals.splice(i, 1);
    else { if (goals.length >= SDG_MAX) return toast(`Choose up to ${SDG_MAX} goals: the ones the activity really serves. Untick one first.`, true); goals.push(n); }
    goals.sort((a, b) => a - b);
    setPath(S.doc.draft, 'body.sdg.goals', goals);
    markDirty('body.sdg.goals'); render();
  },
});
