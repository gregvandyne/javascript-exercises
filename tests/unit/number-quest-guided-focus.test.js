// Number Quest guided focus, pinned by the 2026-11-05 PERFECTION pass (Greg's live review of the
// deployed Explorer decks: deck 1.2 slide 1 "Look at the next digit" — step 1's highlight pill
// clipped the "350" tick label below the rounding number line, and step 2's box was a big slab
// covering the "300" label it was meant to spotlight; Greg: "Make sure each screen is perfect.").
// This pass measured EVERY focus step in the 13 built Explorer decks (104 steps after the deck art
// pass, PR #196, drew diagrams on 24 more slides) against the rendered figure on a seeded server
// at 390px (and 834/1280 for the box-% invariance checks), and re-authored each box to equal the
// measured bounds of the part its cue names. Findings encoded here so they cannot silently regress:
//   1. REGISTRY below stores, for every focus step, the measured target bounds [x0, y0, x1, y1]
//      and the authored box [x, y, w, h]; the test asserts the box matches the bounds within
//      0.6%/side and covers every focus step exactly once. Before the pass, 0 of the original 56
//      steps and 0 of the art pass's 48 steps met that standard.
//   2. Two labels-crowding defects lived in the shared visual component (server/views/courses.js
//      visualSvg), not in any box: number-line mark labels printed over each other where ticks sit
//      close (287/300 on the counting-up line; 398/400 and 700/703 on the 398–703 line, measured
//      print overlap up to 49%²). The component now nudges colliding label centres apart, and
//      where nudging would shove a label more than 4 units off its own tick, the cluster keeps
//      its true centres and staggers onto a second row. The browser test below pins the 398–703
//      line: all four mark labels pairwise disjoint at 390px.
//   3. The art pass handed over one named residual: deck 1.2 slide 3 step 1, whose authored box's
//      ring cut the "12,500" tick label's last digit (measured ring ∩ label 13.7%²). Measurement
//      showed the point's true bounds end at y 68.1 while the authored box ran to 78.3 — the
//      re-measured box [55.8, 43, 14.5, 25.1] clears the label entirely (browser test pins
//      ring ∩ "12,500" = 0 at 390px). No exception needed.
//   4. Long drawn captions (tiles/array diagrams) overflowed the 100-wide frame at the standard
//      font size (a 69-character caption rendered 120 units wide); the component now fits the
//      caption size to its length (labelFs, calibrated from the measured worst per-character
//      width 0.534em). The browser test below asserts every drawn caption renders in frame.
//   5. A few boxes necessarily contain a sliver of a NEIGHBOURING element's bounding box where
//      the geometry is connected: hop arcs that originate at the spotlighted point or share its
//      node, and the shared stroke between adjacent bar parts. Those are bbox artefacts, listed
//      per step in the perfection report; the registry still pins the exact measured bounds.
//   6. Two caption chips graze the ring's outset glow at 390px without touching any glyph
//      (1.1 slide 1 step 1: 13.7%² of glow; 3.1 slide 3 step 2: 6.1%²) — the cue-placement code
//      settles against the ring and badge only; both are screenshot-verified readable and are
//      listed as named exceptions in the perfection report.
// Report: ~/workspace/goals/oomba-academy-leading-interactive-educational-app/hidden_files/nq-focus-perfection/nq-focus-perfection-report.md
// Phase 2 addendum (2026-11-05): the ten Phase 2 decks (5.1-7.4, Units 5-7 + the Vault of Measures
// finale) are registered below in the same format: 57 more steps, measured on rendered step pages
// at 390/834/1280 (getBBox on the served SVG) before the perfection pass landed, against the same
// standard (box = measured bounds, 0.6%/side tolerance). Registry totals: 23 decks, 71 visual
// slides, 161 focus steps. Two by-geometry adjacencies are recorded with the Phase 2 entries: hop
// arcs that graze their own endpoint point label (5.2 slide 3 step 2, 7.4 slide 4 step 2).
// Fix round (2026-11-06, course audit): a box whose edge sat exactly on its target's bounds read as
// a cut label on the rendered ring ("/8", "rays of 5"), so every box now wraps its target with a
// small margin (registry test below), and the content changes of that round re-shape a few figures:
// 2.2 slides 1 and 3 are open number lines (ticks at 0/20/80/100, hops in order, not to scale) so
// 398/400 and 700/703 read; 2.2 slide 3 gained a third step; 3.1 slide 3 draws the turned array
// (7 rows of 6); 4.2 slide 3 draws the tiny and huge wholes at their sizes (bars). 162 steps.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// Decks are named by their FULL step key ("explorer-3.1", "launchpad-1.2"): Number Quest's tiers each have
// their own units and steps, so a step number alone ("1.1") names a different deck on every street. Every
// tier that has a deck folder (course/<tier>/) is scanned; `n` below is always the full key.
const NQ = path.join(ROOT, 'seed-lessons/number-quest/course');
const TIERS = fs.readdirSync(NQ).filter(t => fs.statSync(path.join(NQ, t)).isDirectory()).sort();
const deck = key => { const m = /^([a-z]+)-(\d\.\d)$/.exec(key); return JSON.parse(fs.readFileSync(path.join(NQ, m[1], `${m[2]}.json`), 'utf8')); };
const allDecks = () => TIERS.flatMap(tier => fs.readdirSync(path.join(NQ, tier)).filter(f => f.endsWith('.json')).sort()
  .map(f => ({ n: `${tier}-${f.replace('.json', '')}`, deck: deck(`${tier}-${f.replace('.json', '')}`) })));

test('every visual slide carries focus; every box is a non-degenerate in-frame rectangle', () => {
  let slides = 0, steps = 0;
  for (const { n, deck: d } of allDecks()) {
    d.slides.forEach((s, si) => {
      if (!s.visual) return;
      assert.ok(Array.isArray(s.focus) && s.focus.length >= 1 && s.focus.length <= 4,
        `${n} s${si} "${s.title}": visual slide carries 1-4 focus steps`);
      slides++;
      s.focus.forEach((f, fi) => {
        steps++;
        const [x, y, w, h] = f.box || [];
        assert.ok([x, y, w, h].every(v => Number.isFinite(v)), `${n} s${si} step ${fi + 1}: box is four numbers`);
        assert.ok(x >= 0 && y >= 0 && x + w <= 100 && y + h <= 100, `${n} s${si} step ${fi + 1}: box in frame (${f.box})`);
        assert.ok(w >= 2 && h >= 2, `${n} s${si} step ${fi + 1}: box not degenerate (${f.box})`);
        assert.ok(typeof f.cue === 'string' && f.cue.trim() === f.cue && f.cue.length >= 1 && f.cue.length <= 80,
          `${n} s${si} step ${fi + 1}: cue well-formed`);
      });
    });
  }
  assert.equal(slides, 221, 'visual focus slides: 80 across the 23 Explorer decks (75, plus the five Jumble beats drawn as fix diagrams), 12 in Launchpad Unit 1, 12 in Unit 2, 12 in Unit 3, 12 in Unit 4, 12 in Unit 5, 12 in Unit 6 and 15 in Unit 7 (12, and 3 in the finale deck), and 2 in the Pro welcome deck and 12 in Pro Unit 1, 6 in Pro Unit 2, 6 in Pro Unit 3, 6 in Pro Unit 4, 6 in Pro Unit 5, 8 in Pro Unit 6 and 8 in Pro Unit 7 (6, and 2 in the finale deck)');
  assert.equal(steps, 529, 'focus steps: 183 across the 23 Explorer decks, 25 in Launchpad Unit 1, 27 in Unit 2, 27 in Unit 3, 28 in Unit 4, 29 in Unit 5, 30 in Unit 6 and 40 in Unit 7 (34, and 6 in the finale deck), and 5 in the Pro welcome deck and 26 in Pro Unit 1, 15 in Pro Unit 2, 16 in Pro Unit 3, 16 in Pro Unit 4, 16 in Pro Unit 5, 23 in Pro Unit 6 and 23 in Pro Unit 7 (17, and 6 in the finale deck)');
});

// Greg's reported slide: deck 1.2 slide 1 "Look at the next digit" (rounding line 300 — 347 — 350 — 400).
// Step 1 rings the 347 marker (label + point); step 2 rings the 300 tick + label it rounds to.
test("Greg's reported slide (1.2 slide 1): both boxes wrap their measured targets", () => {
  const s = deck('explorer-1.2').slides[1];
  assert.deepEqual(s.focus[0].box, [42.3, 41.4, 10.2, 28.3]);
  assert.deepEqual(s.focus[1].box, [1.5, 57.8, 9.1, 25.5]);
});

// [deck (full step key), slideIdx, stepIdx, measured target [x0, y0, x1, y1], authored box [x, y, w, h]]
const REGISTRY = [
  ['explorer-0.1', 2, 0, [6, 32, 26.5, 58.67], [5, 30.4, 22.6, 29.9]],
  ['explorer-0.1', 2, 1, [51, 32, 71.5, 58.67], [50, 30.4, 22.6, 29.9]],
  ['explorer-0.1', 4, 0, [6, 32, 34, 58.67], [5, 30.4, 30.1, 29.9]],
  ['explorer-0.1', 4, 1, [36, 32, 64, 58.67], [35, 30.4, 30.1, 29.9]],
  ['explorer-1.1', 1, 0, [7.5, 16, 33.83, 78.35], [6.5, 14.4, 28.4, 65.6]],
  ['explorer-1.1', 1, 1, [36.83, 16, 92.5, 78.35], [35.8, 14.4, 57.8, 65.6]],
  ['explorer-1.1', 2, 0, [7.5, 16, 26.5, 78.35], [6.5, 14.4, 21.1, 65.6]],
  ['explorer-1.1', 2, 1, [29.5, 16, 70.5, 78.35], [28.5, 14.4, 43.1, 65.6]],
  ['explorer-1.1', 2, 2, [73.5, 16, 92.5, 78.35], [72.5, 14.4, 21.1, 65.6]],
  ['explorer-1.1', 3, 0, [7.5, 16, 48.5, 78.35], [6.5, 14.4, 43.1, 65.6]],
  ['explorer-1.1', 3, 1, [51.5, 16, 92.5, 78.35], [50.5, 14.4, 43.1, 65.6]],
  ['explorer-1.2', 0, 0, [6, 32, 34, 58.67], [5, 30.4, 30.1, 29.9]],
  ['explorer-1.2', 0, 1, [36, 32, 94, 58.67], [35, 30.4, 60.1, 29.9]],
  ['explorer-1.2', 1, 0, [43.3, 43, 51.41, 68.09], [42.3, 41.4, 10.2, 28.3]],
  ['explorer-1.2', 1, 1, [2.51, 59.38, 9.5, 81.65], [1.5, 57.8, 9.1, 25.5]],
  ['explorer-1.2', 3, 0, [55.75, 43, 70.31, 68.09], [54.8, 41.4, 16.6, 28.3]],
  ['explorer-1.2', 3, 1, [86.94, 59.38, 98.23, 81.65], [85.9, 57.8, 13.4, 25.5]],
  ['explorer-1.3', 0, 0, [6, 32, 58, 58.67], [5, 30.4, 54.1, 29.9]],
  ['explorer-1.3', 0, 1, [78, 32, 94, 58.67], [77, 30.4, 18.1, 29.9]],
  ['explorer-1.3', 1, 0, [6, 32, 58, 58.67], [5, 30.4, 54.1, 29.9]],
  ['explorer-1.3', 1, 1, [59.71, 32, 76.28, 72.75], [58.7, 30.4, 18.6, 44]],
  ['explorer-1.3', 2, 0, [6, 32, 16.86, 58.67], [5, 30.4, 12.9, 29.9]],
  ['explorer-1.3', 2, 1, [83.14, 32, 94, 58.67], [82.1, 30.4, 13, 29.9]],
  ['explorer-1.3', 3, 0, [6, 32, 34, 58.67], [5, 30.4, 30.1, 29.9]],
  ['explorer-1.3', 3, 1, [36, 32, 64, 58.67], [35, 30.4, 30.1, 29.9]],
  ['explorer-2.1', 1, 0, [6, 13.9, 94, 38.22], [5, 12.3, 90.1, 27.6]],
  ['explorer-2.1', 1, 1, [6, 44.12, 94, 68.44], [5, 42.5, 90.1, 27.6]],
  ['explorer-2.1', 2, 0, [6, 32, 26.5, 58.67], [5, 30.4, 22.6, 29.9]],
  ['explorer-2.1', 2, 1, [51, 32, 94, 58.67], [50, 30.4, 45.1, 29.9]],
  ['explorer-2.1', 3, 0, [6, 32, 64, 58.67], [5, 30.4, 60.1, 29.9]],
  ['explorer-2.1', 3, 1, [66, 32, 94, 58.67], [65, 30.4, 30.1, 29.9]],
  ['explorer-2.2', 1, 0, [2.83, 24.82, 27.1, 81.65], [1.8, 23.2, 26.4, 60.1]],
  ['explorer-2.2', 1, 1, [20.11, 24.82, 79.9, 81.65], [19.1, 23.2, 61.9, 60.1]],
  ['explorer-2.2', 1, 2, [72.9, 24.82, 96.8, 81.65], [71.9, 23.2, 25.9, 60.1]],
  ['explorer-2.2', 2, 0, [6, 37.33, 55.33, 52.44], [5.6, 35.7, 50.2, 18.4]],
  ['explorer-2.2', 2, 1, [55.33, 37.33, 94, 52.44], [54.9, 35.7, 39.6, 18.4]],
  ['explorer-2.2', 3, 0, [2.55, 24.82, 27.14, 81.65], [1.5, 23.2, 26.7, 60.1]],
  ['explorer-2.2', 3, 1, [20.06, 24.82, 79.7, 81.65], [19.1, 23.2, 61.6, 60.1]],
  ['explorer-2.2', 3, 2, [73.1, 24.82, 97.19, 81.65], [72.1, 23.2, 26.1, 60.1]],
  ['explorer-3.1', 0, 0, [20.95, 24.21, 79.05, 31.5], [20, 22.6, 60.1, 10.6]],
  ['explorer-3.1', 0, 1, [20.95, 24.21, 79.05, 71.79], [20, 22.6, 60.1, 50.8]],
  ['explorer-3.1', 1, 0, [19.15, 21.69, 80.85, 28.98], [18.2, 20.1, 63.7, 10.5]],
  ['explorer-3.1', 1, 1, [19.15, 21.69, 80.85, 74.31], [18.2, 20.1, 63.7, 55.9]],
  ['explorer-3.1', 2, 0, [17.09, 19.16, 82.91, 26.45], [16.1, 17.6, 67.9, 10.5]],
  ['explorer-3.1', 2, 1, [17.09, 19.16, 82.91, 76.84], [16.1, 17.6, 67.9, 60.9]],
  ['explorer-3.1', 3, 0, [7.96, 19.18, 46.04, 76.82], [7, 17.6, 40.1, 60.9]],
  ['explorer-3.1', 3, 1, [59.11, 18.99, 86.89, 77.01], [58.1, 17.4, 29.8, 61.3]],
  ['explorer-3.2', 2, 0, [17.09, 21.69, 82.91, 28.98], [16.1, 20.1, 67.9, 10.5]],
  ['explorer-3.2', 2, 1, [47.95, 86.13, 72.08, 94.1], [47, 84.5, 26.1, 11.2]],
  ['explorer-3.2', 4, 0, [6, 13.9, 94, 38.22], [5, 12.3, 90.1, 27.6]],
  ['explorer-3.2', 4, 1, [6, 44.12, 94, 68.44], [5, 42.5, 90.1, 27.6]],
  ['explorer-3.3', 0, 0, [6, 32, 34, 58.67], [5, 30.4, 30.1, 29.9]],
  ['explorer-3.3', 0, 1, [66, 32, 94, 58.67], [65, 30.4, 30.1, 29.9]],
  ['explorer-3.3', 1, 0, [6, 5.01, 68.86, 29.33], [5, 3.4, 64.9, 27.6]],
  ['explorer-3.3', 1, 1, [6, 65.46, 94, 89.78], [5, 63.9, 90.1, 27.5]],
  ['explorer-3.3', 2, 0, [6, 32, 34, 58.67], [5, 30.4, 30.1, 29.9]],
  ['explorer-3.3', 2, 1, [66, 32, 94, 58.67], [65, 30.4, 30.1, 29.9]],
  ['explorer-3.3', 4, 0, [6, 32, 34, 58.67], [5, 30.4, 30.1, 29.9]],
  ['explorer-3.3', 4, 1, [66, 32, 94, 58.67], [65, 30.4, 30.1, 29.9]],
  ['explorer-4.1', 0, 0, [6, 28.12, 94, 52.44], [5, 26.5, 90.1, 27.6]],
  ['explorer-4.1', 0, 1, [6, 37.33, 94, 52.44], [5, 35.7, 90.1, 18.4]],
  ['explorer-4.1', 1, 0, [6, 28.12, 94, 52.44], [5, 26.5, 90.1, 27.6]],
  ['explorer-4.1', 1, 1, [6, 37.33, 72, 52.44], [5.6, 35.7, 66.9, 18.4]],
  ['explorer-4.1', 3, 0, [6, 28.12, 94, 52.44], [5, 26.5, 90.1, 27.6]],
  ['explorer-4.1', 3, 1, [6, 37.33, 61, 52.44], [5.6, 35.7, 55.9, 18.4]],
  ['explorer-4.1', 4, 0, [6, 13.9, 94, 38.22], [5, 12.3, 90.1, 27.6]],
  ['explorer-4.1', 4, 1, [6, 44.12, 94, 68.44], [5, 42.5, 90.1, 27.6]],
  ['explorer-4.3', 0, 0, [6, 13.9, 94, 38.22], [5, 12.3, 90.1, 27.6]],
  ['explorer-4.3', 0, 1, [6, 44.12, 94, 68.44], [5, 42.5, 90.1, 27.6]],
  ['explorer-4.3', 1, 0, [6, 5.01, 94, 59.56], [5, 3.4, 90.1, 57.8]],
  ['explorer-4.3', 1, 1, [6, 65.46, 94, 89.78], [5, 63.9, 90.1, 27.5]],
  ['explorer-4.3', 2, 0, [6, 35.24, 94, 59.56], [5, 33.6, 90.1, 27.6]],
  ['explorer-4.3', 2, 1, [6, 65.46, 94, 89.78], [5, 63.9, 90.1, 27.5]],
  ['explorer-4.3', 4, 0, [6, 32, 64, 58.67], [5, 30.4, 60.1, 29.9]],
  ['explorer-4.3', 4, 1, [66, 32, 94, 58.67], [65, 30.4, 30.1, 29.9]],
  ['explorer-5.1', 1, 0, [4.8, 59.38, 7.2, 81.65], [3.8, 57.8, 4.4, 25.5]],
  ['explorer-5.1', 1, 1, [47.7, 59.38, 52.29, 81.65], [46.7, 57.8, 6.6, 25.5]],
  ['explorer-5.1', 1, 2, [6, 24.82, 94, 67.2], [5, 23.2, 90.1, 45.7]],
  ['explorer-5.1', 2, 0, [6, 13.9, 94, 38.22], [5, 12.3, 90.1, 27.6]],
  ['explorer-5.1', 2, 1, [6, 53.33, 50, 68.44], [5.6, 51.7, 44.9, 18.4]],
  ['explorer-5.1', 2, 2, [6, 44.12, 94, 68.44], [5, 42.5, 90.1, 27.6]],
  ['explorer-5.2', 1, 0, [6, 24.82, 50, 60.44], [5, 23.2, 46.1, 38.9]],
  ['explorer-5.2', 1, 1, [46.07, 59.38, 53.93, 81.65], [45.1, 57.8, 9.9, 25.5]],
  ['explorer-5.2', 1, 2, [50, 24.82, 72, 60.44], [49, 23.2, 24.1, 38.9]],
  ['explorer-5.3', 2, 0, [6, 13.9, 94, 38.22], [5, 12.3, 90.1, 27.6]],
  ['explorer-5.3', 2, 1, [6, 53.33, 63.2, 68.44], [5.6, 51.7, 58.1, 18.4]],
  ['explorer-5.3', 2, 2, [63.2, 53.33, 94, 68.44], [62.8, 51.7, 31.7, 18.4]],
  ['explorer-6.1', 1, 0, [9.8, 33.78, 24.2, 87.25], [8.8, 32.2, 16.5, 56.7]],
  ['explorer-6.1', 1, 1, [32.51, 33.35, 45.49, 87.25], [31.5, 31.8, 15, 57.1]],
  ['explorer-6.1', 1, 2, [75, 32.12, 91, 87.25], [74, 30.5, 18.1, 58.4]],
  ['explorer-6.1', 2, 0, [17.86, 26.42, 38.14, 87.25], [16.9, 24.8, 22.3, 64.1]],
  ['explorer-6.1', 2, 1, [59, 30.58, 85, 87.25], [58, 29, 28.1, 59.9]],
  ['explorer-6.1', 2, 2, [17.86, 26.42, 85, 87.25], [16.9, 24.8, 69.1, 64.1]],
  ['explorer-6.2', 1, 0, [6, 37.33, 32.4, 52.44], [5.6, 35.7, 27.3, 18.4]],
  ['explorer-6.2', 1, 1, [50, 37.33, 76.4, 52.44], [49.6, 35.7, 27.3, 18.4]],
  ['explorer-6.2', 1, 2, [6, 28.12, 94, 52.44], [5, 26.5, 90.1, 27.6]],
  ['explorer-7.4', 3, 0, [45.38, 59.38, 54.62, 81.65], [44.4, 57.8, 11.3, 25.5]],
  ['explorer-7.4', 3, 1, [50, 24.82, 93.01, 68.09], [49, 23.2, 45.1, 46.5]],
  ['explorer-7.4', 3, 2, [83.99, 43, 93.01, 68.09], [83, 41.4, 11.1, 28.3]],
  // Fix round A2 (2026-11-07): slides redrawn with the grid, squares, lines, chart and table diagrams
  // (views/nq-diagrams.js), a two-question bar model (3.2) and a line plot (7.1), measured with getBBox at 390px.
  ['explorer-3.2', 1, 0, [6, 13.9, 94, 38.22], [5, 12.3, 90, 27.5]],
  ['explorer-3.2', 1, 1, [6, 44.13, 94, 68.44], [5, 42.5, 90, 27.5]],
  ['explorer-5.2', 3, 0, [6, 61.87, 50, 75.38], [5, 60.3, 46, 16.7]],
  ['explorer-5.2', 3, 1, [50, 61.87, 72, 75.38], [49, 60.3, 24, 16.7]],
  ['explorer-5.2', 3, 2, [72, 61.87, 94, 75.38], [71, 60.3, 24, 16.7]],
  ['explorer-6.2', 2, 0, [28.5, 17.82, 77.5, 39.11], [27.5, 16.2, 51.0, 24.5]],
  ['explorer-6.2', 2, 1, [24.71, 17.82, 77.5, 64], [23.7, 16.2, 54.8, 49.4]],
  ['explorer-6.2', 3, 0, [11.22, 44.9, 55.62, 82.31], [10.2, 43.3, 46.4, 40.6]],
  ['explorer-6.2', 3, 1, [61.82, 17.82, 94.49, 82.31], [60.8, 16.2, 34.7, 67.7]],
  ['explorer-6.3', 0, 0, [7.5, 14.22, 33.83, 81.64], [6.5, 12.6, 28.3, 70.6]],
  ['explorer-6.3', 0, 1, [36.83, 14.22, 63.16, 81.64], [35.8, 12.6, 28.3, 70.6]],
  ['explorer-6.3', 0, 2, [66.17, 14.22, 92.5, 81.64], [65.2, 12.6, 28.3, 70.6]],
  ['explorer-6.3', 2, 0, [19.26, 83.38, 31.1, 95.86], [18.3, 81.8, 13.8, 15.7]],
  ['explorer-6.3', 2, 1, [30, 76.13, 55.09, 95.86], [29, 74.5, 27.1, 22.9]],
  ['explorer-6.3', 2, 2, [52.1, 45.88, 66.09, 75.06], [51.1, 44.3, 16.0, 32.4]],
  ['explorer-7.1', 1, 0, [13.68, 23.11, 20, 82], [12.7, 21.5, 8.3, 62.1]],
  ['explorer-7.1', 1, 1, [48.35, 17.99, 63.65, 88.75], [47.4, 16.4, 17.3, 74.0]],
  ['explorer-7.1', 1, 2, [73, 28.3, 87, 88.75], [72, 26.7, 16, 63.6]],
  // Fix round A4 (2026-11-07): the build (1.1), letters (6.3) and spinner (7.3) diagrams and 4.1's three hops,
  // measured with getBBox at 390px.
  ['explorer-1.1', 0, 0, [25, 14.22, 37, 39.11], [24, 12.6, 14, 28.1]],
  ['explorer-1.1', 0, 1, [32, 58.67, 68, 83.56], [31, 57.1, 38, 28.1]],
  ['explorer-6.3', 1, 0, [10.5, 14.22, 34.83, 81.64], [9.5, 12.6, 26.3, 70.6]],
  ['explorer-6.3', 1, 1, [37.83, 14.22, 62.16, 81.64], [36.8, 12.6, 26.3, 70.6]],
  ['explorer-6.3', 1, 2, [65.17, 14.22, 89.5, 81.64], [64.2, 12.6, 26.3, 70.6]],
  ['explorer-7.3', 1, 0, [50, 15.11, 88.03, 48.39], [49, 13.5, 40.0, 36.5]],
  ['explorer-7.3', 1, 1, [33.5, 15.11, 66.5, 73.78], [32.5, 13.5, 35.0, 61.9]],
  ['explorer-7.3', 1, 2, [4.67, 15.11, 66.5, 73.78], [3.7, 13.5, 63.8, 61.9]],
  ['explorer-4.1', 2, 0, [47.64, 59.38, 52.36, 81.64], [46.6, 57.8, 6.7, 25.5]],
  ['explorer-4.1', 2, 1, [6, 25.1, 75.76, 60.44], [5, 23.5, 71.8, 38.5]],
  ['explorer-4.1', 2, 2, [68.38, 43.02, 75.76, 68.09], [67.4, 41.4, 9.4, 28.3]],
  // Fix round A5 (2026-11-07): both hops (5.2, 1.2), the swap undone (0.1), part bars under the whole (2.3) and
  // phone-sized line plot Xs (7.1, 7.2), measured with getBBox at 390px.
  ['explorer-5.2', 2, 0, [19.32, 43.02, 29.35, 68.09], [18.3, 41.4, 12.0, 28.3]],
  ['explorer-5.2', 2, 1, [19.32, 25.1, 50, 60.44], [18.3, 23.5, 32.7, 38.5]],
  ['explorer-5.2', 2, 2, [49.25, 59.38, 58.7, 81.64], [48.2, 57.8, 11.5, 25.5]],
  ['explorer-1.2', 2, 0, [71.94, 43.02, 80.89, 68.09], [70.9, 41.4, 11.0, 28.3]],
  ['explorer-1.2', 2, 1, [6, 25.1, 94, 60.44], [5, 23.5, 90, 38.5]],
  ['explorer-7.1', 2, 0, [25.67, 44.98, 30.54, 81.64], [24.7, 43.4, 6.9, 39.9]],
  ['explorer-7.1', 2, 1, [47.64, 44.98, 52.36, 81.64], [46.6, 43.4, 6.7, 39.9]],
  ['explorer-7.2', 2, 0, [4.9, 59.38, 7.1, 81.64], [3.9, 57.8, 4.2, 25.5]],
  ['explorer-7.2', 2, 1, [33.63, 37.51, 37.03, 81.64], [32.6, 35.9, 5.4, 47.3]],
  ['explorer-7.2', 2, 2, [92.3, 52.44, 95.7, 81.64], [91.3, 50.8, 5.4, 32.4]],
  ['explorer-0.1', 3, 0, [17, 24.89, 43, 65.29], [16, 23.3, 28, 43.6]],
  ['explorer-0.1', 3, 1, [56.25, 24.89, 83.75, 65.29], [55.2, 23.3, 29.5, 43.6]],
  ['explorer-3.1', 4, 0, [6, 39.11, 82.56, 55.11], [5, 37.5, 78.6, 19.2]],
  ['explorer-3.1', 4, 1, [76.51, 39.11, 94, 68.85], [75.5, 37.5, 19.5, 32.9]],
  ['explorer-7.4', 2, 0, [6, 14.22, 94, 30.22], [5, 12.6, 90, 19.2]],
  ['explorer-7.4', 2, 1, [6, 39.11, 83.62, 55.11], [5, 37.5, 79.6, 19.2]],
  ['explorer-7.4', 2, 2, [82.24, 39.11, 94, 68.85], [81.2, 37.5, 13.8, 32.9]],
  ['explorer-7.3', 2, 0, [34, 10.67, 78, 23.47], [33, 9.1, 46, 16.0]],
  ['explorer-7.3', 2, 1, [34, 58.67, 78, 71.47], [33, 57.1, 46, 16.0]],
  ['explorer-2.3', 1, 0, [6, 13.37, 94, 38.22], [5, 11.8, 90, 28.1]],
  ['explorer-2.3', 1, 1, [6, 43.59, 94, 68.44], [5, 42.0, 90, 28.0]],
  ['explorer-2.3', 2, 0, [6, 37.33, 39.51, 52.44], [5, 35.7, 35.5, 18.3]],
  ['explorer-2.3', 2, 1, [39.51, 37.33, 94, 52.44], [38.5, 35.7, 56.5, 18.3]],
  ['explorer-2.3', 3, 0, [6, 13.36, 94, 38.22], [5, 11.8, 90, 28.1]],
  ['explorer-2.3', 3, 1, [67.6, 53.33, 94, 68.44], [66.6, 51.7, 28.4, 18.3]],
  ['explorer-2.3', 4, 0, [6, 37.33, 70.24, 52.44], [5, 35.7, 66.2, 18.3]],
  ['explorer-2.3', 4, 1, [70.24, 37.33, 94, 52.44], [69.2, 35.7, 25.8, 18.3]],
  ['explorer-4.2', 0, 0, [6, 13.36, 94, 38.22], [5, 11.8, 90, 28.1]],
  ['explorer-4.2', 0, 1, [6, 43.58, 94, 68.44], [5, 42.0, 90, 28.1]],
  ['explorer-4.2', 1, 0, [6, 34.7, 94, 59.56], [5, 33.1, 90, 28.1]],
  ['explorer-4.2', 1, 1, [6, 64.92, 94, 89.78], [5, 63.3, 90, 28.1]],
  ['explorer-4.2', 2, 0, [6, 8.39, 94, 38.22], [5, 6.8, 90, 33.0]],
  ['explorer-4.2', 2, 1, [6, 43.59, 94, 68.44], [5, 42.0, 90, 28.0]],
  ['explorer-4.2', 3, 0, [6, 13.36, 39.09, 38.22], [5, 11.8, 35.1, 28.1]],
  ['explorer-4.2', 3, 1, [6, 43.58, 94, 68.44], [5, 42.0, 90, 28.1]],
  ['explorer-4.2', 4, 0, [6, 13.36, 94, 38.22], [5, 11.8, 90, 28.1]],
  ['explorer-4.2', 4, 1, [6, 43.58, 94, 68.44], [5, 42.0, 90, 28.1]],
  ['explorer-5.3', 1, 0, [6, 37.33, 28, 62], [5, 35.7, 24, 27.9]],
  ['explorer-5.3', 1, 1, [6, 37.33, 50, 62], [5, 35.7, 46, 27.9]],
  ['explorer-5.3', 1, 2, [6, 28.13, 94, 62], [5, 26.5, 90, 37.1]],
  ['explorer-5.3', 0, 0, [23.6, 21.33, 41.2, 62], [22.6, 19.7, 19.6, 43.9]],
  ['explorer-5.3', 0, 1, [41.2, 21.33, 94, 62], [40.2, 19.7, 54.8, 43.9]],
  ['explorer-7.2', 1, 0, [6, 5.01, 72, 29.33], [5, 3.4, 68, 27.5]],
  ['explorer-7.2', 1, 1, [6, 35.24, 94, 59.56], [5, 33.6, 90, 27.5]],
  ['explorer-7.2', 1, 2, [6, 65.46, 94, 89.78], [5, 63.9, 90, 27.5]],
  // The Jumble beats (fix diagrams, 2026-11-07): the mistake card (y 13-25.5 of 56.25) and the fix card (y 31.5-52.9), x 12-92.
  ['explorer-3.3', 3, 0, [12, 23.11, 92, 45.33], [11, 21.3, 82, 25.8]],
  ['explorer-3.3', 3, 1, [12, 56, 92, 94.04], [11, 54.2, 82, 41.6]],
  ['explorer-4.3', 3, 0, [12, 23.11, 92, 45.33], [11, 21.3, 82, 25.8]],
  ['explorer-4.3', 3, 1, [12, 56, 92, 94.04], [11, 54.2, 82, 41.6]],
  ['explorer-5.3', 3, 0, [12, 23.11, 92, 45.33], [11, 21.3, 82, 25.8]],
  ['explorer-5.3', 3, 1, [12, 56, 92, 94.04], [11, 54.2, 82, 41.6]],
  ['explorer-6.3', 3, 0, [12, 23.11, 92, 45.33], [11, 21.3, 82, 25.8]],
  ['explorer-6.3', 3, 1, [12, 56, 92, 94.04], [11, 54.2, 82, 41.6]],
  ['explorer-7.3', 3, 0, [12, 23.11, 92, 45.33], [11, 21.3, 82, 25.8]],
  ['explorer-7.3', 3, 1, [12, 56, 92, 94.04], [11, 54.2, 82, 41.6]],
  // Launchpad Unit 1, The Counting Patch (2026-11-12): the counters diagrams (rows to count, rows matched one to one, the
  // ten-frame) and 1.2's number line, measured with getBoundingClientRect on the rendered step pages at 390 px (and 1280).
  ['launchpad-1.1', 1, 0, [31.12, 25.1, 36.88, 35.34], [30.1, 23.5, 7.8, 13.5]],
  ['launchpad-1.1', 1, 1, [31.12, 25.1, 68.88, 35.34], [30.1, 23.5, 39.8, 13.5]],
  ['launchpad-1.1', 2, 0, [23.15, 25.1, 68.85, 35.34], [22.2, 23.5, 47.7, 13.5]],
  ['launchpad-1.1', 2, 1, [71.1, 25.1, 76.85, 35.34], [70.1, 23.5, 7.8, 13.5]],
  ['launchpad-1.1', 3, 0, [11.12, 25.1, 88.88, 35.34], [10.1, 23.5, 79.8, 13.5]],
  ['launchpad-1.1', 3, 1, [11.12, 39.32, 24.88, 49.56], [10.1, 37.7, 15.8, 13.5]],
  ['launchpad-1.1', 4, 0, [83.12, 25.1, 88.88, 35.34], [82.1, 23.5, 7.8, 13.5]],
  ['launchpad-1.1', 4, 1, [11.12, 39.32, 16.88, 49.56], [10.1, 37.7, 7.8, 13.5]],
  ['launchpad-1.1', 4, 2, [83.12, 39.32, 88.88, 49.56], [82.1, 37.7, 7.8, 13.5]],
  ['launchpad-1.2', 1, 0, [42.48, 24.86, 61.52, 58.68], [41.5, 23.3, 21.1, 37]],
  ['launchpad-1.2', 1, 1, [63.48, 24.86, 75.52, 33.81], [62.5, 23.3, 14.1, 12.2]],
  ['launchpad-1.2', 2, 0, [38.98, 24.86, 65.02, 33.81], [38, 23.3, 28.1, 12.2]],
  ['launchpad-1.2', 2, 1, [66.98, 49.73, 79.02, 58.68], [66, 48.1, 14.1, 12.2]],
  ['launchpad-1.2', 3, 0, [45.98, 24.86, 72.02, 58.68], [45, 23.3, 28.1, 37]],
  ['launchpad-1.2', 4, 0, [40.09, 59.38, 42.54, 81.63], [39.1, 57.8, 4.5, 25.5]],
  ['launchpad-1.2', 4, 1, [57.61, 59.38, 60.06, 81.63], [56.6, 57.8, 4.5, 25.5]],
  ['launchpad-1.3', 1, 0, [32.5, 23.13, 67.5, 35.56], [31.5, 21.5, 37, 15.7]],
  ['launchpad-1.3', 1, 1, [32.5, 23.13, 67.5, 60.81], [31.5, 21.5, 37, 41]],
  ['launchpad-1.3', 2, 0, [11, 23.13, 46, 60.81], [10, 21.5, 37, 41]],
  ['launchpad-1.3', 2, 1, [54.98, 24.87, 81.02, 60.81], [54, 23.3, 28.1, 39.2]],
  ['launchpad-1.3', 2, 2, [11, 23.13, 81.02, 60.81], [10, 21.5, 72.1, 41]],
  ['launchpad-1.3', 3, 0, [11, 23.13, 46, 60.81], [10, 21.5, 37, 41]],
  ['launchpad-1.3', 3, 1, [54.98, 24.87, 88.02, 60.81], [54, 23.3, 35.1, 39.2]],
  ['launchpad-1.3', 4, 0, [11, 23.13, 46, 60.81], [10, 21.5, 37, 41]],
  ['launchpad-1.3', 4, 1, [54.98, 24.87, 88.02, 60.81], [54, 23.3, 35.1, 39.2]],
  // Launchpad Unit 2, The Joining Pond (2026-11-12): counters in two parts (split, away, and in the ten-frame), 2.3's
  // number lines with hops and its two bars, measured the same way on the rendered step pages at 390 px.
  ['launchpad-2.1', 1, 0, [29.14, 25.1, 50.88, 50.18], [28.1, 23.5, 23.8, 28.3]],
  ['launchpad-2.1', 1, 1, [57.11, 25.1, 70.86, 50.18], [56.1, 23.5, 15.8, 28.3]],
  ['launchpad-2.1', 1, 2, [29.14, 25.1, 70.86, 50.18], [28.1, 23.5, 43.8, 28.3]],
  ['launchpad-2.1', 2, 0, [21.15, 25.1, 50.88, 50.18], [20.2, 23.5, 31.7, 28.3]],
  ['launchpad-2.1', 2, 1, [57.11, 25.1, 78.85, 50.18], [56.1, 23.5, 23.7, 28.3]],
  ['launchpad-2.1', 3, 0, [33.48, 24.86, 66.52, 46.25], [32.5, 23.3, 35, 24.6]],
  ['launchpad-2.1', 3, 1, [40.48, 37.3, 66.52, 46.25], [39.5, 35.7, 28, 12.1]],
  ['launchpad-2.1', 4, 0, [57.11, 25.1, 70.86, 50.18], [56.1, 23.5, 15.8, 28.3]],
  ['launchpad-2.1', 4, 1, [29.14, 25.1, 50.88, 50.18], [28.1, 23.5, 23.8, 28.3]],
  ['launchpad-2.2', 1, 0, [29.14, 25.1, 42.89, 50.18], [28.1, 23.5, 15.8, 28.3]],
  ['launchpad-2.2', 1, 1, [49.12, 25.1, 70.86, 50.18], [48.1, 23.5, 23.8, 28.3]],
  ['launchpad-2.2', 1, 2, [29.14, 25.1, 70.86, 50.18], [28.1, 23.5, 43.8, 28.3]],
  ['launchpad-2.2', 2, 0, [29.14, 25.1, 58.87, 50.18], [28.1, 23.5, 31.8, 28.3]],
  ['launchpad-2.2', 2, 1, [65.11, 25.1, 70.86, 50.18], [64.1, 23.5, 7.8, 28.3]],
  ['launchpad-2.2', 3, 0, [33.48, 24.86, 66.52, 46.25], [32.5, 23.3, 35, 24.6]],
  ['launchpad-2.2', 3, 1, [46.5, 35.55, 67.5, 47.99], [45.5, 33.9, 23, 15.7]],
  ['launchpad-2.2', 4, 0, [33.48, 24.86, 66.52, 46.25], [32.5, 23.3, 35, 24.6]],
  ['launchpad-2.2', 4, 1, [54.48, 37.3, 66.52, 46.25], [53.5, 35.7, 14, 12.1]],
  ['launchpad-2.3', 1, 0, [40.04, 59.38, 42.49, 81.64], [39, 57.8, 4.5, 25.4]],
  ['launchpad-2.3', 1, 1, [41.22, 25.1, 63.17, 60.44], [40.2, 23.5, 24, 38.5]],
  ['launchpad-2.3', 1, 2, [61.46, 59.38, 64.89, 81.64], [60.5, 57.8, 5.4, 25.4]],
  ['launchpad-2.3', 2, 0, [41.2, 24.58, 50, 60.44], [40.2, 23, 10.8, 39]],
  ['launchpad-2.3', 2, 1, [50, 24.58, 63.2, 60.44], [49, 23, 15.2, 39]],
  ['launchpad-2.3', 3, 0, [50, 24.58, 63.2, 60.44], [49, 23, 15.2, 39]],
  ['launchpad-2.3', 3, 1, [41.2, 24.58, 50, 60.44], [40.2, 23, 10.8, 39]],
  ['launchpad-2.3', 4, 0, [6, 13.42, 94, 38.23], [5, 11.8, 90, 28]],
  ['launchpad-2.3', 4, 1, [6, 43.58, 94, 68.4], [5, 42, 90, 28]],
  // Launchpad Unit 3, The Tens Trellis (2026-11-13): counters as tens and ones (sticks of ten and loose ones, one
  // number or two side by side), 3.1's place chart, and the number lines of 3.2 and 3.3, measured the same way on
  // the rendered step pages at 390 px.
  ['launchpad-3.1', 1, 0, [37.05, 23.11, 48.15, 82.19], [36, 21.5, 13.1, 62.3]],
  ['launchpad-3.1', 1, 1, [50.53, 43.2, 65.49, 82.19], [49.5, 41.6, 17, 42.2]],
  ['launchpad-3.1', 2, 0, [37.17, 23.11, 53.34, 82.19], [36.2, 21.5, 18.1, 62.3]],
  ['launchpad-3.1', 2, 1, [53.77, 43.2, 68.72, 82.19], [52.8, 41.6, 16.9, 42.2]],
  ['launchpad-3.1', 3, 0, [7.5, 16.02, 48.5, 78.6], [6.5, 14.4, 43, 65.8]],
  ['launchpad-3.1', 3, 1, [51.5, 16.02, 92.5, 78.6], [50.5, 14.4, 43, 65.8]],
  ['launchpad-3.1', 4, 0, [18.45, 23.15, 33.55, 74.13], [17.4, 21.5, 17.1, 54.2]],
  ['launchpad-3.1', 4, 1, [64.65, 23.15, 83.35, 74.13], [63.7, 21.5, 20.6, 54.2]],
  ['launchpad-3.2', 1, 0, [14.86, 23.11, 31.85, 58.67], [13.9, 21.5, 19, 38.8]],
  ['launchpad-3.2', 1, 1, [64.95, 23.11, 74.74, 58.67], [64, 21.5, 11.7, 38.8]],
  ['launchpad-3.2', 2, 0, [31.35, 32.89, 36.85, 58.67], [30.4, 31.3, 7.5, 29]],
  ['launchpad-3.2', 2, 1, [80.84, 43.56, 83.34, 58.67], [79.8, 42, 4.5, 18.3]],
  ['launchpad-3.2', 3, 0, [27.21, 59.38, 31.86, 81.64], [26.2, 57.8, 6.7, 25.4]],
  ['launchpad-3.2', 3, 1, [68.33, 59.38, 72.7, 81.64], [67.3, 57.8, 6.4, 25.4]],
  ['launchpad-3.2', 4, 0, [15.15, 23.15, 36.85, 74.13], [14.2, 21.5, 23.7, 54.2]],
  ['launchpad-3.2', 4, 1, [63.15, 23.15, 84.85, 74.13], [62.1, 21.5, 23.7, 54.2]],
  ['launchpad-3.3', 1, 0, [18.76, 23.11, 24.96, 58.67], [17.8, 21.5, 8.2, 38.8]],
  ['launchpad-3.3', 1, 1, [69.1, 23.11, 78.89, 58.67], [68.1, 21.5, 11.8, 38.8]],
  ['launchpad-3.3', 1, 2, [27.76, 32.89, 33.25, 58.67], [26.8, 31.3, 7.4, 29]],
  ['launchpad-3.3', 2, 0, [47.68, 59.38, 52.41, 81.64], [46.7, 57.8, 6.7, 25.4]],
  ['launchpad-3.3', 2, 1, [50, 25.1, 71.95, 60.44], [49, 23.5, 24, 38.5]],
  ['launchpad-3.3', 2, 2, [25.77, 59.38, 30.41, 81.64], [24.8, 57.8, 6.6, 25.4]],
  ['launchpad-3.3', 3, 0, [32.85, 43.56, 35.35, 58.67], [31.9, 42, 4.5, 18.3]],
  ['launchpad-3.3', 3, 1, [79.34, 32.89, 84.84, 58.67], [78.3, 31.3, 7.5, 29]],
  ['launchpad-3.3', 3, 2, [63.15, 23.11, 76.54, 58.67], [62.1, 21.5, 15.4, 38.8]],
  ['launchpad-3.3', 4, 0, [36.8, 24.58, 50, 60.44], [35.8, 23, 15.2, 39]],
  ['launchpad-3.3', 4, 1, [50, 24.58, 58.8, 60.44], [49, 23, 10.8, 39]],
  // Launchpad Unit 4, The Balance Bridge (2026-11-13): counters on a see-saw (`balance`: each side's blocks, a side's
  // two parts, the sign between the sides), a number line with a hop back, matched rows as pairs and an array of rows,
  // measured the same way on the rendered step pages at 390 px.
  ['launchpad-4.1', 1, 0, [25.83, 38.4, 34.22, 71.47], [24.8, 36.8, 10.4, 36.3]],
  ['launchpad-4.1', 1, 1, [66.38, 38.4, 73.57, 71.47], [65.4, 36.8, 9.2, 36.3]],
  ['launchpad-4.1', 1, 2, [48.61, 85.13, 51.39, 96.6], [47.6, 83.5, 4.8, 14.7]],
  ['launchpad-4.1', 2, 0, [25.99, 41.51, 35.64, 69.02], [25, 39.9, 11.6, 30.7]],
  ['launchpad-4.1', 2, 1, [65.79, 40.98, 75.77, 75.22], [64.8, 39.4, 12, 37.4]],
  ['launchpad-4.1', 2, 2, [48.22, 85.13, 51.78, 96.6], [47.2, 83.5, 5.6, 14.7]],
  ['launchpad-4.1', 3, 0, [26.43, 38.4, 33.62, 71.47], [25.4, 36.8, 9.2, 36.3]],
  ['launchpad-4.1', 3, 1, [65.78, 45.16, 74.17, 71.47], [64.8, 43.6, 10.4, 29.5]],
  ['launchpad-4.1', 4, 0, [22.61, 34.25, 39.35, 69.55], [21.6, 32.7, 18.7, 38.4]],
  ['launchpad-4.1', 4, 1, [64.5, 40.78, 77.06, 75.43], [63.5, 39.2, 14.6, 37.8]],
  ['launchpad-4.2', 1, 0, [23.93, 38.4, 31.13, 71.46], [22.9, 36.8, 9.2, 36.3]],
  ['launchpad-4.2', 1, 1, [32.72, 38.4, 36.12, 71.46], [31.7, 36.8, 5.4, 36.3]],
  ['launchpad-4.2', 1, 2, [64.48, 38.4, 75.47, 71.47], [63.5, 36.8, 13, 36.3]],
  ['launchpad-4.2', 2, 0, [74.63, 59.38, 78.06, 81.64], [73.6, 57.8, 5.5, 25.4]],
  ['launchpad-4.2', 2, 1, [41.22, 25.1, 76.35, 60.44], [40.2, 23.5, 37.1, 38.5]],
  ['launchpad-4.2', 2, 2, [40.04, 59.38, 42.49, 81.64], [39, 57.8, 4.5, 25.4]],
  ['launchpad-4.2', 3, 0, [22.61, 34.25, 39.35, 69.55], [21.6, 32.7, 18.7, 38.4]],
  ['launchpad-4.2', 3, 1, [64.5, 40.78, 77.06, 75.43], [63.5, 39.2, 14.6, 37.8]],
  ['launchpad-4.2', 4, 0, [28.48, 24.86, 68.52, 58.68], [27.5, 23.3, 42, 37]],
  ['launchpad-4.2', 4, 1, [70.48, 24.86, 89.52, 33.81], [69.5, 23.3, 21, 12.1]],
  ['launchpad-4.3', 1, 0, [45.98, 24.86, 72.02, 33.81], [45, 23.3, 28, 12.1]],
  ['launchpad-4.3', 1, 1, [45.98, 49.73, 72.02, 58.68], [45, 48.1, 28, 12.2]],
  ['launchpad-4.3', 2, 0, [45.98, 24.86, 65.02, 58.68], [45, 23.3, 21, 37]],
  ['launchpad-4.3', 2, 1, [66.98, 24.86, 72.02, 33.81], [66, 23.3, 7, 12.1]],
  ['launchpad-4.3', 3, 0, [24.53, 38.4, 35.52, 71.47], [23.5, 36.8, 13, 36.3]],
  ['launchpad-4.3', 3, 1, [61.98, 38.4, 77.96, 71.47], [61, 36.8, 18, 36.3]],
  ['launchpad-4.3', 4, 0, [20.98, 24.21, 79.03, 31.5], [20, 22.6, 60, 10.5]],
  ['launchpad-4.3', 4, 1, [20.98, 24.21, 79.03, 71.79], [20, 22.6, 60, 50.8]],
  // Launchpad Unit 5, The Hundreds Hedge (2026-11-13): counters as hundreds, tens and ones (`hundreds`: the flats, the
  // sticks, the loose ones, the name of an empty place), a place chart of three columns, number lines with hops of
  // five and ten and with two numbers to compare, and tens and ones side by side, measured the same way on the
  // rendered step pages at 390 px.
  ['launchpad-5.1', 1, 0, [30.12, 23.11, 50.1, 58.67], [29.1, 21.5, 22, 38.8]],
  ['launchpad-5.1', 1, 1, [54.1, 23.11, 59.89, 58.67], [53.1, 21.5, 7.8, 38.8]],
  ['launchpad-5.1', 2, 0, [27.02, 23.11, 50, 58.67], [26, 21.5, 25, 38.8]],
  ['launchpad-5.1', 2, 1, [54, 23.11, 66.59, 58.67], [53, 21.5, 14.6, 38.8]],
  ['launchpad-5.1', 2, 2, [70.58, 44.09, 72.98, 58.67], [69.6, 42.5, 4.4, 17.8]],
  ['launchpad-5.1', 3, 0, [25.89, 23.11, 54.85, 58.67], [24.9, 21.5, 31, 38.8]],
  ['launchpad-5.1', 3, 1, [47.97, 61.69, 62.13, 71.52], [47, 60.1, 16.1, 13]],
  ['launchpad-5.1', 3, 2, [68.82, 33.78, 74.11, 58.67], [67.8, 32.2, 7.3, 28.1]],
  ['launchpad-5.1', 4, 0, [7.5, 16.02, 33.83, 78.6], [6.5, 14.4, 28.3, 65.8]],
  ['launchpad-5.1', 4, 1, [36.83, 16.02, 63.16, 78.6], [35.8, 14.4, 28.4, 65.8]],
  ['launchpad-5.1', 4, 2, [66.17, 16.02, 92.5, 78.6], [65.2, 14.4, 28.3, 65.8]],
  ['launchpad-5.2', 1, 0, [26.95, 59.38, 29.15, 81.64], [26, 57.8, 4.1, 25.4]],
  ['launchpad-5.2', 1, 1, [28.05, 25.1, 71.95, 60.44], [27.1, 23.5, 45.9, 38.5]],
  ['launchpad-5.2', 1, 2, [71.95, 25.1, 96.25, 81.64], [71, 23.5, 26.3, 59.7]],
  ['launchpad-5.2', 2, 0, [24.67, 59.38, 31.48, 81.64], [23.7, 57.8, 8.8, 25.4]],
  ['launchpad-5.2', 2, 1, [28.05, 25.1, 71.95, 60.44], [27.1, 23.5, 45.9, 38.5]],
  ['launchpad-5.2', 2, 2, [71.95, 25.1, 97.43, 81.64], [71, 23.5, 27.4, 59.7]],
  ['launchpad-5.2', 3, 0, [25.62, 59.38, 32.19, 81.63], [24.6, 57.8, 8.6, 25.4]],
  ['launchpad-5.2', 3, 1, [55.02, 59.38, 60.9, 81.63], [54, 57.8, 7.9, 25.4]],
  ['launchpad-5.2', 4, 0, [20.18, 59.38, 27.15, 81.63], [19.2, 57.8, 9, 25.4]],
  ['launchpad-5.2', 4, 1, [72.96, 59.38, 80, 81.63], [72, 57.8, 9, 25.4]],
  ['launchpad-5.3', 1, 0, [16.96, 23.11, 35.05, 58.67], [16, 21.5, 20, 38.8]],
  ['launchpad-5.3', 1, 1, [66.75, 23.11, 81.24, 58.67], [65.8, 21.5, 16.4, 38.8]],
  ['launchpad-5.3', 2, 0, [31.56, 23.11, 61.14, 69.33], [30.6, 21.5, 31.5, 49.4]],
  ['launchpad-5.3', 2, 1, [65.14, 36.44, 68.44, 69.34], [64.1, 34.8, 5.3, 36.1]],
  ['launchpad-5.3', 3, 0, [31.56, 23.11, 61.14, 69.33], [30.6, 21.5, 31.5, 49.4]],
  ['launchpad-5.3', 3, 1, [65.14, 56.71, 68.44, 69.34], [64.1, 55.1, 5.3, 15.8]],
  ['launchpad-5.3', 4, 0, [28, 24.58, 42.67, 60.44], [27, 23, 16.7, 39]],
  ['launchpad-5.3', 4, 1, [42.67, 24.58, 79.33, 60.44], [41.7, 23, 38.6, 39]],
  // Launchpad Unit 6, The Shape Shed (2026-11-13): drawn shapes with their names (an upside-down, a thin and a
  // right-angled triangle, a turned square, shapes shown made of smaller shapes), a shape strip, a circle cut in equal
  // shares (`pie`), fraction bars and a bar cut in shares that are not equal, measured the same way at 390 px.
  ['launchpad-6.1', 1, 0, [10.56, 28.89, 30.77, 86.97], [9.6, 27.3, 22.2, 61.3]],
  ['launchpad-6.1', 1, 1, [40.9, 28.27, 59.1, 86.97], [39.9, 26.7, 20.2, 61.9]],
  ['launchpad-6.1', 1, 2, [67.67, 26.49, 91, 86.97], [66.7, 24.9, 25.3, 63.7]],
  ['launchpad-6.1', 2, 0, [6, 24.89, 34, 78.22], [5.0, 23.3, 30.0, 56.5]],
  ['launchpad-6.1', 2, 1, [36, 24.89, 64, 78.22], [35.0, 23.3, 30.0, 56.5]],
  ['launchpad-6.1', 2, 2, [66, 24.89, 94, 78.22], [65.0, 23.3, 30.0, 56.5]],
  ['launchpad-6.1', 3, 0, [10.56, 28.89, 30.77, 86.97], [9.6, 27.3, 22.2, 61.3]],
  ['launchpad-6.1', 3, 1, [38.61, 28.89, 61.39, 86.97], [37.6, 27.3, 24.8, 61.3]],
  ['launchpad-6.1', 3, 2, [67.78, 26.24, 90.88, 86.97], [66.8, 24.6, 25.1, 64.0]],
  ['launchpad-6.1', 4, 0, [17.86, 26.42, 38.14, 86.97], [16.9, 24.8, 22.2, 63.8]],
  ['launchpad-6.1', 4, 1, [59, 21.33, 85, 86.97], [58.0, 19.7, 28.0, 68.9]],
  ['launchpad-6.2', 1, 0, [11.57, 28.27, 29.77, 86.97], [10.6, 26.7, 20.2, 61.9]],
  ['launchpad-6.2', 1, 1, [40.9, 28.27, 59.1, 86.97], [39.9, 26.7, 20.2, 61.9]],
  ['launchpad-6.2', 1, 2, [70.23, 28.27, 88.43, 86.97], [69.2, 26.7, 20.2, 61.9]],
  ['launchpad-6.2', 2, 0, [11.57, 28.27, 59.1, 86.97], [10.6, 26.7, 49.5, 61.9]],
  ['launchpad-6.2', 2, 1, [67.67, 34.08, 91, 86.97], [66.7, 32.5, 25.3, 56.1]],
  ['launchpad-6.2', 3, 0, [9, 32, 32.33, 86.97], [8.0, 30.4, 25.3, 58.2]],
  ['launchpad-6.2', 3, 1, [38.33, 26.49, 61.67, 86.97], [37.3, 24.9, 25.4, 63.7]],
  ['launchpad-6.2', 3, 2, [67.67, 26.49, 91, 86.97], [66.7, 24.9, 25.3, 63.7]],
  ['launchpad-6.2', 4, 0, [17.86, 26.42, 38.14, 86.97], [16.9, 24.8, 22.2, 63.8]],
  ['launchpad-6.2', 4, 1, [60.74, 27.11, 83.26, 86.97], [59.7, 25.5, 24.6, 63.1]],
  ['launchpad-6.3', 1, 0, [50, 15.11, 66.5, 73.78], [49.0, 13.5, 18.5, 61.9]],
  ['launchpad-6.3', 1, 1, [33.5, 15.11, 66.5, 73.78], [32.5, 13.5, 35.0, 61.9]],
  ['launchpad-6.3', 2, 0, [50, 15.11, 66.5, 44.44], [49.0, 13.5, 18.5, 32.5]],
  ['launchpad-6.3', 2, 1, [33.5, 15.11, 66.5, 73.78], [32.5, 13.5, 35.0, 61.9]],
  ['launchpad-6.3', 3, 0, [6, 14.22, 50, 29.33], [5.5, 13.3, 45.0, 16.9]],
  ['launchpad-6.3', 3, 1, [6, 44.44, 35.33, 59.56], [5.5, 43.5, 30.3, 17.0]],
  ['launchpad-6.3', 3, 2, [6, 74.67, 28, 89.78], [5.5, 73.8, 22.9, 16.9]],
  ['launchpad-6.3', 4, 0, [6, 23.11, 94, 38.22], [5.0, 22.2, 90.0, 16.9]],
  ['launchpad-6.3', 4, 1, [6, 53.33, 94, 68.44], [5.0, 52.4, 90.0, 16.9]],
  // Launchpad Unit 7, The Measuring Meadow, and the tier's finale deck, The Garden Gate (2026-11-13): cubes in a
  // counted row, bars with and without gaps, a number line as a ruler, clock faces (the spinner's `clock`: a hand
  // with the number it points to, the minutes counted by fives), a table of coin values, a tally, two matched rows,
  // bar graphs, and for the finale sticks of ten, hops to ten and a level see-saw, measured the same way at 390 px.
  ['launchpad-7.1', 1, 0, [27.15, 25.1, 32.9, 35.34], [26.1, 23.5, 7.8, 13.4]],
  ['launchpad-7.1', 1, 1, [27.15, 25.1, 72.85, 35.34], [26.1, 23.5, 47.7, 13.4]],
  ['launchpad-7.1', 1, 2, [36.88, 40.01, 63.12, 49.29], [35.9, 38.4, 28.2, 12.5]],
  ['launchpad-7.1', 2, 0, [6.06, 23.11, 93.94, 38.22], [5.1, 21.5, 89.8, 18.3]],
  ['launchpad-7.1', 2, 1, [6.06, 53.33, 93.94, 68.44], [5.1, 51.7, 89.8, 18.3]],
  ['launchpad-7.1', 3, 0, [4.87, 59.38, 7.32, 81.64], [3.9, 57.8, 4.4, 25.4]],
  ['launchpad-7.1', 3, 1, [75.24, 59.38, 77.69, 81.64], [74.2, 57.8, 4.5, 25.4]],
  ['launchpad-7.1', 3, 2, [6.07, 25.1, 76.36, 60.44], [5.1, 23.5, 72.3, 38.5]],
  ['launchpad-7.1', 4, 0, [40.13, 59.38, 42.3, 81.64], [39.1, 57.8, 4.2, 25.4]],
  ['launchpad-7.1', 4, 1, [41.21, 25.1, 93.93, 60.44], [40.2, 23.5, 54.7, 38.5]],
  ['launchpad-7.2', 1, 0, [50, 40.66, 63.63, 48.3], [49, 39.1, 15.6, 10.8]],
  ['launchpad-7.2', 1, 1, [48.25, 18.37, 51.75, 44.44], [47.2, 16.8, 5.5, 29.2]],
  ['launchpad-7.2', 1, 2, [70.49, 40.21, 86.71, 48.39], [69.5, 38.6, 18.2, 11.4]],
  ['launchpad-7.2', 2, 0, [48.81, 44.44, 51.26, 70.6], [47.8, 42.8, 4.5, 29.4]],
  ['launchpad-7.2', 2, 1, [50, 40.66, 63.63, 48.3], [49, 39.1, 15.6, 10.8]],
  ['launchpad-7.2', 2, 2, [21.33, 40.21, 29.51, 48.39], [20.3, 38.6, 10.2, 11.4]],
  ['launchpad-7.2', 3, 0, [58.85, 10.69, 68.91, 30.64], [57.9, 9.1, 12.0, 23.1]],
  ['launchpad-7.2', 3, 1, [42.8, 44.45, 50, 67.57], [41.8, 42.9, 9.2, 26.3]],
  ['launchpad-7.2', 3, 2, [9.93, 40.22, 25.5, 48.39], [8.9, 38.6, 17.6, 11.4]],
  ['launchpad-7.2', 4, 0, [9.85, 23.94, 24.35, 45.64], [8.8, 22.3, 16.6, 24.9]],
  ['launchpad-7.2', 4, 1, [34.28, 23.94, 43.73, 45.64], [33.3, 22.3, 11.4, 24.9]],
  ['launchpad-7.2', 4, 2, [55.36, 23.94, 66.63, 45.64], [54.4, 22.3, 13.2, 24.9]],
  ['launchpad-7.2', 4, 3, [77.02, 23.94, 88.93, 45.64], [76.0, 22.3, 13.9, 24.9]],
  ['launchpad-7.3', 1, 0, [6.04, 23.11, 93.96, 39.82], [5.0, 21.5, 90.0, 19.9]],
  ['launchpad-7.3', 1, 1, [6.04, 39.82, 93.96, 56.53], [5.0, 38.2, 90.0, 19.9]],
  ['launchpad-7.3', 1, 2, [6.04, 56.53, 93.96, 73.24], [5.0, 54.9, 90.0, 19.9]],
  ['launchpad-7.3', 2, 0, [24.7, 24.85, 75.52, 34], [23.7, 23.2, 52.8, 12.4]],
  ['launchpad-7.3', 2, 1, [22.6, 49.74, 54.52, 58.7], [21.6, 48.1, 33.9, 12.2]],
  ['launchpad-7.3', 2, 2, [56.48, 24.85, 75.52, 33.81], [55.5, 23.2, 21.0, 12.2]],
  ['launchpad-7.3', 3, 0, [23.12, 26.04, 35.08, 88.75], [22.1, 24.4, 14.0, 65.9]],
  ['launchpad-7.3', 3, 1, [59.6, 17.45, 70.39, 88.75], [58.6, 15.8, 12.8, 74.5]],
  ['launchpad-7.3', 3, 2, [77.53, 51.82, 88.62, 88.75], [76.5, 50.2, 13.1, 40.1]],
  ['launchpad-7.3', 4, 0, [31, 26.06, 45, 88.72], [30, 24.5, 16, 65.8]],
  ['launchpad-7.3', 4, 1, [67, 51.82, 81, 88.72], [66, 50.2, 16, 40.1]],
  ['launchpad-7.4', 2, 0, [36.2, 23.11, 51.45, 82.18], [35.2, 21.5, 17.2, 62.3]],
  ['launchpad-7.4', 2, 1, [52.76, 36.44, 67.86, 82.18], [51.8, 34.8, 17.1, 49.0]],
  ['launchpad-7.4', 3, 0, [18.62, 25.1, 43.72, 60.44], [17.6, 23.5, 27.1, 38.5]],
  ['launchpad-7.4', 3, 1, [43.72, 25.1, 81.38, 60.44], [42.7, 23.5, 39.7, 38.5]],
  ['launchpad-7.4', 4, 0, [23.97, 38.4, 36.14, 96.6], [23.0, 36.8, 14.1, 61.4]],
  ['launchpad-7.4', 4, 1, [64.09, 45.16, 75.86, 96.6], [63.1, 43.6, 13.8, 54.6]],
  // The Pro welcome, Welcome to the Towers (2026-11-14): the first two drawings of the Pro diagram pack in a deck, a double
  // number line (2 : 3 scaled; its pairs "2 over 3" and "4 over 6", and the "?" under 8) and an upright number line drawn as
  // a thermometer (the +8° hop from −5, and the point at 3°C). Measured with getBoundingClientRect on the rendered step
  // page at 390 px (and 1280): each target is the union of the drawn elements its box wraps.
  ['pro-0.1', 2, 0, [29.26, 25.74, 31.8, 81.24], [28.2, 24.2, 4.7, 58.6]],
  ['pro-0.1', 2, 1, [47.62, 25.74, 50.45, 81.24], [46.6, 24.2, 4.9, 58.6]],
  ['pro-0.1', 2, 2, [82.45, 70.76, 89.44, 82.13], [81.7, 69.3, 8.6, 14.2]],
  ['pro-0.1', 3, 0, [60.79, 37.42, 70.15, 62.49], [59.6, 35.6, 12, 28.4]],
  ['pro-0.1', 3, 1, [44.6, 32.63, 56.64, 42.45], [43.6, 31.1, 14.1, 12.9]],
  // Pro Unit 1, The Mixing Tower (1.1-1.3): 12 diagrams, 26 steps, measured on the rendered step pages at 390 px.
  ['pro-1.1', 1, 0, [6.05, 37.33, 41.21, 52.44], [5.0, 35.7, 37.2, 18.3]],
  ['pro-1.1', 1, 1, [41.21, 37.33, 93.95, 52.44], [40.2, 35.7, 54.8, 18.3]],
  ['pro-1.1', 2, 0, [29.26, 25.74, 31.8, 81.24], [28.3, 24.1, 4.5, 58.7]],
  ['pro-1.1', 2, 1, [47.62, 25.74, 50.45, 81.24], [46.6, 24.1, 4.9, 58.7]],
  ['pro-1.1', 2, 2, [83.95, 25.74, 87.94, 81.24], [83.0, 24.1, 5.9, 58.7]],
  ['pro-1.1', 3, 0, [6, 34.85, 94, 48.35], [5, 33.2, 90, 16.8]],
  ['pro-1.1', 3, 1, [6, 61.85, 94, 75.34], [5, 60.2, 90, 16.7]],
  ['pro-1.1', 4, 0, [6, 13.42, 94, 38.23], [5, 11.8, 90, 28.0]],
  ['pro-1.1', 4, 1, [6, 43.58, 94, 68.4], [5, 42.0, 90, 28.0]],
  ['pro-1.2', 1, 0, [83.95, 25.74, 87.94, 81.24], [83.0, 24.1, 5.9, 58.7]],
  ['pro-1.2', 1, 1, [29.26, 25.74, 31.8, 81.24], [28.3, 24.1, 4.5, 58.7]],
  ['pro-1.2', 2, 0, [23.61, 21.33, 41.2, 48.36], [22.6, 19.7, 19.6, 30.3]],
  ['pro-1.2', 2, 1, [76.39, 21.33, 87, 48.36], [75.4, 19.7, 12.6, 30.3]],
  ['pro-1.2', 3, 0, [40.23, 25.74, 43.06, 81.24], [39.2, 24.1, 4.9, 58.7]],
  ['pro-1.2', 3, 1, [25.56, 25.74, 28.11, 81.24], [24.6, 24.1, 4.5, 58.7]],
  ['pro-1.2', 3, 2, [83.82, 25.74, 88.08, 81.24], [82.8, 24.1, 6.3, 58.7]],
  ['pro-1.2', 4, 0, [29.56, 30.34, 46.47, 88.75], [28.6, 28.7, 18.9, 61.6]],
  ['pro-1.2', 4, 1, [65.54, 43.22, 82.39, 88.75], [64.5, 41.6, 18.9, 48.7]],
  ['pro-1.3', 1, 0, [6.09, 39.11, 32.43, 68.85], [5.1, 37.5, 28.3, 32.9]],
  ['pro-1.3', 1, 1, [32.43, 39.11, 93.91, 68.85], [31.4, 37.5, 63.5, 32.9]],
  ['pro-1.3', 2, 0, [6.05, 37.33, 14.84, 52.44], [5.0, 35.7, 10.8, 18.3]],
  ['pro-1.3', 2, 1, [6.05, 37.33, 32.42, 52.44], [5.0, 35.7, 28.4, 18.3]],
  ['pro-1.3', 3, 0, [6, 37.33, 28, 52.44], [5, 35.7, 24, 18.3]],
  ['pro-1.3', 3, 1, [6, 27.59, 94, 52.44], [5, 26.0, 90, 28.0]],
  ['pro-1.3', 4, 0, [31.76, 25.74, 41.61, 81.24], [30.8, 24.1, 11.8, 58.7]],
  ['pro-1.3', 4, 1, [80.48, 25.74, 91.41, 81.24], [79.5, 24.1, 12.9, 58.7]],
  // Pro Unit 2, The Cold Store (2026-11-14): 2.1 two tape diagrams of fraction division (the pot's liters over the jars: 3 over
  // six halves; 4 1/2 over six jars of 3/4); 2.2 a thermometer (0°, the point at −8°C, the mark 3°) and a flat line with the two
  // 6-step hops to 6 and −6; 2.3 an upright line (the +10 hop from −6, the point at 4) and a thermometer (the mark −2°, the +5
  // hop). Measured with getBoundingClientRect on the rendered step pages at 390 px, as the welcome's were.
  ['pro-2.1', 1, 0, [6.06, 23.11, 93.93, 38.22], [5.1, 21.5, 89.8, 18.3]],
  ['pro-2.1', 1, 1, [6.06, 53.33, 35.34, 68.44], [5.1, 51.7, 30.7, 18.3]],
  ['pro-2.1', 1, 2, [6.06, 53.33, 93.9, 68.44], [5.1, 51.7, 89.8, 18.3]],
  ['pro-2.1', 2, 0, [6.06, 23.11, 93.93, 38.22], [5.1, 21.5, 89.8, 18.3]],
  ['pro-2.1', 2, 1, [6.06, 53.33, 35.34, 68.44], [5.1, 51.7, 30.7, 18.3]],
  ['pro-2.1', 2, 2, [6.06, 53.33, 93.9, 68.44], [5.1, 51.7, 89.8, 18.3]],
  ['pro-2.2', 1, 0, [31.91, 35.14, 39.4, 42.77], [30.9, 34.4, 9.5, 9.1]],
  ['pro-2.2', 1, 1, [44.6, 63.44, 59.18, 73.26], [43.6, 61.8, 16.6, 13.1]],
  ['pro-2.2', 1, 2, [32.12, 24.13, 39.4, 31.77], [31.1, 23.4, 9.3, 9.1]],
  ['pro-2.2', 2, 0, [17.05, 25.1, 50, 60.44], [16.1, 23.5, 34.9, 38.5]],
  ['pro-2.2', 2, 1, [50, 25.1, 82.95, 60.44], [49, 23.5, 35, 38.5]],
  ['pro-2.3', 1, 0, [60.79, 36.56, 70.02, 72.3], [59.8, 35, 11.2, 38.9]],
  ['pro-2.3', 1, 1, [39.7, 31.79, 49.67, 41.58], [38.7, 30.2, 12, 13]],
  ['pro-2.3', 2, 0, [30.39, 54.2, 39.4, 61.83], [29.4, 52.6, 11, 10.8]],
  ['pro-2.3', 2, 1, [60.79, 28.62, 68.6, 59.56], [59.8, 27, 9.8, 34.2]],
  // Pro Unit 3, The Machine Hall (2026-11-14): 3.1 two operation flows (n, then times 3 with 3n, then plus 5 with 3n + 5; the same
  // line with 4, 12 and 17); 3.2 two tables of inputs and outputs (the head row, the column for x = 1 and the last column of 3(x + 2)
  // and 3x + 6; the columns for x = 2 and x = 3 of 2x and x²); 3.3 a flow with its way back (the output 23, the undo of plus 5, the
  // undo of times 3) and a number line with a ray (the open end at 8, the ray to its left). Measured with getBoundingClientRect on
  // the rendered step pages at 390 px, as Unit 2's were; the flow and ray boxes are the ones diagramParts hands out.
  ['pro-3.1', 1, 0, [6.05, 26.67, 21.03, 48], [5, 24.9, 17, 24.9]],
  ['pro-3.1', 1, 1, [24.28, 26.67, 57.49, 48], [23.3, 24.9, 35.2, 24.9]],
  ['pro-3.1', 1, 2, [60.74, 26.67, 93.95, 48], [59.8, 24.9, 35.2, 24.9]],
  ['pro-3.1', 2, 0, [6.05, 26.67, 21.03, 48], [5, 24.9, 17, 24.9]],
  ['pro-3.1', 2, 1, [24.28, 26.67, 57.49, 48], [23.3, 24.9, 35.2, 24.9]],
  ['pro-3.1', 2, 2, [60.74, 26.67, 93.95, 48], [59.8, 24.9, 35.2, 24.9]],
  ['pro-3.2', 1, 0, [6.05, 21.33, 93.95, 34.84], [5.1, 19.7, 89.8, 16.7]],
  ['pro-3.2', 1, 1, [41.21, 21.33, 58.79, 61.87], [40.2, 19.7, 19.6, 43.8]],
  ['pro-3.2', 1, 2, [76.37, 21.33, 93.95, 61.87], [75.4, 19.7, 19.5, 43.8]],
  ['pro-3.2', 2, 0, [58.79, 21.33, 76.37, 61.87], [57.8, 19.7, 19.6, 43.8]],
  ['pro-3.2', 2, 1, [76.37, 21.33, 93.95, 61.87], [75.4, 19.7, 19.5, 43.8]],
  ['pro-3.3', 1, 0, [78.99, 26.67, 93.98, 48], [78, 24.9, 17, 24.9]],
  ['pro-3.3', 1, 1, [50.76, 48.89, 84.69, 70.4], [50.8, 47.3, 34.9, 24.9]],
  ['pro-3.3', 1, 2, [14.28, 48.89, 48.2, 70.4], [14.3, 47.3, 34.9, 24.9]],
  ['pro-3.3', 3, 0, [62.65, 60.44, 66.65, 67.56], [61.4, 58.1, 6.6, 11.7]],
  ['pro-3.3', 3, 1, [4.07, 60.44, 66.65, 67.56], [3.2, 58.1, 64.8, 11.7]],
  // Pro Unit 4, The Map Room (2026-11-15): 4.1 a table of hours and kilometers (the column for 1 hour, the column for 3 hours, the row
  // of kilometers for each hour) and a coordinate plane (the origin, the point (1, 3), the line d = 3t); 4.2 a double number line of
  // map centimeters and ground meters (1 and 250, 4 and 1000, the unknown under 6) and a field plan of 3 by 2 squares (its top label,
  // its side label, the six squares); 4.3 a percent bar (the whole tank, the part that is gone with its label) and a double number line
  // of meters off and percent (1 and 2%, 2 and 4%). Measured with getBoundingClientRect on the drawn diagrams at 390 px, as Unit 3's were.
  ['pro-4.1', 1, 0, [28, 21.33, 50, 61.87], [27, 19.7, 24, 43.8]],
  ['pro-4.1', 1, 1, [72, 21.33, 94, 61.87], [71, 19.7, 24, 43.8]],
  ['pro-4.1', 1, 2, [6, 48.36, 94, 61.87], [5, 46.7, 90, 16.8]],
  ['pro-4.1', 3, 0, [35.1, 62.22, 38.3, 73.88], [34.1, 60.6, 5.2, 14.9]],
  ['pro-4.1', 3, 1, [44.1, 48, 58.71, 61.49], [43.1, 46.4, 16.6, 16.7]],
  ['pro-4.1', 3, 2, [37.75, 9.83, 78.41, 63.41], [36.7, 8.2, 42.7, 56.8]],
  ['pro-4.2', 1, 0, [21.18, 26.23, 27.48, 80.58], [20.2, 24.6, 8.3, 57.6]],
  ['pro-4.2', 1, 1, [57.13, 26.23, 65.53, 80.58], [56.1, 24.6, 10.4, 57.6]],
  ['pro-4.2', 1, 2, [82.5, 70.76, 89.5, 82.13], [81.5, 69.2, 9, 14.5]],
  ['pro-4.2', 3, 0, [44.56, 18.23, 61.59, 25.35], [43.6, 16.6, 19, 10.3]],
  ['pro-4.2', 3, 1, [24.01, 35.83, 41.04, 42.95], [23, 34.2, 19, 10.4]],
  ['pro-4.2', 3, 2, [42.5, 26.67, 63.5, 51.56], [41.5, 25.1, 23, 28.1]],
  ['pro-4.3', 1, 0, [6, 14.22, 94, 30.22], [5, 12.6, 90, 19.2]],
  ['pro-4.3', 1, 1, [72, 39.11, 94.13, 68.7], [71, 37.5, 24.1, 32.8]],
  ['pro-4.3', 3, 0, [23.65, 26.23, 29.95, 80.58], [22.7, 24.6, 8.2, 57.6]],
  ['pro-4.3', 3, 1, [38.45, 26.23, 44.75, 80.58], [37.5, 24.6, 8.2, 57.6]],
  // Pro Unit 5, The Sky Wires (2026-11-15): six coordinate planes. 5.1 a line from A to B (island B with its letter, the rise and run
  // with their two labels, the line with its arrowheads) and a small stair and a big stair under one line; 5.2 the line y = 0.5x + 2
  // (its start on the y-axis, its rise and run, the point at x = 6) and four points of y = x²; 5.3 two lines that cross (each line with
  // its letter, the crossing point) and two parallel lines with their rules. Measured with getBoundingClientRect on the rendered step
  // pages at 390 px: each target is the drawn part together with its own label, and each box is that target with the usual margin.
  ['pro-5.1', 1, 0, [44.13,17.5,50.6,31.29], [43.1,15.9,8.5,17]],
  ['pro-5.1', 1, 1, [26.23,28.44,61.68,89.24], [25.2,26.8,37.5,64]],
  ['pro-5.1', 1, 2, [26.23,8.18,56.59,89.24], [25.2,6.6,32.4,84.2]],
  ['pro-5.1', 2, 0, [33,50.84,41,57.95], [32,49.2,10,10.4]],
  ['pro-5.1', 2, 1, [41,29.51,77.53,59.7], [40,27.9,38.5,33.4]],
  ['pro-5.1', 2, 2, [25,22.24,73,65.22], [24,20.6,50,46.2]],
  ['pro-5.2', 1, 0, [24.63,66.13,27.83,71.82], [23.6,64.5,5.2,8.9]],
  ['pro-5.2', 1, 1, [37.62,38.58,72.91,67.7], [36.6,37,37.3,32.3]],
  ['pro-5.2', 1, 2, [58.79,35.73,61.98,41.42], [57.8,34.1,5.2,8.9]],
  ['pro-5.2', 4, 0, [43.8,78.29,46.99,83.98], [42.8,76.7,5.2,8.9]],
  ['pro-5.2', 4, 1, [52.91,13.44,56.1,19.13], [51.9,11.8,5.2,8.9]],
  ['pro-5.3', 1, 0, [26.14,8.18,48.63,79.11], [25.1,6.6,24.5,74.1]],
  ['pro-5.3', 1, 1, [26.23,16,66.08,89.24], [25.2,14.4,41.9,76.4]],
  ['pro-5.3', 1, 2, [36.02,35.73,39.21,41.42], [35,34.1,5.2,8.9]],
  ['pro-5.3', 3, 0, [26.14,8.18,61.84,79.11], [25.1,6.6,37.7,74.1]],
  ['pro-5.3', 3, 1, [7.59,8.18,37.71,48.71], [6.6,6.6,32.1,43.7]],
  // Pro Unit 6, The Drafting Keep (2026-11-15): 6.1 a box's net (the front, its twin the back, an end), a right triangle (the triangle,
  // its base, its height) and a roof prism's net (an end, the bottom rectangle, a sloping side); 6.2 two beams crossing (the known
  // angle, the one next to it, the one across), a slide on the plane (the stone before and after) and a dilation (the window, its
  // copy, the origin); 6.3 the ladder's right triangle (the wall, the foot, the ladder) and two towers on a grid (A, B, the slope
  // triangle). The target of each is the layout's own bounds for that part (the numbers the drawing is drawn from), or the part's
  // box less the usual margin where the part takes in its name; every ring was checked on the drawn slide.
  ['pro-6.1', 1, 0, [34, 34.07, 53, 56.59], [32.8, 31.9, 21.4, 26.8]],
  ['pro-6.1', 1, 1, [65.67, 34.07, 84.67, 56.59], [64.5, 31.9, 21.4, 26.8]],
  ['pro-6.1', 1, 2, [21.33, 34.07, 34, 56.59], [20.1, 31.9, 15.1, 26.8]],
  ['pro-6.1', 3, 0, [32.33, 24.89, 73.67, 80], [30.7, 22, 44.5, 60.8]],
  ['pro-6.1', 3, 1, [49.3, 83.91, 56.7, 91.73], [48.1, 81.8, 9.8, 12.1]],
  ['pro-6.1', 3, 2, [22.54, 48.53, 29.93, 56.36], [21.3, 46.4, 9.8, 12.1]],
  ['pro-6.1', 4, 0, [45.5, 11.56, 60.5, 29.33], [44.3, 9.4, 17.4, 22]],
  ['pro-6.1', 4, 1, [45.5, 29.33, 60.5, 64.89], [44.3, 27.2, 17.4, 39.8]],
  ['pro-6.1', 4, 2, [33, 29.33, 45.5, 64.89], [31.8, 27.2, 14.9, 39.8]],
  ['pro-6.2', 1, 0, [50, 27.62, 64.3, 50.67], [49.2, 26.2, 15.9, 25.9]],
  ['pro-6.2', 1, 1, [34.54, 25.76, 56.53, 50.67], [33.7, 24.3, 23.6, 27.8]],
  ['pro-6.2', 1, 2, [35.7, 50.67, 50, 73.71], [34.9, 49.2, 15.9, 25.9]],
  ['pro-6.2', 2, 0, [13.1, 57.0, 38.9, 88.8], [12.1, 55.4, 27.8, 35]],
  ['pro-6.2', 2, 1, [51, 11.5, 76.6, 48.6], [50, 9.9, 27.6, 40.3]],
  ['pro-6.2', 4, 0, [25.5, 47.0, 46.1, 86.5], [24.5, 45.4, 22.6, 42.7]],
  ['pro-6.2', 4, 1, [33.4, 11.8, 67.9, 70.8], [32.4, 10.2, 36.5, 62.2]],
  ['pro-6.2', 4, 2, [18.94, 85.69, 24.94, 98.13], [18.9, 85.7, 6, 12.4]],
  ['pro-6.3', 1, 0, [31.58, 48.53, 38.98, 56.36], [30.4, 46.4, 9.8, 12.1]],
  ['pro-6.3', 1, 1, [49.3, 83.91, 56.7, 91.73], [48.1, 81.8, 9.8, 12.1]],
  ['pro-6.3', 1, 2, [55.32, 42.78, 58.24, 52.03], [54.1, 40.6, 5.3, 13.5]],
  ['pro-6.3', 3, 0, [33.6, 61.6, 54.9, 75.3], [32.6, 60, 23.3, 16.9]],
  ['pro-6.3', 3, 1, [53.1, 10.5, 74.4, 24.2], [52.1, 8.9, 23.3, 16.9]],
  ['pro-6.3', 3, 2, [34.6, 17.1, 64.6, 68.7], [33.6, 15.5, 32, 54.8]],
  // Pro Unit 7, The Test Range (2026-11-15): 7.1 a dot plot of nine landings (the four before the middle, the three at 14 with
  // their label) and a box plot (the box with its quartiles, the median, the whiskers with the lowest and highest); 7.2 the
  // probability line (0, 1, the point 0.3) and the table of a gate and a bin (the two rows, the six outcomes, R3); 7.3 two box
  // plots (A's median, B's median, B's box with its quartiles) and a scatter plot (the points, the trend line, the outlier).
  // Measured with getBoundingClientRect on the drawn diagrams at 390 px, as Unit 4's were.
  ['pro-7.1', 1, 0, [15.31, 44.98, 40.7, 58.49], [14.3, 43.3, 27.4, 16.8]],
  ['pro-7.1', 1, 1, [48.25, 37.51, 51.96, 81.64], [47.2, 35.9, 5.8, 47.4]],
  ['pro-7.1', 3, 0, [33.71, 21.73, 61.9, 49.78], [32.7, 20.1, 30.2, 31.3]],
  ['pro-7.1', 3, 1, [48.2, 21.73, 51.95, 49.78], [47.2, 20.1, 5.8, 31.3]],
  ['pro-7.1', 3, 2, [18.83, 21.73, 82.33, 46.22], [17.8, 20.1, 65.6, 27.8]],
  ['pro-7.2', 1, 0, [4.81, 59.38, 7.26, 81.64], [3.8, 57.7, 4.5, 25.6]],
  ['pro-7.2', 1, 1, [93.37, 59.38, 94.62, 81.64], [92.3, 57.7, 3.4, 25.6]],
  ['pro-7.2', 1, 2, [28.85, 43.03, 35.95, 68.09], [27.8, 41.4, 9.2, 28.3]],
  ['pro-7.2', 3, 0, [12.13, 37.45, 21.97, 59.15], [11.1, 35.8, 11.9, 25.0]],
  ['pro-7.2', 3, 1, [37.06, 37.45, 85.4, 59.15], [36.0, 35.8, 50.4, 25.0]],
  ['pro-7.2', 3, 2, [80.53, 50.96, 85.4, 59.15], [79.5, 49.3, 6.9, 11.5]],
  ['pro-7.3', 1, 0, [36.26, 13.19, 39.77, 35.2], [35.2, 11.5, 5.6, 25.4]],
  ['pro-7.3', 1, 1, [60.23, 48.04, 63.74, 70.04], [59.2, 46.4, 5.6, 25.3]],
  ['pro-7.3', 1, 2, [52.16, 48.04, 72.19, 70.04], [51.1, 46.4, 22.1, 25.3]],
  ['pro-7.3', 3, 0, [21.21, 24, 88.19, 70.33], [20.2, 22.4, 69.0, 49.6]],
  ['pro-7.3', 3, 1, [15.76, 19.95, 93.63, 72.57], [14.7, 18.3, 80.0, 55.9]],
  ['pro-7.3', 3, 2, [61.45, 60.27, 64.04, 64.89], [60.4, 58.6, 4.7, 7.9]],
  // The Pro finale, 7.4 The Great Clock (2026-11-15): the cold store on an upright line (the warming hop from −6 with its
  // label, the cooling hop with its label, the end at 1°C) and the ladder's right triangle (the wall's 8 m, the ground's
  // 6 m, the ladder's ?). Measured with getBoundingClientRect on the drawn diagrams at 390 px, as Unit 7's were.
  ['pro-7.4', 1, 0, [60.8, 34.5, 71.5, 65.4], [59.8, 32.9, 12.7, 34.1]],
  ['pro-7.4', 1, 1, [72.8, 32.9, 81.8, 43.3], [71.8, 31.3, 11.0, 13.6]],
  ['pro-7.4', 1, 2, [44.6, 38.5, 55.5, 48.3], [43.6, 36.9, 12.9, 13.0]],
  ['pro-7.4', 3, 0, [31.2, 48.1, 39.4, 57.4], [30.2, 46.5, 10.2, 12.5]],
  ['pro-7.4', 3, 1, [48.9, 83.5, 57.1, 92.7], [47.9, 81.9, 10.2, 12.4]],
  ['pro-7.4', 3, 2, [55.7, 41.9, 57.9, 53.4], [54.7, 40.3, 4.2, 14.7]],
];
test('every authored box contains its measured target with a small margin (529-step registry)', () => {
  // 2026-11-06 fix round: boxes no longer equal the target bounds (an edge sitting exactly on a
  // label read as a cut letter: "/8" for "5/8", "rays of 5"). Each box now wraps its target with a
  // small margin on every side (about 1% across, 1.6% down; 0.45% across for one part of a bar,
  // where the neighbouring part starts), never more than 3%, and no box edge crosses a label it
  // does not name (measured with getBBox at authoring time).
  assert.equal(REGISTRY.length, 529);
  const seen = new Set();
  for (const [n, si, fi, measured, box] of REGISTRY) {
    const f = deck(n).slides[si].focus[fi];
    assert.ok(f, `${n} s${si} step ${fi + 1}: step exists`);
    seen.add(`${n}/${si}/${fi}`);
    assert.deepEqual(f.box, box, `${n} s${si} step ${fi + 1}: box as audited`);
    const [x, y, w, h] = f.box;
    const margins = [['left', measured[0] - x], ['top', measured[1] - y], ['right', x + w - measured[2]], ['bottom', y + h - measured[3]]];
    for (const [side, m] of margins) {
      assert.ok(m >= -0.05, `${n} s${si} step ${fi + 1}: ${side} edge inside the target by ${-m}`);
      assert.ok(m <= 3, `${n} s${si} step ${fi + 1}: ${side} margin ${m} is not small`);
    }
  }
  let total = 0;
  for (const { n, deck: d } of allDecks()) {
    d.slides.forEach((s, si) => { if (s.visual && Array.isArray(s.focus)) s.focus.forEach((f, fi) => { total++; assert.ok(seen.has(`${n}/${si}/${fi}`), `${n} s${si} step ${fi + 1} in registry`); }); });
  }
  assert.equal(total, 529);
});

// The renderer, checked on real step pages in a real browser: the box % must land identically at
// phone/tablet/desktop figure sizes, the ring must contain the measured target, and the caption
// pill must never cover the ring or the step badge.
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const auth = await import('../../server/auth.js');
const { chromium } = await import('@playwright/test');
await seed({ quiet: true });
const kid = await auth.createUser({ username: `nqgf${Date.now() % 1e6}`, password: 'correct-horse-12', displayName: 'Kid', role: 'admin' });
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const sessionCookie = async user => {
  let cookie = '';
  await auth.startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, user.id);
  const [name, value] = cookie.split(/=(.*)/).filter(Boolean);
  return { name, value };
};
const EXE = [process.env.BRB_CHROMIUM, '/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(p => p && fs.existsSync(p)) || '';
const launch = () => chromium.launch(fs.existsSync(EXE) ? { executablePath: EXE } : {});
async function openDeck(browser, w, key) {
  const page = await browser.newPage({ viewport: { width: w, height: 1000 } });
  await page.context().addCookies([{ ...(await sessionCookie(kid)), url: base }]);
  await page.goto(`${base}/courses/number-quest/${key}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(600);
  await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });
  await page.evaluate(() => document.querySelectorAll('.smedia.gf').forEach(f => { f.dataset.gfPlayed = '1'; f.removeAttribute('data-gf-step'); }));
  return page;
}
async function gotoSlide(page, si) {
  await page.evaluate((idx) => { const dots = document.querySelectorAll('#deck-dots .dot'); if (dots[idx]) dots[idx].click(); }, si);
  await page.waitForFunction((idx) => { const sl = document.querySelectorAll('.slide')[idx]; return sl && !sl.hidden && sl.querySelector('.smedia.gf'); }, si, { timeout: 5000 }).catch(() => {});
  await page.evaluate((idx) => { const sl = document.querySelectorAll('.slide')[idx]; const fig = sl && sl.querySelector('.smedia.gf'); if (fig) fig.scrollIntoView({ block: 'center' }); }, si);
  await page.waitForTimeout(120);
}
function stepRects(page, si, fi) {
  return page.evaluate(({ si, fi }) => {
    const sl = document.querySelectorAll('.slide')[si];
    const fig = sl.querySelector('.smedia.gf');
    fig.setAttribute('data-gf-step', String(fi));
    return new Promise(res => setTimeout(() => {
      // Everything in % of the ORIGINAL 100 x 56.25 drawing, the space the boxes are authored in: the frame
      // (.sframe) shows only the drawing's content band (the SVG viewBox), so rects are mapped back through it.
      const F = fig.querySelector('.sframe').getBoundingClientRect();
      const vb = fig.querySelector('svg.vf-svg').viewBox.baseVal;
      const rel = r => [+(100 * (r.left - F.left) / F.width).toFixed(2), +((vb.y + (r.top - F.top) / F.height * vb.height) / 0.5625).toFixed(2),
        +(100 * r.width / F.width).toFixed(2), +(r.height / F.height * vb.height / 0.5625).toFixed(2)];
      const stepEl = fig.querySelectorAll('.gf-step')[fi];
      const box = stepEl.querySelector('.gf-box');
      const insetRaw = getComputedStyle(box, '::after').inset.split(' ')[0];
      let outsetPx = Math.abs(parseFloat(insetRaw));
      if (!Number.isFinite(outsetPx) || insetRaw.includes('cqw')) {
        const num = /[\d.]+/.exec(insetRaw);
        outsetPx = num ? F.width * parseFloat(num[0]) / 100 : 8;
      }
      const br = box.getBoundingClientRect();
      const ring = rel({ left: br.left - outsetPx, top: br.top - outsetPx, width: br.width + 2 * outsetPx, height: br.height + 2 * outsetPx });
      const els = [...fig.querySelectorAll('svg.vf-svg *')].map(el => ({ tag: el.tagName, text: el.tagName === 'text' ? el.textContent : undefined, rect: rel(el.getBoundingClientRect()) }));
      const badgeEl = stepEl.querySelector('.gf-badge');
      res({ box: rel(br), ring, badge: getComputedStyle(badgeEl).display === 'none' ? null : rel(badgeEl.getBoundingClientRect()), cueOnPicture: !!stepEl.querySelector('.gf-cue'), els });
    }, 340));
  }, { si, fi });
}
const inter = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));

test("Greg's slide renders the same box % at 390/834/1280, the ring contains its target, and the cue is under the picture", async () => {
  const browser = await launch();
  try {
    // Measured target bounds at 390px: step 1 = the 347 label + point; step 2 = the 300 tick + label.
    const targets = [[43.22, 43.03, 51.5, 68.09], [2.47, 59.38, 9.53, 81.63]];
    const authored = [[42.3, 41.4, 10.2, 28.3], [1.5, 57.8, 9.1, 25.5]];
    const first = [];
    for (const w of [390, 834, 1280]) {
      const page = await openDeck(browser, w, 'explorer-1.2');
      await gotoSlide(page, 1);
      for (let fi = 0; fi < 2; fi++) {
        const m = await stepRects(page, 1, fi);
        // The engine pads a diagram box outward until no label is cut by its edge: the rendered box holds
        // the authored one, and lands at the same % at every width.
        const a = authored[fi];
        assert.ok(m.box[0] <= a[0] + 0.6 && m.box[1] <= a[1] + 0.6 && m.box[0] + m.box[2] >= a[0] + a[2] - 0.6 && m.box[1] + m.box[3] >= a[1] + a[3] - 0.6, `width ${w} step ${fi + 1}: rendered box % ${m.box} holds authored ${a}`);
        if (w === 390) first[fi] = m.box; else m.box.forEach((v, i) => assert.ok(Math.abs(v - first[fi][i]) <= 0.6, `width ${w} step ${fi + 1}: box % ${m.box} ≈ at 390 ${first[fi]}`));
        const t = targets[fi];
        assert.ok(m.ring[0] <= t[0] && m.ring[1] <= t[1] && m.ring[0] + m.ring[2] >= t[2] && m.ring[1] + m.ring[3] >= t[3],
          `width ${w} step ${fi + 1}: ring ${m.ring} contains measured target ${t}`);
        // A diagram's cue is the caption strip under the picture, never on it; its badge sits on no text.
        assert.equal(m.cueOnPicture, false, `width ${w} step ${fi + 1}: no cue chip on the diagram`);
        if (m.badge) for (const e of m.els.filter(e => e.tag === 'text')) assert.equal(inter(m.badge, e.rect), 0, `width ${w} step ${fi + 1}: badge ∩ "${e.text}"`);
      }
      await page.close();
    }
  } finally { await browser.close(); }
});

test('the art-pass residual slide (1.2 slide 3): the ring around 12,648 clears the 12,500 tick label at 390px', async () => {
  const browser = await launch();
  try {
    const page = await openDeck(browser, 390, 'explorer-1.2');
    await gotoSlide(page, 3);
    const m = await stepRects(page, 3, 0);
    const label = m.els.find(e => e.tag === 'text' && e.text === '12,500');
    assert.ok(label, '12,500 label rendered');
    const held = inter(m.ring, label.rect) >= label.rect[2] * label.rect[3] - 0.05;
    assert.ok(inter(m.ring, label.rect) === 0 || held, `ring ∩ 12,500 label = ${inter(m.ring, label.rect)}%²: the ring never cuts the label (was 13.7%² with the authored box)`);
    await page.close();
  } finally { await browser.close(); }
});

test('crowded number lines (2.2 slides 1 and 3): mark labels are pairwise disjoint at 390px', async () => {
  const browser = await launch();
  try {
    const page = await openDeck(browser, 390, 'explorer-2.2');
    for (const si of [1, 3]) {
      await gotoSlide(page, si);
      const m = await stepRects(page, si, 0);
      const labels = m.els.filter(e => e.tag === 'text' && e.rect[1] > 65);
      for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
        assert.equal(inter(labels[i].rect, labels[j].rect), 0, `slide ${si}: labels "${labels[i].text}" ∩ "${labels[j].text}"`);
      }
    }
    await page.close();
  } finally { await browser.close(); }
});

test('every drawn caption (tiles/array diagrams) renders inside the frame at 390px', async () => {
  const browser = await launch();
  try {
    for (const { n, deck: d } of allDecks()) {
      const page = await openDeck(browser, 390, n);
      for (let si = 0; si < d.slides.length; si++) {
        const s = d.slides[si];
        if (!s.visual || !s.visual.label || (s.visual.type !== 'tiles' && s.visual.type !== 'array')) continue;
        await gotoSlide(page, si);
        const m = await stepRects(page, si, 0);
        const cap = m.els.find(e => e.tag === 'text' && e.text === s.visual.label);
        assert.ok(cap, `${n} s${si}: caption rendered`);
        assert.ok(cap.rect[0] >= -0.5 && cap.rect[0] + cap.rect[2] <= 100.5,
          `${n} s${si}: caption "${s.visual.label}" spans ${cap.rect[0]}..${cap.rect[0] + cap.rect[2]} inside the frame`);
      }
      await page.close();
    }
  } finally { await browser.close(); }
});

// Fix round A6 (grade r5): a tour badge is a number in a circle, so parked right beside a number on the diagram it
// reads as one ("score 3" and badge 2 read "32", badge 1 beside "350"). public/js/course.js gives labels that hold a
// digit a wider berth; this pins it on every Number Quest diagram, in the tour and in the still (reduced-motion) view.
test('no tour badge sits within 5 px of a number on any Number Quest diagram (390 px, tour and still view)', async () => {
  const browser = await launch();
  const problems = [];
  try {
    for (const reduced of [false, true]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
      await ctx.addCookies([{ ...(await sessionCookie(kid)), url: base }]);
      const page = await ctx.newPage();
      for (const { n, deck: d } of allDecks()) {
        if (!d.slides.some(s => s.visual && s.focus)) continue;
        await page.goto(`${base}/courses/number-quest/${n}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
        await page.evaluate(() => document.fonts.ready);
        for (let si = 0; si < d.slides.length; si++) {
          if (!(d.slides[si].visual && d.slides[si].focus)) continue;
          await page.evaluate(idx => { const dots = document.querySelectorAll('#deck-dots .dot'); if (dots[idx]) dots[idx].click(); }, si);
          await page.waitForTimeout(reduced ? 450 : 300);
          const near = await page.evaluate(idx => {
            const fig = document.querySelectorAll('.slide')[idx].querySelector('.smedia.gf.vf');
            if (!fig) return [];
            const R = el => el.getBoundingClientRect();
            const nums = [...fig.querySelectorAll('.vf-svg text')].filter(t => /\d/.test(t.textContent)).map(t => ({ r: R(t), s: t.textContent }));
            const out = [];
            fig.querySelectorAll('.gf-step').forEach((stp, k) => {
              const bg = stp.querySelector('.gf-badge');
              if (!bg || bg.classList.contains('gf-badge--off') || getComputedStyle(bg).display === 'none') return;
              const g = R(bg); if (!g.width) return;
              for (const t of nums) {
                const gap = Math.max(0, t.r.left - g.right, g.left - t.r.right, t.r.top - g.bottom, g.top - t.r.bottom);
                if (gap < 5) out.push(`badge ${k + 1} is ${gap.toFixed(1)} px from "${t.s}"`);
              }
            });
            return out;
          }, si);
          for (const p of near) problems.push(`${reduced ? 'still' : 'tour'} ${n} slide ${si + 1}: ${p}`);
        }
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
  assert.deepEqual(problems, []);
});
