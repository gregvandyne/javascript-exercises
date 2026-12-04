// Manipulatives: explanations match the student's boards (docs/decisions.md, 29 Nov), in a real browser. The owner's
// report, on an iPhone: the rekenrek "two ways" task, Way 1 = 1 + 6 and Way 2 = 4 + 3, Check: Correct, and the card
// said "1 + 6 = 7 and 2 + 5 = 7". Here, as a student on /manipulatives, at phone 390 (iPhone emulation, touch, scale 3)
// and desktop 1366: open the task with 7 and 1 on the top row (Try another, with the page's random seed pinned), build
// both rekenreks bead by bead as the owner did, Check, and read the card and Read to me: exactly 1 + 6 and 4 + 3, no
// 2 + 5. Screenshots (scale 'css', tests/smoke/shot.js) with MANIP_EXPLAIN_SHOTS=<dir>. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const { createApp } = await import('../../server/app.js');
const { startSession, getUser, createUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const { variation } = await import('../../public/js/manip-tasks.js');
const { SEED_MAX } = await import('../../public/js/manip-task-kit.js');
const { SHOT } = await import('../smoke/shot.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.MANIP_EXPLAIN_SHOTS || '';

const boss = await createUser({ username: 'MexBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Explain Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Ode', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: teacher.id })).class;
const kid = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Uma' })).user.id); await S.addToClass(boss, cls.id, kid.id);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

const ID = 'rekenreks/two-ways-to-make-10';
/** The owner's numbers: make 7, Way 1 with 1 on the top row. */
let SEED = 0;
for (let s = 1; s < 20000 && !SEED; s++) { const v = variation(ID, s); if (/^Make 7 /.test(v.prompt) && /put 1 on the top row/.test(v.prompt)) SEED = s; }
const WANT = '1 + 6 = 7 and 4 + 3 = 7. Moving beads from one row to the other changes the parts, but the total stays 7.';

const VIEWS = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 },
};
for (const [name, opts] of Object.entries(VIEWS)) {
  test(`${name}: the owner's two rekenreks (1 + 6, 4 + 3): the card and Read to me name exactly those`, { timeout: 90000 }, async t => {
    if (skip) return t.skip(skip);
    const ctx = await browser.newContext(opts);
    const [cn, cv] = (await cookieOf(kid.id)).split('='); await ctx.addCookies([{ name: cn, value: cv, url: BASE }]);
    // Read to me speaks with the device voice here (no AI key): keep what it was given. Try another's seed comes from
    // Math.random; __pin makes the next draw the owner's seed.
    await ctx.addInitScript(() => {
      window.__said = [];
      try { window.speechSynthesis.speak = u => { window.__said.push(u.text); }; } catch { /* no speech */ }
      const rnd = Math.random; Math.random = () => (window.__pin ? window.__pin : rnd());
    });
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${BASE}/manipulatives#practice/${ID}`);
    await page.locator('#mp-prob .mp-prompt').waitFor();
    await page.evaluate(([s, max]) => { window.__pin = (s - 0.5) / max; }, [SEED, SEED_MAX]);
    await page.click('[data-pp="another"]');
    await page.waitForFunction(s => document.querySelector('#mp-prob').dataset.seed === String(s), SEED);
    await page.evaluate(() => { window.__pin = 0; });
    assert.match(await page.textContent('#mp-prob .mp-prompt'), /Make 7 .* put 1 on the top row/);
    // Way 1 (r1): 1 on top, 6 on the bottom. Way 2 (r2): 4 on top, 3 on the bottom. One tap a row (tap bead i: i + 1).
    const bead = (o, r, i) => page.locator(`.mp-obj[data-oid="${o}"] [data-act="bead"][data-r="${r}"][data-i="${i}"]`);
    for (const [o, r, i] of [['r1', 0, 0], ['r1', 1, 5], ['r2', 0, 3], ['r2', 1, 2]]) {
      const b = bead(o, r, i); await b.scrollIntoViewIfNeeded();
      if (opts.hasTouch) await b.tap(); else await b.click();
      await page.waitForTimeout(80);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/explain-${name}-built.png`, ...SHOT });
    await page.click('[data-pp="check"]');
    await page.locator('.mp-probok').waitFor({ timeout: 10000 });
    const card = (await page.textContent('.mp-probexplain')).replace(/\s+/g, ' ').trim();
    assert.equal(card, WANT);
    assert.doesNotMatch(card, /2 \+ 5/);
    await page.locator('.mp-probexplain').scrollIntoViewIfNeeded();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/explain-${name}-correct.png`, ...SHOT });
    // Read to me: the same corrected text
    await page.click('[data-pp="read"]');
    const said = await page.evaluate(() => window.__said.join(' '));
    assert.ok(said.includes(WANT), said);
    assert.doesNotMatch(said, /2 \+ 5/);
    // no sideways scroll on the phone
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
