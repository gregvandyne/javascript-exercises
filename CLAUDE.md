# Oomba Academy: notes for agents

## Builder and chat guidance

The Builder (Studio) and the Oomba chat build and change things from written guidance. It must always match what
Oomba really does, so the two move in sync.

- Any change to how one of these behaves must say, in its PR, whether the Builder or Oomba chat guidance needs
  updating, and update it in the same PR:
  - core games: `seed-games`, `tools`;
  - activities and kits: `canvas`, `kit`, `kit2`, `figures`, the manipulatives;
  - lessons and lesson plans: `seed-lessons`, `seed-library`, the lesson builder (`server/builder/lesson.js`);
  - what the chat can act on: chat actions and tools, assigning, the library and its folders, worksheets, the Hub.
  - words: a playable thing is an "activity" for everyone, teachers included: never a "game", and never a "lesson";
    "lesson plan" is only a lesson with steps (docs/decisions.md "Teachers say activities (30 Nov 2026)"). The chat's
    vocabulary is activity, lesson plan, worksheet, and slides for a deck.
  - live games: they start only in a class's Hub (its live layer); /live and every Host live link redirect there
    (docs/decisions.md "Live games start in the Hub"), so guidance never sends a teacher to a Live page or tab.
    From the chat, hostLive's card asks the setup questions itself (activity, questions, who can join, most players,
    teams, scoring) and opens the room in the Hub with no setup layer; the Hub's live layer never covers the open chat
    (docs/decisions.md "Chat: live setup in the chat (1 Dec 2026)").
  - the Hub is free for every teacher, but the Oomba chat is a Teacher plan feature (services/companion-settings.js
    companionFor). Hub guidance and help a teacher without the chat can read never promise Oomba: where they say "ask
    Oomba", say it is part of the Teacher plan (the chat's own prompt only answers people who have it).
  - the Hub's Activities drawer (the Lessons drawer) has one search box and no filter chips or grade menu
    (docs/decisions.md "Hub: the Lessons drawer is search only"): guidance says to search by name, subject, grade
    ("grade 3", "3rd") or kind (live, tools, my, lesson plan), never to tap a chip or pick a grade.
  - teaching tools on the Hub's board (docs/decisions.md "Hub: Start with my class"): a Manipulatives tool's Start with
    my class makes the board its live room and puts it on every desk, its controls in the dock, End, back to desks to
    finish; Figures' Show on my screen shows a worksheet one question at a time. Guidance never sends a teacher to a
    separate page to show a tool to the class.
  - the chat's Assign card and Open in Hub (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)"): every
    assign from the chat is one card where the teacher picks who (Whole class, a group, some students) and a due day;
    Cancel takes the card away; names never reach the AI. Build cards have Open in Hub; guidance points there instead of
    sending a teacher to another page to use a build with the class.
  - students never get the teacher path (docs/decisions.md "Games: a student never gets the teacher path (1 Dec
    2026)"): a game with a "Who's playing? I'm a student / I'm a teacher" chooser (Arithmetic Lab, Algebra Builder,
    Time Master) reads `BRB.asStudent` (a signed-in student, a lesson step or Hub handout) and opens at the student's
    screen with no way to the teacher's; the server refuses a student's set saving there. A new game with such a
    chooser does the same.
  - reading fluency (docs/decisions.md "Reading fluency (2 Dec 2026)") is behind `READING_FLUENCY` (off by default):
    with it off, no guidance, how-to, link or chat line names it (companion-help.js tasksFor, companion.js
    FLUENCY_LINE, both gated by services/reading-fluency.js fluencyFor). Guidance says every level is an estimate, no
    audio is ever kept or sent, the AI gets only the passage text and the transcript, and the microphone works on the
    tool's page alone, after the student taps Start. The passage shows on the student's screen while they read (paper is optional). Class teachers and school admins only, never aides or subs. The chat can write a passage (makeFluencyPassage): saved to that teacher's own passages only, its level measured from the text (an estimate), never a student's name in it.
  - Hub windows (docs/decisions.md "Hub windows: guidance, and on for every teacher (3 Dec 2026)"): with `HUB_WINDOWS`
    on (services/hub-windows.js hubWindowsFor; companion-help.js `when: 'hubwin'` and `win` steps, companion.js
    HUB_WINDOWS_LINE), a board file's Open big, Teacher Area cards, the quiet games and the live activity open in
    movable windows on the Hub's board (move, resize, side by side, minimize to the dock, full screen). The Teacher Area
    (docs/decisions.md "Hub: the Teacher Area (4 Dec 2026)", "Hub: the Teacher Area's cards on the board (4 Dec 2026)";
    public/js/hub-area.js) is the yellow area on the teacher's board, its cards inside it (zooming with the board): a
    card for everything students have from the class, Ready cards for what was My desk; it replaces My desk and the
    Assigned drawer, and windows open over the board like anything else. A teacher's play
    in a window is a preview that never saves; See it as a student shows the student's path. A lesson plan, worksheet or
    Manipulatives set opens as the teacher's view (`?in=hr` pages: services/hr-embed.js, docs/decisions.md "Hub: lessons,
    worksheets and Manipulatives in windows (4 Dec 2026)"), whose links to other pages open a new tab. Full screen on a window
    hides the chat: the one exception to the live layer never covering the open chat. Guidance never sends a teacher to
    another page to open these, and says activity, never game.
  - showing a student's screen to the class (docs/decisions.md "Hub: a student shows their screen to the class (3 Dec
    2026)") is behind `CLASS_SHARE` (off by default; companion-help.js hub-share, gated like reading fluency): the
    student's own yes is always needed (Share with the class on their desk, even in the room), the class screen shows
    their first name, one student at a time, memory only (never the database, a log or homeroom_rooms.present); the
    class's teachers and aides ask and stop, never a sub's link; never Absent or At home.
  - slides (docs/decisions.md "Teacher decks (4 Dec 2026)", "Chat: makeDeck (4 Dec 2026)"): the word is "slides" (a deck
    is not an activity and is never assigned). The chat's makeDeck (services/companion-deck.js, DECK_LINE; Teacher plan
    teachers who have decks) fills the decks' fixed layouts, its description written from services/deck-layouts.js
    LAYOUTS so the limits never drift; cleanDeck's error goes back to the model and nothing is saved until it passes; a
    student's name or placeholder never goes in a deck. Its card shows the first slides with Open the slides, Edit,
    Download as PowerPoint and Open in Hub (Show on my screen). Guidance never says the chat cannot make slides or a
    PowerPoint; help that teachers without the chat read (companion-help.js make-slides) says Oomba is the Teacher plan's.
- The guidance: `server/builder/*-rules.js` (generated from the `docs/*-api.md` builder sections), `plan.js`
  (HELP_BRIEF, the briefs), `prompt.js`, and the chat's system prompt and tool descriptions
  (`server/services/companion*.js`, `companion-actions/`).
- Never build by hand, in a game or in the guidance, behaviour that contradicts the shared one (for example the help
  modes: Guided moves on by itself and never counts a wrong digit; On my own judges only on Check).
- The chat's knowledge is checked against the code by `tests/unit/companion-knowledge.test.js` (docs/decisions.md "Chat
  knowledge audit (1 Dec 2026)"): how-to links and addresses named in the guidance are real routes, and the UI names it
  writes in plain words are real en.json labels. Prefer a how-to over growing the system prompt.
- The guard: `tests/unit/guidance-sync.test.js` fails when a watched source changes. Check the guidance named for its
  group in `server/builder/guidance-sync.json`, update the group's note if the guidance now says something else, then
  run `npm run guidance:sync`.

Decisions and their reasons are in `docs/decisions.md`.
