// Salt and Sugar Splash's model (labkit/activities/salt-and-sugar-splash): what happens when a solid or a liquid
// dissolves in water. Pure: no page, no drawing. tests/unit/labkit-model-dissolving.test.js checks it against known cases.
//
// An ionic compound (a metal with non-metals) comes apart into ions, in its formula's ratio: 1 CaCl2 gives 1 Ca2+ and
// 2 Cl-; a polyatomic ion (NO3-, SO4 2-, HCO3-) stays together. A molecular (covalent) compound comes apart into whole
// molecules and never into atoms. A weak acid (acetic acid, in vinegar) stays mostly as molecules: only a small part
// splits into ions (from its Ka). Each compound dissolves up to its own limit (its solubility, per liter of water);
// past it the rest stays as a solid on the bottom. Only ions conduct: the conductivity is the sum of each ion's
// concentration times its molar conductivity.
//
// Simplifications (stated in the activity): the solution's volume is the water's volume; each compound's limit is its
// own (no common-ion effect); only salt and sugar have limits that change with temperature; the conductivity uses the
// ions' values at infinite dilution, cut by one simple factor for crowding (1 / (1 + 0.6 sqrt(I)), I the ionic
// strength), which lands within about 10% of measured sodium chloride from 0.01 to 1 mol/L; ideal: true leaves it out.

// ------------------------------------------------------------------------------------------------ the ions
/**
 * Each ion (and each dissolved molecule): its charge and its limiting molar conductivity lambda in S cm^2 per mole of
 * the ion at 25 °C (0 for a molecule). Values (confirm): CRC Handbook of Chemistry and Physics, "Ionic Conductivity and
 * Diffusion at Infinite Dilution", 25 °C; the table gives a 2+ or 2- ion per equivalent (1/2 Ca2+ = 59.47), so a mole
 * of the ion is twice that. elements: the atoms in it; poly: a group of atoms that stays together.
 */
export const SPECIES = {
  'Na+': { charge: 1, lambda: 50.08, elements: ['Na'] },
  'K+': { charge: 1, lambda: 73.48, elements: ['K'] },
  'Ca2+': { charge: 2, lambda: 118.94, elements: ['Ca'] },      // 2 x 59.47
  'Mg2+': { charge: 2, lambda: 106.0, elements: ['Mg'] },       // 2 x 53.0
  'H+': { charge: 1, lambda: 349.65, elements: ['H'] },
  'Cl-': { charge: -1, lambda: 76.31, elements: ['Cl'] },
  'NO3-': { charge: -1, lambda: 71.42, elements: ['N', 'O'], poly: true },
  'SO42-': { charge: -2, lambda: 160.0, elements: ['S', 'O'], poly: true },   // 2 x 80.0
  'HCO3-': { charge: -1, lambda: 44.5, elements: ['H', 'C', 'O'], poly: true },
  'CO32-': { charge: -2, lambda: 138.6, elements: ['C', 'O'], poly: true },   // 2 x 69.3
  'CH3COO-': { charge: -1, lambda: 40.9, elements: ['C', 'H', 'O'], poly: true },
  sucrose: { charge: 0, lambda: 0, elements: ['C', 'H', 'O'], molecule: true },
  glucose: { charge: 0, lambda: 0, elements: ['C', 'H', 'O'], molecule: true },
  ethanol: { charge: 0, lambda: 0, elements: ['C', 'H', 'O'], molecule: true },
  CH3COOH: { charge: 0, lambda: 0, elements: ['C', 'H', 'O'], molecule: true },
};
/** Pure water's own ions (1e-7 mol/L each of H+ and OH-, lambda(OH-) = 198.0): 0.055 µS/cm, in mS/cm. */
export const WATER_KAPPA = 1e-7 * (349.65 + 198.0);
/** Acetic acid's acid constant at 25 °C (pKa 4.756; confirm: CRC "Dissociation Constants of Organic Acids and Bases"). */
export const KA_ACETIC = 1.75e-5;

// ------------------------------------------------------------------------------------------------ the compounds
/**
 * Each compound: formula, kind ('ionic', 'molecular' or 'weak'), molar mass (g/mol, from the standard atomic weights),
 * solubility in mol per liter of water at 25 °C (Infinity: mixes in any amount), parts (what one formula unit gives
 * in water), elements, rate (formula units a crystal face gives up per second in the water view, at 25 °C, not stirred:
 * a picture-scale number) and, for a liquid, liquid and volatile (it boils off when the water is dried away).
 * Solubilities (confirm): CRC Handbook "Aqueous Solubility of Inorganic Compounds at Various Temperatures" (mass % at
 * 25 °C turned into g per 100 g of water) and, for the sugars, standard sugar tables: g per 100 g of water x 10 /
 * molar mass = mol per kg (about per liter) of water.
 */
export const COMPOUNDS = {
  nacl: { formula: 'NaCl', kind: 'ionic', molarMass: 58.44, solubility: 6.16, parts: [['Na+', 1], ['Cl-', 1]], elements: ['Na', 'Cl'], rate: 1.2 },   // 36.0 g/100 g
  cacl2: { formula: 'CaCl2', kind: 'ionic', molarMass: 110.98, solubility: 7.32, parts: [['Ca2+', 1], ['Cl-', 2]], elements: ['Ca', 'Cl'], rate: 1.4 },   // 81.3 g/100 g
  nano3: { formula: 'NaNO3', kind: 'ionic', molarMass: 84.99, solubility: 10.7, parts: [['Na+', 1], ['NO3-', 1]], elements: ['Na', 'N', 'O'], rate: 1.3 },   // 91.2 g/100 g
  sucrose: { formula: 'C12H22O11', kind: 'molecular', molarMass: 342.30, solubility: 6.18, parts: [['sucrose', 1]], elements: ['C', 'H', 'O'], rate: 0.8 },   // 211.5 g/100 g
  glucose: { formula: 'C6H12O6', kind: 'molecular', molarMass: 180.16, solubility: 5.05, parts: [['glucose', 1]], elements: ['C', 'H', 'O'], rate: 0.9 },   // about 91 g/100 g
  kcl: { formula: 'KCl', kind: 'ionic', molarMass: 74.55, solubility: 4.77, parts: [['K+', 1], ['Cl-', 1]], elements: ['K', 'Cl'], rate: 1.2 },   // 35.5 g/100 g
  mgso4: { formula: 'MgSO4', kind: 'ionic', molarMass: 120.37, solubility: 2.97, parts: [['Mg2+', 1], ['SO42-', 1]], elements: ['Mg', 'S', 'O'], rate: 0.9 },   // 35.7 g/100 g
  na2so4: { formula: 'Na2SO4', kind: 'ionic', molarMass: 142.04, solubility: 1.98, parts: [['Na+', 2], ['SO42-', 1]], elements: ['Na', 'S', 'O'], rate: 0.9 },   // 28.1 g/100 g
  nahco3: { formula: 'NaHCO3', kind: 'ionic', molarMass: 84.01, solubility: 1.22, parts: [['Na+', 1], ['HCO3-', 1]], elements: ['Na', 'H', 'C', 'O'], rate: 0.8 },   // 10.3 g/100 g
  ethanol: { formula: 'C2H5OH', kind: 'molecular', molarMass: 46.07, solubility: Infinity, parts: [['ethanol', 1]], elements: ['C', 'H', 'O'], rate: 3, liquid: true, volatile: true },
  acetic: { formula: 'CH3COOH', kind: 'weak', molarMass: 60.05, solubility: Infinity, parts: [['CH3COOH', 1]], split: [['H+', 1], ['CH3COO-', 1]], ka: KA_ACETIC, elements: ['C', 'H', 'O'], rate: 3, liquid: true, volatile: true },
  // chalk, for the mystery powders: hardly dissolves at all (about 0.013 g per liter at 25 °C; confirm)
  chalk: { formula: 'CaCO3', kind: 'ionic', molarMass: 100.09, solubility: 1.3e-4, parts: [['Ca2+', 1], ['CO32-', 1]], elements: ['Ca', 'C', 'O'], rate: 0 },
};
/** The order the particle screen offers them in (chalk is the mystery screen's only). */
export const SHELF = ['nacl', 'cacl2', 'nano3', 'sucrose', 'glucose', 'kcl', 'mgso4', 'na2so4', 'nahco3', 'ethanol', 'acetic'];

/** Solubility against temperature, g per 100 g of water (confirm: CRC Handbook; standard sucrose tables). */
const BY_TEMP = {
  nacl: [[0, 35.7], [20, 35.9], [25, 36.0], [40, 36.4], [60, 37.1], [80, 38.0], [100, 39.2]],
  sucrose: [[0, 179.2], [20, 203.9], [25, 211.5], [40, 238.1], [60, 287.3], [80, 362.1], [100, 487.2]],
};
/** A compound's limit in mol per liter of water at tempC (25 °C when not given). */
export function solubility(id, tempC) {
  const c = COMPOUNDS[id], tbl = BY_TEMP[id];
  if (!tbl || tempC == null || tempC === 25) return c.solubility;
  const T = Math.max(0, Math.min(100, tempC));
  for (let i = 1; i < tbl.length; i++) {
    if (T <= tbl[i][0]) {
      const [t0, g0] = tbl[i - 1], [t1, g1] = tbl[i];
      return ((g0 + (g1 - g0) * (T - t0) / (t1 - t0)) * 10) / c.molarMass;
    }
  }
  return c.solubility;
}

/** Is it an ionic compound, a molecular (covalent) one, or a weak acid (covalent, a few molecules split)? */
export const kindOf = id => COMPOUNDS[id].kind;
/** "for every 1 CaCl2: 1 Ca2+ and 2 Cl-": [[species, n], ...] for one formula unit. */
export const partsOf = id => COMPOUNDS[id].parts.slice();
/** How many separate particles one formula unit becomes in water (CaCl2: 3; NaNO3: 2; sugar: 1). */
export const particlesPerUnit = id => COMPOUNDS[id].parts.reduce((n, p) => n + p[1], 0);

// ------------------------------------------------------------------------------------------------ the solution
/** A beaker: liters of water, moles of each compound put in (dissolved or not), the temperature. */
export function makeState(waterL = 1, amounts = {}, tempC = 25) { return { waterL, amounts: { ...amounts }, tempC }; }
export const copy = s => ({ waterL: s.waterL, amounts: { ...s.amounts }, tempC: s.tempC });

/** Moles of a compound dissolved: all of it, up to the limit for this much water. */
export function dissolved(s, id) {
  const have = s.amounts[id] || 0;
  if (s.waterL <= 0) return 0;
  return Math.min(have, solubility(id, s.tempC) * s.waterL);
}
/** Moles left as a solid (or, for a liquid with no water, as itself). */
export const solid = (s, id) => Math.max(0, (s.amounts[id] || 0) - dissolved(s, id));
/** Is it saturated in this compound (some left undissolved)? */
export const saturated = (s, id) => solid(s, id) > 1e-9 && s.waterL > 0;
/** A compound's dissolved concentration, mol/L. */
export const concentration = (s, id) => (s.waterL > 0 ? dissolved(s, id) / s.waterL : 0);

/** How much of a weak acid at concentration c (mol/L) is split into ions: x from x^2 / (c - x) = Ka. */
export function splitOf(c, ka) {
  if (c <= 0) return 0;
  return (-ka + Math.sqrt(ka * ka + 4 * ka * c)) / 2;
}

/** Every dissolved particle's concentration, mol/L, shared ions summed (NaCl and CaCl2 both give Cl-). */
export function species(s) {
  const out = {};
  if (s.waterL <= 0) return out;
  const put = (k, c) => { if (c > 0) out[k] = (out[k] || 0) + c; };
  for (const id of Object.keys(s.amounts)) {
    const comp = COMPOUNDS[id], c = concentration(s, id);
    if (!comp || c <= 0) continue;
    if (comp.kind === 'weak') {
      const x = splitOf(c, comp.ka);
      put(comp.parts[0][0], c - x);
      comp.split.forEach(([k, n]) => put(k, x * n));
    } else comp.parts.forEach(([k, n]) => put(k, c * n));
  }
  return out;
}
/** The ionic strength, mol/L: half the sum of c z^2. */
export function ionicStrength(s) {
  const sp = species(s);
  return Object.keys(sp).reduce((I, k) => I + 0.5 * sp[k] * SPECIES[k].charge * SPECIES[k].charge, 0);
}
/** The conductivity in mS/cm: the sum of c x lambda (mol/L x S cm^2/mol = mS/cm), times the crowding factor; pure
 *  water's own 0.055 µS/cm under it. No water: nothing to conduct, 0. o: { ideal: true } leaves the crowding out. */
export function conductivity(s, o = {}) {
  if (s.waterL <= 0) return 0;
  const sp = species(s);
  let k = 0;
  for (const id of Object.keys(sp)) k += sp[id] * SPECIES[id].lambda;
  const f = o.ideal ? 1 : 1 / (1 + 0.6 * Math.sqrt(ionicStrength(s)));
  return k * f + WATER_KAPPA;
}
/** The bulb's brightness, 0 (dark) to 1, from the conductivity in mS/cm: a battery-and-bulb tester needs a few hundred
 *  µS/cm before it glows at all (so pure water, sugar water and tap water stay dark), then brightens and levels off. */
export const bulb = k => (k <= 0.4 ? 0 : 1 - Math.exp(-(k - 0.4) / 8));
/** 'dark', 'dim' or 'bright'. */
export function bulbWord(k) { const b = bulb(k); return b < 0.02 ? 'dark' : b < 0.35 ? 'dim' : 'bright'; }
/** Strong, weak or non-electrolyte: does it split into ions, all of it or a little? */
export const electrolyte = id => (COMPOUNDS[id].kind === 'ionic' ? 'strong' : COMPOUNDS[id].kind === 'weak' ? 'weak' : 'non');

/** Grams of a compound put in (dissolved or not). */
export const grams = (s, id) => (s.amounts[id] || 0) * COMPOUNDS[id].molarMass;
/** Grams of solid on the bottom. */
export const solidGrams = (s, id) => solid(s, id) * COMPOUNDS[id].molarMass;

// ------------------------------------------------------------------------------------------------ changing it
/** Puts in mol of a compound. */
export function add(s, id, mol) { s.amounts[id] = (s.amounts[id] || 0) + mol; return s; }
/** Takes all of a compound out (dissolved and solid). */
export function remove(s, id) { delete s.amounts[id]; return s; }
/** Pours in liters of pure water (solids already there can dissolve). */
export function addWater(s, L) { s.waterL = Math.max(0, s.waterL + L); return s; }
/**
 * Drains liters of the solution: the dissolved part of each compound leaves with it, in proportion; a solid on the
 * bottom stays. o.unit: round what leaves to whole units of that many mol (the particle screen counts particles).
 */
export function drain(s, L, o = {}) {
  if (s.waterL <= 0 || L <= 0) return s;
  const out = Math.min(L, s.waterL), f = out / s.waterL;
  for (const id of Object.keys(s.amounts)) {
    let gone = dissolved(s, id) * f;
    if (o.unit) gone = Math.round(gone / o.unit) * o.unit;
    s.amounts[id] = Math.max(0, s.amounts[id] - gone);
    if (s.amounts[id] < 1e-12) delete s.amounts[id];
  }
  s.waterL -= out;
  if (s.waterL < 1e-9) s.waterL = 0;
  return s;
}
/** Evaporates liters of water only: every solute stays (past the limit it comes out as solid). */
export function evaporate(s, L) { s.waterL = Math.max(0, s.waterL - L); if (s.waterL < 1e-9) s.waterL = 0; return s; }
/** Dries it all: no water left, every solid back on the bottom; a volatile liquid boils off with the water. -> the
 *  grams of solid left. */
export function dryOut(s) {
  s.waterL = 0;
  for (const id of Object.keys(s.amounts)) if (COMPOUNDS[id].volatile) delete s.amounts[id];
  return Object.keys(s.amounts).reduce((g, id) => g + grams(s, id), 0);
}
/** The temperature, °C. */
export function setTemp(s, tempC) { s.tempC = tempC; return s; }

// ------------------------------------------------------------------------------------------------ the water view
/**
 * How fast a crystal face gives up particles in the water view (formula units per second): the compound's rate, about
 * doubling for every 10 °C warmer (a common rule of thumb for how temperature speeds dissolving) and times (1 + stir)
 * for stirring (stir 0 to 3). Stirring speeds it up without changing the limit; warming changes both (for sugar).
 */
export function dissolveRate(id, tempC = 25, stir = 0) {
  return COMPOUNDS[id].rate * Math.pow(2, (tempC - 25) / 10) * (1 + Math.max(0, stir));
}
/** Which end of a water molecule turns toward an ion: its oxygen (slightly negative) toward a positive ion, a hydrogen
 *  (slightly positive) toward a negative one. */
export const facing = charge => (charge > 0 ? 'oxygen' : charge < 0 ? 'hydrogen' : 'either');

// ------------------------------------------------------------------------------------------------ the mystery powders
/** A seeded random number generator (mulberry32): the same seed, the same powders. */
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
/** The white powders a mystery set is drawn from: each tells itself apart by at least one test. */
export const POWDERS = ['nacl', 'sucrose', 'nahco3', 'chalk', 'mgso4'];
/** The tests, in the notebook's order. */
export const TESTS = ['dissolve', 'bulb', 'dry', 'zoom', 'fizz'];
/** How each powder dried from water looks (the shape of its crystals). */
const RESIDUE = { nacl: 'cubes', sucrose: 'clear', nahco3: 'crust', chalk: 'powder', mgso4: 'needles' };
/** What a close look at it in water shows. */
const ZOOM = { nacl: 'ions11', sucrose: 'molecules', nahco3: 'ions11poly', chalk: 'solid', mgso4: 'ions22poly' };
/** Gives off a gas with vinegar (a carbonate or hydrogen carbonate: carbon dioxide bubbles). */
const FIZZ = { nahco3: true, chalk: true };
/**
 * A powder's result on each test, from the model: a 5 g spoonful in 250 mL of water (dissolve: 'all' or 'little';
 * bulb: the tester's word for it), the residue when that water is dried away, the close look, and vinegar.
 */
export function powderTests(id) {
  const s = add(makeState(0.25), id, 5 / COMPOUNDS[id].molarMass);
  return {
    dissolve: solid(s, id) > 0.5 * (s.amounts[id] || 0) ? 'little' : 'all',
    bulb: bulbWord(conductivity(s)),
    dry: RESIDUE[id],
    zoom: ZOOM[id],
    fizz: FIZZ[id] ? 'bubbles' : 'none',
  };
}
/** Four of the five powders, in a random order, labeled A to D. */
export function mystery(seed) {
  const rand = rng(seed), pool = POWDERS.slice(), out = [];
  while (out.length < 4) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
/** Do these tests (the ones run) tell this powder apart from every other one it could be? */
export function evidenceEnough(id, run) {
  if (!run || !run.length) return false;
  const mine = powderTests(id);
  return POWDERS.every(other => other === id || run.some(k => powderTests(other)[k] !== mine[k]));
}

// ------------------------------------------------------------------------------------------------ in short
/** The state in numbers, for the activity's words: each compound's moles, dissolved and solid, the volume, the bulb. */
export function summary(s) {
  const k = conductivity(s);
  return {
    waterL: s.waterL,
    compounds: Object.keys(s.amounts).map(id => ({ id, mol: s.amounts[id], dissolved: dissolved(s, id), solid: solid(s, id), molar: concentration(s, id), saturated: saturated(s, id) })),
    kappa: k, bulb: bulbWord(k),
  };
}
