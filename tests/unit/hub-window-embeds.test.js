// Lessons, worksheets and Manipulatives in Hub windows (docs/decisions.md "Hub: lessons, worksheets and Manipulatives in
// windows (4 Dec 2026)"; services/hr-embed.js): a handout that is not a game carries view, the lesson as the class's
// teachers see it; that page and the Figures pages are served for a window (?in=hr from a frame) only to those who may
// see them, framed by this site alone; every other request is as before.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const HT = await import('../../server/services/homeroom-tools.js');
const Fig = await import('../../server/services/figures.js');
const { areaCards } = await import('../../public/js/hub-area-list.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

const boss = await createUser({ username: 'EmBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Embed Oak' })).school;
const mk = async name => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id); await TOOLS.givePlan(u.id); return u; };
const teacher = await mk('Ms Window'), other = await mk('Mr Elsewhere');
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 4', teacherId: teacher.id })).class;
const kid = await (async () => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ada' })).user.id); await S.addToClass(boss, cls.id, u.id); return getUser(u.id); })();
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
let server, BASE;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); BASE = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.closeAllConnections(); server.close(); });
const get = async (p, u, frame = true) => fetch(BASE + p, { redirect: 'manual', headers: { cookie: await cookieOf(u.id), ...(frame ? { 'sec-fetch-dest': 'iframe' } : {}) } });
const framedBySite = r => /frame-ancestors 'self'/.test(r.headers.get('content-security-policy') || '') && !r.headers.get('x-frame-options');

let ws, view;
test('a worksheet handed out is a card with view (the class lesson page), never play', async () => {
  ws = await Fig.createWorksheet(teacher, { title: 'Window sheet', grade: '4' });
  assert.ok((await Fig.addItem(teacher, ws.id, Fig.starterItem('rectangle'))).ok);
  const a = await fetch(`${BASE}/api/figures/worksheets/${ws.id}/assign`, { method: 'POST', headers: { cookie: await cookieOf(teacher.id), 'content-type': 'application/json' }, body: JSON.stringify({ classId: cls.id }) });
  assert.equal(a.status, 200, await a.text());
  const cl = (await L.classLessons(cls.id)).find(x => x.title === 'Window sheet');
  const ho = await HO.boardView(cls);
  const h = ho.handouts.find(x => x.id === cl.id);
  assert.equal(h.view, `/class/${cls.id}/lessons/${cl.id}`);
  assert.equal(h.play, undefined);
  view = h.view;
  const card = areaCards(ho, {}).find(c => c.id === cl.id);
  assert.equal(card.view, view, 'the Teacher Area card carries it');
});

test('the lesson page in a window: framed by this site only, without the site\'s chrome, for the class\'s teachers', async () => {
  const r = await get(`${view}?in=hr`, teacher);
  assert.equal(r.status, 200);
  assert.ok(framedBySite(r), r.headers.get('content-security-policy'));
  const body = await r.text();
  assert.match(body, /lv-inhr/); assert.doesNotMatch(body, /<footer class="foot">/);
  assert.match(body, /Window sheet/);
});

test('not framed: without ?in=hr, outside a frame, or for a student', async () => {
  for (const [p, u, frame] of [[view, teacher, true], [`${view}?in=hr`, teacher, false], [`${view}?in=hr`, kid, true]]) {
    const r = await get(p, u, frame);
    assert.equal(framedBySite(r), false, `${p} ${u.username} ${frame}`);
    if (r.status === 200) assert.doesNotMatch(await r.text(), /lv-inhr/);
  }
});

test('Figures pages in a window for their teachers; someone else\'s worksheet is still not found', async () => {
  for (const p of [`/figures/worksheets/${ws.id}?in=hr`, '/figures?in=hr']) {
    const r = await get(p, teacher);
    assert.equal(r.status, 200, p); assert.ok(framedBySite(r), p);
  }
  const plain = await get(`/figures/worksheets/${ws.id}`, teacher);
  assert.equal(framedBySite(plain), false);
  const theirs = await get(`/figures/worksheets/${ws.id}?in=hr`, other);
  assert.equal(theirs.status, 404);
});

test('a Manipulatives tool handed out: its card carries the tool to try', async () => {
  const r = await HT.handOutTool(teacher, cls, { tool: 'base-ten-blocks', to: { kind: 'all' } });
  assert.ok(r.ok, JSON.stringify(r));
  const card = areaCards(await HO.boardView(cls), {}).find(c => c.kind === 'tool');
  assert.equal(card.manip, 'base-ten-blocks');
});
