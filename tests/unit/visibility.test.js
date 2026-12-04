// canView is the single visibility rule: private, friends-only, public, status and report auto-hide.
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1'; process.env.LOG_REQUESTS = '0';
process.env.PUBLIC_GAMES = '1';   // public games (off on the site by default: tests/unit/play-topics-private.test.js)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
const { qa } = await import('../../server/db.js');
const { createUser, createGuest, startSession } = await import('../../server/auth.js');
const games = await import('../../server/services/games.js');
const friends = await import('../../server/services/friends.js');
const { createApp } = await import('../../server/app.js');

const mk = async (n, role) => await createUser({ username: n, password: 'secret123', role });
async function mkGame(owner, visibility, status = 'published') {
  const g = await games.createGame(owner.id, { title: `${visibility} game ${Math.random().toString(36).slice(2, 6)}` });
  const v = await games.addVersion(g.id, '<div>hi</div><script>1</script>', { createdBy: owner.id, safetyStatus: 'pass' });
  await qa.run('UPDATE games SET visibility=?, status=?, published_version_id=? WHERE id=?', visibility, status, status === 'published' ? v.id : null, g.id);
  return await games.getGame(g.id);
}
async function cookieFor(userId) { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, userId); return c; }
const owner = await mk('OwnerOlly'), friend = await mk('FriendFin'), stranger = await mk('StrangerSam'), pending = await mk('PendingPip'), admin = await mk('AdminAda', 'admin');
await friends.addByCode(owner, friend.friend_code); await friends.accept(friend, owner.id);
await friends.addByCode(pending, owner.friend_code); // pending only, never accepted

let server, base;
before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

test('private: owner and admin only (not friends, not strangers, not visitors)', async () => {
  const g = await mkGame(owner, 'private');
  assert.equal(await games.canView(owner, g), true);
  assert.equal(await games.canView(admin, g), true);
  assert.equal(await games.canView(friend, g), false);
  assert.equal(await games.canView(stranger, g), false);
  assert.equal(await games.canView(null, g), false);
});

test('friends-only: accepted friends yes; strangers, pending friends and visitors no', async () => {
  const g = await mkGame(owner, 'friends');
  assert.equal(await games.canView(friend, g), true);
  assert.equal(await games.canView(owner, g), true);
  assert.equal(await games.canView(admin, g), true);
  assert.equal(await games.canView(stranger, g), false);
  assert.equal(await games.canView(pending, g), false);
  assert.equal(await games.canView(null, g), false);
  assert.equal(await games.canView(await createGuest(), g), false);
  // listings agree with canView
  const ids = async u => (await games.listVisible(u, { ownerId: owner.id, limit: 100 })).map(x => x.id);
  assert.ok((await ids(friend)).includes(g.id)); assert.ok(!(await ids(stranger)).includes(g.id)); assert.ok(!(await ids(pending)).includes(g.id));
  // unfriending removes access
  await friends.unfriend(friend, owner.id);
  assert.equal(await games.canView(friend, g), false);
  await friends.addByCode(owner, friend.friend_code); await friends.accept(friend, owner.id);
});

test('public: everyone, but only while published and not hidden', async () => {
  const g = await mkGame(owner, 'public');
  for (const u of [null, stranger, friend, await createGuest()]) assert.equal(await games.canView(u, g), true);
  for (const st of ['draft', 'in_review', 'rejected', 'suspended']) {
    await qa.run('UPDATE games SET status=? WHERE id=?', st, g.id);
    const gg = await games.getGame(g.id);
    assert.equal(await games.canView(stranger, gg), false, st);
    assert.equal(await games.canView(owner, gg), true, `owner still sees ${st}`);
    assert.equal(await games.canView(admin, gg), true, `admin still sees ${st}`);
  }
  await qa.run("UPDATE games SET status='published', hidden_reason='reports' WHERE id=?", g.id);
  assert.equal(await games.canView(stranger, await games.getGame(g.id)), false);
  assert.equal(await games.canView(owner, await games.getGame(g.id)), true);
});

test('three reports auto-hide a public game (HTTP), admin restore brings it back', async () => {
  const g = await mkGame(owner, 'public');
  const reporters = [await mk('RepOne'), await mk('RepTwo'), await mk('RepThree')];
  for (const [i, r] of reporters.entries()) {
    const res = await fetch(`${base}/api/games/${g.id}/report`, { method: 'POST', headers: { cookie: await cookieFor(r.id), 'content-type': 'application/json' }, body: JSON.stringify({ reason: 'scary' }) });
    assert.equal(res.status, 200);
    assert.equal((await games.getGame(g.id)).hidden_reason, i < 2 ? '' : 'reports');
  }
  assert.equal(await games.canView(stranger, await games.getGame(g.id)), false);
  assert.equal((await fetch(`${base}/g/${g.slug}`)).status, 404);
  const res = await fetch(`${base}/api/admin/games/${g.id}/restore`, { method: 'POST', headers: { cookie: await cookieFor(admin.id), 'content-type': 'application/json' }, body: '{}' });
  assert.equal(res.status, 200);
  assert.equal(await games.canView(stranger, await games.getGame(g.id)), true);
  assert.equal((await qa.get("SELECT COUNT(*) n FROM reports WHERE game_id=? AND status='open'", g.id)).n, 0);
});

test('favorites: ❤️ games show on Home, Me and /favorites, newest first; games that go private or get deleted drop off', async () => {
  const kid = await mk('FavFiona');
  const a = await mkGame(owner, 'public'), b = await mkGame(owner, 'public'), c = await mkGame(owner, 'public');
  await games.toggleLike(a.id, kid.id); await qa.run('UPDATE likes SET created_at=1 WHERE game_id=? AND user_id=?', a.id, kid.id);
  await games.toggleLike(b.id, kid.id); await games.toggleLike(c.id, kid.id);
  assert.deepEqual((await games.favorites(kid, kid.id)).map(g => g.id).sort(), [a.id, b.id, c.id].sort());
  assert.equal((await games.favorites(kid, kid.id)).at(-1).id, a.id, 'oldest favorite last');
  await qa.run("UPDATE games SET visibility='private' WHERE id=?", b.id);
  await games.deleteGame(c.id);
  assert.deepEqual((await games.favorites(kid, kid.id)).map(g => g.id), [a.id]);
  const cookie = await cookieFor(kid.id);
  const get = p => fetch(base + p, { headers: { cookie }, redirect: 'manual' });
  let r = await get('/favorites'); assert.equal(r.status, 200); let h = await r.text();
  assert.match(h, new RegExp(`href="/g/${a.slug}"`)); assert.doesNotMatch(h, new RegExp(`/g/${b.slug}"`));
  r = await get('/learn'); h = await r.text(); assert.match(h, /id="favorites-h"/); assert.match(h, /href="\/favorites"/);
  r = await get('/me'); h = await r.text(); assert.match(h, /href="\/favorites"/);
  // nobody's favorites without signing in; an empty list says how to add one
  r = await fetch(base + '/favorites', { redirect: 'manual' }); assert.equal(r.status, 302); assert.match(r.headers.get('location'), /^\/login/);
  const none = await mk('FavNone'); r = await fetch(base + '/favorites', { headers: { cookie: await cookieFor(none.id) } }); assert.match(await r.text(), /No favorites yet/);
  r = await fetch(base + '/', { headers: { cookie: await cookieFor(none.id) } }); assert.doesNotMatch(await r.text(), /id="favorites-h"/);
});

// ---- Security fixes from the audit ----
test('report auto-hide ignores guest reports and the owner; needs enough distinct real reporters', async () => {
  const g = await mkGame(owner, 'public');
  const report = async who => fetch(`${base}/api/games/${g.id}/report`, { method: 'POST', headers: { cookie: await cookieFor(who.id), 'content-type': 'application/json' }, body: JSON.stringify({ reason: 'mean' }) });
  // owner + 3 guests report: must NOT hide (owner excluded, guests excluded)
  return (async () => {
    await report(owner);
    for (let i = 0; i < 3; i++) { const guest = await createGuest(); await report(guest); }
    assert.equal((await games.getGame(g.id)).hidden_reason, '', 'guest/owner reports do not auto-hide');
    // three real distinct players reporting does hide it
    for (let i = 0; i < 3; i++) await report(await mk('Reporter' + i + Math.random().toString(36).slice(2, 5)));
    assert.equal((await games.getGame(g.id)).hidden_reason, 'reports', 'enough real reporters auto-hide');
  })();
});
test('a score needs a recorded play for that player and game', async () => {
  const g = await mkGame(owner, 'public');
  const player = await mk('ScoreKid' + Math.random().toString(36).slice(2, 5));
  const score = async n => fetch(`${base}/api/games/${g.id}/score`, { method: 'POST', headers: { cookie: await cookieFor(player.id), 'content-type': 'application/json' }, body: JSON.stringify({ score: n }) });
  const r1 = await score(1000); assert.equal(r1.status, 400, 'no play recorded yet -> rejected');
  await games.recordPlay(g.id, player.id);
  const r2 = await score(1000); assert.equal(r2.status, 200, 'after opening the game the score counts');
});
test('frame token is bound to its viewer: another account (or none) cannot replay it', async () => {
  const g = await mkGame(owner, 'public');
  const other = await mk('OtherO' + Math.random().toString(36).slice(2, 5));
  const page = await (await fetch(`${base}/play/${g.slug}`, { headers: { cookie: await cookieFor(owner.id) } })).text();
  const m = page.match(/\/frame\/([A-Za-z0-9_.\-]+)/);
  assert.ok(m, 'play page has a frame token');
  const url = `${base}/frame/${m[1]}`;
  assert.equal((await fetch(url, { headers: { cookie: await cookieFor(owner.id) } })).status, 200, 'the minter can load it');
  assert.equal((await fetch(url, { headers: { cookie: await cookieFor(other.id) } })).status, 403, 'another account cannot');
  assert.equal((await fetch(url)).status, 403, 'and neither can an anonymous request');
  // The refusal shows inside the game frame (a reload the frame starts itself has no cookie): the site's own pages may
  // frame it, so the player reads "link expired" instead of the browser's "refused to connect".
  for (const r of [await fetch(url), await fetch(`${base}/frame/nonsense`)]) {
    assert.equal(r.status, 403); assert.equal(r.headers.get('x-frame-options'), null);
    assert.match(r.headers.get('content-security-policy'), /^sandbox; default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'$/);
    assert.match(await r.text(), /expired/);
  }
});
