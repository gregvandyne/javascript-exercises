// check-awaits fixture: each line marked BAD has an unawaited async database call (tests/unit/check-awaits.test.js).
const { qa, txa } = await import('../../../server/db.js');

export async function a(id) {
  qa.run('DELETE FROM t WHERE id=?', id); // BAD a statement
  const row = qa.get('SELECT 1'); // BAD assigned
  if (qa.get('SELECT 1')) return; // BAD in an if
  txa(async () => { await qa.run('DELETE FROM t'); }); // BAD a transaction as a statement
  console.log(qa.all('SELECT 1')); // BAD passed to a function
  const x = await foo() || qa.get('SELECT 1'); // BAD await covers only foo()
  const s = `${qa.get('SELECT 1')}`; // BAD in a template
  const o = { v: qa.get('SELECT 1') }; // BAD in an object
  const list = [qa.get('SELECT 1')]; // BAD in an array nobody awaits
  await foo(), qa.run('DELETE FROM t'); // BAD after a comma
  await foo()
  qa.run('DELETE FROM t') // BAD a new statement without a semicolon
  return [row, x, s, o, list];
}
async function foo() { return 1; }
