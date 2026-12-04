// The few test helpers Fraction Lab's logic tests use (describe, it, it.each, expect and its matchers), on Node's own
// test runner and assert, so tests/unit/fraction-lab.test.js runs them with the rest of the suite (no extra packages).
import { describe as nodeDescribe, it as nodeIt } from 'node:test';
import assert from 'node:assert/strict';

export const describe = (name, fn) => nodeDescribe(name, fn);

/** it.each(cases)(name, fn): a test per case; the name fills %s / %d with the case, $key with its fields. */
const each = (cases) => (name, fn) => {
  cases.forEach((c, i) => {
    const title = name
      .replace(/%[sdi]/, () => String(Array.isArray(c) ? c[0] : c))
      .replace(/\$(\w+)/g, (_, k) => (c && typeof c === 'object' && k in c ? String(c[k]) : `$${k}`));
    nodeIt(`${title} [${i}]`, () => (Array.isArray(c) ? fn(...c) : fn(c)));
  });
};
export const it = Object.assign((name, fn) => nodeIt(name, fn), { each });

/** Deep equality as the matchers mean it: undefined fields count as missing (toEqual), NaN equals NaN. */
const plain = (v) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'number' && Number.isNaN(x) ? '__NaN__' : x)) ?? 'null');
const hasPath = (obj, path) => {
  let o = obj;
  for (const k of String(path).split('.')) {
    if (o === null || o === undefined || !(k in Object(o))) return false;
    o = o[k];
  }
  return true;
};
const matches = (actual, expected) => {
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object') return false;
    if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && expected.every((e, i) => matches(actual[i], e));
    return Object.keys(expected).every((k) => matches(actual[k], expected[k]));
  }
  return Object.is(actual, expected) || (typeof actual === 'number' && typeof expected === 'number' && actual === expected);
};

function matchers(actual, negate) {
  const check = (ok, msg) => assert.ok(negate ? !ok : ok, (negate ? 'not: ' : '') + msg);
  return {
    toBe: (e) => check(Object.is(actual, e), `${JSON.stringify(actual)} to be ${JSON.stringify(e)}`),
    toEqual: (e) => {
      if (negate) check(JSON.stringify(plain(actual)) === JSON.stringify(plain(e)), 'equal');
      else assert.deepStrictEqual(plain(actual), plain(e));
    },
    toMatchObject: (e) => check(matches(actual, e), `${JSON.stringify(actual)} to match ${JSON.stringify(e)}`),
    toBeNull: () => check(actual === null, `${JSON.stringify(actual)} to be null`),
    toBeDefined: () => check(actual !== undefined, 'to be defined'),
    toBeCloseTo: (e, digits = 2) => check(Math.abs(actual - e) < 10 ** -digits / 2, `${actual} to be close to ${e}`),
    toBeGreaterThan: (e) => check(actual > e, `${actual} > ${e}`),
    toBeGreaterThanOrEqual: (e) => check(actual >= e, `${actual} >= ${e}`),
    toBeLessThan: (e) => check(actual < e, `${actual} < ${e}`),
    toBeLessThanOrEqual: (e) => check(actual <= e, `${actual} <= ${e}`),
    toContain: (e) => check(typeof actual === 'string' ? actual.includes(e) : [...actual].some((x) => Object.is(x, e)), `${JSON.stringify(actual)} to contain ${JSON.stringify(e)}`),
    toHaveLength: (n) => check(actual?.length === n, `length ${actual?.length} to be ${n}`),
    toHaveProperty: (k) => check(hasPath(actual, k), `to have ${k}`),
  };
}
export const expect = (actual) => Object.assign(matchers(actual, false), { not: matchers(actual, true) });
