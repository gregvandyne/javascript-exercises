# Zero-downtime deploys: move off the persistent disk

Status: decided by the owner on 3 Dec 2026 (section 0). PR 0 (`scripts/data-size.js`), PR 1 (`server/services/blobstore.js`, disk by default; docs/decisions.md "Zero-downtime deploys: the blobstore") PR 2a (every file through the blobstore's async API, so `BLOB_BACKEND=r2` works end to end for files; docs/decisions.md "Zero-downtime deploys: every file through the blobstore") PR 2b (the async database API `qa`/`txa` beside the sync `q`/`tx`, and `scripts/check-awaits.js`; docs/decisions.md "Zero-downtime deploys: the async database API") PR 2c (the codemod and the first 13 services; docs/decisions.md "Zero-downtime deploys: the codemod") and PR 2e (the race audit: every listed read-modify-write made safe, atomic or locked, with race tests; docs/plans/db-async-rmw.md, docs/decisions.md "Zero-downtime deploys: the race audit") and PR 3 (the Postgres adapter, its generated baseline
schema and migration runner, SQL valid on both, `npm run test:pg` and a Postgres CI job; `DB_BACKEND=pg` selects it,
nothing does in production; docs/decisions.md "Zero-downtime deploys: the Postgres adapter", section 7 "PR 3: what is
built") and PR 5 (the data copy `scripts/sqlite-to-pg.js` and `scripts/pg-to-sqlite.js` with their verification, the
`CUTOVER_TASK` hook that runs them inside the web service, and `scripts/deploy-under-load.js`; docs/decisions.md
"Zero-downtime deploys: the data copy (5 Dec 2026)", section 7 "PR 5: what is built") are built; production stays on the disk and SQLite. PR 2 is split into 2a to 2e (section 7). Scope: the full fix (Render Postgres plus object storage, no disk). The
lighter "Oomba is updating" retry screen is covered only in section 10. Nothing here is built until the owner says go.


## 0. Owner's decisions (3 Dec 2026)
| # | Question | Decision |
|---|---|---|
| 1 | Cost | About +$26/mo production (Render Postgres Basic-1gb) and +$6/mo staging (Basic-256mb), R2 under $1 |
| 2 | Storage provider | Cloudflare R2 |
| 3 | Region | US: Render Oregon, R2 western North America |
| 4 | Live handoff snapshot | Yes: a 10-minute, delete-on-resume `live_handoff` row, never backed up |
| 5 | Cutover window | Saturday 06:00 to 07:00 US Pacific |
| 6 | Seed safety scan | Keep it, moved to the pre-deploy step |

Owner to-dos before the PRs that need them: create the Cloudflare account and R2 buckets (or let us do it with a token),
sign Cloudflare's DPA (before any student file goes to R2, PR 1 in production), and approve creating the Render
Postgres databases (PR 3 staging, PR 6 production).

## 1. Why we get 502s (evidence)

- `render.yaml` declares one web service (plan `starter`, `healthCheckPath: /health`) with a 2 GB disk `brb-data` at
  `/data`. Render can't run two instances of a service with a disk, so every deploy stops the old instance before the new
  one is up.
- `docs/decisions.md` "Stability and speed round (29 Nov)" measured it: 212 restarts in 7 days, all deploys; 5,052 edge
  502s, 5,046 of them inside deploy windows; downtime per deploy p50 80 s, p95 97 s (about 290 minutes a week). The same
  entry: "Zero-downtime deploys need a service without a disk, which is a hosting decision."
- An earlier decision chose "One instance, no autoscaling... Redis/Postgres later" (in-memory rate limits, presence,
  login cards, SQLite's single writer). `server/db.js` line 5 already expects "a Postgres swap is a repository-layer
  change".
- Boot is slow: `scripts/entrypoint.sh` runs `node scripts/seed.js` (the safety scan of the 61 launch games, about 10 s)
  before the server listens, and `server/db.js` runs `migrate()` at import.

## 2. What exists today

### Database layer (`server/db.js`, 1,874 lines)
- better-sqlite3, WAL, `foreign_keys=ON`, `busy_timeout=5000`; `q.get/q.all/q.run` over cached prepared statements;
  `tx(fn)` is `db.transaction(fn)()`. Everything is synchronous.
- 153 migrations inline in `MIGRATIONS` (`0001_init` to `0162_reading_fluency_starters`), some with a JS `after(conn)`
  backfill. 193 `CREATE TABLE`, 205 `CREATE INDEX`.

### Synchronous call sites
| What | Count |
|---|---|
| `q.get/all/run(` in `server/` + `scripts/` | 2,497 in 164 files |
| `tx(` | 231 |
| Raw `db.prepare/transaction/exec/pragma` outside db.js | 25 in 9 files |
| `.pluck/.iterate/.raw` | 15 |
| `q.*` in tests | 2,429 in 365 files (788 unit files, 7,225 tests; `BRB_DB=:memory:`) |
| Exported server functions | 3,138 (151 already async) |

### SQLite-specific SQL (`server/` + `scripts/`)
| Construct | Count | Postgres fix |
|---|---|---|
| `INSERT OR IGNORE` | 33 | `ON CONFLICT DO NOTHING` |
| `INSERT OR REPLACE` | 5 | `ON CONFLICT (pk) DO UPDATE` (REPLACE deletes first: matters for cascades) |
| `ON CONFLICT ... excluded.` | 100 | Mostly compatible; `SET usd=usd+excluded.usd` is ambiguous in Postgres (e.g. `services/ai-budget.js:66`) |
| `?` placeholders | all | Adapter turns them into `$1..$n`, skipping string literals (JSON paths like `'$.by'`) |
| `json_extract/json_set/json_each/json_valid` | 13 | `::jsonb` operators, `jsonb_set`, `jsonb_array_elements` |
| `strftime`, `unixepoch`, `julianday` | 20 | `to_char`, `extract(epoch ...)`; most times are already INTEGER ms |
| `COLLATE NOCASE` | 38 | `citext` (e.g. `users.username UNIQUE`) |
| `LIKE` | 38 | `ILIKE` (SQLite LIKE ignores ASCII case) |
| Scalar `MAX(a,b)` / `MIN(a,b)` | some | `GREATEST` / `LEAST` |
| `IFNULL` | 6 | `COALESCE` |
| `rowid` | 36 | Explicit key or `created_at` order |
| `AUTOINCREMENT` | 2 | `GENERATED ALWAYS AS IDENTITY` |
| `.changes` | 126 | Adapter returns `{ changes: rowCount }` |
| `PRAGMA table_info`, `sqlite_master`, `.backup(` | 7 | Dropped (new baseline, `pg_dump`) |
| INTEGER columns holding `Date.now()` | most | `BIGINT`, with an int8 parser returning Number; handle `numeric` from SUMs |

Also audit: bare columns in `GROUP BY`, double-quoted string literals, implicit type coercion (`''` in INTEGER columns).
No FTS (0 `fts5` / `MATCH`).

### Files on `/data` (all must leave the disk)
| Path | Source | Notes |
|---|---|---|
| `brb.db` (+ wal/shm) | `server/db.js:13` | The database |
| `avatars/<userId>.jpg` | `server/services/photos.js:19` | Profile photos |
| `shots/<versionId>.jpg` | `server/services/shots.js:14` | Game covers |
| `dash-pictures/<id>.*` | `server/services/dash.js:1491`, `hub-files.js` | Owner and class-teacher only |
| `uploads/<gameId>/<id>` | `server/builder/uploads.js:25` | Builder uploads |
| `stories/<id>/` | `server/services/story-jobs.js:40` | Story audio and video |
| `tts/<2hex>/<sha>.mp3` | `server/services/tts.js:129` | Cache, indexed by `tts_cache` |
| `backups/` | `scripts/backup.js:8` | Becomes obsolete |

BLOBs inside the DB: `made_book_pics.bytes`, `flash_pics.bytes`, `oomba_files.bytes`; `game_versions.html` holds game
files as large TEXT.

### State that assumes one instance
| State | Where | Multi-instance risk |
|---|---|---|
| Sessions | `sessions` table (`server/auth.js:248`) | None once in Postgres |
| Rate limits, login lockout | `server/services/ratelimit.js` Map (68 importers) | Reset per instance and per deploy |
| Live rooms | `server/services/classlive-sessions.js:67-70` Maps, 100 ms tick | Today `drainLiveSessions()` (line 1493) ends every session on each deploy |
| Manipulatives live room, live mic | `manip-socket.js`, `stt-live.js` | Same |
| Presence | `server/services/presence.js:4` | Per instance |
| Builder runner + SSE | `server/builder/runner.js:57-58` | Boot `recover()` assumes it is the only process |
| Boot recovery | `server/index.js`: `recover`, `manipDrafts.recover`, `oombaChat.recover`, `oombaJobs.recover` | A new instance would take live work from the still-running old one |
| 31 scheduled jobs | `server/services/jobs.js` (`setInterval`) | Would run twice |
| AI budget, Stripe idempotency | `ai_spend*` atomic upserts; `billing_events.event_id` PK | Fine in Postgres |
| `/health` | `server/services/health.js` (DB file inode, disk space, test write) | Must be rewritten |

Data size isn't recorded anywhere; measuring it is Phase 0: `node scripts/data-size.js` (or `--json`) from the service's
shell prints the data folder per folder and the database per table, sizes and counts only (PR 0).

**Measured on production, 3 Dec 2026 (15:48 UTC):**
- Disk 2,989 MB, 2,665 MB free; data folder 305 MB in 904 files.
- Database `brb.db` 191 MB (+1.7 MB WAL). `game_versions` is 176 MB of it (749 rows; its `html` column 166 MB, biggest
  1.3 MB); next `made_book_pics` 4.3 MB (38 rows), `audit_log` 2.7 MB (36,598 rows); every other table under 0.5 MB.
- Files for object storage: 113 MB in 901 files (tts 42 MB/668, uploads 31 MB/13, dash-pictures 18 MB/11, stories
  14 MB/14, shots 8 MB/194, avatars 0.1 MB/1).
- What it means: Postgres compresses large text (TOAST), so `game_versions.html` should shrink well; the working set is
  small (everything but the HTML is about 15 MB). **Production starts on Basic-256mb (about $6/mo)**, the plan's
  alternative for under 200 MB, and moves up to Basic-1gb if memory or growth calls for it (a plan change, no
  migration). R2 storage is about 0.1 GB, inside the free tier. The cutover copy (about 300 MB) fits the hour easily.
- Growth to watch: `game_versions` (one row per save of a version); the Studio fix that versions only after the first
  full build pass (4pm list, item 6b) cuts it.

## 3. Target architecture
| Piece | Recommendation | Cost (verify at signup) |
|---|---|---|
| Database | Render Postgres 17, Basic-1gb, same region (Oregon), internal URL only, point-in-time recovery on | About $19/mo + $0.30/GB; staging Basic-256mb about $6/mo |
| Object storage | Cloudflare R2: a private bucket per environment plus an object-locked backup bucket | $0.015/GB-mo, 10 GB free, no egress fees; likely under $1/mo |
| Web service | `starter`, **no disk**, 1 instance, `healthCheckPath: /health`, `preDeployCommand: node scripts/migrate.js && node scripts/seed.js`, `maxShutdownDelaySeconds: 120` | $7/mo, unchanged |
| Key Value (Redis) | Not now | Saves $10/mo |

Why R2: classrooms load many pictures and R2 has no egress fees; it speaks the S3 API (small SigV4 clients work); it
has object lock for backups and a DPA. AWS S3 is fine if the owner prefers AWS; B2 is cheaper per TB with egress rules.

Zero-downtime mechanics: with no disk, Render starts the new instance, waits for `/health` = 200, moves traffic, then
sends SIGTERM to the old one with up to `maxShutdownDelaySeconds` before SIGKILL. `SHUTDOWN_GRACE_SECONDS` rises from
25 to about 100 so Builder turns finish.

Migrations move to preDeploy, and the rule becomes **expand/contract**: a migration must keep the previous release
working, because old and new code run together for up to 2 minutes (add columns nullable or defaulted; drop them a
release later). Recorded in `docs/decisions.md`.

### Sharing state across instances (recommendation first)
1. Steady state stays one instance; two only overlap during a deploy. No Redis, no sticky sessions (Render has none).
2. Scheduled jobs: one leader via `pg_try_advisory_lock` on a dedicated connection; only the holder runs
   `startJobs()`; the new instance retries every 10 s until the old one lets go.
3. Boot recovery (Builder, manip drafts, oomba chat, oomba jobs): `owner_instance` + `lease_until` columns renewed every
   15 s; `recover()` takes only expired or handed-off work.
4. Live rooms: snapshot and resume. On drain, each open session (phase, seats, scores, settings, teams) goes to an
   `UNLOGGED` `live_handoff` table with a 10-minute TTL; clients already reconnect on 4503; the new instance restores the
   room on first reconnect and deletes the row. A 1 to 3 s blip instead of the session ending. Needs owner sign-off
   (today only the end summary is stored). Rejected for now: room state in Key Value with pub/sub (about 1,500 lines of
   tick logic rewritten; only needed for more than one steady instance).
5. Rate limits: move the security ones to Postgres (login lockout, sign-up and guest limits) in an `UNLOGGED`
   `rate_buckets` table with an atomic upsert; the rest stay in memory.
6. Budgets, Stripe idempotency, sessions: already DB-backed and atomic.
7. Presence and Builder SSE stay in memory; the existing drain tells streams to come back.

## 4. The database move

### The sync-to-async problem (the biggest cost)
| Option | Verdict |
|---|---|
| Sync Postgres driver or worker + `Atomics.wait` | No: blocks the event loop for a network round trip on every query, stalls websockets and the live tick |
| Keep SQLite semantics remotely (Turso/libSQL, LiteFS) | No: writes still async, a new processor of student data, less mature |
| **Async rewrite, staged on SQLite first** | **Recommended** |

1. New `q` API: `await q.get/all/run` and `await tx(async () => ...)` over driver adapters (`server/db/sqlite.js`,
   `server/db/pg.js`); `tx` uses `AsyncLocalStorage` so any `q` call inside a transaction uses its connection. Built
   in PR 2b as `qa`/`txa` (`server/db/async.js`) beside the sync API.
2. Codemod (jscodeshift): add `await`, mark functions `async`, propagate to callers; module by module with the whole
   suite green on SQLite after each batch.
3. Race audit: a synchronous read-then-write is atomic today and won't be after; each read-modify-write gets an atomic
   `UPDATE ... SET n=n+1`, an upsert, or a `tx` with `SELECT ... FOR UPDATE`. Review all 231 `tx` blocks.
4. The 25 raw driver calls and 15 `.pluck/.iterate/.raw` move onto the adapter.
5. Tests (2,429 sites) through the same codemod.

Estimate: about 5,000 call sites; the codemod does about 80%; **12 to 15 dev days**.

### Schema and dialect
- New baseline `server/migrations-pg/0000_baseline.sql` from the final SQLite schema: INTEGER to BIGINT, REAL to
  double precision, BLOB to bytea, NOCASE to citext, AUTOINCREMENT to identity; FKs and cascades kept.
- New migrations are Postgres-only files with a `schema_migrations` table; the 153 SQLite migrations freeze and go after
  cutover.
- Dialect fixes (about 300 sites); the adapter handles placeholders, `changes`, int8 and numeric parsing.
- Pool: `pg` with `max: 5`, `statement_timeout 15s`, `application_name` = instance id.

### Data copy and verification
1. `scripts/sqlite-to-pg.js` (ours, not pgloader, so type mapping is under our control): table by table in FK order via
   `COPY FROM STDIN`, then reset identity sequences.
2. Verify: exact row counts per table; per-table md5 over canonical JSON ordered by PK on both sides; 20 random rows
   spot-checked per table; non-zero exit on any mismatch.
3. `scripts/files-to-r2.js`: every file under `/data` to `<kind>/<relative-path>`, size and SHA-256 checked per object,
   resumable and idempotent.

### Blobs and access checks
- New `server/services/blobstore.js`: `put/get/stream/delete/deletePrefix`, with a disk backend (dev and tests) and an
  R2 backend (keys as Render secrets). The six file directories switch to it.
- The three DB BLOB columns stay `bytea` at cutover (pg returns Buffers like better-sqlite3); move them to R2 later if
  they pass about 1 GB together.
- Reads stay proxied through our routes (e.g. `/api/dash/pictures/:id`): today's owner-only and class-teacher checks
  run first, then the object streams from R2. CSP stays `'self'`; no bucket URL reaches a child's browser. Presigned
  URLs (5-minute, after the same check) only for large story videos if ever needed.
- Account and school deletion (`server/services/account-delete.js` lines 201 to 203, `school-delete.js`) call
  `blobstore.delete/deletePrefix`; a test asserts the objects are gone. `scripts/export-data.js` reads through blobstore.

## 5. Testing
1. Unit suite on Postgres: a local Postgres 17 (`deploy/docker-compose.yml` or `PGURL`); `tests/unit/_setup.js` builds a
   template DB once and each test file gets `CREATE DATABASE ... TEMPLATE` (about 50 ms). Both adapters run during
   Phases 2 and 3; a new GitHub Actions `unit.yml` with a `postgres:17` service.
2. Race tests: 100 parallel calls for AI spend, builder turns, chat usage, login lockout, seat claims.
3. Staging dress rehearsal: a production snapshot into staging Postgres and R2 with the real scripts, timed; smoke and
   e2e against it; run twice, the second timing is the cutover estimate.
4. Deploy-under-traffic test `scripts/deploy-under-load.js`: 10 minutes of mixed traffic at 20 req/s (`/`, `/g/:slug`,
   a signed-in classroom page, a picture read, a Builder stream) plus a 30-bot live session, while 3 deploys run through
   the Render API. Pass: zero 5xx at the edge, zero failed non-idempotent requests, live bots back within 5 s with
   scores intact, no job ran twice, no Builder turn duplicated.

## 6. Cutover runbook (staging, then production)
Updated 5 Dec 2026 for what PR 5 built. The owner approved a cutover with downtime (few users), done whenever we are
ready, so the Saturday window is a preference, not a rule. Everything that reads the disk runs inside the web service
through `CUTOVER_TASK` (Render's one-off jobs and pre-deploy step cannot see `/data`): set the variables in the
service's Environment page, save (Render restarts the service), and read the `[cutover <task>]` lines in its logs.
Each task is described at the top of `scripts/cutover-task.js`; its outcome is also in `/data/cutover/status.json`.

**What the variables do**
| Variable | Meaning |
|---|---|
| `MAINTENANCE_MODE=1` | the 503 "moving" page for every request (health stays 200), and no scheduled jobs or sweeper; required by `sqlite-to-pg` and `pg-to-sqlite` |
| `CUTOVER_PG_URL` | the target Postgres (the database's Internal Database URL, Oregon); only the cutover tasks read it, the app keeps SQLite |
| `CUTOVER_TASK` | `files-to-r2`, `sqlite-to-pg`, `verify` or `pg-to-sqlite`; starts 10 s after boot, once |
| `CUTOVER_TASK_RUN` | any new label runs a task again that already finished OK |
| `CUTOVER_FORCE_EMPTY_TARGET=1` | `sqlite-to-pg` empties a target that holds rows first: staging rehearsals only, never production |
| `CUTOVER_LEAVE_TABLES` | a comma list of tables only SQLite has, none of them in the code (production: `ad_impressions,earnings,payouts`): `sqlite-to-pg` and `verify` leave them in the SQLite file and its backups and log each one's row count; every other table must still match. A name Postgres also has is never left out |
| `DB_BACKEND=pg` + `DATABASE_URL` | the switch: the app runs on that Postgres (the same URL as `CUTOVER_PG_URL`) |
| `BLOB_BACKEND=r2` | files from R2 (the `BLOB_*` keys are already set on both services) |

The code is the same before and after: `DB_BACKEND` alone chooses the database, so the switch and the rollback are
variable changes, not deploys of another commit. This works on today's single instance with the disk attached; PR 4
(the job leader, `/health` on Postgres, `scripts/migrate.js` as preDeploy, live handoff) is needed for several
instances and zero-downtime deploys afterwards, not for the cutover itself (the Postgres release migrates at boot,
under its advisory lock).

### 6.1 Staging (PR 6): two rehearsals and a rollback
Staging already keeps its files in R2 (`BLOB_BACKEND=r2`), so it has no files step. Database: `oomba-staging-db`.
1. Before: this PR deployed to staging; `oomba-staging-db` created, empty; from the staging shell,
   `node scripts/data-size.js` (sizes for the timing) and `node scripts/backup.js` (a copy of `brb.db` on the disk).
2. Copy. Set, in one save: `MAINTENANCE_MODE=1`, `CUTOVER_PG_URL=<oomba-staging-db Internal Database URL>`,
   `CUTOVER_TASK=sqlite-to-pg`. In the logs: a line per table (`copied <table> <rows> rows <checksum> <ms>`), then
   `verified 194 tables ...: every count and checksum matches` and `copied and verified N tables, R rows in T ms; no
   drift`, then `CUTOVER_TASK=sqlite-to-pg finished OK`. Note the time from the save to that line.
   - A refusal names what to fix and writes nothing: `The two schemas differ` (staging's SQLite is not at this
     release: deploy it first; a table only SQLite has that no code uses: name it in `CUTOVER_LEAVE_TABLES`), per-column counts of values Postgres would refuse (fix the rows, or for NUL only
     `CUTOVER_REPLACE_NUL=1`), `A foreign key does not hold` (orphan rows: fix them in SQLite). Then set
     `CUTOVER_TASK_RUN=2` and save to run it again.
   - `drift: <table>`: something wrote to SQLite during the copy. Look at which table; run again (step 6's way).
3. Switch. In one save: `DB_BACKEND=pg`, `DATABASE_URL=<the same URL>`; delete `CUTOVER_TASK` and `CUTOVER_PG_URL`. Keep
   `MAINTENANCE_MODE=1`. The boot log says `journalMode: "postgres"`. Optional check: `CUTOVER_TASK=verify` (with
   `DB_BACKEND=pg` it compares the now unused SQLite file with `DATABASE_URL`; a table the boot itself touches,
   such as a recovery or a sweep, may differ; any other difference is a stop).
4. Open: `MAINTENANCE_MODE=0`. Run the smoke test (docs/smoke-test.md) and the e2e suite against staging; use the
   site (sign in, a class, a live game, a Builder turn, a picture) and watch the logs for Postgres errors.
5. Rollback rehearsal (what production does up to 72 h after): set `MAINTENANCE_MODE=1`, `CUTOVER_TASK=pg-to-sqlite`.
   In the logs: a line per table, `verified ...: every count and checksum matches`, then `installed: the new file is
   now brb.db; the old one is cutover/brb-before-rollback-<time>.db` and `copied, verified and installed`. Then, in one
   save: delete `DB_BACKEND`, `DATABASE_URL` and `CUTOVER_TASK`; keep `BLOB_BACKEND=r2` (files written since the switch
   are only in R2). The boot log's `journalMode` is SQLite's again (not `postgres`). `MAINTENANCE_MODE=0`, smoke test again: what was
   written on Postgres in step 4 is there.
6. Second rehearsal, timed: `MAINTENANCE_MODE=1`, `CUTOVER_PG_URL=<URL>`, `CUTOVER_TASK=sqlite-to-pg`,
   `CUTOVER_TASK_RUN=2`, `CUTOVER_FORCE_EMPTY_TARGET=1` (staging only: the target holds the first copy). Then steps 3
   and 4, deleting `CUTOVER_FORCE_EMPTY_TARGET` and `CUTOVER_TASK_RUN` too. The second timing (save in step 2 to
   `MAINTENANCE_MODE=0` in step 4) is the production estimate.
7. Load test: `scripts/deploy-under-load.js --base=https://oomba-staging.onrender.com --service=<staging srv id>` with
   `RENDER_API_KEY`, `LOAD_USER`, `LOAD_PASS` (a staging teacher). While staging has the disk it FAILS (every deploy
   stops the old instance first): run it once for the baseline, and as the pass/fail check after PR 4 and the disk's
   removal.

### 6.2 Production (PR 7)
Database: `oomba-prod-db`. Production has the R2 keys but still keeps files on the disk.
1. Before (any day): staging passed 6.1 twice; the Cloudflare DPA is signed (section 9; no student file goes to R2
   before); `oomba-prod-db` created, empty; this PR deployed; a Render disk snapshot taken and `node scripts/backup.js`
   run from the shell. Announce the window.
2. The day before: `CUTOVER_TASK=files-to-r2` (no maintenance mode: the site keeps running). In the logs, a line per
   kind (`avatars: N files, M MB; copied N, already there 0, failed 0`) and the total; `failed 0` is required (else set
   `CUTOVER_TASK_RUN=retry` and save: it only copies what is missing). Delete `CUTOVER_TASK` when done.
3. The window, in this order, each a save and a wait for its log line:
   1. `MAINTENANCE_MODE=1`, `CUTOVER_TASK=files-to-r2`, `CUTOVER_TASK_RUN=window`: the files changed since the day
      before. Wait for `failed 0` and `finished OK`.
   2. `CUTOVER_PG_URL=<oomba-prod-db Internal Database URL>`, `CUTOVER_TASK=sqlite-to-pg`, delete `CUTOVER_TASK_RUN`.
      Wait for `every count and checksum matches`, `no drift`, `finished OK`. **Stop on anything else**: delete the
      `CUTOVER_*` variables and set `MAINTENANCE_MODE=0`; the site is back on SQLite and the disk, unchanged.
   3. The switch: `DB_BACKEND=pg`, `DATABASE_URL=<the same URL>`, `BLOB_BACKEND=r2`; delete `CUTOVER_TASK` and
      `CUTOVER_PG_URL`; keep `MAINTENANCE_MODE=1`. The boot log says `journalMode: "postgres"` and `blobs: "r2"`.
   4. `MAINTENANCE_MODE=0`; at once the smoke test against production and a quick look as a teacher (a class, a
      picture, a live game). Watch the logs for 15 minutes.
4. No DNS change and the same `SESSION_SECRET`: nobody is signed out.
5. Rollback:
   - Within the window, before people have used it: delete `DB_BACKEND` and `DATABASE_URL`, set `BLOB_BACKEND` back
     (delete it): the SQLite file and the disk were never changed after the copy, so the site is exactly as before.
   - Later (up to 72 h): the 6.1 step 5 way: `MAINTENANCE_MODE=1` + `CUTOVER_TASK=pg-to-sqlite`, wait for `copied,
     verified and installed`, then delete `DB_BACKEND`, `DATABASE_URL`, `CUTOVER_TASK`, **keep `BLOB_BACKEND=r2`**
     (files made since the switch are only in R2), `MAINTENANCE_MODE=0`. A Postgres-only migration made since the
     switch makes pg-to-sqlite refuse (the schemas differ): such a migration needs its own way back, so none ships in
     those 72 h.
   - The disk and its snapshot stay 14 days, then the disk is removed (PR 8): the first truly zero-downtime deploy, once
     PR 4 is in.
6. Monitoring for 14 days: memory (512 MB with Chromium plus the pool), Postgres CPU, connections and storage;
   `statement_timeout` and serialization errors in logs; 502s per deploy (target 0 after the disk is gone); a daily
   row-count look with `node scripts/data-size.js` from the shell (it measures Postgres when `DB_BACKEND=pg`). After the 14 days, delete `/data/cutover/` (snapshots are removed by
   each task; the rollback leaves the old file there).

## 7. Phased PRs
| # | PR | Days | Main risk |
|---|---|---|---|
| 0 | Measure `/data` and per-table sizes; owner decisions | 0.5 | None |
| 1 | `blobstore.js` (disk + R2), six directories switched, deletion and export via blobstore, `files-to-r2.js`; ships on SQLite | 3 to 4 | A missed path; access-check regressions (tests per route). Built; its synchronous callers and stories moved to the async API in PR 2a |
| 2 | Async `q`/`tx` with AsyncLocalStorage on SQLite, codemod, tests, race audit. Split into 2a to 2e below | 12 to 15 | Hidden read-modify-write races; unawaited promises (a check script) |
| 3 | pg adapter, baseline schema, dialect fixes, dual-adapter CI | 6 to 8 | Case sensitivity, bigint parsing, GROUP BY. Built (4 Dec 2026): "PR 3: what is built" below |
| 4 | Multi-instance readiness: advisory-lock jobs, recovery leases, DB rate limits, new `/health` (`SELECT 1` within 1 s + draining), `scripts/migrate.js`, preDeploy seed, live handoff | 5 to 7 | Double-run jobs; live resume edge cases. Built in three steps (4a fixes and scripts, 4b several instances, 4c live handoff): "PR 4: what is built" below |
| 5 | `sqlite-to-pg.js`, verify, `pg-to-sqlite.js`, `deploy-under-load.js` | 3 to 4 | Checksum normalisation. Built (5 Dec 2026), with `CUTOVER_TASK` to run them inside the web service: "PR 5: what is built" below |
| 6 | Staging cutover, 2 rehearsals, load test | 2 to 3 | Staging smaller than prod |
| 7 | Production cutover | 1 | Window overrun |
| 8 | After 14 days: drop the disk, Litestream, better-sqlite3, SQLite migrations; `scripts/backup.js` becomes `pg_dump` to R2 | 1 to 2 | None |
| | **Total** | **34 to 45** | |

PR 1 and the rate-limit part of PR 4 can ship before Postgres.

### How PR 2 is split (3 Dec 2026)
PR 2 touches about 5,000 call sites; one PR that size can't be reviewed or bisected, so it ships in parts, each with the
whole unit suite green on SQLite and production unchanged:

| # | PR | Status |
|---|---|---|
| 2a | Files: every remaining disk-only path (`*Sync`, `localPath`) moved to the blobstore's async API: dash pictures and PDFs, Hub files and an image's type, Builder uploads read for a turn, the AI voice cache check and clean-up, stories built in a temporary folder and put, served and deleted through it. Tests run each path on the disk and on R2 over a fake S3 (tests/unit/blob-paths.test.js) | Built |
| 2b | The async API beside the old one: `server/db/sqlite.js` adapter, `await q.get/all/run`, `await tx(async () => ...)` with AsyncLocalStorage (any `q` inside a transaction uses its connection), and `scripts/check-awaits.js` (an unawaited `q`/`tx` promise fails CI). Nothing moved yet. Built as `qa`/`txa` (`server/db/async.js`), renamed `q`/`tx` when 2d removes the sync ones; tests/unit/db-async.test.js, tests/unit/check-awaits.test.js | Built |
| 2c | The codemod (jscodeshift) and the first batches: leaf services (no callers in other services) and their tests, module by module, the suite green after each batch; each batch's read-modify-write sites listed for 2e. Built: `scripts/db-async-codemod.js` (tests/unit/db-async-codemod.test.js) and 13 services in two batches (below) | Built |
| 2d | The remaining services, routes, scripts and the boot path (`migrate()` at import, `recover()`s, jobs), then the 25 raw driver calls and the 15 `.pluck/.iterate/.raw`; the sync `q` is removed | Built: every service, route and script on the async API, the sync `q`/`tx` removed and `qa`/`txa` renamed `q`/`tx` (below) |
| 2e | The race audit: every one of the 231 `tx` blocks and each listed read-modify-write gets an atomic update, an upsert or a `tx` that reads inside it; race tests (100 parallel calls: AI spend, Builder turns, chat usage, login lockout, seat claims) . Built: `q.getForUpdate`/`allForUpdate`/`lock` (server/db/async.js), `server/db/claim.js`, the triage of all 495 listed functions with its verdicts in docs/plans/db-async-rmw.md, race tests in tests/unit/races.test.js, races-billing.test.js and beside each service's tests; what stays in-process for PR 4 is listed there | Built |

### PR 2c: what moved (4 Dec 2026)
`node scripts/db-async-codemod.js <files>` is a dry run; `--write` writes. It moves the files' own `q`/`tx` calls to
`await qa`/`await txa(async ...)`, then follows every function that became async to its callers in server/, scripts/
and tests/ (named, namespace and dynamic imports), adding `await`/`async` until nothing changes; `.map(cb)` becomes
`await Promise.all(list.map(async cb))`. It writes nothing and names the place when an `await` can't simply be added: a
filter/forEach/some/find/reduce/sort callback, any callback of something not known to await it (Express handlers,
node:test, timers, `then`, `txa` and a local helper that awaits its argument are known), a method, getter or
generator, `assert.throws`, or a function that became async but is passed as a value.

- **Batch 1** (6): flash-progress, library-suggest, time-master-levels, billing-ready, homeroom-overview, tts-built;
  with them the routes and tests that call them (routes/tts.js, games.js, progress.js, student-report.js,
  homeroom-overview.js). Its tests: 1,308 passed, 0 failed.
- **Batch 2** (7): homeroom-intro, homeroom-staged, move, proof-insights, student-report, also-played, teach-loop; with
  them routes/homeroom.js, progress.js, schools.js (`/teach`, `/class/:id`). By hand: the browser test's `until()` awaits
  its check.
- **Left for 2d, found by the dry runs**: badges (`navBadges` reaches `layout()`, so every page), traffic (a
  `res.on('finish')` callback and a registered job), stt-live (WebSocket callbacks and methods), plan-asks (a
  registered retention job and a panel passed as a value), smoke-seed (reaches `scripts/seed.js` and every test that
  seeds), rubric-standards (`rubricEvidence` is registered as a source and called synchronously by standards-ccss.js).
  Each needs its caller made async first (2d's order: the callers, then these).

**Read-modify-write for 2e** (each one's verdict and fix: docs/plans/db-async-rmw.md) (read, then a write, not in one transaction; the codemod lists those inside one file,
following its own helpers; one across modules added by hand):
- `services/homeroom-staged.js` `stage`, `unstage`: read the staged list, write it back (two tabs adding at once can
  lose one);
- `services/move.js` `complete`: whether it was done before, then INSERT OR IGNORE (the "first time" answer can be
  given twice);
- `services/proof-insights.js` `ask`: the cached read, then the insert (two asks can both call the AI);
- `services/flash-progress.js` `record`: the old marks (through `progress.get`), then the update (two saves at once
  can lose a miss).

### PR 2d: what moved (4 Dec 2026)
- **The codemod learned the repo's patterns** (scripts/db-async-codemod.js): a filter/forEach/some/every/find/
  findIndex/flatMap/reduce callback that becomes async is rewritten to the sequential helper of `server/db/each.js`
  (one item at a time, in order); `VC.dryRun(cb)` becomes `await VC.dryRunAsync(async cb)` (a `txa` that rolls back);
  `db.transaction(fn)()` becomes `await txa(async fn)`; it follows method registries (companion actions, the chat
  engine's surfaces and `apply()`, My library's kinds, the teachers' tool table) and hook registries (`onClassLeave`,
  `onAccountMerge`, `onSignIn`, ...), whose dispatch loops are awaited; it accepts async Express middleware and
  `jobs.register` callbacks, moves a default parameter that needs an await into the body, turns `assert.throws` into
  an awaited `assert.rejects`, and takes `--seed file:fn` and `--drop-stopped`. A `// db-async: awaited` marker on a
  method or callback says its callers were fixed by hand.
- **Batch 3** (42 files): routes (admin, auth, cs-quest, dash, digest, family, games, homeroom, lessons, number-quest,
  standards, studio, tts and more), the Builder's agent and runner, i18n, theme and 24 services (companion-build,
  digest, homeroom-present, homeroom-reading, lesson-templates, manip-drafts, proof-ai, proof-chat, stats, tts and
  more). By hand: server/index.js and shutdown.js await the Builder handoff and recovery.
- **Batch 4** (20 files): admin route and analytics, account and school delete, checkout, moderation, plan asks,
  publish, scores, the Builder's search log and five scripts.
- Landed on main with main's newer code reconciled: every call of a function these batches made async in code main
  gained since (the Hub Teacher Area, windows, slides, Fraction Lab, sign-up checks, brands) was checked; the conflicts
  were the teacher brand panel, the Hub's slides flag, the chat's diagrams and the brand logos on delete.
- **The final batch**: every remaining service, route and script (the promo and video scripts too) and the boot path's
  recoveries and jobs on `qa`/`txa`, and the tests' own sync `q` calls converted. The callers the codemod could not
  follow were found by a cross-module scan for unawaited calls and by a scan for a promise used as a value (a
  condition, `!`, an operand, a property, a template, an argument), and fixed by hand: the Oomba chat's Teacher-plan
  route gate (`req.user && CO.companionFor(...)` was a truthy promise that let everyone through), `/api/companion/prefs`,
  stories.js `companionFor`, family.js `customerOf`, staff invites' `.catch`, companion-tools' filter, seed.js
  `seedOfficial`, the Builder mock's `tools.exec`. A write a caller can't wait for (an event listener, a stream's send)
  goes through `server/db/background.js` (runs now, logs a failure, never throws). The Builder runner delivers its
  lookup events (version, done, turn) through a queue per viewer and, at a checkpoint and a build's end, waits
  (`caughtUp`) for what it sent to reach every viewer and for follow-ups past screening to be stored; `shutdown.js`
  awaits an async stop within the grace. Calls tests leave pending on purpose stay unawaited (admin-alerts `runDue`,
  the Builder follow-up tests' `send`).
- **Main's newer code** (Hub windows, slides, brands, Fraction Lab, usernames, the class page's Google card, signup
  checks) reconciled: its calls of functions now async awaited (and `fractionGame`, `unreadHref`, the account menu's
  news list made async), its tests' sync `q` converted.
- **A check for the bug class**: `scripts/check-promise-uses.js` finds a promise used as a value (a condition, `!`, an
  operand, a property, a template, an argument, mixed through `&&`/`||`/`?:`) and an async function given to an array
  method that won't wait; tests/unit/check-promise-uses.test.js (skipped without jscodeshift).
- **The sync API removed, and the rename** (the last step): server/db.js exports only `q`, `tx` and `inTx` (were
  `qa`, `txa`, `inAsyncTx`) over server/db/async.js, without `syncWrite` and its strict/warn options; verify-change's
  `dryRun` is the async one (was `dryRunAsync`; the sync one, unused, removed); friend codes come from an async lookup
  (auth.js `friendCode`). The rename is by scope: only the database API's names, never a local of the same name (a
  `qa` of questions and answers in parents.js, a test's `qa`). scripts/check-awaits.js checks `q`/`tx`;
  tests/unit/db-async.test.js tests the API on its own. The codemod and its test are removed with the calls it rewrote
  (jscodeshift stays: check-promise-uses reads with its @babel/parser). Two tests that reached the database through a
  helper's re-export or `(await import(...)).q` were awaited by hand. The raw handle `db` is left only for `migrate()`
  at import (SQLite-only; scripts/migrate.js for Postgres, PR 4), the friend-code backfill inside it, `data-size.js`
  (SQLite's own statistics), scripts/export-session-secret.js and scripts/audit-builder-timers.js.

**Read-modify-write for 2e** (each one's verdict and fix: docs/plans/db-async-rmw.md) (from the codemod's run over every moved file, 500 functions in 95 files: each reads, then
writes, outside one transaction, within its file, following its own helpers). Besides these: dash `ensureLayouts`
(`BEGIN IMMEDIATE` only on SQLite), the Builder chat's `appendChat` order (it relies on the order `txa` calls start),
and the `Promise.all` maps that write (each item's writes run concurrently on Postgres).
- `server/services/classlive-sets.js`: createSet, updateSet, copySet, archiveSet
- `server/services/game-sets.js`: save, insert, dropFlashPics, remove, rename, duplicate
- `server/services/shots.js`: takeShot
- `server/services/digest.js`: claim, runDue
- `server/services/companion.js`: ensureChat, setWeb, addDoc, addImage, setOpen, (a callback), applyAll, prune, trimHistory, reset, openPast, deletePast, act, askPick, assignPick, resume, dismissSheet, bookAct, moveCard
- `server/services/homeroom-look.js`: listFor
- `server/services/story-jobs.js`: create, recover, requestRemake, finishRemake, decide
- `server/services/school-billing.js`: requestInvoice, cancelRequest, closeRequest, (a callback)
- `server/services/homeroom-tools.js`: storedOf, handOutTool, removeTool, keepOpen, takeAllOff, roomOf
- `server/services/smoke-seed.js`: smokeSeed
- `server/services/proof-ai.js`: draftPassages, scanPassage, whyLines
- `server/services/staff-email-invites.js`: createInvite, renewInvite, cancelInvite, answer
- `server/services/plan-asks.js`: ask
- `server/services/billing.js`: applySubscription, (a callback), processEvent
- `server/services/classlive-teams.js`: saveClassPlan, saveClassTeams
- `server/services/google.js`: unlink, upsertInvite, createClassInvites, createStaffInvite, applyInvites, applyClassroomPending, decide
- `server/services/number-quest-placement.js`: savePlacement, startRun, answerRun, finishEarly, confirmRetake, overrideStartNode, setPlacementDisabled, recordStartCheck
- `server/services/homeroom-live.js`: moveLine, raiseHand, lowerHand, teacherHands
- `server/services/friends.js`: codeOf, addByCode, accept
- `server/services/homeroom-plan.js`: savePlan, usePlan, runAction
- `server/services/playthrough.js`: ensure
- `server/services/number-quest-progress.js`: award, completeLap
- `server/services/flash-pics.js`: upload, paint, pruneUnused, (a callback)
- `server/services/brands.js`: saveOwnBrand, clearOwnBrand, copySchoolBrand
- `server/services/grammar-lab.js`: (a callback), readRun, startRun, answerRun, roomOpen, roomSave, markRoomPassed
- `server/services/oomba-chat.js`: current, dismiss, send, addTurn, removeTurn, undo, setStep, end, (a callback), recover
- `server/services/admin-alerts.js`: deliver, runDue, sendTest
- `server/services/notebook.js`: addTabRow, ensure, mine, tabs, savePage, handoutPage, (a callback)
- `server/services/schools.js`: updateSchool, addMember, inviteStaff, cancelInvite, answerInvite, updateMember, removeMember, notStaff, createSchoolAccount, createClass, updateClass, archiveClass, deleteClass, newCode, addToClass, moveStudent, requestJoin, approveRequest, declineRequest, mergeSchoolAccount
- `server/services/homeroom-reading.js`: handOutReading, choose, progress, quiz, answer, saveNotes, saveK2Notes
- `server/services/family.js`: ensureFamily, createCode, answer, childLeaves, redeem, removeChild, createChildAccount, adminUnlink, unlinkAll
- `server/services/storybook-draw.js`: queueBook, retryHeld, redraw, repaint, drawJob, (a callback)
- `server/services/flash-share.js`: setShare, hide
- `server/services/classlive-results.js`: retention, forgetUser
- `server/services/homeroom-present.js`: setPresent
- `server/services/companion-settings.js`: setPrefs
- `server/services/account-delete.js`: deleteAccount, adminDeleteAccount
- `server/services/email.js`: send
- `server/services/companion-build.js`: act
- `server/services/gclassroom.js`: updateScopes, disconnect, accessToken, withToken, link, unlink, setAuto, setTopicName, topicFor, importRoster, settleLeaver, publish, sendGrades, announce, announcePoint, unannouncePoint, autoGrades, autoRoster, forgetUser
- `server/services/manip-tasks.js`: practiceCheck
- `server/services/school-requests.js`: createRequest, createForSchool, close, reopen
- `server/services/manipulatives.js`: prune, saveBoard, openBoard, deleteBoard, renameBoard, duplicateBoard, addRecent, autosave, createSession, loadBoard, join, teacherView, push, end, reopen, renameSession, deleteSession, keepStep, step, pace, saveArea, showWork
- `server/services/game-folders.js`: createFolder, renameFolder, deleteFolder, moveFolder, orderFolders, orderGames, shareFolder, copyFolder, addGame, removeGame, addItem, removeItem
- `server/services/lesson-templates.js`: materialise, resetLesson
- `server/services/figures-steps.js`: saveToLesson, draftedStep
- `server/services/tts.js`: cached, synthesize, cleanup
- `server/services/homeroom-staged.js`: stage, unstage
- `server/services/oomba-jobs.js`: setCard, pump, start, idle
- `server/services/figures.js`: createWorksheet, updateWorksheet, deleteWorksheet, addItem, updateItem, deleteItem, moveItem, regenItem, swapItem, savePreset, draftWorksheet, draftTest
- `server/services/nudges.js`: (a callback), runDue
- `server/services/homeroom-week.js`: dayAction
- `server/services/checkout.js`: endOpenSession, (a callback)
- `server/services/hub-files.js`: keep, remove, setBoard
- `server/services/lessons.js`: createFolder, renameFolder, deleteFolder, moveFolder, createLesson, updateLesson, deleteLesson, moveLesson, shift, reorderLesson, reorderFolder, copyLesson, addStep, addQuizStep, addFiguresStep, addProofStep, addManipStep, addGrammarStep, updateStep, deleteStep, reorderStep, setStudents, renameUnit, deleteUnit, reorderUnit, assign, updateAssignment, unassign, assignAgain, reorderAssignment
- `server/services/homeroom-attendance.js`: mark, ask, answerAsk
- `server/services/moderation.js`: hideMessage, dismissChatReport, banSender, banUser, unbanUser
- `server/services/proof-insights.js`: ask
- `server/services/progress.js`: upsert, markDone, answer, quizAnswer, figuresAnswer, proofAnswer, proofHint, storyStep, gameStarted, gameTime, gameScore, gameProgress, backfillOutof, review, courseStep, manipAnswer
- `server/services/dash.js`: ensureLayouts, createLayout, updateLayout, useLayout, deleteLayout, publishPins, saveStudent, addLink, removeLink, push, endPush, buildCheck, hidePush, liveState, dropTimers, retimeTimers, timerAction, pickerAction, helpAsk, helpTeacher, createCheck, endCheck, saveCheck, answerCheck, savePicture, removePicture, savePdf, stage5Live, passStudent, passTeacher, pointsAction, goalAction, postPoint, setMood, forgetUser
- `server/services/sparks.js`: take, giveBack, packForSession, handleEvent, endPack, refundPack, grant, revoke
- `server/services/homeroom-aides.js`: invite, addStaff, renew, accept
- `server/services/homeroom-handouts.js`: setFeedback, setGrade, handOut, handOutTask, handOutGrammar
- `server/services/homeroom-supports.js`: setSimple
- `server/services/companion-tools.js`: startFromPage, saveBoard, saveSheet, ensureBase, addVersion
- `server/services/homeroom.js`: save, saveSeats, saveTeams, setLive, saveDoodle, (a callback)
- `server/services/classlive-settings.js`: saveQuickPref, saveBankPref, savePrefs
- `server/services/teacher-plan.js`: assignSeat, saveTrialEmail, (a callback)
- `server/services/homeroom-marks.js`: saveMine
- `server/services/storybook.js`: sendMessage, saveBook, deleteBook, renameBook, duplicateBook, pruneEmpty, retryDraft, setShared, addPic, removePic, progress, applyBook, undoChange, forgetUser
- `server/services/proof-chat.js`: chatFor, send, applied, (a callback)
- `server/services/homeroom-sub.js`: createLink, revoke, markSeen
- `server/services/games.js`: toggleLike, endPlay, submitScore, updateMeta, restoreVersion
- `server/services/chat.js`: recordBlocked, send, report
- `server/services/standards-ccss.js`: addTag
- `server/services/team.js`: sendDirect, reply, sendAnnouncement, unsendDirect, unsendAnnouncement, sendWelcome, welcomeTeacher, (a callback)
- `server/services/school-delete.js`: deleteSchool
- `server/services/homeroom-lessons.js`: saveLesson, duplicateLesson, deleteLesson
- `server/services/companion-book.js`: start
- `server/services/move.js`: complete
- `server/services/dash-calendar.js`: connectFeed, dropFeed, forgetFeedsOf
- `server/services/homeroom-signin.js`: openSignin, (a callback), checkPictures, markDevice, setMode, unlock
- `server/services/figures-chat.js`: applyPlan, undoPlan
- `server/services/manip-drafts.js`: start, seen, setStep, (a callback), recover
- `server/services/reading-fluency.js`: copyStarter, addPassage, addOombaPassage, updatePassage, removePassage, estimatePassageLevel, saveReading, correctReading, removeReading, refreshLevels
- `server/services/courses.js`: applyPendingWins
- `server/services/rubrics.js`: createRubric, updateRubric, copyRubric, deleteRubric, saveScore
- `server/services/library.js`: freshForAssignment, upsertRead, progress, answer, assignStory
- `server/builder/uploads.js`: saveUpload
- `server/builder/usage.js`: takeTurn
- `server/builder/chat.js`: saveChat
- `server/auth.js`: createGuest, changeUsername, notePasswordLength, startSession, sessionMiddleware
- `server/routes/admin.js`: (a callback)
- `server/routes/games.js`: (a callback)
- `scripts/seed.js`: replaceMemberGames, seedAdmin, seed, seedOfficial, seedDemoTeacher, swapHiddenDemoSteps

Before `BLOB_BACKEND=r2` is switched on (independent of 2b to 2e): the Cloudflare DPA signed and recorded (section 9),
then on staging `scripts/files-to-r2.js --copy`, the switch, and a smoke of pictures, Hub files, uploads, AI voices and
a story. `/health` still checks the data folder (it changes with the database, PR 4).

### PR 3: what is built (4 Dec 2026)
docs/decisions.md "Zero-downtime deploys: the Postgres adapter (4 Dec 2026)". `DB_BACKEND=pg` with `DATABASE_URL`
runs the app on Postgres; nothing selects it in production (render.yaml sets neither), so production stays on SQLite.

**Running the suite on Postgres.** Any local Postgres 14 or newer (17 in CI) where you can create databases:
- Docker: `docker run -d --name oomba-pg -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:17`, then
  `PG_TEST_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:pg`.
- Without Docker (Debian/Ubuntu): `apt-get install postgresql`, then as the postgres user
  `initdb -D <dir> -A trust && pg_ctl -D <dir> -o "-p 55432 -k /tmp" -l <dir>/log start`, and
  `PG_TEST_URL=postgres://postgres@127.0.0.1:55432/postgres npm run test:pg`.
- Some files only: `PG_TEST_URL=... node scripts/test-pg.js tests/unit/billing.test.js`. `PG_ERROR_LOG=<file>` writes
  every statement Postgres refused (code, message, SQL, the caller), one JSON line each, never the parameters.
- test-pg.js refuses a host that isn't local (it creates and drops `oomba_t_*` and `oomba_tpl_*` databases);
  `PG_TEST_ANY_HOST=1` is for a CI service container only. Never point it at a Render database.
- A new SQLite migration before the cutover: `npm run pg:baseline` regenerates the baseline (db-pg.test.js fails
  until it is). After the cutover, schema changes are new files in `server/migrations-pg/`.

**Where the suite stands** (4 Dec 2026, local Postgres 16, `--test-concurrency=4`): the
last full run before the 3c fixes passed 1362 tests and failed 29 of about 1580. By cause:
- Also failing on main (SQLite too): the i18n English list (nl.json), arithmetic-lab-audit5 8.12, builder-kit2
  playtest.
- The Builder runner's hand-off race (builder-followups FU-5 to FU-24, builder-claude CL-9, builder-http HTTP-12):
  `isBusy()` is false between `ended()` and `carryOver()`, a gap Postgres's real I/O opens. Fix in PR 4.
- Timing under load (pg is slower per query than in-process SQLite): linear-time 2 MB, builder-audit5 #3, companion
  browser timeouts, classlive-results, manip-saving "resumed 2 vs 1".
- companion-build hangs: fixed in 3c (pooled transactions wait for nested work; `afterCommit`).
- billing-setup's key scan needs a git checkout (a snapshot without `.git` only).
Only one statement was refused by Postgres in the whole run, on purpose (a unique-violation test).

**Left for PR 4 and 5** (besides the failures above):
- `scripts/migrate.js` as Render's preDeploy (today pg-boot.js migrates at boot, under the advisory lock), and the
  seed (`scripts/seed.js`) run there rather than at boot.
- `/health` within 1 s on Postgres (`SELECT 1` with a time limit) and the draining state; health.js only swaps the
  query today.
- Jobs and recovery on several instances: the advisory-lock job leader, recovery leases for the Builder, chat and
  manipulative drafts (their start-up `recover()`s would take over each other's work), the in-process Builder start
  gate and chat queue, Stripe calls chained per process, the in-memory rate limits (move to the database).
- The Builder runner's hand-off to a follow-on build: `isBusy` is false for a moment between the build and the one it
  carries on into (`ended()` drops the job before `carryOver()` awaits). Unseen on SQLite; Postgres's latency shows it
  (builder-followups FU-5 to FU-21). Fix with the leases above.
- `scripts/sqlite-to-pg.js` and its verification (section 4): tables in foreign key order with COPY, SQLite's rowid
  into each table's `rowid` column, identity sequences reset (`setval` to the max id and max rowid), text checked as
  valid UTF-8 (Postgres refuses NUL bytes in text), then counts and checksums; and `scripts/pg-to-sqlite.js` back. Built in PR 5 (batched INSERTs, not COPY: below).
- Scripts that read the SQLite file (`scripts/backup.js`, `export-data.js`, `data-size.js` measureDb) say so and stop
  on Postgres: backup becomes `pg_dump` to R2 (PR 8), export and data-size get a Postgres path (built in PR 5).
- Runners woken by a timer from code that may be inside a transaction (`setImmediate(kick)` in shots.js, flash-pics.js,
  storybook-draw.js, the Builder runner): on Postgres the woken work joins the open transaction or misses its rows.
  Wake them with `afterCommit` (server/db/async.js), as services/oomba-jobs.js now does.
- The aborted-transaction sites: code that catches a failed statement inside a `tx` and goes on (a unique key hit, then
  an update) needs a nested `tx` on Postgres; found by the failures above, none known left in what the suite covers.

### PR 5: what is built (5 Dec 2026)
docs/decisions.md "Zero-downtime deploys: the data copy (5 Dec 2026)". Nothing runs unless someone sets it; production
is unchanged.
- `server/db/data-copy.js`, with `scripts/sqlite-to-pg.js` and `scripts/pg-to-sqlite.js` around it: the copy in one
  transaction (foreign keys dropped and added back, tables in foreign-key order, batched INSERTs, rowids kept, identity
  sequences reset), the checks before a row moves (schemas equal, storage classes, NOT NULL, strict UTF-8, NUL refused
  or replaced with `--replace-nul`), and the verification (per table row count and an order-independent checksum of
  normalised values, the same code on both sides; exit 1 on any difference). `--verify-only` compares without writing.
  The way back builds a fresh SQLite file with migrate() (`server/db/fresh-sqlite.js`) and verifies it the same way;
  `--install` puts it in place on the Postgres release.
- `scripts/export-data.js` on Postgres packs a checked SQLite copy; `scripts/data-size.js` measures Postgres
  (`pg_total_relation_size`; `--pg-env=CUTOVER_PG_URL` for the target before the switch).
- `CUTOVER_TASK` (server/services/cutover-task.js, scripts/cutover-task.js): `files-to-r2`, `sqlite-to-pg`, `verify`,
  `pg-to-sqlite` run inside the web service, once, in a child process, with the rules in section 6.
- `scripts/deploy-under-load.js` (section 5.4): refuses anything not plainly staging unless `--i-mean-production`; run
  only against a local server so far (a steady server passes; a restart mid-run fails as it should).
- Tests: tests/unit/data-copy.test.js and cutover-task.test.js (a round trip of BLOBs, NULLs, unicode, a BOM, integers
  past 2^53 and at the int64 limits, 0/1 flags, JSON text, floats including the infinities, rowid gaps, AUTOINCREMENT
  gaps and a WITHOUT ROWID table; every refusal; no row data in any output; need `PG_TEST_URL`, skipped without),
  tests/unit/deploy-under-load.test.js. A full copy of the seeded database (`scripts/seed.js` with the smoke accounts:
  194 tables, 301 rows, 21 MB with the launch games' HTML) went over and back in about 1.3 s each way, every checksum
  equal.
- Left for PR 6 and later: the staging rehearsals (6.1) with real data; "no job ran twice" and "no Builder turn
  duplicated" are checked by hand during the load test (from outside they cannot be seen); `deploy-under-load.js` can
  only pass once PR 4 is in and the disk is gone. R2 to disk has no copy back: a rollback keeps `BLOB_BACKEND=r2`.

### PR 4: what is built (5 Dec 2026)
Three commits, each separately mergeable, each leaving SQLite production as it was; nothing switches staging or
production to Postgres and render.yaml is unchanged (its database, disk and preDeploy wait for the owner, PR 6/7).

**4a: small fixes and scripts** (docs/decisions.md "Zero-downtime deploys: small fixes and scripts (5 Dec 2026)"):
- Timer-woken runners (shots.js, flash-pics.js, storybook-draw.js, the Builder runner's `start`) wake with
  `afterCommit`; a build's start also after a rollback (`{ always: true }`).
- The Builder hand-off race: a `carrying` map holds the game from the moment the ended build leaves `jobs` until the
  next one is in it; `isBusy`/`busyCount` count it and a message sent meanwhile joins the next build (FU-25).
- `/health`: `SELECT 1` within 1 s on Postgres; 503 `draining` at once from SIGTERM on, on both, without a query; the
  SQLite checks as before; no disk check on Postgres with R2.
- `scripts/migrate.js` (`npm run migrate`; tests/unit/migrate-script.test.js on both databases) and `scripts/seed.js`
  as the pre-deploy pair for later. Boot still migrates and seeds.

**4b: several instances** (docs/decisions.md "Zero-downtime deploys: several instances (5 Dec 2026)"):
- Scheduled jobs: one leader on Postgres (server/db/leader.js, `pg_try_advisory_lock` on its own connection, retried
  every 10 s, unlocked at shutdown); SQLite runs them at once.
- Recovery leases (server/db/lease.js, migration 0167) on builder_turns, manip_drafts, oomba_turns and oomba_jobs:
  renewed every 15 s, handed off at shutdown; on Postgres recover() takes only free rows, and a 15 s sweep takes what
  another instance handed off or stopped renewing.
- In-process items of docs/plans/db-async-rmw.md "Left for PR 4": the Builder start gate (`q.lock` + the unique
  index), Stripe syncs (`claim.js exclusive` per subscription on Postgres); the chat order was already locked.
- Security rate limits in `rate_buckets` (migration 0168, UNLOGGED on Postgres) with an atomic upsert;
  `sharedTry` for check-then-count flows. The rest stay in memory. `npm run pg:baseline` regenerated
  (`UNLOGGED_TABLES` in scripts/pg-baseline.js).
- Tests: tests/unit/multi-instance.test.js (two leaders on Postgres, lease expiry and takeover, 100 parallel bucket
  calls, `exclusive`), builder-runner RUN-25 (another instance's build).

**4c: live handoff** (docs/decisions.md "Zero-downtime deploys: live handoff (5 Dec 2026)"; owner decision 4):
- At drain each open Oomba Live room (services/classlive-sessions.js) is paused if in play and parked in a
  `live_handoff` row (migration 0169, UNLOGGED on Postgres), its sockets closed with 4503; the next instance takes it
  on the first reconnect (hello, join by code, a live page, the host's next room) or by the minute's job, with one
  `DELETE ... RETURNING`; a row past 10 minutes is ended with its results saved. Never in SQLite backup or export
  copies (`scrubSqliteCopy`); PR 8's `pg_dump` must use `--exclude-table-data=live_handoff`.
- The manipulatives live room (services/manip-socket.js; docs/decisions.md "Zero-downtime deploys: the manipulatives
  room's handoff (5 Dec 2026)"): its boards, work and step were always in the database; at drain its memory-only part
  (raised hands, "Check my answers" counts, the last "Bring everyone to me") is parked in a `manip_handoff` row
  (migration 0170, server/migrations-pg/0004, UNLOGGED) and its sockets closed with 4503; the socket's gate, the room
  page or the minute's job takes it back; 10 minutes at most. PR 8's `pg_dump` must also use
  `--exclude-table-data=manip_handoff`. tests/unit/manip-handoff.test.js.
- Tests: tests/unit/live-handoff.test.js (snapshot, park, restore after a restart on SQLite, takers, draining, expiry).

## 8. Owner decisions (recommendation first)
1. Cost: about +$26/mo production and +$6/mo staging. Alternative: Basic-256mb production ($6) if Phase 0 shows under 200 MB.
2. Storage provider: Cloudflare R2. Alternatives: AWS S3 or B2.
3. Region: US (Render Oregon, R2 hint WNAM), matching today. EU only if EU schools sign (R2 EU jurisdiction, Render Frankfurt).
4. Live handoff snapshot: allow a 10-minute, delete-on-resume `live_handoff` row (a `docs/legal-review.md` item). Otherwise live sessions still end on each deploy.
5. Cutover window: a Saturday early morning, US Pacific.
6. Seed safety scan: keep it, moved to preDeploy (no user-visible cost).

## 9. Privacy and safety
- Processors: student data goes only to Render (already a processor) and Cloudflare (new). Before PR 1 reaches
  production: sign Cloudflare's DPA and add it to `docs/third-party.md`, `docs/legal-review.md` and the privacy policy.
- Bucket: private, no public access, no `r2.dev` URL; scoped tokens per environment; keys as Render secrets, never in
  `render.yaml`; encryption at rest on both providers.
- Backups: Render point-in-time recovery plus a nightly `pg_dump` and file manifest to a separate object-locked bucket
  (30-day retention); the deletion policy states deleted accounts leave backups within 30 days; `docs/runbook-restore.md`
  rewritten for Postgres + R2.
- Account and school deletion still remove every blob, tested on both blobstore backends.
- Live handoff rows hold no more than the in-memory room, are `UNLOGGED` (not in backups) and deleted within 10 minutes.

## 10. The lighter option: what to keep
Keep two cheap pieces regardless: client websocket reconnect with backoff plus one retry of idempotent GETs on 502/503
with a small "reconnecting" toast (covers the overlap and edge hiccups), and `MAINTENANCE_MODE` for the cutover. A
full-page "Oomba is updating" screen isn't needed once deploys are zero-downtime.

**Built (3 Dec 2026)**, as the stopgap until then (docs/decisions.md "Deploys: the Oomba is updating screen (3 Dec
2026)"): `public/js/updating.js` on every page shows "Oomba is updating. Back in a moment…" when a same-origin fetch gets
the edge's 502/503/504 or a network error, polls `/health` with backoff, then hides it and retries a GET or HEAD once
(never a POST/PUT/PATCH/DELETE); the app marks its own answers (`X-Oomba: app`) so maintenance mode is never taken for a
deploy. `public/sw-updating.js` answers only page loads, network first, with the saved `/updating.html` (which reloads by
itself) when the load fails. It has a kill switch (`KILL`/`SW_ON`). The bar stays after zero-downtime deploys as the
edge-hiccup cover above; the full-page screen then simply never shows.

### Critical files
`server/db.js`, `render.yaml`, `server/index.js`, `server/services/jobs.js`, `server/services/classlive-sessions.js`,
`server/services/health.js`, `server/services/account-delete.js`, `scripts/entrypoint.sh`, `Dockerfile`.
