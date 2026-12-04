// The Score of a game step that says what its score is out of (docs/decisions.md "Canvas games on Progress: audit 6"):
// BRB.setProgress's total is kept with the best score (step_progress.outof), and a finished set counts 1 point a problem.
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1'; process.env.LOG_REQUESTS = '0';
process.env.PUBLIC_GAMES = '1';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { q, qa } = await import('../../server/db.js');
const { createUser, startSession } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const P = await import('../../server/services/progress.js');
const games = await import('../../server/services/games.js');
const { createApp } = await import('../../server/app.js');
const { deicon } = await import('../support/deicon.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const as = who => async (path, { method = 'GET', body } = {}) => {
  const headers = { cookie: await cookieFor(who.id) }; if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const raw = await r.text(); let json = null; try { json = JSON.parse(raw); } catch { /* html */ }
  return { status: r.status, text: deicon(raw), json };
};

const boss = await createUser({ username: 'ScoreBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Oak Scores' })).school;
const ana = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ana Teacher', role: 'teacher' })).user;
const cls = (await S.createClass(ana, oak.id, { name: 'Ana 5B' })).class;
const mia = (await S.createSchoolAccount(ana, oak.id, { rosterName: 'Mia Pupil' })).user; await S.addToClass(ana, cls.id, mia.id);
const leo = (await S.createSchoolAccount(ana, oak.id, { rosterName: 'Leo Pupil' })).user; await S.addToClass(ana, cls.id, leo.id);
const g = await games.createGame(boss.id, { title: 'Sets of five' });
const v = await games.addVersion(g.id, '<title>x</title><p>x</p>', { createdBy: boss.id, safetyStatus: 'pass' });
await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v.id, g.id);
const lesson = (await L.createLesson(ana, oak.id, { title: 'Five problems' })).lesson;
const step = (await L.addStep(ana, lesson.id, { kind: 'game', gameId: g.id, body: 'Play it' })).step;
const cl = (await L.assign(ana, cls.id, lesson.id, {})).classLesson;
const pal = (await S.createSchoolAccount(ana, oak.id, { rosterName: 'Pal Pupil' })).user; await S.addToClass(ana, cls.id, pal.id);
const send = (who, body) => as(who)(`/api/progress/${cl.id}/${step.id}/game`, { method: 'POST', body });
const row = async who => await P.get(cl.id, step.id, who.id);

const SC = await import('../../server/services/scores.js');
const items = async who => (await SC.classItems(cls.id)).get(`${who.id}:${cl.id}`) || [];

test('a set finished by setProgress keeps the score out of its total; the Score counts it, 1 point a problem', async () => {
  await send(mia, { event: 'progress', done: 1, total: 5, score: 1 });
  assert.deepEqual([(await row(mia)).status, (await row(mia)).outof], ['started', 5]);
  assert.deepEqual(await items(mia), [], 'part way: not scored yet');
  await send(mia, { event: 'progress', done: 5, total: 5, score: 4 });
  assert.deepEqual([(await row(mia)).status, (await row(mia)).score, (await row(mia)).outof], ['done', 4, 5]);
  assert.deepEqual((await items(mia)).map(it => [it.kind, it.earned, it.possible]), [['game', 4, 5]]);
  // the end card's gameOver after it (the same score, no total): the total stays
  await send(mia, { event: 'end', score: 4, won: false });
  assert.deepEqual([(await row(mia)).score, (await row(mia)).outof], [4, 5]);
  // the gradebook: Score 80% 4/5, the step cell 4/5
  const gb = (await P.classProgress(cls.id)).students.find(p => p.id === mia.id);
  assert.deepEqual(gb.score, { earned: 4, possible: 5, pct: 80 });
  const page = (await as(ana)(`/class/${cls.id}/progress/${cl.id}`)).text;
  assert.match(page, /<span class="st-score" dir="ltr">4\/5<\/span>/);
});

test('a better bare score (no total) drops the total: a number with no maximum is never a percentage', async () => {
  await send(leo, { event: 'progress', done: 3, total: 3, score: 2 });
  assert.equal((await row(leo)).outof, 3);
  await send(leo, { event: 'score', score: 40 });
  assert.deepEqual([(await row(leo)).score, (await row(leo)).outof], [40, null]);
  assert.deepEqual(await items(leo), []);
  // a later set with a total that is not better keeps the bare best as it is
  await send(leo, { event: 'progress', done: 3, total: 3, score: 3 });
  assert.deepEqual([(await row(leo)).score, (await row(leo)).outof], [40, null]);
});

test('a bare score alone (an older game, BRB.gameOver only) is done but not scored; a later finished set with its total is', async () => {
  await send(pal, { event: 'end', score: 3, won: true });
  assert.deepEqual([(await row(pal)).status, (await row(pal)).score, (await row(pal)).outof], ['done', 3, null]);
  assert.deepEqual(await items(pal), []);
  await send(pal, { event: 'progress', done: 3, total: 3, score: 3 });
  assert.deepEqual([(await row(pal)).score, (await row(pal)).outof], [3, 3], 'the same score, now with what it is out of');
  assert.deepEqual((await items(pal)).map(it => [it.kind, it.earned, it.possible]), [['game', 3, 3]]);
});

// Audit 6, item 3: "Farm Sums: Carry the Ten" kept its 3-digit problems (719 + 183) after a re-save. Moving to the newest
// kit (on a re-save, and now where a version is played: routes/games.js playedHtml) swaps the pinned tag and nothing else.
test('moving an activity to the newest kit changes only its kit tag: the problems are the activity\'s own', async () => {
  const { canvasTag, activityData, canvasVersion, CANVAS_LATEST } = await import('../../server/services/canvaskit.js');
  const { upgradeCanvas } = await import('../../server/builder/activity-data.js');
  const { playedHtml } = await import('../../server/routes/games.js');
  const data = { config: { lang: 'en', support: 'guided', supports: ['guided'], count: 3, fresh: false }, task: { title: 'Farm Sums: Carry the Ten' },
    problems: [{ tool: 'digits.add', a: 719, b: 183 }, { tool: 'digits.add', a: 456, b: 278 }, { tool: 'digits.add', a: 38, b: 47 }], gen: null, steps: {}, hints: {} };
  const page = kit => `<title>Farm Sums</title>\n${canvasTag(kit)}\n<div id="oc-app"></div>\n<script type="application/json" id="oc-activity">\n${JSON.stringify(data)}\n</script>\n<script>Oc.activity(JSON.parse(document.getElementById('oc-activity').textContent));</script>`;
  for (const kit of ['1.5.0', '1.6.0']) {
    const up = upgradeCanvas(page(kit));
    assert.equal(canvasVersion(up), CANVAS_LATEST);
    assert.equal(up, page(CANVAS_LATEST), `${kit}: the same page with the newest tag, byte for byte`);
    assert.deepEqual(activityData(up).data.problems, data.problems, 'the 3-digit problems were there before the upgrade');
    assert.equal(playedHtml({ id: `v-${kit}`, html: page(kit) }), up, 'played on the newest kit');
  }
  assert.equal(upgradeCanvas(page(CANVAS_LATEST)), null, 'nothing to do on the newest kit');
  // data the newest kit does not take keeps its own kit when played
  const bad = page('1.6.0').replace('"a":38', '"a":"x"');
  assert.equal(playedHtml({ id: 'v-bad', html: bad }), bad);
  assert.equal(playedHtml({ id: 'v-arcade', html: '<p>not an activity</p>' }), '<p>not an activity</p>');
});

test('sets finished before the fix: a classroom activity\'s done step gets its set size once, where the score fits', async () => {
  const { canvasTag } = await import('../../server/services/canvaskit.js');
  const { setting } = await import('../../server/db.js');
  const data = { config: { lang: 'en', support: 'guided', supports: ['guided'], count: 2, fresh: false }, task: { title: 'Barnyard' },
    problems: [{ tool: 'digits.add', a: 64, b: 58 }, { tool: 'digits.add', a: 93, b: 19 }, { tool: 'digits.add', a: 27, b: 15 }], gen: null, steps: {}, hints: {} };
  const ag = await games.createGame(boss.id, { title: 'Barnyard' });
  const av = await games.addVersion(ag.id, `<title>B</title>\n${canvasTag('1.6.0')}\n<div id="oc-app"></div>\n<script type="application/json" id="oc-activity">\n${JSON.stringify(data)}\n</script>\n<script>Oc.activity(JSON.parse(document.getElementById('oc-activity').textContent));</script>`, { createdBy: boss.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", av.id, ag.id);
  const les = (await L.createLesson(ana, oak.id, { title: 'Barnyard' })).lesson;
  const st = (await L.addStep(ana, les.id, { kind: 'game', gameId: ag.id, body: 'Play' })).step;
  const acl = (await L.assign(ana, cls.id, les.id, {})).classLesson;
  const old = async (who, score) => { await as(who)(`/api/progress/${acl.id}/${st.id}/game`, { method: 'POST', body: { event: 'end', score, won: true } }); };
  await old(mia, 3); await old(leo, 9);
  assert.equal((await P.get(acl.id, st.id, mia.id)).outof, null);
  await setting('progress.outof.backfill2', '0');
  assert.equal(await P.backfillOutof(), 1, 'the fixed problems are the set (3); a score of 9 does not fit');
  assert.deepEqual([(await P.get(acl.id, st.id, mia.id)).outof, (await P.get(acl.id, st.id, leo.id)).outof], [3, null]);
  assert.equal((await P.get(cl.id, step.id, leo.id)).outof, null, 'a game that is not an activity is left as it was (a bare 40)');
  assert.equal(await P.backfillOutof(), 0, 'once');
});

test('audit 6 follow-up: the backfill reads the versions a student could have played, never one saved after, never a guess', async () => {
  const { canvasTag } = await import('../../server/services/canvaskit.js');
  const { setting } = await import('../../server/db.js');
  // A column game from the Builder's plan path (a generator, 8 a set) on 1.6.0, as Barnyard Add-Up was.
  const pageOf = (count, kit = '1.6.0') => `<title>B</title>\n${canvasTag(kit)}\n<div id="oc-app"></div>\n<script type="application/json" id="oc-activity">\n${JSON.stringify({ config: { lang: 'en', support: 'guided', supports: ['guided'], count }, task: { title: 'Barnyard Add-Up' }, gen: { tool: 'digits.add', digits: 2, regroup: 'some' }, steps: {}, hints: {} })}\n</script>\n<script>Oc.activity(JSON.parse(document.getElementById('oc-activity').textContent));</script>`;
  assert.deepEqual([P.setSizeOf(pageOf(8)), P.setSizeOf(pageOf(6, '1.6.1')), P.setSizeOf('<p>arcade</p>')], [8, 6, null]);
  const T0 = Date.now() - 3600e3;
  const gameWith = async (title, list) => {
    const gg = await games.createGame(boss.id, { title });
    const vs = [];
    for (const [html, at] of list) { const vv = await games.addVersion(gg.id, html, { createdBy: boss.id, safetyStatus: 'pass' }); await qa.run('UPDATE game_versions SET created_at=? WHERE id=?', at, vv.id); vs.push(vv); }
    await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", vs.at(-1).id, gg.id);
    const les = (await L.createLesson(ana, oak.id, { title })).lesson;
    const st = (await L.addStep(ana, les.id, { kind: 'game', gameId: gg.id, body: 'Play' })).step;
    return { st, acl: (await L.assign(ana, cls.id, les.id, {})).classLesson };
  };
  const play = async (x, who, score, at) => {
    await as(who)(`/api/progress/${x.acl.id}/${x.st.id}/game`, { method: 'POST', body: { event: 'end', score, won: true } });
    await qa.run('UPDATE step_progress SET done_at=?, updated_at=? WHERE class_lesson_id=? AND step_id=? AND user_id=?', at, at, x.acl.id, x.st.id, who.id);
  };
  // Played 8/8 on the set of 8; re-saved later as a set of 6 (the published version now): the first run read only the
  // published version (8 does not fit in 6) and left it unscored. The version played is the one before.
  const barn = await gameWith('Barnyard Add-Up', [[pageOf(8), T0], [pageOf(6, '1.6.1'), T0 + 20e3]]);
  await play(barn, mia, 8, T0 + 10e3);
  // Two sets saved before the play (5, then 8): a score of 7 fits only the 8; a score of 4 fits both, so it stays unknown.
  const two = await gameWith('Two sets', [[pageOf(5), T0], [pageOf(8), T0 + 5e3]]);
  await play(two, mia, 7, T0 + 10e3); await play(two, leo, 4, T0 + 10e3);
  // A game whose earlier version was not an activity: that one could have been the one played.
  const mixed = await gameWith('Mixed', [['<title>x</title><p>arcade</p>', T0], [pageOf(8), T0 + 5e3]]);
  await play(mixed, mia, 8, T0 + 10e3);
  await setting('progress.outof.backfill2', '0');
  assert.equal(await P.backfillOutof(), 2);
  assert.equal((await P.get(barn.acl.id, barn.st.id, mia.id)).outof, 8, 'Barnyard: 8/8 counts');
  assert.deepEqual([(await P.get(two.acl.id, two.st.id, mia.id)).outof, (await P.get(two.acl.id, two.st.id, leo.id)).outof], [8, null], 'never a guess between sizes');
  assert.equal((await P.get(mixed.acl.id, mixed.st.id, mia.id)).outof, null);
  assert.deepEqual((await SC.classItems(cls.id)).get(`${mia.id}:${barn.acl.id}`).map(it => [it.kind, it.earned, it.possible]), [['game', 8, 8]]);
  assert.equal(await P.backfillOutof(), 0, 'once');
});
