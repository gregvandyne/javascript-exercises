// pH Patrol's model (labkit/activities/ph-patrol): acids, bases and the pH scale. Pure: no page, no drawing, no words
// (the activity's strings.js names everything). tests/unit/labkit-model-acidbase.test.js checks it against known cases.
//
// Everything is at 25 °C, where water's ion product Kw = [H3O+][OH-] = 1.0e-14 (IUPAC; CRC Handbook of Chemistry and
// Physics, "Ionization constant of water"). pH = -log10[H3O+], pOH = -log10[OH-], pH + pOH = 14.
//
// Two ways of working, each stated where it is used:
//  1. Everyday liquids (the beaker screens). Real liquids are mixtures with buffers, and their acids are unknown, so a
//     liquid is described by its pH alone: its major ion from the pH, the minor one from Kw. Water added brings its own
//     1e-7 M of each ion. Mixing sums the moles of each ion, then H3O+ and OH- cancel to water until [H3O+][OH-] = Kw
//     again (the strong-ion approximation). This gives the right answer for strong acids and bases and the leveling
//     effect of water: diluting an acid moves its pH toward 7 and never past it.
//  2. Made solutions (strength, brew, neutralize): one acid HA (Ka) and/or one base (B with Kb, or MOH, strong), solved
//     exactly by charge balance, [H3O+] + [cations] = [OH-] + [anions], with water's own ions included. Bisection on
//     log10[H3O+] (the balance rises steadily with [H3O+]), so it is stable from K = 1e-10 to 1e2 and C = 1e-4 to 1 M.
//     Activity effects (a real 1 M solution is not ideal) are ignored, as in any first course.

/** Water's ion product at 25 °C. */
export const KW = 1e-14;
/** The Avogadro constant (SI 2019, exact). */
export const NA = 6.02214076e23;
/** Water's own concentration in mol/L: 997.05 g/L at 25 °C / 18.015 g/mol (CRC density of water) = 55.35. */
export const H2O_M = 55.35;
/** The beaker's largest volume, in liters, and the volume a picked liquid fills to. */
export const MAX_L = 1.2;
export const FILL_L = 0.5;

/**
 * Everyday liquids: id -> { pH, color (hex), colorKey (its color in words, strings.js "color.<key>"), hazard }.
 * Each pH is a typical value inside the range a standard table gives (sources beside each). Real samples vary, so the
 * activity says "about". Battery acid and drain cleaner are the same bright yellow on purpose: color does not tell you
 * the pH (in real life both are often colorless, which says the same thing).
 * Sources: [C] R. Chang, Chemistry, table "pHs of some common fluids" (gastric juice 1.0-2.0, lemon juice 2.4, vinegar
 * 3.0, orange juice 3.5, saliva 6.4-6.9, milk 6.5, blood 7.35-7.45, milk of magnesia 10.6, household ammonia 11.5);
 * [F] US FDA/CFSAN, "Approximate pH of Foods and Food Products" (2007); [E] US EPA, "What is Acid Rain?" pH scale (clean
 * rain about 5.6, battery acid about 0-1, liquid drain cleaner about 13-14); [N] NOAA PMEL, "Ocean acidification" (surface
 * ocean about 8.2 before 1750, about 8.1 now); [R] Reddy et al., J. Am. Dent. Assoc. 147 (2016) 255 (colas 2.3-2.5).
 */
export const LIQUIDS = {
  batteryAcid: { pH: 1.0, color: '#F2DE3A', colorKey: 'brightYellow', hazard: true },     // [E] about 0-1 (sulfuric acid, 30-40 %); 1.0 as in the usual classroom charts
  vomit: { pH: 2.0, color: '#F2A58E', colorKey: 'salmon' },                                // stomach contents: gastric juice 1.0-2.0 [C], diluted by food
  lemonJuice: { pH: 2.3, color: '#F6EFA0', colorKey: 'paleYellow' },                       // [F] 2.00-2.60
  soda: { pH: 2.5, color: '#9B5A33', colorKey: 'caramel' },                                // [R] colas 2.3-2.5
  vinegar: { pH: 2.9, color: '#EDE6D2', colorKey: 'nearlyClear' },                         // [F] 2.40-3.40; [C] 3.0
  orangeJuice: { pH: 3.5, color: '#F59A23', colorKey: 'orange' },                          // [C] 3.5; [F] 3.30-4.19
  tomatoJuice: { pH: 4.3, color: '#D9452B', colorKey: 'tomatoRed' },                       // [F] 4.10-4.60
  coffee: { pH: 5.0, color: '#4A2C1D', colorKey: 'darkBrown' },                            // [F] brewed coffee about 4.9-5.1
  blackTea: { pH: 5.4, color: '#A0581C', colorKey: 'amber' },                              // brewed black tea about 4.9-5.5
  rain: { pH: 5.6, color: '#DCEFF7', colorKey: 'clear' },                                  // [E] clean rain with air's carbon dioxide
  chickenSoup: { pH: 5.8, color: '#E0B640', colorKey: 'darkYellow' },                      // [F] chicken noodle soup 5.50-6.52
  milk: { pH: 6.5, color: '#FBF8EE', colorKey: 'white' },                                  // [C] 6.5; [F] 6.40-6.80
  spit: { pH: 6.8, color: '#E8EEF0', colorKey: 'clear' },                                  // [C] saliva 6.4-6.9 (resting saliva 6.2-7.6)
  water: { pH: 7.0, color: '#D6ECF7', colorKey: 'clear' },                                 // pure water at 25 °C (Kw)
  blood: { pH: 7.4, color: '#B3202A', colorKey: 'red' },                                   // [C] 7.35-7.45
  seaWater: { pH: 8.1, color: '#3FA7A0', colorKey: 'blueGreen' },                          // [N] about 8.1 today
  bakingSoda: { pH: 8.3, color: '#F1F1EA', colorKey: 'cloudyWhite' },                      // NaHCO3 solution: (pKa1 + pKa2) / 2 = (6.35 + 10.33) / 2
  soap: { pH: 10.0, color: '#B9A2E0', colorKey: 'lavender' },                              // true soap 9-10; many liquid hand soaps are milder (5.5-7)
  milkOfMagnesia: { pH: 10.5, color: '#F4F4F8', colorKey: 'chalkyWhite' },                 // [C] 10.6
  ammonia: { pH: 11.5, color: '#8CC8F0', colorKey: 'lightBlue', hazard: true },           // [C] household ammonia 11.5
  bleach: { pH: 12.5, color: '#F3F1C0', colorKey: 'paleYellow', hazard: true },           // household bleach about 11-13
  drainCleaner: { pH: 13.0, color: '#F2DE3A', colorKey: 'brightYellow', hazard: true },   // [E] about 13-14 (sodium hydroxide)
};
/** The liquids in pH order, the picker's order. */
export const LIQUID_IDS = Object.keys(LIQUIDS).sort((a, b) => LIQUIDS[a].pH - LIQUIDS[b].pH);

// ------------------------------------------------------------------------------------------------ small helpers
const log10 = Math.log10;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** pH from [H3O+]. */
export const pHOf = h => -log10(h);
/** [H3O+] and [OH-] (mol/L) for a pH. */
export function ionsAt(pH) { const h = Math.pow(10, -pH); return { h, oh: KW / h }; }
/** acidic below 6.995, basic above 7.005 (the two-decimal readout of 7.00 counts as neutral), else neutral. */
export function kindOf(pH) { return pH < 6.995 ? 'acidic' : pH > 7.005 ? 'basic' : 'neutral'; }
/** How many times more acidic a liquid at pHa is than one at pHb (each pH step is ten times). */
export const timesMoreAcidic = (pHa, pHb) => Math.pow(10, pHb - pHa);

// ------------------------------------------------------------------------------------------------ the beaker
/**
 * A beaker: { V (liters), nH, nOH (moles of H3O+ and OH-), parts: { liquid id: liters poured in } }. The parts are
 * for the words (what is in it) and the challenges (what was used); the ions decide the pH.
 */
export function empty() { return { V: 0, nH: 0, nOH: 0, parts: {} }; }
/** H3O+ and OH- cancel to water until [H3O+][OH-] = Kw (x moles each: (nH - x)(nOH - x) = Kw V^2). */
function settle(b) {
  if (b.V <= 0) { b.nH = 0; b.nOH = 0; return b; }
  const a = b.nH, c = b.nOH, k = KW * b.V * b.V;
  // x^2 - (a + c) x + (a c - k) = 0, the smaller root; written to keep its digits when a >> c or c >> a
  const s = a + c, d = Math.sqrt(Math.max(0, (a - c) * (a - c) + 4 * k));
  const x = Math.max(0, (a * c - k) / ((s + d) / 2));
  b.nH = Math.max(a - x, 0); b.nOH = Math.max(c - x, 0);
  return b;
}
/** Pours L liters of a liquid (or 'water') into a beaker (never past MAX_L). -> the liters that went in. */
export function pour(b, id, L) {
  const room = Math.max(0, MAX_L - b.V), v = clamp(L, 0, room);
  if (v <= 0) return 0;
  const { h, oh } = ionsAt(LIQUIDS[id].pH);
  b.nH += h * v; b.nOH += oh * v; b.V += v;
  b.parts[id] = (b.parts[id] || 0) + v;
  settle(b);
  return v;
}
/** Takes L liters out (the mixture is even, so every part goes down in proportion). -> the liters taken. */
export function drain(b, L) {
  const v = clamp(L, 0, b.V);
  if (v <= 0) return 0;
  const f = b.V - v < 1e-9 ? 0 : (b.V - v) / b.V;
  b.nH *= f; b.nOH *= f; b.V = f ? b.V - v : 0;
  for (const k of Object.keys(b.parts)) { b.parts[k] *= f; if (b.parts[k] < 1e-9) delete b.parts[k]; }
  return v;
}
/** A beaker filled with L liters of one liquid. */
export function fill(id, L) { const b = empty(); pour(b, id, L == null ? FILL_L : L); return b; }
/** A copy. */
export const copy = b => ({ V: b.V, nH: b.nH, nOH: b.nOH, parts: { ...b.parts } });
/** [H3O+] and [OH-] in mol/L (null while empty). */
export function conc(b) { return b.V > 0 ? { h: b.nH / b.V, oh: b.nOH / b.V } : null; }
/** The beaker's pH (null while empty). */
export function pH(b) { const c = conc(b); return c ? pHOf(c.h) : null; }
/** The liquid with the most liters in the beaker (its color shows), or null. */
export function mainPart(b) {
  let best = null, bv = 0;
  for (const [k, v] of Object.entries(b.parts)) if (k !== 'water' && v > bv) { bv = v; best = k; }
  return best || (b.parts.water ? 'water' : null);
}
/** The color the beaker shows: its liquids' colors mixed by volume, water lightening them. */
export function colorOf(b) {
  const parts = Object.entries(b.parts);
  if (!parts.length) return null;
  let r = 0, g = 0, bl = 0, tot = 0;
  for (const [k, v] of parts) {
    const n = parseInt(LIQUIDS[k].color.slice(1), 16);
    r += (n >> 16) * v; g += ((n >> 8) & 255) * v; bl += (n & 255) * v; tot += v;
  }
  const hex = x => Math.round(x / tot).toString(16).padStart(2, '0');
  return '#' + hex(r) + hex(g) + hex(bl);
}
/** Particle counts in the beaker: H3O+, OH- and water molecules (moles x NA; water at its own concentration). */
export function particles(b) { return { h: b.nH * NA, oh: b.nOH * NA, w: H2O_M * b.V * NA }; }

/**
 * Dots for the H3O+ to OH- ratio, drawn in a beaker or a magnifier. The true ratio, 10^(2|pH - 7|), is a hundred
 * million to one at pH 3, which no picture can show, so the dots are honest only near neutral: equal at pH 7, the
 * larger group grows as 10 x sqrt(ratio) (so the ratio of the dots is the true ratio up to max dots), and the smaller
 * group is the larger divided by the true ratio, rounded: it is 0 once there are too few to draw ("too few to show").
 * -> { h, oh, exact (the dots' ratio is the true one) }.
 */
export function ratioDots(pHv, max) {
  max = max || 200;
  const r = Math.pow(10, 2 * Math.abs(pHv - 7));
  const big = Math.min(max, Math.round(10 * Math.sqrt(r)));
  const small = Math.round(big / r);
  const exact = Math.round(10 * Math.sqrt(r)) <= max && Math.abs(big / Math.max(small, 1e-9) - r) / r < 0.2;
  return pHv <= 7 ? { h: big, oh: small, exact } : { h: small, oh: big, exact };
}

// ------------------------------------------------------------------------------------------------ made solutions
/** The general solutions of the strength screen, all at 0.010 M; the weak ones K = 1e-7 (like a weak acid of the textbook
 *  kind; the real examples have their own K). */
export const STD_C = 0.01;
export const GENERIC_K = 1e-7;
/** Real examples (K at 25 °C, CRC "Dissociation constants of organic acids/bases"): acetic acid Ka 1.75e-5 (pKa 4.756);
 *  ammonia Kb 1.78e-5 (pKb 4.75). Hydrochloric acid and sodium hydroxide are strong. */
export const REAL = { strongAcid: { K: Infinity }, weakAcid: { K: 1.75e-5 }, strongBase: { K: Infinity }, weakBase: { K: 1.78e-5 } };
/** Molar conductivity at infinite dilution, S cm^2/mol (CRC "Equivalent conductivity of ions at 25 °C"): H3O+ 349.6,
 *  OH- 198.0, Cl- 76.3, Na+ 50.1, acetate 40.9, ammonium 73.5. The general ions A-, M+ and BH+ take 50. */
export const LAMBDA = { H3O: 349.6, OH: 198.0, A: 50, M: 50, BH: 50, Cl: 76.3, Na: 50.1, Ac: 40.9, NH4: 73.5 };

/** Bisection on log10 h over [-16, 2] for an increasing balance f(h). */
function solveH(f) {
  let lo = -16, hi = 2;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(Math.pow(10, mid)) > 0) hi = mid; else lo = mid;
    if (hi - lo < 1e-12) break;
  }
  return Math.pow(10, (lo + hi) / 2);
}

/**
 * One acid or base in water, at equilibrium. o: { type: 'water' | 'acid' | 'base', C (mol/L), K (Ka or Kb; Infinity
 * when strong) } -> { pH, h, oh, species: { name: mol/L }, split (fraction of the acid or base that reacted with water),
 * kappa (conductivity, S/m) }. Species names: HA, A (A-), B, BH (BH+), MOH, M (M+), H3O, OH, H2O.
 */
export function solve(o) {
  const type = o.type || 'water', C = o.C || 0, K = o.K == null ? Infinity : o.K, strong = !isFinite(K);
  let h, sp;
  if (type === 'acid' && C > 0) {
    const anion = hh => (strong ? C : (C * K) / (K + hh));
    h = solveH(hh => hh - KW / hh - anion(hh));
    const A = anion(h);
    sp = strong ? { HA: 0, A } : { HA: Math.max(0, C - A), A };
  } else if (type === 'base' && C > 0) {
    const cation = hh => (strong ? C : (C * K) / (K + KW / hh));
    h = solveH(hh => hh + cation(hh) - KW / hh);
    const X = cation(h);
    sp = strong ? { MOH: 0, M: X } : { B: Math.max(0, C - X), BH: X };
  } else {
    h = Math.sqrt(KW); sp = {};
  }
  const oh = KW / h;
  Object.assign(sp, { H3O: h, OH: oh, H2O: H2O_M });
  const split = type === 'acid' && C > 0 ? sp.A / C : type === 'base' && C > 0 ? (strong ? sp.M : sp.BH) / C : 0;
  return { pH: pHOf(h), h, oh, species: sp, split, kappa: conductivity(sp) };
}
/** Conductivity in S/m from the ions' concentrations: kappa = sum(c x lambda) (c mol/L x 1000 L/m^3 x lambda x 1e-4 m^2). */
export function conductivity(sp, lam) {
  const L = Object.assign({}, LAMBDA, lam || {});
  let k = 0;
  for (const ion of ['H3O', 'OH', 'A', 'M', 'BH']) if (sp[ion]) k += sp[ion] * L[ion] * 0.1;
  return k;
}
/** How bright a bulb tester glows, 0 (dark) to 1, from the conductivity on a log scale: pure water (5.5e-6 S/m) is
 *  dark, about 1e-4 S/m starts a glow, 0.01 M strong acid (about 0.4 S/m) is nearly full. */
export function brightness(kappa) { return kappa <= 0 ? 0 : clamp((log10(kappa) + 4) / 4, 0, 1); }

/**
 * An acid and a base mixed (the neutralize screen): flask { kind: 'acid' | 'base', C, V (L), K } and burette
 * { C, K } (the other kind), with `added` liters run in. Solved by the charge balance with both present. -> { pH, h,
 * oh, Vt, eq (liters of the burette's to reach the end point, where the moles match) }.
 */
export function titrate(o) {
  const f = o.flask, b = o.burette, Vb = Math.max(0, o.added || 0), Vt = f.V + Vb;
  const acid = f.kind === 'acid' ? { C: (f.C * f.V) / Vt, K: f.K } : { C: (b.C * Vb) / Vt, K: b.K };
  const base = f.kind === 'acid' ? { C: (b.C * Vb) / Vt, K: b.K } : { C: (f.C * f.V) / Vt, K: f.K };
  const ka = acid.K == null ? Infinity : acid.K, kb = base.K == null ? Infinity : base.K;
  const anion = hh => (!acid.C ? 0 : isFinite(ka) ? (acid.C * ka) / (ka + hh) : acid.C);
  const cation = hh => (!base.C ? 0 : isFinite(kb) ? (base.C * kb) / (kb + KW / hh) : base.C);
  const h = solveH(hh => hh + cation(hh) - KW / hh - anion(hh));
  return { pH: pHOf(h), h, oh: KW / h, Vt, eq: (f.C * f.V) / b.C };
}
/** The titration curve: n + 1 points from 0 to maxL added. -> [[liters, pH]]. */
export function curve(o, maxL, n) {
  const out = [];
  for (let i = 0; i <= n; i++) { const v = (maxL * i) / n; out.push([v, titrate({ ...o, added: v }).pH]); }
  return out;
}

// ------------------------------------------------------------------------------------------------ indicators and paper
/**
 * Indicators: id -> color stops [pH, hex, colorKey]; between two stops the color blends (the indicator changing), and
 * the words are the nearer stop's. Transition ranges from the CRC Handbook, "Acid-base indicators": litmus red below
 * 4.5, blue above 8.3; phenolphthalein colorless below 8.2, pink to magenta 8.2-10.0 (it fades slowly again in very
 * strong base, above about 13, which is not drawn); bromothymol blue yellow below 6.0, blue above 7.6, green between;
 * methyl orange red below 3.1, yellow above 4.4. Red cabbage (anthocyanins; Royal Society of Chemistry practical "Red
 * cabbage indicator"): red about pH 1-2, pink 3-4, purple 5-6, violet about 7, blue 8, blue-green 9-10, green 11-12,
 * yellow 13-14. Universal indicator and pH paper: the usual classroom chart (red at 0-2 through orange, yellow, green at 7,
 * blue, to violet at 12-14).
 */
export const INDICATORS = {
  cabbage: [[1.5, '#C8243A', 'red'], [3.5, '#E0559A', 'pink'], [5.5, '#9046A8', 'purple'], [7, '#6A55C2', 'violet'], [8, '#3F6FD0', 'blue'], [9.5, '#2E9C9A', 'blueGreen'], [11.5, '#3FA346', 'green'], [13, '#D9C62A', 'yellow']],
  litmus: [[4.5, '#C93A3A', 'red'], [6.4, '#8A4FA0', 'purple'], [8.3, '#3D5FC0', 'blue']],
  phenolphthalein: [[8.2, '#F4F1EC', 'colorless'], [9.0, '#F3A9CF', 'palePink'], [10.0, '#D6247F', 'magenta']],
  bromothymol: [[6.0, '#E8C82A', 'yellow'], [6.8, '#5BA545', 'green'], [7.6, '#2F5FC4', 'blue']],
  methylOrange: [[3.1, '#D33A2C', 'red'], [3.8, '#EE8A2A', 'orange'], [4.4, '#EFD03A', 'yellow']],
  universal: [[1, '#C42B2B', 'red'], [3, '#E8622A', 'redOrange'], [4, '#F29A2E', 'orange'], [5, '#F2C832', 'yellow'], [6, '#B8CC34', 'yellowGreen'], [7, '#3FA346', 'green'], [8, '#2E9C8A', 'blueGreen'], [9, '#2F7FC0', 'blue'], [10, '#3456B0', 'darkBlue'], [11, '#4B3DA8', 'indigo'], [12.5, '#6A2E9A', 'violet']],
};
export const INDICATOR_IDS = Object.keys(INDICATORS);
/** Litmus paper: red paper turns blue in a base, blue paper turns red in an acid; between 4.5 and 8.3 neither changes much. */
export function litmusPaper(pHv) { return { red: pHv > 8.3 ? 'blue' : 'red', blue: pHv < 4.5 ? 'red' : 'blue' }; }

function mix(a, b, t) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), ch = s => Math.round(((x >> s) & 255) + (((y >> s) & 255) - ((x >> s) & 255)) * t);
  return '#' + [16, 8, 0].map(s => ch(s).toString(16).padStart(2, '0')).join('');
}
/** An indicator's color at a pH -> { color (hex), key (its words: strings.js "color.<key>") }. */
export function indicatorColor(id, pHv) {
  const s = INDICATORS[id];
  if (pHv <= s[0][0]) return { color: s[0][1], key: s[0][2] };
  for (let i = 1; i < s.length; i++) {
    if (pHv <= s[i][0]) {
      const t = (pHv - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
      return { color: mix(s[i - 1][1], s[i][1], t), key: t < 0.5 ? s[i - 1][2] : s[i][2] };
    }
  }
  const last = s[s.length - 1];
  return { color: last[1], key: last[2] };
}
/** pH paper's color: universal indicator. */
export const paperColor = pHv => indicatorColor('universal', pHv);
/** Where an indicator changes, for drawing its band: [from, to] pH of its first and last stops. */
export const changeRange = id => [INDICATORS[id][0][0], INDICATORS[id][INDICATORS[id].length - 1][0]];

// ------------------------------------------------------------------------------------------------ reading answers
/**
 * A number a student typed, in any of the usual ways: 0.001, 1e-3, 1x10^-3, 1 × 10⁻³, 10^-3, 1*10-3, with commas or
 * spaces. -> the number, or null.
 */
export function parseNum(s) {
  if (s == null) return null;
  const SUP = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+' };
  let t = String(s).trim().toLowerCase().replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]/g, c => SUP[c]).replace(/−|–/g, '-').replace(/\s+/g, '').replace(/,/g, '');
  t = t.replace(/(mol\/l|m|%)$/, '');
  if (!t) return null;
  let m = /^([-+]?\d*\.?\d+)(?:e([-+]?\d+))?$/.exec(t);
  if (m) return +t;
  m = /^(?:([-+]?\d*\.?\d+)[x×*·])?10\^?\(?([-+]?\d+)\)?$/.exec(t);
  if (m) return (m[1] == null ? 1 : +m[1]) * Math.pow(10, +m[2]);
  return null;
}
/** Close enough: |a - b| <= rel x |b| (a relative tolerance), for typed concentrations. */
export const near = (a, b, rel) => a != null && Math.abs(a - b) <= rel * Math.abs(b);

/** A number in scientific notation: { m: '3.2', e: -5 } (m to 2 significant figures). */
export function sci(x) {
  if (!x) return { m: '0', e: 0 };
  let e = Math.floor(log10(Math.abs(x)));
  let m = x / Math.pow(10, e);
  if (Math.abs(+m.toFixed(1)) >= 10) { m /= 10; e += 1; }
  return { m: m.toFixed(1), e };
}

/** A seeded random number generator (mulberry32): the same seed, the same draws. */
export function rng(seed) {
  let t = seed >>> 0;
  return function () {
    t = (t + 0x6D2B79F5) >>> 0;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
/** n different picks from a list, in a random order. */
export function pickSome(rand, list, n) {
  const pool = list.slice(), out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
