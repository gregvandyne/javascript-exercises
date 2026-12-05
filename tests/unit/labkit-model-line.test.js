// Slope Slide's math (labkit/models/line.js) beyond the first checks in labkit-models.test.js: the same line, point-slope,
// perpendicular slopes, proportional lines, whole-number points on a line, standard form and linear tables.
import test from 'node:test';
import assert from 'node:assert/strict';

const L = await import('../../labkit/models/line.js');

test('lines: the same line, from a point and a slope', () => {
  const a = L.fromPointSlope([2, 1], L.frac(3));
  assert.equal(L.equationText(a), 'y = 3x - 5');
  assert.ok(L.sameLine(a, L.lineThrough([0, -5], [1, -2])));
  assert.ok(!L.sameLine(a, L.lineThrough([0, -4], [1, -1])));
  assert.ok(L.sameLine({ vertical: true, x: 2 }, L.lineThrough([2, 0], [2, 5])));
  assert.equal(L.equationText(L.fromPointSlope([-4, 0], L.frac(-1, 2))), 'y = -1/2x - 2');
});

test('lines: perpendicular slopes are negative reciprocals', () => {
  assert.deepEqual(L.perpSlope(L.frac(2, 3)), L.frac(-3, 2));
  assert.deepEqual(L.perpSlope(L.frac(-4)), L.frac(1, 4));
  assert.equal(L.perpSlope(L.frac(0)), null);
  const p = L.perpThrough(L.lineThrough([0, 1], [2, 2]), [0, 1]);
  assert.equal(L.equationText(p), 'y = -2x + 1');
  assert.equal(L.fracValue(L.lineThrough([0, 1], [2, 2]).m) * L.fracValue(p.m), -1);
  assert.deepEqual(L.perpThrough(L.lineThrough([0, 3], [4, 3]), [1, 3]), { vertical: true, x: 1 });
  assert.equal(L.equationText(L.perpThrough({ vertical: true, x: 4 }, [4, -2])), 'y = -2');
});

test('lines: proportional means through (0, 0)', () => {
  assert.ok(L.isProportional(L.lineThrough([0, 0], [2, 5])));
  assert.ok(!L.isProportional(L.lineThrough([0, 1], [2, 5])));
  assert.ok(!L.isProportional({ vertical: true, x: 0 }));
});

test('lines: whole-number points on a line, nearest the y-axis first', () => {
  assert.deepEqual(L.latticePoints(L.lineThrough([0, 1], [2, 2]), 4), [[0, 1], [-2, 0], [2, 2], [-4, -1], [4, 3]]);
  assert.deepEqual(L.latticePoints(L.lineThrough([0, 0], [3, 2]), 3), [[0, 0], [-3, -2], [3, 2]]);
  assert.equal(L.latticePoints({ vertical: true, x: 1 }, 2).length, 5);
});

test('lines: standard form Ax + By = C', () => {
  assert.equal(L.standardText(L.lineThrough([0, 3], [2, 4])), 'x - 2y = -6');
  assert.equal(L.standardText(L.lineThrough([0, 0], [1, -3])), '3x + y = 0');
  assert.equal(L.standardText(L.lineThrough([0, 2], [1, 2])), 'y = 2');
  assert.equal(L.standardText({ vertical: true, x: -2 }), 'x = -2');
  assert.deepEqual(L.standardForm(L.lineThrough([1, -2], [4, -4])), { A: 2, B: 3, C: -4 });
});

test('lines: a table is linear when its points lie on one line (8.F.A.3)', () => {
  assert.ok(L.onOneLine([[-2, -3], [-1, -1], [0, 1], [1, 3]]));
  assert.ok(L.onOneLine([[-3, 7], [-1, 3], [0, 1], [2, -3]]), 'uneven steps, still one line');
  assert.ok(!L.onOneLine([[-2, 1], [-1, -2], [0, -3], [1, -2], [2, 1]]), 'y = x² - 3');
  assert.ok(!L.onOneLine([[-2, 2], [-1, 0], [0, -2], [1, 0]]), 'y = 2|x| - 2');
});
