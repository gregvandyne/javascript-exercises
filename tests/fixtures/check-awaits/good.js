// check-awaits fixture: every async database call here is awaited (tests/unit/check-awaits.test.js). Never run.
import { q, tx as transaction } from '../../../server/db.js';

export async function a(id) {
  const row = await q.get('SELECT * FROM users WHERE id=?', id);
  const rows = cond(id) ? await q.all('SELECT 1') : [];
  await q.run('UPDATE users SET last_seen=? WHERE id=?', Date.now(), id);
  const [x, y] = await Promise.all([q.get('SELECT 1'), q.get('SELECT 2')]);
  const all = await Promise.all(ids().map(i => q.get('SELECT ?', i)));
  await (row ? q.run('DELETE FROM t') : null);
  const s = `not a call: q.run('x') ${'q.get(1)'}`; // inside strings and templates
  // q.run('in a comment')
  /* transaction(() => 1) */
  const re = /q.run\(/g;
  use(x, y, rows, all, s, re);
  return transaction(async () => {
    await q.run('INSERT INTO t VALUES (?)', 1);
    await transaction(async () => { await q.run('INSERT INTO t VALUES (?)', 2); });
    return (await q.get('SELECT 1')).x;
  });
}
export const b = id => q.get('SELECT ?', id);
export function c(id) { return id ? q.get('SELECT ?', id) : q.get('SELECT 0'); }
export async function* d() { yield q.all('SELECT 1'); }
export function e() {
  q.run('DELETE FROM t'); // check-awaits: ignore (a fixture for the ignore comment)
}
export async function f() {
  return Promise.allSettled([q.run('DELETE FROM a'), transaction(async () => 1)]);
}
export async function g(questions) {
  const q2 = questions.q; // an unrelated name
  return q2.get('x');
}
function cond() { return true; }
function ids() { return [1, 2]; }
function use() {}
