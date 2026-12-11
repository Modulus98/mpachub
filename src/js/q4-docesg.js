/* =====================================================================
   PROPOSAL: ESG, AND CLUBS WE WORK WITH (since 4.2)
   - body.collab (proposal and report): other clubs and societies the activity is run with. Prints after the club's name in
     "Club & Society" ("… in collaboration with …"); the report starts with the proposal's.
   - body.esg = { env, soc, gov } (proposal): how the activity looks after the environment, people, and good governance.
     Prints in Part A under its own heading. Suggestions add a common line with one tap.
   Documents keep any body keys, so no rules change.
   ===================================================================== */
const DOC_ESG = [
  { k: 'env', label: 'Environmental', hint: 'Less waste, energy and printing', tips: ['E-posters and digital forms instead of printing', 'No single-use plastic: participants bring their own bottles', 'Reuse props, banners and decorations from earlier events', 'Lights, sound and air-conditioning switched off when not in use', 'Recycling bins at the venue, sorted after the event'] },
  { k: 'soc', label: 'Social', hint: 'People: inclusion, wellbeing, community', tips: ['Open to all students, whatever their programme or background', 'Venue and seating accessible to people with disabilities', 'Safety briefing, first aid and emergency contacts on the day', 'Members gain stage, teamwork and leadership experience', 'Collaboration with a community group or charity'] },
  { k: 'gov', label: 'Governance', hint: 'Doing it properly: approval, money, accountability', tips: ['Approved by the Advisor and Student Affairs before it starts', 'Every payment receipted and recorded in the club accounts', 'Clear roles and a named person in charge for each task', 'Follows college rules on venues, guests and safety', 'A report with income and expenses after the event'] },
];
const docCollab = (b) => str((b || {}).collab).replace(/\s+/g, ' ').trim();
// "ViTrox College Music & Performing Arts Club in collaboration with …" (print, escaped with P).
const docClubCell = (b) => `${P(CLUB_FULL)}${docCollab(b) ? `<br><span class="i">in collaboration with</span> ${P(docCollab(b))}` : ''}`;
function docCollabField(b, ed) {
  return fIn('body.collab', 'In collaboration with', b.collab, { ro: !ed, max: 300, ph: 'Other clubs and societies, if any', help: 'Leave empty if the club runs it alone. Prints after the club’s name, e.g. “… in collaboration with the Dance Society”.' });
}
function docEsgCard(d, b, ed) {
  const e = b.esg || {};
  return secCard('ESG (Environmental, Social and Governance)', 'Secretary', ed, `<div class="form-grid" data-doc-esg>
    <p class="small muted full" style="margin:0">How this activity looks after the environment, people and good governance. Prints in Part A.${ed ? ' Tap a suggestion to add it, then change the wording to fit.' : ''}</p>
    ${DOC_ESG.map(x => `${fArea('body.esg.' + x.k, x.label, e[x.k], { ro: !ed, rows: 3, max: 1200, hint: x.hint })}
      ${ed ? `<div class="full esg-tips" data-esg-tips="${x.k}">${x.tips.map(t => `<button type="button" class="chip esg-tip" data-act="doc-esg-add" data-k="${x.k}" data-text="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div>` : ''}`).join('')}
  </div>`);
}
function docEsgPrint(b) {
  const e = b.esg || {};
  return `<tr><td colspan="2" class="b">ESG (Environmental, Social and Governance)</td></tr>
      ${DOC_ESG.map(x => `<tr><td class="esg">${x.label}</td><td class="pre esg">${P(e[x.k])}</td></tr>`).join('')}`;
}
Object.assign(ACTS, {
  'doc-esg-add': (d) => {
    if (!S.doc || S.view !== 'doc' || !DOC_ESG.some(x => x.k === d.k)) return;
    const path = 'body.esg.' + d.k, cur = str(getPath(S.doc.draft, path));
    if (cur.split('\n').some(l => l.replace(/^[-•]\s*/, '').trim() === d.text)) return toast('Already there');
    setPath(S.doc.draft, path, ((cur.replace(/\s+$/, '') ? cur.replace(/\s+$/, '') + '\n' : '') + '- ' + d.text).slice(0, 1200));
    markDirty(path); render();
  },
});
