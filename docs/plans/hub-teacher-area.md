# Hub redesign: everything in the Teacher Area, activities in movable windows

Status: decided by the owner on 3 Dec 2026 (section 0); not started.

Owner's request: "Instead of the desk, everything needs be added to the Teacher Area. There should be a tracker of what
is currently assigned. If something is assigned to the class, it should be showing in the teacher area as a card. If a
teacher clicks on the card, this should open directly in the hub as a screen that the teacher can expand, move,
resize... Very similar to how a pdf works, it should be able to be fully manipulated with the ability to work through
the activity right there in the built in screen."


## 0. Owner's decisions (3 Dec 2026)
These override anything below that differs.

| # | Question | Decision |
|---|---|---|
| 1 | Where the Teacher Area lives | A teacher-only panel pinned at the top of the Hub, never shrinking with zoom |
| 2 | The yellow band's name on the teacher's board | "Front board (the class sees this)"; students' wording unchanged |
| 3 | My desk items | Become "Ready" cards in the Teacher Area |
| 4 | The Assigned drawer | Retired; the rail's Assigned expands the Teacher Area |
| 5 | Sort and filter | Fixed smart order, no chips, a search box past 12 cards |
| 6 | Windows zoom with the board? | No: fixed screen size; board PDFs keep zooming and can Pop out |
| 7 | Manipulatives, Figures and every other activity | **One behaviour for all.** Assigning puts the task, board or worksheet on the students' desks (and on the class's desk), and the teacher gets a window to teach from, like any other activity. No board takeover: "Start with my class" and Figures' "Show on my screen" as board takeovers are replaced by this. |
| 8 | Show on class screen | **Only the Hub itself (or the Dashboard) goes on the class screen.** No per-window or per-item "Show on class screen"; a teacher zooms the Hub to show something. |
| 9 | Window limits | 6 open, 3 running |
| 10 | Remember layouts | Yes, per teacher per class, on the server |
| 11 | Full screen | **Every teaching window can go full screen** (added 3 Dec 2026): a Full screen button in the title bar, double-click is still Maximize. In full screen the Oomba chat goes away and comes back on exit. See section 2.3. |

What decisions 7 and 8 change in this plan:
- Section 2.3: no "Show on class screen" button in a window's title bar.
- Section 2.4: Manipulatives tools and Figures worksheets open in a teaching window when assigned or tapped; the
  "Start with my class" board takeover (`homeroom-classroom.js`, `homeroom-tools.js`) and the Figures board takeover
  (`homeroom-figscreen.js`) are retired. Their student side becomes "on the desk", like other assignments: check what
  the Manipulatives live room does today on every desk (controls in the dock, End) and keep its live features inside
  the teacher's window.
- `homeroom-present.js` and `homeroom-projector.js`: the projector shows the Hub (or the Dashboard) only.
- These reverse earlier decisions ("Hub: Start with my class", "not a screen inside a screen") and CLAUDE.md's bullet
  on teaching tools on the Hub's board, so the PRs must rewrite those bullets, `docs/decisions.md` (a new entry that
  supersedes them), the chat's how-tos (`hub-tool-start` and the Figures ones) and the tests that pin the old behaviour.
- Phase 4 grows by about 3 days (retire the takeovers, move the live room's controls into the window, projector
  shows the Hub only): total about 26 dev days.

---

## 1. How the Hub works today

### Teacher board
| Piece | Where | Notes |
|---|---|---|
| Page and data | `server/routes/homeroom.js:448-525` (`GET /class/:id/hub`) | Sends `staged`, `handouts` (HO.boardView), `boardFiles`, `present` and `needs` in the page data. |
| Gate | `server/routes/homeroom.js:168-199` (`gate`, `HELPER_OK`) | Class teachers get every route; aides and subs only the listed ones; everyone else the site's 404. |
| Board, area, desks | `public/js/homeroom.js` (1816 lines), `public/js/homeroom-seats.js` | `AREA` (line 7) is the yellow "Teacher's area" band. Students and the projector see it. |
| My desk (staged items) | `homeroom.js:229-302`, `homeroom-seats.js:14,47,49` (`TEACHER_DESK`, `tdeskOf`, `seatsTop`), `server/services/homeroom-staged.js`, routes `homeroom.js:789,828` | Teacher only. Column `homeroom_rooms.staged`. Card actions: Play, Preview, Hand out, Take off. |
| Rail, drawers, dock | `public/js/homeroom-hub.js:1-16`, `homeroom.js:1711` | One drawer at a time. The Activities drawer is search only (decision "Hub: the Lessons drawer is search only"). |
| Assigned drawer | `public/js/homeroom-assigned.js`, `public/js/homeroom-assigned-list.js` (pure) | Groups by who has it, due date, done / started / not started; Take back (`POST .../handouts/:clid/remove`, `homeroom.js:846`), Remove from class. |
| Game layer | `public/js/homeroom-player.js:1-40`, set up at `homeroom.js:1627-1641` | One full-board layer at a time (`#play=<id>`); frame `/play/...?in=hr`, `allow="fullscreen; autoplay; microphone"` (line 34). |
| Live game layer | `public/js/homeroom-livegame.js:1-30,67` | Full layer that folds into a pill; host pages from `routes/homeroom-liveembed.js`. |
| Start with my class | `public/js/homeroom-classroom.js:207`, `server/services/homeroom-tools.js:71` | Manipulatives room takes over the board (the owner's choice: "not a screen inside a screen"). |
| Figures on my screen | `public/js/homeroom-figscreen.js`, `server/services/homeroom-present.js` | Board takeover, mirrored to the projector via `present`. |
| Hub files | `public/js/hub-file-view.js` (pdf.js, docx-preview), `homeroom-files.js`, `homeroom-boardfiles.js` | World-space board objects: drag by the bar, resize from corners and edges (`pointerdown` line 164), zoom with the board, saved to `homeroom_rooms.board_files` (migration 0160, `POST .../board-files`, `homeroom.js:809`). This is the "pdf" behaviour the owner likes. |
| Projector | `public/js/homeroom-projector.js` | Shows a Figures question, the tool room, or the area. |
| Open in Hub from the chat | `public/js/homeroom-use.js:1-10`, `public/js/companion-assign.js` (`HUB_CHOICES`) | Worksheet choices `show`, `hand`, `keep` ("Keep it for later (My desk)"). |

### Activities and who is playing
- `server/routes/games.js:371`: `asStudent` is true for a lesson step, or for `?in=hr` when the viewer is not staff. A teacher previewing keeps the "Who's playing?" chooser.
- `tok.st` (games.js:491,497,510,515) is the Studio's "As a student" preview and already hides teacher-only features.
- games.js:397-398: `?in=hr` inside an iframe allows `frame-ancestors 'self'`.
- Frameable today: games, live embed, library, manipulatives. Not yet: Figures worksheets, `/class/:id/lessons/:id`.
- Microphone: `server/app.js:170` sets `microphone=()` everywhere; the Hub page gets `MIC_POLICY` to pass the mic to quiet games. Reading fluency works only on its own page (`routes/reading-fluency.js`).

### Assignments
- `server/services/homeroom-handouts.js:231` (`boardView`): handouts `{id, title, icon, target, due, students, ids, cls}` and each desk's progress.
- `services/lessons.js` (`assignAgain`) brings back a taken-back activity with its work.
- `services/set-assign.js` (`needsSet`, `setOptions`).
- "Needs help" per item: `server/services/homeroom-look.js:86` (`compute`: `stuck`, `tries`, `reading` rules carry `on: <handout id>`). Live hands come from the pulse.

### What students see (must not change)
- `public/js/homeroom-desk.js`: the student's own My desk, a read-only window on the teacher's area (line 114), See the room with a "Teacher's desk" label (line 359).
- `public/js/homeroom-area.js`, `public/js/homeroom-marks.js`, `server/services/homeroom-marks.js:86` (leaves out the `tdeskOf` rectangle).
- `/home` (`server/routes/kid-home.js`) and `companion.js:1957` refer to the student's My desk, not the teacher's.

### Chat and guidance that describe today's layout
- `server/services/companion-help.js:151-235` (hub-files, hub-handout, hub-tool-start, hub-assigned how-tos).
- `server/services/companion.js:1305-1306`.
- CLAUDE.md Hub bullets; the tour step `mydesk` in `public/js/homeroom-tour.js:27,100`.

---

## 2. Target UX

### 2.1 The Teacher Area
**Recommended:** a teacher-only panel pinned across the top of the Hub stage, in screen space: it does not zoom with
the board and stays visible at every zoom level. Titled "Teacher Area", yellow edge, collapses to one row. It holds the
Assigned tracker and the "Ready" cards (the former My desk).

The yellow band on the board keeps its job (what students and the projector see); on the teacher's board only, its
label becomes "Front board (the class sees this)", so "Teacher Area" means one thing. Drawing the cards inside the
yellow band was rejected: it zooms out to nothing on phones (the problem already logged for My desk), students would
wonder about content they can't see, and the band is shared with students.

### 2.2 Tracker cards
| Field | Source |
|---|---|
| Icon, title, kind (Activity, Lesson plan, Worksheet, Tool, File) | `boardView` handouts, staged items, `HT.boardList` |
| Who: Whole class / group chip in its colour / "3 students" | `target`, `ids`, groups |
| Due: "Today", "Fri", "2 days late" | `dueFields`, `dueLabel` (`homeroom-due.js`) |
| Progress: segmented bar plus words ("8 done · 5 started · 11 not started") | `assignedList` progress |
| Needs help: students with a `stuck`, `tries` or `reading` reason on this item | `needs` items' `on` |
| Live: "4 working now"; a red dot for a running live game or tool room | pulse, `LG.boardView`, `HT.roomOf` |

States: Ready (staged, not assigned; muted, dashed edge), Assigned (nobody started), In progress, Needs help (yellow
badge), All done (check), Past due, Live.

Actions: a tap opens the item in a window (2.3). The ⋯ menu: Open, Open as a student, Hand out (Ready cards), Show on
class screen, Take back or Remove from class (asks first, as today), Due date.

Order: fixed, no filter chips (follows the search-only decision): Live, then Needs help, then by due date, then newest;
Ready cards last. A search box only past 12 cards.

Empty states: nothing assigned ("Nothing assigned yet. Find an activity in Activities and hand it out." with an
Activities button); no students (cards still show, "For students who join").

By screen: desktop (≥1200px) two rows, horizontal scroll, collapses to one; tablet one scrolling row; phone (<600px)
one row of compact cards plus "See all (N)" opening a full sheet; never on the class screen or projector. Aides get a
read-only tracker (the server already refuses their Take back).

Rail: "Assigned" expands the Teacher Area to its full list instead of opening a drawer; chat links `?drawer=assigned`
map to `?area=all`.

### 2.3 Windows
New module `public/js/hub-windows.js` (+ `public/css/hub-windows.css`) replaces the full-board layers.

- Many windows open. Title bar: icon, title, mode badge ("Preview: nothing is saved" or "As a student"), Show on class
  screen, Minimize, Maximize/Restore, Close.
- Move by the title bar; resize from all 8 edges and corners; drag to an edge snaps to a half, to the top maximizes;
  double-click the title maximizes or restores.
- Minimize sends it to a "Windows" group at the start of the dock, as labelled chips.
- Clicking a window brings it to the front by `z-index` only. **An iframe is never reparented** (moving it in the DOM
  reloads it and loses game state).
- While dragging or resizing, a transparent shield covers every iframe so the pointer isn't captured.
- Windows sit in screen space over `#hr-stage` and never cover the open Oomba chat (maximize stops at `--oc-float-*`,
  the CLAUDE.md rule).
- Keyboard: chrome buttons focusable; Alt+F6 and Ctrl+\` cycle windows; the window menu has Move and Resize modes with
  arrow keys (Shift = steps of 10), Enter or Esc to finish; Esc on the chrome restores a maximized window; Esc is never
  taken from inside a game.
- Accessibility: `role="dialog"`, `aria-modal="false"`, `aria-labelledby` the title; a maximized window is modal
  (focus trap, `aria-modal="true"`); focus returns to the card that opened it; a live region announces moves; reduced
  motion turns off snap animations.
- Touch: drag the bar or handles (at least 44px, reusing `--bfk` from `homeroom-boardfiles.js`); pinch inside a window
  belongs to the content.
- Remembered layout: fractions of the stage, per teacher per class; localStorage at once, the server debounced (4). On
  reload windows reopen minimized except the front one.
- RTL (ar, he): snap sides, handle cursors and dock order follow `dir`.
- Limits: 6 open, 3 running frames; a minimized frame beyond that is unloaded ("Paused to save memory. Tap to
  resume."); a 7th window is refused with a message.
- Full screen (decision 11): a Full screen button (and F while the chrome has focus) on every window. It calls
  `requestFullscreen()` on the window itself, not on the iframe, so the activity fills the whole screen with nothing
  else on it: the Hub's chrome, the dock and **the Oomba chat are all hidden** (owner, 3 Dec 2026). This is the one
  deliberate exception to "never cover the open chat": the teacher asked for the screen, and the chat comes back,
  as it was, on exit. Esc (the browser's own) or the Exit full screen button returns the window to its size and place.
  Where the Fullscreen API is missing (iPhone Safari), the same button gives a CSS full-window mode that hides the Hub
  chrome and the chat. A game's own full-screen button inside the frame keeps working (`allow="fullscreen"`). One
  window full screen at a time; opening another full screen swaps it. The build PR adds the exception to CLAUDE.md
  and `docs/decisions.md`.
- Phone (<600px): every window opens maximized, one at a time; dock chips switch between them; no move or resize.
  Tablet: full behaviour with snap to halves for side by side.

### 2.4 What opens in a window
| Item | URL and mode | Notes |
|---|---|---|
| Activity | Preview `/play/<slug>?in=hr&<setOptions>`; As a student adds `hras=1` | Teacher play never saved (4). `hras` honoured only for the class's teachers, gives a `tok.st` token, so the student-path rule holds. |
| Lesson plan | New `?in=hr` embed of the lesson preview (`/class/:id/lessons/:id` frameable for teachers, like games.js:398) | Steps play inside the window. |
| Figures worksheet | Teacher's view, Figures page frameable with `?in=hr` | Board-takeover "Show on my screen" unchanged. |
| Hub files (PDF, docx, image) | `hub-file-view.js` in a window; board files get "Pop out to a window" | Board files stay board objects. |
| Manipulatives tool | `/manipulatives?in=hr#<tool>` ("Try it") | Start with my class still takes over the board (owner's decision). |
| Live game | The `homeroom-livegame.js` frame becomes a window; Minimize replaces the pill | Share and End move into the window bar. |
| Quiet games | Play page with `allow="microphone"` | **Only** quiet games get `microphone`; every other window gets none. Reading fluency never opens in a window: its card opens the tool's own page. |

Show on class screen: files and Figures mirror exactly through `present`. An activity can't be mirrored (an iframe's
state can't cross devices without screen capture), so it opens a separate preview copy on the projector, with a note.

### 2.5 The desk(s)
- The teacher's My desk is retired on the teacher's board; staged items become Ready cards. The `staged` column and API
  stay (no data migration).
- `TEACHER_DESK`, `tdeskOf`, `seatsTop` stay as geometry, so no student's seat moves and the marks exclusion still works;
  the desk's space becomes empty board.
- Students see no change: their desk, the area window, See the room, `/home`, the projector.

---

## 3. Feature flag
`HUB_WINDOWS` plus `HUB_WINDOWS_USERS` in `server/config.js` (the `HOMEROOM` / `HOMEROOM_USERS` pattern). Off by
default; on staging first, then named teachers, then everyone. With it off the Hub is exactly as today.

## 4. Data and API
| Change | Detail |
|---|---|
| Migration `hub_layouts` | `hub_layouts(user_id REFERENCES users ON DELETE CASCADE, class_id REFERENCES classrooms ON DELETE CASCADE, layout TEXT NOT NULL DEFAULT '{}', updated_at INTEGER, PRIMARY KEY(user_id, class_id))`; added to `services/account-delete.js` and school-delete `BY_CLASS`. |
| `GET/POST /api/homeroom/:id/layout` | New `services/hub-layout.js`: at most 6 windows, kinds from an allow-list, refs matching an id pattern, numbers clamped to 0..1, never a URL (the client rebuilds URLs from kind and ref). Class teachers only; not in `HELPER_OK` (aides and subs 403, students 404; aides keep layout in localStorage). Rate limited like `homeroom-area`. |
| Tracker data | No new endpoint: `assignedList` gains `needs` and `live` per row from `needs` and the pulse the page already polls, plus `ready` rows from `staged`. Stays pure for tests. |
| Teacher play never saves | In `games.js`, `?in=hr` from staff gives a preview token; `hras=1` accepted only when `H.canUseClass(u, c)` and gives `{ st: 1, p: 1 }`; score, progress and set writes refused for preview tokens. Check today's behaviour when a teacher opens a handout's `lesson=&step=` link and send windows only to preview links. |
| Framing | `?in=hr` embedding for the lesson preview and Figures worksheet routes, same-site, teachers only. |
| Chat Open in Hub | `keep` becomes "Add to Teacher Area" (still staged); new `how: open` opens the item in a window (`homeroom-use.js`, `companion-assign.js`). |

## 5. Chat and Builder guidance (same PRs, as CLAUDE.md requires)
Gate the new how-tos behind the flag like reading fluency (`when: 'hubwin'` in `companion-help.js on()`):
- Rewrite `hub-assigned` as the Teacher Area tracker and `hub-files` with Pop out and windows.
- Add `hub-windows` (move, resize, minimize, As a student, nothing saved) and a `hub-handout` step "tap its card to open it".
- `companion.js:1305-1306`: Open in Hub choices; no "My desk" for teachers.
- CLAUDE.md bullets: the Teacher Area, windows, the mic rule in windows, preview never saves.
- `homeroom-tour.js`: the `mydesk` step becomes `area`.
- `server/builder/guidance-sync.json` notes, then `npm run guidance:sync`; `docs/decisions.md` entries.
- `scripts/hub-video.mjs` notes for a later re-render.

## 6. Tests and i18n
- Unit: `hub-windows-layout.test.js` (clamp, snap, fractions, limits, validation, roles: teacher OK, aide and sub 403,
  student and guest 404), `hub-tracker.test.js` (extended `assignedList`), `hub-preview-nosave.test.js` (preview and
  `hras` writes refused; `hras` ignored for non-teachers and students); updates to `homeroom-staged`, `hub-assigned`,
  `mic-scope`.
- Browser at 390, 1024, 1280: `hub-windows-browser.test.js` (open, drag, resize from corner and edge, snap, maximize,
  full screen and exit (Esc and button, chat hidden then back, iPhone fallback),
  minimize to the dock, z-order, keyboard move, Esc, the iframe shield, reload restores layout, 7th window refused, `ar`
  RTL, dark mode) and `hub-teacher-area-browser.test.js` (whole class, group and some-students cards; progress; needs
  help; tap opens a window; empty state; phone sheet; no sideways scroll).
- Update: `homeroom-staged-browser`, `hub-assigned-browser`, `hub-layout-browser`, `hub-quiet-browser` (mic only in
  quiet windows), `live-in-hub-browser`, `hub-boardfiles-browser`, `homeroom-desk-browser` (students unchanged),
  `companion-knowledge`, `guidance-sync`.
- i18n: `js.homeroom.area.*`, `js.homeroom.win.*`, `homeroom.layout.*` in all 12 locales (en-GB where it differs);
  labels measured at 390 in de and ru.

## 7. Phased PRs
| # | PR | Effort | Shippable alone |
|---|---|---|---|
| 1 | Flag, decision entry; `hub-windows.js` core (move, resize, snap, z-order, minimize dock, full screen, keyboard, a11y, shield, limits) with Hub files' Open big in a window | 5 d | Yes (flag) |
| 2 | Game, quiet-game and live layers become windows; preview never saves; As a student (`hras` to `tok.st`) | 4 d | Yes |
| 3 | Teacher Area panel and tracker (extended `assignedList`); Ready cards replace My desk; rail's Assigned expands the area; card ⋯ menu | 5 d | Yes |
| 4 | Lesson plan and Figures worksheet embeds; Manipulatives "Try it" window; board files' Pop out; Show on class screen for windows | 4 d | Yes |
| 5 | `hub_layouts` migration and API, server-remembered layout, deletion paths | 2 d | Yes |
| 6 | Chat and guidance in full, tour, i18n review, staging recheck, flag on; then remove the old layers and drawer code | 3 d | Yes |

Total: about 23 dev days. Every PR carries its own guidance and tests.

Status (3 Dec 2026): PRs 1 and 2 are built, and their chat and Hub guidance has shipped (docs/decisions.md "Hub windows:
guidance, and on for every teacher (3 Dec 2026)": the `hub-windows` how-to behind `when: 'hubwin'`, flag-on steps in
`hub-files`, `hub-quiet`, `host-live`, `hub-handout` and `hub-tool-start`, companion.js HUB_WINDOWS_LINE, the CLAUDE.md
line). `HUB_WINDOWS` is on in Render (staging, then production) with `HUB_WINDOWS_USERS` empty, so every teacher has
the windows. PRs 3 to 6 are still to come, each with its own guidance; PR 6 keeps the tour, the i18n review and
retiring the old layers.

## 8. Risks
- Reparenting an iframe reloads it: windows never move in the DOM.
- 3D games use a lot of memory: 3 running frames at most, paused ones unloaded.
- Teacher test play could write progress: the server-side preview guard and tests.
- Games use arrow keys and Esc: window shortcuts fire only with focus on the chrome.
- `homeroom.js` is already 1816 lines: new code goes in new modules.
- Two kinds of on-board objects (board files in world space, windows in screen space): "Pop out" and "Put on the board" make it explicit.
- Student-facing regressions: geometry kept, student desk tests unchanged.

## 9. Open questions for the owner (recommendation first)
1. Where is the Teacher Area? Recommended: a teacher-only panel pinned at the top of the Hub that never shrinks with zoom. Alternative: cards inside the yellow band.
2. The yellow band's name on the teacher's board. Recommended: "Front board (the class sees this)"; students' wording unchanged.
3. My desk items. Recommended: they become "Ready" cards in the Teacher Area. Alternative: drop them.
4. The Assigned drawer. Recommended: retire it; the rail's Assigned expands the Teacher Area.
5. Sort and filter. Recommended: a fixed smart order, no chips, a search box only past 12 cards (matches the search-only decision).
6. Do windows zoom with the board like PDFs today? Recommended: no; windows keep a fixed screen size, board PDFs keep their behaviour and can Pop out.
7. Start with my class. Recommended: keep the board takeover and add a teacher-only "Try it" window.
8. Show on class screen for an activity. Recommended: a separate copy on the projector, with a note; exact mirroring only for files and Figures.
9. Window limits. Recommended: 6 open, 3 running.
10. Remember layouts across devices? Recommended: yes, per teacher per class on the server.

### Critical files
`public/js/homeroom.js`, `public/js/homeroom-player.js`, `public/js/homeroom-boardfiles.js` (move/resize reference),
`public/js/homeroom-assigned-list.js`, `server/routes/homeroom.js`, `server/routes/games.js`,
`server/services/companion-help.js`.
