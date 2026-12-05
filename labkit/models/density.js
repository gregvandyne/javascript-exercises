// Density Dock's model (labkit/activities/density-dock): mass, volume and density, the water a thing pushes aside,
// floating or sinking as a test of density against a liquid's, layered liquids, salt water, units and the mystery sets.
// Pure: no page, no drawing. tests/unit/labkit-model-density.test.js checks it against known cases.
//
// Density = mass / volume. Here mass is in kg, volume in liters (L, the same as dm³) and density in kg/L (the same as
// g/cm³ and g/mL; 1 kg/L = 1000 kg/m³). A thing floats in a liquid when its density is less than the liquid's, sinks when
// it is more, and stays where it is put when they are the same (within half a percent here). A floating thing has the
// share density / liquid's density of its volume under the surface (it pushes aside its own mass of liquid); a thing that
// sinks, or is held under, pushes aside all of its volume. No forces here: those are Buoyancy Bay's.
//
// Densities near room temperature (about 20 °C), rounded as a classroom table rounds them. Sources: the CRC Handbook of
// Chemistry and Physics (metals, ice, water, glass, the liquids) and the Engineering ToolBox's tables of woods, foams,
// plastics and building materials (cork, polystyrene foam, pine, oak, balsa, maple, brick, PVC, rubber, paraffin wax).
// Woods and rocks vary from piece to piece: the values are typical ones.

/** Solids for the crates (menu: in the crate menu; else a name on the density line or in the table only). kind solid. */
export const SOLIDS = [
  { id: 'foam', rho: 0.05, color: '#F2F2EC', pattern: 'bubbles', menu: true },      // expanded polystyrene 0.015-0.05
  { id: 'cork', rho: 0.24, color: '#C8955A', pattern: 'dots', menu: true },
  { id: 'pine', rho: 0.50, color: '#E8C27A', pattern: 'grain', menu: true },
  { id: 'oak', rho: 0.75, color: '#B07A43', pattern: 'grain', menu: true },
  { id: 'wax', rho: 0.90, color: '#F4E7B8', pattern: 'plain', menu: true },          // paraffin candle wax 0.90
  { id: 'ice', rho: 0.92, color: '#CDEBF7', pattern: 'ice', menu: true },            // 0.917 at 0 °C
  { id: 'rubber', rho: 1.10, color: '#4A4A48', pattern: 'plain', menu: true },
  { id: 'plastic', rho: 1.40, color: '#7FB6E0', pattern: 'stripes', menu: true },    // PVC 1.38-1.40
  { id: 'brick', rho: 2.00, color: '#B5523B', pattern: 'brick', menu: true },
  { id: 'glass', rho: 2.50, color: '#9FD8CF', pattern: 'glass', menu: true },
  { id: 'aluminum', rho: 2.70, color: '#C9CED6', pattern: 'metal', menu: true },
  { id: 'iron', rho: 7.87, color: '#7A7F87', pattern: 'metal', menu: true },
  { id: 'copper', rho: 8.96, color: '#C87533', pattern: 'metal', menu: true },
  { id: 'silver', rho: 10.5, color: '#D9DCE1', pattern: 'metal', menu: true },
  { id: 'lead', rho: 11.34, color: '#6F7380', pattern: 'metal', menu: true },
  { id: 'gold', rho: 19.3, color: '#E5B83B', pattern: 'metal', menu: true },
  // on the density line and in the table, never in the menu: build a crate to match them
  { id: 'balsa', rho: 0.16, color: '#EBD9A8', pattern: 'grain', menu: false },
  { id: 'maple', rho: 0.65, color: '#D9A86A', pattern: 'grain', menu: false },
  { id: 'bone', rho: 1.85, color: '#EEE6D3', pattern: 'plain', menu: false },
  { id: 'titanium', rho: 4.50, color: '#A3A8B0', pattern: 'metal', menu: false },
  { id: 'zinc', rho: 7.14, color: '#B7BEC6', pattern: 'metal', menu: false },
  { id: 'platinum', rho: 21.45, color: '#E3E4E6', pattern: 'metal', menu: false },
];
/** The liquids for the layers column (each poured gently, so they settle in layers). */
export const LIQUIDS = [
  { id: 'alcohol', rho: 0.79, color: '#E9F1FF' },    // rubbing alcohol (isopropyl) 0.786
  { id: 'oil', rho: 0.91, color: '#F2C94C' },        // vegetable oil 0.91-0.93
  { id: 'water', rho: 1.00, color: '#5FB8F0' },
  { id: 'soap', rho: 1.06, color: '#7BC86C' },       // dish soap about 1.06
  { id: 'syrup', rho: 1.38, color: '#C97A2B' },      // light corn syrup 1.33-1.38
  { id: 'honey', rho: 1.42, color: '#E0A526' },      // honey 1.38-1.45
];
/** Things to drop in the column (and a rock and an egg for the tank). Each stops at a different layer of the six. */
export const OBJECTS = [
  { id: 'cork', rho: 0.24, color: '#C8955A' },
  { id: 'wax', rho: 0.90, color: '#F4E7B8' },        // a candle stub: rests on the oil
  { id: 'ice', rho: 0.92, color: '#CDEBF7' },        // an ice cube: through the oil, onto the water
  { id: 'egg', rho: 1.03, color: '#F3E3C7' },        // a fresh hen's egg 1.03
  { id: 'rubber', rho: 1.10, color: '#4A4A48' },     // a rubber eraser
  { id: 'bead', rho: 1.40, color: '#7FB6E0' },       // a PVC bead: on the honey, under the syrup
  { id: 'coin', rho: 8.9, color: '#C87533' },        // a copper-nickel coin 8.9
  { id: 'rock', rho: 2.6, color: '#8C8C86' },        // granite about 2.6-2.7
];
export const WATER = 1.0;
/** Every named thing's density, by id (kg/L). */
export const RHO = Object.fromEntries([...SOLIDS, ...LIQUIDS, ...OBJECTS].map(m => [m.id, m.rho]));

/** The test tank on the pier: inside 6 dm wide, 3 dm deep (18 dm² of floor) and 6.5 dm tall; 50 L of water to start; an
 *  overflow spout at 72 L. */
export const TANK = { w: 6, d: 3, h: 6.5, area: 18, water: 50, spout: 72 };
/** The crate sliders' ranges: mass in kg, volume in L. */
export const RANGE = { m: [0.05, 100], V: [0.5, 10] };

export const density = (m, V) => (V > 0 ? m / V : 0);
export const massOf = (rho, V) => rho * V;
export const volumeOf = (rho, m) => (rho > 0 ? m / rho : 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * The crate sliders' rule. A crate { m, V, rho } of a real material (rho given) keeps its density: change the mass and the
 * volume follows, change the volume and the mass follows (each kept in RANGE). Your own material (rho null) changes
 * each alone. change: { m } or { V }. -> { m, V }
 */
export function linked(crate, change) {
  let m = crate.m, V = crate.V;
  if ('m' in change) m = clamp(change.m, RANGE.m[0], RANGE.m[1]);
  if ('V' in change) V = clamp(change.V, RANGE.V[0], RANGE.V[1]);
  if (crate.rho == null) return { m, V };
  const rho = crate.rho;
  if ('m' in change) { V = clamp(m / rho, RANGE.V[0], Math.min(RANGE.V[1], RANGE.m[1] / rho)); m = rho * V; }
  else { V = clamp(V, Math.max(RANGE.V[0], RANGE.m[0] / rho), Math.min(RANGE.V[1], RANGE.m[1] / rho)); m = rho * V; }
  return { m, V };
}

/** Floats, sinks or stays where it is put ('hangs': within half a percent of the liquid's density). */
export function floats(rho, rhoFluid) {
  const f = rhoFluid || WATER;
  if (Math.abs(rho - f) <= 0.005 * f) return 'hangs';
  return rho < f ? 'floats' : 'sinks';
}
/** The share of a thing's volume under the surface: all of it when it sinks or stays put. */
export const fractionUnder = (rho, rhoFluid) => Math.min(1, rho / (rhoFluid || WATER));
/** The volume (L) a thing in the liquid pushes aside: all of it when it sinks, stays put or is held under. */
export function pushedAside(t, rhoFluid) {
  const f = rhoFluid || WATER, rho = density(t.m, t.V);
  return t.under || floats(rho, f) !== 'floats' ? t.V : t.m / f;
}
/** The tank's reading (L): the water plus what the things in it push aside. A floating thing adds only its own mass of
 *  water, so the reading is its whole volume only when it is fully under. */
export function tankLevel(water, things, rhoFluid) {
  return water + (things || []).reduce((s, t) => s + pushedAside(t, rhoFluid), 0);
}
/**
 * The overflow spout: the tank holds water liters with `under` liters pushed aside; anything above the spout pours into
 * the cup. -> { water (what stays in the tank), spilled (what pours out this time) }.
 */
export function pour(water, under, spout) {
  const over = water + under - spout;
  return over > 0 ? { water: water - over, spilled: over } : { water, spilled: 0 };
}
/** Saw a crate in half (along its length): two pieces, each half the mass and half the volume, the same density. */
export function cut(crate) {
  const dims = crate.dims ? { ...crate.dims, l: crate.dims.l / 2 } : null;
  const half = { ...crate, m: crate.m / 2, V: crate.V / 2, dims };
  return [half, { ...half }];
}
/** A cube's side (cm) for a volume (L). */
export const cubeSide = V => Math.cbrt(V * 1000);
/** A box's volume (L) from its sides in cm. */
export const boxVolume = (l, w, h) => (l * w * h) / 1000;

/**
 * Salt water: the density (kg/L) of water with g grams of table salt stirred into each liter, about 20 °C. A fit to the
 * CRC Handbook's sodium chloride table (10 % by mass 1.071, 20 % 1.148, 26 % 1.197), capped where no more dissolves
 * (about 360 g per liter of water, 1.20 kg/L).
 */
export function saltWater(g) {
  const c = clamp(g || 0, 0, 360);
  return Math.min(1.2, 1 + 0.000676 * c - 3.26e-7 * c * c);
}

/**
 * The layers column: pours is a list of { id, rho, mL }; the same liquid poured twice is one thicker layer. They settle
 * densest at the bottom. -> [{ id, rho, mL, bottom, top }] bottom first (heights in mL from the floor).
 */
export function layers(pours) {
  const by = new Map();
  for (const p of pours || []) {
    const had = by.get(p.id);
    if (had) had.mL += p.mL; else by.set(p.id, { id: p.id, rho: p.rho, mL: p.mL });
  }
  const out = [...by.values()].sort((a, b) => b.rho - a.rho);
  let at = 0;
  for (const l of out) { l.bottom = at; at += l.mL; l.top = at; }
  return out;
}
/**
 * Where a thing of density rho stops in the layers: { at: 'floor' | 'on' | 'top' | 'in', layer (the layer it rests on or
 * is in, an index into layers, -1 for the floor), y (the height it rests at, mL) }. It sinks through every layer it is
 * denser than and rests on the first one it is not; it floats on the top layer when it is less dense than it; it stays in a
 * layer whose density it matches.
 */
export function restsAt(rho, ls) {
  if (!ls || !ls.length) return { at: 'floor', layer: -1, y: 0 };
  for (let i = ls.length - 1; i >= 0; i--) {
    const l = ls[i], s = floats(rho, l.rho);
    if (s === 'hangs') return { at: 'in', layer: i, y: (l.bottom + l.top) / 2 };
    if (s === 'floats') return i === ls.length - 1 ? { at: 'top', layer: i, y: l.top } : { at: 'on', layer: i, y: l.top };
  }
  return { at: 'floor', layer: -1, y: 0 };
}

/** Units: mass kg or g; volume L, dm³, mL or cm³; density kg/L, g/cm³ or kg/m³. */
export const UNITS = {
  m: { kg: 1, g: 1000 },
  V: { L: 1, dm3: 1, mL: 1000, cm3: 1000 },
  rho: { kgL: 1, gcm3: 1, kgm3: 1000 },
};
/** A value from kg, L or kg/L into the unit u (of kind 'm', 'V' or 'rho'). */
export const toUnit = (kind, v, u) => v * UNITS[kind][u];
/** A value in the unit u back into kg, L or kg/L. */
export const fromUnit = (kind, v, u) => v / UNITS[kind][u];

/** A typed number: '2', '2.5', '2,5', '.5', '2 700', '2,700', with or without a unit after it. null if it is not one. */
export function parseNum(s) {
  let t = String(s == null ? '' : s).trim().replace(/[−–]/g, '-');
  t = t.replace(/\s*(kg\/l|kg\/m3|kg\/m³|g\/cm3|g\/cm³|g\/ml|kg|g|ml|l|dm3|dm³|cm3|cm³)$/i, '').trim();
  if (/^\d{1,3}([ ,]\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/[ ,]/g, '');
  t = t.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  return parseFloat(t);
}
/** Is a within tol (a share: 0.02 is 2 %) of b? */
export const near = (a, b, tol) => a != null && Math.abs(a - b) <= (tol == null ? 0.02 : tol) * Math.abs(b) + 1e-9;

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
/** The materials a mystery can be made of (in the table; none of them a liquid). */
export const MYSTERY_POOL = ['cork', 'pine', 'oak', 'wax', 'rubber', 'plastic', 'brick', 'glass', 'aluminum', 'titanium', 'zinc', 'iron', 'copper', 'silver', 'lead', 'gold', 'platinum'];
const SIDES = [5, 8, 10, 12, 15, 16, 20];
const SHAPES = ['lump', 'anchor', 'fish'];
/**
 * A mystery set: n unknowns, the first n - shapes of them crates (whole-cm sides, 0.5 to 8 L, for the ruler) and the rest
 * odd shapes (0.5 to 4 L: only the water can measure them). No two materials within 5 % of each other's density.
 * -> [{ mat, V, dims ({ l, w, h } cm, crates only), shape ('box' or an odd shape) }]
 */
export function mysterySet(seed, n, shapes) {
  const rand = rng(seed), pool = MYSTERY_POOL.slice(), out = [];
  const k = shapes || 0;
  while (out.length < n && pool.length) {
    const mat = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    if (out.some(o => Math.abs(RHO[o.mat] - RHO[mat]) <= 0.05 * Math.min(RHO[o.mat], RHO[mat]))) continue;
    if (out.length < n - k) {
      let dims, V;
      do {
        dims = { l: SIDES[Math.floor(rand() * SIDES.length)], w: SIDES[Math.floor(rand() * SIDES.length)], h: SIDES[Math.floor(rand() * SIDES.length)] };
        V = boxVolume(dims.l, dims.w, dims.h);
      } while (V < 0.5 || V > 8 || RHO[mat] * V > 100);
      out.push({ mat, V, dims, shape: 'box' });
    } else {
      const V = Math.round((0.5 + rand() * 3.5) * 20) / 20;
      out.push({ mat, V: Math.min(V, 100 / RHO[mat]), dims: null, shape: SHAPES[(out.length - (n - k)) % SHAPES.length] });
    }
  }
  return out;
}
/** The material in the list (ids) whose density is nearest rho. */
export function nearest(rho, ids) {
  let best = null, bd = Infinity;
  for (const id of ids || Object.keys(RHO)) { const d = Math.abs(Math.log(RHO[id] / rho)); if (d < bd) { bd = d; best = id; } }
  return best;
}
/** A point on the mass-volume graph for a crate: { V, m }; a material's line through zero: mass = density × volume. */
export const graphPoint = t => ({ V: t.V, m: t.m });
export const materialLine = rho => V => rho * V;
/** The slope of the line through zero and a point: the density. */
export const slope = (V, m) => (V > 0 ? m / V : 0);
/** A round top for a graph's axis: 10, 20, 50, 100, ... at least v. */
export function niceMax(v) {
  const steps = [1, 2, 2.5, 5, 10];
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1e-9))));
  for (const s of steps) if (s * p >= v) return s * p;
  return 10 * p;
}
/** Particles in the zoomed picture: the spacing (px) for a density, the same for every piece of one material. Denser
 *  material, closer particles (a picture: real particles also differ in mass, and are far too small to see). */
export const spacing = (rho, base) => clamp((base || 18) / Math.cbrt(rho), 5, 46);
