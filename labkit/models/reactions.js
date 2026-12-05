// Reaction Kitchen's chemistry (labkit/activities/reaction-kitchen), shared with Leftover Lab (planned,
// docs/plans/lab-parity/leftover-lab.md): chemical formulas and equations, counting atoms, balancing, masses, and the
// amounts a reaction makes and leaves over. Pure: no page, no drawing, no words (the activities' strings.js have those).
// The build inlines it into the page (the "export" words are taken out); tests/unit/labkit-model-reactions.test.js checks it.
//
// An equation is { reactants: ['CH4', 'O2'], products: ['CO2', 'H2O'] }: formulas only, the coefficients kept apart
// as one list in term order (reactants first, then products): [1, 2, 1, 2]. Every function takes that pair.
//
// The science:
// - Atoms are neither made nor destroyed in a reaction, so a balanced equation has the same number of atoms of every
//   element on both sides (the law of conservation of mass, Lavoisier 1789). Only the coefficients change; a subscript
//   is part of the substance (H2O is water, H2O2 is hydrogen peroxide).
// - solve() finds the smallest whole-number coefficients as the null space of the element matrix (one row per element,
//   one column per substance, products negative), by exact fraction arithmetic (Gauss-Jordan on rationals). An
//   equation whose null space is not one line has no single answer (it is two reactions added together, or impossible).
// - Atomic weights: IUPAC standard atomic weights (2021), abridged to five figures as printed on school periodic tables
//   (the same values as labkit/models/atoms.js for the first 20 elements). Masses are in u (daltons); the same numbers
//   are grams per mole.
// - Colors: the CPK-style colors of labkit/models/molecules.js for the nonmetals (hydrogen white, carbon dark gray,
//   nitrogen blue, oxygen red, ...); our own for the metals. Every atom is also drawn with its letters, so color never
//   carries the meaning alone.
// - Limiting reactants (Leftover Lab): molecules come whole, so the reaction runs a whole number of times, x =
//   min(have_i / coeff_i) rounded down; in moles it runs a real number of times (no rounding).

/** The elements the kitchen uses: name key (strings: 'el.' + symbol), atomic weight (u), color, size (relative radius),
 *  how many bonds it usually makes (for drawing a molecule's shape only), and a color word (strings: 'color.' + word). */
export const ELEMENTS = {
  H: { w: 1.008, color: '#F4F1E6', edge: '#9C9787', r: 0.62, bonds: 1, word: 'white' },
  Li: { w: 6.94, color: '#C98BF0', edge: '#7E4FA6', r: 1.05, bonds: 1, word: 'lilac' },
  C: { w: 12.011, color: '#3B3A35', edge: '#141414', r: 0.9, bonds: 4, word: 'black' },
  N: { w: 14.007, color: '#3D7FE0', edge: '#1F4F99', r: 0.86, bonds: 3, word: 'blue' },
  O: { w: 15.999, color: '#E5483B', edge: '#A12A20', r: 0.84, bonds: 2, word: 'red' },
  F: { w: 18.998, color: '#9FE06A', edge: '#5C9A2C', r: 0.78, bonds: 1, word: 'lightGreen' },
  Na: { w: 22.990, color: '#8F6CD8', edge: '#5A3FA0', r: 1.1, bonds: 1, word: 'purple' },
  Mg: { w: 24.305, color: '#6FAFA0', edge: '#3E7568', r: 1.05, bonds: 2, word: 'teal' },
  Al: { w: 26.982, color: '#B8BCC4', edge: '#7D828C', r: 1.02, bonds: 3, word: 'silver' },
  Si: { w: 28.085, color: '#C9A66B', edge: '#86683A', r: 1.0, bonds: 4, word: 'tan' },
  P: { w: 30.974, color: '#FF9A3C', edge: '#B8641A', r: 0.95, bonds: 3, word: 'orange' },
  S: { w: 32.06, color: '#FFD23F', edge: '#C99A00', r: 0.95, bonds: 2, word: 'yellow' },
  Cl: { w: 35.45, color: '#3FC08A', edge: '#1F7A52', r: 0.92, bonds: 1, word: 'green' },
  K: { w: 39.098, color: '#B07FD9', edge: '#744A9C', r: 1.15, bonds: 1, word: 'violet' },
  Ca: { w: 40.078, color: '#8FB36B', edge: '#5B7A3C', r: 1.1, bonds: 2, word: 'olive' },
  Mn: { w: 54.938, color: '#A0679E', edge: '#6A3E68', r: 1.05, bonds: 2, word: 'plum' },
  Fe: { w: 55.845, color: '#C8743A', edge: '#87461A', r: 1.05, bonds: 3, word: 'rust' },
  Cu: { w: 63.546, color: '#D98E5C', edge: '#9A5A2E', r: 1.02, bonds: 2, word: 'copper' },
  Zn: { w: 65.38, color: '#8FA3B8', edge: '#5B6E82', r: 1.02, bonds: 2, word: 'gray' },
  Br: { w: 79.904, color: '#B4432F', edge: '#6E2117', r: 0.98, bonds: 1, word: 'darkRed' },
  Ag: { w: 107.87, color: '#D5D8DC', edge: '#8E939A', r: 1.08, bonds: 1, word: 'lightGray' },
  I: { w: 126.90, color: '#8A4FC2', edge: '#552A80', r: 1.04, bonds: 1, word: 'darkPurple' },
  Ba: { w: 137.33, color: '#44A08D', edge: '#256858', r: 1.2, bonds: 2, word: 'seaGreen' },
  Pb: { w: 207.2, color: '#5D6470', edge: '#353A42', r: 1.15, bonds: 2, word: 'darkGray' },
};

// ------------------------------------------------------------------------------------------------ fractions and numbers
const gcd2 = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; };
/** The greatest common factor of a list of whole numbers (0 for an empty or all-zero list). */
export const gcd = list => list.reduce((g, n) => gcd2(g, n), 0);
const lcm2 = (a, b) => (a && b ? Math.abs(a * b) / gcd2(a, b) : 0);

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

// ------------------------------------------------------------------------------------------------ formulas
const SUBS = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9' };
/** Unicode subscripts back to digits, spaces taken out: 'H₂O' -> 'H2O'. */
export const plain = s => String(s == null ? '' : s).replace(/[₀-₉]/g, d => SUBS[d]).replace(/\s+/g, '');

/**
 * A formula's atoms: parseFormula('Ca(OH)2') -> { Ca: 1, O: 2, H: 2 }. Groups in ( ) or [ ], nested, with a count after;
 * a hydrate's dot (· or * or .) with an optional count: 'CuSO4·5H2O'. Element symbols are case-sensitive (CO is carbon
 * and oxygen, Co would be cobalt, which the kitchen doesn't have). null for anything that is not a formula of known elements.
 */
export function parseFormula(text) {
  const s = plain(text);
  if (!s) return null;
  let i = 0;
  const num = () => { const m = /^\d+/.exec(s.slice(i)); if (!m) return 1; i += m[0].length; return +m[0]; };
  const add = (into, from, k) => { for (const e in from) into[e] = (into[e] || 0) + from[e] * k; };
  function group(close) {
    const out = {};
    while (i < s.length) {
      const ch = s[i];
      if (ch === ')' || ch === ']') { if (ch !== close) return null; i++; return out; }
      if (ch === '(' || ch === '[') { i++; const g = group(ch === '(' ? ')' : ']'); if (!g || !Object.keys(g).length) return null; add(out, g, num()); continue; }
      if (ch === '·' || ch === '*' || ch === '.') {
        if (close) return null;
        i++; const k = num(); const g = group(null); if (!g || !Object.keys(g).length) return null; add(out, g, k); return out;
      }
      const m = /^[A-Z][a-z]?/.exec(s.slice(i));
      if (!m || !ELEMENTS[m[0]]) return null;
      i += m[0].length;
      const n = num();
      if (n < 1) return null;
      out[m[0]] = (out[m[0]] || 0) + n;
    }
    return close ? null : out;
  }
  const lead = /^\d+/.test(s) ? null : group(null);
  return lead && Object.keys(lead).length && i === s.length ? lead : null;
}

/** A formula's top-level pieces, groups kept whole (the ions screen, grades 9-12): 'Ca(OH)2' -> [{ text: 'Ca', n: 1 },
 *  { text: '(OH)', n: 2, group: true }]. null if it is not a formula. */
export function formulaGroups(text) {
  const s = plain(text);
  if (!parseFormula(s)) return null;
  const out = [];
  const re = /(\([^()]*\)|\[[^[\]]*\]|[A-Z][a-z]?)(\d*)/g;
  let m;
  while ((m = re.exec(s))) out.push({ text: m[1], n: m[2] ? +m[2] : 1, ...(m[1][0] === '(' || m[1][0] === '[' ? { group: true } : {}) });
  return out;
}

/** A formula with real subscripts for display: 'C2H5OH' -> 'C₂H₅OH' (a hydrate's count after the dot stays big). */
export const pretty = f => String(f).replace(/([A-Za-z)\]])(\d+)/g, (m, a, d) => a + d.replace(/\d/g, x => String.fromCharCode(0x2080 + +x)));

/** Is this formula a single element (H2, O2, P4, Fe)? */
export const isElement = f => { const c = parseFormula(f); return !!c && Object.keys(c).length === 1; };

/** The mass of one molecule (or formula unit) in u, which is also its molar mass in g/mol. */
export function massOf(formula) {
  const c = parseFormula(formula);
  if (!c) return NaN;
  let m = 0;
  for (const e in c) m += ELEMENTS[e].w * c[e];
  return m;
}

// ------------------------------------------------------------------------------------------------ equations
/** Every substance in order: reactants, then products. */
export const terms = eq => eq.reactants.concat(eq.products);
/** The elements an equation uses, in the order they first appear. */
export function elementsOf(eq) {
  const out = [];
  for (const f of terms(eq)) for (const e of Object.keys(parseFormula(f) || {})) if (!out.includes(e)) out.push(e);
  return out;
}

/**
 * Typed text to an equation: '2 H2 + O2 -> 2 H2O', with → => = or ⟶ as the arrow, unicode subscripts, and states
 * like (g) or (aq) after a formula (taken off). -> { reactants, products, coeffs (1 where none was typed), states } or
 * { error: 'empty' | 'arrow' | 'side' | 'formula', bad }.
 */
export function parseEquation(text) {
  const s = String(text == null ? '' : text).replace(/[⟶→]|=>|->|=/g, '>');
  if (!s.trim()) return { error: 'empty' };
  const sides = s.split('>');
  if (sides.length !== 2) return { error: 'arrow' };
  const out = { reactants: [], products: [], coeffs: [], states: [] };
  for (const [k, side] of [['reactants', sides[0]], ['products', sides[1]]]) {
    const parts = side.split('+').map(x => x.trim());
    if (!parts.length || parts.some(x => !x)) return { error: 'side' };
    for (const p0 of parts) {
      let p = plain(p0), st = '';
      const sm = /\((s|l|g|aq)\)$/.exec(p);
      if (sm) { st = sm[1]; p = p.slice(0, -sm[0].length); }
      const cm = /^(\d+)/.exec(p);
      const n = cm ? +cm[1] : 1;
      if (cm) p = p.slice(cm[1].length);
      if (!parseFormula(p) || n < 1) return { error: 'formula', bad: p0 };
      out[k].push(p); out.coeffs.push(n); out.states.push(st);
    }
  }
  return out;
}

/** Each element's atoms on both sides for these coefficients: [{ el, left, right, diff (right - left) }]. */
export function count(eq, coeffs) {
  const nL = eq.reactants.length;
  const rows = elementsOf(eq).map(el => ({ el, left: 0, right: 0, diff: 0 }));
  terms(eq).forEach((f, i) => {
    const c = parseFormula(f), k = coeffs[i] || 0;
    for (const r of rows) if (c[r.el]) { if (i < nL) r.left += c[r.el] * k; else r.right += c[r.el] * k; }
  });
  rows.forEach(r => { r.diff = r.right - r.left; });
  return rows;
}
/** Balanced: every coefficient a whole number of at least 1, and the same atoms of each element on both sides. */
export function isBalanced(eq, coeffs) {
  if (coeffs.length !== terms(eq).length || coeffs.some(k => !Number.isInteger(k) || k < 1)) return false;
  return count(eq, coeffs).every(r => r.diff === 0);
}
/** In its simplest whole numbers: they share no factor but 1. */
export const isSimplest = coeffs => coeffs.length > 0 && coeffs.every(k => Number.isInteger(k) && k >= 1) && gcd(coeffs) === 1;
/** Divides every coefficient by what they share: [4, 2, 4] -> [2, 1, 2]. */
export const simplify = coeffs => { const g = gcd(coeffs); return g > 1 ? coeffs.map(k => k / g) : coeffs.slice(); };

/** The total mass (u) of one side: 'left' (reactants) or 'right' (products). */
export function sideMass(eq, coeffs, side) {
  const nL = eq.reactants.length;
  return terms(eq).reduce((m, f, i) => ((side === 'left') === (i < nL) ? m + massOf(f) * (coeffs[i] || 0) : m), 0);
}

// exact fractions: [numerator, denominator], denominator > 0, in lowest terms
const fr = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const g = gcd2(n, d) || 1; return [n / g, d / g]; };
const fsub = (a, b) => fr(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const fmul = (a, b) => fr(a[0] * b[0], a[1] * b[1]);
const fdiv = (a, b) => fr(a[0] * b[1], a[1] * b[0]);

/**
 * The smallest whole-number coefficients that balance the equation, or null when there is no single answer (no
 * balance at all, more than one independent way, or one needing a zero or a negative). Gauss-Jordan elimination with
 * exact fractions on the element matrix; the free column set to the least common multiple of the denominators.
 */
export function solve(eq) {
  const ts = terms(eq), nL = eq.reactants.length, els = elementsOf(eq);
  if (!ts.length || !eq.reactants.length || !eq.products.length) return null;
  const parsed = ts.map(parseFormula);
  if (parsed.some(p => !p)) return null;
  const n = ts.length;
  const M = els.map(e => parsed.map((p, j) => fr((p[e] || 0) * (j < nL ? 1 : -1))));
  const pivots = [];
  let row = 0;
  for (let col = 0; col < n && row < M.length; col++) {
    let p = row;
    while (p < M.length && M[p][col][0] === 0) p++;
    if (p === M.length) continue;
    [M[row], M[p]] = [M[p], M[row]];
    const pv = M[row][col];
    M[row] = M[row].map(x => fdiv(x, pv));
    for (let r = 0; r < M.length; r++) if (r !== row && M[r][col][0] !== 0) {
      const f = M[r][col];
      M[r] = M[r].map((x, j) => fsub(x, fmul(f, M[row][j])));
    }
    pivots.push(col); row++;
  }
  const free = [];
  for (let j = 0; j < n; j++) if (!pivots.includes(j)) free.push(j);
  if (free.length !== 1) return null;
  const fc = free[0];
  const x = new Array(n);
  x[fc] = fr(1);
  pivots.forEach((col, r) => { x[col] = fr(-M[r][fc][0], M[r][fc][1]); });
  const L = x.reduce((l, v) => lcm2(l, v[1]), 1);
  let ints = x.map(v => (v[0] * L) / v[1]);
  if (ints.every(k => k < 0)) ints = ints.map(k => -k);
  if (ints.some(k => k <= 0)) return null;
  return simplify(ints);
}

/** One linear equation per element, letters a, b, c ... for the coefficients (the algebra method, grades 9-12):
 *  [{ el, left: [{ letter, n }], right: [{ letter, n }] }] meaning n·letter + ... = n·letter + ... */
export function algebraRows(eq) {
  const ts = terms(eq), nL = eq.reactants.length, letters = 'abcdefghijklmnop';
  return elementsOf(eq).map(el => {
    const r = { el, left: [], right: [] };
    ts.forEach((f, i) => { const k = (parseFormula(f) || {})[el]; if (k) (i < nL ? r.left : r.right).push({ letter: letters[i], n: k }); });
    return r;
  });
}

/** The kind of reaction from its shape: 'combine' (several -> one), 'split' (one -> several), 'burn' (a fuel and oxygen
 *  -> oxides and water), 'swap1' (an element and a compound -> an element and a compound), 'swap2' (two compounds -> two
 *  compounds), or null. */
export function classify(eq) {
  const { reactants: L, products: R } = eq;
  if (L.length >= 2 && R.length === 1) return 'combine';
  if (L.length === 1 && R.length >= 2) return 'split';
  const oxide = f => { const c = parseFormula(f) || {}; return !!c.O || f === 'N2'; };
  if (L.length === 2 && L.includes('O2') && R.every(oxide) && R.some(f => ['CO2', 'H2O', 'SO2'].includes(f))) return 'burn';
  if (L.length === 2 && R.length === 2) {
    const eL = L.filter(isElement).length, eR = R.filter(isElement).length;
    if (eL === 1 && eR === 1) return 'swap1';
    if (eL === 0 && eR === 0) return 'swap2';
  }
  return null;
}

/**
 * The next element to work on, for the strategy coach (the Guided hint): null when it is balanced. Otherwise
 * { why, el, term, left, right }: why 'zero' (a substance has no number yet: term), 'one' (an element in just one
 * substance on each side: balance those first), 'any' (another element that is off), 'free' (only an element on its own,
 * like O2, is left: balance it last, it changes nothing else).
 */
export function strategyHint(eq, coeffs) {
  const ts = terms(eq);
  const z = coeffs.findIndex(k => !k);
  if (z >= 0) return { why: 'zero', term: z };
  if (isBalanced(eq, coeffs)) return null;
  const rows = count(eq, coeffs).filter(r => r.diff !== 0);
  const nL = eq.reactants.length;
  const holders = el => ts.map((f, i) => ((parseFormula(f) || {})[el] ? i : -1)).filter(i => i >= 0);
  const inFree = el => holders(el).some(i => isElement(ts[i]));
  const once = el => { const h = holders(el); return h.filter(i => i < nL).length === 1 && h.filter(i => i >= nL).length === 1; };
  const pick = (r, why) => ({ why, el: r.el, left: r.left, right: r.right });
  const a = rows.find(r => once(r.el) && !inFree(r.el));
  if (a) return pick(a, 'one');
  const b = rows.find(r => !inFree(r.el));
  if (b) return pick(b, 'any');
  return pick(rows[0], 'free');
}

// ------------------------------------------------------------------------------------------------ watching it react
/** Each molecule's atoms, in a fixed order (the same order shapeOf draws them). */
export function atomsOf(formula) {
  const c = parseFormula(formula) || {};
  const out = [];
  // heavier atoms first, hydrogen last (so a molecule's shape and its atoms line up)
  Object.keys(c).sort((x, y) => (x === 'H') - (y === 'H')).forEach(e => { for (let k = 0; k < c[e]; k++) out.push(e); });
  return out;
}

/**
 * The script for watching a balanced reaction atom by atom: which molecules break apart and which form, in an order that
 * never needs an atom that isn't loose yet. -> { atoms: [{ el, from: { term, copy, at }, to: { term, copy, at } }],
 * steps: [{ kind: 'break' | 'make', term, copy }] }, or null when it isn't balanced. Each atom goes to the first free
 * place for its element in the products, in order. Every step keeps the total of each element the same.
 */
export function steps(eq, coeffs) {
  if (!isBalanced(eq, coeffs)) return null;
  const ts = terms(eq), nL = eq.reactants.length;
  const atoms = [], slots = {};
  for (let i = nL; i < ts.length; i++) for (let c = 0; c < coeffs[i]; c++) atomsOf(ts[i]).forEach((el, at) => (slots[el] = slots[el] || []).push({ term: i, copy: c, at }));
  for (let i = 0; i < nL; i++) for (let c = 0; c < coeffs[i]; c++) atomsOf(ts[i]).forEach((el, at) => atoms.push({ el, from: { term: i, copy: c, at }, to: slots[el].shift() }));
  const loose = new Set(), made = new Set(), out = [];
  const key = (t, c) => t + ':' + c;
  const ready = (t, c) => atoms.filter(a => a.to.term === t && a.to.copy === c).every(a => loose.has(key(a.from.term, a.from.copy)));
  for (let i = 0; i < nL; i++) for (let c = 0; c < coeffs[i]; c++) {
    out.push({ kind: 'break', term: i, copy: c });
    loose.add(key(i, c));
    for (let j = nL; j < ts.length; j++) for (let d = 0; d < coeffs[j]; d++) if (!made.has(key(j, d)) && ready(j, d)) { made.add(key(j, d)); out.push({ kind: 'make', term: j, copy: d }); }
  }
  return { atoms, steps: out };
}

/**
 * A molecule's shape for drawing, in units of about one atom: [{ el, x, y, r }] centred on 0, in atomsOf's order.
 * Space-filling (the balls overlap). A centre atom with the same atoms round it (CO2, PCl3, H2SO4's S and O), else the
 * heavier atoms in a zigzag chain, then each hydrogen on the heavy atom with the most bonds still free.
 */
export function shapeOf(formula) {
  const list = atomsOf(formula);
  const heavy = list.filter(e => e !== 'H'), nH = list.length - heavy.length;
  const R = e => ELEMENTS[e].r;
  const pos = [];
  const d = (a, b) => 0.78 * (R(a) + R(b));
  const c = parseFormula(formula) || {};
  const kinds = Object.keys(c).filter(e => e !== 'H');
  const centre = kinds.length === 2 && kinds.some(e => c[e] === 1) && kinds.some(e => c[e] >= 2 && c[e] <= 6)
    ? kinds.find(e => c[e] === 1 && c[kinds.find(x => x !== e)] >= 2) : null;
  const nbrs = [];
  if (!heavy.length) {
    // hydrogen alone: H2
    for (let i = 0; i < nH; i++) pos.push({ el: 'H', x: (i - (nH - 1) / 2) * d('H', 'H'), y: 0 });
    return finish(pos);
  }
  if (centre && heavy.length > 1) {
    const other = heavy.filter(e => e !== centre), k = other.length;
    pos.push({ el: centre, x: 0, y: 0 });
    const ang = k === 2 ? (centre === 'C' ? [0, 180] : [-30, 210]) : k === 3 ? [-90, 30, 150] : Array.from({ length: k }, (_, i) => -45 + (360 / k) * i);
    other.forEach((e, i) => { const a = ang[i] * Math.PI / 180; pos.push({ el: e, x: Math.cos(a) * d(centre, e), y: Math.sin(a) * d(centre, e) }); });
    nbrs[0] = other.map((_, i) => i + 1);
    for (let i = 1; i <= k; i++) nbrs[i] = [0];
  } else if (heavy.length === 4 && new Set(heavy).size === 1) {
    // P4: a little pyramid, seen as a diamond
    const s = d(heavy[0], heavy[0]) * 0.75;
    [[0, -s], [s, 0], [0, s], [-s, 0]].forEach(([x, y]) => pos.push({ el: heavy[0], x, y }));
    for (let i = 0; i < 4; i++) nbrs[i] = [(i + 1) % 4, (i + 3) % 4];
  } else if (heavy.length > 6) {
    // a long one (glucose): a loop of two rows
    const half = Math.ceil(heavy.length / 2), step = d(heavy[0], heavy[0]) * 0.86;
    heavy.forEach((e, i) => {
      const top = i < half, k = top ? i : heavy.length - 1 - i;
      pos.push({ el: e, x: (k - (half - 1) / 2) * step, y: top ? -0.5 * step : 0.5 * step });
      nbrs[i] = [(i + heavy.length - 1) % heavy.length, (i + 1) % heavy.length];
    });
  } else {
    // a zigzag chain, metals and carbon first as written
    let x = 0;
    heavy.forEach((e, i) => {
      if (i) x += d(heavy[i - 1], e) * 0.86;
      pos.push({ el: e, x, y: heavy.length > 2 ? (i % 2 ? 0.42 : -0.42) * R(e) : 0 });
      nbrs[i] = [i - 1, i + 1].filter(j => j >= 0 && j < heavy.length);
    });
  }
  // the hydrogens: each to the heavy atom with the most bonds still free
  const free = pos.map((p, i) => ELEMENTS[p.el].bonds - (nbrs[i] || []).length);
  const hOn = pos.map(() => 0);
  for (let h = 0; h < nH; h++) {
    let best = 0;
    for (let i = 1; i < free.length; i++) if (free[i] - hOn[i] > free[best] - hOn[best]) best = i;
    hOn[best]++;
  }
  const heavyPos = pos.slice();
  heavyPos.forEach((p, i) => {
    const k = hOn[i];
    if (!k) return;
    const ns = (nbrs[i] || []).map(j => heavyPos[j]);
    let fx = 0, fy = 0;
    ns.forEach(q => { const l = Math.hypot(q.x - p.x, q.y - p.y) || 1; fx -= (q.x - p.x) / l; fy -= (q.y - p.y) / l; });
    let dir = Math.hypot(fx, fy) > 0.2 ? Math.atan2(fy, fx) : (ns.length ? Math.atan2(ns[0].y - p.y, ns[0].x - p.x) + Math.PI / 2 * (i % 2 ? -1 : 1) : Math.PI / 2);
    const spread = ns.length === 0 ? (k === 2 ? 105 : k === 3 ? 120 : 90) : ns.length === 1 ? (k === 3 ? 90 : 60) : 55;
    for (let j = 0; j < k; j++) {
      const off = ns.length === 0 && k >= 3 ? (360 / k) * j : (j - (k - 1) / 2) * spread;
      const a = dir + off * Math.PI / 180, dd = d(p.el, 'H');
      pos.push({ el: 'H', x: p.x + Math.cos(a) * dd, y: p.y + Math.sin(a) * dd });
    }
  });
  return finish(pos);
  function finish(ps) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    ps.forEach(p => { const r = R(p.el); x0 = Math.min(x0, p.x - r); x1 = Math.max(x1, p.x + r); y0 = Math.min(y0, p.y - r); y1 = Math.max(y1, p.y + r); });
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    // in atomsOf's order (an atom of the same element is interchangeable), so a place in steps() is a place here
    const left = ps.slice();
    return list.map(el => { const k = left.findIndex(p => p.el === el); const p = left.splice(k, 1)[0]; return { el, x: p.x - cx, y: p.y - cy, r: R(el) }; });
  }
}
/** The size of a molecule's shape: { w, h } in the same units. */
export function sizeOf(formula) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  shapeOf(formula).forEach(p => { x0 = Math.min(x0, p.x - p.r); x1 = Math.max(x1, p.x + p.r); y0 = Math.min(y0, p.y - p.r); y1 = Math.max(y1, p.y + p.r); });
  return { w: x1 - x0, h: y1 - y0 };
}

// ------------------------------------------------------------------------------------------------ amounts (Leftover Lab)
/**
 * Molecules in, products and leftovers out, for a balanced equation: have = each reactant's molecules. The reaction runs
 * x = min(floor(have_i / coeff_i)) times. -> { extent, products: [coeff_j * x], leftovers: [have_i - coeff_i * x],
 * limiting: [reactant indexes with the smallest have / coeff] } (a tie: every tied one is limiting).
 */
export function react(eq, coeffs, have) {
  const nL = eq.reactants.length;
  const per = have.map((h, i) => h / coeffs[i]);
  const extent = Math.max(0, Math.min(...have.map((h, i) => Math.floor(h / coeffs[i]))));
  const least = Math.min(...per);
  return {
    extent,
    products: coeffs.slice(nL).map(k => k * extent),
    leftovers: have.map((h, i) => h - coeffs[i] * extent),
    limiting: per.map((p, i) => (Math.abs(p - least) < 1e-12 ? i : -1)).filter(i => i >= 0),
  };
}
/** The same in moles (or any amount that can be split): the extent is not rounded down. */
export function reactMoles(eq, coeffs, amounts) {
  const nL = eq.reactants.length;
  const per = amounts.map((h, i) => h / coeffs[i]);
  const extent = Math.max(0, Math.min(...per));
  return {
    extent,
    products: coeffs.slice(nL).map(k => k * extent),
    leftovers: amounts.map((h, i) => Math.max(0, h - coeffs[i] * extent)),
    limiting: per.map((p, i) => (Math.abs(p - extent) < 1e-12 ? i : -1)).filter(i => i >= 0),
  };
}
/** Have / need for each reactant (the shortest bar runs out first). */
export const ratios = (eq, coeffs, have) => have.map((h, i) => h / coeffs[i]);

// ------------------------------------------------------------------------------------------------ the recipes
/**
 * The kitchen's recipes: { id, kind, reactants, products, answer (the smallest balancing coefficients: the model test
 * checks each against solve(), so none can be mistyped), states (one per substance: s solid, l liquid, g gas, aq
 * dissolved in water; at room temperature, except water made in a flame, which leaves as steam), everyday (a key for the
 * strings: rust, grill, breathing, photosynthesis, bubbles), signs (what you would see: gas, color, solid, warm, light),
 * grade (7: the K-8 wave; 9: the swap recipes of the grades 9-12 screens) }.
 * kind 'other': photosynthesis (it needs light's energy and is not one of the five shapes) and baking soda with vinegar
 * (a swap followed by a split: three products).
 */
const RAW = [
  // combining: two or more substances make one
  ['water', 'combine', 'H2 + O2 > H2O', '2 1 2', 'g g l', '', 'warm light'],
  ['hcl', 'combine', 'H2 + Cl2 > HCl', '1 1 2', 'g g g', '', 'light warm'],
  ['methanol', 'combine', 'CH2O + H2 > CH3OH', '1 1 1', 'g g l', '', ''],
  ['ethanemaker', 'combine', 'C2H2 + H2 > C2H6', '1 2 1', 'g g g', '', 'warm'],
  ['co2', 'combine', 'C + O2 > CO2', '1 1 1', 's g g', '', 'warm light'],
  ['co', 'combine', 'C + O2 > CO', '2 1 2', 's g g', '', 'warm'],
  ['cs2', 'combine', 'C + S > CS2', '1 2 1', 's s l', '', ''],
  ['ammonia', 'combine', 'N2 + H2 > NH3', '1 3 2', 'g g g', '', 'warm'],
  ['no', 'combine', 'N2 + O2 > NO', '1 1 2', 'g g g', '', ''],
  ['n2o', 'combine', 'N2 + O2 > N2O', '2 1 2', 'g g g', '', ''],
  ['ph3', 'combine', 'P4 + H2 > PH3', '1 6 4', 's g g', '', ''],
  ['pf3', 'combine', 'P4 + F2 > PF3', '1 6 4', 's g g', '', 'warm'],
  ['pcl3', 'combine', 'P4 + Cl2 > PCl3', '1 6 4', 's g l', '', 'warm'],
  ['pcl5', 'combine', 'PCl3 + Cl2 > PCl5', '1 1 1', 'l g s', '', 'solid'],
  ['so3', 'combine', 'SO2 + O2 > SO3', '2 1 2', 'g g l', '', ''],
  ['acidrain', 'combine', 'SO2 + O2 + H2O > H2SO4', '2 1 2 2', 'g g l aq', '', ''],
  ['salt', 'combine', 'Na + Cl2 > NaCl', '2 1 2', 's g s', '', 'warm light solid'],
  ['mgo', 'combine', 'Mg + O2 > MgO', '2 1 2', 's g s', '', 'light warm color'],
  ['alumina', 'combine', 'Al + O2 > Al2O3', '4 3 2', 's g s', '', 'warm'],
  ['rust', 'combine', 'Fe + O2 > Fe2O3', '4 3 2', 's g s', 'rust', 'color'],
  ['no2', 'combine', 'NO + O2 > NO2', '2 1 2', 'g g g', '', 'color'],
  // breaking apart: one substance makes two or more
  ['splitwater', 'split', 'H2O > H2 + O2', '2 2 1', 'l g g', '', 'gas'],
  ['splithcl', 'split', 'HCl > H2 + Cl2', '2 1 1', 'g g g', '', 'color'],
  ['splitmethanol', 'split', 'CH3OH > CO + H2', '1 1 2', 'g g g', '', 'gas'],
  ['splitethane', 'split', 'C2H6 > C2H4 + H2', '1 1 1', 'g g g', '', ''],
  ['splitco2', 'split', 'CO2 > CO + O2', '2 2 1', 'g g g', '', ''],
  ['splitammonia', 'split', 'NH3 > N2 + H2', '2 1 3', 'g g g', '', ''],
  ['splitno', 'split', 'NO > N2 + O2', '2 1 1', 'g g g', '', ''],
  ['splitno2', 'split', 'NO2 > NO + O2', '2 2 1', 'g g g', '', 'color'],
  ['splitpcl3', 'split', 'PCl3 > P4 + Cl2', '4 1 6', 'l s g', '', 'solid color'],
  ['splitph3', 'split', 'PH3 > P4 + H2', '4 1 6', 'g s g', '', 'solid'],
  ['oxygenmaker', 'split', 'KClO3 > KCl + O2', '2 2 3', 's s g', '', 'gas'],
  ['peroxide', 'split', 'H2O2 > H2O + O2', '2 2 1', 'l l g', '', 'gas warm'],
  ['limestone', 'split', 'CaCO3 > CaO + CO2', '1 1 1', 's s g', '', 'gas'],
  ['splitsalt', 'split', 'NaCl > Na + Cl2', '2 2 1', 'l l g', '', 'gas color'],
  // burning: a fuel and oxygen make oxides (carbon dioxide, water ...)
  ['methane', 'burn', 'CH4 + O2 > CO2 + H2O', '1 2 1 2', 'g g g g', '', 'warm light'],
  ['burnethane', 'burn', 'C2H6 + O2 > CO2 + H2O', '2 7 4 6', 'g g g g', '', 'warm light'],
  ['ethene', 'burn', 'C2H4 + O2 > CO2 + H2O', '1 3 2 2', 'g g g g', '', 'warm light'],
  ['ethanol', 'burn', 'C2H5OH + O2 > CO2 + H2O', '1 3 2 3', 'l g g g', '', 'warm light'],
  ['propane', 'burn', 'C3H8 + O2 > CO2 + H2O', '1 5 3 4', 'g g g g', 'grill', 'warm light'],
  ['pentane', 'burn', 'C5H12 + O2 > CO2 + H2O', '1 8 5 6', 'l g g g', '', 'warm light'],
  ['acetylene', 'burn', 'C2H2 + O2 > CO2 + H2O', '2 5 4 2', 'g g g g', '', 'warm light'],
  ['methanolfuel', 'burn', 'CH3OH + O2 > CO2 + H2O', '2 3 2 4', 'l g g g', '', 'warm light'],
  ['ammoniaburn', 'burn', 'NH3 + O2 > N2 + H2O', '4 3 2 6', 'g g g g', '', 'warm'],
  ['ammoniano', 'burn', 'NH3 + O2 > NO + H2O', '4 5 4 6', 'g g g g', '', 'warm'],
  ['ammoniano2', 'burn', 'NH3 + O2 > NO2 + H2O', '4 7 4 6', 'g g g g', '', 'warm color'],
  ['cs2burn', 'burn', 'CS2 + O2 > CO2 + SO2', '1 3 1 2', 'l g g g', '', 'warm light'],
  ['h2sburn', 'burn', 'H2S + O2 > SO2 + H2O', '2 3 2 2', 'g g g g', '', 'warm'],
  ['breathing', 'burn', 'C6H12O6 + O2 > CO2 + H2O', '1 6 6 6', 'aq g g l', 'breathing', 'warm'],
  // everyday reactions that are none of the shapes above
  ['photosynthesis', 'other', 'CO2 + H2O > C6H12O6 + O2', '6 6 1 6', 'g l aq g', 'photosynthesis', 'gas'],
  ['bubbles', 'other', 'NaHCO3 + CH3COOH > NaCH3COO + H2O + CO2', '1 1 1 1 1', 's aq aq l g', 'bubbles', 'gas cold'],
  // swaps (grades 9-12: the ions screen)
  ['zinc', 'swap1', 'Zn + HCl > ZnCl2 + H2', '1 2 1 1', 's aq aq g', '', 'gas warm', 9],
  ['copper', 'swap1', 'Cu + AgNO3 > Cu(NO3)2 + Ag', '1 2 1 2', 's aq aq s', '', 'color solid', 9],
  ['yellow', 'swap2', 'Pb(NO3)2 + KI > PbI2 + KNO3', '1 2 1 2', 'aq aq s aq', '', 'solid color', 9],
  ['silver', 'swap2', 'AgNO3 + NaCl > AgCl + NaNO3', '1 1 1 1', 'aq aq s aq', '', 'solid', 9],
  ['neutral', 'swap2', 'NaOH + HCl > NaCl + H2O', '1 1 1 1', 'aq aq aq l', '', 'warm', 9],
];
export const RECIPES = RAW.map(([id, kind, eq, ans, st, everyday, signs, grade]) => {
  const [l, r] = eq.split('>');
  return { id, kind, reactants: l.split('+').map(s => s.trim()), products: r.split('+').map(s => s.trim()),
    answer: ans.split(' ').map(Number), states: st.split(' '), everyday: everyday || '', signs: signs ? signs.split(' ') : [], grade: grade || 7 };
});
export const recipe = id => RECIPES.find(r => r.id === id) || null;
/** The kinds of the K-8 screens, then the swaps of the grades 9-12 screens. */
export const KINDS = ['combine', 'split', 'burn', 'swap1', 'swap2'];

/**
 * A recipe for a question, the same for the same seed: o = { terms (how many substances), maxCoeff (the largest
 * answer number at most), minCoeff (at least this large a number somewhere), kinds, grade (at most), seed, not (ids to skip) }.
 */
export function generate(o) {
  const pool = RECIPES.filter(r => (!o.terms || terms(r).length === o.terms) && (!o.maxCoeff || Math.max(...r.answer) <= o.maxCoeff)
    && (!o.minCoeff || Math.max(...r.answer) >= o.minCoeff) && (!o.kinds || o.kinds.includes(r.kind)) && r.grade <= (o.grade || 8)
    && !(o.not || []).includes(r.id));
  if (!pool.length) return null;
  const rand = rng(o.seed || 1);
  return pool[Math.floor(rand() * pool.length)];
}

/** What changing a small number (a subscript) makes instead: the substance it becomes, when that is a real one. */
export const SUBSCRIPT_SWAPS = {
  H2O: 'H2O2', H2O2: 'H2O', CO2: 'CO', CO: 'CO2', O2: 'O3', NO: 'NO2', NO2: 'NO', SO2: 'SO3', SO3: 'SO2', CH4: 'C2H4',
  C2H6: 'C2H4', C2H4: 'C2H6', PCl3: 'PCl5', PCl5: 'PCl3', N2O: 'NO', FeO: 'Fe2O3', NH3: 'N2H4',
};
/** A formula with one small number changed (the first subscript above 1 made one larger; with none, the first atom
 *  doubled): the subscript trap. -> { formula, real (a substance in SUBSCRIPT_SWAPS) } */
export function changeSubscript(f) {
  if (SUBSCRIPT_SWAPS[f]) return { formula: SUBSCRIPT_SWAPS[f], real: true };
  const m = /([A-Z][a-z]?)(\d+)/.exec(f);
  const out = m ? f.slice(0, m.index) + m[1] + (+m[2] + 1) + f.slice(m.index + m[0].length) : f.replace(/^([A-Z][a-z]?)/, '$12');
  return { formula: out, real: false };
}

// ------------------------------------------------------------------------------------------------ Leftover Lab
// Added for Leftover Lab (labkit/activities/leftover-lab; docs/plans/lab-parity/leftover-lab.md section 6). Nothing
// above changes: these only read RECIPES and use react / reactMoles / massOf.

/**
 * The bike shop's parts and ready builds (our own everyday picture of a limiting reactant): a build is a recipe of parts
 * in PARTS order, [frames, wheels, seats, handlebars]. A bike is 1 frame, 2 wheels, 1 seat and 1 handlebar; a trike the
 * same with 3 wheels; a wagon 1 frame (its bed), 4 wheels and 1 handlebar (its pull handle), no seat.
 */
export const PARTS = ['frame', 'wheel', 'seat', 'handlebar'];
export const BUILDS = { bike: [1, 2, 1, 1], trike: [1, 3, 1, 1], wagon: [1, 4, 0, 1] };
/** A build as an equation for react(): only the parts it uses (a 0 leaves the part out). -> { eq, coeffs, parts } (parts:
 *  the PARTS indexes used, in order), or null when fewer than two kinds of part are used (no build yet). */
export function buildEq(recipe) {
  const parts = PARTS.map((_, i) => i).filter(i => recipe[i] > 0);
  if (parts.length < 2) return null;
  return { eq: { reactants: parts.map(i => PARTS[i]), products: ['build'] }, coeffs: parts.map(i => recipe[i]).concat(1), parts };
}
/** Builds from parts: have = how many of each part (PARTS order). -> react()'s answer over the parts used, with
 *  leftovers and limiting given back in PARTS order (an unused part: all of it left, never limiting); null with no build. */
export function buildFrom(recipe, have) {
  const b = buildEq(recipe);
  if (!b) return null;
  const r = react(b.eq, b.coeffs, b.parts.map(i => have[i]));
  const left = have.slice(), limiting = [];
  b.parts.forEach((p, k) => { left[p] = r.leftovers[k]; if (r.limiting.includes(k)) limiting.push(p); });
  return { extent: r.extent, made: r.extent, leftovers: left, limiting };
}

/**
 * Leftover Lab's bench: the reactions it offers, by group. one: two reactants, one product; two: two reactants, two
 * products; three: three reactants; everyday: the ones students know from home. MORE adds reactions RECIPES doesn't have
 * (the model test balances each with solve()):
 * - 4 NO2 + O2 + 2 H2O -> 4 HNO3: nitric acid forming in rain (with SO2's sulfuric acid, the two acids of acid rain).
 * - 4 Fe + 3 O2 + 6 H2O -> 4 Fe(OH)3: iron rusting in damp air (the hydrated form of rust).
 * - CaCO3 + CO2 + H2O -> Ca(HCO3)2: limestone dissolving in water with carbon dioxide (how caves form).
 * - CH4 + H2O -> CO + 3 H2: steam reforming, how most hydrogen is made; 2 C + 2 H2O -> CH4 + CO2; C + CO2 -> 2 CO.
 */
export const MORE = [
  ['nitricacid', 'combine', 'NO2 + O2 + H2O > HNO3', '4 1 2 4', 'g g l aq', '', ''],
  ['wetrust', 'combine', 'Fe + O2 + H2O > Fe(OH)3', '4 3 6 4', 's g l s', '', 'color'],
  ['caves', 'combine', 'CaCO3 + CO2 + H2O > Ca(HCO3)2', '1 1 1 1', 's g l aq', '', ''],
  ['reforming', 'other', 'CH4 + H2O > CO + H2', '1 1 1 3', 'g g g g', '', ''],
  ['coalgas', 'other', 'C + H2O > CH4 + CO2', '2 2 1 1', 's g g g', '', ''],
  ['boudouard', 'combine', 'C + CO2 > CO', '1 1 2', 's g g', '', ''],
].map(([id, kind, eq, ans, st, everyday, signs]) => {
  const [l, r] = eq.split('>');
  return { id, kind, reactants: l.split('+').map(s => s.trim()), products: r.split('+').map(s => s.trim()),
    answer: ans.split(' ').map(Number), states: st.split(' '), everyday: everyday || '', signs: signs ? signs.split(' ') : [], grade: 7 };
});
/** A reaction for the bench, from RECIPES or MORE. */
export const benchRecipe = id => recipe(id) || MORE.find(r => r.id === id) || null;
export const BENCH = {
  one: ['water', 'ammonia', 'hcl', 'co2', 'co', 'cs2', 'no', 'n2o', 'no2', 'so3', 'ph3', 'pf3', 'pcl3', 'pcl5', 'salt', 'mgo', 'alumina', 'boudouard'],
  two: ['methane', 'burnethane', 'ethene', 'ethanol', 'pentane', 'acetylene', 'methanolfuel', 'ammoniaburn', 'ammoniano', 'ammoniano2', 'cs2burn', 'h2sburn', 'reforming', 'coalgas'],
  three: ['acidrain', 'nitricacid', 'wetrust', 'caves'],
  everyday: ['bubbles', 'rust', 'propane', 'photosynthesis', 'breathing'],
};

/**
 * Every element's atoms before (the reactants you start with) and after (the products made and the leftovers), for a
 * balanced equation: [{ el, before, after }]. They are always equal: atoms are rearranged, never made or lost.
 */
export function audit(eq, coeffs, have) {
  const r = react(eq, coeffs, have), ts = terms(eq), nL = eq.reactants.length;
  const out = elementsOf(eq).map(el => ({ el, before: 0, after: 0 }));
  const add = (f, n, side) => { const c = parseFormula(f) || {}; out.forEach(o => { o[side] += (c[o.el] || 0) * n; }); };
  have.forEach((h, i) => { add(ts[i], h, 'before'); add(ts[i], r.leftovers[i], 'after'); });
  r.products.forEach((p, j) => add(ts[nL + j], p, 'after'));
  return out;
}

/**
 * The run-out graph (two reactants): one reactant held at holdN, the other changed from 0 to max. -> { points: [{ n,
 * products, leftovers }] (n = the changed one's molecules), turn (the changed one's amount that uses up the held one
 * exactly: holdN * coeff_vary / coeff_hold; a whole number or not) }. Before the turn the changed one runs out first and
 * the products rise; after it the held one does and the products stay flat.
 */
export function runOut(eq, coeffs, hold, holdN, max) {
  const vary = hold === 0 ? 1 : 0, points = [];
  for (let n = 0; n <= max; n++) {
    const have = []; have[hold] = holdN; have[vary] = n;
    const r = react(eq, coeffs, have);
    points.push({ n, extent: r.extent, products: r.products, leftovers: r.leftovers });
  }
  return { vary, points, turn: holdN * coeffs[vary] / coeffs[hold] };
}

/**
 * Work backward: the starting molecules that give this After (products made and each reactant's leftovers). Every
 * product must say the same number of reactions; -> have (reactant molecules), or null when the After could not happen.
 * Unique: the reaction ran products_j / coeff_j times, so each reactant had coeff_i times that plus its leftover.
 */
export function startsFrom(eq, coeffs, products, leftovers) {
  const nL = eq.reactants.length;
  const runs = products.map((p, j) => p / coeffs[nL + j]);
  if (!runs.length || runs.some(x => !Number.isInteger(x) || x !== runs[0])) return null;
  const have = leftovers.map((l, i) => coeffs[i] * runs[0] + l);
  const r = react(eq, coeffs, have);
  if (r.extent !== runs[0] || r.leftovers.some((l, i) => l !== leftovers[i])) return null;
  return have;
}

/** Grams in: moles (grams / molar mass), then reactMoles, then grams out. -> reactMoles' answer with moles, and
 *  productGrams and leftoverGrams (each substance's molar mass from massOf). */
export function reactGrams(eq, coeffs, grams) {
  const ts = terms(eq), nL = eq.reactants.length;
  const moles = grams.map((g, i) => g / massOf(ts[i]));
  const r = reactMoles(eq, coeffs, moles);
  return { ...r, moles, productGrams: r.products.map((p, j) => p * massOf(ts[nL + j])), leftoverGrams: r.leftovers.map((l, i) => l * massOf(ts[i])) };
}
/** Percent yield: what you got as a percent of the most you could make (0 when nothing could be made). */
export const percentYield = (actual, theoretical) => (theoretical > 0 ? (actual / theoretical) * 100 : 0);

/**
 * A starting amount of each reactant for a question, the same for the same seed: o = { eq, coeffs, max (each at most),
 * min (each at least, default 1), made: true (at least one reaction) | false (none) | null (either) }. -> have, or null.
 */
export function amounts(o) {
  const rand = rng(o.seed || 1), nL = o.eq.reactants.length, min = o.min == null ? 1 : o.min;
  for (let tries = 0; tries < 400; tries++) {
    const have = Array.from({ length: nL }, () => min + Math.floor(rand() * (o.max - min + 1)));
    const r = react(o.eq, o.coeffs, have);
    if (o.made === true && !r.extent) continue;
    if (o.made === false && r.extent) continue;
    if (o.made === true && r.leftovers.every(l => !l) && tries < 300) continue;   // (something left over makes it a question)
    return have;
  }
  return null;
}
