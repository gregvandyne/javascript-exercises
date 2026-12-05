// Phase Station's particle model (labkit/activities/phase-station, the Pressure and Forces screens): atoms that attract
// and repel each other, moving in a box. Pure: no page, no drawing. tests/unit/labkit-models.test.js checks it.
//
// Two atoms pull on each other when they are a little apart and push hard when they get too close: the Lennard-Jones
// potential U(r) = 4ε((σ/r)^12 − (σ/r)^6), where σ is the atom's size and ε how strongly they attract. In "reduced
// units" (σ = 1, ε = 1, mass 1) the same numbers fit every substance; a substance only changes how a reduced temperature
// reads in kelvin. With nothing to slow them the atoms keep their total energy; heating and cooling scale their speeds.
// A cold box settles into a solid (atoms in rows), warmer into a liquid (atoms touching, sliding), hot into a gas. The
// pressure is the push of the atoms on the walls and the lid, averaged over time.

/** Each substance: its triple point in kelvin (where solid, liquid and gas meet) and the reduced temperature it sits at
 *  in this model, so a reduced temperature reads in kelvin; and its pressure scale (atm per reduced unit). */
export const ATOMS = {
  neon: { tripleK: 24.6, sigma: 1, eps: 1 },
  argon: { tripleK: 83.8, sigma: 1, eps: 1 },
  oxygen: { tripleK: 54.4, sigma: 1, eps: 1 },
  water: { tripleK: 273.2, sigma: 1, eps: 1 },
};
/** The reduced temperature of the triple point of a 2D Lennard-Jones system (about 0.41). */
export const TRIPLE = 0.41;
/** Reduced pressure to atmospheres (so a gas in the box at its everyday temperature reads a few atm). */
export const ATM = 15;
/** The pressure (atm) the lid holds; past it, the lid blows off. */
export const BURST = 15;
/** The fastest an atom moves (keeps a squeezed box from flying apart in one step). */
export const VMAX = 8;
export const CUT = 2.5;
/** How quickly the thermostat brings the atoms to the set temperature (reduced time). */
export const TAU = 0.4;

/** The potential energy of two atoms r apart (reduced units, or with sigma and eps). */
export function potential(r, sigma = 1, eps = 1) { const s6 = Math.pow(sigma / r, 6); return 4 * eps * (s6 * s6 - s6); }
/** The force along the line between them: positive pushes apart, negative pulls together. */
export function force(r, sigma = 1, eps = 1) { const s6 = Math.pow(sigma / r, 6); return (24 * eps / r) * (2 * s6 * s6 - s6); }
/** The repelling and attracting parts of the force (their sum is force()). */
export function parts(r, sigma = 1, eps = 1) { const s6 = Math.pow(sigma / r, 6); return { repel: 48 * eps * s6 * s6 / r, attract: -24 * eps * s6 / r }; }
/** Where the two atoms sit at rest: the bottom of the well, 2^(1/6) σ apart. */
export const rest = (sigma = 1) => Math.pow(2, 1 / 6) * sigma;
/** A reduced temperature in kelvin for a substance, and back. */
export const kelvin = (id, t) => (t / TRIPLE) * ATOMS[id].tripleK;
export const reduced = (id, k) => (k / ATOMS[id].tripleK) * TRIPLE;

/** A deterministic random number generator (so a box starts the same each time; tests rely on it). */
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/**
 * A box of atoms: { w, h (the lid's height), n, x, y, vx, vy, ax, ay, g (gravity), impulse (on the walls since the
 * pressure was last read), time, target (the thermostat's temperature, or null for none) }. Starts as a solid block at the bottom, at reduced temperature t.
 */
export function box(o = {}) {
  const w = o.w || 14, h = o.h || 14, n = o.n || 48, t = o.t == null ? 0.2 : o.t, rand = rng(o.seed || 7);
  const b = { w, h, n: 0, x: [], y: [], vx: [], vy: [], ax: [], ay: [], g: o.g == null ? 0.02 : o.g, impulse: 0, since: 0, time: 0, rand, maxN: o.maxN || 120, target: o.thermostat ? t : null };
  const cols = Math.ceil(Math.sqrt(n) * 1.4), gap = rest() * 1.0;
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    add(b, (w - cols * gap) / 2 + gap / 2 + c * gap + (r % 2 ? gap / 2 : 0), gap * 0.6 + r * gap * 0.87, 0, 0);
  }
  setTemp(b, t);
  forces(b);
  return b;
}
/** Adds an atom at (x, y) moving at (vx, vy). */
export function add(b, x, y, vx, vy) {
  if (b.n >= b.maxN) return false;
  b.x.push(x); b.y.push(y); b.vx.push(vx); b.vy.push(vy); b.ax.push(0); b.ay.push(0); b.n++;
  return true;
}
/** Pumps one atom in through the side near the top, moving in at the speed of temperature t. */
export function pump(b, t) {
  const s = Math.sqrt(2 * Math.max(0.05, t));
  return add(b, 0.6, b.h - 1.2 - b.rand() * 2, s * (0.6 + b.rand() * 0.4), -s * b.rand() * 0.3);
}
/** The reduced temperature: the atoms' average kinetic energy (2D, k = 1). */
export function temperature(b) {
  if (!b.n) return 0;
  let k = 0; for (let i = 0; i < b.n; i++) k += b.vx[i] * b.vx[i] + b.vy[i] * b.vy[i];
  return k / (2 * b.n);
}
/** Sets the temperature by scaling every speed (or giving still atoms random ones). */
export function setTemp(b, t) {
  const now = temperature(b);
  if (now < 1e-6) { for (let i = 0; i < b.n; i++) { const a = b.rand() * Math.PI * 2, s = Math.sqrt(2 * t); b.vx[i] = Math.cos(a) * s; b.vy[i] = Math.sin(a) * s; } return; }
  const f = Math.sqrt(Math.max(0, t) / now);
  for (let i = 0; i < b.n; i++) { b.vx[i] *= f; b.vy[i] *= f; }
}
/** Each atom's acceleration from every other atom within the cut-off, and gravity. */
export function forces(b) {
  const { n, x, y, ax, ay } = b, c2 = CUT * CUT;
  for (let i = 0; i < n; i++) { ax[i] = 0; ay[i] = -b.g; }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dx = x[i] - x[j], dy = y[i] - y[j], r2 = dx * dx + dy * dy;
    if (r2 > c2) continue;
    const rr = Math.max(r2, 0.64), i2 = 1 / rr, s6 = i2 * i2 * i2, f = 24 * i2 * s6 * (2 * s6 - 1);
    ax[i] += f * dx; ay[i] += f * dy; ax[j] -= f * dx; ay[j] -= f * dy;
  }
}
/**
 * Moves the box on by dt (reduced time) in small steps. heat > 0 warms it, heat < 0 cools it (a fraction of the
 * temperature per unit time). Atoms bounce off the walls, the floor and the lid; their push is the pressure. Returns
 * the reduced temperature.
 */
export function step(b, dt, heat = 0, h = 0.004) {
  const steps = Math.max(1, Math.round(dt / h));
  for (let s = 0; s < steps; s++) {
    const { n, x, y, vx, vy, ax, ay } = b;
    for (let i = 0; i < n; i++) { vx[i] += 0.5 * h * ax[i]; vy[i] += 0.5 * h * ay[i]; x[i] += h * vx[i]; y[i] += h * vy[i]; }
    // the walls (radius 0.5): reflect, and count the push
    for (let i = 0; i < n; i++) {
      if (x[i] < 0.5) { x[i] = 1 - x[i]; if (vx[i] < 0) { b.impulse += -2 * vx[i]; vx[i] = -vx[i]; } }
      if (x[i] > b.w - 0.5) { x[i] = 2 * (b.w - 0.5) - x[i]; if (vx[i] > 0) { b.impulse += 2 * vx[i]; vx[i] = -vx[i]; } }
      if (y[i] < 0.5) { y[i] = 1 - y[i]; if (vy[i] < 0) { b.impulse += -2 * vy[i]; vy[i] = -vy[i]; } }
      if (!b.open && y[i] > b.h - 0.5) { y[i] = 2 * (b.h - 0.5) - y[i]; if (vy[i] > 0) { b.impulse += 2 * vy[i]; vy[i] = -vy[i]; } }
    }
    forces(b);
    for (let i = 0; i < n; i++) {
      vx[i] += 0.5 * h * ax[i]; vy[i] += 0.5 * h * ay[i];
      const v = Math.hypot(vx[i], vy[i]); if (v > VMAX) { vx[i] *= VMAX / v; vy[i] *= VMAX / v; }
    }
    if (heat) {
      const t = temperature(b), want = Math.max(0.005, t * (1 + heat * h));
      if (heat > 0 && t < 0.01) setTemp(b, 0.02); else setTemp(b, want);
    }
    // the thermostat: speeds eased toward the set temperature (Berendsen, time constant TAU)
    if (b.target != null) {
      const t = temperature(b);
      if (t < 1e-6) setTemp(b, b.target);
      else { const f = Math.sqrt(Math.max(0.81, Math.min(1.21, 1 + (h / TAU) * (b.target / t - 1)))); for (let i = 0; i < n; i++) { vx[i] *= f; vy[i] *= f; } }
    }
    b.since += h; b.time += h;
  }
  return temperature(b);
}
/** The pressure since it was last read (push per unit time per unit length of wall), in reduced units; resets it. */
export function pressure(b) {
  const p = b.since > 0 ? b.impulse / (b.since * (2 * b.w + 2 * b.h)) : 0;
  b.impulse = 0; b.since = 0;
  return p;
}
/** The lowest the lid goes for this many atoms (packed as tight as a solid, and a row to spare). */
export const minLid = b => Math.max(3, (b.n * 0.95) / (b.w - 1) + 1.5);
/** Moves the lid (within its range); atoms above it are pushed down under it. */
export function moveLid(b, h) {
  b.h = Math.max(minLid(b), Math.min(b.w * 1.25, h));
  for (let i = 0; i < b.n; i++) if (b.y[i] > b.h - 0.5) b.y[i] = b.h - 0.5 - (b.rand() * 0.2);
  return b.h;
}
/** Takes away the atoms that have left through the open top (above `top`); returns how many left. */
export function escape(b, top) {
  let gone = 0;
  for (let i = b.n - 1; i >= 0; i--) if (b.y[i] > top) { ['x', 'y', 'vx', 'vy', 'ax', 'ay'].forEach(k => b[k].splice(i, 1)); b.n--; gone++; }
  return gone;
}

/** The phase diagram (schematic, the shape is the point): where the lines are, in 0-1 of temperature and pressure. */
export const DIAGRAM = { triple: [0.3, 0.18], critical: [0.82, 0.78] };
/** Which region of the schematic phase diagram a point (tt, pp in 0-1) is in: 'solid', 'liquid', 'gas' or 'fluid'. */
export function region(tt, pp) {
  const [t3, p3] = DIAGRAM.triple, [tc, pc] = DIAGRAM.critical;
  const boil = tt2 => p3 + (pc - p3) * Math.pow((tt2 - t3) / (tc - t3), 1.6);
  const subl = tt2 => p3 * Math.pow(Math.max(0, tt2) / t3, 3);
  const melt = pp2 => t3 + (pp2 - p3) * 0.08;
  if (tt >= tc && pp >= pc) return 'fluid';
  if (tt < t3) return pp > subl(tt) ? 'solid' : 'gas';
  if (pp >= p3 && tt < melt(pp)) return 'solid';
  if (tt < tc && pp > boil(tt)) return 'liquid';
  return 'gas';
}
/** The diagram's lines as [tt, pp] points: sublimation, melting and boiling (to the critical point). */
export function diagramLines() {
  const [t3, p3] = DIAGRAM.triple, [tc, pc] = DIAGRAM.critical, out = { subl: [], melt: [], boil: [] };
  for (let i = 0; i <= 20; i++) { const tt = (t3 * i) / 20; out.subl.push([tt, p3 * Math.pow(tt / t3, 3)]); }
  out.melt.push([t3, p3], [t3 + (1 - p3) * 0.08, 1]);
  for (let i = 0; i <= 20; i++) { const tt = t3 + ((tc - t3) * i) / 20; out.boil.push([tt, p3 + (pc - p3) * Math.pow((tt - t3) / (tc - t3), 1.6)]); }
  return out;
}
