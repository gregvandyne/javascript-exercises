// The owner's "chat audit 7b" (29 Nov; docs/decisions.md "Audit 7b: chat fixes (29 Nov)") in a real browser, at 1280
// and a 390 px phone, light and dark, and right to left:
//   1b. a board Oomba got ready is a "Make the board ...?" card with Make it and Not now: nothing is saved before the tap;
//   5.  the closed bubble is anchored at the bottom right (the owner, 30 Nov 2026: it no longer moves as the page scrolls)
//       and never covers a button at the page's end (Reorder on the class Lessons tab, and the other pages with
//       bottom-right buttons): the page leaves room for it; its Minimize makes it a small pill (companion-anchor-browser);
//   follow-up: a lesson plan waits for Make it too (1280 and 390, light and dark);
//   6b. "Sees: <page>" in the chat's header is never cut to a few letters at 390: on a phone it has its own row, as wide
//       as the header (two lines at most), and the whole name is its title and its label.
// The AI is a stand-in (services/companion.js hooks.create). COMPANION_SHOTS=<dir> saves pictures.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const {
  q,
  qa
} = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const GF = await import('../../server/services/game-folders.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();
await seed({ quiet: true });

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.COMPANION_SHOTS || '';

const boss = await createUser({ username: 'A7bBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Audit Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Reyes', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
config.manipulativesUsers = [teacher.username.toLowerCase()];
const cls = (await S.createClass(boss, oak.id, { name: 'Room K2 Rainbow Readers and Writers', grade: 'K', teacherId: teacher.id })).class;
for (const n of ['Ada Audit', 'Ben Audit']) { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); }
for (const slug of ['word-hunt', 'sum-racer', 'shape-hunt']) { const g = await games.getGameBySlug(slug); if (g) await GF.assignGame(teacher, cls.id, g.id, {}); }
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { CO.hooks.create = null; if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function pageFor(viewport, scheme = 'light', locale = 'en') {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: scheme, locale });
  const c = await cookieOf(teacher.id);
  await ctx.addCookies([{ name: c.split('=')[0], value: c.split('=').slice(1).join('='), url: BASE }, { name: 'lang', value: locale, url: BASE }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false }); };
const rect = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, shown: !!(r.width && r.height) && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' }; }, sel);
const overlaps = (a, b) => a && b && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const VIEWS = [[{ width: 1280, height: 800 }, 'desktop'], [{ width: 390, height: 844 }, 'phone'], [{ width: 390, height: 664 }, 'phone-short']];

/** The bubble stays where it is anchored as the page scrolls (no lift, no transform), and at the page's very end (where
 *  the page leaves room for it) no button or link is under it. */
async function clearOfBubble(page, tag) {
  const spots = [];
  for (const at of ['top', 'end']) {
    await page.evaluate(w => window.scrollTo({ top: w === 'top' ? 0 : document.documentElement.scrollHeight, behavior: 'instant' }), at);
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => {
      const el = document.getElementById('oc-bubble'), b = el.getBoundingClientRect();
      const hits = !b.width ? [] : [...document.querySelectorAll('main a.btn, main button.btn, #main a.btn, #main button.btn, .lib-tool, .lib-acts summary')]
        .filter(x => x.checkVisibility({ checkVisibilityCSS: true }))
        .filter(x => { const q = x.getBoundingClientRect(); return q.width && q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top; })
        .map(x => x.textContent.trim().slice(0, 40) || x.getAttribute('aria-label') || x.className);
      return { at: [Math.round(b.left), Math.round(b.top)], transform: getComputedStyle(el).transform, hits };
    });
    spots.push(r.at);
    assert.ok(r.transform === 'none', `${tag} (${at}): the bubble is not shifted (${r.transform})`);
    if (at === 'end') {
      if (r.hits.length) await shot(page, `covered-${tag.replace(/[^a-z0-9]+/gi, '-')}-${at}`);
      assert.deepEqual(r.hits, [], `${tag} (${at}): the bubble covers ${r.hits.join(', ')}`);
    }
  }
  assert.deepEqual(spots[0], spots[1], `${tag}: the bubble is in the same place at the top and at the end`);
}

test('5. the closed bubble stays anchored and covers no button at the end of the class Lessons tab (Reorder included), Students, Progress, My classes or Figures', { skip }, async () => {
  for (const [vp, tag] of VIEWS) {
    for (const scheme of ['light', 'dark']) {
      const { ctx, page, errors } = await pageFor(vp, scheme);
      for (const url of [`/class/${cls.id}?view=assigned`, `/class/${cls.id}?tab=students`, `/class/${cls.id}/progress`, '/teach', '/figures']) {
        await page.goto(`${BASE}${url}`);
        await page.waitForSelector('#oc-bubble', { state: 'visible', timeout: 15000 });
        if (url.includes('assigned')) assert.ok(await page.$('a.lib-tool[href*="reorder=1"]'), 'Reorder is there');
        await clearOfBubble(page, `${tag} ${scheme} ${url}`);
        await shot(page, `bubble-${url.replace(/[^a-z]+/g, '-').slice(-24)}-${tag}-${scheme}`);
        const wide = await page.evaluate(() => (document.documentElement.scrollWidth > window.innerWidth + 1 ? [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 5).map(el => `${el.tagName}.${el.className}#${el.id}`) : []));
        assert.deepEqual(wide, [], `${tag} ${scheme} ${url}: no sideways scroll`);
      }
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  }
});

test('6b. "Sees: <page>" is never cut at 390, with the whole name as its title and label; 1b. the Make it card', { skip }, async t => {
  // (the audit 7b board card: behind COMPANION_TOOLS=0; on by default a board goes through #750's plan card)
  const toolsWas = config.companionTools; config.companionTools = false;
  t.after(() => { config.companionTools = toolsWas; });
  for (const [vp, tag] of VIEWS) {
    for (const [scheme, locale] of [['light', 'en'], ['dark', 'en'], ['light', 'he']]) {
      await CO.reset(teacher);
      const { ctx, page, errors } = await pageFor(vp, scheme, locale);
      await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
      await page.click('#oc-bubble');
      await page.waitForSelector('#oc-in', { state: 'visible' });
      const sees = await page.$eval('.oc-ctx', el => ({ title: el.getAttribute('title') || '', label: el.getAttribute('aria-label') || '' }));
      assert.match(sees.title, /Room K2 Rainbow Readers and Writers/, 'the whole name as its title');
      assert.match(sees.label, /Room K2 Rainbow Readers and Writers/, 'and its label');
      // the whole name shows (on its own row on a phone, two lines at most): never cut to "Roo..."
      const cut = await page.$eval('#oc-sees', el => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 || el.getBoundingClientRect().width < 120);
      if (tag !== 'desktop') assert.equal(cut, false, `${tag} ${locale}: "Sees" shows the whole name`);   // (the wide panel: cut with "...", the title has it)
      // 1b: a board waits for Make it
      CO.hooks.create = async p => {
        const last = p.messages.at(-1), after = Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result');
        if (after) return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'It is ready: tap Make it to save it.' }] };
        return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_b', name: 'makeBoard', input: { tool: 'base-ten-blocks', title: 'Showing 245', items: [{ value: 245, box: 'none' }] } }] };
      };
      await page.fill('#oc-in', 'Set up a base-ten blocks board showing 245');
      await page.click('#oc-send');
      await page.waitForSelector('.oc-makeask [data-act="makeDo"]', { timeout: 20000 });
      await shot(page, `make-ask-${tag}-${scheme}-${locale}`);
      assert.equal((await qa.get("SELECT COUNT(*) n FROM manip_boards WHERE owner_id=? AND title='Showing 245'", teacher.id)).n, 0, 'nothing saved before the tap');
      if (locale === 'he') assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'no sideways scroll');
      await page.click('.oc-makeask [data-act="makeNo"]');
      await page.waitForFunction(() => !document.querySelector('.oc-makeask [data-act="makeDo"]'), null, { timeout: 10000 });
      assert.equal((await qa.get("SELECT COUNT(*) n FROM manip_boards WHERE owner_id=? AND title='Showing 245'", teacher.id)).n, 0, 'Not now: nothing');
      CO.hooks.create = null;
      await C.allSettled();
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  }
});

test('a lesson plan waits for Make it at 1280 and 390 (light and dark): nothing saved before the tap; Make it saves it and its card opens it', { skip }, async () => {
  const plans = async () => (await qa.get("SELECT COUNT(*) n FROM lessons WHERE owner_id=? AND kind!='game'", teacher.id)).n;
  for (const [vp, tag] of [[{ width: 1280, height: 800 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) {
    for (const scheme of ['light', 'dark']) {
      await CO.reset(teacher);
      const { ctx, page, errors } = await pageFor(vp, scheme);
      await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
      await page.click('#oc-bubble');
      await page.waitForSelector('#oc-in', { state: 'visible' });
      CO.hooks.create = async p => {
        const last = p.messages.at(-1), after = Array.isArray(last.content) && last.content.some(c => c.type === 'tool_result');
        if (after) return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Tap Make it to save the lesson plan.' }] };
        return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_l', name: 'makeLesson', input: { topic: 'telling time', grade: 'K' } }] };
      };
      const had = await plans();
      await page.fill('#oc-in', 'Make a lesson plan on telling time');
      await page.click('#oc-send');
      await page.waitForSelector('.oc-makeask[data-make="lesson"] [data-act="makeDo"]', { timeout: 30000 });
      await shot(page, `make-lesson-ask-${tag}-${scheme}`);
      assert.equal(await plans(), had, 'nothing saved before the tap');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'no sideways scroll');
      await page.click('.oc-makeask[data-make="lesson"] [data-act="makeDo"]');
      await page.waitForSelector('[data-oc-made]', { timeout: 20000 });
      await shot(page, `make-lesson-made-${tag}-${scheme}`);
      assert.equal(await plans(), had + 1, 'saved on Make it');
      assert.match(await page.$eval('[data-oc-made]', a => a.getAttribute('href')), /^\/teach\/lessons\//);
      CO.hooks.create = null;
      await C.allSettled();
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  }
});
