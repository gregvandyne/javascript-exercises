// The coordinate grid in the run-through (tests/unit/manip-task-flow-browser.test.js): the variation's solution built
// the way a student would: Quadrants set in the grid's settings when the solution switches to four, each new point
// tapped on the grid in order (a tap on the very edge is nudged a few pixels inside: it snaps to the same grid point), and a line
// closed into a shape with the palette's Close the shape.
import { wait, tapIn } from './common.js';

const NAMES = { '#E53935': 'red', '#1E88E5': 'blue', '#43A047': 'green', '#FB8C00': 'orange', '#8E24AA': 'purple' };
export async function build(ui, v) {
  if (!v.solution.board) return;
  const g0 = v.setup.objects.find(o => o.k === 'xy-coordinate-board'), g = v.solution.board.objects.find(o => o.id === g0.id);
  let have = g0.st.pts;
  if (!!g.st.four !== !!g0.st.four) {
    await ui.scope.locator('#mp-settings select[data-set="four"]').selectOption(g.st.four ? '1' : ''); await wait(ui, 200);
    have = [];
  }
  const svg = ui.scope.locator(`#mp-content .mp-obj[data-oid="${g.id}"] svg.mp-grid`);
  const lo = g.st.four ? -10 : 0, hi = g.st.four ? 10 : 12;
  // the grid's table lists each point plotted: after each tap, look at it as a student would; a lost tap (the board
  // redrawing under load) is tapped again, a point that landed wrong (the grid still switching to four quadrants) is
  // taken off with its ✕ and tapped again
  const rows = ui.scope.locator(`#mp-content .mp-obj[data-oid="${g.id}"] .mp-xytable tbody tr`);
  const table = g.st.table !== false && !g.st.ask;
  for (const [k, p] of g.st.pts.slice(have.length).entries()) {
    const n0 = have.length + k;
    for (let t = 0; t < 4; t++) {
      const b = await svg.boundingBox(), cl = (n, max) => Math.min(max - 4, Math.max(4, n));
      await tapIn(ui, svg, cl(((p.x - lo) / (hi - lo)) * b.width, b.width) / b.width, cl((1 - (p.y - lo) / (hi - lo)) * b.height, b.height) / b.height);
      await wait(ui, 80);
      if (!table) break;
      const n = await rows.count();
      if (n === n0) { await wait(ui, 300); continue; }
      if ((await rows.nth(n - 1).locator('td').nth(2).textContent()).trim() === `(${p.x},${p.y})`) break;
      await rows.nth(n - 1).locator('[data-act="unpt"]').click(); await wait(ui, 300);
    }
  }
  if ((g.st.shut || []).length) { await ui.scope.locator(`#mp-palette [aria-label="Close the ${NAMES[g.st.color] || 'red'} shape"]`).click(); await wait(ui, 120); }
}
