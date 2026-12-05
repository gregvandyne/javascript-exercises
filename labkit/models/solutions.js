// Dissolve Diner's model (labkit/activities/dissolve-diner): solutions. Pure: no page, no drawing.
// tests/unit/labkit-model-solutions.test.js checks it against known cases.
//
// A beaker holds water and some solute (moles). Only so much dissolves: the solubility, in moles per liter of water at
// the solute's temperature. Past it, the rest stays as crystals on the bottom. Concentration (molarity) = dissolved moles
// / liters; which liters is a choice: the water's (the simple rule many classroom models use) or the whole solution's
// (water plus the room the solute itself takes up, what chemists mean by mol/L). Dissolved and solid are worked out from
// the state every time, never stored, so nothing drifts.
//
// Sources for the numbers (checked 5 Dec 2026):
//  - Molar masses from the IUPAC standard atomic weights (H 1.008, C 12.011, N 14.007, O 15.999, Na 22.990, S 32.065,
//    Cl 35.453, K 39.098, Cr 51.996, Mn 54.938, Co 58.933, Ni 58.693, Cu 63.546, Au 196.967).
//  - Solubilities at 25 °C (sucrose and the drink mix at 20 °C) from the CRC Handbook of Chemistry and Physics,
//    "Aqueous solubility of inorganic compounds at various temperatures" (mass percent turned into moles per liter of
//    water, with water at 0.997 kg/L): NaCl 26.45 % -> 6.13 mol/L; NaHCO3 9.32 % -> 1.22; CuSO4 18.0 % -> 1.38; KMnO4
//    7.6 g/100 g -> 0.48; K2Cr2O7 15 g/100 g -> 0.51; K2CrO4 65 g/100 g -> 3.35; NiCl2 40.3 % -> 5.21; CoCl2 36.0 % ->
//    4.33; Co(NO3)2 50.8 % -> 5.64; sucrose 203.9 g/100 g at 20 °C -> 5.94 (5.96 kept, a common rounding). Gold(III) chloride: 68 g per 100 mL of water
//    at 20 °C (CRC; Merck Index) -> 2.25 mol/L.
//  - Solubility curves (g per 100 g of water at 0, 20, 40, 60, 80 and 100 °C), CRC Handbook: NaCl 35.7, 36.0, 36.6,
//    37.3, 38.4, 39.2; sucrose 179.2, 203.9, 238.1, 287.3, 362.1, 487.2; KNO3 (27.7 % at 25 °C -> 3.78 mol/L) 13.3, 31.6, 63.9, 110, 169, 246;
//    CuSO4 (counted as the anhydrous salt) 14.3, 20.7, 28.5, 40.0, 55.0, 75.4.
//  - Crystal densities (g/cm³, CRC "Physical constants of inorganic compounds"; sucrose from the Merck Index), used for
//    the room a solute takes up in the whole-solution rule: the dry crystal's volume, an estimate (dissolved solutes
//    usually take a little less; for sucrose the measured 211 cm³/mol is close to the crystal's 216).
//  - Water: 0.997 g/mL at 25 °C (CRC).

export const MAX_MOL = 7;            // the most solute the beaker takes (the shaker and dropper stop there)
export const BEAKER_L = 1;           // the beaker holds 1 L of water
export const WATER_G_PER_L = 997;    // water at 25 °C
export const FLOW_MAX = 0.25;        // L per second, the taps and the lamp at full

/** The solutes. sol: moles that dissolve per liter of water at tempC. stock: the dropper's solution (mol/L, always
 *  below sol). color: the solution's color at full strength (null: colorless). rho: crystal density (g/cm³). ions:
 *  particles per formula unit when dissolved. kind: lab (handle with care) or kitchen. */
export const SOLUTES = {
  drink:        { formula: 'C12H22O11', mm: 342.296, sol: 5.96, tempC: 20, stock: 5.50, color: '#E3262E', rho: 1.587, ions: 1, kind: 'kitchen' },
  cobaltNitrate:{ formula: 'Co(NO3)2', mm: 182.942, sol: 5.64, tempC: 25, stock: 5.00, color: '#C21E56', rho: 2.49, ions: 3, kind: 'lab' },
  cobaltChloride:{ formula: 'CoCl2', mm: 129.839, sol: 4.33, tempC: 25, stock: 4.00, color: '#F0609E', rho: 3.356, ions: 3, kind: 'lab' },
  dichromate:   { formula: 'K2Cr2O7', mm: 294.185, sol: 0.51, tempC: 25, stock: 0.50, color: '#F07A12', rho: 2.68, ions: 3, kind: 'lab' },
  chromate:     { formula: 'K2CrO4', mm: 194.191, sol: 3.35, tempC: 25, stock: 3.00, color: '#F2C200', rho: 2.73, ions: 3, kind: 'lab' },
  nickel:       { formula: 'NiCl2', mm: 129.599, sol: 5.21, tempC: 25, stock: 5.00, color: '#2E9E48', rho: 3.51, ions: 3, kind: 'lab' },
  copper:       { formula: 'CuSO4', mm: 159.609, sol: 1.38, tempC: 25, stock: 1.00, color: '#1E6FD9', rho: 3.60, ions: 2, kind: 'lab' },
  permanganate: { formula: 'KMnO4', mm: 158.034, sol: 0.48, tempC: 25, stock: 0.40, color: '#7B1FA2', rho: 2.70, ions: 2, kind: 'lab' },
  gold:         { formula: 'AuCl3', mm: 303.326, sol: 2.25, tempC: 20, stock: 2.00, color: '#E0A400', rho: 4.70, ions: 4, kind: 'lab' },
  sugar:        { formula: 'C12H22O11', mm: 342.296, sol: 5.96, tempC: 20, stock: 5.50, color: null, rho: 1.587, ions: 1, kind: 'kitchen' },
  salt:         { formula: 'NaCl', mm: 58.443, sol: 6.13, tempC: 25, stock: 5.00, color: null, rho: 2.17, ions: 2, kind: 'kitchen' },
  soda:         { formula: 'NaHCO3', mm: 84.006, sol: 1.22, tempC: 25, stock: 1.00, color: null, rho: 2.20, ions: 2, kind: 'kitchen' },
  saltpeter:    { formula: 'KNO3', mm: 101.102, sol: 3.78, tempC: 25, stock: 3.00, color: null, rho: 2.11, ions: 2, kind: 'lab' },
};
/** Which solutes each screen offers. */
export const SHELF = ['drink', 'cobaltNitrate', 'cobaltChloride', 'dichromate', 'chromate', 'nickel', 'copper', 'permanganate', 'sugar', 'salt', 'soda'];
export const RECIPE = ['drink', 'cobaltNitrate', 'cobaltChloride', 'dichromate', 'gold', 'chromate', 'nickel', 'copper', 'permanganate', 'sugar', 'salt'];
export const STOCKS = ['copper', 'nickel', 'cobaltChloride', 'chromate', 'permanganate', 'drink'];
export const HEAT = ['sugar', 'salt', 'saltpeter', 'copper'];

/** Solubility curves: grams per 100 g of water at CURVE_T (see the sources above). */
export const CURVE_T = [0, 20, 40, 60, 80, 100];
export const CURVES = {
  sugar: [179.2, 203.9, 238.1, 287.3, 362.1, 487.2],
  salt: [35.7, 36.0, 36.6, 37.3, 38.4, 39.2],
  saltpeter: [13.3, 31.6, 63.9, 110, 169, 246],
  copper: [14.3, 20.7, 28.5, 40.0, 55.0, 75.4],
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r6 = v => Math.round(v * 1e9) / 1e9;

// ------------------------------------------------------------------------------------------------ the beaker
/** A beaker: { solute, waterL, mol }. */
export function beaker(solute, waterL, mol) { return { solute, waterL: clamp(waterL || 0, 0, BEAKER_L), mol: clamp(mol || 0, 0, MAX_MOL) }; }
/** The most moles the water can hold. */
export function limitMol(s) { return SOLUTES[s.solute].sol * s.waterL; }
export function dissolved(s) { return Math.min(s.mol, limitMol(s)); }
export function solid(s) { return r6(Math.max(0, s.mol - limitMol(s))); }
export function saturated(s) { return s.mol > 0 && s.mol >= limitMol(s) - 1e-9; }
/** How far past the limit, as a fraction of it (0 when not past): more crystals, a deeper sparkle. */
export function overBy(s) { const l = limitMol(s); return l > 0 ? Math.max(0, s.mol - l) / l : s.mol > 0 ? 1 : 0; }
/** The room the dissolved solute takes up (L), from its crystal's volume. */
export function soluteL(id, mol) { return (mol * SOLUTES[id].mm) / (SOLUTES[id].rho * 1000); }
/** The whole solution's volume: the water and the dissolved solute. */
export function solutionL(s) { return s.waterL + soluteL(s.solute, dissolved(s)); }
/** Molarity (mol/L) by rule 'water' (dissolved / water) or 'solution' (dissolved / whole solution). null: no liquid. */
export function molarity(s, rule) {
  if (s.waterL <= 1e-9) return null;
  return dissolved(s) / (rule === 'solution' ? solutionL(s) : s.waterL);
}
export function grams(id, mol) { return mol * SOLUTES[id].mm; }
/** A molarity in other units, for a solute: g/L, percent by mass, ppm (mass), mmol/L. (The water rule's liters are
 *  water, so percent = grams of solute / (grams of solute + grams of that water).) */
export function inUnits(id, M, unit) {
  if (M == null) return null;
  const g = M * SOLUTES[id].mm;   // grams per liter of water
  if (unit === 'gL') return g;
  if (unit === 'pct') return (100 * g) / (g + WATER_G_PER_L);
  if (unit === 'ppm') return (1e6 * g) / (g + WATER_G_PER_L);
  if (unit === 'mmol') return M * 1000;
  return M;
}
/** Percent by mass of g grams of solute in waterG grams of water. */
export function percentByMass(g, waterG) { return (100 * g) / (g + waterG); }
/** The solution's mass (g): the water, every bit of solute (crystals too). */
export function massG(s) { return s.waterL * WATER_G_PER_L + grams(s.solute, s.mol); }

// actions: each gives a new beaker
export function addWater(s, L) { return { ...s, waterL: r6(clamp(s.waterL + L, 0, BEAKER_L)) }; }
/** Drains L of solution: water and dissolved solute go in proportion; the crystals stay. */
export function drain(s, L) {
  const take = clamp(L, 0, s.waterL);
  if (!take) return { ...s };
  const c = dissolved(s) / s.waterL;
  return { ...s, waterL: r6(s.waterL - take), mol: r6(Math.max(0, s.mol - c * take)) };
}
/** Water leaves, the solute stays (some may come out as crystals). */
export function evaporate(s, L) { return { ...s, waterL: r6(clamp(s.waterL - L, 0, BEAKER_L)) }; }
export function addSolid(s, mol) { return { ...s, mol: r6(clamp(s.mol + mol, 0, MAX_MOL)) }; }
/** The dropper's stock solution: water and solute both come in (stock mol per liter of water). */
export function addStock(s, L) {
  const room = Math.min(BEAKER_L - s.waterL, (MAX_MOL - s.mol) / SOLUTES[s.solute].stock);
  const v = clamp(L, 0, Math.max(0, room));
  return { ...s, waterL: r6(s.waterL + v), mol: r6(s.mol + SOLUTES[s.solute].stock * v) };
}
export function emptySolute(s) { return { ...s, mol: 0 }; }

/** How strong the color looks, 0 to 1: like light through a colored liquid (1 - 10^(-kM)), nearly opaque at the
 *  solute's limit. 0 for a colorless solute. */
export function colorStrength(id, M) {
  if (!SOLUTES[id].color || !M) return 0;
  return 1 - Math.pow(10, -(1.3 / SOLUTES[id].sol) * M);
}
/** The liquid's color: { r, g, b, a } (a = strength, at least a pale tint of water). */
export function color(id, M) {
  const hex = SOLUTES[id].color || '#BFE6F5', n = parseInt(hex.slice(1), 16);
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: SOLUTES[id].color ? colorStrength(id, M) : 0 };
}
/** Dots for a fixed little cube of solution: the count follows the concentration, not the amount. */
export function particlesInCube(M, perMolar = 10, cap = 60) { return Math.min(cap, Math.round((M || 0) * perMolar)); }

// ------------------------------------------------------------------------------------------------ the recipe sliders
/** The recipe screen: mol of solute in L of solution (chemists' molarity, the solution's volume). */
export function recipe(id, mol, L) {
  const sol = SOLUTES[id].sol, maxMol = sol * L, dis = Math.min(mol, maxMol);
  return { M: L > 0 ? dis / L : 0, dissolved: dis, solid: r6(Math.max(0, mol - maxMol)), saturated: mol > 0 && mol >= maxMol - 1e-9, over: maxMol > 0 ? Math.max(0, mol - maxMol) / maxMol : 0 };
}
export function molesFor(M, L) { return M * L; }
export function gramsFor(id, M, L) { return M * L * SOLUTES[id].mm; }
export function litersFor(mol, M) { return M > 0 ? mol / M : null; }

// ------------------------------------------------------------------------------------------------ dilution
/** C1 V1 = C2 V2: the new molarity when V1 of M1 is made up to V2. */
export function dilute(M1, V1, V2) { return V2 > 0 ? (M1 * V1) / V2 : null; }
/** The volume of M1 to take to make V2 of M2. */
export function volumeNeeded(M1, M2, V2) { return M1 > 0 ? (M2 * V2) / M1 : null; }
/** One dilution after another: steps [[V1, V2], ...] from M0. -> the molarity after each step. */
export function serial(M0, steps) { const out = []; let M = M0; for (const [a, b] of steps) { M = dilute(M, a, b); out.push(M); } return out; }
/** A flask: { size (L), mol, liquidL }. Pipette V of a solution of molarity M into it; fill to the line. */
export function flask(size) { return { size, mol: 0, liquidL: 0 }; }
export function pipetteInto(f, M, V) {
  if (f.liquidL + V > f.size + 1e-9) return null;   // it would overflow the line
  return { ...f, mol: r6(f.mol + M * V), liquidL: r6(f.liquidL + V) };
}
export function fillToLine(f) { return { ...f, liquidL: f.size }; }
export function flaskM(f) { return f.liquidL > 1e-9 ? f.mol / f.liquidL : null; }

// ------------------------------------------------------------------------------------------------ temperature
/** Grams that dissolve in 100 g of water at tempC (straight lines between the table's points). */
export function curveAt(id, tempC) {
  const ys = CURVES[id], T = clamp(tempC, 0, 100), i = Math.min(CURVE_T.length - 2, Math.floor(T / 20));
  const f = (T - CURVE_T[i]) / 20;
  return ys[i] + (ys[i + 1] - ys[i]) * f;
}
/** The same in moles per liter of water. */
export function solubilityAt(id, tempC) { return (curveAt(id, tempC) * 10 * (WATER_G_PER_L / 1000)) / SOLUTES[id].mm; }
/** The temperature at which g grams just dissolve in 100 g of water (null when never, within 0 to 100 °C). Curves rise. */
export function tempFor(id, g) {
  const ys = CURVES[id];
  if (g <= ys[0]) return 0;
  for (let i = 0; i < ys.length - 1; i++) if (g <= ys[i + 1]) return CURVE_T[i] + (20 * (g - ys[i])) / (ys[i + 1] - ys[i]);
  return null;
}
/**
 * The hot plate's beaker: { id, waterG (100), g (solute added), T, sup (supersaturated: cooled slowly with no crystal
 * to start on) }. Dissolved: all of it while sup; else up to the limit.
 */
export function warmBeaker(id, g, T) { return { id, waterG: 100, g: g || 0, T: T == null ? 20 : T, sup: false }; }
export function warmLimit(s) { return (curveAt(s.id, s.T) * s.waterG) / 100; }
export function warmDissolved(s) { return s.sup ? s.g : Math.min(s.g, warmLimit(s)); }
export function warmSolid(s) { return r6(Math.max(0, s.g - warmDissolved(s))); }
/** Under the line (unsaturated), on it (saturated: crystals sit, or right at the limit) or over it (supersaturated). */
export function region(s) {
  const lim = warmLimit(s), d = warmDissolved(s);
  if (d > lim * 1.005) return 'over';
  if (d >= lim * 0.985 || warmSolid(s) > 0) return 'on';
  return 'under';
}
/** A new temperature. Cooling slowly with nothing undissolved keeps the extra dissolved (supersaturated); fast cooling,
 *  or crystals already there, brings the extra out as crystals. Warming past where it all dissolves ends sup. */
export function setTemp(s, T, slow) {
  const n = { ...s, T: clamp(T, 0, 100) };
  const lim = warmLimit(n);
  if (s.sup) n.sup = s.g > lim + 1e-9;
  else if (slow && warmSolid(s) === 0 && s.g > lim + 1e-9 && n.T < s.T) n.sup = true;
  return n;
}
export function addGrams(s, g) { return { ...s, g: r6(clamp(s.g + g, 0, 600)), sup: s.sup && g <= 0 ? s.sup : false }; }
/** A seed crystal (or a stir): the extra comes out at once. */
export function seed(s) { return { ...s, sup: false }; }

// ------------------------------------------------------------------------------------------------ random setups
/** A small seeded random generator (mulberry32): the same seed, the same numbers. */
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
/** Parses a typed number ("1.5", " 0,25 ", "1.50 M"): null when it is not one. */
export function parseNum(s) {
  const m = String(s == null ? '' : s).trim().replace(',', '.').match(/^[-+]?(\d+(\.\d*)?|\.\d+)/);
  if (!m) return null;
  const rest = String(s).trim().replace(',', '.').slice(m[0].length).trim();
  if (rest && !/^[a-z%/°µ ]+$/i.test(rest)) return null;
  return +m[0];
}
