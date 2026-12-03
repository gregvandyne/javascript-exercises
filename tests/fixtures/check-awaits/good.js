// check-awaits fixture: every async database call here is awaited (tests/unit/check-awaits.test.js). Never run.
import { qa, txa as transaction } from '../../../server/db.js';

export async function a(id) {
  const row = await qa.get('SELECT * FROM users WHERE id=?', id);
  const rows = cond(id) ? await qa.all('SELECT 1') : [];
  await qa.run('UPDATE users SET last_seen=? WHERE id=?', Date.now(), id);
  const [x, y] = await Promise.all([qa.get('SELECT 1'), qa.get('SELECT 2')]);
  const all = await Promise.all(ids().map(i => qa.get('SELECT ?', i)));
  await (row ? qa.run('DELETE FROM t') : null);
  const s = `not a call: qa.run('x') ${'qa.get(1)'}`; // inside strings and templates
  // qa.run('in a comment')
  /* transaction(() => 1) */
  const re = /qa.run\(/g;
  use(x, y, rows, all, s, re);
  return transaction(async () => {
    await qa.run('INSERT INTO t VALUES (?)', 1);
    await transaction(async () => { await qa.run('INSERT INTO t VALUES (?)', 2); });
    return (await qa.get('SELECT 1')).x;
  });
}
export const b = id => qa.get('SELECT ?', id);
export function c(id) { return id ? qa.get('SELECT ?', id) : qa.get('SELECT 0'); }
export async function* d() { yield qa.all('SELECT 1'); }
export function e() {
  qa.run('DELETE FROM t'); // check-awaits: ignore (a fixture for the ignore comment)
}
export async function f() {
  return Promise.allSettled([qa.run('DELETE FROM a'), transaction(async () => 1)]);
}
export async function g(questions) {
  const qa2 = questions.qa; // an unrelated name
  return qa2.get('x');
}
function cond() { return true; }
function ids() { return [1, 2]; }
function use() {}
