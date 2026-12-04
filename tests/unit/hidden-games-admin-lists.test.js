// Hidden games: the admin's lists too (docs/decisions.md "Hidden games: the admin's lists too (2 Dec 2026)"). The owner,
// in their own teacher account (the platform admin), saw "all of these old games that we hid" in the Hub's Activities
// drawer: the lists filtered with mayOpenHidden, which lets the platform admin in. Opening and listing are now apart
// (services/game-focus.js): the admin still opens a hidden game by its address, but every list a teacher browses or
// searches (the Hub's drawer with its folders, shared folders and favorites, My library, Find lessons' folders, the
// chat's search and saved-activity suggestions, the lesson builder's picker, the live landing's modes) shows a hidden
// game only when one of their classes has it assigned (mayListHidden).
process.env.ARCADE = '0'; process.env.COURSES = '0';
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { qa } = await import('../../server/db.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const G = await import('../../server/services/games.js');
const F = await import('../../server/services/game-folders.js');
const ML = await import('../../server/services/my-library.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const FOCUS = await import('../../server/services/game-focus.js');
const LS = await import('../../server/services/live-setup.js');
const { searchGames } = await import('../../server/services/companion.js');
const { stepGameOk } = await import('../../server/services/lesson-draft.js');
const RL = await import('../../server/services/ratelimit.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();
await seed({ quiet: true });

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => { RL._reset(); config.arcade = false; });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const get = async (path, u) => { const r = await fetch(base + path, { headers: { accept: 'text/html', cookie: await cookieFor(u.id) }, redirect: 'manual' }); return { status: r.status, text: await r.text() }; };

// The owner: the platform admin, teaching their own class "4B Math" (and a plain teacher in the same school).
const boss = await createUser({ username: 'HglBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Hidden Lists School' })).school;
const owner = (await S.createSchoolAccount(boss, school.id, { rosterName: 'Mr Owner', role: 'teacher' })).user;
await qa.run("UPDATE users SET role='admin' WHERE id=?", owner.id);
const mate = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms Mate', role: 'teacher' })).user.id);
await TOOLS.givePlan(owner.id); await TOOLS.givePlan(mate.id);
config.homeroom = true; config.homeroomUsers = [...(config.homeroomUsers || []), owner.username.toLowerCase(), mate.username.toLowerCase()];
const math = (await S.createClass(owner, school.id, { name: '4B Math', grade: '4', teacherId: owner.id })).class;
const racer = await G.getGameBySlug('sum-racer'), gulp = await G.getGameBySlug('gulp-city'), crossword = await G.getGameBySlug('crossword');
const admin = async () => await getUser(owner.id);

// The hidden games in the owner's own folder (saved before they were hidden), a colleague's shared folder and favorites.
const mine = (await F.createFolder(await admin(), 'Fun Games')).folder;
const theirs = (await F.createFolder(mate, 'Old arcade')).folder;
for (const f of [mine, theirs]) for (const g of [racer, gulp, crossword]) {
  await qa.run("INSERT INTO game_folder_items(folder_id, kind, game_id, position, added_at) VALUES (?,'game',?,?,?)", f.id, g.id, 0, Date.now());
}
await qa.run('UPDATE game_folders SET school_id=?, shared_at=? WHERE id=?', school.id, Date.now(), theirs.id);
for (const g of [racer, gulp, crossword]) await G.toggleLike(g.id, owner.id);

const inHub = (html, g) => html.includes(`data-hritem="${g.id}"`);

test('the setup: both games are hidden official games, and the admin may open them (not list them)', async () => {
  for (const g of [racer, gulp]) {
    assert.ok(g && g.source === 'seed' && FOCUS.gameHidden(g), g && g.slug);
    assert.equal(await FOCUS.mayOpenHidden(await admin(), g), true, `${g.slug}: the admin opens it`);
    assert.equal(await FOCUS.mayListHidden(await admin(), g), false, `${g.slug}: not listed for the admin`);
    assert.equal(await HO.listable(await admin(), g), false, `${g.slug}: not in the Hub's lists`);
  }
  assert.equal(await HO.listable(await admin(), crossword), true);
});

test('the admin teacher\'s Hub catalog (drawer and phone sheet, folders, shared folders, favorites) leaves hidden games out', async () => {
  const r = await get(`/class/${math.id}/hub`, await admin());
  assert.equal(r.status, 200);
  assert.ok(!inHub(r.text, racer), 'no Sum Racer'); assert.ok(!inHub(r.text, gulp), 'no Gulp City');
  assert.ok(inHub(r.text, crossword), 'Crossword is there');
  assert.ok(!/Sum Racer|Gulp City/.test(r.text.replace(/<script[\s\S]*?<\/script>/g, '')), 'not named anywhere on the page');
});

test('My library, its folders and Find lessons\' folders leave hidden games out for the admin', async () => {
  const lib = await ML.libraryOf(await admin(), { type: 'all', limit: 200 });
  assert.ok(!lib.items.some(it => [racer.id, gulp.id].includes(it.id) || (it.cover && [racer.id, gulp.id].includes(it.cover.gameId))));
  for (const f of [mine, theirs]) {
    const col = await ML.collectionOf(await admin(), f.id);
    const ids = col.items.map(it => it.id);
    assert.ok(!ids.includes(racer.id) && !ids.includes(gulp.id), `${f.name}: ${ids}`);
    assert.ok(ids.includes(crossword.id), `${f.name} keeps Crossword`);
    const games = (await F.gamesIn(await admin(), f.id)).map(g => g.slug);
    assert.deepEqual(games, ['crossword'], f.name);
  }
  assert.ok(!(await G.favorites(await admin(), owner.id, 100)).some(g => FOCUS.gameHidden(g)));
});

test('the chat\'s search and the lesson builder\'s picker leave hidden games out for the admin', async () => {
  for (const topic of ['sum racer', 'addition', 'gulp city', 'math']) {
    const found = (await searchGames({ topic }, await admin())).map(x => x.id);
    assert.ok(!found.includes('sum-racer') && !found.includes('gulp-city'), `${topic}: ${found}`);
  }
  assert.equal(await stepGameOk(await admin(), racer), false);
  assert.equal(await stepGameOk(await admin(), gulp), false);
  assert.equal(await stepGameOk(await admin(), crossword), true);
});

test('not assigned anew from the assign page, even by the admin; still opened by its address', async () => {
  assert.equal((await get('/teach/assign?game=sum-racer', await admin())).status, 404);
  assert.equal((await get('/play/sum-racer', await admin())).status, 200);
  assert.equal((await get('/g/sum-racer', await admin())).status, 200);
  assert.equal((await get('/play/sum-racer', mate)).status, 404, 'a plain teacher does not open it');
});

test('the live landing\'s modes: a hidden mode (Quest Race) is not listed for the admin, who may still start it', async () => {
  assert.equal(await LS.modeListed(await admin(), 'quest-race'), false);
  assert.equal(await LS.modeOpen(await admin(), 'quest-race'), true);
  assert.equal(await LS.modeListed(await admin(), 'board'), true);
});

test('once one of the admin\'s classes has Sum Racer assigned, it is listed (Hub, folders, chat, lesson builder); Gulp City still is not', async () => {
  const r = await F.assignGame(await admin(), math.id, racer.id, {});
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(await FOCUS.mayListHidden(await admin(), racer), true);
  assert.equal(await FOCUS.mayListHidden(await admin(), gulp), false);
  const hub = await get(`/class/${math.id}/hub`, await admin());
  assert.ok(inHub(hub.text, racer), 'Sum Racer is in the Hub');
  assert.ok(!inHub(hub.text, gulp), 'Gulp City is not');
  assert.deepEqual((await F.gamesIn(await admin(), mine.id)).map(g => g.slug).sort(), ['crossword', 'sum-racer']);
  assert.ok((await ML.collectionOf(await admin(), mine.id)).items.some(it => it.id === racer.id));
  assert.ok((await searchGames({ topic: 'sum racer' }, await admin())).some(x => x.id === 'sum-racer'));
  assert.ok(!(await searchGames({ topic: 'gulp city' }, await admin())).some(x => x.id === 'gulp-city'));
  assert.equal(await stepGameOk(await admin(), racer), true);
  assert.equal((await get('/teach/assign?game=sum-racer', await admin())).status, 200, 'assigned again');
  // handing it out again is fine
  assert.equal(await HO.handable(await admin(), racer), true);
  // and a colleague with no class that has it still does not see it
  assert.equal(await HO.listable(mate, racer), false);
});

test('ARCADE on brings them all back for everyone', async () => {
  config.arcade = true;
  assert.equal(await HO.listable(await admin(), gulp), true);
  assert.ok((await F.gamesIn(await admin(), mine.id)).some(g => g.slug === 'gulp-city'));
});
