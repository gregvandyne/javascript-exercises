# Post-deploy smoke test

A short Playwright run that drives the 5 core journeys against a real, deployed site: staging after every deploy,
production every night. It is separate from the e2e tests (`playwright.config.js`, `tests/e2e/`), which start their own
local server with a mock Builder. This one only needs an address.

- Tests: `tests/smoke/` (one file per journey), config `playwright.smoke.config.js`.
- Workflow: `.github/workflows/smoke.yml`.
- Test accounts on staging: `server/services/smoke-seed.js` (opt-in, refuses production).
- Staging is never indexed: `STAGING=1` (`server/app.js`, `server/routes/seo.js`).

## What it checks

Each journey runs twice: on a desktop (1280 x 800) and on a phone (the iPhone 13's size and touch, in Chromium). Every
step saves a screenshot in `test-results/` (a failure also keeps a screenshot; no traces, which would record the typed passwords). Timeouts are generous and
each test gets one retry, so a cold start on a sleeping host doesn't fail the run.

| Journey | What it does | Cost and data |
|---|---|---|
| J1 Public pages | `/`, `/teachers`, `/teachers/live`, `/parents` and `/learn` answer 200 with no console errors; the main teacher button ("Start free trial" with paid plans on, else "Create a teacher account") is on the teacher pages; every demo video the pages name exists (a 1-byte request each); no horizontal scroll at 390 px. | Nothing is written. |
| J2 Teacher | Signs in as the smoke teacher, opens the smoke class, its Lessons, Progress (the gradebook, or the empty state's sample row) and Students tabs, then asks the Oomba chat "How is my class doing?" and needs an answer within 60 s. With no chat bubble (the teacher is not in `MANIPULATIVES_USERS`, or `COMPANION=0`), the chat part is skipped and the run says so. | One short AI answer. |
| J3 Assign and play | The teacher assigns the official game Arithmetic Lab (always on, also with `ARCADE` off) to the smoke class as a one-problem activity, "Smoke test addition" (12 + 13); later runs reuse that assignment. The student sees it in To do (or, once done in an earlier run, under the class's assigned games), opens it and answers the problem. The teacher's Progress for the assignment shows the student as started or done. | One activity and one assignment, made once, in the smoke class only. |
| J4 Live | The teacher opens a Brain Board for the class (from its Hub, where the Hub is on: docs/decisions.md "Live games start in the Hub") and gets a 7-digit join code; the student joins with it in their own browser; the teacher starts and ends it; the class's Progress lists it under Live games history. | Ready questions from the question bank, no AI. One live run per project per run, in the smoke class. |
| J5 Build (staging) | On every staging run (`SMOKE_BUILD=1`; the workflow sets it after each staging deploy and by hand unless build is "no"), once per run on the desktop layout, and never against production. The teacher asks the chat "Make a grade 4 game about regrouping in two-digit addition", picks A game students play / On their own devices / Hints when stuck, presses Build it and waits up to 8 minutes for the done card: "Version 1", the preview frame and Assign. Then it opens the new game and plays every problem (one wrong try first, which must get "Not yet" and no answer) to an end card with every problem right, with no page errors. | One real AI build per staging run: spends credits and makes a game in the smoke teacher's account. Never on the nightly production run. |
| J6 Board (staging) | With `SMOKE_BUILD=1` (every staging run), once per run on the desktop layout, never against production. The teacher asks the chat "Make a place value board for grade 2 with 4 practice tasks", answers whatever the ask card still asks (the tool, the grade, the topic, how many tasks), presses Make it on the plan card and waits up to 4 minutes for the done card ("Version", the preview of its tasks, each with its answer key). Then it opens the board and checks the saved board has answer boxes with keys, with no page errors. | One real AI draft per staging run: spends credits and makes a board in the smoke teacher's My boards. Never on the nightly production run. |
| J7 Worksheet (staging) | The same rules as J6. The teacher asks "A worksheet on area of rectangles for grade 4, 4 questions", answers the card (the units: cm), presses Make it and waits for the done card with its questions and their figures. Then it opens the worksheet and checks every question has its answer key (worked out by Figures), with no page errors. | One real AI draft per staging run: makes a worksheet in the smoke teacher's account. Never on the nightly production run. |

J5 to J7 count the chat's cards before they ask (earlier runs leave their cards in the chat history) and use only the
new ones; every wait polls a real condition, never a fixed sleep (`tests/smoke/make-in-chat.js` for J6 and J7).

The signed-in journeys (J2 to J7) need all of `SMOKE_TEACHER_USER`, `SMOKE_TEACHER_PASS`, `SMOKE_STUDENT_USER`,
`SMOKE_STUDENT_PASS` and `SMOKE_CLASS`. If any is missing they are skipped with a message naming what is missing; they
never fail for it.

The job summary of each run is a table of pass and fail per journey and project (`scripts/smoke-summary.js`), with the
notes (a skipped chat, a reused assignment) and the first line of any failure. The screenshots and the results JSON are the run's
`smoke-<target>-<run id>` artifact (never error-context.md or traces: they record what was typed, passwords included).

## What the owner sets up

### 1. The staging service on Render (`oomba-staging`)

Environment variables on the staging service (Render dashboard, the service, Environment). Mark the two passwords as
secret; choose them yourself, at least 12 characters (staff accounts are asked for 12 or more).

| Variable | Value |
|---|---|
| `STAGING` | `1` (every response gets `X-Robots-Tag: noindex, nofollow`, and robots.txt disallows everything) |
| `PUBLIC_URL` | `https://oomba-staging.onrender.com` |
| `SMOKE_SEED` | `1` (makes the test accounts at start-up; see below) |
| `SMOKE_TEACHER_USER` | `smoke_teacher` (the default) |
| `SMOKE_STUDENT_USER` | `smoke_student` (the default) |
| `SMOKE_CLASS` | `Smoke Test Class` (the default) |
| `SMOKE_TEACHER_PASS` | the teacher's password (secret) |
| `SMOKE_STUDENT_PASS` | the student's password (secret) |
| `MANIPULATIVES_USERS` | a list that includes `smoke_teacher` (comma separated, e.g. `smoke_teacher,MsJVD`), so the smoke teacher has the Teacher plan tools, Ask Oomba included |
| `ANTHROPIC_API_KEY` | needed for J2's chat answer and for J5; without it Oomba answers "resting" and J2 fails, unless the GitHub variable `SMOKE_ALLOW_AI_RESTING` is `1` |

The seeder (`server/services/smoke-seed.js`) runs from `scripts/seed.js` on every start. With `SMOKE_SEED=1` it makes,
once, the school "Smoke Test School", the teacher, the class (grade 4) and the student (a school account in that class),
and on later starts only sets the two passwords again from env, so changing a password on Render is enough. It refuses to
run, and logs that it refused, when `PUBLIC_URL` is `https://oomba.ai` or any of the site's host names (`PUBLIC_URL`,
`MOVED_TO_URL`, `RENDER_EXTERNAL_HOSTNAME`, `REDIRECT_HOSTS`) contains `oomba.ai`. The passwords are never logged. It
never changes `MANIPULATIVES_USERS`; that list stays the owner's.

Never set `SMOKE_SEED` or `STAGING` on production.

### 2. Production test accounts

The seeder never runs on production, so the nightly run needs accounts made by hand on https://oomba.ai, kept apart
from real classes: a teacher account in a school used only for this (Create a teacher account, then the school and a
class, e.g. "Smoke Test Class"), and one student school account in that class (the class's Students tab, New school
accounts; set its password with New password). Add the teacher's username to production's `MANIPULATIVES_USERS` if the
chat should be checked; otherwise J2 reports the chat as skipped. Each night the test makes one live run per project in
that class and reuses the one Arithmetic Lab assignment; it makes nothing else and never builds.

### 3. GitHub secrets and variables

In GitHub, Settings, Environments, make two environments, `staging` and `production` (the workflow also creates them on
its first run). In each, add:

| Kind | Name | Value |
|---|---|---|
| Secret | `SMOKE_TEACHER_PASS` | that site's smoke teacher password |
| Secret | `SMOKE_STUDENT_PASS` | that site's smoke student password |
| Variable | `SMOKE_TEACHER_USER` | that site's smoke teacher username (default `smoke_teacher`) |
| Variable | `SMOKE_STUDENT_USER` | that site's smoke student username (default `smoke_student`) |
| Variable | `SMOKE_CLASS` | that site's smoke class name (default `Smoke Test Class`) |

Optional variables: `SMOKE_STAGING_URL` (default `https://oomba-staging.onrender.com`), `SMOKE_PRODUCTION_URL` (default
`https://oomba.ai`), and `SMOKE_ALLOW_AI_RESTING=1` to accept Oomba's "resting" answer in J2 (only for a site with no AI
key). If both sites use the same names and passwords, repository-level secrets and variables (Settings, Secrets and
variables, Actions) work too; an environment's own value wins over the repository's.

### 4. Starting a run after staging deploys

The workflow runs on a `repository_dispatch` of type `staging-deployed`. Render's deploy hook starts a deploy but does
not call GitHub, so send the event once the staging deploy is live, from a script or a small relay:

```sh
gh api repos/gregvandyne/javascript-exercises/dispatches -f event_type=staging-deployed
# or, with a fine-grained token that has Contents: read and write on this repository:
curl -X POST -H "Authorization: Bearer $GITHUB_TOKEN" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/gregvandyne/javascript-exercises/dispatches -d '{"event_type":"staging-deployed"}'
```

The run first waits (up to 10 minutes) for the site's `/health` to answer. It can also be started by hand: Actions,
"Smoke test", Run workflow, with target (staging or production) and build (yes by default; J5 runs on staging only). The nightly run is
production at 07:17 UTC with build off.

## Running it locally

Against any site:

```sh
SMOKE_BASE_URL=https://oomba-staging.onrender.com npx playwright test -c playwright.smoke.config.js
```

Add the `SMOKE_*` account variables in your shell for J2 to J5 (`SMOKE_BUILD=1` for J5), one journey with
`tests/smoke/j3-assign-play.spec.js`, one device with `--project desktop` or `--project phone`. `BRB_CHROMIUM` points it
at a local Chromium if Playwright's own is not installed.

Against a local server, staging-style (the passwords only in your shell):

```sh
export BRB_DATA_DIR=$(mktemp -d) STAGING=1 SMOKE_SEED=1 MANIPULATIVES_USERS=smoke_teacher
export SMOKE_TEACHER_USER=smoke_teacher SMOKE_STUDENT_USER=smoke_student SMOKE_CLASS="Smoke Test Class"
export SMOKE_TEACHER_PASS=... SMOKE_STUDENT_PASS=...      # your own, at least 12 characters
node scripts/seed.js && PORT=4471 node server/index.js &
SMOKE_BASE_URL=http://localhost:4471 SMOKE_ALLOW_AI_RESTING=1 npx playwright test -c playwright.smoke.config.js
```

With no `ANTHROPIC_API_KEY`, Oomba answers "resting" (accepted by `SMOKE_ALLOW_AI_RESTING=1`), and J5 cannot run: the
chat's choice cards come from the AI, which the mock Builder does not stand in for.

## Release flow

1. Merge to `main`.
2. Render deploys staging (`oomba-staging`, auto-deploy from `main`).
3. Once it is live, send `staging-deployed` (above) or run the workflow by hand on staging. Run it with build yes now and
   then (it spends AI credits) to check the Builder end to end.
4. When every journey passes on staging, deploy production (Render, the production service, Manual Deploy of the same
   commit). For this to hold, the production service's Auto-Deploy must be off (Render, the service, Settings, Build &
   Deploy); `render.yaml` does not set it, and Render's default is on.
5. The nightly run checks production each morning; a failure is a red run in Actions with the screenshots attached.
