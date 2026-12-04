// A simpler teacher home (docs/decisions.md "A simpler teacher home"): /teach has one button at the top (Lesson Folder,
// /build), and each class card opens the class in its views: Homeroom (only for a teacher who passes the Homeroom gate:
// the flag, HOMEROOM_USERS and the Teacher plan), Classroom and Dashboard. The /build heading says "Build lessons" for
// school staff; kids still build games. What left /teach is still reachable: the summary page, the Live tab, /build.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const TOOLS = await import('./_tools-plan.js');
const { deicon } = await import('../support/deicon.js');
TOOLS.plansOn();

const boss = await auth.createUser({ username: 'SimpleBoss', password: 'boss-password-1', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Admin University' })).school;
const greg = await auth.getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Greg Room', role: 'teacher' })).user.id);
const pat = await auth.getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Pat Plain', role: 'teacher' })).user.id);
const listed = await auth.getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Lee Listed', role: 'teacher' })).user.id);
await TOOLS.givePlan(greg.id);
const classes = Object.fromEntries(await Promise.all(
  [greg, pat, listed].map(async u => [u.id, [(await S.createClass(boss, school.id, { name: '4B Math', teacherId: u.id })).class, (await S.createClass(boss, school.id, { name: '5C Art', teacherId: u.id })).class]])
));
// Greg is on the list with the Teacher plan; Lee is on the list without it (both pass the Hub's gate); Pat is on neither.
Object.assign(config, { homeroom: true, homeroomUsers: [greg.username.toLowerCase(), listed.username.toLowerCase()] });
const kid = await auth.createUser({ username: 'SimpleKid', password: 'rainbow-77' });

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.closeAllConnections(); server.close(); });
const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const get = async (path, u) => { const r = await fetch(base + path, { headers: { accept: 'text/html', cookie: await cookieFor(u.id) }, redirect: 'manual' }); return { status: r.status, text: deicon(await r.text()) }; };
const cardViews = (text, c) => {
  const at = text.indexOf(`<b>${c.name}</b>`), card = text.slice(at, text.indexOf('</nav>', at));
  return [...card.matchAll(/<a class="btn btn-sm cc-view" href="([^"]+)" data-view="([^"]+)">/g)].map(m => `${m[2]} ${m[1]}`);
};

test('the top of /teach: one My library button to Teaching tools, nothing else', async () => {
  for (const u of [greg, pat]) {
    const r = await get('/teach', u); assert.equal(r.status, 200);
    const top = r.text.slice(r.text.indexOf('class="pagehead th-head"'), r.text.indexOf('id="my-classes"'));
    assert.deepEqual([...top.matchAll(/<a class="btn[^"]*" href="([^"]+)"[^>]*>/g)].map(m => m[1]), ['/tools?view=library']);
    assert.match(top, /<a class="btn btn-primary" href="\/tools\?view=library" id="teach-folder">📁 My library<\/a>/);
    for (const gone of ["This week's summary", 'Host a live activity', 'Assign a game', 'Open class', 'Make a game', 'Turn a lesson into a game', 'My activities and folders']) assert.ok(!r.text.includes(gone), `gone: ${gone}`);
  }
});

test('class cards: Homeroom, Classroom and Dashboard for a teacher who passes the Homeroom gate; Classroom and Dashboard for everyone else', async () => {
  // (the Hub is free for every teacher since 30 Nov, docs/decisions.md "The Hub is free for every teacher": HOMEROOM and
  // HOMEROOM_USERS are the gate, with or without the Teacher plan)
  const r = await get('/teach', greg);
  for (const u of [greg, listed]) {
    const t = u === greg ? r.text : (await get('/teach', u)).text;
    for (const c of classes[u.id]) assert.deepEqual(cardViews(t, c), [`homeroom /class/${c.id}/hub`, `classroom /class/${c.id}`, `dashboard /class/${c.id}/dashboard`], u.username);
  }
  assert.match(r.text, /class="cc-acts cc-views cc-views-3"/);
  assert.match(r.text, /<span class="cc-school small muted">Admin University<\/span><a class="cc-name cc-link" href="[^"]+"><b>4B Math<\/b><\/a>/, 'the school and the class name stay');
  assert.match(r.text, /0 students/); assert.match(r.text, /✅ All caught up/);
  // not on the list: no Homeroom button
  for (const u of [pat]) {
    const t = (await get('/teach', u)).text;
    for (const c of classes[u.id]) assert.deepEqual(cardViews(t, c), [`classroom /class/${c.id}`, `dashboard /class/${c.id}/dashboard`], u.username);
    assert.ok(!t.includes('/hub"'), 'no Homeroom link at all'); assert.match(t, /class="cc-acts cc-views cc-views-2"/);
  }
  // the flag off: nobody gets Homeroom
  config.homeroom = false;
  try { assert.ok(!(await get('/teach', greg)).text.includes('data-view="homeroom"')); } finally { config.homeroom = true; }
  // each button opens what it says
  const [c] = classes[greg.id];
  for (const path of [`/class/${c.id}/hub`, `/class/${c.id}`, `/class/${c.id}/dashboard`]) assert.equal((await get(path, greg)).status, 200, path);
  assert.equal((await get(`/class/${classes[pat.id][0].id}/hub`, pat)).status, 404, 'no Homeroom without the gate');
  assert.equal((await get(`/class/${classes[listed.id][0].id}/hub`, listed)).status, 200, 'listed, no Teacher plan: the Hub');
});

test('what left /teach is still reachable: the summary, live activities in the Hub, Teaching tools (staff\'s /build); a kid\'s /build is Study tools', async () => {
  assert.equal((await get('/teach/summary', pat)).status, 200);
  assert.match((await get('/me', pat)).text, /href="\/teach\/summary"/, "This week's summary is on the Me page");
  // Live activities start in a class's Hub (docs/decisions.md "Live games start in the Hub (30 Nov)"): no Live tab, and
  // /live still answers (never a 404).
  if (config.liveClassroom) { assert.doesNotMatch((await get('/teach', greg)).text, /class="tab" href="\/live"/, 'no Live tab'); assert.notEqual((await get('/live', greg)).status, 404, '/live answers'); }
  assert.equal((await get('/build', pat)).status, 302, 'staff: /build is Teaching tools');
  assert.match((await get('/tools', pat)).text, /<h1>Teaching tools<\/h1>/);
  // A kid's /build is My activities in Study tools (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)").
  const kr = await fetch(base + '/build', { headers: { accept: 'text/html', cookie: await cookieFor(kid.id) }, redirect: 'manual' });
  assert.equal(kr.status, 302); assert.equal(kr.headers.get('location'), '/study/mine');
  const k = await get('/study/mine', kid); assert.equal(k.status, 200);
  assert.match(k.text, /<h1>Study tools<\/h1>/); assert.ok(!k.text.includes('Build lessons'));
});
