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

const tm = () => {
  const g = games.getGameBySlug('time-master') || publish(official, '<!doctype html><title>t</title><p>tm</p>', { source: 'seed', slug: 'time-master', title: 'Time Master' });
  q.run("UPDATE games SET shelf='learn' WHERE id=?", g.id);
  return games.getGame(g.id);
};
const play = (g, user, via) => call(`/api/games/${g.id}/play`, { method: 'POST', body: via === undefined ? {} : { via }, user });
const score = (g, user, s, label) => call(`/api/games/${g.id}/score`, { method: 'POST', body: { score: s, label }, user });

test('assigned: started at the first settled problem, done with its score at the last, no end screen', async () => {
  reset();
  const g = tm();
  const set = gameSets.save(g.id, teacher.id, [{ b: '35', p: ['l1'], n: 4, s: 0 }], null, 'time-master', { title: 'Clocks, week 3' });
  const r = await call('/api/teach/assign-game', { method: 'POST', body: { gameId: g.id, classId: cls.id, opts: `chapter=${set.id}&lock=1` }, user: teacher });
  assert.equal(r.status, 200, r.text);
  const cl = L.classLessons(cls.id).find(x => x.title === 'Clocks, week 3');
  const step = L.steps(cl.lesson_id)[0];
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
  assert.equal(alsoPlayed(cls.id).get(mia.id), undefined);
});

test('assigned Plan Ahead: progress after each of its 10 problems, done with its score at the last', async () => {
  reset();
  const g = tm();
  const set = gameSets.save(g.id, teacher.id, [{ b: '35', p: ['l6'], n: 0, s: 0 }], null, 'time-master', { title: 'Plan ahead, week 5' });
  assert.equal((await call('/api/teach/assign-game', { method: 'POST', body: { gameId: g.id, classId: cls.id, opts: `chapter=${set.id}&lock=1` }, user: teacher })).status, 200);
  const cl = L.classLessons(cls.id).find(x => x.title === 'Plan ahead, week 5');
  const step = L.steps(cl.lesson_id)[0];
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
  const g = tm();
  const other = publish(official, '<!doctype html><title>t</title><p>x</p>', { source: 'seed', slug: 'sum-spotter', title: 'Sum Spotter' });
  q.run("UPDATE games SET shelf='learn' WHERE id=?", other.id);
  const arcade = publish(official, '<!doctype html><title>t</title><p>x</p>', { source: 'seed', slug: 'brick-drop', title: 'Brick Drop' });
  q.run("UPDATE games SET shelf='play' WHERE id=?", arcade.id);
  // Mia plays Time Master on her own three times and finishes a part (gameOver: her own best, with its "8/8")
  for (let i = 0; i < 3; i++) assert.equal((await play(g, mia)).status, 200);
  assert.equal((await score(g, mia, 8, '8/8')).status, 200);
  await play(other, mia);                // another Learn game: any Learn game is listed, not only Time Master
  await play(arcade, mia);               // a Play-shelf game is not
  await play(g, leo, 'course');          // from a course step: not on his own
  await play(g, zed);                    // another class's student
  // a play from before Mia joined the class does not count
  const joined = q.get('SELECT joined_at FROM class_members WHERE class_id=? AND user_id=?', cls.id, mia.id).joined_at;
  q.run("INSERT INTO plays(id, game_id, user_id, started_at, via) VALUES ('old-play', ?, ?, ?, '')", g.id, mia.id, joined - 86400e3);
  const map = alsoPlayed(cls.id);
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
  assert.match(sl.text, /No Learn games played on their own in this class yet/);
  // staff only: the student, another class's teacher
  assert.equal((await call(`/class/${cls.id}/progress`, { user: mia })).status, 404);
  assert.equal((await call(`/class/${cls.id}/student/${mia.id}`, { user: mia })).status, 404);
  assert.equal((await call(`/class/${cls.id}/progress`, { user: teacher2 })).status, 404);
  assert.doesNotMatch((await call(`/class/${cls.id}/progress`, { user: mia })).text, /Own best/);
});

test('Find on Oomba (the class\'s Lessons tab) lists Time Master, ready to assign', async () => {
  reset();
  tm();
  const r = await call(`/class/${cls.id}?tab=lessons&view=oomba`, { user: teacher });
  assert.equal(r.status, 200);
  assert.match(r.text, /href="\/g\/time-master"/);
  const s = await call(`/class/${cls.id}?tab=lessons&view=oomba&q=time`, { user: teacher });
  assert.match(s.text, /Time Master/, 'a search for "time" finds it');
});
