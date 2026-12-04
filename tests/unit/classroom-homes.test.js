// The first tabs of school staff and students (docs/decisions.md "Play and Learn", part 2). The Classroom (/teach):
// hello with the teacher's own roster name and one Lesson Folder button, each class card with what needs attention (the
// next lesson due, or All caught up) and its views (docs/decisions.md "A simpler teacher home"), New class, and nothing below the classes ("My classes, simpler": the school is on the Me
// page, courses, live games and brain breaks on Learn); one class opens that class directly. The Class
// tab (/classes): one section per class with To do (due date, x of y done, the next step, Start), games from the class,
// a picker with several classes, one live banner each, no classmates' names, no staff greeting and no prices.
import './_setup.js';
process.env.TEACH_LOOP_CARD = '1';   // the card is off by default; this file tests it switched on
import test from 'node:test';
import assert from 'node:assert/strict';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const auth = await import('../../server/auth.js');
const SC = await import('../../server/services/schools.js');
const LS = await import('../../server/services/classlive-sessions.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const { deicon } = await import('../support/deicon.js');  // icons read back as the emoji they stand for

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => resetLimits());
const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const H = { accept: 'text/html', 'user-agent': 'Mozilla/5.0 Chrome/141.0' };
const get = async (path, u) => { const r = await fetch(base + path, { headers: { ...H, cookie: await cookieFor(u.id) }, redirect: 'manual' }); return { status: r.status, text: deicon(await r.text()), location: r.headers.get('location') }; };
const post = async (path, u, body) => {
  const r = await fetch(base + path, { method: 'POST', redirect: 'manual', headers: { ...H, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', cookie: await cookieFor(u.id) }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const PRICE = /[$€£]\s?\d|\d\s?(?:€|USD|EUR|GBP)\b/;

const boss = await auth.createUser({ username: 'HomesBoss', password: 'boss-password-1', role: 'admin' });
const school = (await SC.createSchool(boss, { name: 'Homes School' })).school;
const head = (await SC.createSchoolAccount(boss, school.id, { rosterName: 'Mrs Homeshead', role: 'admin' })).user;
const teacher = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Mr Rowan Teach', role: 'teacher' })).user;
const pupil = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Pia Pupil' })).user;
const mate = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Zed Classmatename' })).user;
const busy = (await SC.createClass(teacher, school.id, { name: 'Homes 4B' })).class;
const quiet = (await SC.createClass(teacher, school.id, { name: 'Homes 5A' })).class;
for (const u of [pupil, mate]) assert.ok((await SC.addToClass(teacher, busy.id, u.id)).ok);
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

test('the Classroom: hello, class cards with what needs attention and their buttons, courses, brain breaks, the old tools', async () => {
  assert.equal((await post('/api/teach/assign-game', teacher, { game: 'word-hunt', classId: busy.id, dueAt: day(3) })).status, 200);
  assert.equal((await get('/', teacher)).location, '/teach');
  const r = await get('/teach', teacher); assert.equal(r.status, 200);
  assert.match(r.text, /<h1>👋 Hello, Mr Rowan Teach<\/h1>/);
  assert.match(r.text, /class="muted th-sum">2 classes</);
  const card = name => r.text.slice(r.text.indexOf(`<b>${name}</b>`), r.text.indexOf('</div>', r.text.indexOf('cc-acts', r.text.indexOf(`<b>${name}</b>`))));
  assert.match(card('Homes 4B'), /<span class="th-due-t">📚 <bdi>Word Hunt<\/bdi><\/span><span class="th-due-d">📅 Due /, 'the next lesson due: its title, the date on its own line');
  assert.doesNotMatch(card('Homes 4B'), /All caught up/);
  assert.match(card('Homes 5A'), /✅ All caught up/);
  // "A simpler teacher home": the card's buttons are the class's views (no Homeroom without the Homeroom gate); no Open
  // class, Assign a game or Host a live activity.
  const views = c => [...card(c).matchAll(/<a class="btn btn-sm cc-view" href="([^"]+)" data-view="([^"]+)">[^<]*<span>([^<]+)<\/span><\/a>/g)].map(m => [m[1], m[2], m[3]]);
  assert.deepEqual(views('Homes 4B'), [[`/class/${busy.id}`, 'classroom', 'Overview'], [`/class/${busy.id}/dashboard`, 'dashboard', 'Class screen']]);
  assert.deepEqual(views('Homes 5A'), [[`/class/${quiet.id}`, 'classroom', 'Overview'], [`/class/${quiet.id}/dashboard`, 'dashboard', 'Class screen']]);
  for (const gone of ['Assign an activity', 'Open class', 'Host a live activity', 'cc-live']) assert.ok(!card('Homes 4B').includes(gone), `gone from the card: ${gone}`);
  // Nothing below the classes any more: courses, live games and brain breaks are on Learn; Quick game is gone from the cards.
  for (const gone of ['id="teach-courses"', 'id="teach-live"', 'id="brain-breaks"', 'id="teach-all-games"', 'href="/learn">📚 Open Learn', 'data-quick=', '⚡ Quick game', 'class="panel schoolcard"', 'id="teacher-plan"']) assert.ok(!r.text.includes(gone), `gone: ${gone}`);
  assert.ok(r.text.indexOf('</section>', r.text.indexOf('id="my-classes"')) > r.text.lastIndexOf('class="panel classcard'), 'the classes end the page');
  // One button at the top: My library (Teaching tools). The tools row, This week's summary and Host a live activity are gone.
  const at = r.text.indexOf('class="pagehead th-head"'), top = r.text.slice(at, r.text.indexOf('class="panel tl tl-compact"', at));
  assert.deepEqual([...top.matchAll(/<a class="btn[^"]*" href="([^"]+)"/g)].map(m => m[1]), ['/tools?view=library']);
  assert.match(top, /<a class="btn btn-primary" href="\/tools\?view=library" id="teach-folder">📁 My library<\/a>/);
  // (the teaching loop's card, on in this file, keeps its own step links)
  const mine = top + r.text.slice(r.text.indexOf('id="my-classes"'));
  for (const gone of ['teachtools', 'id="teach-summary"', 'id="teach-host"', 'id="teach-make"', 'My activities and folders', 'Make a game']) assert.ok(!mine.includes(gone), `gone: ${gone}`);
  // + New class: a tile in the class grid, after the classes.
  const grid = r.text.slice(r.text.indexOf('class="classgrid th-classes"'), r.text.indexOf('</section>', r.text.indexOf('class="classgrid th-classes"')));
  assert.ok(grid.indexOf('<b>Homes 5A</b>') < grid.indexOf('class="th-newclass"') && grid.includes('id="nc-n"'), 'New class');
  assert.doesNotMatch(r.text, PRICE);
  // The school admin's Classroom tab is the same page, without a "Manage <school>" box (My school is on the Me page).
  const h = await get('/teach', head); assert.equal(h.status, 200); assert.match(h.text, /Hello, Mrs Homeshead/); assert.doesNotMatch(h.text, /Manage Homes School|schoolcard/);
});

test('the Classroom while a class\'s live room is open: its card\'s chip leads back to it; no card has a Host button ("A simpler teacher home")', async () => {
  const hostBtn = /href="\/live\?class=|cc-live|cc-elsewhere/;
  const cards = text => text.slice(text.indexOf('id="my-classes"'));
  let r = await get('/teach', teacher);
  assert.doesNotMatch(cards(r.text), hostBtn);
  const items = [{ q: 'What is 2 + 3?', choices: ['5', '4', '6', '7'], answer: 0, secs: 30 }, { q: 'What is 6 + 1?', choices: ['7', '8', '5', '6'], answer: 0, secs: 30 }];
  const made = await post('/api/live/sessions', teacher, { pick: 'mode:battle', items, audience: 'class', classId: busy.id, replace: true });
  assert.equal(made.status, 200, JSON.stringify(made.json));
  r = await get('/teach', teacher);
  assert.match(r.text, new RegExp(`<a class="chip-s good" href="/live/host/${made.json.sid}">📡 Live activity now</a>`));
  assert.equal([...r.text.matchAll(/Live activity now/g)].length, 1, 'only on the card of the class the room is for');
  assert.doesNotMatch(cards(r.text), hostBtn);
  await LS.endSession(made.json.sid, 'ended');
  r = await get('/teach', teacher);
  assert.doesNotMatch(r.text, /Live activity now/);
});

test('the School tab of a school\'s own admin has no back link (it is a first tab); the platform admin\'s has one to Schools', async () => {
  const h = await get(`/school/${school.slug}`, head); assert.equal(h.status, 200);
  assert.doesNotMatch(h.text, /class="backlink"/);
  const b = await get(`/school/${school.slug}`, boss); assert.equal(b.status, 200);
  assert.match(b.text, /<a class="backlink" href="\/admin\/schools">/);
});

test('a student\'s Home (it was the Class tab): To do with due date, progress and Start; one banner per class; no classmates', async () => {
  // docs/decisions.md "Students: Home, Study tools, Me (30 Nov)": /classes is Home now (tests/unit/kid-home.test.js has the rest).
  assert.equal((await get('/', pupil)).location, '/home');
  assert.equal((await get('/classes', pupil)).location, '/home');
  let r = await get('/home', pupil); assert.equal(r.status, 200);
  const todo = r.text.slice(r.text.indexOf('id="todo"'), r.text.indexOf('</section>', r.text.indexOf('id="todo"')));
  assert.match(todo, /<b dir="auto">Word Hunt<\/b>/); assert.match(todo, /📅 Due /);
  assert.match(todo, new RegExp(`href="/class/${busy.id}/lessons/[^"]+">▶ Start`));
  assert.doesNotMatch(todo, /class="kh-tag"/, 'one class: no class name on each row');
  assert.match(r.text, /id="class-live"/);
  for (const bad of ['Zed Classmatename', 'Signed in as']) assert.ok(!r.text.includes(bad), bad);
  assert.doesNotMatch(r.text, PRICE);
  // A second class: one To do for both, each row naming its class; the second banner's ids get -1.
  assert.ok((await SC.addToClass(teacher, quiet.id, pupil.id)).ok);
  r = await get('/home', pupil);
  assert.match(r.text, /class="kh-tag">🏫 <bdi>Homes 4B<\/bdi>/);
  assert.match(r.text, /id="class-live-1" data-class="/); assert.match(r.text, /id="class-live-join-1"/);
});

// ---------------------------------------------------------------- one class: My classes opens it
test('no class yet: /teach shows the create-class prompt (no redirect)', async () => {
  const s2 = (await SC.createSchool(boss, { name: 'Empty Homes' })).school;
  const fresh = (await SC.createSchoolAccount(boss, s2.id, { rosterName: 'Ms Fresh', role: 'teacher' })).user;
  const r = await get('/teach', fresh); assert.equal(r.status, 200);
  assert.match(r.text, /id="my-classes"/); assert.match(r.text, /id="nc-n"/, 'the New class form');
  assert.match(r.text, /Make your first class/, 'the teaching loop\'s first step');
  // ?new=class (the loop's "Make your first class") and ?welcome=school stay on the page.
  assert.equal((await get('/teach?new=class', fresh)).status, 200);
});

test('one class: /teach opens it; ?all=1, New class, a welcome or an invite keep the list; the class page links back to All classes', async () => {
  const s3 = (await SC.createSchool(boss, { name: 'One Class School' })).school;
  const solo = await auth.createUser({ username: 'HomesSolo', password: 'solo-password-12' });
  await SC.addMember(boss, s3.id, solo.id, 'teacher', { rosterName: 'Mr Solo' });
  const only = (await SC.createClass(solo, s3.id, { name: 'Solo 3C' })).class;
  const r = await get('/teach', solo);
  assert.equal(r.status, 302); assert.equal(r.location, `/class/${only.id}`);
  // After sign-in, "/" sends a teacher to /teach, which opens the class.
  assert.equal((await get('/', solo)).location, '/teach');
  for (const q of ['?all=1', '?new=class', '?welcome=school']) {
    const l = await get(`/teach${q}`, solo); assert.equal(l.status, 200, q); assert.match(l.text, /<b>Solo 3C<\/b>/); assert.match(l.text, /id="nc-n"/);
  }
  // The class page: Classroom is the current tab, the back link is "All classes" (the list, never back to itself).
  const c = await get(`/class/${only.id}`, solo); assert.equal(c.status, 200);
  assert.match(c.text, /<a class="backlink" href="\/teach\?all=1"><span class="flip" aria-hidden="true">←<\/span> All classes<\/a>/);
  assert.match(c.text, /class="tab"[^>]*href="\/teach"[^>]*aria-current="page"|href="\/teach"[^>]*aria-current="page"/);
  // The teaching loop's card comes along on the class's Lessons tab while it shows, and the unit line is there.
  assert.match(c.text, /class="panel tl tl-compact" id="teach-loop"/);
  assert.doesNotMatch((await get(`/class/${only.id}?tab=students`, solo)).text, /tl-compact/, 'only on the Lessons tab');
  assert.match(c.text, /id="cl-newgame"/, 'the class page: New game, Assign a game, ready-made courses');
  assert.match(c.text, /New folder/); assert.doesNotMatch(c.text, /Ready-made courses/, 'courses are on Learn');
  // An invite to answer: the list, where it is said.
  const other = (await SC.createSchool(boss, { name: 'Inviting School' })).school;
  assert.ok((await SC.inviteStaff(boss, other.id, solo.id, 'teacher')).ok);
  const i = await get('/teach', solo); assert.equal(i.status, 200); assert.match(i.text, /id="my-invites"/); assert.match(i.text, /Inviting School/);
  // Old Teacher plan links follow the card to the Me page.
  const p = await get('/teach?plan=welcome', solo); assert.equal(p.status, 302); assert.equal(p.location, '/me/settings?plan=welcome#teacher-plan');
});

test('two classes: /teach is the list of both', async () => {
  const r = await get('/teach', teacher); assert.equal(r.status, 200);
  assert.match(r.text, /<b>Homes 4B<\/b>/); assert.match(r.text, /<b>Homes 5A<\/b>/);
  const c = await get(`/class/${busy.id}`, teacher);
  assert.match(c.text, /<a class="backlink" href="\/teach"><span class="flip" aria-hidden="true">←<\/span> My classes<\/a>/);
});

test('the Me page: My school for a school\'s admin (to /school), not for a teacher who doesn\'t run one; My classes for both', async () => {
  const h = await get('/me', head); assert.equal(h.status, 200);
  assert.match(h.text, /<a class="panel metile" href="\/school"><span class="metile-e" aria-hidden="true">🏫<\/span><span>My school<\/span><span class="metile-sub">Homes School<\/span><\/a>/);
  assert.match(h.text, /href="\/teach"><span class="metile-e" aria-hidden="true">🍎<\/span><span>My classes<\/span>/);
  const t = await get('/me', teacher);
  assert.doesNotMatch(t.text, />My school</); assert.match(t.text, />My classes</);
  // A school admin's /school opens their school (where they manage it).
  assert.equal((await get('/school', head)).location, `/school/${school.slug}`);
});

test('what My classes no longer lists is still a tap away: Learn has the courses (Assign), live games (Host live) and brain breaks; Learn and Read are in the account menu', async () => {
  const l = await get('/learn', teacher); assert.equal(l.status, 200);
  for (const href of ['/teach/cs-quest', '/teach/cyber-defenders']) assert.ok(l.text.includes(`href="${href}"`), `Learn: ${href}`);
  assert.match(l.text, /href="\/live\?mode=[a-z-]+"/, 'Learn: Host live on the live class activities');
  // Learn's link sections (By subject, Also on Oomba, By age) went on 30 Nov 2026 (the filter is the one way to narrow):
  // the brain break activities page stays in Learn's ItemList and still opens.
  assert.match(l.text, /"url":"https?:\/\/[^"]+\/learn\/brain-break-games"/, 'Learn: the brain break activities page in its list');
  assert.equal((await get('/learn/brain-break-games', teacher)).status, 200, 'the brain break activities page opens');
  // Teachers' bars are Classroom · Build · Live: Learn and Read are in the account menu
  const menu = l.text.slice(l.text.indexOf('<details class="acctpick"'), l.text.indexOf('</details>', l.text.indexOf('<details class="acctpick"')));
  assert.match(menu, /<div class="acct-tiles">\s*<a href="\/learn" aria-current="page"><span class="acct-tile-e" aria-hidden="true">💡<\/span>Learn<\/a>/, 'Learn is a tile in the account menu, marked on /learn');
  assert.match(menu, /<a href="\/read" ><span class="acct-tile-e" aria-hidden="true">📚<\/span>Read<\/a>/, 'Read (the Story Library) too');
  // The lesson library is My library in Teaching tools for school staff (docs/decisions.md "Teaching tools holds Build
  // and My library"); the ready-made courses are on each class page.
  const lib = await get('/teach/lessons', teacher);
  assert.equal(lib.status, 302); assert.equal(lib.location, '/tools?view=library&type=plans');
});
