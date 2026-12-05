// Slope Slide's math (labkit/activities/slope-slide): lines through two grid points, their slope and where they cross
// the y-axis, written as y = mx + b with whole numbers and fractions. Pure: no page, no drawing.
// tests/unit/labkit-models.test.js checks it.

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };

/** A fraction in lowest terms with a positive bottom: { n, d }. */
export function frac(n, d = 1) {
  if (d === 0) throw new Error('division by zero');
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
export const fracValue = f => f.n / f.d;
export const fracEq = (a, b) => a.n === b.n && a.d === b.d;

/** The fraction as text: "3", "-2", "1/2", "-3/4". */
export const fracText = f => (f.d === 1 ? String(f.n) : `${f.n}/${f.d}`);

/**
 * The line through two different points with whole-number coordinates:
 * { vertical: true, x } for an up-and-down line, else { m, b } (both fractions), plus rise and run (from p to q).
 */
export function lineThrough(p, q) {
  if (p[0] === q[0] && p[1] === q[1]) return null;
  const rise = q[1] - p[1], run = q[0] - p[0];
  if (run === 0) return { vertical: true, x: p[0], rise, run };
  const m = frac(rise, run);
  // b = y - m x  ->  (y*d - n*x) / d
  const b = frac(p[1] * m.d - m.n * p[0], m.d);
  return { m, b, rise, run };
}

/** y on the line at x (a number), or null for a vertical line. */
export const yAt = (L, x) => (L.vertical ? null : fracValue(L.m) * x + fracValue(L.b));

/**
 * The line as an equation, the way a class writes it: "y = 2x + 1", "y = -x", "y = 1/2x - 3" (the fraction before x is
 * written as a stacked fraction by the page; this text is for reading aloud and tests), "y = 4", "x = -2".
 */
export function equationText(L) {
  if (L.vertical) return `x = ${L.x}`;
  const { m, b } = L;
  let mx = '';
  if (m.n !== 0) mx = fracEq(m, frac(1)) ? 'x' : fracEq(m, frac(-1)) ? '-x' : `${fracText(m)}x`;
  if (!mx) return `y = ${fracText(b)}`;
  if (b.n === 0) return `y = ${mx}`;
  return `y = ${mx} ${b.n < 0 ? '-' : '+'} ${fracText(frac(Math.abs(b.n), b.d))}`;
}

/** Is the point on the line (exactly)? */
export const onLine = (L, [x, y]) => (L.vertical ? x === L.x : y * L.m.d * L.b.d === L.m.n * x * L.b.d + L.b.n * L.m.d);

/** How steep, in words a class uses: 'up' (rises to the right), 'down', 'flat' or 'vertical'. */
export const direction = L => (L.vertical ? 'vertical' : L.m.n > 0 ? 'up' : L.m.n < 0 ? 'down' : 'flat');

/**
 * Reads a slope or intercept a student typed: "2", "-3", "1/2", "-3/4", "0.5" (a decimal is turned into a fraction).
 * -> a fraction or null.
 */
export function parseFrac(text) {
  const s = String(text).trim().replace(/−/g, '-').replace(/\s+/g, '');
  let m = /^(-?\d+)\/(-?\d+)$/.exec(s);
  if (m) return +m[2] === 0 ? null : frac(+m[1], +m[2]);
  m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const dec = m[3] || '', d = 10 ** dec.length;
  return frac((m[1] ? -1 : 1) * (+m[2] * d + (dec ? +dec : 0)), d);
}
