// Spring Street's physics beyond the shared checks (labkit/models/spring.js; tests/unit/labkit-models.test.js has the
// rest stretch, the period, energy and heat): the acceleration, a spring cut to another length, Hooke's law for a held
// spring, and two springs as a team, in a row and side by side.
import test from 'node:test';
import assert from 'node:assert/strict';

const S = await import('../../labkit/models/spring.js');
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b} ± ${tol}`);

test('acceleration: zero at the rest line, (mg − ky)/m elsewhere, and it is what the motion does', () => {
  const s = S.newSpring({ k: 10, m: 0.2 });
  S.hold(s, S.restStretch(s));
  near(S.accelOf(s), 0, 1e-12, 'at rest');
  S.hold(s, S.restStretch(s) + 0.1);
  near(S.accelOf(s), -10 * 0.1 / 0.2, 1e-9, '10 cm below rest: up, k·0.1/m');
  // the speed changes by about a·dt over a short step
  const a = S.accelOf(s), v0 = s.v;
  S.step(s, 0.001);
  near((s.v - v0) / 0.001, a, 0.01, 'dv/dt');
  // no gravity: the bounce is about the natural length
  const z = S.newSpring({ k: 8, m: 0.1, g: 0 });
  assert.equal(S.restStretch(z), 0);
  S.hold(z, 0.1);
  near(S.accelOf(z), -8, 1e-9, 'no gravity: only the spring');
});

test('length: the same wire half as long is twice as stiff', () => {
  near(S.kForLength(10, 0.3, 0.15), 20, 1e-12, 'half');
  near(S.kForLength(10, 0.3, 0.4), 7.5, 1e-12, 'longer is softer');
});

test("Hooke's law: force is k times the stretch, squashing pushes, and the energy is ½kx²", () => {
  assert.equal(S.hookeForce(40, 0.15), 6);
  near(S.hookeForce(30, -0.1), -3, 1e-12, 'squashed: a push');
  near(S.storedEnergy(40, 0.15), 0.45, 1e-12, 'energy');
  near(S.storedEnergy(40, -0.15), 0.45, 1e-12, 'the same squashed');
  // the energy is the area under the force line: sum F dx from 0 to x
  let area = 0; const n = 10000;
  for (let i = 0; i < n; i++) area += S.hookeForce(40, (0.15 * (i + 0.5)) / n) * (0.15 / n);
  near(area, S.storedEnergy(40, 0.15), 1e-9, 'area');
  // doubling the stiffness at the same force halves the stretch
  near(4 / 40 / (4 / 20), 0.5, 1e-12, 'half');
});

test('teams: in a row each feels the whole force and the team is softer; side by side the stiffnesses add', () => {
  near(S.seriesK(20, 30), 12, 1e-12, 'in a row');
  near(S.seriesK(20, 20), 10, 1e-12, 'two the same: half');
  assert.equal(S.parallelK(40, 50), 90);
  const row = S.team(20, 30, 'row', 0.25);
  near(row.k, 12, 1e-12, 'k'); near(row.F, 3, 1e-12, 'F');
  for (const p of row.parts) near(p.F, 3, 1e-12, 'each spring the whole force');
  near(row.parts[0].x + row.parts[1].x, 0.25, 1e-12, 'the stretches add up');
  near(row.parts[0].x, 0.15, 1e-12, 'the softer stretches more');
  const side = S.team(40, 50, 'side', 0.1);
  near(side.F, 9, 1e-12, 'F');
  near(side.parts[0].F + side.parts[1].F, 9, 1e-12, 'the forces add up');
  for (const p of side.parts) near(p.x, 0.1, 1e-12, 'each the same stretch');
  near(side.energy, S.storedEnergy(90, 0.1), 1e-12, 'team energy');
  near(row.energy, S.storedEnergy(12, 0.25), 1e-12, 'team energy in a row');
});
