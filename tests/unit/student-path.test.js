// A student never gets the teacher path (docs/decisions.md "Games: a student never gets the teacher path (1 Dec 2026)"),
// on the server: the frame tells a game with a "Who's playing?" chooser to take the student's path (INIT.asStudent,
// BRB.asStudent) for a signed-in student, a lesson step or Hub handout, and Homeroom's layer for anyone who is not a
// teacher; never for a teacher (previewing too), a family grown-up, a kid with no school or a signed-out player. In
// Arithmetic Lab, Algebra Builder and Time Master a student may not save or manage a set (the teacher's path): 403
// notAllowed, and canSaveSet is false for them. The browser side: tests/unit/student-path-browser.test.js.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const RL = await import('../../server/services/ratelimit.js');
const { importGame } = await import('../../scripts/import-game.js');
const TOOLS = await import('./_tools-plan.js');

TOOLS.plansOn();
const boss = await createUser({ username: 'StuSrvBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Student Server School' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
config.homeroom = true; config.homeroomUsers = [...(config.homeroomUsers || []), teacher.username.toLowerCase()];
const A = (await S.createClass(boss, school.id, { name: 'Room 4S', grade: '4', teacherId: teacher.id })).class;
const kid = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Kim Pupil' })).user.id);
await S.addToClass(boss, A.id, kid.id);
const home = await createUser({ username: 'StuSrvHome', password: 'secret123' });   // a kid with no school
const parent = await createUser({ username: 'StuSrvParent', password: 'secret123-parent' });
await qa.run("UPDATE users SET account_type='grownup' WHERE id=?", parent.id);
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
const SLUGS = ['arithmetic-lab', 'algebra-builder', 'time-master'];
const G = Object.fromEntries(await Promise.all(
  SLUGS.map(async s => [s, await importGame(path.join(ROOT, `seed-games/${s}.html`), path.join(ROOT, `seed-games/${s}.json`), official.id)])
));
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.closeAllConnections(); server.close(); });
test.beforeEach(() => RL._reset());

/** The frame's INIT for this viewer and this play page address (the page's token, then the frame with the cookie). */
async function initOf(who, url) {
  const headers = who ? { cookie: await cookieOf(who.id) } : {};
  const page = await (await fetch(base + url, { headers, redirect: 'manual' })).text();
  const src = /data-src="(\/frame\/[^"?]+)/.exec(page);
  assert.ok(src, `${url}: a game frame`);
  const frame = await (await fetch(base + src[1], { headers })).text();
  return { student: /"asStudent":true/.test(frame), save: !/"setSave":false/.test(frame) };
}

test('isStudentViewer: a school student only; never a teacher, the admin, a family grown-up, a kid with no school or a guest', async () => {
  assert.equal(await S.isStudentViewer(kid), true);
  for (const [who, u] of [['teacher', teacher], ['admin', await getUser(boss.id)], ['grown-up', await getUser(parent.id)], ['kid with no school', await getUser(home.id)], ['nobody', null]]) assert.equal(await S.isStudentViewer(u), false, who);
});

test('the frame: the student path for a signed-in student, a Hub handout and Homeroom; the chooser for a teacher, a grown-up, a kid with no school and a signed-out player', async () => {
  for (const slug of SLUGS) {
    const r = await HO.handOut(teacher, A, { gameId: G[slug].id, to: { kind: 'desk', id: kid.id }, order: 'any' });
    assert.ok(r.ok, `${slug}: ${JSON.stringify(r)}`);
    const href = new RegExp(`/play/${slug}\\?lesson=[^"\\\\]+`).exec(JSON.stringify(await HO.deskView(A, kid, 'en')))[0].replace(/\\u0026/g, '&');
    assert.equal((await initOf(kid, `${href}&in=hr`)).student, true, `${slug}: the handout on the desk`);
    assert.equal((await initOf(kid, `/play/${slug}`)).student, true, `${slug}: a signed-in student on their own`);
    assert.equal((await initOf(home, `/play/${slug}?in=hr`)).student, true, `${slug}: in Homeroom's layer, not a teacher`);
    assert.equal((await initOf(teacher, `/play/${slug}?in=hr`)).student, false, `${slug}: a teacher previewing in the Hub`);
    assert.equal((await initOf(teacher, `/play/${slug}`)).student, false, `${slug}: a teacher`);
    assert.equal((await initOf(parent, `/play/${slug}`)).student, false, `${slug}: a family grown-up`);
    assert.equal((await initOf(home, `/play/${slug}`)).student, false, `${slug}: a kid with no school`);
    assert.equal((await initOf(null, `/play/${slug}`)).student, false, `${slug}: signed out`);
  }
});

test('a student may not reach the teacher\'s setup by other means: saving or managing a set is refused, and the frame says so', async () => {
  const items = { 'arithmetic-lab': null, 'algebra-builder': [{ a: 'solve', p: '2x+3=7', s: 'tiles', l: false }], 'time-master': null };
  for (const slug of SLUGS) {
    const id = G[slug].id;
    const post = async (who, p, body) => fetch(`${base}/api/games/${id}${p}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: await cookieOf(who.id) }, body: JSON.stringify(body) });
    const r = await post(kid, '/sets', { items: items[slug] || [{}] });
    assert.equal(r.status, 403, `${slug}: a student's save`); assert.equal((await r.json()).code, 'notAllowed');
    const list = await fetch(`${base}/api/games/${id}/sets`, { headers: { cookie: await cookieOf(kid.id) } });
    assert.equal(list.status, 403, `${slug}: a student's My worksheets`);
    assert.equal((await initOf(kid, `/play/${slug}`)).save, false, `${slug}: canSaveSet is false for a student`);
    assert.equal((await initOf(teacher, `/play/${slug}`)).save, true, `${slug}: a teacher may save`);
    // the teacher's own list still answers (their sets are theirs)
    assert.equal((await fetch(`${base}/api/games/${id}/sets`, { headers: { cookie: await cookieOf(teacher.id) } })).status, 200, slug);
  }
});
