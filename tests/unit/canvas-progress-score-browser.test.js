// The owner's sixth audit (docs/decisions.md "Canvas games on Progress: audit 6"), on the real site in Chromium:
//   1. a Builder classroom game (made from the plan path: Studio's Classroom game for column subtraction, the canvas
//      starter with the plan's own data) assigned as a lesson step; the student answers every problem and leaves before
//      the end card (and, in a second run, finishes on the end card): the step is done with its score out of the set
//      (step_progress.outof), the teacher's step cell reads "5/5", the Score column 100% 5/5 (it read "–" / "Nothing
//      scored yet": a game's bare number had no maximum, so the Score left it out), the class Progress and the student's
//      page count it too;
//   2. an activity saved on Oomba Canvas 1.6.0 ("Barnyard Add-Up": 64 + 58, 93 + 19) plays on the newest kit, with a
//      carry box over the tens and the new hundreds, and its stored version keeps its own page (only the tag is served
//      differently). Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const L = await import('../../server/services/lessons.js');
const P = await import('../../server/services/progress.js');
const { q } = await import('../../server/db.js');
const plan = await import('../../server/builder/plan.js');
const { loadTemplate } = await import('../../server/builder/templates/index.js');
const { tFor } = await import('../../server/i18n/index.js');
const { canvasTag, canvasVersion, withActivityData, activityData, CANVAS_LATEST } = await import('../../server/services/canvaskit.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'FruitBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Fruit Market Primary' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms Orchard', role: 'teacher' })).user.id);
const cls = (await S.createClass(boss, school.id, { name: '3a maths', grade: '3', teacherId: teacher.id })).class;
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const publish = async (title, html) => {
  const g = await games.createGame(teacher.id, { title, icon: '🍎', cover: 'mint', category: 'learning' });
  const v = await games.addVersion(g.id, html, { notes: 'Builder: made', createdBy: teacher.id, safetyStatus: 'pass' });
  await q.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v.id, g.id);
  return { game: await games.getGame(g.id), ver: v };
};

// 1. the plan path: Studio's Classroom game, column subtraction (plan.js columnGame), the canvas starter with the plan's data
const fruitPlan = plan.normalisePlan({ type: null, look: null, world: null, characters: [], learn: [{ text: 'subtraction with borrowing' }], play: 'solo', grade: '3' });
const fruitData = plan.canvasActivity(fruitPlan, tFor('en'));
const FRUIT = await publish('Fruit Market Subtraction', withActivityData(loadTemplate('canvas'), fruitData));

// 2. an activity built before 1.6.1, still pinned to 1.6.0
const BARN = { config: { lang: 'en', support: 'guided', supports: ['guided'], count: 2, fresh: false }, task: { title: 'Barnyard Add-Up', say: 'Add the animals.' },
  problems: [{ tool: 'digits.add', a: 64, b: 58 }, { tool: 'digits.add', a: 93, b: 19 }], gen: null, steps: {}, hints: {} };
const BARN_PAGE = `<title>Barnyard Add-Up</title>\n${canvasTag('1.6.0')}\n<div id="oc-app"></div>\n<script type="application/json" id="oc-activity">\n${JSON.stringify(BARN)}\n</script>\n<script>Oc.activity(JSON.parse(document.getElementById('oc-activity').textContent));</script>`;
const BARNYARD = await publish('Barnyard Add-Up', BARN_PAGE);

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

const assignGame = async (game, title) => {
  const lesson = (await L.createLesson(teacher, school.id, { title })).lesson;
  const step = (await L.addStep(teacher, lesson.id, { kind: 'game', gameId: game.id, body: 'Play it' })).step;
  const cl = (await L.assign(teacher, cls.id, lesson.id, {})).classLesson;
  return { step, cl };
};
const asUser = async id => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const [name, value] = (await cookieOf(id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  return ctx;
};
/** Answer the problem on screen with the keyboard (ones first), reading it from the task line, and Check. */
async function answer(f, page, tool) {
  const text = await f.locator('#oc-taskline').innerText();
  const [a, b] = (text.match(/\d+/g) || []).map(Number);
  const sum = tool === 'digits.sub' ? a - b : a + b;
  await f.locator('.oc-dbox[data-col="0"]').click();
  for (const d of String(sum).split('').reverse()) await page.keyboard.press(d);
  // (1.7.0: Guided finishes a right answer by itself; the other modes and older kits wait for Check)
  if (!/^Right!/.test(await f.locator('.oc-fb').textContent())) await f.locator('.oc-band .oc-primary').click();
  assert.match(await f.locator('.oc-fb').textContent(), /^Right!/, text);
}

async function playAll(game, step, cl, kid, { endCard }) {
  const ctx = await asUser(kid.id), page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const ends = []; page.on('requestfinished', r => { if (/\/game$/.test(r.url()) && /"event":"end"/.test(r.postData() || '')) ends.push(r); });
  await page.goto(`${BASE}/play/${game.slug}?lesson=${cl.id}&step=${step.id}`);
  const f = page.frameLocator('#gameframe');
  await f.locator('.oc-dbox').first().waitFor({ timeout: 60e3 });
  const total = +((await f.locator('.oc-n').textContent()).match(/(\d+)\D*$/) || [])[1];
  assert.ok(total >= 1, 'the set has problems');
  for (let n = 0; n < total; n++) {
    await answer(f, page, fruitData.gen.tool);
    if (n < total - 1 || endCard) await f.locator('.oc-band .oc-primary').click();   // Next (the last one: the end card)
  }
  if (endCard) await f.locator('.oc-end').waitFor({ timeout: 10e3 });
  const row = async () => (await P.get(cl.id, step.id, kid.id)) || {};
  for (let i = 0; i < 50 && !((await row()).status === 'done' && (await row()).outof); i++) await page.waitForTimeout(100);
  // the end card's gameOver ('end') comes after the last setProgress
  for (let i = 0; endCard && i < 50 && !ends.length; i++) await page.waitForTimeout(100);
  if (endCard) assert.equal(ends.length, 1, 'the end card sent its gameOver');
  await page.goto(`${BASE}/`);
  assert.deepEqual(errors, []);
  await ctx.close();
  return { total, row: await row() };
}

test('1. a Builder class game as a lesson step: the score reaches the step cell and the Score, leaving before the end card or on it', { skip, timeout: 240e3 }, async () => {
  assert.equal(fruitPlan.kind, 'activity'); assert.equal(canvasVersion(FRUIT.ver.html), CANVAS_LATEST);
  assert.match(fruitData.gen.tool, /^digits\.sub$/);
  for (const [i, endCard] of [false, true].entries()) {
    const { step, cl } = await assignGame(FRUIT.game, `Fruit Market ${i + 1}`);
    const kid = (await S.createSchoolAccount(teacher, school.id, { rosterName: `Jamie Lee${i + 1}` })).user; await S.addToClass(teacher, cls.id, kid.id);
    const { total, row: r } = await playAll(FRUIT.game, step, cl, kid, { endCard });
    assert.deepEqual([r.status, r.score, r.outof], ['done', total, total], `done, ${total} out of ${total} (${endCard ? 'end card' : 'left before it'})`);
    const t = await asUser(teacher.id), tp = await t.newPage();
    await tp.goto(`${BASE}/class/${cls.id}/progress/${cl.id}`);
    const tr = tp.locator('tr', { hasText: `Jamie Lee${i + 1}` }).first();
    assert.match(await tr.innerHTML(), /st-done/);
    assert.equal(await tr.locator('.st-score').innerText(), `${total}/${total}`, 'the step: problems right of the set');
    assert.match(await tr.locator('.gb-scorecell').innerText(), new RegExp(`100%\\s*${total}/${total}`), 'the Score column, never "–"');
    // the class's Progress page and the student's own page count it too
    await tp.goto(`${BASE}/class/${cls.id}/progress`);
    assert.match(await tp.locator('tr', { hasText: `Jamie Lee${i + 1}` }).first().locator('.gb-scorecell').innerText(), /100%/);
    await tp.goto(`${BASE}/class/${cls.id}/student/${kid.id}`);
    // the row's type says Activity since games became activities (#791, docs/decisions.md "Teachers say activities")
    assert.match(await tp.locator('#score').innerText(), new RegExp(`Activity\\s*${total}/${total}`));
    await t.close();
  }
});

test('2. an activity saved on 1.6.0 plays on the newest kit: a carry box over the tens and the new hundreds (64 + 58), credit part way', { skip, timeout: 120e3 }, async () => {
  assert.equal(canvasVersion((await games.getVersion(BARNYARD.ver.id)).html), '1.6.0', 'the stored version is its own');
  const { step, cl } = await assignGame(BARNYARD.game, 'Barnyard Add-Up');
  const kid = (await S.createSchoolAccount(teacher, school.id, { rosterName: 'Sam Barn' })).user; await S.addToClass(teacher, cls.id, kid.id);
  const ctx = await asUser(kid.id), page = await ctx.newPage();
  const kits = []; page.on('request', r => { const m = /\/vendor\/oomba-canvas\/([\d.]+)\//.exec(r.url()); if (m) kits.push(m[1]); });
  await page.goto(`${BASE}/play/${BARNYARD.game.slug}?lesson=${cl.id}&step=${step.id}`);
  const f = page.frameLocator('#gameframe');
  await f.locator('.oc-dbox').first().waitFor({ timeout: 60e3 });
  assert.deepEqual([...new Set(kits)], [CANVAS_LATEST], 'the frame loads the newest kit only');
  const carry = () => f.locator('.oc-carry [data-carry]').evaluateAll(els => els.map(e => +e.dataset.carry).sort());
  assert.deepEqual(await carry(), [1, 2], '64 + 58: a carry box over the tens and the hundreds');
  await answer(f, page, 'digits.add');
  await f.locator('.oc-band .oc-primary').click();
  assert.deepEqual(await carry(), [1, 2], '93 + 19 too');
  for (let i = 0; i < 50 && !((await P.get(cl.id, step.id, kid.id)) || {}).label; i++) await page.waitForTimeout(100);
  assert.deepEqual([(await P.get(cl.id, step.id, kid.id)).label, (await P.get(cl.id, step.id, kid.id)).outof], ['part:1/2', 2], 'credit part way, as 1.6.1 gives');
  await ctx.close();
  // the stored page is unchanged, data and all
  const v = await games.getVersion(BARNYARD.ver.id);
  assert.equal(v.html, BARN_PAGE); assert.deepEqual(activityData(v.html).data, BARN);
});
