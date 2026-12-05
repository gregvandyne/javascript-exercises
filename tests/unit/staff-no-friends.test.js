// Staff never have friends or friends' chat (docs/decisions.md "Staff have no friends; school chat is off by default").
// Staff = the platform admin, and anyone who is or was a teacher or school admin (services/schools.js noFriendsAccount).
// Every friends and chat route is tried as staff and as a child, in both directions; then the life of an account
// (becomes staff, leaves, is put back as a student), a teacher's separate parent account, migration 0068's clean-up of
// old rows, and the school chat default (off) with the notice for schools that were using chat.
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1'; process.env.LOG_REQUESTS = '0';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteOnly } from './_backend.js';
const { migrate, now, uid, q } = await import('../../server/db.js');
const { createUser, startSession, getUser, OFFICIAL } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const friends = await import('../../server/services/friends.js');
const chat = await import('../../server/services/chat.js');
const team = await import('../../server/services/team.js');
const games = await import('../../server/services/games.js');
const { navBadges } = await import('../../server/services/badges.js');
const { tEn } = await import('../../server/i18n/index.js');
const { createApp } = await import('../../server/app.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const as = who => async (path, { method = 'GET', body } = {}) => {
  const headers = { cookie: await cookieFor(who.id) }; if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, location: r.headers.get('location') };
};
const fresh = async u => await getUser(u.id);
const friendRows = async id => await q.all('SELECT user_id, friend_id, status FROM friends WHERE user_id=? OR friend_id=?', id, id);
/** Rows written straight into the table: what an old database could hold, or a bug elsewhere could write. */
const forceFriends = async (a, b) => { for (const [x, y] of [[a, b], [b, a]]) await q.run("INSERT INTO friends(user_id, friend_id, status, created_at) VALUES (?,?,'accepted',?) ON CONFLICT(user_id, friend_id) DO UPDATE SET status=excluded.status, created_at=excluded.created_at", x.id, y.id, now()); };
const forceRequest = async (from, to) => await q.run("INSERT INTO friends(user_id, friend_id, status, created_at) VALUES (?,?,'pending',?) ON CONFLICT(user_id, friend_id) DO UPDATE SET status=excluded.status, created_at=excluded.created_at", from.id, to.id, now());
const forceMessage = async (from, to, body = 'hello there') => { const id = uid(14); await q.run("INSERT INTO chat_messages(id, from_id, to_id, body, kind, status, created_at) VALUES (?,?,?,?,'text','ok',?)", id, from.id, to.id, body, now()); return id; };
/** Unread messages from friends (the Oomba team's welcome and notices are another kind, and stay unread). */
const friendUnread = async id => (await q.get("SELECT COUNT(*) n FROM chat_messages WHERE to_id=? AND read_at IS NULL AND kind IN ('text','quick','game')", id)).n;
const mk = async n => await createUser({ username: n, password: 'secret123' });
const STAFF_TEXT = tEn('friends.staff.text');
/** A string as the pages print it (the apostrophe is escaped). */
const inPage = (text, s) => text.includes(s) || text.includes(s.replace(/'/g, '&#39;'));

const boss = await createUser({ username: 'PlatformBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Oak Hill Primary' })).school;
const head = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Mrs Head', role: 'admin' })).user;
const rivera = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Ms Rivera', role: 'teacher' })).user;
// A teacher made the way /trial makes one (routes/teacher-plan.js): an ordinary account, its own school, its admin.
const critic = await createUser({ username: 'MsCritic', password: 'a-long-password-1', displayName: 'Ms Critic' });
const criticSchool = (await S.createSchool(critic, { name: 'Critic Elementary' })).school;
await S.addMember(critic, criticSchool.id, critic.id, 'admin', { rosterName: 'Ms Critic' });
const cls = (await S.createClass(rivera, oak.id, { name: '4B' })).class;
const student = (await S.createSchoolAccount(rivera, oak.id, { rosterName: 'Ana Silva' })).user;
await S.addToClass(rivera, cls.id, student.id);
const kid = await mk('AmberFox'), kid2 = await mk('BlueOtter');
const STAFF = { 'platform admin': boss, 'school admin (school account)': head, 'teacher (school account)': rivera, 'trial teacher (own account)': critic };
const CHILDREN = { 'child (own account)': kid, 'student (school account)': student };

test('who is staff: the platform admin, school admins and teachers; never a child, a student or the Oomba team account', async () => {
  for (const [name, s] of Object.entries(STAFF)) assert.equal(await S.noFriendsAccount(await fresh(s)), true, name);
  for (const [name, c] of Object.entries(CHILDREN)) assert.equal(await S.noFriendsAccount(await fresh(c)), false, name);
  assert.equal(await S.noFriendsAccount(await team.teamUser()), false, 'the team account is not a person with friends, and its thread still works');
  assert.equal(await S.noFriendsAccount(null), false);
});

test('staff have no friend code: none stored, none shown, and none given by the API or the pages', async () => {
  for (const [name, s] of Object.entries(STAFF)) {
    await friends.closedToFriends(await fresh(s));   // the platform admin is made by the seed, not by addMember: first sight clears it
    assert.equal((await fresh(s)).friend_code, null, `${name}: no code in the database`);
    assert.equal(await friends.codeOf(await fresh(s)), null, name);
    const api = await as(s)('/api/friends');
    assert.equal(api.status, 403, name); assert.equal(api.json.error, STAFF_TEXT); assert.equal(api.json.code, 'staff'); assert.equal('friends' in api.json, false);
    const page = await as(s)('/friends');
    assert.equal(page.status, 200); assert.ok(inPage(page.text, tEn('friends.staff.title')), name);
    for (const gone of ['id="mycode"', 'id="copycode"', 'name="code"', 'data-act=']) assert.equal(page.text.includes(gone), false, `${name}: /friends has no ${gone}`);
    const me = await as(s)('/me');
    assert.equal(me.status, 200);
    assert.equal(/href="\/friends"/.test(me.text), false, `${name}: no Friends link on Me or in the nav`);
    assert.equal(me.text.includes('id="chat-toggle"'), false, `${name}: no chat switch`);
  }
  for (const [name, c] of Object.entries(CHILDREN)) {
    assert.match(await friends.codeOf(await fresh(c)), /^[A-Z0-9]{6}$/, name);
    assert.equal((await as(c)('/api/friends')).json.code, (await fresh(c)).friend_code, name);
    assert.ok((await as(c)('/friends')).text.includes('id="mycode"'), name);
    assert.ok(/href="\/friends"/.test((await as(c)('/me')).text), name);
  }
});

test('friend requests, staff to child: refused by the service and by POST /api/friends/add, and nothing is stored', async () => {
  for (const [sn, s] of Object.entries(STAFF)) for (const [cn, c] of Object.entries(CHILDREN)) {
    const r = await friends.addByCode(await fresh(s), (await fresh(c)).friend_code);
    assert.equal(r.ok, false, `${sn} -> ${cn}`); assert.equal(r.error, STAFF_TEXT);
    const h = await as(s)('/api/friends/add', { method: 'POST', body: { code: (await fresh(c)).friend_code } });
    assert.equal(h.status, 403, `${sn} -> ${cn}`); assert.equal(h.json.error, STAFF_TEXT);
    assert.deepEqual(await friendRows(s.id), [], `${sn} -> ${cn}: no row`);
    assert.equal((await friends.incoming(c.id)).length, 0, `${cn} sees no request from ${sn}`);
    assert.equal((await navBadges(await fresh(c))).requests, 0);
  }
});

test('friend requests, child to staff: a staff code (even one still stored) is "not found", word for word like a code nobody has', async () => {
  const nobody = await friends.addByCode(await fresh(kid), 'ZZZZZ9');
  for (const [sn, s] of Object.entries(STAFF)) for (const [cn, c] of Object.entries(CHILDREN)) {
    await q.run('UPDATE users SET friend_code=? WHERE id=?', `S${uid(8).replace(/[^A-Za-z0-9]/g, 'X').toUpperCase().slice(0, 5)}`, s.id);   // a code left over from before
    const code = (await fresh(s)).friend_code;
    const r = await friends.addByCode(await fresh(c), code);
    assert.equal(r.ok, false, `${cn} -> ${sn}`); assert.equal(r.error, nobody.error, 'the same words as an unknown code');
    await q.run('UPDATE users SET friend_code=? WHERE id=?', code, s.id);
    const h = await as(c)('/api/friends/add', { method: 'POST', body: { code } });
    assert.equal(h.status, 400); assert.equal(h.json.error, nobody.error);
    assert.deepEqual(await friendRows(s.id), [], `${cn} -> ${sn}: no row`);
    assert.equal((await fresh(s)).friend_code, null, 'the leftover code was taken away when the staff account was next seen');
  }
});

test('accept, decline, cancel, remove: a request row that should not exist can never be accepted, from either side', async () => {
  for (const [sn, s] of Object.entries(STAFF)) for (const [cn, c] of Object.entries(CHILDREN)) {
    // staff -> child request sitting in the table: the child cannot accept it (service and route); it is dropped
    await forceRequest(s, c);
    assert.equal(await friends.accept(await fresh(c), s.id), false, `${cn} accepting ${sn}`);
    assert.deepEqual(await friendRows(s.id), [], 'the bad request is dropped, never accepted');
    await forceRequest(s, c);
    assert.equal((await as(c)(`/api/friends/${s.id}/accept`, { method: 'POST', body: {} })).status, 404);
    assert.deepEqual((await friendRows(s.id)).filter(r => r.status === 'accepted'), []);
    // child -> staff request sitting in the table: the staff account cannot accept it; every friend route answers 403
    await q.run('DELETE FROM friends WHERE user_id=? OR friend_id=?', s.id, s.id);
    await forceRequest(c, s);
    assert.equal(await friends.accept(await fresh(s), c.id), false, `${sn} accepting ${cn}`);
    assert.deepEqual(await friendRows(s.id), [], 'and the row is gone');
    await forceRequest(c, s);
    for (const act of ['accept', 'decline', 'cancel', 'remove']) {
      const h = await as(s)(`/api/friends/${c.id}/${act}`, { method: 'POST', body: {} });
      assert.equal(h.status, 403, `${sn} ${act}`); assert.equal(h.json.error, STAFF_TEXT);
    }
    assert.deepEqual(await friendRows(s.id), [], 'a staff account seen holding friend rows has them ended');
    assert.equal(await friends.status(c.id, s.id), 'none'); assert.equal(await friends.status(s.id, c.id), 'none');
  }
  // children still do all four with each other
  assert.equal((await friends.addByCode(await fresh(kid), (await fresh(kid2)).friend_code)).state, 'sent');
  assert.equal((await as(kid2)(`/api/friends/${kid.id}/decline`, { method: 'POST', body: {} })).status, 200);
  await friends.addByCode(await fresh(kid), (await fresh(kid2)).friend_code);
  assert.equal((await as(kid)(`/api/friends/${kid2.id}/cancel`, { method: 'POST', body: {} })).status, 200);
  await friends.addByCode(await fresh(kid), (await fresh(kid2)).friend_code);
  assert.equal((await as(kid2)(`/api/friends/${kid.id}/accept`, { method: 'POST', body: {} })).status, 200);
  assert.equal(await friends.status(kid.id, kid2.id), 'friends');
});

test('chat: no staff account can chat with a child even when friend rows exist, on every chat route, both ways', async () => {
  await q.run('UPDATE users SET chat_enabled=1');
  await S.updateSchool(head, oak.id, { settings: { chat: 'classmates' } });
  assert.equal((await chat.canChat(await fresh(kid), await fresh(kid2))).ok, true, 'two children who are friends chat as before');
  for (const [sn, s] of Object.entries(STAFF)) for (const [cn, c] of Object.entries(CHILDREN)) {
    const label = `${sn} / ${cn}`;
    // The worst case: accepted rows both ways and old messages, as an old database could hold. canChat is asked without
    // going through a friends call first, so nothing has cleaned the rows up.
    await forceFriends(s, c); await forceMessage(s, c, 'old from staff'); await forceMessage(c, s, 'old from child');
    assert.equal((await chat.canChat(await fresh(s), await fresh(c))).code, 'staff', label);
    assert.equal((await chat.canChat(await fresh(c), await fresh(s))).code, 'missing', `${label}: to the child the staff account reads as not there`);
    for (const kind of ['text', 'quick']) {
      assert.equal((await chat.send(await fresh(s), await fresh(c), { kind, body: kind === 'quick' ? 'hi' : 'hello' })).ok, false, `${label} send ${kind}`);
      assert.equal((await chat.send(await fresh(c), await fresh(s), { kind, body: kind === 'quick' ? 'hi' : 'hello' })).ok, false, `${label} send ${kind} back`);
    }
    assert.deepEqual(await chat.thread(await fresh(s), await fresh(c)), [], `${label}: old messages are not shown to staff`);
    assert.deepEqual(await chat.thread(await fresh(c), await fresh(s)), [], `${label}: nor to the child`);
    assert.deepEqual(await chat.inbox(await fresh(s)), [], `${label}: staff inbox has no friends`);
    assert.equal((await chat.inbox(await fresh(c))).some(t => t.id === s.id), false, `${label}: nor does the child's inbox list the staff account`);
    // routes, staff side
    const sg = await as(s)(`/api/chat/${c.username}`);
    assert.equal(sg.status, 200); assert.equal(sg.json.can.ok, false); assert.equal(sg.json.can.code, 'staff'); assert.deepEqual(sg.json.messages, [], label);
    const sp = await as(s)(`/api/chat/${c.username}`, { method: 'POST', body: { kind: 'text', body: 'hello' } });
    assert.equal(sp.status, 400, label); assert.equal(sp.json.code, 'staff');
    for (const act of ['block', 'unblock']) assert.equal((await as(s)(`/api/chat/${c.username}/${act}`, { method: 'POST', body: {} })).status, 403, `${label} ${act}`);
    const sPage = await as(s)(`/chat/${c.username}`);
    assert.equal(sPage.status, 302, `${label}: no thread page`); assert.equal(sPage.location, '/chat');
    const sInbox = await as(s)('/api/chat');
    assert.equal(sInbox.json.threads.some(t => t.id === c.id), false, label);
    assert.equal((await as(s)('/chat')).text.includes(`data-thread="${c.username}"`), false, label);
    // routes, child side
    const cg = await as(c)(`/api/chat/${s.username}`);
    assert.equal(cg.json.can.ok, false); assert.equal(cg.json.can.code, 'missing'); assert.deepEqual(cg.json.messages, [], label);
    const cp = await as(c)(`/api/chat/${s.username}`, { method: 'POST', body: { kind: 'quick', body: 'hi' } });
    assert.equal(cp.status, 400, label); assert.equal(cp.json.code, 'missing');
    const cPage = await as(c)(`/chat/${s.username}`);
    assert.equal(cPage.status, 404, `${label}: the page is the 404 of a name nobody has`);
    assert.equal(cPage.text.includes('old from staff'), false, label); assert.equal(cPage.text.includes('id="composer"'), false, `${label}: no composer`);
    // the leftover rows go the next time the staff account is seen by a friends page or API
    await friends.closedToFriends(await fresh(s));
    assert.deepEqual(await friendRows(s.id), [], label);
    assert.equal((await chat.inbox(await fresh(c))).some(t => t.id === s.id), false, label);
    assert.equal(await friendUnread(c.id), 0, `${label}: no unread friend message left to light a badge`); assert.equal(await friendUnread(s.id), 0);
  }
  assert.equal((await q.get("SELECT COUNT(*) n FROM chat_messages WHERE body IN ('hello','hi') AND kind IN ('text','quick')")).n, 0, 'nothing was stored');
});

test('the Oomba team thread is untouched: staff still get and answer messages from Oomba', async () => {
  const tu = await team.teamUser();
  for (const [sn, s] of Object.entries(STAFF)) {
    await q.run("INSERT INTO chat_messages(id, from_id, to_id, body, kind, status, created_at) VALUES (?,?,?,?,'team','ok',?)", uid(14), tu.id, s.id, `A note for ${s.username}`, now());
    const g = await as(s)(`/api/chat/${OFFICIAL}`);
    assert.equal(g.status, 200, sn); assert.ok(g.json.messages.some(m => m.body.includes(`A note for ${s.username}`)), sn);
    const inbox = await as(s)('/chat');
    assert.ok(inbox.text.includes(`href="/chat/${OFFICIAL}"`), `${sn}: the team row is on /chat`);
    assert.equal(/href="\/friends"/.test(inbox.text), false, `${sn}: and no way to Friends`);
    assert.equal((await team.canReply(await fresh(s))).ok, true, sn);
  }
});

test('an account that becomes staff: its friendships, requests and code end at that moment (invite accepted, role changed, account made)', async () => {
  // 1. a staff invite accepted by someone's own account that already has a friend, a request out and a request in
  const joiner = await mk('NewTeacher1'), f1 = await mk('FriendOne'), f2 = await mk('FriendTwo'), f3 = await mk('FriendThree');
  await friends.addByCode(joiner, f1.friend_code); await friends.accept(f1, joiner.id);
  await friends.addByCode(joiner, f2.friend_code); await friends.addByCode(f3, joiner.friend_code);
  await forceMessage(f1, joiner, 'see you later');
  const g = await games.createGame(joiner.id, { title: 'Friends Only' });
  await q.run("UPDATE games SET status='published', visibility='friends', published_version_id='v1' WHERE id=?", g.id);
  assert.equal(await games.canView(f1, await games.getGame(g.id)), true, 'a friend can open a friends-only game');
  assert.equal((await friends.list(f1.id)).length, 1); assert.equal((await navBadges(joiner)).requests, 1); assert.equal(await friendUnread(joiner.id), 1);
  assert.ok((await S.inviteStaff(head, oak.id, joiner.id, 'teacher', { rosterName: 'Mr New' })).ok);
  assert.equal(await S.noFriendsAccount(await fresh(joiner)), false, 'an invite alone changes nothing');
  assert.equal((await friends.list(joiner.id)).length, 1);
  assert.ok((await S.answerInvite(await fresh(joiner), oak.id, true)).ok);
  assert.equal(await S.noFriendsAccount(await fresh(joiner)), true);
  assert.deepEqual(await friendRows(joiner.id), [], 'friend, request out and request in are all ended');
  assert.equal((await fresh(joiner)).friend_code, null);
  assert.equal((await friends.list(f1.id)).length, 0); assert.equal((await friends.outgoing(f3.id)).length, 0); assert.equal((await friends.incoming(f2.id)).length, 0);
  assert.equal((await navBadges(await fresh(joiner))).requests, 0, 'no request badge is left lit');
  assert.equal(await friendUnread(joiner.id), 0, "nor a friend's unread message (the team's welcome to a new teacher is the only unread one)");
  assert.equal(await games.canView(await fresh(f1), await games.getGame(g.id)), false);
  assert.equal((await friends.addByCode(f1, joiner.friend_code)).ok, false, 'the old code (printed, remembered) finds nobody');
  assert.ok(await q.get("SELECT 1 FROM audit_log WHERE action='friend.staff_closed' AND target=?", joiner.id), 'and it is in the audit log');
  // 2. a declined invite changes nothing
  const decliner = await mk('NotATeacher'); await friends.addByCode(decliner, f1.friend_code); await friends.accept(f1, decliner.id);
  await S.inviteStaff(head, oak.id, decliner.id, 'teacher'); await S.answerInvite(await fresh(decliner), oak.id, false);
  assert.equal(await S.noFriendsAccount(await fresh(decliner)), false); assert.equal((await friends.list(decliner.id)).length, 1); assert.match((await fresh(decliner)).friend_code, /^[A-Z0-9]{6}$/);
  // 3. a student whose role is changed to teacher
  const promoted = await mk('PromotedOne'); await S.addMember(head, oak.id, promoted.id, 'student');
  await friends.addByCode(promoted, f2.friend_code); await friends.accept(f2, promoted.id);
  assert.equal((await friends.list(promoted.id)).length, 1);
  assert.ok((await S.updateMember(head, oak.id, promoted.id, { role: 'teacher' })).ok);
  assert.deepEqual(await friendRows(promoted.id), []); assert.equal((await fresh(promoted)).friend_code, null);
  // 4. the platform admin adds someone as a school admin at once
  const appointed = await mk('AppointedOne'); await friends.addByCode(appointed, f3.friend_code); await friends.accept(f3, appointed.id);
  await S.addMember(boss, oak.id, appointed.id, 'admin');
  assert.deepEqual(await friendRows(appointed.id), []); assert.equal((await fresh(appointed)).friend_code, null);
  // 5. an account made platform admin outside these calls (the seed does this) is closed the first time it is seen
  const seeded = await mk('SeededAdmin'); await friends.addByCode(seeded, f1.friend_code); await friends.accept(f1, seeded.id);
  await q.run("UPDATE users SET role='admin' WHERE id=?", seeded.id);
  assert.equal((await chat.canChat(await fresh(seeded), await fresh(f1))).code, 'staff', 'chat is closed even before the rows are cleaned');
  assert.equal((await as(seeded)('/friends')).status, 200);
  assert.deepEqual(await friendRows(seeded.id), []); assert.equal((await fresh(seeded)).friend_code, null);
});

test('an account that stops being staff: a teacher who leaves stays closed; one marked "added by mistake" gets a NEW code and no old friends', async () => {
  const f = await mk('StillAKid');
  // leaves the school (removed by the school admin): still a known adult
  const left = await mk('LeavingTeacher'); await S.addMember(head, oak.id, left.id, 'teacher');
  assert.ok((await S.removeMember(head, oak.id, left.id)).ok);
  assert.equal(await S.isSchoolStaff(await fresh(left)), false, 'no longer staff of any school');
  assert.equal(await S.noFriendsAccount(await fresh(left)), true, 'but still closed to friends');
  assert.equal((await friends.addByCode(await fresh(left), f.friend_code)).error, STAFF_TEXT);
  assert.equal((await as(left)('/api/friends')).status, 403);
  assert.equal(await friends.codeOf(await fresh(left)), null);
  for (const p of ['/me', '/home', '/learn']) assert.equal(/href="\/friends"/.test((await as(left)(p)).text), false, `${p}: no Friends row for a former teacher`);
  assert.ok(/href="\/friends"/.test((await as(f)('/me')).text), 'a child keeps Friends (on Me)');
  // marked "added by mistake" by the school admin (a child added as staff): an ordinary account again
  const mistake = await mk('KidByMistake'); const oldCode = mistake.friend_code;
  await friends.addByCode(mistake, f.friend_code); await friends.accept(f, mistake.id);
  await S.addMember(head, oak.id, mistake.id, 'teacher');
  assert.deepEqual(await friendRows(mistake.id), []);
  // never by a role change: neither the service nor the route turns staff into a student in place
  assert.equal((await S.updateMember(head, oak.id, mistake.id, { role: 'student' })).code, 'badRole');
  assert.equal((await as(head)(`/api/schools/${oak.id}/members/${mistake.id}`, { method: 'POST', body: { role: 'student' } })).status, 400);
  assert.equal(await S.noFriendsAccount(await fresh(mistake)), true);
  assert.ok((await S.notStaff(head, oak.id, mistake.id)).ok);
  assert.equal(await S.noFriendsAccount(await fresh(mistake)), false);
  assert.deepEqual(await friendRows(mistake.id), [], 'old friendships do not come back');
  const api = await as(mistake)('/api/friends');
  assert.equal(api.status, 200); assert.match(api.json.code, /^[A-Z0-9]{6}$/); assert.notEqual(api.json.code, oldCode, 'a fresh code, never the old one');
  assert.equal((await fresh(mistake)).friend_code, api.json.code);
  assert.deepEqual(api.json.friends, []);
});

test('a teacher who is also a parent: the separate grown-up account keeps its grown-up connections, and still never reaches a child', async () => {
  const parent = await createUser({ username: 'RiveraAtHome', password: 'a-long-password-1', accountType: 'grownup' });
  const other = await createUser({ username: 'OtherParent', password: 'a-long-password-1', accountType: 'grownup' });
  assert.equal(await S.noFriendsAccount(parent), false, 'a grown-up account is never a school member');
  assert.equal((await S.addMember(head, oak.id, parent.id, 'teacher')).ok, false, 'and can never be made staff');
  assert.match(await friends.codeOf(parent), /^[A-Z0-9]{6}$/);
  assert.equal((await friends.addByCode(parent, other.friend_code)).state, 'sent'); assert.equal(await friends.accept(other, parent.id), true);
  assert.equal((await friends.list(parent.id)).length, 1);
  assert.equal((await friends.addByCode(parent, (await fresh(kid)).friend_code)).ok, false, 'grown-up to child: refused as before');
  assert.equal((await friends.addByCode(await fresh(kid), parent.friend_code)).ok, false);
  assert.equal((await friends.addByCode(await fresh(rivera), other.friend_code)).error, STAFF_TEXT, "the teacher's school account cannot connect with grown-ups either");
  assert.equal((await friends.addByCode(other, 'ZZZZZ9')).error, tEn('friends.api.codeNotFound'));
});

test('migration 0068: old friendships, requests and codes of staff are ended; children keep theirs; team messages stay unread', sqliteOnly('replays a SQLite migration'), async () => {
  const t1 = await mk('OldTeacher'), t2 = await mk('OldFormerTeacher'), c1 = await mk('OldKidOne'), c2 = await mk('OldKidTwo'), adm = await mk('OldAdmin');
  // Written the way an old database holds them: staff rows and friend rows side by side.
  await q.run("INSERT INTO school_members(school_id, user_id, role, roster_name, grade, status, joined_at) VALUES (?,?,'teacher','','','active',?)", oak.id, t1.id, now());
  await q.run("INSERT INTO school_members(school_id, user_id, role, roster_name, grade, status, joined_at, left_at) VALUES (?,?,'admin','','','left',?,?)", oak.id, t2.id, now(), now());
  await q.run("UPDATE users SET role='admin' WHERE id=?", adm.id);
  await forceFriends(t1, c1); await forceRequest(t1, c2); await forceRequest(c2, t2); await forceFriends(adm, c1); await forceFriends(t1, t2); await forceFriends(c1, c2);
  const m1 = await forceMessage(t1, c1), m2 = await forceMessage(c1, c2);
  const tm = uid(14); await q.run("INSERT INTO chat_messages(id, from_id, to_id, body, kind, status, created_at) VALUES (?,?,?,?,'team','ok',?)", tm, (await team.teamUser()).id, t1.id, 'Welcome', now());
  await q.run("DELETE FROM migrations WHERE name='0068_staff_no_friends_chat_off'"); migrate();
  for (const s of [t1, t2, adm]) { assert.deepEqual(await friendRows(s.id), [], s.username); assert.equal((await fresh(s)).friend_code, null, s.username); }
  assert.deepEqual((await friendRows(c1.id)).map(r => r.status), ['accepted', 'accepted'], 'the two children are still friends');
  assert.equal(await friends.status(c1.id, c2.id), 'friends');
  assert.match((await fresh(c1)).friend_code, /^[A-Z0-9]{6}$/);
  const readAt = async id => (await q.get('SELECT read_at FROM chat_messages WHERE id=?', id)).read_at;
  assert.ok(await readAt(m1), 'a friends message with a staff account no longer lights a badge');
  assert.equal(await readAt(m2), null, "children's messages are untouched");
  assert.equal(await readAt(tm), null, 'a team message to a teacher stays unread');
  assert.ok(await q.get('SELECT 1 FROM chat_messages WHERE id=?', m1), 'the message itself is kept (a report may need it)');
});

test('school chat is off by default: new schools, and the Settings tab says so; switching it on is a saved choice', async () => {
  assert.equal(S.DEFAULT_SETTINGS.chat, 'off');
  const sch = (await S.createSchool(boss, { name: 'Brand New School' })).school;
  assert.equal(S.settingsOf(sch).chat, 'off');
  const admin = (await S.createSchoolAccount(boss, sch.id, { rosterName: 'New Head', role: 'admin' })).user;
  const t = (await S.createSchoolAccount(admin, sch.id, { rosterName: 'New Teacher', role: 'teacher' })).user;
  const c = (await S.createClass(t, sch.id, { name: '3A' })).class;
  const a = (await S.createSchoolAccount(t, sch.id, { rosterName: 'A' })).user, b = (await S.createSchoolAccount(t, sch.id, { rosterName: 'B' })).user;
  await S.addToClass(t, c.id, a.id); await S.addToClass(t, c.id, b.id);
  assert.equal((await friends.addByCode(a, b.friend_code)).ok, true, 'classmates can still be friends'); await friends.accept(b, a.id);
  await q.run('UPDATE users SET chat_enabled=1 WHERE id IN (?,?)', a.id, b.id);
  assert.equal((await chat.canChat(await fresh(a), await fresh(b))).code, 'school_off_me', 'but they cannot chat until the school switches it on');
  assert.equal((await chat.send(await fresh(a), await fresh(b), { kind: 'quick', body: 'hi' })).ok, false);
  const page = await as(admin)(`/school/${sch.slug}?tab=settings`);
  assert.equal(page.status, 200);
  assert.match(page.text, /<option value="off" selected[^>]*>/, 'No chat is the selected option');
  assert.ok(inPage(page.text, tEn('school.settings.chatHintOff')), 'with the hint that it is the default');
  assert.equal(page.text.includes('id="chat-notice"'), false, 'a new school gets no notice');
  // a save that does not mention chat (the time zone box) leaves it off
  assert.ok((await S.updateSchool(admin, sch.id, { settings: { timeZone: 'Europe/London' } })).ok);
  assert.equal(S.settingsOf(await S.getSchool(sch.id)).chat, 'off');
  assert.equal('chat' in JSON.parse((await S.getSchool(sch.id)).settings), false, 'and stores no chat value: only a real choice is ever stored');
  assert.equal(JSON.parse((await S.getSchool(sch.id)).settings).timeZone, 'Europe/London');
  assert.ok((await S.updateSchool(admin, sch.id, { settings: { chat: 'classmates' } })).ok);
  assert.equal(JSON.parse((await S.getSchool(sch.id)).settings).chat, 'classmates');
  assert.ok((await S.updateSchool(admin, sch.id, { settings: { timeZone: 'Europe/Paris' } })).ok);
  assert.equal(S.settingsOf(await S.getSchool(sch.id)).chat, 'classmates', 'a later save about something else keeps the choice');
  assert.equal((await chat.canChat(await fresh(a), await fresh(b))).ok, true, 'the school chose classmates chat');
  assert.equal((await chat.canChat(await fresh(t), await fresh(a))).code, 'staff', 'which never includes its teachers');
});

test('migration 0068, schools: a stored "classmates" nobody chose becomes off (with a notice where chat was in use); a real choice is kept', sqliteOnly('replays a SQLite migration'), async () => {
  const mkSchool = async (name, settings) => { const s = (await S.createSchool(boss, { name })).school; await q.run('UPDATE schools SET settings=? WHERE id=?', JSON.stringify(settings), s.id); return s; };
  const save = async (s, chatValue, at) => await q.run("INSERT INTO audit_log(id, actor_id, action, target, details, created_at) VALUES (?,?,'school.update',?,?,?)", uid(), boss.id, s.id, JSON.stringify({ settings: { chat: chatValue, publishing: 'school' } }), at);
  const never = await mkSchool('Never Saved', {});
  // Saved its time zone once: the old code wrote every default into the row, chat:'classmates' included.
  const silent = await mkSchool('Saved Something Else', { teachersCreateClasses: true, allowOwnAccounts: true, chat: 'classmates', publishing: 'school', timeZone: 'Europe/Paris' });
  await save(silent, 'classmates', 1000);
  const using = await mkSchool('Chat In Use', { chat: 'classmates', publishing: 'public' });
  const off = await mkSchool('Chose Off', { chat: 'off', publishing: 'school' }); await save(off, 'off', 1000);
  const chose = await mkSchool('Chose Classmates', { chat: 'classmates', publishing: 'school' }); await save(chose, 'off', 1000); await save(chose, 'classmates', 2000);
  const wentBack = await mkSchool('Back To Off Then Row Edited', { chat: 'classmates' }); await save(wentBack, 'off', 1000); await save(wentBack, 'classmates', 2000); await save(wentBack, 'off', 3000);
  const usingAdmin = (await S.createSchoolAccount(boss, using.id, { rosterName: 'Head', role: 'admin' })).user;
  const u1 = (await S.createSchoolAccount(usingAdmin, using.id, { rosterName: 'U1' })).user, u2 = (await S.createSchoolAccount(usingAdmin, using.id, { rosterName: 'U2' })).user;
  await forceMessage(u1, u2, 'good game');
  await q.run("DELETE FROM migrations WHERE name='0068_staff_no_friends_chat_off'"); migrate();
  const stored = async s => JSON.parse((await S.getSchool(s.id)).settings);
  const st = async s => S.settingsOf(await S.getSchool(s.id));
  assert.equal((await st(never)).chat, 'off'); assert.equal((await st(never)).chatNotice, false);
  assert.equal((await st(silent)).chat, 'off', 'a default the old code wrote is not a choice'); assert.equal('chat' in (await stored(silent)), false);
  assert.equal((await st(silent)).chatNotice, false, 'nobody was chatting there: no notice');
  assert.equal((await stored(silent)).timeZone, 'Europe/Paris', 'its other settings are untouched'); assert.equal((await stored(using)).publishing, 'public');
  assert.equal((await st(using)).chat, 'off', 'the safer reading, even where chat was in use'); assert.equal((await st(using)).chatNotice, true, 'and that school is told');
  assert.equal((await st(off)).chat, 'off'); assert.equal((await st(off)).chatNotice, false);
  assert.equal((await st(chose)).chat, 'classmates', 'saved No chat and later classmates: its own choice, kept');
  assert.equal((await st(wentBack)).chat, 'off', 'the last save in the log was No chat');
  // the notice on the Settings tab and (short) on the school's other tabs, until an admin switches chat on or dismisses it
  const before = await as(usingAdmin)(`/school/${using.slug}?tab=settings`);
  assert.ok(before.text.includes('id="chat-notice"'), 'the school that was chatting sees the notice');
  assert.ok(inPage(before.text, tEn('school.settings.chatNotice')));
  assert.equal((await as(boss)(`/school/${silent.slug}?tab=settings`)).text.includes('id="chat-notice"'), false);
  const main = await as(usingAdmin)(`/school/${using.slug}`);
  assert.ok(main.text.includes('id="chat-off-notice"'), "the school's main page says so too"); assert.ok(inPage(main.text, tEn('school.settings.chatNoticeShort')));
  assert.ok(main.text.includes(`href="/school/${using.slug}?tab=settings#set-chat"`));
  assert.equal((await as(boss)(`/school/${silent.slug}`)).text.includes('id="chat-off-notice"'), false);
  // Saving something else (the form always sends the Chat box, still on "No chat") does not clear the notice
  const tz = await as(usingAdmin)(`/api/schools/${using.id}/settings`, { method: 'POST', body: { chat: 'off', timeZone: 'Europe/Paris' } });
  assert.equal(tz.status, 200); assert.equal((await st(using)).timeZone, 'Europe/Paris'); assert.equal((await st(using)).chat, 'off');
  assert.equal((await st(using)).chatNotice, true, 'a save that leaves chat off keeps the notice');
  assert.ok((await as(usingAdmin)(`/school/${using.slug}?tab=settings`)).text.includes('id="chat-notice"'));
  // "Keep chat off" dismisses it and changes nothing else
  const using2 = await mkSchool('Chat In Use Two', { chatNotice: true, publishing: 'public' });
  assert.ok((await as(boss)(`/school/${using2.slug}?tab=settings`)).text.includes('form="chat-notice-seen"'));
  assert.equal((await as(boss)(`/api/schools/${using2.id}/settings`, { method: 'POST', body: { chatNotice: 'seen' } })).status, 200);
  assert.equal((await st(using2)).chatNotice, false); assert.equal((await st(using2)).chat, 'off'); assert.equal((await stored(using2)).publishing, 'public');
  assert.equal('chat' in (await stored(using2)), false, 'dismissing stores no chat choice');
  assert.equal((await as(boss)(`/school/${using2.slug}`)).text.includes('id="chat-off-notice"'), false);
  const saved = await as(usingAdmin)(`/api/schools/${using.id}/settings`, { method: 'POST', body: { chat: 'classmates' } });
  assert.equal(saved.status, 200, saved.text.slice(0, 200));
  assert.equal((await st(using)).chat, 'classmates'); assert.equal((await st(using)).chatNotice, false);
  assert.equal((await as(usingAdmin)(`/school/${using.slug}?tab=settings`)).text.includes('id="chat-notice"'), false, 'gone once they have switched chat on');
  assert.equal((await as(usingAdmin)(`/school/${using.slug}`)).text.includes('id="chat-off-notice"'), false);
});

test('a child who accepts a staff invite: warned before Accept, and the school admin can put it right in the product ("Added by mistake")', async () => {
  const child = await mk('InvitedKid'), pal = await mk('InvitedKidPal');
  await friends.addByCode(child, pal.friend_code); await friends.accept(pal, child.id);
  const oldCode = child.friend_code;
  assert.ok((await S.inviteStaff(head, oak.id, child.id, 'teacher', { rosterName: 'Sam Real-Name' })).ok);
  // The prompt says what accepting costs, in the text and again as the Accept button's confirm question
  const warn = tEn('school.invite.warn');
  assert.match(warn, /no friends and no chat/); assert.match(warn, /friend code/);
  const prompt = await as(child)('/home');
  assert.ok(prompt.text.includes('id="my-invites"')); assert.ok(inPage(prompt.text, warn));
  assert.match(prompt.text, new RegExp(`data-api="/api/staff-invites/${oak.id}/accept" data-confirm="[^"]+"`));
  // The child accepts all the same: friends and code go at once
  assert.equal((await as(child)(`/api/staff-invites/${oak.id}/accept`, { method: 'POST', body: {} })).status, 200);
  assert.equal(await S.noFriendsAccount(await fresh(child)), true); assert.deepEqual(await friendRows(child.id), []); assert.equal((await as(child)('/api/friends')).status, 403);
  // Only this school's admin (or the platform admin) can undo it: not a teacher, not another school's admin, not the person
  const api = `/api/schools/${oak.id}/members/${child.id}/not-staff`;
  for (const [who, u] of Object.entries({ teacher: rivera, 'another school\'s admin': critic, 'the person': child, 'a child': pal })) {
    assert.equal((await as(u)(api, { method: 'POST', body: {} })).status, 404, who);
    assert.equal(await S.noFriendsAccount(await fresh(child)), true, who);
  }
  assert.equal((await as(head)(`/api/schools/${oak.id}/members/${head.id}/not-staff`, { method: 'POST', body: {} })).status, 400, 'never yourself');
  assert.equal((await as(head)(`/api/schools/${oak.id}/members/${rivera.id}/not-staff`, { method: 'POST', body: {} })).status, 400, 'never an account the school made as staff');
  assert.equal(await S.noFriendsAccount(await fresh(rivera)), true); assert.ok(await S.membership(oak.id, rivera.id));
  assert.equal((await as(head)(`/api/schools/${oak.id}/members/${student.id}/not-staff`, { method: 'POST', body: {} })).status, 404, 'a student is not staff');
  // The People tab offers it on the person's row
  const people = await as(head)(`/school/${oak.slug}?tab=people`);
  assert.ok(people.text.includes(`data-api="${api}"`), 'the button is on the People tab');
  assert.equal(people.text.includes(`/members/${rivera.id}/not-staff`), false, 'not for school-made staff accounts');
  const done = await as(head)(api, { method: 'POST', body: {} });
  assert.equal(done.status, 200, done.text.slice(0, 200));
  assert.equal(await S.noFriendsAccount(await fresh(child)), false); assert.equal(await S.membership(oak.id, child.id), null);
  assert.equal(await q.get('SELECT 1 FROM school_members WHERE school_id=? AND user_id=?', oak.id, child.id), undefined, "the school's staff record of the child (real name included) is gone");
  assert.ok(await q.get("SELECT 1 FROM audit_log WHERE action='school.member_not_staff' AND target=?", oak.id));
  const mine = await as(child)('/api/friends');
  assert.equal(mine.status, 200); assert.match(mine.json.code, /^[A-Z0-9]{6}$/); assert.notEqual(mine.json.code, oldCode); assert.deepEqual(mine.json.friends, []);
  assert.equal((await friends.addByCode(await fresh(pal), mine.json.code)).state, 'sent', 'and can make friends again');
  assert.equal(await friends.accept(await fresh(child), pal.id), true);
  assert.equal((await chat.canChat(await fresh(child), await fresh(pal))).ok, true);

  // The admin had already REMOVED the child before knowing about the button: the child is listed under "Removed staff"
  const child2 = await mk('InvitedKidTwo');
  await S.inviteStaff(head, oak.id, child2.id, 'teacher'); assert.equal((await as(child2)(`/api/staff-invites/${oak.id}/accept`, { method: 'POST', body: {} })).status, 200);
  assert.equal((await as(head)(`/api/schools/${oak.id}/members/${child2.id}/remove`, { method: 'POST', body: {} })).status, 200);
  assert.equal(await S.noFriendsAccount(await fresh(child2)), true, 'removing alone does not undo it');
  const after = await as(head)(`/school/${oak.slug}?tab=people`);
  assert.ok(after.text.includes('id="former-staff"')); assert.ok(after.text.includes(`data-api="/api/schools/${oak.id}/members/${child2.id}/not-staff"`));
  assert.equal(after.text.includes(`/members/${child.id}/not-staff`), false, 'the first child is no longer listed anywhere');
  assert.equal((await as(boss)(`/api/schools/${oak.id}/members/${child2.id}/not-staff`, { method: 'POST', body: {} })).status, 200, 'the platform admin can do it too');
  assert.equal(await S.noFriendsAccount(await fresh(child2)), false);
  assert.equal((await as(head)(`/school/${oak.slug}?tab=people`)).text.includes(`/members/${child2.id}/not-staff`), false);
  // Staff somewhere else as well: still a staff account
  const two = await mk('TwoSchools'); await S.addMember(boss, oak.id, two.id, 'teacher'); await S.addMember(critic, criticSchool.id, two.id, 'teacher');
  const r = await S.notStaff(head, oak.id, two.id); assert.ok(r.ok); assert.equal(r.stillStaff, true); assert.equal(await S.noFriendsAccount(await fresh(two)), true);
});

test('a former teacher never becomes a student by a join request or by being added again: only "Added by mistake" ends staff status', async () => {
  const ex = await mk('ExTeacher'), child = await mk('CuriousKid');
  await S.addMember(head, oak.id, ex.id, 'teacher', { rosterName: 'Mr Ex' });
  assert.ok((await S.removeMember(head, oak.id, ex.id)).ok);
  assert.equal((await S.addMember(rivera, oak.id, ex.id, 'student')).code, 'wasStaff');
  await q.run("INSERT INTO join_requests(id, class_id, user_id, status, created_at) VALUES (?,?,?,'pending',?)", 'jr-ex-teacher', cls.id, ex.id, now());
  const svc = await S.approveRequest(rivera, 'jr-ex-teacher'); assert.equal(svc.ok, false); assert.equal(svc.code, 'wasStaff');
  const http = await as(rivera)('/api/join-requests/jr-ex-teacher/approve', { method: 'POST', body: { rosterName: 'Mr Ex' } });
  assert.equal(http.status, 400); assert.equal(http.json.error, tEn('school.errors.wasStaff'));
  assert.equal((await q.get("SELECT status FROM join_requests WHERE id='jr-ex-teacher'")).status, 'pending');
  assert.equal((await q.get('SELECT role, status FROM school_members WHERE school_id=? AND user_id=?', oak.id, ex.id)).role, 'teacher');
  assert.equal(await S.noFriendsAccount(await fresh(ex)), true); assert.equal(await friends.codeOf(await fresh(ex)), null);
  assert.equal((await friends.addByCode(await fresh(ex), child.friend_code)).error, STAFF_TEXT);
  // back as staff is still allowed (re-hired)
  assert.ok((await S.addMember(head, oak.id, ex.id, 'teacher')).ok);
});

test('a staff account that still holds rows (made the platform admin straight in the database): children never see it, and the seed ends the rows', async () => {
  const promoted = await mk('PromotedRaw'), a = await mk('SeesNothingA'), b = await mk('SeesNothingB'), c = await mk('SeesNothingC');
  await friends.addByCode(promoted, a.friend_code);                                        // pending: promoted -> a
  await friends.addByCode(promoted, b.friend_code); await friends.accept(b, promoted.id);         // friends with b
  await friends.addByCode(c, promoted.friend_code);                                         // pending: c -> promoted
  await q.run("UPDATE users SET role='admin' WHERE id=?", promoted.id);                     // no clean-up ran
  assert.equal((await friendRows(promoted.id)).length, 4, 'the rows are still there');
  assert.deepEqual(await friends.incoming(a.id), []); assert.equal(await friends.incomingCount(a.id), 0); assert.equal((await navBadges(await fresh(a))).requests, 0, 'no badge for a request nobody can see');
  assert.deepEqual(await friends.list(b.id), []); assert.equal(await friends.count(b.id), 0);
  assert.deepEqual(await friends.outgoing(c.id), []);
  assert.equal((await friendRows(promoted.id)).length, 4, 'and reading the lists was not what hid them');
  const page = await as(a)('/friends'); assert.equal(page.status, 200); assert.equal(page.text.includes('PromotedRaw'), false);
  assert.deepEqual((await as(b)('/api/friends')).json.friends, []);
  // the seed promotes the configured admin username: its rows end there and then
  const { config } = await import('../../server/config.js');
  const { seedAdmin } = await import('../../scripts/seed.js');
  const named = await createUser({ username: config.adminUsername, password: 'a-long-password-2' });
  await q.run("UPDATE users SET role='player', friend_code='SEED01' WHERE id=?", named.id);
  await forceFriends(named, a); await forceRequest(named, c);
  await seedAdmin();
  assert.equal((await fresh(named)).role, 'admin'); assert.deepEqual(await friendRows(named.id), []); assert.equal((await fresh(named)).friend_code, null);
});

test('a staff account has no chat page for a child: /chat/<staff> is the same 404 as a name nobody has', async () => {
  for (const [sn, s] of Object.entries(STAFF)) {
    await forceFriends(s, kid);
    const r = await as(kid)(`/chat/${s.username}`), none = await as(kid)('/chat/NoSuchPlayer99');
    assert.equal(r.status, 404, sn); assert.equal(none.status, 404);
    assert.equal(r.text.includes('class="threadhead"'), false, `${sn}: no thread header (it carried the display name and @username)`);
    assert.equal(r.text.includes(`href="/u/${s.username}"`), false, sn);
    const strip = (t, name) => t.split(name).join('~');   // the two 404 pages differ only by the address they echo
    assert.equal(strip(r.text, s.username).length, strip(none.text, 'NoSuchPlayer99').length, `${sn}: the same page as a name nobody has`);
    assert.equal(r.text.includes('id="msgs"'), false);
    await q.run('DELETE FROM friends WHERE user_id=? OR friend_id=?', s.id, s.id);
  }
  assert.equal((await as(kid)(`/chat/${OFFICIAL}`)).status, 200, 'the Oomba team thread is still there');
});
