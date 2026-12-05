// Schools: who can do what, school accounts, class codes and join requests (with matching to a school account),
// moves between classes, and the school rules on the game site (friends, chat, sharing, photos).
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1'; process.env.LOG_REQUESTS = '0';
process.env.PUBLIC_GAMES = '1';   // public games (off on the site by default: tests/unit/play-topics-private.test.js)
import test from 'node:test';
import assert from 'node:assert/strict';
const { q } = await import('../../server/db.js');
const { createUser, createGuest, startSession, getUser, verifyPassword } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const friends = await import('../../server/services/friends.js');
const chat = await import('../../server/services/chat.js');
const photos = await import('../../server/services/photos.js');
const { publish } = await import('../../server/services/publish.js');
const { parseNames } = await import('../../server/routes/schools.js');
const { createApp } = await import('../../server/app.js');

let server, base;
// keepAliveTimeout 0: bcrypt-heavy steps can hold the event loop past the default 5 s idle timer, which would then close a
// kept-alive socket just as the next fetch reuses it (ECONNRESET, "fetch failed"), as in class-sharing.test.js.
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const as = who => async (path, { method = 'GET', body } = {}) => {
  const headers = { cookie: await cookieFor(who.id) }; if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, location: r.headers.get('location') };
};

const boss = await createUser({ username: 'PlatformBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Oak Hill Primary' })).school;
const elm = (await S.createSchool(boss, { name: 'Elm Street School' })).school;
const head = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Mrs Head', role: 'admin' })).user;
const rivera = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Ms Rivera', role: 'teacher' })).user;
const chen = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Mr Chen', role: 'teacher' })).user;
const elmTeacher = (await S.createSchoolAccount(boss, elm.id, { rosterName: 'Elm Teacher', role: 'teacher' })).user;

test('school accounts: kid-safe usernames, word passwords, real names only on the roster', async () => {
  const r = await S.createSchoolAccount(rivera, oak.id, { rosterName: 'Ana Silva', grade: '4' });
  assert.ok(r.ok); assert.match(r.username, /^[A-Z][a-z]+[A-Z][a-z]+\d{2}$/); assert.match(r.password, /^[a-z]+-[a-z]+-[a-z]+-\d{2}$/);
  assert.equal(r.user.display_name, r.username, 'the real name never becomes the public name');
  assert.equal(r.user.managed_school, oak.id);
  assert.ok(verifyPassword(await getUser(r.user.id), r.password));
  assert.equal((await S.membership(oak.id, r.user.id)).roster_name, 'Ana Silva');
  assert.deepEqual(parseNames('Ana Silva\nBen, Chloe;  Dan  \n\n'), ['Ana Silva', 'Ben', 'Chloe', 'Dan']);
});

test('permissions: platform admin, school admin, teachers (own classes only), students, other schools', async () => {
  const c = (await S.createClass(rivera, oak.id, { name: '4B Maths', grade: '4' })).class;
  assert.ok(await S.teaches(rivera, c.id), 'the creator teaches the class');
  assert.ok(await S.canManageClass(rivera, c)); assert.ok(await S.canManageClass(head, c)); assert.ok(await S.canManageClass(boss, c));
  assert.equal(await S.canManageClass(chen, c), false, 'another teacher of the same school cannot run it');
  assert.equal(await S.canManageClass(elmTeacher, c), false);
  assert.ok(await S.canManageSchool(head, oak.id)); assert.equal(await S.canManageSchool(rivera, oak.id), false); assert.equal(await S.canManageSchool(head, elm.id), false);
  assert.ok(await S.canCreateClass(rivera, oak.id));
  await S.updateSchool(head, oak.id, { settings: { teachersCreateClasses: false } });
  assert.equal(await S.canCreateClass(rivera, oak.id), false); assert.ok(await S.canCreateClass(head, oak.id));
  await S.updateSchool(head, oak.id, { settings: { teachersCreateClasses: true } });
  const st = (await S.createSchoolAccount(rivera, oak.id, { rosterName: 'Kid One' })).user;
  await S.addToClass(rivera, c.id, st.id);
  assert.ok(await S.canViewClass(st, c)); assert.equal(await S.canManageClass(st, c), false);
  assert.ok(await S.canManageStudent(rivera, oak.id, st.id)); assert.equal(await S.canManageStudent(chen, oak.id, st.id), false);
  // a removed teacher loses the class even if a class_members row lingers
  await S.removeMember(head, oak.id, chen.id); assert.equal(await S.roleIn(chen, oak.id), null);
  assert.equal((await S.addMember(head, oak.id, elmTeacher.id, 'teacher')).code, 'otherSchoolAccount', 'school accounts stay in their school');
  assert.equal((await getUser(chen.id)).banned, 1, 'a school account removed from its school is switched off');
});

test('moving classes keeps history; deleting only empty classes; archive hides from students', async () => {
  const a = (await S.createClass(rivera, oak.id, { name: 'Year 4 Science' })).class, bcls = (await S.createClass(rivera, oak.id, { name: 'Year 5 Science' })).class;
  const kid = (await S.createSchoolAccount(rivera, oak.id, { rosterName: 'Mover' })).user;
  await S.addToClass(rivera, a.id, kid.id);
  assert.ok((await S.moveStudent(rivera, a.id, bcls.id, kid.id)).ok);
  assert.equal(await S.classMember(a.id, kid.id), null); assert.ok(await S.classMember(bcls.id, kid.id));
  assert.equal((await q.get('SELECT status FROM class_members WHERE class_id=? AND user_id=?', a.id, kid.id)).status, 'left', 'old class keeps the record');
  assert.equal((await S.moveStudent(rivera, bcls.id, (await S.createClass(elmTeacher, elm.id, { name: 'Elm' })).class.id, kid.id)).code, 'otherSchool');
  assert.equal((await S.deleteClass(rivera, a.id)).code, 'classHasStudents');
  const empty = (await S.createClass(rivera, oak.id, { name: 'Empty' })).class; assert.ok((await S.deleteClass(rivera, empty.id)).ok);
  await S.archiveClass(rivera, bcls.id); assert.equal(await S.canViewClass(kid, await S.getClass(bcls.id)), false); assert.ok(await S.canManageClass(rivera, await S.getClass(bcls.id)));
});

test('own accounts join with a code: teacher approves, real name stays private; matching merges the school account', async () => {
  const c = (await S.createClass(rivera, oak.id, { name: '4C Reading' })).class;
  const kid = await createUser({ username: 'RocketKid', password: 'secret123' });
  assert.equal((await S.requestJoin(await createGuest(), c.join_code)).code, 'noAccount');
  assert.equal((await S.requestJoin(kid, 'NOPE00')).code, 'badCode');
  assert.equal((await S.requestJoin(kid, c.join_code.toLowerCase().split('').join(' '))).state, 'pending', 'codes forgive case and spaces');
  assert.equal((await S.requestJoin(kid, c.join_code)).state, 'pending', 'asking twice is harmless');
  assert.equal(await S.classMember(c.id, kid.id), null, 'nobody walks in without approval');
  const placeholder = await S.createSchoolAccount(rivera, oak.id, { rosterName: 'Rocket Real' });
  await S.addToClass(rivera, c.id, placeholder.user.id);
  const req = (await S.pendingRequests(c.id))[0];
  assert.ok((await S.approveRequest(rivera, req.id, { sameAs: placeholder.user.id })).ok);
  assert.ok(await S.classMember(c.id, kid.id)); assert.equal((await S.membership(oak.id, kid.id)).roster_name, 'Rocket Real');
  assert.equal((await getUser(kid.id)).display_name, 'RocketKid', 'public name unchanged');
  assert.equal((await getUser(kid.id)).managed_school, '', 'still their own account');
  assert.equal((await getUser(placeholder.user.id)).banned, 1); assert.equal(await S.classMember(c.id, placeholder.user.id), null);
  // now a school member: other classes of the school are joined straight away
  const c2 = (await S.createClass(rivera, oak.id, { name: '4C Art' })).class;
  assert.equal((await S.requestJoin(kid, c2.join_code)).state, 'joined');
  // schools can require school accounts only
  await S.updateSchool(boss, elm.id, { settings: { allowOwnAccounts: false } });
  const e = (await S.createClass(elmTeacher, elm.id, { name: 'Elm 1' })).class;
  assert.equal((await S.requestJoin(await createUser({ username: 'OtherKid', password: 'secret123' }), e.join_code)).code, 'ownAccountsOff');
  // a school account cannot join another school's class
  assert.equal((await S.requestJoin(placeholder.user.id && (await S.createSchoolAccount(rivera, oak.id, { rosterName: 'X' })).user, e.join_code)).code, 'otherSchoolAccount');
});

test('game-site rules: school accounts befriend classmates only, chat can be off, sharing stays in school, classmates see photos', async () => {
  const c = (await S.createClass(rivera, oak.id, { name: 'Rules class' })).class;
  const a = (await S.createSchoolAccount(rivera, oak.id, { rosterName: 'A' })).user, b2 = (await S.createSchoolAccount(rivera, oak.id, { rosterName: 'B' })).user;
  const outsider = await createUser({ username: 'Outsider', password: 'secret123' });
  await S.addToClass(rivera, c.id, a.id); await S.addToClass(rivera, c.id, b2.id);
  assert.equal((await friends.addByCode(a, outsider.friend_code)).ok, false);
  assert.equal((await friends.addByCode(outsider, a.friend_code)).ok, false, 'both directions');
  assert.ok((await friends.addByCode(a, b2.friend_code)).ok); await friends.accept(b2, a.id);
  await q.run('UPDATE users SET chat_enabled=1 WHERE id IN (?,?)', a.id, b2.id);
  assert.equal(S.settingsOf(await S.getSchool(oak.id)).chat, 'off', 'chat is off until the school switches it on');
  assert.equal((await chat.canChat(a, b2)).code, 'school_off_me');
  await S.updateSchool(head, oak.id, { settings: { chat: 'classmates' } });
  assert.ok((await chat.canChat(a, b2)).ok);
  await S.updateSchool(head, oak.id, { settings: { chat: 'off' } });
  assert.equal((await chat.canChat(a, b2)).code, 'school_off_me');
  await S.updateSchool(head, oak.id, { settings: { chat: 'classmates' } });
  // sharing
  assert.deepEqual(await S.sharingOptions(a), ['private', 'friends', 'class', 'school'], 'in a class: My class too (narrower than the school)');
  assert.deepEqual(await S.sharingOptions(outsider), ['private', 'friends', 'public']);
  const g = await games.createGame(a.id, { title: 'Class Game' });
  await games.addVersion(g.id, '<title>x</title><p>hi</p><script>1</script>', { createdBy: a.id, safetyStatus: 'pass' });
  assert.equal((await publish(a, g.id, 'public')).ok, false, 'no public games for school accounts by default');
  assert.ok((await publish(a, g.id, 'school')).ok);
  const live = await games.getGame(g.id);
  assert.ok(await games.canView(rivera, live), 'schoolmates can play'); assert.equal(await games.canView(outsider, live), false); assert.equal(await games.canView(null, live), false);
  assert.ok((await games.listVisible(b2, { limit: 200 })).some(x => x.id === g.id)); assert.ok(!(await games.listVisible(outsider, { limit: 200 })).some(x => x.id === g.id));
  await S.updateSchool(head, oak.id, { settings: { publishing: 'public' } });
  assert.ok((await S.sharingOptions(a)).includes('public'));
  // photos
  await q.run('UPDATE users SET photo_at=1 WHERE id=?', a.id);
  assert.ok(await photos.canSeePhoto(b2, await getUser(a.id))); assert.ok(await photos.canSeePhoto(rivera, await getUser(a.id))); assert.equal(await photos.canSeePhoto(outsider, await getUser(a.id)), false);
});

test('pages: school console for admins, teacher pages for teachers, student class page, join over HTTP, 404 for others', async () => {
  const c = (await S.createClass(rivera, oak.id, { name: 'Web Class', grade: '4' })).class;
  const kid = await createUser({ username: 'WebKid', password: 'secret123' });
  let r = await as(head)(`/school/${oak.slug}`); assert.equal(r.status, 200); assert.match(r.text, /Web Class/);
  for (const tab of ['people', 'settings']) assert.equal((await as(head)(`/school/${oak.slug}?tab=${tab}`)).status, 200);
  assert.equal((await as(rivera)(`/school/${oak.slug}`)).status, 404, 'teachers are not school admins');
  assert.equal((await as(kid)(`/school/${oak.slug}`)).status, 404);
  assert.equal((await as(boss)('/admin/schools')).status, 200); assert.equal((await as(head)('/admin/schools')).status, 404);
  r = await as(rivera)('/teach'); assert.equal(r.status, 200); assert.match(r.text, /Web Class/);
  assert.equal((await as(kid)('/teach')).status, 404);
  r = await as(rivera)(`/class/${c.id}`); assert.match(r.text, /classtabs/); assert.match(r.text, /classtabs[^]*?<span aria-hidden="true"><svg class="fx fx-oo" data-fx="video-game"[^>]*><use href="\/icons\/oomba\/games\.svg[^"]*"\/><\/svg><\/span> Activities<\/a>/, 'Activities is the first tab (its icon, the Oomba games icon)');
  r = await as(rivera)(`/class/${c.id}?tab=students`); assert.match(r.text, new RegExp(c.join_code)); assert.match(r.text, /New school accounts/);
  r = await as(rivera)(`/class/${c.id}?tab=settings`); assert.match(r.text, /Class details/); assert.match(r.text, /Archive this class/);
  assert.equal((await as(kid)(`/class/${c.id}`)).status, 404, 'not in the class yet');
  // add students by name -> login cards (shown once, only to the teacher who made them)
  r = await as(rivera)(`/api/classes/${c.id}/students`, { method: 'POST', body: { names: 'Lia Park\nOmar Diaz', grade: '4' } });
  assert.equal(r.status, 200); assert.match(r.json.redirect, /^\/cards\//);
  const cards = await as(rivera)(r.json.redirect); assert.match(cards.text, /Lia Park/); assert.match(cards.text, /[a-z]+-[a-z]+-[a-z]+-\d{2}/);
  assert.equal((await as(head)(r.json.redirect)).status, 404, 'cards are for their creator only');
  // a student joins with their own account; the teacher approves with a real name
  r = await as(kid)('/api/classes/join', { method: 'POST', body: { code: c.join_code } }); assert.equal(r.json && r.json.state, 'pending', r.text);
  r = await as(kid)('/home'); assert.match(r.text, /Waiting for your teacher/);
  const reqId = (await S.pendingRequests(c.id))[0].id;
  assert.equal((await as(elmTeacher)(`/api/join-requests/${reqId}/approve`, { method: 'POST', body: { rosterName: 'Web Kid' } })).status, 404);
  r = await as(rivera)(`/api/join-requests/${reqId}/approve`, { method: 'POST', body: { rosterName: 'Wendy Kidd' } }); assert.equal(r.status, 200);
  r = await as(kid)(`/class/${c.id}`); assert.equal(r.status, 200); assert.match(r.text, /No activities assigned yet/);
  assert.doesNotMatch(r.text, /Wendy Kidd|Lia Park|Omar Diaz/, 'students never see real names');
  assert.match((await as(rivera)(`/class/${c.id}?tab=students`)).text, /Wendy Kidd/);
  // nav: a student's tabs are Home, Study tools and Me (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)");
  // a teacher gets Classroom
  assert.equal((await as(kid)('/')).location, '/home', 'a student\'s \'/\' is their Home'); assert.equal((await as(rivera)('/')).location, '/teach', 'a teacher\'s is Classroom');
  const tabs = [...(await as(kid)('/learn')).text.matchAll(/class="tab" href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(tabs, ['/home', '/study', '/me']); assert.match((await as(rivera)('/learn')).text, /class="tab" href="\/teach"/);
  assert.doesNotMatch((await as(await createUser({ username: 'NoSchoolKid', password: 'secret123' }))('/')).text, /href="\/classes"[^>]*class="tab"|class="tab" href="\/classes"/);
});

test('school page and class flows: who teaches a new class, adding staff, duplicate names, ticked students, class cards, leaving, deleting', async () => {
  const kim = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Ms Kim', role: 'teacher' })).user;
  // A class made on the school page names its teacher (the admin doesn't become its teacher); "none" leaves it without one.
  let r = await as(head)('/api/classes', { method: 'POST', body: { schoolId: oak.id, name: 'Set Up Class', teacherId: '' } });
  assert.equal(r.status, 400); assert.equal(r.json.field, 'teacherId');
  r = await as(head)('/api/classes', { method: 'POST', body: { schoolId: oak.id, name: 'Set Up Class', teacherId: elmTeacher.id } });
  assert.equal(r.status, 400, 'only staff of this school'); assert.equal(r.json.field, 'teacherId');
  r = await as(head)('/api/classes', { method: 'POST', body: { schoolId: oak.id, name: 'Set Up Class', teacherId: kim.id } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.redirect, `/school/${oak.slug}`); assert.match(r.json.toast, /Set Up Class/);
  const setup = (await S.classesOfSchool(oak.id)).find(c => c.name === 'Set Up Class');
  assert.deepEqual((await S.roster(setup.id)).map(p => p.id), [kim.id]);
  r = await as(head)('/api/classes', { method: 'POST', body: { schoolId: oak.id, name: 'Nobody Yet', teacherId: 'none' } });
  assert.equal(r.status, 200); assert.equal((await S.roster((await S.classesOfSchool(oak.id)).find(c => c.name === 'Nobody Yet').id)).length, 0);
  assert.match((await as(head)(`/school/${oak.slug}`)).text, /No teacher/);
  assert.equal((await as(rivera)('/api/classes', { method: 'POST', body: { schoolId: oak.id, name: 'X', teacherId: kim.id } })).status, 404, 'only school admins pick a teacher');

  // Adding staff with an existing account: a toast, and a plain error when they're already staff.
  const own = await createUser({ username: 'MsOwnAccount', password: 'secret123' });
  r = await as(head)(`/api/schools/${oak.id}/staff`, { method: 'POST', body: { account: 'existing', rosterName: 'Ms Own', role: 'teacher', username: '' } });
  assert.equal(r.status, 400); assert.equal(r.json.field, 'username');
  // A school admin's add is an invite: nobody becomes staff (and sees students' real names) until they say yes.
  r = await as(head)(`/api/schools/${oak.id}/staff`, { method: 'POST', body: { account: 'existing', rosterName: 'Ms Own', role: 'teacher', username: 'MsOwnAccount' } });
  assert.equal(r.status, 200); assert.match(r.json.toast, /Invite sent to @MsOwnAccount/); assert.equal(await S.membership(oak.id, own.id), null, 'not staff yet');
  assert.match((await as(head)(`/school/${oak.slug}?tab=people`)).text, /Invited, waiting[\s\S]*@MsOwnAccount/);
  assert.match((await as(own)('/home')).text, /wants to add you as Teacher/);
  assert.equal((await as(rivera)(`/api/staff-invites/${oak.id}/accept`, { method: 'POST' })).status, 404, 'only the invited person can accept');
  r = await as(own)(`/api/staff-invites/${oak.id}/accept`, { method: 'POST' });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.redirect, '/teach');
  assert.equal((await S.membership(oak.id, own.id)).role, 'teacher'); assert.equal((await S.membership(oak.id, own.id)).roster_name, 'Ms Own');
  assert.equal((await S.invitesOf(oak.id)).length, 0);
  // Declined and cancelled invites make nobody staff.
  const other = await createUser({ username: 'MrDecline', password: 'secret123' });
  await as(head)(`/api/schools/${oak.id}/staff`, { method: 'POST', body: { account: 'existing', rosterName: 'Mr D', role: 'teacher', username: 'MrDecline' } });
  assert.equal((await as(other)(`/api/staff-invites/${oak.id}/decline`, { method: 'POST' })).status, 200);
  assert.equal(await S.membership(oak.id, other.id), null);
  await as(head)(`/api/schools/${oak.id}/staff`, { method: 'POST', body: { account: 'existing', rosterName: 'Mr D', role: 'teacher', username: 'MrDecline' } });
  assert.equal((await as(head)(`/api/schools/${oak.id}/invites/${other.id}/cancel`, { method: 'POST' })).status, 200);
  assert.equal((await as(other)(`/api/staff-invites/${oak.id}/accept`, { method: 'POST' })).status, 404);
  assert.equal(await S.membership(oak.id, other.id), null);
  r = await as(head)(`/api/schools/${oak.id}/staff`, { method: 'POST', body: { account: 'existing', rosterName: 'Ms Own', role: 'admin', username: 'MsOwnAccount' } });
  assert.equal(r.status, 400); assert.match(r.json.error, /already staff here \(Teacher\)/); assert.equal((await S.membership(oak.id, own.id)).role, 'teacher', 'unchanged');
  r = await as(head)(`/api/schools/${oak.id}/staff`, { method: 'POST', body: { rosterName: 'Mr New', role: 'teacher', username: 'MsOwnAccount' } });
  assert.match(r.json.redirect, /^\/cards\//, 'without account=existing a school account is made (the username field is ignored)');
  assert.match((await as(head)(r.json.redirect)).text, /Back to People/);

  // Typing a name that is already a student at the school: one 400 naming every match, and nothing is created.
  const c = (await S.createClass(rivera, oak.id, { name: 'Flow Class', grade: '5' })).class;
  const before = (await S.members(oak.id, 'student')).length;
  r = await as(rivera)(`/api/classes/${c.id}/students`, { method: 'POST', body: { names: 'Brand New\nana silva', grade: '5' } });
  assert.equal(r.status, 400); assert.equal(r.json.field, 'names'); assert.match(r.json.error, /Ana Silva \(@/);
  assert.equal((await S.members(oak.id, 'student')).length, before, 'all or nothing');
  // Ticking students already at the school adds them all (repeated field names arrive as an array).
  const a = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Tick One' })).user, bb = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Tick Two' })).user;
  const page = (await as(rivera)(`/class/${c.id}?tab=students`)).text;
  assert.match(page, /Students already at Oak Hill Primary/); assert.match(page, /Not in a class/);
  r = await as(rivera)(`/api/classes/${c.id}/students`, { method: 'POST', body: { existing: [a.id, bb.id] } });
  assert.equal(r.status, 200); assert.match(r.json.toast, /2 students added/);
  assert.ok((await S.classMember(c.id, a.id)) && (await S.classMember(c.id, bb.id)));
  assert.equal((await as(rivera)(`/api/classes/${c.id}/students`, { method: 'POST', body: { existing: [elmTeacher.id] } })).status, 400, 'only students of this school');
  // People-tab students can go straight into a class; their cards go back to People.
  r = await as(head)(`/api/schools/${oak.id}/students`, { method: 'POST', body: { names: 'Placed Kid', classId: c.id } });
  assert.equal(r.status, 200); const placed = (await S.members(oak.id, 'student')).find(p => p.roster_name === 'Placed Kid');
  assert.ok(await S.classMember(c.id, placed.id)); const pc = (await as(head)(r.json.redirect)).text;
  assert.match(pc, /Back to People/); assert.match(pc, /Oak Hill Primary · Flow Class/);

  // New login cards for the whole class: only school accounts, old passwords stop working; own accounts are listed as skipped.
  const kid = await createUser({ username: 'FlowOwnKid', password: 'secret123' });
  await S.addMember(head, oak.id, kid.id, 'student', { rosterName: 'Own Kid' }); await S.addToClass(head, c.id, kid.id, 'student');
  const oldHash = (await getUser(a.id)).password_hash;
  r = await as(rivera)(`/api/classes/${c.id}/cards`, { method: 'POST', body: {} });
  assert.equal(r.status, 200); const cards = (await as(rivera)(r.json.redirect)).text;
  assert.equal((cards.match(/class="logincard"/g) || []).length, 3); assert.match(cards, /Own Kid/); assert.match(cards, /Back to Flow Class/);
  assert.notEqual((await getUser(a.id)).password_hash, oldHash); assert.ok(verifyPassword(await getUser(kid.id), 'secret123'), 'own accounts keep their password');
  assert.equal((await as(elmTeacher)(`/api/classes/${c.id}/cards`, { method: 'POST', body: {} })).status, 404);

  // Moving asks for a class; leaving a class you co-teach goes back to My classes.
  const sid = (await S.roster(c.id)).find(p => p.role === 'student').id;
  assert.equal((await as(rivera)(`/api/classes/${c.id}/students/${sid}/move`, { method: 'POST', body: { to: '' } })).status, 400);
  r = await as(rivera)(`/api/classes/${c.id}/students/${sid}/move`, { method: 'POST', body: { to: setup.id } });
  assert.equal(r.status, 200); assert.match(r.json.toast, /moved to Set Up Class/);
  await S.addToClass(head, c.id, kim.id, 'teacher');
  r = await as(rivera)(`/api/classes/${c.id}/students/${rivera.id}/remove`, { method: 'POST', body: {} });
  assert.equal(r.status, 200); assert.equal(r.json.redirect, '/teach'); assert.ok(!(await S.teaches(rivera, c.id)));
  assert.equal((await as(kim)(`/api/classes/${c.id}/students/${kim.id}/remove`, { method: 'POST', body: {} })).status, 400, 'the last teacher stays');

  // Deleting: only a class that never had students; afterwards back to the school page (school admin) or My classes.
  const empty = (await S.createClass(rivera, oak.id, { name: 'Oops Class' })).class;
  assert.match((await as(rivera)(`/class/${empty.id}?tab=settings`)).text, /Delete class|data-api="\/api\/classes\/[^/]+\/delete"/);
  assert.doesNotMatch((await as(kim)(`/class/${c.id}?tab=settings`)).text, /\/delete"/, 'no delete for a class that had students');
  r = await as(rivera)(`/api/classes/${empty.id}/delete`, { method: 'POST', body: {} });
  assert.equal(r.status, 200); assert.equal(r.json.redirect, '/teach'); assert.equal(await S.getClass(empty.id), null);
  const empty2 = (await S.createClass(head, oak.id, { name: 'Oops Two', teacherId: 'none' })).class;
  assert.equal((await as(head)(`/api/classes/${empty2.id}/delete`, { method: 'POST', body: { from: 'school' } })).json.redirect, `/school/${oak.slug}`);

  // Archived classes stay reachable from My classes, with a banner and Restore on the class.
  await S.archiveClass(head, setup.id, true);
  assert.match((await as(kim)('/teach?all=1')).text, /1 archived class/);
  assert.match((await as(kim)(`/class/${setup.id}`)).text, /This class is archived/);

  // The platform admin works from Schools; staff without student classes go to My classes.
  assert.equal((await as(boss)('/teach')).location, '/admin/schools');
  assert.equal((await as(boss)('/classes')).location, '/admin/schools');
  assert.equal((await as(rivera)('/classes')).location, '/teach');
  const bossHome = (await as(boss)('/')).text; assert.match(bossHome, /href="\/admin\/schools"/); assert.doesNotMatch(bossHome, /href="\/teach"/);
  assert.equal((await as(boss)('/api/classes/join', { method: 'POST', body: { code: c.join_code } })).status, 400);
  // A school admin who doesn't teach a class gets back to the school page from it.
  assert.match((await as(head)(`/class/${c.id}`)).text, new RegExp(`href="/school/${oak.slug}"`));
});

test('account merge on approve only works for a student the teacher actually manages', async () => {
  // Two teachers, two classes, one student each. Teacher A must not merge teacher B's student via a join request.
  const sm = (await S.createSchool(boss, { name: 'Merge School' })).school;
  const adminM = (await S.createSchoolAccount(boss, sm.id, { rosterName: 'Mo Admin', role: 'admin' })).user;
  const tA = (await S.createSchoolAccount(adminM, sm.id, { rosterName: 'Tess A', role: 'teacher' })).user;
  const tB = (await S.createSchoolAccount(adminM, sm.id, { rosterName: 'Theo B', role: 'teacher' })).user;
  const cA = (await S.createClass(tA, sm.id, { name: 'Merge A' })).class;
  const cB = (await S.createClass(tB, sm.id, { name: 'Merge B' })).class;
  const stuB = (await S.createSchoolAccount(tB, sm.id, { rosterName: 'Bella B' })).user; await S.addToClass(tB, cB.id, stuB.id);
  // An own-account player asks to join teacher A's class.
  const asker = await createUser({ username: 'MergeAsker', password: 'secret123' });
  assert.equal((await S.requestJoin(asker, cA.join_code)).state, 'pending');
  const rid = (await S.pendingRequests(cA.id))[0].id;
  // Teacher A tries to merge teacher B's student (not in A's class): refused, and stuB is untouched.
  const r = await as(tA)(`/api/join-requests/${rid}/approve`, { method: 'POST', body: { rosterName: 'x', sameAs: stuB.id } });
  assert.equal(r.status, 400);
  assert.equal((await getUser(stuB.id)).banned, 0, 'the other teacher\'s student is not banned/merged');
  assert.equal((await S.membership(sm.id, stuB.id)).role, 'student');
  // The service call is refused too.
  assert.equal((await S.mergeSchoolAccount(tA, sm.id, stuB.id, asker.id)).code, 'notSchoolAccount');
  // A school admin (manages everyone) CAN merge, and a teacher can merge their OWN student.
  const stuA = (await S.createSchoolAccount(tA, sm.id, { rosterName: 'Alan A' })).user; await S.addToClass(tA, cA.id, stuA.id);
  assert.ok(await S.canManageStudent(tA, sm.id, stuA.id));
  assert.ok(await S.canManageStudent(adminM, sm.id, stuB.id));
});

test('review fixes: teachers cannot take over staff accounts, wording and links, sign-in homes, class deletion leaves nothing behind', async () => {
  const L = await import('../../server/services/lessons.js');
  const pine = (await S.createSchool(boss, { name: 'Pine Grove' })).school;
  const A = (await S.createSchoolAccount(boss, pine.id, { rosterName: 'Pat Admin', role: 'admin' })).user;
  const T = (await S.createSchoolAccount(A, pine.id, { rosterName: 'Tia Teach', role: 'teacher' })).user;
  const CO = (await S.createSchoolAccount(A, pine.id, { rosterName: 'Cody Co', role: 'teacher' })).user;
  const pc = (await S.createClass(T, pine.id, { name: 'Pine 3' })).class;

  // A teacher who adds a staff member to their class still can't reset that person's password (nor through the service).
  let r = await as(T)(`/api/classes/${pc.id}/teachers`, { method: 'POST', body: { userId: A.id } }); assert.equal(r.status, 200);
  await S.addToClass(A, pc.id, CO.id, 'teacher');
  const hashA = (await getUser(A.id)).password_hash, hashCo = (await getUser(CO.id)).password_hash;
  assert.equal((await as(T)(`/api/classes/${pc.id}/students/${A.id}/password`, { method: 'POST', body: {} })).status, 404);
  assert.equal((await as(T)(`/api/classes/${pc.id}/students/${CO.id}/password`, { method: 'POST', body: {} })).status, 404);
  assert.equal((await getUser(A.id)).password_hash, hashA); assert.equal((await getUser(CO.id)).password_hash, hashCo);
  assert.equal((await S.resetSchoolPassword(T, pine.id, A.id)).code, 'notSchoolAccount');
  // The school admin resets a teacher's password on People, but not their own (it would sign them out).
  assert.match((await as(A)(`/api/schools/${pine.id}/members/${CO.id}/password`, { method: 'POST', body: {} })).json.redirect, /^\/cards\//);
  assert.equal((await as(A)(`/api/schools/${pine.id}/members/${A.id}/password`, { method: 'POST', body: {} })).status, 400);
  assert.doesNotMatch((await as(A)(`/school/${pine.slug}?tab=people`)).text, new RegExp(`/members/${A.id}/password`));

  // A join request can't be approved as "the same student as" a staff account (that would hand over the staff role).
  const outsider = await createUser({ username: 'PineOutsider', password: 'secret123' });
  assert.equal((await S.requestJoin(outsider, pc.join_code)).state, 'pending');
  const rid = (await S.pendingRequests(pc.id))[0].id;
  r = await as(T)(`/api/join-requests/${rid}/approve`, { method: 'POST', body: { rosterName: 'x', sameAs: A.id } });
  assert.equal(r.status, 400); assert.ok(!(await getUser(A.id)).banned); assert.equal(await S.roleIn(outsider, pine.id), null);
  assert.equal((await S.approveRequest(T, rid, { sameAs: CO.id })).code, 'notSchoolAccount');

  // Someone who asked to join a class before they became staff: the old request closes and can't be approved.
  const later = await createUser({ username: 'PineLaterStaff', password: 'secret123' });
  assert.equal((await S.requestJoin(later, pc.join_code)).state, 'pending');
  const lrid = (await S.pendingRequests(pc.id)).find(x => x.user_id === later.id).id;
  r = await as(A)(`/api/schools/${pine.id}/staff`, { method: 'POST', body: { account: 'existing', rosterName: 'Lee Later', role: 'admin', username: 'PineLaterStaff' } });
  assert.equal(r.status, 200);
  assert.equal((await as(later)(`/api/staff-invites/${pine.id}/accept`, { method: 'POST' })).status, 200, 'they accept the invite');
  assert.ok(!(await S.pendingRequests(pc.id)).some(x => x.user_id === later.id), 'no stale card on the Students tab');
  assert.equal((await S.approveRequest(T, lrid, { rosterName: 'x' })).code, 'notFound');
  await q.run("UPDATE join_requests SET status='pending' WHERE id=?", lrid);   // even if it were still open
  assert.equal((await S.approveRequest(T, lrid, { rosterName: 'x' })).code, 'notFound');
  assert.equal((await S.membership(pine.id, later.id)).role, 'admin'); assert.equal((await S.membership(pine.id, later.id)).roster_name, 'Lee Later');

  // "They already have an account" refuses a student of the school instead of turning them into staff.
  const kid = await S.createSchoolAccount(A, pine.id, { rosterName: 'Kid One' });
  r = await as(A)(`/api/schools/${pine.id}/staff`, { method: 'POST', body: { account: 'existing', rosterName: 'Mr Typo', role: 'teacher', username: kid.username } });
  assert.equal(r.status, 400); assert.equal(r.json.field, 'username'); assert.match(r.json.error, /Kid One is a student here/);
  assert.equal((await S.membership(pine.id, kid.user.id)).role, 'student'); assert.equal((await S.membership(pine.id, kid.user.id)).roster_name, 'Kid One');

  // Ticking nobody says so (in the tick list's own error line, not under a names box it doesn't have).
  r = await as(T)(`/api/classes/${pc.id}/students`, { method: 'POST', body: { mode: 'existing' } });
  assert.equal(r.status, 400); assert.match(r.json.error, /Tick at least one student/); assert.equal(r.json.field, undefined);
  // The Students tab: a merge option carries its own confirm, staff accounts are never offered, the requests panel has its anchor.
  await S.addToClass(A, pc.id, kid.user.id, 'student');
  const st = (await as(T)(`/class/${pc.id}?tab=students`)).text;
  assert.match(st, new RegExp(`<option value="${kid.user.id}" data-confirm="Merge @${kid.username} into @PineOutsider\\?`));
  assert.doesNotMatch(st, new RegExp(`<option value="${A.id}"[^>]*data-confirm`));
  assert.match(st, /id="requests"/);
  // My classes: the requests chip opens the Students tab at the requests, and no chip sits inside the card's link.
  r = await as(T)('/teach?all=1');
  assert.match(r.text, new RegExp(`<a class="chip-s warn" href="/class/${pc.id}\\?tab=students#requests"`));
  assert.doesNotMatch(r.text.match(new RegExp(`<a class="cc-name cc-link" href="/class/${pc.id}">[\\s\\S]*?</a>`))[0], /chip-s/);

  // A school admin who teaches nothing isn't told to "create your first class below".
  const lone = (await S.createSchoolAccount(boss, pine.id, { rosterName: 'Lone Admin', role: 'admin' })).user;
  const lt = (await as(lone)('/teach')).text;
  assert.doesNotMatch(lt, /Create your first class below/); assert.match(lt, /All of Pine Grove[^<]*classes are under My school/); assert.match(lt, new RegExp(`href="/school/${pine.slug}">🏫 My school`));
  // A school admin leaving a class goes back to the school page.
  r = await as(A)(`/api/classes/${pc.id}/students/${A.id}/remove`, { method: 'POST', body: {} });
  assert.equal(r.json.redirect, `/school/${pine.slug}`);

  // Students: classmates leave out the student; grades show as typed ("Year 4", not "Grade Year 4").
  const yc = (await S.createClass(T, pine.id, { name: 'Year Class', grade: 'Year 4' })).class;
  const s1 = (await S.createSchoolAccount(T, pine.id, { rosterName: 'S One' })).user, s2 = (await S.createSchoolAccount(T, pine.id, { rosterName: 'S Two' })).user;
  await S.addToClass(T, yc.id, s1.id); await S.addToClass(T, yc.id, s2.id);
  const sv = (await as(s1)(`/class/${yc.id}`)).text;
  assert.match(sv, /1 classmate\b/); assert.doesNotMatch(sv, /Grade Year 4/); assert.match(sv, /Year 4/);
  assert.match((await as(T)(`/class/${(await S.createClass(T, pine.id, { name: 'G4', grade: '4' })).class.id}`)).text, /Grade 4/);
  // A join request that waits for the teacher says so after the redirect.
  r = await as(await createUser({ username: 'PineAsker', password: 'secret123' }))('/api/classes/join', { method: 'POST', body: { code: yc.join_code } });
  assert.match(r.json.toast, /Asked to join Year Class/);

  // Deleting a class takes its lessons and units with it; counts ignore rows of classes deleted before this was fixed.
  const ec = (await S.createClass(T, pine.id, { name: 'Empty' })).class;
  const les = (await L.createLesson(T, pine.id, { title: 'Delete test' })).lesson;
  const un = (await L.createUnit(T, ec.id, 'Unit one')).unit;
  assert.ok((await L.assign(T, ec.id, les.id, { unitId: un.id })).ok); assert.equal(await L.lessonClassCount(les.id), 1);
  assert.ok((await S.deleteClass(T, ec.id)).ok);
  assert.equal((await q.get('SELECT COUNT(*) n FROM class_lessons WHERE class_id=?', ec.id)).n, 0);
  assert.equal((await q.get('SELECT COUNT(*) n FROM class_units WHERE class_id=?', ec.id)).n, 0);
  await q.run('INSERT INTO class_lessons(id, class_id, lesson_id, position, assigned_at) VALUES (?,?,?,?,?)', 'orphan1', 'gone-class', les.id, 0, Date.now());
  assert.equal(await L.lessonClassCount(les.id), 0);

  // Sign-in homes: staff → My classes, school-account students → their classes, the platform admin → Admin, others → home.
  const login = async (username, password, next) => (await (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password, ...(next !== undefined ? { next } : {}) }) })).json()).redirect;
  const tAcc = await S.createSchoolAccount(boss, pine.id, { rosterName: 'Login Teacher', role: 'teacher' }), sAcc = await S.createSchoolAccount(boss, pine.id, { rosterName: 'Login Kid' });
  await createUser({ username: 'PlainPlayer', password: 'secret123' });
  assert.equal(await login(tAcc.username, tAcc.password), '/teach');
  assert.equal(await login(sAcc.username, sAcc.password), '/home');
  assert.equal(await login('PlatformBoss', 'secret123'), '/admin');
  assert.equal(await login('PlainPlayer', 'secret123'), '/home');
  assert.equal(await login(tAcc.username, tAcc.password, '/g/x'), '/g/x');
  assert.equal(await login(tAcc.username, tAcc.password, '//evil.example'), '/teach');
  assert.equal(await login(tAcc.username, tAcc.password, '/'), '/teach', 'next=/ (from the sign-up page) is no preference');
  assert.equal((await as(tAcc.user)('/login')).location, '/teach');
  assert.equal((await as(tAcc.user)('/login?next=/g/x')).location, '/g/x');
});

test('a teacher resetting a password also lifts the lock from wrong guesses', async () => {
  const { sharedAllow, sharedCount, loginLockKey } = await import('../../server/services/ratelimit.js');
  const birch = (await S.createSchool(boss, { name: 'Birch Lane' })).school;
  const bt = (await S.createSchoolAccount(boss, birch.id, { rosterName: 'Bo Teach', role: 'teacher' })).user;
  const kid = (await S.createSchoolAccount(bt, birch.id, { rosterName: 'Kit Kid' })).user;
  for (let i = 0; i < 10; i++) await sharedAllow(loginLockKey(kid.username), 10, 900e3);
  assert.equal(await sharedCount(loginLockKey(kid.username.toUpperCase())), 10, 'the key ignores case');
  const r = await S.resetSchoolPassword(bt, birch.id, kid.id); assert.ok(r.ok);
  assert.equal(await sharedCount(loginLockKey(kid.username)), 0);
});

test('welcomes: a class just made on My classes says what to do next; a student\'s first day in a class says where their work shows up', async () => {
  // The teacher's own form: on to the Students tab with the welcome line, gone once the class has students.
  const r = await as(rivera)('/api/classes', { method: 'POST', body: { schoolId: oak.id, name: 'Welcome Room' } });
  assert.equal(r.status, 200, r.text); assert.match(r.json.redirect, /^\/class\/[\w-]+\?tab=students&made=1$/);
  const page = await as(rivera)(r.json.redirect);
  assert.match(page.text, /id="class-made"/); assert.match(page.text, /Welcome Room is ready\. Add your students here, or share the class code/);
  assert.doesNotMatch(page.text, /the Hub/, 'the Hub only where it is open');
  assert.doesNotMatch((await as(rivera)(r.json.redirect.replace('&made=1', ''))).text, /id="class-made"/);
  const cid = r.json.redirect.split('/')[2].split('?')[0];
  const pupil = (await S.createSchoolAccount(rivera, oak.id, { rosterName: 'Real Name Kid', grade: '4' })).user;
  assert.equal((await S.requestJoin(pupil, (await S.getClass(cid)).join_code)).state, 'joined');
  assert.doesNotMatch((await as(rivera)(r.json.redirect)).text, /id="class-made"/, 'not once it has students');
  // The student: "You're in" on their first day, with the class name only (never their real name), then no more.
  const mine = await as(pupil)(`/class/${cid}`);
  assert.match(mine.text, /id="class-welcome"/); assert.match(mine.text, /You&#39;re in Welcome Room! The activities your teacher gives you show up here\.|You're in Welcome Room! The activities your teacher gives you show up here\./);
  assert.doesNotMatch(mine.text.match(/id="class-welcome"[^]*?<\/p>/)[0], /Real Name Kid/);
  await q.run('UPDATE class_members SET joined_at=? WHERE class_id=? AND user_id=?', Date.now() - 2 * 864e5, cid, pupil.id);
  assert.doesNotMatch((await as(pupil)(`/class/${cid}`)).text, /id="class-welcome"/);
});

test('two accounts that pick the same username: the second picks again (also inside a transaction)', async () => {
  const { tx } = await import('../../server/db.js');
  const school = (await S.createSchool(boss, { name: 'Clash Primary' })).school;
  try {
    // the picker hands out a name already taken, then a free one: the account is made with the free one
    const taken = (await S.createSchoolAccount(boss, school.id, { rosterName: 'First Kid' })).username;
    const names = [taken, 'clashfree' + Date.now() % 100000];
    S.usernameHooks.pick = () => names.shift() || 'clashlast' + Date.now() % 100000;
    const r = await S.createSchoolAccount(boss, school.id, { rosterName: 'Second Kid' });
    assert.ok(r.ok, JSON.stringify(r)); assert.notEqual(r.username, taken); assert.match(r.username, /^clashfree/);
    // inside a caller's transaction (the chat's add-students action): the clash rolls back only its own try
    const names2 = [taken, 'clashtx' + Date.now() % 100000];
    S.usernameHooks.pick = () => names2.shift() || 'clashlast2' + Date.now() % 100000;
    const r2 = await tx(async () => await S.createSchoolAccount(boss, school.id, { rosterName: 'Third Kid' }));
    assert.ok(r2.ok); assert.match(r2.username, /^clashtx/);
    assert.ok(await q.get('SELECT 1 FROM users WHERE username=?', r2.username), 'saved once the transaction commits');
    // a name that stays taken: it gives up after a few tries (never loops)
    S.usernameHooks.pick = () => taken;
    await assert.rejects(S.createSchoolAccount(boss, school.id, { rosterName: 'Fourth Kid' }));
  } finally { S.usernameHooks.pick = null; }
});
