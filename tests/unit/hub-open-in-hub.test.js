// The Hub's side of the chat's Open in Hub and the drawer's new builds (docs/decisions.md "Chat: one Assign card, Open
// in Hub (1 Dec 2026)"): a saved board starts its tool's room with the board in the teacher's area (a new room, a room
// that runs), only the teacher's own board of that tool; My library's cards as JSON and markup
// (GET /api/homeroom/:id/library) with saved boards and worksheets picked like tools; a worksheet kept on My desk; a
// worksheet handed out to some students.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const { qa } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HT = await import('../../server/services/homeroom-tools.js');
const HS = await import('../../server/services/homeroom-staged.js');
const M = await import('../../server/services/manipulatives.js');
const L = await import('../../server/services/lessons.js');
const Fig = await import('../../server/services/figures.js');
const { newBoard } = await import('../../public/js/manip-board.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

const boss = await createUser({ username: 'OhBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Open Oak' })).school;
const mk = async name => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id); await TOOLS.givePlan(u.id); return u; };
const teacher = await mk('Ms Open'), other = await mk('Mr Other');
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase(), other.username.toLowerCase()], manipulativesUsers: [teacher.username.toLowerCase(), other.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: teacher.id })).class;
const kids = await Promise.all(
  ['Ada', 'Ben'].map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); })
);
const boardState = (steps = []) => JSON.stringify({ ...newBoard('base-ten-blocks'), ...(steps.length ? { __steps: steps.map((text, i) => ({ id: `s${i}`, text })) } : {}) });
const saved = async (u, title, tool = 'base-ten-blocks', steps = []) => { const r = await M.saveBoard(u, { tool, title, state: tool === 'base-ten-blocks' ? boardState(steps) : '{}' }); assert.ok(r.ok, JSON.stringify(r)); return r.board.id; };
const teacherArea = async sid => JSON.parse((await M.getSession(sid)).room || '{}');
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };
let server, BASE;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); BASE = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.closeAllConnections(); server.close(); });
const get = async (p, u = teacher) => fetch(BASE + p, { headers: { cookie: await cookieOf(u.id) } });
const post = async (p, body, u = teacher) => fetch(BASE + p, { method: 'POST', headers: { cookie: await cookieOf(u.id), 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('Start with my class from a saved board: the room\'s teacher\'s area holds the board (and its steps); a running room gets it too', async () => {
  const id = await saved(teacher, 'Place value warm-up', 'base-ten-blocks', ['Show 23 with blocks', 'Now 32']);
  const r = await HT.handOutTool(teacher, cls, { tool: 'base-ten-blocks', to: { kind: 'all' }, board: true, fromBoard: id });
  assert.ok(r.ok, JSON.stringify(r)); assert.equal(r.loaded, id);
  let area = await teacherArea(r.session.id);
  assert.ok(area.objects.some(o => o.k === 'pv-chart'), 'the board\'s chart is in the teacher\'s area');
  assert.deepEqual(area.__steps.map(s => s.text), ['Show 23 with blocks', 'Now 32'], 'its steps are the room\'s deck');
  // the teacher changes their area; then a saved board again on the room that runs: the board replaces it
  await qa.run('UPDATE manip_sessions SET room=? WHERE id=?', JSON.stringify({ v: 2, objects: [] }), r.session.id);
  const id2 = await saved(teacher, 'Tens only');
  const r2 = await HT.handOutTool(teacher, cls, { tool: 'base-ten-blocks', to: { kind: 'all' }, board: true, fromBoard: id2 });
  assert.ok(r2.ok, JSON.stringify(r2)); assert.equal(r2.session.id, r.session.id, 'the same room');
  area = await teacherArea(r.session.id);
  assert.ok(area.objects.some(o => o.k === 'pv-chart'));
  assert.equal(area.__steps, undefined, 'the second board has no steps');
});

test('a board that is not the teacher\'s own, or of another tool, is refused; nothing starts', async () => {
  const theirs = await saved(other, 'Their board');
  const before = (await qa.get("SELECT COUNT(*) n FROM manip_sessions WHERE class_id=? AND status='active'", cls.id)).n;
  assert.equal((await HT.handOutTool(teacher, cls, { tool: 'base-ten-blocks', to: { kind: 'all' }, board: true, fromBoard: theirs })).code, 'noBoard');
  const mine = await saved(teacher, 'Beads', 'rekenreks');
  assert.equal((await HT.handOutTool(teacher, cls, { tool: 'base-ten-blocks', to: { kind: 'all' }, board: true, fromBoard: mine })).code, 'noBoard');
  assert.equal((await M.loadBoard(teacher, 'nope', mine)).code, 'notFound');
  // through the route: 400 noBoard, in the teacher's words
  const r = await post(`/api/homeroom/${cls.id}/handouts`, { tool: 'base-ten-blocks', to: { kind: 'all' }, board: true, fromBoard: theirs });
  assert.equal(r.status, 400); const b = await r.json();
  assert.equal(b.code, 'noBoard'); assert.match(b.error, /saved board isn’t here any more/);
  assert.equal((await qa.get("SELECT COUNT(*) n FROM manip_sessions WHERE class_id=? AND status='active'", cls.id)).n, before);
});

test('My library as JSON and markup: saved boards and worksheets are picks like tools (B:, W:) with their Full page', async () => {
  const id = await saved(teacher, 'Library board');
  const ws = await Fig.createWorksheet(teacher, { title: 'Library sheet', grade: '4' });
  assert.ok((await Fig.addItem(teacher, ws.id, Fig.starterItem('rectangle'))).ok);
  const r = await get(`/api/homeroom/${cls.id}/library`);
  assert.equal(r.status, 200);
  const d = await r.json();
  const b = d.items.find(x => x.kind === 'board' && x.ref === id), w = d.items.find(x => x.kind === 'worksheet' && x.ref === ws.id);
  assert.equal(b.id, `B:${id}`); assert.equal(b.tool, 'base-ten-blocks');
  assert.equal(w.id, `W:${ws.id}`);
  assert.match(d.html, new RegExp(`data-hritem="B:${id}"[^>]*data-tool="base-ten-blocks"[^>]*data-full="/manipulatives#board/${id}"`));
  assert.match(d.html, new RegExp(`data-hritem="W:${ws.id}"`));
  assert.match(d.html, /data-csec="library"/);
  // another teacher (not in this class) gets nothing
  assert.equal((await get(`/api/homeroom/${cls.id}/library`, other)).status, 404);
});

test('a worksheet kept on My desk (W:) for its owner only; handed out to some students', async () => {
  const ws = await Fig.createWorksheet(teacher, { title: 'Desk sheet', grade: '4' });
  assert.ok((await Fig.addItem(teacher, ws.id, Fig.starterItem('rectangle'))).ok);
  const r = await HS.stage(teacher, cls, { pick: `W:${ws.id}` });
  assert.ok(r.ok, JSON.stringify(r));
  const v = (await HS.stagedFor(teacher, cls)).find(x => x.kind === 'sheet');
  assert.equal(v.pick, `W:${ws.id}`); assert.equal(v.title, 'Desk sheet'); assert.match(v.href, /\/figures\/worksheets\//);
  assert.equal((await HS.stage(other, cls, { pick: `W:${ws.id}` })).ok, false, 'not someone else\'s worksheet');
  // Hand out to Ada only (the worksheet's Assign, with students)
  const a = await post(`/api/figures/worksheets/${ws.id}/assign`, { classId: cls.id, students: [kids[0].id] });
  assert.equal(a.status, 200, await a.clone().text());
  const cl = (await L.classLessons(cls.id)).find(x => x.kind === 'figures' && x.title === 'Desk sheet');
  assert.deepEqual(await L.studentsOfLesson(cl.id), [kids[0].id]);
  assert.equal((await H.studentsOf(cls.id)).length, 2);
});
