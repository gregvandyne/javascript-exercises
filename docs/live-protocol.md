# Oomba Live: wire protocol (v1) and page hooks

The server side of Oomba Live (`server/services/classlive-*.js`, `server/routes/live.js`, `server/views/live.js`).
Design and reasons: docs/decisions.md "Oomba Live"; safety: docs/safety.md §12. This page is the contract the page
scripts (`public/js/live-*.js`), the SDK transport (`public/sdk/brb-sdk.js`) and the kit's `live` pack build on.

## 1. HTTP

| Route | Who | Body / query | Answer |
|---|---|---|---|
| `GET /join` | anyone | (code in `location.hash`) | The join page (bare). `?code=<7 digits>` and `/join/<7 digits>` redirect to `/join#<code>`; any other `?code=` goes on to the class-code flow (routes/google.js) when Google sign-in is on. |
| `POST /api/live/join` | anyone (same-origin) | `{ code, asGuest?, useMine? }` | 200 `{ sid, tok, seat, nick, name, avatar, audience, nameMode, title, again, canReroll, play }` · 400 `badCode` · 401 `signIn` (+`login`) · 403 `notMember`/`removed` · 404 `notFound`/`takenDown` · 409 `locked`/`full` · 410 `ended` · 429 `slowDown`. Errors are `{ error (translated), code }`. Never sets a cookie. At least 150 ms. |
| `POST /api/live/reroll` | seat token | `{ tok }` | `{ seat, nick, name, avatar }`; 429 after 10 a minute or once the seat has connected. |
| `POST /api/live/report` | seat token | `{ tok, reason: 'scary'|'mean'|'personal'|'other' }` | `{ ok, toast }`; 3 an hour per seat. The host gets `rp`. |
| `GET /live` | hosts (others → `/join`) | `?game=`, `?mode=`, `?class=`, `?cl=&step=`, `?set=`, `?starter=` preselect | Landing (a `data-api` form). `?starter=` takes a platform starter id (`wyr:<topics>:<count>:<secs>`, `bank:<subject|mixed>:<level>:<count>`, `bank:board:<level>:<subj>+<subj>`, `atlas:…`, `tug:<grade>:<len>`, or `science`/`geo`/`board`/`math-8`…) and fills the form with it (the mode too, when none is given); an unknown id is ignored. Lesson plans use it (`routes/live.js starterPre`). |
| `POST /api/live/sessions` | hosts, 30/hour | `{ pick: 'mode:quest-race'|'mode:battle'|'game:<id>', set: 'starter:<id>'|'set:<id>', audience: 'class'|'family'|'open', classId?, maxPlayers?, clId?, stepId?, replace? }` (or JSON `mode`, `gameId`, `setId`, `starter`, `items`) | `{ sid, redirect: '/live/host/<sid>' }` · 409 `{ code: 'hasOpen', sid, host }` · 400/404/503 `{ code }` with codes `off notHost mode audience notTeacher noFamily notFound notPublished notPublic notShared notReady noSet setIncomplete busy`. |
| `GET /api/live/mine` | hosts | | `{ sid, title, host }` of their open session, or `{}`. |
| `GET /live/host/:sid` | that host | | Projector page (bare). Ended → `/live/results/:sid`. |
| `GET /live/play/:sid` | anyone | | Player page (bare); 404 page when the session is gone. The token comes from `sessionStorage['lv:'+sid]`. |
| `GET /live/frame/:token` | the game frame | `?view=2d` | The sandboxed game (or the platform lobby when the token says `f:'lobby'`), same CSP and sandbox as `/frame`, gzipped when accepted, no cookie set. |
| `GET /live/results/:id` (`.csv`) | the host (memory, 10 min); the host and the class's teachers (saved runs) | | Results page; CSV of saved class runs. |
| `GET /live/sets`, `GET /api/live/sets`, `GET/POST /api/live/sets/:id`, `POST /api/live/sets`, `POST /api/live/sets/:id/archive`, `POST /api/live/sets/from-lesson/:lessonId` | hosts | items: `[{ q, choices: [2..4], answer, secs: 10|20|30|60 }]`, 1-50 | Set errors: `{ error, code, at? }` with `title items question choice choices sameChoice tooBig noQuestions notFound`. |

**Part 3 (teams and teacher tools).**

| Route | Who | Body / query | Answer |
|---|---|---|---|
| `POST /api/live/sessions` (more) | hosts | as above, plus `settings: { secs, count, shuffleQ, shuffleA, points, late, names, sound, emotes, voices }` (or those as flat form fields; checkboxes post a hidden `0` first), `teams: { n: 2..6, scoring: 'avg'|'sum', presets? }` (or form `teams` = `0`/`2`..`6` and `scoring`) · or `{ again: <ended sid>, shuffle? }` (play again with the lingering players) · or `{ fromRun: <run id>, only: 'missed' }` · or `{ againRun: <run id> }` (a saved class run's teams as the plan) | `{ sid, redirect, moved? }` · 410 `againGone` · 400 `noMissed`/`teamsOff`/`noClass` · 404 `notFound`. |
| `GET /live/host/:sid/dash` | that host (signed in; others 404, signed out → sign-in) | | The teacher's dashboard (bare, `no-store`). The address holds no token. |
| `GET/POST/DELETE /api/live/prefs` | hosts | POST `{ settings, teams: { on, n, scoring } }` | `{ settings, teams }` or `{}` (remembered defaults; also saved at every start). |
| `GET/PUT/DELETE /api/live/classes/:classId/teams` | the class's teachers (404 otherwise, or `LIVE_TEAMS=0`) | PUT `{ n: 2..6, presets: [p], scoring, plan: [[userId, k]] }` | GET `{ classId, students: [{ id, name }], saved: { n, presets, scoring, plan, savedAt } | null }`; PUT `{ ok, toast }`. |
| `GET/POST/DELETE /api/live/classes/:classId/support` | the class's teachers; 404 unless `LIVE_SAVE_SUPPORT=1` | POST `{ userId, time: 100|150|200, read, simple }` (all off deletes) | GET `{ support: [{ userId, name, time, read, simple }] }`; DELETE `{ cleared }`. |
| `GET /live/results/:id.csv` (more) | the host (in memory, 10 min) and saved runs as before | | `student,team,score,bonus,correct,answered,q1..qN` (students by name, never ranked; marks `1`/`0`/`-`), a blank line, then `question,right,answered,choice_a..choice_d`. |
| `POST /api/live/sets/:id/homework` | hosts who teach the class; 404 `homeworkOff` unless `LIVE_HOMEWORK=1` | `{ classId, opensAt?, dueAt? }` | `{ ok, lessonId, classLessonId, redirect }` · 400 `noClass`/`setIncomplete`. |
| `GET/POST /api/lessons/:clId/steps/:stepId/quiz` | a student of the class (`LIVE_HOMEWORK`) | POST `{ i, c }` | GET `{ items: [{ q, choices }], marks }` (never the answers); POST `{ ok, answer, next, score }` once per question; 400 `answered`. |

The frame's `INIT.live` also has `teamPresets: [{ id, color, ink, shape, icon, name, shapeName }]` (names in the
frame's language). Never anyone's support.

Seat token: `signToken({ s: sid, n: seat, k: nonce, r: 'p', u? }, 4 h)`. Host token: `{ s, n: 0, k, r: 'h', u }`.
Frame token: `{ s, n, k, r, v: versionId, g: gameId, f: 'game'|'lobby', l: lang, u? }`, 15 minutes.

## 2. The socket: `wss://<site>/api/live/ws`

Same origin only (the Origin header must be the site's). JSON text frames. The first message must be `hello` within
5 s. Close codes: `4000` ended, `4400` wrong protocol version, `4401` no/bad hello or not the right sign-in, `4403`
removed, `4404` no session/seat, `4409` replaced by another device, `4413` message too big, `4429` flood,
`4503` server restarting (a deploy: the room is parked and comes back when the device reconnects, paused if it was in
play; docs/decisions.md "Zero-downtime deploys: live handoff (5 Dec 2026)"), `1009` over 16 KB.

### Client → server

| `t` | Fields | Who | Rate/s | Notes |
|---|---|---|---|---|
| `hello` | `v: 1, tok` | all | 1 | Seat or host token. A signed-in seat's token needs that account's cookie. |
| `rdy` | `view: '3d'|'2d'|'watch'`, host: `cfg?` | all | 2 | Send after `wel` once the frame is loaded, and again after `ph{phase:'loading'}` once the game frame is ready. Host `cfg` = the game's `Oomba.live.ready(opts)`: `{ presence?: { bounds (m, 1-1000), maxSpeed (m/s) }, lobby?, quiz?, hostView?, maxScorePerSec? }`. |
| `mv` | `p: [x, y, z, h, a]` | player | 12 | cm (±100000), heading 0-255, anim index 0-7 (`ANIM`). Accepted in `lobby`, and in `playing` for game mode (not quiz modes). Clamped to bounds; too fast → `fix`. One jump a 5 s is allowed. |
| `ev` | `k: /^[a-z][a-z0-9_-]{0,23}$/`, `d`, `to?` | all | 10 | `d`: numbers, booleans, `null`, tokens `/^[a-z0-9_-]{1,24}$/`, arrays/objects (token keys) depth ≤ 2, ≤ 512 B. A player's `k`, every string and every key longer than 2 must be one of the game's words (`ready({ words })`, read from the game's code when the session opens); the host's strings must pass the text filter. Player `to: 'host'`; host `to: <seat>` or everyone. |
| `sc` | `n: 0..1e6` | player | 2 | Game-reported score (not in quiz modes); rises at most `maxScorePerSec` × the seconds actually played since the last report (lobby, loading, countdown, pauses and the gaps between rounds count nothing). |
| `it` | `i: 0..199, ok` | player | 4 | Game-reported item result, first report per item counts. |
| `an` | `i, c: 0..255, e: ms` | player | 2 | Quiz answer to the open question `i`: a choice (0-3), or a country on an Atlas Quest Live map question (its place in the question's choices). Once. |
| `em` | `e: 0..5` | player | 1 | `EMOTES = ['wave','cheer','jump','dance','clap','heart']`. |
| `pi` | `c` | all | 1 | Clock ping → `po`. |
| `fr` | `f?: 'game'|'lobby'` | all | 1 | A fresh frame token → `fr`. |
| `h` | `a`, `n?`, `at?` | host | 5 | `start pause resume next skip lock unlock kick end`. `next`/`skip` carry the `seq` they were pressed at (stale → ignored). `kick` carries `n` (seat). |
| `st` | `d` (merge patch) | host | 5 | Shared state, 8 KB in all; every string and key must pass the text filter (no rude words, contact details, handles or links), else the patch is dropped; broadcast as the patch. |
| `hello` (more) | `view?: 'projector'|'dash'` | host | 1 | `dash`: the teacher's dashboard (same host token and sign-in). One projector and one dashboard per session; a newer one of the same view replaces the old (4409). The dashboard sends only `h`, `tm`, `cf`, `pi`; it has no frame and is not waited for at loading. |
| `h` (more) | `eyes {on}`, `say {x: text, 1..120}`, `time {s: 10|20|30}`, `bonus {n: seat | k: 1..6, r: 0..4}`, `rename {n}`, `acc {n, x: 100|150|200, ra: 0|1, sv: 0|1, save?: 1}` | host | 5 (say 1 per 3 s, bonus 1/s, eyes 1/s) | `say`: the host's typed message (`SAY_MAX` 120; spaces squeezed, control and direction characters dropped), refused with `nak blocked` when the text filter (`shownOk`: rude words, contact details, handles, links) won't show it. `BONUS_REASONS = teamwork kindness effort helping listening` (+100). `time`: quiz modes, while playing. `rename`: a seat shown by nickname. `acc`: support (`save` only in class rooms with `LIVE_SAVE_SUPPORT`). |
| `tm` | `a: on {n?} off count {n} preset {k, p: 0..7} scoring {v: 'avg'|'sum'} choose {v: bool} lock unlock balance shuffle move {s: seat, k: 0..6} last` | host | 10 | Lobby only: on, off, count, preset, scoring, choose, shuffle, last (class rooms). Balance: lobby or `between`. Move: any time (`k: 0` lobby only). Lock: any time. Ignored with `LIVE_TEAMS=0`. Answer: `tms` to everyone (and `tml` to the hosts for `last`). |
| `pt` | `k: 1..6` | player | 1 | Pick a team: lobby only, the host allows it, not locked, the team under ceil(players / n) + 1. |
| `cf` | `d: { secs, count, shuffleQ, shuffleA, points, late, names, sound, emotes, voices }` (a subset) | host | 5 | Unknown keys and values dropped; `secs count shuffleQ shuffleA points` only in the lobby; `names: 'names'` only in a teacher's own class room. `late` is the room's `autoLock` (after start: off locks now, on unlocks). |
| `ev` (more) | player `to: 'team'`; host `tm: 1..6` | all | 10 | To the sender's own team (and the hosts) / to one team. Relayed with `tm`. The same vocabulary rules. |

Everything else (unknown types, extra fields, out of range, host types from a player) is dropped silently.

### Server → client

| `t` | Fields | Notes |
|---|---|---|
| `wel` | `v, role: 'player'|'host', seat, phase, seq, round, at, clock, players: [P], state, nameMode, audience, mode, title, cfg (with `threeD`, `twoD` from the live check: the page picks the Watch view), locked, max, frame, lobbyFrame?, quiz?: { q, answered }, race?: [[seat, prog, gems]]` · player: `me: { seat, name, avatar, team, score, late }` · host: `code` | `P = [seat, name, avatar, team, score, connected 0/1, ready 0/1, late 0/1]`. `name` is a nickname index (0-143) or, when `nameMode === 'accounts'`, the account's display name. `lobbyFrame` only when the game draws no lobby (`lobby:true` not declared). `answered`: a boolean for a player, a count for the host. |
| `pj` / `pu` / `pl` | `p: P` / `p: P` / `n: seat` | Joined / changed (connected, ready, renamed) / left (removed or freed after 60 s). |
| `s` | `k, ts, p: [[seat, x, y, z, h, a, age], …]` | Changed seats only, ~10 Hz (5 Hz above 40 movers), one string for everyone. `age`: ms since that position arrived, so it was true at `ts - age` (interpolate on that, ~120 ms behind). |
| `fix` | `p` | Your last accepted position (a move was too fast). |
| `ph` | `phase, round, seq, at, …` | `lobby loading countdown playing paused between ended`. `countdown.at` = when play starts (server clock). `ended` carries `top: []` (always empty: no leaderboard). `loading` carries `locked`. |
| `q` | `i, n, q, choices, secs, at` | A question opens at `at` (server ms); deadline `at + secs*1000 + 600`. Sent again with a new `at` after a resume. Never the answer. |
| `ack` | `i` | Your answer arrived (not whether it was right). |
| `ac` | `i, n` | Host only: answers so far. |
| `rv` | `i, answer, counts, top: []` · or `i, skipped: true` | The reveal (`top` is always empty: no leaderboard) (when every connected, ready seat answered, or at the deadline). |
| `you` | `i, ok, points, rank: 0, score, none?` · at the end `rank: 0, score, of, right, total, answered, team?` | Your own result only (`right` of `total` questions asked); `rank` is always 0. |
| `race` | `p: [[seat, prog 0..1000, gems]]` | Quest Race, after each reveal. |
| `lb` | `top: [], n, you?: [0, score]` | Score update, every 2 s while scores change: each player's own score, never a list or a rank (`top` stays an empty list for older games). |
| `ev` | `f, k, d` | A relayed event (`f` = sender seat, 0 = host). |
| `em` | `f, e` | An emote. |
| `st` | `d` | A shared-state patch (merge it). |
| `po` | `c, s` | Clock: your `c` back and the server time. |
| `fr` | `f, tok` | A frame token. |
| `lk` | `locked` | Host only: lock changed. |
| `rp` | `n` | Host only: reports so far in this session. |
| `res` | `id` | Host only: the session ended; results at `/live/results/<id>`. |
| `bye` | `why` | `removed ended full locked replaced expired restart flood takenDown` (part 4: `cohostOff projectorBusy`); the socket closes. After a normal end the players' `bye ended` comes when the linger ends (up to 2 minutes; the end screen shows at `ph ended` as before). `restart` only when a room could not be parked at a deploy (it ended then); a parked room gets no bye, only the close `4503`. |
| `wel` (more) | `teams` (the `tms` fields), `ts?` (rows), `settings` (players: `{ emotes, names, voices }`; hosts: all, with `late`, `maxPlayers`, `locked`), `eyes`, `lang` (the set's language, for read aloud), `me.acc: { time, read, simple }` (player; PRIVATE) · host: `view`; the dashboard also `dp`, `sup`, `dq?` and no `frame` | `players` and `nameMode` are per view. |
| `tms` | `on, n, teams: [[k, p, size]], m: [[seat, k]], scoring, choose, locked` | Every team setup or membership change (one message, never a `pu` per seat). |
| `tml` | `ok, uneven?: [sizes] | null` | Hosts: the answer to `tm last` (`ok: false` = no saved teams). |
| `ts` | `s: [[k, score, rank, sum, avg]], fin?: 1` | Team scores (score = the ranking kind; rank 0 = no members; teams are not single students, so they keep their places). Before `rv`, with every `lb`, after a bonus, and before `ph ended` (`fin`). |
| `bn` | `n?` or `k?`, `r: 0..4`, `p: 100` | Bonus: a seat's goes to that seat and the hosts only; a team's to everyone. |
| `eyes` | `on` | Everyone. Players cover the screen; frames see `ph paused` when it paused play. |
| `say` | `x: text` | Everyone: the host's typed message, as typed (it passed the text filter), shown for 6 s. |
| `opt` | `emotes, names, voices` | Players: the public settings changed. `voices`: `'ai'` (default) or `'device'`, the teacher's choice for reading questions aloud (AI voices, docs/tts-design.md). |
| `ros` | `players: [P], nameMode` | Everyone, per view: the names setting changed (replace the roster). |
| `cf` | `d` (all settings) | Hosts: the settings changed. |
| `lk` (more) | `locked` | Also when late join is switched after start. |
| `snd` | `on` | Projector only: game sound on the big screen (the page relays it to its frame). |
| `me` | `acc: { time, read, simple }` | PRIVATE, to that seat only: its support changed. Never relayed into a frame. |
| `again` | `sid, tok` | PRIVATE, to one lingering player: play again in session `sid` with this seat token (store it in `sessionStorage['lv:'+sid]`, go to `/live/play/<sid>`). The old socket then closes. |
| `dq` | `i, answer, counts, answered: [seat], extra` | Dashboard only: live answer counts for the open question (`extra`: still answering with extra time; `answer`: the right choice, which the dashboard keeps behind "Show answer"). |
| `dp` | `p: [[seat, answered, correct, wrongRun, missRun, flag]]` | Dashboard only: progress; `flag` '' or `lowScore`/`wrongRun`/`missRun` (needs help). After reveals, joins, leaves; game items at most once a second. |
| `sup` | `p: [[seat, time, read, simple, saved]]` | Dashboard only: seats with support. |

Changed in part 3 (still v1): `q` goes to a seat with extra time with its own `secs` (the broadcast `q` carries
nothing per seat). No leaderboard (docs/decisions.md "No leaderboards"; the `board` setting is gone): `lb`, `rv` and
`ph ended` carry `top: []` for everyone, the projector too, and `you` has `rank: 0`; a player gets only their own
score (score + bonus). `pj`/`pu`/`ros`/`wel` names are per view (`names: 'hidden'` → `''` on
the projector). `ac`, `lb`, `rp` and `res` go to both host connections.

Phases: `lobby → (h start) loading → (every connected seat rdy, or 20 s) countdown (3 s) → playing`. Quiz modes: each
question is `playing`; its reveal moves to `between`; `next` (with `at: seq`) asks the next one or, after the last,
ends the session. Game mode: `next` toggles `playing → between → countdown → playing` (round + 1). `pause`/`resume`
from `playing`. Open rooms lock at `start` (the host can unlock). Seats are held 60 s after a disconnect.
At `start` the settings shape the questions (shuffled order, the first N, one time for all), every seat without a team
gets one, and the host's settings become their remembered defaults. Eyes up in `playing` pauses (a host's own pause is
not undone by eyes off); a round or question that opens while eyes are up (raised in the lobby, loading, the countdown
or `between`) opens straight into `paused` (`q` is sent, no deadline runs), and eyes off starts it. `resume` while eyes
are up also sends `eyes {on: false}`: no clock ever runs behind the cover. After `ph ended` connected players linger up to 2 minutes (their messages are dropped) for
"Play again"; then `bye ended`.

### Brain Board (built-in mode `board`)

A quiz mode on the usual question machinery (`q`, `an`, `ack`, `rv`, `you`), with a board the server owns
(`server/services/classlive-board.js`). At `start` the set is laid out: questions with a category (`cat`, optional,
≤ 40 characters, checked when the set is saved) become columns in the order they first appear, up to 5 a column in the
set's order (100-500); questions without one fill numbered columns row by row (later = worth more). At most 6 columns
and 30 tiles; 1 hidden Lucky Star (2 on boards over 15 tiles), never in the top row. The set is never shuffled.

- The board is shared state `bb`, sent with `st` to every device **and the projector** (`d: { bb }`), and in `wel.state`:
  `{ cats: [name], t: [[[value, st]]] (per column, per tile; st 0 waiting, 1 open now, 2 done, 3 done and was a Lucky Star),
  cur: [col, row, star 0|1] | null, turn: seat | 0, turns: 0|1, left, last }`. A star shows only when its tile opens.
- After the first countdown the phase is `between` with the board up (no question). A pick is a game event:
  `ev { k: 'pick', d: { c, r } }` from the host's frame, or from the player whose turn it is (`to: 'host'`; `pick` is in
  the game's words). Refused unless the phase is `between`, no tile is open, the tile exists and is not done, and (for a
  player) turns are on and it is their turn. A pick publishes `bb` with `cur` set (the tile flips), counts down, then asks
  that tile's question. `ev { k: 'turns', d: { on: 0|1 } }` from the host turns "players pick" on or off; with it on, the
  fastest connected right answer picks next (else the host). Neither event is relayed.
- Points for a right answer: the tile's value plus up to 20% of it for speed (none with accuracy-only points), doubled on
  a Lucky Star; a wrong answer or none is 0 (never minus). Teams bank as usual.
- After the reveal the tile is done and `bb` is published again. Host `next` between tiles does nothing; on a cleared
  board it ends the game, which also ends by itself 9 seconds after the last reveal. `skip` closes the tile with no points.

## 3. Page hooks (server-rendered; the scripts show and fill them)

All pages: `<div class="lv lv-<page>" data-lv-page="<page>">`, stylesheet `/css/live.css` (prefix `.lv-`).

**`/join`** (`/js/live-join.js`): form `#lv-join[data-lv-join]` (GET `/join`, works without script for class codes)
with `#jc` (name `code`) and `#lv-err`; `#lv-who-step` (hidden) with `#lv-who-name`, `#lv-use-mine-row` +
`#lv-use-mine`, `#lv-as-me`, `#lv-as-guest`, `#lv-who-err`; `#lv-card-step` (hidden) with `#lv-avatar`, `#lv-nick`,
`#lv-reroll`, `#lv-go`, `#lv-card-err`. JSON `#lv-join-data`: `{ signedIn, name, googleOn, nicks[144], msgs{code:
text}, signInHref }`. Flow: read `location.hash` into `#jc` and clear it; 6 characters → let the form submit (class
flow); 7 digits → POST `/api/live/join`; store `tok` in `sessionStorage['lv:'+sid]`; signed in → who step; guest →
card step; `#lv-go` → `play`.

**`/live/play/:sid`** (`/js/live-play.js`): `#lv-title`, `#lv-me-avatar`, `#lv-me-name`, `#lv-simple`
(aria-pressed), `#lv-report-open` → `<dialog id="lv-report">` with buttons `[data-report]`, `#lv-leave`
(`data-confirm`), `#lv-phase` (role=status, aria-live), `#lv-stage` (frame host), `#lv-watch` canvas (hidden),
`#lv-emotes` with `[data-emote="0..5"]`, `#lv-end` (hidden) with `#lv-end-title`, `#lv-place`, `#lv-again`. JSON
`#lv-play-data`: `{ sid, title, open, nicks, msgs{bye code: text}, phases{phase: text}, emotes, thanks, place, late,
watchHint }`. On `bye removed` set `sessionStorage['lv:removed:'+sid]`.

**`/live/host/:sid`** (`/js/live-host.js`): `#lv-qr` (inline SVG), `#lv-code` (`dir=ltr`, "482 9137"),
`#lv-count`, `#lv-hide-code`, `#lv-stage`, `#lv-controls` with `[data-lv-act]` buttons (start pause resume next skip
lock unlock end; `aria-keyshortcuts`; hidden ones the script shows by phase; end has `data-confirm`), `#lv-autolock`,
`#lv-roster` + `<template id="lv-player-tpl">` (`.lv-p-avatar`, `.lv-p-name`, `.lv-p-marks`, `.lv-p-remove
[data-lv-kick]`), `#lv-empty`, `#lv-reports`. JSON `#lv-host-data`: `{ sid, tok, code, joinUrl, audience, nameMode,
mode, title, max, nicks, actions, results, text{…} }`.

**Part 3 hooks.** Every live page has the shape sprite `<svg id="lv-shapes">` with `<symbol id="lv-shape-<shape>">`
(`circle triangle square heart star hexagon diamond moon`): draw a team's shape with `<use href="#lv-shape-…">`. Team
colours are `--team` / `--team-ink` on the element. JSON data adds `presets: [{ id, color, ink, shape, icon, name,
shapeName }]`, `bonus: [5 texts]`; the host and dashboard pages add `say: { sent, blocked, wait }` (the message box's notes).

- `/live/play/:sid`: `#lv-me-team` (hidden; `.lv-shape use`, `.lv-me-team-name`, `.lv-me-team-rank`) for the header
  band; `#lv-team-pick` (hidden) with `#lv-team-pick-list` (the script adds a ≥ 48 px button per team; full or locked
  ones `disabled` with the reason as text); `#lv-read` (hidden 🔊; shown in quiz modes when `speechSynthesis` has a voice
  for `wel.lang`); `#lv-eyes` (hidden cover with `role=alert` text; make `#lv-stage` and `#lv-emotes` `inert` while
  shown); `#lv-say-banner` (`role=status`, 6 s); `#lv-bonus-toast`; `#lv-team-live` (polite: "You are in …"); in the end
  box `#lv-end-teams` (ol) and `#lv-again-wait`. JSON `#lv-play-data` adds `text: { team, you, moved, rank, full,
  locked, size, toastSeat, toastTeam, read, readAgain, eyes, again, perPlayer }`. `me` and `again` are PRIVATE
  (`live-common.js`): never relayed into the frame. On `again`: store `tok` in `sessionStorage['lv:'+sid]`, go to
  `/live/play/<sid>`.
- `/live/host/:sid`: controls add `[data-lv-act="eyes"]` (aria-pressed, key `Y`), `#lv-time` (quiz; hidden; buttons
  `[data-lv-time="10|20|30"]`), `#lv-msg` (the message box: `#lv-msg-in`, max 120, Enter or Send to everyone sends `h say {x}`; `#lv-msg-note` says Sent when the `say` comes back, or why a `nak` refused it), `[data-lv-act="settings"]` →
  `<dialog id="lv-settings">` with `#lv-settings-form` (fields named by setting; `.lv-quiz-only`; send `cf`),
  `[data-lv-act="sound"]` (aria-pressed), `[data-lv-act="dash"]` → `<dialog id="lv-dash-qr">` (QR and link of the
  dashboard). `#lv-eyes-banner`, `#lv-say-banner`, `#lv-bonus-toast`. Teams (when `teamsOn`): `#lv-teamsbox` with the
  radio group `#lv-teams-n` (`name="lv-teams"`, `0` = off, 2-6), `#lv-teams-summary` (ul), `#lv-teams-edit` (hidden until
  teams are on), `#lv-team-board` (ol, hidden; during play). `<dialog id="lv-teams-sheet">`: `#lv-teams-done`,
  `[data-lv-tm="balance|shuffle|last|lock|unlock"]`, `#lv-teams-more` (`#lv-teams-presets` for the per-team `<select>`s,
  radios `name="lv-scoring"`, `#lv-teams-choose`), `#lv-teams-warn` (`role=status`: empty teams, uneven after `tml`),
  `#lv-teams-cols`, `#lv-teams-unassigned`, `#lv-teams-live` (polite), `<template id="lv-team-tpl">`
  (`.lv-team[data-team]`, `.lv-team-head` with `.lv-shape use`, `.lv-team-icon`, `.lv-team-name`, `.lv-team-size`;
  `.lv-chips`; `.lv-team-empty`; `.lv-move-here[data-lv-move]`) and `<template id="lv-chip-tpl">` (`button.lv-chip
  [data-seat][aria-pressed]` with `.lv-chip-avatar`, `.lv-chip-name`). `#lv-podium-hold` (hidden) with
  `#lv-see-results`: after `res`, show it for `podiumHoldMs` (6000), then go to `results`. JSON `#lv-host-data` adds
  `quiz, teamsOn, hasLast, presets, say, bonus, settings, quizOnly, dashUrl, podiumHoldMs`, `text.{revealNow, waiting,
  eyesOn, eyesOff, soundOn, soundOff, toastTeam, toastSeat, team{…}, settings{…}}`.
- `/live/host/:sid/dash` (`/js/live-dash.js`, socket `hello { view: 'dash' }`): `#lv-dash-code`, `#lv-dash-phase`,
  `[data-lv-act]` (start pause resume next skip eyes lock unlock end; `next` reads "Reveal now" in quiz modes),
  `[data-lv-time="10"]`, `#lv-dash-notice` (hidden; show once, `localStorage`) + `#lv-dash-notice-ok`; tabs
  `[role=tab][data-lv-tab="players|question|teams|messages|settings"]` → panels `#lv-tab-<name>`; players:
  `#lv-dash-help-toggle` (aria-pressed, remembered), `#lv-dash-empty`, `#lv-dash-players` + `<template
  id="lv-dash-card-tpl">` (`.lv-dash-card[data-seat]`: `.lv-p-avatar`, `.lv-p-name`, `.lv-dash-team`, `.lv-dash-status`,
  `.lv-dash-help`, `.lv-dash-sup`, `.lv-dash-menu`); question: `#lv-dash-q`, `#lv-dash-answer-toggle`, `#lv-dash-bars`,
  `#lv-dash-answered`, `#lv-dash-extra`; teams: `#lv-dash-teams`, `#lv-dash-noteams`; messages `#lv-dash-msg` (the same message box);
  settings `#lv-dash-settings`. `<dialog id="lv-dash-player">`: `#lv-dash-player-h`, `[data-lv-bonus="0..4"]`,
  `#lv-dash-move` (select), `#lv-dash-rename`, `#lv-dash-support` (radios `name="lv-acc-time"`, `#lv-acc-read`,
  `#lv-acc-simple`, `#lv-acc-save` only when saving is on, `#lv-acc-apply`), `#lv-dash-remove`. JSON `#lv-dash-data`:
  `{ sid, tok, code, audience, mode, quiz, title, nicks, presets, say, bonus, settings, quizOnly, teamsOn, saveSupport,
  results, kit, text{…} }`.
- `/live`: `#lv-teams-n` (radios `name="teams"`, `0`/2-6, and `name="scoring"`), `<details id="lv-settings-landing">`
  with the setting fields (filled from the remembered defaults) and `#lv-prefs-reset` (`data-href="/api/live/prefs"`:
  DELETE it). Game cards made for teams carry `.lv-teams-badge`.
- `/live/results/:id` (`/js/live-results.js`): class-safe part: `#lv-team-podium`, `#lv-team-table`, `#lv-hardest`,
  `#lv-review` (`div.lv-bar[role=listitem]` per choice, never an `li`: the e2e counts `.lv-items li`, `--w` = percent, `.lv-bar-right` + "✓ Right" text), `#lv-results-acts` (data-api
  forms: play missed, `#lv-play-again` while players linger with `#lv-still`, play again with these teams; New game,
  `#lv-print`); `<details id="lv-homework">` with `LIVE_HOMEWORK` (a data-api form: `#lv-hw-class`, `#lv-hw-due` → `POST /api/live/sets/:id/homework`); `<details id="lv-details">` (closed): `#lv-student-table` (marks
  `.lv-mark-right|wrong|none` with screen-reader text), `#lv-needs-help`, the CSV link. JSON `#lv-results-data`: `{ id,
  mode, still, again }`.
- Class progress page (`/class/:id/progress`), "Live games" panel: `#lv-class-teams[data-api]` with
  `#lv-class-teams-state`, `#lv-class-teams-open`, `#lv-class-teams-board` (hidden) and JSON `#lv-class-teams-data` `{
  classId, api, presets, text }` (`/js/live-class-teams.js` is included once the file exists); `#lv-class-support`
  (with `LIVE_SAVE_SUPPORT`: a count and a Clear form).

**`/live`** (`/js/live-sets.js`): form `#lv-new[data-api="/api/live/sessions"]` with radios `pick`, select `set`
(`#lv-set`), radios `audience`, select `classId` (`#lv-class`), `maxPlayers` (`#lv-max`), hidden `clId`/`stepId`.
Works without the script (app.js posts it and follows `redirect`).

**`/live/sets`**: `#lv-set-new`, `#lv-setlist` (`li[data-set]`), `#lv-set-editor` (hidden; the script builds it).

**Part 3 page scripts.** `/js/live-teams-ui.js` (shared by the projector's Teams sheet, the dashboard and the class
editor): `board({ root, unassigned, live, presets, text, onMove })` draws one column per team with chips; a chip is
moved by drag (pointer events) or by select then "Move here" (keyboard, switch, tap; Escape cancels; focus stays on the
chip across the server's `tms` redraw; each move is announced); `teamBars(ol, rows, presets)` draws the ranked team
board. `/js/live-dash.js` (the dashboard), `/js/live-class-teams.js` (the class teams editor), `/js/live-quiz-step.js`
(a lesson's quiz step: `.lv-qstep[data-api]`, one question at a time, `.lv-qstep-a` answers, Read aloud, no timer).
Templates in the pages' JSON `text` are the messages as written (ICU plurals included): `live-common.js` `fill()` formats
them in the page's language. On the projector a player's `bn` (bonus) is never shown and never passed to the frame; a
team's is. The projector holds its frame on the game's end for `podiumHoldMs`, then opens the results.

## Part 4: co-hosts (still v1; additive)

Design: docs/decisions.md "Oomba Live, part 4". `LIVE_COHOST=0`: none of this (the APIs 404, no `ch`/`act`, a co-host
token gets 4401).

**HTTP**

| Route | Who | Body | Answer |
|---|---|---|---|
| `GET /api/live/cohost/:sid` | the current host (404 otherwise) | | `{ list: [{ ref, id, name, tier, state: 'on'|'away'|'invited', since }], candidates: [{ id, name, tier }], max: 3, link: '/live/cohost/<sid>', room }` (`no-store`) · 400 `cohostRoom` (open rooms). |
| `POST /api/live/cohost/:sid` | the current host, 60/hour | `{ a: 'invite'|'cancel'|'remove'|'host', userId }` | `{ ok, list, candidates, … , toast? }` (`host`: `{ ok, redirect }`) · 400 `{ code }`: `cohostRoom notEligible full already self notCohost hasOpen` · 404. |
| `POST /api/live/cohost/:sid/answer` | the invitee, 30/hour | `{ yes }` (`true`/`'1'` accepts) | `{ ok, redirect: '/live/host/<sid>/dash' | '/live' }` · 410 `gone` (expired, ended, full, no longer eligible, not invited). |
| `POST /api/live/cohost/:sid/leave` | a co-host | | `{ ok, redirect: '/live', toast }` · 404. |
| `GET /live/cohost/:sid` | signed in | | The invite page for the invited account (`#lv-cohost-accept`, `#lv-cohost-decline`: data-api forms); a controller → 302 to their Teacher view; anyone else the same 404 as an unknown session. |
| `GET /live/host/:sid`, `GET /live/host/:sid/dash` (more) | the host or a co-host (their own token in the page); a pending invitee at `/dash` → 302 `/live/cohost/:sid` | | Per role and tier. |
| `GET /api/live/mine` (more) | hosts | | adds `cohosting: [{ sid, title, dash }]` and `invites: [{ sid, title, from, page }]` when there are any. |
| `GET /live/results/:id` (`.csv`) (more) | in memory: the owner and every controller at the end | | A limited controller gets the class-safe part only (`#lv-limited-note`, no `#lv-details`; the CSV 404). Saved runs that had a co-host add `<details id="lv-run-log">` "Who ran this game". |

Co-host token: `signToken({ s, n: 0, k: <their nonce>, r: 'c', u }, 4 h)` (a new nonce on every accept). The host
frame's token carries the projector slot's holder (`r: 'h'|'c'`, `k`, `u`).

**Socket.** `hello` with an `r: 'h'` or `r: 'c'` token: the signed-in account must be `tok.u`, and `tok.k` the host's
nonce or that account's co-host nonce (else 4401; a removed or no longer eligible co-host gets `bye cohostOff` and
4403). Views: `dash` (one per controller; a newer one of the same person replaces it, 4409) and `projector` (one slot:
the host always takes it, the old holder gets `bye replaced`; a co-host only when it is empty, else `bye
projectorBusy`, 4409). Authority is looked up per message: a removed co-host's next message gets `bye cohostOff`.

| `t` | Fields | Notes |
|---|---|---|
| `h` (more, client → server) | `end` may carry `sure: 1` | Required from a co-host; other values are dropped. `acc` from a limited controller → `nak notAllowed`. |
| `wel` (more) | controllers: `ctl: { me, host, role: 'host'|'cohost', tier: 'full'|'limited' }`, `ch` (as below, without `t`), `acts: [act…]` (last 10; `acc` ones only for a full-tier dashboard, never the projector page) | A limited dashboard: no `dp`/`sup`, `dq` without `answered`/`extra`, players and `nameMode` per the players' view. |
| `ch` | `host: ref, list: [[ref, name, 'on'|'away'|'invited', tier]], max: 3, past?: [[ref, name]]` | Every controller connection, on any co-host, invite, presence or host change. `list[0]` is the host. `past`: adults no longer listed (removed, left, an invite cancelled or declined), so the activity line keeps naming them, also after a reload; pages merge names and never drop one. Adults' display (school roster) names, to adults only. |
| `act` | `i, by: ref, a, n?: seat, k?: team, v?, o?: ref` | Every controller connection (`a: 'acc'` only to full tier), only once the session has had a co-host. `a`: `start pause resume next skip lock unlock kick end eyes (v 1/0) say time (v secs) bonus rename acc teams settings joined left removed invited declined cancelled host away back`. `i` rises: the order the server applied. |
| `nak` | `a, why: 'already'|'conflict'|'tooSoon'|'wait'|'notAllowed'|'blocked', by?: ref` | To the refused connection only. `already`: the toggle is already in that state (`by` only when that adult's change is what the state is now, never a stale one), or another adult already added time to this question within 1 s. `conflict`: another controller changed a toggle family this action would change (pause/resume, lock/unlock, eyes; resume also checks eyes, and eyes up/down also checks pause, since each moves the other) within 1 s. `tooSoon`: another adult sent a message (3 s) or a bonus (1 s) just now (the session's gap: the class hears one at a time), `by` names them; `wait`: the same adult, too soon. `blocked`: a `say` the text filter won't show (it doesn't use up the gap). |
| `bye` (more) | `why: 'cohostOff'|'projectorBusy'` | `cohostOff`: removed, left, or no longer eligible (4403). |
| `dq` (limited) | `i, answer, counts` | |

`ch`, `act` and `nak` are PRIVATE in `live-common.js` (never relayed into a frame); `wel.ctl`, `wel.ch` and `wel.acts`
are stripped before the projector page relays its `wel`. Players never receive them.

**Part 4 hooks.**
- `/live/host/:sid`: `[data-lv-act="cohosts"]` (class and family rooms, the host) → `<dialog id="lv-cohosts">`:
  `#lv-cohosts-gate` (notice, `#lv-cohosts-show`, `#lv-cohosts-phone`) and `#lv-cohosts-body` (hidden until Show;
  hidden again on close) with the panel below (prefix `lv-cohosts`). A co-host on this page: `#lv-cohost-me`, End
  with the co-host confirm; `#lv-proj-busy` (`#lv-proj-busy-text`, Teacher view link) on `projectorBusy`/`replaced`;
  `#lv-cohost-off` (`#lv-cohost-off-text`) on `cohostOff`. No activity line. JSON adds `ctl: { role, tier, cohosts }`
  and `cohost` (texts: `act.*`, `state.*`, …).
- `/live/host/:sid/dash`: `#lv-dash-role` (chip: "Host" / "Co-host · {host} is the host"), `#lv-dash-activity`
  (`role=status`, polite: the newest `act`/`nak`), tab `[data-lv-tab="cohosts"]` → `#lv-tab-cohosts` (the panel, prefix
  `lv-dch`), `#lv-dash-limited` (limited only), `#lv-cohost-off`. Limited: no `#lv-dash-help-toggle`, no
  `#lv-dash-support`, no `names` option. A `wel` whose `ctl.role` or `ctl.tier` differs from the page's reloads it.
- The panel (`[data-lv-cohost-panel][data-prefix][data-role]`, `/js/live-cohost.js`): `#<p>-list`
  (`li.lv-cohost-row[data-state]` with `[data-cohost-act="cancel|remove|host"][data-user-id]`, each with
  `data-confirm` where it asks), host only `#<p>-pick` (`#<p>-who` select of candidates, submit), `#<p>-none`,
  `#<p>-err`, `#<p>-link` (QR and link); `#<p>-recent`; a co-host's `#lv-cohost-leave`.
- `/live`: `[data-lv-cohost-invite="<sid>"]` (a link to the invite) and `[data-lv-cohost-on="<sid>"]` (Teacher view).
- `/live/cohost/:sid`: `.lv-cohost-invite-text`, `#lv-cohost-accept`, `#lv-cohost-decline`.

## 4. The frame

`window.__BRB_INIT__` for a live frame: `user: { displayName (the session name only), avatar, isGuest, character
(the seat's avatar spec), lang, dir }`, `save: {}`, `canSave: false`, `live: { v: 1, role, seat, frame: 'game'|'lobby',
nameMode, mode, nicks[144 in the frame's language], view: '3d'|'2d', me, teamPresets }` (the SDK passes `teamPresets` on as strings only), and `device` for 3D games
(`fallback: '2d'` when the game has `<meta name="oomba-live" content="2d">`). The frame never opens a socket: the
page relays messages over a `MessagePort` (docs/sdk.md "Live messages"; `public/js/live-common.js`). The live-ready check (`classlive-check.js`): the pinned `live`
pack (kit ≥ 1.1.0), `live.ready(`, a start/end handler or `live.phase`, a result report, no raw transport.

## AI voices (read aloud)

With AI voices on (docs/tts-design.md) and the teacher's `voices` setting `'ai'`, the player's **Read** (`#lv-read`,
note `#lv-read-ai`) and the projector's **Read question** (`#lv-host-read`, while a question is open and the projector's
Sound is on) call `POST /api/tts { ctx: 'live', sid, tok, i, lang }`: the seat token or the host/co-host token, and the
number of the question open now (`q.i`). The server builds the text from the teacher's question and choices; any other
`i` is refused (`404 notNow`), so a coming question can't be heard early. Any refusal means the device's own voice reads
the text the page already shows. `#lv-play-data` and `#lv-host-data` carry `tts: { langs }` when AI voices are on.
Lesson quiz steps use `{ ctx: 'lesson', clId, stepId, i }` (`.lv-qstep[data-tts]`).


### Would You Rather Live (`wyr`) and Atlas Quest Live (`atlas`)

Built-in quiz modes whose questions the platform makes (`server/live/wyr.js`, `server/live/atlas.js`; never a question
set): `POST /api/live/sessions` with `pick: 'mode:wyr'` takes `wyrTopic` (repeated), `wyrCount`, `wyrSecs` (or `starter:
'wyr:<topics|mix>:<count>:<secs>'`); `pick: 'mode:atlas'` takes `atlasRegion`, `atlasLevel`, `atlasKind` (repeated),
`atlasCount`, `atlasSecs` (or `starter: 'atlas:<region>:<level>:<kinds>:<count>:<secs>'`). Any set, items or other starter
is ignored for these modes.

- `wyr`: `q.choices` has 2 entries, never shuffled; `rv.answer` is `-1`; `you.points` always 0. After the reveal, state
  `wyr: { i, n }` or `{ i, a, b, n }` (percent of everyone on Oomba, from 5 votes) comes before `rv`.
- `atlas`: `q.choices` is every country's code (195, Atlas Quest's order); `an.c` is the tapped country's index;
  `rv.counts` has 195 entries. Before each `q`: state `atl: { i, k: 'find'|'capital'|'flag'|'famous', reg }`; the projector alone also gets `atlf: { i, fl }` (a flag question's flag, or null).
  `you.points` may be above 0 with `ok: false` (a near miss).

### Tug of Math Live (`tug`)

A built-in **game** mode (`A.GAME_MODES`: no question set, no `q`/`an`/`rv`; `server/live/tug.js`,
`server/services/classlive-tug.js`). `POST /api/live/sessions` with `pick: 'mode:tug'` takes `tugGrade` (1-8) and
`tugLen` (60, 90, 120, or 0 for "until someone wins": the line, 180 s at most), or `starter: 'tug:<grade>:<len>'`; sets, items and the
landing's teams row are ignored. Refused with `tugTeams` while `LIVE_TEAMS` is off.

- Teams are always on: `n: 2`, presets `[0, 6]`, scoring `avg`. `tm` takes only `balance`, `shuffle`, `lock`, `unlock`
  and `move` to team 1 or 2; anything else is ignored.
- After the countdown the phase is `playing` with the server's clock. Each player gets its own question as a game event
  from the server: `ev { f: 0, k: 'tq', d: { i, e } }` (`i` counts that player's questions from 0; `e` is the
  generator's tokens: numbers and the words `add sub mul div lp rp eq q x sq cu pow sqrt pct of`), sent to that seat
  only. The player answers `ev { k: 'ans', d: { i, v }, to: 'host' }` (`v` a whole number, at most 5 digits); the
  server checks it and sends that seat `ev { f: 0, k: 'tr', d: { i, ok, a? } }` (`a`, the right answer, only after a
  wrong one), then the next `tq`. `ev { k: 'need', to: 'host' }` asks for the open question again (a reloaded frame;
  a frame that says `rdy` during play gets it anyway); only while `playing` (a player who comes back during a pause
  asks again on resume). Every player's n-th question is the same kind and the same form within it
  (`TugGen.kindAt`, `TugGen.variantSeed` from the room's seed), with that player's own numbers. Answers to an old `i`, while paused, after the end, or sooner than
  300 ms after a right answer (1 s after a wrong one) are dropped. None of these events is relayed to anyone; `sc` and
  `it` from devices are ignored in this mode.
- Shared state `tug` (to every device and the projector, and in `wel.state`), sent when it changes, about 5 times a
  second at most: `{ g, len, line, run: 0|1, end: server ms (while running), left: ms, pos, pull: [blue, red], right:
  [blue, red], n: [blue, red], win: null | 0 (draw) | 1 | 2 }`. `pos` = `pull[0] - pull[1]`; each right answer adds
  `1 / players on the team` to its team's pull. `|pos| >= line` (5) wins at once; else time decides. `win` is set, the
  clock stops, and the session ends 3 s later (`ph ended`, the podium, the results).
- `pause` / eyes up stop the clock (`run: 0`, `left`); `resume` starts it again (`end` moves). `next` and `skip` do
  nothing in this mode. Scores: 100 a right answer (`seat.score`), banked to the team as a rise (team `avg` = 100 ×
  pulls, the number the projector and the phones show for each team: points per player, a whole number);
  `scoredBy: 'server'`. No team bonus in this mode (`bonus {k}` is refused; a seat's bonus stays the seat's and is not
  banked to its team), and the results rank the teams by `win` (the winner 1st, a draw both 1st), so the podium always
  agrees with the rope. The run's settings keep `tug: '<starter id>'` for play again.

### Doodle Hoot Live (`doodle`)

A built-in **game** mode played in turns (`A.GAME_MODES`, `A.TURN_MODES`; `server/live/doodle.js`,
`server/services/classlive-doodle.js`; the rules and the reviewed word list are the game's own, read from
`seed-games/doodle-hoot.html` by `server/live/doodle-core.js`). `POST /api/live/sessions` with `pick: 'mode:doodle'`
takes `doodleLang` (one of `DOODLE.LANGS`: the locales but Japanese and Traditional Chinese, whose words wait for a
native speaker's review; those pages get English), `doodleLevel` (1-3), `doodleRounds` (1-3), `doodleSecs` (60, 80, 100) and
`doodleTiles` (`'1'`: letter tiles, the easier choice; anything else: typed guesses, the default), or
`starter: 'doodle:<lang>:<level>:<rounds>:<secs>[:t]'` (`:t`: tiles); sets, items and teams are ignored (no teams in this mode: `tm` is
refused). At most 16 players (`CAPACITY.doodle`). `h start` with fewer than 2 seats is refused (`nak { a: 'start', why:
'wait' }`; the host page disables Start and says why).

- **Turns.** After the countdown the phase is `playing` for the whole game; the game's own sub-phase is in shared state.
  Each round every player draws once, in join order (a late joiner is added to the round in progress). A turn is
  `pick` (15 s) → `draw` (the room's seconds) → `reveal` (5 s). Fewer than 2 players here: `wait` (the clock stops; at
  most 3 minutes, then the end). "Here" is a connected seat, or one whose connection dropped less than 8 s ago (a
  reload); a seat that joined and never connected counts only for its first 8 s. The next drawer is anyone here (a
  reloading drawer gets the pick's 15 s grace); with fewer than 2 here when a reveal ends, the game waits instead of
  moving on. After the last turn: `done` (6 s, the podium; removed players are never on it), then `ph ended` and the
  results. **Nobody watching:** with no projector (the host's page) connected for 12 s while `playing`, the server
  pauses the game itself (`ph paused`; a dashboard alone doesn't count: it never gets strokes), and resumes it when the
  projector is back, unless an adult paused it meanwhile.
- **Shared state `dd`** (every device and the projector, and in `wel.state`): `{ lang, lvl, rds, rd, tn, ph:
  'pick'|'draw'|'reveal'|'wait'|'done', dr: drawer seat, secs, dir: 'ltr'|'rtl', tl: 1 tiles | 0 typing, run: 0|1, end: server ms, left: ms,
  g: [letters per word] | null, hint: letter hints shown, got: [seats that guessed it], order: [seats], rv: { w, e, pts:
  [[seat, points]], why: 'time'|'all'|'skip'|'gone'|'hid' } | null, top: [] at the end (no podium) | null }`. The word is in it
  only in the reveal (`rv.w`). Sent on each change.
- **Player → server** (always `to: 'host'`, intercepted by the server; never relayed as sent):
  | kind | data | who / when |
  |---|---|---|
  | `pk` | `{ n, i }` (turn, choice 0-2) | the drawer, during `pick` |
  | `ln` | `{ s, c, w, e, p }`: stroke id 0-4095 (a new id starts a stroke, at most 17 above the last; the same id continues it), colour 0-11, size 0-3, eraser 0/1, `p`: 2-60 whole numbers; a new stroke starts with an absolute point (0-1000, 0-750), then steps of at most ±127 | the drawer, during `draw`, while the clock runs |
  | `un` | `{ n, s }` (the last stroke's id) | the drawer |
  | `cl` | `{ n }` | the drawer |
  | `gs` | typing: `{ n, c: [1-40 code points] }` (no control characters or lone surrogates: the text travels as numbers, so the protocol's no-strings rule holds) | a guesser who has the turn and hasn't got it, for the **whole drawing** (from before the first stroke), at most one every 1 s, 30 wrong ones a turn (`TYPE_MAX`). Every typed guess of the right shape gets a `gr`, so the box never waits forever: too soon `gr { ok: false, f: 1 }` and no letters at all `gr { ok: false, z: 1 }` (neither counted), none left `left: 0`. The game also stops waiting after 2.5 s and waits 1.1 s between guesses |
  | `gs` | tiles: `{ n, t: [tray positions in slot order] }` | the same, at most one every 1.2 s; wrong ones a turn: 3 for an answer of 3 tiles or fewer, 5 for 4-5, else 12 (`guessMax`). A hint slot takes any tile with its letter |
  | `aw` | `{ n, s: seat }` (who said it out loud) | the drawer during `draw` (also the projector: `ev` from the host's frame), once at least one stroke is down this turn (before that it isn't counted, and the drawer gets `awn { n, s }`: "Draw something first!"); a seat here that has the turn and hasn't got it, so once a player a turn. Counts as that player's right guess (the same points by speed; the drawer's usual share); the guesses list marks it `[seat, 'ok', 1]` ("said it out loud") |
  | `hide` | `{ n }` | any player but the drawer, once a turn |
  | `need` | `null` | a frame asking for its part of the turn and the page again: once per connection and turn every 2.5 s (a new connection always gets one); a connection already behind gets the page once it has caught up |
- **Typed guesses.** The server decodes the code points, compares them and forgets them: the text is never kept, logged
  or passed on. `DoodleCore.judge` (in the game's own core, so the game on its own judges the same way) compares
  `plain()` forms: NFKC, the language's lower case, no accents or marks (German umlauts also as ae/oe/ue, ß as ss, ё as
  е, Arabic alef forms as one, ة as ه, ى/ی as ي, ک as ك, Hebrew without niqqud and with final letters as plain ones),
  letters and digits only (spaces, hyphens and apostrophes don't count), a leading article dropped (and Arabic ال /
  Hebrew ה written onto a word). **Right:** the answer, its plural (an ending added to an answer of 3 letters or more; for
  a plural answer, the ending dropped leaving 4 or more), or in English its other spelling (fire truck / fire engine);
  never another word of the list (Ei/Eis, Koch/Kochen). **Close:** one letter off for 4-7 letters, two for 8 or more, two letters
  swapped for 3: `gr { ok: false, c: 1 }` to that guesser only ("So close!"). **Else:** a word of the game's own
  reviewed list for that language (every level, both English spellings), or its plural, is passed on as its **word id**,
  at most 3 a guesser a turn (`FEED_WORDS`: list words can't be strung into a message); anything else, a close guess
  too, as nothing but "something else". In the frame, the one guess box (`data-live-guess`) is the only text box the SDK lets a
  player type in, and only in this mode with typing on (`INIT.live.guess: 1`, set by the server for a player's frame).
- **Guesses list** (`ev { f: 0, k: 'fd', d: { n, l, r? } }`, to the drawer and the projector only, never to a guesser
  or a dashboard): `l` is lines `[seat, 'w', word id]` (a list word), `[seat, 'x']` (something else, or close: nobody but
  the guesser learns who is near), `[seat, 'ok']` (got it: typed or tiles), `[seat, 'ok', 1]` (said out loud); `r: 1` replaces the list (a reloaded drawer, the
  projector's `rdy`), else the lines are added. The server keeps the last 6 of the turn (`FEED_MAX`), wiped with it.
- **Strokes.** Checked for their keys, ranges, ids, steps and the caps (600 strokes and 8,000 points on the page at once,
  so the drawer's own `cl` frees them; ids 0-4095 a turn; 400 points a second over 2 s); points past the edge are clamped. Past a cap the drawer is told once: `ev { f: 0, k: 'full', d: { n } }`.
  A stroke that passes is kept **in memory only** and relayed once as `ev { f: <drawer>, k: 'ln', d: { s, c, w, e, a:
  [absolute points], k?: 1 (a continuation) } }` to every other seat and the projector, never back to the drawer, never
  to a dashboard. `un` and `cl` are relayed the same way (`f: <drawer>`). A connection more than 64 KB behind stops
  getting strokes and gets the whole page once it has caught up.
- **Private events** (`ev { f: 0, ... }` to one seat; `ch` and `tray` carry `v: 1`, this version of their shape): `ch { v, n, w: [3 words], e: [3 emoji], ms }` (the drawer, during
  pick); `wd { n, w, e, s0? }` (the drawer's word and the next stroke id after a reload; a guesser's once they guessed
  it); `tray { v, n, t: [tiles], g: [letters per word], dir, rm: [decoy positions gone], hn: [[slot, position]], ok }` (each
  guesser; the same tray for everyone); typing: `tray { v, n, t: [], g, dir, ty: 1, hn: [[slot, letter]], ok, out? }` (the
  word's shape, sent when the drawing starts; `out: 1` no guesses left, after a reload); `hd { n, t: [positions] }` (tiles: two decoys go, at 40 % of the time);
  `hn { n, i: slot, t: position }` (tiles) or `hn { n, i: slot, l: letter }` (typing): a letter shows in its slot at
  55 %, 75 % and, for 8 letters or more, 85 %; never more than half the word; `gr { n, ok, p?, left?, c?, a?, f?, z? }` (a
  guess's result, to that player only; `c: 1` close, `a: 1` someone said it was them, `f: 1` too soon, `z: 1` no letters:
  those two not counted); `cv { n, k, of, l: [[s, c, w, e, x, y, ...]] }`
  (the page so far, in chunks of at most 12 KB; `k: 0` clears first), on `rdy`, `need` or the projector's `rdy`.
- **To the hosts:** `ev { f: 0, k: 'hid', d: { n, k } }`: how many players hid this turn's drawing. When at least half the
  guessers here (and at least 2 of them, counting only those still here) hide it, the page is wiped everywhere and the turn ends (`rv.why: 'hid'`, no drawer
  points).
- **Host actions:** `h { a: 'clear' }` (new, appended to `HOST_ACTIONS`; no fields): the page is wiped on every screen,
  the drawer's too (`ev { f: 0, k: 'cl', d: { n } }`), also in a wait that began during a reveal. `h { a: 'skip', at:
  dd.tn }` ends the turn and wipes the page at once (in the reveal: the next turn); a stale `at` does nothing. `next` is
  refused. `kick` of the drawer ends the turn and wipes the page; any `kick` also locks the room (`lk { locked: true }`
  to the hosts) so the removed player can't join again under a new nickname; the host can unlock.
  Pause and eyes up stop the turn's clock; strokes and guesses are dropped while paused.
- **Points** (server only; `sc`/`it` from devices are ignored; `scoredBy: 'server'`): a guesser (typed, tiles or out loud) 50-100 by the time left,
  +20 for the first right guess and +10 for the second, −10 for each letter hint shown, never below 30; the drawer
  `round(120 × guessed / guessers here)` (0 for a skipped or hidden turn). The run's settings keep `doodle: '<starter
  id>'` for play again; nothing of a drawing or a word is kept anywhere.
