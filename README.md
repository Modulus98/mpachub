# MPAC Hub (version 2)

One web page for the ViTrox College Music & Performing Arts Club: activity ideas and approvals, event planning, meetings, Student Affairs documents, club accounts, photos and videos, and the Advisor's evaluations. Since 28 Oct 2026 it also has the academic-calendar warnings (Diploma and UCSI), carry-over and handover for each new term, finished documents saved to Drive with a ready email, timetables and club hours, good-practice checklists and milestones, a poster maker, past records and AGM results, venues on the college's own campus map and the club's Google map, backups, and change password. It runs on **Firebase Authentication (Email/Password)** and **Cloud Firestore** in the Firebase project **`mpachub`** (the config is in `src/js/0-config.js` and built into `public/index.html`).

Version 2 replaces `secretary.html` and `advisor.html`. Documents saved in those offline pages stay in the browser that made them.

## What's in this repository

| Path | What it is |
|---|---|
| `public/index.html` | **The whole Hub, ready to serve.** This is the only file Vercel publishes. Built from `src/` by `build.py`; don't edit it by hand. |
| `vercel.json` | Vercel settings: serve the `public` folder, no build step, security headers (no framing, no MIME sniffing, strict referrer) and no caching of the page, so updates show at once. |
| `firebase/firestore.rules` | **Goes into the Firebase console, not Vercel:** Firestore → Rules → paste → **Publish**. Publish again whenever this file changes. Not served on the website. |
| `src/` | The source: `js/` (one file per part, joined in filename order), `css/`, `styles.css`, `rules/` (joined into `firestore.rules`). |
| `build.py` | `python3 build.py` rebuilds `public/index.html` and `firebase/firestore.rules` from `src/`. |
| `docs/` | `drive-setup.md` and `maps-setup.md` (optional Google set-up), `DESIGN.md` (data model, module map, extension hooks: read first before changing code), `rules-review.md` and `notes/` (how the security rules were checked). |
| `tests/` | Browser tests in demo mode (see **Tests** below). |
| `README.md` | This file. |

Setup steps, a go-live checklist and troubleshooting are in the **MPAC Hub — Firebase Setup Guide** doc.

## Put it on GitHub

1. On GitHub: **New repository**, name it (for example `mpac-hub`) and choose **Private**. It holds the Advisors' email addresses and the club's set-up, so keep it private; Vercel deploys private repositories too.
2. Upload everything in this folder, keeping the folders as they are: **Add file → Upload files**, drag the *contents* of the folder in (so `README.md`, `vercel.json`, `public/`, `src/`… sit at the top of the repository), then **Commit changes**. With Git: `git init`, `git add .`, `git commit -m "MPAC Hub"`, then push to the new repository.
3. `.gitignore` keeps test builds, `node_modules`, any spreadsheet and any PDF out of the repository. **Never upload the staff academic calendar** (spreadsheet or PDF) (or anything copied from it): only its week labels belong in the Hub, and you import those in the Hub itself.

## Deploy on Vercel

**Keep the address you already have (recommended).** Open the Hub's existing project in Vercel → **Settings → Git → Connect Git Repository** → choose the new repository. The address stays the same, so the Firebase authorised domain, the Drive client's origins and the Maps key's website restriction all keep working.

**Or a new project:** **Add New → Project** → import the repository. Framework Preset **Other**, leave the build and install commands empty; `vercel.json` already tells Vercel to serve `public`. Press **Deploy**, then add the new address (without `https://`) in Firebase (**mpachub**) → **Authentication → Settings → Authorized domains**, and to the Drive client and Maps key restrictions if you use them.

Then:

1. In Firebase (**mpachub**) → **Firestore → Rules**, paste `firebase/firestore.rules` and **Publish**. Do this before people use the new pages.
2. Open the site (press Ctrl+Shift+R once). You should see **Sign in / Create an account**, with **Hub version** and a date under it; the same line is at the bottom of the sidebar. If the date is old, Vercel is still serving an earlier copy. Add `?demo` to the address to see the sample data instead.

**Uploading by hand instead (no GitHub):** in Vercel → Deployments, drag in a folder holding just `index.html` (from `public/`) and a `vercel.json` *without* the `framework` and `outputDirectory` lines (the Hub then sits at the top of the folder).

From now on every commit to the main branch deploys by itself in about a minute. If the old `secretary.html` or `advisor.html` on that site still holds work, press **Back up everything** in them first: the new deployment no longer serves them.

## Making changes

1. Change the files in `src/` (or ask Claude to, starting from this repository).
2. Run `python3 build.py`. It rewrites `public/index.html` and `firebase/firestore.rules`.
3. Commit both together with the source. Vercel redeploys on its own.
4. If `firebase/firestore.rules` changed, publish it in the Firebase console too.

## Try it first (demo mode)

Add `?demo` to the address (for example `https://mpac-hub.vercel.app/?demo`). You get made-up sample data and a "pick someone to be" screen; nothing is saved.

| Demo person | Plays |
|---|---|
| Dr. Aminah Yusof, Mr. Daniel Lau | Advisors (Admin) |
| Tan Jia Hui | President (also directing the Welcome Tea) |
| Muhammad Irfan | Vice President (director of the Mid-term Acoustic Concert) |
| Lee Xin Yi | Secretary |
| Kavitha Raman | Treasurer |
| Nur Aisyah | Publicity Exco |
| Ong Zhi Wei | Multimedia Exco (director of Open Mic Night) |
| Arjun Nair | Event Coordinator Exco |
| Chloe Wong | Event crew (not on the committee) |

## Who does what

| Who | In the Hub |
|---|---|
| **Advisor (Admin)** | Approves ideas and event directors, confirms proposals, approves minutes, reviews reports, closes activities. Manages members, imports the committee sheet, previews every role, publishes the Hub, keeps evaluations. |
| **President / Vice President** | Review ideas (recommend or reject), assign the event director (can be themselves), plan events with the director, call meetings, check minutes and approve proposals before the Advisor. |
| **Event director** (any committee member, approved by the Advisor) | Plans their event: Gantt chart, brief and detailed itinerary, event committee, meetings for the event, feedback afterwards. |
| **Secretary** | Notices, minutes, proposals and reports. |
| **Treasurer** | Budget (Part C) of proposals, actual figures in reports, the club accounts. |
| **Publicity Exco / Multimedia Exco** | Poster and advertisement text. Multimedia Exco also uploads photos and videos. |
| **Event Coordinator Exco** | Drafts the event-day timetable: edits the itinerary of every event being planned (Art. 6.7.6). Sponsorship and partners, joint events with other clubs. Proposes ideas, does tasks they're given. |
| **Event crew** (helpers added by email to one event) | See only that event's shared Gantt chart and itinerary, and tick off their own tasks. |

Every committee member can propose an idea. Each person's dashboard lists what is waiting for them.

## Activity flow

1. **Idea:** a committee member proposes it. The President and VP are told.
2. **Review:** the President or VP recommends it to the Advisor or rejects it. A rejection tells the proposer (in the Hub, with an email draft offered); they can edit and resubmit.
3. **Advisor decides:** approve or reject. The proposer is told either way.
4. **Director:** the President or VP assigns the event director; the Advisor approves the choice (or sends it back).
5. **Planning** opens for:
   - **Director, President, VP:** Gantt chart (with a "typical plan" starter), brief and detailed itinerary, event committee (add anyone by email). Pressing **Share** makes the plan visible to the event committee.
   - **Event Coordinator Exco:** the brief and detailed itinerary (event-day timetable); sharing stays with the director, President and VP.
   - **Secretary:** the proposal.
   - **Treasurer:** the budget (Part C).
   - **Publicity / Multimedia:** poster and advertisement text, then the **Poster maker** (sizes, four templates, colour themes or your own colour, a photo from the device, a QR code of the registration link; download a PNG, or save it to the club's **posters folder** on Drive, kept apart from the event's photos; the Publicity Exco chooses that folder once).
   - **Everyone on the event:** the **Checklist** tab, from the club's good-practice document. Each item has a person in charge (PIC); items with a due date are milestones (diamonds on the Gantt chart, a to-do a week before). Items the Hub already tracks (proposal submitted, meeting called, photos uploaded…) tick themselves.
6. **Approvals:** once the Secretary and Treasurer finish, the Secretary submits the proposal; the President approves it, then the Advisor confirms it.
7. **After the event** (a planner marks it held):
   - **Director, President, VP:** feedback.
   - **Secretary:** the activity report (objective and budget lines carried over from the proposal).
   - **Treasurer:** actual figures, then **Post to the accounts**: one journal entry, which flows into the cashbook, general ledger, trial balance and statements.
   - **Multimedia:** photos and videos to Google Drive (or a pasted folder link).
8. **Close:** the Advisor closes it once the report is reviewed and the accounts are posted.

## Meeting flow

1. **Call a meeting:** the President, VP, or an event director (for their own event).
2. **Writers:** the notice goes to the Secretary by default, or to the event director for an event meeting; minute takers default the same way, and more people can be added.
3. **Notice:** the writer fills in the details and issues it (7-day notice warning, AGM/EGM types, PDF in the Student Affairs layout).
4. **Minutes:** during the meeting every assigned writer can type at once. The Hub saves every few seconds and merges people's changes.
5. **After:** the minutes are submitted, checked by the President or VP (not the one who wrote them), and approved by the Advisor. The PDF carries the attendance and sign-offs.

## Meetings that aren't closed

A meeting is **closed** when its minutes are approved (or it was cancelled, or closed without minutes). **Meetings → Not closed** lists the rest at any time, each with its next step:

- **Date passed but not marked as held:** *Mark as held* (possible from the meeting's start time) or *New date*. The organisers also get a to-do.
- **Held, minutes not finished:** *Start the minutes* / *Minutes*.
- **Continue:** calls a follow-up meeting for what it didn't finish: the same type, activity, venue and writers, with the agenda items its minutes don't cover. Both meetings link to each other ("Continues …", "Continued in …").
- **Close** (held meetings, by the President, VP, whoever called it or an Advisor): for a meeting that needs no formal minutes, with a reason; it can be reopened.

**Upcoming** lists only meetings still planned; a held meeting or a past record is always under **Past**.

## AGM page

**AGM** in the menu (committee and Advisors) brings the Annual General Meeting together: the next AGM with a countdown (or, if none is planned, when it's due and **Plan the AGM**). The AGM is held in the **last quarter of the year** (Art. 7.1.1): it's due by 31 December, **Plan the AGM** suggests a date in October–December, and from late August the Advisor overview reminds you if this year's isn't planned yet. The page also has a checklist from the constitution with the person in charge, the article and a due date for each item:

- **Before:** date and venue in October–December (Art. 7.1.1), notice at least 7 days before (7.1.2, 13.3), nominations (10.2.2), the Secretary's annual report (6.3.3), audited accounts (6.4.2, 12.2.1), a candidate auditor (12.1), handover notes (5.5), registration list and ballot papers (9.1.1).
- **On the day:** quorum (8.1.1), the election one position at a time (10.2.4), the auditor appointed (12.1).
- **After:** minutes and the Registration / Renewal Form to Student Affairs within 2 weeks (10.3.1), the elected committee invited to the Hub, the new committee's first meeting within 2 weeks where records are handed over (5.5), carry-over, handovers read, and the Principal's approval (10.3.2).

Items the Hub can see tick themselves (notice issued, handover notes ready, quorum and election from the AGM record, committee imported, first meeting called, carry-over decided); the rest are ticked by their person in charge, the President, VP, Secretary or an Advisor. Items due within 10 days become to-dos, and a card appears on the dashboard from 45 days before. The page also shows the results after the AGM, a short summary of the rules, and earlier AGMs and EGMs. The AGM itself is still a meeting of type *Annual General Meeting*, where the AGM record (registration, quorum, and each agenda item with its motions and the election) is kept.

An AGM added as a past record in the last 60 days still counts as the current AGM: its after-AGM checklist and **Invite the elected committee** work as for one held in the Hub.

A **past record** is only for a meeting that has already happened: the Hub refuses one dated later today or in the future. If one was added that way, its page says so and an Advisor can press **Make it a planned meeting**.

## Academic calendar, timetables and club hours

- **Academic calendar (Advisors):** the *Academic calendar* page in the Advisor menu. Download each staff calendar Google Sheet as **.xlsx** and import it; press **Add another file** to add the next one (for example the Diploma calendar, then the UCSI one).
- **Calendars that come as a PDF** (such as the UCSI general programmes calendar) are imported as they are with the same button. The Hub reads the *Week · Date · Day* columns and the milestones written in the events: **Class Commencement**, **Class Ends**, **Study Week Begins / Ends** and **Final Examination Begins / Ends**, for long and short semesters alike. It counts the teaching weeks from Class Commencement and checks the count against the week numbers printed in the PDF (shown under the source; where they differ, the printed number is used). A month printed under the next year's title (December before January) is placed by its weekdays. Study days that run into the exam week make that week an exam week. A PDF goes to **UCSI** unless you choose otherwise, and a programme the import doesn't cover (say the Diploma, when you only add the UCSI PDF) **keeps its stored weeks**. A scanned PDF (a picture of the calendar) can't be read: use the spreadsheet then. The Hub lists every tab and column it found (**Files and tabs**) and suggests which programme each belongs to; change any of them with the drop-down. Only the week labels are kept (Week 1–14, study week, exam, semester break, no classes), never the sheet's events, and only signed-in committee members and Advisors can see them.
- **Cross-check:** where two sources cover the same week for one programme (two files, two tabs, or a UCSI tab's first columns against the Diploma calendar), the **Cross-check** card lists every week they disagree on and you pick the right label. Nothing is saved until you press Save.
- **Programmes (Diploma, UCSI):** each committee member's programme is set by an Advisor on **Manage Members** (a drop-down on each row, also in **Add member**); it is copied when they sign up. Members see their own programme's weeks; Advisors see both (chips such as *Dip Wk 6* and *UCSI Wk 4*). Someone with no programme set counts as the first programme (Diploma), and the Academic calendar page says how many.
- **Warnings, never bans:** dates show their week. Weeks 10–14, study week and the semester break: activities are not encouraged (a warning when saving), meetings are fine. In a **short semester** (8 teaching weeks or fewer, such as Oct–Dec) the busy weeks are **Weeks 6–7** instead. Exam week: a stronger warning for activities **and** meetings, which says to go ahead only if the Advisor has agreed. Activities and meetings are checked against **every programme someone on the committee follows**, and each warning names the programme. Pressing Save again always goes ahead. Near the end of semester the committee sees a slim banner and, once a week, a pop-up on the dashboard.
- **My timetable (committee):** tap half-hour boxes or add class times; only busy blocks are stored (no course names). When someone calls a meeting, **Who's free** shows each invitee as free / class / another meeting / club event and suggests common free times in the next two weeks. A to-do reminds everyone to update it each semester.
- **Club hours:** about 3–5 hours of club time per committee member per week, counted automatically from meetings they're invited to, events they run or help with, and the hours estimated on Gantt tasks. Saving something that would push someone past 5 hours shows one warning naming who. Members see their own hours; the President, VP and Advisors see everyone's.

## Past records and the AGM (soft landing from 2026-2027)

- **Past records (Advisors; the Secretary for meetings):** add past activities and meetings (including AGMs) with links to their proposal, report, notice, minutes or photo folder. They show in Activities, Meetings and the Calendar with a *Past record* chip.
- **Same details as in the Hub (since 5 Nov 2026):** a past activity takes what a new activity has: *What happened*, **Objectives**, **For** (audience) and **Budget**. A past meeting takes its **Agenda** (paste it from the notice; numbers and bullets are taken off). So a report written later for a past activity starts from its objective, overview and photos link, as one planned in the Hub does; minutes written in the Hub for a past meeting follow its agenda; and its AGM or EGM record is kept item by item. The page shows the agenda (Add or Change).
- **Past evaluations:** Evaluations → *Earlier term*, for current members or name-only for people who have left (never published).
- **Accounts:** opening balances are one journal entry; earlier years' entries can be imported from a CSV file (Date, Ref, Memo, Account code, Debit, Credit), with every problem listed before anything is saved.
- **AGM / EGM record:** registration, attendance, quorum (one-half of active members, Art. 8.1.1, 8.2), then **the agenda, item by item**: what was presented or decided, the motions and votes under that item, and the election under its item (or in its own section). The agenda comes from the Hub notice, else the meeting's agenda; a past meeting without one can paste it in the record (or use the standard AGM/EGM agenda), and saving adds it to the past meeting too. Items can be added for anything raised on the day; a removed item's motions move to *Other motions*. The record keeps the agenda as it was recorded and says when it differs from the notice. A record saved before this keeps its motions and asks you to **Edit** to put them under their items. The Hub flags numbers that don't add up (more registered or attended than active members) but never blocks saving. **Voting:** for each motion the Secretary records the votes for, against and abstaining, cast by eligible members present, by ballot or show of hands, with no proxies (Art. 9.1.1, 9.2.4); a motion passes with more votes for than against, and on a tie the chair's casting vote decides (Art. 9.2.3: set that result by hand). The election is held position by position (Art. 10.2.4): enter each candidate's votes; most votes wins, a single candidate is elected unopposed, and on a tie you choose who the chair's casting vote went to. The Hub records the result; it isn't an online ballot. PDF of the results; attendees are names only. After the AGM an Advisor can press **Invite the elected committee**, which opens the committee import already filled in. After the meeting, only the Secretary and the Advisors can change the results.

## Venues and maps

Advisors keep a list of campus rooms and outside places (the *Venues* page in the Advisor menu; the Maps key is in Club settings → Google Maps). Planners pick a venue in the idea, event and meeting forms; the event and meeting pages then show **Open in Google Maps** and **Directions**.

With a Maps key, the Hub draws the **club map** on Google Maps (Maps JavaScript API): a map in the club's colours with the Hub's own pins for every saved venue, filters (*All*, *On campus*, *Outside*) and a details panel with the venue's tips and directions. The same map, with the venue's pin, shows on events and meetings held there. To place a venue's pin, edit the venue and **click the map** (or paste a Google Maps link or coordinates). If Google refuses the key for the club map (the Maps JavaScript API isn't turned on), events and meetings fall back to Google's embedded map and the Venues page says what to fix. Set-up: `docs/maps-setup.md`. Demo mode never contacts Google: it draws a sketch of the same pins.

**Campus map (since 4 Nov 2026).** Rooms on campus don't need Google: an Advisor adds a picture of the college's campus map or a floor plan under *Venues → Campus maps* (a photo, an image or a PDF, whose first page is used; up to 6, each with a tab), then edits each campus venue and **clicks where it is on the picture**. The club map then has two views: **On campus** shows the picture with the pins (zoom with + and −, **Full size** to open it big) and **Outside** shows Google Maps for outside places only. Events and meetings at a campus venue show the picture with that venue's pin; tap it to open it full size. A room placed on the campus map needs no Google pin or address (it then has no Directions button); campus venues not placed yet are listed for the Advisors under the club map. Pictures are made smaller in the browser to fit the Hub (up to 2000 pixels across, saved as WebP or JPEG), downloaded only when a page shows them, and kept in the browser until sign-out. They aren't in the backup file, so keep the originals. The demo shows a made-up campus and floor plan.

## Club accounts

The Treasurer keeps a double-entry journal with a chart of accounts (codes 1000–5900, editable). From it the Hub builds the **journal, cashbook, general ledger, trial balance, statement of income and expenses, and statement of financial position**, each as a PDF. Entries are never deleted: a wrong entry is voided with a reason. The accounts are kept by the Treasurer (Art. 6.4). The **financial year runs from one AGM to the next** (Art. 11.1): it starts on the date of the last AGM held (in the Hub or added as a past record) and moves on by itself after the next one. An Advisor can set a later start on the accounts page, never one before the last AGM.

## Evaluations

Only the Advisors see evaluations. **Each Advisor writes their own evaluation** of each committee member for the term: 1–5 on editable items, with attendance taken from the minutes. Each goes draft → final → published, and each Advisor publishes theirs when it's ready, so the two can be published at different times. A member's page has a tab per Advisor (**Advisor 1**, **Advisor 2**, in the order set in Club settings); only its Advisor can change, publish, unpublish or delete an evaluation.

**Unbiased marking:** the other Advisor's marks and comments stay hidden (🔒, on the tab, the list and the term summary) until you have **published** your own evaluation of that member.

**Seeing it as the member does:** on a published evaluation, **See what (name) sees** opens that member's own page as a read-only preview (the same as Preview & Launch → View as their position). The Evaluations list says, per member, whether they see their result or which Advisor they're waiting for.

**What members see (since 5 Nov 2026):** nothing until **both Advisors have published** their evaluations of them (so an average never shows one Advisor's marks on their own, and nobody can work out one Advisor's marks from how it changed). Then their **My evaluations** page and dashboard card show only the **average score** of each item and overall, and **word clouds** of the words used in *What went well*, *What to work on* and *Advice and comments*, signed "The Advisors", with a PDF copy. They're told once, when it's ready (from "The Advisors"); if an Advisor unpublishes theirs, the result is taken away until it's published again. For an earlier term, the Advisors who evaluated in that term count; an older shared evaluation (from before each Advisor had their own) is shown on its own. They never see the recommendation, the Advisors' names on marks, or the full sentences. The term summary (PDF) and the CSV are for Advisors and list each evaluation with an Advisor column. Evaluations made before this change, without an Advisor, stay shared.

## Where things are kept, and backups

Everything is in the club's Firestore database (Firebase project **mpachub**). Notices, minutes, proposals and reports are stored as data; their PDFs are made from each document's **Preview & PDF** when needed, and finished ones can be saved to Drive (below). Photos and videos are in the club's Google Drive. Past records only link to files kept elsewhere.

## Documents for unfinished activities

A document counts as **ready** only when it's finished *and* kept: an approved proposal or report (or approved minutes, an issued notice) with a copy on Drive or a link, or, for a past record, its link. **Documents** shows a card **Documents for unfinished activities**: every activity approved, being planned or held (and past records still marked held), with its proposal and report: *Not started*, *Draft*, *With President*, *With Advisor*, *Approved · no file or link yet*, or *On Drive / Link* (ready).

The Secretary gets a to-do (on the dashboard and in the Documents to-do card) for each one that isn't ready: start the proposal as soon as the Advisor approves the activity, finish it, **save it to Drive or add the link** once it's approved, and add the proposal and report **links of a past record**. Approved minutes and issued notices of this term's meetings without a file or link get the same to-do. Other members and the Advisors see the card without to-dos.

**New document** lists, under *For which activity* (or meeting), only those that don't have that document yet: a report for an activity without a report, a proposal for one without a proposal, and so on. One with a document in the Hub, or a past record with a link to one, is left out (the box says how many).

## Finished documents: Drive copies and email

When a notice is issued, or minutes, a proposal or a report is approved, its page shows **Finished copy** (for the Secretary, the meeting's writer and the Advisors; others see the copies and can download or email):

- **Save PDF to Drive** makes the PDF in the browser and saves it in the club's documents folder on Drive, in a folder per term and then per type (for example *2026-2027 › Minutes*). The Secretary or an Advisor chooses the documents folder once (it uses the same Google Drive keys as photo uploads).
- **Add signed copy** uploads the signed or stamped scan (PDF, JPG or PNG, up to 25 MB) to the same folder. **Paste a link** adds a copy that's already somewhere else.
- Each one is the next **version** (v1, v2…), listed with who added it and when; the newest is marked *Latest*. Earlier versions stay as they were. **Download PDF** works without Drive.
- **Email it** opens a ready email in your own Gmail or email app: notices and minutes to the committee (cc the Advisors), proposals and reports to Student Affairs (cc the Advisors and the President and VP), with the latest link and who approved it. You check it and press Send; the Hub never sends email itself. The Student Affairs email is set in **Club settings → Finished documents**.

Club settings → **Backup and export** (Advisors): **Download backup (JSON)** saves everything the Advisors can read in one file; **Download spreadsheets (CSV)** gives members, activities, meetings, the journal and an evaluations summary (no recommendations) for Excel. Do both at the end of each term and keep them somewhere private; notifications and personal timetables are left out.

## Passwords

**Forgot password?** is on the sign-in screen (Firebase emails a reset link). Signed-in people can **Change password** on the Account page; it asks for the current password first.

## Preview and publish

**Preview & Launch** lets an Advisor view the Hub as each position and as event crew. Preview is read-only. Until an Advisor presses **Publish**, members who sign in see "The Hub isn't open yet".

## Who can see what (data protection)

- Everyone must sign in with a verified email. Students can join only if invited (committee sheet or **Add member**); event crew only if a director added their email.
- Committee members see the club's activities, meetings, documents and accounts. Evaluations, the invite list and the change history are Advisor-only; a member reads only their own evaluation summary (averages and word counts, no Advisor names, no sentences).
- Venues and campus map pictures are read by committee members and Advisors, not by event crew.
- Event crew never read the activity record (feedback, decisions, budget, accounts, files). They read a separate slice with the event details, the shared plan and the event committee list.
- Notifications go only to committee members or the Advisors.
- The academic calendar keeps only week labels; timetables keep only busy blocks. Event crew can see neither.
- The poster photo never leaves the device unless the poster is saved to the club's posters folder on Drive.
- Handover notes are read only by the author, whoever holds that position now, and the Advisors; the Hub refuses notes that contain a password.
- The rules in `firebase/firestore.rules` enforce all of this; hiding a button is never the only protection.
- The Firebase config in the page is not a password: Firebase web keys only identify the project, and the rules decide what anyone can do.

## New term: carry over and handover

- **Carry over:** after the AGM, when an Advisor imports the new committee (with the AGM date as the term start), the Advisor overview shows **Unfinished from 2025-2026**: activities that aren't closed, and meetings still planned or without approved minutes, started before that date. For each one choose **Continue** (it stays open for the new committee, marked *From 2025-2026*; a director who left is replaced by someone you pick, and notice or minutes writers who left are replaced by the Secretary) or **Keep in 2025-2026** (it stays as it is, marked *Not continued*, with no more to-dos). Nothing is deleted, and **Undo** puts it back on the list. Plans, budgets, documents and checklists carry on where they stopped.
- **Handover notes:** every Exco has a **Handover** page. Before the AGM each outgoing holder prepares the handover for the next holder of their position and presses **Ready to hand over**. **Ongoing work** and **Contacts** are choices built from the Hub's records for that position: unfinished activities (all of them for the President and VP, otherwise the ones they proposed or direct), meetings not closed or coming up, documents not ready (Secretary), the poster text (Publicity), photos still missing (Multimedia), event accounts not posted and open balances (Treasurer), each event's checklist items and the AGM checklist items for the position, and their Gantt tasks; contacts are Student Affairs, the Advisors and the venues in use. Everything starts ticked with a suggested next step (**Next holder continues**, **I'll finish it before I go**, **For reference only**); untick what isn't needed, change the step and add a short note. Boxes below each part take anything the Hub doesn't track, and **Where things are kept** and **Tips** stay as written notes (no passwords, in notes too). The new holder sees the items grouped by next step, each with what the record says now (done, changed, or not finished yet) and a button to open it. After the new committee is in, the new holder reads them and presses **I've read it** (with any questions), which tells the author and the Advisors. The Advisors see every position's status and can prepare it with someone who left without doing it: this term's outgoing holder is chosen from the committee list, or **Someone else…** is typed.

## Each term

- **Manage Members → Import committee sheet** (columns *Position*, *Name*, *Email*; share the sheet as *Anyone with the link: Viewer*, or paste the cells). You see every change before it's saved, and people no longer on the sheet can be removed.
- **Club settings:** term label, constitution link, the Student Affairs template links, the Google Drive keys for photo uploads, the Google Maps key, the good-practice checklists, and **Backup and export**.
- **Each semester:** import the academic calendars again if the college changes them; check every new member's **programme** on Manage Members; remind the committee to update **My timetable**.
- **Before the AGM:** remind each Exco to write their handover notes.
- **Before the AGM:** plan it from the **AGM** page and follow its checklist.
- **After the AGM:** import the new committee, decide what carries over, and check the new holders have read their handovers (all on the AGM page's checklist).
- **End of term:** download the backup and the spreadsheets.
- Changing a position or removing someone asks for a reason, kept in the change history (Art. 15.3).

## Constitution update (October 2026)

The Hub follows the updated constitution:

- **Event Coordinator Exco** replaces Public Relation Exco (Art. 5.1.7, 6.7). Anyone still holding the old name is flagged on Manage Members and the Advisor overview: press **Change position** (the reason is filled in). A committee sheet that still says "PR Exco" is read as Event Coordinator Exco.
- **Quorum** for the AGM and an EGM is one-half of the active members (Art. 8.1.1, 8.2, 9.1.3); committee meetings stay at two-thirds (Art. 8.3). Without a quorum the Hub says what comes next: call the AGM again 5 to 10 days later (Art. 8.1.2), or the EGM is cancelled (Art. 8.2).
- **AGM**: held in the last quarter of the year (Art. 7.1.1, changed in October 2026 from the first quarter): a warning if it's planned outside October to December, and after it the Secretary's next step (AGM minutes and the Registration / Renewal Form to Student Affairs within 2 weeks, Art. 10.3).
- **Article numbers** updated (notices: Art. 7.1.2 and 7.3.2; Secretary duties 6.3.1–6.3.7). The default constitution link points to the new version.
- **Voting** wording follows Art. 9 and 10.2.4 (eligible members present, no proxies, casting vote of the chair, election position by position).
- **Financial year** from the AGM date (Art. 11.1), accounts kept by the Treasurer (Art. 6.4).

After deploying, an Advisor checks three things in **Club settings**, because saved settings keep their old values: the **Constitution** link (paste the new one and a version label, so the old one stays in the history); **Article references**, if they were ever edited; and the **good-practice checklists** (Club settings) and **evaluation items** (Evaluations → items, *Use the suggested items*) if they were saved before, so the Event Coordinator items appear.

## Changing the Advisors

Edit `ADMIN_EMAILS` and `ADMIN_NAMES` in `src/js/0-config.js` and `adminEmails()` in `src/rules/00-head.rules`, run `python3 build.py`, commit (Vercel redeploys) and publish `firebase/firestore.rules`, then delete the old Advisor's document in Firestore → Data → `admins`.

## Limits

- Notifications are in the Hub only (no email), apart from the email draft offered after a rejection.
- An event committee can have up to 48 people.
- The rules were checked with a rules simulator (319 scenarios, core) and two independent reviews (the second on 28 Oct, for the new parts), not yet on Google's emulator. Run the go-live checklist with test accounts before publishing, and **publish the new `firebase/firestore.rules`** before using the new pages: without them the calendar, timetables, checklists, posters, venues, AGM records, carry-over decisions, handover notes, document copies, AGM checklist ticks, follow-up meetings, closing meetings, members' evaluation summaries, campus maps and AGM records by agenda item can't be saved (and members can't read their evaluations).
- Hiding the other Advisor's marks is done by the Hub's pages: both Advisors can still read every evaluation in the database and in the backup file. Members can't: the rules give them only their own summary.
- The calendar import and the poster QR code load two small libraries (SheetJS, qrcode) from cdnjs when first used.
- Maps need a Google Cloud API key with the **Maps JavaScript API** (club map) and **Maps Embed API** (fallback) turned on; Google may ask for billing on the project. Without a key, events show the Google Maps links only.
- Google Drive upload was tested in demo mode only; try one upload after setting it up.
- The PDF saved to Drive is drawn from the print layout as images, so its text can't be selected or searched; for a text PDF use **Preview & PDF → Save as PDF**. The PDF maker (html2canvas, jsPDF) loads from cdnjs the first time it's used.

## Tests

The tests open the Hub in demo mode in a real browser (Chromium through Playwright) and click through every role and page at desktop and phone widths. From the repository root:

```
cd tests && npm install && npx playwright install chromium && cd ..
OUT=dist python3 build.py          # a test build in dist/ (not committed)
DIST=dist node tests/smoke.mjs     # every person, every page
DIST=dist node tests/flow-test.mjs # the whole activity and meeting flow
```

The others (`const-test`, `cal-test`, `calpdf-test`, `cmap-test`, `agenda-test`, `ho-test`, `prog-test`, `chk-test`, `rec-test`, `ven-test`, `map-test`, `term-test`, `docs-test`, `agm-test`, `meetopen-test`, `docstatus-test`, `accounts-test`, `evals-test`, `drive-test`, `gkeys-test`) run the same way. `docs-test` uses the two PDF libraries that `npm install` puts in `tests/node_modules` (or `LIBS=folder`); without them its PDF checks are skipped. `calpdf-test` prints its own made-up calendars to PDF and reads them with pdf.js from `tests/node_modules` (skipped without it). `map-test` and `cmap-test` answer Google's Maps script with a local stand-in, so they never contact Google; `cmap-test` makes its own pictures and a PDF (pdf.js from `tests/node_modules`, those checks skipped without it). To use a browser you already have, set `CHROMIUM=/path/to/chrome`. The calendar import test also needs the staff calendar and its expected weeks, which are never in this repository: keep them in a `private/` folder (left out by `.gitignore`) or point `CAL_XLSX` and `CAL_EXPECT` (and, for a PDF calendar, `CAL_PDF` and `CAL_PDF_EXPECT`) at them. Without them that part is skipped.
