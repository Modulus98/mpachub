# MPAC Hub v2 — integrated system (design spec)

Single-page app, vanilla JS, one `<script>` built from `src/js/*.js` in **filename order**
(`0-…` … `9-…`, then `a-…` … `z-boot.js`, which calls `boot()` last). CSS = `src/styles.css`
plus `src/css/*.css` (name order). Firestore rules = `src/rules/*.rules` concatenated in name
order into `dist/firestore.rules` (`00-head.rules` opens the service block, `zz-tail.rules`
closes it). Only `index.html` (APP_MODE `'hub'`) is built now. The offline Secretary/Advisor
pages are frozen in `legacy-offline/` (their own src copy + build).

Backends: `FirebaseBackend` (real) and `DemoBackend` (in-tab sample data when the config
apiKey starts with PASTE or `?demo`). Interface: `getDoc, setDoc, addDoc, updateDoc,
deleteDoc, batch(ops), watchCol(col, cb, where, onErr), watchDoc(col, id, cb, onErr)`.
`col` may be a sub-collection path like `activities/ACT_ID/tasks`. `where` items are
`[field, op, value]`, ops `==` and `array-contains`. Writes are blocked (toast) while an
admin is previewing as another role (`S.viewAs`).

Conventions: render functions return HTML strings; `esc()` everything user-supplied;
actions via `data-act` → `ACTS`, forms via `data-form` → `FORMS(form, fd, btn)`, selects via
`data-change` → `CHANGES(el)`. Use `pageHead`, `emptyState`, `openModal`, `modalHead`,
`confirmDialog`, `toast`, `withBusy`, `formErr`, `val`, `ic`, `roleIcon`, `avatar`, `fmtDate`,
`fmtStamp`, `fmtTime`, `money`, `str/arr/num`, `clone`, `rid`, `now`, `todayStr`, `addDays`.
UI text: plain, short, British/Malaysian spelling, no emoji. Mobile first: no sideways scroll
at 390px.

## People and roles

- **Admin** = Advisor. `admins/{uid}`. Bootstrap: a verified sign-in whose email is in
  `ADMIN_EMAILS` (config + rules) creates its own `admins/{uid}` doc. Admins: boon-keong.teow@vitrox.com,
  hoong-yang.teoh@vitrox.com.
- **Exco positions** (`ALL_ROLES`, constitution Art. 5.1): President, Vice President, Secretary,
  Treasurer, Publicity Exco, Multimedia Exco, Event Coordinator Exco (replaced Public Relation Exco in the Oct 2026
  constitution; `RENAMED_ROLES` flags people still holding the old name). `members/{uid}` {name, role,
  email, studentId, joinedAt, inviteEmail, prog?}. `prog` = the member's programme in the academic calendar ('dip',
  'ucsi', or '' = not set), set by an Advisor on Manage Members or in the invite (`pendingMembers/{email}.prog`, copied
  at sign-up). Joined via `pendingMembers/{email}` invites (verified email).
- **Event Director**: per activity (`activity.director.uid`), any exco member, approved by the Advisor.
- **Planners** of an activity = President, Vice President, and its approved director.
- **Event Coordinator Exco** (Art. 6.7.6) also edits an activity's itinerary (`plan.brief`, `plan.detailed`) while it is
  planning or held, never the share fields (rules `act_itinerary`); its save refreshes only `crewViews/{id}.plan`.
- **Event crew**: anyone listed in `activity.crew` by email (`crewEmails`, max 48). Non-exco crew sign up
  with that email; after verifying, `resolveAccess` finds `crewViews` where `crewEmails`
  array-contains their email → `S.me = {type:'crew', uid, name, email}`. Crew never read
  `activities/{id}`; they read `crewViews/{id}` (a slice: details, plan once shared, committee list),
  see the shared Gantt/itinerary and can tick their own tasks.
- **Admin preview** ("View as"): `S.viewAs = {role, uid, name}` swaps `S.me` to a synthetic
  member/crew; `S.realMe` keeps the admin. Banner + read-only (Backend writes rejected).
  `settings/links.previewed` records `{role: ms}`; Launch checklist asks the admin to preview
  every role before **Publish**. `settings/links.published` false → members/crew see a
  "The Hub opens soon" screen (UI gate).

## Collections

| Collection | Doc | Notes |
|---|---|---|
| admins | uid | {name, email} |
| pendingMembers | email | invite {name, email, role, studentId, claimedBy, claimedAt, invitedAt, invitedBy, invitedByName, source?} |
| members | uid | {name, role, email, studentId, joinedAt, inviteEmail} |
| activities | auto | see below |
| activities/{id}/tasks | auto | Gantt tasks |
| meetings | auto | see below |
| documents | auto | notice/minutes (linkId → meeting), proposal/report (linkId → activity) |
| journal | auto | accounting entries (Treasurer) |
| evaluations | `term__memberUid__advisorUid` | criteria-based; one per member, term and Advisor (`by`, `byName`); only its Advisor writes, publishes or deletes it (older ones without `by` are shared); **Advisors only** (the other Advisor's marks are hidden in the app until mine is published: `evBlind`) |
| evalSummary | `term__memberUid` | what the member reads: {memberUid, memberName, memberRole, term, n, items[{id,label,hint,avg}], overall, clouds{strengths,improve,comments: [{w,n}] ≤ 40}, publishedAt, updatedAt, sig}; written by an Advisor with each publish / unpublish / delete (and kept in step once per Advisor sign-in), and only once every Advisor of the term has published (`evReleased`: this term, the Advisors in `admins`; an earlier term, those who evaluated in it; an older shared evaluation counts alone), else deleted; no names, no count of Advisors shown, no sentences |
| evalPrivate | same id as evaluation | {recommendation, recNote} admin only; written only by the evaluation's Advisor (`getAfter` the evaluation) |
| campusMaps | auto | {name ≤ 40, w, h, order, ver, type, bytes, stamps}: a campus map or floor plan; staff read, Advisors write (≤ 6, app) |
| campusMapImages | same id | {type: jpeg/png/webp, data: base64 ≤ 950,000, ver, updatedAt, updatedBy}: the picture, read only when shown |
| notifications | auto | {to: uid or 'admins', title, body, view, refId, at, read, readBy[], from{uid,name}} |
| memberLog | auto | append-only change history (Art. 15.3) |
| settings | `links` (admin): template links, constitution, refs, termLabel, termStart, termStarts, advisorName, advisor2Name, committeeImportedAt, published, previewed · `admin` (admin only): committeeSheetUrl · `accounts` (Treasurer+admin): chart of accounts, fyStart · `evalItems` (admin): {items} · `drive` (admin + Multimedia + Publicity): {rootId, rootName, rootUrl} |

### activities/{id}
```
title, summary, objectives, proposedDate ('' | YYYY-MM-DD), proposedVenue, audience, estBudget (number|''),
proposer {uid, name, role}, createdAt, updatedAt, lastEditedBy, lastEditedByName,
stage: 'idea' | 'recommended' | 'rejected' | 'approved' | 'director' | 'planning' | 'held' | 'closed' | 'withdrawn',
review   {decision:'recommend'|'reject', by, byName, byRole, at, note} | null     // President / VP
decision {decision:'approve'|'reject', by, byName, at, note} | null               // Advisor
director {uid, name, role} | null, directorSetBy {uid, name, role} | null, directorSetAt,
directorApproval {decision:'approve'|'reject', by, byName, at, note} | null        // Advisor
date, endDate, startTime, endTime, venue                                           // actual, planners edit
crew [{email, name, job}], crewEmails [email]                                      // planners
plan {status:'draft'|'shared', sharedBy, sharedByName, sharedAt, brief:[{time, item}], detailed:[{date, start, end, item, pic, notes}]}
publicity {headline, tagline, body, cta, regLink, caption, hashtags, adText, notes, done, doneBy, doneByName, doneAt, by, byName, at}
feedback {[uid]: {name, role, rating 1-5, went, improve, turnout, notes, at}}      // planners, own entry only
media {folderId, folderUrl, folderName, files:[{id, name, url, mime, size, by, byName, at}]}
posting {journalId, at, by, byName} | null                                         // Treasurer
heldAt, heldBy, closedAt, closedBy
```
Stage flow: idea →(Pres/VP review: recommend | reject)→ recommended / rejected →(Advisor:
approve | reject)→ approved / rejected →(Pres/VP assign director)→ director →(Advisor approves
director; reject → back to approved)→ planning →(planners mark held)→ held →(Advisor closes)→ closed.
Advisor may approve straight from idea (UI warns "not reviewed yet"). Proposer may edit while idea
or rejected (edit of a rejected idea resubmits it: stage → idea, review/decision cleared) and may
withdraw. Rejections notify the proposer (and offer a mailto: email).

Planning checklist (derived): plan shared · proposal prepared (Secretary) · budget Part C done
(Treasurer) · publicity text done (Publicity/Multimedia) · proposal approved by President (doc
status `checked`) · confirmed by Advisor (doc `approved`).

### settings/google
`{clientId, apiKey, appId, updatedAt, updatedBy, updatedByName}`. Google Drive keys for photo uploads, entered by an
Advisor in Club settings (8b-settings.js `googleDriveCard`). Staff read, Advisors write; each value is format-checked in
the app and the rules (empty strings clear them). `driveKeys()` in d-drive.js prefers these, else the `GOOGLE_*`
constants in 0-config.js (left as `PASTE_…`). Changing the client ID re-creates the Google token client.

### crewViews/{activityId}
`{title, stage, date, endDate, startTime, endTime, venue, proposedDate, proposedVenue, director {name},
plan {status} | {status:'shared', sharedAt, sharedByName, brief, detailed}, crew [{name, email, job}], crewEmails,
updatedAt, lastEditedBy, lastEditedByName}`. Written by planners/Advisor in the same batch as the activity
change (`crewViewOps` in `actUpdate`) whenever the activity has (or had) crew. Rules: `crewEmails`, `title`,
`stage` and shared-or-not must match the activity after the batch. No feedback, decisions, posting or media.

### activities/{id}/tasks/{taskId}
`{name, group, start, end (YYYY-MM-DD), ownerEmail, ownerName, done, doneAt, doneBy, doneByName, order, createdAt, updatedAt}`
Planners create/edit/delete. Owner (by email, member or crew) may change only done fields.
Crew read tasks only when `plan.status == 'shared'`.

### meetings/{id}
```
title, meetingType ('regular'|'first-after-agm'|'agm'|'egm'), date, time, endTime, venue, agenda [str],
activityId (optional), initiatedBy {uid, name, role}, noticeWriters [uid], minuteWriters [uid],
status 'planned'|'held'|'cancelled', createdAt, updatedAt, lastEditedBy, lastEditedByName
```
Create: President, VP, Advisor, or the approved director of `activityId`. Edit/assign: initiator,
President, VP, Advisor. Writers may set status `held`. Default writers: notice → Secretary (or the
director for an activity meeting), minutes → Secretary (+ director). Initiator can add anyone.

### documents (existing Phase 4, extended)
Writers: Secretary, Advisor, and (notice/minutes) the meeting's `noticeWriters` / `minuteWriters`.
Proposal flow: Secretary drafts body · Treasurer Part C (done) · Secretary submits → President/VP
approve (status `checked`) → Advisor confirms (`approved`). Minutes/report: as before (President
checks/verifies, Advisor approves/reviews). Report Part F media: Secretary + Multimedia Exco.
Saving merges my changes onto someone else's newer save (3-way, per field / per row).
Minutes autosave every few seconds while typing.

### journal/{id}
`{date, ref, memo, lines:[{account, debit, credit, note}], totalDebit, totalCredit, source:{kind:'activity'|'manual'|'opening', id, title}, status:'posted'|'void', voidReason, voidedBy, voidedByName, voidedAt, createdBy, createdByName, createdAt}`
Never deleted; voided with a reason. settings/accounts: `{accounts:[{code, name, type:'asset'|'liability'|'equity'|'income'|'expense', cash:bool}], fyStart, updatedAt, updatedBy}`.
The financial year runs from one AGM to the next (Art. 11.1): `acctFyStart()` = the date of the last AGM held (status held,
or a past record) unless `fyStart` is a later date; before any AGM, `fyStart`, then `termStart`, then 1 January.

## Module files

| File | Owns |
|---|---|
| 0-config.js | Firebase config, ADMIN_EMAILS, GOOGLE_* (Drive), club constants, default links |
| 1-core.js | roles, perms (+constitution refs), icons, utils |
| 2-backend.js | backends, demo seed (calls `seedActivities(put)`, `seedAccounts(put)`, `seedEvaluations(put)` if defined) |
| 3-app.js | state, boot, access (admin bootstrap, member, crew), watchers, view-as, shell, nav, routes |
| 4-views.js | dashboards (member, crew), calendar, committee, notifications page, my evaluations |
| 5-admin.js | admin overview, approvals, members (+ sheet import), preview & launch, account |
| 3b-actions.js | auth forms, member admin forms, dispatcher; soft warnings (`formWarnOk`) and week hints |
| 7-docs.js / 8-docprint.js / 9-docactions.js | documents |
| 8b-settings.js | club settings |
| 8c-sheet.js | committee sheet parsing (from the offline module) |
| 8d-evaluations.js | evaluations (admin): a tab per Advisor, the other Advisor's marks hidden until mine is published (`evBlind`); “See what they see” (`ev-see-as` → `startViewAs`); members' summary (`evalSummary`: averages and word clouds) |
| a-activities.js | activities list/page/actions, Gantt, itinerary, crew, publicity, after-event |
| b-meetings.js | meetings list/page/actions |
| c-accounts.js | club accounts |
| d-drive.js | Google Drive upload |
| e-notify.js | notifications helpers (`notifyOps(...)`) |
| f-calendar.js | academic calendars per programme (Diploma, UCSI): multi-file import with cross-check (Advisors), week chips, date hints, end-of-semester warnings (short semesters too), pop-up and banner |
| g-timetable.js | My timetable (busy blocks), "Who's free" in the meeting form |
| h-hours.js | club hours per person per week (worked out, not stored), over/under warnings |
| i-checklists.js | good-practice checklists, milestones on the Gantt chart, checklist to-dos |
| j-poster.js | poster maker (canvas, PNG / Drive), `posters/{activityId}` |
| k-records.js | past records (soft landing): past activities with the idea fields (objectives, audience, budget) and past meetings with an agenda, as Hub ones; CSV journal import; name-only evaluations |
| l-agm.js | AGM/EGM record: registration, quorum, motions, election, results PDF, invite the elected committee |
| m-export.js | backup (JSON) and spreadsheets (CSV) |
| n-venues.js | venues list, Google Maps key, map cards on events and meetings (embedded-map fallback) |
| n2-clubmap.js | the club map on Google Maps (Maps JavaScript API): styled map, custom pins (OverlayView), filters and details, click-to-place pin in the venue form; demo sketch |
| n3-campusmap.js | campus map pictures (`campusMaps`, `campusMapImages`): the club map's On campus view, campus venue cards, full size with zoom, click-to-place on the picture (`cm`, `cx`, `cy`), adding pictures (image or PDF → WebP/JPEG), Cache Storage; demo pictures |
| o-password.js | change password (Account page) |
| p-term.js | new term: carry over unfinished activities and meetings (`carry`), handover notes per position (`handovers`) |
| u-hopicks.js | handover choices from the records: ongoing work and contacts offered per position (`picks`, `cpicks`) |
| r-agm.js | AGM page: next AGM, constitution checklist (auto + `meetings/{agmId}/checks/agm-*`), results, earlier general meetings, to-dos and cards |
| t-docstatus.js | documents for unfinished activities: status per activity (Documents page), the Secretary's to-dos for documents not ready, past-record links (Secretary) |
| s-meetopen.js | meetings not closed: Meetings → Not closed, follow-up meetings (`continues`), close without minutes (`closed`) |
| q-docshare.js | finished documents: PDF / signed copy / link to Drive as versions (`documents.files`), ready email, `settings/docShare` |
| z-boot.js | `boot()` |

## Build, run, test

- `python3 build.py` → `public/index.html` (served by Vercel) + `firebase/firestore.rules`. Test builds: `OUT=dist python3 build.py`
  → both files in `dist/` (any folder name; parallel work uses `dist-<name>`).
- The build has the real Firebase config, so tests open `…/dist/index.html?demo`. Sign in from a test with
  `await page.evaluate(u => Backend.signInAs(u), 'demo-tre')`. Personas: `demo-adv1`, `demo-adv2`
  (Advisors/Admins), `demo-pres`, `demo-vp`, `demo-sec`, `demo-tre`, `demo-pub`, `demo-mm`
  (Multimedia Exco), `demo-pr`, `demo-crew` (non-Exco event crew, chloe.wong@students.example.edu).
- Navigate: `S.view = 'accounts'; render()`, `openActivity(id, tab)`, `openMeeting(id)`, `openDocEditor(id)`.
- Playwright: `import { chromium } from 'playwright-core'`; tests launch with `CHROMIUM=/path` if set (e.g. `/opt/pw-browsers/chromium` in the sandbox), else Playwright's own Chromium.
  Ignore console errors containing `ERR_TUNNEL`/`net::` (fonts can't load in the sandbox).
- `node tests/smoke.mjs` (from the repository root) signs in as every persona and opens every page (env `SKIP=view1,view2`, `ONLY=uid`, `W=390` for phone width; reports sideways overflow).

## Demo data ids (seeded in a-activities.js / b-meetings.js)

Activities: `act-idea` (idea), `act-rec` (recommended), `act-rej` (rejected), `act-appr` (approved, no
director), `act-dir` (director awaiting Advisor), `act-openmic` (planning; director demo-mm; plan shared;
crew incl. demo-crew; proposal `doc-p-openmic` draft, Part C not done), `act-concert` (held 6 days ago;
director demo-vp; proposal `doc-p-concert` approved; report `doc-r-concert` draft with Part C done =
actual figures; **not posted** to accounts; no media yet), `act-welcome` (closed; report `doc-r-welcome`
approved; `posting.journalId = 'jv-welcome'`; media folder link set).
Meetings: `mt-1`, `mt-2` (held, minutes `doc-m1`, `doc-m2` approved), `mt-3` (held, minutes `doc-m3`
submitted), `mt-4` (upcoming committee meeting, notice `doc-n4` draft), `mt-om` (Open Mic crew meeting,
writers demo-mm/demo-sec). Settings/links: termLabel `2025-2026`, termStart 200 days ago.

## Cross-module hooks (called only if defined: `typeof fn === 'function'`)

| Hook | Owner | Called from |
|---|---|---|
| `renderAccounts()` | c-accounts.js | route `accounts` |
| `renderPostingCard(a)` → card HTML | c-accounts.js | activity “After the event” tab |
| `accountsSnapshotCard()` → card HTML or '' | c-accounts.js | Advisor overview (side column) |
| `seedAccounts(ctx)` | c-accounts.js | demo seed |
| `renderMediaPanel(a)` → card HTML | d-drive.js | activity “After the event” tab |
| `renderEvalList/renderEvalPage/renderEvalItems()` | 8d-evaluations.js | routes `evaluations`, `eval`, `evalitems` (admin) |
| `renderMyEvals()` | 8d-evaluations.js | route `myevals` (member) |
| `latestEvalCard()` → card HTML or '' | 8d-evaluations.js | member dashboard side column |
| `seedEvaluations(ctx)` | 8d-evaluations.js | demo seed |

Useful globals: `S`, `Backend`, `isAdmin()`, `isCrew()`, `myRole()`, `myEmail()`, `can(perm)`,
`holdersOf(role)`, `holderUids(roles)`, `memberByUid(uid)`, `committeeSorted()`, `actById(id)`,
`isActPlanner(a)`, `isActDirector(a)`, `actReport(a)`, `actProposal(a)`, `docsFor(linkId, type)`,
`financeTotals(f)`, `noteOps(to, title, body, {view, id})` (returns batch ops; `to` = uid(s) or 'admins'),
`printShell(title, sheets[], {landscape, css, watermark})`, `openPrintPreview(html, {title, top, note})`,
`todoList(items)`, `actorStamp()`, `docStamp()`, `termStartOf(term)`, `nameKey(name)`.
Demo seed `ctx = { t, D, T, put(col, id, data), people: DEMO_PEOPLE, admins: DEMO_ADMINS, get(col, id), all(col) }`.

## Past records, AGM record, backup & export (k-records.js, l-agm.js, m-export.js)

Soft landing: the Hub runs the club from the 2026-2027 term; what happened before is entered as past records.
Page **Past records** (`records`: Advisors; the Secretary sees past meetings only).

- **Past activity** = an ordinary `activities/{id}` with the normal base shape plus `legacy: true`,
  `links {proposal, report, photos}` (https or ''), `stage` 'closed' (default) or 'held' (after-event work still
  done in the Hub), `proposer` = the recording Advisor (role 'Advisor'), `director` {uid, name, role} of a current
  member or {uid: '', name, role: ''} for someone who has left. Shows in Activities, Calendar and counts with a
  "Past record" chip; its Overview shows the record and the links. Advisor only (create, edit, delete).
- **Past meeting** = `meetings/{id}` with `legacy: true`, `status: 'held'`, `links {notice, minutes}`, empty
  writers/agenda, `initiatedBy.role` 'Advisor' | 'Secretary'; time optional. Advisors and the Secretary add, edit,
  delete. Its page shows the links instead of the notice/minutes cards; no "write the notice/minutes" to-dos.
- **Past evaluations**: Evaluations → *Earlier term* (term label, kept for the session; terms with a start date in
  `settings/links.termStarts` are listed too). Per earlier term: someone on the committee now (normal evaluation for
  that term, any position; publishable) or **name-only** (`memberUid: ''`, `nameOnly: true`, no contact details,
  never published, Advisors only). The recommendation stays in `evalPrivate` as always.
- **Opening balances**: a journal entry in Club accounts (New entry). **Earlier years' entries**: Club accounts →
  *Import past entries* (Treasurer, Advisors): CSV `Date, Ref, Memo, Account code, Debit, Credit`, one line per row,
  rows with the same Ref = one entry; every problem listed by row before anything is saved; posted in batches as
  normal entries with `source {kind: 'manual' | 'opening', id: '', title: 'Imported from a CSV file', import: 'csv-…'}`
  and their own Ref (only `JV-n` refs count for the next JV number). A Ref already in the journal is refused.

### meetings/{id}/agm/record (AGM and EGM, past ones too)
```
registered, attended, activeMembers (int | null), quorumNeed (int | null), quorumMet (bool | null), quorumText,
attendees [name] (names only), items [{agenda ≤ 200, notes ≤ 1000}] (≤ 25, the agenda as recorded),
motions [{title, for, against, abstain, result 'passed'|'failed', manual, agenda ('' = not under an item)}],
election [{position, candidates [{name, email, votes}], decided, elected, tie}], electionAgenda ('' = own section), notes,
createdAt, updatedAt, lastEditedBy, lastEditedByName
```
**By agenda item** (5 Nov 2026): `agmAgendaSrc(m)` = the Hub notice's `body.agenda`, else `m.agenda`. The draft starts
from the saved `items`, else that agenda; motions and the election are matched to items by normalised text
(`agmKey`), so renaming or reordering never mixes them up; an older record (no `items`) gets the agenda, its motions
under *Other motions* and the election under the first item that mentions an election (`agmIsElection`). In the editor
each item has notes, its own motions and, where placed, the election (`electionAt`, a select); removing an item moves its
motions to *Other*. A past meeting with no agenda can paste one (or take `MEETING_TYPES[type].agenda`); saving the
record then also updates the meeting's `agenda` in the same batch (Advisor or Secretary, `mt_legacyValid`). Card and PDF
list the items in order (2.1, 2.2 …), then other motions, an unplaced election and notes. `agmCountCheck` flags more
registered or attended than active members (never blocks).
Quorum uses `quorumInfo()` (one-half of active members for an AGM and an EGM, Art. 8.1.1, 8.2; committee meetings two-thirds, Art. 8.3). A motion
passes when for > against unless set by hand. Most votes is elected; one candidate is unopposed; a tie waits for a
`decided` name. Emails are kept only for the people elected (or tied), for **Invite the elected committee**
(Advisor): it opens the committee sheet import (`siUseText` paste route, 5-admin.js) with Position/Name/Email rows
for the term the AGM elects, to check and apply as usual (not offered for a past record). Edit: the Secretary and the
Advisors any time; the President, VP and the meeting's minute takers only while it's planned; never once cancelled.
Read: committee. "AGM results" PDF from the card. Only the President, VP and Advisors call an AGM/EGM.

### Where things are stored; backup and export (Club settings, Advisors)
Everything is in the club's Firestore database. Hub documents (notice, minutes, proposal, report) are data; their
PDFs are made from each document's Preview & PDF. Photos and videos are in the club Google Drive; past records link
to files kept elsewhere. **Download backup (JSON)**: `manifest {exportedAt, exportedBy, term, counts}` + members,
pendingMembers, admins, memberLog, activities, tasks {activityId: [...]}, meetings, agmRecords {meetingId: record},
documents, journal, evaluations, evalPrivate, settings {links, accounts, evalItems, drive, google, admin}, `other`
(other modules' data in `S.data`, e.g. calendar, venues, checklists). Notifications and personal timetables are left
out. **Download spreadsheets (CSV)**: members.csv, activities.csv, meetings.csv, journal.csv (one row per line),
evaluations-summary.csv (no recommendations); UTF-8 with BOM, CRLF, quoted, formula-like cells prefixed with `'`.
Keep a backup at the end of each term, somewhere private.

## Extension hooks (`HOOKS`, end of 1-core.js)

New modules plug in without editing the core. Each entry is a list; modules `push` to it. Helpers: `hookCall(list, ...args)`,
`hookHtml(list, ...args)` (joins HTML), `hookFlat(list, ...args)` (flattens arrays), `weekChip(date)`, `venueInput(value, id)`.

| Hook | Shape | Used for |
|---|---|---|
| `views` | `{ key: { title, render, admin?, crew?, parent? } }` | extra routes (`acadcal`, `timetable`, `hours`, `records`, `venues`, `poster`) |
| `nav` | `{ v, icon, who: 'admin'|'member'|'both', after, show? }` | sidebar entries |
| `watch` / `data` | `(w, wd) => void` / `() => ({ key: [] })` | listeners and empty data slots (crew too, if the module allows) |
| `softChecks` | `(kind, info) => [{ level: 'warn'|'stop', title, body }]` | warnings before saving an idea, details, task or meeting |
| `dateHint` / `weekChip` / `venueInput` | functions | week label under date fields; week chip; venue picker |
| `actTabs`, `actTabRender`, `actCards(a, tab)` | `[key, label, icon, afterKey?]`, renderers, cards | activity tabs (Checklist) and cards (poster, map) |
| `ganttMarks` | `(a) => marks` | milestones on the Gantt chart |
| `meetingCards`, `meetingFormExtras` | `(m, a) => html` | meeting page cards (checklist, AGM, map); "Who's free" under date and time |
| `dashCards`, `overviewCards`, `settingsCards`, `accountCards`, `securityItems` | `() => html` | dashboard, Advisor overview, Club settings, Account page |
| `banners`, `todos`, `afterRender`, `seed` | functions | top banner, to-dos, after each render, demo data |

Soft warnings: `formWarnOk(form, kind, info)` shows the warnings inside the form; pressing Save again goes ahead. A
`stop` warning (exam week) says to go ahead only if the Advisor has agreed. Nothing is ever blocked.

## Academic calendar, timetables, club hours (f-calendar.js, g-timetable.js, h-hours.js)

- **settings/calendar** `{ progs: [{ key: 'dip'|'ucsi'|…, label, weeks: [{ start: 'YYYY-MM-DD' (Monday), kind: 'teach'|'study'|'exam'|'break'|'off', n?, sem }], sems: [{ n, label }], sources: [text] }] (1–4), updatedAt, updatedBy, updatedByName }`.
  An older document with top-level `weeks` is read as one programme, Diploma. Read: committee and Advisors; write: Advisors.
- **Import** (Advisors, in the browser with SheetJS): one or more .xlsx files (*Add another file*). Every year tab and
  column set becomes a *source* (`file|tab|first|last|note`): the plain Diploma tab, a UCSI tab's first columns (Diploma
  cross-check) and second columns (only in months that have two), and the "UCSI (Wn)" notes in the college tabs. Each
  source is assigned to a programme (suggested by `calAutoAssign`, changeable); `calMerge` combines a programme's sources
  week by week and lists disagreements (cross-check), where the Advisor picks the label. The result is trimmed to 6 weeks
  around the labelled weeks. Only week labels are kept; the sheets' events are never stored.
- **PDF import** (f2-calpdf.js, pdf.js 3.11.174 from cdnjs, loaded on first use): a calendar printed as per-month
  *Week · Date · Day · events* tables under an "ACADEMIC CALENDAR yyyy" title. Blocks are found from the "Week" heads
  (with "Date" and "Day" beside them; several rows of blocks per page work). Rows come from the cells: each weekday item
  is a row, its date the number just left of it, numbers left of the dates are printed week numbers, everything right of
  the days is event text (read in memory only). Years: months run on in reading order, a month earlier than the one
  before starts the next year, and the weekdays pick where the run starts (title year or the one before), so a 2027
  calendar can open with December 2026. Weeks (Monday to Sunday) from the milestones in the event text: *Class
  Commencement* → teaching (Week 1 in that week), *Class Ends* → study until the exam, *Study Week Begins/Ends*, *Final
  Examination Begins/Ends* → exam, then break. A week with ≥ 2 exam weekdays (or exam ≥ the rest) is an exam week, else
  the majority. The count is checked against the printed week numbers (`pdf: { printed, differ }`, shown under the
  source; a differing printed number wins). One source per title year (`file|pdf|yyyy`, `years` = the years its dates
  fall in, so calBuild keeps December of the year before); a PDF source goes to UCSI by default. Errors meant for the
  Advisor carry `calMsg` (no text = a scan; no Week/Date/Day; weekdays don't match; no milestones).
- **Saving keeps what the import doesn't cover:** stored programmes with no source in this import (`calKeptProgs`) are
  saved again unchanged, in programme order; the confirm and the summary say so.
- **Programmes:** `calMemberProg(member)` = the member's `prog`, else the first programme. Members see their own
  programme; Advisors see all (`calViewProgs`), chips prefixed (*Dip Wk 6*, *UCSI Wk 4*). Warnings for activities and
  meetings check every programme someone on the committee follows (`calCommitteeProgs`), each titled with the programme.
- Weeks 10–14, study week, semester break: activities "not encouraged" (warning), meetings fine. A **short semester**
  (last teaching week ≤ 8, `CAL_SHORT_SEM`) is busy from Week 6 instead (`busyFrom`, worked out, never stored). Exam
  week: a stronger warning for both. Shown as a chip next to dates, a hint under date fields, a slim banner (hide for the
  week) and a once-a-week dashboard pop-up for the committee.
- **timetables/{uid}** `{ slots: '1:0900-1100,3:1400-1600', updatedAt }`: weekday 1–7 + start–end, ≤ 40 blocks, no course
  names. The owner writes; the committee and Advisors read (the meeting form shows only free/busy). A dashboard to-do asks
  people to update it at the start of each semester. "Who's free" counts classes, other meetings and club events; people
  without a timetable aren't counted as free.
- **Club hours**: target 3–5 h per committee member per week, worked out from meetings (time–end, else 1 h), events they
  run or help with (start–end per day, else 3 h a day) and task estimates (`tasks.hours`, spread over the task's days).
  Nothing stored. One combined warning when a save would put someone over 5 h.

## Checklists, milestones, poster maker (i-checklists.js, j-poster.js)

- **settings/checklists** `{ activity: { before, during, after }, meeting: { before, during, after }, updatedAt, updatedBy, updatedByName }`;
  item `{ id, text, pic: [roles] | ['All'], kind?: 'milestone-meeting'|'postmortem-meeting'|… }`. Default from the club's
  Good Practice document (no contact details or passwords copied). Advisors edit it in Club settings.
- **activities/{id}/checks/{itemId}** `{ done, doneBy, doneByName, doneAt, due, note, custom?, lastEditedBy, lastEditedByName, updatedAt }`.
  Items with a due date are milestones (diamonds on the Gantt chart, to-dos a week ahead; late ones red). Items the Hub
  already tracks tick themselves. **meetings/{id}/checks/{itemId}** `{ done… , stamps }`.
- **posters/{activityId}** `{ size, template, theme, color?, fields {7 texts}, qr, files?: [{id, name, url, at, byName}] (≤ 20 copies saved to Drive), stamps }`. The photo stays
  on the device; the PNG is downloaded or saved to the club's posters folder on Drive (Publicity / Multimedia Exco, planners,
  Advisors), never the event's photos folder. **settings/posterDrive** `{ folderId, folderName, folderUrl, stamps }`: that folder,
  chosen once with Google's picker by an Advisor or the Publicity / Multimedia Exco. A Drive job may carry `dest` (its folder,
  `grantParent: ''`) and `record(job)` (its own record step) in d-drive.js; posters use both.

## Venues and maps (n-venues.js), change password (o-password.js)

- **settings/venues** `{ venues: [{ id, name, kind: 'campus'|'outside', place, address, lat?, lng?, tips, capacity?, cm?, cx?, cy? }], stamps }`
  (≤ 150). **settings/maps** `{ key: '' | 'AIza…' (Maps JavaScript API + Maps Embed API, website-restricted), stamps }`. Read: committee; write: Advisors.
  **Club map** (n2-clubmap.js): with a key, the live Hub loads the Maps JavaScript API once (`loading=async`, callback
  `__vmapReady`, `importLibrary('maps'|'core')`) and draws a styled map (JSON styles, so no map ID) with the Hub's own pins
  (an `OverlayView` subclass, not the deprecated Marker). Map objects live in `VMAP.inst` and are re-attached to their
  host (`[data-vmap-host="club"|"card"|"pick"]`) after each render, so re-renders never reload them. The venue form's
  picker turns a map click into `#vn-pin` coordinates (6 decimals). `gm_authFailure` (key refused for the API) sets
  `VMAP.state = 'failed'`: cards fall back to the Maps Embed iframe, the Venues page and settings card say what to fix.
  Demo mode never contacts Google: `vmapSketch` draws the same pins on a projected sketch (clicks there also set the pin).
  Event and meeting pages at a saved venue show the map plus Open in Google Maps / Directions links. Online meetings show
  a Join button only for `https://` links. Tests: `map-test.mjs` routes the Maps script to a local stand-in.
- **Campus maps** (n3-campusmap.js): `campusMaps/{id}` (metadata, watched by staff) and `campusMapImages/{id}` (the picture,
  `Backend.getDoc` only when a page shows it). Pictures become blob URLs in `CMAP.img` (keyed by id and `ver`) and are kept
  in Cache Storage (`mpac-campus-maps`, https only), pruned when the list changes, cleared on sign-out. A campus venue
  placed on a map has `cm` (map id), `cx`, `cy` (0–1, 4 decimals). With any campus map, `vmapClubCard` hands over to
  `cmapClubCard`: **On campus** (tabs per map, the picture with pins, zoom 1–4× with scroll kept across re-renders via
  `CMAP.zoom/scroll/center` and `HOOKS.afterRender`, full size in a pop-up) and **Outside** (the Google map or sketch with
  outside places only). `vmapCardBox` shows `cmapCardBox(v)` first, so campus venue cards never load Google. The venue form
  shows the picture to click (`#vn-cm/#vn-cx/#vn-cy`) for campus rooms and the Google picker only for outside places (drawn
  when the kind changes); `ven-save` accepts a campus place instead of a pin or address. Adding a picture: an image, or a
  PDF's first page (pdf.js, as the calendar import), drawn on a canvas at ≤ 2000 px on white and saved as WebP (JPEG where
  the browser can't), quality 0.86 → 0.66, then 80 % smaller until the base64 is ≤ 900,000 characters. Removing a map
  takes its pins off the venues in the same batch. Demo: two made-up SVG pictures. Test: `cmap-test.mjs`.
- **Change password** (Account): `Backend.changePassword(current, next)` re-authenticates, then updates; blocked in
  "View as". Forgot password stays on the sign-in screen.

## New term: carry over and handover (p-term.js)

- **Term:** `termNow()` = `settings/links.termLabel` and its start (`termStartOf`, the AGM date); `termPrevLabel()` from
  `termStarts` (else "2026-2027" → "2025-2026"). `termKey(label)` makes it safe for ids (`[A-Za-z0-9-]`).
- **Carry over:** unfinished = activities not closed/rejected/withdrawn, meetings planned or without approved minutes,
  not past records, created before the term start. Each gets `carry: { decision: 'continue'|'archive', from, to, at, by,
  byName, note? }` (Advisors only; `to` = this term's key, so the next term asks again). Continue may set a new
  `director` (+ `directorSetBy` Advisor) and replace notice/minutes writers who left with the Secretary (else President/VP).
  `carry: null` = undo. Wrappers add chips to rows and page headers, drop to-dos for archived items (`actTodosFor`,
  `docTodos`), and move archived activities from In progress / Ideas to Closed (`ACT_TABS`). Views: `carry` (Advisors),
  overview card, member dashboard card "Continued from …", a minutes to-do for continued meetings older than 60 days.
- **handovers/{termKey}__{Role-With-Dashes}** `{ term, role, fromUid, fromName, status: 'draft'|'submitted'|'acknowledged',
  ongoing, contacts, where, tips, picks?, cpicks?, submittedAt?, ackBy?, ackByName?, ackAt?, ackNote?, createdAt, stamps }`.
  `picks` (≤ 60) = every ongoing-work item the Hub offered, `{ k, g, t, s, next: 'continue'|'finish'|'ref'|'skip', note ≤ 300,
  ref? { v: activity|meeting|doc|agm|view, id, tab? } }`; `cpicks` (≤ 20) = contacts `{ k, t, s, on, note }` (u-hopicks.js).
  Candidates (`hopCandidates(role, people)`): open activities (President/VP all, else proposer/director), meetings not
  closed or upcoming (President/VP/Secretary all, else caller/writers), Secretary documents (`dstCell`, finished without a
  copy), Publicity poster text, Multimedia photos, Treasurer event postings and open balances (`acctPosition`), one item per
  event for its open checklist items with the role as PIC (held events: after-phase only, Hub-tracked items left out), AGM
  items with the role as PIC (`agmpItems`), Gantt tasks owned by the outgoing holder (by email). Suggested next step:
  finish if due before the AGM (else three weeks), continue otherwise. New items after a save show "New since you saved".
  The reader sees non-skipped picks grouped by next step with `hopNow` (live state per key kind). Written by the
  holder of the position during the term (or an Advisor on someone's behalf: `fromUid` = Advisor, `fromName` typed);
  the author keeps editing until it's acknowledged; the next holder (`role == me().role`, earlier term) acknowledges.
  Reads: Advisors all; members query `role == myRole` and `fromUid == me`. Passwords refused (`HO_PASSWORD_RE`). To-dos:
  write before an AGM planned within 45 days; read when one is waiting. View `handover` (members and Advisors).

## Finished documents (q-docshare.js)

- Shown on a notice once issued, and on minutes / proposals / reports once approved (`dsFinal`). Managed by Advisors,
  the Secretary and the meeting's writers (`doc_sec`); everyone on the committee can download and email.
- **documents/{id}.files** (≤ 30, append-only for members): `{ v, kind: 'hub'|'signed'|'link', id, name, url, at, by,
  byName, note? }`. **settings/docShare** `{ folderId, folderName, folderUrl, subs: { termKey: {id,name},
  'termKey__type': {id,name} }, saEmail, saName, stamps }` (Advisors and Secretary write; committee reads).
- PDF: the print HTML (`docPrintHTML(docViewForPrint(d))`) in an off-screen iframe, each `.sheet` drawn with html2canvas
  (scale 2) and placed on A4 pages by jsPDF; sheets taller than a page are cut below a row/paragraph (`dsCuts`).
  Libraries from cdnjs, loaded on first use. File names use plain hyphens (an en dash breaks blob download names).
- Uploads go through the Drive queue (d-drive.js) with `dest` and `record`; folders are made under the documents folder
  (term, then Notices/Minutes/Proposals/Reports) and remembered in `subs`; access to a folder made by someone else is
  granted with Google's picker (`driveGrant`), as for event folders.
- Email: `mailto:` and Gmail compose links built from editable To / Cc / Subject / Message (committee + Advisors for
  notices and minutes; Student Affairs + Advisors + President/VP for proposals and reports). Demo mode uses the demo
  Advisors' addresses. Tests: `term-test.mjs`, `docs-test.mjs` (PDF libraries from local copies via `LIBS`).

## AGM page (r-agm.js)

- Current AGM = the nearest AGM still planned (not a past record), else one held in the last 60 days. Its checklist is
  `AGMP_ITEMS` (phase before / day / after, PIC, constitution ref, due = days from the AGM date, optional `auto`, `note`,
  `warn`, `act`). Hand ticks are `meetings/{agmId}/checks/agm-…` (same shape and rules as meeting checklist ticks; for
  AGM/EGM meetings any committee member may write them, the app offers each to its PIC, the President, VP, Secretary and
  Advisors). Handover items are personal for members (their own notes) and counts for Advisors (members can't read other
  positions' notes). Once the AGM is held, unticked preparation shows "Not ticked" instead of overdue.
- To-dos: my items not done, due within 10 days or overdue, except those with their own to-dos (notice, handover,
  Student Affairs, carry-over, quorum/election). The Student Affairs reminder in `docTodos` goes once `agm-sa` is ticked.
- `openMeetingForm(null, preset)` accepts `meetingType`, `title`, `date`, `time`, `endTime`, `venue`, `agenda`,
  `noticeWriters`, `minuteWriters`, `continues`, `convert` (past record → planned, Advisors: `setDoc` on the same id).
- Timing (Art. 7.1.1, last quarter since October 2026): `agmpDueBy` = 31 December this year, or next year's once this
  year's AGM is held (from July on counts); `agmp-plan` suggests 20 November, or two weeks from today inside the quarter;
  the `agm-date` item and the meeting soft check warn outside October–December; the Advisor overview reminds from 130
  days before the due date.
- Demo: `mt-agm27`, an AGM planned for 4 December with nominations ticked.

## Meetings not closed (s-meetopen.js)

- Not closed = not a past record, not cancelled, no `closed`, not kept in last term's records, and either planned with
  its date passed, or held without approved minutes. Meetings → Not closed lists them with the next step; organisers get
  a to-do for a passed, unheld meeting and a Meetings badge.
- `meetings.continues` (string, set only when the follow-up is created) links a follow-up to the meeting it continues;
  the agenda is prefilled with items the first meeting's minutes don't cover. `meetings.closed` = `{ at, by, byName,
  note }` or null: held meetings only, by the meeting's editors (President, VP, whoever called it) and Advisors.
- `mtStarted(m)`: a meeting can be marked held only from its start time on its day. Upcoming = planned and not past.
  Past records (k-records.js) are refused when dated later today or in the future; a legacy meeting whose time hasn't
  come shows "This hasn't happened yet" and, for Advisors, Make it a planned meeting.

## Documents for unfinished activities (t-docstatus.js)

- Ready = approved (or issued) and `dsFiles(d).length > 0` (Drive copy or link); for a past record, `links[type]` https.
  Unfinished activities: stage approved / director / planning / held (not kept in last term's records), and past records
  still `held`. `dstCell(a, type)` → ready / save (approved, no file) / missing / progress / waiting / later.
- To-dos (Secretary; inside `docTodos`, so they show in the Documents to-do card too): proposals for approved, director
  and held activities without one (planning already has one), approved/issued documents of unfinished activities and of
  this term's meetings with no file or link, and missing links of open past records. `docNeedsMe` counts the unsaved ones.
  Create-document to-dos for past records are dropped (their documents are links).
- Past-record links: `act_legacyLinks` lets the Secretary change only `links` on a legacy activity.
