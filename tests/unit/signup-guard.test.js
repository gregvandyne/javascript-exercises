// Sign-up bot checks (services/signup-guard.js; docs/decisions.md "Sign-up: bot checks (4 Dec 2026)"): every sign-up
// form carries a signed token and a honeypot; a sign-up with no token, a forged or stale one, one sent too fast after
// the page was made, or the honeypot filled is refused with "reload the page" and logged; a person who waits a few
// seconds signs up as before. Turned on here (SIGNUP_GUARD=1): it is on by default only in production.
process.env.SIGNUP_GUARD = '1';
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const G = await import('../../server/services/signup-guard.js');
const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const { HOST_URL } = await import('../../server/routes/quick-live.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();   // the grown-up and trial sign-ups are behind the paid-plan pages

test('the token: signed, at least 3 seconds old, at most a day; the honeypot empty', () => {
  const now = Date.now();
  assert.equal(G.botReason({ sg: G.formToken(now - 5000) }, now), null);
  assert.equal(G.botReason({ sg: G.formToken(now - 1000) }, now), 'fast');
  assert.equal(G.botReason({ sg: G.formToken(now - G.MAX_MS - 1000) }, now), 'token');
  assert.equal(G.botReason({}, now), 'token');
  const [at, sig] = G.formToken(now - 5000).split('.');
  assert.equal(G.botReason({ sg: `${Number(at) - 1}.${sig}` }, now), 'token', 'a changed time breaks the signature');
  assert.equal(G.botReason({ sg: `${at}.${'A'.repeat(32)}` }, now), 'token');
  assert.equal(G.botReason({ sg: G.formToken(now - 5000), website: 'http://spam.example' }, now), 'honeypot');
  assert.equal(G.botReason({ sg: G.formToken(now - 5000), website: '   ' }, now), null);
});

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const post = (path, body) => { resetLimits(); return fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify(body), redirect: 'manual' }); };
const tokenOf = html => (/name="sg" value="([^"]+)"/.exec(html) || [])[1];

test('every sign-up form carries the token and the honeypot', async () => {
  for (const path of ['/signup/kid', '/signup/teacher', '/signup/parent', HOST_URL]) {
    const r = await fetch(base + path, { redirect: 'manual' });
    assert.equal(r.status, 200, path);
    const page = await r.text();
    assert.ok(tokenOf(page), `${path}: the token`);
    assert.match(page, /class="sr-hp" aria-hidden="true"><label for="[\w-]+">Website<\/label><input id="[\w-]+" name="website" tabindex="-1"/, `${path}: the honeypot`);
  }
});

test('a kid\'s sign-up: refused with no token, too fast, or the honeypot filled; a person a few seconds later gets in', async () => {
  const body = { username: 'GuardKid1', password: 'secret123' };
  let r = await post('/api/auth/signup', body);
  assert.equal(r.status, 400); assert.match((await r.json()).error, /reload the page/);
  r = await post('/api/auth/signup', { ...body, sg: G.formToken() });
  assert.equal(r.status, 400, 'too fast');
  r = await post('/api/auth/signup', { ...body, sg: G.formToken(Date.now() - 5000), website: 'x' });
  assert.equal(r.status, 400, 'the honeypot');
  assert.equal(await auth.getUserByName('GuardKid1'), null, 'no account made');
  r = await post('/api/auth/signup', { ...body, sg: G.formToken(Date.now() - 5000) });
  assert.equal(r.status, 200, await r.text());
  assert.ok(await auth.getUserByName('GuardKid1'));
});

test('the grown-up, teacher, host and old trial sign-ups refuse a request with no token', async () => {
  for (const path of ['/api/grown-ups/signup', '/api/onboarding/teacher', '/api/teachers/host-signup', '/api/trial/signup']) {
    const r = await post(path, { username: 'GuardAdult1', password: 'a-long-password-1', confirm: 'a-long-password-1', adult: '1', name: 'Ms Guard', email: 'g@example.com' });
    assert.equal(r.status, 400, path);
    assert.match((await r.json()).error, /reload the page/, path);
  }
});
