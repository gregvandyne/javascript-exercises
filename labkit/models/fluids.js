// Buoyancy Bay's model (labkit/activities/buoyancy-bay): forces on things in a liquid (and in air). Pure: no page, no
// drawing. tests/unit/labkit-model-fluids.test.js checks it against known cases.
//
// SI units inside (kilograms, metres, cubic metres, newtons, pascals, kg/m³); the activity shows liters (1 L = 0.001 m³)
// and kg/L (1 kg/L = 1000 kg/m³). Forces are vertical only: an object never turns over in the motion (its tipping is
// worked out separately: stability()).
//
//   weight          W = m g
//   buoyant force   B = ρ_liquid × V_under × g      (Archimedes: the weight of the liquid pushed aside)
//   apparent weight W − B                            (what a spring scale reads with the object hanging in the liquid)
//   at rest, afloat V_under = m / ρ_liquid, so the part under is ρ_object / ρ_liquid of the volume
//   pressure        P = P_air + ρ g h                (h the depth below the surface)
//
// Densities and gravities are measured values; the sources are noted beside each.

/** Liquids (and air), kg/m³ at about 20 °C. */
export const FLUIDS = {
  petrol: 740,      // gasoline 0.71-0.77 kg/L (engineering tables); 0.74 typical
  oil: 920,         // vegetable / olive oil 0.91-0.93 kg/L
  fresh: 1000,      // fresh water 0.998 kg/L at 20 °C, rounded
  sea: 1025,        // average surface sea water 1.020-1.029 kg/L
  honey: 1420,      // honey 1.38-1.45 kg/L
  mercury: 13550,   // mercury 13.546 kg/L at 20 °C (CRC Handbook)
  air: 1.204,       // dry air at 20 °C and 101.325 kPa
};
/** The order the liquids are offered in. */
export const LIQUIDS = ['petrol', 'oil', 'fresh', 'sea', 'honey', 'mercury'];

/** Materials, kg/m³ (typical values; real samples vary a little). */
export const MATERIALS = {
  foam: 50,          // expanded polystyrene 15-50 kg/m³ (a dense packing foam)
  cork: 240,         // cork 0.22-0.26 kg/L
  pine: 500,         // pine wood 0.35-0.6 kg/L, dry
  oak: 750,          // oak wood 0.6-0.9 kg/L, dry
  ice: 917,          // ice at 0 °C
  wax: 900,          // paraffin wax 0.88-0.92 kg/L
  rubber: 1200,      // hard rubber 1.1-1.2 kg/L
  pvc: 1380,         // rigid PVC 1.3-1.45 kg/L (pipe grade 1.38)
  concrete: 2400,    // normal concrete 2.3-2.4 kg/L
  pyrite: 5010,      // pyrite ("fool's gold") 4.9-5.2 kg/L
  steel: 7850,       // carbon steel 7.85 kg/L
  copper: 8960,      // copper 8.96 kg/L
  tantalum: 16690,   // tantalum 16.69 kg/L
  brick: 2000,       // clay brick 1.8-2.0 kg/L
  aluminum: 2700,    // aluminum 2.70 kg/L
  iron: 7870,        // iron 7.87 kg/L
  silver: 10490,     // silver 10.49 kg/L
  lead: 11340,       // lead 11.34 kg/L
  gold: 19320,       // gold 19.32 kg/L
  platinum: 21450,   // platinum 21.45 kg/L
};

/** Gravity at the surface, m/s² (NASA planetary fact sheets; Earth 9.81, used as 9.8). */
export const GRAVITY = { moon: 1.62, mars: 3.71, earth: 9.8, jupiter: 24.79 };
/** Air pressure at sea level, Pa. */
export const P_AIR = 101325;
/** Helium at 20 °C and 1 atm, kg/m³. */
export const HELIUM = 0.166;
/** Within this fraction of the liquid's density an object drifts so slowly it hovers (the bottle, the submarine). */
export const HOVER_TOL = 0.005;

export const L = 0.001;   // one liter in m³

// ------------------------------------------------------------------------------------------------ forces
/** Weight, N. */
export const weight = (m, g) => m * g;
/** Buoyant force, N: liquid density (kg/m³) × the volume under (m³) × g. */
export const buoyant = (rho, vUnder, g) => rho * vUnder * g;
/** Apparent weight, N: the weight less the buoyant force (negative: it would float up). */
export const apparent = (m, vUnder, rho, g) => m * g - rho * vUnder * g;
/** The volume under the surface at rest (m³): all of it if it sinks, else just enough liquid to weigh what it weighs. */
export const restUnder = (rhoObj, V, rhoFluid) => Math.min(V, (rhoObj * V) / rhoFluid);
/** The part of the volume under the surface at rest, 0 to 1. */
export const fractionUnder = (rhoObj, rhoFluid) => Math.min(1, rhoObj / rhoFluid);
/** 'floats', 'sinks' or 'hovers' (within HOVER_TOL of the liquid's density). */
export function fate(rhoObj, rhoFluid) {
  if (Math.abs(rhoObj / rhoFluid - 1) <= HOVER_TOL) return 'hovers';
  return rhoObj < rhoFluid ? 'floats' : 'sinks';
}

// ------------------------------------------------------------------------------------------------ shapes
/** The shapes on the Shapes screen. w: width (m), h: height (m). Each upright, its plan round (or square for the box). */
export const SHAPES = ['box', 'ball', 'egg', 'tube', 'log', 'cone', 'funnel', 'bowl', 'duck'];
// The toy duck: its round plan's radius (a fraction of w/2) at each height (a fraction of h), bottom to top: a body,
// a neck and a head. Measured from a bath duck's outline; the duck's beak and tail are left out of the volume.
const DUCK = [[0, 0.55], [0.08, 0.8], [0.2, 0.95], [0.35, 1], [0.5, 0.9], [0.58, 0.55], [0.62, 0.32], [0.68, 0.38], [0.8, 0.42], [0.92, 0.34], [1, 0]];
const N = 240;

/**
 * A shape's geometry: { kind, w, h, V (outer volume, m³), solid (the material's volume), r(z) (half its width seen
 * from the side at height z), area(z), under(d) (the volume below a surface d metres above its bottom; an open bowl
 * fills once its rim goes under), comZ (its centre of mass's height), Iwp(z) (the second moment of its waterplane at z,
 * about the axis it would tip on) }.
 */
export function shape(kind, w, h) {
  if (kind === 'ball') h = w;
  const R = w / 2;
  let rad;                      // radius (or half side) of the plan at height z
  let areaOf, Iof;              // the plan's area and its second moment
  const round = () => { areaOf = r => Math.PI * r * r; Iof = r => (Math.PI * r ** 4) / 4; };
  const t = 0.1 * Math.min(R, h);   // the bowl's wall
  if (kind === 'box') { rad = () => R; areaOf = () => w * w; Iof = () => w ** 4 / 12; }
  else if (kind === 'log') {   // a tube lying on its side: diameter h, length w; tips about its long axis
    const Rl = h / 2;
    rad = z => Math.sqrt(Math.max(0, Rl * Rl - (z - Rl) ** 2));
    areaOf = r => w * 2 * r; Iof = r => (w * (2 * r) ** 3) / 12;
  } else {
    round();
    if (kind === 'ball' || kind === 'egg') rad = z => R * Math.sqrt(Math.max(0, 1 - ((z - h / 2) / (h / 2)) ** 2));
    else if (kind === 'tube') rad = () => R;
    else if (kind === 'cone') rad = z => R * (1 - z / h);
    else if (kind === 'funnel') rad = z => R * (z / h);            // the cone upside down
    else if (kind === 'bowl') rad = z => R * Math.sqrt(Math.max(0, 1 - ((h - z) / h) ** 2));
    else if (kind === 'duck') rad = z => R * interp(DUCK, z / h);
    else throw new Error('no shape ' + kind);
  }
  const area = z => (z < 0 || z > h ? 0 : areaOf(rad(z)));
  // the inside of the bowl: the same curve, smaller by the wall
  const radIn = z => (z < t ? 0 : (R - t) * Math.sqrt(Math.max(0, 1 - ((h - z) / (h - t)) ** 2)));
  const solidArea = z => (kind === 'bowl' ? Math.max(0, area(z) - Math.PI * radIn(z) ** 2) : area(z));
  // the running totals, bottom to top (midpoint sums of N slices)
  const dz = h / N, cum = [0], cumSolid = [0], cumMoment = [0];
  let V = 0, solid = 0, mom = 0, momUnder = 0;
  for (let i = 0; i < N; i++) {
    const z = (i + 0.5) * dz, a = area(z), s = solidArea(z);
    V += a * dz; solid += s * dz; mom += s * z * dz; momUnder += a * z * dz;
    cum.push(V); cumSolid.push(solid); cumMoment.push(momUnder);
  }
  const at = (tab, d) => { const x = Math.max(0, Math.min(N, d / dz)), i = Math.min(N - 1, Math.floor(x)); return tab[i] + (tab[i + 1] - tab[i]) * (x - i); };
  const open = kind === 'bowl';
  return {
    kind, w, h, V, solid, open, r: rad, area, comZ: mom / solid,
    /** the volume under a surface d above the bottom (m³) */
    under: d => (d <= 0 ? 0 : open && d >= h ? solid : d >= h ? V : at(cum, d)),
    /** the height of the centre of the volume under (the centre of buoyancy) */
    underZ: d => { const v = at(cum, Math.min(d, h)); return v > 0 ? at(cumMoment, Math.min(d, h)) / v : 0; },
    Iwp: z => (z <= 0 || z >= h ? 0 : Iof(rad(z))),
  };
}
function interp(tab, x) {
  for (let i = 1; i < tab.length; i++) if (x <= tab[i][0]) { const [x0, y0] = tab[i - 1], [x1, y1] = tab[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
  return tab[tab.length - 1][1];
}
/** A crate: a cube of volume V (m³). */
export const crate = V => shape('box', Math.cbrt(V), Math.cbrt(V));

/** How deep a floating shape sits (its bottom below the surface, m) for a mass m in a liquid; null when it sinks. */
export function waterlineFor(shp, m, rho) {
  if (m >= rho * shp.V) return null;
  let lo = 0, hi = shp.h;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (rho * shp.under(mid) < m) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

/**
 * Tipping (grades 9-12): for a shape floating upright, the centre of mass G, the centre of buoyancy B and the
 * metacentric height GM = KB + I/V_under − KG. GM > 0: it turns back upright when tipped; < 0: it tips over; about 0:
 * it rests any way round (a ball). null when it does not float.
 */
export function stability(shp, rhoObj, rho) {
  const m = rhoObj * shp.solid, d = waterlineFor(shp, m, rho);
  if (d == null) return null;
  const vu = shp.under(d), KB = shp.underZ(d), BM = shp.Iwp(d) / vu, GM = KB + BM - shp.comZ;
  const tiny = 2e-3 * shp.h;
  return { d, G: shp.comZ, B: KB, M: KB + BM, GM, verdict: Math.abs(GM) <= tiny ? 'neutral' : GM > 0 ? 'upright' : 'tips' };
}

// ------------------------------------------------------------------------------------------------ motion
/**
 * Moves a body on by dt seconds: up and down only, with its weight, the buoyant force, drag (a little in air, more in
 * liquid) and a floor it can rest on (the basin's floor, a scale, a crate below, or a string's end from above).
 * body: { m, y (its bottom, m), v (m/s, up +), h, under(d), area (its footprint, m²), load (N pressing down on it), damp }
 * env: { rho (the liquid), g, surface (the liquid's height), floor (the highest support under it), air (true: no liquid) }
 * -> { weight, buoyant, drag, contact (the support's push), net, speed } (the forces up +, newtons)
 */
export function step(body, dt, env) {
  const n = Math.max(1, Math.ceil(dt / 0.002)), h = dt / n;
  let out = null;
  for (let i = 0; i < n; i++) out = step1(body, h, env);
  return out;
}
function forces(body, env) {
  const d = env.air ? 0 : env.surface - body.y;
  const vu = d > 0 ? body.under(d) : 0;
  const W = body.m * env.g, B = env.rho * vu * env.g;
  const inLiquid = vu > 0;
  // drag: quadratic (0.5 × ρ × Cd × A, Cd about 1 for a blunt body) and a small linear part so it settles
  const rho = inLiquid ? env.rho : FLUIDS.air;
  // (body.damp: the linear part's size; 25 settles a crate in a few seconds, a submarine glides with less)
  const c2 = 0.5 * rho * 1.0 * (body.area || 0.01), c1 = inLiquid ? (body.damp == null ? 25 : body.damp) * (body.area || 0.01) * Math.sqrt(env.rho) : 0.02;
  const drag = -(c1 * body.v + c2 * body.v * Math.abs(body.v));
  return { W, B, vu, drag, inLiquid };
}
function step1(body, h, env) {
  const f = forces(body, env), load = body.load || 0;
  const push = f.B - f.W - load;            // up +, without drag or contact
  const resting = body.y <= env.floor + 1e-6 && body.v <= 0;
  let contact = 0;
  if (resting && push + f.drag <= 0) {
    body.y = env.floor; body.v = 0; contact = -push;
  } else {
    // the liquid moved along with it ("added mass", half the volume under for a blunt body) keeps it from jittering
    const mass = body.m + (body.extra || 0) + 0.5 * (env.air ? 0 : env.rho) * f.vu;
    body.v += ((push + f.drag) / mass) * h;
    body.y += body.v * h;
    if (body.y < env.floor) { body.y = env.floor; body.v = 0; contact = Math.max(0, -push); }
  }
  return { weight: f.W, buoyant: f.B, drag: f.drag, contact, load, net: push + f.drag + contact, speed: Math.abs(body.v), vUnder: f.vu };
}

/** Where a free body comes to rest (its bottom's height), with no motion: afloat, on the floor, or hovering where it is. */
export function restY(body, env) {
  const W = body.m * env.g + (body.load || 0);
  if (env.air) return env.floor;
  // afloat if the whole of it under the surface would push up more than it weighs
  const most = env.rho * body.under(1e9) * env.g;
  if (Math.abs(most / W - 1) <= HOVER_TOL && body.y < env.surface - body.h) return Math.max(env.floor, body.y);   // hovers where it is
  if (most <= W) return env.floor;
  let lo = 0, hi = body.h;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (env.rho * body.under(mid) * env.g < W) lo = mid; else hi = mid; }
  return Math.max(env.floor, env.surface - (lo + hi) / 2);
}

// ------------------------------------------------------------------------------------------------ pressure
/** Pressure at a depth (m) in a liquid: { gauge (what the liquid adds, Pa), absolute (with the air's, Pa) }. */
export function pressure(rho, depth, g, P0 = P_AIR) {
  const gauge = rho * g * Math.max(0, depth);
  return { gauge, absolute: P0 + gauge };
}
/**
 * The liquid's pushes on a box w × w × h (m) whose top is `top` metres under the surface: down on its top face, up on
 * its bottom face, in on each side (equal and opposite). Their difference is the buoyant force. Gauge pressures (the
 * air pushes the same everywhere and cancels).
 */
export function faceForces(rho, g, top, w, h) {
  const A = w * w;
  const Pt = pressure(rho, top, g).gauge, Pb = pressure(rho, top + h, g).gauge, Ps = pressure(rho, top + h / 2, g).gauge;
  const down = Pt * A, up = Pb * A;
  return { Ptop: Pt, Pbottom: Pb, Pside: Ps, down, up, side: Ps * w * h, net: up - down };
}

// ------------------------------------------------------------------------------------------------ systems
/** Things together (a bottle and what is in it): parts [{ m (kg), V (m³) }] -> { m, V, density }. */
export function system(parts) {
  const m = parts.reduce((s, p) => s + p.m, 0), V = parts.reduce((s, p) => s + p.V, 0);
  return { m, V, density: V ? m / V : 0 };
}
/** The dive bottle: a 1 L plastic bottle (30 g of PET at 1.38 kg/L) with fillL liters of a fill (kg/m³; 0 for air). */
export const BOTTLE = { inside: 1 * L, plasticM: 0.03, plasticV: 0.03 / 1380 };
export function bottle(fillRho, fillL) {
  const v = Math.max(0, Math.min(1, fillL)) * L;
  // the air in the rest of the bottle weighs a little too (1.2 g per liter)
  const air = (BOTTLE.inside - v) * FLUIDS.air;
  return system([{ m: BOTTLE.plasticM, V: BOTTLE.plasticV }, { m: fillRho * v + air, V: BOTTLE.inside }]);
}
/** The small submarine: a 100 L hull of 90 kg with ballast tanks inside holding 0-20 L of the water it dives in. */
export const SUB = { V: 0.1, m: 90, tankL: 20 };
export const sub = (ballastL, rho) => system([{ m: SUB.m + Math.max(0, Math.min(SUB.tankL, ballastL)) * L * rho, V: SUB.V }]);

// ------------------------------------------------------------------------------------------------ the cargo boat
/** The aluminum boats (2.7 kg/L): an open box hull, length × width × height (m), and its mass (kg). */
export const BOATS = {
  small: { L: 0.25, W: 0.16, H: 0.125, m: 0.8 },
  medium: { L: 0.32, W: 0.2, H: 0.15625, m: 1.35 },
  large: { L: 0.4, W: 0.25, H: 0.2, m: 2.4 },
};
export const boatVolume = b => b.L * b.W * b.H;
/** The most cargo (kg) a boat carries before the liquid comes over its sides: ρ × V_hull − m_boat. */
export const maxLoad = (b, rho) => rho * boatVolume(b) - b.m;
/**
 * A boat with cargo (cargoM kg, cargoV m³) at rest: { draft (m), freeboard (m), floods (the liquid comes over the
 * side), sinks (and goes to the bottom even full of liquid) }.
 */
export function boatRest(b, cargoM, cargoV, rho) {
  const total = b.m + cargoM, draft = total / (rho * b.L * b.W);
  if (draft < b.H) return { draft, freeboard: b.H - draft, floods: false, sinks: false };
  const shell = b.m / MATERIALS.aluminum;
  return { draft: b.H, freeboard: 0, floods: true, sinks: total > rho * (shell + cargoV) };
}
/**
 * Load lines: the deepest the boat may float with its allowed load (three quarters of what it carries in fresh water)
 * in fresh water and in sea water, as drafts (m). The fresh mark is higher: in less dense water it floats deeper.
 */
export function loadLines(b) {
  const allowed = b.m + 0.75 * maxLoad(b, FLUIDS.fresh);
  return { fresh: allowed / (FLUIDS.fresh * b.L * b.W), sea: allowed / (FLUIDS.sea * b.L * b.W) };
}

// ------------------------------------------------------------------------------------------------ balloons
/** Air (or any gas at the same pressure) at t °C, kg/m³: ideal gas, from 1.204 kg/m³ at 20 °C. */
export const airDensity = tC => FLUIDS.air * 293.15 / (tC + 273.15);
/** The balloons: volume (m³), the mass of the envelope and basket (kg), and what is inside. */
export const BALLOONS = {
  helium: { V: 0.014, m: 0.0025, gas: 'helium' },     // a party balloon (about 28 cm across) of helium
  party: { V: 0.014, m: 0.0025, gas: 'air' },         // the same balloon blown up with air
  hot: { V: 2200, m: 280, gas: 'hot' },               // a small hot air balloon: envelope, basket and burner
};
/** A balloon at rest in air at 20 °C: { lift (the air's buoyant force), weight (envelope, gas and load), net, verdict }. */
export function balloon(kind, tC, loadKg, g = GRAVITY.earth) {
  const b = BALLOONS[kind], outside = FLUIDS.air;
  const gas = b.gas === 'helium' ? HELIUM : b.gas === 'air' ? outside : airDensity(tC);
  const lift = outside * b.V * g, weight = (b.m + gas * b.V + loadKg) * g, net = lift - weight;
  return { lift, weight, gasDensity: gas, net, verdict: Math.abs(net) < 1e-9 * weight ? 'hovers' : net > 0 ? 'rises' : 'falls' };
}

// ------------------------------------------------------------------------------------------------ mystery
/** A seeded random number source (mulberry32): rng(seed)() gives 0 <= x < 1, the same run for the same seed. */
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** A mystery liquid for a seed: one of a few real densities (kg/m³) not on the list. */
/**
 * The lettered mystery materials and liquids a student finds the density of (their densities are never shown):
 * R and S (crates), V and W (a bottle's fill), X and Y (the boat's cargo); liquids A and B. Each is a real substance:
 * R granite 2.65, S balsa-like light wood 0.16, V glycerin-like 1.26, W ethanol 0.79, X tin 7.29, Y tungsten 19.25;
 * liquid A corn syrup 1.38, liquid B kerosene 0.82 (kg/L).
 */
export const MYSTERY_MATERIALS = { mysR: 2650, mysS: 160, mysV: 1260, mysW: 790, mysX: 7290, mysY: 19250 };
export const MYSTERY_FLUIDS = { fluidA: 1380, fluidB: 820 };
Object.assign(MATERIALS, MYSTERY_MATERIALS);
Object.assign(FLUIDS, MYSTERY_FLUIDS);
export const isMystery = id => id in MYSTERY_MATERIALS || id in MYSTERY_FLUIDS || id === 'mystery';

/** A boat of any hull volume (5-30 L): the medium boat scaled alike in every direction, its aluminum sheet (and so its
 *  mass) growing with its area. */
export function boatOf(liters) {
  const k = Math.cbrt(liters / 10), b = BOATS.medium;
  return { L: b.L * k, W: b.W * k, H: b.H * k, m: b.m * k * k };
}

export const MYSTERY_LIQUIDS = [800, 850, 880, 1100, 1150, 1200, 1260, 1300];
export const mysteryLiquid = seed => MYSTERY_LIQUIDS[Math.floor(rng(seed)() * MYSTERY_LIQUIDS.length)];
/** A mystery planet's gravity for a seed: 5.0 to 15.0 m/s², one decimal. */
export const mysteryGravity = seed => Math.round((5 + rng(seed)() * 10) * 10) / 10;
