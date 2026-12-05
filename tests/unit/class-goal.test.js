// The class goal on the dashboard's points (services/dash.js goalAction, goalView; routes/dash.js POST points
// { action: goal }; public/js/dash-class5.js; the chat's doAction setClassGoal and clearClassGoal) and a student's points
// by period (services/dash.js pointsPeriod: This week, This month, This school year, All time), from docs/decisions.md
// "Students: Home, Study tools, Me (30 Nov)".
import './_setup.js';
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { MIGRATIONS, q } = await import('../../server/db.js');
const RL = await import('../../server/services/ratelimit.js');
const S = await import('../../server/services/schools.js');
const D = await import('../../server/services/dash.js');
const AC = await import('../../server/services/companion-actions/index.js');

let server, base;
test.before(async () => { server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => RL._reset());

const post = (p, body, cookie = '') => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body || {}) });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
let n = 0;
const uname = p => `${p}${++n}x${Date.now() % 1000}`.slice(0, 16);
async function school() {
  const admin = await createUser({ username: uname('GAdm'), password: 'admin-pass-12345' });
  const s = (await S.createSchool({ id: admin.id }, { name: `Goal School ${++n}` })).school;
  await S.addMember({ id: admin.id }, s.id, admin.id, 'admin', { rosterName: 'Ms Admin' });
  const teacher = await createUser({ username: uname('GTch'), password: 'teach-pass-12345' });
  await S.addMember({ id: admin.id }, s.id, teacher.id, 'teacher', { rosterName: 'Mr Teach' });
  const c = (await S.createClass({ id: teacher.id }, s.id, { name: 'Class 4B', grade: '4' })).class;
  const kid = async name => { const u = (await S.createSchoolAccount({ id: admin.id }, s.id, { rosterName: name, grade: '4' })).user; await S.addToClass({ id: admin.id }, c.id, u.id, 'student'); return await getUser(u.id); };
  const a = await kid('Ada Apple'), b = await kid('Ben Birch');
  return { s, teacher: await getUser(teacher.id), c: await S.getClass(c.id), a, b, tc: await cookieFor(teacher.id), ac: await cookieFor(a.id) };
}
const goal = (x, body, cookie = x.tc) => post(`/api/dash/${x.c.id}/points`, { action: 'goal', ...body }, cookie);
const award = (x, user, reason = 'teamwork') => post(`/api/dash/${x.c.id}/points`, { action: 'award', user, reason }, x.tc);

test('migration 0155 adds the goal to dash_class, after 0154', async () => {
  const names = MIGRATIONS.map(m => m[0]);
  assert.ok(names.indexOf('0155_dash_class_goal') > names.indexOf('0154_chat_item_versions'));
  assert.ok((await q.all("SELECT name FROM pragma_table_info('dash_class')")).some(c => c.name === 'goal'));
});

test('a new goal starts at 0 and counts whole-class points since it was set; change keeps the count, a new one restarts; students and the projector read it', async () => {
  const x = await school();
  await award(x, 'class'); await award(x, x.a.id);    // points before the goal: they stay, and the goal does not count them
  let r = await goal(x, { goal: 'set', name: '  a movie   afternoon ', target: 4 });
  assert.equal(r.status, 200);
  let v = await r.json();
  const { since, ...rest } = v.goal;
  assert.deepEqual(rest, { name: 'a movie afternoon', target: 4, n: 0, reached: false }, 'starts at 0');
  assert.ok(since > Date.now() - 60e3, 'it knows when it was set (the "since" day)');
  assert.equal(v.cls.n, 1, 'the whole-class points stay');
  await award(x, 'class'); await award(x, x.a.id);    // a student's own point does not count toward the class goal
  assert.equal((await D.goalView(x.c)).n, 1);
  // The student's own view carries it (Home's My points, the student's dashboard widget).
  assert.deepEqual((await D.pointsMine(x.c, x.a.id)).goal, await D.goalView(x.c));
  // Change the reward only: progress keeps counting from when it was set.
  // Only the reward or the target changes: the count stays.
  v = await (await goal(x, { goal: 'set', name: 'extra recess', target: 3 })).json();
  assert.equal(v.goal.name, 'extra recess'); assert.equal(v.goal.n, 1); assert.equal(v.goal.since, since);
  await award(x, 'class'); await award(x, 'class'); await award(x, 'class');
  assert.equal((await D.goalView(x.c)).n, 3); assert.equal((await D.goalView(x.c)).reached, true, 'reached by points, never past the target');
  // A goal set after one was reached: a new goal, from 0.
  v = await (await goal(x, { goal: 'set', name: 'a class picnic', target: 5 })).json();
  assert.equal(v.goal.n, 0); assert.equal(v.goal.reached, false);
  // Marked reached by hand; then cleared.
  const y = await school();
  await goal(y, { goal: 'set', name: 'a class picnic', target: 50 });
  assert.equal((await (await goal(y, { goal: 'reached' })).json()).goal.reached, true);
  assert.equal((await (await goal(y, { goal: 'clear' })).json()).goal, null);
  assert.equal(await D.goalView(y.c), null);
  assert.equal((await goal(y, { goal: 'reached' })).status, 400, 'no goal to mark');
  // After it is removed, a new goal starts at 0 too.
  await award(x, 'class');
  await goal(x, { goal: 'clear' }); await goal(x, { goal: 'set', name: 'a picnic', target: 5 });
  assert.equal((await D.goalView(x.c)).n, 0);
  // Start again: the class's points, and so the goal, back to zero; it counts on from there.
  await award(x, 'class');
  await post(`/api/dash/${x.c.id}/points`, { action: 'reset' }, x.tc);
  assert.equal((await D.goalView(x.c)).n, 0);
  await award(x, 'class');
  assert.equal((await D.goalView(x.c)).n, 1);
});

test('the reward goes through the text filter and never names a student; only the class\'s teacher may set it', async () => {
  const x = await school();
  for (const name of ['', 'fuck yeah', 'Ada gets a prize', 'A treat for ben', 'call 555-123-4567', '[student 1] party', 'x'.repeat(41)]) {
    const r = await goal(x, { goal: 'set', name, target: 10 });
    if (name.length > 40) { assert.equal(r.status, 200, 'a long name is cut to 40'); assert.equal((await D.goalView(x.c)).name.length, 40); await goal(x, { goal: 'clear' }); continue; }
    assert.equal(r.status, 400, name); assert.match((await r.json()).error, /short reward/);
  }
  for (const target of [0, -3, 1000, 2.5, 'ten']) assert.equal((await goal(x, { goal: 'set', name: 'a party', target })).status, 400, String(target));
  assert.equal((await goal(x, { goal: 'set', name: 'a party', target: 5 }, x.ac)).status, 404, 'a student cannot set it');
  const other = await school();
  assert.equal((await goal(x, { goal: 'set', name: 'a party', target: 5 }, other.tc)).status, 404, 'another class\'s teacher cannot');
  assert.equal(await D.goalView(x.c), null);
});

test('the chat: doAction setClassGoal and clearClassGoal plan, run with the same rules, and undo', async () => {
  const x = await school();
  const ctx = { page: { classId: x.c.id }, names: [], lang: 'en' };
  const a = AC.ACTIONS.setClassGoal, cl = AC.ACTIONS.clearClassGoal;
  assert.ok(a && cl);
  const p = await a.plan(x.teacher, ctx, { name: 'a movie afternoon', target: 20 });
  assert.equal(p.data.target, 20);
  const r = await a.run(x.teacher, p.data);
  assert.equal(r.ok, true); assert.equal(r.landed, true);
  assert.equal((await D.goalView(x.c)).name, 'a movie afternoon');
  await a.undo(x.teacher, r.undo);
  assert.equal(await D.goalView(x.c), null, 'undo puts back no goal');
  await a.run(x.teacher, p.data);
  const c2 = await cl.plan(x.teacher, ctx, {});
  const r2 = await cl.run(x.teacher, c2.data);
  assert.equal(r2.landed, true); assert.equal(await D.goalView(x.c), null);
  await cl.undo(x.teacher, r2.undo);
  assert.equal((await D.goalView(x.c)).target, 20);
  assert.ok((await a.plan(x.a, { page: {}, names: [], lang: 'en' }, { name: 'x', target: 2 })).error, 'a student has no dashboard to set it on');
});

test('the widget draws the goal on the projector side (not private) and the goal button only for the teacher', () => {
  const src = fs.readFileSync('public/js/dash-class5.js', 'utf8');
  const fn = src.slice(src.indexOf('function drawGoal('), src.indexOf('// ---------------------------------------------------------------- mood check-in'));
  assert.match(fn, /const goalBox = el\('div', 'dw5-goal'\)/);
  assert.match(fn, /ibtn\('🎯', W\.goalSet, 'btn btn-sm dw-private dw5-goalbtn'\)/);
  const W = JSON.parse(fs.readFileSync('server/i18n/locales/en.json', 'utf8')).dash.w.score;
  for (const k of ['goalSet', 'goalEdit', 'goalLine', 'goalOf', 'goalDone', 'studentsTotal']) assert.ok(W[k], k);
  assert.match(W.goalOf, /whole-class points since \{day\}/, 'the goal says what it counts and since when');
  assert.match(fn, /fill\(W\.studentsTotal \|\| W\.classTotal, \{ n: p\.total/, 'the students\' own points added up, said as such');
});

test('points by period: This week from Monday, This month, This school year from 1 August, All time; theirs and the class\'s, never another student\'s', async () => {
  const x = await school();
  const tz = 'America/New_York';
  await S.updateSchool({ id: x.teacher.id }, x.s.id, { settings: { timeZone: tz } });
  assert.equal(D.periodStart('week', '2026-11-30'), '2026-11-30', 'a Monday');
  assert.equal(D.periodStart('week', '2026-12-06'), '2026-11-30', 'Sunday belongs to the week from Monday');
  assert.equal(D.periodStart('month', '2026-11-30'), '2026-11-01');
  assert.equal(D.periodStart('year', '2026-11-30'), '2026-08-01');
  assert.equal(D.periodStart('year', '2027-03-02'), '2026-08-01');
  const now = Date.UTC(2026, 10, 30, 17);   // Monday 30 Nov, noon in New York
  const at = (y, m, d) => Date.UTC(y, m - 1, d, 17);
  const add = async (user, when, reason = 'teamwork') => await q.run('INSERT INTO dash_point_awards(id, class_id, user_id, reason, by_id, at) VALUES (?,?,?,?,?,?)', `aw${++n}`, x.c.id, user, reason, x.teacher.id, when);
  await add(x.a.id, at(2026, 11, 30), 'kind');      // this week
  await add(null, at(2026, 11, 30), 'teamwork');    // the class, this week
  await add(x.a.id, at(2026, 11, 29), 'focus');     // Sunday: last week, this month
  await add(x.a.id, at(2026, 9, 10), 'effort');     // this school year
  await add(x.a.id, at(2026, 7, 20), 'brave');      // last school year
  await add(x.b.id, at(2026, 11, 30), 'helpful');   // another student: never counted
  await q.run('INSERT INTO dash_points(class_id, user_id, reason, n, at) VALUES (?,?,?,?,?)', x.c.id, x.a.id, 'kind', 7, now);
  await q.run('INSERT INTO dash_class_points(class_id, reason, n, at) VALUES (?,?,?,?)', x.c.id, 'teamwork', 2, now);
  await add(x.a.id, at(2026, 11, 30), 'kind'); await add(x.a.id, at(2026, 11, 30), 'kind');   // the same reason three times today
  const wk = await D.pointsPeriod(x.c, x.a.id, 'week', now);
  assert.equal(wk.n, 3, 'their own points only');
  assert.equal(wk.cls, 1, 'the whole class\'s, apart');
  assert.deepEqual(wk.recent.map(r => [r.reason, r.count]), [['kind', 3]], 'their own awards only, repeats as one row');
  assert.equal((await D.pointsPeriod(x.c, x.a.id, 'month', now)).n, 4);
  assert.equal((await D.pointsPeriod(x.c, x.a.id, 'year', now)).n, 5);
  const all = await D.pointsPeriod(x.c, x.a.id, 'all', now);
  assert.deepEqual([all.n, all.cls], [7, 2], 'All time: the kept counts, theirs and the class\'s apart');
  assert.ok(all.recent.length <= D.PERIOD_RECENT);
  assert.equal((await D.pointsPeriod(x.c, x.a.id, 'nonsense', now)).period, 'week', 'the default is This week');
  for (const p of D.POINT_PERIODS) assert.ok(!(await D.pointsPeriod(x.c, x.a.id, p, now)).recent.some(r => r.reason === 'helpful'), `${p}: never another student's`);
});
