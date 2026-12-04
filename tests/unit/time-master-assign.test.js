// Time Master on the site: a teacher's set saved through the route and opened by its link, Assign with no set goes
// straight to the set maker, a named set is assigned under the teacher's own name (the class page and the Progress
// page show it, the label under it), the worksheet route prints it with an answer key for staff only, and a student's
// step is started at the first settled problem and done with its score at the last (BRB.setProgress, no end screen).
import test from 'node:test';
import assert from 'node:assert/strict';
import { reset, call, publish, official, kid, teacher, games, cls, mia } from './_live.js';
import * as L from '../../server/services/lessons.js';
import * as gameSets from '../../server/services/game-sets.js';
import { parseParams } from '../../server/services/play-params.js';
import { PRINTERS } from '../../server/services/game-print.js';
import { cleanTimePrintDoc } from '../../server/services/time-master-print.js';

const SET = { b: '35', p: ['l2', 'l4'], n: 4, s: 12 };
const game = async () => (await games.getGameBySlug('time-master')) || (await publish(official, '<!doctype html><title>t</title><p>tm</p>', { source: 'seed', slug: 'time-master', title: 'Time Master' }));

test('time master: a set saved through the route opens by its link; another game\'s shape or free text is refused', async () => {
  reset();
  const g = await game();
  const r = await call(`/api/games/${g.id}/sets`, { method: 'POST', body: { items: [SET], title: 'Clocks, week 2' }, user: teacher });
  assert.equal(r.status, 200, r.text);
  for (const bad of [[{ ...SET, p: ['gb'] }], [{ ...SET, t: 'free text' }], [{ k: 'divide', p: [[92, 4]], l: 'guided' }]])
    assert.equal((await call(`/api/games/${g.id}/sets`, { method: 'POST', body: { items: bad }, user: teacher })).status, 400, JSON.stringify(bad));
  const page = await call(`/play/time-master?chapter=${r.json.id}&lock=1`, { user: kid });
  const fr = await call(/data-src="(\/frame\/[^"]+?)"/.exec(page.text)[1].replace(/&amp;/g, '&'), { user: kid });
  const init = JSON.parse(/window\.__BRB_INIT__=(\{.*?\});<\/script>/.exec(fr.text)[1]);
  assert.deepEqual(init.set, { id: r.json.id, items: [SET], mine: false });
  assert.equal(init.print, true, 'the game prints');
  assert.deepEqual(await gameSets.describe(g.id, parseParams(`chapter=${r.json.id}&lock=1`), 'time-master'),
    { kind: 'one', label: 'Time Master, grades 3-5: Quarter past and quarter to, Elapsed time (8 problems)', title: 'Clocks, week 2' });
  // nothing made yet: Assign opens the game's set maker
  assert.match((await call('/teach/assign?game=time-master', { user: teacher })).text, /Redirecting to \/play\/time-master\?mode=assign/);
});

test('time master: assigned under the teacher\'s own name on the class and Progress pages; done at the last problem with no end screen', async () => {
  reset();
  const g = await game();
  const named = await gameSets.save(g.id, teacher.id, [SET], null, 'time-master', { title: 'Clocks, week 2' });
  const opts = `chapter=${named.id}&lock=1`;
  const pg = await call(`/teach/assign?id=${g.id}&opts=${encodeURIComponent(opts)}`, { user: teacher });
  assert.match(pg.text, /Students open: Clocks, week 2/);
  const r = await call('/api/teach/assign-game', { method: 'POST', body: { gameId: g.id, classId: cls.id, opts }, user: teacher });
  assert.equal(r.status, 200, r.text);
  const cl = (await L.classLessons(cls.id)).find(x => x.title === 'Clocks, week 2');
  assert.ok(cl, 'the lesson is the teacher\'s own name');
  assert.match(cl.summary, /Time Master, grades 3-5/);
  const cp = await call(`/class/${cls.id}`, { user: teacher });
  assert.match(cp.text, /Clocks, week 2<\/b>/);
  // a student plays: progress after each settled problem (as BRB.setProgress sends it through the play page)
  const step = (await L.steps(cl.lesson_id))[0];
  const send = body => call(`/api/progress/${cl.id}/${step.id}/game`, { method: 'POST', body, user: mia });
  assert.equal((await send({ event: 'progress', done: 1, total: 8, score: 1 })).status, 200);
  let pp = await call(`/class/${cls.id}/progress/${cl.id}`, { user: teacher });
  assert.match(pp.text, /<h2 dir="auto">Clocks, week 2<\/h2>/);
  assert.match(pp.text, /1 of 8/, 'started at the first problem');
  for (let d = 2; d <= 8; d++) await send({ event: 'progress', done: d, total: 8, score: d - 1 });
  pp = await call(`/class/${cls.id}/progress/${cl.id}`, { user: teacher });
  assert.doesNotMatch(pp.text, /8 of 8 answered/, 'done, not "answered"');
  assert.match(pp.text, /st-score[^>]*>7\/8</, 'done with its score out of the set (docs/decisions.md "Canvas games on Progress: audit 6"), though the student never reached the end card');
});

test('time master: the worksheet route prints the set, and the answer key only for staff', async () => {
  reset();
  const g = await game();
  assert.ok(PRINTERS.has('time-master'));
  assert.equal(cleanTimePrintDoc({ ...SET, key: true, set: '', note: 'x'.repeat(301) }).ok, false, 'a note over 300 characters');
  assert.equal(cleanTimePrintDoc({ ...SET, p: ['gb'] }).ok, false);
  const r = await call(`/api/games/${g.id}/print`, { method: 'POST', body: { doc: { ...SET, key: true, set: '' } }, user: teacher });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.html, /tmp-sheet/); assert.match(r.json.html, /cwp-key/);
  assert.equal((r.json.html.match(/class="tmp-item"/g) || []).length, 8);
  const k = await call(`/api/games/${g.id}/print`, { method: 'POST', body: { doc: { ...SET, key: true, set: '' } }, user: kid });
  assert.equal(k.status, 403, 'the key is for staff');
  const plain = await call(`/api/games/${g.id}/print`, { method: 'POST', body: { doc: { ...SET, key: false, set: '' } }, user: kid });
  assert.equal(plain.status, 200); assert.doesNotMatch(plain.json.html, /cwp-key/);
});

test('time master: Plan Ahead is assigned, labeled and printed like any level, its answer key worked out', async () => {
  reset();
  const g = await game();
  const PLAN = { b: '35', p: ['l6'], n: 0, s: 0 };
  const r = await call(`/api/games/${g.id}/sets`, { method: 'POST', body: { items: [PLAN], title: 'Getting there on time' }, user: teacher });
  assert.equal(r.status, 200, r.text);
  assert.equal((await gameSets.describe(g.id, parseParams(`chapter=${r.json.id}&lock=1`), 'time-master')).label, 'Time Master, grades 3-5: Plan ahead (10 problems)');
  assert.equal(gameSets.timeTotal(PLAN), 10);
  const opts = `chapter=${r.json.id}&lock=1`;
  assert.equal((await call('/api/teach/assign-game', { method: 'POST', body: { gameId: g.id, classId: cls.id, opts }, user: teacher })).status, 200);
  assert.ok((await L.classLessons(cls.id)).find(x => x.title === 'Getting there on time'));
  const p = await call(`/api/games/${g.id}/print`, { method: 'POST', body: { doc: { ...PLAN, key: true, set: '' } }, user: teacher });
  assert.equal(p.status, 200, p.text);
  const html = p.json.html;
  assert.equal((html.match(/class="tmp-item"/g) || []).length, 10);
  assert.match(html, /<h2>Plan Ahead<\/h2>/);
  assert.match(html, /Soccer practice starts at 4:00 PM\. Getting dressed takes 10 minutes\. Finding your shoes takes 5 minutes\. Riding your bike there takes 10 minutes\. What time do you need to start getting ready\?/);
  assert.match(html, /You start getting ready at 1:15 PM\. Will you be there on time\?/);
  // the key: the times with AM or PM, yes or no
  const key = html.slice(html.indexOf('cwp-key'));
  for (const a of ['3:35 PM', '10:30 AM', 'Yes', '9:05 AM', '10:25 AM', '4:45 PM', 'No', '7:20 AM', '7:25 AM']) assert.ok(key.includes(`>${a}</li>`), a);
});

test('time master: Plan Your Day prints as stories with every duration given, its answer key worked out', async () => {
  reset();
  const g = await game();
  const DAY = { b: '35', p: ['l5'], n: 0, s: 0 };
  const p = await call(`/api/games/${g.id}/print`, { method: 'POST', body: { doc: { ...DAY, key: true, set: '' } }, user: teacher });
  assert.equal(p.status, 200, p.text);
  const html = p.json.html;
  assert.equal((html.match(/class="tmp-item"/g) || []).length, 10);
  assert.match(html, /Your favorite show starts at 4:45 PM\. Your chores take 15 minutes\. It is 4:10 PM now, and you start right away\. How many minutes will you have left over\?/);
  assert.match(html, /You have 45 free minutes\. Homework takes 25 minutes\. Playing a game takes 20 minutes\. Can you fit both into your free time\?/);
  assert.match(html, /Dinner is at 5:50 PM\. Homework takes 20 minutes\. Reading takes 15 minutes\. Which start time gets everything done in time\?/);
  assert.doesNotMatch(html, /About how long|Which do you do first/);
  const key = html.slice(html.indexOf('cwp-key'));
  for (const a of ['Yes', '20 minutes', '5:15 PM', '8:15 AM', 'No', '25 minutes', '3:35 PM', '7:35 AM']) assert.ok(key.includes(`>${a}</li>`), a);
});
