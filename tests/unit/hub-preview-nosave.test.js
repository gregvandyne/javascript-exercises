// A teacher's try-out in a Hub window never saves (docs/plans/hub-teacher-area.md section 4; docs/decisions.md "Hub:
// games, quiet games and live in windows (3 Dec 2026)"; services/hub-preview.js), behind HUB_WINDOWS:
//   - ?in=hr&hpv=1 from a teacher who may use the Hub: the preview (the teacher's own path, the chooser kept): page-data
//     canSave false and hubPreview 'preview'; the frame's INIT canSave false, no save, setSave false;
//   - ?in=hr&hras=1&hrc=<class>: As a student (the token's st: the student's path) only for a teacher of that class; any
//     other teacher gets the plain preview; still nothing saved;
//   - both ignored for a student, an aide of no class, a signed-out player, a lesson step, and with HUB_WINDOWS off;
//   - the server refuses the writes such a page makes (save, score, play, poll, question sets, lesson and course
//     progress) and lets everything else through, and the same writes from any other page.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const { qa } = await import('../../server/db.js');
const HP = await import('../../server/services/hub-preview.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

const boss = await createUser({ username: 'HpvBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Preview Oak' })).school;
const staff = async n => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n, role: 'teacher' })).user.id);
const teacher = await staff('Ms Try'), other = await staff('Mr Other');
const cls = (await S.createClass(boss, oak.id, { name: 'Room 5P', teacherId: teacher.id })).class;
const kid = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ada' })).user.id);
await S.addToClass(boss, cls.id, kid.id);
const was = { homeroom: config.homeroom, homeroomUsers: config.homeroomUsers, on: config.hubWindows, users: config.hubWindowsUsers };
Object.assign(config, { homeroom: true, homeroomUsers: [teacher, other].map(u => u.username.toLowerCase()), hubWindows: true, hubWindowsUsers: [] });

// a published game anyone may open
const g0 = await games.createGame(boss.id, { title: 'Try Me', source: 'studio' });
const v0 = await games.addVersion(g0.id, '<!doctype html><html><body><canvas></canvas><script>BRB.ready && BRB.ready();</script></body></html>', { createdBy: boss.id, safetyStatus: 'pass' });
await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, current_version_id=? WHERE id=?", v0.id, v0.id, g0.id);
const game = await games.getGame(g0.id);

const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
let server, BASE;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); BASE = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { Object.assign(config, { homeroom: was.homeroom, homeroomUsers: was.homeroomUsers, hubWindows: was.on, hubWindowsUsers: was.users }); server.closeAllConnections(); server.close(); });

const pageData = text => { const m = /<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(text); return m ? JSON.parse(m[1]) : null; };
const initOf = text => { const m = /window\.__BRB_INIT__=(\{[\s\S]*?\});<\/script>/.exec(text); return m ? JSON.parse(m[1]) : null; };
/** The play page as who sees it, and its frame's INIT. */
async function play(who, qs) {
  const headers = who ? { cookie: await cookieOf(who.id) } : {};
  const r = await fetch(`${BASE}/play/${game.slug}${qs}`, { headers, redirect: 'manual' });
  assert.equal(r.status, 200, qs);
  const text = await r.text(), d = pageData(text);
  const src = (/data-src="(\/frame\/[^"]+)"/.exec(text) || [])[1];
  const f = await fetch(BASE + src.replace(/&amp;/g, '&'), { headers });
  return { d, init: initOf(await f.text()) };
}
/** A write as if from a page at `from` (its address in Referer, as the browser sends it: Referrer-Policy same-origin). */
const write = async (who, path, from, body = {}, method = 'POST') => fetch(BASE + path, {
  method, headers: { cookie: await cookieOf(who.id), 'content-type': 'application/json', origin: BASE, ...(from ? { referer: BASE + from } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body),
});

test('the preview (?hpv=1): canSave false on the page and in the frame, nothing to load; the teacher keeps their own path', async () => {
  await games.putSave(game.id, teacher.id, { level: '3' });
  const { d, init } = await play(teacher, '?in=hr&hpv=1');
  assert.equal(d.canSave, false); assert.equal(d.hubPreview, 'preview');
  assert.equal(init.canSave, false); assert.deepEqual(init.save, {}, 'the teacher\'s own save is not even read');
  assert.equal(init.setSave, false);
  assert.ok(!init.asStudent, 'a teacher previewing keeps the chooser');
  assert.ok(!init.preview, 'not the Studio\'s preview: the game is the published one, its features kept');
  // the same page without it: as before
  const plain = await play(teacher, '?in=hr');
  assert.equal(plain.d.canSave, true); assert.ok(!('hubPreview' in plain.d));
  assert.equal(plain.init.canSave, true); assert.deepEqual(plain.init.save, { level: '3' });
});

test('As a student (?hras=1&hrc=): the student path for a teacher of that class; another teacher gets the plain preview', async () => {
  const mine = await play(teacher, `?in=hr&hras=1&hrc=${cls.id}`);
  assert.equal(mine.d.hubPreview, 'student'); assert.equal(mine.d.canSave, false);
  assert.equal(mine.init.asStudent, true); assert.equal(mine.init.canSave, false);
  const theirs = await play(other, `?in=hr&hras=1&hrc=${cls.id}`);
  assert.equal(theirs.d.hubPreview, 'preview', 'not their class: no student path, still nothing saved');
  assert.ok(!theirs.init.asStudent);
  assert.equal((await play(teacher, '?in=hr&hras=1')).d.hubPreview, 'preview', 'no class: the preview');
  assert.equal((await play(teacher, '?in=hr&hras=1&hrc=../x')).d.hubPreview, 'preview', 'a class id that is not one');
  assert.equal((await play(teacher, '?hras=1&hrc=' + cls.id)).d.hubPreview, undefined, 'only inside the Hub (?in=hr)');
});

test('ignored for a student, a signed-out player and with HUB_WINDOWS off (or not on HUB_WINDOWS_USERS)', async () => {
  for (const qs of ['?in=hr&hpv=1', `?in=hr&hras=1&hrc=${cls.id}`]) {
    const k = await play(kid, qs);
    assert.ok(!('hubPreview' in k.d), `a student: ${qs}`); assert.equal(k.d.canSave, true); assert.equal(k.init.canSave, true);
    const anon = await play(null, qs);
    assert.ok(!('hubPreview' in anon.d));
  }
  config.hubWindows = false;
  try { const off = await play(teacher, '?in=hr&hpv=1'); assert.ok(!('hubPreview' in off.d)); assert.equal(off.init.canSave, true); }
  finally { config.hubWindows = true; }
  config.hubWindowsUsers = ['someone-else'];
  try { assert.ok(!('hubPreview' in (await play(teacher, '?in=hr&hpv=1')).d)); }
  finally { config.hubWindowsUsers = []; }
});

test('the server refuses a preview page\'s writes, and only those', async () => {
  const pv = `/play/${game.slug}?in=hr&hpv=1`, as = `/play/${game.slug}?in=hr&hras=1&hrc=${cls.id}`;
  await games.putSave(game.id, teacher.id, { level: '3' });
  for (const from of [pv, as]) {
    for (const [path, body] of [[`/api/games/${game.id}/save`, { data: { level: '9' } }], [`/api/games/${game.id}/score`, { score: 10 }], [`/api/games/${game.id}/play`, {}], [`/api/games/${game.id}/poll`, { item: 'a', choice: 0 }], [`/api/games/${game.id}/sets`, { items: [] }], ['/api/progress/cl1/st1/game', { event: 'start' }], ['/api/courses/some-course/step-1/complete', {}]]) {
      const r = await write(teacher, path, from, body);
      assert.equal(r.status, 403, `${path} from ${from}`);
      assert.equal((await r.json()).code, 'preview');
    }
    const del = await write(teacher, `/api/games/${game.id}/sets/S_abcdefgh`, from, {}, 'DELETE');
    assert.equal(del.status, 403, 'deleting a set');
  }
  assert.deepEqual(await games.getSave(game.id, teacher.id), { level: '3' }, 'the save is untouched');
  // reading goes on (its own save, its sets), and the same writes from anywhere else
  assert.equal((await write(teacher, `/api/games/${game.id}/save`, pv, null, 'GET')).status, 200);
  assert.equal((await write(teacher, `/api/games/${game.id}/save`, `/play/${game.slug}?in=hr`, { data: { level: '4' } })).status, 200, 'the plain Hub layer saves as before');
  assert.equal((await write(teacher, `/api/games/${game.id}/save`, null, { data: { level: '5' } })).status, 200, 'no address');
  assert.equal((await write(teacher, `/api/games/${game.id}/save`, `/class/${cls.id}/hub?hpv=1`, { data: { level: '6' } })).status, 200, 'not a play page');
  assert.deepEqual(await games.getSave(game.id, teacher.id), { level: '6' });
  // a student (or anyone the preview is not for) is never refused by it
  assert.equal((await write(kid, `/api/games/${game.id}/save`, pv, { data: { k: '1' } })).status, 200, 'a student: hpv ignored');
  assert.equal((await write(kid, `/api/games/${game.id}/save`, as, { data: { k: '2' } })).status, 200, 'a student: hras ignored');
  // flag off: as before
  config.hubWindows = false;
  try { assert.equal((await write(teacher, `/api/games/${game.id}/save`, pv, { data: { level: '7' } })).status, 200); }
  finally { config.hubWindows = true; }
});

test('isPreviewWrite: the play page\'s writes only', () => {
  for (const [m, p] of [['POST', '/api/games/x/save'], ['POST', '/api/games/x/score'], ['POST', '/api/games/x/play'], ['POST', '/api/games/x/poll'], ['POST', '/api/games/x/sets'], ['DELETE', '/api/games/x/sets/S_1'], ['POST', '/api/games/x/sets/S_1/rename'], ['POST', '/api/progress/a/b/game'], ['POST', '/api/courses/c/s/complete'], ['POST', '/api/courses/grammar-lab/topic/t/room']]) assert.equal(HP.isPreviewWrite(m, p), true, `${m} ${p}`);
  for (const [m, p] of [['GET', '/api/games/x/save'], ['GET', '/api/games/x/sets'], ['POST', '/api/games/x/like'], ['POST', '/api/games/x/rate'], ['POST', '/api/games/x/heartbeat'], ['POST', '/api/games/x/print'], ['POST', '/api/homeroom/c/staged']]) assert.equal(HP.isPreviewWrite(m, p), false, `${m} ${p}`);
});
