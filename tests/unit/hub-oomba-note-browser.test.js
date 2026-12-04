// The Hub's Oomba note in a real browser (public/js/homeroom-hub.js; docs/decisions.md "Hub: the Oomba note for staff
// without the Teacher plan"): a teacher without the plan sees a greyed Oomba item at the rail's foot (no real Oomba
// button); a tap opens its note ("comes with the Teacher plan", See plans to /plans, a close button), never on its own;
// the close button and Escape close it. A teacher with the chat sees the real button and no note; with plans not public
// neither sees the note; an aide sees neither. 44px tap targets, nothing sideways, light and dark.
// HUB_OOMBA_NOTE_SHOTS=<dir> saves the screenshots (1440 and 390, the note open). Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const HA = await import('../../server/services/homeroom-aides.js');
const IN = await import('../../server/services/homeroom-intro.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUB_OOMBA_NOTE_SHOTS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null);

const boss = await createUser({ username: 'HonbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Oomba Note Browser Oak' })).school;
const staff = async name => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id);
const planned = await staff('Ms Plan'), free = await staff('Mr Free'), aide = await staff('Mr Aide');
await TOOLS.givePlan(planned.id);
for (const u of [planned, free, aide]) await IN.setSeen(u, 'tour');
Object.assign(config, { homeroom: true, homeroomUsers: ['*'] });
const pc = (await S.createClass(boss, oak.id, { name: 'Room 4', teacherId: planned.id })).class;
const fc = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: free.id })).class;
assert.ok((await HA.addStaff(free, fc, aide.id)).ok);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(u, c, viewport = { width: 1440, height: 900 }, { dark = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light' });
  const [name, value] = (await cookieOf(u.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/class/${c.id}/hub`);
  await page.waitForSelector('#hr-rail [data-hrrail="plan"]');
  return { ctx, page, errors };
}
const count = (page, sel) => page.locator(sel).count();

for (const [vp, dark] of [[{ width: 1440, height: 900 }, false], [{ width: 390, height: 844 }, false], [{ width: 1440, height: 900 }, true]]) {
  test(`${vp.width}${dark ? ' dark' : ''}: staff without the plan see the greyed Oomba item; its note links to /plans`, { timeout: 120000 }, async t => {
    if (skip) return t.skip(skip);
    TOOLS.plansOn(true);
    const { ctx, page, errors } = await open(free, fc, vp, { dark });
    assert.equal(await count(page, '#hr-rail [data-hroomba]'), 0, 'no real Oomba button');
    const btn = page.locator('#hr-rail [data-hroonote]');
    assert.equal(await btn.count(), 1, 'the note item');
    assert.equal(await btn.getAttribute('aria-label'), 'Oomba, part of the Teacher plan');
    assert.equal((await btn.innerText()).trim(), 'Oomba');
    assert.equal(await btn.getAttribute('aria-expanded'), 'false');
    // never opens by itself, no badge
    await page.waitForTimeout(500);
    assert.equal(await page.isVisible('#hr-oonote'), false, 'closed at first');
    assert.equal(await count(page, '[data-hroonote] .hr-railn'), 0, 'no badge');
    const grey = await page.evaluate(() => getComputedStyle(document.querySelector('[data-hroonote] .hr-railoo')).filter);
    assert.match(grey, /grayscale/, 'the eyes are greyed');
    await btn.click();
    await page.waitForSelector('#hr-oonote:not([hidden])');
    assert.equal(await btn.getAttribute('aria-expanded'), 'true');
    const note = await page.evaluate(() => {
      const n = document.getElementById('hr-oonote'), a = n.querySelector('a'), x = n.querySelector('[data-hroonotex]'), r = n.getBoundingClientRect();
      const box = el => { const b = el.getBoundingClientRect(); return { w: b.width, h: b.height }; };
      return { role: n.getAttribute('role'), text: n.querySelector('#hr-oonote-t').textContent, href: a.getAttribute('href'), link: a.textContent.trim(), focus: document.activeElement === a,
        x: x.getAttribute('aria-label'), xb: box(x), ab: box(a), rb: box(document.querySelector('[data-hroonote]')),
        inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, sideways: document.documentElement.scrollWidth - innerWidth };
    });
    assert.equal(note.role, 'dialog');
    assert.equal(note.text, 'Oomba, your AI helper, comes with the Teacher plan.');
    assert.equal(note.href, '/plans');
    assert.equal(note.link, 'See plans');
    assert.ok(note.focus, 'See plans has the focus');
    assert.equal(note.x, 'Close');
    for (const k of ['xb', 'ab', 'rb']) assert.ok(note[k].w >= 44 && note[k].h >= 44, `${k} is at least 44px ${JSON.stringify(note[k])}`);
    assert.ok(note.inside, 'the note is on screen');
    assert.ok(note.sideways <= 0, 'nothing sideways');
    await shot(page, `hub-oomba-note-${vp.width}${dark ? '-dark' : ''}`);
    // its ✕ closes it (focus back on the item); Escape too; a tap elsewhere too
    await page.click('#hr-oonote [data-hroonotex]');
    assert.equal(await page.isVisible('#hr-oonote'), false);
    assert.ok(await page.evaluate(() => document.activeElement === document.querySelector('[data-hroonote]')));
    await btn.click(); await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#hr-oonote'), false);
    await btn.click(); await page.mouse.click(vp.width - 20, vp.height / 2);
    assert.equal(await page.isVisible('#hr-oonote'), false);
    // the Plan drawer: no "Plan today in the Oomba chat" without the chat
    await page.click('#hr-rail [data-hrrail="plan"]');
    await page.waitForSelector('#hr-planmenu .hr-pm-body');
    assert.equal(await count(page, '#hr-planmenu [data-hrplan="ask"]'), 0, 'no Plan today in the Oomba chat');
    await page.click('#hr-rail [data-hrrail="plan"]');
    // See plans goes to /plans
    await btn.click();
    await Promise.all([page.waitForURL(/\/plans/), page.click('#hr-oonote a')]);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test('staff with the chat see the real Oomba button and no note', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  TOOLS.plansOn(true);
  const { ctx, page, errors } = await open(planned, pc);
  assert.equal(await count(page, '#hr-rail [data-hroomba]'), 1);
  assert.equal(await count(page, '#hr-rail [data-hroonote]'), 0);
  assert.equal(await count(page, '#hr-oonote'), 0);
  await page.click('#hr-rail [data-hrrail="plan"]');
  await page.waitForSelector('#hr-planmenu [data-hrplan="ask"]');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('plans not public: neither sees the note; an aide sees neither', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  for (const off of [() => TOOLS.plansOn(false), () => { TOOLS.plansOn(true); config.billingPublic = false; }]) {
    off();
    for (const [u, c] of [[free, fc], [planned, pc]]) {
      const { ctx, page, errors } = await open(u, c);
      assert.equal(await count(page, '#hr-rail [data-hroonote]'), 0, `${u.username}: no note`);
      assert.equal(await count(page, '#hr-rail [data-hroomba]'), 0, `${u.username}: no chat while plans are off`);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  }
  TOOLS.plansOn(true);
  const { ctx, page, errors } = await open(aide, fc);
  assert.equal(await count(page, '#hr-rail [data-hroonote]'), 0, 'an aide: no note');
  assert.equal(await count(page, '#hr-rail [data-hroomba]'), 0, 'an aide: no chat');
  assert.deepEqual(errors, []);
  await ctx.close();
});
