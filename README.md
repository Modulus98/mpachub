# MPAC Hub (version 2)

One web page for the ViTrox College Music & Performing Arts Club: activity ideas and approvals, event planning, meetings, Student Affairs documents, club accounts, photos and videos, and the Advisor's evaluations. Since 28 Oct 2026 it also has the academic-calendar warnings (Diploma and UCSI), carry-over and handover for each new term, finished documents saved to Drive with a ready email, timetables and club hours, good-practice checklists and milestones, a poster maker, past records and AGM results, venues on the college's own campus map and the club's Google map, backups, and change password. Since version 3.0 (16 Nov 2026) it keeps the **list of club members** (the quorum number and the AGM registration list come from it), with **QR codes** for check-in at the door, sign-up and each member's own QR. Since version 4.0 (19 Nov 2026) **club members sign in** to their own pages. It runs on **Firebase Authentication (Email/Password)** and **Cloud Firestore** in the Firebase project **`mpachub`** (the config is in `src/js/0-config.js` and built into `public/index.html`).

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
| `CLAUDE.md` | How Claude (and Agent 5) works on this repository: build, tests, versions, rules for changes, deploying. |
| `.github/` | The **Checks** and **Publish Firestore rules** actions, and the issue forms for requests and bugs. |
| `scripts/deploy-rules.mjs` | Publishes the rules through the Firebase Rules API (used by the action). |

Setup steps, a go-live checklist and troubleshooting are in the **MPAC Hub — Firebase Setup Guide** doc.

## Put it on GitHub

1. On GitHub: **New repository**, name it (for example `mpac-hub`) and choose **Private**. It holds the Advisors' email addresses and the club's set-up, so keep it private; Vercel deploys private repositories too.
2. Upload everything in this folder, keeping the folders as they are: **Add file → Upload files**, drag the *contents* of the folder in (so `README.md`, `vercel.json`, `public/`, `src/`… sit at the top of the repository), then **Commit changes**. With Git: `git init`, `git add .`, `git commit -m "MPAC Hub"`, then push to the new repository.
3. `.gitignore` keeps test builds, `node_modules`, any spreadsheet and any PDF out of the repository. **Never upload the staff academic calendar** (spreadsheet or PDF) (or anything copied from it): only its week labels belong in the Hub, and you import those in the Hub itself.

## Deploy on Vercel

**Keep the address you already have (recommended).** Open the Hub's existing project in Vercel → **Settings → Git → Connect Git Repository** → choose the new repository. The address stays the same, so the Firebase authorised domain and the Drive client's origins keep working.

**Or a new project:** **Add New → Project** → import the repository. Framework Preset **Other**, leave the build and install commands empty; `vercel.json` already tells Vercel to serve `public`. Press **Deploy**, then add the new address (without `https://`) in Firebase (**mpachub**) → **Authentication → Settings → Authorized domains**, and to the Drive client's origins if you use Drive.

Then:

1. In Firebase (**mpachub**) → **Firestore → Rules**, paste `firebase/firestore.rules` and **Publish**. Do this before people use the new pages.
2. Open the site (press Ctrl+Shift+R once). You should see **Sign in / Create an account**, with **Hub version**, a number and a date under it (for example *Hub version 3.0 · 16 Nov 2026*); the same line is at the bottom of the sidebar. If the date is old, Vercel is still serving an earlier copy. Add `?demo` to the address to see the sample data instead.

**Uploading by hand instead (no GitHub):** in Vercel → Deployments, drag in a folder holding just `index.html` (from `public/`) and a `vercel.json` *without* the `framework` and `outputDirectory` lines (the Hub then sits at the top of the folder).

From now on every commit to the main branch deploys by itself in about a minute. If the old `secretary.html` or `advisor.html` on that site still holds work, press **Back up everything** in them first: the new deployment no longer serves them.

## Agent 5: updates every three days (since 13 Dec 2026)

A scheduled Claude session works on the Hub every three days: it fixes what's broken, then does your oldest bug or
request (GitHub issues, forms **Something isn't working** and **Hub request**), else a suggestion from `docs/BACKLOG.md`,
and opens a **pull request** with the version statement and a preview to try with `?demo`. When it needs a decision it
asks on the issue and you get a push notification. **You merge** to deploy; the **Publish Firestore rules** action then
publishes changed rules without any stored key. Set-up and day-to-day use: `docs/agent-setup.md`. Its instructions:
`CLAUDE.md`.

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
| **Secretary** | Notices, minutes, proposals and reports. Keeps the list of club members (Art. 4.2), opens sign-up by QR. |
| **Treasurer** | Budget (Part C) of proposals, actual figures in reports, the club accounts. Records members' registration fees on the list of club members. Checks and pays claims; records and settles cash advances. |
| **Publicity Exco / Multimedia Exco** | Poster and advertisement text. Multimedia Exco also uploads photos and videos. |
| **Event Coordinator Exco** | Drafts the event-day timetable: edits the itinerary of every event being planned (Art. 6.7.6). Sponsorship and partners, joint events with other clubs. Proposes ideas, does tasks they're given. |
| **Event crew** (helpers added by email to one event) | See only that event's shared Gantt chart and itinerary, and tick off their own tasks. Claim what they spent for it, write on the Brainstorm wall, split bills, and chat in that event's chat. |

Every committee member can propose an idea. Each person's dashboard lists what is waiting for them. Everyone, club members and event crew included, can write on the **Brainstorm** wall and split a bill.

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
   **Who signs (since 10 Nov 2026):** the notice's *Signed by* and the minutes' *Prepared by* show exactly what prints. It starts on **Automatic**: the meeting's own writer (an event meeting's director, for its notice) or the current Secretary, never whoever happened to start the draft. The writer can choose anyone on the committee or **Someone else…** (type the name), and change the position (for example *Acting Secretary*). Issuing the notice or submitting the minutes fixes the signer on the document, so it stays right after the committee changes. Documents issued before this show who issued them.
4. **Minutes:** during the meeting every assigned writer can type at once. The Hub saves every few seconds and merges people's changes. The PDF follows the club's format: a **Meeting Agenda** table with *No, Agenda, Details, Action by*. In *Details* each line is one point and prints with a dash (a dash or bullet you type isn't doubled, *1.* or *a)* stays as the marker, and a line ending in *:* introduces the points under it); an empty *Action by* prints *-*.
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

**AGM minutes (since 12 Nov 2026 · 3).** An AGM's (or EGM's) **Minutes** are its one set of minutes, with the same steps as committee minutes: live typing by the minute takers, **Submit**, the President's or VP's check, the Advisor's approval, e-signatures, the Drive copy and **Review and send**. The minutes page also shows the **AGM record** (registration, quorum, each agenda item's motions, the election) and edits it with the same form, and the minutes PDF prints it: registration and quorum at the top, each item's notes, motions and votes and the election in the agenda table, and the attendance list as a last page. **Absent with apologies** are recorded with their reasons (one per line, *Name - reason*) and print under *Absent with Apologies* and on the attendance page. Quorum is entered once, in the record. **Sign-off (since 13 Nov 2026 · 1):** the record form's last section chooses who prepared the minutes, as on any meeting's minutes: *Automatic* (the minutes' writer or the Secretary), any member, or *Someone else…* with a name and position. It prints under *Prepared by* in the AGM minutes and the AGM PDF (if the minutes page names its own, that one wins). *Checked by* and *Approved by* are whoever checks and approves the minutes in the Hub. Submitting needs the record and fixes it with the minutes: while they're submitted or approved the record can't be changed (withdraw them, or have them returned, to change it). The AGM-only **Results PDF** stays, now signed and dated like the minutes (Prepared by, Checked by, Approved by), and its agenda is the same *Meeting Agenda* table (the minutes' rows and *Action by* once the minutes are started).

An AGM added as a past record in the last 60 days still counts as the current AGM: its after-AGM checklist and **Invite the elected committee** work as for one held in the Hub.

A **past record** is only for a meeting that has already happened: the Hub refuses one dated later today or in the future. If one was added that way, its page says so and an Advisor can press **Make it a planned meeting**.

## Club members

**Club members** in the menu (committee and Advisors) is the club's list of members. Until version 3.0 (13 Nov 2026) the Hub knew only the Executive Committee and each event's crew, and the number of *active members* that quorum is worked out from was typed by hand.

- **The list:** name, student ID, email, programme, section or instrument, the date they joined, a note. Search by name, student ID or email; filter by programme and by fee. No phone numbers or addresses.
- **Who changes it:** the Secretary and the Advisors add, edit and import. The Treasurer (and the Secretary and Advisors) press **Record fee** when a member's registration fee (Art. 4.2) has been received, one by one or for everyone listed; the chip shows the term it was recorded for. Everyone else on the committee reads the list. Event crew and view-only former committee members can't open it.
- **Import a list:** a Google Sheet link, pasted cells or a CSV file (the sign-up sheet, a form's responses, HEXBEAT's export). It needs a **Name** column; *Student ID*, *Email*, *Programme*, *Section or instrument* and *Joined* are read when present, other columns are ignored, and a plain list of names works too. You see what happens to every row first: new member, details added to someone on the list (only what was empty: nothing is overwritten), already on the list, or skipped. The same student ID or email twice in a file is one person. The same name with a different student ID is a different person; the same name with only a different email is skipped so you can decide.
- **The committee** are club members too: the page points out any who aren't on the list and adds them in one press.
- **When someone leaves:** **Mark as left** with the date (they move to the *Left* tab; **Back to active** undoes it). Don't delete them: a meeting before that date still counts them. **Delete** is for an entry added by mistake.
- **Quorum:** the page shows the active members and one-half of them (Art. 8.1.1, 8.2). In an **AGM / EGM record** (which the AGM's minutes carry and print), *Active members in the club* shows the list's number **on the meeting's day** with **Use 41**; minutes of a general meeting that isn't linked to a meeting in the Hub offer it on the minutes page. A member counts from their joining date (anyone with no joining date counts for every day) until the day they left, and the hint says how many on the list joined after that day. The number is saved with the record: changing the list later doesn't change a saved record. A past record of an earlier term isn't offered today's list.
- **Registration list:** a sign-in sheet of the active members on the meeting's day (names and a signature column; student IDs only if you tick the box), with the quorum on it. It's on the Club members page, on the AGM's meeting page and on the AGM page's checklist (Art. 4.2, 9.1.1).
- **Spreadsheet and backup:** *Download as a spreadsheet* on the page (Secretary, Advisors); `club-members.csv` and the backup in Club settings include the list.

When the list is empty, the Secretary gets a to-do to start it.

## QR codes (check-in, sign-up, members' own QR)

- **Check-in at the door.** On an AGM / EGM's meeting page (Club members card) or an activity's **Itinerary** tab, press **Check-in**. The President, Vice President, Secretary or an Advisor presses **Open check-in**, then **Show the QR** on a laptop or projector. Members scan it with their phone's camera, type their student ID and name (no sign-in) and are marked present. The code in the QR changes every minute, so a photo of it passed around soon stops working; tick **Keep one code** to print the QR on paper instead. Anyone on the committee can also press **Here** next to a name, or **Scan a member's QR** with the device's camera. The page counts who is here against the active members on the day and shows the quorum; people not on the list are shown apart (not counted), and the Secretary can add them. **Close check-in** when done. In the AGM record, **Use the check-in list** under *Members who attended* fills in the number and the names. **Spreadsheet** downloads who came, how and when.
- **Sign-up by QR.** On Club members, the Secretary or an Advisor presses **Open sign-up** and **Show the QR** (download the picture for a poster or the recruitment booth). New members fill in their name, student ID, email, programme and what they do, tick consent and send; nobody signs in. They wait in *Signed up, waiting to be added* until the Secretary presses **Add** (or **Add all**). **Close sign-up** stops the QR; **New code** makes a new QR and stops the old one.
- **A member's own QR.** **QR** on a member's row shows a picture to send them; **Member QR cards** prints cards (8 to a page) for the members shown. The QR holds only `MPAC1:` and their place on the list, nothing personal. At the desk, **Scan a member's QR** checks them in.
- The two public pages (`?checkin=…`, `?join=…`) write one record each and read nothing; the rules check the code and refuse anything else. Self check-in trusts the student ID typed: someone could check in a friend, so the desk should glance at the screen. The scanner needs the camera: `vercel.json` allows it for the Hub's own pages (`camera=(self)`).

## Claims (since 7.0)

**Claims** in the menu (committee, Advisors, and event crew) is where money spent for the club is claimed back.
- **Making a claim:** a committee member, or a member of an event's crew for that event, presses **New claim**: what it's for (an activity, or a club expense not for an activity), a title, each item with its date and amount, how to be paid (cash or bank transfer; no account numbers in the Hub, the Treasurer asks), and a **photo of each receipt** (up to 8; they're made smaller and kept in the Hub).
- **The steps:** the **Treasurer checks** the receipts → the **President approves** → an **Advisor approves** → the **Treasurer pays**. Nobody acts on their own claim: the President checks the Treasurer's own claim (and the Vice President then approves it), and the Vice President approves the President's own. Each step is told in the inbox (and on the phone). At any check the claim can be **returned with a note**; the claimant fixes it and submits again, or withdraws it.
- **Paying:** the Treasurer (or an Advisor) picks the date, the cash or bank account and a reference. The Hub posts it to the **club accounts** in the same step: a club expense goes straight to its expense account; an activity's claim is held in **1150 Claims paid, to post with their activity**, and when the activity is posted from its report (Part C), that part of the spending is taken from 1150 instead of cash, so nothing is counted twice.
- **Reading receipts and invoices (since 7.1):** when receipt photos or PDF invoices are added, the Hub **reads them on the phone** (free: no account or key) and fills in the shop, the date and the amount, one line per receipt, for you to check; **use its items instead** splits a receipt into its item lines when they add up. PDF e-invoices are read from their own text; photos by text recognition (English; the reader downloads once, about the size of a few photos, then the browser keeps it). Clear printed receipts read well; crumpled, faded or handwritten ones may need typing in. Nothing is sent anywhere. The Treasurer's view shows **Read from the receipts: RM …** and whether it matches the claim.
- **Budget:** each activity's page shows its **Claims** card: the proposal budget (Part C), what's paid, what's waiting, and what's left (or over).
- **Claim form:** a printable claim form with the items, the approvals and the receipts. **Save to Drive** puts it (with the receipts) as a PDF in the club's Drive folder, under the term's *Claims* folder.

## Activity chats with AI summaries (since 9.0)

**Chats** in the menu: every activity has its own chat for the **committee, the Advisors and that event's crew**. Former committee members can read them; club members don't see them.
- The list shows the newest first, marks chats with new messages, and the menu counts them. A chat also opens from the activity's **Overview** (Chat card) and, for event crew, from **My events**.
- Write a message (Enter sends on a computer, Shift+Enter for a new line; on a phone, the send button). The **⋯** on a message: **Reply** (quotes it), **Edit** or **Delete** your own (edits are marked), **Copy**. The President, Vice President, Advisors and the event's director can delete anyone's message.
- Posting is open while the activity is going (from the idea to *After the event*); a closed activity's chat stays to read under **Closed**. Links starting with https:// open in a new tab. Messages are up to 1,000 characters; the chat shows the newest 150 (**Show earlier messages** for more).
- New messages show as counts in the menu and on the list, not as inbox notifications.

**AI summary.** Anyone in the chat (not former committee) can press **Summarize this chat**. An open AI model on **Groq** reads the messages and writes, at the top of the chat for everyone: a short overview, the **decisions**, the **to-dos** (who, what, by when) and the **open questions**. Later, **Update summary (n new)** sends the summary so far plus the new messages, and the model updates it; the earlier summaries are kept (**Show earlier summaries**). It says how many messages it covers, up to when, who asked and which model made it. It can be wrong, so check before acting.
- Models, in order: **GPT-OSS 120B**, then **GPT-OSS 20B**, then **Llama 3.3 70B** (all open-weight; the next one is used when one is busy or fails). The free tier has daily limits per model; the Hub allows at most 40 summaries per chat per day and one a minute.
- Privacy: messages leave the Hub only when someone presses the button, and only that chat's messages since the last summary (with the activity's title, date and venue). Groq keeps no inference data by default; turning on **Zero Data Retention** in Groq (below) stops it keeping anything even for abuse checks. The model is told the messages are data, not instructions. Only the Hub's server writes summaries; Advisors can remove one.
- In the demo the summary is made in the browser by simple rules (labelled as such), not by the AI.

**Setting up the AI summaries, once (an Advisor)** (the server function `api/chat-summary.js`, next to the phone notifications sender):
1. Go to **console.groq.com**, make a free account, then **API Keys → Create API Key**. Copy the key (it starts with `gsk_`). Never put it in GitHub or the Hub's files.
2. Recommended: in Groq, **Settings → Data Controls → Zero Data Retention: on**.
3. **Vercel** → the project → Settings → **Environment Variables**: `GROQ_API_KEY` = the key. `FIREBASE_SERVICE_ACCOUNT` must be there too (it is if phone notifications are set up; otherwise see *Phone app and notifications*, steps 3 and 4). Save, then **Redeploy** (keys only reach new deployments).
4. **Deploy from GitHub** so `api/chat-summary.js`, `api/doc-read.js`, `api/_lib.js` and `vercel.json` are on the site (`vercel.json` gives each up to 30 seconds).
5. **Publish `firestore.rules`.**
6. Club settings → **AI: chat summaries and reading documents → Check the setup**: says whether both keys are set and which models will be used. The same key sorts documents read with **Read a document** (below).
- Optional: `GROQ_MODELS` = other Groq model IDs, comma-separated, tried in order (for example when Groq retires one). `GROQ_URL` = another OpenAI-compatible chat completions address (with its key in `GROQ_API_KEY`).

## Reading documents into the Hub (since 9.1)

So nothing is typed twice: a paper (a photo of it, or a scan) or a file (PDF, Word **.docx**, Excel **.xlsx/.xls**, CSV, text, or pasted text from an email or WhatsApp) fills the Hub's forms. For the committee and the Advisors.
- **Where:** a **Fill this from a document** bar at the top of *Propose an idea*, *Call a meeting*, *Add a past activity* and *Add a past meeting*; **Read a document** on a notice, minutes, proposal or report (each person only fills the parts they edit: the Treasurer gets Part C, the budget); **Read a list** on an event's **Event committee** tab (the people helping, with their emails and jobs), **Read the run sheet** on the **Itinerary** tab, **Read a task list** on the **Gantt chart** tab; option **4** of the club member import. And **Read a document** in the menu (the camera at the top on a phone), from any page: read it once, the Hub guesses what it is (*Looks like: minutes of a meeting*) and offers where it can go — a document to fill or start, a form, an event's lists, a claim (receipts go to the claim's own reader), the member import.
- **How:** **Take a photo** (the phone's camera; several pages can be chosen together), **Choose a file**, or **Paste text**. Photos and scans are read on the phone or computer by the same text reader as the claims' receipts; the picture never leaves the device. A PDF, Word or Excel file gives its own text. Then the text is sorted into the form's boxes by the open AI model on Groq (the same set-up as the chat summaries; GPT-OSS 120B, then 20B, then Llama 3.3 70B).
- **You check first.** The Hub lists what it found, box by box (tables row by row), and ticks what to use. A box that's empty is ticked; a box that already holds something different shows *Replaces: …* and is used only if you tick it. Nothing is saved until you press the form's own **Save** (a list of people, or tasks, is added when you press **Add**). *What was read* shows the text itself.
- **Minutes:** the agenda and discussion rows, who was present or sent apologies (the attendance is marked from the names), the time it ended and the next meeting. If the notice's agenda items are already there, the details go into the matching items and new ones are added at the end; if the items on paper are mostly different and nothing is typed under the notice's, they replace them.
- **Without the AI** (Groq key not set, today's limit of 60 AI reads per person used, Groq busy, and in the demo) the Hub still reads the document and matches the labels it knows: *Venue:*, *Date:*, *Time: 8.00 pm – 10.00 pm*, an *Agenda* list, numbered minutes items with *Action by:*, and table headings (Name, Email, Job, Item, Qty …). It says so above the list. A spreadsheet's columns are always matched by their headings first.
- Dates are read day first, as in Malaysia (05/10/2026 is 5 October). Old Word files (.doc) and slides: save them as PDF or .docx first. Up to 12 PDF pages and 8 files at a time; about 16,000 characters go to the AI.

## Event committee jobs (since 9.1)

When a planner adds someone to an event committee, they **tap the job** (up to three) instead of typing it: Emcee (MC), Registration & door, Ushers, Sound & PA, Lighting & stage, Stage manager (backstage), Performer liaison, Logistics & equipment, Decoration & venue set-up, Refreshments, Publicity & social media, Photography, Videography, Ticketing & cash, Safety & first aid, Runner (helps where needed), Guest & VIP liaison.
- **What they do:** the job's scope fills *What they do (job scope)*, which can be changed for this event. The person sees it on **My events** under *Your job*; the Event committee tab shows it under each name.
- **A job that isn't in the list:** tap **Other…**, type its name and what they do. Tick **Add it to the club's job list for next time** to keep it.
- **Usual tasks:** after saving, the Hub offers that job's usual tasks for the Gantt chart (for example the Emcee: *Write the emcee script* the week before, *Rehearse with the stage manager* the day before, *Host the event* on the day), dated from the event day and given to that person. Tick the ones to add. People added from a list with **Read a list** get the same offer.
- **The list:** **Club settings → Event committee jobs** (Advisors), or **See or change the list** on any event's Event committee tab. The Advisors, the President and the Vice President add, edit (name, what they do, usual tasks with *when* and the Gantt group) and remove jobs, or go back to the suggested 17. Any other planner can only add a new job through *Other…*. People who already have a job keep it when the list changes.

## Brainstorm wall, split bills, cash advances (since 8.0)

**Brainstorm** in the menu is one wall for the whole club: the committee, the Advisors, event crew and club members (former committee members read it).
- **Write a note** (up to 500 characters) in one of six colours and press **Post**. **Like** the ones you agree with (press again to take it back) and **Reply** to talk them through. Sort by **Newest**, **Most liked** or **Mine**. You can edit or remove your own notes; removing a note removes its replies.
- The **President, Vice President and Advisors** set the **Topic** at the top, **pin** notes so they stay first, remove any note or reply, and **Clear the wall** when a round of ideas is done. Clearing can keep the pinned notes and the topic, and offers **Download a copy first** (a CSV file with every note, its likes and replies).
- A committee member can press **Make it an idea** on a note: the **Propose an idea** form opens with the note filled in.
- The menu shows how many notes are new since you last looked. Replies tell the note's writer in their inbox when they're on the committee or an Advisor (club members and event crew have no inbox).

**Split bills** (under **Claims**, and in the menu for club members) are for things bought together while preparing: a shared lunch, a shop run. They're debts between people, not the club's money.
- The person who paid presses **Split a bill**: what it was, the date, the activity (if any), and who was in it (the committee, Advisors, the event's crew, club members, or anyone by name and sign-in email). Split it **equally**, **by amounts** (they must add up to the total), or **by item**: tick who shared each item; a service charge or tax is shared in proportion. The cents always add up. **Read the receipt** fills in the shop, the date, the total and the items on the phone, as for claims.
- Each person sees their share and presses **I've paid** after paying the payer back; the payer presses **Received** (or **Everyone has paid**). When all are received, the bill is settled.
- Only the payer and the people in the bill can see it. If part of it was the club's, **Claim the club's part** starts a claim with it filled in.

**Cash advances** (under **Claims**) are for cash someone took for the club before it was recorded: from the cash box, the bank, or given by the Treasurer.
- The **Treasurer** (or an Advisor) presses **Record cash taken**: who has it, how much, from which cash or bank account, the date, what it's for and the activity. It's posted straight to the club accounts: Dr **1160 Cash advances to members**, Cr the cash or bank account.
- The person (a committee member or the event's crew) opens it and **hands in receipts**: each item and its amount, with receipt photos the phone reads as for claims. The Treasurer is told.
- The Treasurer presses **Settle**: the spending is posted (held in 1150 for the activity until the activity is posted, as for claims, or to club expense accounts), the change returned goes back into cash, and 1160 is cleared. If they spent more than they took, the extra is paid to them. Settling part of it leaves the rest open. An advance with no settlement can be **voided** (its journal entry is voided with it).
- Open advances over 14 days are flagged; **Record** prints the advance, what was spent and the settlements. Each activity's page shows its cash advances.

## Event registration (since 6.0)

When the committee shares an event with members (the activity's **Members' page → Share with members**), tick **Take registrations** and set:
- **Fees:** members and non-members (RM; 0 = free), and **how they pay**: at the door, or online (give the payment details: they type their payment reference).
- **Places** (0 = no limit), **seats kept for members** (non-members can't take them), the **closing date**, **members' benefits and freebies** (e.g. *free T-shirt and snacks*), and **for club members only**.

**Club members** register on their **Events** page with one tap (their details come from the list); they see their benefits, places left, their **ticket code**, and what they owe; they can cancel while it's open. **Non-members** register on a **public page** (the link or QR from the registration list, for posters): name, student ID, email, phone, college or organisation, the payment reference when paying online, and *I'd like to join the club too*; they get a ticket code to show at the door. Members' benefits are shown to them too.

**The registration list** (activity → Registrations → **Open the list**): everyone with their details, members and non-members, **To pay** and **Want to join** filters, search; **Mark paid**, **Here** (arrived), **Add to Club members** (for those who want to join), **Remove**; **Close registration** / **Open again**; **Non-members' link and QR**; **Spreadsheet**. The limit, the members' seats and members-only are enforced by the security rules (every registration adds to the event's counts in the same write).

## Phone app and notifications (since 5.0; members and the Student Hub layout since 5.2)

The Hub installs on a phone like an app (its own icon, full screen) and sends phone notifications:
- **Committee and Advisors:** everything in their Hub inbox (approvals, returns, decisions, handovers…), and a **morning reminder** when something is still unread.
- **Club members** (members' pages): when the club shares a new event, AGM notice, minutes or accounts (if the sharer leaves *Send a phone notification to club members* ticked), and a **reminder the day before** an event or general meeting.

**Each person, once:**
- **Press Install** (top bar on phones, the menu on computers, the sign-in screen, the dashboard or members' Home). On Android and on computers with Chrome or Edge it opens the browser's Install dialog; on an iPhone it shows the two taps (Share → **Add to Home Screen**, Safari, iOS 16.4 or later). If the Hub was opened inside WhatsApp, Instagram or similar, it says to open it in Chrome or Safari first: those in-app browsers can't install apps.
- Open **MPAC Hub** from the new icon and sign in; tap **Turn on notifications** (banner, members' Home, or Account) → Allow. iPhones only get notifications in the installed app.
- **Account** shows this phone's switches (committee: *Everything in your Hub inbox*, *A morning reminder when something is unread*; club members: *New events, AGM notices, minutes and accounts*, *A reminder the day before an event*) and **Turn off on this device**. Signing out also stops them on that phone.

**If Chrome says “No supplied icon is at least 144 pixels square…” (DevTools → Application → Manifest → Installability) or the Install button says Chrome isn't ready although every app file is on the site:** up to 6.3 the site told browsers to keep the icons for a week, so a browser that looked for them before they were uploaded kept the “not found” answer. 6.4 gives the icons new addresses (`?v=64`) and no longer keeps them. Deploy 6.4's `manifest.webmanifest`, `sw.js`, `index.html` and `vercel.json`, then reload the Hub.

**If a phone says “This app cannot be installed”:** the website is missing the app's files (`manifest.webmanifest`, `sw.js`, `icons/`), usually because only `index.html` was uploaded. On Vercel a missing file often comes back as the Hub's own page, so it can look present. **Club settings → Phone notifications → Check the app files** (since 6.1) lists each file as on the site or not, whether the background script runs, and whether this browser offers to install. Deploy everything from GitHub (the whole `mpac-hub.zip`). Once the files are there, the Hub's **Install** button opens Chrome's own install box on Android; tap **Install** in it (Chrome and Android always ask for that one confirmation; no website can skip it). Since 6.3, if Chrome isn't ready yet when you press the button (just after the page opens), the button shows *Getting ready…* for a few seconds and opens Chrome's install box as soon as Chrome is ready; only if it still isn't (after pressing Cancel in Chrome's box, or if the Hub is already installed) do the steps appear, with **Reload and try again**.

**Setting it up, once (an Advisor)** (the same layout as the Student Hub: `api/_lib.js`, `api/push.js`, `api/daily.js`):
1. **Firebase** → Project settings → **Cloud Messaging** → Web Push certificates → **Generate key pair**. Copy the key.
2. **Hub** → Club settings → **Phone notifications**: paste the key, tick *Send phone notifications*, **Save**.
3. **Firebase** → Project settings → **Service accounts** → **Generate new private key** (a JSON file). Never put it in GitHub or in the Hub's files.
4. **Vercel** → the project → Settings → **Environment Variables**: `FIREBASE_SERVICE_ACCOUNT` = the whole JSON file (or the same JSON as base64), and `CRON_SECRET` = any long random text (for the morning reminder). Save.
5. **Deploy from GitHub** (not `index.html` alone): `package.json`, `api/` (the sender) and `public/` (`index.html`, `manifest.webmanifest`, `sw.js`, `icons/`). `vercel.json` runs `/api/daily` every day at 01:00 UTC (9:00 in Malaysia).
6. **Publish `firestore.rules`** (5.2: `pushDevices` replaces `pushTokens`; phones signed up in 5.0–5.1 move over by themselves).
7. Club settings → Phone notifications → **Check the setup**: says whether the sender has its key, the web push key, the switch and `CRON_SECRET`, and how many phones are signed up. **Daily reminder: who would get it** is a dry run; **Send it now** sends today's.
8. On your phone: install, turn on notifications, then **Account → Send me a test**.

If the check says the sender didn't answer: deploy from GitHub (step 5). If it has no key: step 4, then redeploy. If everything is set but nothing arrives: in Google Cloud for the project, make sure the **Firebase Cloud Messaging API** is enabled.

**How it works:** each phone is a `pushDevices` record (its owner's uid, email, role, token, switches); only its owner reads or writes it. When the Hub writes inbox notifications it asks `POST /api/push` `{ type: 'inbox', ids }` with the writer's sign-in; the sender sends each only if it exists, the caller wrote it, it is under ten minutes old and wasn't sent before (nobody gets one for their own action). Sharing with members asks `{ type: 'post', post }`; the sender checks the caller may share that kind and sends at most once an hour per post. Messages are data only (title, body, link); the Hub's `sw.js` shows them, and tapping opens the page they are about. The lock screen shows the title and first line, so the Hub keeps those short. The installed app also opens the last copy of the Hub when the phone is offline.

## Changing an approved document (since 7.2)

An approved proposal, report or minutes is **locked**. Only an **Advisor** can open it for changes: **Allow changes** on the document's page, with what should change (and, for a proposal or report, whether Part C changes too, which sends it back to the Treasurer). It goes back to the Secretary as **Open for changes**; its sign-offs are cleared, so nothing prints as approved meanwhile; and it must go through **the whole approval again**: Submit → the President or Vice President → an Advisor. The earlier approval is kept (*Opened for changes once after approval* on the page), and the copies already saved to Drive stay as they are; the next approval adds the next version. Notices keep their own **Revise**.

**Signed copies (7.2):** the **President** and **Vice President** can now save the PDF, **add the signed copy** and paste a link on an approved document, like the Secretary, the meeting's writer and the Advisors. (Their Google account needs access to the club's documents folder in Drive.)

## Printed documents fit their pages (since 6.1; fixed boxes, flexible text since 6.6)

The **boxes keep the form's sizes** (Purpose, Expected Outcome, Additional Comments and the other fixed boxes never shrink). When the text in a box is too long for it, **that box's text gets smaller until it fits the box**, like an auto-size field in a PDF form, down to 8 pt; if the page still runs onto the next one, the smallest size comes down to 6 pt (and the box grows a little past its size only when its text can't fit even then). Everything else keeps the normal 10.5 pt. Only if a page still can't fit do the SDGs move to a page of their own (*Expected Outcome (continued)*), as a last resort. The page is measured the way the Hub's PDF maker cuts pages, so Drive PDFs and printing match.

**One font everywhere (6.6):** printouts and PDFs use **Arimo**, a free font with exactly Arial's letter widths, so a phone's own font (for example a handwriting font chosen in the phone's settings) no longer replaces Arial, and a PDF made on a phone looks and fits the same as on a computer. It loads from Google Fonts; offline, Arial or the device's font is used.

Very long text in a box ends up small (the Miaohui 2027 Purpose prints at about 6.5 pt). To keep it larger, shorten it (for example, put game rules in an attachment).

## Linking documents to their activity or meeting (since 5.4)

A notice, minutes, proposal or report shows on its meeting or activity only when it is **linked** to it. Before 5.4 the New document dialog listed only activities being planned or after, so a proposal for an activity still *Approved · needs a director* was created "Not linked", and the committee didn't see it when they opened the activity. Now:
- **New document** lists every approved activity (and past records).
- A document's page says what it is for, with **Link to an activity / a meeting** (or **Change**). The Secretary can do this while the document is a draft or returned; Advisors at any time. The activity or meeting with the same date (or a matching name) is suggested.
- An activity with no proposal (or report) yet shows **Link one** when there's a document of that type not linked anywhere.
- The **Documents** page lists the documents that aren't linked, with **Link**.

To fix ones made before 5.4: open Documents, and link each one listed under "documents aren't linked".

## Posters: more designs, and Edit in Canva (since 5.3)

The poster maker (an activity's Publicity tab → Design the poster) now has:
- **Sizes:** A4 portrait, Square, Story and **Instagram post** (1080 × 1350, 4:5).
- **Templates:** Gradient bold, Photo top, Minimal light, Retro stripes and **Stage spotlight** (a dark stage with two spotlights).
- **Colours:** **MPAC Hub** (the app's purple and pink) besides the other themes and a custom colour.
- **The club's mark:** the Hub's music note before *MPAC · ViTrox College* on every template.
- **Edit in Canva:** downloads the poster, the **background only** (the design without words or QR code, to type your own text in Canva), the **QR code**, and copies the poster's words; then Canva → Create a design → Custom size (the poster's size in px) → upload and finish. Works with free or Pro Canva accounts; no Canva link-up or API. (Canva can't edit words inside a picture: change them in the Hub first, or use the background.)

A full Canva link-up (club templates filled in automatically from each event) needs Canva Enterprise or Canva Campus for the developer and every user; see the notes in the project handoff.

## Proposals: collaboration and the SDGs (since 4.2; SDGs since 5.5)

- **In collaboration with.** A proposal's and a report's Part A have an *In collaboration with* field under *Club & Society*: type the other clubs and societies the activity is run with (e.g. *ViTrox College Dance Society*). It prints after the club's name: *ViTrox College Music & Performing Arts Club, in collaboration with …*. Leave it empty when the club runs the activity alone. A new report starts with its proposal's.
- **Sustainable Development Goals (SDGs)** (since 5.5; where they print since 5.6): the proposal has a card with the UN's 17 goals, each with what it means. The Secretary taps the goals the activity really serves (up to 4) and explains how for each. They print **inside Expected Outcome** (*Sustainable Development Goals (SDGs) this activity supports*), not as a section of Part A. The **report** starts with the proposal's goals and says what was achieved for each; they print **under Additional Comments** (*SDGs achieved*). When the goals don't fit on that page they go on a page of their own right after it, and the cell says *see the next page*. A proposal written with ESG (4.2–5.4) still prints its ESG until goals are chosen.

## Members' pages (since 4.0)

Anyone **active on the Club members list with an email** can open the Hub, press **Create an account** with that email, verify it, and sign in to their own pages. No fee is needed (none from 2026-2027), and members never see fee records.

- **Home:** the next events and general meetings, and the latest club records.
- **Events:** what the committee shares, with **I'm going** where it takes names; earlier events show *You checked in* where they did.
- **Club records:** notices of the AGM / EGM (date, venue, agenda), approved minutes and the accounts, each opening the copy on Drive.
- **My membership:** their details (as on the list), **their own QR** for the registration desk (*Save the picture*) and their check-ins.

They see only their own entry on the list and what the committee shares: never other members' details, never the committee's activities, meetings, documents or accounts. The only thing they can write is their own *I'm going*.

**Former committee members** (view only) get the members' pages too, under *Club member* in their menu (since 4.1): **Events** and **Club records** always; if they are also on the Club members list with the same email, **My membership** (their QR and check-ins) and **I'm going** as well. Everything else stays view only for them (and their handover notes).

**Sharing (committee):**
- **An event:** on the activity's overview, **Members' page → Share with members** (President, Vice President, Secretary, Publicity Exco, Advisors). Edit the title, date, times, venue and text; tick *Members can press I'm going*. The card shows how many are going, by name, with **List** to download. **Update** or **Stop sharing** at any time.
- **An AGM / EGM:** on the meeting page, **Members' page**: the **notice** and the **minutes** (Secretary, President, VP, Advisors; minutes need a link to the approved copy on Drive), and the **accounts** (Treasurer, Advisors; with a link).

**Who can sign in** is kept in step with the list automatically whenever the Secretary or an Advisor has the Hub open: the first time after deploying 4.0 it turns on sign-in for everyone with an email; someone marked as left loses access at once. The **Member sign-in** card on Club members shows how many can sign in and how many have no email. Someone who is also on an event committee sees their event committee page instead. Advisors **preview** a club member from a member's row (eye button), the Preview & launch page or the preview switcher.

## Former committee: edit rights, handover notes, preview (since 3.0)

- **Handover notes while view only.** Someone whose term has ended (view only) can still open **Handover** and write the notes for the position and term they served, save drafts and press **Ready to hand over**. Nothing else is writable for them. If the Hub has no position or term on record for them, an Advisor sets it first (Manage members).
- **Edit rights.** On the *Former committee* card, **Give edit rights** lets an Advisor give them committee access again in a position chosen (their old one by default), with a reason for the change history. The next time they open the Hub they work as that position, alongside whoever holds it now; the members list marks them *Term ended · edit rights* and they see a reminder at the top. **Back to view only** takes it away again (their view-only access stays).
- **Preview.** **Preview** on the card (or the *Former committee* tiles on Preview & launch, or the switcher in the preview banner) shows the Hub exactly as that former member sees it. Read only, like every preview.

## Academic calendar, timetables and club hours

**Importing more than one file (since 6.5):** when two or more files have weeks for the same programme, a **Which file to use** box asks which one that programme takes (the file added last is chosen at first), or **All of them, joined** (where they differ, you choose the label). A new file no longer joins an earlier one by itself. **Saving** asks how: **Add to the stored calendar** (the files' weeks go in; stored weeks the files don't cover, earlier or later, stay; where they overlap, the files win; semesters are numbered again; at most 160 weeks, the oldest dropped first) or **Replace** that programme's stored weeks with only the files' weeks. A programme none of the files covers always keeps its weeks.

- **Academic calendar (Advisors):** the *Academic calendar* page in the Advisor menu. Download each staff calendar Google Sheet as **.xlsx** and import it; press **Add another file** to add the next one (for example the Diploma calendar, then the UCSI one).
- **Calendars that come as a PDF** (such as the UCSI general programmes calendar) are imported as they are with the same button. The Hub reads the *Week · Date · Day* columns and the milestones written in the events: **Class Commencement**, **Class Ends**, **Study Week Begins / Ends** and **Final Examination Begins / Ends**, for long and short semesters alike. It counts the teaching weeks from Class Commencement and checks the count against the week numbers printed in the PDF (shown under the source; where they differ, the printed number is used). A month printed under the next year's title (December before January) is placed by its weekdays. Study days that run into the exam week make that week an exam week. A PDF goes to **UCSI** unless you choose otherwise, and a programme the import doesn't cover (say the Diploma, when you only add the UCSI PDF) **keeps its stored weeks**. A scanned PDF (a picture of the calendar) can't be read: use the spreadsheet then. The Hub lists every tab and column it found (**Files and tabs**) and suggests which programme each belongs to; change any of them with the drop-down. Only the week labels are kept (Week 1–14, study week, exam, semester break, no classes), never the sheet's events, and only signed-in committee members and Advisors can see them.
- **Cross-check:** where two sources cover the same week for one programme (two files, two tabs, or a UCSI tab's first columns against the Diploma calendar), the **Cross-check** card lists every week they disagree on and you pick the right label. Nothing is saved until you press Save.
- **Programmes (Diploma, UCSI):** each committee member's programme is set by an Advisor on **Manage Members** (a drop-down on each row, also in **Add member**); it is copied when they sign up. Members see their own programme's weeks; Advisors see both (chips such as *Dip Wk 6* and *UCSI Wk 4*). Someone with no programme set counts as the first programme (Diploma), and the Academic calendar page says how many.
- **Warnings, never bans:** dates show their week. Weeks 10–14, study week and the semester break: activities are not encouraged (a warning when saving), meetings are fine. In a **short semester** (8 teaching weeks or fewer, such as Oct–Dec) the busy weeks are **Weeks 6–7** instead. Exam week: a stronger warning for activities **and** meetings, which says to go ahead only if the Advisor has agreed. Activities and meetings are checked against **every programme someone on the committee follows**, and each warning names the programme. Pressing Save again always goes ahead. Near the end of semester the committee sees a slim banner and, once a week, a pop-up on the dashboard.
- **My timetable (committee):** tap half-hour boxes or add class times; only busy blocks are stored (no course names). When someone calls a meeting, **Who's free** shows each invitee as free / class / another meeting / club event and suggests common free times in the next two weeks. A to-do reminds everyone to update it each semester.
- **Google Calendar (since 12 Nov 2026 · 2):** on **My timetable**, each committee member can press **Connect Google Calendar**. Their browser asks Google only *when* they're busy on their main calendar for the next 6 weeks (never what the events are), and the Hub keeps just those busy times. **Who's free** shows them as *Busy in Google Calendar*, and **Suggest times** avoids them, together with class times, club meetings and events. **Sync now** refreshes them (the dashboard reminds them after 7 days); **Disconnect** removes them. Set-up: `docs/drive-setup.md`, part L.
- **Club hours:** about 3–5 hours of club time per committee member per week, counted automatically from meetings they're invited to, events they run or help with, and the hours estimated on Gantt tasks. Saving something that would push someone past 5 hours shows one warning naming who. Members see their own hours; the President, VP and Advisors see everyone's.

## Past records and the AGM (soft landing from 2026-2027)

- **Past records (Advisors; the Secretary for meetings):** add past activities and meetings (including AGMs) with links to their proposal, report, notice, minutes or photo folder. They show in Activities, Meetings and the Calendar with a *Past record* chip.
- **Same details as in the Hub (since 5 Nov 2026):** a past activity takes what a new activity has: *What happened*, **Objectives**, **For** (audience) and **Budget**. A past meeting takes its **Agenda** (paste it from the notice; numbers and bullets are taken off). So a report written later for a past activity starts from its objective, overview and photos link, as one planned in the Hub does; minutes written in the Hub for a past meeting follow its agenda; and its AGM or EGM record is kept item by item. The page shows the agenda (Add or Change).
- **Past evaluations:** Evaluations → *Earlier term*, for current members or name-only for people who have left (never published).
- **Accounts:** opening balances are one journal entry; earlier years' entries can be imported from a CSV file (Date, Ref, Memo, Account code, Debit, Credit), with every problem listed before anything is saved.
- **AGM / EGM record:** registration, attendance, quorum (one-half of active members, Art. 8.1.1, 8.2), then **the agenda, item by item**: what was presented or decided, the motions and votes under that item, and the election under its item (or in its own section). The agenda comes from the Hub notice, else the meeting's agenda; a past meeting without one can paste it in the record (or use the standard AGM/EGM agenda), and saving adds it to the past meeting too. Items can be added for anything raised on the day; a removed item's motions move to *Other motions*. The record keeps the agenda as it was recorded and says when it differs from the notice. A record saved before this keeps its motions and asks you to **Edit** to put them under their items. The Hub flags numbers that don't add up (more registered or attended than active members) but never blocks saving. **Voting:** for each motion the Secretary records the votes for, against and abstaining, cast by eligible members present, by ballot or show of hands, with no proxies (Art. 9.1.1, 9.2.4); a motion passes with more votes for than against, and on a tie the chair's casting vote decides (Art. 9.2.3: set that result by hand). The election is held position by position (Art. 10.2.4): enter each candidate's votes; most votes wins, a single candidate is elected unopposed, and on a tie you choose who the chair's casting vote went to. The Hub records the result; it isn't an online ballot. PDF of the results; attendees are names only. After the AGM an Advisor can press **Invite the elected committee**, which opens the committee import already filled in. After the meeting, only the Secretary and the Advisors can change the results.

## Venues and maps

Advisors keep a list of campus rooms and outside places (the *Venues* page in the Advisor menu). Planners pick a venue in the idea, event and meeting forms; the event and meeting pages then show the map with **Route**, **Google Maps** and **Waze**.

**Booking page (since 13 Nov 2026 · 2).** Each venue can have a link to its page in the college's booking system (edit the venue → *Booking page*, an https:// link). Its event and meeting cards, the Venues page and the venue picker then show **Booking page**, which opens it in a new tab.

**Free maps (since 5 Nov 2026 · 2).** The maps are OpenStreetMap maps, the way a driving app such as Lapan does it: no Google key, no billing, nothing to set up. The **club map** has the Hub's own pins for every saved venue, filters (*All*, *On campus*, *Outside*) and a details panel with the venue's tips. **Campus location:** an Advisor sets where the college is once (*Venues → Campus location*: tap the map, drag the pin or search for it), and every campus room without a pin of its own then gets its map and route there, so rooms don't each need a pin. To place a venue's own pin, edit it and tap the map, drag the pin, **search** for the place, or paste a Google Maps link or coordinates. **Route:** from the person's location (or a point they tap on the map, or a place they type, such as *Bukit Mertajam*) to the venue, drawn on the map with the time and distance by car or on foot; the Hub shows the **shortest** of the routes the route service offers. **Google Maps** and **Waze** then take over for turn-by-turn. If a computer can't tell where it is, the Hub tries once more and says what to turn on (on Windows: Settings → Privacy & security → Location). An outside place with only an address is found from the address (the Hub says to check it). A person's location is used only on their device to draw that route and is never saved. Times are without live traffic. Services: map tiles from OpenFreeMap, routes from OSRM, place search from Photon (all OpenStreetMap data, free, no key). A browser without WebGL shows the buttons without the map. Set-up: `docs/maps-setup.md`. Demo mode never contacts these services: it draws a sketch of the same pins.

**Campus map (since 4 Nov 2026).** Rooms on campus don't need Google: an Advisor adds a picture of the college's campus map or a floor plan under *Venues → Campus maps* (a photo, an image or a PDF, whose first page is used; up to 6, each with a tab), then edits each campus venue and **clicks where it is on the picture**. The club map then has two views: **On campus** shows the picture with the pins (zoom with + and −, **Full size** to open it big) and **Outside** shows the street map for outside places and the campus location. Events and meetings at a campus venue show the picture with that venue's pin; tap it to open it full size. A room placed on the campus map needs no map pin or address: its Route goes to the campus location, and the route pop-up links to where it is on the campus map. Campus venues not placed yet are listed for the Advisors under the club map. Pictures are made smaller in the browser to fit the Hub (up to 2000 pixels across, saved as WebP or JPEG), downloaded only when a page shows them, and kept in the browser until sign-out. They aren't in the backup file, so keep the originals. The demo shows a made-up campus and floor plan.

**Walking routes on the campus map (since 6 Nov 2026).** An Advisor draws the walkways on each campus map once (*Venues → Campus maps →* the footsteps button): **Draw paths** (tap along each corridor and path; tap a point or line already there to join them), **Start points** (named places people start from, such as *Main gate* or *Car park*), **Scale** (tap two points and type the real distance, so routes show metres and minutes) and **Fix** (move or remove points and lines; Undo). Then every room placed on that picture has **Walk here** (event and meeting cards, the club map, full size): the Hub finds the **shortest way along the walkways** from the chosen start point, draws it on the picture and shows the distance and walking time (about 75 m a minute). Draw paths through the doors and corridors people really use, so routes go through buildings rather than around them. A route stays on one picture: a room on a floor plan is routed from that plan's own start points. The street Route to a campus room ends at the campus location and links to the walk (*Then walk to … on the campus map*). Unsaved drawing is kept if the pop-up is closed by mistake. The demo has walkways on both made-up pictures.

## Club accounts

The Treasurer keeps a double-entry journal with a chart of accounts (codes 1000–5900, editable). From it the Hub builds the **journal, cashbook, general ledger, trial balance, statement of income and expenses, and statement of financial position**, each as a PDF. Entries are never deleted: a wrong entry is voided with a reason. The accounts are kept by the Treasurer (Art. 6.4). The **financial year runs from one AGM to the next** (Art. 11.1): it starts on the date of the last AGM held (in the Hub or added as a past record) and moves on by itself after the next one. An Advisor can set a later start on the accounts page, never one before the last AGM.

Two accounts hold money on its way: **1150 Claims paid, to post with their activity** (claims and cash-advance spending for an activity, until the activity is posted from its report) and **1160 Cash advances to members** (cash someone holds for the club until they account for it). A chart saved before 8.0 gets 1160 added the first time an advance is recorded.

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
- **Saved and shared on approval (since 6 Nov 2026).** When the Advisor approves minutes, a proposal or a report (or the Secretary issues a notice), the Hub saves the PDF to the documents folder straight away and shares it as **anyone with the link can view** (an option in Club settings). Google may ask the approver to sign in. The President, Vice President and Secretary are then told it's ready to send. If the approver's browser can't save it (Drive not connected, pop-up blocked), the card says so and **Save PDF to Drive** does it by hand.
- **Review and send** (the President, Vice President or Secretary; Advisors too): the email to **Student Affairs** (and any **More To** addresses), cc the **student representative**, any **More Cc** addresses and **every committee member**, with the club's message (*Dear Student Affairs, … As President of Music & Performing Arts Club, I am submitting our official minutes of … We have compiled all complete details—* the link *… Thanks & Best Regards,*) and the sender's **signature** (name, position | club, T / M / F / Email, ViTrox | Facebook | LinkedIn, the values line, the disclaimer and the last line). Everything can be changed before sending. **Send from the club email** opens Google's window: sign in to the **club's Google account** and the email goes out from it (Gmail, "send email" permission only). The Hub records who sent it, when, from which address and to how many people (not the addresses), shows **Sent** on the document, and tells the Advisors. **Open in Gmail** (in the club account) or **Email app** send it by hand instead. Others on the committee see **Email it** with the same email to send themselves.
- **Signatures (since 10 Nov 2026 · 2).** Each committee member and Advisor draws their signature once on their **Account** page (with a finger, a pen or the mouse), or uploads a photo of it signed in dark ink on white paper (the Hub takes the paper away and trims it). It then goes on their line of the printed document automatically when they sign off in the Hub: the notice's *Signed by* when it's issued, the minutes' and report's *Prepared by* when submitted, *Checked by* / *Verified by President* when the President or Vice President checks it, and *Approved by* / *Reviewed by Advisor* / the proposal's *Confirmed by Advisor* when the Advisor approves. The document page has a **Signatures** card showing each line; whoever owns a line can **Add my signature** (for documents signed off earlier, or a letter someone else issued for them), **Use my new signature** or **Remove** it. A signature only counts for the sign-off it was made for: after a return, withdrawal or revision the next sign-off puts a fresh one, and drafts never print one. If a signature is added after the Drive copy was saved, the card says to **Save the PDF again**. Without a saved signature everything works as before (sign the printed copy and use **Add signed copy**).
- **Club settings → Finished documents:** the Student Affairs email and greeting, **More To addresses** (others the email always goes to, e.g. other Student Affairs officers; since 11 Nov 2026), the student representative email(s), **More Cc addresses** (others always copied, e.g. the Advisors; up to 20 each, each address once), the club email, sharing, and the club's part of the signature (club line, phone, fax, links, values line, disclaimer, last line). The signature follows the club's format (since 13 Nov 2026 · 1): *Name  name in Chinese* / *Position | club* / *T: … | M: … | F: …* / *ViTrox | Facebook | LinkedIn*, then the values line, disclaimer and last line. The phone, fax and links start as ViTrox's (a blank one goes back to it). Each sender adds their own **name in Chinese** and **mobile** on their **Account** page, or straight in the **Review and send** pop-up (used for that email; *Save for next time* keeps them). Only they and the Advisors can see these. Set-up of the Gmail part: `docs/drive-setup.md`, part J.

Club settings → **Backup and export** (Advisors): **Download backup (JSON)** saves everything the Advisors can read in one file; **Download spreadsheets (CSV)** gives members, activities, meetings, the journal and an evaluations summary (no recommendations) for Excel. Do both at the end of each term and keep them somewhere private; notifications and personal timetables are left out.

## Passwords

**Forgot password?** is on the sign-in screen (Firebase emails a reset link). Signed-in people can **Change password** on the Account page; it asks for the current password first.

## Preview and publish

**Preview & Launch** lets an Advisor view the Hub as each position and as event crew. Preview is read-only. Until an Advisor presses **Publish**, members who sign in see "The Hub isn't open yet".

## Who can see what (data protection)

- Everyone must sign in with a verified email. Students can join only if invited (committee sheet or **Add member**); event crew only if a director added their email.
- Committee members see the club's activities, meetings, documents and accounts. Evaluations, the invite list and the change history are Advisor-only; a member reads only their own evaluation summary (averages and word counts, no Advisor names, no sentences).
- Venues and campus map pictures are read by committee members and Advisors, not by event crew.
- The list of club members (names, student IDs, emails) is read by committee members and Advisors only. The Secretary and the Advisors change it; the Treasurer can change only the fee record. Event crew and view-only former committee members can't read it. It keeps no phone numbers or addresses, and the registration list prints names only unless student IDs are asked for.
- A club member who signs in reads only their own entry on the list, what the committee shares with members, and their own check-ins (one by one, never the check-in session, which holds the QR code). They write only their own *I'm going*. Who may sign in (`memberAccess`) is written only by the Secretary's and Advisors' Hub.
- Check-in entries and sign-ups sent from a QR's public page can be created by anyone holding the current code, and by nobody else; only the committee reads check-ins, and only the Secretary and Advisors read sign-ups. A member's own QR holds no personal details.
- Event crew never read the activity record (feedback, decisions, budget, accounts, files). They read a separate slice with the event details, the shared plan and the event committee list.
- Notifications go only to committee members or the Advisors, and only they write them.
- The Brainstorm wall is read and written by the committee, the Advisors, club members and event crew (crew through a pass the rules check against their event every time). Each note and reply carries its writer's name and role, checked by the rules; a like adds or removes only your own name; only the President, Vice President and Advisors pin, set the topic and clear.
- A split bill is read only by its payer and the people in it (by sign-in email). Someone in it can only mark their own share as paid; only the payer changes anything else.
- An activity's chat is read by the committee, the Advisors, former committee members and that event's crew (the rules check the crew against the activity on every read), and written by all of them but the former committee, while the activity is going. Each message carries its writer's uid, name and real role, checked by the rules. The AI summary is written only by the Hub's server, never by a browser.
- **Reading documents:** a photo or scan is read on the device and never sent anywhere. Only the text, and only when the AI is set up, goes to the Hub's server and on to Groq to be sorted; nothing of it is kept. The server keeps one number per person per day (`aiUse`, for the limit of 60), which no browser can read or write. Only the committee and the Advisors use it.
- The event committee job list is read by the committee, the Advisors and former committee members; the Advisors, the President and the Vice President change it, and other committee members can only add one job at the end. Event crew see what their own job involves (saved with them on the event), not the list.
- Cash advances are read by the committee and the Advisors, and by the person holding one (their own only). Only the Treasurer and the Advisors record, settle or void them, always with their journal entry; settlements are only added, and advances are never deleted.
- The academic calendar keeps only week labels; timetables and Google Calendar busy times keep only busy blocks (no class or event names). Event crew can see neither.
- The poster photo never leaves the device unless the poster is saved to the club's posters folder on Drive.
- Handover notes are read only by the author, whoever holds that position now, and the Advisors; the Hub refuses notes that contain a password.
- A saved signature is read only by its owner. The copy put on a document is read by the committee and the Advisors, like the document, and only its owner can put it on their own line (the rules check it's exactly their saved signature). Demo mode uses made-up scribbles.
- The rules in `firebase/firestore.rules` enforce all of this; hiding a button is never the only protection.
- The Firebase config in the page is not a password: Firebase web keys only identify the project, and the rules decide what anyone can do.

## New term: carry over and handover

- **Carry over:** after the AGM, when an Advisor imports the new committee (with the AGM date as the term start), the Advisor overview shows **Unfinished from 2025-2026**: activities that aren't closed, and meetings still planned or without approved minutes, started before that date. For each one choose **Continue** (it stays open for the new committee, marked *From 2025-2026*; a director who left is replaced by someone you pick, and notice or minutes writers who left are replaced by the Secretary) or **Keep in 2025-2026** (it stays as it is, marked *Not continued*, with no more to-dos). Nothing is deleted, and **Undo** puts it back on the list. Plans, budgets, documents and checklists carry on where they stopped.
- **Handover notes:** every Exco has a **Handover** page. Before the AGM each outgoing holder prepares the handover for the next holder of their position and presses **Ready to hand over**. **Ongoing work** and **Contacts** are choices built from the Hub's records for that position: unfinished activities (all of them for the President and VP, otherwise the ones they proposed or direct), meetings not closed or coming up, documents not ready (Secretary), the poster text (Publicity), photos still missing (Multimedia), event accounts not posted and open balances (Treasurer), each event's checklist items and the AGM checklist items for the position, and their Gantt tasks; contacts are Student Affairs, the Advisors and the venues in use. Everything starts ticked with a suggested next step (**Next holder continues**, **I'll finish it before I go**, **For reference only**); untick what isn't needed, change the step and add a short note. Boxes below each part take anything the Hub doesn't track, and **Where things are kept** and **Tips** stay as written notes (no passwords, in notes too). The new holder sees the items grouped by next step, each with what the record says now (done, changed, or not finished yet) and a button to open it. After the new committee is in, the new holder reads them and presses **I've read it** (with any questions), which tells the author and the Advisors. The Advisors see every position's status and can prepare it with someone who left without doing it: this term's outgoing holder is chosen from the committee list, or **Someone else…** is typed.

## Each term

- **Manage Members → Import committee sheet** (columns *Position*, *Name*, *Email*; share the sheet as *Anyone with the link: Viewer*, or paste the cells). You see every change before it's saved, and people no longer on the sheet can be made **view only** (the default for a new term), removed, or left as they are.
- **The term each person served** (since 16 Nov 2026 · 1): on Manage Members, **Set terms** (or **Term** next to a person) chooses the term the people registered in the Hub served. The current term keeps them on the committee; an **earlier term** makes them former committee with **view-only access** for that term (they can look at the Hub and see their published evaluations, but change nothing). Evaluations of an earlier term can include them (**Someone in the Hub**), and they see the result under My evaluations once published.
- **Moving evaluations between terms** (since 16 Nov 2026 · 1): on Evaluations, **Move to another term** moves your own evaluations of the term shown (marks, comments, status and recommendation kept; attendance counted again) to another term. Each Advisor moves their own; a member the other Advisor also evaluated sees nothing until both have moved theirs.
- **One Advisor, two sign-in records**: the Hub counts an Advisor once even if their email has two records in `admins` (shown once on Manage Members, with a note; the extra record can be deleted in the Firebase console). Members' results no longer wait for a duplicate record.
- **Email notices** (since 13 Nov 2026 · 3): when a document or an activity idea is approved, reviewed (checked, verified, recommended) or returned, the people concerned get an email from the club's Google account: whoever prepared the document or proposed the idea, whoever checked it, the President, VP and Secretary, and the event director or the meeting's writers. Their bell notices go to the same people; Advisors keep their bell notices. Set-up once in **Club settings → Email notices**: copy the script into a new Apps Script project in the club's Google account, deploy it as a web app (*Execute as: Me*, *Who has access: Anyone*), paste its URL and press **Send a test email**. If the test says the Hub couldn't reach the script, press **Check the web app**: it must show `{"ok":true,…}` without asking anyone to sign in, so the deployment's *Who has access* must be **Anyone** (an organisation's Google account may not allow that: then use the club's own Gmail account). The script uses the decider's own Hub sign-in to check with Firestore that they really made that decision in the last 30 minutes, and only then emails the standard notice to those committee members, so it can't be used to send anything else.
- **Editing an idea** (since 13 Nov 2026 · 3): the proposer can edit their idea until the Advisor decides (editing one the President or VP already recommended sends it back to them for a fresh review), the President and VP can correct any idea before the Advisor decides, and the Advisors can edit it at any stage (except withdrawn). The proposer is told when someone else edits it.
- **Former committee, view only** (since 13 Nov 2026 · 2): on Manage Members, **View only** next to a member takes them off the committee (their position becomes vacant) but lets them keep signing in to look at the Hub: activities, meetings, documents, club accounts and their own handover notes. They can't change anything, and a banner says so. The *Former committee (view only)* list shows everyone with this access, with **Remove access**, and **Add someone** gives it to a person who has already left. Inviting them again puts them back on the committee. Get handover notes in first: once view only, they can't write them.
- **Club settings:** term label, constitution link, the Student Affairs template links, the Google Drive keys for photo uploads, the good-practice checklists, and **Backup and export**.
- **Each semester:** import the academic calendars again if the college changes them; check every new member's **programme** on Manage Members; remind the committee to update **My timetable**.
- **After recruitment:** **Club members → Open sign-up** (or **Import a list** with the sign-up sheet); add the people waiting; the Treasurer records the fees as they come in. Mark people who have left.
- **Before the AGM:** remind each Exco to write their handover notes (former members can still write theirs while view only). Check the list of club members is up to date, and on the day open **Check-in** (or print the **Registration list**).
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
- The list of club members holds up to 1,000 people, and one import reads up to 500. The Hub can't stop the same person being added twice under different details (no student ID or email in common): search before adding. Only the last term a fee was recorded for is kept per member; the money itself is entered in Club accounts as before.
- *I'm going* has no limit on numbers, and members can't see who else is going. A person who is on an event committee and also a club member sees only the event committee page.
- Self check-in by QR trusts the student ID that is typed. The QR changes every minute while it is on the screen (one code for a printed QR).
- The rules were checked with a rules simulator (319 scenarios, core) and two independent reviews (the second on 28 Oct, for the new parts), not yet on Google's emulator. Run the go-live checklist with test accounts before publishing, and **publish the new `firebase/firestore.rules`** before using the new pages: without them the calendar, timetables, checklists, posters, venues, AGM records, carry-over decisions, handover notes, document copies, AGM checklist ticks, follow-up meetings, closing meetings, members' evaluation summaries, campus maps, AGM records by agenda item and signatures can't be saved (and members can't read their evaluations).
- Hiding the other Advisor's marks is done by the Hub's pages: both Advisors can still read every evaluation in the database and in the backup file. Members can't: the rules give them only their own summary.
- The calendar import and the poster QR code load two small libraries (SheetJS, qrcode) from cdnjs when first used.
- Maps use free community services (OpenFreeMap tiles, OSRM routes, Photon search) with fair-use limits and no guarantee; a club Hub is far below them. If one is down, the Google Maps and Waze buttons still work. Route times are without live traffic. The map library (MapLibre GL JS) loads from jsDelivr when a map is first shown. **From my location** needs `geolocation=(self)` in `vercel.json` (already set).
- Google Drive upload was tested in demo mode only; try one upload after setting it up.
- Google Calendar busy times were tested in demo mode and against a stand-in for Google's answer; connect one calendar after setting it up. They only refresh when the member presses **Sync** (a website can't open Google's window by itself), so they can be up to a week old; the main calendar only (other calendars and events marked *Free* don't count).
- Sending from the club email was tested in demo mode only (Google simulated); send one test email to yourself after setting it up. It needs the Gmail API and the **gmail.send** permission on the Hub's Google sign-in: fine while the app is in *Testing* with the club account as a test user (a test user signs in again every 7 days); publishing the app to everyone needs Google's review for that permission. The club account's own Gmail limits apply (about 500 recipients a day for a free Gmail account).
- Sharing as "anyone with the link" can be blocked by the Drive owner's organisation; the Hub then says so, and the copy is shared in Drive by hand.
- An e-signature in the Hub is a picture of the person's signature placed by their own sign-off; it is not a certified digital signature. If Student Affairs needs a wet signature or a stamp, print, sign and use **Add signed copy**.
- The PDF saved to Drive is drawn from the print layout as images, so its text can't be selected or searched; for a text PDF use **Preview & PDF → Save as PDF**. The PDF maker (html2canvas, jsPDF) loads from cdnjs the first time it's used.

## Version numbers

Since 16 Nov 2026 the Hub's version is **MAJOR.MINOR · the date of the build**, for example *3.0 · 16 Nov 2026*. It is `HUB_VERSION` in `src/js/1-core.js` and shows on the sign-in screen and at the bottom of the menu.

- **MAJOR** goes up when the Hub gains a new part (3.0 = Club members with QR codes, 4.0 = members' pages, 5.0 = phone app and notifications, 6.0 = event registration, 7.0 = claims, 8.0 = Brainstorm wall, split bills and cash advances, 9.0 = activity chats), and MINOR goes back to 0. 6.1: pages fit themselves; app-file check. 6.2: fit as the PDF maker measures. 6.3: Install waits for Chrome. 6.4: icons fetched afresh. 6.5: calendar files: choose which, add or replace. 6.6: fixed boxes, text fits each box; one font. 7.0: claims. 7.1: reading receipts and invoices. 7.2: Allow changes on approved documents; President and VP add signed copies; PDFs fixed. 8.0: Brainstorm wall, split bills, cash advances; claims' notifications fixed. 9.0: Activity chats with AI summaries (Groq). 9.1: Read a document (photos, scans, PDF, Word, Excel into the forms); event committee jobs with scopes and usual tasks. 5.1 added the Install button; 5.2 members' notifications and the Student Hub sender layout; 5.3 poster designs and Edit in Canva; 5.4 linking documents to activities; 5.5 the 17 SDGs in proposals; 5.6 SDGs in Expected Outcome and the report's Additional Comments. 4.1 gave former committee members the members' pages.
- **MINOR** goes up for every other update: improvements and fixes to what is already there (3.1, 3.2, …).
- Before 3.0 the label was the date and a count for the day (*16 Nov 2026 · 1*). Those builds are the 2.x line: `docs/CHANGELOG.md` lists every version with its old label.
- One number per build: start every update from the newest files, so two builds never carry the same number.

## Tests

The tests open the Hub in demo mode in a real browser (Chromium through Playwright) and click through every role and page at desktop and phone widths. From the repository root:

```
cd tests && npm install && npx playwright install chromium && cd ..
OUT=dist python3 build.py          # a test build in dist/ (not committed)
DIST=dist node tests/smoke.mjs     # every person, every page
DIST=dist node tests/flow-test.mjs # the whole activity and meeting flow
```

The others (`const-test`, `cal-test`, `calpdf-test`, `cmap-test`, `walk-test`, `agenda-test`, `docsend-test`, `signer-test`, `esig-test`, `gcal-test`, `agmmin-test`, `agmsign-test`, `formers-test`, `venbook-test`, `mail-test`, `ideaedit-test`, `evterm-test`, `minfmt-test`, `ho-test`, `prog-test`, `chk-test`, `rec-test`, `ven-test`, `map-test`, `term-test`, `docs-test`, `agm-test`, `meetopen-test`, `docstatus-test`, `accounts-test`, `evals-test`, `drive-test`, `gkeys-test`, `clm-test`, `clq-test`, `fmedit-test`, `mp-test`, `docesg-test`, `pwa-test`, `doclink-test`, `er-test`, `calfiles-test`, `cx-test`, `cxread-test`, `reopen-test`, `c80-test`, `chat-test`, `chat-summary-api-test`, `docread-test`, `doc-read-api-test`, `deploy-rules-test`, `push-api-test` (no browser: `node tests/push-api-test.mjs`; covers `api/push.js` and `api/daily.js`)) run the same way. `docs-test` uses the two PDF libraries that `npm install` puts in `tests/node_modules` (or `LIBS=folder`); without them its PDF checks are skipped. `calpdf-test` prints its own made-up calendars to PDF and reads them with pdf.js from `tests/node_modules` (skipped without it). `map-test` and `cmap-test` run the real map library (MapLibre GL JS 5.24.0 from `tests/node_modules`, those checks skipped without it) with software WebGL and stand-ins for the route and search services, so they contact no map service; `cmap-test` makes its own pictures and a PDF (pdf.js from `tests/node_modules`, those checks skipped without it). `docread-test` reads a Word file, a spreadsheet and a PDF it makes itself, with JSZip, SheetJS and pdf.js from `tests/node_modules` (each part skipped without them), and a photo through a stand-in for the text reader. To use a browser you already have, set `CHROMIUM=/path/to/chrome`. The calendar import test also needs the staff calendar and its expected weeks, which are never in this repository: keep them in a `private/` folder (left out by `.gitignore`) or point `CAL_XLSX` and `CAL_EXPECT` (and, for a PDF calendar, `CAL_PDF` and `CAL_PDF_EXPECT`) at them. Without them that part is skipped.
