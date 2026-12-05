// Spring Street's physics (labkit/activities/spring-street): a mass hanging on a spring, in SI units (metres, kilograms,
// seconds, newtons, joules). Pure: no page, no drawing. tests/unit/labkit-models.test.js checks it against the formulas.
//
// y is how far the spring is stretched past its natural length (down is positive), v its speed. Forces on the mass: its
// weight m*g down, the spring k*y up (Hooke's law), and friction c*v against the motion (c from the "friction" dial).
// Energies: motion (1/2 m v^2), the spring's (1/2 k y^2), height (m g h, measured from the bottom of the ruler,
// RULER metres below the hook) and heat (the work friction did). Their sum never changes.

export const G = { earth: 9.8, moon: 1.6, mars: 3.7, jupiter: 24.8 };
export const RULER = 1.2;

/** A spring with a mass on it, at rest at its natural length (let go from there it bounces). */
export function newSpring({ k = 10, m = 0.25, g = G.earth, friction = 0 } = {}) {
  return { k, m, g, friction, y: 0, v: 0, heat: 0, t: 0 };
}

/** The friction dial (0 none .. 1 a lot) as a damping constant for this mass and spring (1 is about critical). */
export const dampingOf = s => s.friction * 2 * Math.sqrt(s.k * s.m);

const accel = (s, y, v) => (s.m * s.g - s.k * y - dampingOf(s) * v) / s.m;

/** Moves time on by dt seconds (small RK4 steps), keeping the heat friction made. The mass can't go above the hook. */
export function step(s, dt) {
  const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
  for (let i = 0; i < n; i++) {
    const y0 = s.y, v0 = s.v;
    const k1y = v0, k1v = accel(s, y0, v0);
    const k2y = v0 + (h / 2) * k1v, k2v = accel(s, y0 + (h / 2) * k1y, v0 + (h / 2) * k1v);
    const k3y = v0 + (h / 2) * k2v, k3v = accel(s, y0 + (h / 2) * k2y, v0 + (h / 2) * k2v);
    const k4y = v0 + h * k3v, k4v = accel(s, y0 + h * k3y, v0 + h * k3v);
    const before = energy(s);
    s.y = y0 + (h / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
    s.v = v0 + (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
    if (s.friction > 0) {
      // what the motion lost went to heat (keeps the total exact, whatever the step's own error)
      const after = energy(s);
      s.heat += Math.max(0, before.total - after.total);
    }
    s.t += h;
  }
  return s;
}

/** Where the mass comes to rest: the stretch where the spring's pull equals the weight. */
export const restStretch = s => (s.m * s.g) / s.k;
/** The time for one full bounce, with no friction. */
export const period = s => 2 * Math.PI * Math.sqrt(s.m / s.k);
/** The spring's pull right now (newtons, up). */
export const springForce = s => s.k * s.y;

/** The energies now, in joules: { motion, spring, height, heat, total }. */
export function energy(s) {
  const motion = 0.5 * s.m * s.v * s.v;
  const spring = 0.5 * s.k * s.y * s.y;
  const height = s.m * s.g * (RULER - s.y);
  return { motion, spring, height, heat: s.heat, total: motion + spring + height + s.heat };
}

/** Pulls the mass to a stretch and holds it still there (a drag), forgetting any heat made so far. */
export function hold(s, y) { s.y = Math.max(-0.2, Math.min(RULER, y)); s.v = 0; s.heat = 0; return s; }

/** The springs on the street: a name key and a stiffness (N/m). The mystery crates' masses are in the activity. */
export const SPRINGS = [
  { key: 'soft', k: 6 },
  { key: 'medium', k: 12 },
  { key: 'stiff', k: 24 },
];
