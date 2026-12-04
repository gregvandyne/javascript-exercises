// The Hub's Oomba note for staff without the Teacher plan (docs/decisions.md "Hub: the Oomba note for staff without the
// Teacher plan"; services/companion-settings.js companionPlanNote; routes/homeroom.js page data oombaPlan):
//   - a teacher without the plan (not on the tester list), while plans are public: the note's link (/plans), no chat;
//   - a teacher with the plan, or on the tester list: the chat (data-oc), no note;
//   - plans off or not public: neither gets the note;
//   - an aide: neither the note nor the Hub's chat; COMPANION off or the school's Oomba switch off: no note.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const HA = await import('../../server/services/homeroom-aides.js');
const IN = await import('../../server/services/homeroom-intro.js');
const CS = await import('../../server/services/companion-settings.js');
const TOOLS = await import('./_tools-plan.js');

const boss = await createUser({ username: 'HonBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Oomba Note Oak' })).school;
const staff = async name => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id);
const planned = await staff('Ms Plan'), free = await staff('Mr Free'), tester = await staff('Ms Tester'), aide = await staff('Mr Aide');
await TOOLS.givePlan(planned.id);
for (const u of [planned, free, tester, aide]) await IN.setSeen(u, 'tour');
Object.assign(config, { homeroom: true, homeroomUsers: ['*'], manipulativesUsers: [tester.username.toLowerCase()] });
const clsOf = async u => (await S.createClass(boss, oak.id, { name: `Room ${u.username}`, teacherId: u.id })).class;
const pc = await clsOf(planned), fc = await clsOf(free), tc = await clsOf(tester);
assert.ok((await HA.addStaff(free, fc, aide.id)).ok);

const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
let server, BASE;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); BASE = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.closeAllConnections(); server.close(); });
async function hub(u, c) {
  const r = await fetch(`${BASE}/class/${c.id}/hub`, { headers: { cookie: await cookieOf(u.id) }, redirect: 'manual' });
  assert.equal(r.status, 200, `${u.username} opens the Hub`);
  const h = await r.text();
  const data = JSON.parse(/<script type="application\/json" id="page-data">([\s\S]*?)<\/script>/.exec(h)[1]);
  return { data, chat: /<body[^>]* data-oc="/.test(h) };
}

test('plans public: staff without the plan get the note (to /plans), staff with the chat get the chat', async () => {
  TOOLS.plansOn(true);
  const f = await hub(free, fc);
  assert.equal(f.data.oombaPlan, '/plans', 'the note links to /plans');
  assert.equal(f.chat, false, 'no chat without the plan');
  for (const [u, c] of [[planned, pc], [tester, tc]]) {
    const x = await hub(u, c);
    assert.equal(x.chat, true, `${u.username} has the chat`);
    assert.equal(x.data.oombaPlan, undefined, `${u.username}: no note`);
  }
  // an aide (school staff without the plan, in another teacher's class): neither
  const a = await hub(aide, fc);
  assert.equal(a.data.role, 'aide');
  assert.equal(a.data.oombaPlan, undefined, 'an aide never gets the note');
  assert.equal(a.data.chat, false);
});

test('plans off or not public: nobody gets the note', async () => {
  TOOLS.plansOn(false);
  for (const [u, c] of [[free, fc], [planned, pc], [aide, fc]]) assert.equal((await hub(u, c)).data.oombaPlan, undefined, `${u.username}: no note`);
  // billing on but not public (a test key behind the preview cookie)
  TOOLS.plansOn(true); config.billingPublic = false;
  for (const [u, c] of [[free, fc], [planned, pc]]) assert.equal((await hub(u, c)).data.oombaPlan, undefined, `${u.username}: no note while not public`);
  TOOLS.plansOn(true);
});

test('the check: the same rule as the chat (toolAccess "plan"), with COMPANION on', async () => {
  TOOLS.plansOn(true);
  assert.equal(await CS.companionPlanNote(free), true);
  assert.equal(await CS.companionPlanNote(planned), false);
  assert.equal(await CS.companionPlanNote(tester), false);
  assert.equal(await CS.companionPlanNote(null), false);
  config.companion = false;
  assert.equal(await CS.companionPlanNote(free), false, 'COMPANION off: nothing to offer');
  config.companion = true;
});
