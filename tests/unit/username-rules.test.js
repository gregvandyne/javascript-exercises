// Usernames: no junk names, and "Pick a name for me" (docs/decisions.md "Usernames: no junk names (4 Dec 2026)").
// services/textfilter.js junkName refuses a name with fewer than 2 letters, one character 4 or more times in a row, or
// the same 1-3 characters over and over, with its own message; short real names (Anna, Bob, Leo) still pass. services/name-ideas.js offers
// free made-up names that pass every rule, through GET /api/names/ideas, on the kids' sign-up forms.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { cleanName, junkName } = await import('../../server/services/textfilter.js');
const { nameIdea, nameIdeas } = await import('../../server/services/name-ideas.js');
const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');

test('junk names are refused, each with its own reason', () => {
  for (const v of ['111', '2024', '_9_', 'a1234', 'x_1']) assert.equal(junkName(v), 'letters', v);
  for (const v of ['xxxxxxxxxxxxxxx', 'aaaab', 'Bo0000', 'zzZZ9', 'ab____cd']) assert.equal(junkName(v), 'repeats', v);
  for (const v of ['qqq', 'QqQ', 'xyxyxy', 'abcabcabc', 'lololo']) assert.equal(junkName(v), 'variety', v);
});

test('short and ordinary names still pass', () => {
  for (const v of ['Leo', 'Ana1', 'Max7', 'Jo_22', 'Bobby', 'Anna', 'Bob', 'Ada', 'Eve', 'Otto', 'abab', 'Zoe', 'Mr_Lane', 'cool_cat', 'BraveOtter42', 'Sky2024', 'Kitty333']) {
    assert.equal(junkName(v), null, v);
    assert.equal(cleanName(v, undefined, { realNames: true }).ok, true, v);
  }
});

test('cleanName says why, in plain words, for new names and renames alike', () => {
  assert.equal(cleanName('111').error, 'Use at least 2 letters in your name.');
  assert.equal(cleanName('xxxxxxxxxxxxxxx').error, 'Try fewer of the same letter or number in a row.');
  assert.equal(cleanName('qqq').error, 'Try a name that isn\'t the same few letters over and over.');
  assert.equal(cleanName('qqq', undefined, { realNames: true }).ok, false, 'grown-ups and staff too');
  assert.equal(cleanName('ab').error, 'Use 3 to 16 letters, numbers or underscores.', 'the old rules come first');
});

test('name ideas: made-up, at most 16 characters, passing every rule, free and different', async () => {
  for (let i = 0; i < 300; i++) {
    const v = nameIdea();
    assert.ok(v.length <= 16 && /^[A-Za-z]+\d\d$/.test(v), v);
    assert.equal(cleanName(v).ok, true, v);
  }
  const taken = await auth.createUser({ username: 'TakenIdea', password: 'a-long-password-1' });
  const ideas = await nameIdeas(3);
  assert.equal(ideas.length, 3);
  assert.equal(new Set(ideas.map(x => x.toLowerCase())).size, 3);
  assert.ok(!ideas.includes(taken.username));
});

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

test('GET /api/names/ideas needs no account; the kid\'s sign-up form has the button', async () => {
  resetLimits();
  const r = await fetch(`${base}/api/names/ideas`);
  assert.equal(r.status, 200);
  const { names } = await r.json();
  assert.equal(names.length, 3);
  for (const n of names) assert.equal(cleanName(n).ok, true);
  const page = await (await fetch(`${base}/signup/kid`)).text();
  assert.match(page, /data-name-idea="username" hidden>🎲 Pick a name for me/);
});

test('signing up with a junk name is refused on the name field', async () => {
  resetLimits();
  const r = await fetch(`${base}/api/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ username: 'qqq', password: 'secret123' }) });
  assert.equal(r.status, 400);
  const d = await r.json();
  assert.equal(d.field, 'username'); assert.match(d.error, /same few letters/);
});
