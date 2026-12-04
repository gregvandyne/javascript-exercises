// Students and kids: Home, Study tools, Me (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)";
// routes/kid-home.js, routes/study.js, routes/auth.js kidMe, routes/homeroom-signin.js signedInStudent). Home's To do
// merged across classes (the class named only with two), My desk dark while live and greyed otherwise, Join a live
// activity on Home only, My points by period with the class goal, My progress and History from the gradebook, '/' and
// /classes; Study tools' tools and their conditions, /build to My activities; Me's sections; /hr for a signed-in student.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const auth = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const SC = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const P = await import('../../server/services/progress.js');
const H = await import('../../server/services/homeroom.js');
const KH = await import('../../server/routes/kid-home.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const { deicon } = await import('../support/deicon.js');

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => resetLimits());
const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const HD = { accept: 'text/html', 'user-agent': 'Mozilla/5.0 Chrome/141.0' };
const get = async (path, u) => { const r = await fetch(base + path, { headers: { ...HD, ...(u ? { cookie: await cookieFor(u.id) } : {}) }, redirect: 'manual' }); return { status: r.status, text: deicon(await r.text()), location: r.headers.get('location') }; };
const post = async (path, u, body) => {
  const r = await fetch(base + path, { method: 'POST', redirect: 'manual', headers: { ...HD, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', cookie: await cookieFor(u.id) }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const section = (s, id) => { const i = s.indexOf(`id="${id}"`); return i < 0 ? '' : s.slice(s.lastIndexOf('<section', i), s.indexOf('</section>', i)); };

const boss = await auth.createUser({ username: 'KidHomeBoss', password: 'boss-password-1', role: 'admin' });
const school = (await SC.createSchool(boss, { name: 'Kid Home School' })).school;
const head = (await SC.createSchoolAccount(boss, school.id, { rosterName: 'Mrs Head', role: 'admin' })).user;
const teacher = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Mr Rowan', role: 'teacher' })).user;
const pupil = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Pia Pupil' })).user;
const mate = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Zed Classmatename' })).user;
const maths = (await SC.createClass(teacher, school.id, { name: 'Maths 4B' })).class;
const reading = (await SC.createClass(teacher, school.id, { name: 'Reading Club' })).class;
for (const u of [pupil, mate]) assert.ok((await SC.addToClass(teacher, maths.id, u.id)).ok);
const kid = await auth.createUser({ username: 'KidHomeKid', password: 'rainbow-77' });
const mum = await auth.createUser({ username: 'KidHomeMum', password: 'a-long-password-1', accountType: 'grownup' });
const assign = async (c, game, due) => assert.equal((await post('/api/teach/assign-game', teacher, { game, classId: c.id, dueAt: day(due) })).status, 200, game);
const lessonOf = async (c, title) => (await L.classPlan(c.id)).flatMap(g => g.lessons).find(cl => cl.title === title);

test('\'/\' and /classes take students and kids to Home; everyone else keeps their own first page; a guest goes back', async () => {
  for (const u of [pupil, kid]) assert.equal((await get('/', u)).location, '/home', u.username);
  assert.equal((await get('/classes', pupil)).location, '/home');
  assert.equal((await get('/classes?code=ABC123', kid)).location, '/home?code=ABC123', 'a class link\'s code goes along');
  assert.equal((await get('/home', teacher)).location, '/teach');
  assert.equal((await get('/home', mum)).status, 404, 'a grown-up: the family fence (not a page of theirs)');
  assert.match((await get('/home', null)).location || '', /^\/login|^\/signup/);
  const { homeFor } = await import('../../server/routes/auth.js');
  assert.equal(await homeFor(pupil), '/home'); assert.equal(await homeFor(kid), '/home');
  // A kid with no class: Join a live activity and Join a class, no To do, no desk, the Learn and Read links.
  const k = (await get('/home', kid)).text;
  assert.match(k, /<h1>Hi, KidHomeKid!<\/h1>/);
  assert.doesNotMatch(k, /id="todo"|id="my-desk"|id="my-points"/);
  assert.match(k, /id="join-class"[\s\S]*Join a class/);
  assert.match(k, /<a class="btn" href="\/learn">💡 Play activities<\/a><a class="btn" href="\/read">📚 Read stories<\/a>/);
  assert.match(k, /id="kh-code"/, 'Join a live activity is on Home');
});

test('To do: every class\'s open work merged, soonest due first; the class named only with two or more classes; Start; All done', async () => {
  await assign(maths, 'word-hunt', 5);
  let r = (await get('/home', pupil)).text;
  let todo = section(r, 'todo');
  assert.match(todo, /<b dir="auto">Word Hunt<\/b>/);
  assert.doesNotMatch(todo, /class="kh-tag"/, 'one class: no class tag');
  assert.match(todo, new RegExp(`href="/class/${maths.id}/lessons/[^"]+">▶ Start`));
  assert.ok(!r.includes('Zed Classmatename'), 'never a classmate');
  assert.doesNotMatch(r, /Signed in as|Not you\?/, 'no "Signed in as" line');
  // A second class with work due sooner: merged into one list, soonest first, each tagged with its class.
  assert.ok((await SC.addToClass(teacher, reading.id, pupil.id)).ok);
  await assign(reading, 'sum-racer', 1);
  todo = section((await get('/home', pupil)).text, 'todo');
  const titles = [...todo.matchAll(/<b dir="auto">([^<]+)<\/b>/g)].map(m => m[1]);
  assert.equal(titles.length, 2);
  assert.equal(titles[1], 'Word Hunt', 'the later due date last');
  assert.match(todo, /class="kh-tag">🏫 <bdi>Reading Club<\/bdi>[\s\S]*class="kh-tag">🏫 <bdi>Maths 4B<\/bdi>/);
  assert.deepEqual((await KH.todoAcross(pupil, await Promise.all([maths, reading].map(async c => await SC.getClass(c.id))))).map(x => x.c.id), [reading.id, maths.id]);
  // Nothing open: All done!
  const quiet = (await SC.createClass(teacher, school.id, { name: 'Quiet Class' })).class;
  const solo = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Sol Solo' })).user;
  await SC.addToClass(teacher, quiet.id, solo.id);
  assert.match(section((await get('/home', solo)).text, 'todo'), /🎉<p class="kh-donebig">All done!<\/p>/);
});

test('My desk: none without the Hub; greyed while the class is not live; dark with Open my desk while live; /hr opens the desk', async () => {
  assert.doesNotMatch((await get('/home', pupil)).text, /id="my-desk"/, 'no Hub: no desk');
  const prev = { on: config.homeroom, users: config.homeroomUsers };
  Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
  try {
    assert.ok(await H.canUseDesk(pupil, await SC.getClass(maths.id)));
    let desk = section((await get('/home', pupil)).text, 'my-desk');
    assert.match(desk, /class="panel kh-desk is-off"/);
    assert.match(desk, /Your class isn(?:'|&#39;)t on right now/);
    assert.match(desk, /<span class="btn kh-deskgo" aria-disabled="true">/, 'greyed: not a link');
    assert.ok((await H.setLive(teacher, await SC.getClass(maths.id), 'start')).ok);
    desk = section((await get('/home', pupil)).text, 'my-desk');
    assert.match(desk, /class="panel kh-desk is-live"/);
    assert.match(desk, /Maths 4B is on now/);
    assert.match(desk, new RegExp(`<a class="btn btn-hot kh-deskgo" href="/class/${maths.id}/desk">`));
    // /hr signed in: straight to the desk, never the class-code screen that would sign them out.
    let hr = await get('/hr', pupil);
    assert.equal(hr.status, 302); assert.equal(hr.location, `/class/${maths.id}/desk`);
    await H.setLive(teacher, await SC.getClass(maths.id), 'end');
    assert.equal((await get('/hr', mate)).location, `/class/${maths.id}/desk`, 'one desk: straight to it, live or not');
    // Two desks (Maths 4B and Reading Club), neither live: which class.
    hr = await get('/hr', pupil);
    assert.equal(hr.status, 200);
    assert.match(hr.text, /Which class\?/);
    for (const c of [maths, reading]) assert.match(hr.text, new RegExp(`href="/class/${c.id}/desk"`));
    assert.doesNotMatch(hr.text || '', /id="hs-codeform"/, 'never the code screen');
    // Someone else on this device: the code screen stays one tap away; a device nobody is signed in on gets it.
    assert.match((await get('/hr?switch=1', pupil)).text, /id="hs-codeform"/);
    assert.match((await get('/hr', null)).text, /id="hs-codeform"/);
    // A student whose classes have no Hub: a calm line and Home.
    const other = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Nia Nohub' })).user;
    const nohub = (await SC.createClass(head, school.id, { name: 'No Hub Class' })).class;
    await SC.addToClass(head, nohub.id, other.id);
    const n = await get('/hr', other);
    assert.equal(n.status, 200); assert.match(n.text, /Your class has no desks yet/); assert.match(n.text, /href="\/home"/);
  } finally { Object.assign(config, { homeroom: prev.on, homeroomUsers: prev.users }); }
});

test('Join a live activity: on Home only (never in a student\'s or kid\'s bar); a live code goes to the join page', async () => {
  const r = (await get('/home', pupil)).text;
  assert.match(section(r, 'join-live'), /<form class="kh-joinform" action="\/join" method="get">[\s\S]*name="go" value="1"[\s\S]*name="code"/);
  for (const p of ['/home', '/study', '/me', '/learn']) assert.doesNotMatch((await get(p, pupil)).text, /class="btn joinnow/, p);
  assert.match((await get('/learn', mum)).text, /class="btn joinnow/, 'a grown-up keeps Join a game');
  const go = await fetch(`${base}/join?go=1&code=1234567`, { redirect: 'manual' });
  assert.equal(go.headers.get('location'), '/join#go=1234567');
});

test('My points: this week by default, the period chips, their own points, the class\'s apart in one line, the class goal (the widget\'s number)', async () => {
  const pts = body => post(`/api/dash/${maths.id}/points`, teacher, body);
  assert.doesNotMatch((await get('/home', pupil)).text, /id="my-points"/, 'a class that uses no points shows none');
  assert.equal((await pts({ action: 'award', user: pupil.id, reason: 'teamwork' })).status, 200);
  assert.equal((await pts({ action: 'award', user: 'class', reason: 'kind' })).status, 200);
  assert.equal((await pts({ action: 'award', user: mate.id, reason: 'focus' })).status, 200);
  assert.equal((await pts({ action: 'goal', goal: 'set', name: 'a movie afternoon', target: 10 })).status, 200);
  await pts({ action: 'award', user: 'class', reason: 'effort' });
  const p = section((await get('/home', pupil)).text, 'my-points');
  assert.match(p, /<span class="kh-big" id="kh-pts-n">1<\/span><span><b>point this week<\/b>/, 'their own point only, never a classmate\'s');
  assert.match(p, /Your class earned 2 points together this week\./, 'the whole class\'s points in one line');
  assert.match(p, /<a href="\/home\?points=week#my-points" aria-current="true">This week<\/a><a href="\/home\?points=month#my-points">This month<\/a><a href="\/home\?points=year#my-points">This school year<\/a><a href="\/home\?points=all#my-points">All time<\/a>/);
  assert.match(p, /Class goal: a movie afternoon[\s\S]*1 of 10 whole-class points since \w{3}, \w{3} \d+/, 'the goal: whole-class points since it was set, and says so');
  assert.match(p, /A point for Teamwork/); assert.doesNotMatch(p, /Hard work|Kindness/, 'no row per whole-class award');
  assert.doesNotMatch(p, /Focus|Zed/, 'never another student\'s points');
  // An older award: in This month or All time, not This week (unless the month started this week).
  await qa.run("UPDATE dash_point_awards SET at=? WHERE class_id=? AND reason='teamwork'", Date.now() - 20 * 864e5, maths.id);
  assert.match(section((await get('/home', pupil)).text, 'my-points'), /id="kh-pts-n">0</);
  assert.match(section((await get('/home?points=all', pupil)).text, 'my-points'), /id="kh-pts-n">1<\/span><span><b>point so far/);
});

test('My progress and History: from the gradebook (activities done, the Score); finished work newest first, with See all', async () => {
  const cl = await lessonOf(maths, 'Word Hunt'), step = (await L.steps(cl.lesson_id))[0];
  assert.ok((await P.gameScore(pupil, cl.id, step.id, 9, '', false, 10)).ok);
  await qa.run("UPDATE step_progress SET status='done', updated_at=? WHERE class_lesson_id=? AND user_id=?", Date.now(), cl.id, pupil.id);
  const r = (await get('/home', pupil)).text;
  const prog = section(r, 'my-progress');
  assert.match(prog, /<b dir="auto">Maths 4B<\/b>/);
  assert.match(prog, /<b>1<\/b> of <b>1<\/b> activities done/);
  const hist = section(r, 'history');
  assert.match(hist, new RegExp(`href="/class/${maths.id}/lessons/${cl.id}"><b dir="auto">Word Hunt</b>`));
  assert.match(hist, /class="kh-score[^"]*">(?:\d+%|Done)<\/span>/);
  assert.doesNotMatch(section(r, 'todo'), /Word Hunt/, 'finished: out of To do');
  const rows = KH.historyOf([{ c: maths, ...(await (async () => { const g = await P.classProgress(maths.id); return { row: g.students.find(s => s.id === pupil.id), lessons: g.lessons }; })()) }]);
  assert.deepEqual(rows.map(x => x.cl.title), ['Word Hunt']);
  assert.ok(KH.HISTORY_SHORT >= 3);
});

test('Study tools: Teaching tools\' look; Build an activity and only tools students already use, each on its own condition; /build goes to My activities', async () => {
  for (const u of [pupil, kid]) {
    const r = await get('/study', u); assert.equal(r.status, 200, u.username);
    assert.match(r.text, /<h1>Study tools<\/h1>/);
    assert.match(r.text, /<a href="\/study" data-study-tab="make" aria-current="page">Make<\/a><a href="\/study\/mine" data-study-tab="mine">My activities<\/a>/);
    assert.match(r.text, /<a class="tls-build" href="\/build\/new">[\s\S]*Build an activity/);
    const tools = [...r.text.matchAll(/data-tool="(\w+)"/g)].map(m => m[1]);
    for (const k of ['flashcards', 'crossword', 'mistakeHunt', 'algebra', 'typing']) assert.ok(tools.includes(k), `${u.username}: ${k}`);
    for (const k of ['story', 'notebook', 'figures', 'liveQuestions']) assert.ok(!tools.includes(k), `${u.username}: no ${k} here`);
    // Manipulatives: a student whose teacher has it (free for every teacher), never a kid with no class.
    assert.equal(tools.includes('manip'), u === pupil, `${u.username}: Manipulatives`);
    assert.doesNotMatch(r.text, /figures\/worksheets\/new|\/live\/sets/, 'no teacher-only tools');
  }
  // Story Builder only while it is on; Manipulatives only for a student whose teacher has it; the notebook where allowed.
  const prev = { sb: config.storyBuilder, m: config.manipulatives, h: config.homeroom, hu: config.homeroomUsers };
  config.manipulatives = false;
  assert.doesNotMatch((await get('/study', pupil)).text, /data-tool="manip"/, 'Manipulatives off: no card');
  Object.assign(config, { storyBuilder: true, manipulatives: true, homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
  try {
    const t = [...(await get('/study', pupil)).text.matchAll(/data-tool="(\w+)"/g)].map(m => m[1]);
    for (const k of ['story', 'manip', 'notebook']) assert.ok(t.includes(k), `a student: ${k}`);
    const tk = [...(await get('/study', kid)).text.matchAll(/data-tool="(\w+)"/g)].map(m => m[1]);
    assert.ok(tk.includes('story') && !tk.includes('manip') && !tk.includes('notebook'), 'a kid with no class: Story Builder only of the three');
    assert.match((await get('/study', pupil)).text, /<button class="btn btn-primary tls-go" type="button" data-nb-open/);
  } finally { Object.assign(config, { storyBuilder: prev.sb, manipulatives: prev.m, homeroom: prev.h, homeroomUsers: prev.hu }); }
  // /build and its views: My activities, query kept; Studio says My activities; grown-ups keep Build, staff Teaching tools.
  assert.equal((await get('/build', pupil)).location, '/study/mine');
  assert.equal((await get('/build?folder=abc', kid)).location, '/study/mine?folder=abc');
  const mine = await get('/study/mine', kid); assert.equal(mine.status, 200);
  assert.match(mine.text, /data-study-tab="mine" aria-current="page"/);
  assert.equal((await get('/study', mum)).status, 404, 'a grown-up: the family fence; they keep Build');
  assert.equal((await get('/study', teacher)).location, '/tools');
  assert.equal((await get('/build', mum)).status, 200);
});

test('Me: a short page (picture, name, Edit my character, Friends, My favorites, My class, Settings, Sign out); the designer and chat one tap deeper', async () => {
  const r = await get('/me', pupil); assert.equal(r.status, 200);
  const ids = [...r.text.matchAll(/id="(me-[a-z]+)"/g)].map(m => m[1]);
  assert.deepEqual(ids, ['me-character', 'me-friends', 'me-favorites', 'me-settings', 'me-signout']);
  assert.match(r.text, new RegExp(`<a class="me-row" href="/class/${maths.id}">[\\s\\S]*?My class`), 'My class: the class page (and its dashboard)');
  assert.doesNotMatch(r.text, /@\w|<bdi>@/, 'no "@username"');
  assert.match(r.text, /<span class="me-user" dir="ltr">[^<]+<\/span>/, 'the username small');
  assert.doesNotMatch(r.text, /id="chat-toggle"|class="chpanel|id="look-edit"|Signed in as/, 'no designer, chat switch or "Signed in as" on Me');
  const c = await get('/me/character', pupil); assert.equal(c.status, 200);
  assert.match(c.text, /id="look-edit"/);
  assert.equal((await get('/me/character', teacher)).location, '/me', 'staff keep their own Me');
  const s = await get('/me/settings', kid);
  assert.match(s.text, /id="chat-sec"[\s\S]*id="chat-toggle"/, 'chat on or off is in Settings');
  assert.doesNotMatch((await get('/me/settings', teacher)).text, /id="chat-sec"/);
  // Staff and grown-ups keep their Me pages.
  assert.match((await get('/me', teacher)).text, /class="panel metile"/);
});

test('the tabs on every student page: Home for activities, reading, classes and the desk; Study tools for making; Me for friends and settings', async () => {
  const cur = async p => [...(((await get(p, kid)).text).match(/<nav class="tabbar"[\s\S]*?<\/nav>/) || [''])[0].matchAll(/class="tab" href="([^"]+)" aria-current="page"/g)].map(m => m[1]);
  const want = { '/home': '/home', '/learn': '/home', '/read': '/home', '/search?q=a': '/home', '/study': '/study', '/study/mine': '/study', '/build/new': '/study',
    '/me': '/me', '/me/character': '/me', '/me/settings': '/me', '/friends': '/me', '/favorites': '/me', '/chat': '/me' };
  for (const [p, tab] of Object.entries(want)) assert.deepEqual(await cur(p), [tab], p);
});
