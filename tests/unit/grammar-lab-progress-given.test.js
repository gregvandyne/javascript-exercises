// The class Progress page's Grammar Lab panel names what was assigned for what it is (docs/decisions.md "Audit 7
// fixes (29 Nov)", PR-1): one topic is "1 topic assigned", never "1 unit assigned"; a unit is a unit and a proofread
// room is a room, each counted once, with plural forms per language.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { createApp } = await import('../../server/app.js');
const { config } = await import('../../server/config.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const GL = await import('../../server/services/grammar-lab.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.close(); config.grammarLab = false; config.grammarLabUsers = []; });
const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const H = { accept: 'text/html', 'user-agent': 'Mozilla/5.0 Chrome/141.0' };
const get = async (p, u, lang = '') => (await fetch(base + p, { headers: { ...H, ...(lang ? { 'accept-language': lang } : {}), cookie: await cookieFor(u.id) } })).text();
const post = async (p, u, body) => {
  const r = await fetch(base + p, { method: 'POST', headers: { ...H, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', cookie: await cookieFor(u.id) }, body: JSON.stringify(body) });
  return { status: r.status, text: await r.text() };
};

const boss = await auth.createUser({ username: 'GlGivenBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Given Oak' })).school;
const tess = await auth.getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Tess Given', role: 'teacher', username: 'glgiven' })).user.id);
const cls = (await S.createClass(boss, oak.id, { name: '2G', grade: '2', teacherId: tess.id })).class;
for (const n of ['Kim Given', 'Lee Given']) await S.addToClass(boss, cls.id, (await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id);
/** The panel's line under its heading. */
const line = html => { const m = /id="course-grammar-lab"[\s\S]*?<p class="small muted">([\s\S]*?)<\/p>/.exec(html); return m ? m[1].replace(/&nbsp;| /g, ' ').replace(/\s+/g, ' ').trim() : null; };

test('one topic assigned reads "1 topic assigned"; a unit and a room are named for what they are', async () => {
  config.grammarLab = true; config.grammarLabUsers = [tess.username.toLowerCase()];
  const topic = await post('/api/grammar-lab/assign', tess, { classId: cls.id, what: 'topic', unit: 'commas', band: 'k-2', topic: 'commas-in-a-series', to: 'all' });
  assert.equal(topic.status, 200, topic.text);
  assert.equal(line(await get(`/class/${cls.id}/progress`, tess)), '0 of 2 started · 1 topic assigned');
  // the same topic again is still one topic; a second topic makes two
  await post('/api/grammar-lab/assign', tess, { classId: cls.id, what: 'topic', unit: 'commas', band: 'k-2', topic: 'commas-in-a-series', to: 'all' });
  const second = GL.pathway('commas', 'k-2').topics.find(id => id !== 'commas-in-a-series');
  assert.equal((await post('/api/grammar-lab/assign', tess, { classId: cls.id, what: 'topic', unit: 'commas', band: 'k-2', topic: second, to: 'all' })).status, 200);
  assert.match(line(await get(`/class/${cls.id}/progress`, tess)), /· 2 topics assigned$/);
  // a whole unit, and a proofread room
  assert.equal((await post('/api/grammar-lab/assign', tess, { classId: cls.id, what: 'unit', unit: 'commas', band: 'k-2', to: 'all' })).status, 200);
  const roomTopic = GL.pathway('commas', 'k-2').topics.find(id => GL.room(id)) || [...GL.pathway('capital-letters', 'k-2').topics].find(id => GL.room(id));
  const roomUnit = GL.pathway('commas', 'k-2').topics.includes(roomTopic) ? 'commas' : 'capital-letters';
  assert.equal((await post('/api/grammar-lab/assign', tess, { classId: cls.id, what: 'room', unit: roomUnit, band: 'k-2', topic: roomTopic, to: 'all' })).status, 200);
  assert.equal(line(await get(`/class/${cls.id}/progress`, tess)), '0 of 2 started · 1 unit assigned · 2 topics assigned · 1 proofread room assigned');
  // another language's plural forms (Russian: 2 is "few")
  const ru = line(await get(`/class/${cls.id}/progress?lang=ru`, tess, 'ru'));
  assert.match(ru, /2 темы назначено/, ru);
});
