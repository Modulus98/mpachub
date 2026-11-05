# Firestore rules review: MPAC Hub core

Covers `src/rules/10-people.rules`, `20-activities.rules`, `30-meetings.rules`, `35-documents.rules`,
`60-settings.rules`, `70-notifications.rules` (helpers from `00-head.rules`; `40-accounts` and
`50-evaluations` belong to other modules). Assembled by `python3 build.py` into `dist/firestore.rules`.

## How it was checked

The Firestore emulator can't be downloaded here (proxy 403), so there are three layers of checking, none of them the real engine:

1. **Reading:** each write path in the code below is mapped to the `allow` branch that permits it.
2. **Static check** of the assembled file: balanced brackets; every function has the form `let…; return …;`;
   no undefined or wrong-arity calls; no unknown identifiers inside functions; no duplicate helpers
   across all nine rule files; every helper declared before use.
3. **Simulation:** a small interpreter for the rules subset used here. It covers `let`, ternaries, map/list/set
   methods, `diff().affectedKeys()`, `get/exists/getAfter/existsAfter`, and the rule that `error || true`
   is true. It replays **284 scenarios** against the assembled rules: every app write below, built as the
   app builds it, plus attacks. All 284 behave as expected. The accounts module's real `acct-post` batch
   (journal + activity + note) also passes through the combined ruleset.
   Not simulated: query provability and the access-call limits (reasoned about below).

## Write paths → rule branch

### People (`10-people.rules`)
| App write | Rule branch |
|---|---|
| 3-app.js `resolveAccess`: admin bootstrap `admins/{uid}` = {name, email} | `admins` **create**: verified, `adminId == uid()`, `myEmail() in adminEmails()`, `email == myEmail()`, keys {name, email} |
| 3-app.js `resolveAccess`: claim batch `members/{uid}` set + `pendingMembers/{email}` update {claimedBy, claimedAt} | `members` **create**: verified, own uid, invite exists and is unclaimed *before*, `getAfter(invite).claimedBy == uid()`, name/role/studentId copied from the invite, email = inviteEmail = `myEmail()`. `pendingMembers` **update** (claim branch): own verified email, was unclaimed, only claimedBy/claimedAt change, `claimedBy == uid()`, `existsAfter(members/uid)` |
| 3b-actions.js `invite`: `pendingMembers` set (source 'manual') + `memberLog` | `pendingMembers` **create** (admin, `pm_valid`, unclaimed, `invitedBy == uid()`); `memberLog` **create** |
| 3b-actions.js `role`: pendingMembers/members `{role}` + memberLog + note | `pendingMembers` **update** (admin branch: valid shape, claim untouched); `members` **update** (admin, only `role`, in `allRoles()`); `memberLog` **create** (reason required); `notifications` **create** |
| 3b-actions.js `remove`: deletes + memberLog | `pendingMembers` / `members` **delete** (admin); `memberLog` **create** |
| 3b-actions.js `admin-name`: admins `{name}` | `admins` **update**: own doc, only `name`, 1–60 chars |
| 5-admin.js `applySheetImport`: pendingMembers set ('sheet') / update / delete, members update / delete, memberLog, notes, settings/links set | same branches as above, plus `settings/links` **create/update** |

### Activities (`20-activities.rules`); members' updates go through `act_memberUpdate`, each step limited to its own keys
| App write (a-activities.js unless noted) | Rule branch |
|---|---|
| `FORMS.idea` new: batch set + notes | **create** `act_newIdea` (stage idea, every decision/plan field empty) and proposer = {uid, me().name, me().role}; Advisor: proposer.role 'Advisor' |
| `FORMS.idea` edit while idea | `act_editIdea` (proposer; only idea fields + stamp) |
| `FORMS.idea` resubmit while rejected | `act_editIdea` (stage → idea, review = decision = null) |
| `act-withdraw` | `act_withdraw` (proposer; idea/recommended/rejected → withdrawn) |
| `act-delete` (tasks batch, then the doc) | **delete**: admin, or proposer while idea/withdrawn; tasks **delete** (planner/admin) |
| `act-decision` review (President/VP) | `act_review`: stage idea, not own idea, review {by = uid, byName, byRole = me().role, note ≤ 800}; recommend → recommended, reject (note required) → rejected |
| `act-decision` decide / director (Advisor) | admin branch (`act_valid`) |
| `act-director` (President/VP) | `act_assign`: approved → director; director {uid, name, role} must match `members/{uid}`; directorSetBy = me; directorApproval null |
| `act-details` | `act_details` (planner, planning/held; date required, times HH:MM, venue ≤ 120) |
| `crew` form, `crew-del` | `act_crew` (planner, planning/held; ≤ 80; crewEmails = crew emails: O(1) one-entry delta check, or the exact per-index check) |
| `it-save`, `act-share` | `act_plan` (planner, planning/held; brief ≤ 60, detailed ≤ 150; share stamps are mine, or unchanged, or cleared) |
| `act-held` | `act_held` (planner; planning → held, heldBy = uid) |
| `act-close` | admin branch |
| `feedback` (`feedback.<uid>`) | `act_feedback` (planner, held; only my key changes; name = me().name; role 'Event director' if I direct it, else me().role; rating 0–5) |
| `pub-save`, `pub-done` | `act_publicity` (Publicity/Multimedia Exco or planner, planning/held; field sizes as the form; by/done stamps mine, unchanged or cleared) |
| c-accounts.js `acct-post` (batch with the journal entry) | `act_posting` (Treasurer, held/closed; posting {journalId, at, by = uid, byName = me().name}; `existsAfter(journal/id)` and its `source.id` = this activity) |
| d-drive.js folder / upload / `drive-link` | `act_media` (Multimedia Exco or planner, planning/held; {folderId, folderUrl https, folderName, files ≤ 500}) |
| tasks: `task` form add / `task-starter` batch | tasks **create** (planner of the parent in planning/held, or admin; done fields empty; group in the 4 Gantt groups) |
| tasks: `task` form edit | tasks **update** planner branch (createdAt fixed; done fields valid) |
| tasks: `task-done` | planner branch, or owner branch (verified `ownerEmail == myEmail()`, parent planning/held, only the 4 done fields, doneBy = uid, doneByName = me().name for members) |
| tasks: `task-del` | tasks **delete** (planner/admin) |

### Meetings (`30-meetings.rules`)
| App write (b-meetings.js) | Rule branch |
|---|---|
| `meeting` form new (batch + notes) | **create**: `mt_valid`, status planned, initiatedBy.uid = uid; Advisor ('Advisor'), President/VP (role = me().role), or a non-planner with 'Event Director' who directs `activityId` (planning/held) |
| `meeting` form edit | `mt_memberUpdate` edit (President/VP/initiator, planned; edit keys only; a director-initiator may only move it to another activity they direct) |
| `meeting-writers` | writers branch (editor; planned/held) |
| `meeting-held` | editor held/cancel branch, or minute-taker branch (`uid() in minuteWriters`, status only) |
| `meeting-cancel` (batch + notes) | editor held/cancel branch |
| `meeting-delete` | **delete**: admin, or editor while planned |

### Documents (`35-documents.rules`); "Secretary rights" = Secretary, or the linked meeting's noticeWriters/minuteWriters (`get(meetings/linkId)`)
| App write (7-docs.js / 9-docactions.js) | Rule branch |
|---|---|
| `createDocument` | **create**: draft, empty finance, createdBy = uid; Advisor, Secretary, or the meeting's writer for its notice/minutes |
| `writeDoc` save / minutes autosave (body, title, linkId) | `doc_edit` (draft/returned; only the Secretary re-links; only the Secretary edits a report's media with the body) |
| `writeDoc` media (Multimedia), d-drive.js `driveLinkReport` | `doc_media` (report, draft/returned) |
| `writeDoc` finance, `doc-fin-done` (Treasurer) | `doc_finance` (proposal/report; ≤ 60 lines each; "done" carries my name or is unchanged) |
| `doc-submit` | `doc_submit` (not a notice; Part C done unless minutes; sign-offs cleared; preparedBy = me; preparedByRole = me().role, or 'Event Director' when I write for a meeting of an activity I direct) |
| `doc-withdraw` | `doc_withdraw` (submitted → draft) |
| `doc-issue` / `doc-revise` | `doc_issue` (notice draft → issued) / `doc_revise` (issued → draft, issuedAt null) |
| `doc-check` (President/VP: check minutes, **approve proposals**, verify reports) + note | `doc_check` (submitted → checked; checkedBy/Name/Role mine) |
| `doc-decision` return by President/VP | `doc_return` (submitted → returned; note 1–1000) |
| `doc-decision` approve/return by Advisor | admin branch (`doc_valid`, type and createdBy fixed) |
| `doc-delete` | **delete**: admin, or Secretary rights while draft/returned |

### Settings (`60-settings.rules`) and notifications (`70-notifications.rules`)
| App write | Rule branch |
|---|---|
| 8b-settings.js `saveSettings`, 5-admin.js `publish`, 3-app.js `startViewAs` (previewed), sheet import | `settings/links` **create/update**: admin; keys limited to the agreed list; links '' or https; `updatedBy == uid()` |
| d-drive.js `drive-root` | `settings/drive` **create/update**: admin, Multimedia or Publicity Exco; updatedByName = me().name |
| e-notify.js `noteOps` (every caller) | `notifications` **create**: staff; exact shape; title ≤ 140, body ≤ 600; read false, readBy []; from.uid = uid (members: from.name = me().name) |
| e-notify.js `markNoteRead`, `notes-read-all` | **update**: recipient sets `read: true`; an Advisor appends only their own uid to a shared note's readBy |

## Reads and queries (rules aren't filters)
- Crew: `activities where crewEmails array-contains email` → read rule `staff() || (verified && myEmail() in resource.data.crewEmails)`.
  This is written out in full, not as `isCrewOf(resource.data)`, so the query can be proved from the constraint. `myEmail()` lower-cases, and the app lower-cases too.
- Inbox: `to == uid` → `resource.data.to == uid()`; Advisors' `to == 'admins'` → `resource.data.to == 'admins' && isAdmin()`.
- Tasks: the crew listener on `activities/{id}/tasks` doesn't depend on the task itself: `isCrewOf(activity(id)) && plan.status == 'shared'`.
  When the plan isn't shared, the listener fails and the app shows nothing (handled).
- Whole-collection listeners (members, meetings, documents, pending, memberLog, admins) use `staff()` or `isAdmin()`.
- `settings/links`: staff, or any **verified** sign-in (crew need `published`). `settings/drive`, meetings, documents: staff only.

## Adversarial pass
| Who | Tried (simulated) | Result |
|---|---|---|
| Unverified sign-in | bootstrap admin with an Advisor email; claim invite; read own invite; read crew activity; read settings/links | all denied |
| Verified stranger | claim someone else's invite; create admins with a non-Advisor email; read activities/tasks/meetings/documents | all denied |
| Invitee | claim with a higher role; claim without marking the invite; change the invite role while claiming; re-claim a claimed invite | all denied |
| Event crew | create ideas; edit activities; send notes; read members, meetings, docs, drive settings, other activities; read tasks before sharing; tick others' tasks, rename own task, tick as someone else, tick on a closed activity | all denied |
| Any member | forge lastEditedByName / stamp uid; forge proposer or role; create a pre-approved idea or one with crew; edit others' ideas or after review; jump rejected → recommended; review; approve; change own role; write settings; forge note sender or name; pre-read a note; mark others' notes | all denied |
| Treasurer / Publicity / Multimedia | edit body/finance outside their section; mark Part C done in someone else's name; publicity outside planning/held; media on a proposal or a closed activity; `javascript:` folder link; post outside held/closed; post another activity's entry or a missing one; mix a legitimate step with extra fields | all denied |
| President / VP | review own idea; forge byRole; review an idea twice; approve as Advisor; assign a non-member director or forge the director's role; assign and jump to planning; close; approve a doc straight to 'approved'; forge checkedByRole | all denied |
| Event director (and would-be director) | edit details or tasks before approval; feedback in someone else's name or wipe others' feedback; call a committee meeting or one for another activity; move their meeting off their activity; claim 'Event Director' as a non-director writer | all denied |
| Planner | hide an extra reader in crewEmails (append, swap, crewEmails-only change, whole-list replace) | all denied |
| Ex-member (members doc deleted) | edit own idea | denied |

Holes found and fixed during the pass:
- **crewEmails could diverge from crew** (hidden read access): fixed with an exact check, then an O(1) delta check for the expression limit.
- **The posting could point anywhere**: now `existsAfter` on the journal entry, and its `source.id` must be this activity.
- **Removed or crew users reaching member-only steps**: every member step starts with `isMember()` and a full stamp check.
- **Closed activities stayed editable through tasks**: task writes now need the parent in planning/held.

## Denied on purpose / app code to change
1. **8d-evaluations.js `FORMS['ev-term']`** writes `settings/links` as `{...S.data.settings, termLabel}`. That carries the snapshot's
   `id` key and the previous `updatedBy`, so the write is **denied**. It should use `saveSettings({ termLabel: term })`, which
   stamps the write and drops `id` (evaluations module).
2. **a-activities.js `renderCrewHome`** shows the task tick on **closed** activities. The rules freeze closed activities, so the tick
   would show a permission error. Hide it when `a.stage === 'closed'`, as `actPlanTab` already does.
3. **`committeeSheetUrl` in `settings/links`** is readable by any verified sign-in (crew need that doc). The sheet is "anyone
   with the link" and lists committee names and emails. Move the URL to an Advisor-only doc, or stop storing it.
4. A meeting's **notice writers can't mark it held** (only minute takers, editors and the Advisor), matching the app's button.

## Remaining risks
- **Not run on the real engine.** Query proving (the crew `array-contains`) and the access-call limits are reasoned about,
  not tested. Distinct `get`s per request stay ≤ 5 (own admin/member doc, parent activity, meeting, director's member doc,
  journal). Run the emulator suite once it can be downloaded.
- **Expression budget** (1,000 per request; the simulator counts every node, so these are upper bounds). Busiest app writes:
  publicity save ~590, minutes submit by a director-writer ~670, feedback ~450, crew change ~350.
  The exact crew check (only used if several entries change at once, which the app never does) is ~875 at the 48-person cap.
- ~~Notification spam~~ and ~~crew see the whole activity doc~~: fixed 2026-10-22 (see the last section).
- **Inductive crew check:** the O(1) path assumes the stored pair was consistent. Only an Advisor write could break that;
  the exact check still guards any multi-entry change.
- **Legacy-format docs** (e.g. Phase 1 meetings with `location`/`durationMins`) fail `mt_valid`. They can be deleted, not edited.
- `pendingMembers` claims need the invite role to be one of `allRoles()`. A leftover legacy role must be changed first.

## Adversarial review, 2026-10-22 — fixes applied
An independent review traced every app read/write against the rules (no critical or high holes found). Fixed:
- **Crew read the whole activity doc** → crew now read `crewViews/{id}` only (25-crewviews.rules); `activities` is staff-only.
  The crew view's `crewEmails`, title, stage and shared flag must match the activity after the batch (`getAfter`).
- **Crew task listener denied while the plan is a draft and never retried** → crew subscribe only once the plan is shared,
  and a denied listener is dropped so the next update re-subscribes (3-app.js `syncTaskWatchers`).
- **Director couldn't call a meeting for a held event** → meeting form and `canCallMeeting` allow planning + held (matches `mt_directs`).
- **Saving details/crew with no change was denied** → dropped the `hasAny` guards (`hasOnly` still limits the change).
- **Advisors' shared notes from a stale copy** → `readBy` written with `arrayUnion` (Backend.arrayUnion in both backends).
- **Notification spam** → members may notify only 'admins', a member or an Advisor; `view` limited to the app's views.
- **History deletion** → members may delete only never-submitted drafts (`preparedAt` unset); a proposer may delete only an
  idea nobody has reviewed or decided. (Meetings with documents can still be deleted by their editors, but their documents stay.)
- **Self-check** → the President/VP can't check or return a document they prepared (app + rules). The other one, or the Advisor, does.
- **Journal names** → `createdByName` / `voidedByName` must be the Treasurer's own name.
- **Posting** → the journal entry must be new in the same batch (`!exists` before, `existsAfter`, status `posted`).
- **Drive link** → `media.folderUrl` must be a drive.google.com link (the app already required it).
- **Admin bootstrap look-alikes** → the token email must be plain ASCII before `.lower()` is compared with ADMIN_EMAILS.
- **Expression budget** → event committee capped at 48 (app + rules); the exact crew check is ~875 nodes at 48.
Not changed (low): crew can tick a task under any display name; Multimedia/planners can clear `media.files`; a notice writer can
revert an issued notice to draft (an app feature). To revoke an Advisor, remove the email from both `ADMIN_EMAILS` (0-config.js)
and `adminEmails()` (00-head.rules), then delete their `admins/{uid}` doc — deleting the doc alone is undone at their next sign-in.
Simulator: 319/319 scenarios as expected (scratch test_rules.py). Still to run on the real emulator: query proving and access-call limits.

## 2026-10-27 — Firebase project `mpachub`, Drive keys in Club settings
- The config now points at the Firebase project **mpachub**; publish `firestore.rules` there.
- New `settings/google` (60-settings.rules): read `staff()`, create/update `isAdmin()` with `hasOnly` keys, stamp checks and
  full-string patterns for the client ID (`[0-9]+-[a-z0-9]+.apps.googleusercontent.com`), API key (`AIza` + 35) and project
  number (5–20 digits), or empty strings; delete denied. Crew can't read it. Checked by hand and with the app's demo tests
  (gkeys-test.mjs); the earlier rules simulator lived in a scratch folder that is gone, so it was not re-run.

## 2026-10-28 — Calendar, timetables, club hours, checklists, posters, past records, AGM, venues
New rule files: `62-calendar` (`settings/calendar`), `63-timetables` (`timetables/{uid}`), `66-checklists`
(`settings/checklists`, `activities/{id}/checks`, `meetings/{id}/checks`), `67-posters` (`posters/{activityId}`),
`68-venues` (`settings/venues`, `settings/maps`). Changed: `20-activities` (past-record branch, optional task `hours`),
`30-meetings` (past meetings, AGM/EGM record), `50-evaluations` (name-only records). Each module's write map and attack
list is in `notes/cal-rules.md`, `notes/chk-rules.md`, `notes/rec-rules.md` and `notes/ven-rules.md`. Club hours store
nothing (worked out on each device from meetings, events and tasks). Change password uses Firebase Auth only.

A second adversarial review (rules and app together) found no critical holes. Fixed:
- **AGM results changed after the meeting** → after it's held only the Secretary and the Advisors edit the record;
  President/VP/minute takers only while it's planned. Only Advisors (or the Secretary, for a past record) delete it.
- **A director calling an AGM/EGM** for their event → only the President, VP and Advisors create one or change a
  meeting's type to AGM/EGM (rules + the type list in the form).
- **Ticking over someone else's tick / unticking their work** → a tick can only be set while the item is unticked, and
  cleared only by whoever ticked it or a boss (planners for activities, Advisors for meetings).
- **Planner deleting template checklist items** → planners delete only the activity's own (custom) items.
- **Secretary's past meeting granting rights** → a past meeting the Secretary records has no writers and no activity link.
- **Timetable rule over the expression limit** (list of maps checked one by one) → one string, one pattern.
- **Leftovers after deletes** → deleting an activity removes its checks and poster; deleting a meeting removes its
  checks (and the AGM record when an Advisor deletes it).
Accepted (low): timetables are readable by the whole committee (busy blocks only, no course names; rules can't tell
"directs some activity"); a non-PIC member can tick a checklist item (the app refuses; the tick carries their name);
imported journal lines aren't checked against each other beyond the existing entry rule; AGM text fields are
size-capped but not checked item by item (no loops in rules); venue entries are checked by the app, not item by item.
Not run: Google's Firestore emulator (query proving, access-call limits). Checked by reading every write path, a
static pass over the assembled file (brackets, helpers, argument counts) and the demo test suites.

## 2026-10-29 — Posters folder on Drive
Posters now go to the club's own posters folder, not the event's photos folder, and the Publicity Exco can save them there.
New `settings/posterDrive` (in `67-posters.rules`): read `staff()`; create/update by Advisors or the Publicity / Multimedia
Exco with `hasOnly` keys, string sizes, an https link, `updatedBy == uid()` and the member's own name; delete denied (same
shape and writers as `settings/drive`). `posters/{aid}` may now hold `files` (list ≤ 20; entries checked by the app and
escaped when shown; links shown only for drive.google.com / docs.google.com). The Drive save writes nothing to
`activities/{id}.media`, so `act_media` is unchanged. Static check of the assembled file (brackets, no duplicate helpers)
and the demo tests (chk-test 240 checks); not run on the emulator.

## 2026-10-29 — Constitution update (Event Coordinator Exco, quorum)
- `allRoles()` (00-head): Event Coordinator Exco replaces Public Relation Exco (Art. 5.1.7). Someone still holding the old
  name can't be re-saved until an Advisor changes the position (members update: Advisors, `role in allRoles()`); an unclaimed
  invite with the old name can't be claimed until it is changed. Checklist PIC lists keep `allRoles()` + 'All'.
- New `act_itinerary` (20-activities, in `act_memberUpdate` after `act_plan`): the Event Coordinator Exco may change only
  `plan` (+ stamps) on an activity in planning/held; `act_planOk` shape checks, and status / sharedBy / sharedByName /
  sharedAt must stay as they were (no sharing or unsharing).
- `crewViews/{id}` (25-crewviews): a second `allow update` for the Event Coordinator: only `plan` and stamps change, the
  plan's status stays the same, and `cv_ok` still ties crewEmails, title, stage and the shared flag to the activity
  after the batch. The crew copy's brief/detailed aren't compared item by item with the activity's (no loops; low risk:
  the same person may edit the activity's itinerary anyway).
- No other rule changes: quorum, article numbers and the AGM timing warning are app-side. Static check of the assembled
  file (brackets, no duplicate or undefined helpers) and the demo tests (const-test 50, chk 240, rec 154, flow, smoke).
  Not run on the emulator.

## 2026-10-29 (version · 4) — Calendars per programme, member programme, club map, financial year
- `settings/calendar` (62-calendar): now `progs` (1–4 programmes: `key` matching `[a-z0-9-]{1,20}`, `label` ≤ 40, `weeks`
  ≤ 160, `sems` ≤ 40, `sources` ≤ 12, `hasOnly` per programme, each list entry checked by `cal_prog`, unrolled for 4, no
  loops). The older shape (top-level `weeks`, `sems`, `sourceTabs`) is still accepted so an existing document can be read and
  replaced; one of the two must be there. Week entries are still checked by the app (`calWeekOk`) on save and on read,
  not one by one in the rules (expression limit). Writers unchanged: Advisors only; readers: `staff()`.
- `members/{uid}.prog` and `pendingMembers/{email}.prog` (10-people): `mb_progOk` = absent, or a string matching
  `[a-z0-9-]{0,20}` ('' = not set). Invites may carry it (`pm_keys`); the sign-up claim must copy exactly the invite's value
  (`get('prog', '')` equality), so a student can't choose their own programme. Advisors' member update may now change
  `role` and/or `prog` (`affectedKeys().hasOnly(['role', 'prog'])`, `role in allRoles()` still checked), so someone still
  on an old position name needs the position changed first (the app says so before writing).
- Club map: no new data. The Maps key stays in `settings/maps` (unchanged rules); pins are the venues' existing `lat`/`lng`.
- Financial year from the AGM: worked out in the app from meetings the Treasurer can already read; `settings/accounts.fyStart`
  unchanged.
- Static check of the assembled file (brackets balanced after removing strings and comments; 144 functions, no duplicates or
  undefined helpers) and the demo tests (smoke at 1360 and 390, flow, cal incl. the private real-file part, prog 53, map 90,
  ven, chk 240, rec 155, const 48, accounts, evals, drive, gkeys). The Firestore emulator can't be downloaded in the build
  sandbox, so the rules are still not run on it: try the go-live checklist with test accounts after publishing.

## 2026-10-29 (version · 5) — Carry over, handover notes, finished documents on Drive
- `carry` on activities and meetings (00-head `carryOk`, `carryMine`): shape checked (decision continue/archive, from/to
  ≤ 40, at int, by/byName strings, note ≤ 300; or null). A changed decision must carry the writer's own uid. Only the
  Advisors' update path can change it: every member step lists the keys it may change, and `carry` is in none of them.
  New ideas, past records and new meetings can't be created with it. Meetings check `carryOk` in `mt_valid` (so later
  member edits keep a valid one) and `carryMine` on every update; past-record meetings can't have it.
- `handovers/{term}__{Role}` (64-handovers.rules): id must equal `term + '__' + role` (spaces → dashes); `role in
  allRoles()`, text fields ≤ 4000/3000, `hasOnly` keys. Read: Advisors, the author (`fromUid`), and members whose
  position is the note's `role` (queries filter on `role` or `fromUid`, so they're provable). Create: the holder of that
  position as themselves, or an Advisor (as author; `fromName` typed). Update: author or Advisor while not acknowledged
  (text and status draft/submitted only; Advisor may also correct `fromName`); the current holder of the position moves
  submitted → acknowledged with their own uid/name and a note ≤ 1000. Delete: Advisors, or the author while a draft.
  Passwords are refused by the app only (a rule can't recognise them reliably).
- `documents/{id}.files` (35-documents): ≤ 30 in `doc_valid`. New member step `doc_addFile`: issued notice or approved
  document, only `files` + stamps change, Secretary rights (`doc_sec`), exactly one entry appended, earlier entries
  unchanged (`d.files[0:n] == old.files`), new entry `hasOnly` keys, kind hub/signed/link, https url ≤ 1000, by/byName =
  the writer. Advisors keep their unrestricted update.
- `settings/docShare` (35-documents): read `staff()`; write Advisors or the Secretary (own name in the stamp), `hasOnly`
  keys, folder link on drive.google.com, `subs` map ≤ 120 (entries checked by the app), Student Affairs email pattern;
  delete denied.
- Static check of the assembled file (brackets balanced, 153 functions, no duplicates or undefined helpers; `[i:j]` list
  ranges and `string.replace` are rules built-ins) and the demo tests (term 92, docs 69 with the PDF libraries, plus the
  whole suite). Still not run on Google's emulator: try the go-live checklist with test accounts after publishing.

## 2026-10-30 — AGM checklist, meetings not closed, follow-ups
- `meetings/{mid}/checks/{key}` (66-checklists): `chk_meetTicker` also lets any committee member tick on an AGM or EGM
  meeting (preparation items such as the Treasurer's audited accounts). Same shape check, stamp is the signed-in person,
  only the ticker or an Advisor can untick (`chk_doneOk`). The app offers each item to its person in charge, the President,
  VP, Secretary and Advisors.
- `meetings.continues` (30-meetings): optional string ≤ 128, in `mt_keys`; members can set it only when creating a meeting
  (not in `mt_editKeys`). `meetings.closed`: `mt_closedOk` (null, or `{at int, by, byName ≤ 120, note 1–300}`); not allowed
  at creation; new member step: a held meeting's editors (`mt_editor`) change only `closed` (+ stamps), setting their own uid
  and name, or null to reopen. Advisors unrestricted as before.
- Past record → planned meeting (Advisors): a full `setDoc` on the same id without `legacy`/`links`, keeping `initiatedBy`
  and `createdAt`, so it passes the normal Advisor update path (`mt_valid`, writers non-empty).
- Static check (brackets balanced, 154 functions, no duplicates; `toSet` is a rules list method) and the demo tests (agm 82,
  meetopen 59, flow, term, and the rest). Not run on the emulator.

## 2026-10-30 (· 2) — Past-record links by the Secretary
- `act_legacyLinks` (20-activities, in `act_memberUpdate`): on an activity with `legacy == true`, the Secretary may change
  only `links` (+ stamps), checked by `act_linksOk` (proposal / report / photos, https or empty, ≤ 500). Stamp is the member.
- No other rule changes; the AGM page now also uses a recent past-record AGM's checks (same `chk_meetTicker`).

## 2026-10-30 (· 3) — Calendar PDFs, AGM in the last quarter
- No rule changes. A calendar read from a PDF is saved as the same `settings/calendar` document (`cal_ok`: progs ≤ 4,
  weeks ≤ 160, labels only); a programme the import leaves alone is written back unchanged in the same `progs` list.
- The AGM timing (Art. 7.1.1, now October–December) is a warning in the app only; the rules never checked the AGM date.

## 2026-10-30 (· 4) — Handover choices from the records
- `handovers` (64-handovers): two new optional keys in `ho_keys` and `ho_textKeys`: `picks` (list, ≤ 60) and `cpicks`
  (list, ≤ 20), checked in `ho_text`. The author (member, still on the committee, before it's read) and Advisors may change
  them like the written parts; the next holder's acknowledgement still changes only the ack fields. List items aren't
  checked one by one (rules can't loop); the app writes small maps (title ≤ 200, line ≤ 240, note ≤ 300) and refuses
  passwords in notes. Read access unchanged (author, the position's holder, Advisors).
- Static check (brackets balanced, no duplicate functions) and the demo tests (ho-test 71, term, agm, the rest). Not run
  on the emulator. **Publish firestore.rules**: without it, saving a handover says "You don't have permission to do that".

## 2026-10-30 (· 4, replaced in · 5) — Evaluations published by both Advisors
- Version · 4 required two Advisors' approvals (`pubOk`) before an evaluation was published. Replaced the same day
  by per-Advisor evaluations (below); `pubOk` stays an allowed key so documents written by · 4 still validate.

## 2026-10-30 (· 5) — Each Advisor's own evaluation
- `evaluations` (50-evaluations): new keys `by` (the Advisor's uid, 1–128) and `byName` (≤ 80). Create: `by == uid()`.
  Update: only the evaluation's Advisor (`ev_mine(resource.data)`: `by == uid()`, or no `by` = an older shared one, any
  Advisor), and `by` can't change. Delete: the same. Publishing needs nothing else: each Advisor publishes their own.
  Member read unchanged (their own, once published), so a member reads each Advisor's evaluation separately.
- `evalPrivate`: read by Advisors (the term summary lists both); create/update only when `ev_mine(getAfter(evaluation))`
  (the evaluation exists after the write and is mine); delete when the evaluation is gone or mine.
- Static check (brackets balanced, no duplicate functions) and the demo tests (evals 79, rec, the rest). Not run on the
  emulator. **Publish firestore.rules.**

## 2026-11-04 (version 4 Nov · 1) — Evaluation tabs and members' summaries; campus maps
- `evaluations` (50-evaluations): **read is Advisors only now** (members no longer read any evaluation). Hiding the other
  Advisor's marks until mine is final (published, from 5 Nov) is done in the app (`evBlind`): rules can't hide one Advisor's documents from the
  other without breaking the Advisors' collection query, so both Advisors can still read both in the database.
- `evalSummary/{term__memberUid}` (new): read by Advisors or the member it's about (`resource.data.memberUid == uid()`,
  matching the app's `where memberUid == uid` query); create/update/delete by Advisors with `evs_valid` (fixed keys,
  n 1–6, items ≤ 60, overall null or number, clouds map with only `strengths`/`improve`/`comments`, each list ≤ 40,
  `publishedAt`/`updatedAt` int, `sig` ≤ 2000). No Advisor uid or name is written to it (the app hashes `sig`).
- `campusMaps/{id}` (69-campusmaps, new): read `staff()`; create/update by Advisors with `cmap_ok` (fixed keys, name 1–40,
  w/h int 16–4096, order int 0–99, ver int, type jpeg/png/webp, bytes int ≤ 950,000, stamp is the writer, id ≤ 40);
  delete by Advisors. The 6-map limit is the app's (rules can't count a collection).
- `campusMapImages/{id}` (new): read `staff()`; create/update by Advisors with `cmap_imgOk` (fixed keys, type
  jpeg/png/webp, data string 64–950,000 characters, ver and updatedAt int, updatedBy the writer); delete by Advisors.
  950,000 characters plus the other fields stays under Firestore's 1 MiB document limit. A picture is shown only through
  an `<img>` from a blob of its declared type, so its bytes are never run as code. Optional: add a single-field index
  exemption for `campusMapImages.data` (Firestore → Indexes → Single field) so the big string isn't indexed.
- `settings/venues` unchanged: venues may carry `cm`, `cx`, `cy` (list items aren't checked one by one; the app writes them).
  Removing a campus map rewrites `settings/venues` in the same batch (`ven_listOk`, Advisor stamp).
- Static check (brackets balanced, no duplicate functions) and the demo tests (evals, rec, cmap, map, ven and the rest).
  Not run on the emulator. **Publish firestore.rules**: without it members can't read their summaries and campus maps
  can't be saved or read.

## 2026-11-05 (version 5 Nov · 1) — AGM record by agenda item; past records with the Hub's details; members' results once both Advisors publish
- `meetings/{id}/agm/record` (30-meetings, `agm_valid`): two new optional keys, `items` (list ≤ 25: the agenda as
  recorded, `{agenda, notes}`) and `electionAgenda` (string ≤ 200). Motions may carry `agenda` (list items aren't
  checked one by one; the app caps it at 200). Editors and readers unchanged.
- Saving the record of a past meeting without an agenda also updates `meetings/{id}.agenda` in the same batch: that is the
  existing past-meeting update path (`mt_legacyValid`: agenda list ≤ 25; `mt_recorder`: an Advisor, or the Secretary with
  their own name in the stamp). Nothing new is allowed.
- Past meetings: the form now writes `agenda` (already allowed by `mt_legacyValid`, ≤ 25 items).
- Past activities (20-activities, `act_legacyCreate`): `objectives` (≤ 2000), `audience` (≤ 120) and `estBudget`
  ('' or a number 0–10,000,000) are now checked when an Advisor creates one, as `act_ideaValid` checks them on an idea.
  Edits go through the Advisor update path as before.
- Static check (brackets balanced, no duplicate functions) and the demo tests (agenda-test, rec, agm, the rest).
  Not run on the emulator. **Publish firestore.rules**: without it, saving an AGM record by agenda item is refused.
- Evaluations: no rule change. The app now writes a member's `evalSummary` only once every Advisor of the term has
  published (and deletes it when one is unpublished), and hides the other Advisor's marks until mine is published.
  Members' access is still only their own `evalSummary`, so this is about what is written, not who can read.
