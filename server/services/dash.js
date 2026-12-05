// Classroom dashboards, stage 1 (docs/decisions.md "Classroom dashboards, stage 1"). A teacher's screen per class (the
// projector) and a student's screen per class, built from widgets on a 12-column grid, plus what the teacher sends to
// every student screen (pushes, the "From your teacher" tray, Eyes up) and the class's approved links.
//
// - The widget registry (WIDGETS) is the one list of widget types: id, group, who may add it (teacher, student or both),
//   default and smallest size, and the settings schema. Names and labels are i18n keys (dash.w.<id>.*); the browser's
//   renderers live in public/js/dash-widgets.js, keyed by the same id. A later stage adds a type here and a renderer
//   there; everything else (library, grid, settings form, saving, validation) already works from the schema.
// - Every layout the browser sends is rebuilt here from the schema (cleanWidgets): unknown types, settings and ids are
//   dropped, sizes clamped, text clipped. Nothing a browser sends is stored as it came.
// - Teacher text (agenda, objective) reaches students only through pinned widgets. A student's own widgets and settings
//   are stored for that student alone: never shown to another student, never sent anywhere else.
// - No AI anywhere in this module: background pictures pass the profile photo's file checks (photos.cleanJpeg: JPEG
//   only, size limits, metadata removed) and nothing else, and only the owner and the class's teachers can fetch them.
// - Pushes are kept per class per school day; the tray shows today's until the teacher ends one or the day ends.
import fs from 'node:fs';
import * as blob from './blobstore.js';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { now, uid, audit, q, tx } from '../db.js';
import { sql } from '../db/dialect.js';
import * as S from './schools.js';
import * as TF from './textfilter.js';
import * as games from './games.js';
import * as L from './lessons.js';
import { cleanJpeg, PhotoError } from './photos.js';
import { liveOn, openForClass } from './classlive-sessions.js';
import { isOfficial } from './classlive-access.js';
import { TOOL_IDS, TOOL_MODES, MODE_HOME, cleanToolState, moveToolState } from './dash-tools.js';
import { cleanVideo } from './dash-media.js';
import { cleanFeedRef, feedDay, forgetFeedsOf } from './dash-calendar.js';
// "Build it" (docs/decisions.md "Classroom dashboards: Build it"): the browser's own pure module, so a student's check is
// worked out here exactly as on their screen.
import * as B from '../../public/js/dash-build.js';
import { lookup } from '../i18n/index.js';
import * as GC from './gclassroom.js';
import { fits, MAX_DASH_VERSION } from './qr.js';
import { gameHidden } from './game-focus.js';

// ---------------------------------------------------------------- the widget registry
/** Library groups, in order. Groups without a widget yet (stage 2 and later) are not shown. */
export const GROUPS = ['join', 'time', 'class', 'show', 'teach', 'words', 'tools', 'check', 'oomba'];
/**
 * Widget types. who: 'teacher' | 'student' | 'both' (who may add it to their own screen; a teacher can pin any of
 * theirs to student screens unless pin is false). pinDef: pinned when added. size/min: [columns, rows]. words: other
 * strings its renderer shows (dash.w.<id>.<word>).
 * settings: [{ key, type, def, ... }]: 'text'|'textarea' (max), 'select' (options), 'bool', 'number' (min, max),
 * 'zone' (a time zone or ''), 'periods' (the day's schedule), 'place' (a geocoded place, weather), 'target' (what a QR
 * code opens), 'tiles' (Oomba games and lessons), 'date' (YYYY-MM-DD), 'hhmm', 'marks' (calendar days with a label),
 * 'scores' (hidden: changed by the widget itself), 'tool' (stage 3: a teaching tool's state, hidden,
 * rebuilt by services/dash-tools.js) and 'pic' (stage 3: one of the teacher's own pictures for this class). Every type is
 * rebuilt on the server (cleanSettings). send: the teacher can send it to students, each of whom gets their own copy.
 * 'events': countdowns, each a label, a day and an optional time (cleanEvents).
 * 'choice' (one of choices, set by a custom editor, no labels of its own). editor: the settings panel's own editor for a
 * field (public/js/dash.js EDITORS), else the type's.
 */
/** The words each teaching tool shows (dash.w.<id>.<word>); the words they share are dash.tools.<word> (TOOL_COMMON). */
const TOOL_WORDS = {
  fractions: ['bar', 'circle', 'same', 'hide', 'add', 'remove', 'parts', 'more', 'fewer', 'shadedOf', 'sameText', 'tooSmall', 'samePrompt', 'which', 'order'],
  numline: ['from', 'to', 'steps', 'mode', 'whole', 'fraction', 'decimal', 'point', 'jump', 'clear', 'cursor', 'placed', 'removed', 'jumpFrom', 'jumped', 'hint', 'range'],
  coord: ['slope', 'start', 'quads', 'four', 'one', 'size', 'line', 'table', 'plot', 'plotted', 'unplotted', 'clear', 'rise', 'run', 'hint', 'noLine'],
  graph: ['kind', 'bar', 'line', 'picture', 'dot', 'title', 'data', 'label', 'value', 'addRow', 'removeRow', 'fromCheck', 'noChecks', 'counts', 'per', 'key', 'icon', 'empty'],
  base10: ['hundreds', 'tens', 'ones', 'add', 'take', 'tradeUp', 'tradeDown', 'tradeUpT', 'tradeDownH', 'traded', 'hint', 'drop', 'clear'],
  placeval: ['discs', 'decimals', 'times10', 'div10', 'more', 'less', 'expanded', 'clear', 'thousands', 'hundreds', 'tens', 'ones', 'tenths', 'hundredths', 'thousandths'],
  tenframe: ['frames', 'red', 'yellow', 'take', 'clear', 'fill', 'bond', 'cell', 'empty', 'counts', 'flip', 'makeTen'],
  hundreds: ['start', 'skip', 'skipBy', 'hide', 'none', 'shaded', 'all', 'clear', 'shadedN', 'hidden', 'noSkip'],
  area: ['rows', 'cols', 'array', 'area', 'splitRows', 'splitCols', 'place', 'noSplit', 'hint'],
  times: ['size', 'fact', 'row', 'col', 'squares', 'turn', 'hide', 'pick', 'squaresAre', 'clear'],
  tclock: ['digital', 'h24', 'elapsed', 'start', 'endTime', 'elapsedIs', 'onlyH', 'onlyM', 'hint', 'minutes', 'hours', 'time'],
  fdp: ['fraction', 'decimal', 'percent', 'grid', 'hint', 'top', 'bottom', 'outOf'],
  // stage 4
  // the shape board (docs/decisions.md "Shape board")
  geoboard: ['area', 'perimeter', 'length', 'pickIs', 'pickTri', 'areaSq', 'areaTri', 'areaCircle', 'radiusOne', 'open', 'crosses', 'peg', 'added', 'closed',
    'hint', 'cursor', 'show', 'band', 'bands', 'bandOf', 'newBand', 'del', 'deleted', 'selected', 'moved', 'corner', 'cornerMoved', 'sayBand', 'empty',
    'pickOne', 'noRoom', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'shapes', 'shapeAdded', 'tri', 'right', 'sq', 'rect', 'para', 'trap', 'pent', 'hex',
    'oct', 'tools', 'select', 'ruler', 'rulerIs', 'annotate', 'text', 'pen', 'eraser', 'ink', 'pen0', 'pen1', 'pen2', 'pen3', 'pen4', 'clearNotes',
    'labelText', 'labelIs', 'labelDel', 'done', 'modePen', 'modeText', 'modeErase', 'inkFull', 'local', 'reset', 'resetDone', 'settings', 'full',
    'fullExit', 'zoomIn', 'zoomOut', 'zoomFit', 'undo', 'redo', 'grid', 'board', 'square', 'iso', 'circle', 'ringPegs', 'fills', 'lines', 'angles',
    'labels', 'view', 'more', 'title', 'titlePh', 'ideas', 'idea1', 'idea2', 'idea3', 'idea4', 'idea5'],
  pattern: ['hex', 'trap', 'rhom', 'tri', 'sq', 'thin', 'turn', 'remove', 'clear', 'of', 'notHex', 'board', 'block', 'moved', 'hint', 'empty'],
  angle: ['acute', 'right', 'obtuse', 'straight', 'reflex', 'zero', 'full', 'proto', 'arc', 'step', 'ray', 'hint'],
  solids: ['cube', 'cuboid', 'triprism', 'hexprism', 'sqpyramid', 'tripyramid', 'cylinder', 'cone', 'fold', 'unfold', 'faces', 'edges', 'vertices', 'flatCurved', 'euler', 'turn', 'mark', 'none', 'folded', 'shape', 'view'],
  transform: ['shape', 'tri', 'flag', 'ell', 'arrow', 'translate', 'reflect', 'rotate', 'axis', 'axisX', 'axisY', 'axisYX', 'axisYNX', 'turn', 'deg', 'ghost', 'table', 'original', 'image', 'offGrid', 'hint', 'moved', 'rule', 'move'],
  balance: ['both', 'left', 'right', 'addx', 'subx', 'add1', 'sub1', 'div', 'new', 'undo', 'show', 'solved', 'tipsL', 'tipsR', 'level', 'cant', 'steps', 'where', 'secret', 'scale', 'start',
    // the balance scale by drag and drop (docs/decisions.md)
    'tray', 'sign', 'pos', 'neg', 'tileOf', 'putOn', 'takeAway', 'bothHint', 'bothPut', 'bothOff', 'addedTo', 'takenFrom', 'movedTo', 'bothAdd', 'bothTake',
    'zero', 'zeroed', 'tryX', 'check', 'ckYes', 'ckNo', 'pickFirst', 'picked', 'full'],
  algebra: ['x2', 'x', 'one', 'pos', 'neg', 'flip', 'zero', 'clear', 'raw', 'simple', 'pairs', 'mat', 'tile', 'added', 'removed', 'hint', 'empty', 'full',
    'tray', 'sign', 'tileOf', 'cancel', 'notPair', 'inPair', 'legend', 'picked', 'selHint', 'pickTile', 'goal', 'challenge', 'newGoal', 'free', 'check', 'yes', 'notYet', 'diff'],
  coins: ['count', 'change', 'total', 'cost', 'paid', 'changeIs', 'countUp', 'fewest', 'clear', 'cur', 'auto', 'usd', 'eur', 'gbp', 'gen', 'notEnough', 'tray', 'mat', 'added', 'removed', 'empty', 'mode', 'units'],
  chance: ['coin', 'dice', 'spinner', 'one', 'two', 'parts', 'run', 'trials', 'reset', 'heads', 'tails', 'got', 'expected', 'chart', 'hint', 'sum', 'part', 'runs', 'kind', 'none'],
  letters: ['bank', 'word', 'fam', 'none', 'caps', 'clear', 'back', 'vowel', 'consonant', 'real', 'made', 'counts', 'tile', 'added', 'removed', 'moved', 'hint', 'onset', 'full', 'instr'],
  organizer: ['kind', 'venn', 'tchart', 'kwl', 'story', 'main', 'seq', 'title', 'edit', 'heading', 'text', 'boxes', 'empty', 'a', 'b', 'both', 'left', 'right', 'know', 'want', 'learned',
    'characters', 'setting', 'problem', 'events', 'solution', 'idea', 'detail', 'step', 'editHint', 'note', 'save', 'addStep', 'addDetail', 'remove', 'added', 'removed'],
  // bar models and number rods (docs/decisions.md "Bar models and number rods")
  bars: ['kind', 'mul', 'part', 'cmp', 'groups', 'each', 'parts', 'partN', 'first', 'second', 'total', 'whole', 'diff', 'newProblem', 'unknown', 'unknownIs',
    'braceWhole', 'braceOne', 'braceDiff', 'oneGroup', 'nGroups', 'qGroups', 'hide', 'show', 'answerIs', 'sentences', 'box', 'right', 'wrong', 'story', 'storyBtn', 'storyLocal',
    'model', 'max', 'sayMul', 'sayPart', 'sayCmp', 'find'],
  rods: ['palette', 'addRod', 'rodN', 'longer', 'longRod', 'board', 'boardKeys', 'lying', 'standing', 'added', 'copied', 'deleted', 'moved', 'full', 'noRoom', 'tooLong',
    'dirH', 'dirV', 'grid', 'units', 'zoomIn', 'zoomOut', 'undo', 'redo', 'turn', 'copy', 'del', 'reset', 'resetDone', 'chosen', 'eq', 'eqOff', 'box', 'blank',
    'right', 'wrong', 'newEq', 'typeEq', 'typeLabel', 'typeHint', 'typeBad', 'model', 'modelled', 'trainIs', 'same', 'notSame', 'empty', 'count', 'find'],
  map: ['world', 'grid', 'names', 'pin', 'label', 'clear', 'remove', 'cursor', 'placed', 'removed', 'hint', 'compass', 'n', 'e', 's', 'w', 'square', 'sea', 'pins', 'none',
    'northAmerica', 'southAmerica', 'europe', 'asia', 'africa', 'australia', 'antarctica', 'pacific', 'atlantic', 'indian', 'arctic', 'southern'],
};
/** Help on the maths tools (docs/decisions.md "Classroom dashboards: help on the maths tools"): each maths tool's one-line
 *  instruction (howto) and its short ⓘ panel (helpUse: at most three points, one a line; helpIdeas: one idea for class).
 *  Since "maths tools combined" these are the maths tools' modes (a retired tool's id is now a mode of another tool, its
 *  help and words still dash.w.<old id>.*): every mode has its own instruction and ⓘ panel. */
export const MATH_TOOLS = ['fractions', 'numline', 'coord', 'graph', 'base10', 'placeval', 'tenframe', 'hundreds', 'area', 'times', 'tclock', 'fdp',
  'geoboard', 'pattern', 'angle', 'solids', 'transform', 'balance', 'algebra', 'coins', 'chance', 'bars', 'rods'];
for (const id of MATH_TOOLS) TOOL_WORDS[id].push('howto', 'helpUse', 'helpIdeas');
// The fraction tool's Add, Subtract, Multiply and Divide.
TOOL_WORDS.fractions.push('mode', 'modeCompare', 'modeAdd', 'modeSub', 'modeMul', 'modeDiv', 'howtoOp', 'howtoMul', 'howtoDiv', 'first', 'second', 'num', 'den',
  'simplest', 'mixed', 'already', 'below', 'swap', 'overlap', 'fits', 'noZero', 'think');
// Type the number between − and +: the name of a fraction's "parts" field.
TOOL_WORDS.fractions.push('partsOf');
// Fractions, dividing as measuring: Show the answer, typing an answer to check, Fit one more and the working's steps.
TOOL_WORDS.fractions.push('show', 'yourAnswer', 'check', 'checkRight', 'checkSimplify', 'checkNo', 'checkUnread', 'fitOne', 'again',
  'fitSoFar', 'fitPart', 'fitAll', 'stepNext', 'stepBack', 'stepClear', 'stepCleared', 'stepHide', 'stepCommon', 'stepRename', 'stepAddTops', 'stepSubTops', 'stepGrid',
  'stepShade', 'stepOverlap', 'stepKeep', 'stepChange', 'stepFlip', 'stepTimes');
// Fractions, equations (docs/decisions.md "Classroom dashboards: fractions, equations"): a student's Build it equation
// (the answer bar, its parts and wholes) and the note when + goes past a fraction's limit.
TOOL_WORDS.fractions.push('howtoEq', 'eqHint', 'eqParts', 'eqWholes', 'eqShaded', 'eqWholesNow', 'eqLessWhole', 'eqMoreWhole',
  'limitWholes', 'limitTop', 'limitBottom');
/** Words every teaching tool shares (dash.tools.<word>). */
export const TOOL_COMMON = ['send', 'options', 'optionsFor', 'pin', 'pinned', 'copyNote', 'yourCopy', 'done',
  // maths tools combined: the mode switch ("Choose what Place value shows")
  'modeFor',
  // one calm row of buttons: Share ▾, ⋯ (more of the tool's actions), Number rods' View, the Steps panel, Jump to…
  'share', 'moreActs', 'view', 'steps', 'stepsOf', 'jumpTo',
  // stage 4: "Make a question from it" and "Practice it"
  'ask', 'askTitle', 'askNote', 'askRight', 'askSend', 'askQ', 'askOpt', 'practice', 'practiceName',
  // "Build it" (docs/decisions.md "Classroom dashboards: Build it"): Show/Hide the answer, the Build it button, and the
  // big number typed straight into (place value, base-ten blocks)
  'showAns', 'hideAns', 'ansHidden', 'ansShown', 'build', 'editFor', 'editHint', 'editBad', 'editRange', 'editPlaces', 'editWhole',
  // help on the maths tools: the ⓘ panel
  'helpFor', 'helpClose', 'helpTry'];
/** Stage 4: the question each tool can make from what it shows (dash.ask.<key>; public/js/dash-ask.js). */
export const ASK_KEYS = ['fractions', 'fractionsAdd', 'fractionsSub', 'fractionsMul', 'fractionsDiv', 'numline', 'numlinePt', 'coord', 'graph', 'base10', 'placeval', 'tenframe', 'hundreds', 'hundredsShade', 'times', 'tclock', 'fdp',
  'geoboard', 'geoboardTri', 'pattern', 'angle', 'solidsF', 'solidsE', 'transform', 'balance', 'algebra', 'coins', 'coinsChange', 'chance', 'letters', 'map', 'mapGrid', 'bars', 'rods'];
/** Stage 4, "Practice it": a teaching tool (since "maths tools combined": a tool's mode, keyed by the mode's id, which is
 *  the old tool's id; the page sends every key and each mode looks up its own) and the official Oomba games that practise the same thing (picked by hand
 *  from the games' own topics, seed-games/<slug>.json). A game is offered only while it is the official game and every
 *  student of the class can open it; a tool without a clean match offers nothing. */
export const PRACTICE = {
  fractions: ['fraction-factory'], numline: ['lily-hop', 'sub-zero'], coord: ['sky-lines'], graph: ['data-detective'], base10: ['rocket-supply'],
  placeval: ['rocket-supply', 'crate-stacker'], tenframe: ['garden-count'], hundreds: ['crate-stacker'], times: ['sum-racer'], tclock: ['kitchen-rush'],
  geoboard: ['keep-builder'], pattern: ['shape-hunt'], angle: ['keep-builder'], solids: ['shape-hunt', 'keep-builder'], transform: ['keep-builder'],
  balance: ['balance-bridge', 'machine-line'], algebra: ['machine-line'], coins: ['kitchen-rush'], chance: ['launch-lab'], bars: ['sum-racer'], rods: ['lily-hop'], letters: ['word-trail', 'word-hunt'], map: ['atlas-quest'],
};
// ---- stage 5 (docs/decisions.md "Classroom dashboards, stage 5")
/** Hall pass places a teacher may offer (fixed: students never type where they are going). */
export const PASS_PLACES = ['bathroom', 'water', 'nurse', 'office', 'library'];
/** Reasons for a point: positive behaviours only, a fixed list (nobody types one), in the order the picker shows them:
 *  the owner's examples first (docs/decisions.md "Dashboard points: reasons, whole-class points, the student's view and
 *  Google Classroom"). The first list's keys (kind, helpful, teamwork, effort, listening, responsible, brave, creative)
 *  are kept as they were, so points stored before read the same. There is no reason to take a point away. */
export const POINT_REASONS = ['leadership', 'teamwork', 'focus', 'kind', 'example', 'effort', 'participation', 'helpful', 'listening', 'responsible', 'brave', 'creative'];
/** Other names a request may use for a reason -> its stored key. */
export const POINT_ALIASES = { kindness: 'kind', helping: 'helpful', hardwork: 'effort', 'hard-work': 'effort', focused: 'focus', goodexample: 'example', 'good-example': 'example', ideas: 'creative', participating: 'participation', leader: 'leadership' };
/** A reason as stored ('' when it is not one of the list). */
export const pointReason = r => { const k = String(r || '').trim().toLowerCase(); const v = Object.hasOwn(POINT_ALIASES, k) ? POINT_ALIASES[k] : k; return POINT_REASONS.includes(v) ? v : ''; };
/** The mood check-in's faces, in order (an index is stored, never text). */
export const MOODS = ['great', 'good', 'okay', 'meh', 'sad'];
/** Widgets that show something from outside Oomba (or the camera): the teacher's screen and projector only. Never
 *  pinned, never pushed, never on a student's screen. */
export const TEACHER_ONLY = ['video', 'site', 'camera', 'pdf', 'link', 'stickers'];
// ---- stickers (docs/decisions.md "Class Board: PDF, link tile and stickers")
/** The sticker panel's and a placed sticker's words (dash.w.stickers.<word>): th_<sheet> each theme, lang_<code> each
 *  language, shape_<shape> each greeting shape. */
export const STICKER_SHEETS = ['oomba', 'praise', 'classroom', 'animals-nature', 'maths-stem', 'seasons-holidays', 'food', 'sports-play', 'space-weather',
  'music-arts', 'transport', 'emotions', 'letters-numbers', 'good-morning', 'praise-words', 'hello-welcome', 'goodbye', 'greetings'];
export const STICKER_LANGS = ['English', 'Italian', 'Spanish', 'French', 'German', 'Dutch', 'Portuguese', 'Swedish', 'Turkish'];
export const STICKER_SHAPES = ['rect', 'circle', 'bubble'];
const STICKER_WORDS = ['open', 'heading', 'search', 'theme', 'allThemes', 'language', 'allLanguages', 'shape', 'allShapes', 'count', 'none', 'noneFilters', 'clear',
  'recent', 'favorites', 'all', 'more', 'star', 'unstar', 'add', 'placed', 'hint', 'close', 'loading', 'failed', 'full',
  'duplicate', 'remove', 'removed', 'resize', 'rotate', 'role', 'toolsFor', 'moved', 'sized', 'turned',
  ...STICKER_SHEETS.map(s => `th_${s}`), ...STICKER_LANGS.map(l => `lang_${l}`), ...STICKER_SHAPES.map(s => `shape_${s}`)];
/** At most this many stickers on one layout (they are not counted in MAX_WIDGETS: a board decorated with stickers keeps
 *  its 24 widgets). */
export const MAX_STICKERS = 60;
export const STICKER_INDEX = () => fileURLToPath(new URL('../../public/img/stickers/index.json', import.meta.url));
let stickerIds = null;
/** The ids of the served sticker library (read once). */
export function stickerSet() {
  if (stickerIds) return stickerIds;
  try { stickerIds = new Set(JSON.parse(fs.readFileSync(STICKER_INDEX(), 'utf8')).entries.map(e => String(e.id))); }
  catch { stickerIds = new Set(); }
  return stickerIds;
}
/** A sticker id from the library, or ''. */
export const stickerKey = v => { const s = String(v ?? ''); return /^[A-Za-z0-9_-]{1,60}$/.test(s) && stickerSet().has(s) ? s : ''; };
/** Each maths tool mode's icon (a tool's own mode has the tool's icon). */
export const MODE_ICONS = { fractions: '🍕', fdp: '➗', placeval: '🔟', base10: '🧱', area: '🔲', times: '✖️', geoboard: '📌', angle: '📐',
  pattern: '🔷', solids: '🧊', transform: '🔄', algebra: '🟪', balance: '⚖️', chance: '🎯', graph: '📊', bars: '🍫' };
/** A teaching tool's registry entry (stages 3 and 4); modes: its modes, when it has more than one (TOOL_MODES). */
const toolType = (id, icon, size, min, group) => ({ id, icon, group, who: 'both', pin: false, send: true, size, min, words: TOOL_WORDS[id],
  ...(TOOL_MODES[id] ? { modes: TOOL_MODES[id] } : {}), settings: [{ key: 'state', type: 'tool', hidden: true, def: cleanToolState(id, {}) }] });
export const WIDGETS = [
  { id: 'clock', icon: '🕒', group: 'time', who: 'both', size: [3, 2], min: [3, 2], words: [], settings: [
    { key: 'face', type: 'select', options: ['digital', 'analog'], def: 'digital' },
    { key: 'hour12', type: 'bool', def: true },
    { key: 'seconds', type: 'bool', def: false },
    { key: 'date', type: 'bool', def: true },
    { key: 'zone2', type: 'zone', def: '' }] },
  { id: 'text', icon: '📝', group: 'show', who: 'teacher', size: [4, 3], min: [3, 2], words: ['empty'], settings: [
    { key: 'title', type: 'text', max: 40, def: '' },
    { key: 'body', type: 'textarea', max: 800, def: '' },
    { key: 'style', type: 'select', options: ['list', 'text'], def: 'list' }] },
  { id: 'ican', icon: '🎯', group: 'show', who: 'both', size: [4, 2], min: [3, 2], words: ['lead', 'empty'], settings: [
    { key: 'goal', type: 'textarea', max: 200, def: '' }] },
  // ---- stage 2: everyday widgets
  // The timer and the stopwatch are one widget (docs/decisions.md "Timer and stopwatch combined"): mode picks a
  // countdown or counting up. Old 'stopwatch' widgets are read as a timer in stopwatch mode (migrateWidgets). A row
  // taller than before (default 4 x 4, smallest 3 x 4): the mode switch sits above the digits and the controls.
  { id: 'timer', icon: '⏳', group: 'time', who: 'both', size: [4, 4], min: [3, 4], words: ['start', 'pause', 'resume', 'reset', 'custom', 'min', 'sec', 'set', 'done', 'left', 'presets', 'mins', 'mode', 'toTimer', 'toStopwatch', 'editHint', 'editLabel', 'editBad', 'editSet'], settings: [
    { key: 'mode', type: 'select', options: ['timer', 'stopwatch'], def: 'timer' },
    { key: 'minutes', type: 'number', min: 1, max: 180, def: 5 },
    { key: 'view', type: 'select', options: ['digits', 'ring'], def: 'digits' },
    { key: 'chime', type: 'bool', def: false },
    { key: 'bar', type: 'bool', def: true }] },
  // A standard week, uploaded agendas and a connected calendar (docs/decisions.md "Schedule: a standard week, uploaded
  // agendas, a connected calendar"): 'periods' is every day's list, 'week' a weekday's own list (1 Monday ... 7 Sunday;
  // edited with the periods), 'cal' a calendar connected through services/dash-calendar.js (its id and name only).
  { id: 'schedule', icon: '🗓️', group: 'time', who: 'teacher', size: [4, 4], min: [3, 2], words: ['empty', 'now', 'next', 'left', 'after', 'before', 'addPeriod', 'period', 'from', 'to', 'remove', 'nothingNext', 'starts',
    'everyDay', 'sameAsEvery', 'ownDay', 'backToEvery', 'upload', 'uploadHint', 'paste', 'pasteHint', 'pasteGo', 'imported', 'importedWeek', 'importNone',
    'calLabel', 'calHint', 'calConnect', 'calNote', 'calRemove', 'calOn', 'calToday', 'instructions', 'agendaLabel'], settings: [
    // The connected calendar first, then the periods (whose editor opens with the agenda import): the two ways to bring a
    // schedule in sit at the top of the settings, each a card with its instructions folded away.
    { key: 'cal', type: 'feed', def: null },
    { key: 'periods', type: 'periods', def: [] },
    { key: 'week', type: 'week', hidden: true, def: {} },
    { key: 'view', type: 'select', options: ['list', 'nownext'], def: 'list' }] },
  { id: 'weather', icon: '⛅', group: 'show', who: 'teacher', size: [4, 3], min: [3, 2], words: ['empty', 'resting', 'loading', 'hiLo', 'find', 'search', 'searchHint', 'none', 'place',
    'clear', 'clearNight', 'partly', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'storm'], settings: [
    { key: 'place', type: 'place', def: null },
    { key: 'unit', type: 'select', options: ['auto', 'f', 'c'], def: 'auto' }] },
  { id: 'qr', icon: '🔳', group: 'join', who: 'teacher', pin: false, size: [4, 4], min: [3, 3], words: ['empty', 'gone', 'scan', 'nothing', 'tooLong'], settings: [
    { key: 'target', type: 'target', def: null }] },
  { id: 'picker', icon: '🙋', group: 'class', who: 'teacher', pin: false, size: [6, 5], min: [4, 4], words: ['pick', 'again', 'left', 'away', 'awayTitle', 'awayNote', 'reset', 'none', 'spin', 'noItems'], settings: [
    { key: 'mode', type: 'select', options: ['names', 'wheel'], def: 'names' },
    { key: 'source', type: 'select', options: ['class', 'items'], def: 'class' },
    { key: 'items', type: 'textarea', max: 600, def: '' },
    { key: 'norepeat', type: 'bool', def: true }] },
  { id: 'noise', icon: '🎤', group: 'tools', who: 'teacher', pin: false, size: [4, 3], min: [4, 3], words: ['start', 'stop', 'on', 'off', 'note', 'denied', 'quiet', 'ok', 'loud'], settings: [
    { key: 'zone', type: 'select', options: ['silent', 'whisper', 'talk', 'busy'], def: 'talk' }] },
  { id: 'help', icon: '✋', group: 'class', who: 'teacher', pinDef: true, size: [4, 3], min: [4, 3], words: ['need', 'done', 'cancel', 'place', 'doneMine', 'empty', 'next', 'clear', 'waiting', 'finished', 'remove', 'hidden'], settings: [] },
  { id: 'check', icon: '✅', group: 'check', who: 'teacher', pin: false, size: [5, 4], min: [4, 4], words: ['empty', 'new', 'end', 'ended', 'names', 'save', 'saved', 'savedList', 'answered', 'send', 'kind', 'question', 'questionHint',
    'options', 'option', 'addOption', 'needOptions', 'nobody', 'notYet', 'savedNone', 'thumbs', 'fist', 'choice', 'scale', 'up', 'side', 'down'], settings: [] },
  // ---- stage 2, second part: more everyday widgets
  // Several countdowns in one card (docs/decisions.md "Several countdowns in one card"): a list of events, each a label,
  // a day and an optional time. A card saved with one { label, date, time } is read as a list of one (cleanSettings).
  { id: 'countdown', icon: '⏰', group: 'time', who: 'teacher', size: [4, 3], min: [3, 3], words: ['empty', 'days', 'hours', 'mins', 'today', 'past',
    'label', 'day', 'time', 'addEvent', 'remove', 'event', 'full'], settings: [
    { key: 'events', type: 'events', def: [] }] },
  { id: 'calendar', icon: '📆', group: 'time', who: 'teacher', size: [4, 4], min: [3, 3], words: ['today', 'coming', 'none', 'addMark', 'day', 'label', 'remove'], settings: [
    { key: 'marks', type: 'marks', def: [] }] },
  { id: 'symbols', icon: '🤫', group: 'class', who: 'teacher', size: [3, 3], min: [3, 3], words: ['change'], settings: [
    { key: 'mode', type: 'select', options: ['silent', 'whisper', 'partner', 'together', 'hand'], def: 'whisper' }] },
  { id: 'light', icon: '🚦', group: 'class', who: 'teacher', size: [3, 3], min: [3, 3], words: ['set'], settings: [
    { key: 'color', type: 'select', options: ['red', 'yellow', 'green'], def: 'green' },
    { key: 'red', type: 'text', max: 40, def: '' },
    { key: 'yellow', type: 'text', max: 40, def: '' },
    { key: 'green', type: 'text', max: 40, def: '' }] },
  { id: 'dice', icon: '🎲', group: 'tools', who: 'both', pin: false, size: [3, 3], min: [3, 3], words: ['roll', 'total', 'die'], settings: [
    { key: 'count', type: 'number', min: 1, max: 6, def: 2 }] },
  { id: 'random', icon: '🔢', group: 'tools', who: 'both', pin: false, size: [3, 3], min: [3, 3], words: ['go', 'between'], settings: [
    { key: 'min', type: 'number', min: -9999, max: 9999, def: 1 },
    { key: 'max', type: 'number', min: -9999, max: 9999, def: 100 }] },
  { id: 'groups', icon: '👥', group: 'class', who: 'teacher', pin: false, size: [6, 4], min: [4, 3], words: ['make', 'again', 'group', 'none', 'note'], settings: [
    { key: 'by', type: 'select', options: ['size', 'count'], def: 'size' },
    { key: 'n', type: 'number', min: 2, max: 12, def: 4 }] },
  { id: 'score', icon: '🏆', group: 'class', who: 'teacher', size: [5, 3], min: [4, 3], words: ['team', 'plus', 'minus', 'reset',
    // stage 5: points for each student (positive only), from a fixed list of reasons
    'reason', 'award', 'awardAll', 'everyone', 'undo', 'undone', 'classTotal', 'mine', 'given', 'resetAll', 'resetConfirm', 'hidden', 'nobody', 'loading', 'pick',
    // whole-class points, the Recent list and Google Classroom (docs/decisions.md "Dashboard points: reasons, ...")
    'classPoints', 'classGiven', 'classPick', 'recent', 'recentClass', 'recentNone', 'gcPost', 'gcPostHint', 'gcAllow', 'gcPosted', 'gcPending', 'gcFailed',
    'gcNotOnClassroom', 'gcTooMany', 'gcReconnect', 'gcOff', 'gcOn', 'onlyYou', 'allMineN',
    // the class goal (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)")
    'studentsTotal', 'goalSet', 'goalEdit', 'goalHint', 'goalName', 'goalNameEx', 'goalTarget', 'goalSave', 'goalReached', 'goalClear', 'goalLine', 'goalOf', 'goalDone', 'goalSaved', 'goalCleared',
    ...POINT_REASONS.map(r => `r_${r}`), ...POINT_REASONS.map(r => `f_${r}`)], settings: [
    { key: 'mode', type: 'select', options: ['teams', 'students'], def: 'teams' },
    { key: 'teams', type: 'textarea', max: 240, def: '' },
    { key: 'scores', type: 'scores', hidden: true, def: [] }] },
  { id: 'tiles', icon: '🧩', group: 'oomba', who: 'teacher', size: [6, 3], min: [3, 2], words: ['empty', 'add', 'games', 'lessons', 'remove', 'gone'], settings: [
    { key: 'tiles', type: 'tiles', def: [] }] },
  // ---- stage 3: teaching tools (group teach). Each student gets their own copy when the teacher sends one; never
  // pinned (a pinned copy would follow every move the teacher makes). Students may add them to their own screen.
  // Maths tools combined (docs/decisions.md "Classroom dashboards: maths tools combined"): base-ten blocks, the times table,
  // fraction/decimal/percent, the angle maker, 3D shapes, transformations, the balance and the graph maker are modes of
  // place value, multiply and divide, fractions, the shape board, geometry, algebra and data and chance (TOOL_MODES,
  // RETIRED). A tool with modes is as big as its biggest mode needs, plus the row of its mode switch.
  ...[['fractions', '🍕', [6, 8], [5, 8]], ['numline', '📏', [8, 4], [6, 4]], ['coord', '📈', [6, 6], [5, 6]],
    ['placeval', '🔟', [7, 7], [6, 6]], ['tenframe', '🔴', [5, 5], [4, 6]], ['hundreds', '💯', [5, 7], [4, 7]],
    ['area', '🔲', [7, 8], [6, 8]], ['tclock', '🕰️', [4, 6], [4, 5]]]
    .map(([id, icon, size, min]) => toolType(id, icon, size, min, 'teach')),
  // ---- stage 4: teaching tools part 2 (docs/decisions.md "Classroom dashboards, stage 4"), the same rules. Maths tools in
  // Teach; letter tiles, graphic organizers and maps in a new group, Words and maps.
  ...[['geoboard', '📌', [8, 8], [5, 8], 'teach'], ['pattern', '🔷', [7, 8], [6, 8], 'teach'], ['algebra', '🟪', [7, 7], [6, 7], 'teach'], ['coins', '🪙', [7, 7], [6, 7], 'teach'],
    ['chance', '🎯', [7, 7], [6, 7], 'teach'], ['rods', '🟧', [8, 8], [6, 8], 'teach'], ['letters', '🔤', [7, 6], [6, 6], 'words'], ['organizer', '🗂️', [7, 6], [6, 5], 'words'], ['map', '🗺️', [7, 6], [6, 5], 'words']]
    .map(([id, icon, size, min, group]) => toolType(id, icon, size, min, group)),
  { id: 'board', icon: '🖍️', group: 'teach', who: 'teacher', pin: false, size: [6, 5], min: [4, 4], words: ['pen', 'marker', 'eraser', 'color', 'ink', 'red', 'blue', 'green', 'orange', 'purple', 'undo', 'clear', 'note', 'canvas', 'down', 'up', 'keys', 'cleared'], settings: [
    { key: 'bg', type: 'select', options: ['plain', 'grid', 'lined'], def: 'grid' }] },
  { id: 'picture', icon: '🖼️', group: 'show', who: 'teacher', size: [4, 4], min: [3, 3], words: ['empty', 'needAlt', 'gone', 'upload', 'uploading', 'replace', 'note', 'bad'], settings: [
    { key: 'pic', type: 'pic', def: '' },
    { key: 'alt', type: 'textarea', max: 200, def: '' },
    { key: 'fit', type: 'select', options: ['contain', 'cover'], def: 'contain' }] },
  // ---- stage 5: video, a site window and a document camera (the teacher's screen and projector only); a hall pass, class
  // jobs, a mood check-in (students see only their own); and calm, note and checklist widgets.
  { id: 'video', icon: '🎬', group: 'show', who: 'teacher', pin: false, size: [6, 5], min: [4, 4], words: ['empty', 'paste', 'pasteHint', 'bad', 'ok', 'endNote', 'note', 'secsHint', 'secsBad', 'title', 'openOn'], settings: [
    { key: 'video', type: 'video', def: null },
    { key: 'start', type: 'secs', def: 0 },
    { key: 'end', type: 'secs', def: 0 },
    { key: 'mute', type: 'bool', def: false },
    { key: 'loop', type: 'bool', def: false }] },
  { id: 'site', icon: '🌐', group: 'show', who: 'teacher', pin: false, size: [6, 5], min: [4, 4], words: ['empty', 'checking', 'blocked', 'blockedText', 'open', 'bad', 'note', 'frameTitle'], settings: [
    { key: 'url', type: 'site', def: '' }] },
  { id: 'camera', icon: '📷', group: 'show', who: 'teacher', pin: false, size: [6, 5], min: [4, 4], words: ['start', 'stop', 'which', 'mirror', 'rotate', 'zoomIn', 'zoomOut', 'zoom', 'freeze', 'unfreeze', 'frozen', 'live', 'note',
    'denied', 'deniedText', 'none', 'noneText', 'failed', 'off', 'camera', 'again'], settings: [] },
  { id: 'hallpass', icon: '🚪', group: 'class', who: 'teacher', pinDef: true, size: [5, 5], min: [4, 4], words: ['ask', 'askFor', 'waiting', 'cancel', 'out', 'back', 'declined', 'ok', 'asking', 'outNow', 'nobody', 'approve', 'decline',
    'oneOut', 'over', 'outPublic', 'mine', 'hiddenNames', 'none', 'backSay', 'markBack', ...PASS_PLACES.map(p => `p_${p}`)], settings: [
    { key: 'places', type: 'places', def: PASS_PLACES },
    { key: 'oneOut', type: 'bool', def: true },
    { key: 'mins', type: 'number', min: 1, max: 30, def: 5 }] },
  { id: 'jobs', icon: '🧹', group: 'class', who: 'teacher', size: [5, 5], min: [4, 4], words: ['rotate', 'shuffle', 'rotated', 'shuffled', 'nobody', 'nobodyTyped', 'loading', 'open', 'defaults', 'waiting',
    // The settings sheet: one card per job (docs/decisions.md "Class jobs: one card per job").
    'cardsIntro', 'job', 'jobN', 'student', 'studentFor', 'nobodyYet', 'typeName', 'nameLabel', 'addName', 'addJob', 'newJob', 'removeJob', 'removedJob', 'picked', 'movedUp',
    'fromNames', 'fromClass', 'removeName', 'removedName', 'noNames', 'maxJobs'], settings: [
    // Edited as cards (editor 'jobcards'), saved as before: one job a line (16 at most; empty: the usual ones).
    { key: 'jobs', type: 'textarea', editor: 'jobcards', max: 700, def: '' },
    // Names the teacher types (one a line), used instead of the class's students: a class without student accounts yet,
    // or a teacher who wants first names on the chart (owner, 18 Nov 2026). Edited on the job cards.
    { key: 'names', type: 'textarea', hidden: true, max: 1200, def: '' },
    // Where the people come from: 'names' (typed), 'class' (the roster), or 'auto' (dashboards saved before the cards:
    // the typed names if there are any, else the class).
    { key: 'from', type: 'choice', hidden: true, choices: ['auto', 'names', 'class'], def: 'auto' },
    { key: 'crew', type: 'crew', hidden: true, def: { order: [], shift: 0 } }] },
  { id: 'mood', icon: '😊', group: 'check', who: 'teacher', pinDef: true, size: [4, 4], min: [4, 4], words: ['ask', 'mine', 'counts', 'names', 'nobody', 'notYet', 'saved', 'countsHidden', ...MOODS.map(m => `m_${m}`)], settings: [] },
  { id: 'breathe', icon: '🫧', group: 'tools', who: 'both', size: [3, 4], min: [3, 4], words: ['start', 'pause', 'in', 'hold', 'out', 'ready'], settings: [
    { key: 'pace', type: 'select', options: ['calm', 'box', 'long'], def: 'calm' }] },
  { id: 'note', icon: '🗒️', group: 'show', who: 'teacher', pin: false, size: [3, 3], min: [3, 2], words: ['empty'], settings: [
    { key: 'body', type: 'textarea', max: 300, def: '' },
    { key: 'color', type: 'select', options: ['yellow', 'pink', 'blue', 'green'], def: 'yellow' }] },
  { id: 'checklist', icon: '☑️', group: 'show', who: 'teacher', size: [4, 4], min: [3, 3], words: ['empty', 'done', 'clear', 'ticked', 'unticked'], settings: [
    { key: 'title', type: 'text', max: 40, def: '' },
    { key: 'items', type: 'textarea', max: 600, def: '' },
    { key: 'ticks', type: 'ticks', hidden: true, def: [] }] },
  // ---- Class Board parity, P0 (docs/decisions.md "Class Board: PDF, link tile and stickers"). The teacher's screen and
  // projector only: never pinned, never pushed (TEACHER_ONLY).
  // A PDF the teacher uploads (one of their own files for this class: savePdf), paged through on the board with pdf.js.
  // The page shown is kept in the browser only; nothing but the uploaded file is stored.
  { id: 'pdf', icon: '📄', group: 'show', who: 'teacher', pin: false, size: [6, 6], min: [4, 4], words: ['empty', 'upload', 'uploading', 'replace', 'note', 'prev', 'next', 'page', 'loading', 'bad', 'gone', 'pages', 'tooBig'], settings: [
    { key: 'doc', type: 'pdf', def: '' },
    { key: 'title', type: 'text', max: 60, def: '' }] },
  // A link tile: a title and an http(s) address (cleanLink), opened in a new tab.
  { id: 'link', icon: '🔗', group: 'show', who: 'teacher', pin: false, size: [3, 2], min: [2, 2], words: ['empty', 'opens', 'bad', 'note'], settings: [
    { key: 'title', type: 'text', max: 60, def: '' },
    { key: 'url', type: 'link', def: '' }] },
  // Stickers, back (owner, 21 Nov 2026; the 16 Nov removal reversed). Each placed sticker is its own entry in the layout
  // (free: not on the grid, not counted in MAX_WIDGETS, at most MAX_STICKERS): which sticker (k, an id from the served
  // index, public/img/stickers/index.json), its centre in grid units (x columns, y rows), its size (the longer side, in
  // px on a 1200 px wide board), its turn in degrees and whether it sits behind the widgets. All set on the board itself.
  { id: 'stickers', icon: '🌟', group: 'show', who: 'teacher', pin: false, free: true, size: [1, 1], min: [1, 1], words: STICKER_WORDS, settings: [
    { key: 'k', type: 'sticker', hidden: true, def: '' },
    { key: 'x', type: 'float', hidden: true, min: 0, max: 12, def: 6 },
    { key: 'y', type: 'float', hidden: true, min: 0, max: 24, def: 2 },
    { key: 'size', type: 'number', hidden: true, min: 60, max: 600, def: 200 },
    { key: 'r', type: 'number', hidden: true, min: 0, max: 359, def: 0 },
    { key: 'back', type: 'bool', hidden: true, def: false }] },
];
const BY_ID = new Map(WIDGETS.map(w => [w.id, w]));
export const widgetType = id => BY_ID.get(String(id)) || null;
/** Types that are now a mode of another widget: the old id, the widget it became and the settings it gets there (or a
 *  function of the old settings). A retired maths tool's state goes under its old id in the tool it is a mode of, and
 *  that mode shows (dash-tools.js TOOL_MODES): { type: 'base10', s: { state: S } } -> { type: 'placeval', s: { state:
 *  { tab: 'base10', base10: S } } }. */
export const RETIRED = {
  stopwatch: { type: 'timer', s: { mode: 'stopwatch' } },
  ...Object.fromEntries(Object.entries(MODE_HOME).map(([old, home]) => [old, { type: home, s: o => ({ state: { tab: old, [old]: o.state && typeof o.state === 'object' ? o.state : {} } }) }])),
};
/** One stored or sent widget with a retired type -> the widget it is now (same id, so its running state, pins and
 *  student places still match; its box grows to the new type's smallest size if it must). Anything else is unchanged. */
export function migrateWidget(w) {
  const r = w && typeof w === 'object' && Object.hasOwn(RETIRED, w.type) ? RETIRED[w.type] : null;
  if (!r) {
    // A widget saved smaller than its type's smallest size now (the maths tools grew a row for their instruction line)
    // is read at that size, so nothing is squeezed; migrateWidgets then pushes what it now covers down.
    const t = w && typeof w === 'object' ? widgetType(w.type) : null;
    if (!t || !Number.isFinite(w.w) || !Number.isFinite(w.h) || (w.w >= t.min[0] && w.h >= t.min[1])) return w;
    return { ...w, ...cleanBox(t, w) };
  }
  const type = widgetType(r.type);
  const box = Number.isFinite(w.w) ? cleanBox(type, w) : {};
  const old = w.s && typeof w.s === 'object' ? w.s : {};
  return { ...w, type: type.id, ...box, s: cleanSettings(type, { ...old, ...(typeof r.s === 'function' ? r.s(old) : r.s) }) };
}
export function migrateWidgets(list) {
  if (!Array.isArray(list)) return [];
  const out = list.map(migrateWidget);
  // A widget that grew pushes the ones it now overlaps down (as the browser does when one is moved or resized).
  out.forEach((w, i) => { if (w !== list[i] && (w.w !== list[i].w || w.h !== list[i].h || w.x !== list[i].x)) settleBoxes(out, w); });
  return out;
}
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function settleBoxes(list, moved) {
  const queue = [moved]; let guard = 0;
  while (queue.length && guard++ < 500) {
    const a = queue.shift();
    for (const b of list) if (b !== a && b !== moved && Number.isFinite(b.y) && overlaps(a, b)) { b.y = Math.min(MAX_ROWS - 1, a.y + a.h); queue.push(b); }
  }
}
export const COLS = 12, MAX_ROWS = 24, MAX_H = 8, MAX_WIDGETS = 24, MAX_LAYOUTS = 12;
export const canAdd = (type, role) => !!type && (type.who === 'both' || type.who === role);
/** Whether a teacher may pin this type on student screens (the picker, the noise meter, QR and checks never are). */
export const canPin = type => !!type && type.pin !== false && !TEACHER_ONLY.includes(type.id);

/** A widget's word for the browser. Stage 4: a word that counts ("{n, plural, one {# vowel} other {# vowels}}") goes as
 *  the message itself, for the browser to fill in with public/js/i18n-format.js; every other word as t() gives it. */
const word = (t, key) => { const raw = t.locale ? lookup(t.locale, key) : undefined; return raw && /\{\w+,\s*plural,/.test(raw) ? raw : t(key); };
/** The registry as the browser gets it: labels in the reader's language. role: 'teacher' | 'student'. */
export function registryFor(t, role) {
  const types = WIDGETS.map(w => ({
    id: w.id, icon: w.icon, group: w.group, who: w.who, size: w.size, min: w.min, add: canAdd(w, role), pin: canPin(w), pinDef: !!w.pinDef, send: !!w.send, ...(w.free ? { free: true } : {}),
    name: t(`dash.w.${w.id}.name`), desc: t(`dash.w.${w.id}.desc`),
    words: Object.fromEntries(w.words.map(k => [k, word(t, `dash.w.${w.id}.${k}`)])),
    // A maths tool's modes: each with its name on the switch (dash.w.<tool>.m.<mode>), its icon, and, for a mode that was
    // a tool of its own, that tool's words and starting state (dash.w.<mode>.*). The tool's own mode uses the tool's.
    ...(w.modes ? { modes: w.modes.map(m => ({ id: m, icon: MODE_ICONS[m], name: t(`dash.w.${w.id}.m.${m}`),
      ...(m === w.id ? {} : { words: Object.fromEntries(TOOL_WORDS[m].map(k => [k, word(t, `dash.w.${m}.${k}`)])), def: cleanToolState(m, {}) }) })) } : {}),
    settings: w.settings.map(s => ({ ...s, label: s.type === 'tool' ? '' : t(`dash.w.${w.id}.s.${s.key}`),
      ...(s.options ? { labels: Object.fromEntries(s.options.map(o => [o, t(`dash.w.${w.id}.o.${s.key}.${o}`)])) } : {}) })),
  }));
  // Only the groups this reader can add from: a student's library has no Class, Check or Oomba chip leading nowhere.
  const used = new Set(WIDGETS.filter(w => canAdd(w, role)).map(w => w.group));
  return { types, groups: GROUPS.filter(g => used.has(g)).map(g => ({ id: g, name: t(`dash.groups.${g}`) })), common: Object.fromEntries(TOOL_COMMON.map(k => [k, t(`dash.tools.${k}`)])),
    ask: { q: Object.fromEntries(ASK_KEYS.map(k => [k, t(`dash.ask.${k}`)])) } };
}

// ---------------------------------------------------------------- cleaning what browsers send
const ID = /^[A-Za-z0-9_-]{1,24}$/;
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
/** Text a person typed: no control characters except new lines (textarea), trimmed, at most max characters. */
export const cleanText = (v, max, multi = false) => {
  let s = String(v ?? '').replace(multi ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '').replace(/[‪-‮⁦-⁩]/g, '');
  if (multi) s = s.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n');
  return [...s.trim()].slice(0, max).join('');
};
export const MAX_PERIODS = 16, MAX_TILES = 12, MAX_MARKS = 40, MAX_TEAMS = 8, MAX_SCORE = 9999;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
/** A real calendar day as YYYY-MM-DD, or ''. */
export const cleanDate = v => { const m = YMD.exec(String(v ?? '')); if (!m) return ''; const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && +m[1] >= 2000 && +m[1] <= 2100 ? m[0] : ''; };
/** Teacher-marked calendar days: a day and a short label, one per day, in order. */
export function cleanMarks(v) {
  const out = new Map();
  for (const x of Array.isArray(v) ? v : []) {
    if (out.size >= MAX_MARKS) break;
    const date = cleanDate(x && x.date), label = cleanText(x && x.label, 40);
    if (date && label) out.set(date, { date, label });
  }
  return [...out.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
export const MAX_EVENTS = 8;
/** Countdown events: a label (60 characters), a real day and an optional time (HH:MM, '' for the whole day), at most
 *  MAX_EVENTS, soonest first (a row with a label and no day yet keeps its place at the end; an empty row is dropped).
 *  A countdown saved before it held a list ({ label, date, time }) comes as one event: nothing is lost. */
export function cleanEvents(v, old = {}) {
  const src = Array.isArray(v) ? v : v === undefined && old && typeof old === 'object' && ('date' in old || 'label' in old) ? [old] : [];
  const out = [];
  for (const x of src) {
    if (out.length >= MAX_EVENTS) break;
    if (!x || typeof x !== 'object') continue;
    const label = cleanText(x.label, 60), date = cleanDate(x.date), time = HHMM.test(String(x.time ?? '')) ? String(x.time) : '';
    if (label || date) out.push({ label, date, time });
  }
  const key = e => (e.date ? `${e.date} ${e.time || '00:00'}` : '~');
  return out.map((e, i) => [e, i]).sort(([a, i], [b, j]) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : i - j)).map(([e]) => e);
}
/** Scoreboard points: whole numbers, one per team. */
export const cleanScores = v => (Array.isArray(v) ? v : []).slice(0, MAX_TEAMS).map(n => { const x = Math.round(Number(n)); return Number.isFinite(x) ? Math.max(-MAX_SCORE, Math.min(MAX_SCORE, x)) : 0; });
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const ZONES = new Set(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []);
export const isZone = z => { if (ZONES.has(z)) return true; try { new Intl.DateTimeFormat('en', { timeZone: String(z) }); return /^[A-Za-z_]+\/[A-Za-z_/+-]+$/.test(String(z)); } catch { return false; } };
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
/** The day's periods: a name and a start and end time (HH:MM, end after start), in order, at most MAX_PERIODS. */
export function cleanPeriods(v) {
  const out = [];
  for (const p of Array.isArray(v) ? v : []) {
    if (out.length >= MAX_PERIODS) break;
    if (!p || typeof p !== 'object' || !HHMM.test(p.start) || !HHMM.test(p.end) || p.end <= p.start) continue;
    out.push({ name: cleanText(p.name, 40), start: p.start, end: p.end });
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}
/** A standard week: a weekday's own periods (1 Monday ... 7 Sunday); a weekday left out uses every day's. */
export function cleanWeek(v) {
  const out = {};
  if (!v || typeof v !== 'object') return out;
  for (let d = 1; d <= 7; d++) { const list = cleanPeriods(v[d]); if (list.length) out[d] = list; }
  return out;
}
/** A weather place the teacher picked: a name and coordinates (two decimals: about a kilometre, the cache key). */
export function cleanPlace(v) {
  if (!v || typeof v !== 'object') return null;
  const lat = num(v.lat, -90, 90), lon = num(v.lon, -180, 180), name = cleanText(v.name, 80);
  if (lat === null || lon === null || !name) return null;
  return { name, lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
}
export const QR_KINDS = ['link', 'live', 'lesson', 'game'];
/** What a QR code opens: one of the class's approved links, its live game's join, an open lesson, a game. Whether it
 *  is still allowed is checked each time the code is made (qrFor). */
export function cleanTarget(v) {
  if (!v || typeof v !== 'object' || !QR_KINDS.includes(v.kind)) return null;
  const ref = String(v.ref ?? '');
  if (v.kind === 'live') return { kind: 'live', ref: '' };
  return ID.test(ref) ? { kind: v.kind, ref } : null;
}
/** Oomba tiles: games and lessons, no repeats, at most MAX_TILES. Who may open them is checked when they are shown. */
export function cleanTiles(v) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(v) ? v : []) {
    if (out.length >= MAX_TILES) break;
    if (!x || !['game', 'lesson'].includes(x.kind) || !ID.test(String(x.ref || '')) || seen.has(`${x.kind}:${x.ref}`)) continue;
    seen.add(`${x.kind}:${x.ref}`); out.push({ kind: x.kind, ref: String(x.ref) });
  }
  return out;
}
// stage 5 setting types
/** Seconds into a video: a number, or "m:ss" / "h:mm:ss" as typed. 0..24 hours. */
export function cleanSecs(v) {
  const s = String(v ?? '').trim();
  let n = 0;
  if (/^\d{1,5}$/.test(s)) n = +s;
  else { const m = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(s); if (m) n = (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3]; }
  return Math.min(86400, Math.max(0, Math.round(n) || 0));
}
/** The hall pass places offered: a subset of PASS_PLACES in their order, at least one. */
export const cleanPlaces = (v, def = PASS_PLACES) => { const set = new Set(Array.isArray(v) ? v : []); const out = PASS_PLACES.filter(p => set.has(p)); return out.length ? out : [...def]; };
/** Class jobs: who comes in what order (student ids, checked against the class when shown) and how far it has turned. */
export function cleanCrew(v) {
  const src = v && typeof v === 'object' ? v : {};
  const order = [...new Set((Array.isArray(src.order) ? src.order : []).map(String).filter(x => ID.test(x)))].slice(0, 80);
  return { order, shift: int(src.shift, 0, 9999, 0) };
}
export const MAX_ITEMS = 20;
/** A checklist's ticks: one true/false per item. */
export const cleanTicks = v => (Array.isArray(v) ? v : []).slice(0, MAX_ITEMS).map(x => x === true || x === 1);
/** One widget's settings, rebuilt from its schema. */
export function cleanSettings(type, s = {}, role = 'teacher') {
  const out = {}; const src = s && typeof s === 'object' ? s : {};
  for (const f of type.settings) {
    const v = src[f.key];
    if (f.type === 'bool') out[f.key] = v === undefined ? f.def : v === true || v === 1 || v === '1' || v === 'true';
    else if (f.type === 'select') out[f.key] = f.options.includes(v) ? v : f.def;
    else if (f.type === 'choice') out[f.key] = f.choices.includes(v) ? v : f.def;
    else if (f.type === 'number') { const n = Math.round(Number(v)); out[f.key] = v !== undefined && v !== '' && Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : f.def; }
    else if (f.type === 'zone') out[f.key] = v && isZone(v) ? String(v) : '';
    else if (f.type === 'periods') out[f.key] = cleanPeriods(v);
    else if (f.type === 'week') out[f.key] = cleanWeek(v);
    else if (f.type === 'feed') out[f.key] = cleanFeedRef(v);
    else if (f.type === 'place') out[f.key] = cleanPlace(v);
    else if (f.type === 'target') out[f.key] = cleanTarget(v);
    else if (f.type === 'tiles') out[f.key] = cleanTiles(v);
    else if (f.type === 'date') out[f.key] = cleanDate(v);
    else if (f.type === 'hhmm') out[f.key] = HHMM.test(String(v ?? '')) ? String(v) : f.def;
    else if (f.type === 'marks') out[f.key] = cleanMarks(v);
    else if (f.type === 'events') out[f.key] = cleanEvents(v, src);
    else if (f.type === 'scores') out[f.key] = cleanScores(v);
    else if (f.type === 'tool') out[f.key] = cleanToolState(type.id, v, { student: role === 'student' });
    else if (f.type === 'pic') out[f.key] = ID.test(String(v ?? '')) ? String(v) : '';
    // stage 5
    else if (f.type === 'video') out[f.key] = cleanVideo(v);
    else if (f.type === 'secs') out[f.key] = cleanSecs(v);
    else if (f.type === 'site') out[f.key] = (v && cleanUrl(v)) || '';
    else if (f.type === 'places') out[f.key] = cleanPlaces(v, f.def);
    else if (f.type === 'crew') out[f.key] = cleanCrew(v);
    else if (f.type === 'ticks') out[f.key] = cleanTicks(v);
    // Class Board parity (P0)
    else if (f.type === 'pdf') out[f.key] = ID.test(String(v ?? '')) ? String(v) : '';
    else if (f.type === 'link') out[f.key] = (v && cleanLink(v)) || '';
    else if (f.type === 'sticker') out[f.key] = stickerKey(v);
    else if (f.type === 'float') { const n = Number(v); out[f.key] = v !== undefined && v !== '' && v !== null && Number.isFinite(n) ? Math.round(Math.min(f.max, Math.max(f.min, n)) * 100) / 100 : f.def; }
    else out[f.key] = v === undefined ? f.def : cleanText(v, f.max, f.type === 'textarea');
  }
  return out;
}
/** One widget's place on the grid, clamped to the grid and its type's smallest size. */
export function cleanBox(type, b = {}) {
  const w = int(b.w, type.min[0], COLS, type.size[0]), h = int(b.h, type.min[1], MAX_H, type.size[1]);
  return { x: int(b.x, 0, COLS - w, 0), y: int(b.y, 0, MAX_ROWS - 1, 0), w, h };
}
/** A layout's widgets as a browser sent them -> what may be stored. role: whose screen ('teacher' may pin).
 *  Stickers (a free type) are not on the grid: no box, never pinned, at most MAX_STICKERS, and not counted in
 *  MAX_WIDGETS; one whose sticker is not in the library (or an old stickers widget from before the removal) is dropped. */
export function cleanWidgets(list, role) {
  const out = [], seen = new Set();
  let grid = 0, free = 0;
  for (let raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== 'object') continue;
    raw = migrateWidget(raw);
    const type = widgetType(raw.type);
    if (!canAdd(type, role) || !ID.test(String(raw.id || '')) || seen.has(raw.id)) continue;
    if (type.free) {
      if (free >= MAX_STICKERS) continue;
      const s = cleanSettings(type, raw.s, role);
      if (!s.k) continue;
      seen.add(raw.id); free++;
      out.push({ id: String(raw.id), type: type.id, s });
      continue;
    }
    if (grid >= MAX_WIDGETS) continue;
    seen.add(raw.id); grid++;
    out.push({ id: String(raw.id), type: type.id, ...cleanBox(type, raw), s: cleanSettings(type, raw.s, role), ...(role === 'teacher' && raw.pin && canPin(type) ? { pin: true } : {}) });
  }
  return out;
}

// ---------------------------------------------------------------- backgrounds
/** Colour and Oomba art presets (public/css/dash.css draws them with the theme's tokens, so they follow light/dark). */
export const BG_COLORS = ['cream', 'mint', 'spark', 'sky', 'leaf', 'ink'];
export const BG_ART = ['sparks', 'eyes', 'hills', 'night'];
export const DEFAULT_BG = { kind: 'color', id: 'cream' };
/** A background as sent -> stored. A picture must be one of this person's pictures for this class. */
export async function cleanBg(bg, user, classId) {
  if (!bg || typeof bg !== 'object') return DEFAULT_BG;
  if (bg.kind === 'color' && BG_COLORS.includes(bg.id)) return { kind: 'color', id: bg.id };
  if (bg.kind === 'art' && BG_ART.includes(bg.id)) return { kind: 'art', id: bg.id };
  if (bg.kind === 'pic' && ID.test(String(bg.id || '')) && (await q.get("SELECT 1 FROM dash_pictures WHERE id=? AND owner_id=? AND class_id=? AND use='bg'", bg.id, user.id, classId))) return { kind: 'pic', id: bg.id };
  return DEFAULT_BG;
}
const json = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };

// ---------------------------------------------------------------- who may do what
/** The class's own teacher (still staff at its school), on a class that isn't archived: the only one who changes the
 *  class dashboard, pushes, approves links or starts Eyes up. A school admin who doesn't teach the class may not. */
export async function isTeacher(u, c) {
  if (!u || !c || c.archived_at || u.is_guest) return false;
  return (await S.teaches(u, c.id)) && ['teacher', 'admin'].includes(await S.roleIn(u, c.school_id));
}
/** An active student of the class (and of its school), on a class that isn't archived. */
export async function isStudent(u, c) {
  if (!u || !c || c.archived_at || u.is_guest) return false;
  const m = await S.classMember(c.id, u.id);
  return !!m && m.role === 'student' && !!(await S.membership(c.school_id, u.id));
}
/** 'teacher' | 'student' | null */
export const roleOf = async (u, c) => ((await isTeacher(u, c)) ? 'teacher' : (await isStudent(u, c)) ? 'student' : null);

// ---------------------------------------------------------------- teacher layouts
const LAYOUT_COLS = 'id, class_id, owner_id, name, widgets, bg, position, used_at, created_at, updated_at';
/** Stored widgets of a type the registry no longer has are dropped when read, and so are stickers whose sticker is not in
 *  the library: the old emoji stickers widget (removed 16 Nov 2026, the type back on 21 Nov 2026 as placed stickers:
 *  docs/decisions.md) has none, so it is dropped as before. Read (after old stopwatches become timers: migrateWidgets), so old layouts, pins and student screens keep loading with everything else as it was. */
const known = list => (Array.isArray(list) ? list : []).filter(w => w && typeof w === 'object' && widgetType(w.type) && (!widgetType(w.type).free || stickerKey(w.s && w.s.k)));
/** Stored widgets as they are read: a countdown saved before it held a list ({ label, date, time }) is read as a list of
 *  one event, so the teacher's screen, the projector and pinned copies on student screens all get the same shape. */
const upgradeWidgets = list => (Array.isArray(list) ? list : []).map(w => (w && w.type === 'countdown' && !Array.isArray(w.s && w.s.events) ? { ...w, s: cleanSettings(widgetType('countdown'), w.s) } : w));
const readLayout = r => (r ? { ...r, widgets: upgradeWidgets(known(migrateWidgets(json(r.widgets, [])))), bg: json(r.bg, DEFAULT_BG) } : null);
export const getLayout = async id => readLayout(await q.get(`SELECT ${LAYOUT_COLS} FROM dash_layouts WHERE id=?`, String(id || '')));
export const layoutsOf = async (classId, ownerId) => (await q.all(`SELECT ${LAYOUT_COLS} FROM dash_layouts WHERE class_id=? AND owner_id=? ORDER BY position, created_at`, classId, ownerId)).map(readLayout);
export const classState = async classId => (await q.get('SELECT * FROM dash_class WHERE class_id=?', classId)) || { class_id: classId, layout_id: null, pins: '[]', pins_at: 0, eyes_until: 0, eyes_by: null, eyes_at: 0 };
const ensureClassRow = async classId => await q.run('INSERT INTO dash_class(class_id) VALUES (?) ON CONFLICT DO NOTHING', classId);
/** The class's timers read locked, inside a transaction (race audit, docs/plans/db-async-rmw.md): timers started, set
 *  or retimed at once each keep their change. */
const lockedTimers = async classId => { await ensureClassRow(classId); return (await q.getForUpdate('SELECT timers FROM dash_class WHERE class_id=?', classId)).timers; };

/** The New layout sheet's "make your own" without copying the layout on screen: a clock, today's goal and the agenda
 *  (both pinned on student screens). A first visit makes the ready-made set instead (ensureLayouts). */
export function starterWidgets() {
  return [
    { id: 'clock1', type: 'clock', x: 0, y: 0, w: 4, h: 2, s: cleanSettings(widgetType('clock')) },
    { id: 'ican1', type: 'ican', x: 0, y: 2, w: 4, h: 2, s: cleanSettings(widgetType('ican')), pin: true },
    { id: 'text1', type: 'text', x: 4, y: 0, w: 8, h: 4, s: cleanSettings(widgetType('text')), pin: true },
  ];
}
/** The teacher's layouts for this class. A teacher with none for it (their first visit) gets the whole ready-made set
 *  in their language (DEFAULT_SET: Morning start first, the one students follow when the class follows nothing yet);
 *  a teacher with any layout gets nothing new. The check and the six inserts are one IMMEDIATE transaction: it takes
 *  the database's write lock before it counts, so two first requests at once (two tabs, or two server processes on the
 *  one database file) can never both find none and make the set twice. t is the teacher's translate function. */
const layoutsLock = (classId, userId) => `dash-layouts:${classId}:${userId}`;
export async function ensureLayouts(u, c, t) {
  let list = await layoutsOf(c.id, u.id);
  if (list.length) return list;
  await tx(async () => {
    // The teacher's layouts in this class are counted under their lock: on Postgres two first visits at once would
    // each count none (BEGIN IMMEDIATE serialises them only on SQLite; docs/plans/db-async-rmw.md).
    await q.lock(layoutsLock(c.id, u.id));
    if ((await q.get('SELECT COUNT(*) n FROM dash_layouts WHERE class_id=? AND owner_id=?', c.id, u.id)).n) return;
    for (const id of DEFAULT_SET) {
      const r = await createFromTemplate(u, c, id, { t });
      if (r.error) throw new Error(`default layout ${id}: ${r.error}`);
    }
  });
  list = await layoutsOf(c.id, u.id);
  return list;
}
/** The layout the teacher sees now: the class's current one if it is theirs, else their last used. */
export async function currentLayout(u, c, list) {
  if (list === undefined)
    list = await layoutsOf(c.id, u.id);

  const st = await classState(c.id);
  return list.find(l => l.id === st.layout_id) || [...list].sort((a, b) => b.used_at - a.used_at)[0] || null;
}
export async function createLayout(u, c, { name, widgets = [], bg = DEFAULT_BG } = {}) {
  const n = cleanText(name, 40); if (!n) return { error: 'name' };
  const ws = JSON.stringify(await ownPictures(cleanWidgets(widgets, 'teacher'), u, c)), b = JSON.stringify(await cleanBg(bg, u, c.id));
  const id = uid(12), t = now();
  // Counted and added under the teacher's layouts lock: two at once never pass MAX_LAYOUTS or share a place.
  const full = await tx(async () => {
    await q.lock(layoutsLock(c.id, u.id));
    const count = (await q.get('SELECT COUNT(*) n FROM dash_layouts WHERE class_id=? AND owner_id=?', c.id, u.id)).n;
    if (count >= MAX_LAYOUTS) return true;
    await q.run(`INSERT INTO dash_layouts(${LAYOUT_COLS}) VALUES (?,?,?,?,?,?,?,?,?,?)`, id, c.id, u.id, n, ws, b, count, t, t, t);
    return false;
  });
  if (full) return { error: 'tooMany' };
  // The first layout anyone makes for a class is the one students follow.
  await ensureClassRow(c.id);
  if (!(await classState(c.id)).layout_id) await useLayout(u, c, id);
  return { layout: await getLayout(id) };
}
const ownLayout = async (u, c, id) => { const l = await getLayout(id); return l && l.class_id === c.id && l.owner_id === u.id ? l : null; };
export async function updateLayout(u, c, id, { name, widgets, bg } = {}) {
  const l = await ownLayout(u, c, id); if (!l) return { error: 'notFound' };
  const n = name === undefined ? l.name : cleanText(name, 40); if (!n) return { error: 'name' };
  const w = widgets === undefined ? l.widgets : await ownPictures(cleanWidgets(widgets, 'teacher'), u, c);
  const b = bg === undefined ? l.bg : await cleanBg(bg, u, c.id);
  await q.run('UPDATE dash_layouts SET name=?, widgets=?, bg=?, updated_at=? WHERE id=?', n, JSON.stringify(w), JSON.stringify(b), now(), id);
  // A timer switched between counting down and counting up starts again from nothing: its old run is dropped.
  const was = new Map(l.widgets.filter(x => x.type === 'timer').map(x => [x.id, x.s.mode]));
  const switched = w.filter(x => x.type === 'timer' && was.has(x.id) && was.get(x.id) !== x.s.mode).map(x => x.id);
  if (switched.length) await dropTimers(c.id, switched);
  // Starting minutes changed (the settings, or the digits tapped on the board): a timer that has run already takes the
  // new time at once, so the teacher sees it (docs/decisions.md "Timer: settings that stick, tap the time").
  const mins = new Map(l.widgets.filter(x => x.type === 'timer').map(x => [x.id, x.s.minutes]));
  const retimed = w.filter(x => x.type === 'timer' && timerMode(x) === 'down' && mins.has(x.id) && mins.get(x.id) !== x.s.minutes);
  if (retimed.length) await retimeTimers(c.id, retimed);
  if ((await classState(c.id)).layout_id === id) await publishPins(c.id, w);
  return { layout: await getLayout(id) };
}
/** One tap: this layout is now the teacher's screen and the one students follow (its pinned widgets). */
export async function useLayout(u, c, id) {
  const l = await ownLayout(u, c, id); if (!l) return { error: 'notFound' };
  await tx(async () => {
    await q.run('UPDATE dash_layouts SET used_at=? WHERE id=?', now(), id);
    await ensureClassRow(c.id);
    await q.run('UPDATE dash_class SET layout_id=? WHERE class_id=?', id, c.id);
    await publishPins(c.id, l.widgets);
  });
  return { layout: await getLayout(id) };
}
export async function deleteLayout(u, c, id) {
  const l = await ownLayout(u, c, id); if (!l) return { error: 'notFound' };
  const list = await layoutsOf(c.id, u.id);
  if (list.length <= 1) return { error: 'last' };
  await tx(async () => {
    await q.run('DELETE FROM dash_layouts WHERE id=?', id);
    if ((await classState(c.id)).layout_id === id) { const next = list.find(x => x.id !== id); await useLayout(u, c, next.id); }
  });
  return { ok: true };
}
// ---------------------------------------------------------------- ready-made layouts
// docs/decisions.md "Ready-made layouts". Six layouts: a teacher's first visit to a class's dashboard makes all of them
// (ensureLayouts, DEFAULT_SET), and any of them is one tap away again in the New layout sheet. Each is an
// ordinary layout once made (the teacher renames, moves and changes it like any other): its widgets are built here for
// the teacher's language (sample periods, goal, jobs, team names and light words come from dash.tpl.*) and then go
// through createLayout, so cleanWidgets rebuilds every one from the registry like anything a browser sends.
// Boxes are [x, y, w, h] on the 12-column grid; none overlap, each is at least its type's smallest size, and only
// types the registry lets a teacher pin are pinned (tests/unit/dash-templates.test.js).
/** The sample school day (the teacher changes the names and times in the schedule's settings). */
const TPL_PERIODS = [['circle', '08:30', '09:00'], ['maths', '09:00', '10:00'], ['break', '10:00', '10:20'], ['reading', '10:20', '11:30'],
  ['lunch', '11:30', '12:15'], ['science', '12:15', '13:15'], ['art', '13:15', '14:15'], ['home', '14:15', '14:45']];
/** The clock as the teacher's language usually shows it (9:05 AM, or 09:05). */
const hour12 = t => { try { return !!new Intl.DateTimeFormat(t.intl || t.locale || 'en', { hour: 'numeric' }).resolvedOptions().hour12; } catch { return true; } };
const lightWords = t => ({ red: t('dash.tpl.light.red'), yellow: t('dash.tpl.light.yellow'), green: t('dash.tpl.light.green') });
export const LAYOUT_TEMPLATES = [
  { id: 'morning', icon: '🌅', bg: { kind: 'art', id: 'hills' }, widgets: t => [
    // The clock where a student's own starter clock sits (4 x 2 at the top left), so pinned widgets never land on it.
    ['clock', [0, 0, 4, 2], { hour12: hour12(t) }],
    ['ican', [4, 0, 8, 2], { goal: t('dash.tpl.morning.goal') }, true],
    ['mood', [8, 2, 4, 4], {}, true],
    ['schedule', [0, 2, 4, 4], { view: 'nownext', periods: TPL_PERIODS.map(([k, start, end]) => ({ name: t(`dash.tpl.periods.${k}`), start, end })) }],
    ['jobs', [4, 2, 4, 4], { jobs: t('dash.tpl.morning.jobs') }, true]] },
  { id: 'lesson', icon: '📚', bg: { kind: 'color', id: 'cream' }, widgets: t => [
    ['numline', [0, 0, 8, 4]],
    ['timer', [8, 0, 4, 4], { minutes: 15 }],
    ['check', [0, 4, 5, 4]],
    ['help', [5, 4, 4, 4], {}, true],
    ['light', [9, 4, 3, 4], { color: 'green', ...lightWords(t) }]] },
  // A maths lesson (docs/decisions.md "Ready-made layouts": the Math layout). Only maths tool ids that stay when the
  // maths tools are merged into fewer types with modes (fractions, numline), so the layout survives that change. The
  // fractions tool (at least 5 x 7) takes the full height; the number line counts in quarters from 0 to 2, beside it.
  { id: 'math', icon: '🔢', bg: { kind: 'color', id: 'leaf' }, widgets: () => [
    ['fractions', [0, 0, 5, 8]],
    ['numline', [5, 0, 7, 4], { state: cleanToolState('numline', { lo: 0, hi: 2, sub: 4, mode: 'fraction' }) }],
    ['help', [5, 4, 4, 4], {}, true],
    ['timer', [9, 4, 3, 4], { minutes: 10 }]] },
  { id: 'group', icon: '👥', bg: { kind: 'color', id: 'mint' }, widgets: t => [
    ['groups', [0, 0, 8, 4], { by: 'count', n: 4 }],
    ['timer', [8, 0, 4, 4], { minutes: 20 }],
    ['score', [0, 4, 8, 4], { mode: 'teams', teams: t('dash.tpl.group.teams') }],
    ['noise', [8, 4, 4, 4], { zone: 'talk' }]] },
  { id: 'quiet', icon: '🤫', bg: { kind: 'color', id: 'sky' }, widgets: t => [
    ['timer', [0, 0, 6, 7], { minutes: 20, view: 'ring' }],
    ['light', [6, 0, 3, 3], { color: 'red', ...lightWords(t) }],
    ['symbols', [9, 0, 3, 3], { mode: 'silent' }],
    ['breathe', [6, 3, 6, 4], { pace: 'calm' }]] },
  { id: 'fun', icon: '🎉', bg: { kind: 'art', id: 'sparks' }, widgets: t => [
    ['picker', [0, 0, 5, 5], { mode: 'wheel', source: 'class' }],
    ['video', [5, 0, 4, 4]],
    ['dice', [9, 0, 3, 4], { count: 2 }],
    ['score', [0, 5, 5, 3], { mode: 'teams', teams: t('dash.tpl.group.teams') }],
    ['breathe', [5, 4, 4, 4], { pace: 'calm' }],
    ['timer', [9, 4, 3, 4], { minutes: 3, view: 'ring', chime: true }]] },
];
const TPL_BY_ID = new Map(LAYOUT_TEMPLATES.map(x => [x.id, x]));
/** What a teacher's first visit to a class's dashboard makes, in this order (the first is the one students follow). */
export const DEFAULT_SET = ['morning', 'lesson', 'math', 'group', 'quiet', 'fun'];
export const layoutTemplate = id => TPL_BY_ID.get(String(id)) || null;
/** The ready-made layouts as the New layout sheet lists them, in the reader's language. */
export const templatesFor = t => LAYOUT_TEMPLATES.map(x => ({ id: x.id, icon: x.icon, name: t(`dash.tpl.${x.id}.name`), desc: t(`dash.tpl.${x.id}.desc`) }));
/** A ready-made layout's widgets for this language, cleaned like any layout (ids fresh each time, so two layouts made
 *  from one template never share a running timer). */
export function templateWidgets(id, t) {
  const tpl = layoutTemplate(id); if (!tpl) return [];
  return cleanWidgets(tpl.widgets(t).map(([type, [x, y, w, h], s = {}, pin = false]) => ({ id: `${type}${uid(6)}`, type, x, y, w, h, s, pin })), 'teacher');
}
/** One tap: a new layout from a ready-made one, named as the teacher typed (or the template's name). */
export async function createFromTemplate(u, c, id, { name, t } = {}) {
  const tpl = layoutTemplate(id); if (!tpl || typeof t !== 'function') return { error: 'template' };
  return await createLayout(u, c, { name: cleanText(name, 40) || t(`dash.tpl.${tpl.id}.name`), widgets: templateWidgets(tpl.id, t), bg: tpl.bg });
}
/** A picture widget shows only one of this teacher's own pictures for this class (stage 3); any other id is dropped. */
async function ownPictures(widgets, u, c) {
  for (const w of widgets) if (w.type === 'picture' && w.s.pic && !(await q.get("SELECT 1 FROM dash_pictures WHERE id=? AND owner_id=? AND class_id=? AND use='show'", w.s.pic, u.id, c.id))) w.s.pic = '';
  // A PDF widget shows only one of this teacher's own PDFs for this class (Class Board parity); any other id is dropped.
  for (const w of widgets) if (w.type === 'pdf' && w.s.doc && !(await q.get("SELECT 1 FROM dash_pictures WHERE id=? AND owner_id=? AND class_id=? AND use='pdf'", w.s.doc, u.id, c.id))) w.s.doc = '';
  return widgets;
}
/** What students get from the teacher's layout: the pinned widgets only (a picture only once it has its description).
 *  pins_at moves only when the pins really changed, so students' screens redraw only then (stage 3: a teacher working a
 *  tool saves the layout often). */
async function publishPins(classId, widgets) {
  const pins = JSON.stringify(widgets.filter(w => w.pin && !TEACHER_ONLY.includes(w.type) && !(w.type === 'picture' && !(w.s.pic && w.s.alt))).map(({ pin, ...w }) => w));
  await ensureClassRow(classId);
  if ((await classState(classId)).pins === pins) return;
  await q.run('UPDATE dash_class SET pins=?, pins_at=? WHERE class_id=?', pins, Math.max(now(), ((await classState(classId)).pins_at || 0) + 1), classId);
}
export const pinsOf = async classId => upgradeWidgets(known(migrateWidgets(json((await classState(classId)).pins, []))));

// ---------------------------------------------------------------- student screens
export async function studentState(classId, userId) {
  const r = await q.get('SELECT widgets, pins, bg FROM dash_students WHERE class_id=? AND user_id=?', classId, userId);
  if (!r) return { widgets: [{ id: 'clock1', type: 'clock', x: 0, y: 0, w: 4, h: 2, s: cleanSettings(widgetType('clock')) }], pins: {}, bg: { kind: 'color', id: 'sky' }, fresh: true };
  // Where the student moved each pinned widget, at least that widget's smallest size now (an old stopwatch's box
  // grew when it became a timer).
  const pins = json(r.pins, {}), types = new Map((await pinsOf(classId)).map(x => [x.id, widgetType(x.type)]));
  for (const [id, box] of Object.entries(pins)) { const type = types.get(id); if (type && box && typeof box === 'object' && (box.w < type.min[0] || box.h < type.min[1])) pins[id] = cleanBox(type, box); }
  return { widgets: known(migrateWidgets(json(r.widgets, []))), pins, bg: json(r.bg, DEFAULT_BG) };
}
/** A student saves their screen: their own widgets (types students may add), where they put the pinned ones (a place
 *  only: pinned widgets can't be removed or changed), and their background. */
export async function saveStudent(u, c, { widgets, pins, bg } = {}) {
  const old = await studentState(c.id, u.id);
  const w = widgets === undefined ? old.widgets : cleanWidgets(widgets, 'student');
  let p = old.pins;
  if (pins !== undefined) {
    p = {};
    const current = new Map((await pinsOf(c.id)).map(x => [x.id, x]));
    for (const [id, box] of Object.entries(pins && typeof pins === 'object' ? pins : {}).slice(0, MAX_WIDGETS)) {
      const pin = current.get(id); if (!pin || !box || typeof box !== 'object') continue;
      p[id] = cleanBox(widgetType(pin.type), box);
    }
  }
  const b = bg === undefined ? old.bg : await cleanBg(bg, u, c.id);
  await q.run(`INSERT INTO dash_students(class_id, user_id, widgets, pins, bg, updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(class_id, user_id) DO UPDATE SET widgets=excluded.widgets, pins=excluded.pins, bg=excluded.bg, updated_at=excluded.updated_at`,
  c.id, u.id, JSON.stringify(w), JSON.stringify(p), JSON.stringify(b), now());
  return { state: await studentState(c.id, u.id) };
}

// ---------------------------------------------------------------- the school day
export const FALLBACK_TZ = 'America/New_York';
/** Today's date (YYYY-MM-DD) where the class's school is. */
export async function dayOf(c, t = now()) {
  const tz = S.zoneOf(await S.getSchool(c.school_id)) || FALLBACK_TZ;
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}

// ---------------------------------------------------------------- approved links
export const MAX_LINKS = 50;
/** An approved link: https only, a real host name, no user name or password in it, at most 500 characters. Anything
 *  else (javascript:, data:, http:, file:...) is refused. -> the normalised URL or null. */
export function cleanUrl(v) {
  const s = String(v ?? '').trim();
  if (!s || s.length > 500 || /[\u0000- \u007F-\u009F‪-‮⁦-⁩]/.test(s)) return null;
  let u; try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port && u.port !== '443') return null;
  const host = u.hostname.toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(host) || !host.includes('.') || host.startsWith('.') || host.endsWith('.') || /^[\d.]+$/.test(host)) return null;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  return u.href;
}
/** A link tile's address (Class Board parity): http or https only (never javascript:, data:, file: or anything else),
 *  no user name or password in it, a real host name, at most 500 characters, no spaces or control characters. Unlike a
 *  site window (cleanUrl) the server never fetches it: the teacher's own browser opens it in a new tab. "example.org"
 *  (no scheme) is read as https://example.org/. public/js/dash-link.js linkUrl is the browser's copy (tested to agree). */
export function cleanLink(v) {
  let s = String(v ?? '').trim();
  if (!s || s.length > 500 || /[\u0000- \u007F-\u009F‪-‮⁦-⁩]/.test(s)) return null;
  // A scheme is a word and a colon not followed by a digit ("javascript:", "data:"; "example.org:8080" is a port).
  if (!/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) s = `https://${s.replace(/^\/+/, '')}`;
  let u; try { u = new URL(s); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (!host || !/^[a-z0-9.-]+$|^\[[0-9a-f:.]+\]$/.test(host) || host.startsWith('.') || host.startsWith('-')) return null;
  return u.href.length > 500 ? null : u.href;
}
/** A website address as a teacher types it: "example.org/page" (no scheme) is read as https://example.org/page, then
 *  every cleanUrl rule applies (an address with another scheme, http: or javascript: included, stays refused).
 *  public/js/dash-video.js webAddress is the browser's copy (tests/unit/dash-stage2.test.js checks they agree). */
export function webAddress(v) {
  const s = String(v ?? '').trim();
  return cleanUrl(s && !/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) ? `https://${s}` : s);
}
export const linksOf = async classId => await q.all('SELECT id, url, title, created_at FROM dash_links WHERE class_id=? AND removed_at IS NULL ORDER BY created_at', classId);
export const getLink = async (classId, id) => (await q.get('SELECT * FROM dash_links WHERE id=? AND class_id=? AND removed_at IS NULL', String(id || ''), classId)) || null;
export async function addLink(u, c, { url, title } = {}) {
  const href = cleanUrl(url); if (!href) return { error: 'url' };
  const name = cleanText(title, 60) || new URL(href).hostname;
  // The same address again is the link already on the list (also when the list is full).
  const dup = (await linksOf(c.id)).find(l => l.url === href); if (dup) return { link: dup };
  if ((await linksOf(c.id)).length >= MAX_LINKS) return { error: 'tooManyLinks' };
  const id = uid(12);
  await q.run('INSERT INTO dash_links(id, class_id, url, title, added_by, created_at) VALUES (?,?,?,?,?,?)', id, c.id, href, name, u.id, now());
  await audit(u.id, 'dash.link_add', c.id, { link: id, host: new URL(href).hostname });
  return { link: await getLink(c.id, id) };
}
export async function removeLink(u, c, id) {
  const l = await getLink(c.id, id); if (!l) return { error: 'notFound' };
  await q.run('UPDATE dash_links SET removed_at=? WHERE id=?', now(), l.id);
  // A pushed link that is no longer approved leaves the tray at once.
  await q.run("UPDATE dash_pushes SET ended_at=? WHERE class_id=? AND kind='link' AND ref=? AND ended_at IS NULL", now(), c.id, l.id);
  await audit(u.id, 'dash.link_remove', c.id, { link: l.id });
  return { ok: true };
}

// ---------------------------------------------------------------- pushes and the tray
export const PUSH_KINDS = ['game', 'live', 'lesson', 'link', 'tool', 'build'];
export const MAX_PUSHES_A_DAY = 40;
/** A game students of the class can open: live, and public, shared with the school, or shared with this class. */
export async function pushableGame(c, g) {
  if (!g || g.status !== 'published' || !g.published_version_id || g.hidden_reason) return false;
  if (g.visibility === 'public') return await games.publicReachesClass(g, c.id);
  if (g.visibility === 'school') return games.legacySchool(g) ? await games.publicReachesClass(g, c.id) : !!(await S.membership(c.school_id, g.owner_id));
  if (g.visibility === 'class') return await games.gameLiveInClass(g.id, c.id);
  return false;
}
/** The class's open live room (hosted by its teacher): students only ever join, never host. */
export const liveRoom = c => { const s = liveOn() ? openForClass(c.id) : null; return s && s.phase !== 'ended' ? { title: s.title, code: s.code } : null; };
/** Lessons of the class open today, for the whole class: one assigned to some students is never pushed to every screen. */
export const openLessons = async c => (await L.classLessons(c.id)).filter(cl => L.isOpen(cl) && !cl.picked).map(cl => ({ id: cl.id, title: cl.title }));

/** What the teacher can send right now: games (search), the open live room, open lessons, approved links. */
export async function pushOptions(u, c, text = '') {
  const found = String(text || '').trim()
    ? await games.search(u, { text, limit: 30 })
    : [...(await games.classGames(c.id, { limit: 12 })), ...(await games.listVisible(u, { official: true, limit: 24 }))];
  const seen = new Set(), list = [];
  for (const g of found) { if (seen.has(g.id) || !(await pushableGame(c, g))) continue; seen.add(g.id); list.push({ id: g.id, title: g.title, icon: g.icon }); if (list.length >= 12) break; }
  return { games: list, live: liveRoom(c), lessons: await openLessons(c), links: await linksOf(c.id) };
}
export async function push(u, c, { kind, ref, state, build } = {}) {
  if (!PUSH_KINDS.includes(kind)) return { error: 'kind' };
  const day = await dayOf(c);
  if ((await q.get('SELECT COUNT(*) n FROM dash_pushes WHERE class_id=? AND day=?', c.id, day)).n >= MAX_PUSHES_A_DAY) return { error: 'tooManyPushes' };
  let title, data = {}, r = String(ref || '');
  if (kind === 'game') { const g = await games.getGame(r); if (!(await pushableGame(c, g))) return { error: 'game' }; title = g.title; }
  else if (kind === 'live') { const room = liveRoom(c); if (!room) return { error: 'noLive' }; title = room.title; r = room.code; }
  else if (kind === 'lesson') { const cl = (await openLessons(c)).find(x => x.id === r); if (!cl) return { error: 'lesson' }; title = cl.title; }
  else if (kind === 'tool') {
    // Stage 3: one of this teacher's teaching tools, as it is on their screen now (state as sent, rebuilt from the tool's
    // spec). Each student opens their own copy; nothing a student does with it comes back.
    const w = await teacherWidget(u, c, r, TOOL_IDS); if (!w) return { error: 'tool' };
    data = { type: w.type, state: cleanToolState(w.type, state === undefined ? w.s.state : state) };
    title = w.type;
  } else if (kind === 'build') {
    // "Build it": a set of targets for one of this teacher's maths tools (a mode of it), built from the tool as it is on
    // their screen (base, rebuilt from the mode's spec), with the teacher's instruction (cleaned, no links or markup).
    const w = await teacherWidget(u, c, r, TOOL_IDS); if (!w) return { error: 'tool' };
    const b = build && typeof build === 'object' ? build : {};
    const mode = String(b.mode || w.type);
    if (!B.BUILD[mode] || (mode !== w.type && !(TOOL_MODES[w.type] || []).includes(mode))) return { error: 'buildTool' };
    const base = cleanToolState(mode, B.baseFor(mode, b.base, 'en'));
    const targets = B.cleanTargets(mode, b.targets, base);
    if (!targets.length) return { error: 'buildTargets' };
    data = { type: w.type, mode, base, targets, say: cleanText(b.say, 120) };
    title = w.type;
  } else { const l = await getLink(c.id, r); if (!l) return { error: 'link' }; title = l.title; }
  const id = uid(12);
  await tx(async () => {
    // Older days' pushes are only history nobody reads: keep two weeks.
    await q.run('DELETE FROM dash_push_hidden WHERE push_id IN (SELECT id FROM dash_pushes WHERE class_id=? AND created_at<?)', c.id, now() - 14 * 86400e3);
    await q.run('DELETE FROM dash_builds WHERE class_id=? AND (at<? OR push_id IN (SELECT id FROM dash_pushes WHERE class_id=? AND created_at<?))', c.id, now() - 14 * 86400e3, c.id, now() - 14 * 86400e3);
    await q.run('DELETE FROM dash_pushes WHERE class_id=? AND created_at<?', c.id, now() - 14 * 86400e3);
    await q.run('INSERT INTO dash_pushes(id, class_id, day, kind, ref, title, by_id, created_at, data) VALUES (?,?,?,?,?,?,?,?,?)', id, c.id, day, kind, r, cleanText(title, 80) || '…', u.id, now(), JSON.stringify(data));
  });
  await audit(u.id, 'dash.push', c.id, { push: id, kind });
  return { push: id };
}
export async function endPush(u, c, id) {
  // A quick check's push is the check: ending it in "Sent today" ends the check too (else its answer card stayed on every
  // student screen, still taking answers, with nothing left in the tray or the teacher's sent list to end it from).
  const p = await q.get('SELECT kind, ref FROM dash_pushes WHERE id=? AND class_id=? AND ended_at IS NULL', String(id || ''), c.id);
  if (!p) return { error: 'notFound' };
  await q.run('UPDATE dash_pushes SET ended_at=? WHERE id=? AND class_id=? AND ended_at IS NULL', now(), String(id || ''), c.id);
  if (p.kind === 'check') await endCheckRow(c, p.ref);
  return { ok: true };
}
/** Where a push opens, for a student of the class. A live push whose room has closed (or changed) has nowhere to go. */
export async function pushHref(c, p) {
  if (p.kind === 'game') { const g = await games.getGame(p.ref); return (await pushableGame(c, g)) ? `/play/${g.slug}` : null; }
  if (p.kind === 'live') { const room = liveRoom(c); return room && room.code === p.ref ? `/join#${p.ref}` : null; }
  if (p.kind === 'lesson') return (await openLessons(c)).some(x => x.id === p.ref) ? `/class/${c.id}/lessons/${p.ref}` : null;
  if (p.kind === 'link') return (await getLink(c.id, p.ref)) ? `/class/${c.id}/dashboard/link/${p.ref}` : null;
  // A teaching tool opens on the dashboard itself, as the student's own copy.
  if (p.kind === 'tool') return `#tool-${p.id}`;
  if (p.kind === 'build') return `#build-${p.id}`;
  // A quick check opens on the dashboard itself while it is open.
  if (p.kind === 'check') return (await q.get('SELECT 1 FROM dash_checks WHERE id=? AND class_id=? AND ended_at IS NULL', p.ref, c.id)) ? `#check-${p.ref}` : null;
  return null;
}
/** Today's pushes still on (the tray), newest first, each with where it opens. Ones with nowhere to go are left out. */
export async function todaysPushes(c, userId = null) {
  const hidden = userId ? new Set((await q.all('SELECT h.push_id FROM dash_push_hidden h JOIN dash_pushes p ON p.id=h.push_id WHERE p.class_id=? AND h.user_id=?', c.id, userId)).map(r => r.push_id)) : new Set();
  return (await Promise.all(
    (await q.all('SELECT id, kind, ref, title, created_at, data FROM dash_pushes WHERE class_id=? AND day=? AND ended_at IS NULL ORDER BY created_at DESC, rowid DESC', c.id, await dayOf(c)))
      .map(async p => ({
      id: p.id,
      kind: p.kind,
      title: p.kind === 'tool' || p.kind === 'build' ? '' : p.title,
      at: p.created_at,
      href: await pushHref(c, p),
      hidden: hidden.has(p.id),
      ...(p.kind === 'tool' ? { tool: toolOfPush(p) } : {}),
      ...(p.kind === 'build' ? { build: await buildOfPush(p, userId) } : {})
    }))
  ))
    .filter(p => p.href);
}

// ---------------------------------------------------------------- "Build it" practice sets
// (docs/decisions.md "Classroom dashboards: Build it"). The set is a push's data; each student builds on their own copy
// of the tool (in their browser) and presses Check: the state they built comes here, is rebuilt from the tool's spec
// and checked with the same code their screen used, and only right / not yet is kept for that target. What they built
// is never stored. The teacher sees each student (Oomba name) with how many are done and right; a student only their
// own; the projector never shows names. Never sent to an AI.
/** A build push as the tray gets it: the set, and for a student their own results ({ i, right, tries }). */
async function buildOfPush(p, userId) {
  const d = json(p.data, {});
  const mine = userId ? (await q.all('SELECT item AS i, ok, tries FROM dash_builds WHERE push_id=? AND user_id=? ORDER BY item', p.id, userId)).map(r => ({ i: r.i, right: !!r.ok, tries: r.tries })) : undefined;
  return { type: d.type, mode: d.mode, base: d.base, targets: d.targets || [], say: d.say || '', ...(mine ? { mine } : {}) };
}
/** Today's open build push of the class, or null. */
const openBuild = async (c, id) => (await q.get("SELECT * FROM dash_pushes WHERE id=? AND class_id=? AND kind='build' AND day=? AND ended_at IS NULL", String(id || ''), c.id, await dayOf(c))) || null;
/** A student checks what they built for target `item`. -> { right } | { error } */
export async function buildCheck(u, c, id, { item, state } = {}) {
  const p = await openBuild(c, id); if (!p) return { error: 'buildClosed' };
  const d = json(p.data, {}), i = Number(item), list = d.targets || [];
  if (!Number.isInteger(i) || i < 0 || i >= list.length || !B.BUILD[d.mode]) return { error: 'buildItem' };
  const st = cleanToolState(d.mode, state, { student: true });
  const right = st ? !!B.checkBuild(d.mode, st, list[i], d.base || {}).ok : false;
  await q.run(`INSERT INTO dash_builds(push_id, class_id, user_id, item, ok, tries, at) VALUES (?,?,?,?,?,1,?)
    ON CONFLICT(push_id, user_id, item) DO UPDATE SET ok=MAX(dash_builds.ok, excluded.ok), tries=MIN(dash_builds.tries + 1, 999), at=excluded.at`, p.id, c.id, u.id, i, right ? 1 : 0, now());
  return { right };
}
/** A student: their own results on a set (today's, open or ended). -> { mine } */
export async function buildMine(c, id, userId) {
  const p = await q.get("SELECT id FROM dash_pushes WHERE id=? AND class_id=? AND kind='build'", String(id || ''), c.id); if (!p) return { error: 'notFound' };
  return { mine: (await q.all('SELECT item AS i, ok, tries FROM dash_builds WHERE push_id=? AND user_id=? ORDER BY item', p.id, userId)).map(r => ({ i: r.i, right: !!r.ok, tries: r.tries })) };
}
/** The teacher: each current student with how many targets they have done and got right, and which they have not got
 *  right yet (by index); and per target, how many got it right and how many tried. -> { targets, students, items } */
export async function buildProgress(c, id) {
  const p = await q.get("SELECT * FROM dash_pushes WHERE id=? AND class_id=? AND kind='build'", String(id || ''), c.id); if (!p) return { error: 'notFound' };
  const d = json(p.data, {}), n = (d.targets || []).length;
  const kids = await studentsOf(c), rows = new Map(kids.map(k => [k.id, []]));
  for (const r of await q.all('SELECT user_id, item, ok FROM dash_builds WHERE push_id=?', p.id)) if (rows.has(r.user_id) && r.item < n) rows.get(r.user_id).push(r);
  const items = Array.from({ length: n }, () => ({ right: 0, tried: 0 }));
  const students = kids.map(k => {
    const rs = rows.get(k.id);
    for (const r of rs) { items[r.item].tried++; if (r.ok) items[r.item].right++; }
    return { name: k.name, done: rs.length, right: rs.filter(r => r.ok).length, wrong: rs.filter(r => !r.ok).map(r => r.item).sort((a, b) => a - b) };
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { ref: p.ref, mode: d.mode, type: d.type, base: d.base, targets: d.targets || [], say: d.say || '', open: !p.ended_at, students, items };
}
/** A sent tool as students open it. One sent before "maths tools combined" with a retired tool's type opens as that
 *  mode of the tool it became (dash_pushes.data is never rewritten). */
function toolOfPush(p) {
  const d = json(p.data, {});
  return d && typeof d === 'object' && MODE_HOME[d.type] ? moveToolState(d.type, d.state) : d;
}
/** A student hides a push from their banner (or brings it back). It stays in their tray either way. */
export async function hidePush(u, c, id, hidden = true) {
  const p = await q.get('SELECT id FROM dash_pushes WHERE id=? AND class_id=?', String(id || ''), c.id); if (!p) return { error: 'notFound' };
  if (hidden) await q.run('INSERT INTO dash_push_hidden(push_id, user_id, at) VALUES (?,?,?) ON CONFLICT DO NOTHING', p.id, u.id, now());
  else await q.run('DELETE FROM dash_push_hidden WHERE push_id=? AND user_id=?', p.id, u.id);
  return { ok: true };
}

// ---------------------------------------------------------------- Eyes up
/** How long Eyes up stays on if nobody ends it. */
export const EYES_MS = 3 * 60e3;
export async function setEyes(u, c, on) {
  await ensureClassRow(c.id);
  const t = now();
  await q.run('UPDATE dash_class SET eyes_until=?, eyes_by=?, eyes_at=? WHERE class_id=?', on ? t + EYES_MS : 0, u.id, t, c.id);
  if (on) await audit(u.id, 'dash.eyes', c.id, {});
  return { eyes: await eyesOf(c.id, t) };
}
export const eyesOf = async (classId, t = now()) => { const st = await classState(classId); return st.eyes_until > t ? { until: st.eyes_until } : null; };

/** What a dashboard checks every few seconds: Eyes up, today's pushes, when the pinned widgets last changed, and (stage
 *  2) the server's clock, the teacher's timers, the help queue, quick checks and the weather. A student gets only what
 *  is theirs: their own place in the help queue and their own answers, never anyone else's. */
export async function liveState(c, u, role) {
  const st = await classState(c.id), t = now();
  const teacher = role === 'teacher';
  const pins = known(migrateWidgets(json(st.pins, [])));
  const shown = teacher ? [...(((await currentLayout(u, c)) || {}).widgets || []), ...pins] : pins;
  const timers = json(st.timers, {});
  const pinnedTimers = new Set(pins.filter(w => TIMER_TYPES.includes(w.type)).map(w => w.id));
  const weather = {};
  for (const w of shown) if (w.type === 'weather' && w.s && w.s.place) weather[placeKey(w.s.place)] = weatherFor(w.s.place, t);
  return {
    eyes: await eyesOf(c.id, t), pushes: await todaysPushes(c, teacher ? null : u.id), pinsAt: st.pins_at, day: await dayOf(c), now: t,
    timers: teacher ? timers : Object.fromEntries(Object.entries(timers).filter(([id]) => pinnedTimers.has(id))),
    help: teacher ? { queue: await helpQueue(c) } : { mine: await helpMine(c, u.id) },
    checks: await checksFor(c, u, role),
    weather,
    agenda: await agendaFor(c, shown, t),
    ...(teacher ? { size: (await studentsOf(c)).length } : {}),
    ...(await stage5Live(c, u, role, shown)),
  };
}

/** Today's periods from each shown schedule's connected calendar, by widget id (services/dash-calendar.js). */
async function agendaFor(c, shown, t) {
  const out = {}, list = shown.filter(w => w.type === 'schedule' && w.s && w.s.cal);
  if (!list.length) return out;
  const tz = S.zoneOf(await S.getSchool(c.school_id)) || FALLBACK_TZ, day = await dayOf(c, t);
  for (const w of list) out[w.id] = await feedDay(c, w.s.cal, day, tz, cleanUrl, t);
  return out;
}

// ================================================================ stage 2: everyday widgets
/** The class's active students as everyone in class sees them: their Oomba name (display name), never the roster
 *  (real) name. Used by the picker, the help queue and who answered a check. */
export const studentsOf = async c => (await S.roster(c.id)).filter(r => r.role === 'student').map(r => ({ id: r.id, name: r.display_name }));
/** One of this teacher's widgets (any of their layouts for the class) of one of these types. */
async function teacherWidget(u, c, wid, types) {
  for (const l of await layoutsOf(c.id, u.id)) { const w = l.widgets.find(x => x.id === String(wid || '')); if (w && types.includes(w.type)) return w; }
  return null;
}

// ---------------------------------------------------------------- timers and stopwatches
// A teacher's timer is stored as a start time and a duration ({ mode, dur, base, start, on }), never a ticking value:
// every screen works out what is left from the server's clock (liveState.now), so they all agree.
// 'stopwatch' stays here for pins a student's browser still holds from before the two were combined.
export const TIMER_TYPES = ['timer', 'stopwatch'];
export const MAX_TIMER_MS = 3 * 3600e3;
/** A timer's state mode for its widget: 'down' (timer mode) or 'up' (stopwatch mode). */
export const timerMode = w => (w.type === 'stopwatch' || (w.s && w.s.mode === 'stopwatch') ? 'up' : 'down');
/** Forget these timers' runs (a timer switched mode). */
async function dropTimers(classId, ids) { return await tx(async () => await dropTimersLocked(classId, ids)); }
async function dropTimersLocked(classId, ids) {
  const all = json(await lockedTimers(classId), {});
  if (!ids.some(id => Object.hasOwn(all, id))) return;
  for (const id of ids) delete all[id];
  await q.run('UPDATE dash_class SET timers=? WHERE class_id=?', JSON.stringify(all), classId);
}
/** A countdown given a new length: back to full, still counting if it was (a finished one stops); m: the Starting
 *  minutes it now follows (the same as public/js/dash-widgets.js retime). */
export function retime(st, ms, t, m) {
  const going = !!st.on && !timerView(st, t).done;
  return { ...st, dur: ms, base: 0, start: going ? t : 0, on: going, m };
}
/** These countdowns' runs take their widget's new Starting minutes (only ones that have a run: others start from it). */
async function retimeTimers(classId, widgets, t = now()) { return await tx(async () => await retimeTimersLocked(classId, widgets, t)); }
async function retimeTimersLocked(classId, widgets, t) {
  const all = json(await lockedTimers(classId), {});
  let n = 0;
  for (const w of widgets) {
    const cur = all[w.id]; if (!cur || cur.mode !== 'down') continue;
    const m = w.s.minutes || 5;
    all[w.id] = retime(cur, Math.min(MAX_TIMER_MS, m * 60e3), t, m); n++;
  }
  if (n) await q.run('UPDATE dash_class SET timers=? WHERE class_id=?', JSON.stringify(all), classId);
}
/** What a timer shows at server time t: { elapsed, left (countdowns), done }. */
export function timerView(st, t = now()) {
  const elapsed = Math.max(0, (st.base || 0) + (st.on ? t - st.start : 0));
  if (st.mode !== 'down') return { elapsed, left: null, done: false };
  const left = Math.max(0, st.dur - elapsed);
  return { elapsed: Math.min(elapsed, st.dur), left, done: left === 0 };
}
export async function timerAction(u, c, wid, opts = {}, t = now()) { return await tx(async () => await timerActionLocked(u, c, wid, opts, t)); }
async function timerActionLocked(u, c, wid, { action, ms, run } = {}, t) {
  const w = await teacherWidget(u, c, wid, TIMER_TYPES); if (!w) return { error: 'notFound' };
  const all = json(await lockedTimers(c.id), {});
  const down = timerMode(w) === 'down';
  // A run of the other mode (the widget was switched) is never carried over: it starts from nothing.
  const cur = all[w.id] && all[w.id].mode === (down ? 'down' : 'up') ? all[w.id] : { mode: down ? 'down' : 'up', dur: down ? (w.s.minutes || 5) * 60e3 : 0, base: 0, start: 0, on: false };
  const v = timerView(cur, t);
  if (action === 'start') { if (!cur.on) { if (down && v.done) cur.base = 0; cur.start = t; cur.on = true; } }
  else if (action === 'pause') { if (cur.on) { cur.base = v.elapsed; cur.on = false; cur.start = 0; } }
  else if (action === 'reset') Object.assign(cur, { base: 0, on: false, start: 0 });
  else if (action === 'set' && down) {
    const n = Math.round(Number(ms));
    if (!Number.isFinite(n) || n < 1000 || n > MAX_TIMER_MS) return { error: 'timer' };
    // run: the time typed on the digits of a running timer keeps it running, from the new time.
    Object.assign(cur, run === true ? retime(cur, n, t, cur.m) : { dur: n, base: 0, on: false, start: 0 });
  } else return { error: 'timer' };
  // The Starting minutes this run follows: a screen that has newer minutes shows them before the server has them.
  if (down) cur.m = w.s.minutes || 5;
  // Keep only timers whose widget is still on one of the class's layouts.
  const ids = new Set((await q.all('SELECT widgets FROM dash_layouts WHERE class_id=?', c.id)).flatMap(r => json(r.widgets, []).map(x => x.id)));
  const next = Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id) && id !== w.id));
  next[w.id] = cur;
  await ensureClassRow(c.id);
  await q.run('UPDATE dash_class SET timers=? WHERE class_id=?', JSON.stringify(next), c.id);
  return { timer: cur, now: t };
}

// ---------------------------------------------------------------- the random student picker (teacher only)
async function pickerState(c) {
  const p = json((await classState(c.id)).picker, {});
  return p && p.day === (await dayOf(c)) ? { picked: [], away: [], last: null, ...p } : { day: await dayOf(c), picked: [], away: [], last: null };
}
/** The class's students (their Oomba names), who was picked this round and who is away today. */
export async function pickerView(c) {
  const p = await pickerState(c), kids = await studentsOf(c), here = new Set(kids.map(k => k.id));
  return { students: kids, picked: p.picked.filter(id => here.has(id)), away: p.away.filter(id => here.has(id)) };
}
export async function pickerAction(u, c, { action, user, on = true, norepeat = true } = {}) {
  const p = await pickerState(c), kids = await studentsOf(c);
  let pick = null;
  if (action === 'pick') {
    const away = new Set(p.away);
    let pool = kids.filter(k => !away.has(k.id));
    if (!pool.length) return { error: 'nobody' };
    if (norepeat) {
      const fresh = pool.filter(k => !p.picked.includes(k.id));
      if (!fresh.length) p.picked = [];   // everyone has had a turn: a new round
      else pool = fresh;
    }
    // Not the same student twice in a row when anyone else is left.
    if (pool.length > 1 && p.last) pool = pool.filter(k => k.id !== p.last);
    pick = pool[crypto.randomInt(pool.length)];
    if (!p.picked.includes(pick.id)) p.picked.push(pick.id);
    p.last = pick.id;
  } else if (action === 'away') {
    const k = kids.find(x => x.id === String(user || '')); if (!k) return { error: 'notFound' };
    p.away = p.away.filter(id => id !== k.id); if (on) p.away.push(k.id);
  } else if (action === 'reset') { p.picked = []; p.last = null; }
  else return { error: 'kind' };
  await ensureClassRow(c.id);
  await q.run('UPDATE dash_class SET picker=? WHERE class_id=?', JSON.stringify(p), c.id);
  return { ...(await pickerView(c)), ...(pick ? { pick } : {}) };
}

// ---------------------------------------------------------------- the help queue
// Students tap "I need help" or "I'm done" (fixed buttons, no text). The teacher sees the queue in order; a student
// sees only their own place. Today only.
export const HELP_KINDS = ['help', 'done'];
export async function helpQueue(c) {
  return await q.all(`SELECT h.user_id id, u.display_name name, h.kind, h.at FROM dash_help h JOIN users u ON u.id=h.user_id
    JOIN class_members m ON m.class_id=h.class_id AND m.user_id=h.user_id AND m.status='active' AND m.role='student'
    WHERE h.class_id=? AND h.day=? ORDER BY h.at, h.rowid`, c.id, await dayOf(c));
}
export async function helpMine(c, userId) {
  const list = await helpQueue(c), me = list.find(x => x.id === userId);
  if (!me) return null;
  return { kind: me.kind, ...(me.kind === 'help' ? { place: list.filter(x => x.kind === 'help').findIndex(x => x.id === userId) + 1 } : {}) };
}
export async function helpAsk(u, c, kind) {
  if (kind === 'cancel') { await q.run('DELETE FROM dash_help WHERE class_id=? AND user_id=?', c.id, u.id); return { mine: null }; }
  if (!HELP_KINDS.includes(kind)) return { error: 'kind' };
  const day = await dayOf(c), old = await q.get('SELECT kind, day FROM dash_help WHERE class_id=? AND user_id=?', c.id, u.id);
  if (!(old && old.kind === kind && old.day === day)) {
    await q.run(`INSERT INTO dash_help(class_id, user_id, kind, day, at) VALUES (?,?,?,?,?) ON CONFLICT(class_id, user_id) DO UPDATE SET kind=excluded.kind, day=excluded.day, at=excluded.at`, c.id, u.id, kind, day, now());
  }
  return { mine: await helpMine(c, u.id) };
}
/** The teacher: next (the first who needs help leaves the queue), remove one, or clear (help, done or both). */
export async function helpTeacher(u, c, { action, user, kind } = {}) {
  const day = await dayOf(c);
  if (action === 'next') {
    const first = (await helpQueue(c)).find(x => x.kind === 'help');
    if (first) await q.run('DELETE FROM dash_help WHERE class_id=? AND user_id=?', c.id, first.id);
    return { served: first ? { id: first.id, name: first.name } : null, queue: await helpQueue(c) };
  }
  if (action === 'remove') await q.run('DELETE FROM dash_help WHERE class_id=? AND user_id=?', c.id, String(user || ''));
  else if (action === 'clear') {
    if (HELP_KINDS.includes(kind)) await q.run('DELETE FROM dash_help WHERE class_id=? AND kind=?', c.id, kind);
    else await q.run('DELETE FROM dash_help WHERE class_id=?', c.id);
  } else return { error: 'kind' };
  await q.run('DELETE FROM dash_help WHERE class_id=? AND day<>?', c.id, day);
  return { queue: await helpQueue(c) };
}

// ---------------------------------------------------------------- quick checks (broadcast)
// The teacher sends a quick check; it reaches student screens as a push (banner and tray). Students answer with a tap:
// thumbs (up, sideways, down), fist to five (0-5), multiple choice (the teacher's options) or a 1-5 scale. No free
// text. The teacher sees totals live and, on their own tap, who answered what; students never see anyone else's
// answer; the projector shows totals only. Kept for the school day unless the teacher saves them. Never sent to an AI.
export const CHECK_KINDS = ['thumbs', 'fist', 'choice', 'scale'];
export const MAX_OPTIONS = 6;
const choicesOf = ch => (ch.kind === 'thumbs' ? 3 : ch.kind === 'fist' ? 6 : ch.kind === 'scale' ? 5 : ch.options.length);
const readCheck = r => (r ? { ...r, options: json(r.options, []) } : null);
const getCheck = async (c, id) => readCheck(await q.get('SELECT * FROM dash_checks WHERE id=? AND class_id=?', String(id || ''), c.id));
/** Unsaved checks from earlier days (and their answers) are gone. */
async function dropOldChecks(c) {
  const day = await dayOf(c);
  await q.run('DELETE FROM dash_answers WHERE check_id IN (SELECT id FROM dash_checks WHERE class_id=? AND day<>? AND saved_at IS NULL)', c.id, day);
  await q.run('DELETE FROM dash_checks WHERE class_id=? AND day<>? AND saved_at IS NULL', c.id, day);
}
export async function createCheck(u, c, { kind, question, options } = {}) {
  if (!CHECK_KINDS.includes(kind)) return { error: 'checkKind' };
  const opts = kind === 'choice' ? (Array.isArray(options) ? options : []).map(o => cleanText(o, 60)).filter(Boolean).slice(0, MAX_OPTIONS) : [];
  if (kind === 'choice' && opts.length < 2) return { error: 'checkOptions' };
  const day = await dayOf(c);
  if ((await q.get('SELECT COUNT(*) n FROM dash_pushes WHERE class_id=? AND day=?', c.id, day)).n >= MAX_PUSHES_A_DAY) return { error: 'tooManyPushes' };
  const id = uid(12), t = now(), text = cleanText(question, 120);
  await tx(async () => {
    await dropOldChecks(c);
    // One open check at a time: a new one ends the last (under the class's checks lock on every instance).
    await q.lock(`dash-checks:${c.id}`);
    for (const old of await q.all('SELECT id FROM dash_checks WHERE class_id=? AND ended_at IS NULL', c.id)) await endCheckRow(c, old.id, t);
    await q.run('INSERT INTO dash_checks(id, class_id, day, kind, question, options, by_id, created_at) VALUES (?,?,?,?,?,?,?,?)', id, c.id, day, kind, text, JSON.stringify(opts), u.id, t);
    await q.run("INSERT INTO dash_pushes(id, class_id, day, kind, ref, title, by_id, created_at) VALUES (?,?,?,'check',?,?,?,?)", uid(12), c.id, day, id, text, u.id, t);
  });
  await audit(u.id, 'dash.check', c.id, { check: id, kind });
  return { check: id };
}
async function endCheckRow(c, id, t = now()) {
  await q.run('UPDATE dash_checks SET ended_at=? WHERE id=? AND class_id=? AND ended_at IS NULL', t, id, c.id);
  await q.run("UPDATE dash_pushes SET ended_at=? WHERE class_id=? AND kind='check' AND ref=? AND ended_at IS NULL", t, c.id, id);
}
export async function endCheck(u, c, id) { const ch = await getCheck(c, id); if (!ch) return { error: 'notFound' }; await endCheckRow(c, ch.id); return { ok: true }; }
export async function saveCheck(u, c, id, saved = true) {
  const ch = await getCheck(c, id); if (!ch) return { error: 'notFound' };
  await q.run('UPDATE dash_checks SET saved_at=? WHERE id=?', saved ? now() : null, ch.id);
  return { ok: true };
}
/** A student's tap. Only on an open check of today, only a value the check has. */
export async function answerCheck(u, c, id, value) {
  const ch = await getCheck(c, id);
  if (!ch || ch.ended_at || ch.day !== (await dayOf(c))) return { error: 'checkClosed' };
  const v = Number(value);
  if (!Number.isInteger(v) || v < 0 || v >= choicesOf(ch)) return { error: 'checkValue' };
  await q.run('INSERT INTO dash_answers(check_id, user_id, value, at) VALUES (?,?,?,?) ON CONFLICT(check_id, user_id) DO UPDATE SET value=excluded.value, at=excluded.at', ch.id, u.id, v, now());
  return { mine: v };
}
/** Answers of current students only (one who left the class no longer counts). */
const answersOf = async (c, id) => await q.all(`SELECT a.user_id, a.value FROM dash_answers a JOIN class_members m ON m.class_id=? AND m.user_id=a.user_id AND m.status='active' AND m.role='student' WHERE a.check_id=?`, c.id, id);
const tallyOf = async (c, ch) => { const n = new Array(choicesOf(ch)).fill(0); const a = await answersOf(c, ch.id); for (const x of a) if (x.value < n.length) n[x.value]++; return { tally: n, n: a.length }; };
/** Teacher: today's checks (newest first) with totals, no names. Student: today's open checks with their own answer. */
export async function checksFor(c, u, role) {
  if (role === 'teacher') await dropOldChecks(c);
  const list = (await q.all('SELECT * FROM dash_checks WHERE class_id=? AND day=? ORDER BY created_at DESC, rowid DESC LIMIT 12', c.id, await dayOf(c))).map(readCheck);
  if (role === 'teacher') return await Promise.all(list.map(async ch => ({
    id: ch.id,
    kind: ch.kind,
    q: ch.question,
    options: ch.options,
    ...(await tallyOf(c, ch)),
    open: !ch.ended_at,
    saved: !!ch.saved_at,
    at: ch.created_at
  })));
  return await Promise.all(list.filter(ch => !ch.ended_at).map(async ch => {
    const mine = await q.get('SELECT value FROM dash_answers WHERE check_id=? AND user_id=?', ch.id, u.id);
    return { id: ch.id, kind: ch.kind, q: ch.question, options: ch.options, mine: mine ? mine.value : null, at: ch.created_at };
  }));
}
/** The teacher only: who answered what (Oomba names), and who hasn't answered yet. */
export async function checkNames(c, id) {
  const ch = await getCheck(c, id); if (!ch) return { error: 'notFound' };
  const kids = await studentsOf(c), byId = new Map(kids.map(k => [k.id, k.name]));
  const groups = Array.from({ length: choicesOf(ch) }, () => []);
  const answered = new Set();
  for (const a of await answersOf(c, ch.id)) if (groups[a.value] && byId.has(a.user_id)) { groups[a.value].push(byId.get(a.user_id)); answered.add(a.user_id); }
  return { groups, missing: kids.filter(k => !answered.has(k.id)).map(k => k.name) };
}
/** Checks the teacher saved (any day), newest first, totals only. */
export const savedChecks = async c => await Promise.all(
  (await q.all('SELECT * FROM dash_checks WHERE class_id=? AND saved_at IS NOT NULL ORDER BY created_at DESC LIMIT 40', c.id)).map(readCheck)
    .map(async ch => ({
    id: ch.id,
    kind: ch.kind,
    q: ch.question,
    options: ch.options,
    day: ch.day,
    ...(await tallyOf(c, ch))
  }))
);

// ---------------------------------------------------------------- weather (Open-Meteo, no key)
// The teacher types a city; the server looks it up (geocoding-api.open-meteo.com) and the widget keeps the place's name
// and coordinates. Never the browser's or a student's location. The server fetches the forecast (api.open-meteo.com),
// keeps it per place for WEATHER_MS, and a screen gets it with its live state. A failure or a slow answer is "resting".
export const WEATHER_MS = 20 * 60e3, RESTING_MS = 5 * 60e3, WEATHER_STALE_MS = 2 * 3600e3, MAX_PLACES_CACHED = 500;
let weatherTimeout = 6000;
let fetchFn = (...a) => fetch(...a);
/** Tests swap the network out (and back with no argument). */
export function _setWeatherFetch(f, timeoutMs = 6000) { fetchFn = f || ((...a) => fetch(...a)); weatherTimeout = timeoutMs; weatherCache.clear(); }
export const weatherCache = new Map();
export const placeKey = p => `${Number(p.lat).toFixed(2)},${Number(p.lon).toFixed(2)}`;
/** A WMO weather code -> the word group the widget shows (dash.w.weather.<group>). */
export function weatherGroup(code, day = true) {
  const n = Number(code);
  if (n === 0 || n === 1) return day ? 'clear' : 'clearNight';
  if (n === 2) return 'partly';
  if (n === 3) return 'cloudy';
  if (n === 45 || n === 48) return 'fog';
  if (n >= 51 && n <= 57) return 'drizzle';
  if ((n >= 61 && n <= 67) || (n >= 80 && n <= 82)) return 'rain';
  if ((n >= 71 && n <= 77) || n === 85 || n === 86) return 'snow';
  if (n >= 95) return 'storm';
  return 'cloudy';
}
async function getJson(url) {
  const res = await fetchFn(url, { signal: AbortSignal.timeout(weatherTimeout), headers: { accept: 'application/json' } });
  if (!res || !res.ok) throw new Error(`weather ${res ? res.status : 'no answer'}`);
  return res.json();
}
/** Fetch one place's weather now (temperatures in °C; the browser converts). Never throws. */
export async function refreshWeather(place, t = now()) {
  const p = cleanPlace(place); if (!p) return null;
  const key = placeKey(p), old = weatherCache.get(key);
  weatherCache.set(key, { ...(old || {}), pending: true, until: t + RESTING_MS });
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
    const j = await Promise.race([getJson(url), new Promise((_, bad) => setTimeout(() => bad(new Error('weather timeout')), weatherTimeout + 50).unref?.())]);
    const cur = j && j.current, d = j && j.daily;
    const temp = Number(cur && cur.temperature_2m);
    if (!Number.isFinite(temp)) throw new Error('weather: no temperature');
    const day = cur.is_day !== 0;
    const data = { t: temp, hi: Number(d && d.temperature_2m_max && d.temperature_2m_max[0]), lo: Number(d && d.temperature_2m_min && d.temperature_2m_min[0]), code: Number(cur.weather_code), day, group: weatherGroup(cur.weather_code, day), at: t };
    if (!Number.isFinite(data.hi)) data.hi = null; if (!Number.isFinite(data.lo)) data.lo = null;
    weatherCache.set(key, { data, until: t + WEATHER_MS, pending: false });
  } catch {
    // Keep a recent forecast through a short outage; otherwise the widget says "Weather is resting".
    const keep = old && old.data && t - old.data.at < WEATHER_STALE_MS ? old.data : null;
    weatherCache.set(key, { data: keep, resting: !keep, until: t + RESTING_MS, pending: false });
  }
  if (weatherCache.size > MAX_PLACES_CACHED) weatherCache.delete(weatherCache.keys().next().value);
  return weatherCache.get(key);
}
/** What a screen shows for a place right now: the cached forecast, { resting }, or { loading } while the first fetch
 *  runs. A stale entry is refreshed in the background (the live answer never waits for the network). */
export function weatherFor(place, t = now()) {
  const p = cleanPlace(place); if (!p) return { resting: true };
  const e = weatherCache.get(placeKey(p));
  if ((!e || e.until <= t) && !(e && e.pending)) refreshWeather(p, t).catch(() => {});
  const cur = weatherCache.get(placeKey(p));
  if (cur && cur.data) return cur.data;
  return cur && cur.resting ? { resting: true } : { loading: true };
}
/** The teacher types a city: up to 6 places (name, region, country and coordinates), or { error: 'resting' }. */
export async function findPlaces(text, lang = 'en') {
  const name = cleanText(text, 60);
  if (name.length < 2) return { places: [] };
  try {
    const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=6&language=${encodeURIComponent(String(lang).slice(0, 2))}&format=json`);
    const places = (j && Array.isArray(j.results) ? j.results : []).map(r => cleanPlace({ name: [r.name, r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude })).filter(Boolean);
    return { places };
  } catch { return { error: 'resting' }; }
}

// ---------------------------------------------------------------- QR codes
/** Where a QR widget's target goes, if it is still allowed: one of the class's approved links, the class's live game
 *  join, an open class lesson, or a game every student can open. -> { url, text (short, shown under the code), title }
 *  or null. An approved link's code holds the website's own https address, so a tablet or phone that isn't signed in
 *  opens it at once; the code is only made while the link is on the class's list (a removed link shows no code). The
 *  title is the name the teacher gave it ('' when it is only the host name, which the short text already shows). */
export async function qrTarget(c, target, origin) {
  const tg = cleanTarget(target); if (!tg) return null;
  const short = s => { const x = String(s).replace(/^https?:\/\//, '').replace(/\/$/, ''); return x.length > 48 ? `${x.slice(0, 47)}…` : x; };
  if (tg.kind === 'link') {
    const l = await getLink(c.id, tg.ref), url = l && cleanUrl(l.url); if (!url) return null;
    return { url, text: short(url), title: l.title === new URL(url).hostname ? '' : l.title };
  }
  if (tg.kind === 'live') { const room = liveRoom(c); if (!room) return null; const url = `${origin}/join#${room.code}`; return { url, text: short(url), title: room.title }; }
  if (tg.kind === 'lesson') { const cl = (await openLessons(c)).find(x => x.id === tg.ref); if (!cl) return null; const url = `${origin}/class/${c.id}/lessons/${cl.id}`; return { url, text: short(url), title: cl.title }; }
  if (tg.kind === 'game') { const g = await games.getGame(tg.ref); if (!(await pushableGame(c, g))) return null; const url = `${origin}/play/${g.slug}`; return { url, text: short(url), title: g.title }; }
  return null;
}

/** The QR widget's "A website" box: the address the teacher typed becomes one of the class's approved links (or the
 *  one already there: same address), audited and on the class's list like any other, and the widget's target.
 *  -> { link, target } or { error: 'url' | 'qrLong' | 'tooManyLinks' }. */
export async function qrWebsite(u, c, { url, title } = {}) {
  const href = webAddress(url); if (!href) return { error: 'url' };
  if (!fits(href, MAX_DASH_VERSION)) return { error: 'qrLong' };
  const r = await addLink(u, c, { url: href, title }); if (r.error) return r;
  return { link: r.link, target: { kind: 'link', ref: r.link.id } };
}

// ---------------------------------------------------------------- Oomba tiles
/** Tiles as a reader of the class sees them: only games every student can open and the class's open lessons. Titles
 *  and icons only: no prices, plans or upgrade words exist here. */
export async function resolveTiles(c, tiles) {
  const out = [];
  for (const x of cleanTiles(tiles)) {
    if (x.kind === 'game') { const g = await games.getGame(x.ref); if (await pushableGame(c, g)) out.push({ kind: 'game', ref: g.id, title: g.title, icon: g.icon || '🎮', href: `/play/${g.slug}` }); }
    else { const cl = (await openLessons(c)).find(l => l.id === x.ref); if (cl) out.push({ kind: 'lesson', ref: cl.id, title: cl.title, icon: '📚', href: `/class/${c.id}/lessons/${cl.id}` }); }
  }
  return out;
}

/** Stage 4, "Practice it": for each teaching tool, the official games that practise it and that every student of the
 *  class can open (PRACTICE), at most two: { tool: [{ title, icon, href }] }. Tools without one are left out. */
export async function practiceFor(c) {
  const out = {}, seen = new Map();
  for (const [tool, slugs] of Object.entries(PRACTICE)) {
    const list = [];
    for (const slug of slugs) {
      if (!seen.has(slug)) { const g = await games.getGameBySlug(slug); seen.set(slug, g && (await isOfficial(g)) && !gameHidden(g) && (await pushableGame(c, g)) ? { title: g.title, icon: g.icon || '🎮', href: `/play/${g.slug}` } : null); }
      if (seen.get(slug)) list.push(seen.get(slug));
    }
    if (list.length) out[tool] = list.slice(0, 2);
  }
  return out;
}

// ---------------------------------------------------------------- background pictures
// Files in the blobstore (services/blobstore.js) as dash-pictures/<id>.jpg (a picture), .pdf (a Class Board PDF) and
// .file (a Hub file); on the disk, <dataDir>/dash-pictures/<id>.*. Saved and read through the blobstore only (any
// backend: plan PR 2a), so the save functions are async.
export const picKey = id => `dash-pictures/${blob.part(id)}.jpg`;
export const pdfKey = id => `dash-pictures/${blob.part(id)}.pdf`;
export const hubKey = id => `dash-pictures/${blob.part(id)}.file`;
/** A background is shown big, so it may be larger than a profile photo; the browser makes it at most 1600 wide. */
export const PIC_LIMITS = { maxBytes: 900 * 1024, maxSide: 2000 };
export const PICS_KEPT = 4;
/** Stage 3: pictures a teacher shows in a Picture widget (use 'show'), kept apart from backgrounds (use 'bg'). */
export const SHOW_PICS_KEPT = 12;
/** Store a picture: the profile photo's file checks (JPEG only, size, metadata removed). Never sent to an AI or anywhere
 *  else. use: 'bg' (a background, anyone on the screen) or 'show' (a Picture widget, the class's teacher only: the route
 *  checks). Keeps the newest PICS_KEPT backgrounds / SHOW_PICS_KEPT shown pictures per person per class.
 *  -> Promise<{ id }> (the file is stored before its row, as before; a bad file rejects with PhotoError) */
export async function savePicture(u, c, bytes, { use = 'bg' } = {}) {
  const clean = cleanJpeg(bytes, PIC_LIMITS);
  const id = uid(16), kind = use === 'show' ? 'show' : 'bg';
  await blob.put(picKey(id), clean, { type: 'image/jpeg' });
  await q.run('INSERT INTO dash_pictures(id, owner_id, class_id, bytes, created_at, use) VALUES (?,?,?,?,?,?)', id, u.id, c.id, clean.length, now(), kind);
  const old = (await q.all('SELECT id FROM dash_pictures WHERE owner_id=? AND class_id=? AND use=? ORDER BY created_at DESC, rowid DESC', u.id, c.id, kind)).slice(kind === 'show' ? SHOW_PICS_KEPT : PICS_KEPT);
  for (const p of old) await dropPicture(p.id);
  await audit(u.id, 'dash.picture', c.id, { picture: id, bytes: clean.length, use: kind });
  return { id };
}
export async function dropPicture(id) {
  // Whichever of the three it is (the others are not there): best effort, as a file already gone is fine.
  for (const k of [picKey(id), pdfKey(id), hubKey(id)]) blob.discard(k);
  await q.run('DELETE FROM dash_pictures WHERE id=?', id);
  // A screen that used it goes back to the plain background.
  const plain = JSON.stringify(DEFAULT_BG), mine = JSON.stringify({ kind: 'pic', id });
  await q.run('UPDATE dash_layouts SET bg=? WHERE bg=?', plain, mine);
  await q.run('UPDATE dash_students SET bg=? WHERE bg=?', plain, mine);
}
/** Who can fetch a picture: its owner, and the teachers of the class it was added for while the owner is still in that
 *  class. Stage 3: also the class's students, for a picture its teacher shows in a Picture widget pinned on student
 *  screens right now (with its description). Nobody else: not another class's students or teacher, not a school admin,
 *  not a visitor; never a background picture to a student. */
export async function canSeePicture(viewer, pic) {
  if (!viewer || !pic || viewer.is_guest || pic.use === 'pdf') return false;
  if (viewer.id === pic.owner_id) return true;
  const c = await S.getClass(pic.class_id);
  if (!c) return false;
  if ((await S.teaches(viewer, c.id)) && ['teacher', 'admin'].includes(await S.roleIn(viewer, c.school_id)) && !!(await S.classMember(c.id, pic.owner_id))) return true;
  return pic.use === 'show' && (await isStudent(viewer, c)) && (await isTeacher(await getUserLite(pic.owner_id), c)) && (await pinsOf(c.id)).some(w => w.type === 'picture' && w.s && w.s.pic === pic.id && w.s.alt);
}
const getUserLite = async id => (await q.get('SELECT * FROM users WHERE id=?', id)) || null;
export const getPicture = async id => (await q.get('SELECT * FROM dash_pictures WHERE id=?', String(id || ''))) || null;
/** The class's students' background pictures in use, for its teacher to see and take down. */
export const studentPictures = async c => await q.all(`SELECT p.id, p.owner_id, p.created_at, u.display_name, sm.roster_name FROM dash_students d
    JOIN dash_pictures p ON p.id=${sql.jsonText('d.bg', 'id')} AND ${sql.jsonText('d.bg', 'kind')}='pic' AND p.owner_id=d.user_id AND p.class_id=d.class_id
    JOIN users u ON u.id=d.user_id JOIN class_members m ON m.class_id=d.class_id AND m.user_id=d.user_id AND m.status='active' AND m.role='student'
    LEFT JOIN school_members sm ON sm.school_id=? AND sm.user_id=d.user_id
    WHERE d.class_id=? ORDER BY p.created_at DESC`, c.school_id, c.id);
/** The owner, or a teacher of the class for a student's picture, takes a picture down. */
export async function removePicture(u, c, id) {
  const p = await getPicture(id);
  if (!p || p.class_id !== c.id || !(p.owner_id === u.id || ((await isTeacher(u, c)) && (await canSeePicture(u, p))))) return { error: 'notFound' };
  await dropPicture(p.id);
  await audit(u.id, 'dash.picture_removed', c.id, { picture: p.id, owner: p.owner_id });
  return { ok: true };
}
export { PhotoError };

// ---------------------------------------------------------------- PDFs (Class Board parity: the PDF widget)
// A PDF a teacher uploads for a PDF widget: a row in dash_pictures with use 'pdf' (so account and school deletion take
// it with the pictures) and the file <dataDir>/dash-pictures/<id>.pdf. Only its owner, while still the class's teacher,
// can fetch it: never another teacher (a co-teacher of the class included), never a student or a school admin. Never
// sent to an AI or anywhere else, never shown on a student screen (the widget is TEACHER_ONLY). The page being shown
// is not stored: nothing about a PDF is kept but the file itself.
/** A file a teacher opened in the Hub (services/hub-files.js): <id>.file, whatever its kind. */
export const PDF_MAX_BYTES = 10 * 1024 * 1024;
export const PDFS_KEPT = 12;
export class PdfError extends Error { constructor(code, status = 400) { super(code); this.code = code; this.status = status; } }
/** Is this a PDF file? Its header ("%PDF-1.x", which may follow a few bytes of junk: at most 1024, as readers allow). */
export const isPdf = bytes => Buffer.isBuffer(bytes) && bytes.length > 8 && bytes.subarray(0, 1024).includes(Buffer.from('%PDF-'));
/** Store a teacher's PDF for this class (the route checks it is the class's teacher). Keeps the newest PDFS_KEPT per
 *  teacher per class (an older one still on a widget shows "This PDF is gone"). -> Promise<{ id }> (PdfError rejects) */
export async function savePdf(u, c, bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw new PdfError('badType');
  if (bytes.length > PDF_MAX_BYTES) throw new PdfError('tooBig', 413);
  if (!isPdf(bytes)) throw new PdfError('badType');
  const id = uid(16);
  await blob.put(pdfKey(id), bytes, { type: 'application/pdf' });
  await q.run("INSERT INTO dash_pictures(id, owner_id, class_id, bytes, created_at, use) VALUES (?,?,?,?,?,'pdf')", id, u.id, c.id, bytes.length, now());
  const old = (await q.all("SELECT id FROM dash_pictures WHERE owner_id=? AND class_id=? AND use='pdf' ORDER BY created_at DESC, rowid DESC", u.id, c.id)).slice(PDFS_KEPT);
  for (const p of old) await dropPicture(p.id);
  await audit(u.id, 'dash.pdf', c.id, { pdf: id, bytes: bytes.length });
  return { id };
}
/** Who can fetch a PDF: its owner, while still the teacher of the class it was uploaded for. Nobody else. */
export async function canSeePdf(viewer, pic) {
  if (!viewer || !pic || pic.use !== 'pdf' || viewer.is_guest || viewer.id !== pic.owner_id) return false;
  const c = await S.getClass(pic.class_id);
  return !!c && (await isTeacher(viewer, c));
}

// ================================================================ stage 5 (docs/decisions.md "Classroom dashboards, stage 5")
/** What stage 5's widgets on this screen need from the server, and nothing more: the hall pass (the teacher: today's
 *  requests and who is out; a student: only their own pass), class jobs (the names in order, in the class only), points
 *  for each student (the teacher: everyone's; a student: their own and the class's total, never a ranking) and the mood
 *  check-in (the teacher: the counts; a student: their own). */
async function stage5Live(c, u, role, shown) {
  const teacher = role === 'teacher', has = type => shown.some(w => w.type === type), out = {};
  if (has('hallpass')) out.pass = teacher ? { list: await passList(c) } : { mine: await passMine(c, u.id) };
  const jobs = shown.filter(w => w.type === 'jobs');
  if (jobs.length) {
    const kids = await studentsOf(c);
    out.crew = Object.fromEntries(jobs.map(w => [w.id, crewPeople(kids, w.s && w.s.crew).map(k => (teacher ? k : { name: k.name }))]));
  }
  if (shown.some(w => w.type === 'score' && w.s && w.s.mode === 'students')) out.points = teacher ? await pointsAll(c, u) : await pointsMine(c, u.id);
  if (has('mood')) out.mood = teacher ? await moodCounts(c) : { mine: await moodMine(c, u.id) };
  return out;
}

// ---------------------------------------------------------------- hall pass
// A student asks for a pass to one of the places the teacher offers (fixed buttons, no text). The teacher approves or
// declines; an approved pass shows who is out and since when. One out at a time, if the teacher wants. A student sees
// only their own pass. Rows are for today only: yesterday's go whenever the class's passes are read, and a pass ends
// (its row goes) when the student is back.
export const PASS_STATES = ['asked', 'out', 'declined'];
/** The hall pass widget students see (the first one pinned), or null: no pinned pass, no asking. */
const pinnedPass = async c => (await pinsOf(c.id)).find(w => w.type === 'hallpass') || null;
/** The pass settings the teacher works with: the pinned one, else the one on their screen, else the defaults. */
async function passSettings(u, c) {
  const w = (await pinnedPass(c)) || (((await currentLayout(u, c)) || {}).widgets || []).find(x => x.type === 'hallpass');
  return w ? cleanSettings(widgetType('hallpass'), w.s) : cleanSettings(widgetType('hallpass'), {});
}
/** Today only: older passes are gone (any class, after 36 hours, too: a class nobody opens keeps nothing). */
async function dropOldPasses(c) {
  await q.run('DELETE FROM dash_passes WHERE class_id=? AND day<>?', c.id, await dayOf(c));
  await q.run('DELETE FROM dash_passes WHERE asked_at<?', now() - 36 * 3600e3);
}
export async function passList(c) {
  await dropOldPasses(c);
  return (await q.all(`SELECT p.id, p.user_id uid, u.display_name name, p.place, p.state, p.asked_at, p.out_at FROM dash_passes p JOIN users u ON u.id=p.user_id
    JOIN class_members m ON m.class_id=p.class_id AND m.user_id=p.user_id AND m.status='active' AND m.role='student'
    WHERE p.class_id=? AND p.state IN ('asked','out') ORDER BY p.asked_at, p.rowid`, c.id))
    .map(r => ({ id: r.id, name: r.name, place: r.place, state: r.state, at: r.state === 'out' ? r.out_at : r.asked_at }));
}
export async function passMine(c, userId) {
  await dropOldPasses(c);
  const r = await q.get('SELECT id, place, state, asked_at, out_at FROM dash_passes WHERE class_id=? AND user_id=?', c.id, userId);
  return r ? { place: r.place, state: r.state, at: r.state === 'out' ? r.out_at : r.asked_at } : null;
}
/** A student: ask (place), cancel a request, say they're back, or dismiss "not right now". */
export async function passStudent(u, c, { action, place } = {}) {
  await dropOldPasses(c);
  const mine = await q.get('SELECT * FROM dash_passes WHERE class_id=? AND user_id=?', c.id, u.id);
  if (action === 'ask') {
    const w = await pinnedPass(c); if (!w) return { error: 'noPass' };
    const s = cleanSettings(widgetType('hallpass'), w.s);
    if (!s.places.includes(place)) return { error: 'passPlace' };
    if (mine && mine.state === 'out') return { error: 'passOut' };
    await q.run(`INSERT INTO dash_passes(id, class_id, user_id, place, day, state, asked_at, out_at) VALUES (?,?,?,?,?,'asked',?,NULL)
      ON CONFLICT(class_id, user_id) DO UPDATE SET id=excluded.id, place=excluded.place, day=excluded.day, state='asked', asked_at=excluded.asked_at, out_at=NULL`, uid(12), c.id, u.id, place, await dayOf(c), now());
  } else if (action === 'cancel' || action === 'back' || action === 'ok') {
    if (mine) await q.run('DELETE FROM dash_passes WHERE class_id=? AND user_id=?', c.id, u.id);
  } else return { error: 'kind' };
  return { mine: await passMine(c, u.id) };
}
/** The teacher: approve or decline a request, mark someone back, or clear today's passes. */
export async function passTeacher(u, c, { action, pass } = {}) {
  await dropOldPasses(c);
  const p = await q.get('SELECT * FROM dash_passes WHERE id=? AND class_id=?', String(pass || ''), c.id);
  if (action === 'clear') await q.run('DELETE FROM dash_passes WHERE class_id=?', c.id);
  else if (!p) return { error: 'notFound' };
  else if (action === 'approve') {
    if (p.state !== 'asked') return { error: 'notFound' };
    // One out at a time: checked and sent under the class's pass lock, in one transaction (race audit).
    const oneOut = (await passSettings(u, c)).oneOut;
    const no = await tx(async () => {
      await q.lock(`dash-pass:${c.id}`);
      if (oneOut && (await q.get("SELECT 1 FROM dash_passes WHERE class_id=? AND state='out'", c.id))) return { error: 'oneOut' };
      if (!(await q.run("UPDATE dash_passes SET state='out', out_at=? WHERE id=? AND state='asked'", now(), p.id)).changes) return { error: 'notFound' };
      return null;
    });
    if (no) return no;
  } else if (action === 'decline') {
    if (p.state !== 'asked') return { error: 'notFound' };
    await q.run("UPDATE dash_passes SET state='declined' WHERE id=?", p.id);
  } else if (action === 'back') await q.run('DELETE FROM dash_passes WHERE id=?', p.id);
  else return { error: 'kind' };
  return { list: await passList(c) };
}

// ---------------------------------------------------------------- class jobs
/** The class's students in job order: the saved order (ids still in the class), then anyone new, by Oomba name. */
export function crewPeople(kids, crew) {
  const order = cleanCrew(crew).order, byId = new Map(kids.map(k => [k.id, k]));
  const first = order.filter(id => byId.has(id)).map(id => byId.get(id));
  const seen = new Set(first.map(k => k.id));
  const rest = kids.filter(k => !seen.has(k.id)).sort((a, b) => String(a.name).localeCompare(String(b.name)) || (a.id < b.id ? -1 : 1));
  return [...first, ...rest];
}
/** Who does job i this week: people in order, turned by shift. More jobs than people: the rest are open; more people
 *  than jobs: the rest get a turn as the chart turns. -> one person (or null) per job. */
export function jobAssign(jobCount, people, shift = 0) {
  const n = people.length;
  return Array.from({ length: jobCount }, (_, i) => (i < n ? people[((i + shift) % n + n) % n] : null));
}

// ---------------------------------------------------------------- points for each student (positive only)
// The teacher gives a point with a reason from a fixed list, to one student or to the whole class (one point for the
// class, kept as the class's own tally: never one point per student). There is no minus: a point given by mistake can be
// taken back (Undo takes back the latest matching award), never below zero. Each award is remembered (who gave it, the
// student or the class, the reason, when) for the Recent lists. A student sees only their own points and the class's;
// nobody sees a ranking. docs/decisions.md "Dashboard points: reasons, whole-class points, the student's view and
// Google Classroom".
export const MAX_POINTS = 9999;
/** Awards are remembered for a year, and at most this many per class (the oldest go first). */
export const POINT_HISTORY_DAYS = 365;
export const POINT_HISTORY_MAX = 2000;
/** How many recent awards each list shows. */
export const POINT_RECENT = 6;
const pointRows = async c => await q.all(`SELECT p.user_id, p.reason, p.n FROM dash_points p JOIN class_members m ON m.class_id=p.class_id AND m.user_id=p.user_id AND m.status='active' AND m.role='student'
  WHERE p.class_id=? AND p.n>0`, c.id);
/** The whole class's points: { n, r: { reason: n } }. */
export async function classPoints(c) {
  const rows = await q.all('SELECT reason, n FROM dash_class_points WHERE class_id=? AND n>0', c.id);
  return { n: rows.reduce((a, b) => a + b.n, 0), r: Object.fromEntries(rows.map(x => [x.reason, x.n])) };
}
/** The latest awards: the whole class's (user null) or one student's; who: true adds the student's name (the teacher's
 *  list only). Awards of students who left the class are not listed. */
async function recentAwards(c, { user, cls = false, n = POINT_RECENT, names = null } = {}) {
  const rows = cls
    ? await q.all('SELECT id, user_id, reason, at, gc FROM dash_point_awards WHERE class_id=? AND user_id IS NULL ORDER BY at DESC, rowid DESC LIMIT ?', c.id, n)
    : user ? await q.all('SELECT id, user_id, reason, at, gc FROM dash_point_awards WHERE class_id=? AND user_id=? ORDER BY at DESC, rowid DESC LIMIT ?', c.id, user, n)
      : await q.all('SELECT id, user_id, reason, at, gc FROM dash_point_awards WHERE class_id=? ORDER BY at DESC, rowid DESC LIMIT ?', c.id, n * 3);
  const out = [];
  for (const r of rows) {
    if (names && r.user_id && !names.has(r.user_id)) continue;
    out.push(names ? { id: r.id, user: r.user_id || null, name: r.user_id ? names.get(r.user_id) : null, reason: r.reason, at: r.at, gc: r.gc ? r.gc.split(':')[0] : '' } : { reason: r.reason, at: r.at });
    if (out.length >= n) break;
  }
  return out;
}
/** The teacher's view: every student in name order (never ranked), the students' total, the class's own points, the
 *  latest awards and the Google Classroom switch (gcState). */
export async function pointsAll(c, u = null) {
  const rows = await pointRows(c), by = new Map();
  for (const r of rows) { const x = by.get(r.user_id) || { n: 0, r: {} }; x.n += r.n; x.r[r.reason] = r.n; by.set(r.user_id, x); }
  const kids = await studentsOf(c);
  const list = kids.map(k => ({ id: k.id, name: k.name, n: (by.get(k.id) || {}).n || 0, r: (by.get(k.id) || {}).r || {} }));
  return { list, total: list.reduce((a, b) => a + b.n, 0), cls: await classPoints(c), recent: await recentAwards(c, { names: new Map(kids.map(k => [k.id, k.name])) }), gc: await gcState(u, c), goal: await goalView(c) };
}
/** A student's view: their own points (by reason, and their latest awards) and the class's (its points, its latest
 *  awards, and the students' total). Never another student's name, id or points. */
export async function pointsMine(c, userId) {
  const rows = await pointRows(c), mine = rows.filter(r => r.user_id === userId);
  return { mine: mine.reduce((a, b) => a + b.n, 0), r: Object.fromEntries(mine.map(r => [r.reason, r.n])), total: rows.reduce((a, b) => a + b.n, 0),
    cls: await classPoints(c), recent: await recentAwards(c, { user: userId }), classRecent: await recentAwards(c, { cls: true }), goal: await goalView(c) };
}
/** Has this class any points at all (a student's, the class's, or an award still remembered)? */
export const hasPoints = async c => !!((await q.get('SELECT 1 FROM dash_points WHERE class_id=? AND n>0 LIMIT 1', c.id)) || (await q.get('SELECT 1 FROM dash_class_points WHERE class_id=? AND n>0 LIMIT 1', c.id))
  || (await q.get('SELECT 1 FROM dash_point_awards WHERE class_id=? LIMIT 1', c.id)));
const trimHistory = async c => {
  await q.run('DELETE FROM dash_point_awards WHERE class_id=? AND at<?', c.id, now() - POINT_HISTORY_DAYS * 86400e3);
  await q.run('DELETE FROM dash_point_awards WHERE class_id=? AND id NOT IN (SELECT id FROM dash_point_awards WHERE class_id=? ORDER BY at DESC, rowid DESC LIMIT ?)', c.id, c.id, POINT_HISTORY_MAX);
};
/**
 * award: one point for a reason, to one student (user: their id) or to the whole class (user 'class'; 'all', what the
 * first version sent for "everyone", means the class too); undo: take back the latest such award (never below zero);
 * reset: every count back to zero and the remembered awards gone (a fresh start: students no longer see the old ones).
 * -> the teacher's view, and for an award or undo the award ({ id, user, reason, gcId }) for services/gclassroom.js.
 */
export async function pointsAction(u, c, { action, user, reason } = {}) {
  if (action === 'reset') {
    await tx(async () => { for (const t of ['dash_points', 'dash_class_points', 'dash_point_awards']) await q.run(`DELETE FROM ${t} WHERE class_id=?`, c.id); });
    // The goal's count goes back to zero with the points it counted.
    const g = await goalOf(c); if (g) await saveGoal(c, { ...g, base: 0 });
    return await pointsAll(c, u);
  }
  if (!['award', 'undo'].includes(action)) return { error: 'kind' };
  const why = pointReason(reason);
  if (!why) return { error: 'reason' };
  const cls = user === 'class' || user === 'all';
  const kid = cls ? null : (await studentsOf(c)).find(k => k.id === String(user || ''));
  if (!cls && !kid) return { error: 'notFound' };
  if (cls && !(await studentsOf(c)).length) return { error: 'nobody' };
  const who = kid ? kid.id : null;
  let award = null;
  await tx(async () => {
    if (action === 'award') {
      if (kid) await q.run(`INSERT INTO dash_points(class_id, user_id, reason, n, at) VALUES (?,?,?,1,?)
        ON CONFLICT(class_id, user_id, reason) DO UPDATE SET n=MIN(?, dash_points.n+1), at=excluded.at`, c.id, kid.id, why, now(), MAX_POINTS);
      else await q.run(`INSERT INTO dash_class_points(class_id, reason, n, at) VALUES (?,?,1,?)
        ON CONFLICT(class_id, reason) DO UPDATE SET n=MIN(?, dash_class_points.n+1), at=excluded.at`, c.id, why, now(), MAX_POINTS);
      award = { id: uid(16), user: who, reason: why };
      await q.run('INSERT INTO dash_point_awards(id, class_id, user_id, reason, by_id, at) VALUES (?,?,?,?,?,?)', award.id, c.id, who, why, u ? u.id : null, now());
      await trimHistory(c);
    } else {
      if (kid) await q.run('UPDATE dash_points SET n=MAX(0, n-1) WHERE class_id=? AND user_id=? AND reason=?', c.id, kid.id, why);
      else await q.run('UPDATE dash_class_points SET n=MAX(0, n-1) WHERE class_id=? AND reason=?', c.id, why);
      // The latest matching award goes (a count stored before awards were remembered has none: only the count drops).
      const last = await q.get(`SELECT id, gc_id FROM dash_point_awards WHERE class_id=? AND reason=? AND ${kid ? 'user_id=?' : 'user_id IS NULL'} ORDER BY at DESC, rowid DESC LIMIT 1`, ...(kid ? [c.id, why, kid.id] : [c.id, why]));
      if (last) { await q.run('DELETE FROM dash_point_awards WHERE id=?', last.id); award = { id: last.id, user: who, reason: why, gcId: last.gc_id || '' }; }
    }
    await q.run('DELETE FROM dash_points WHERE class_id=? AND n<=0', c.id);
    await q.run('DELETE FROM dash_class_points WHERE class_id=? AND n<=0', c.id);
  });
  return { ...(await pointsAll(c, u)), award };
}

// ---- the class goal (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)")
// One optional goal per class on the points widget: a short reward ("a movie afternoon") and a number of whole-class
// points to reach. A new goal starts at zero and counts the whole-class points earned since it was set (base: the
// class's whole-class points then), never the students' own points; it says "since <day>", so it never looks like it
// disagrees with the widget's "Whole-class points" total. Changing only its reward or target keeps the count; a goal set
// after one was cleared or reached starts at zero again; Start again sets it to zero. The teacher sets, changes, marks reached or clears it; students see it on Home and
// the projector shows it in the widget. The name goes through the site's text filter and never carries a student's name.
export const GOAL_NAME_MAX = 40;
export const GOAL_TARGET_MAX = 999;
const goalOf = async c => { try { const g = JSON.parse(((await q.get('SELECT goal FROM dash_class WHERE class_id=?', c.id)) || {}).goal || 'null'); return g && g.name && g.target ? g : null; } catch { return null; } };
/** The goal as stored (for the chat's Undo), and putting one back exactly. */
export const goalRaw = async c => await goalOf(c);
export const restoreGoal = async (c, g) => await saveGoal(c, g && g.name && g.target ? g : null);
const saveGoal = async (c, g) => await q.run(`INSERT INTO dash_class(class_id, goal) VALUES (?,?) ON CONFLICT(class_id) DO UPDATE SET goal=excluded.goal`, c.id, g ? JSON.stringify(g) : '');
/** What everyone sees of the goal: null, or { name, target, n (whole-class points since it was set, at most target),
 *  since (when it was set), reached }. */
export async function goalView(c) {
  const g = await goalOf(c); if (!g) return null;
  const n = Math.max(0, (await classPoints(c)).n - (g.base || 0));
  return { name: g.name, target: g.target, n: Math.min(n, g.target), since: g.at || 0, reached: !!g.reached || n >= g.target };
}
/** Does this text name one of the class's students (their Oomba name or a word of their roster name)? */
async function namesStudent(c, text) {
  const words = new Set(String(text).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const low = String(text).toLowerCase();
  return (await S.roster(c.id)).filter(r => r.role === 'student').some(r => {
    const shown = String(r.display_name || '').toLowerCase().trim();
    if (shown && shown.length >= 3 && low.includes(shown)) return true;
    return String(r.roster_name || r.real_name || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).some(w => w.length >= 3 && words.has(w));
  });
}
/**
 * The teacher: action set ({ name, target }: a new goal, counting from zero; or a change to the reward or target of
 * the one there, which keeps its count; a goal already reached is replaced by a new one), reached (mark it reached), clear. -> the teacher's view, or { error: 'goalName' | 'goalTarget' |
 * 'goalNone' | 'kind' }.
 */
export async function goalAction(u, c, { action, name, target } = {}) {
  const g = await goalOf(c);
  if (action === 'clear') { await saveGoal(c, null); await audit(u ? u.id : null, 'dash.goal', c.id, { action }); return await pointsAll(c, u); }
  if (action === 'reached') {
    if (!g) return { error: 'goalNone' };
    await saveGoal(c, { ...g, reached: now() }); await audit(u ? u.id : null, 'dash.goal', c.id, { action }); return await pointsAll(c, u);
  }
  if (action !== 'set') return { error: 'kind' };
  const clean = TF.cleanText(String(name ?? '').replace(/\s+/g, ' '), GOAL_NAME_MAX);
  // (a chat's "[student 1]" placeholder is a student too)
  if (!clean.ok || !clean.value || /\[\s*student/i.test(clean.value) || (await namesStudent(c, clean.value))) return { error: 'goalName' };
  const n = Number(target);
  if (!Number.isInteger(n) || n < 1 || n > GOAL_TARGET_MAX) return { error: 'goalTarget' };
  const cur = await goalView(c), fresh = !g || !cur || cur.reached;
  await saveGoal(c, fresh ? { name: clean.value, target: n, base: (await classPoints(c)).n, at: now(), reached: 0 } : { ...g, name: clean.value, target: n });
  await audit(u ? u.id : null, 'dash.goal', c.id, { action, target: n });
  return await pointsAll(c, u);
}

// ---- a student's points by time period (Home's My points: This week, This month, This school year, All time)
export const POINT_PERIODS = ['week', 'month', 'year', 'all'];
/** The school year starts on 1 August where the class's school is (there is no term in the app; awards are kept a year). */
export const SCHOOL_YEAR_MONTH = 8;
const shiftDay = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** The first day (YYYY-MM-DD, the school's own calendar) of a period that holds day: week from Monday. */
export function periodStart(period, day) {
  if (period === 'week') { const wd = new Date(`${day}T00:00:00Z`).getUTCDay(); return shiftDay(day, -((wd + 6) % 7)); }
  if (period === 'month') return `${day.slice(0, 7)}-01`;
  if (period === 'year') { const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7)); return `${m >= SCHOOL_YEAR_MONTH ? y : y - 1}-${String(SCHOOL_YEAR_MONTH).padStart(2, '0')}-01`; }
  return '';
}
/** How many of a student's own awards Home lists (repeats of one reason on one day are one row: "Teamwork ×3"). */
export const PERIOD_RECENT = 5;
/**
 * A student's points in one period (Home's My points): { period, n: their OWN points (awards to them), cls: the points the
 * whole class earned together, recent: their own awards, newest first, a reason given more than once on one day as one
 * row [{ reason, day, at, count }] (at most PERIOD_RECENT) }. All time is the kept counts (pointsMine); the other periods
 * count the remembered awards (a year of them). Never another student's points.
 */
export async function pointsPeriod(c, userId, period = 'week', t = now()) {
  const p = POINT_PERIODS.includes(period) ? period : 'week';
  const from = p === 'all' ? '' : periodStart(p, await dayOf(c, t));
  const rows = (await Promise.all(
    (await q.all('SELECT user_id, reason, at FROM dash_point_awards WHERE class_id=? AND (user_id=? OR user_id IS NULL) AND at>=? ORDER BY at DESC, rowid DESC',
      c.id, userId, t - 400 * 864e5)).map(async r => ({
      ...r,
      day: await dayOf(c, r.at)
    }))
  )).filter(r => !from || r.day >= from);
  const own = rows.filter(r => r.user_id), recent = [];
  for (const r of own) {
    const same = recent.find(x => x.reason === r.reason && x.day === r.day);
    if (same) same.count++; else if (recent.length < PERIOD_RECENT) recent.push({ reason: r.reason, day: r.day, at: r.at, count: 1 });
  }
  if (p === 'all') { const m = await pointsMine(c, userId); return { period: p, n: m.mine, cls: m.cls.n, recent }; }
  return { period: p, n: own.length, cls: rows.length - own.length, recent };
}

// ---- points to Google Classroom
/** Is "Also post to Google Classroom" on for this class? (off by default; one switch per class, kept on dash_class) */
export const pointsGcOn = async c => !!((await q.get('SELECT points_gc FROM dash_class WHERE class_id=?', c.id)) || {}).points_gc;
/** What the teacher's points widget shows about Google Classroom: nothing (show false) unless Classroom is set up on
 *  this site and the class is linked to a course. ready: this teacher may post announcements there now; allow: where
 *  to connect again or allow announcements (the class's Google Classroom page) when not. */
export async function gcState(u, c) {
  if (!u || !GC.enabled() || !(await GC.mayConnect(u)) || !(await GC.linkOf(c.id))) return { show: false };
  const st = await GC.connectionState(u.id), ready = st === 'ok' && (await GC.can(u.id, 'announce'));
  return { show: true, on: await pointsGcOn(c), ready, why: ready ? '' : st === 'ok' ? 'needsScope' : st === 'none' ? 'notConnected' : 'reconnect', allow: `/class/${c.id}/google-classroom#gc-announce` };
}
/** The switch, for this class. -> the teacher's view */
export async function setPointsGc(u, c, on) {
  await q.run('INSERT INTO dash_class(class_id, points_gc) VALUES (?,?) ON CONFLICT(class_id) DO UPDATE SET points_gc=excluded.points_gc', c.id, on ? 1 : 0);
  return await pointsAll(c, u);
}
/** The announcement's words, in the teacher's language: a whole-class point for the class stream, or a student's point
 *  for that student only ("You earned a point for teamwork!"). Never a name, a count or a ranking. */
export const pointText = (t, award) => t(award.user ? 'dash.points.gc.student' : 'dash.points.gc.class', { reason: t(`dash.w.score.f_${award.reason}`) });
const markAward = async (id, gc, gcId = null) => await q.run('UPDATE dash_point_awards SET gc=?, gc_id=COALESCE(?, gc_id) WHERE id=?', gc, gcId, id);
/**
 * After an award is saved: when the switch is on and the class is linked, post it to Google Classroom
 * (services/gclassroom.js announcePoint). The award never waits on Google for long and never fails because of it: after
 * `wait` ms the answer is { pending: true } and the post finishes on its own (the Recent list then shows it).
 * -> null (nothing to post) | { ok: true, pending? } | { ok: false, code } (calm words on the teacher's screen)
 */
export async function postPoint(u, c, award, t, { wait = 2500 } = {}) {
  if (!award || !(await pointsGcOn(c))) return null;
  const st = await gcState(u, c); if (!st.show) return null;
  if (!st.ready) { await markAward(award.id, `failed:${st.why}`); return { ok: false, code: st.why }; }
  const p = GC.announcePoint(u, c, { text: pointText(t, award), studentId: award.user || '' })
    .then(async r => { await markAward(award.id, r.ok ? 'posted' : `failed:${r.code}`, r.ok ? r.id || null : null); return r.ok ? { ok: true } : { ok: false, code: r.code }; })
    .catch(async () => { await markAward(award.id, 'failed:googleDown'); return { ok: false, code: 'googleDown' }; });
  let timer;
  const late = new Promise(r => { timer = setTimeout(() => r({ ok: true, pending: true }), wait); timer.unref?.(); });
  try { return await Promise.race([p, late]); } finally { clearTimeout(timer); }
}
/** Undo of a point that went to Classroom: its announcement goes there too (best effort, never waited on for long). */
export async function unpostPoint(u, c, award, { wait = 2500 } = {}) {
  if (!award || !award.gcId || !(await gcState(u, c)).show) return null;
  const p = GC.unannouncePoint(u, c, award.gcId).catch(() => ({ ok: false }));
  let timer;
  const late = new Promise(r => { timer = setTimeout(() => r({ ok: true, pending: true }), wait); timer.unref?.(); });
  try { return await Promise.race([p, late]); } finally { clearTimeout(timer); }
}

// ---------------------------------------------------------------- mood check-in (faces only)
// A student taps one of five faces (an index; no words of their own). Today only. The teacher sees the counts on the
// widget (and so the projector) and, on their own tap, who chose which, for their own class; a student sees only their
// own face. Nobody else ever sees anyone's.
const dropOldMoods = async c => await q.run('DELETE FROM dash_moods WHERE class_id=? AND day<>?', c.id, await dayOf(c));
const moodRows = async c => { await dropOldMoods(c); return await q.all(`SELECT d.user_id, d.mood FROM dash_moods d JOIN class_members m ON m.class_id=d.class_id AND m.user_id=d.user_id AND m.status='active' AND m.role='student' WHERE d.class_id=?`, c.id); };
export async function moodCounts(c) {
  const counts = MOODS.map(() => 0), rows = await moodRows(c);
  for (const r of rows) if (counts[r.mood] !== undefined) counts[r.mood]++;
  return { counts, n: rows.length, size: (await studentsOf(c)).length };
}
export const moodMine = async (c, userId) => { await dropOldMoods(c); const r = await q.get('SELECT mood FROM dash_moods WHERE class_id=? AND user_id=?', c.id, userId); return r ? r.mood : null; };
export async function setMood(u, c, mood) {
  if (!(await pinsOf(c.id)).some(w => w.type === 'mood')) return { error: 'noMood' };
  if (mood === null) { await q.run('DELETE FROM dash_moods WHERE class_id=? AND user_id=?', c.id, u.id); return { mine: null }; }
  const v = Number(mood);
  if (!Number.isInteger(v) || v < 0 || v >= MOODS.length) return { error: 'kind' };
  await q.run('INSERT INTO dash_moods(class_id, user_id, day, mood, at) VALUES (?,?,?,?,?) ON CONFLICT(class_id, user_id) DO UPDATE SET day=excluded.day, mood=excluded.mood, at=excluded.at', c.id, u.id, await dayOf(c), v, now());
  return { mine: v };
}
/** The class's teacher only: who chose each face today (Oomba names), and who hasn't yet. */
export async function moodNames(c) {
  const kids = await studentsOf(c), byId = new Map(kids.map(k => [k.id, k.name]));
  const groups = MOODS.map(() => []), done = new Set();
  for (const r of await moodRows(c)) if (groups[r.mood] && byId.has(r.user_id)) { groups[r.mood].push(byId.get(r.user_id)); done.add(r.user_id); }
  return { groups, missing: kids.filter(k => !done.has(k.id)).map(k => k.name) };
}

// ---------------------------------------------------------------- the site window
/** One of this teacher's site windows (any of their layouts for the class) and its address, or null. */
export async function siteWidget(u, c, wid) { const w = await teacherWidget(u, c, wid, ['site']); return w && w.s && w.s.url && cleanUrl(w.s.url) ? { id: w.id, url: cleanUrl(w.s.url) } : null; }

/** Account deletion (services/account-delete.js): this person's screens and pictures go. */
export async function forgetUser(userId) {
  for (const p of await q.all('SELECT id FROM dash_pictures WHERE owner_id=?', userId)) await dropPicture(p.id);
  await q.run('DELETE FROM dash_students WHERE user_id=?', userId);
  await q.run('DELETE FROM dash_push_hidden WHERE user_id=?', userId);
  await q.run('DELETE FROM dash_builds WHERE user_id=?', userId);   // "Build it": their right / not yet per target
  await forgetFeedsOf(userId);                                     // calendars they connected (their private addresses)
  // Stage 2: their place in help queues, their check answers, and any picker list they are on.
  await q.run('DELETE FROM dash_help WHERE user_id=?', userId);
  await q.run('DELETE FROM dash_answers WHERE user_id=?', userId);
  // Stage 5: their hall pass, points (and the awards remembered for them) and mood. Points they gave as a teacher stay
  // with the class, no longer saying who gave them.
  for (const t of ['dash_passes', 'dash_points', 'dash_point_awards', 'dash_moods']) await q.run(`DELETE FROM ${t} WHERE user_id=?`, userId);
  await q.run('UPDATE dash_point_awards SET by_id=NULL WHERE by_id=?', userId);
  for (const r of await q.all("SELECT class_id, picker FROM dash_class WHERE picker LIKE ?", `%${userId}%`)) {
    const p = json(r.picker, {});
    for (const k of ['picked', 'away']) if (Array.isArray(p[k])) p[k] = p[k].filter(id => id !== userId);
    if (p.last === userId) p.last = null;
    await q.run('UPDATE dash_class SET picker=? WHERE class_id=?', JSON.stringify(p), r.class_id);
  }
}
