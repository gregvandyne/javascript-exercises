// Slope Slide's math (labkit/activities/slope-slide): lines through two grid points, their slope and where they cross
// the y-axis, written as y = mx + b with whole numbers and fractions. Pure: no page, no drawing.
// tests/unit/labkit-models.test.js and tests/unit/labkit-model-line.test.js check it.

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

/** Are the two lines the same line? */
export const sameLine = (a, b) => !!a && !!b && (a.vertical || b.vertical ? !!a.vertical && !!b.vertical && a.x === b.x : fracEq(a.m, b.m) && fracEq(a.b, b.b));

/** The line through point p with slope m (a fraction): { m, b }. */
export const fromPointSlope = (p, m) => ({ m, b: frac(p[1] * m.d - m.n * p[0], m.d) });

/** The slope of a line at right angles to one of slope m: -1/m, or null when m is 0 (that one goes straight up). */
export const perpSlope = m => (m.n === 0 ? null : frac(-m.d, m.n));

/** The line at right angles to L through point p (a vertical one when L is flat, a flat one when L is vertical). */
export function perpThrough(L, p) {
  if (L.vertical) return { m: frac(0), b: frac(p[1]) };
  const pm = perpSlope(L.m);
  return pm ? fromPointSlope(p, pm) : { vertical: true, x: p[0] };
}

/** A proportional relationship: a line through (0, 0) that is not vertical (y = kx). */
export const isProportional = L => !!L && !L.vertical && L.b.n === 0;

/** The points with whole-number coordinates on L inside -n..n, nearest the y-axis first. */
export function latticePoints(L, n) {
  const out = [];
  if (L.vertical) { for (let y = -n; y <= n; y++) out.push([L.x, y]); }
  else for (let x = -n; x <= n; x++) { const y = yAt(L, x); if (Math.abs(y - Math.round(y)) < 1e-9 && Math.abs(y) <= n && onLine(L, [x, Math.round(y)])) out.push([x, Math.round(y)]); }
  return out.sort((p, q) => Math.abs(p[0]) - Math.abs(q[0]) || p[0] - q[0]);
}

/**
 * Standard form Ax + By = C with whole numbers, no common factor, A positive (or B positive when A is 0):
 * { A, B, C }. y = 1/2x + 3 -> x - 2y = -6.
 */
export function standardForm(L) {
  let A, B, C;
  if (L.vertical) { A = 1; B = 0; C = L.x; }
  else { A = L.m.n * L.b.d; B = -L.m.d * L.b.d; C = -L.b.n * L.m.d; }
  const g = gcd(gcd(A, B), C);
  A /= g; B /= g; C /= g;
  if (A < 0 || (A === 0 && B < 0)) { A = -A; B = -B; C = -C; }
  return { A: A + 0, B: B + 0, C: C + 0 };
}
/** Standard form as text: "x - 2y = -6", "3x + y = 4", "y = 2". */
export function standardText(L) {
  const { A, B, C } = standardForm(L);
  const term = (k, v, first) => (k === 0 ? '' : `${first ? (k < 0 ? '-' : '') : k < 0 ? ' - ' : ' + '}${Math.abs(k) === 1 ? '' : Math.abs(k)}${v}`);
  const left = term(A, 'x', true) + term(B, 'y', A === 0);
  return `${left} = ${C}`;
}

/** Do the points (two or more) all lie on one straight line? (A table is linear when they do: 8.F.A.3.) */
export function onOneLine(pts) {
  if (pts.length < 3) return true;
  const [p, q] = pts;
  return pts.every(r => (q[0] - p[0]) * (r[1] - p[1]) === (q[1] - p[1]) * (r[0] - p[0]));
}
