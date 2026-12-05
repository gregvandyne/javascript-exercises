// Phase Station's particle model (labkit/activities/phase-station, the Pressure and Forces screens): atoms (or small
// molecules) that attract and repel each other, moving in a box with a lid. Pure: no page, no drawing.
// tests/unit/labkit-model-particles.test.js checks it.
//
// Two particles pull on each other when they are a little apart and push hard when they get too close: the
// Lennard-Jones potential U(r) = 4ε((σ/r)^12 − (σ/r)^6), where σ is the particle's size and ε how strongly they
// attract. Units are "reduced" to argon (σ = 1, ε = 1, mass 1), so one temperature scale (KU kelvin per unit) serves
// every substance: neon's weak pull (small ε) means it melts and boils at a far lower temperature than argon, water's
// strong pull (its hydrogen bonds, here a deep ε) far higher. Water's ice holds its molecules a little farther apart
// than its liquid does (`open`), so ice takes more room than the same water as a liquid: why ice floats.
//
// A cold box settles into a solid (in rows), warmer into a liquid (touching, sliding), hot into a gas. The pressure is
// the push of the particles on the side walls and the lid, averaged over time: the floor is left out, because the
// weight of a solid resting on it is not pressure. With the thermostat on, the box is held at its set temperature;
// with it off (insulated), a lid moving down does work on the particles it hits and warms them, one moving up cools
// them. Too much pressure blows the lid off and particles escape.

/** Kelvin per reduced unit of temperature (argon's triple point, 0.41 reduced, reads 83.8 K). */
export const KU = 83.8 / 0.41;
/** The reduced temperatures (× ε) of the triple point and the critical point of these particles (2D Lennard-Jones). */
export const TRIPLE = 0.41;
export const CRITICAL = 0.53;
/**
 * The substances: size σ and attraction ε (argon = 1), mass, the drawing's shape ('atom', 'pair' two atoms, 'bent' an
 * H₂O), the hottest the heater goes (kelvin) and, for water, how much wider ice's spacing is than the liquid's.
 * ε is set so each one's triple point reads its real temperature: ε = triple (K) / 83.8 K.
 */
export const ATOMS = {
  neon: { tripleK: 24.6, sigma: 0.81, mass: 0.5, shape: 'atom', hotK: 150 },
  argon: { tripleK: 83.8, sigma: 1, mass: 1, shape: 'atom', hotK: 450 },
  oxygen: { tripleK: 54.4, sigma: 1, mass: 0.8, shape: 'pair', hotK: 350 },
  water: { tripleK: 273.2, sigma: 0.82, mass: 0.45, shape: 'bent', hotK: 900, open: 0.25 },
};
for (const k in ATOMS) ATOMS[k].eps = ATOMS[k].tripleK / (TRIPLE * KU);
/** Reduced pressure to atmospheres (so a gas in the box at its everyday temperature reads a few atm). */
export const ATM = 15;
/** The pressure (atm, smoothed) the lid holds; past it, the lid blows off. WARN: the gauge turns red. */
export const BURST = 15;
export const WARN = 0.8 * BURST;
/** The fastest a particle moves (keeps a squeezed box from flying apart in one step). */
export const VMAX = 12;
export const CUT = 2.5;
/** How quickly the thermostat brings the particles to the set temperature (reduced time). */
export const TAU = 0.4;
/** How fast the lid slides (reduced lengths per reduced time): slower than most particles, so a slow squeeze is close to
 *  the textbook one (a fast one heats an insulated box more: the lid hits the particles harder). */
export const LIDV = 0.8;
/** The pump holds this many more particles (the box's most). */
export const MAXN = 120;

/** The potential energy of two particles r apart (reduced units, or with sigma and eps). */
export function potential(r, sigma = 1, eps = 1) { const s6 = Math.pow(sigma / r, 6); return 4 * eps * (s6 * s6 - s6); }
/** The force along the line between them: positive pushes apart, negative pulls together. */
export function force(r, sigma = 1, eps = 1) { const s6 = Math.pow(sigma / r, 6); return (24 * eps / r) * (2 * s6 * s6 - s6); }
/** The repelling and attracting parts of the force (their sum is force()). */
export function parts(r, sigma = 1, eps = 1) { const s6 = Math.pow(sigma / r, 6); return { repel: 48 * eps * s6 * s6 / r, attract: -24 * eps * s6 / r }; }
/** Where two particles sit at rest: the bottom of the well, 2^(1/6) σ apart. */
export const rest = (sigma = 1) => Math.pow(2, 1 / 6) * sigma;
/** Two different particles together (Lorentz-Berthelot): the average size, and the geometric mean of the attraction. */
export const mix = (a, b) => ({ sigma: (a.sigma + b.sigma) / 2, eps: Math.sqrt(a.eps * b.eps) });

/** A substance's numbers ({ sigma, eps, mass, shape, hotK, open }); 'custom' takes sigma and eps from o. */
export function substance(id, o = {}) {
  if (ATOMS[id]) return { id, ...ATOMS[id] };
  const eps = o.eps || 1;
  return { id: 'custom', sigma: o.sigma || 1, eps, mass: 1, shape: 'atom', tripleK: TRIPLE * eps * KU, hotK: 2.4 * eps * KU };
}
/** A reduced temperature in kelvin, and back (one scale for every substance). */
export const kelvin = (id, t) => t * KU;
export const reduced = (id, k) => k / KU;
/** The triple and critical temperatures of a box's substance (reduced). */
export const tripleOf = b => TRIPLE * b.eps;
export const criticalOf = b => CRITICAL * b.eps;
/** The hottest the heater takes this box (reduced). */
export const hottest = b => b.hotK / KU;
/** The temperatures "Jump to" sets: a solid well below the triple point, a liquid just above it, a gas well above. */
export const jumpTo = (b, state) => tripleOf(b) * (state === 'solid' ? 0.4 : state === 'liquid' ? 1.12 : 2.6);

/** A deterministic random number generator (so a box starts the same each time; tests rely on it). */
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

/**
 * A box of particles of one substance: { sub, sigma, eps, m, w, h (the lid's height), lidTo (where the lid is going),
 * n, x, y, vx, vy, ax, ay, th (each molecule's turn, for drawing), spin, g (gravity), target (the thermostat's
 * temperature, or null: insulated), open (the lid is off), time }. o: { sub, sigma, eps (custom), w, h, n, t, seed,
 * thermostat, g }. Starts as a solid block on the floor, at reduced temperature t. Gravity is slight, and in proportion
 * to each substance's pull (ε / mσ), so a box behaves alike at the same share of its own triple point.
 */
export function box(o = {}) {
  const S = substance(o.sub || 'argon', o);
  const w = o.w || 14, h = o.h || 14, n = o.n == null ? 48 : o.n, t = o.t == null ? 0.2 : o.t, rand = rng(o.seed || 7);
  const b = { sub: S.id, sigma: S.sigma, eps: S.eps, m: S.mass, shape: S.shape, hotK: S.hotK, openBy: S.open || 0, opened: 0,
    w, h, lidTo: h, lidV: 0, n: 0, x: [], y: [], vx: [], vy: [], ax: [], ay: [], th: [], spin: [],
    g: o.g == null ? (0.02 * S.eps) / (S.mass * S.sigma) : o.g, impSide: 0, impLid: 0, impFloor: 0, since: 0, time: 0, rand, maxN: o.maxN || MAXN,
    target: o.thermostat ? t : null, open: false, snap: null, msd: null };
  b.opened = b.openBy ? openFor(b, t) : 0;
  const gap = rest(size(b)), cols = Math.max(2, Math.min(Math.floor((w - 1) / gap), Math.ceil(Math.sqrt(n) * 1.4))), y0 = Math.max(0.56, gap * 0.6);
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    add(b, (w - cols * gap) / 2 + gap / 2 + c * gap + (r % 2 ? gap / 2 : 0), y0 + r * gap * 0.87, 0, 0);
  }
  setTemp(b, t);
  forces(b);
  return b;
}
/** The particles' size now: water's grows a little as it freezes (ice's open spacing). */
export const size = b => b.sigma * (1 + b.opened);
/** How open water's spacing is at temperature t: none in the liquid, all of `open` well below freezing. */
function openFor(b, t) { const T3 = tripleOf(b), f = Math.max(0, Math.min(1, (T3 * 1.02 - t) / (T3 * 0.17))); return b.openBy * f * f * (3 - 2 * f); }

/** Adds a particle at (x, y) moving at (vx, vy). */
export function add(b, x, y, vx, vy) {
  if (b.n >= b.maxN) return false;
  b.x.push(x); b.y.push(y); b.vx.push(vx); b.vy.push(vy); b.ax.push(0); b.ay.push(0);
  b.th.push(b.rand() * Math.PI * 2); b.spin.push((b.rand() < 0.5 ? -1 : 1) * (0.6 + b.rand() * 0.8)); b.n++;
  b.snap = null;
  return true;
}
/** Where the pump's spout is on the left wall (its height). */
export const inlet = b => Math.max(0.6 * b.sigma + 0.1, Math.min(b.h - 0.9 * b.sigma, 5.5));
/**
 * Pumps one particle in through the spout on the left wall, moving in at the speed of temperature t. It goes in at
 * the first free place by the spout (never on top of another particle, never in the floor); false if the box is full
 * or there is no room there.
 */
export function pump(b, t) {
  if (b.n >= b.maxN) return false;
  const s = Math.sqrt(2 * Math.max(0.05, t) / b.m), need = size(b) * 0.95, top = b.h - 0.6 * b.sigma, y0 = inlet(b);
  for (let dy = 0; y0 + dy <= top || dy === 0; dy += 0.5) for (const sgn of dy ? [-1, 1] : [1]) {
    const y = y0 + sgn * dy;
    if (y < 0.6 * b.sigma || y > top) continue;
    for (let x = 0.6 * b.sigma; x < 3; x += 0.35) {
      let free = true;
      for (let i = 0; i < b.n && free; i++) if (Math.hypot(b.x[i] - x, b.y[i] - y) < need) free = false;
      if (free) return add(b, x, y, s * (0.7 + b.rand() * 0.3), s * (b.rand() - 0.5) * 0.4);
    }
  }
  return false;
}
/** The reduced temperature: the particles' average kinetic energy (2D, k = 1). */
export function temperature(b) {
  if (!b.n) return 0;
  let k = 0; for (let i = 0; i < b.n; i++) k += b.vx[i] * b.vx[i] + b.vy[i] * b.vy[i];
  return (b.m * k) / (2 * b.n);
}
/** Sets the temperature by scaling every speed (or giving still particles random ones). */
export function setTemp(b, t) {
  const now = temperature(b);
  if (now < 1e-9) {
    for (let i = 0; i < b.n; i++) { const a = b.rand() * Math.PI * 2, s = Math.sqrt(2 * t / b.m); b.vx[i] = Math.cos(a) * s; b.vy[i] = Math.sin(a) * s; }
    // no drift of the whole box (a solid starts still on the floor)
    if (b.n > 1) { let mx = 0, my = 0; for (let i = 0; i < b.n; i++) { mx += b.vx[i]; my += b.vy[i]; } mx /= b.n; my /= b.n; for (let i = 0; i < b.n; i++) { b.vx[i] -= mx; b.vy[i] -= my; } }
    if (temperature(b) > 1e-9) setTemp(b, t);
    return;
  }
  const f = Math.sqrt(Math.max(0, t) / now);
  for (let i = 0; i < b.n; i++) { b.vx[i] *= f; b.vy[i] *= f; }
}
/** Each particle's acceleration from every other one within the cut-off, and gravity. Returns the potential energy. */
export function forces(b) {
  const { n, x, y, ax, ay } = b, sg = size(b), c2 = CUT * CUT * sg * sg, s2 = sg * sg, lo = 0.64 * s2, e = b.eps / b.m;
  let u = 0;
  for (let i = 0; i < n; i++) { ax[i] = 0; ay[i] = -b.g; }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const dx = x[i] - x[j], dy = y[i] - y[j], r2 = dx * dx + dy * dy;
    if (r2 > c2) continue;
    const rr = Math.max(r2, lo), i2 = s2 / rr, s6 = i2 * i2 * i2, f = (24 * e * s6 * (2 * s6 - 1)) / rr;
    ax[i] += f * dx; ay[i] += f * dy; ax[j] -= f * dx; ay[j] -= f * dy;
    u += 4 * b.eps * (s6 * s6 - s6);
  }
  return u;
}
/**
 * Moves the box on by dt (reduced time) in small steps. heat > 0 warms it, heat < 0 cools it (a fraction of the
 * temperature per unit time). Particles bounce off the walls, the floor and the lid (which slides toward b.lidTo, and
 * when it moves gives the particles it hits its own speed: work); their push is the pressure. Returns the temperature.
 */
export function step(b, dt, heat = 0, h = 0.004) {
  const steps = Math.max(1, Math.round(dt / h));
  for (let s = 0; s < steps; s++) {
    const { n, x, y, vx, vy, ax, ay } = b, rw = 0.5 * size(b), m = b.m;
    // the lid slides toward where it was put
    let u = 0;
    if (!b.open && Math.abs(b.lidTo - b.h) > 1e-9) { const d = Math.max(-LIDV * h, Math.min(LIDV * h, b.lidTo - b.h)); b.h += d; u = d / h; }
    b.lidV = u;
    for (let i = 0; i < n; i++) { vx[i] += 0.5 * h * ax[i]; vy[i] += 0.5 * h * ay[i]; x[i] += h * vx[i]; y[i] += h * vy[i]; }
    // the walls: reflect, and count the push (the floor's push is kept apart: weight, not pressure)
    const top = b.h - rw;
    for (let i = 0; i < n; i++) {
      if (x[i] < rw) { x[i] = 2 * rw - x[i]; if (vx[i] < 0) { b.impSide += -2 * m * vx[i]; vx[i] = -vx[i]; } }
      if (x[i] > b.w - rw) { x[i] = 2 * (b.w - rw) - x[i]; if (vx[i] > 0) { b.impSide += 2 * m * vx[i]; vx[i] = -vx[i]; } }
      if (y[i] < rw) { y[i] = 2 * rw - y[i]; if (vy[i] < 0) { b.impFloor += -2 * m * vy[i]; vy[i] = -vy[i]; } }
      if (!b.open && y[i] > top) {
        y[i] = Math.max(top - 0.3 * rw, 2 * top - y[i]);
        if (vy[i] > u) { b.impLid += 2 * m * (vy[i] - u); vy[i] = 2 * u - vy[i]; }
      }
    }
    forces(b);
    for (let i = 0; i < n; i++) {
      vx[i] += 0.5 * h * ax[i]; vy[i] += 0.5 * h * ay[i];
      const v = Math.hypot(vx[i], vy[i]); if (v > VMAX) { vx[i] *= VMAX / v; vy[i] *= VMAX / v; }
    }
    const T = temperature(b);
    if (heat) {
      const want = Math.max(0.002, T * (1 + heat * h));
      if (heat > 0 && T < 0.01) setTemp(b, 0.02); else setTemp(b, want);
    }
    // the thermostat: speeds eased toward the set temperature (Berendsen, time constant TAU)
    if (b.target != null) {
      const t = temperature(b);
      if (t < 1e-9) setTemp(b, b.target);
      else {
        // (the motion of the whole lot together is let die away: a held box's solid rests on the floor, never bounces)
        const f = Math.sqrt(Math.max(0.81, Math.min(1.21, 1 + (h / TAU) * (b.target / t - 1))));
        let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += vx[i]; my += vy[i]; } mx /= n; my /= n;
        const keep = 1 - h / TAU;
        for (let i = 0; i < n; i++) { vx[i] = (vx[i] - mx) * f + mx * keep; vy[i] = (vy[i] - my) * f + my * keep; }
      }
    }
    // water: ice's spacing opens as it freezes and closes as it melts (eased, so nothing jumps)
    if (b.openBy) b.opened += (openFor(b, T) - b.opened) * Math.min(1, h * 0.5);
    // molecules tumble (drawing only): as fast as the box is warm, hardly at all when packed in a solid
    const turn = Math.sqrt(Math.max(0, T / b.eps)) * 3 * h;
    for (let i = 0; i < n; i++) b.th[i] += b.spin[i] * turn;
    b.since += h; b.time += h;
  }
  return temperature(b);
}
/** The pressure since it was last read (push per unit time per unit length of side walls and lid), reduced; resets it. */
export function pressure(b) {
  const len = 2 * b.h + (b.open ? 0 : b.w);
  const p = b.since > 0 ? (b.impSide + (b.open ? 0 : b.impLid)) / (b.since * len) : 0;
  b.impSide = 0; b.impLid = 0; b.impFloor = 0; b.since = 0;
  return p;
}
/** The lowest the lid goes for this many particles (packed as tight as a solid, and a row to spare). */
export const minLid = b => Math.max(3, (b.n * 0.95 * size(b) * size(b)) / (b.w - 1) + 1.5 * size(b));
/** The highest the lid goes. */
export const maxLid = b => b.w * 1.25;
/** Sends the lid toward height h (within its range); it slides there in step(). */
export function moveLid(b, h) { b.lidTo = Math.max(minLid(b), Math.min(maxLid(b), h)); return b.lidTo; }
/** Takes away the particles that have left through the open top (above `top`); returns how many left. */
export function escape(b, top) {
  let gone = 0;
  for (let i = b.n - 1; i >= 0; i--) if (b.y[i] > top) { ['x', 'y', 'vx', 'vy', 'ax', 'ay', 'th', 'spin'].forEach(k => b[k].splice(i, 1)); b.n--; gone++; }
  if (gone) b.snap = null;
  return gone;
}
/** Puts the lid back on at the top, keeping the particles that are left (any above it come back under it). */
export function closeLid(b) {
  b.open = false; b.h = b.lidTo = maxLid(b);
  const top = b.h - 0.5 * size(b);
  for (let i = 0; i < b.n; i++) if (b.y[i] > top) { b.y[i] = top - b.rand() * 0.5; if (b.vy[i] > 0) b.vy[i] = -b.vy[i]; }
  b.impSide = b.impLid = b.impFloor = 0; b.since = 0;
}
/** Blows the lid off. */
export function blow(b) { b.open = true; b.lidV = 0; }

/**
 * What the particles are doing, from where they are, not from the settings: each one's neighbours (within 1.45 σ),
 * the share packed together (3 or more neighbours), the share on their own (1 or fewer: a gas), the box's density,
 * and how far the packed ones wandered since the last look (a liquid's slide; a solid's stay in place).
 * -> { nb (per particle), cond, free, density, msd }
 */
export function census(b) {
  const { n, x, y } = b, sg = size(b), r2 = (1.45 * sg) * (1.45 * sg), nb = new Array(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const dx = x[i] - x[j], dy = y[i] - y[j]; if (dx * dx + dy * dy < r2) { nb[i]++; nb[j]++; } }
  let cond = 0, free = 0;
  for (let i = 0; i < n; i++) { if (nb[i] >= 3) cond++; if (nb[i] <= 1) free++; }
  // how far the packed ones moved, over at least a unit of time (a fresh look if particles came or went)
  if (!b.snap || b.snap.n !== n) b.snap = { n, x: x.slice(), y: y.slice(), time: b.time };
  else if (b.time - b.snap.time >= 1) {
    // (less the packed ones' shared move: a block sliding or settling is not a liquid)
    let s = 0, k = 0, mx = 0, my = 0;
    for (let i = 0; i < n; i++) if (nb[i] >= 3) { mx += x[i] - b.snap.x[i]; my += y[i] - b.snap.y[i]; k++; }
    if (k) { mx /= k; my /= k; }
    for (let i = 0; i < n; i++) if (nb[i] >= 3) s += (x[i] - b.snap.x[i] - mx) ** 2 + (y[i] - b.snap.y[i] - my) ** 2;
    // (in σ² per unit of the substance's own time, σ√(m/ε): light, strongly held water and heavy argon compare alike)
    b.msd = k ? (s / k / (sg * sg) / (b.time - b.snap.time)) * sg * Math.sqrt(b.m / b.eps) : null;
    b.snap = { n, x: x.slice(), y: y.slice(), time: b.time };
  }
  // the height of the packed part (the top tenth of its particles), to compare how much room a solid and a liquid take
  const ys = []; for (let i = 0; i < n; i++) if (nb[i] >= 3) ys.push(y[i]);
  ys.sort((a, c) => a - c);
  return { nb, cond: n ? cond / n : 0, free: n ? free / n : 1, density: (n * sg * sg) / (b.w * b.h), msd: b.msd, height: ys.length ? ys[Math.floor(ys.length * 0.9)] : 0 };
}
/**
 * The box's state from its particles: { state: 'solid' | 'liquid' | 'gas' | 'fluid' (past the critical point), with
 * (true when a gas shares the box with the solid or liquid: they are in balance, on a line of the phase diagram) }.
 * A packed box is a solid when it is cold or its particles stay in place, a liquid when they slide. T: the box's
 * temperature (by default its particles' right now; a held box's set temperature is steadier for a few dozen).
 */
export function stateOf(b, c = census(b), T = temperature(b)) {
  const T3 = tripleOf(b), Tc = criticalOf(b);
  if (T >= Tc) return { state: c.density > 0.4 ? 'fluid' : 'gas', with: false, cond: c.cond, free: c.free };
  if (c.cond < 0.25) return { state: 'gas', with: false, cond: c.cond, free: c.free };
  const still = c.msd != null ? c.msd < 0.05 : T < T3;
  const solid = T < T3 * 0.92 || (T < T3 * 1.05 && still);
  return { state: solid ? 'solid' : 'liquid', with: c.free > 0.12, cond: c.cond, free: c.free };
}

/** The phase diagram (schematic, the shape is the point): where the lines are, in 0-1 of temperature and pressure. */
export const DIAGRAM = { triple: [0.3, 0.18], critical: [0.82, 0.78], atm: 0.4 };
const [T3D, P3D] = DIAGRAM.triple, [TCD, PCD] = DIAGRAM.critical;
/** The lines: the boiling (vapour pressure) curve, the sublimation curve and the melting line. */
export const boilAt = tt => P3D + (PCD - P3D) * Math.pow(Math.max(0, (tt - T3D) / (TCD - T3D)), 1.6);
export const sublAt = tt => P3D * Math.pow(Math.max(0, tt) / T3D, 3);
export const meltAt = pp => T3D + (pp - P3D) * 0.08;
/** Which region of the schematic phase diagram a point (tt, pp in 0-1) is in: 'solid', 'liquid', 'gas' or 'fluid'. */
export function region(tt, pp) {
  if (tt >= TCD && pp >= PCD) return 'fluid';
  if (tt < T3D) return pp > sublAt(tt) ? 'solid' : 'gas';
  if (pp >= P3D && tt < meltAt(pp)) return 'solid';
  if (tt < TCD && pp > boilAt(tt)) return 'liquid';
  return 'gas';
}
/** Where a temperature sits along the diagram's temperature axis: the triple and critical points where they are drawn. */
export function diagramT(b, T) {
  const T3 = tripleOf(b), Tc = criticalOf(b);
  if (T <= T3) return T3D * (T / T3);
  if (T <= Tc) return T3D + ((TCD - T3D) * (T - T3)) / (Tc - T3);
  return Math.min(0.98, TCD + (1 - TCD) * Math.min(1, (T - Tc) / Tc));
}
/** Where a pressure (atm) sits along the pressure axis (a log scale up to the lid's limit). */
export const diagramP = atm => Math.min(0.98, (0.95 * Math.log10(1 + Math.max(0, atm) / 0.2)) / Math.log10(1 + BURST / 0.2));
/**
 * The box's point on the diagram: its temperature and pressure, moved if need be so it is always in the region of
 * what the particles are doing, and on the line when two states share the box (a liquid with gas above it is on the
 * boiling line; a solid with gas, on the sublimation line). st: from stateOf(). -> [tt, pp]
 */
export function diagramPoint(b, st, atm) {
  let tt = diagramT(b, temperature(b)), pp = diagramP(atm);
  const S = st.state, line = tt2 => (tt2 < T3D ? sublAt(tt2) : boilAt(tt2));
  if (S === 'fluid') return [Math.max(tt, TCD + 0.02), Math.max(pp, PCD + 0.02)];
  if (S === 'gas') { tt = Math.min(tt, 0.98); return [tt, Math.max(0.005, Math.min(pp, (tt >= TCD ? PCD : line(tt)) - 0.03))]; }
  if (S === 'solid') {
    tt = Math.min(tt, T3D + 0.0); if (st.with) return [tt, sublAt(tt)];
    pp = Math.max(pp, sublAt(tt) + 0.04, P3D * 0.6);
    return [Math.min(tt, meltAt(pp) - 0.02), pp];
  }
  // liquid
  tt = Math.max(T3D + 0.02, Math.min(tt, TCD - 0.02));
  if (st.with) return [tt, boilAt(tt)];
  pp = Math.max(pp, boilAt(tt) + 0.04);
  return [Math.max(tt, meltAt(pp) + 0.02), pp];
}
/** The diagram's lines as [tt, pp] points: sublimation, melting and boiling (to the critical point). */
export function diagramLines() {
  const out = { subl: [], melt: [], boil: [] };
  for (let i = 0; i <= 20; i++) { const tt = (T3D * i) / 20; out.subl.push([tt, sublAt(tt)]); }
  out.melt.push([T3D, P3D], [meltAt(1), 1]);
  for (let i = 0; i <= 20; i++) { const tt = T3D + ((TCD - T3D) * i) / 20; out.boil.push([tt, boilAt(tt)]); }
  return out;
}
/** Where the everyday-pressure line crosses the melting and boiling lines (the melting and boiling points). */
export function everyday() { const pp = DIAGRAM.atm; let lo = T3D, hi = TCD; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (boilAt(m) < pp) lo = m; else hi = m; } return { pp, melt: meltAt(pp), boil: (lo + hi) / 2 }; }
