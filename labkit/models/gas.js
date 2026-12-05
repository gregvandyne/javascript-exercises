// Gas Garage's model (labkit/activities/gas-garage; docs/plans/lab-parity/gas-garage.md section 8): a flat box of hard
// discs with real masses. No gravity and no attraction: an ideal gas, the particles only bump. The units are the ones the
// particles live in: picometres (pm), picoseconds (ps), atomic mass units (u) and kelvin (K). One pm/ps is exactly one m/s,
// so a speed reads in m/s as it is.
//
// The box is drawn flat (x across, y down from the lid), with a stated depth D, so its volume is W x H x D. In a flat box
// each particle moves in two directions, so its average kinetic energy is kT (a real 3D gas has 3/2 kT; the numbers below
// say which). Pressure is measured two ways: from the particles' hits on the walls (the impulse they give, per unit of
// wall, per unit of time, divided by the depth), and from P = NkT/V. In a dilute gas the two agree (tested). A particle
// turns at a wall when its centre reaches it (the walls are drawn one particle's radius further out), so the room the
// gas has is the whole W x H, as P = NkT/V says; the particles bump each other as discs of their real radius.
//
// Real numbers and where they come from:
// - Boltzmann's constant k = 1.380649e-23 J/K (exact, SI 2019); 1 u = 1.66053906660e-27 kg (CODATA 2018). In u, pm and ps,
//   k = 1.380649e-23 / 1.66053906660e-27 = 8314.46 u·(pm/ps)²/K (the same digits as the gas constant R in J/(mol·K), x1000).
// - Masses: nitrogen N₂ 28.0 u ("big ones"), helium He 4.0 u ("small ones"), from the standard atomic weights (IUPAC).
// - Sizes: drawn radii 125 pm and 85 pm, chosen to tell the kinds apart (helium's van der Waals radius is 140 pm); the
//   Mixing screen sets any size.
// - 1 atm = 101.325 kPa; 1 kPa = 7.50062 mmHg = 0.145038 psi (definitions).
// - The gas constant R = 8.314462618 J/(mol·K) = 8.314462618 L·kPa/(mol·K), for the Workshop's real objects.

export const KB = 1.380649e-23 / 1.66053906660e-27;    // u·(pm/ps)²/K
export const U_KG = 1.66053906660e-27;                  // one u in kg
export const R_GAS = 8.314462618;                       // L·kPa/(mol·K)
export const ATM = 101.325;                             // kPa
export const H = 8000;                                  // the box's height, pm
export const D = 10000;                                 // its depth (not drawn), pm
export const WMIN = 5000;                               // the box's narrowest, pm
export const WMAX = 15000;                              // its widest
export const W0 = 10000;                                // its width at the start
export const PMAX = 2000;                               // kPa: past this the lid blows off (the gauge's top)
export const CRACK = 1000;                              // pm: a lid open wider than this lets the gas out and never blows
export const TMAX = 2000;                               // K: the heater stops here
export const WALL_MAX = 400;                            // pm/ps: the fastest the wall can be pushed or pulled (about
                                                        // the big ones' average speed at room temperature: so the lid holds)
export const KINDS = { heavy: { m: 28, r: 125 }, light: { m: 4, r: 85 } };
export const FLOW_WINDOW = 300;                         // ps: the flow arrows' average

/** A seeded random number generator (mulberry32): the same seed, the same numbers. */
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rand) {
  let u = 0; while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/**
 * A new box. o: { W, kinds: [{ m, r }] (default heavy then light), collide, seed, divider, noBlow (a lid that never blows) }.
 * Particles are kept in plain arrays: x, y (pm), vx, vy (pm/ps), k (kind index).
 */
export function makeBox(o = {}) {
  return {
    W: o.W || W0, H: o.H || H, D: o.D || D,
    kinds: (o.kinds || [KINDS.heavy, KINDS.light]).map(k => ({ m: k.m, r: k.r })),
    x: [], y: [], vx: [], vy: [], k: [],
    t: 0, collide: o.collide !== false, rand: rng(o.seed == null ? 1 : o.seed),
    heater: 0, hold: { which: 'none' }, broke: null,
    wallTarget: null, wallMax: WALL_MAX, u: 0,
    lid: { gap: 0, blown: false },
    divider: !!o.divider, thermostat: null, noBlow: !!o.noBlow,
    hits: 0, everHit: false, pAvg: 0, Jtot: 0, Jlen: 0,
    work: 0, heat: 0, pumped: 0, escaped: 0, escapedN: 0,
    pp: 0, dist: 0, flow: [], removedAt: null,
    track: { i: 0, path: [], last: -1 },
  };
}

export const count = (b, kind) => (kind == null || kind < 0 ? b.x.length : b.k.reduce((n, k) => n + (k === kind), 0));

/** The particles' total kinetic energy (u·(pm/ps)²), all or one kind. */
export function kinetic(b, kind) {
  let e = 0;
  for (let i = 0; i < b.x.length; i++) if (kind == null || kind < 0 || b.k[i] === kind) e += 0.5 * b.kinds[b.k[i]].m * (b.vx[i] * b.vx[i] + b.vy[i] * b.vy[i]);
  return e;
}
/** The temperature: the average kinetic energy is kT in a flat box (two directions of motion). 0 for an empty box. */
export function temperature(b, kind) {
  const n = count(b, kind);
  return n ? kinetic(b, kind) / (n * KB) : 0;
}
/** Shown temperature: below 0.5 K it reads 0 (the reference gauge does too). */
export const shownT = T => (T < 0.5 ? 0 : T);
const PA2D = (b) => U_KG * 1e33 / b.D;   // kPa per u/ps² of flat pressure, for this depth
/** P = NkT/V, in kPa (the gauge). */
export function pressureIdeal(b) { return b.x.length ? count(b) * KB * temperature(b) / (b.W * b.H) * PA2D(b) : 0; }
/** The pressure from the wall hits, in kPa: a running average over about 5 ps. */
export function pressureMeasured(b) { return b.pAvg * PA2D(b); }
/** The pressure from every wall hit since resetMeasure, in kPa (for the tests and a long, steady reading). */
export function pressureLong(b) { return b.Jlen ? (b.Jtot / b.Jlen) * PA2D(b) : 0; }
export function resetMeasure(b) { b.Jtot = 0; b.Jlen = 0; }
/** The volume in nm³ (1 nm = 1000 pm). */
export const volume = b => (b.W * b.H * b.D) / 1e9;
/** nm³ to litres. */
export const litres = nm3 => nm3 * 1e-24;
/** An energy in u·(pm/ps)² to zeptojoules (1 zJ = 10⁻²¹ J). */
export const zJ = e => e * U_KG * 1e21;

const UNITS = { kPa: 1, atm: 1 / ATM, mmHg: 7.50062, psi: 0.145038 };
/** kPa to atm, mmHg or psi. */
export const toUnit = (kPa, u) => kPa * (UNITS[u] || 1);
export const fromUnit = (v, u) => v / (UNITS[u] || 1);

// ------------------------------------------------------------------------------------------------ adding and taking away
/**
 * Pump n particles of a kind in at the pump's mouth (the left wall, low down), moving into the box, with speeds from the
 * spread at temperature T (default: the gas's own temperature, or 300 K in an empty box, so adding never changes T).
 */
export function add(b, kind, n, T, at) {
  const r = b.kinds[kind].r, m = b.kinds[kind].m;
  if (T == null) T = b.x.length ? temperature(b) : 300;
  if (!(T > 0)) T = 0;
  const sd = Math.sqrt(KB * T / m);
  let e = 0;
  const lim = Math.max(0, 1000 - b.x.length);
  n = Math.min(n, lim);
  for (let j = 0; j < n; j++) {
    const a = at || { x: r + 1 + b.rand() * Math.min(1500, b.W * 0.15), y: b.H * 0.62 + (b.rand() - 0.5) * b.H * 0.4 };
    b.x.push(Math.min(b.W, Math.max(0, a.x + (at ? (b.rand() - 0.5) * 200 : 0))));
    b.y.push(Math.min(b.H, Math.max(0, a.y + (at ? (b.rand() - 0.5) * 200 : 0))));
    const vx = Math.abs(gauss(b.rand)) * sd, vy = gauss(b.rand) * sd;
    b.vx.push(vx); b.vy.push(vy); b.k.push(kind);
    e += 0.5 * m * (vx * vx + vy * vy);
  }
  e = fitBatch(b, n, m, T, e);
  b.pumped += e;
  return n;
}
/**
 * Scale the last n particles' speeds so the batch carries exactly n·kT (a flat gas's average energy is kT), keeping the
 * spread's shape: a batch of random speeds would otherwise move the box's temperature by chance (fifty particles by
 * about 14%). One particle at a time stays random. -> the batch's energy.
 */
function fitBatch(b, n, m, T, e) {
  if (n < 2 || !(e > 0)) return e;
  const f = Math.sqrt(n * KB * T / e), N = b.x.length;
  for (let i = N - n; i < N; i++) { b.vx[i] *= f; b.vy[i] *= f; }
  return n * KB * T;
}
/** Put n particles of a kind anywhere in [x0, x1] (pm), at temperature T, moving any way (the Mixing screen's sides). */
export function scatter(b, kind, n, T, x0, x1) {
  const r = b.kinds[kind].r, m = b.kinds[kind].m, sd = Math.sqrt(KB * T / m);
  for (let j = 0; j < n; j++) {
    b.x.push(x0 + r + b.rand() * Math.max(0, x1 - x0 - 2 * r)); b.y.push(r + b.rand() * (b.H - 2 * r));
    b.vx.push(gauss(b.rand) * sd); b.vy.push(gauss(b.rand) * sd); b.k.push(kind);
  }
  let e = 0;
  for (let i = b.x.length - n; i < b.x.length; i++) e += 0.5 * m * (b.vx[i] * b.vx[i] + b.vy[i] * b.vy[i]);
  fitBatch(b, n, m, T, e);
}
function removeAt(b, i) {
  const last = b.x.length - 1;
  for (const a of ['x', 'y', 'vx', 'vy', 'k']) { b[a][i] = b[a][last]; b[a].pop(); }
  if (b.track.i === i) { b.track.i = 0; b.track.path = []; }
  else if (b.track.i === last) b.track.i = i;
}
/** Take away n particles of a kind (the last ones pumped in go first). */
export function remove(b, kind, n) {
  let done = 0;
  for (let i = b.x.length - 1; i >= 0 && done < n; i--) if (b.k[i] === kind) { b.pumped -= 0.5 * b.kinds[kind].m * (b.vx[i] ** 2 + b.vy[i] ** 2); removeAt(b, i); done++; }
  return done;
}
export function empty(b) { b.x = []; b.y = []; b.vx = []; b.vy = []; b.k = []; b.track = { i: 0, path: [], last: -1 }; b.everHit = false; b.pAvg = 0; }

// ------------------------------------------------------------------------------------------------ changing the box
/** Make the box W wide without pushing on the gas (no work: the particles are moved with it, their speeds kept). */
export function setWidth(b, W) {
  W = Math.max(WMIN, Math.min(WMAX, W));
  const f = W / b.W;
  for (let i = 0; i < b.x.length; i++) b.x[i] = Math.max(0, Math.min(W, b.x[i] * f));
  b.W = W; b.wallTarget = null; b.u = 0;
  return W;
}
/** Move the wall towards width W at up to b.wallMax pm/ps: a moving wall pushes on the gas (does work). */
export function moveWall(b, W) { b.wallTarget = W == null ? null : Math.max(WMIN, Math.min(WMAX, W)); }
/** Set the temperature by scaling every speed (or, from a standstill, giving each particle a random direction). */
export function setTemperature(b, T) {
  T = Math.max(0, Math.min(TMAX, T));
  const now = temperature(b);
  if (!b.x.length) return 0;
  if (now > 1e-9) { const f = Math.sqrt(T / now); for (let i = 0; i < b.x.length; i++) { b.vx[i] *= f; b.vy[i] *= f; } }
  else {
    for (let i = 0; i < b.x.length; i++) { const sd = Math.sqrt(KB * T / b.kinds[b.k[i]].m); b.vx[i] = gauss(b.rand) * sd; b.vy[i] = gauss(b.rand) * sd; }
    const got = temperature(b); if (got > 0) setTemperature(b, T);
  }
  return T;
}
/** Every particle at one speed, each kind at the speed whose energy is kT (the temperature kept), in random directions. */
export function oneSpeed(b) {
  const T = temperature(b);
  for (let i = 0; i < b.x.length; i++) {
    const v = Math.sqrt(2 * KB * T / b.kinds[b.k[i]].m), a = b.rand() * Math.PI * 2;
    b.vx[i] = v * Math.cos(a); b.vy[i] = v * Math.sin(a);
  }
}

/**
 * Keep one thing steady: 'none', 'V' (the wall stays put), 'T' (the temperature), 'PV' (the pressure, by moving the
 * wall), 'PT' (the pressure, by heating or cooling). -> { ok, why } (why: 'empty' or 'cold' when it can't be kept).
 */
export function setHold(b, which) {
  b.broke = null;
  if (which === 'none' || which === 'V') { b.hold = { which }; return { ok: true }; }
  if (!b.x.length) { b.hold = { which: 'none' }; return { ok: false, why: 'empty' }; }
  const T = temperature(b);
  if (T < 0.5) { b.hold = { which: 'none' }; return { ok: false, why: 'cold' }; }
  if (which === 'T') b.hold = { which, T };
  else b.hold = { which, P: pressureIdeal(b) };
  return { ok: true };
}
function keepHold(b, h) {
  const hd = b.hold;
  if (hd.which === 'none' || hd.which === 'V') return;
  const N = b.x.length;
  if (!N) { b.hold = { which: 'none' }; b.broke = 'empty'; return; }
  if (hd.which === 'T') { setTemperature(b, hd.T); return; }
  const P2 = hd.P / PA2D(b), T = temperature(b);
  if (hd.which === 'PV') {
    const need = N * KB * T / (P2 * b.H);
    if (need > WMAX || need < WMIN) { setWidth(b, need); b.hold = { which: 'none' }; b.broke = need > WMAX ? 'wide' : 'narrow'; return; }
    const step = 4000 * h, d = need - b.W;
    setWidth(b, Math.abs(d) <= step ? need : b.W + Math.sign(d) * step);
  } else {
    const need = P2 * b.W * b.H / (N * KB);
    if (need > TMAX) { b.hold = { which: 'none' }; b.broke = 'hot'; return; }
    setTemperature(b, need);
  }
}

// ------------------------------------------------------------------------------------------------ time
/** Move the box on by dt ps (in small steps: no particle moves more than 0.4 of the smallest radius in one). */
export function step(b, dt) {
  const rmin = Math.min(...b.kinds.map(k => k.r));
  while (dt > 1e-9) {
    const chunk = Math.min(dt, 1);
    let v2 = 0;
    for (let i = 0; i < b.x.length; i++) v2 = Math.max(v2, b.vx[i] * b.vx[i] + b.vy[i] * b.vy[i]);
    const vmax = Math.sqrt(v2) + (b.wallTarget != null ? b.wallMax : 0);
    const n = Math.max(1, Math.ceil(vmax * chunk / (0.4 * rmin)));
    for (let s = 0; s < n; s++) sub(b, chunk / n);
    dt -= chunk;
  }
}

function sub(b, h) {
  const N0 = b.x.length, mid = b.W / 2;
  // the wall: towards its target, no faster than wallMax
  b.u = 0;
  if (b.wallTarget != null) {
    const d = b.wallTarget - b.W;
    if (Math.abs(d) < 0.5) { b.W = b.wallTarget; b.wallTarget = null; }
    else b.u = Math.sign(d) * Math.min(b.wallMax, Math.abs(d) / Math.max(h, 0.05));
    if (b.u && Math.abs(b.u * h) > Math.abs(d)) b.u = d / h;
  }
  // move
  const side = b.divider || b.removedAt != null ? new Uint8Array(N0) : null;
  for (let i = 0; i < N0; i++) {
    if (side) side[i] = b.x[i] < mid ? 1 : 0;
    const dx = b.vx[i] * h, dy = b.vy[i] * h;
    b.x[i] += dx; b.y[i] += dy; b.dist += Math.hypot(dx, dy);
  }
  if (b.u) b.W = Math.max(WMIN, Math.min(WMAX, b.W + b.u * h));
  // walls: the left and the moving right, the bottom, the top (with the lid's gap), the divider
  let J = 0, hits = 0;
  const gone = [];
  for (let i = 0; i < N0; i++) {
    const r = b.kinds[b.k[i]].r, m = b.kinds[b.k[i]].m;
    if (b.x[i] < 0 && b.vx[i] < 0) { J += 2 * m * -b.vx[i]; b.vx[i] = -b.vx[i]; b.x[i] = -b.x[i]; hits++; }
    if (b.x[i] > b.W) {
      if (b.vx[i] > b.u) {
        const v0 = b.vx[i], v1 = 2 * b.u - v0;
        b.work += 0.5 * m * (v1 * v1 - v0 * v0);
        J += m * (v0 - v1); b.vx[i] = v1; hits++;
      }
      b.x[i] = Math.min(b.x[i], b.W);
    }
    if (b.y[i] > b.H && b.vy[i] > 0) { J += 2 * m * b.vy[i]; b.vy[i] = -b.vy[i]; b.y[i] = 2 * b.H - b.y[i]; hits++; }
    const open = b.lid.blown || b.x[i] < b.lid.gap || b.y[i] - b.vy[i] * h < 0;   // (one already in the gap goes on out)
    if (open) { if (b.y[i] < -2 * r) gone.push(i); }
    else if (b.y[i] < 0 && b.vy[i] < 0) { J += 2 * m * -b.vy[i]; b.vy[i] = -b.vy[i]; b.y[i] = -b.y[i]; hits++; }
    if (side) {
      if (b.divider) {
        if (side[i] && b.x[i] > mid) { b.x[i] = 2 * mid - b.x[i]; if (b.vx[i] > 0) b.vx[i] = -b.vx[i]; }
        else if (!side[i] && b.x[i] < mid) { b.x[i] = 2 * mid - b.x[i]; if (b.vx[i] < 0) b.vx[i] = -b.vx[i]; }
      } else if (side[i] !== (b.x[i] < mid ? 1 : 0)) b.flow.push([b.t, b.k[i], side[i] ? 1 : -1]);
    }
  }
  if (hits) { b.hits += hits; b.everHit = true; }
  const perim = 2 * b.W + 2 * b.H - (b.lid.blown ? b.W : Math.min(b.lid.gap, b.W));
  b.Jtot += J; b.Jlen += h * perim;
  b.pAvg += (J / (h * perim) - b.pAvg) * Math.min(1, h / 5);
  if (gone.length) {
    gone.sort((a, c) => c - a).forEach(i => { b.escaped += 0.5 * b.kinds[b.k[i]].m * (b.vx[i] ** 2 + b.vy[i] ** 2); b.escapedN++; removeAt(b, i); });
  }
  // the particles bump (hard discs, elastic, the momentum shared by mass along the line between their centres)
  if (b.collide && b.x.length > 1) collide(b);
  // the heater: speeds scaled up or down smoothly (heat in or out)
  if (b.heater && b.x.length && b.hold.which !== 'T' && b.hold.which !== 'PT') {
    const T = temperature(b), e0 = kinetic(b);
    const Tn = Math.max(0, Math.min(TMAX, T + b.heater * (0.03 * T + (b.heater > 0 ? 2 : 0)) * h));
    setTemperature(b, Tn);
    b.heat += kinetic(b) - e0;
  }
  // a thermostat (Push and pull: held at one temperature): the heat it takes or gives is counted
  if (b.thermostat != null && b.x.length) { const e0 = kinetic(b); setTemperature(b, b.thermostat); b.heat += kinetic(b) - e0; }
  if (b.hold.which !== 'none') { const e0 = kinetic(b); keepHold(b, h); b.heat += kinetic(b) - e0; }
  // too much pressure: the lid blows off (unless it is open wider than a crack)
  if (!b.noBlow && !b.lid.blown && b.lid.gap < CRACK && pressureIdeal(b) > PMAX) { b.lid.blown = true; b.blewAt = b.t; }
  // one particle's path, for the Mixing screen's trace
  const tr = b.track;
  if (b.x.length && b.t - tr.last >= 0.25) { tr.path.push([b.x[tr.i], b.y[tr.i]]); if (tr.path.length > 160) tr.path.shift(); tr.last = b.t; }
  b.t += h;
  if (b.flow.length && b.flow[0][0] < b.t - FLOW_WINDOW) b.flow = b.flow.filter(f => f[0] >= b.t - FLOW_WINDOW);
}

function collide(b) {
  const n = b.x.length, rmax = Math.max(...b.kinds.map(k => k.r)), cs = 2 * rmax;
  const cols = Math.max(1, Math.ceil(b.W / cs)), rows = Math.max(1, Math.ceil(b.H / cs));
  const head = new Int32Array(cols * rows).fill(-1), next = new Int32Array(n);
  const cell = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const cx = Math.min(cols - 1, Math.max(0, Math.floor(b.x[i] / cs))), cy = Math.min(rows - 1, Math.max(0, Math.floor(b.y[i] / cs)));
    const c = cy * cols + cx; cell[i] = c; next[i] = head[c]; head[c] = i;
  }
  for (let i = 0; i < n; i++) {
    const cx = cell[i] % cols, cy = (cell[i] - cx) / cols, ri = b.kinds[b.k[i]].r, mi = b.kinds[b.k[i]].m;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const x = cx + ox, y = cy + oy;
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      for (let j = head[y * cols + x]; j !== -1; j = next[j]) {
        if (j <= i) continue;
        const dx = b.x[i] - b.x[j], dy = b.y[i] - b.y[j], rr = ri + b.kinds[b.k[j]].r, d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 === 0) continue;
        const dvx = b.vx[i] - b.vx[j], dvy = b.vy[i] - b.vy[j], dot = dx * dvx + dy * dvy;
        if (dot >= 0) continue;    // already moving apart
        if (b.divider && (b.x[i] < b.W / 2) !== (b.x[j] < b.W / 2)) continue;   // not through the divider
        const mj = b.kinds[b.k[j]].m, f = dot / d2;
        b.vx[i] -= (2 * mj / (mi + mj)) * f * dx; b.vy[i] -= (2 * mj / (mi + mj)) * f * dy;
        b.vx[j] += (2 * mi / (mi + mj)) * f * dx; b.vy[j] += (2 * mi / (mi + mj)) * f * dy;
        b.pp++;
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ the spreads
/** Speed (pm/ps = m/s) or energy (zJ) bar heights: counts in `bins` equal bins from 0 to max (the last takes the rest). */
export function histogram(b, what, kind, bins, max) {
  const out = new Array(bins).fill(0);
  for (let i = 0; i < b.x.length; i++) {
    if (kind != null && kind >= 0 && b.k[i] !== kind) continue;
    const v2 = b.vx[i] * b.vx[i] + b.vy[i] * b.vy[i];
    const val = what === 'energy' ? zJ(0.5 * b.kinds[b.k[i]].m * v2) : Math.sqrt(v2);
    out[Math.min(bins - 1, Math.floor((val / max) * bins))]++;
  }
  return out;
}
/** The spread of speeds a flat gas settles into (2D Maxwell-Boltzmann): the share per m/s at speed v. */
export const speedSpread = (v, m, T) => (T > 0 ? (m * v / (KB * T)) * Math.exp(-m * v * v / (2 * KB * T)) : 0);
/** The spread of energies (2D): the share per zJ at energy E (zJ). */
export const energySpread = (E, T) => { const kT = zJ(KB * T); return T > 0 ? Math.exp(-E / kT) / kT : 0; };
/** The average speed a flat gas of mass m settles to at T: √(πkT / 2m). */
export const meanSpeed = (m, T) => Math.sqrt(Math.PI * KB * T / (2 * m));
/** The mass whose average speed is v at T (the mystery gas): m = πkT / 2v². */
export const massFromSpeed = (v, T) => Math.PI * KB * T / (2 * v * v);
/** Each kind's count, average speed (m/s) and average kinetic energy (zJ). */
export function averages(b) {
  return b.kinds.map((_, k) => {
    let n = 0, s = 0, e = 0;
    for (let i = 0; i < b.x.length; i++) if (b.k[i] === k) { const v2 = b.vx[i] ** 2 + b.vy[i] ** 2; n++; s += Math.sqrt(v2); e += 0.5 * b.kinds[k].m * v2; }
    return { n, speed: n ? s / n : 0, energy: n ? zJ(e / n) : 0 };
  });
}

// ------------------------------------------------------------------------------------------------ two sides (Mixing)
/** The divider out (it starts the clocks: flow and the time to half-mixed) or back in. */
export function setDivider(b, on) {
  b.divider = !!on;
  if (!on && b.removedAt == null) { b.removedAt = b.t; b.pp = 0; b.dist = 0; b.flow = []; }
}
/**
 * Each side's count of each kind, each side's temperature, each kind's centre of mass (pm), and the flow across the
 * middle per kind (particles per ps each way, averaged over the last FLOW_WINDOW ps, or since the divider came out).
 */
export function sides(b) {
  const mid = b.W / 2, K = b.kinds.length;
  const left = new Array(K).fill(0), right = new Array(K).fill(0), comX = new Array(K).fill(0);
  const e = [0, 0], n = [0, 0];
  for (let i = 0; i < b.x.length; i++) {
    const s = b.x[i] < mid ? 0 : 1, k = b.k[i];
    if (s) right[k]++; else left[k]++;
    comX[k] += b.x[i];
    e[s] += 0.5 * b.kinds[k].m * (b.vx[i] ** 2 + b.vy[i] ** 2); n[s]++;
  }
  const span = b.removedAt == null ? 0 : Math.min(FLOW_WINDOW, b.t - b.removedAt);
  const flow = b.kinds.map((_, k) => {
    let lr = 0, rl = 0;
    b.flow.forEach(f => { if (f[1] === k) { if (f[2] > 0) lr++; else rl++; } });
    return { lr: span > 0 ? lr / span : 0, rl: span > 0 ? rl / span : 0 };
  });
  return {
    left, right, flow,
    com: comX.map((s, k) => { const c = left[k] + right[k]; return c ? s / c : null; }),
    T: [n[0] ? e[0] / (n[0] * KB) : 0, n[1] ? e[1] / (n[1] * KB) : 0],
  };
}
/** How mixed (0 to 1): for each kind, its share on the side it didn't start on, over a half; averaged over the kinds. */
export function mixedness(b) {
  const s = sides(b), out = [];
  s.left.forEach((l, k) => { const tot = l + s.right[k]; if (tot) out.push(Math.min(1, ((k === 0 ? s.right[k] : l) / tot) / 0.5)); });
  return out.length ? out.reduce((a, c) => a + c, 0) / out.length : 0;
}
/** The mean free path (pm): measured (the distance moved over the bumps, each bump counted for both) and expected in
 *  a flat gas, 1 / (2√2 n d), with n the particles per pm² and d the distance between centres when two touch (a particle
 *  sweeps a strip 2d wide; √2 for the others moving too). */
export function meanFreePath(b) {
  const N = b.x.length;
  let rs = 0; for (let i = 0; i < N; i++) rs += b.kinds[b.k[i]].r;
  const d = N ? 2 * rs / N : 0, n = N / (b.W * b.H);
  return { measured: b.pp ? b.dist / (2 * b.pp) : null, expected: N && d ? 1 / (2 * Math.SQRT2 * n * d) : null };
}
/** How many times faster the light gas spreads than the heavy one (Graham): √(heavy mass / light mass). */
export const grahamRatio = (m1, m2) => Math.sqrt(Math.max(m1, m2) / Math.min(m1, m2));

// ------------------------------------------------------------------------------------------------ real things (Workshop)
/** PV = nRT for a real object: give three of P (kPa), V (L), n (mol), T (K) and get the fourth. */
export function ideal(o) {
  if (o.P == null) return { ...o, P: o.n * R_GAS * o.T / o.V };
  if (o.V == null) return { ...o, V: o.n * R_GAS * o.T / o.P };
  if (o.n == null) return { ...o, n: o.P * o.V / (R_GAS * o.T) };
  return { ...o, T: o.P * o.V / (o.n * R_GAS) };
}
/** The pressure in a tyre (its volume fixed) at T2 when it was P1 (kPa, measured from vacuum) at T1 (K). */
export const tyre = (P1, T1, T2) => P1 * T2 / T1;
/** The air trapped in a syringe (temperature fixed) pushed from V1 to V2: its pressure. */
export const syringe = (P1, V1, V2) => P1 * V1 / V2;
/** A balloon (its pressure about the air's) cooled or warmed from T1 to T2: its volume. */
export const balloon = (V1, T1, T2) => V1 * T2 / T1;
/** A hot-air balloon open at the bottom: the mass of air it holds (kg) at T (K), volume V (m³), pressure P (kPa).
 *  Air's molar mass 0.02896 kg/mol (dry air). */
export const airMass = (V, T, P = ATM) => (P * 1000 * V / (R_GAS * T)) * 0.02896;
