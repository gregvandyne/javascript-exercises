// Isotope Island's model (labkit/activities/isotope-island): each element's isotopes, their masses in atomic mass units
// (u, carbon-12 = 12 u exactly) and how common each is in nature, and the averages a sample of atoms gives. Pure: no
// page, no drawing. tests/unit/labkit-model-isotopes.test.js checks it against the standard atomic weights.
//
// Sources. Masses: the Atomic Mass Evaluation (AME2016) as listed in the NIST "Atomic Weights and Isotopic
// Compositions" tables. Abundances: the IUPAC "representative isotopic compositions" (the same NIST tables; percent of
// atoms). Standard atomic weights: IUPAC (abridged, the values printed on school periodic tables). Every element's
// average from these masses and abundances matches its standard atomic weight (the test checks it).
//
// Each isotope has a kind:
//   'stable'  found in nature and never seen to decay;
//   'natural' found in nature with a measured abundance, but it decays very slowly (potassium-40, calcium-48, uranium);
//   'trace'   unstable, but made all the time in nature (by cosmic rays in the air, or by the decay of uranium), so a
//             tiny amount is always around: too little to count in an element's average (tritium, carbon-14, ...);
//   'made'    any other mass number you can build: it falls apart, so it is not found in nature and has no measured
//             mass here.
// A stand-alone file (labkit/build.mjs inlines each model on its own), so the stable lists for elements 1-20 are
// written here again; the test checks they match labkit/models/atoms.js. Masses are given to six decimal places (u), five past 100 u (a
// longer run of digits reads as a phone number to the platform's safety scanner).

const I = (a, mass, pct, kind) => ({ a, mass, pct, kind: kind || 'stable' });
/** The elements on the island: symbol, the standard atomic weight (abridged), a relative size for the electron cloud
 * (calculated atomic radius in pm, Clementi et al. 1967; uranium: its metallic radius) and the isotopes found in
 * nature (pct: percent of the element's atoms; null for trace ones). */
export const ELEMENTS = {
  1: { z: 1, sym: 'H', weight: 1.008, radius: 53, iso: [I(1, 1.007825, 99.9885), I(2, 2.014102, 0.0115), I(3, 3.016049, null, 'trace')] },
  2: { z: 2, sym: 'He', weight: 4.0026, radius: 31, iso: [I(3, 3.016029, 0.000134), I(4, 4.002603, 99.999866)] },
  3: { z: 3, sym: 'Li', weight: 6.94, radius: 167, iso: [I(6, 6.015123, 7.59), I(7, 7.016003, 92.41)] },
  4: { z: 4, sym: 'Be', weight: 9.0122, radius: 112, iso: [I(7, 7.016929, null, 'trace'), I(9, 9.012183, 100), I(10, 10.013535, null, 'trace')] },
  5: { z: 5, sym: 'B', weight: 10.81, radius: 87, iso: [I(10, 10.012937, 19.9), I(11, 11.009305, 80.1)] },
  6: { z: 6, sym: 'C', weight: 12.011, radius: 67, iso: [I(12, 12, 98.93), I(13, 13.003354, 1.07), I(14, 14.003242, null, 'trace')] },
  7: { z: 7, sym: 'N', weight: 14.007, radius: 56, iso: [I(14, 14.003074, 99.636), I(15, 15.000109, 0.364)] },
  8: { z: 8, sym: 'O', weight: 15.999, radius: 48, iso: [I(16, 15.994915, 99.757), I(17, 16.999132, 0.038), I(18, 17.99916, 0.205)] },
  9: { z: 9, sym: 'F', weight: 18.998, radius: 42, iso: [I(19, 18.998403, 100)] },
  10: { z: 10, sym: 'Ne', weight: 20.180, radius: 38, iso: [I(20, 19.99244, 90.48), I(21, 20.993847, 0.27), I(22, 21.991385, 9.25)] },
  11: { z: 11, sym: 'Na', weight: 22.990, radius: 190, iso: [I(22, 21.994437, null, 'trace'), I(23, 22.989769, 100)] },
  12: { z: 12, sym: 'Mg', weight: 24.305, radius: 145, iso: [I(24, 23.985042, 78.99), I(25, 24.985837, 10.00), I(26, 25.982593, 11.01)] },
  13: { z: 13, sym: 'Al', weight: 26.982, radius: 118, iso: [I(26, 25.986892, null, 'trace'), I(27, 26.981539, 100)] },
  14: { z: 14, sym: 'Si', weight: 28.085, radius: 111, iso: [I(28, 27.976927, 92.223), I(29, 28.976495, 4.685), I(30, 29.97377, 3.092)] },
  15: { z: 15, sym: 'P', weight: 30.974, radius: 98, iso: [I(31, 30.973762, 100)] },
  16: { z: 16, sym: 'S', weight: 32.06, radius: 88, iso: [I(32, 31.972071, 94.99), I(33, 32.971459, 0.75), I(34, 33.967867, 4.25), I(36, 35.967081, 0.01)] },
  17: { z: 17, sym: 'Cl', weight: 35.45, radius: 79, iso: [I(35, 34.968853, 75.76), I(36, 35.968307, null, 'trace'), I(37, 36.965903, 24.24)] },
  18: { z: 18, sym: 'Ar', weight: 39.948, radius: 71, iso: [I(36, 35.967545, 0.3336), I(38, 37.962732, 0.0629), I(39, 38.964313, null, 'trace'), I(40, 39.962383, 99.6035)] },
  19: { z: 19, sym: 'K', weight: 39.098, radius: 243, iso: [I(39, 38.963706, 93.2581), I(40, 39.963998, 0.0117, 'natural'), I(41, 40.961825, 6.7302)] },
  20: { z: 20, sym: 'Ca', weight: 40.078, radius: 194, iso: [I(40, 39.962591, 96.941), I(41, 40.962278, null, 'trace'), I(42, 41.958618, 0.647), I(43, 42.958766, 0.135), I(44, 43.955482, 2.086), I(46, 45.953689, 0.004), I(48, 47.952523, 0.187, 'natural')] },
  29: { z: 29, sym: 'Cu', weight: 63.546, radius: 145, iso: [I(63, 62.929598, 69.15), I(65, 64.92779, 30.85)] },
  35: { z: 35, sym: 'Br', weight: 79.904, radius: 94, iso: [I(79, 78.918338, 50.69), I(81, 80.91629, 49.31)] },
  47: { z: 47, sym: 'Ag', weight: 107.87, radius: 165, iso: [I(107, 106.90509, 51.839), I(109, 108.90475, 48.161)] },
  79: { z: 79, sym: 'Au', weight: 196.97, radius: 174, iso: [I(197, 196.96657, 100)] },
  82: { z: 82, sym: 'Pb', weight: 207.2, radius: 154, iso: [I(204, 203.97304, 1.4), I(206, 205.97447, 24.1), I(207, 206.9759, 22.1), I(208, 207.97665, 52.4), I(210, 209.98419, null, 'trace')] },
  92: { z: 92, sym: 'U', weight: 238.03, radius: 156, iso: [I(234, 234.04095, 0.0054, 'natural'), I(235, 235.04393, 0.7204, 'natural'), I(238, 238.05079, 99.2742, 'natural')] },
};
/** The atomic numbers on the island, in order: 1-20, then the six heavier ones. */
export const ZS = Object.keys(ELEMENTS).map(Number).sort((a, b) => a - b);
/** The heavier ones (shown as their own row under the periodic table). */
export const HEAVY = [29, 35, 47, 79, 82, 92];
/** Where 1-20 sit in the periodic table: [row, column]. */
export const PLACE = { 1: [1, 1], 2: [1, 18], 3: [2, 1], 4: [2, 2], 5: [2, 13], 6: [2, 14], 7: [2, 15], 8: [2, 16], 9: [2, 17], 10: [2, 18],
  11: [3, 1], 12: [3, 2], 13: [3, 13], 14: [3, 14], 15: [3, 15], 16: [3, 16], 17: [3, 17], 18: [3, 18], 19: [4, 1], 20: [4, 2] };
/** The most atoms the sample jar holds (a scoop from nature can be bigger: it is only counted, not all drawn). */
export const JAR = 100;

export const element = z => ELEMENTS[z] || null;
/** One isotope: { a, mass, pct, kind }; a mass number not found in nature is { a, mass: null, pct: null, kind: 'made' }. */
export function isotope(z, a) {
  const el = ELEMENTS[z];
  const hit = el && el.iso.find(x => x.a === a);
  return hit ? { ...hit } : { a, mass: null, pct: null, kind: 'made' };
}
export const kindOf = (z, a) => isotope(z, a).kind;
export const isStable = (z, a) => kindOf(z, a) === 'stable';
/** Found in nature at all (stable, slowly decaying or trace)? Only these have a measured mass on the island. */
export const inNature = (z, a) => kindOf(z, a) !== 'made';
/** The isotopes with a measured share of the element's atoms (pct > 0), lightest first: what a sample is made of. */
export const natural = z => (ELEMENTS[z] ? ELEMENTS[z].iso.filter(x => x.pct) : []);
/** The stable mass numbers (as atoms.js lists them for 1-20). */
export const stableList = z => (ELEMENTS[z] ? ELEMENTS[z].iso.filter(x => x.kind === 'stable').map(x => x.a) : []);
/** The most common isotope's mass number. */
export const mostCommon = z => natural(z).reduce((b, x) => (x.pct > b.pct ? x : b)).a;
/** The neutrons the bench lets you try: from two below the lightest isotope in nature to two above the heaviest. */
export function nRange(z) {
  const as = ELEMENTS[z].iso.map(x => x.a);
  return [Math.max(0, Math.min(...as) - z - 2), Math.max(...as) - z + 2];
}

/** The average atomic mass of a sample: counts maps mass number -> how many atoms. null for an empty sample. */
export function averageMass(z, counts) {
  let n = 0, m = 0;
  for (const x of natural(z)) { const c = counts[x.a] || 0; n += c; m += c * x.mass; }
  return n ? m / n : null;
}
/** A weighted average from a list of { mass, pct } (the percents need not add to exactly 100). */
export function averageOf(list) {
  const total = list.reduce((s, x) => s + x.pct, 0);
  return total ? list.reduce((s, x) => s + x.mass * x.pct, 0) / total : null;
}
/** The element's average atomic mass in nature, from its isotopes. */
export const natureAverage = z => averageOf(natural(z));
/** Each isotope in a sample: { a, count, pct (percent of the sample), mass }. */
export function makeup(z, counts) {
  const n = natural(z).reduce((s, x) => s + (counts[x.a] || 0), 0);
  return natural(z).map(x => ({ a: x.a, count: counts[x.a] || 0, pct: n ? (100 * (counts[x.a] || 0)) / n : 0, mass: x.mass }));
}
/** The total atoms in a sample. */
export const total = counts => Object.values(counts).reduce((s, c) => s + (c || 0), 0);

/** The nearest whole-atom sample of n atoms to nature's mix (largest remainders): { counts, exact, missing }. exact is
 * false when nature's ratio can't be made with n atoms; missing lists the isotopes too rare to get even one atom. */
export function natureSample(z, n) {
  const iso = natural(z), raw = iso.map(x => (x.pct / 100) * n);
  const got = raw.map(Math.floor);
  let left = n - got.reduce((s, c) => s + c, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k++, left--) got[order[k % order.length][1]]++;
  const counts = {};
  iso.forEach((x, i) => { counts[x.a] = got[i]; });
  return { counts, exact: raw.every((r, i) => Math.abs(r - got[i]) < 1e-9), missing: iso.filter((x, i) => !got[i]).map(x => x.a) };
}
/** A random scoop of n atoms from nature: each atom drawn by the natural abundances. rand: rng(seed). */
export function randomScoop(z, n, rand) {
  const iso = natural(z), sum = iso.reduce((s, x) => s + x.pct, 0), counts = {};
  iso.forEach(x => { counts[x.a] = 0; });
  for (let i = 0; i < n; i++) {
    let r = rand() * sum, k = 0;
    while (k < iso.length - 1 && r >= iso[k].pct) { r -= iso[k].pct; k++; }
    counts[iso[k].a]++;
  }
  return counts;
}
/** A mass spectrum: one peak per isotope with an abundance, { a, mass, pct }. */
export const spectrum = z => natural(z).map(x => ({ a: x.a, mass: x.mass, pct: x.pct }));

/** Which element a typed answer names (its symbol or a name in names: z -> name, any case), or 0. */
export function parseElement(s, names) {
  const t = String(s == null ? '' : s).trim().toLowerCase();
  if (!t) return 0;
  for (const z of ZS) {
    if (ELEMENTS[z].sym.toLowerCase() === t) return z;
    if (names && names[z] && String(names[z]).toLowerCase() === t) return z;
  }
  return 0;
}
/** A typed number ("35.45", "35,45"), or null while it isn't one. */
export function parseNumber(s) {
  const t = String(s == null ? '' : s).trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? +t : null;
}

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
