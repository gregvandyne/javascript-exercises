// Who may host, which games each audience may run, who may join and how names show (services/classlive-access.js).
import { reset, LS, q, S, games, config, teacher, teacher2, cls, cls2, mia, leo, zed, kid, mum, boss, questRace, publish, liveHtml, official, qa } from './_live.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const A = await import('../../server/services/classlive-access.js');

test.beforeEach(() => reset());

test('hosts: staff, grown-ups and the platform admin; never kids, students or guests', async () => {
  assert.equal(await A.canHost(teacher), true); assert.equal(await A.canHost(mum), true); assert.equal(await A.canHost(boss), true);
  assert.equal(await A.canHost(kid), false); assert.equal(await A.canHost(mia), false); assert.equal(await A.canHost(null), false);
  assert.equal(await A.canHost({ ...teacher, is_guest: 1 }), false);
});

test('audience x game: open rooms run official and public games only; class rooms games that reach the class', async () => {
  const pub = await publish(kid, liveHtml(), { visibility: 'public', title: 'Pub' });
  const priv = await publish(teacher, liveHtml(), { visibility: 'private', title: 'Priv' });
  const fam = await publish(mum, liveHtml(), { visibility: 'family', title: 'Fam' });
  const friends = await publish(kid, liveHtml(), { visibility: 'friends', title: 'Fr' });
  const forClass = await publish(teacher, liveHtml(), { visibility: 'class', title: 'Cl' });
  await qa.run('INSERT INTO game_classes(game_id, class_id, added_at) VALUES (?,?,?)', forClass.id, cls.id, Date.now());
  const school = await publish(teacher2, liveHtml(), { visibility: 'school', title: 'Sch' });
  assert.equal((await A.hostable(teacher, questRace, 'open')).ok, true, 'official');
  assert.equal(await A.isOfficial(questRace), true); assert.equal(await A.isOfficial(pub), false);
  assert.equal((await A.hostable(teacher, pub, 'open')).ok, true, 'public, reviewed');
  for (const g of [priv, fam, friends, forClass, school]) assert.equal((await A.hostable(teacher, g, 'open')).ok, false, `${g.title} in an open room`);
  assert.equal((await A.hostable(teacher, forClass, 'class', { classId: cls.id })).ok, true);
  assert.equal((await A.hostable(teacher2, forClass, 'class', { classId: cls2.id })).ok, false, 'not shared with that class');
  assert.equal((await A.hostable(teacher, school, 'class', { classId: cls.id })).ok, true, 'a school game in a class of that school');
  assert.equal((await A.hostable(teacher, priv, 'class', { classId: cls.id })).code, 'notShared', "the host's own private game is not for students");
  await qa.run("UPDATE games SET hidden_reason='reports' WHERE id=?", pub.id);
  assert.equal((await A.hostable(teacher, await games.getGame(pub.id), 'open')).code, 'notPublished', 'a hidden game');
  const draft = await games.createGame(teacher.id, { title: 'Draft' });
  assert.equal((await A.hostable(teacher, await games.getGame(draft.id), 'class', { classId: cls.id })).code, 'notPublished');
});

test('every seat must see the game: guests only public ones; a game hidden later stops reaching players', async () => {
  const pub = await publish(kid, liveHtml(), { visibility: 'public', title: 'Pub2' });
  const s = { gameId: pub.id, official: false };
  assert.equal(await A.seatCanView(s, null), true);
  await qa.run("UPDATE games SET visibility='friends' WHERE id=?", pub.id);
  assert.equal(await A.seatCanView(s, null), false);
  assert.equal(await A.seatCanView({ gameId: questRace.id, official: true }, null), true);
});

test('joining: class rooms need a signed-in active student of that class; open rooms take anyone; family rooms members', async () => {
  const sClass = { audience: 'class', classId: cls.id, host: { userId: teacher.id } };
  assert.deepEqual(await A.joinCheck(sClass, null), { ok: false, code: 'signIn' });
  assert.deepEqual(await A.joinCheck(sClass, kid), { ok: false, code: 'notMember' });
  assert.deepEqual(await A.joinCheck(sClass, zed), { ok: false, code: 'notMember' });
  assert.deepEqual(await A.joinCheck(sClass, teacher), { ok: false, code: 'notMember' }, 'a teacher is not a student');
  assert.deepEqual(await A.joinCheck(sClass, mia), { ok: true, kind: 'student' });
  assert.deepEqual(await A.joinCheck(sClass, { ...mia, is_guest: 1 }), { ok: false, code: 'signIn' });
  const sOpen = { audience: 'open' };
  assert.deepEqual(await A.joinCheck(sOpen, null), { ok: true, kind: 'guest' });
  assert.deepEqual(await A.joinCheck(sOpen, kid), { ok: true, kind: 'account' });
  const sFam = { audience: 'family', host: { userId: mum.id } };
  assert.equal((await A.joinCheck(sFam, null)).code, 'signIn');
  assert.equal((await A.joinCheck(sFam, kid)).code, 'notMember');
  await qa.run("INSERT INTO families(id, owner_id, created_at) VALUES ('fam1', ?, ?)", mum.id, Date.now());
  await qa.run("INSERT INTO family_children(family_id, child_id, status, requested_at, linked_at) VALUES ('fam1', ?, 'linked', ?, 1)", kid.id, Date.now());
  assert.deepEqual(await A.joinCheck(sFam, kid), { ok: true, kind: 'member' });
});

test('names: account names only in a class room hosted by a teacher of that class; nicknames everywhere else', async () => {
  assert.equal(await A.nameMode(teacher, 'class', cls.id), 'accounts');
  assert.equal(await A.nameMode(teacher2, 'class', cls.id), 'nicknames');
  assert.equal(await A.nameMode(teacher, 'open', null), 'nicknames');
  assert.equal(await A.nameMode(mum, 'family', null), 'nicknames');
});

test('player caps: LIVE_MAX_PLAYERS, and 30 for a grown-up\'s open room', async () => {
  assert.equal(await A.maxPlayersFor(teacher, 'open', null), config.liveMaxPlayers);
  assert.equal(await A.maxPlayersFor(teacher, 'open', 12), 12);
  assert.equal(await A.maxPlayersFor(teacher, 'open', 500), config.liveMaxPlayers);
  assert.equal(await A.maxPlayersFor(mum, 'open', 60), 30);
  assert.equal(await A.maxPlayersFor(mum, 'family', 60), Math.min(60, config.liveMaxPlayers));
  void official; void leo; void S; void LS;
});
