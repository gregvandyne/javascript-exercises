# Demo videos (teacher page, parents page)

How the videos on `/teachers/live` (`public/video/oomba-demo.mp4`) and `/parents` (`public/video/oomba-parents.mp4`)
are made: the real app, recorded frame by frame, with captions, music and (optionally) an OpenAI voice-over. Only the
small scripts live here; every recording, clip and mix goes to `/tmp/claude-0/` (see `.gitignore`).

## Why frame by frame

A real-time screen recording of headless Chrome with software 3D stutters. `vc.mjs` installs a virtual clock in every
page and game frame (performance.now, Date, requestAnimationFrame, timers, CSS and Web Animations); `Capture` steps it
exactly 1/30 s before each screenshot, so every frame is drawn. Typing, clicks and the cursor are driven on the same
timeline (`glide`, `setCursor`); when `glide` needs the page scrolled it scrolls smoothly over a few captured frames
(a jump in one frame reads as a glitch).

## Steps

The recording scripts launch the pre-installed Chromium (`scripts/chromium.js`: BRB_CHROMIUM, else /opt/pw-browsers).

1. Run a local server with demo data and the mock Builder (no AI key needed), e.g.
   `PORT=3349 BRB_DATA_DIR=/tmp/claude-0/demo2/data BRB_SNAPSHOTS=0 node server/index.js`
   (seed the official games with `node scripts/seed.js` against that data dir and make the made-up accounts used by the
   scripts: `MayaMakes` / `secret123`, a teacher for Oomba Live).
   Oomba Live is recorded on a second server whose game clock is slowed to the capture speed:
   `LIVE_CLOCK=0.055 LIVE_CLOCK_PORT=3351 PORT=3350 BRB_DATA_DIR=/tmp/claude-0/demo2/data-live node --import ./scripts/demo-video/slowclock.mjs server/index.js`
   With `LIVE_CLOCK_PORT`, `rec-live.mjs` drives that clock frame by frame with the one the host and the phones share
   (`Capture.wall`), so the timers on the board and on the phone agree.
   Both servers run on the default config (`ARCADE` off), so every scene shows only what a visitor can find today.
   `rec-safety.mjs` opens the studio in `DEMO_STUDIO` (the Category Board MayaMakes built with `rec-builder.mjs`).
2. Record the clips (each takes `land` or `port`):
   - `node scripts/demo-video/rec-games.mjs land` - Atlas Quest (the hook's lit globe, a Find it question), Word Hunt,
     Crossword, Castle Clash. The hook's globe is lit in its region colors (the flag pictures are left out for that clip:
     lit countries painted with their flags read as a jumble at that size) with the side panel put away. The games are
     recorded in a window shaped like the band under the caption (1440 x 700, or wider for a game that needs the height)
   - `node scripts/demo-video/rec-builder.mjs land` - a kid describes a Category Board for the class, the build and the
     automatic playtest, then a question played on the sideways preview
   - `LIVE_B=http://localhost:3350 node scripts/demo-video/rec-live.mjs land` - Oomba Live, started in the class Hub
     (live games start there: `server/services/live-start.js`): the Hub's room of desks, More > Host a live lesson, the
     layer's setup (Brain Board, the class's level, two teams), the room opening in the layer, Share (code and QR, so
     guests join with a made-up name), a phone joining, the teacher opening a tile, everyone answering and the team
     scores. The live server needs the Hub on for DemoTeacher: add `HOMEROOM=1 HOMEROOM_USERS='*'` to its command. Restart
     it before each run: a room still open from an earlier run opens as itself in the Hub instead of the setup. Seed both data folders from the checkout you record from, so the games (and
     their CSS) are the current ones
   - `DEMO_STUDIO=<id> node scripts/demo-video/rec-safety.mjs land` - sign-up with a made-up name, a friend code, the
     publish choices, recorded in the band's shape like the games (the sign-up form opens at its fields)
3. Captions and cards: `node scripts/demo-video/cards.mjs` (teacher) and `node scripts/demo-video/cards-parents.mjs`.
4. Cut the silent masters: `node scripts/demo-video/assemble.mjs` (teacher, 16:9 only, into `/tmp/claude-0/demo/v2`)
   and `node scripts/demo-video/assemble-parents.mjs` (parents, 16:9 only, into `/tmp/claude-0/demo/parents`). Each writes
   `timeline.json` (scene starts) and the captions (`.en.vtt`). Both cuts keep the UI readable at 720p: captions
   sit in a strip at the top and the app plays in the band under them (never under a caption); the live room is
   cropped to the board (or the join code) beside the phone, the Builder to its chat and preview. Captions are one
   layer over the joined scenes, so two never cross-fade into each other, and the end card fades in from its own
   color after the last scene fades to it. The parents cut has no price and no "free" either (its end card says No ads).
5. Music: `node scripts/demo-video/fit-music.mjs <teacher|parents> <track> [--start S] [--cut A,B] [--hit T]` writes the
   project's `music.wav`, exactly as long as the video with a 1.5 s fade out (`--hit T` puts the track's moment T, such as
   a downbeat, on the end card). `compose-music.py` makes the original synthesized track. Any third-party track needs
   a licence that allows commercial use and a row in `docs/media-credits.md` (and an on-page credit if it requires one).
   Both videos now use the site owner's track (AtlasAudio via Pixabay), with its bright section's first downbeat
   (101.16 s into the track) on each end card:
   `fit-music.mjs teacher <track> --hit 101.16 --fade-in 0.5` and `fit-music.mjs parents <track> --hit 101.16 --fade-in 0.5`.
6. Mix: `node scripts/demo-video/mix.mjs <teacher|parents>` (music only) writes `<prefix>-16x9.mp4`, `-9x16.mp4` and the
   720p `-web.mp4`, normalised to -16 LUFS. Copy the web cut, poster and captions to `public/video/`. The poster is the
   title frame of the web cut: `ffmpeg -ss 3.2 -i <prefix>-web.mp4 -frames:v 1 -q:v 3 <prefix>-poster.jpg`; the captions
   are the assemble script's `video-16x9.en.vtt`. No em dashes in titles, cards or captions (a comma or a colon).
   The tool videos in "See it in action" (`server/views/see-it.js`) are `public/video/oomba-<id>.mp4`, `-poster.jpg`
   and `.en.vtt`; a new one is one entry in its `VIDEOS` list plus `teachers.videos.<id>.*` in the locale files.
7. Check: `node scripts/demo-video/sheet.mjs 0.5 5x5 384 <video>` makes a contact sheet; look at it, and run
   `ffmpeg -i <video> -vf freezedetect=n=0.001:d=0.5 -an -f null -` over the game scenes (only still UI may freeze).
   Look at full-size frames around every scene change too (`ffmpeg -ss T -i <video> -frames:v 1 f.png`).
   No price and no "free" in the teacher video (cards, captions, voice-over).

## Adding the voice-over (needs an OpenAI key)

The scripts are `teacher-vo.json` and `parents-vo.json` (each line has its start time in the video). With network access
to `api.openai.com` and the key in the environment:

```
OPENAI_API_KEY=... node scripts/demo-video/make-vo.mjs teacher
OPENAI_API_KEY=... node scripts/demo-video/make-vo.mjs parents
```

It makes one MP3 per line with the same model and narrator voice as the site's AI voices (`gpt-4o-mini-tts`, `coral`),
trims silence, speeds a line up a little (at most 1.12x) if it would run into the next one, then runs `mix.mjs --vo`:
the music is ducked by 18 dB under each line. Copy the new `-web.mp4` over the page's video.

## What is simulated

- All names are made up (MayaMakes, PixelPanda, Demo Teacher); nothing comes from real children.
- The local server has no AI key, so the Builder's build is made by the offline building blocks; `rec-builder.mjs`
  replays the page's live stream slowly with the AI Builder's step rows around the real version it made.
- Oomba Live runs on a slowed server clock so question timers don't run out while frames are shot.

## Manipulatives quick tutorials (one per tool)

`node scripts/manip-tutorials.mjs [slug ...] [--out dir] [--peek dir]` records a short tutorial for each Manipulatives
tool (1280 x 720, about 35 to 50 s): the real `/manipulatives#<slug>` page on a throwaway in-memory database, signed in
as a made-up teacher, driven by Playwright with real clicks, drags and typing, recorded with Chromium's screencast and
encoded with ffmpeg (libx264, yuv420p, faststart). It writes `manip-<slug>.mp4`, `-poster.jpg`, `.en.vtt` and a 4 x 4
contact sheet (`-sheet.jpg`). Every action is followed by a check on the page, so a control that does not work stops
the run with the step's caption and what was wrong: recording is also a play-through test.

A tool is one entry in its `SCENES` table (the header comment lists the actions and checks). Only `number-lines` is
written so far; each other tool needs a real task from `public/js/manip-tasks.js`, its steps (caption, then actions with
checks against the tool's own DOM in `public/js/manip.js`), and a look at the contact sheet. Captions: short, calm, no
em dashes, US spelling.
