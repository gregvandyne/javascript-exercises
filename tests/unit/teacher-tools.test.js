// The teaching tools' rules (services/teacher-tools.js; docs/decisions.md "Manipulatives and Figures free for every
// teacher (29 Nov)", which replaces "Figures and the Manipulatives: Teacher plan only" of 22 Nov):
//   - freeToolAccess: Figures and the Manipulatives open to every school staff member and the platform admin, with or
//     without the Teacher plan, with paid plans on or off; students, kids, guests, grown-ups and banned accounts get the
//     normal 404; FIGURES=0 and MANIPULATIVES=0 stay kill switches; a teacher account with no school yet is sent to the
//     sign-up's school step. There is no "part of the Teacher plan" page for these two tools any more.
//   - toolAccess (Oomba, the teaching companion) is unchanged: the plan (paid, a trial, a school seat), the tester list
//     and the admin; 'plan' for staff without it while paid plans are on.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.companion = true;
const { qa } = await import('../../server/db.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const M = await import('../../server/services/manipulatives.js');
const F = await import('../../server/services/figures.js');
const H = await import('../../server/services/homeroom-staged.js');
const TT = await import('../../server/services/teacher-tools.js');
const { companionFor } = await import('../../server/services/companion-settings.js');
const { createApp } = await import('../../server/app.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const as = who => async (p, { body, lang } = {}) => {
  const headers = who ? { cookie: (await cookieFor(who.id)) + (lang ? `; lang=${lang}` : '') } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, location: r.headers.get('location') };
};

const boss = await createUser({ username: 'ToolsBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Tools Oak' })).school;
const staff = async (name, role = 'teacher') => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role })).user.id);
const paid = await staff('Pat Paid'), trial = await staff('Tia Trial'), seat = await staff('Sol Seat'), free = await staff('Fay Free'), tester = await staff('Tex Tester'), head = await staff('Hal Head', 'admin');
const subPaid = await TOOLS.givePlan(paid.id); await TOOLS.giveTrial(trial.id); await TOOLS.giveSeat(oak.id, seat.id, boss.id); await TOOLS.givePlan(head.id);
const cls = (await S.createClass(boss, oak.id, { name: '5P', teacherId: paid.id })).class;
const freeCls = (await S.createClass(boss, oak.id, { name: '5F', teacherId: free.id })).class;
const pupil = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Pip Pupil' })).user.id);
await S.addToClass(boss, cls.id, pupil.id);
const freePupil = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Fern Pupil' })).user.id);
await S.addToClass(boss, freeCls.id, freePupil.id);
const grown = await createUser({ username: 'ToolsParent', password: 'secret123', accountType: 'grownup' });
const guest = await createUser({ username: 'ToolsGuest', isGuest: true });
const kid = await createUser({ username: 'ToolsKid', password: 'secret123' });
// Signed up as a teacher, has not made or joined a school yet (services/schools.js teacherToBe).
const newbie = await createUser({ username: 'ToolsNewbie', password: 'secret123' });
await qa.run("UPDATE users SET signup_as='teacher' WHERE id=?", newbie.id);
config.manipulativesUsers = [tester.username.toLowerCase()];
const everyStaff = [paid, trial, seat, free, head, tester, boss];
const nobody = async () => [pupil, grown, guest, kid, await getUser(newbie.id), null];

test('free for every teacher: every school staff member and the admin, with or without the plan, plans on or off', async () => {
  for (const plans of [true, false]) {
    TOOLS.plansOn(plans);
    try {
      assert.equal(TT.plansOn(), plans);
      for (const u of everyStaff) {
        assert.equal(await TT.freeToolAccess(u), 'yes', u.username);
        assert.equal(await F.canMake(u), true, `${u.username} Figures`); assert.equal(await M.canHost(u), true, `${u.username} Manipulatives`);
        assert.equal(await F.roleOf(u), 'teacher'); assert.equal(await M.roleOf(u), 'host');
      }
    } finally { TOOLS.plansOn(); }
  }
  // Never 'plan' for these two tools.
  assert.equal(await F.roleOf(free), 'teacher'); assert.equal(await M.roleOf(free), 'host');
  // A plan that lapses changes nothing.
  await TOOLS.endPlan(subPaid);
  try { assert.equal(await M.canHost(paid), true); assert.equal(await F.canMake(paid), true); } finally { await TOOLS.givePlan(paid.id); }
});

test('the Oomba chat stays a Teacher plan feature: a school teacher without the plan still cannot use it', async () => {
  assert.equal(await TT.toolAccess(free), 'plan'); assert.equal(await companionFor(free), false);
  for (const u of [paid, trial, seat, tester, boss]) { assert.equal(await TT.toolAccess(u), 'yes', u.username); assert.equal(await companionFor(u), true, u.username); }
  assert.equal((await as(free)('/api/companion/chat')).status, 404);
  assert.equal((await as(paid)('/api/companion/chat')).status, 200);
  // Plans off: the tester list and the admin alone, as before billing.
  TOOLS.plansOn(false);
  try {
    for (const u of [paid, trial, seat, free]) assert.equal(await TT.toolAccess(u), null, u.username);
    assert.equal(await TT.toolAccess(tester), 'yes'); assert.equal(await TT.toolAccess(boss), 'yes');
  } finally { TOOLS.plansOn(); }
});

test('guests, kids, students, family accounts, banned accounts and teachers with no school still cannot make or host', async () => {
  for (const u of await nobody()) {
    const who = u ? u.username : 'none';
    assert.equal(await TT.freeToolAccess(u), null, who); assert.equal(await TT.toolAccess(u), null, who);
    assert.equal(await F.canMake(u), false, who); assert.equal(await M.canHost(u), false, who); assert.equal(await F.roleOf(u), null, who);
  }
  assert.equal(await M.roleOf(kid), null); assert.equal(await M.roleOf(grown), null); assert.equal(await M.roleOf(guest), null);
  const b = await staff('Ben Banned'); await qa.run('UPDATE users SET banned=1 WHERE id=?', b.id);
  assert.equal(await TT.freeToolAccess(await getUser(b.id)), null, 'banned');
});

test('the switches: MANIPULATIVES=0 and FIGURES=0 turn each tool off for everyone, the admin included', async () => {
  assert.equal(await TT.freeToolAccess(boss, false), null);
  config.figures = false;
  try {
    for (const u of everyStaff) assert.equal(await F.canMake(u), false, u.username);
    assert.equal(await M.canHost(free), true, 'the Manipulatives keep their own switch');
    assert.equal(H.TOOLS.figures.on(), false);
    for (const u of [free, boss]) assert.equal((await as(u)('/figures')).status, 404);
    // Teaching tools stays (it holds the Builder too: docs/decisions.md "Teaching tools holds Build and My library"),
    // without the Figures card.
    assert.doesNotMatch((await as(free)('/tools')).text, /data-tool="figures"/, 'no Figures card while FIGURES=0');
    assert.match((await as(free)('/tools')).text, /data-tool="manip"/);
  } finally { config.figures = true; }
  config.manipulatives = false;
  try {
    for (const u of everyStaff) { assert.equal(await M.canHost(u), false, u.username); assert.equal(await M.roleOf(u), null); }
    assert.equal(await F.canMake(free), true);
    for (const u of [free, boss]) { assert.equal((await as(u)('/manipulatives')).status, 404); assert.equal((await as(u)('/api/manipulatives/state')).status, 404); }
    assert.equal((await as(await getUser(newbie.id))('/manipulatives')).status, 404, 'no sign-up step for a tool that is off');
  } finally { config.manipulatives = true; }
});

test('pages: a school teacher without the plan opens both tools with plans on, never a plan page', async () => {
  for (const p of ['/manipulatives', '/figures']) {
    for (const lang of ['en', 'es']) {
      const r = await as(free)(p, { lang });
      assert.equal(r.status, 200, `${p} ${lang}`);
      assert.doesNotMatch(r.text, /Manipulatives are part of the Teacher plan|Figures is part of the Teacher plan|Figuras es parte del plan Docente|Start my free trial/, 'not the old plan page');
    }
  }
  assert.match((await as(free)('/figures')).text, /<a class="navlink" href="\/tools" aria-current="page">/, 'Teaching tools in the menu');
  assert.equal((await as(free)('/api/manipulatives/state')).status, 200);
  assert.equal((await as(free)('/api/figures/state')).status, 200);
  // Their own boards and live room, for their own class.
  const s = await M.createSession(free, { classId: freeCls.id, tool: 'clock', title: 'Time' });
  assert.ok(s.ok, JSON.stringify(s));
  assert.ok((await M.join(freePupil, { code: s.session.code })).ok, 'their student joins');
  assert.equal(await M.roleOf(freePupil), 'student');
  assert.equal((await as(freePupil)('/manipulatives')).status, 200);
  // Figures: a worksheet of their own.
  const w = await F.createWorksheet(free, { title: 'Shapes' });
  assert.ok(w.ok, JSON.stringify(w));
  // A student of any teacher practises the Manipulatives tasks (as a student, never a host); Figures stays the 404.
  assert.equal(await M.canPractice(pupil), true); assert.equal(await M.roleOf(pupil), 'student'); assert.equal(await M.canHost(pupil), false);
  assert.equal((await as(pupil)('/figures')).status, 404);
  // Never to kids, grown-ups or guests: the normal 404, and no Teaching tools in their menus.
  for (const u of [kid, grown, guest]) {
    for (const p of ['/figures', '/manipulatives']) { const r = await as(u)(p); assert.equal(r.status, 404, `${u.username} ${p}`); assert.doesNotMatch(r.text, /Teacher plan|href="\/figures"/); }
  }
});

test('a teacher account with no school yet: the pages go to the sign-up\'s school step; the APIs are the normal 404', async () => {
  const u = await getUser(newbie.id);
  assert.equal(await S.teacherToBe(u), true);
  for (const p of ['/figures', '/manipulatives', '/figures/worksheets/new']) {
    const r = await as(u)(p);
    assert.equal(r.status, 302, p); assert.equal(r.location, '/signup/teacher/school');
  }
  for (const p of ['/api/figures/state', '/api/manipulatives/state']) assert.equal((await as(u)(p)).status, 404, p);
  // Once they make their own school, the tools are theirs.
  const own = await S.setUpOwnSchool(u, { name: 'Nia Newbie', school: 'Newbie room' });
  assert.ok(own.ok);
  const now = await getUser(newbie.id);
  assert.equal(await F.canMake(now), true); assert.equal(await M.canHost(now), true);
  assert.equal((await as(now)('/figures')).status, 200);
});

test('the tools\' AI drafting stays a Teacher plan feature: a teacher without the plan hosts and makes by hand, but each draft endpoint answers the plan', async () => {
  // By hand: a board, a worksheet and a test, all free.
  assert.equal((await as(free)('/api/manipulatives/boards', { body: { tool: 'clock', state: {} } })).status, 200);
  const ws = await as(free)('/api/figures/worksheets', { body: { title: 'By hand' } });
  assert.equal(ws.status, 200, ws.text);
  const sheet = await F.createWorksheet(free, { title: 'Sheet' }), tst = await F.createWorksheet(free, { title: 'Quiz', purpose: 'test' });
  assert.ok(sheet.ok && tst.ok);
  assert.equal(await M.canDraft(free), false); assert.equal(await F.canDraft(free), false);
  // The old draft endpoints are retired (docs/decisions.md "Manipulatives and Figures AI in the chat (29 Nov)"): 410
  // with the plain reason, for everyone; nothing is queued. The chat's own flow is the Teacher plan's: a 404 here.
  const tries = [
    ['/api/manipulatives/draft', { tool: 'clock', brief: 'Telling time to the hour' }],
    [`/api/figures/worksheets/${sheet.id}/draft`, { brief: 'Areas of rectangles', count: 3 }],
    [`/api/figures/worksheets/${tst.id}/draft-test`, { topic: 'Areas of rectangles', count: 3 }],
  ];
  for (const [p, b] of tries) {
    const r = await as(free)(p, { body: b });
    assert.equal(r.status, 410, `${p} ${r.text}`); assert.equal(r.json.code, 'moved');
    assert.match(r.json.error, /Drafting with AI is in the Oomba chat now/);
  }
  for (const kind of ['board', 'sheet']) assert.equal((await as(free)('/api/companion/tools/start', { body: { kind } })).status, 404, 'no chat flow without the plan');
  assert.equal((await qa.get('SELECT COUNT(*) n FROM manip_drafts WHERE owner_id=?', free.id)).n, 0, 'no draft job');
  // The pages: no dead buttons. The board's Draft with AI and the builder's Oomba button link to /plans; the menu's
  // "Describe what you need" says it is the plan's and keeps the links to start by hand.
  const mp = await as(free)('/manipulatives');
  assert.match(mp.text, /"draftPlan":\{"href":"\/plans"\}/);
  const menu = (await as(free)('/figures')).text;
  assert.match(menu, /id="fgd-plan"[^>]*>[\s\S]*?Drafting with AI is part of the Teacher plan\. Building worksheets and tests yourself is free\./);
  assert.match(menu, /<a class="btn btn-primary btn-sm" href="\/plans">See the Teacher plan<\/a>/);
  assert.doesNotMatch(menu, /id="fgd-form"/);
  assert.match(menu, /href="\/figures\/worksheets\/new"/); assert.match(menu, /href="\/figures\/tests\/new"/);
  assert.match((await as(free)('/figures/worksheets/new')).text, /"aiPlan":\{"href":"\/plans"\}/);
  // Paid plans off: no plans page to link to, so the button only says what it is part of.
  TOOLS.plansOn(false);
  try {
    assert.match((await as(free)('/manipulatives')).text, /"draftPlan":\{"href":""\}/);
    assert.doesNotMatch((await as(free)('/figures')).text, /href="\/plans">See the Teacher plan/);
  } finally { TOOLS.plansOn(); }
  // A plan holder (and the admin, and a tester): no change, and the drafts run (no AI key here: the starter fallback).
  for (const u of [paid, boss]) { assert.equal(await M.canDraft(u), true, u.username); assert.equal(await F.canDraft(u), true, u.username); }
  config.manipulativesUsers = [tester.username.toLowerCase()];
  assert.equal(await M.canDraft(tester), true); assert.equal(await F.canDraft(tester), true);
  const pmp = (await as(paid)('/manipulatives')).text;
  assert.doesNotMatch(pmp, /"draftPlan":/);
  const pmenu = (await as(paid)('/figures')).text;
  assert.match(pmenu, /id="fgd-form"/); assert.doesNotMatch(pmenu, /id="fgd-plan"/);
  assert.doesNotMatch((await as(paid)('/figures/worksheets/new')).text, /"aiPlan":/);
  // A plan holder drafts in the Oomba chat: the tool page's button starts its card there.
  const md = await as(paid)('/api/companion/tools/start', { body: { kind: 'board', tool: 'clock' } });
  assert.equal(md.status, 200, md.text);
  assert.equal(md.json.chat.turns.at(-1).note.make.kind, 'board');
  const fd = await as(paid)('/api/figures/start', { body: { text: 'Areas of rectangles, 3 questions', purpose: 'worksheet' } });
  assert.equal(fd.status, 200, fd.text);
  assert.equal(fd.json.chat.turns.at(-1).note.make.kind, 'sheet');
});
