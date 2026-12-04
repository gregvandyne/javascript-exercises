# Zero-downtime deploys: move off the persistent disk

Status: decided by the owner on 3 Dec 2026 (section 0). PR 0 (`scripts/data-size.js`), PR 1 (`server/services/blobstore.js`, disk by default; docs/decisions.md "Zero-downtime deploys: the blobstore") PR 2a (every file through the blobstore's async API, so `BLOB_BACKEND=r2` works end to end for files; docs/decisions.md "Zero-downtime deploys: every file through the blobstore") PR 2b (the async database API `qa`/`txa` beside the sync `q`/`tx`, and `scripts/check-awaits.js`; docs/decisions.md "Zero-downtime deploys: the async database API") PR 2c (the codemod and the first 13 services; docs/decisions.md "Zero-downtime deploys: the codemod") and PR 2d (every call async, the sync API removed and `qa`/`txa` renamed `q`/`tx`; docs/decisions.md "Zero-downtime deploys: every call async") are built; production stays on the disk. PR 2 is split into 2a to 2e (section 7). Scope: the full fix (Render Postgres plus object storage, no disk). The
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

Done (4 Dec 2026):
- **Cloudflare's DPA is signed** (the owner; recorded in docs/legal-review.md "Cloudflare (R2) as a processor"). The
  privacy page and /compliance "Who else receives data" still have to name Cloudflare before `BLOB_BACKEND=r2` is
  switched on in production (section 9); production is still on the disk.
- **The Render Postgres databases are approved and created**, both Postgres 17 in Oregon on Basic-256mb, with no
  outside IP allowed (internal URL only), in the same workspace as the web services:

  | Environment | Name | Id | Disk |
  | --- | --- | --- | --- |
  | Staging | `oomba-staging-db` | `dpg-dc951kflk1mc73dqu5ig-a` | 1 GB |
  | Production | `oomba-prod-db` | `dpg-dc951knlk1mc73dqu6dg-a` | 5 GB (the SQLite file is 191 MB; a disk can grow, never shrink) |

  Nothing connects to them yet: the app reads `DATABASE_URL` only from PR 3 on, and production moves at the cutover
  (PR 7). Their connection strings are Render secrets, set on the services when those PRs need them, never in
  `render.yaml` or the repository. Check point-in-time recovery and the backup window on each in the Render dashboard
  before the cutover (section 9).
- **Staging is on R2** (4 Dec 2026): `scripts/files-to-r2.js --copy` put all 158 of staging's files (6.6 MB: 115 shots,
  15 dash pictures, 28 AI voice clips) in `oomba-staging`, each checked by size and sha256, none failed; then
  `BLOB_BACKEND=r2` and a deploy. The boot log says `"blobs":"r2"` with no storage errors. Staging's disk still holds the
  files, so removing `BLOB_BACKEND` and redeploying puts it back. Production's bucket is `oomba-prod` (its
  `BLOB_BUCKET` had a typo, `oomba_prod`, fixed the same day); production stays on the disk until /privacy and
  /compliance name Cloudflare.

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

## 6. Cutover runbook (production)
1. T-7 days: staging passed the rehearsal twice and the load test; window announced; prod Postgres and R2 created empty.
2. T-1 day: bulk `files-to-r2.js` against production; manual SQLite backup to R2; Render disk snapshot confirmed.
3. Window (recommend Saturday 06:00 to 07:00 US Pacific). Expected one-time downtime 15 to 40 minutes, depending on
   Phase 0's size:
   1. `MAINTENANCE_MODE=1` (exists: a 503 "moving" page, health stays 200); wait 2 minutes for drains.
   2. Final `files-to-r2.js` delta, `sqlite-to-pg.js`, verification; stop on any mismatch.
   3. Deploy the Postgres release with `DATABASE_URL` and `BLOB_*` set; the disk stays attached, unused.
   4. Smoke against production; `MAINTENANCE_MODE=0`.
4. No DNS change, same `SESSION_SECRET`: nobody is signed out.
5. Rollback: within the window, redeploy the previous commit (disk untouched). Up to 72 h after, `scripts/pg-to-sqlite.js`
   and redeploy the previous commit (rehearsed on staging). The disk and its snapshot stay 14 days, then the disk is
   removed from the dashboard and `render.yaml`: the first truly zero-downtime deploy.
6. Monitoring for 14 days: memory (512 MB with Chromium plus the pool), Postgres CPU, connections and storage;
   `statement_timeout` and serialization errors in logs; 502s per deploy (target 0); a daily row-count spot check.

## 7. Phased PRs
| # | PR | Days | Main risk |
|---|---|---|---|
| 0 | Measure `/data` and per-table sizes; owner decisions | 0.5 | None |
| 1 | `blobstore.js` (disk + R2), six directories switched, deletion and export via blobstore, `files-to-r2.js`; ships on SQLite | 3 to 4 | A missed path; access-check regressions (tests per route). Built; its synchronous callers and stories moved to the async API in PR 2a |
| 2 | Async `q`/`tx` with AsyncLocalStorage on SQLite, codemod, tests, race audit. Split into 2a to 2e below | 12 to 15 | Hidden read-modify-write races; unawaited promises (a check script) |
| 3 | pg adapter, baseline schema, dialect fixes, dual-adapter CI | 6 to 8 | Case sensitivity, bigint parsing, GROUP BY |
| 4 | Multi-instance readiness: advisory-lock jobs, recovery leases, DB rate limits, new `/health` (`SELECT 1` within 1 s + draining), `scripts/migrate.js`, preDeploy seed, live handoff | 5 to 7 | Double-run jobs; live resume edge cases |
| 5 | `sqlite-to-pg.js`, verify, `pg-to-sqlite.js`, `deploy-under-load.js` | 3 to 4 | Checksum normalisation |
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
| 2d | The remaining services, routes, scripts and the boot path (`migrate()` at import, `recover()`s, jobs), then the 25 raw driver calls and the 15 `.pluck/.iterate/.raw`; the sync `q` is removed. Built: every call on the async API, `qa`/`txa` renamed `q`/`tx` (below); the read-modify-write list for 2e in docs/plans/db-async-rmw.md | Built |
| 2e | The race audit: every one of the 231 `tx` blocks and each listed read-modify-write gets an atomic update, an upsert or a `tx` that reads inside it; race tests (100 parallel calls: AI spend, Builder turns, chat usage, login lockout, seat claims) | |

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

**Read-modify-write for 2e** (read, then a write, not in one transaction; the codemod lists those inside one file,
following its own helpers; one across modules added by hand):
- `services/homeroom-staged.js` `stage`, `unstage`: read the staged list, write it back (two tabs adding at once can
  lose one);
- `services/move.js` `complete`: whether it was done before, then INSERT OR IGNORE (the "first time" answer can be
  given twice);
- `services/proof-insights.js` `ask`: the cached read, then the insert (two asks can both call the AI);
- `services/flash-progress.js` `record`: the old marks (through `progress.get`), then the update (two saves at once
  can lose a miss).

### PR 2d: what moved (4 Dec 2026)
Every service, route, script, test and the boot path now use the async API; the sync `q`/`tx` are gone, and `qa`/`txa`
took their names (`q`, `tx`; `inAsyncTx` is `inTx`, `dryRunAsync` is `dryRun`). Four batches with the codemod (about
3,800 functions made async across 811 files in the last one), then the tests' own sync calls, then the rename (a
scope-aware rename of the database API's names only, never a local of the same name). The codemod
(`scripts/db-async-codemod.js`) and its test were removed with the sync API: they rewrite calls that no longer exist.

- **What the codemod couldn't see, found by three extra checks** (all run over server/, scripts/ and tests/ before the
  rename): a cross-module scan for calls of async functions that aren't awaited (it follows re-exported namespaces in
  test helpers, destructuring from a namespace, `export { x }`, aliases, local wrappers, the left side of `||` and async
  functions handed to array methods); the TypeScript checker over the JavaScript (`no-floating-promises`,
  `no-misused-promises` with conditionals); and a type walk for a promise used as a truth value, compared, put in a
  template or read as an object. Each find was fixed by hand. The serious ones were gates that a promise always passes:
  the Oomba chat's Teacher-plan gate in `routes/companion*.js` (`req.user && CO.companionFor(req.user)`), and, in
  main's new code merged in, the brand and deck routes' teacher check (`routes/decks.js`) and `canSetSchoolBrand`. All
  caught before they shipped, and now awaited.
- **Ordering that was free when everything was synchronous.** The live game sockets (`classlive-socket.js`,
  `manip-socket.js`) now handle one message at a time, in order: `hello` waits on the sign-in lookup, and a player's next
  message was being read as a second hello (the socket closed; found by `homeroom-livegame-browser`).
- **Behaviour kept on purpose.** `scripts/check-awaits.js` passes. Calls a test leaves pending on purpose (a request
  held behind a screening, `admin-alerts`' `runDue`) are not awaited.
- **The boot path.** `recover()`, the chat's and jobs' recovery and the cross-school aide check are awaited before the
  server listens. The shutdown waits for an async stop (live sessions saved) within the grace. `migrate()` stays on the
  driver at import, before anything else runs: it is SQLite-only and is replaced by `scripts/migrate.js` for Postgres
  (PR 4). The raw handle `db` is left for it, `data-size.js` (SQLite's own statistics) and two SQLite-only scripts.
- **The Builder's event order.** An event that needs a lookup to tailor it (version, done, turn) now reaches a viewer
  through a per-viewer queue, in order. A checkpoint (`between`, `ctx.pending`) and the end of a build (`ended`) first
  wait until the events already sent have reached every viewer and every follow-up past its screening is stored
  (`caughtUp`): what was one synchronous step before. A follow-up still being screened is not waited for: if the build
  ends first it becomes the next build, as before.
- **`map` → `await Promise.all`.** Kept (340 places): on SQLite the calls still run one at a time in call order. Those
  whose callback writes are on the 2e list: on Postgres they run in parallel.

**Read-modify-write for 2e.** The codemod listed 477 functions in 90 server files that read, then write, outside one
transaction: `docs/plans/db-async-rmw.md`, with the three kinds of site it adds (`ensureLayouts`, the Builder chat's
order, and the `Promise.all` maps that write).

Before `BLOB_BACKEND=r2` is switched on (independent of 2b to 2e): the Cloudflare DPA signed and recorded (section 9),
then on staging `scripts/files-to-r2.js --copy`, the switch, and a smoke of pictures, Hub files, uploads, AI voices and
a story. `/health` still checks the data folder (it changes with the database, PR 4).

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
