// Array callbacks that await (docs/plans/zero-downtime-deploys.md PR 2d). `list.filter(fn)` with an async fn keeps
// every item (a Promise is truthy) and `list.forEach(fn)` doesn't wait: when a callback starts awaiting the database,
// the call becomes one of these (the PR 2c/2d codemod did it; new code does the same). Each runs the callback on one
// item at a time, in order, like the array method it replaces, so side effects keep their order. `map` uses Promise.all
// instead, except where the callback writes (mapAsync, race audit PR 2e): one transaction's writes run one at a time on
// its connection, and writes outside one keep their order.
/** list.map(fn) with an async fn that writes: one item at a time, in order. */
export async function mapAsync(list, fn) { const out = []; let i = 0; for (const x of list) out.push(await fn(x, i++, list)); return out; }
export async function forEachAsync(list, fn) { let i = 0; for (const x of list) await fn(x, i++, list); }
export async function filterAsync(list, fn) { const out = []; let i = 0; for (const x of list) if (await fn(x, i++, list)) out.push(x); return out; }
export async function someAsync(list, fn) { let i = 0; for (const x of list) if (await fn(x, i++, list)) return true; return false; }
export async function everyAsync(list, fn) { let i = 0; for (const x of list) if (!(await fn(x, i++, list))) return false; return true; }
export async function findAsync(list, fn) { let i = 0; for (const x of list) if (await fn(x, i++, list)) return x; return undefined; }
export async function findIndexAsync(list, fn) { let i = 0; for (const x of list) { if (await fn(x, i, list)) return i; i++; } return -1; }
export async function flatMapAsync(list, fn) { const out = []; let i = 0; for (const x of list) { const r = await fn(x, i++, list); if (Array.isArray(r)) out.push(...r); else out.push(r); } return out; }
/** list.reduce(fn[, init]) with an async fn. */
export async function reduceAsync(list, fn, ...init) {
  const arr = Array.from(list);
  if (!init.length && !arr.length) throw new TypeError('Reduce of empty array with no initial value');
  let acc = init.length ? init[0] : arr[0];
  for (let i = init.length ? 0 : 1; i < arr.length; i++) acc = await fn(acc, arr[i], i, arr);
  return acc;
}
