// Teaching tools (docs/decisions.md "Teaching tools holds Build and My library"): school staff's /tools has three tabs
// (Make, My library, Find Oomba lessons); Make has the Builder's card, one card per tool with its own way in and a
// preview of My library; My library and Find Oomba lessons are Build's shelf at /tools. Staff have no Build tab and every
// old Build address (and /teach/lessons, Lesson Folder, Studio's back link) leads here with its query kept; kids,
// students, grown-ups and the signed-out keep Build.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const F = await import('../../server/services/family.js');
const { shellFor } = await import('../../server/views/layout.js');
const { tabOf } = await import('../../server/routes/tools-home.js');
const { libraryHref } = await import('../../server/services/teacher-tools.js');
const RL = await import('../../server/services/ratelimit.js');
const { deicon } = await import('../support/deicon.js');
const { tFor, CODES } = await import('../../server/i18n/index.js');
const { q } = await import('../../server/db.js');
/** A game of this person's with a saved version (Build lists a game once something was built in it). */
async function made(owner, title, at = null) {
  const g = await games.createGame(owner.id, { title });
  await games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: owner.id, safetyStatus: 'pass' });
  if (at) await q.run('UPDATE games SET updated_at=? WHERE id=?', at, g.id);
  return await games.getGame(g.id);
}

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => RL._reset());
const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
async function get(u, path, headers = {}) {
  const r = await fetch(base + path, { headers: { ...(u ? { cookie: await cookieFor(u.id) } : {}), ...headers }, redirect: 'manual' });
  const raw = await r.text();
  return { status: r.status, text: deicon(raw), location: r.headers.get('location'), type: r.headers.get('content-type') || '' };
}
const topnav = s => (/<nav class="topnav"[\s\S]*?<\/nav>/.exec(s) || [''])[0];
const tabbar = s => (/<nav class="tabbar"[\s\S]*?<\/nav>/.exec(s) || [''])[0];
const navHrefs = s => [...s.matchAll(/class="navlink" href="([^"]+)"/g)].map(m => m[1]);
const tabHrefs = s => [...s.matchAll(/class="tab" href="([^"]+)"/g)].map(m => m[1]);

const boss = await auth.createUser({ username: 'ToolsBoss', password: 'boss-password-1', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Tools Oak' })).school;
const head = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Head', role: 'admin' })).user;
const teacher = await auth.getUser((await S.createSchoolAccount(head, oak.id, { rosterName: 'Mr Tools', role: 'teacher' })).user.id);
const pupil = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Tools Pupil' })).user;
const kid = await auth.createUser({ username: 'ToolsKid', password: 'rainbow-77' });
const mum = await auth.createUser({ username: 'ToolsMum', password: 'a-long-password-1', accountType: 'grownup' }); await F.ensureFamily(mum);

// The activities Make links to, as the site has them (official games, published).
for (const [slug, title] of [['crossword', 'Crossword'], ['mistake-hunt', 'Mistake Hunt'], ['typing-zoo', 'Typing Zoo'], ['flashcards', 'Flashcards'], ['fraction-lab', 'Fraction Lab']]) {
  if (await games.getGameBySlug(slug)) continue;
  const g = await games.createGame(boss.id, { title, source: 'seed', slug });
  const v = await games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: boss.id, safetyStatus: 'pass' });
  await q.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v.id, g.id);
}

test('the teacher\'s bars: Classroom · Teaching tools, no Build and no Live (live games start in the Hub); the phone keeps "Tools"; Teaching tools opens /tools', async () => {
  for (const who of [teacher, head]) {
    const s = await shellFor(await auth.getUser(who.id));
    assert.deepEqual(s.top.map(([k]) => k), ['classroom', 'tools']);
    assert.deepEqual(s.tabs.map(([k]) => k), ['classroom', 'tools', 'me']);
    assert.equal(s.top.find(([k]) => k === 'tools')[1], '/tools');
  }
  const r = await get(teacher, '/teach');
  assert.deepEqual(navHrefs(topnav(r.text)), ['/teach', '/tools']);
  assert.doesNotMatch(topnav(r.text) + tabbar(r.text), /href="\/live"/, 'no Live link for staff');
  assert.match(topnav(r.text), />Teaching tools</);
  assert.doesNotMatch(topnav(r.text) + tabbar(r.text), /href="\/build"/);
  assert.deepEqual(tabHrefs(tabbar(r.text)).slice(0, 3), ['/teach', '/tools', '/me']);
  assert.match(tabbar(r.text), /<span class="tab-t">Tools<\/span>/);
  // Teaching tools is current on its own pages, the tools' pages and the Builder's (Studio, the setup steps).
  for (const p of ['/tools', '/tools?view=library', '/figures', '/build/new']) assert.match(topnav((await get(teacher, p)).text), /href="\/tools" aria-current="page"/, p);
});

test('grown-ups and the signed-out keep their own Build tab and /build; kids and students have Study tools', async () => {
  for (const who of [mum]) {
    const s = await shellFor(await auth.getUser(who.id));
    assert.ok(s.top.some(([k, h]) => k === 'build' && h === '/build'), who.username);
    assert.ok(!s.top.some(([k]) => k === 'tools'));
  }
  assert.ok((await shellFor(null)).top.some(([k]) => k === 'build'));
  // Kids and students: Study tools, its My activities in place of Build (docs/decisions.md "Students: Home, Study
  // tools, Me (30 Nov)").
  for (const who of [kid, pupil]) {
    const s = await shellFor(await auth.getUser(who.id));
    assert.ok(s.top.some(([k, h]) => k === 'study' && h === '/study') && !s.top.some(([k]) => k === 'build' || k === 'tools'), who.username);
  }
  assert.equal((await get(kid, '/build')).location, '/study/mine');
  const r = await get(kid, '/study/mine');
  assert.equal(r.status, 200);
  assert.match(topnav(r.text), /href="\/study" aria-current="page"/);
  // /tools is staff's: anyone else is sent to Build, with the query kept.
  assert.equal((await get(kid, '/tools')).location, '/build');
  assert.equal((await get(kid, '/tools?view=library&type=books')).location, '/build?view=library&type=books');
  assert.equal((await get(mum, '/build?view=library')).status, 200);
});

test('Make: the title, lead, three tabs (Make current), the Builder card, one card per tool with its own way in', async () => {
  const r = await get(teacher, '/tools');
  assert.equal(r.status, 200);
  assert.match(r.text, /<h1>Teaching tools<\/h1>/);
  assert.match(r.text, /Make something for your class, then hand it out in the Hub or assign it\./);
  const tabs = [...r.text.matchAll(/<a href="([^"]+)" data-tools-tab="(\w+)"( aria-current="page")?>([^<]+)</g)].map(m => [m[2], m[1], m[4], !!m[3]]);
  assert.deepEqual(tabs, [['make', '/tools', 'Create', true], ['library', '/tools?view=library', 'My library', false], ['oomba', '/tools?view=oomba', 'Find Oomba activities', false]]);
  assert.match(r.text, /<a class="tls-build" href="\/build\/new">[\s\S]*Build your own activity or lesson[\s\S]*Describe it, paste a lesson plan or upload a PDF\. The Builder makes it and you can keep changing it\./);
  const cards = [...r.text.matchAll(/<article class="tls-tool" data-tool="(\w+)">[\s\S]*?<h3 class="tls-name" dir="auto">([^<]+)<\/h3>[\s\S]*?<a class="btn btn-primary tls-go" href="([^"]+)">([^<]+)<\/a>/g)].map(m => [m[1], m[2], m[3], m[4]]);
  assert.deepEqual(cards, [
    ['figures', 'Figures', '/figures/worksheets/new', 'Make a worksheet'],
    ['manip', 'Manipulatives', '/manipulatives', 'Open a board'],
    ['slides', 'Slides', '/decks/new', 'Make slides'],
    ['crossword', 'Crossword', '/play/crossword', 'Make a crossword'],
    ['mistakeHunt', 'Mistake Hunt', '/play/mistake-hunt', 'Make a passage'],
    ['typing', 'Typing Zoo', '/play/typing-zoo', 'Make a typing lesson'],
    ['flashcards', 'Flashcards', '/play/flashcards', 'Make flashcards'],
    ['fractionLab', 'Fraction Lab', '/play/fraction-lab', 'Make a fraction activity'],
    ['science', 'Science', '/learn/science', 'See the science activities'],  // learn.js COLLECTIONS (docs/plans/science-and-math-lab.md 1a)
    ['mathLab', 'Math Lab', '/learn/math-lab', 'See the math lab activities'],
    ['liveQuestions', 'Live activity questions', '/live/sets', 'My question sets'],
  ]);
  // Live activity questions: My question sets, and Turn your notes into a lesson (docs/decisions.md "Live games start in the Hub")
  assert.match(r.text, /data-tool="liveQuestions">[\s\S]*?<a class="tls-more small" href="\/teach\/make">Turn your notes into an activity<\/a><\/article>/);
  // Each card's way in opens for a teacher.
  // (Make slides opens a blank deck's editor: routes/teacher-decks.js)
  for (const [, , href] of cards) { const g = await get(teacher, href); if (href === '/decks/new') { assert.equal(g.status, 303); assert.match(g.location, /^\/decks\/\w+\/edit$/); } else assert.equal(g.status, 200, href); }
  await q.run('DELETE FROM teacher_decks WHERE owner_id=?', teacher.id);   // (the blank deck Make slides made: My library's preview stays empty below)
});

test('Make: My library\'s preview (search, type chips, the newest few with Open and Assign, See all)', async () => {
  const empty = await get(teacher, '/tools');
  assert.match(empty.text, /<section class="panel tls-lib"[\s\S]*Nothing here yet\./);
  for (let i = 1; i <= 7; i++) await made(teacher, `Tools game ${i}`, Date.now() - (10 - i) * 60e3);
  const r = await get(teacher, '/tools');
  const lib = (/<section class="panel tls-lib"[\s\S]*?<\/section>/.exec(r.text) || [''])[0];
  assert.match(lib, /<form class="tls-lib-q" method="get" action="\/tools" role="search"><input type="hidden" name="view" value="library">/);
  assert.match(lib, /<a class="tls-seeall" href="\/tools\?view=library">See all<\/a>/);
  assert.match(lib, /<a class="chip on" href="\/tools\?view=library">All<\/a>/);
  assert.match(lib, /href="\/tools\?view=library&amp;type=games">Activities</);
  const rows = [...lib.matchAll(/<li class="tls-row"/g)];
  assert.ok(rows.length >= 3 && rows.length <= 5, `${rows.length} rows`);
  assert.match(lib, /Tools game 7/);
  assert.doesNotMatch(lib, /Tools game 1</, 'only the newest few');
  assert.match(lib, /class="btn" href="\/studio\/[^"]+">Open<span class="sr-only">: Tools game 7/);
});

test('My library and Find Oomba lessons: Build\'s shelf at /tools, with its filters, search and collections', async () => {
  const lib = await get(teacher, '/tools?view=library&type=games&q=Tools');
  assert.equal(lib.status, 200);
  assert.match(lib.text, /data-tools-tab="library" aria-current="page"/);
  assert.match(lib.text, /<div class="shelf" data-shelf/);
  assert.match(lib.text, /<form class="ml-bar" method="get" action="\/tools"/);
  assert.match(lib.text, /value="Tools"/);
  assert.match(lib.text, /<a class="chip on" href="\/tools\?view=library&amp;type=games&amp;q=Tools"/);
  assert.match(lib.text, /href="\/build\/new" id="newgame"/, 'New lesson is there');
  assert.doesNotMatch(lib.text, /data-shelf-key="oomba"/, 'Find Oomba is a tab, not a second link in the side');
  assert.match(lib.text, /<script[^>]+src="\/js\/shelf\.js/);
  const oo = await get(teacher, '/tools?view=oomba&subject=math');
  assert.match(oo.text, /data-tools-tab="oomba" aria-current="page"/);
  assert.match(oo.text, /data-shelf-key="oomba"/);
  assert.match(oo.text, /<form class="oomba-bar" method="get" action="\/tools"/);
  // The shelf's in-place swap (public/js/shelf.js, X-Shelf) answers from /tools too.
  const sw = await get(teacher, '/tools?view=oomba', { 'X-Shelf': '1' });
  assert.match(sw.type, /json/);
  assert.equal(JSON.parse(sw.text).key, 'oomba');
  assert.equal(tabOf({ folder: 'x' }), 'library');
  assert.equal(tabOf({ view: 'all' }), 'library');
  assert.equal(tabOf({}), 'make');
});

test('redirects: /build and its views, /teach/lessons, a folder, with the query kept', async () => {
  const cases = [
    ['/build', '/tools'],
    ['/build?view=library', '/tools?view=library'],
    ['/build?view=library&type=boards&q=frac&n=120', '/tools?view=library&type=boards&q=frac&n=120'],
    ['/build?view=oomba&subject=math&grade=3', '/tools?view=oomba&subject=math&grade=3'],
    ['/build?folder=abc', '/tools?folder=abc'],
    ['/teach/lessons', '/tools?view=library&type=plans'],
  ];
  for (const [from, to] of cases) {
    const r = await get(teacher, from);
    assert.equal(r.status, 302, from);
    assert.equal(r.location, to, from);
  }
  assert.equal((await get(teacher, '/tools?view=all')).location, '/tools?view=library&type=games', 'All my games is My library\'s Games');
  // /build/new and /build/save keep working.
  assert.equal((await get(teacher, '/build/new')).status, 200);
  const g = await made(teacher, 'Saved game');
  assert.equal((await get(teacher, `/build/save?id=${g.id}`)).status, 200);
  assert.equal(await libraryHref(teacher, 'type=boards'), '/tools?view=library&type=boards');
  assert.equal(await libraryHref(kid, 'type=boards'), '/build?view=library&type=boards');
  assert.equal(await libraryHref(kid), '/build');
});

test('Studio says "← My library" for teachers (My activities, Study tools, for kids); /teach says My library; /me points at Teaching tools', async () => {
  const g = await made(teacher, 'Back link');
  assert.match((await get(teacher, `/studio/${g.id}`)).text, /<a class="backlink" href="\/tools\?view=library"><span class="flip" aria-hidden="true">←<\/span> My library<\/a>/);
  const k = await made(kid, 'Kid back');
  assert.match((await get(kid, `/studio/${k.id}`)).text, /<a class="backlink" href="\/study\/mine"><span class="flip" aria-hidden="true">←<\/span> My activities<\/a>/);
  const teach = await get(teacher, '/teach');
  assert.match(teach.text, /<a class="btn btn-primary" href="\/tools\?view=library" id="teach-folder">[\s\S]*?My library<\/a>/);
  assert.doesNotMatch(teach.text, /Lesson Folder/);
  const me = await get(teacher, '/me');
  assert.match(me.text, /<a class="btn" href="\/tools">[\s\S]*?Make an activity<\/a>/);
  assert.match(me.text, /href="\/tools\?view=library"/);
  assert.doesNotMatch(me.text, /href="\/build"/);
});

test('Figures and Manipulatives lead back with "← Teaching tools" (no sub-tabs)', async () => {
  for (const p of ['/figures', '/manipulatives', '/figures/worksheets/new']) {
    const r = await get(teacher, p);
    assert.match(r.text, /<a class="backlink fg-back" href="\/tools"><span class="flip" aria-hidden="true">←<\/span> Teaching tools<\/a>/, p);
    assert.doesNotMatch(r.text, /class="fg-tools"/, p);
  }
});

test('every language has Teaching tools\' words, with no dashes', () => {
  const keys = ['toolsHome.lead', 'toolsHome.tabs.make', 'toolsHome.build.title', 'toolsHome.build.text', 'toolsHome.recent.seeAll', 'toolsHome.recent.open', 'toolsHome.recent.empty',
    ...['figures', 'manip', 'crossword', 'mistakeHunt', 'typing', 'flashcards', 'fractionLab'].flatMap(c => [`toolsHome.cards.${c}.desc`, `toolsHome.cards.${c}.go`]),
    'js.companion.nav.toolsMake', 'js.companion.nav.toolsLibrary', 'js.companion.nav.toolsOomba'];
  for (const code of CODES.filter(c => c !== 'en-GB')) {
    const t = tFor(code);
    for (const k of keys) { assert.ok(t.own(k), `${code} ${k}`); assert.doesNotMatch(t(k), /[\u2013\u2014]/, `${code} ${k}`); }
  }
});

test('the Oomba chat sends teachers to Teaching tools: its tabs as Go there targets, the page and its tab, the how-to steps', async () => {
  const CO = await import('../../server/services/companion.js');
  const H = await import('../../server/services/companion-help.js');
  assert.deepEqual((await CO.navTargets(teacher, 'teaching-tools')).map(x => x.id), ['make', 'library', 'oomba']);
  assert.deepEqual(await CO.navTargets(kid, 'teaching-tools'), [], 'staff only');
  assert.deepEqual(await Promise.all(
    ['make', 'library', 'oomba'].map(async id => (await CO.navTarget(teacher, 'teaching-tools', id)).href)
  ), ['/tools', '/tools?view=library', '/tools?view=oomba']);
  assert.deepEqual((await CO.navTarget(teacher, 'teaching-tools', 'library')).page, { type: 'build', view: 'library' });
  assert.deepEqual(await CO.pageOf(teacher, { type: 'build', view: 'library' }), { type: 'build', view: 'library' });
  assert.ok(CO.samePage({ type: 'build', view: 'library' }, await CO.pageOf(teacher, { type: 'build', view: 'library' })));
  assert.ok(!CO.samePage({ type: 'build', view: 'library' }, { type: 'build', view: 'make' }), 'each tab is its own page');
  assert.equal((await CO.pageOf(kid, { type: 'build', view: 'library' })).view, undefined);
  for (const k of ['tools', 'myLibrary', 'findOomba']) assert.equal((await get(teacher, H.PAGES[k])).status, 200, k);
  for (const task of ['make-something', 'find-my-things', 'find-oomba-lessons']) assert.ok(H.TASKS.includes(task), task);
  const tool = CO.TOOLS.find(x => x.name === 'proposeNavigation');
  assert.ok(tool.input_schema.properties.pageType.enum.includes('teaching-tools'));
  // Oomba never names the old places to a teacher.
  for (const x of CO.TOOLS) assert.doesNotMatch(x.description, /Lesson Folder|Build page|Build tab/, x.name);
});
