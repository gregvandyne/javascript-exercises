# The race audit (PR 2e): read-modify-write on the async database API

Part of docs/plans/zero-downtime-deploys.md (PR 2e). docs/decisions.md "Zero-downtime deploys: the race audit (4 Dec
2026)" has the decisions and their reasons. On SQLite and one instance a race needs two requests to interleave at an
`await`; on Render Postgres with several instances they also run truly at once. Every function the 2c and 2d codemod
runs listed (a read, then a write, outside one transaction) is triaged here, with every `tx` block, the `Promise.all`
maps that write and the cases the plan named.

## The three answers
- **(a) Safe**: nothing can be lost or doubled, and why (one person's own row written whole, deletes only, a final
  status, a key behind an insert, a job row only its claimer writes, a cap that a double submit can pass by one).
- **(b) Atomic SQL**: one statement decides: `n = n + 1`, an upsert with `RETURNING`, a conditional update whose
  `.changes` says who won (claims), `INSERT ... ON CONFLICT DO NOTHING`, `UPDATE ... WHERE rev=?`.
- **(c) A transaction that reads under a lock**: `tx` with the row read by `q.getForUpdate` /
  `q.allForUpdate` (`SELECT ... FOR UPDATE` on Postgres; plain on SQLite, where `tx` is already one writer at a
  time), or a named lock `q.lock(key)` (`pg_advisory_xact_lock` on Postgres, held to the end of the transaction) where
  the row to lock may not exist yet (count, then insert). server/db/async.js documents the mapping.

Rules kept everywhere: no AI or network call inside a transaction (the AI is called outside, and its answer written by
a conditional update on a pending id or claimed by `server/db/claim.js`), no `Promise.all` of writes inside a
transaction (one Postgres client runs one statement at a time), and locks taken in one order (the Builder takes the
builder's lock, then the pool's).

## What the API gained (server/db/async.js, server/db/sqlite.js, server/db/claim.js, server/db/each.js)
- `q.getForUpdate(sql, ...)`, `q.allForUpdate(sql, ...)`: only inside `tx` (outside, they throw); refused with an
  aggregate, `GROUP BY`, `DISTINCT` or `UNION` (Postgres can't lock those rows). The adapter appends ` FOR UPDATE`.
- `q.lock(key)`: a named lock for the rest of the transaction (`pg_advisory_xact_lock(hashtextextended(key, 0))`);
  on SQLite a no-op, as `tx` already serialises writers (`BEGIN IMMEDIATE`).
- `once(key, fn)` (server/db/claim.js): a shared promise in this process and a `claims` row (migration `0166_claims`)
  across instances, so an AI answer two people ask for at once is asked for once.
- `mapAsync` (server/db/each.js): a map that runs one item after the other, for maps that write.
- scripts/check-awaits.js knows the new calls.

## Special cases the plan named
- **Dash `ensureLayouts`**: the count and the default set's inserts are one `tx` under the teacher's layouts lock
  (`layoutsLock(class, teacher)`); `createLayout` counts under the same lock, `createCheck` under the class's.
- **Builder chat `appendChat` order**: it relied on the order `tx` calls start. Each game now has an in-process queue
  (`inOrder`) and the write reads the chat locked under the game's chat lock, so the order holds on one instance and no
  turn is lost across instances; inside a caller's own transaction the queue is skipped (it would wait on itself).
  `saveChat` is one upsert on the game.
- **`Promise.all` maps that write**: made sequential where they write (`mapAsync`): the bulk school accounts
  (routes/schools.js) and the sign-in cards (homeroom-signin.js `classCards`). The others the scan finds are reads whose
  helpers can write an idempotent default (admin welcome panels, the Teacher plan asks, the Grammar Lab grid, the Hub
  desks, admin-alert kinds) or the runner's reply chained after the last save (runner.js: in order through `inOrder`).
- **Writes nobody waits for** (`server/db/background.js`, 2d): the live speech end (one row deleted or marked, seconds
  added by an upsert), the story worker's progress (`MAX(progress, ?)` where it is the worker), the Builder's seen mark,
  a match's wait callback, the Builder reply (above). Each is one atomic statement or in order.
- **The Builder runner** starts a game's job under a per-game gate (RUN-18 found two jobs could start at once).

## Every tx block
168 `tx` blocks now (52 with a lock). None waits on a network or AI call (the scan's `S.*` hits are the schools
service, which is the database). None runs `Promise.all`. A read that decides a write is locked, or the write is
conditional (`.changes`), or idempotent: the five unlocked read-then-write blocks left are the story queue's claim
(conditional update), a unit's lessons moved out (positions), a school's deletion (deletes), a book's classes (insert
or ignore, delete) and a template's lessons moved (each through `assign`, which locks).

## Race tests
Each fires the calls at once (`Promise.all`, 100 unless said) and checks the invariant. "Main" is origin/main before
this PR (f3d60d528, the 2d merge).

| Test | Invariant | Main | Here |
|---|---|---|---|
| RACE-1 (races.test.js) | Builder turns: 100 messages take exactly the daily turns | fails (100 turns given, 60 a day) | passes |
| RACE-2 | AI spend: 100 recordings add up exactly | passes (already upserts) | passes |
| RACE-3 | Chat: the per-20-seconds and daily limits, the pause once | fails (100 sent, 8 allowed) | passes |
| RACE-4 | Sign-in lock: at most the allowed wrong guesses (HTTP) | passes (requests arrive a turn apart) | passes, holds added |
| RACE-5 | Picture passwords: every wrong try counts, stops at the lock | fails (100 wrong tries checked, 4 allowed) | passes |
| RACE-6 | Move: an episode finished 100 times is the first time once | fails (100 firsts) | passes |
| RACE-7 | Stories: the daily limit | fails (100 queued, 2 a day) | passes |
| RACE-8 | Scores keep the best; 30 likes count 30; a double tap never errors | fails | passes |
| RACE-9 | A host's live defaults keep both parts saved at once | fails | passes |
| RACE-10 | A lesson assigned 20 times at once once; one join request | fails (20 assigned) | passes |
| RACE-B1 (races-billing.test.js) | A Stripe event processed 100 times applies once | passes (event row claim) | passes |
| RACE-B2 | Teacher seats: 20 claims of 3 seats give 3 | fails (20 seats given, 3 bought) | passes |
| homeroom-staged.test.js | 5 tools staged at once: 5 kept | fails (2 kept) | passes |
| flashcards.test.js | Misses recorded at once all kept | fails (one lost) | passes |
| proof-chat.test.js | Insights asked 100 times: the AI asked once | fails (100 AI calls) | passes |
| admin-alerts.test.js | runDue 100 times at once sends a batch once | passes (conditional claim) | passes |
| class-digest.test.js | runDue at once sends each digest once | passes (claim) | passes |
| manipulatives.test.js | A class joining at once gets one square each | fails (unique error) | passes |
| progress.test.js | A step row: 100 starts count 100; scores and feedback both kept | fails (unique error) | passes |
| builder-runner.test.js RUN-18 | Two sends at once start one job | fails | passes |

## Left for PR 4 (several instances)
In-process today, correct on one instance, named here so PR 4 moves them: the Builder runner's start gate (the jobs'
unique index still refuses a second job across instances), the chat's per-game queue (`inOrder`; the lock keeps every
turn, the order across instances is by commit), Stripe calls chained by `B.serialize` and the owner-entitled chains
(billing.js), the in-memory rate limits (`ratelimit.js`, including the sign-in holds) and Google's try limits, the
start-up `recover()`s (each instance would take over the others' running jobs: they need an owner and a lease), and the
hourly jobs (`autoRoster`, digests and alerts are claimed already).

Done in PR 4b (docs/decisions.md "Zero-downtime deploys: several instances (5 Dec 2026)"): the start gate under
`q.lock('builder-start:<game>')` with the index as backstop; the chat's order by `q.lock('builder-chat:<game>')`
(builder/chat.js; `inOrder` is gone); `B.serialize` (owner-entitled included) under `claim.js exclusive` on Postgres;
the security limits and the sign-in holds in `rate_buckets` (`sharedTry`), Google's connect password with them (its
start limit only slows a flood and stays in memory); recovery leases (server/db/lease.js); one job leader
(server/db/leader.js).

## The triage
Every function the plan's two lists name (the 2c list: 5; the 2d run: 490 in 95 files, an anonymous callback as one row for its file), in the plan's order. "(fixed here)" marks one
this PR changed. 495 rows: 366 safe, 54 atomic SQL, 75 locked tx; 82 changed here.


| File | Function | Verdict | How |
|---|---|---|---|
| `services/homeroom-staged.js` | `stage` | locked tx (fixed here) | change(): the list read locked in tx |
|  | `unstage` | locked tx (fixed here) | change(): the list read locked in tx |
| `services/move.js` | `complete` | atomic SQL (fixed here) | INSERT ... ON CONFLICT DO NOTHING: .changes says if this was the first time |
| `services/proof-insights.js` | `ask` | locked tx (fixed here) | a claim (db/claim.js once): the AI is asked once across instances |
| `services/flash-progress.js` | `record` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
| `services/classlive-sets.js` | `createSet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `updateSet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `copySet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `archiveSet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/game-sets.js` | `save` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `insert` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `dropFlashPics` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `remove` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `rename` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `duplicate` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/shots.js` | `takeShot` | atomic SQL | n = n + 1 in SQL |
| `services/digest.js` | `claim` | atomic SQL | INSERT ... ON CONFLICT DO NOTHING, then UPDATE ... WHERE status allows: one claimer |
|  | `runDue` | atomic SQL | each send claimed first (claim: upsert, then a conditional update); the email is keyed |
| `services/companion.js` | `ensureChat` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setWeb` | locked tx (fixed here) | changeOpts(): opts read locked in tx |
|  | `addDoc` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addImage` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setOpen` | locked tx (fixed here) | changeOpts(): opts read locked in tx |
|  | (a callback) | locked tx | the chat-turn callbacks write through markNote / changeOpts (locked reads in tx) |
|  | `applyAll` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `prune` | atomic SQL | conditional write (.changes decides) |
|  | `trimHistory` | safe | deletes only: running twice is the same as once |
|  | `reset` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `openPast` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deletePast` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `act` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `askPick` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `assignPick` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `resume` | locked tx (fixed here) | changeOpts(): opts read locked in tx |
|  | `dismissSheet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `bookAct` | locked tx | each card change is markNote: the turns read locked (getForUpdate) in tx |
|  | `moveCard` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
| `services/homeroom-look.js` | `listFor` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/story-jobs.js` | `create` | locked tx (fixed here) | tx with a locked read |
|  | `recover` | atomic SQL | conditional write (.changes decides) |
|  | `requestRemake` | locked tx (fixed here) | tx with a locked read |
|  | `finishRemake` | atomic SQL | UPDATE ... WHERE remake='running' (the job's own claim); version=version+1 |
|  | `decide` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/school-billing.js` | `requestInvoice` | locked tx (fixed here) | named lock `billing-request:...` in tx |
|  | `cancelRequest` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `closeRequest` | safe | a status change to a final value (closed, answered, revoked): the second write is the same as the first |
|  | (a callback) | safe | the invoice subscription callback runs in B.serialize (per process; PR 4: Stripe calls across instances) |
| `services/homeroom-tools.js` | `storedOf` | locked tx (fixed here) | change(): the list read locked in tx |
|  | `handOutTool` | locked tx (fixed here) | change(): the list read locked in tx |
|  | `removeTool` | locked tx (fixed here) | change(): the list read locked in tx |
|  | `keepOpen` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `takeAllOff` | locked tx (fixed here) | change(): the list read locked in tx |
|  | `roomOf` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/smoke-seed.js` | `smokeSeed` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/proof-ai.js` | `draftPassages` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `scanPassage` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `whyLines` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/staff-email-invites.js` | `createInvite` | safe | the tx cancels any open invite to the address and adds one: at most one stays open; the cap can go one over |
|  | `renewInvite` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `cancelInvite` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `answer` | atomic SQL | UPDATE ... WHERE id=? AND status='open': one answer wins |
| `services/plan-asks.js` | `ask` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/billing.js` | `applySubscription` | locked tx (fixed here) | named lock `billing-sub:...` in tx |
|  | (a callback) | atomic SQL | processEvent: the event row claimed by INSERT ... ON CONFLICT DO NOTHING in tx |
|  | `processEvent` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/classlive-teams.js` | `saveClassPlan` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveClassTeams` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/google.js` | `unlink` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `upsertInvite` | safe | unique index google_invites_open (one open invite per school, class and email) |
|  | `createClassInvites` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `createStaffInvite` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `applyInvites` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `applyClassroomPending` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `decide` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/number-quest-placement.js` | `savePlacement` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `startRun` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `answerRun` | safe | a student's own placement run: the page sends one answer and waits for the next item |
|  | `finishEarly` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `confirmRetake` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `overrideStartNode` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setPlacementDisabled` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `recordStartCheck` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/homeroom-live.js` | `moveLine` | locked tx (fixed here) | named lock `hall-pass:...` in tx |
|  | `raiseHand` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `lowerHand` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `teacherHands` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/friends.js` | `codeOf` | atomic SQL | UPDATE ... WHERE friend_code IS NULL, then read back: one code wins |
|  | `addByCode` | safe | friends primary key (user_id, friend_id); both asking at once leaves two requests, either accepts |
|  | `accept` | safe | delete and insert both rows in one tx; the primary key keeps one pair |
| `services/homeroom-plan.js` | `savePlan` | safe | the teacher's own saved plans by name: a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `usePlan` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `runAction` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/playthrough.js` | `ensure` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/number-quest-progress.js` | `award` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `completeLap` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/flash-pics.js` | `upload` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `paint` | safe | the limit is enforced where the cost is taken (a conditional upsert at draw time); this check only answers early |
|  | `pruneUnused` | atomic SQL | conditional write (.changes decides) |
|  | (a callback) | atomic SQL | the worker claims a picture by a conditional update (state) |
| `services/brands.js` | `saveOwnBrand` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `clearOwnBrand` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `copySchoolBrand` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/grammar-lab.js` | (a callback) | safe | a student's own run rows, written whole |
|  | `readRun` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `startRun` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `answerRun` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `roomOpen` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `roomSave` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `markRoomPassed` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/oomba-chat.js` | `current` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `dismiss` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `send` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `addTurn` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `removeTurn` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `undo` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `setStep` | atomic SQL | UPDATE ... WHERE status=running AND attempt=?: only the running attempt writes its steps |
|  | `end` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | (a callback) | atomic SQL | run(): the turn claimed by a conditional update (status IN live); finish writes the turns read locked |
|  | `recover` | safe | runs at start-up on one instance: recover what this process left; PR 4 gives each job an owner across instances |
| `services/admin-alerts.js` | `deliver` | safe | the batch was claimed by runDue (a conditional update); one sender per batch, emails keyed (idemKey) |
|  | `runDue` | atomic SQL | conditional write (.changes decides) |
|  | `sendTest` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/notebook.js` | `addTabRow` | safe | positions (MAX + 1): two at once can tie, and the list still sorts (by position, then time) |
|  | `ensure` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `mine` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `tabs` | safe | the student's own notebook: a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `savePage` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `handoutPage` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | (a callback) | safe | account deletion or merge: deletes and moves, each idempotent, run once per account |
| `services/schools.js` | `updateSchool` | locked tx (fixed here) | the settings merged into the row read locked (getForUpdate) in tx |
|  | `addMember` | safe | school_members primary key (school_id, user_id): an add at the same moment fails, never two rows |
|  | `inviteStaff` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `cancelInvite` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `answerInvite` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `updateMember` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `removeMember` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `notStaff` | safe | an admin action on one member, then a delete of the left row: idempotent |
|  | `createSchoolAccount` | safe | a new account each call (its own new username); the members row is keyed |
|  | `createClass` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `updateClass` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `archiveClass` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteClass` | safe | deletes only: running twice is the same as once (in one tx) |
|  | `newCode` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addToClass` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `moveStudent` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `requestJoin` | locked tx (fixed here) | named lock `join-request:...` in tx |
|  | `approveRequest` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `declineRequest` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `mergeSchoolAccount` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE) |
| `services/homeroom-reading.js` | `handOutReading` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `choose` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `progress` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `quiz` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `answer` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveNotes` | safe | a student's own notes page, once (notes_at): one person's own rows, written from their own page with what it sent (the whole value, not a merge) |
|  | `saveK2Notes` | safe | a student's own notes page, once: one person's own rows, written from their own page with what it sent (the whole value, not a merge) |
| `services/family.js` | `ensureFamily` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `createCode` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `answer` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `childLeaves` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `redeem` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE); conditional write (.changes decides) |
|  | `removeChild` | safe | its writes are one transaction already, and no read decides them |
|  | `createChildAccount` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `adminUnlink` | safe | its writes are one transaction already, and no read decides them |
|  | `unlinkAll` | safe | account deletion or merge: deletes and moves, each idempotent, run once per account |
| `services/storybook-draw.js` | `queueBook` | atomic SQL | each picture queued by an upsert on (book, target); deletes are idempotent |
|  | `retryHeld` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `redraw` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `repaint` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `drawJob` | safe | a worker's own job row, its writes conditional on status and attempt (only the worker that claimed it writes); the day cap is a conditional upsert (SB.take) |
|  | (a callback) | safe | a worker's own job row, its writes conditional on status and attempt (only the worker that claimed it writes) |
| `services/flash-share.js` | `setShare` | atomic SQL (fixed here) | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `hide` | safe | a teacher's hide is one UPDATE; a student's unshare now keeps it (DELETE ... AND hidden_at IS NULL, setShare) |
| `services/classlive-results.js` | `retention` | safe | deletes only: running twice is the same as once |
|  | `forgetUser` | safe | account deletion or merge: deletes and moves, each idempotent, run once per account |
| `services/homeroom-present.js` | `setPresent` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/companion-settings.js` | `setPrefs` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/account-delete.js` | `deleteAccount` | safe | account deletion or merge: deletes and moves, each idempotent, run once per account |
|  | `adminDeleteAccount` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/email.js` | `send` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/companion-build.js` | `act` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/gclassroom.js` | `updateScopes` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `disconnect` | safe | deletes only: running twice is the same as once |
|  | `accessToken` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `withToken` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `link` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE); conditional write (.changes decides) |
|  | `unlink` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setAuto` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setTopicName` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `topicFor` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `importRoster` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `settleLeaver` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `publish` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `sendGrades` | safe | posts grades the teacher picked; the try limit is in memory (PR 4); each grade row is keyed |
|  | `announce` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `announcePoint` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `unannouncePoint` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `autoGrades` | atomic SQL | n = n + 1 in SQL |
|  | `autoRoster` | safe | the hourly job, rate-limited per class; each import writes the roster it fetched (PR 4: one runner across instances) |
|  | `forgetUser` | safe | account deletion or merge: deletes and moves, each idempotent, run once per account |
| `services/manip-tasks.js` | `practiceCheck` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/school-requests.js` | `createRequest` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `createForSchool` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `close` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `reopen` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/manipulatives.js` | `prune` | safe | deletes only: running twice is the same as once and status changes to ended |
|  | `saveBoard` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `openBoard` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteBoard` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `renameBoard` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `duplicateBoard` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `addRecent` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `autosave` | safe | the teacher's own recent board: one person's own rows, written from their own page with what it sent (the whole value, not a merge) |
|  | `createSession` | safe | ends the running session and starts one: two at once leave the later one running |
|  | `loadBoard` | safe | the one host's own room or board, from their page, one action at a time |
|  | `join` | locked tx (fixed here) | named lock `manip-join:...` in tx |
|  | `teacherView` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `push` | safe | the one host's own room or board, from their page, one action at a time |
|  | `end` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `reopen` | safe | the one host's own room or board, from their page, one action at a time |
|  | `renameSession` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteSession` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `keepStep` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `step` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `pace` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveArea` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `showWork` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/game-folders.js` | `createFolder` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost; positions (MAX + 1): two at once can tie, and the list still sorts (by position, then time) |
|  | `renameFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `moveFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `orderFolders` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `orderGames` | safe | writes the order the teacher sent, in one tx |
|  | `shareFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `copyFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addGame` | atomic SQL (fixed here) | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `removeGame` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addItem` | atomic SQL (fixed here) | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `removeItem` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/lesson-templates.js` | `materialise` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `resetLesson` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/figures-steps.js` | `saveToLesson` | safe | the teacher's own lesson step, refused once students started (stepWork) |
|  | `draftedStep` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/tts.js` | `cached` | safe | deletes only: running twice is the same as once |
|  | `synthesize` | atomic SQL | the cache row is an upsert by hash; the same words twice make one file |
|  | `cleanup` | safe | deletes only: running twice is the same as once |
| `services/homeroom-staged.js` | `stage` | locked tx (fixed here) | change(): the list read locked in tx |
|  | `unstage` | locked tx (fixed here) | change(): the list read locked in tx |
| `services/oomba-jobs.js` | `setCard` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `pump` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `start` | atomic SQL | the job claimed by a conditional update (status), in tx |
|  | `idle` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/figures.js` | `createWorksheet` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `updateWorksheet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteWorksheet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addItem` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `updateItem` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteItem` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `moveItem` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `regenItem` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `swapItem` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `savePreset` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `draftWorksheet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `draftTest` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/nudges.js` | (a callback) | atomic SQL | each nudge claimed by a conditional insert (keyed per user and day) |
|  | `runDue` | atomic SQL | conditional write (.changes decides) |
| `services/homeroom-week.js` | `dayAction` | locked tx (fixed here) | named lock `week-days:...` in tx |
| `services/checkout.js` | `endOpenSession` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | (a callback) | safe | the checkout session is created at Stripe; the webhook (processEvent) is the one writer of the plan |
| `services/hub-files.js` | `keep` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `remove` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `setBoard` | locked tx (fixed here) | the board's list read locked (getForUpdate) in tx |
| `services/lessons.js` | `createFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `renameFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `moveFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `createLesson` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `updateLesson` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteLesson` | safe | deletes only: running twice is the same as once (in one tx) |
|  | `moveLesson` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `shift` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `reorderLesson` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `reorderFolder` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `copyLesson` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `addStep` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost; positions (MAX + 1): two at once can tie, and the list still sorts (by position, then time) |
|  | `addQuizStep` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addFiguresStep` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addProofStep` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addManipStep` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addGrammarStep` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `updateStep` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteStep` | safe | deletes only: running twice is the same as once (in one tx) |
|  | `reorderStep` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setStudents` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `renameUnit` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteUnit` | safe | deletes only: running twice is the same as once (in one tx) |
|  | `reorderUnit` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `assign` | locked tx (fixed here) | named lock `assign:...` in tx |
|  | `updateAssignment` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `unassign` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `assignAgain` | locked tx | through assign (the class and lesson lock) |
|  | `reorderAssignment` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/homeroom-attendance.js` | `mark` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `ask` | safe | a student's own asks: a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `answerAsk` | safe | a status change to a final value (closed, answered, revoked): the second write is the same as the first |
| `services/moderation.js` | `hideMessage` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `dismissChatReport` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `banSender` | safe | its writes are one transaction already, and no read decides them |
|  | `banUser` | safe | its writes are one transaction already, and no read decides them |
|  | `unbanUser` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/proof-insights.js` | `ask` | locked tx (fixed here) | a claim (db/claim.js once): the AI is asked once across instances |
| `services/progress.js` | `upsert` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `markDone` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `answer` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `quizAnswer` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `figuresAnswer` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `proofAnswer` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `proofHint` | locked tx (fixed here) | hints=MIN(?, hints+1), under the step row lock (stepLock) |
|  | `storyStep` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `gameStarted` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `gameTime` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `gameScore` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `gameProgress` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `backfillOutof` | safe | a one-off backfill behind a setting flag; writes values computed from game versions |
|  | `review` | locked tx | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `courseStep` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
|  | `manipAnswer` | locked tx (fixed here) | the student's step row under its lock (stepLock: an advisory lock on Postgres) in tx; upsert reads and merges inside it |
| `services/dash.js` | `ensureLayouts` | locked tx (fixed here) | named lock in tx |
|  | `createLayout` | locked tx (fixed here) | named lock in tx |
|  | `updateLayout` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `useLayout` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteLayout` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `publishPins` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveStudent` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addLink` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `removeLink` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `push` | safe | the per-day cap can go one over; the cleanup and insert are one tx |
|  | `endPush` | atomic SQL | UPDATE ... WHERE ended_at IS NULL |
|  | `buildCheck` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `hidePush` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `liveState` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `dropTimers` | locked tx (fixed here) | the timers read locked in tx |
|  | `retimeTimers` | locked tx (fixed here) | the timers read locked in tx |
|  | `timerAction` | locked tx (fixed here) | the timers read locked in tx |
|  | `pickerAction` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `helpAsk` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `helpTeacher` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `createCheck` | locked tx (fixed here) | named lock `dash-checks:...` in tx |
|  | `endCheck` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveCheck` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `answerCheck` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `savePicture` | safe | insert, then the oldest past the keep count go: idempotent deletes |
|  | `removePicture` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `savePdf` | safe | insert, then the oldest past the keep count go: idempotent deletes |
|  | `stage5Live` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `passStudent` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `passTeacher` | locked tx (fixed here) | named lock `dash-pass:...` in tx |
|  | `pointsAction` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `goalAction` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `postPoint` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setMood` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `forgetUser` | safe | account deletion or merge: deletes and moves, each idempotent, run once per account |
| `services/sparks.js` | `take` | atomic SQL | UPDATE spark_packs SET remaining=remaining-? WHERE remaining>=? |
|  | `giveBack` | atomic SQL | conditional write (.changes decides); n = n + 1 in SQL |
|  | `packForSession` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `handleEvent` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `endPack` | safe | a status change to a final value (closed, answered, revoked): the second write is the same as the first |
|  | `refundPack` | atomic SQL | remaining=remaining-? WHERE remaining>=? |
|  | `grant` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `revoke` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/homeroom-aides.js` | `invite` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addStaff` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `renew` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `accept` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/homeroom-handouts.js` | `setFeedback` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setGrade` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `handOut` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `handOutTask` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `handOutGrammar` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/homeroom-supports.js` | `setSimple` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/companion-tools.js` | `startFromPage` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveBoard` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveSheet` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `ensureBase` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `addVersion` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/homeroom.js` | `save` | atomic SQL (fixed here) | the room row made by INSERT ... ON CONFLICT DO NOTHING; then a column patch (only the columns sent) |
|  | `saveSeats` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `saveTeams` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setLive` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveDoodle` | locked tx (fixed here) | named lock `doodle:...` in tx |
|  | (a callback) | safe | account deletion or merge: deletes and moves, each idempotent, run once per account (UPDATE OR IGNORE then delete) |
| `services/classlive-settings.js` | `saveQuickPref` | locked tx (fixed here) | named lock `live-prefs:...` in tx: its part set in the row read under it |
|  | `saveBankPref` | locked tx (fixed here) | named lock `live-prefs:...` in tx: its part set in the row read under it |
|  | `savePrefs` | locked tx (fixed here) | named lock `live-prefs:...` in tx: its part set in the row read under it |
| `services/teacher-plan.js` | `assignSeat` | locked tx (fixed here) | named lock `teacher-seats:...` in tx |
|  | `saveTrialEmail` | atomic SQL | UPDATE ... WHERE email_hash IS NULL |
|  | (a callback) | atomic SQL | the trial row is INSERT OR IGNORE (one trial ever), in the billing sync hook |
| `services/homeroom-marks.js` | `saveMine` | safe | a student's own row, throttled per student (one save at a time from their desk) |
| `services/storybook.js` | `sendMessage` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveBook` | atomic SQL | UPDATE ... WHERE rev=? (the editor sends its rev; stale is refused) |
|  | `deleteBook` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `renameBook` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `duplicateBook` | safe | a new book and its pictures, in one tx |
|  | `pruneEmpty` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `retryDraft` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setShared` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `addPic` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `removePic` | atomic SQL (fixed here) | UPDATE ... WHERE rev=?, read again if a save landed meanwhile |
|  | `progress` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `applyBook` | atomic SQL (fixed here) | UPDATE ... WHERE rev=? (the book as read); a save meanwhile is merged again |
|  | `undoChange` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `forgetUser` | safe | account deletion or merge: deletes and moves, each idempotent, run once per account |
| `services/proof-chat.js` | `chatFor` | safe | the teacher's own chat row per set: one person's own rows, written from their own page with what it sent (the whole value, not a merge) |
|  | `send` | atomic SQL | a conditional update sets pending_id only when none is pending; the AI call is outside any transaction; the result is written by a conditional update on the pending id |
|  | `applied` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | (a callback) | locked tx | the AI answer is added to the turns read locked (getForUpdate) in tx; the AI call is outside it |
| `services/homeroom-sub.js` | `createLink` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `revoke` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `markSeen` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/games.js` | `toggleLike` | locked tx (fixed here) | named lock `likes:...` in tx |
|  | `endPlay` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `submitScore` | locked tx (fixed here) | named lock `score:...` in tx |
|  | `updateMeta` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `restoreVersion` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/chat.js` | `recordBlocked` | atomic SQL (fixed here) | INSERT ... ON CONFLICT ... RETURNING blocked (the count is atomic) |
|  | `send` | locked tx (fixed here) | named lock `chat-send:...` in tx |
|  | `report` | safe | a double tap can file two reports (each harmless, one alert each) |
| `services/standards-ccss.js` | `addTag` | atomic SQL (fixed here) | upsert (ON CONFLICT / INSERT OR IGNORE) |
| `services/team.js` | `sendDirect` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `reply` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `sendAnnouncement` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `unsendDirect` | safe | its writes are one transaction already, and no read decides them |
|  | `unsendAnnouncement` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `sendWelcome` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `welcomeTeacher` | atomic SQL | conditional write (.changes decides) |
|  | (a callback) | safe | its writes are one transaction already, and no read decides them |
| `services/school-delete.js` | `deleteSchool` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/homeroom-lessons.js` | `saveLesson` | safe | the teacher's own lesson and its sets: a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `duplicateLesson` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteLesson` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/companion-book.js` | `start` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/move.js` | `complete` | atomic SQL (fixed here) | INSERT ... ON CONFLICT DO NOTHING: .changes says if this was the first time |
| `services/dash-calendar.js` | `connectFeed` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost (the fetch is outside any transaction) |
|  | `dropFeed` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `forgetFeedsOf` | safe | deletes only: running twice is the same as once |
| `services/homeroom-signin.js` | `openSignin` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | (a callback) | safe | classCards: one card per student, now made one after the other (mapAsync) |
|  | `checkPictures` | locked tx (fixed here) | row read locked (getForUpdate) in tx |
|  | `markDevice` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setMode` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `unlock` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/figures-chat.js` | `applyPlan` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `undoPlan` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/manip-drafts.js` | `start` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `seen` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `setStep` | atomic SQL | UPDATE ... WHERE status=running AND attempt=? |
|  | (a callback) | atomic SQL | the draft claimed by a conditional update (status) |
|  | `recover` | safe | runs at start-up on one instance: recover what this process left; PR 4 gives each job an owner across instances |
| `services/reading-fluency.js` | `copyStarter` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `addPassage` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `addOombaPassage` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `updatePassage` | safe | the teacher's own passage: one person's own rows, written from their own page with what it sent (the whole value, not a merge) |
|  | `removePassage` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `estimatePassageLevel` | safe | writes the levels it measured from the text; the same text gives the same levels |
|  | `saveReading` | safe | a new reading row each time (rate-limited); no read feeds it |
|  | `correctReading` | safe | the teacher's correction of their own reading: one person's own rows, written from their own page with what it sent (the whole value, not a merge) |
|  | `removeReading` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `refreshLevels` | atomic SQL | written only while passage_levels is empty; the same levels either way |
| `services/courses.js` | `applyPendingWins` | atomic SQL (fixed here) | progress by upserts and MAX(); only the facts read are deleted (a win earned meanwhile stays) |
| `services/rubrics.js` | `createRubric` | safe | a per-owner cap counted before an insert: a double submit from the same person can go one over, nothing lost |
|  | `updateRubric` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `copyRubric` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `deleteRubric` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `saveScore` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `services/library.js` | `freshForAssignment` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `upsertRead` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `progress` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `answer` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `assignStory` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `builder/uploads.js` | `saveUpload` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `builder/usage.js` | `takeTurn` | locked tx (fixed here) | named lock `builder-turn:...`, `builder-pool:...` in tx |
| `builder/chat.js` | `saveChat` | atomic SQL (fixed here) | one upsert on the game (ON CONFLICT(game_id)) |
| `auth.js` | `createGuest` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `changeUsername` | atomic SQL | upsert (ON CONFLICT / INSERT OR IGNORE) |
|  | `notePasswordLength` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `startSession` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `sessionMiddleware` | safe | writes what the request sent; no read of the rows it changes feeds the write |
| `routes/admin.js` | (a callback) | safe | writes what the request sent; no read of the rows it changes feeds the write (admin toggles) |
| `routes/games.js` | (a callback) | safe | a game report: a double tap can file two; auto-hide counts distinct reporters |
| `scripts/seed.js` | `replaceMemberGames` | safe | a one-off script (seed, smoke): never two at once |
|  | `seedAdmin` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `seed` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `seedOfficial` | safe | writes what the request sent; no read of the rows it changes feeds the write |
|  | `seedDemoTeacher` | safe | a one-off script (seed, smoke): never two at once |
|  | `swapHiddenDemoSteps` | safe | writes what the request sent; no read of the rows it changes feeds the write |
