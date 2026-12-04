// Hub: every Oomba activity hands out (docs/decisions.md "Hub: every Oomba activity hands out (1 Dec 2026)"): the
// Activities drawer lists every activity of the chat's list (services/companion-games.js GAMES_META), Arithmetic Lab and
// Algebra Builder (off the Learn shelf) included, so the chat card's Open in Hub, Hand out never lands on "That isn't in
// this class's Hub"; only a classroom tool (a noise meter) and the live-only activities are not handed out. Handed out,
// the student's desk opens the same activity as Learn does (/play/<slug>).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const HO = await import('../../server/services/homeroom-handouts.js');
const CO = await import('../../server/services/companion.js');
const RL = await import('../../server/services/ratelimit.js');
const games = await import('../../server/services/games.js');
const { GAMES_META } = await import('../../server/services/companion-games.js');
const { CLASS_TOOLS } = await import('../../server/learn.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();
await seed({ quiet: true });

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => RL._reset());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

const boss = await createUser({ username: 'HhoBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Hand Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
config.homeroom = true; config.homeroomUsers = [...(config.homeroomUsers || []), teacher.username.toLowerCase()];
const A = (await S.createClass(boss, oak.id, { name: 'Room 6B', grade: '6', teacherId: teacher.id })).class;
const kid = await (async () => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ava Stone' })).user.id); await S.addToClass(boss, A.id, u.id); return await getUser(u.id); })();
const published = g => g && g.status === 'published';

test('the Hub\'s drawer lists every Oomba activity of the chat\'s list, Arithmetic Lab and Algebra Builder included; a classroom tool has no Hand out in the chat', async () => {
  const r = await fetch(`${base}/class/${A.id}/hub`, { headers: { cookie: await cookieFor(teacher.id) }, redirect: 'manual' });
  assert.equal(r.status, 200);
  const html = await r.text();
  const missing = [];
  for (const m of GAMES_META) {
    const g = await games.getGameBySlug(m.slug); if (!published(g)) continue;
    const card = (await CO.searchGames({ topic: games.localizeGame(g).title })).find(x => x.id === m.slug || x.liveId === m.slug);
    if (m.live) continue;   // hosted live (its card's Open in Hub: Host live)
    if (CLASS_TOOLS.includes(m.slug)) { if (card) assert.equal(card.handOut, false, `${m.slug}: a classroom tool, no Hand out`); continue; }
    if (card) assert.equal(card.handOut, undefined, `${m.slug}: Hand out on its chat card`);
    if (!html.includes(`data-hritem="${g.id}"`)) missing.push(m.slug);
  }
  assert.deepEqual(missing, [], 'every activity the chat offers to hand out is in the drawer');
  for (const slug of ['arithmetic-lab', 'algebra-builder']) { const g = await games.getGameBySlug(slug); if (published(g)) assert.ok(html.includes(`data-hritem="${g.id}"`), slug); }
});

test('Arithmetic Lab and Algebra Builder handed out from the Hub: the student\'s desk opens the same activity', async t => {
  let n = 0;
  for (const slug of ['arithmetic-lab', 'algebra-builder']) {
    const g = await games.getGameBySlug(slug); if (!published(g)) continue;
    const r = await HO.handOut(teacher, A, { gameId: g.id, to: { kind: 'desk', id: kid.id } });
    assert.ok(r.ok, `${slug}: ${JSON.stringify(r)}`);
    const desk = JSON.stringify(await HO.deskView(A, kid, 'en'));
    assert.match(desk, new RegExp(`/play/${slug}\\?lesson=`), `${slug} on the student's desk`);
    n++;
  }
  if (!n) t.skip('not seeded here');
});
