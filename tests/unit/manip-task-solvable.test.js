// Every generated Manipulatives practice question can be answered, by a student on the real board (docs/manip-practice-
// tasks.md; docs/decisions.md "Manipulatives: tasks you can practice and assign"). For every practice task, 2000 seeds:
//   - the checker accepts the variation's own answer key (its solution);
//   - that answer is one the board can make: a coordinate grid's points are whole numbers on the grid (0 to 12, or -10 to
//     10 with four quadrants), with no point twice; a number line's dots and jumps are on its ticks, and two dots are at
//     least 15 apart on the line's 800 (manip.js: a dot's tap area never reaches the next tick, so a tap there puts a dot).
// Found by the browser run-through (manip-task-flow-browser.test.js) at random seeds: symmetry points asked for (13, 3)
// on a 0 to 12 grid; a temperature line asked for dots at -1 and 0, 16 apart, where a tap on 0 selected the -1 dot.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceTasks, variation, check } from '../../public/js/manip-tasks.js';
import { xyRange } from '../../public/js/manip-board.js';

const SEEDS = 2000;
/** Seeds spread over 1..999999 (the page's are random): 1, 2, ... would only ever test small ones. */
const seedOf = i => ((i * 7919) % 999999) + 1;
const onTick = (p, st) => { const t = (p - +st.min) / (+st.step || 1); return p >= +st.min - 1e-9 && p <= +st.max + 1e-9 && Math.abs(t - Math.round(t)) < 1e-6; };

/** Why the board in this answer cannot be made on the page, or ''. */
export function unreachable(board) {
  for (const o of (board && board.objects) || []) {
    const st = o.st || {};
    if (o.k === 'xy-coordinate-board') {
      const { lo, hi } = xyRange(st), seen = new Set();
      for (const p of st.pts || []) {
        if (![p.x, p.y].every(n => Number.isInteger(n) && n >= lo && n <= hi)) return `point (${p.x}, ${p.y}) is off the ${lo} to ${hi} grid`;
        const k = `${p.x},${p.y},${p.color}`; if (seen.has(k)) return `point (${p.x}, ${p.y}) twice`; seen.add(k);
      }
    }
    if (o.k === 'number-lines') {
      const pts = st.points || [], span = +st.max - +st.min;
      for (const p of [...pts, ...(st.jumps || []).flatMap(j => [j.a, j.b])]) if (!onTick(p, st)) return `${p} is not on a tick of ${st.min} to ${st.max} (step ${st.step})`;
      for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
        if ((Math.abs(pts[a] - pts[b]) / span) * 800 < 15) return `dots at ${pts[a]} and ${pts[b]} are too close to tap apart`;
      }
    }
  }
  return '';
}

test('unreachable answers are caught: off the grid, a point twice, off the ticks, dots too close', () => {
  const grid = (pts, four = false) => ({ objects: [{ k: 'xy-coordinate-board', st: { four, pts: pts.map(([x, y]) => ({ x, y, color: '#E53935' })) } }] });
  const line = (min, max, step, points) => ({ objects: [{ k: 'number-lines', st: { min, max, step, points, jumps: [] } }] });
  assert.match(unreachable(grid([[11, 3], [13, 3]])), /off the 0 to 12 grid/);
  assert.match(unreachable(grid([[-1, 3]])), /off the/);
  assert.equal(unreachable(grid([[-1, 3]], true)), '');
  assert.match(unreachable(grid([[2, 3], [2, 3]])), /twice/);
  assert.match(unreachable(line(0, 100, 1, [3, 4])), /too close/);
  assert.equal(unreachable(line(-20, 30, 1, [-1, 0, 19])), '', 'ticks 16 apart: a tap on the next tick is not on the dot');
  assert.match(unreachable(line(0, 2, 0.125, [0.3])), /not on a tick/);
  assert.equal(unreachable(line(0, 2, 0.125, [0.375, 0.5])), '');
});

const tools = [...new Set(practiceTasks().map(x => x.slug))];
for (const slug of tools) {
  test(`${slug}: ${SEEDS} seeds of every task: the checker accepts the answer key, and the board can make it`, () => {
    const bad = new Map();
    for (const { id } of practiceTasks(slug)) {
      for (let i = 0; i < SEEDS && !bad.has(id); i++) {
        const seed = seedOf(i), v = variation(id, seed);
        const r = check(v, v.solution);
        if (!r.correct) { bad.set(id, `${id} seed ${seed}: its own answer is not right (${r.feedback}) | ${v.prompt}`); continue; }
        const why = v.solution.board ? unreachable(v.solution.board) : '';
        if (why) bad.set(id, `${id} seed ${seed}: ${why} | ${v.prompt}`);
      }
    }
    assert.deepEqual([...bad.values()], []);
  });
}
