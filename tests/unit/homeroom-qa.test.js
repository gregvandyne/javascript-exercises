// Homeroom: QA fixes for Manipulatives in Homeroom (docs/decisions.md "Homeroom: QA fixes for Manipulatives in
// Homeroom"), on the server:
//   - B1: a tool handed out is on the board's desks (tools) and in look; a room the teacher ended (End session, another
//     room started) takes its tool off every desk and never opens again by itself, only one that ended by itself (12
//     hours); End class takes every tool off; the board says which tool's room runs (room) before a second is picked;
//   - M3: a class lesson assigned in Classroom (Assign from the Manipulatives page, a lesson of several steps) shows on
//     the student's desk and the teacher's board like a handout, never twice;
//   - M4: the watching desks' board of a practice set comes with its own problem and title, only while the desk's pulse
//     says that set is open: not after the player closes, nor for another set, nor once the set is done;
//   - Needs a look: three wrong checks in a row on a set assigned from the Manipulatives page; Today's per-student
//     questions (qs).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const { q } = await import('../../server/db.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const HV = await import('../../server/services/homeroom-live.js');
const HT = await import('../../server/services/homeroom-tools.js');
const LK = await import('../../server/services/homeroom-look.js');
const M = await import('../../server/services/manipulatives.js');
const MT = await import('../../server/services/manip-tasks.js');
const L = await import('../../server/services/lessons.js');
const P = await import('../../server/services/progress.js');
const { createApp } = await import('../../server/app.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
async function call(p, { body, cookie = '' } = {}) {
  const headers = cookie ? { cookie } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json };
}
const as = who => async (p, o = {}) => call(p, { ...o, cookie: await cookieFor(who.id) });

const boss = await createUser({ username: 'HqaBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'QA Oak' })).school;
const lane = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
await TOOLS.givePlan(lane.id);
const cls = (await S.createClass(boss, oak.id, { name: 'Room 3', teacherId: lane.id })).class;
const kid = async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); };
const [ada, ben] = await Promise.all(['Ada', 'Ben'].map(kid));
Object.assign(config, { homeroom: true, homeroomUsers: [lane.username.toLowerCase()], manipulativesUsers: [lane.username.toLowerCase()] });
const C = `/api/homeroom/${cls.id}`;
const deskCards = async who => (await as(who)(`/api/desk/${cls.id}/state`)).json.cards || [];

test('B1: a tool on the board and in look; ended by the teacher it comes off every desk and stays ended; End class takes tools off', async () => {
  const r = await HT.handOutTool(lane, cls, { tool: 'rekenreks', to: { kind: 'all' }, instructions: 'Show 7.' });
  assert.ok(r.ok, r.code);
  // the board's view: the tool, and the room running in the class
  let bv = (await as(lane)(`${C}/handouts`)).json;
  assert.equal(bv.tools.length, 1); assert.equal(bv.tools[0].ids, null); assert.ok(bv.tools[0].open);
  assert.deepEqual({ ...bv.room, session: '' }, { session: '', tool: 'rekenreks', title: 'Rekenreks', icon: bv.room.icon, handout: r.item.id });
  // look: the tool is on the desk (not "Nothing on their desk yet"), and the one open now
  await H.setLive(lane, cls, 'start');
  await HV.pulse(ada, cls, { where: 'tool', on: r.item.id, idle: 1 });
  const lk = await HV.lookAt(lane, cls, ada.id);
  assert.deepEqual(lk.tools.map(x => [x.title, x.now]), [['Rekenreks', true]]);
  assert.equal(lk.total, 0);
  // the teacher ends the room (End session in the room, as from look's Open the room): the tool comes off every desk
  assert.ok((await M.end(lane, r.session.id)).ok);
  bv = (await as(lane)(`${C}/handouts`)).json;
  assert.equal(bv.tools.length, 0); assert.equal(bv.room, null);
  assert.ok(!(await deskCards(ada)).some(x => x.tool), 'no card that opens an ended room');
  // reloading Homeroom never opens it again
  assert.equal((await as(lane)(`/class/${cls.id}/hub`)).status, 200);
  assert.equal((await M.getSession(r.session.id)).status, 'ended');
  assert.equal((await HT.storedOf(cls.id)).length, 0);
  // so another tool can be handed out
  const money = await HT.handOutTool(lane, cls, { tool: 'money', to: { kind: 'all' } });
  assert.ok(money.ok, money.code);
  // a second tool while that room runs: refused, and the board's room says which one runs (the sheet shows it first)
  assert.equal((await HT.handOutTool(lane, cls, { tool: 'clock', to: { kind: 'all' } })).code, 'oneTool');
  assert.equal((await HT.roomOf(cls)).tool, 'money');
  // another room started in the class (the Manipulatives page) ends Money's: Money comes off the desks too
  const other = await M.createSession(lane, { classId: cls.id, tool: 'clock', title: 'Clock' });
  assert.ok(other.ok);
  assert.equal((await HT.storedOf(cls.id)).length, 0);
  // (QA round 2, N1) a room no handout uses never blocks: no room for the board, and the next tool hands out, ending it
  assert.equal(await HT.roomOf(cls), null);
  const reken = await HT.handOutTool(lane, cls, { tool: 'rekenreks', to: { kind: 'all' } });
  assert.ok(reken.ok, reken.code);
  assert.equal((await M.getSession(other.session.id)).status, 'ended');
  assert.equal((await HT.roomOf(cls)).tool, 'rekenreks');
  assert.ok((await HT.removeTool(lane, cls, reken.item.id)).ok);
  // a room that ended by itself (12 hours, nobody chose it) opens again when the teacher opens Homeroom
  const tiles = await HT.handOutTool(lane, cls, { tool: 'color-tiles', to: { kind: 'all' } });
  await q.run("UPDATE manip_sessions SET status='ended', opened_at=?, ended_at=? WHERE id=?", Date.now() - 13 * 3600e3, Date.now(), tiles.session.id);
  assert.equal((await HT.storedOf(cls.id)).length, 1, 'kept: it ended by itself');
  const card = (await deskCards(ada)).find(x => x.tool);
  assert.ok(card && !card.ready && !card.href, 'until then its card opens nothing');
  assert.equal((await as(lane)(`/class/${cls.id}/hub`)).status, 200);
  assert.equal((await M.getSession(tiles.session.id)).status, 'active');
  // End class takes every tool off every desk and ends its room
  await H.setLive(lane, cls, 'end');
  assert.equal((await HT.storedOf(cls.id)).length, 0);
  assert.equal((await M.getSession(tiles.session.id)).status, 'ended');
  assert.ok(!(await deskCards(ada)).some(x => x.tool));
});

test('M3: a set assigned from the Manipulatives page is on the desk and the board like a handout, never twice', async () => {
  const a = await MT.assign(lane, { classId: cls.id, tasks: ['clock/elapsed-time'], count: 2 });
  assert.ok(a.ok, a.code);
  const cards = await deskCards(ada), card = cards.find(x => x.id === a.classLesson.id);
  assert.ok(card, 'on the desk');
  assert.ok(card.manip && card.tool === 'clock' && card.ready && card.href.startsWith('/manipulatives#set/') && card.n === 2);
  const bv = await HO.boardView(cls);
  const h = bv.handouts.find(x => x.id === a.classLesson.id);
  assert.ok(h && h.cls && h.manip && h.manip.slug === 'clock');
  assert.ok(bv.desks[ada.id].some(x => x.id === a.classLesson.id && x.qs && x.qs.n === 2));
  // a Homeroom handout of a task is one card (the handout), not two
  const ho = await HO.handOutTask(lane, cls, { tasks: ['clock/elapsed-time'], count: 1, to: { kind: 'all' } });
  assert.ok(ho.ok);
  assert.equal((await deskCards(ada)).filter(x => x.id === ho.classLesson.id).length, 1);
  assert.equal((await HO.boardView(cls)).handouts.filter(x => x.id === ho.classLesson.id).length, 1);
  assert.ok(!(await HO.boardView(cls)).handouts.find(x => x.id === ho.classLesson.id).cls);
  // a lesson of several steps assigned on the class page: a card that opens its lesson page, never the player
  const l = (await L.createLesson(lane, oak.id, { title: 'Fractions week' })).lesson;
  await L.addStep(lane, l.id, { kind: 'text', title: 'Read this', body: 'Halves and quarters.' });
  await L.addStep(lane, l.id, { kind: 'text', title: 'Then this', body: 'Thirds.' });
  const as2 = await L.assign(lane, cls.id, l.id, {}); assert.ok(as2.ok, as2.code);
  const pc = (await deskCards(ben)).find(x => x.id === as2.classLesson.id);
  assert.ok(pc && pc.page && pc.n === 2 && pc.href === `/class/${cls.id}/lessons/${as2.classLesson.id}`);
  // the parents' view and the plan's counts keep to Homeroom handouts
  assert.ok(!(await HO.deskView(cls, ben, 'en', { assigned: false })).some(x => x.id === as2.classLesson.id));
  // removed in Classroom: gone from the desk
  assert.ok((await L.unassign(lane, as2.classLesson.id)).ok);
  assert.ok(!(await deskCards(ben)).some(x => x.id === as2.classLesson.id));
});

test('M4: a set\'s board comes with its own problem, only while that set is open; Needs a look from three wrong checks', async () => {
  await H.setLive(lane, cls, 'start');
  const A = await MT.assign(lane, { classId: cls.id, tasks: ['money/make-67-cents'], count: 2 });
  const B = await MT.assign(lane, { classId: cls.id, tasks: ['pattern-blocks/cover-the-hexagon'], count: 2 });
  assert.ok(A.ok && B.ok);
  const board = { objects: [], pieces: [] };
  assert.ok((await MT.putLive(ada, A.classLesson.id, { state: board, space: { w: 400, h: 300 }, i: 0 })).ok);
  const beat = sid => HV.beatOf(cls.id, sid);
  // the desk says set A is open: its board, its own title and question
  await HV.pulse(ada, cls, { where: 'tool', on: A.classLesson.id, idle: 1 });
  let b = (await HT.boardsOf(cls, [ada.id], beat)).get(ada.id);
  assert.ok(b && b.on === A.classLesson.id && b.tool === 'money' && b.title === A.title && b.prob.i === 0 && b.prob.n === 2 && b.prob.key.startsWith('money/'));
  // the desk moved to set B before B pushed a board: nothing (never A's board labeled as B), and A's board is forgotten
  await HV.pulse(ada, cls, { where: 'tool', on: B.classLesson.id, idle: 1 });
  assert.equal((await HT.boardsOf(cls, [ada.id], beat)).get(ada.id), undefined);
  assert.equal(MT.liveOf(cls.id, [ada.id]).size, 0);
  // B's board, then the player closes: gone
  assert.ok((await MT.putLive(ada, B.classLesson.id, { state: board, space: { w: 400, h: 300 }, i: 1 })).ok);
  b = (await HT.boardsOf(cls, [ada.id], beat)).get(ada.id);
  assert.ok(b && b.tool === 'pattern-blocks' && b.prob.i === 1);
  await HV.pulse(ada, cls, { where: 'desk', on: '', idle: 1 });
  assert.equal((await HT.boardsOf(cls, [ada.id], beat)).get(ada.id), undefined);
  // the board's poll: bcur names only desks with a board now (the page drops the others)
  const poll = (await as(lane)(`${C}/pulse?hv=&w=${ada.id}`)).json;
  assert.ok(!(ada.id in (poll.bcur || {})));
  // a finished set shows no board
  await HV.pulse(ada, cls, { where: 'tool', on: A.classLesson.id, idle: 1 });
  assert.ok((await MT.putLive(ada, A.classLesson.id, { state: board, space: { w: 400, h: 300 }, i: 0 })).ok);
  assert.ok((await HT.boardsOf(cls, [ada.id], beat)).get(ada.id));
  const step = await q.get('SELECT * FROM lesson_steps WHERE lesson_id=?', A.lesson.id);
  await q.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, started_at, updated_at) VALUES (?,?,?, 'done', ?, ?) ON CONFLICT(class_lesson_id, step_id, user_id) DO UPDATE SET status='done'", A.classLesson.id, step.id, ada.id, Date.now(), Date.now());
  assert.equal((await HT.boardsOf(cls, [ada.id], beat)).get(ada.id), undefined);
  // Needs a look: three wrong checks in a row on set B (assigned from the Manipulatives page, not a Homeroom handout)
  const stepB = await q.get('SELECT * FROM lesson_steps WHERE lesson_id=?', B.lesson.id);
  for (let k = 0; k < 3; k++) assert.ok((await P.manipAnswer(ben, B.classLesson.id, stepB.id, 0, 'check', { board: {}, box: '', choice: null })).ok);
  const need = (await LK.compute(cls)).find(x => x.id === ben.id);
  assert.ok(need && need.reasons.some(r => r.rule === 'tries' && r.on === B.classLesson.id && r.count === 3), JSON.stringify(need));
  await H.setLive(lane, cls, 'end');
  assert.equal(MT.liveOf(cls.id, [ada.id]).size, 0, 'End class forgets the boards');
});

test('F1: a busy desk puts what is not done first, a new tool next, and the Done cards last', async () => {
  // the order itself: Next up and Later are worked out on the teacher's order, then the done cards move back
  const ord = HO.doneLast([{ id: 'a', done: true }, { id: 'b', next: true }, { id: 'c', locked: true }, { id: 'd', done: true }, { id: 'e' }], [{ id: 't', practice: true }]);
  assert.deepEqual(ord.map(x => x.id), ['b', 'c', 'e', 't', 'a', 'd']);
  assert.deepEqual(HO.doneLast([], [{ id: 't' }]).map(x => x.id), ['t']);
  // Leo's desk: 18 finished sets, a Classroom lesson, then Rekenreks handed to the class
  const room = (await S.createClass(boss, oak.id, { name: 'Room 4', teacherId: lane.id })).class;
  const leo = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Leo' })).user.id); await S.addToClass(boss, room.id, leo.id);
  const sets = [];
  for (let k = 0; k < 18; k++) {
    const r = await HO.handOutTask(lane, room, { tasks: ['clock/elapsed-time'], count: 1, to: { kind: 'all' } }); assert.ok(r.ok, r.code);
    const step = await q.get('SELECT * FROM lesson_steps WHERE lesson_id=?', r.classLesson.lesson_id);
    await q.run("INSERT INTO step_progress(class_lesson_id, step_id, user_id, status, started_at, updated_at) VALUES (?,?,?, 'done', ?, ?) ON CONFLICT(class_lesson_id, step_id, user_id) DO UPDATE SET status='done'", r.classLesson.id, step.id, leo.id, Date.now(), Date.now());
    sets.push(r.classLesson.id);
  }
  const l = (await L.createLesson(lane, oak.id, { title: 'Place value week' })).lesson;
  await L.addStep(lane, l.id, { kind: 'text', title: 'Read this', body: 'Tens and ones.' });
  await L.addStep(lane, l.id, { kind: 'text', title: 'Then this', body: 'Hundreds.' });
  const lesson = await L.assign(lane, room.id, l.id, {}); assert.ok(lesson.ok, lesson.code);
  const tool = await HT.handOutTool(lane, room, { tool: 'rekenreks', to: { kind: 'all' } }); assert.ok(tool.ok, tool.code);
  const cards = (await as(leo)(`/api/desk/${room.id}/state`)).json.cards;
  assert.equal(cards.length, 20);
  assert.deepEqual(cards.slice(0, 2).map(x => x.id), [lesson.classLesson.id, tool.item.id], 'Next up, then the new tool');
  assert.ok(cards[0].next && !cards[0].done);
  assert.ok(cards[1].tool === 'rekenreks' && !cards[1].next);
  assert.deepEqual(cards.slice(2).map(x => x.id).sort(), [...sets].sort(), 'the Done cards last');
  assert.ok(cards.slice(2).every(x => x.done));
  // the teacher's board keeps its own order (the tile puts the tool first: homeroom.js deskFirst), every card there
  const bv = await HO.boardView(room);
  assert.equal(bv.desks[leo.id].length, 19);
  assert.ok(bv.desks[leo.id].find(x => x.id === lesson.classLesson.id).next);
  assert.equal(bv.tools.length, 1);
  assert.ok((await M.end(lane, tool.session.id)).ok);
});
