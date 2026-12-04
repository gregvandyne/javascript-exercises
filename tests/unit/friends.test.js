// Friends: add by code, accept/decline/cancel, can't add self, unfriend removes both rows, no name search.
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1'; process.env.LOG_REQUESTS = '0';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
const { qa } = await import('../../server/db.js');
const { createUser, createGuest, startSession } = await import('../../server/auth.js');
const friends = await import('../../server/services/friends.js');
const { createApp } = await import('../../server/app.js');

const mk = async n => await createUser({ username: n, password: 'secret123' });
const rows = async (a, b) => await qa.all('SELECT user_id, friend_id, status FROM friends WHERE (user_id=? AND friend_id=?) OR (user_id=? AND friend_id=?) ORDER BY user_id', a, b, b, a);
async function cookieFor(userId) { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, userId); return c; }

let server, base;
before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

test('add by code (case-insensitive, spaces ignored), then accept makes two accepted rows', async () => {
  const a = await mk('AmberFox'), b = await mk('BlueOtter');
  const messy = ' ' + b.friend_code.slice(0, 3).toLowerCase() + ' ' + b.friend_code.slice(3) + ' ';
  const r = await friends.addByCode(a, messy);
  assert.equal(r.ok, true); assert.equal(r.state, 'sent');
  assert.deepEqual((await rows(a.id, b.id)).map(x => x.status), ['pending']);
  assert.equal((await friends.incoming(b.id)).length, 1); assert.equal((await friends.outgoing(a.id)).length, 1);
  assert.equal(await friends.accept(b, a.id), true);
  const rs = await rows(a.id, b.id);
  assert.equal(rs.length, 2); assert.ok(rs.every(x => x.status === 'accepted'));
  assert.equal(await friends.status(a.id, b.id), 'friends');
  assert.equal((await friends.addByCode(a, b.friend_code)).state, 'already');
});

test('if they already asked me, adding their code accepts', async () => {
  const a = await mk('CometA'), b = await mk('CometB');
  await friends.addByCode(a, b.friend_code);
  const r = await friends.addByCode(b, a.friend_code);
  assert.equal(r.state, 'accepted');
  assert.equal((await rows(a.id, b.id)).filter(x => x.status === 'accepted').length, 2);
});

test('decline and cancel remove the pending row', async () => {
  const a = await mk('DeclA'), b = await mk('DeclB'), c = await mk('DeclC');
  await friends.addByCode(a, b.friend_code);
  assert.equal(await friends.decline(b, a.id), true);
  assert.equal((await rows(a.id, b.id)).length, 0);
  await friends.addByCode(a, c.friend_code);
  assert.equal(await friends.cancel(a, c.id), true);
  assert.equal((await rows(a.id, c.id)).length, 0);
  assert.equal(await friends.accept(b, a.id), false, 'nothing to accept');
});

test("can't add yourself, bad codes, guests, banned", async () => {
  const a = await mk('SelfyOne');
  assert.equal((await friends.addByCode(a, a.friend_code)).ok, false);
  assert.match((await friends.addByCode(a, a.friend_code)).error, /your own code/);
  assert.equal((await friends.addByCode(a, 'ABC')).ok, false);
  assert.equal((await friends.addByCode(a, '')).ok, false);
  assert.equal((await friends.addByCode(a, 'ZZZZZZ')).ok, false);
  const g = await createGuest();
  assert.equal((await friends.addByCode(g, a.friend_code)).ok, false, 'guests cannot add');
  assert.equal((await friends.addByCode(a, g.friend_code)).ok, false, 'cannot add a guest');
  const banned = await mk('BannedBob'); await qa.run('UPDATE users SET banned=1 WHERE id=?', banned.id);
  assert.equal((await friends.addByCode(a, banned.friend_code)).ok, false);
});

test('unfriend removes both rows', async () => {
  const a = await mk('UnfA'), b = await mk('UnfB');
  await friends.addByCode(a, b.friend_code); await friends.accept(b, a.id);
  assert.equal((await rows(a.id, b.id)).length, 2);
  assert.equal(await friends.unfriend(b, a.id), true);
  assert.equal((await rows(a.id, b.id)).length, 0);
  assert.equal((await friends.list(a.id)).length, 0);
});

test('HTTP: add, accept, remove; guests are refused', async () => {
  const a = await mk('HttpA'), b = await mk('HttpB');
  const post = async (u, path, body = {}) => fetch(base + path, { method: 'POST', headers: { cookie: await cookieFor(u.id), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let r = await post(a, '/api/friends/add', { code: b.friend_code.toLowerCase() });
  assert.equal(r.status, 200); assert.equal((await r.json()).state, 'sent');
  r = await post(b, `/api/friends/${a.id}/accept`); assert.equal(r.status, 200);
  const list = await (await fetch(base + '/api/friends', { headers: { cookie: await cookieFor(a.id) } })).json();
  assert.deepEqual(list.friends.map(f => f.username), ['HttpB']);
  r = await post(a, '/api/friends/add', { code: a.friend_code }); assert.equal(r.status, 400);
  r = await post(a, `/api/friends/${b.id}/remove`); assert.equal(r.status, 200);
  assert.equal((await rows(a.id, b.id)).length, 0);
  const g = await createGuest();
  r = await post(g, '/api/friends/add', { code: a.friend_code }); assert.equal(r.status, 403);
  const page = await (await fetch(base + '/friends', { headers: { cookie: await cookieFor(g.id) } })).text();
  assert.match(page, /Make a free account to add friends/);
  const mine = await (await fetch(base + '/friends', { headers: { cookie: await cookieFor(a.id) } })).text();
  assert.ok(mine.includes(a.friend_code), 'friends page shows my code');
});

test('there is no way to search people by name', async () => {
  const a = await mk('SearchMe');
  const ck = await cookieFor(a.id);
  for (const p of ['/api/friends/search?q=Sea', '/api/users?q=Sea', '/api/users/search?q=Sea', '/api/people?q=Sea', '/api/friends/find?username=SearchMe']) {
    const r = await fetch(base + p, { headers: { cookie: ck } });
    assert.equal(r.status, 404, p);
  }
  const r = await fetch(base + '/api/friends/add', { method: 'POST', headers: { cookie: ck, 'content-type': 'application/json' }, body: JSON.stringify({ username: 'HttpA' }) });
  assert.equal(r.status, 400, 'adding by name is not possible');
});
