# MPAC Hub (version 2)

One web page for the ViTrox College Music & Performing Arts Club: activity ideas and approvals, event planning, meetings, Student Affairs documents, club accounts, photos and videos, and the Advisor's evaluations. It runs on **Firebase Authentication (Email/Password)** and **Cloud Firestore** in the Firebase project **`mpachub`** (the config is already in `index.html`).

Version 2 replaces `secretary.html` and `advisor.html`. Documents saved in those offline pages stay in the browser that made them.

## Files

| File | Where it goes |
|---|---|
| `index.html` | **Vercel.** The whole Hub. The configuration block is at the top of the script (`MPAC HUB — CONFIGURATION`). |
| `vercel.json` | **Vercel**, next to `index.html`. Security headers (no framing, no MIME sniffing, strict referrer) and no caching of the page, so updates show at once. |
| `firestore.rules` | **Firebase console**, not Vercel: Firestore → Rules → paste → **Publish**. Publish again whenever this file changes. |
| `drive-setup.md` | Optional: Google Drive upload for photos and videos (also the *Part 2* tab of the setup guide). The three Google values go into **Club settings** in the Hub, not into `index.html`. |
| `README.md` | This file. |

Setup steps, a go-live checklist and troubleshooting are in the **MPAC Hub — Firebase Setup Guide** doc.

## Deploy to Vercel

1. Put `index.html` and `vercel.json` in one folder (the *vercel* zip already has just these two).
2. In Vercel, open the Hub's project → **Deployments**, and drag the folder in (or push it to the project's Git repository). A new project works too: **Add New → Project**, framework preset **Other**, no build command.
3. In Firebase (**mpachub**) → **Authentication → Settings → Authorized domains**, add the Vercel address without `https://`, for example `mpac-hub.vercel.app`.
4. Open the site. You should see **Sign in / Create an account**. Add `?demo` to the address to see the sample data instead.

If the old `secretary.html` or `advisor.html` on that site still holds work, press **Back up everything** in them first, or keep those two files in the upload: a new deployment replaces the whole folder.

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
| Arjun Nair | Public Relation Exco |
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
| **Public Relation Exco** | Proposes ideas, sees the club's work, tasks they're given. |
| **Event crew** (helpers added by email to one event) | See only that event's shared Gantt chart and itinerary, and tick off their own tasks. |

Every committee member can propose an idea. Each person's dashboard lists what is waiting for them.

## Activity flow

1. **Idea:** a committee member proposes it. The President and VP are told.
2. **Review:** the President or VP recommends it to the Advisor or rejects it. A rejection tells the proposer (in the Hub, with an email draft offered); they can edit and resubmit.
3. **Advisor decides:** approve or reject. The proposer is told either way.
4. **Director:** the President or VP assigns the event director; the Advisor approves the choice (or sends it back).
5. **Planning** opens for:
   - **Director, President, VP:** Gantt chart (with a "typical plan" starter), brief and detailed itinerary, event committee (add anyone by email). Pressing **Share** makes the plan visible to the event committee.
   - **Secretary:** the proposal.
   - **Treasurer:** the budget (Part C).
   - **Publicity / Multimedia:** poster and advertisement text, with a poster preview.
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

## Club accounts

The Treasurer keeps a double-entry journal with a chart of accounts (codes 1000–5900, editable). From it the Hub builds the **journal, cashbook, general ledger, trial balance, statement of income and expenses, and statement of financial position**, each as a PDF. Entries are never deleted: a wrong entry is voided with a reason. The financial year start (Art. 11.1) is set on the accounts page.

## Evaluations

Only the Advisors see evaluations. Each member is rated 1–5 on editable items, with attendance taken from the minutes. An evaluation goes draft → final → published; publishing tells the member, who sees their copy **without** the Advisor's recommendation (that part is stored separately and never sent to them). Term summary as a PDF.

## Preview and publish

**Preview & Launch** lets an Advisor view the Hub as each position and as event crew. Preview is read-only. Until an Advisor presses **Publish**, members who sign in see "The Hub isn't open yet".

## Who can see what (data protection)

- Everyone must sign in with a verified email. Students can join only if invited (committee sheet or **Add member**); event crew only if a director added their email.
- Committee members see the club's activities, meetings, documents and accounts. Evaluations, the invite list and the change history are Advisor-only.
- Event crew never read the activity record (feedback, decisions, budget, accounts, files). They read a separate slice with the event details, the shared plan and the event committee list.
- Notifications go only to committee members or the Advisors.
- The rules in `firestore.rules` enforce all of this; hiding a button is never the only protection.
- The Firebase config in `index.html` is not a password: Firebase web keys only identify the project, and the rules decide what anyone can do.

## Each term

- **Manage Members → Import committee sheet** (columns *Position*, *Name*, *Email*; share the sheet as *Anyone with the link: Viewer*, or paste the cells). You see every change before it's saved, and people no longer on the sheet can be removed.
- **Club settings:** term label, constitution link, the Student Affairs template links, and the Google Drive keys for photo uploads.
- Changing a position or removing someone asks for a reason, kept in the change history (Art. 15.3).

## Changing the Advisors

Edit `ADMIN_EMAILS` and `ADMIN_NAMES` at the top of `index.html` and `adminEmails()` near the top of `firestore.rules`, publish both, then delete the old Advisor's document in Firestore → Data → `admins`.

## Limits

- Notifications are in the Hub only (no email), apart from the email draft offered after a rejection.
- An event committee can have up to 48 people.
- The rules were checked with a rules simulator (319 scenarios) and an independent review, not yet on Google's emulator. Run the go-live checklist with test accounts before publishing.
- Google Drive upload was tested in demo mode only; try one upload after setting it up.
