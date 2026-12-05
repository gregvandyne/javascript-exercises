// Time Master on the class's pages, through the real routes: assigned work gets its credit (the step started at the
// first settled problem and done, with its score, at the last, as BRB.setProgress sends it), and a Learn game played on
// the student's own shows under "Also played" on the class Progress page and the student's page: the class's staff only,
// the class's students only, plays from while they were in the class, never a play opened from a lesson step, and any
// Learn game, not only Time Master. Find on Oomba (the class's Lessons tab) lists Time Master to assign.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reset, call, publish, official, teacher, teacher2, games, cls, mia, leo, zed, q } from './_live.js';
import * as L from '../../server/services/lessons.js';
import * as gameSets from '../../server/services/game-sets.js';
import { alsoPlayed } from '../../server/services/also-played.js';
import * as P from '../../server/services/progress.js';
import { timeMasterLevels, progOf } from '../../server/services/time-master-levels.js';

const tm = async () => {
  const g = (await games.getGameBySlug('time-master')) || (await publish(official, '<!doctype html><title>t</title><p>tm</p>', { source: 'seed', slug: 'time-master', title: 'Time Master' }));
  await q.run("UPDATE games SET shelf='learn' WHERE id=?", g.id);
  return games.getGame(g.id);
};
const play = (g, user, via) => call(`/api/games/${g.id}/play`, { method: 'POST', body: via === undefined ? {} : { via }, user });
const score = (g, user, s, label) => call(`/api/games/${g.id}/score`, { method: 'POST', body: { score: s, label }, user });

test('assigned: started at the first settled problem, done with its score at the last, no end screen', async () => {
  reset();
  const g = await tm();
  const set = await gameSets.save(g.id, teacher.id, [{ b: '35', p: ['l1'], n: 4, s: 0 }], null, 'time-master', { title: 'Clocks, week 3' });
  const r = await call('/api/teach/assign-game', { method: 'POST', body: { gameId: g.id, classId: cls.id, opts: `chapter=${set.id}&lock=1` }, user: teacher });
  assert.equal(r.status, 200, r.text);
  const cl = (await L.classLessons(cls.id)).find(x => x.title === 'Clocks, week 3');
  const step = (await L.steps(cl.lesson_id))[0];
  // opened from the step: a play recorded as the lesson's (public/js/play.js sends via 'lesson')
  assert.equal((await play(g, mia, 'lesson')).status, 200);
  const send = body => call(`/api/progress/${cl.id}/${step.id}/game`, { method: 'POST', body, user: mia });
  for (let d = 1; d <= 4; d++) assert.equal((await send({ event: 'progress', done: d, total: 4, score: d === 2 ? 1 : d - (d > 2 ? 1 : 0) })).status, 200);
  const gb = await call(`/class/${cls.id}/progress`, { user: teacher });
  assert.equal(gb.status, 200);
  assert.match(gb.text, /Clocks, week 3/);
  const lp = await call(`/class/${cls.id}/progress/${cl.id}`, { user: teacher });
  assert.match(lp.text, /st-score[^>]*>3\/4</, 'done with its score out of the set at the last problem, no end screen');
  // the lesson's play is the lesson's: it is not "Also played"
  assert.equal((await alsoPlayed(cls.id)).get(mia.id), undefined);
});

test('assigned Plan Ahead: progress after each of its 10 problems, done with its score at the last', async () => {
  reset();
  const g = await tm();
  const set = await gameSets.save(g.id, teacher.id, [{ b: '35', p: ['l6'], n: 0, s: 0 }], null, 'time-master', { title: 'Plan ahead, week 5' });
  assert.equal((await call('/api/teach/assign-game', { method: 'POST', body: { gameId: g.id, classId: cls.id, opts: `chapter=${set.id}&lock=1` }, user: teacher })).status, 200);
  const cl = (await L.classLessons(cls.id)).find(x => x.title === 'Plan ahead, week 5');
  const step = (await L.steps(cl.lesson_id))[0];
  const send = body => call(`/api/progress/${cl.id}/${step.id}/game`, { method: 'POST', body, user: mia });
  assert.equal((await send({ event: 'progress', done: 1, total: 10, score: 1 })).status, 200);
  let lp = await call(`/class/${cls.id}/progress/${cl.id}`, { user: teacher });
  assert.match(lp.text, /1 of 10/, 'started at the first problem');
  for (let d = 2; d <= 10; d++) await send({ event: 'progress', done: d, total: 10, score: d - 1 });
  lp = await call(`/class/${cls.id}/progress/${cl.id}`, { user: teacher });
  assert.match(lp.text, /st-score[^>]*>9\/10</, 'done with its score out of the set at the last problem');
});

test('Also played: a Learn game played on the student\'s own shows on the class Progress page and the student\'s page, staff only', async () => {
  reset();
  const g = await tm();
  const other = await publish(official, '<!doctype html><title>t</title><p>x</p>', { source: 'seed', slug: 'sum-spotter', title: 'Sum Spotter' });
  await q.run("UPDATE games SET shelf='learn' WHERE id=?", other.id);
  const arcade = await publish(official, '<!doctype html><title>t</title><p>x</p>', { source: 'seed', slug: 'brick-drop', title: 'Brick Drop' });
  await q.run("UPDATE games SET shelf='play' WHERE id=?", arcade.id);
  // Mia plays Time Master on her own three times and finishes a part (gameOver: her own best, with its "8/8")
  for (let i = 0; i < 3; i++) assert.equal((await play(g, mia)).status, 200);
  assert.equal((await score(g, mia, 8, '8/8')).status, 200);
  await play(other, mia);                // another Learn game: any Learn game is listed, not only Time Master
  await play(arcade, mia);               // a Play-shelf game is not
  await play(g, leo, 'course');          // from a course step: not on his own
  await play(g, zed);                    // another class's student
  // a play from before Mia joined the class does not count
  const joined = (await q.get('SELECT joined_at FROM class_members WHERE class_id=? AND user_id=?', cls.id, mia.id)).joined_at;
  await q.run("INSERT INTO plays(id, game_id, user_id, started_at, via) VALUES ('old-play', ?, ?, ?, '')", g.id, mia.id, joined - 86400e3);
  const map = await alsoPlayed(cls.id);
  const mine = map.get(mia.id);
  assert.deepEqual(mine.map(x => x.slug).sort(), ['sum-spotter', 'time-master']);
  const t = mine.find(x => x.slug === 'time-master');
  assert.equal(t.plays, 3, 'the play from before she joined is not counted'); assert.equal(t.score, 8); assert.equal(t.label, '8/8');
  assert.equal(mine.find(x => x.slug === 'sum-spotter').score, null, 'played, no score');
  assert.equal(map.get(leo.id), undefined, 'a course step\'s play is not on his own');
  assert.equal(map.get(zed.id), undefined, 'not this class\'s student');

  const page = await call(`/class/${cls.id}/progress`, { user: teacher });
  assert.equal(page.status, 200);
  const panel = page.text.slice(page.text.indexOf('id="also-played"'));
  assert.ok(page.text.includes('id="also-played"'), 'the panel is on the Progress page');
  assert.match(panel, /Also played/); assert.match(panel, /1 of 2 students/);
  assert.match(panel, /Time Master/); assert.match(panel, /3 times/); assert.match(panel, /Own best: 8\/8/); assert.match(panel, /Sum Spotter/); assert.match(panel, /Played, no score/);
  assert.match(panel, /Nothing yet/, 'Leo is in the roster, with nothing');
  assert.doesNotMatch(panel.slice(0, panel.indexOf('</details>')), /Brick Drop|Zed Pupil|leaderboard/i);
  // roster order (Leo before Mia), never ranked by play
  const rows = panel.slice(0, panel.indexOf('</details>'));
  assert.ok(rows.indexOf('Leo Pupil') < rows.indexOf('Mia Pupil'));
  // the student's page
  const sp = await call(`/class/${cls.id}/student/${mia.id}`, { user: teacher });
  assert.equal(sp.status, 200);
  assert.match(sp.text, /id="sp-also"/); assert.match(sp.text, /Own best: 8\/8/);
  const sl = await call(`/class/${cls.id}/student/${leo.id}`, { user: teacher });
  assert.match(sl.text, /No Learn activities played on their own in this class yet/);
  // staff only: the student, another class's teacher
  assert.equal((await call(`/class/${cls.id}/progress`, { user: mia })).status, 404);
  assert.equal((await call(`/class/${cls.id}/student/${mia.id}`, { user: mia })).status, 404);
  assert.equal((await call(`/class/${cls.id}/progress`, { user: teacher2 })).status, 404);
  assert.doesNotMatch((await call(`/class/${cls.id}/progress`, { user: mia })).text, /Own best/);
});

test('Find on Oomba (the class\'s Lessons tab) lists Time Master, ready to assign', async () => {
  reset();
  await tm();
  const r = await call(`/class/${cls.id}?tab=lessons&view=oomba`, { user: teacher });
  assert.equal(r.status, 200);
  assert.match(r.text, /href="\/g\/time-master"/);
  const s = await call(`/class/${cls.id}?tab=lessons&view=oomba&q=time`, { user: teacher });
  assert.match(s.text, /Time Master/, 'a search for "time" finds it');
});

test('assigned Time Master is a lesson column with its completion and score out of the set, and counts in Work done and the Score; free play never does', async () => {
  reset();
  const g = await tm();
  const set = await gameSets.save(g.id, teacher.id, [{ b: 'k2', p: ['k1'], n: 4, s: 0 }], null, 'time-master', { title: 'O\'clock, week 1' });
  assert.equal((await call('/api/teach/assign-game', { method: 'POST', body: { gameId: g.id, classId: cls.id, opts: `chapter=${set.id}&lock=1` }, user: teacher })).status, 200);
  const cl = (await L.classLessons(cls.id)).find(x => x.title === 'O\'clock, week 1');
  const step = (await L.steps(cl.lesson_id))[0];
  const send = (who, body) => call(`/api/progress/${cl.id}/${step.id}/game`, { method: 'POST', body, user: who });
  const row = async who => (await P.classProgress(cls.id)).students.find(p => p.id === who.id);
  const cell = async who => (await row(who)).cells[(await P.classProgress(cls.id)).lessons.findIndex(x => x.id === cl.id)];
  // as the game sends it (BRB.setProgress after each settled problem, then gameOver at the end card)
  for (let d = 1; d <= 4; d++) await send(mia, { event: 'progress', done: d, total: 4, score: Math.min(d, 3) });
  await send(mia, { event: 'end', score: 3, won: true });
  await send(leo, { event: 'progress', done: 2, total: 4, score: 2 });
  assert.deepEqual([(await cell(mia)).done, (await cell(mia)).total], [1, 1], 'Mia: the step done');
  assert.deepEqual((await cell(mia)).items.map(it => [it.kind, it.earned, it.possible]), [['game', 3, 4]], 'scored out of the set: 3 of 4');
  assert.deepEqual([(await cell(leo)).done, (await cell(leo)).items.length], [0, 0], 'Leo part way: started, not done, not scored yet');
  const before = { work: (await row(mia)).overall, score: (await row(mia)).score };
  assert.ok(before.score && before.score.possible >= 4 && before.score.earned >= 3);
  const page = await call(`/class/${cls.id}/progress`, { user: teacher });
  assert.equal(page.status, 200);
  assert.match(page.text, /O&#39;clock, week 1|O'clock, week 1/, 'a lesson column');
  const lp = await call(`/class/${cls.id}/progress/${cl.id}`, { user: teacher });
  assert.match(lp.text, /st-score[^>]*>3\/4</, 'the score out of the set');
  assert.match(lp.text, /2 of 4/, 'Leo: started, 2 of 4');
  // Mia then plays Time Master on her own and sets a best: Also played, never Work done or the Score
  await play(g, mia); await score(g, mia, 10, '10/10');
  assert.deepEqual({ work: (await row(mia)).overall, score: (await row(mia)).score }, before, 'free play changes neither');
  assert.equal((await alsoPlayed(cls.id)).get(mia.id).find(x => x.slug === 'time-master').label, '10/10');
});

test('the student\'s page: under Time Master\'s "Also played", the levels the student reached with their stars, by band, from the game\'s own save; staff of the class only', async () => {
  reset();
  const g = await tm();
  await play(g, mia);
  const save = { band: 'k2', prog: {
    'k2.k1': { best: 24, max: 24, right: 8 }, 'k2.k2': { best: 18, max: 24, right: 7 }, '35.l6': { best: 30, max: 30, right: 10 },
    '35.gb': { best: 9, max: 30 },          // Beat the Clock: timed, its own best, not a level
    'k2.k3': { best: 99, max: 24 },         // more than it could hold: not shown
    'k2.zz': { best: 3, max: 3 }, 'xx.k1': { best: 3, max: 3 }, 'k2.k4': '<b>', // unknown or broken: not shown
  } };
  await q.run('INSERT INTO saves(game_id, user_id, data, updated_at) VALUES (?,?,?,?) ON CONFLICT(game_id, user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at', g.id, mia.id, JSON.stringify({ 'time-master-v1': JSON.stringify(save) }), Date.now());
  const lv = await timeMasterLevels(g.id, mia.id, 'en');
  assert.deepEqual(lv.map(b => [b.band, b.name, b.levels.map(l => [l.id, l.name, l.stars, `${l.best}/${l.max}`])]), [
    ['k2', 'Grades K to 2', [['k1', "O'clock", 3, '24/24'], ['k2', 'Half past', 2, '18/24']]],
    ['35', 'Grades 3 to 5', [['l6', 'Plan Ahead', 3, '30/30']]],
  ]);
  assert.equal((await timeMasterLevels(g.id, mia.id, 'fr'))[0].levels[1].name, 'Et demie', 'in the page\'s language');
  assert.deepEqual(await timeMasterLevels(g.id, leo.id, 'en'), [], 'no save: nothing');
  for (const bad of ['', 'x', '{}', JSON.stringify({ 'time-master-v1': '{' }), JSON.stringify({ 'time-master-v1': JSON.stringify({ prog: [] }) })]) assert.equal(progOf(bad), null, bad);

  const sp = await call(`/class/${cls.id}/student/${mia.id}`, { user: teacher });
  assert.equal(sp.status, 200);
  const also = sp.text.slice(sp.text.indexOf('id="sp-also"'));
  assert.match(also, /Grades K to 2/); assert.match(also, /Grades 3 to 5/);
  assert.match(also, /O&#39;clock<\/span> <span class="ap-score"><span class="ap-stars" role="img" aria-label="3 of 3 stars">⭐⭐⭐<\/span> <span[^>]*>24\/24<\/span>/);
  assert.match(also, /Half past<\/span> <span class="ap-score"><span class="ap-stars" role="img" aria-label="2 of 3 stars">⭐⭐<\/span> <span[^>]*>18\/24</);
  assert.match(also, /<span class="sr-only">24 of 24 stars<\/span>/);
  assert.match(also, /Plan Ahead/);
  assert.ok(also.indexOf('Grades K to 2') < also.indexOf('Grades 3 to 5'), 'K-2 first');
  assert.doesNotMatch(also, /Beat the Clock|99\/24|&lt;b&gt;/);
  // the class page's panel stays a line a student; the levels are on the student's own page
  const cp = await call(`/class/${cls.id}/progress`, { user: teacher });
  assert.doesNotMatch(cp.text, /class="ap-levels"/);
  // staff of the class only: the student, another teacher
  assert.equal((await call(`/class/${cls.id}/student/${mia.id}`, { user: mia })).status, 404);
  assert.equal((await call(`/class/${cls.id}/student/${mia.id}`, { user: teacher2 })).status, 404);
  // Leo has no Time Master play of his own: no levels
  const sl = await call(`/class/${cls.id}/student/${leo.id}`, { user: teacher });
  assert.doesNotMatch(sl.text, /class="ap-levels"/);
});
