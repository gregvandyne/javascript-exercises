// Atom Forge's model (labkit/activities/atom-forge): an atom from its protons, neutrons and electrons. Pure: no page, no
// drawing. tests/unit/labkit-models.test.js checks it against the periodic table.
//
// The element is set by the protons alone (the atomic number). The mass number is protons + neutrons. The net charge is
// protons - electrons: 0 is a neutral atom, more protons a positive ion, more electrons a negative ion. A nucleus is
// stable when that isotope is one found in nature that does not decay (STABLE below; a few that decay over billions of
// years, potassium-40 and calcium-48, count as unstable). Electrons fill shells of 2, 8, 8 and then 8 (the simple shell
// model taught to grade 8, enough for the first 20 elements).

/** The first 20 elements: symbol, the stable mass numbers, and the standard atomic weight. */
export const ELEMENTS = [
  null,
  { z: 1, sym: 'H', stable: [1, 2], weight: 1.008 },
  { z: 2, sym: 'He', stable: [3, 4], weight: 4.0026 },
  { z: 3, sym: 'Li', stable: [6, 7], weight: 6.94 },
  { z: 4, sym: 'Be', stable: [9], weight: 9.0122 },
  { z: 5, sym: 'B', stable: [10, 11], weight: 10.81 },
  { z: 6, sym: 'C', stable: [12, 13], weight: 12.011 },
  { z: 7, sym: 'N', stable: [14, 15], weight: 14.007 },
  { z: 8, sym: 'O', stable: [16, 17, 18], weight: 15.999 },
  { z: 9, sym: 'F', stable: [19], weight: 18.998 },
  { z: 10, sym: 'Ne', stable: [20, 21, 22], weight: 20.180 },
  { z: 11, sym: 'Na', stable: [23], weight: 22.990 },
  { z: 12, sym: 'Mg', stable: [24, 25, 26], weight: 24.305 },
  { z: 13, sym: 'Al', stable: [27], weight: 26.982 },
  { z: 14, sym: 'Si', stable: [28, 29, 30], weight: 28.085 },
  { z: 15, sym: 'P', stable: [31], weight: 30.974 },
  { z: 16, sym: 'S', stable: [32, 33, 34, 36], weight: 32.06 },
  { z: 17, sym: 'Cl', stable: [35, 37], weight: 35.45 },
  { z: 18, sym: 'Ar', stable: [36, 38, 40], weight: 39.948 },
  { z: 19, sym: 'K', stable: [39, 41], weight: 39.098 },
  { z: 20, sym: 'Ca', stable: [40, 42, 43, 44, 46], weight: 40.078 },
];
/** The most of each particle the bench holds. */
export const MAX = { p: 20, n: 26, e: 20 };
/** Where the first 20 sit in the periodic table: [row, column] (columns 1-18). */
export const PLACE = [null, [1, 1], [1, 18], [2, 1], [2, 2], [2, 13], [2, 14], [2, 15], [2, 16], [2, 17], [2, 18],
  [3, 1], [3, 2], [3, 13], [3, 14], [3, 15], [3, 16], [3, 17], [3, 18], [4, 1], [4, 2]];
/** The shells' sizes, innermost first. */
export const SHELLS = [2, 8, 8, 8];

/** The element (by atomic number), or null with no protons. */
export const elementOf = p => (p >= 1 && p < ELEMENTS.length ? ELEMENTS[p] : null);
export const massNumber = (p, n) => p + n;
export const charge = (p, e) => p - e;
/** 'atom' (neutral), 'positive' or 'negative' (an ion); null with nothing on the bench. */
export function kind(p, n, e) {
  if (!p && !n && !e) return null;
  const q = charge(p, e);
  return q === 0 ? 'atom' : q > 0 ? 'positive' : 'negative';
}
/** Is this nucleus stable? (No protons: not an atom, so no.) */
export const isStable = (p, n) => { const el = elementOf(p); return !!el && el.stable.includes(p + n); };
/** Electrons per shell, innermost first: 11 -> [2, 8, 1]. */
export function shells(e) {
  const out = [];
  let left = e;
  for (const cap of SHELLS) { if (left <= 0) break; out.push(Math.min(cap, left)); left -= cap; }
  return out;
}
/** The charge as written on a symbol: '', '+', '2+', '-', '3-'; with style 'first', the sign first: '+', '+2', '-3'. */
export function chargeText(q, style) {
  if (!q) return '';
  const m = Math.abs(q), sign = q > 0 ? '+' : '-', num = m === 1 ? '' : String(m);
  return style === 'first' ? sign + num : num + sign;
}
/** A typed charge back to a number: '0', '2+', '+2', '2-', '-2', '−2', '+', '-', '2' (no sign: positive). null if not a charge. */
export function parseCharge(s) {
  const t = String(s == null ? '' : s).trim().replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (t === '0') return 0;
  if (t === '+' || t === '-') return t === '+' ? 1 : -1;
  let m = t.match(/^([+-])?(\d+)$/);
  if (m) return (m[1] === '-' ? -1 : 1) * +m[2];
  m = t.match(/^(\d+)([+-])$/);
  if (m) return (m[2] === '-' ? -1 : 1) * +m[1];
  return null;
}
/** Which element a typed answer names (its symbol or English name, any case), or 0. names: z -> name (optional). */
export function parseElement(s, names) {
  const t = String(s == null ? '' : s).trim().toLowerCase();
  if (!t) return 0;
  for (let z = 1; z < ELEMENTS.length; z++) {
    if (ELEMENTS[z].sym.toLowerCase() === t) return z;
    if (names && names[z] && String(names[z]).toLowerCase() === t) return z;
  }
  return 0;
}
/** Everything a readout needs, for p protons, n neutrons and e electrons. */
export function describe(p, n, e) {
  const el = elementOf(p);
  return { z: p, sym: el ? el.sym : '', mass: massNumber(p, n), charge: charge(p, e), chargeText: chargeText(charge(p, e)), kind: kind(p, n, e), stable: isStable(p, n), shells: shells(e), outer: shells(e).slice(-1)[0] || 0 };
}
/** What one more (d = 1) or one fewer (d = -1) proton, neutron or electron (k = 'p', 'n', 'e') does to the element, the
 * charge and the mass number: { atom (after), element: 'same' | 'changes', charge: 1 | 0 | -1, mass: 1 | 0 | -1 }. */
export function change(a, k, d) {
  const b = { p: a.p + (k === 'p' ? d : 0), n: a.n + (k === 'n' ? d : 0), e: a.e + (k === 'e' ? d : 0) };
  return { atom: b, element: b.p === a.p ? 'same' : 'changes', charge: Math.sign(charge(b.p, b.e) - charge(a.p, a.e)), mass: Math.sign(massNumber(b.p, b.n) - massNumber(a.p, a.n)) };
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
/** A random atom for a question: an element from zMin to zMax, one of its stable isotopes, and a charge from -maxQ to
 * maxQ (never fewer than 0 electrons or more than the bench holds). rand: rng(seed). */
export function randomAtom(rand, o) {
  const zMin = o.zMin || 1, zMax = Math.min(ELEMENTS.length - 1, o.zMax || 20), maxQ = o.maxQ || 0;
  const z = zMin + Math.floor(rand() * (zMax - zMin + 1));
  const st = ELEMENTS[z].stable, a = st[Math.floor(rand() * st.length)];
  let q = maxQ ? Math.floor(rand() * (2 * maxQ + 1)) - maxQ : 0;
  q = Math.max(z - MAX.e, Math.min(z, q));
  return { p: z, n: a - z, e: z - q };
}

/** The particles of a neutral atom of the element's most common stable isotope (or the given mass number). */
export function neutral(z, mass) {
  const el = ELEMENTS[z];
  const a = mass || el.stable.reduce((best, m) => (Math.abs(m - el.weight) < Math.abs(best - el.weight) ? m : best), el.stable[0]);
  return { p: z, n: a - z, e: z };
}
