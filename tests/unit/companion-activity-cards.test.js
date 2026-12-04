// The chat's activity cards (docs/decisions.md "Chat: activity cards, Play, Open in Hub, Assign (1 Dec 2026)"): one card
// per activity (Atlas Quest and its live version are one card that can be played live: Open in Hub hosts the live one,
// Play and Assign use the regular one), and Assign on a card gives the chat's one Assign card for it, without the AI,
// nothing assigned until the teacher taps Assign there.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const RL = await import('../../server/services/ratelimit.js');
const S = await import('../../server/services/schools.js');
const G = await import('../../server/services/games.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const GS = await import('../../server/services/game-sets.js');

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0, '127.0.0.1'); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { CO.hooks.create = null; server.close(); });
test.beforeEach(() => RL._reset());

const get = (p, cookie = '') => fetch(base + p, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const post = (p, body, cookie = '') => fetch(base + p, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body || {}) });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
let n = 0;
const uname = p => `${p}${++n}x${Date.now() % 1000}`.slice(0, 16);
async function world() {
  const admin = await createUser({ username: uname('ACAdm'), password: 'admin-pass-12345' });
  const s = (await S.createSchool({ id: admin.id }, { name: `Activity Cards ${++n}` })).school;
  await S.addMember({ id: admin.id }, s.id, admin.id, 'admin', { rosterName: 'Ms Admin' });
  const teacher = await createUser({ username: uname('ACT'), password: 'teach-pass-12345' });
  await S.addMember({ id: admin.id }, s.id, teacher.id, 'teacher', { rosterName: 'Mr Teach' });
  // (a tester: the Teacher plan's tools, the chat among them)
  config.manipulativesUsers = [...(config.manipulativesUsers || []), (await getUser(teacher.id)).username.toLowerCase()];
  const A = (await S.createClass({ id: teacher.id }, s.id, { name: 'Room 5 Hawks', grade: '5' })).class;
  const B = (await S.createClass({ id: teacher.id }, s.id, { name: 'Room 6 Owls', grade: '6' })).class;
  return { A: await S.getClass(A.id), B: await S.getClass(B.id), teacher: await getUser(teacher.id), tc: await cookieFor(teacher.id) };
}
function standIn(script) {
  CO.hooks.create = async params => {
    const r = await script(params, standIn.n++);
    const res = typeof r === 'string' ? { stop_reason: 'end_turn', content: [{ type: 'text', text: r }] } : r;
    return { model: params.model, usage: { input_tokens: 5, output_tokens: 5 }, ...res };
  };
  standIn.n = 0;
}
const toolUse = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu_${Math.random().toString(36).slice(2, 8)}`, name, input }] });
const say = async (x, text, page) => { const r = await post('/api/companion/chat', { text, page }, x.tc); assert.equal(r.status, 200, await r.clone().text()); await C.allSettled(); return r.json(); };
const turnsOf = async cookie => (await (await get('/api/companion/chat', cookie)).json()).chat.turns;
const lastBot = async cookie => (await turnsOf(cookie)).filter(x => x.role === 'oomba').at(-1);
const act = (cookie, turnId, a, value) => post('/api/companion/chat/act', { turnId, act: a, value }, cookie);

const atlas = async () => await G.getGameBySlug('atlas-quest'), atlasLive = async () => await G.getGameBySlug('atlas-quest-live');
const published = g => g && g.status === 'published';

test('one card per activity: Atlas Quest and its live version are one item, found by either name, that can also be live', async t => {
  if (!published(await atlas()) || !published(await atlasLive())) return t.skip('Atlas Quest is not seeded here');
  for (const topic of ['atlas quest', 'countries', 'world map']) {
    const list = await CO.searchGames({ topic });
    assert.equal(list.filter(x => x.id === 'atlas-quest-live').length, 0, `${topic}: the live version is not a card of its own`);
    const hit = list.find(x => x.id === 'atlas-quest');
    assert.ok(hit, topic);
    assert.equal(hit.gameId, (await atlas()).id); assert.equal(hit.liveId, 'atlas-quest-live'); assert.equal(hit.liveGameId, (await atlasLive()).id);
    assert.equal(hit.live, false, 'the regular one is not live-only: it can be assigned');
    assert.ok(hit.alsoLive);
  }
  // live only: the one card, which can be live
  assert.ok((await CO.searchGames({ topic: 'atlas', live: true })).some(x => x.id === 'atlas-quest' && x.liveGameId));
});

test('the card: Open in Hub hosts the live version, Assign first asks for a saved activity of the teacher\'s own', async t => {
  if (!published(await atlas()) || !published(await atlasLive())) return t.skip('Atlas Quest is not seeded here');
  const x = await world();
  // (both markers: still one card)
  standIn((p, i) => (i === 0 ? toolUse('searchGames', { topic: 'atlas quest' }) : 'Try this one:\n[[game:atlas-quest]]\n[[game:atlas-quest-live]]'));
  await say(x, 'a geography activity for my class', { type: 'class', classId: x.A.id });
  const bot = await lastBot(x.tc);
  const cards = (bot.note.cards || []).filter(c => c.kind === 'game');
  assert.equal(cards.length, 1, JSON.stringify(bot).slice(0, 800));
  const c = cards[0];
  assert.equal(c.id, 'atlas-quest'); assert.equal(c.gameId, (await atlas()).id); assert.equal(c.liveGameId, (await atlasLive()).id); assert.equal(c.canLive, true);
  assert.equal(c.play, '/play/atlas-quest');
  // Assign on Atlas Quest's card with no saved activity of the teacher's in it yet: what to do first, never the AI's words
  standIn(() => { throw new Error('the AI is not asked'); });
  assert.equal((await act(x.tc, bot.id, 'cardAssign', `atlas-quest ${x.A.id}`)).status, 200);
  const first = await lastBot(x.tc);
  assert.match(first.text, /first make your own activity/); assert.ok(!first.note || !first.note.assign);
  // a card that is not on that turn: refused
  assert.equal((await act(x.tc, bot.id, 'cardAssign', `word-hunt ${x.A.id}`)).status, 404);
  // tapped again (an older card, or a page from before Assign was greyed): said once, never the same lines twice in a
  // row (docs/decisions.md "Studio builds in the Oomba chat; one version for a first build (3 Dec 2026)")
  const n0 = (await turnsOf(x.tc)).length;
  assert.equal((await act(x.tc, bot.id, 'cardAssign', `atlas-quest ${x.A.id}`)).status, 200);
  assert.equal((await act(x.tc, bot.id, 'cardAssign', `atlas-quest ${x.A.id}`)).status, 200);
  const after = await turnsOf(x.tc);
  assert.equal(after.length, n0, 'no second copy');
  assert.equal(after.filter(y => /first make your own activity/.test(y.text || '')).length, 1);
});

test('Assign greyed until an activity is made (2 Dec 2026): the card says assignable:false with the reason, decided on the server; saved one, a new card and the reopened chat have it', async t => {
  if (!published(await atlas()) || !published(await atlasLive())) return t.skip('Atlas Quest is not seeded here');
  const x = await world();
  const ask = () => standIn((p, i) => (i === 0 ? toolUse('searchGames', { topic: 'atlas quest' }) : 'Try this one:\n[[game:atlas-quest]]'));
  ask();
  await say(x, 'a geography activity for my class', { type: 'class', classId: x.A.id });
  const bot = await lastBot(x.tc);
  const c = (bot.note.cards || []).find(y => y.kind === 'game' && y.id === 'atlas-quest');
  assert.ok(c, JSON.stringify(bot).slice(0, 600));
  assert.equal(c.assignable, false); assert.equal(c.assignWhy, 'needsActivity');
  // stored that way too: built on the server with the card, not only worked out for the page
  const row = await qa.get('SELECT turns FROM oomba_chats WHERE owner_id=? ORDER BY updated_at DESC LIMIT 1', x.teacher.id);
  const stored = JSON.parse(row.turns).find(y => y.id === bot.id);
  assert.equal(stored.note.cards.find(y => y.id === 'atlas-quest').assignable, false);
  // an activity played as it is: Assign enabled
  const wh = await G.getGameBySlug('word-hunt');
  if (published(wh)) {
    standIn((p, i) => (i === 0 ? toolUse('searchGames', { topic: 'word hunt' }) : 'Try this one:\n[[game:word-hunt]]'));
    await say(x, 'a word activity', { type: 'class', classId: x.A.id });
    const w = ((await lastBot(x.tc)).note.cards || []).find(y => y.id === 'word-hunt');
    assert.equal(w.assignable, true); assert.equal(w.assignWhy, undefined);
  }
  // the server's own refusal stays as the safety net
  standIn(() => { throw new Error('the AI is not asked'); });
  assert.equal((await act(x.tc, bot.id, 'cardAssign', `atlas-quest ${x.A.id}`)).status, 200);
  assert.match((await lastBot(x.tc)).text, /first make your own activity/);
  // the teacher saves an activity: the chat opened again has Assign on the old card, and a new card has it too
  const r0 = await GS.save((await atlas()).id, x.teacher.id, [{ t: 'Western Europe', r: 'eu', q: [['map', 'FR'], ['cap', 'DE']], a: [], h: true }], null, 'atlas-quest');
  assert.ok(r0.ok !== false, JSON.stringify(r0));
  const again = (await turnsOf(x.tc)).find(y => y.id === bot.id).note.cards.find(y => y.id === 'atlas-quest');
  assert.equal(again.assignable, true); assert.equal(again.assignWhy, undefined);
  ask();
  await say(x, 'a geography activity for my class', { type: 'class', classId: x.A.id });
  const fresh = ((await lastBot(x.tc)).note.cards || []).find(y => y.id === 'atlas-quest');
  assert.equal(fresh.assignable, true);
  // another teacher with none saved: still greyed for them
  assert.equal(await CO.cardAssignWhy((await world()).teacher, (await atlas()).id), 'needsActivity');
  assert.equal(await CO.cardAssignWhy(x.teacher, (await atlas()).id), '');
});

test('Atlas Quest, exactly (the owner, 1 Dec 2026): Open in Hub hosts the live flat-map challenge; Play previews and Assign assigns the individual globe version', async t => {
  if (!published(await atlas()) || !published(await atlasLive())) return t.skip('Atlas Quest is not seeded here');
  const x = await world();
  standIn((p, i) => (i === 0 ? toolUse('searchGames', { topic: 'countries' }) : 'Try this:\n[[game:atlas-quest-live]]'));
  await say(x, 'a geography activity', { type: 'class', classId: x.A.id });
  const bot = await lastBot(x.tc);
  const c = (bot.note.cards || []).find(y => y.kind === 'game');
  assert.equal(c.id, 'atlas-quest');
  // Open in Hub's Host live: the live version (public/js/companion.js gives Open in Hub liveId: c.liveGameId)
  assert.equal(c.liveGameId, (await atlasLive()).id); assert.equal((await atlasLive()).slug, 'atlas-quest-live');
  assert.equal(c.host, `/live?game=${(await atlasLive()).id}`);
  // Play: the individual version; Open in Hub's Hand out and Assign: the individual version too
  assert.equal(c.play, '/play/atlas-quest'); assert.equal(c.gameId, (await atlas()).id);
  assert.notEqual((await atlas()).id, (await atlasLive()).id);
  // Assign, with one saved activity of the teacher's in it: the Assign card for the individual version
  const r0 = await GS.save((await atlas()).id, x.teacher.id, [{ t: 'Western Europe', r: 'eu', q: [['map', 'FR'], ['cap', 'DE']], a: [], h: true }], null, 'atlas-quest');
  assert.ok(r0.ok !== false, JSON.stringify(r0));
  standIn(() => { throw new Error('the AI is not asked'); });
  assert.equal((await act(x.tc, bot.id, 'cardAssign', `atlas-quest ${x.A.id}`)).status, 200);
  const card = await lastBot(x.tc);
  assert.ok(card.note && card.note.assign, JSON.stringify(card).slice(0, 600));
  assert.equal(card.note.assign.itemId, (await atlas()).id, 'Assign: the individual globe version, never the live one');
  assert.equal(card.note.assign.state, 'open');
});

test('Assign on an activity\'s card: the chat\'s one Assign card for the page\'s class, nothing assigned; no class page and two classes: which class', async t => {
  const wh = await G.getGameBySlug('word-hunt');
  if (!published(wh)) return t.skip('Word Hunt is not seeded here');
  const x = await world();
  standIn((p, i) => (i === 0 ? toolUse('searchGames', { topic: 'word hunt' }) : 'Try this one:\n[[game:word-hunt]]'));
  await say(x, 'a word activity', { type: 'class', classId: x.A.id });
  const bot = await lastBot(x.tc);
  assert.ok((bot.note.cards || []).some(c => c.id === 'word-hunt' && c.gameId === wh.id && !c.canLive));
  const before = (await qa.all('SELECT id FROM class_lessons WHERE class_id=? AND removed_at IS NULL', x.A.id)).length;
  standIn(() => { throw new Error('the AI is not asked'); });
  const r = await act(x.tc, bot.id, 'cardAssign', `word-hunt ${x.A.id}`);
  assert.equal(r.status, 200, await r.clone().text());
  const card = await lastBot(x.tc);
  assert.ok(card.note && card.note.assign, JSON.stringify(card).slice(0, 600));
  assert.equal(card.note.assign.state, 'open'); assert.equal(card.note.assign.kind, 'game');
  assert.equal(card.note.assign.itemId, wh.id); assert.equal(card.note.assign.classId, x.A.id);
  assert.equal((await qa.all('SELECT id FROM class_lessons WHERE class_id=? AND removed_at IS NULL', x.A.id)).length, before, 'nothing assigned before Assign');
  const r2 = await act(x.tc, bot.id, 'cardAssign', 'word-hunt');
  assert.equal(r2.status, 200);
  const which = await lastBot(x.tc);
  assert.equal(which.note.ask.state, 'open'); assert.deepEqual(which.note.ask.options.map(o => o.classRef).sort(), [x.A.id, x.B.id].sort());
});

test('Arithmetic Lab and Algebra Builder have Hand out on their card (the Hub hands them out: the owner, 1 Dec 2026); a classroom tool has none', async t => {
  let n = 0;
  for (const slug of ['arithmetic-lab', 'algebra-builder', 'time-master']) {
    const g = await G.getGameBySlug(slug); if (!published(g)) continue;
    const h = (await CO.searchGames({ topic: G.localizeGame(g).title })).find(x => x.id === slug);
    assert.ok(h, slug); assert.equal(h.handOut, undefined, slug); n++;
  }
  const ph = await G.getGameBySlug('popcorn-hush');
  if (published(ph)) { const h = (await CO.searchGames({ topic: 'noise meter' })).find(x => x.id === 'popcorn-hush'); if (h) assert.equal(h.handOut, false); }
  if (!n) t.skip('not seeded here');
});
