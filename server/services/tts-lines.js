// AI voices warm-up: the spoken lines of official seed games, read from the repository's own files (trusted; never the
// copy in the database), generated ahead in the background so kids never wait for the first play of a line.
// - Only the game's `// ==== I18N START ==== … // ==== I18N END ====` block is evaluated, with node:vm in an empty
//   context and a 2-second limit. Plural objects and lines with {placeholders} are skipped (they change per player).
// - Roles: an optional `// ==== VOICES START ==== … // ==== VOICES END ====` block in the game defines
//   `const VOICE_ROLES = { <npc id>: '<role>', story: 'narrator', … }` and may define
//   `const VOICE_KEY_ROLES = { '<key prefix>': '<role>' }` for lines one character says under another's key (Granny's
//   shop line is d.shop.1). A line's role: the longest VOICE_KEY_ROLES prefix, else VOICE_ROLES[npc] for `d.<npc>.*`,
//   else VOICE_ROLES.story (else 'narrator'). The game picks a line's role with the same rule (Hero's voiceRole), and
//   the server takes the role from here, never from the page, so the warm cache always hits.
// - The same lines are the allowlist for POST /api/tts ctx 'game' (allowedLine): a game listed in GAMES may only have its
//   own words read, lines with {placeholders} only with numbers in their place.
// - One run at a time, two lines at a time; it stops when the daily characters or the AI budget run out, and pins
//   its lines so cache clean-ups keep them.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as tts from './tts.js';
import * as V from './tts-voices.js';
import * as usage from './tts-usage.js';
import { audit } from '../db.js';
import { config } from '../config.js';
import { chromeStrings } from '../../kit/src/strings.js';
import { canonicalSlug } from './slug-aliases.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const SEED_DIR = path.join(ROOT, 'seed-games');

/** Games that can be warmed and which of their keys are spoken. */
export const GAMES = {
  // The CS Quest games (one course, server/services/course-catalog.js) keep their words in language packs: English is
  // the key (scripts/data/cs-quest/<slug>/en.json) and each language a reviewed translation (<lang>.json). Every line is
  // the game's own (chrome, learn cards, hints, case files); one voice per game, the crew member who speaks.
  'robo-route': { title: 'Robo Route', pack: 'scripts/data/cs-quest/robo-route', role: 'bright', spoken: /./ },
  'data-detective': { title: 'Data Detective', pack: 'scripts/data/cs-quest/data-detective', role: 'friendly', spoken: /./ },
  'packet-post': { title: 'Packet Post', pack: 'scripts/data/cs-quest/packet-post', role: 'wise', spoken: /./ },
  'inside-the-machine': { title: 'Inside the Machine', pack: 'scripts/data/cs-quest/inside-the-machine', role: 'friendly', spoken: /./ },
  'hero-of-sunvale': { title: 'Hero of Sunvale', spoken: /^(intro\.\d+|end\.(\d+|free)|d\.[a-z]+\.[a-z0-9]+|hint\.[a-z0-9]+|say\.[a-zA-Z0-9]+|mg\.[a-z]+|sw\.[a-z0-9]+|cinder\.[a-z]+)$/ },
  // Every other official game (Greg's rule, 2026-11-05: ALL official games use the AI voice, and every game built
  // for a course ships registered here from day one — see docs/decisions.md). These keep their words in the marked
  // I18N block of their own file; every line in the block is the game's own, so the whole table is spoken. Roles:
  // the game's host or character where it has one (its VOICES block, where present), narrator where it has none.
  'atlas-quest': { title: 'Atlas Quest', role: 'narrator', spoken: /./ },
  'atlas-quest-live': { title: 'Atlas Quest', role: 'narrator', spoken: /./ },
  // Balance Bridge (Number Quest Launchpad, grades 1-2): every instruction, story, hint and answer line is spoken, in
  // the friendly voice (its VOICES block). What the number chip shows (show.*), the button labels (btn.*), the chapter
  // names and the round counter are shown, never read.
  'balance-bridge': { title: 'Balance Bridge', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  'beat-lanes': { title: 'Beat Lanes', role: 'narrator', spoken: /./ },
  'brain-board': { title: 'Brain Board', role: 'narrator', spoken: /./ },
  'brick-drop': { title: 'Brick Drop', role: 'narrator', spoken: /./ },
  'castle-clash': { title: 'Castle Clash', role: 'narrator', spoken: /./ },
  'code-isle': { title: 'Code Isle', role: 'bright', spoken: /./ },
  'connect-four': { title: 'Drop Four', role: 'friendly', spoken: /./ },
  // Crate Stacker (Number Quest Launchpad, grade 1): every instruction, hint and answer line is spoken, in the
  // friendly voice (its VOICES block). What the number chip shows (show.*, where a "?" or a sign may stand), the
  // button labels (btn.*) and the round counter are shown, never read.
  'crate-stacker': { title: 'Crate Stacker', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  'escape-the-post-office': { title: 'Escape the Post Office', role: 'wise', spoken: /./ },
  'footy-tycoon': { title: 'Footy Tycoon', role: 'narrator', spoken: /./ },
  // Number Quest's game: every line in its block is Tally the cat's, and its VOICES block gives them all the
  // friendly role its BRB.speak calls ask for.
  'fraction-factory': { title: 'Fraction Factory', role: 'friendly', spoken: /./ },
  // Garden Count (Number Quest Launchpad, kindergarten): every instruction, hint and number word is spoken, in the
  // friendly voice (its VOICES block). The button labels (btn.*) and the round counter are shown, never read.
  'garden-count': { title: 'Garden Count', role: 'friendly', spoken: /^(?!btn\.|round$|title$|loading$|ch\.)/ },
  'gulp-city': { title: 'Gulp City', role: 'friendly', spoken: /./ },
  'happy-putt': { title: 'Happy Putt', role: 'narrator', spoken: /./ },
  // Kitchen Rush (Number Quest Launchpad, grades K-2): every instruction, hint and answer line is spoken, in the
  // friendly voice (its VOICES block). What the chip and the board show (show.*), the button labels (btn.*), the
  // chapter names and the round counter are shown, never read.
  'kitchen-rush': { title: 'Kitchen Rush', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.(?:measure|clock|chart|gate)$)/ },
  // Lantern Mix (Number Quest, grades 6-8; read-aloud is on by default there too): every instruction, hint and answer
  // line is spoken, in the friendly voice (its VOICES block). What the chip and the board show (show.*), the dials'
  // labels and units (dial.*, unit.*), the button labels (btn.*), the chapter names and the round counter are shown,
  // never read.
  'lantern-mix': { title: 'Lantern Mix', role: 'friendly', spoken: /^(?!btn\.|show\.|dial\.|unit\.|round$|title$|loading$|ch\.(?:mix|rate|percent)$)/ },
  // Lily Hop (Number Quest Launchpad, kindergarten to grade 1): every instruction, hint and answer line is spoken, in
  // the friendly voice (its VOICES block). The sums on screen (show.*, where a "?" may stand), the button labels (btn.*)
  // and the round counter are shown, never read.
  'lily-hop': { title: 'Lily Hop', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  'loop-lab': { title: 'Loop Lab', role: 'narrator', spoken: /./ },
  // Machine Line (Number Quest Pro, grades 6-7): read-aloud is on by default. Every instruction, hint and answer line is
  // spoken, in the friendly voice (its VOICES block), written the way it is said ("3 times 4 is 12", "2 x plus 3 x").
  // What the chip and the board show (show.*), the button labels (btn.*), the chapter names and the round counter are
  // shown, never read.
  'machine-line': { title: 'Machine Line', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  'munch-maze': { title: 'Munch Maze', role: 'narrator', spoken: /./ },
  'quest-race': { title: 'Quest Race', role: 'narrator', spoken: /./ },
  'question-battle': { title: 'Question Battle', role: 'narrator', spoken: /./ },
  // Remi's Quiet Meadow: only the title, the setup card, the privacy note and the end lines may be spoken (the game says
  // nothing while it listens to the room).
  'remis-quiet-meadow': { title: "Remi's Quiet Meadow", role: 'friendly', spoken: /^(?:title|tag|setupH|privacy|calibHint|end)/ },
  // Quiet Bounce and Popcorn Hush: like Remi's, only the title, setup, privacy and end lines are spoken.
  'quiet-bounce': { title: 'Quiet Bounce', role: 'friendly', spoken: /^(?:title|tag|setupH|privacy|calibHint|end)/ },
  'popcorn-hush': { title: 'Popcorn Hush', role: 'friendly', spoken: /^(?:title|tag|setupH|privacy|calibHint|end)/ },
  'ring-rumble': { title: 'Ring Rumble', role: 'narrator', spoken: /./ },
  // Rocket Supply (Number Quest Launchpad, grade 2): every instruction, hint and answer line is spoken, in the
  // friendly voice (its VOICES block). What is shown in a spoken line's place (show.*), the button labels (btn.*),
  // the chapter names and the round counter are shown, never read.
  'rocket-supply': { title: 'Rocket Supply', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  // Scale Scout (Number Quest Pro, grade 7): read-aloud is on by default. Every instruction, hint and answer line is
  // spoken, in the friendly voice (its VOICES block), written the way it is said ("25 percent of 80 is 20", "1 centimeter
  // to 250 meters"). What the chip and the map board show (show.*), the button labels (btn.*), the chapter names and the
  // round counter are shown, never read.
  'scale-scout': { title: 'Scale Scout', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  // Keep Builder (Number Quest Pro, grades 6-8): read-aloud is on by default. Every instruction, hint and answer line is
  // spoken, in the friendly voice (its VOICES block), written the way it is said ("65 degrees", "3 squared plus 4
  // squared"). What the chip and the board show (show.*), the button labels (btn.*), the chapter names and the round
  // counter are shown, never read.
  'keep-builder': { title: 'Keep Builder', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  // Launch Lab (Number Quest Pro, grades 6 to 8): read-aloud is on by default. Every instruction, hint and answer line is
  // spoken, in the friendly voice (its VOICES block), written the way it is said ("20 divided by 50 is 0.4", "1 minus 0.3
  // is 0.7"; in the finale, The Great Clock, "6 below zero", "6 squared plus 8 squared", "20 percent"). What the chip and
  // the data board show (show.*), the button labels (btn.*), the chapter names and the round counter are shown, never read.
  'launch-lab': { title: 'Launch Lab', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  // Shape Hunt (Number Quest Launchpad, grades K-2): every instruction, hint and answer line is spoken, in the friendly
  // voice (its VOICES block). What the chip shows (show.*), the button labels (btn.*), the chapter names and the round
  // counter are shown, never read.
  'shape-hunt': { title: 'Shape Hunt', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  'shark-plank': { title: 'Shark Plank', role: 'deep', spoken: /./ },
  // Sky Lines (Number Quest Pro, grade 8): read-aloud is on by default. Every instruction, hint and answer line is
  // spoken, in the friendly voice (its VOICES block), written the way it is said ("2 x plus 1", "negative 3").
  // What the chip and the board show (show.*), the button labels (btn.*), the chapter names and the round counter are
  // shown, never read.
  'sky-lines': { title: 'Sky Lines', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  // Sub Zero (Number Quest Pro, grades 6-7): read-aloud is on by default. Every instruction, hint and answer line is
  // spoken, in the friendly voice (its VOICES block), written the way it is said ("negative 6 degrees", "3 fourths").
  // What the chip and the lab screen show (show.*), the button labels (btn.*), the chapter names and the round counter
  // are shown, never read.
  'sub-zero': { title: 'Sub Zero', role: 'friendly', spoken: /^(?!btn\.|show\.|round$|title$|loading$|ch\.)/ },
  // Sudoku: the title, the how-to cards (read aloud with read-aloud on) and the few fixed lines, in the friendly voice
  // (its VOICES block). The board, the pad, the labels a screen reader reads and the lines with numbers are never spoken.
  'sudoku': { title: 'Sudoku', role: 'friendly', spoken: /^(?:title|tag|how\d|pickH|making|fixed|hinted|notDone|solvedH)$/ },
  // Sum Spotter: the title, the how-to cards (read only on a tap of the how-to card's speaker button) and the fixed lines
  // Pip the frog says, in the friendly voice (its VOICES block). Level names, the stones, labels and the lines with
  // numbers in them are never spoken.
  'sum-spotter': { title: 'Sum Spotter', role: 'friendly', spoken: /^(?:title|tag|how\d|pickH|askAdd|askMul|hintAll|right\d|doneH|rushH)$/ },
  'sum-racer': { title: 'Sum Racer', role: 'bright', spoken: /./ },
  'swish-flick': { title: 'Swish Flick', role: 'narrator', spoken: /./ },
  'trick-inbox': { title: 'Trick Inbox', role: 'wise', spoken: /./ },
  // Tug of Math reads no questions aloud (they are numbers); its words (the setup card, results) are all its own.
  'tug-of-math': { title: 'Tug of Math', role: 'bright', spoken: /./ },
  // Word Hunt (rebuilt in Crossword's look, Nov 2026): only the lines it says (the tagline, the praise when a puzzle is
  // solved, a hint, a race's turns). Its teacher tools (making a word hunt, sharing, My worksheets) are shown, never read.
  'word-hunt': { title: 'Word Hunt', role: 'narrator', spoken: /^(?:tag|saySuper|sayAll|tie|hintSay|sayPass|sayWins)$/ },
  'word-peek': { title: 'Word Peek', role: 'narrator', spoken: /./ },
  'would-you-rather': { title: 'Would You Rather?', role: 'narrator', spoken: /./ },
  'would-you-rather-live': { title: 'Would You Rather? (Live)', role: 'narrator', spoken: /./ },
  // Doodle Hoot: the game's own lines; the secret words are never in its I18N block (and never spoken: a word read
  // aloud would tell the room the answer)
  'doodle-hoot': { title: 'Doodle Hoot', role: 'bright', spoken: /./ },
  // Word Trail (a sight-word game): Bramble the hedgehog reads every word (w.*), each word's example sentence (s.*) and
  // the same sentence with the word left out (c.*), the instructions and the praise, in the friendly voice (its VOICES
  // block). The screens' labels (ui.*) are never read. Each word is a line of its own, matched whole (no joins), so the
  // word list can never be strung into a sentence.
  'word-trail': { title: 'Word Trail', role: 'friendly', spoken: /^(?!ui\.)/ },
  // Algebra Builder (adapted from Algebra Tiles by teacher.dev) reads nothing aloud, like the original: its words are
  // the activities' labels and Check's messages, which it shows. Registered so the platform knows it (no I18N block).
  'algebra-builder': { title: 'Algebra Builder', role: 'friendly', spoken: /(?!)/ },
  // Arithmetic Lab reads a step's question aloud when the player taps its speaker button (never by itself): the say.*
  // lines its build writes into its I18N block, each its q.* line as the voice says it ("745 divided by 6"). Their
  // {placeholders} hold the numbers of the problem, and may also hold the game's own fill-in words (its w.* keys:
  // place names, "or", "and … tenths", "over"), so a decimal or a list reads naturally; never anything else.
  'arithmetic-lab': { title: 'Arithmetic Lab', role: 'friendly', spoken: /^say\./, fills: /^w\./ },
  // Time Master (grades K-5): everything Time Bot says, in one friendly voice (its VOICES block). The K-2 band hears every
  // question, piece of feedback and hint by itself; 3-5 on a tap of the speaker button. at.<h>.<mm> are the five-minute
  // times in words ("quarter past three"), written whole by its build so they can be warmed; to-the-minute times read
  // from the tw.*s templates with digits. Times and lengths in a line's places read as digits with the game's own w.*
  // words ("8 30 AM", "1 hour 15 minutes"); Plan Ahead's steps and legs of a trip in a line's places are its w.sp.*
  // and w.leg.* words ("pack your bag", "the bus ride"), and its story lines are pa.* (the event and its time), ps.*
  // (a step and its minutes) and tv.* (the trip); Plan Your Day's are ev.* (what to be done by, and its time) and tk.*
  // (a thing to do and its minutes); never anything else. Button labels, screens and the teacher's side are shown, never
  // read.
  'time-master': { title: 'Time Master', role: 'friendly', spoken: /^(?:(?:q|fb|h|tb|at|st|act|sl|ev|tk|pa|ps|tv|dp|fx|lv|bd|ti)\.|tw\.(?:pastMs|toMs|past1s|to1s)$)/, fills: /^w\./ },
  // Fraction Lab reads nothing aloud: its problems, steps and hints are shown on the screen (its marked I18N block holds
  // its words in the 13 languages, none of them spoken).
  'fraction-lab': { title: 'Fraction Lab', role: 'friendly', spoken: /(?!)/ },
  // Molecule Workshop (labkit, docs/plans/science-and-math-lab.md): its screens' descriptions, the challenges' goals,
  // hints and Check's messages, "Every box is full", and "You made {name}!" with a molecule's name (its mol.* words)
  // in the place. The bench's labels, the side panel and the 3D facts are shown, never read.
  'molecule-workshop': { title: 'Molecule Workshop', role: 'friendly', spoken: /^(?:lead$|screen\.\w+\.d$|goal\.|hint\.|check\.|kit\.done$|made$)/, fills: /^mol\./ },
  // Spring Street (labkit): its screens' descriptions and the challenges' goals, hints and Check's messages. The street's
  // labels, the side panel and the readouts are shown, never read.
  'spring-street': { title: 'Spring Street', role: 'friendly', spoken: /^(?:lead$|screen\.\w+\.d$|goal\.|hint\.|check\.|ok\.)/ },
  'slope-slide': { title: 'Slope Slide', role: 'friendly', spoken: /^(?:lead$|screen\.\w+\.d$|goal\.|hint\.|check\.|ok\.)/ },
  // Crossword reads nothing aloud: its clues are the teacher's own words, shown on the screen.
  'crossword': { title: 'Crossword', role: 'friendly', spoken: /(?!)/ },
  // Flashcards: its own lines are the cheers. Its cards are read by reference, never as text (routes/tts.js ctx 'game'
  // with a card; services/tts-flashcards.js, docs/decisions.md "Flashcards: AI voices for cards (3 Dec 2026)"): a card
  // of a ready-made set (our words) or of a grown-up's saved set (a teacher's, through the text filter), its phonics
  // notes left out, in the narrator role. A student's or a child's own set, a draft and a guest's list keep the device's
  // voice.
  'flashcards': { title: 'Flashcards', role: 'friendly', spoken: /^cheer\d$/ },
  // Mistake Hunt reads nothing aloud yet: its passages are the teacher's own words (a "proof" read-aloud context is Phase 4).
  'mistake-hunt': { title: 'Mistake Hunt', role: 'friendly', spoken: /(?!)/ },
  // Jungle Cup: the story, the people's lines and the finale (d.*, story.*, end.*), each speaker's role from its VOICES block.
  // Typing Zoo: its title, how-to cards, lesson intros and the lesson-end lines (praise, egg); never the typing lines.
  'typing-zoo': { title: 'Typing Zoo', role: 'friendly', spoken: /^(?:title|tag|how\d|intro_l\d\d|praise\d|great|keepGoing|eggReady|goldEgg)$/ },
  'jungle-cup': { title: 'Jungle Cup', role: 'narrator', spoken: /^(?:d\.[a-z]+\.[a-z0-9]+|story\.\d+|end\.\d+|sign\.[a-z]+|lift\.(?:open|locked))$/ },
};
/** The official games that may use AI voices at all (routes/tts.js gameAllowed): only games listed in GAMES, whose
 *  spoken lines the server knows. Every official game is listed (the coverage test in tests/unit/tts-coverage.test.js
 *  fails if one is missing), so an unlisted official game is a bug, not a design choice. */
export const TTS_GAMES = new Set(Object.keys(GAMES));

// ---------------------------------------------------------------- Brain Breaks (Oomba Breathe & Bend)
// The narration of the Move area (/move, services/move-data.js) is registered here from day one, exactly
// like a game's lines: this registry is the ONLY source routes/tts.js ctx 'move' reads from, by episode,
// segment and line number, so the page never sends text and an unregistered line can never be spoken.
// One voice for the whole series: the warm adult narrator. English first; the lines live in move-data.js
// (pure data) so this file and the player can never drift apart. The coverage test is
// tests/unit/move.test.js: every line in move-data must resolve here, word for word.
import { EPISODES as MOVE_EPISODES, lineAt as moveLineAt } from './move-data.js';
export const MOVE_TTS_ROLE = 'narrator';
// Greg (2026-11-05): the yoga narrator is "a kind British male voice". Of the platform's
// voices, fable is the British-accented one: an expressive, warm storytelling voice, the
// narrator-style British voice the set offers. It is pinned per line below (the same
// explicit-voice mechanism the admin sample path uses), so an admin's narrator pick for
// other contexts never changes the yoga narrator, and the accent hint matches the voice
// (ACCENT['en-GB'], passed through by ctx 'move'). Voice selection only: the lines, the
// shared speak path and every other context's voice are untouched.
export const MOVE_TTS_VOICE = 'fable';
export const MOVE_TTS_ACCENT = 'en-GB';
/** Every registered Brain Break narration line: [{ episode, seg, line, text, role, voice, accent }] in spoken order. */
export const MOVE_LINES = MOVE_EPISODES.flatMap(e => [
  ...e.segments.flatMap((s, si) => s.lines.map((text, li) => ({ episode: e.id, seg: si, line: li, text, role: MOVE_TTS_ROLE, voice: MOVE_TTS_VOICE, accent: MOVE_TTS_ACCENT }))),
  ...e.endLines.map((text, li) => ({ episode: e.id, seg: e.segments.length, line: li, text, role: MOVE_TTS_ROLE, voice: MOVE_TTS_VOICE, accent: MOVE_TTS_ACCENT })),
]);
/** The registered line for (episode, segment index, line index), or null: routes/tts.js ctx 'move'. */
export const moveLine = (episodeId, seg, line) => {
  const text = moveLineAt(episodeId, seg, line);
  return text == null ? null : { text, role: MOVE_TTS_ROLE, voice: MOVE_TTS_VOICE, accent: MOVE_TTS_ACCENT };
};
/** Lines said under another character's key (used until the game has its own VOICE_KEY_ROLES). hint.* lines are read
 *  by the narrator in every character's card. */
export const DEFAULT_KEY_ROLES = { 'd.shop.': 'wise', 'd.gate.open': 'bright', 'mg.': 'bright', 'say.guard': 'deep', 'say.': 'friendly', 'sw.': 'grumpy', 'cinder.': 'deep', 'hint.': 'narrator' };
/** Used until the game has its own VOICES block (the same mapping as docs/tts-design.md §4). */
export const DEFAULT_VOICE_ROLES = {
  story: 'narrator', granny: 'wise', queen: 'wise', bo: 'deep', oakley: 'deep', finn: 'deep', plum: 'deep', chief: 'deep',
  tilly: 'friendly', ivy: 'friendly', hazel: 'friendly', maple: 'friendly', marigold: 'bright', hero: 'bright', snarlwick: 'grumpy', snarl: 'grumpy',
};

const block = (src, start, end) => {
  const a = src.indexOf(start), b = src.indexOf(end);
  return a >= 0 && b > a ? src.slice(a + start.length, b) : null;
};
const run = (code, name) => vm.runInNewContext(`${code}\n;${name}`, Object.create(null), { timeout: 2000 });
/** A game's I18N object and voice roles, from its file in seed-games/. */
export function readGame(slug, dir = SEED_DIR) {
  slug = canonicalSlug(slug);   // an old slug reads the game under its new one (services/slug-aliases.js)
  if (!GAMES[slug]) return null;
  if (GAMES[slug].pack) return readPack(GAMES[slug]);
  return parseGame(fs.readFileSync(path.join(dir, `${slug}.html`), 'utf8'));
}
/** A language-pack game: { strings: { en: { text: text }, <lang>: { text: translation } }, one role for every line }.
 *  Plural objects ({ one, other }) are left out: they change per count, so the device's voice reads them. */
function readPack({ pack, role }) {
  const d = path.join(ROOT, pack);
  let en; try { en = JSON.parse(fs.readFileSync(path.join(d, 'en.json'), 'utf8')).strings; } catch { return null; }
  if (!Array.isArray(en)) return null;
  const strings = { en: Object.fromEntries(en.filter(x => typeof x === 'string').map(x => [x, x])) };
  for (const f of fs.readdirSync(d)) {
    const m = /^([a-zA-Z-]+)\.json$/.exec(f); if (!m || m[1] === 'en') continue;
    try {
      const tr = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')).strings || {};
      strings[m[1]] = Object.fromEntries(Object.entries(tr).filter(([k, v]) => typeof v === 'string' && strings.en[k] !== undefined));
    } catch { /* a broken file keeps the device's voice for that language */ }
  }
  return { strings, roles: { story: role }, keyRoles: {} };
}
function parseGame(src) {
  const i18n = block(src, '// ==== I18N START ====', '// ==== I18N END ====');
  if (!i18n) return null;
  const strings = run(i18n, 'I18N');
  const v = block(src, '// ==== VOICES START ====', '// ==== VOICES END ====');
  let roles = DEFAULT_VOICE_ROLES, keyRoles = DEFAULT_KEY_ROLES;
  if (v) {
    const r = run(v, 'VOICE_ROLES'); if (r && typeof r === 'object') roles = { ...r };
    const k = run(v, "typeof VOICE_KEY_ROLES === 'undefined' ? null : VOICE_KEY_ROLES"); if (k && typeof k === 'object') keyRoles = { ...k };
  }
  return { strings, roles, keyRoles };
}
/** The role a key is spoken with. */
export function roleOf(key, roles, keyRoles = {}) {
  const pre = Object.keys(keyRoles).filter(p => key.startsWith(p)).sort((a, b) => b.length - a.length)[0];
  const m = /^d\.([a-z]+)\./.exec(key);
  const r = pre ? keyRoles[pre] : m && roles[m[1]] ? roles[m[1]] : roles.story;
  return V.ROLES.includes(r) ? r : 'narrator';
}
/** A game's spoken lines in one locale: [{ key, locale, role, text }] (falls back like the game's t(): locale, base, en).
 *  templates: true also lists lines with {placeholders} (for the allowlist; the warm-up skips them). */
export function gameLines(slug, locale, game = readGame(slug), { templates = false } = {}) {
  slug = canonicalSlug(slug);
  if (!game) return [];
  const { strings, roles, keyRoles } = game;
  const chain = [...new Set([locale, locale.split('-')[0], 'en'])].filter(c => Object.prototype.hasOwnProperty.call(strings, c));
  // English's keys, and a language's own plural forms English lacks (Russian "key.few")
  const keys = [...new Set(['en', ...chain].flatMap(c => Object.keys(strings[c] || {})))].filter(k => GAMES[slug].spoken.test(k));
  const out = [];
  for (const key of keys) {
    let text; for (const c of chain) { if (strings[c][key] !== undefined) { text = strings[c][key]; break; } }
    if (typeof text !== 'string' || !text.trim() || (!templates && /\{\w+\}/.test(text))) continue;
    out.push({ key, locale, role: roleOf(key, roles, keyRoles), text });
  }
  return out;
}

// ---------------------------------------------------------------- the allowlist (routes/tts.js, ctx 'game')
// A game may only have its own spoken lines read: the server never sends text a player could have typed. A line with
// {placeholders} matches only with numbers in their place (a count like "Crystal smashed! 3/5"), never letters.
const NUM = "[0-9][0-9.,'’ ]{0,15}";
// A game with fill-in words (GAMES[slug].fills: keys whose words may stand in a placeholder, as numbers do): a
// placeholder is up to 24 tokens, each a number or one of those words (a comma after either), one space apart (no
// spaces inside a token, so a line is matched in one pass).
const NUM_TOKEN = "[0-9][0-9.,'’]*";
function fillWords(slug, game, locale) {
  const re = GAMES[slug] && GAMES[slug].fills; if (!re || !game) return null;
  const words = new Set();
  for (const c of [...new Set([locale, locale.split('-')[0], 'en'])]) {
    const t = game.strings[c]; if (!t) continue;
    for (const [k, v] of Object.entries(t)) if (re.test(k) && typeof v === 'string') for (const w of tts.tidy(v.replace(/\{\w+\}/g, ' ')).split(' ')) if (w && !/^[0-9]/.test(w)) words.add(w);
  }
  return [...words].sort((a, b) => b.length - a.length);
}
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const memo = new Map();   // `${slug}|${locale}` -> { mtime, exact: Map(text -> roles[]), tpl: [{ re, roles }] }
/** The allowlist of one game and locale (memoised per file modification time). */
export function allowlist(slug, locale, dir = SEED_DIR) {
  slug = canonicalSlug(slug);
  if (!GAMES[slug]) return null;
  const file = path.join(dir, `${slug}.html`);
  let mtime; try {
    mtime = GAMES[slug].pack ? Math.max(...fs.readdirSync(path.join(ROOT, GAMES[slug].pack)).map(f => fs.statSync(path.join(ROOT, GAMES[slug].pack, f)).mtimeMs)) : fs.statSync(file).mtimeMs;
  } catch { return null; }
  const k = `${slug}|${locale}|${dir}`, hit = memo.get(k);
  if (hit && hit.mtime === mtime) return hit;
  const exact = new Map(), tpl = [];
  const game = readGame(slug, dir), fills = fillWords(slug, game, locale);
  // a word may end in a comma, as a number may (a list: "3 tenths, 4 tenths or 5 tenths")
  const token = fills && `(?:${NUM_TOKEN}${fills.length ? `|(?:${fills.map(escRe).join('|')}),?` : ''})`;
  const slot = fills ? `${token}(?: ${token}){0,23}` : NUM;
  for (const x of gameLines(slug, locale, game, { templates: true })) {
    const text = tts.tidy(x.text);
    if (/\{\w+\}/.test(text)) {
      const re = new RegExp(`^${text.split(/\{\w+\}/).map(escRe).join(slot)}$`, 'u');
      const t = tpl.find(y => y.re.source === re.source);
      if (t) { if (!t.roles.includes(x.role)) t.roles.push(x.role); } else tpl.push({ re, roles: [x.role] });
    } else {
      const r = exact.get(text) || []; if (!r.includes(x.role)) r.push(x.role); exact.set(text, r);
    }
  }
  const out = { mtime, exact, tpl };
  memo.set(k, out);
  return out;
}
/**
 * Is this one of the game's own spoken lines in this locale? -> { text, role } (role: the line's own role; the asked
 * role only when the same words are also another character's line) or null.
 */
export function allowedLine(slug, locale, text, askedRole = null) {
  slug = canonicalSlug(slug);
  const a = allowlist(slug, locale); if (!a) return null;
  const s = tts.tidy(text);
  const pick = roles => ({ text: s, role: roles.includes(askedRole) ? askedRole : roles[0] });
  const ex = a.exact.get(s); if (ex) return pick(ex);
  const t = a.tpl.find(y => y.re.test(s));
  if (t) return pick(t.roles);
  // A language-pack game reads a card as one line ("Title. Text"): at most MAX_PARTS of its own lines, joined at
  // sentence ends, each one whole (a title may lose or gain its closing period). Never a piece of a line.
  if (GAMES[slug] && GAMES[slug].pack) { const r = joined(a, s); if (r) return pick(r); }
  return null;
}
// ---------------------------------------------------------------- the Oomba Kit's own spoken words
// The kit's how-to card has a speaker button (kit 1.1.6) that reads the card's title and its cards with the AI voice.
// The cards are the game's own lines (above, or a Builder game's fixed strings); the title is the kit's: "How to play"
// in the player's language, from the kit's 13-language table (kit/src/strings.js, our own words). Only these keys, only
// in the line's own language, word for word.
export const KIT_SPOKEN = Object.freeze(['howTo']);
let kitTable = null;
/** Is this one of the kit's spoken chrome lines in this locale? -> the text to read, or null. */
export function kitLine(locale, text) {
  if (typeof text !== 'string' || typeof locale !== 'string') return null;
  if (!kitTable) kitTable = chromeStrings();
  const row = kitTable[locale] || kitTable[locale.split('-')[0]]; if (!row) return null;
  const s = tts.tidy(text);
  return s && KIT_SPOKEN.some(k => typeof row[k] === 'string' && tts.tidy(row[k]) === s) ? s : null;
}
/** kitLine for a listed game: -> { text, role } (the role the game's own story lines have), or null. */
export function kitChromeLine(slug, locale, text) {
  slug = canonicalSlug(slug);
  const s = GAMES[slug] ? kitLine(locale, text) : null; if (!s) return null;
  const g = readGame(slug);
  return { text: s, role: g ? roleOf('howTo', g.roles, g.keyRoles) : (GAMES[slug].role || 'narrator') };
}

const MAX_PARTS = 4;
function joined(a, s) {
  const cuts = [0]; const re = /[.!?…。！？](?=\s)/gu; let m;
  while ((m = re.exec(s))) cuts.push(m.index + 1);
  cuts.push(s.length);
  const has = part => { const p = part.trim(); if (!p) return null; return a.exact.get(p) || a.exact.get(p.replace(/[.。]$/u, '')) || a.exact.get(p + '.') || null; };
  // best[i]: roles of a split of s[0..cuts[i]) into whole lines, with how many parts
  const best = new Array(cuts.length).fill(null); best[0] = { roles: null, n: 0 };
  for (let i = 1; i < cuts.length; i++) for (let j = 0; j < i; j++) {
    if (!best[j] || best[j].n >= MAX_PARTS) continue;
    const r = has(s.slice(cuts[j], cuts[i])); if (!r) continue;
    if (!best[i] || best[j].n + 1 < best[i].n) best[i] = { roles: best[j].roles || r, n: best[j].n + 1 };
  }
  const end = best[cuts.length - 1];
  return end && end.n > 1 ? end.roles : null;
}

// ---------------------------------------------------------------- the warm-up run
const blank = () => ({ running: false, games: [], locales: [], total: 0, done: 0, cached: 0, skipped: 0, failed: 0, chars: 0, usd: 0, stopped: null, startedAt: null, endedAt: null });
let state = blank();
export const status = () => { const { promise, ...s } = state; void promise; return { ...s, usd: Math.round(s.usd * 10000) / 10000 }; };

/** All lines for these games and locales. */
export function linesFor(games, locales) {
  const lines = [];
  for (const g of games) { const game = readGame(g); for (const l of locales) lines.push(...gameLines(g, l, game)); }
  return lines;
}
/** All lines for these games and locales, and how many characters are not cached yet (with their estimated cost).
 *  -> Promise (the cache is checked through the blobstore) */
export async function estimate(games, locales) {
  const lines = linesFor(games, locales);
  let chars = 0, missing = 0;
  for (const x of lines) { const p = await tts.plan(x); if (!(await tts.cached(p.hash))) { chars += p.text.length; missing++; } }
  return { lines: lines.length, missing, chars, usd: usage.usdFor(chars), list: lines };
}

/** Start one background run. -> { ok, status } or { ok: false, error }. */
export async function start({ games = [], locales = [], by = null, concurrency = 2 } = {}) {
  if (state.running) return { ok: false, error: 'A warm-up is already running.' };
  if (!tts.ttsEnabled()) return { ok: false, error: 'AI voices are off (TTS_ENABLED and a key).' };
  const gs = games.filter(g => GAMES[g]);
  // Any locale TTS_LOCALES allows, switched on or not (the admin may warm a language before turning it on).
  const ls = [...new Set(locales)].filter(l => config.ttsLocales.includes(l));
  if (!gs.length || !ls.length) return { ok: false, error: 'Pick a game and at least one language.' };
  const list = linesFor(gs, ls);
  state = { ...blank(), running: true, games: gs, locales: ls, total: list.length, startedAt: Date.now() };
  await audit(by, 'admin.tts.warm', gs.join(','), { locales: ls, lines: list.length });
  const queue = list.slice();
  const worker = async () => {
    while (queue.length && !state.stopped) {
      const x = queue.shift();
      if (await usage.blocked(x.text.length)) { state.stopped = 'budget'; break; }
      try {
        const r = await tts.synthesize({ text: x.text, locale: x.locale, role: x.role, ctx: 'warm', pin: true });
        if (r.cached) state.cached++; else { state.chars += x.text.length; state.usd += usage.usdFor(x.text.length); }
        state.done++;
      } catch (e) {
        if (e.code === 'site') { state.stopped = 'budget'; break; }
        if (e.code === 'long') state.skipped++; else state.failed++;
      }
    }
  };
  state.promise = Promise.all(Array.from({ length: Math.max(1, Math.min(4, concurrency)) }, worker))
    .finally(() => { state.running = false; state.endedAt = Date.now(); delete state.promise; });
  return { ok: true, status: status() };
}
/** Ask a running warm-up to stop after the lines in flight. */
export function stop() { if (state.running) state.stopped = 'admin'; return status(); }
/** Tests: wait for the run to end. */
export const _wait = () => state.promise || Promise.resolve();
export const _reset = () => { state = blank(); };
