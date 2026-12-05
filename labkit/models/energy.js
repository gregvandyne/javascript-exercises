// Energy Workshop's model (labkit/activities/energy-workshop; docs/plans/lab-parity/energy-workshop.md section 5): heat
// that moves between objects, plates and the room, and energy chains (a source, a changer, a user). Pure: no page, no
// drawing. The activity reads it as Energy.
//
// Numbers (SI, rounded; specific heats and densities from standard tables, e.g. the CRC Handbook of Chemistry and
// Physics and the Engineering ToolBox):
//   iron c 450 J/(kg·°C), ρ 7870 kg/m³; brick/stone c 840, ρ 1900; dry pine wood c 1700, ρ 600 (softwoods 1600-2000);
//   water c 4180, ρ 1000, boils at 100 °C (latent heat of boiling 2.26 MJ/kg), freezes at 0 °C (latent heat of melting
//   334 kJ/kg), ice c 2100; vegetable (cooking) oil c 1970, ρ 910.
// Contact and air constants are rough sizes for small kitchen objects (a 5 cm block, a 250 mL pot), chosen so a plate
// of 1500 W (a kitchen hot plate) changes them in tens of seconds: what matters here is direction and comparison.
//
// Energy is kept exactly: every joule that leaves one place (an object, a plate, the room) arrives in another, and the
// ledger (plates in, room out, steam out) lets a test add it all up.

export const ROOM = 20;            // °C: the room is large, so its temperature stays put
export const BOIL = 100;           // °C, water at sea level
export const MAX_T = 250;          // °C: a hot plate's thermostat stops heating an object at this
export const L_BOIL = 2.26e6;      // J/kg, water
export const L_MELT = 3.34e5;      // J/kg, ice
export const C_ICE = 2100;         // J/(kg·°C)
export const PLATE_W = 1500;       // W, a plate at full heat or full cold
export const K_TOUCH = 20;         // W/°C between two touching objects
export const K_AIR = { block: 0.3, pot: 1.2 };   // W/°C to the room (an open pot also loses heat by evaporation)
export const FOAM = 8;             // a foam wrap cuts the heat to the air this many times
export const BLOCK_V = 1.25e-4;    // m³: a 5 cm cube
export const POT_V = 2.5e-4;       // m³: 250 mL
export const SAME_MASS = 0.25;     // kg each with "same mass" on
export const DOT_J = 2000;         // J of thermal energy (above 0 °C) per energy dot: a picture only

export const MATERIALS = {
  metal: { c: 450, rho: 7870, kind: 'block', color: '#8D96A3' },
  stone: { c: 840, rho: 1900, kind: 'block', color: '#C0674B' },
  wood: { c: 1700, rho: 600, kind: 'block', color: '#C99A5B' },
  water: { c: 4180, rho: 1000, kind: 'pot', color: '#4C9BE0', boils: BOIL },
  oil: { c: 1970, rho: 910, kind: 'pot', color: '#E5B83A' },
  ice: { c: 4180, rho: 917, kind: 'block', color: '#BFE6F5', ice: true },   // water that can be frozen (Lab screen)
};

/** Mass of an object of this material: the same size (a 5 cm block, a 250 mL pot) or the same mass. */
export function massOf(mat, same) {
  if (same === 'mass') return SAME_MASS;
  const M = MATERIALS[mat];
  return +(M.rho * (M.kind === 'pot' ? POT_V : BLOCK_V)).toFixed(4);
}

/** A new object at temperature T (°C). Q is its thermal energy measured from 0 °C liquid water/solid. */
export function makeObj(id, mat, m, T = ROOM) {
  const o = { id, mat, m, Q: 0, steam: 0 };
  setT(o, T);
  return o;
}

/** Heat capacity m·c (J/°C) of an object (as a liquid, for water and ice). */
export const capacity = o => o.m * MATERIALS[o.mat].c;

/** The temperature of an object from its energy. Water stays at 100 °C while it boils; ice stays at 0 °C while it melts. */
export function tempOf(o) {
  const M = MATERIALS[o.mat];
  if (M.ice && o.Q < 0) {
    const melt = o.m * L_MELT;
    if (o.Q >= -melt) return 0;
    return (o.Q + melt) / (o.m * C_ICE);
  }
  return o.Q / (o.m * M.c);
}

/** For ice: the fraction melted (1 when all water, 0 when all ice). Others: 1. */
export function meltedOf(o) {
  if (!MATERIALS[o.mat].ice) return 1;
  if (o.Q >= 0) return 1;
  return Math.max(0, 1 + o.Q / (o.m * L_MELT));
}

/** Sets an object's energy so it reads T (ice below 0 °C is solid; at 0 °C exactly it is all ice). */
export function setT(o, T) {
  const M = MATERIALS[o.mat];
  if (M.ice && T <= 0) o.Q = -o.m * L_MELT + o.m * C_ICE * T;
  else o.Q = o.m * M.c * T;
  if (M.boils && o.Q > o.m * M.c * M.boils) o.Q = o.m * M.c * M.boils;
}

/** Energy dots for an object: one per DOT_J of thermal energy above 0 °C (a picture, never used for numbers). */
export const dotsOf = o => Math.max(0, Math.round(o.Q / DOT_J));

/** Adds energy E (J, may be negative) to an object; water past boiling makes steam instead (o.steam, J). -> energy used */
function addTo(o, E) {
  o.Q += E;
  const M = MATERIALS[o.mat];
  if (M.boils) {
    const top = o.m * M.c * M.boils;
    if (o.Q > top) { o.steam += o.Q - top; o.Q = top; }
  }
}

/** True when water is at its boiling point (more heat makes steam). */
export const boiling = o => !!MATERIALS[o.mat].boils && o.Q >= o.m * MATERIALS[o.mat].c * MATERIALS[o.mat].boils - 1e-6;

/**
 * One step of heat flow, dt seconds (call with small steps, 0.05 s or less).
 * sys: {
 *   objs:     { id: obj }                            the objects
 *   plates:   [{ on: id|null, s: -1..1, budget? }]   each plate, the object on it, its setting (+ heat, - cool);
 *                                                     budget (J, optional): heat exactly this much more then stop
 *   touches:  [[a, b, k?]]                           touching objects (k: the contact constant, default K_TOUCH)
 *   air:      { id: W/°C }                           each object's loss to the room (default by kind)
 *   ledger:   { plates: J in, room: J out }          added to here
 * }
 * Returns the powers this step: { plate: [W], touch: [W from a to b], air: { id: W } }.
 */
export function stepHeat(sys, dt) {
  const T = {};
  for (const id in sys.objs) T[id] = tempOf(sys.objs[id]);
  const out = { plate: [], touch: [], air: {} };
  const dE = {};
  for (const id in sys.objs) dE[id] = 0;
  (sys.plates || []).forEach((p, i) => {
    let P = 0;
    const o = p.on != null ? sys.objs[p.on] : null;
    if (o) {
      const s = p.budget != null && p.budget > 0 ? 1 : p.s;
      if (s > 0 && T[o.id] < MAX_T) P = PLATE_W * s;
      if (s < 0 && T[o.id] > 0) P = PLATE_W * s;   // a cold plate is ice-cooled: it cannot take an object below 0 °C
      if (p.budget != null && p.budget > 0) { P = Math.min(P, p.budget / dt); p.budget = Math.max(0, p.budget - P * dt); }
    }
    out.plate[i] = P;
    if (o) dE[o.id] += P * dt;
    if (sys.ledger) sys.ledger.plates += P * dt;
  });
  (sys.touches || []).forEach(([a, b, k], i) => {
    const P = (k == null ? K_TOUCH : k) * (T[a] - T[b]);
    // never overshoot: the most that can move in one step is what brings the two level
    const ca = effCap(sys.objs[a]), cb = effCap(sys.objs[b]);
    const most = Math.abs(T[a] - T[b]) / (1 / ca + 1 / cb);
    const E = Math.sign(P) * Math.min(Math.abs(P) * dt, most * 0.5);
    dE[a] -= E; dE[b] += E;
    out.touch[i] = E / dt;
  });
  for (const id in sys.objs) {
    const o = sys.objs[id];
    const k = sys.air && sys.air[id] != null ? sys.air[id] : K_AIR[MATERIALS[o.mat].kind];
    const E = k * (T[id] - ROOM) * dt;
    dE[id] -= E;
    out.air[id] = E / dt;
    if (sys.ledger) sys.ledger.room += E;
  }
  for (const id in sys.objs) addTo(sys.objs[id], dE[id]);
  return out;
}
/** Heat capacity used to stop a step overshooting (melting ice and boiling water take heat without warming: large). */
function effCap(o) {
  if (boiling(o) || (MATERIALS[o.mat].ice && tempOf(o) === 0 && o.Q < 0)) return 1e9;
  return MATERIALS[o.mat].ice && o.Q < 0 ? o.m * C_ICE : capacity(o);
}

/** Every joule in the system: what the objects hold, the steam made and the room's gain, less what the plates put in. */
export function totalEnergy(sys) {
  let s = 0;
  for (const id in sys.objs) s += sys.objs[id].Q + sys.objs[id].steam;
  return s + sys.ledger.room - sys.ledger.plates;
}

/** The temperature two objects end at when they only share heat with each other (no air): the weighted mean. */
export function shareTemp(a, b) {
  const ca = capacity(a), cb = capacity(b);
  return (ca * tempOf(a) + cb * tempOf(b)) / (ca + cb);
}

/** The energy to warm m kg of a material by dT °C (no change of state): Q = m·c·ΔT. */
export const heatFor = (mat, m, dT) => m * MATERIALS[mat].c * dT;

/** Specific heat from a measurement: c = Q / (m·ΔT). */
export const specificHeat = (Q, m, dT) => (m > 0 && dT ? Q / (m * dT) : null);

/** The block material whose specific heat is closest to c. */
export function closestMaterial(c, among = ['metal', 'stone', 'wood']) {
  return among.reduce((best, k) => (Math.abs(MATERIALS[k].c - c) < Math.abs(MATERIALS[best].c - c) ? k : best), among[0]);
}

export const toF = T => T * 9 / 5 + 32;

// ------------------------------------------------------------------------------------------------ energy chains
export const FORMS = ['motion', 'light', 'electrical', 'heat', 'sound', 'chemical', 'elastic'];

/**
 * Sources: what they give out (form), the most they put in at full strength (W), and how much of that comes out as
 * the form (the rest is heat, at the source). The rider and battery run from a store (J) that drains.
 * Sizes: a person pedalling hard puts out about 100 W of motion at about 25 % efficiency (so 400 W of food energy);
 * a kettle's burner turns roughly 40 % of its fuel into the steam's push here (the rest heats the air); a battery
 * gives about 95 % of its chemical energy as electrical energy. The rider's food store is shrunk so a ride lasts
 * seconds (depth.json leftOut).
 */
export const SOURCES = {
  stream: { out: 'motion', inForm: 'motion', max: 100, eff: 1 },
  sun: { out: 'light', inForm: 'light', max: 100, eff: 1, clouds: true },
  kettle: { out: 'motion', inForm: 'chemical', max: 250, eff: 0.4 },
  rider: { out: 'motion', inForm: 'chemical', max: 400, eff: 0.25, store: 1200, snack: 1200, most: 2400 },
  wind: { out: 'motion', inForm: 'motion', max: 100, eff: 1 },
  battery: { out: 'electrical', inForm: 'chemical', max: 100, eff: 0.95, store: 60000, most: 60000 },
};
/** Changers: the one form they take, what they give and how much of it (the rest is heat). A generator is about 80 %
 *  efficient at this size; a household solar panel turns about 20 % of the light on it into electrical energy; a wire
 *  loses a little as heat. */
export const CHANGERS = {
  generator: { needs: 'motion', out: 'electrical', eff: 0.8 },
  panel: { needs: 'light', out: 'electrical', eff: 0.2 },
  wire: { needs: 'electrical', out: 'electrical', eff: 0.98 },
};
/** Users: they take electrical energy and give out forms; job is the form they are for. An old glowing-wire bulb gives
 *  about 10 % light (the rest heat); a spiral (compact fluorescent) bulb about 20 %; an LED bulb about 40 %; a fan's motor about 70 % motion; a loudspeaker turns about 1 %
 *  of its electrical energy into sound; a heater is all heat, into the pot of water it sits under (the job). */
export const USERS = {
  bulb: { out: { light: 0.1, heat: 0.9 }, job: 'light' },
  cfl: { out: { light: 0.2, heat: 0.8 }, job: 'light' },
  led: { out: { light: 0.4, heat: 0.6 }, job: 'light' },
  heater: { out: { heat: 1 }, job: 'heat' },
  fan: { out: { motion: 0.7, heat: 0.25, sound: 0.05 }, job: 'motion' },
  speaker: { out: { sound: 0.01, heat: 0.99 }, job: 'sound' },
};

/** What the source puts in (W) at strength s (0..1), clouds (0..1, the sun only) and its store (J, when it has one). */
export function sourceIn(src, s, o = {}) {
  const S = SOURCES[src];
  let P = S.max * Math.max(0, Math.min(1, s));
  if (S.clouds) P *= 1 - 0.85 * Math.max(0, Math.min(1, o.clouds || 0));
  if (S.store != null && o.store != null && o.store <= 0) P = 0;
  return P;
}

/**
 * The energy flowing through a chain each second.
 * chain: { source, changer, user, s (0..1), clouds (0..1), store (J) }
 * -> { ok, reason ('needsMotion'|'needsLight'|'needsElectrical'|null), input (W), stages: [{ form, P }] (after the
 *      source, after the changer), waste: [W at the source, the changer, the user], outs: { form: W } (the user's),
 *      job (W), efficiency (0..1), toAir (W) }
 * Every watt in comes out somewhere: input = toAir + every out (heat counted once: wasted heat goes to the air, the
 * user's heat is in outs.heat).
 */
export function flow(chain) {
  const S = SOURCES[chain.source], C = CHANGERS[chain.changer], U = USERS[chain.user];
  const input = sourceIn(chain.source, chain.s, chain);
  const fromSource = input * S.eff;
  const res = { ok: true, reason: null, input, stages: [{ form: S.out, P: fromSource }], waste: [input - fromSource, 0, 0], outs: {}, job: 0, efficiency: 0, toAir: 0 };
  if (C.needs !== S.out) {
    // the changer cannot take this form: the energy goes nowhere useful (the stream runs past, the sun warms the panel...)
    res.ok = false;
    res.reason = C.needs === 'motion' ? 'needsMotion' : C.needs === 'light' ? 'needsLight' : 'needsElectrical';
    res.waste[1] = fromSource;   // it ends up as heat in the surroundings
    res.stages.push({ form: C.out, P: 0 });
    res.toAir = res.waste[0] + res.waste[1];
    return res;
  }
  const fromChanger = fromSource * C.eff;
  res.waste[1] = fromSource - fromChanger;
  res.stages.push({ form: C.out, P: fromChanger });
  for (const f in U.out) res.outs[f] = fromChanger * U.out[f];
  res.job = res.outs[U.job] || 0;
  res.efficiency = input > 0 ? res.job / input : 0;
  res.toAir = res.waste[0] + res.waste[1];
  return res;
}

/** Where the energy went, as shares of what went in (0..1 each): { job, heat, other }; the three add to 1. */
export function shares(f, user) {
  if (!f.input) return { job: 0, heat: 0, other: 0 };
  const job = f.job / f.input;
  let heat = f.toAir;
  for (const k in f.outs) if (k === 'heat' && USERS[user].job !== 'heat') heat += f.outs[k];
  heat /= f.input;
  return { job, heat, other: Math.max(0, 1 - job - heat) };
}

// ------------------------------------------------------------------------------------------------ energy stories
/** Everyday scenes: the forms in order (need) and forms that may come after (also). The sun starts food and fuel. */
export const STORIES = {
  toast: { need: ['electrical', 'heat'], also: ['light'] },
  bike: { need: ['light', 'chemical', 'motion'], also: ['heat', 'sound'], sun: true },
  calculator: { need: ['light', 'electrical'], also: ['light', 'heat'] },
  campfire: { need: ['light', 'chemical', 'heat'], also: ['light', 'sound'], sun: true },
  windup: { need: ['chemical', 'elastic', 'motion'], also: ['sound', 'heat'], sun: false },
};

/** Judges an energy story: -> { ok, wrongAt (the first card out of place, or -1), short (true when cards are missing) } */
export function judgeStory(scene, cards) {
  const S = STORIES[scene];
  for (let i = 0; i < S.need.length; i++) {
    if (i >= cards.length) return { ok: false, wrongAt: -1, short: true };
    if (cards[i] !== S.need[i]) return { ok: false, wrongAt: i, short: false };
  }
  for (let i = S.need.length; i < cards.length; i++) if (!S.also.includes(cards[i]) || cards.indexOf(cards[i], S.need.length) !== i) return { ok: false, wrongAt: i, short: false };
  return { ok: true, wrongAt: -1, short: false };
}

/** A small seeded random number source (the same seed gives the same setup). */
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
