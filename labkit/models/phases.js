// Phase Station's model (labkit/activities/phase-station): a 100 g sample heated or cooled through solid, liquid and gas.
// Pure: no page, no drawing. tests/unit/labkit-models.test.js checks it.
//
// The sample's state is the energy added to it, per gram, since it was a solid at the substance's lowest temperature
// (`low`). Heating a solid, liquid or gas raises its temperature by energy / specific heat; at the melting and boiling
// points the temperature stays put while the energy goes into changing the state (the latent heat), which is the flat
// part of a heating curve. The mass never changes (the container is closed): matter is conserved through every change
// of state. Values are rounded, at one atmosphere.

/** The substances: temperatures in °C; specific heats (cs solid, cl liquid, cg gas) in J/(g·°C); latent heats in J/g;
 *  densities of the solid and the liquid (near the melting point) in g/mL. Water's solid is the less dense: ice floats. */
export const SUBSTANCES = {
  water: { low: -40, melt: 0, boil: 100, high: 140, cs: 2.1, cl: 4.2, cg: 2.0, Lf: 334, Lv: 2260, rhoS: 0.917, rhoL: 1.0 },
  neon: { low: -256, melt: -248.6, boil: -246.0, high: -236, cs: 1.0, cl: 1.9, cg: 1.03, Lf: 16.8, Lv: 86, rhoS: 1.44, rhoL: 1.21 },
  argon: { low: -200, melt: -189.3, boil: -185.8, high: -170, cs: 0.75, cl: 1.08, cg: 0.52, Lf: 29.5, Lv: 161, rhoS: 1.62, rhoL: 1.4 },
  oxygen: { low: -240, melt: -218, boil: -183, high: -140, cs: 1.4, cl: 1.7, cg: 0.92, Lf: 14, Lv: 213, rhoS: 1.35, rhoL: 1.14 },
  iron: { low: 1300, melt: 1538, boil: 2862, high: 3000, cs: 0.7, cl: 0.82, cg: 0.45, Lf: 247, Lv: 6090, rhoS: 7.87, rhoL: 6.98 },
};
/** Absolute zero in °C: nothing is colder; the particles stop. */
export const ZERO = -273.15;
/** The energy (J/g, below the curve's start, so negative) at absolute zero: the States screen cools all the way there.
 *  (A real solid's specific heat shrinks toward 0 K; here it stays the same, a simplification.) */
export const zeroQ = id => (ZERO - SUBSTANCES[id].low) * SUBSTANCES[id].cs;
export const SUBSTANCE_IDS = Object.keys(SUBSTANCES);
/** The sample's mass in grams: it never changes. */
export const MASS = 100;

/** Where each stretch of the heating curve ends, in J/g added: [solid warms, melts, liquid warms, boils, gas warms]. */
export function marks(id) {
  const s = SUBSTANCES[id];
  const a = s.cs * (s.melt - s.low), b = a + s.Lf, c = b + s.cl * (s.boil - s.melt), d = c + s.Lv, e = d + s.cg * (s.high - s.boil);
  return [a, b, c, d, e];
}
/** The most energy the sample can have (a gas at `high`). */
export const maxHeat = id => marks(id)[4];

/**
 * The sample with q J/g added: { T, phase, liquid, gas } where phase is 'solid', 'melting', 'liquid', 'boiling' or 'gas'
 * and liquid and gas are the fractions of the sample in each state (the rest is solid).
 */
export function stateAt(id, q) {
  const s = SUBSTANCES[id], [a, b, c, d, e] = marks(id);
  q = Math.max(zeroQ(id), Math.min(e, q));
  if (q <= a) return { T: s.low + q / s.cs, phase: 'solid', liquid: 0, gas: 0 };
  if (q < b) return { T: s.melt, phase: 'melting', liquid: (q - a) / s.Lf, gas: 0 };
  if (q <= c) return { T: s.melt + (q - b) / s.cl, phase: 'liquid', liquid: 1, gas: 0 };
  if (q < d) { const g = (q - c) / s.Lv; return { T: s.boil, phase: 'boiling', liquid: 1 - g, gas: g }; }
  return { T: s.boil + (q - d) / s.cg, phase: 'gas', liquid: 0, gas: 1 };
}
/** The three states. */
export const STATES = ['solid', 'liquid', 'gas'];

/**
 * The energy (J/g) for a sample at temperature T in a state: 'solid', 'liquid' or 'gas' (clamped to that state's
 * temperatures), or 'melting' / 'boiling' with a fraction f already changed.
 */
export function heatFor(id, state, T, f) {
  const s = SUBSTANCES[id], [a, b, c, d] = marks(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  if (state === 'solid') return (clamp(T, ZERO, s.melt) - s.low) * s.cs;
  if (state === 'melting') return a + clamp(f == null ? 0.5 : f, 0, 1) * s.Lf;
  if (state === 'liquid') return b + (clamp(T, s.melt, s.boil) - s.melt) * s.cl;
  if (state === 'boiling') return c + clamp(f == null ? 0.5 : f, 0, 1) * s.Lv;
  return d + (clamp(T, s.boil, s.high) - s.boil) * s.cg;
}
/** A temperature in the middle of each state, to jump to. */
export function middle(id, state) {
  const s = SUBSTANCES[id];
  return state === 'solid' ? (s.low + s.melt) / 2 : state === 'liquid' ? (s.melt + s.boil) / 2 : (s.boil + s.high) / 2;
}
/** The heating curve as [q, T] corners, for drawing. */
export function curve(id) {
  const s = SUBSTANCES[id], [a, b, c, d, e] = marks(id);
  return [[0, s.low], [a, s.melt], [b, s.melt], [c, s.boil], [d, s.boil], [e, s.high]];
}
/** How fast the particles move, 0 to 1: grows with the absolute temperature, scaled to the substance's range; 0 (they
 *  stop) at absolute zero. */
export function speed(id, T) {
  const s = SUBSTANCES[id], k = Math.max(0, T - ZERO), lo = s.low - ZERO, hi = s.high - ZERO;
  return Math.max(0, Math.min(1, Math.sqrt(k / hi) * (0.4 + 0.6 * Math.max(0, (k - lo) / (hi - lo)))));
}
/** The room (mL) the 100 g sample takes as a solid or a liquid (part of each while it melts); null for a gas, which
 *  fills its whole container. */
export function volume(id, st) {
  const s = SUBSTANCES[id];
  if (st.gas > 0) return null;
  return MASS * ((1 - st.liquid) / s.rhoS + st.liquid / s.rhoL);
}
