// "Start from" game templates for the Studio. Each template is a finished mini-game following the
// Game Contract (docs/sdk.md): one HTML document, no doctype/head (the platform wraps it). They are built on the Oomba
// Kit (docs/kit-api.md): the files hold <!--KIT--> and <!--PACK:name--> where the pinned tags go, and loadTemplate()
// puts in exactly kitTag() and kitPackTag(name), so a game started from a template pins the kit version of that day.
// The things a builder is most likely to change live in a `const CONFIG = { ... }` block near the top of each file,
// one key per line (so a Builder edit is a one-line find/replace); the words players read are in a WORDS table
// (Oomba.strings) in the 13 site languages.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { kitTag, kitPackTag } from '../../services/kit.js';
import { canvasTag } from '../../services/canvaskit.js';
import { kit2Starter } from '../kit2.js';
import { art2dTags, art2dConfig } from '../art2d.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
/** The classroom starters' shared look (classroom-style.css, the Oomba design system, with its self-hosted Bricolage
 *  Grotesque from /vendor/oomba-classroom/: no font service, nothing to the network but our own font file): one <style>
 *  block, put in at each starter's <!--CLASSROOM_STYLE--> marker. */
let styleCache = null;
export const classroomStyle = () => (styleCache = styleCache || `<style id="oomba-classroom-style">\n${fs.readFileSync(path.join(DIR, 'classroom-style.css'), 'utf8').trim()}\n</style>`);
/** The marker a classroom game writes where the shared look goes (the starters, and the Builder's own write_game). */
export const CLASSROOM_MARKER = '<!--CLASSROOM_STYLE-->';
const STYLE_BLOCK = /<style id="oomba-classroom-style">[\s\S]*?<\/style>\n?/g;
/** Which classroom look a game carries: 2 (style 2, the Crossword look), 1 (the flat warm page it replaced: a game made
 *  before keeps it until someone asks for the new look), 0 (none). */
export const classroomLook = html => { const s = String(html || ''); return /Oomba classroom style 2\b/.test(s) ? 2 : /<style id="oomba-classroom-style">/.test(s) ? 1 : 0; };
/** A version the Builder saves: a <!--CLASSROOM_STYLE--> marker becomes the current shared look, and any older copy of
 *  the block goes (that is how a game moves to the new look). Without the marker the game keeps the block it has. */
export function withClassroomStyle(html) {
  const s = String(html);
  if (!s.includes(CLASSROOM_MARKER)) return s;
  const out = s.replace(STYLE_BLOCK, '');
  const at = out.indexOf(CLASSROOM_MARKER);
  if (at < 0) return s;   // only inside the old block: nothing to do
  return out.slice(0, at) + classroomStyle() + out.slice(at + CLASSROOM_MARKER.length).replaceAll(CLASSROOM_MARKER, '');
}

/** The style 2 blocks that shipped before the current one (sha256 of the CSS between the <style> tags, trimmed, CRLF as
 *  LF). A block that is exactly one of these is ours, unchanged, so the current block can take its place: same tokens and
 *  classes, only fixes and additions (docs/decisions.md "Readable buttons and timer dropdowns in every Builder game").
 *  Add the old block's hash here whenever classroom-style.css changes. */
export const OLD_STYLE2_BLOCKS = new Set([
  '9410bb6c7ff832ab42b4abeb281961c944dd50eda61f271ea9f4be2eca0d3084',   // 24 Nov 2026 (#570): pressed toggles lost their text on hover
]);
const ONE_BLOCK = /<style id="oomba-classroom-style">([\s\S]*?)<\/style>/;
/** A game carrying an earlier shipped style 2 block, unchanged -> the same page with the current block; else null (style
 *  1, no block, a block someone changed, or already current). Used where a version is played (activity-data.js
 *  playedHtml: the stored version never changes) and where the Builder saves one (tools.js saveVersion). */
export function refreshClassroomStyle(html) {
  const s = String(html || '');
  if (!s.includes('<style id="oomba-classroom-style">')) return null;
  const m = ONE_BLOCK.exec(s); if (!m) return null;
  const css = m[1].replace(/\r\n/g, '\n').trim();
  if (!OLD_STYLE2_BLOCKS.has(crypto.createHash('sha256').update(css).digest('hex'))) return null;
  return s.slice(0, m.index) + classroomStyle() + s.slice(m.index + m[0].length);
}

export const TEMPLATES = [
  { key: 'quiz', title: 'Quiz Show', icon: '🦉', cover: 'sunset', category: 'learning', players: 1,
    description: 'Ten quick multiple-choice questions with a timer bar, streak bonuses and a cheering owl.' },
  { key: 'runner', title: 'Endless Runner', icon: '🏃', cover: 'forest', category: 'arcade', players: 1,
    description: 'Jump over bumps, grab coins and race to the rainbow flag as the speed ramps up.' },
  { key: 'catch', title: 'Catch the Falling Things', icon: '🧺', cover: 'candy', category: 'arcade', players: 1,
    description: 'Slide the basket to catch yummy fruit, dodge the stinky stuff and build big combos.' },
  { key: 'memory', title: 'Memory Match', icon: '🃏', cover: 'ocean', category: 'puzzle', players: 1,
    description: 'Flip cards to find the emoji pairs across three levels, beat the clock and earn stars.' },
  { key: 'word', title: 'Word Builder', icon: '🔤', cover: 'mint', category: 'words', players: 1,
    description: 'An early-reader word game: fill the missing letter, then unscramble words with picture hints.' },
  { key: 'duel', title: 'Two-Player Duel', icon: '⚡', cover: 'lava', category: 'silly', players: 2,
    description: 'Two players, one screen: wait for the green light and tap first to grab the snack. Best of five.' },
  { key: 'board', title: 'Race Board Game', icon: '🎲', cover: 'gold', category: 'board', players: 2,
    description: 'Roll the die and race along a winding path with rocket boosts and slides. Play a friend or the bot.' },
  // 3D: uses the self-hosted Three.js (see server/services/vendor.js); the platform checks the device can run it.
  { key: 'island', title: 'Star Island', icon: '🏝️', cover: 'ocean', category: 'adventure', players: 1, threeD: true,
    description: 'A 3D island to explore: run, jump up floating rocks and find every shiny star before time runs out.' },
  // The Builder's own 3D starter (no Oomba Kit): a renderer, a walking player, a follow camera, controls and screens, with
  // an EXAMPLE world the Builder replaces with the world the builder asked for. Not a "Start from" card (builderOnly).
  { key: 'world3d', title: 'My 3D World', icon: '🌍', cover: 'ocean', category: 'adventure', players: 1, threeD: true, builderOnly: true,
    description: 'A 3D world of your own to explore.' },
  // The Builder's Kit 2 starter (no Oomba Kit): a 3D game in one of the ready-made worlds with an animated hero, on
  // Oomba3D (docs/kit2-api.md). loadTemplate('oomba3d', { world, hero }) fills in the world, its newest shipped version,
  // its starter layout and the hero (../kit2.js). The /build page offers one card per world (builderOnly: not in the
  // classic "Start from" row).
  { key: 'oomba3d', title: 'My 3D World', icon: '🏰', cover: 'ocean', category: 'adventure', players: 1, threeD: true, builderOnly: true, kit2: true,
    description: 'A ready-made 3D world with a hero who runs, jumps, collects and answers.' },
  // The classroom starters (catalog.js CLASSROOM_TEMPLATE_KEYS): plain HTML for the classroom board (big type, keyboard
  // and clicker keys) and phones, not on the Oomba Kit. The Builder starts from them for the "For your class" types of
  // /build/new (builder/plan.js). builderOnly: not in the classic "Start from" row. Nothing in them stores or sends a
  // student's answer, and none of them uses names (teams and numbers only).
  { key: 'quiet', title: 'Quiet Stars', icon: '🌙', cover: 'night', category: 'learning', players: 1, builderOnly: true, classroom: true,
    description: 'A classroom noise meter: the night sky fills with stars while the room is quiet. Works as a calm timer without a microphone.' },
  { key: 'categories', title: 'Category Board', icon: '🗂️', cover: 'mint', category: 'learning', players: 2, builderOnly: true, classroom: true,
    description: 'Teams take turns to pick a category and points, then answer the question on the board.' },
  { key: 'survey', title: 'Class Survey', icon: '📊', cover: 'sunset', category: 'learning', players: 1, builderOnly: true, classroom: true,
    description: 'Fixed-choice questions: count hands or pass the device. Only counts, only on this device.' },
  { key: 'bingo', title: 'Class Bingo', icon: '🔢', cover: 'gold', category: 'learning', players: 1, builderOnly: true, classroom: true,
    description: 'The board calls math facts or words, and everyone marks their own card.' },
  { key: 'flashcards', title: 'Flashcards', icon: '🃏', cover: 'ocean', category: 'learning', players: 1, builderOnly: true, classroom: true,
    description: 'One big card at a time: flip it, then sort it into Got it or Again.' },
  { key: 'exitticket', title: 'Exit Ticket', icon: '🎟️', cover: 'forest', category: 'learning', players: 1, builderOnly: true, classroom: true,
    description: 'A short fixed-choice check at the end of a lesson.' },
  { key: 'spinner', title: 'Team Spinner', icon: '🎡', cover: 'candy', category: 'learning', players: 2, builderOnly: true, classroom: true,
    description: 'Spin the wheel to pick a team, a number or a topic. Never names.' },
  { key: 'scoreboard', title: 'Team Scoreboard', icon: '🏆', cover: 'lava', category: 'learning', players: 2, builderOnly: true, classroom: true,
    description: 'Big team scores for the board, with number keys, Undo and Reset.' },
  // The plain classroom quiz, memory and word games (docs/decisions.md "Classroom focus: the Builder without the kit"):
  // the classroom formats of the kit's quiz, memory and word templates, which stay for arcade builds and old games.
  { key: 'classquiz', title: 'Class Quiz', icon: '❓', cover: 'mint', category: 'learning', players: 1, builderOnly: true, classroom: true,
    description: 'Multiple-choice questions, one at a time, with an optional timer, a score and a review of every answer.' },
  { key: 'classmemory', title: 'Memory Match', icon: '🃏', cover: 'ocean', category: 'learning', players: 1, builderOnly: true, classroom: true,
    description: 'Flip two cards to find the pairs: a term and its meaning, or a picture and its word.' },
  { key: 'classword', title: 'Word Lab', icon: '🔤', cover: 'gold', category: 'words', players: 1, builderOnly: true, classroom: true,
    description: 'Practice a word list three ways: unscramble it, fill the gap in a sentence, or spell it from a clue.' },
  // The classroom activity starter (catalog.js CANVAS_TEMPLATE_KEYS): an Oomba Canvas activity (docs/canvas-api.md), not on
  // the Oomba Kit. The activity is data in its oc-activity block; the kit draws it and owns the maths. builderOnly.
  { key: 'canvas', title: 'Classroom activity', icon: '🧮', cover: 'mint', category: 'learning', players: 1, builderOnly: true, canvas: true,
    description: 'A hands-on canvas: students drag, build and check, one step at a time, with hints.' },
];

const cache = new Map();

/** Returns the template's HTML. Throws on an unknown key. opts: { world, hero, title } for oomba3d; { world, hero } for a
 *  2D template that takes the 2D art (runner, catch): a 2D world and a hero or animal (../art2d.js). */
export function loadTemplate(key, opts = {}) {
  if (!TEMPLATES.some(t => t.key === key)) throw new Error(`Unknown template: ${key}`);
  if (key === 'oomba3d') { const h = kit2Starter(opts || {}); if (!h) throw new Error(`Unknown world: ${opts && opts.world}`); return h; }
  if (!cache.has(key)) cache.set(key, withKitTags(fs.readFileSync(path.join(DIR, `${key}.html`), 'utf8')));
  // A 2D world or a sprite hero (opts.world, opts.hero): the 2D art tags go in at <!--ART2D--> and the two CONFIG lines
  // are filled in (../art2d.js). With neither, the marker goes and the game is the template as it always was.
  return art2dConfig(cache.get(key), opts || {});
}
/** The template source with the pinned tags in place of <!--KIT-->, <!--PACK:name--> and <!--CANVAS--> (Oomba Canvas), and
 *  the classroom starters' shared look in place of <!--CLASSROOM_STYLE-->. */
export const withKitTags = src => String(src).replace('<!--CLASSROOM_STYLE-->', () => classroomStyle()).replace('<!--CANVAS-->', () => canvasTag()).replace('<!--KIT-->', () => kitTag()).replace(/<!--PACK:([a-z0-9-]+)-->/g, (m, n) => kitPackTag(n));
export { art2dTags };
