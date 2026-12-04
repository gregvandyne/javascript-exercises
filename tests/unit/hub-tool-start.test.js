// Teaching tools on the Hub's board, the server side (docs/decisions.md "Hub: Start with my class"):
//   - services/homeroom-tools.js classRoomView: the whole-class tool room's teacher's area for the projector (none for a
//     tool on some desks only, none once it ends; no answer keys, no deck position; only the version when unchanged);
//   - services/homeroom-present.js: a Figures worksheet on the class screen (the class's own teacher, their own
//     worksheet only; the answer only once shown, the figure without its data-* values; a new question hides it again;
//     stop), and the routes: POST /api/homeroom/:id/present, the projector's /state (room, present, rv and pv);
//   - routes/manipulatives.js: ?in=hr&host=hub in a frame gives body.mp-onhub, nothing else does;
//   - the drawer's catalog: every Manipulatives tool carries the subject math.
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
const HPR = await import('../../server/services/homeroom-present.js');
const MB = await import('../../server/services/manipulatives.js');
const Fig = await import('../../server/services/figures.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

const boss = await createUser({ username: 'HtsBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Present Oak' })).school;
const ana = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Ana', role: 'teacher' })).user.id);
const ben = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Mr Ben', role: 'teacher' })).user.id);
await TOOLS.givePlan(ana.id); await TOOLS.givePlan(ben.id);
Object.assign(config, { homeroom: true, homeroomUsers: [ana.username.toLowerCase(), ben.username.toLowerCase()], manipulativesUsers: [ana.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: ana.id })).class;
const kid = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Kim' })).user.id); await S.addToClass(boss, cls.id, kid.id);
const ws = await Fig.createWorksheet(ana, { title: 'Two angles', grade: '4' });
for (const k of ['angles', 'rectangle']) assert.ok((await Fig.addItem(ana, ws.id, Fig.starterItem(k))).ok);
const bensWs = await Fig.createWorksheet(ben, { title: 'Not hers', grade: '4' });
assert.ok((await Fig.addItem(ben, bensWs.id, Fig.starterItem('angles'))).ok);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); BASE = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.closeAllConnections(); server.close(); });
const call = async (url, { who = ana, body = null, headers = {} } = {}) => {
  const r = await fetch(`${BASE}${url}`, { method: body ? 'POST' : 'GET', headers: { cookie: await cookieOf(who.id), ...(body ? { 'content-type': 'application/json', origin: BASE } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* a page */ }
  return { status: r.status, json, text };
};

test('classRoomView: the whole-class tool room only, its teacher\'s area without keys, the version alone when unchanged', async () => {
  assert.equal(await HT.classRoomView(cls), null, 'nothing runs');
  // a tool on one desk only is not the class's room on the board
  const one = await HT.handOutTool(ana, cls, { tool: 'rekenreks', to: { kind: 'desk', id: kid.id } }); assert.ok(one.ok);
  assert.equal(await HT.classRoomView(cls), null);
  assert.ok((await HT.removeTool(ana, cls, one.item.id)).ok);
  const r = await HT.handOutTool(ana, cls, { tool: 'base-ten-blocks', to: { kind: 'all' }, board: true }); assert.ok(r.ok, JSON.stringify(r));
  // the teacher's area with an answer box and its key, and the deck's position
  const st = { v: 2, objects: [{ id: 'o1', k: 'answer', x: 10, y: 10, s: 1, st: { ans: '7', size: 'M', key: '7' } }], __deckAt: { cur: 1 }, __ann: { notes: [], strokes: [], texts: [] } };
  await qa.run('UPDATE manip_sessions SET room=?, room_at=? WHERE id=?', JSON.stringify(st), Date.now(), r.session.id);
  const v = await HT.classRoomView(cls);
  assert.equal(v.session, r.session.id); assert.equal(v.tool, 'base-ten-blocks'); assert.equal(v.title, 'Base Ten Blocks');
  assert.equal(typeof v.state, 'string');
  assert.doesNotMatch(v.state, /__deckAt|"key"/);
  const same = await HT.classRoomView(cls, v.v);
  assert.equal(same.state, undefined, 'the version alone when the page has it');
  assert.ok((await HT.removeTool(ana, cls, r.item.id)).ok);
  assert.equal(await HT.classRoomView(cls), null, 'ended with End, back to desks');
  // a tool handed out to Whole class from the sheet is not the board's room; Start with my class makes it so, same room
  const sheet = await HT.handOutTool(ana, cls, { tool: 'clock', to: { kind: 'all' } }); assert.ok(sheet.ok);
  assert.equal(await HT.classRoomView(cls), null);
  const mine = await HT.handOutTool(ana, cls, { tool: 'clock', to: { kind: 'all' }, board: true }); assert.ok(mine.ok);
  assert.equal(mine.session.id, sheet.session.id); assert.equal((await HT.classRoomView(cls)).session, sheet.session.id);
  assert.ok((await HT.removeTool(ana, cls, sheet.item.id)).ok);
});

test('the projector state and the hub carry the room; the room page gets mp-onhub only in a Hub frame', async () => {
  const r = await HT.handOutTool(ana, cls, { tool: 'rekenreks', to: { kind: 'all' }, board: true }); assert.ok(r.ok);
  const s1 = await call(`/api/homeroom/${cls.id}/state`);
  assert.equal(s1.status, 200); assert.equal(s1.json.room.tool, 'rekenreks'); assert.equal(typeof s1.json.room.state, 'string');
  const s2 = await call(`/api/homeroom/${cls.id}/state?rv=${encodeURIComponent(s1.json.room.v)}`);
  assert.equal(s2.json.room.state, undefined);
  const pj = await call(`/class/${cls.id}/hub/projector`); assert.match(pj.text, /"room":\{"session"/);
  const framed = await call('/manipulatives?in=hr&host=hub', { headers: { 'sec-fetch-dest': 'iframe' } });
  assert.match(framed.text, /<body[^>]*class="[^"]*mp-inhr mp-onhub/);
  const plain = await call('/manipulatives?in=hr', { headers: { 'sec-fetch-dest': 'iframe' } });
  assert.doesNotMatch(plain.text, /mp-onhub/);
  const notFramed = await call('/manipulatives?in=hr&host=hub');
  assert.doesNotMatch(notFramed.text, /mp-onhub/);
  // the drawer: every tool and its practice carries math
  const hub = await call(`/class/${cls.id}/hub`);
  assert.match(hub.text, /data-hritem="T:manip:rekenreks"/);
  assert.match(hub.text, /data-k="tool"[^>]*data-subject="math"/);
  assert.ok((await HT.removeTool(ana, cls, r.item.id)).ok);
});

test('Figures on the class screen: own worksheet only, the answer once shown, stop', async () => {
  assert.equal((await HPR.setPresent(ana, cls, { worksheetId: bensWs.id })).code, 'notFound', 'another teacher\'s worksheet');
  assert.equal((await HPR.setPresent(ben, cls, { worksheetId: bensWs.id })).code, 'notFound', 'not this teacher\'s class');
  const a = await call(`/api/homeroom/${cls.id}/present`, { body: { worksheetId: ws.id, item: 0 } });
  assert.equal(a.status, 200);
  const p = a.json.present;
  assert.equal(p.title, 'Two angles'); assert.equal(p.i, 0); assert.equal(p.n, 2);
  assert.match(p.svg, /<svg/); assert.doesNotMatch(p.svg, /\sdata-(?!of=)[a-z-]+="/, 'no data-* values');
  assert.equal(p.answer, undefined, 'the answer hidden');
  const shown = (await HPR.setPresent(ana, cls, { item: 0, showAnswer: true })).present;
  assert.ok(shown.answer, 'shown');
  const next = (await HPR.setPresent(ana, cls, { item: 1 })).present;
  assert.equal(next.i, 1); assert.equal(next.answer, undefined, 'a new question starts hidden');
  // the projector's poll: present, then only its version when unchanged
  const s1 = await call(`/api/homeroom/${cls.id}/state`);
  assert.equal(s1.json.present.i, 1);
  const s2 = await call(`/api/homeroom/${cls.id}/state?pv=${encodeURIComponent(s1.json.present.v)}`);
  assert.equal(s2.json.present.svg, undefined);
  // a student never sets it
  assert.equal((await call(`/api/homeroom/${cls.id}/present`, { who: kid, body: { stop: true } })).status >= 400, true);
  assert.equal((await call(`/api/homeroom/${cls.id}/present`, { body: { stop: true } })).json.present, null);
  assert.equal(await HPR.viewOf(cls.id), null);
});
