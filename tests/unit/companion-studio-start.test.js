// A build started the traditional way (/build/new, then Studio) and Studio's versions (docs/decisions.md "Studio builds
// in the Oomba chat; one version for a first build (3 Dec 2026)"):
//   - a teacher with the Oomba chat: the first build sent by /build/new's Open the Builder (POST /api/studio/:id/chat,
//     detach) shows in the chat, in a NEW conversation (the open one goes to the chat history), on the chat's own
//     build card, and the message reaches the Builder once (the card only follows the build);
//   - without the chat (no Teacher plan, a kid): nothing in any chat, Studio as it was;
//   - a game's first build makes ONE version however often the Builder saves; a later Studio build keeps a version per
//     save, as before.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.BRB_MOCK_DELAY_MS = '0';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const RL = await import('../../server/services/ratelimit.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const J = await import('../../server/services/oomba-jobs.js');
const agent = await import('../../server/builder/agent.js');
const runner = await import('../../server/builder/runner.js');
const PT = await import('../../server/services/playthrough.js');

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { CO.hooks.create = null; PT.hooks.run = null; await J.idle(); server.close(); });
test.beforeEach(() => { RL._reset(); PT.hooks.run = PASS; });

const get = (p, cookie = '') => fetch(base + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const post = (p, body, cookie = '') => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body || {}) });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
let n = 0;
const uname = p => `${p}${++n}x${Date.now() % 1000}`.slice(0, 16);
async function world({ chat = true } = {}) {
  const admin = await createUser({ username: uname('SSAdm'), password: 'admin-pass-12345' });
  const s = (await S.createSchool({ id: admin.id }, { name: `Studio start ${++n}` })).school;
  await S.addMember({ id: admin.id }, s.id, admin.id, 'admin', { rosterName: 'Ms Admin' });
  const teacher = await createUser({ username: uname('SST'), password: 'teach-pass-12345' });
  await S.addMember({ id: admin.id }, s.id, teacher.id, 'teacher', { rosterName: 'Mr Teach' });
  // (the Teacher plan's tools, the Oomba chat among them)
  if (chat) config.manipulativesUsers = [...(config.manipulativesUsers || []), (await getUser(teacher.id)).username.toLowerCase()];
  const A = (await S.createClass({ id: teacher.id }, s.id, { name: '3c', grade: '3' })).class;
  const kid = (await S.createSchoolAccount({ id: admin.id }, s.id, { rosterName: 'Maya Brook', grade: '3' })).user;
  await S.addToClass({ id: admin.id }, A.id, kid.id, 'student');
  return { teacher: await getUser(teacher.id), tc: await cookieFor(teacher.id) };
}
const PASS = async () => ({ end: true, kind: 'free', ms: 1200, score: 3, endHow: 'played' });
const page = (title, k) => `<title>${title}</title><style>b{}</style><canvas></canvas><script>let s = ${k}; BRB.sfx.play("win"); BRB.gameOver({ won: true, score: 3 })</script>`;
// The Builder (in place of the stand-in): it saves SAVES times in one build, as the real one does with its fix rounds.
let SAVES = 3, sent = [];
agent.registerProvider('mock', {
  async run(ctx) {
    sent.push({ text: ctx.text, game: ctx.game && ctx.game.id });
    ctx.steps.start('write');
    for (let i = 1; i <= SAVES; i++) await ctx.tools.exec('write_game', { html: page('Word Problem Bingo', i), notes: `Save ${i}` });
    ctx.emit('text', { text: 'Done.' });
    return { model: 'mock', tokensIn: 0, tokensOut: 0 };
  },
});
const chatOf = async cookie => (await (await get('/api/companion/chat', cookie)).json()).chat;
const settle = async gameId => { await runner.idle(gameId); await J.idle(); await runner.idle(gameId); await J.idle(); };
const plan = { kind: 'activity', topic: { text: 'word problems' }, help: ['guided'], played: 'board', grade: '3', told: 'Make a word problem bingo for grade 3.' };
async function setupBuild(x) {
  const g = (await (await post('/api/studio/new', {}, x.tc)).json()).id;
  const r = await post(`/api/studio/${g}/chat`, { plan, detach: true, cid: `c${Date.now()}${++n}abcdefgh` }, x.tc);
  assert.equal(r.status, 202, await r.clone().text());
  return g;
}

test('(a) a build started from /build/new shows in the Oomba chat: a new conversation, its card, the message sent once', async () => {
  const x = await world(); sent = []; SAVES = 1;
  // an earlier conversation, about something else (an Atlas Quest exchange on another page)
  await CO.ensureChat(x.teacher);
  const old = await C.addTurn(x.teacher, 'companion', 'main', { me: { text: 'Find me a geography activity' }, text: 'Try Atlas Quest.' });
  assert.ok(old.ok);
  const g = await setupBuild(x);
  const now = await chatOf(x.tc);
  assert.equal(now.turns.length, 2, JSON.stringify(now.turns).slice(0, 400));
  assert.ok(!now.turns.some(t => /Atlas Quest|geography/.test(t.text || '')), 'the earlier conversation is not in this one');
  assert.equal(now.turns[0].role, 'me');
  assert.equal(now.turns[0].text, plan.told, 'the teacher\'s first message, as the Builder got it');
  const job = now.turns[1].note.jobs.find(j => j.kind === 'game');
  assert.equal(job.gameId, g); assert.equal(job.mode, 'new');
  // the earlier conversation is in the chat history, not lost
  const hist = await (await get('/api/companion/chats', x.tc)).json();
  assert.ok(hist.chats.some(c => /geography/.test(c.title)), JSON.stringify(hist).slice(0, 300));
  // the card follows the Builder's own build: its rows while it runs, then the done card with the version
  await settle(g);
  const done = (await chatOf(x.tc)).turns[1].note.jobs.find(j => j.kind === 'game');
  assert.equal(done.state, 'done', JSON.stringify(done));
  assert.equal(done.game.number, 1);
  assert.equal(sent.filter(s => s.game === g).length, 1, 'the message reached the Builder once (the card never sends it again)');
  const v = await (await get(`/api/companion/build/${g}`, x.tc)).json();
  assert.equal(v.ok, true); assert.deepEqual(v.versions.map(y => y.number), [1]);
});

test('(a) no Oomba chat (no Teacher plan): the build runs as before and no conversation is started', async () => {
  const x = await world({ chat: false }); sent = []; SAVES = 1;
  const g = await setupBuild(x);
  await settle(g);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM oomba_chats WHERE owner_id=?', x.teacher.id)).n, 0);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM oomba_jobs WHERE owner_id=?', x.teacher.id)).n, 0);
  assert.equal(sent.filter(s => s.game === g).length, 1);
  assert.equal((await games.getVersion((await games.getGame(g)).current_version_id)).number, 1);
});

test('(b) a first build that saves three times is Version 1 of 1; a later Studio build keeps a version per save', async () => {
  const x = await world({ chat: false }); SAVES = 3;
  const g = await setupBuild(x);
  await settle(g);
  assert.deepEqual((await games.listVersions(g)).map(v => v.number).sort(), [1], 'one version for the whole first pass');
  assert.match((await games.getVersion((await games.getGame(g)).current_version_id)).html, /let s = 3/, 'the last save of the pass is that version');
  // a later change typed in Studio (no chat): a version per save, as before
  SAVES = 2;
  const r = await post(`/api/studio/${g}/chat`, { text: 'Add a timer.', detach: true, cid: `c${Date.now()}later12345` }, x.tc);
  assert.equal(r.status, 202, await r.clone().text());
  await settle(g);
  assert.deepEqual((await games.listVersions(g)).map(v => v.number).sort(), [1, 2, 3]);
});

test('(b) with the chat: the first build made from /build/new is one version too', async () => {
  const x = await world(); SAVES = 3;
  const g = await setupBuild(x);
  await settle(g);
  assert.deepEqual((await games.listVersions(g)).map(v => v.number), [1]);
  const done = (await chatOf(x.tc)).turns.at(-1).note.jobs.find(j => j.kind === 'game');
  assert.equal(done.game.number, 1);
});
