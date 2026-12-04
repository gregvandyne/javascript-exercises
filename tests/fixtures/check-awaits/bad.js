// check-awaits fixture: each line marked BAD has an unawaited async database call (tests/unit/check-awaits.test.js).
const { q, tx } = await import('../../../server/db.js');

export async function a(id) {
  q.run('DELETE FROM t WHERE id=?', id); // BAD a statement
  const row = q.get('SELECT 1'); // BAD assigned
  if (q.get('SELECT 1')) return; // BAD in an if
  tx(async () => { await q.run('DELETE FROM t'); }); // BAD a transaction as a statement
  console.log(q.all('SELECT 1')); // BAD passed to a function
  const x = await foo() || q.get('SELECT 1'); // BAD await covers only foo()
  const s = `${q.get('SELECT 1')}`; // BAD in a template
  const o = { v: q.get('SELECT 1') }; // BAD in an object
  const list = [q.get('SELECT 1')]; // BAD in an array nobody awaits
  await foo(), q.run('DELETE FROM t'); // BAD after a comma
  await foo()
  q.run('DELETE FROM t') // BAD a new statement without a semicolon
  return [row, x, s, o, list];
}
async function foo() { return 1; }
