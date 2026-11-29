// Manipulatives: explanations match the student's boards (docs/decisions.md, 29 Nov). The owner's report: on the
// rekenrek "two ways" task, Way 1 = 1 + 6 and Way 2 = 4 + 3, Check said Correct and then "1 + 6 = 7 and 2 + 5 = 7":
// 2 + 5 was the generator's own example, never on the student's boards. Now (public/js/manip-task-kit.js explainOf):
//   - a task whose right answers can differ builds its explanation from the student's board at Check (explainFrom);
//   - its general explanation (shown after a wrong Check, when every hint was used) names an arrangement only as
//     "For example", and is never built from the board;
//   - every task's explanation from its own solution board reads as a sentence (no em dash), the same text on the card
//     and in Read to me (the page uses one function for both: manip-task-play.js whyText).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceTasks, variation, check } from '../../public/js/manip-tasks.js';
import { explainOf } from '../../public/js/manip-task-kit.js';
import { allPieceDefs } from '../../public/js/manip-data.js';
import { objRect } from '../../public/js/manip-board.js';

const json = x => JSON.parse(JSON.stringify(x));
const nums = s => (String(s).match(/\d+(?:\/\d+)?/g) || []);
const TWO = 'rekenreks/two-ways-to-make-10', THREE = 'rekenreks/make-9-three-ways';
/** The first seed whose variation passes `want` (its prompt's numbers). */
function seedWhere(id, want) {
  for (let s = 1; s < 20000; s++) if (want(variation(id, s))) return s;
  throw new Error(`no seed for ${id}`);
}
/** A rekenrek board with these rows on the rekenrek of this label. */
function withRows(board, label, counts) {
  const b = json(board), o = b.objects.find(x => x.k === 'rekenreks' && x.st.label === label);
  o.st.counts = Array.from({ length: 10 }, (_, i) => counts[i] || 0);
  return b;
}
const parts = v => { const m = /Make (\d+) .* put (\d+) on the top row/.exec(v.prompt); return m ? { n: +m[1], a: +m[2] } : null; };
const BEADS = n => `Moving beads from one row to the other changes the parts, but the total stays ${n}.`;

test('the owner\'s two rekenreks: 1 + 6 and 4 + 3 give an explanation naming exactly 1 + 6 and 4 + 3', () => {
  const seed = seedWhere(TWO, v => { const p = parts(v); return p && p.n === 7 && p.a === 1; });
  const v = variation(TWO, seed);
  let board = withRows(v.setup, 'Way 1', [1, 6]); board = withRows(board, 'Way 2', [4, 3]);
  const r = check(v, { board });
  assert.equal(r.correct, true);
  assert.equal(r.explain, `1 + 6 = 7 and 4 + 3 = 7. ${BEADS(7)}`);
  assert.equal(explainOf(v, { board }, true), r.explain);
  assert.doesNotMatch(r.explain, /2 \+ 5/);
  // through JSON as the server gets it (the variation is made again from the seed there)
  assert.equal(check(variation(TWO, seed), json({ board })).explain, r.explain);
});

test('a swap (6 + 1, then 3 + 4) and a total other than 7 name the student\'s own rows too', () => {
  const seed = seedWhere(TWO, v => { const p = parts(v); return p && p.n === 7 && p.a === 6; });
  const v = variation(TWO, seed);
  let board = withRows(v.setup, 'Way 1', [6, 1]); board = withRows(board, 'Way 2', [3, 4]);
  assert.equal(check(v, { board }).explain, `6 + 1 = 7 and 3 + 4 = 7. ${BEADS(7)}`);
  // every n, every Way 1, every other split on Way 2
  const seen = new Set();
  for (let s = 1; s <= 400; s++) {
    const w = variation(TWO, s), { n, a } = parts(w);
    if (seen.has(`${n},${a}`)) continue; seen.add(`${n},${a}`);
    for (let x = 1; x < n; x++) {
      if (x === a) continue;
      let b = withRows(w.setup, 'Way 1', [a, n - a]); b = withRows(b, 'Way 2', [x, n - x]);
      const r = check(w, { board: b });
      assert.equal(r.correct, true, `${n}: ${a} | ${x}`);
      assert.equal(r.explain, `${a} + ${n - a} = ${n} and ${x} + ${n - x} = ${n}. ${BEADS(n)}`);
    }
  }
  assert.ok([...seen].some(k => !k.startsWith('7,')), 'totals other than 7');
});

test('a wrong Check never describes the board: the general explanation, marked as an example', () => {
  const seed = seedWhere(TWO, v => { const p = parts(v); return p && p.n === 7 && p.a === 1; });
  const v = variation(TWO, seed);
  let board = withRows(v.setup, 'Way 1', [1, 6]); board = withRows(board, 'Way 2', [4, 2]);   // 6, not 7
  const r = check(v, { board });
  assert.equal(r.correct, false);
  assert.equal(r.explain, v.explain);
  assert.match(v.explain, /^For example, 1 \+ 6 = 7 and \d \+ \d = 7\./);
  assert.doesNotMatch(r.explain, /4 \+ 2/);
  assert.doesNotMatch(r.feedback, /\d \+ \d = 7/, 'the feedback names no answer');
});

test('make a number three ways: Way 2 is the student\'s own split', () => {
  for (let s = 1; s <= 60; s++) {
    const v = variation(THREE, s), n = +/Show (\d+) /.exec(v.prompt)[1];
    for (let x = 1; x < n; x++) {
      const b = withRows(v.solution.board, 'Way 2', [x, n - x]);
      const r = check(v, { board: b });
      assert.equal(r.correct, true);
      assert.match(r.explain, new RegExp(`^${n} on one row, ${x} \\+ ${n - x}, or hidden under Cover`));
    }
  }
});

// ---------------------------------------------------------------- every task
const withFrom = practiceTasks().filter(({ id }) => Array.from({ length: 20 }, (_, i) => variation(id, i + 1)).some(v => typeof v.explainFrom === 'function'));

test('the tasks with more than one right board each build the explanation from it', () => {
  // (docs/decisions.md lists them; a new open-ended task adds explainFrom, or a general explanation)
  assert.deepEqual(withFrom.map(x => x.id).sort(), [
    'color-tiles/odd-and-even-areas', 'color-tiles/same-area-different-perimeter', 'linking-cubes/build-and-break-8',
    'money/make-67-cents', 'money/make-change-challenge', 'money/two-ways-to-pay',
    'number-lines/fraction-between-fractions', 'number-lines/jump-to-add',
    'number-rods/equivalence-trains', 'number-rods/rod-staircase', 'number-rods/trains-for-10',
    'rekenreks/make-9-three-ways', 'rekenreks/two-ways-to-make-10']);
  for (const { id } of withFrom) {
    for (let s = 1; s <= 50; s++) {
      const v = variation(id, s);
      if (typeof v.explainFrom !== 'function') continue;   // (this variation has only one right board)
      // the general one marks its arrangement as an example (two ways to pay names none: only the fewest possible)
      if (id !== 'money/two-ways-to-pay') assert.match(v.explain, /for example/i, `${id} ${s}: ${v.explain}`);
      // the solution's own board: read (not the general fallback), and a plain sentence
      const r = check(v, json({ ...v.solution }));
      assert.equal(r.correct, true, `${id} ${s}`);
      assert.notEqual(r.explain, v.explain, `${id} ${s}: read from the board`);
      assert.doesNotMatch(r.explain, /\u2014|undefined|NaN|null/, `${id} ${s}: ${r.explain}`);
      assert.doesNotMatch(r.explain, /for example/i);
    }
  }
});

test('every task: a wrong Check gives the general explanation; a right one never throws', () => {
  for (const { id } of practiceTasks()) {
    for (let s = 1; s <= 10; s++) {
      const v = variation(id, s);
      const w = check(v, { board: v.setup });
      if (!w.correct) assert.equal(w.explain, v.explain, id);
      assert.equal(explainOf(v, { board: v.solution.board }, false), v.explain, id);
      const r = check(v, json(v.solution));
      assert.ok(typeof r.explain === 'string' && r.explain.length >= 8, id);
      // an unreadable board falls back to the general one
      assert.equal(explainOf(v, { board: { objects: 'x', pieces: 5 } }, true), v.explain, id);
    }
  }
});

// ---------------------------------------------------------------- other right boards: only numbers that are there
const ROD = Object.fromEntries(allPieceDefs('number-rods').map(d => [d.kind, d]));
/** The solution with the rods on these mats replaced by these trains. */
function rodsOn(v, trains) {
  const b = json(v.solution.board);
  for (const [label, list] of Object.entries(trains)) {
    const o = b.objects.find(x => x.k === 'mat' && x.st.label === label), r = objRect('number-rods', o);
    const y = r.y + r.h / 2 - 20;
    b.pieces = b.pieces.filter(p => p.locked || !(p.x + p.w / 2 >= r.x && p.x + p.w / 2 <= r.x + r.w && p.y + p.h / 2 >= r.y && p.y + p.h / 2 <= r.y + r.h));
    let x = r.x + 24;
    for (const n of list) { const d = ROD[`r${n}`]; b.pieces.push({ id: `t${label}${x}`, kind: d.kind, x, y, rot: 0, flipped: false, filled: true, locked: false, color: d.color, label: d.label, value: d.value, w: d.w, h: d.h }); x += d.w; }
  }
  return b;
}
test('number rods: any other pair on Way 2 is named as the student made it, never the example', () => {
  const id = 'number-rods/rod-staircase';
  for (let s = 1; s <= 40; s++) {
    const v = variation(id, s), n = +/is (\d+) long/.exec(v.prompt)[1];
    const way1 = (/Way 1, make .* with (?:a|an) /.test(v.prompt) && v.answer.board[0].has) || [];
    for (let x = 1; x < n; x++) {
      if ([x, n - x].sort().join() === [...way1].sort().join()) continue;
      const b = rodsOn(v, { 'Way 2': [x, n - x] }), r = check(v, { board: b });
      assert.equal(r.correct, true, `${s} ${x}`);
      assert.match(r.explain, new RegExp(`and ${x} \\+ ${n - x} = ${n}\\.`));
      const onBoard = new Set([n, ...way1, x, n - x].map(String));
      assert.deepEqual(nums(r.explain).filter(k => !onBoard.has(k)), [], r.explain);
    }
  }
});

test('number line: a dot at any eighth in between is the one named', () => {
  const id = 'number-lines/fraction-between-fractions';
  for (let s = 1; s <= 40; s++) {
    const v = variation(id, s), c = v.answer.board[0];
    for (let k = Math.round(c.lo * 8) + 1; k < Math.round(c.hi * 8); k++) {
      const b = json(v.setup), o = b.objects.find(x => x.k === 'number-lines'); o.st.points = [...o.st.points, k / 8];
      const r = check(v, { board: b });
      assert.equal(r.correct, true);
      assert.match(r.explain, new RegExp(`so ${k}/8 is between them`));
    }
  }
});

test('the drafts: the AI is asked for steps that never describe students\' work (sanitizeDraft unchanged)', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../../server/services/manipulatives.js', import.meta.url), 'utf8');
  assert.match(src, /never say what the students made or what their answers are/);
  assert.match(src, /export function sanitizeDraft/);
});
