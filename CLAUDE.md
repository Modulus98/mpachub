# MPAC Hub — guide for Claude (and Agent 5)

The MPAC Hub is the web app of the ViTrox College Music & Performing Arts Club. It is owned by Modulus (Teow Boon Keong,
lecturer and club Advisor). It's a single page built from `src/`, served by Vercel from `public/`, with Firebase
Authentication and Cloud Firestore (project `mpachub`) and two Vercel functions in `api/`. Read `docs/DESIGN.md` before
changing code: it has the data model, the module map and the extension hooks.

## Build and test
- **Never edit `public/index.html` or `firebase/firestore.rules` by hand.** Change `src/` (`src/js/*.js`, `src/css/*.css`,
  `src/rules/*.rules`, joined in filename order), then `python3 build.py`. Commit the source **and** both built files:
  Vercel serves the committed `public/index.html` (no build step), and the checks fail if they don't match the source.
- Test build: `OUT=dist python3 build.py`. Browser tests open `dist/index.html?demo` (made-up data, nothing saved):
  `cd tests && npm install && cd ..`, then `DIST=dist node tests/<name>.mjs`. With a ready Chromium, set
  `CHROMIUM=/path/to/chromium` (in Claude's cloud workspace: `/opt/pw-browsers/chromium`, and install with
  `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install`). Server tests need no browser: `node tests/push-api-test.mjs`,
  `node tests/chat-summary-api-test.mjs`, `node tests/doc-read-api-test.mjs`, `node tests/deploy-rules-test.mjs`.
- Run **every** test file before opening a pull request (`ls tests/*.mjs`, except `shots-v2.mjs`; two at a time is fine,
  `flow-test` alone, as it is timing-sensitive). Every new feature gets its own test file, at 1360 px and 390 px.
- The Firestore emulator can't be downloaded in Claude's workspace, so rules are checked by reading them: balanced
  brackets, no duplicate or undefined functions, every new helper defined once, and a test that greps the key conditions.

## How the code is organised
- Hooks (`HOOKS` in `1-core.js`): `views`, `nav`, `watch`, `data`, `seed`, `actCards`, `afterRender`, `settingsCards`,
  `dashCards`, … New parts are new files that push to hooks; avoid editing the core.
- Handlers: `data-act` → `ACTS`, `data-form` → `FORMS(form, fd, btn)`, `data-change` → `CHANGES`. `render()` replaces
  `#app`: anything typed must live in state (`S.…`) to survive live updates. Escape every user value with `esc()`.
- Each module has its own short prefix (`cx` claims, `wl` wall, `sb` split bills, `adv` advances, `cht` chats …): check
  a new prefix isn't used (`grep -rn "function <prefix>" src/js`).
- Demo data comes from `HOOKS.seed`. Demo people: `demo-adv1`, `demo-adv2` (Advisors), `demo-pres`, `demo-vp`, `demo-sec`,
  `demo-tre`, `demo-pub`, `demo-mm`, `demo-pr`, `demo-crew` (event crew), `demo-cm` (club member), `demo-old` (former).
- The demo never applies the security rules, so a change that works in the demo can still be refused on the live Hub.
  For every new write, check the rule that allows it, including the notifications it sends (`70-notifications.rules`
  lists the views a notification may open; only committee members and Advisors write notifications).

## Rules for changes
- Keep what works working; change only what the request needs. Security rules must stay **backward compatible** with the
  live page (they are published a minute before or after the page goes live, and older open tabs keep running).
- Plain, short British/Malaysian English in the interface and docs; no emoji. Mobile first: no sideways scroll at 390 px.
- **Never** put secrets in the repository: no Firebase service account key, no Groq key, no passwords. Keys live in
  Vercel environment variables (`FIREBASE_SERVICE_ACCOUNT`, `GROQ_API_KEY`, `CRON_SECRET`) and GitHub variables.
- Never put students' personal data (names with student IDs, emails, phone numbers) in issues, pull requests, commit
  messages or test data. Demo data is made up.
- **Version** (`HUB_VERSION` in `src/js/1-core.js`, shown on the sign-in screen): `MAJOR.MINOR · D Mon YYYY`. MAJOR goes up
  when the Hub gains a new part (a new page or menu item), and MINOR goes back to 0; otherwise MINOR goes up. A fix-only
  change is a minor update.
- Every update has a **version statement**, in `docs/CHANGELOG.md` and in the pull request: the heading
  `## X.Y · D Mon YYYY — Title (minor update|major update)`, then **New**, **Improved**, **Fixed** (only those that apply)
  and **To deploy** (say whether `firestore.rules` changed, any new Vercel variable, any one-time set-up).
- Update the docs with the code: `README.md` (what people can do, who can see what, tests list), `docs/DESIGN.md` (data
  and modules), `docs/rules-review.md` (every rule change), `docs/CHANGELOG.md`.

## Deploying (Modulus approves every change)
- Work on a branch and open a pull request into `main`. **Never push to `main`, never merge, never force-push.**
- Vercel builds a preview of each pull request; the Hub's sign-in won't work on preview addresses, so tell Modulus to add
  `?demo` to try it. Merging deploys the site.
- When a merge changes `firebase/firestore.rules`, the GitHub Action **Publish Firestore rules**
  (`.github/workflows/rules.yml`) publishes them to `mpachub` without any stored key (Workload Identity Federation; set-up
  in `docs/agent-setup.md`). If that action isn't set up yet, the pull request must say "publish firestore.rules by hand".

## Agent 5's run (every three days)
1. **Get ready.** `git fetch`; read this file, `docs/CHANGELOG.md` (top) and `docs/agent-setup.md`. Create the labels if
   missing (`gh label create … --force`): `hub-request`, `bug`, `agent-question`, `agent-working`, `agent`.
2. **Answers first.** For open issues and pull requests labelled `agent-question`: if Modulus has replied since the
   question, remove the label and carry on with that work (it goes before anything new).
3. **Review comments.** For open pull requests labelled `agent`: if Modulus left review comments or asked for changes,
   make them on the same branch, test again, reply to each comment, and stop there for this run.
4. **Not too many waiting.** If two or more `agent` pull requests are still waiting for Modulus, start nothing new: send
   a push notification "Agent 5: 2 updates are waiting for your review" and finish.
5. **Pick one piece of work**, in this order:
   a. `main` is broken: build it and run every test; a failure, or a mismatch between the source and the built files,
      is fixed first.
   b. The oldest open issue labelled `bug`.
   c. The oldest open issue labelled `hub-request` (or any open issue by Modulus without a label).
   d. Otherwise one suggestion from `docs/BACKLOG.md` (top first; skip any marked *asked to wait*). Say in the pull
      request that it's Agent 5's suggestion, not a request.
   One piece of work per run. A request too big for one run is split: build the first useful part and list the rest.
6. **Ask when it matters.** If the request is unclear, contradicts itself, or a wrong guess would be costly to undo
   (data that would be lost or moved, who may see what, anything that costs money, changing how an approval flow
   works), ask instead of guessing: comment on the issue with 1–3 short questions, each with the option you'd choose,
   add `agent-question`, send a push notification "Agent 5 has a question on #N: …", and finish. For small choices,
   pick the sensible default and say so in the pull request.
7. **Build it** on a branch `agent/<issue number or slug>`: label the issue `agent-working`; follow the rules above;
   catch real usability or data-integrity problems as you go (and fix them, or note them); look at the new pages in
   screenshots at 1360 px and 390 px.
8. **Test**: the new test file plus every existing test, the server tests, and the rules checks. Never open a pull
   request with a failing test; if you can't make it pass, open a draft pull request that says what's wrong.
9. **Open the pull request** (label `agent`; "Closes #N" for a request): the version statement; what to try in the
   preview (with `?demo`, which demo person, where to click); whether the rules change and what they allow; anything
   Modulus must do (a Vercel variable, a one-time set-up); what you chose by default; the test results (files and counts).
10. **Report**: one push notification under 200 characters ("Agent 5: 9.1 ready for review – Equipment loans (PR #12)"),
    and a final message of two or three lines.

Allowed side effects in a run: branches, commits and pull requests on this repository, comments and labels on its issues
and pull requests, one push notification, and the report on the Agentic Office page. Nothing else: no merging, no
repository settings, secrets or variables, no Vercel, Firebase or Google Cloud console, no emails.
