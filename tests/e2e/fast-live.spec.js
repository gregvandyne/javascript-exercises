// The fastest way to a first live activity (docs/decisions.md "Live games start in the Hub", "The Hub is free for every
// teacher"; tests/support/fast-live-flow.js; scripts/fast-live-timing.js prints the same numbers for a running server).
// A teacher who has never used Oomba signs up (three boxes), makes a class, opens its Hub, starts a live activity there
// (Brain Board), taps Share (the join link and the QR code), and three students from outside the class join with the
// code under made-up nicknames and answer; the steps are counted and bounded. There is no Quick game any more: nobody
// hosts outside a class. Also: who gets in, the way in's layout (360, 390 and 1280 px, light and dark, Hebrew, Arabic,
// German and Spanish: no sideways scroll, nothing touches, 44 px tap targets on phones) and the landing.
import { test, expect } from '@playwright/test';
import { findTouching } from './touching.js';
import { login, answerDialog } from './helpers.js';
import { firstLiveGame } from '../support/fast-live-flow.js';

/** The teacher this spec signs up: on HOMEROOM_USERS in playwright.config.js, so they have the Hub (as every teacher
 *  does once HOMEROOM_USERS is '*'). One run, one fresh database: the name is free. */
const USERNAME = 'FastHubTeacher';
/** The most steps a new teacher may need from the first page to a question open for the students, and each student to
 *  an answer. (It was 8 with the Quick game; the Hub's path adds the class (3), its Hub and its live layer (3), the setup's steps (4),
 *  Share and a tile: 20 today.) */
const MAX_TEACHER_STEPS = 20, MAX_STUDENT_STEPS = 4;
/** The whole path by machine (no typing delay): far under three minutes, so a person has the rest for typing. */
const MAX_MACHINE_MS = 90_000;
const VIEWS = [
  { width: 360, height: 740, scheme: 'light' }, { width: 360, height: 740, scheme: 'dark' },
  { width: 390, height: 844, scheme: 'light' }, { width: 1280, height: 860, scheme: 'dark' },
];
test.describe.configure({ mode: 'serial', timeout: 300_000 });

const smallTargets = (page, scope) => page.evaluate(scope => [...document.querySelectorAll(`${scope} .btn, ${scope} .chip, ${scope} a.lp-btn, ${scope} button, ${scope} .ql-alt a`)]
  .filter(e => e.checkVisibility()).map(e => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > 0 && r.height < 43.5)
  .map(([e, r]) => `${e.tagName.toLowerCase()}.${e.className} "${(e.innerText || '').trim().slice(0, 30)}" ${Math.round(r.height)}px`), scope);
async function layoutProblems(browser, paths, { lang = null, scope = 'main' } = {}) {
  const out = [];
  for (const v of VIEWS) {
    const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, colorScheme: v.scheme });
    if (lang) await ctx.addCookies([{ name: 'lang', value: lang, url: test.info().project.use.baseURL }]);
    const page = await ctx.newPage();
    for (const p of paths) {
      const r = await page.goto(p);
      const at = `${p} @${v.width}/${v.scheme}${lang ? `/${lang}` : ''}`;
      if (!r || r.status() !== 200) { out.push(`${at}: status ${r && r.status()}`); continue; }
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (over > 1) out.push(`${at}: sideways scroll ${over}px`);
      for (const x of await findTouching(page)) out.push(`${at}: ${x.a} | ${x.b} (${x.dir} ${x.gap}px)`);
      if (v.width < 600) for (const s of await smallTargets(page, scope)) out.push(`${at}: small target ${s}`);
    }
    await ctx.close();
  }
  return out;
}

test('a new teacher: sign up -> make a class -> its Hub -> a live activity -> Share (link and QR) -> three students join with the code and a nickname -> they answer; steps counted and bounded', async ({ browser, baseURL }) => {
  const t0 = Date.now();
  const r = await firstLiveGame(browser, baseURL, { start: '/teachers', username: USERNAME });
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'fast-live', description: `${r.teacher.length} teacher steps, ${r.student.length} student steps, ${ms} ms by machine (${JSON.stringify(r.marks)})` });
  console.log(`fast-live: teacher ${r.teacher.length} steps [${r.teacher.join(' | ')}]; each student ${r.student.length} steps [${r.student.join(' | ')}]; marks ${JSON.stringify(r.marks)}`);
  expect(r.teacher.length, r.teacher.join('\n')).toBeLessThanOrEqual(MAX_TEACHER_STEPS);
  expect(r.student.length, r.student.join('\n')).toBeLessThanOrEqual(MAX_STUDENT_STEPS);
  expect(r.teacher.filter(s => s.startsWith('type:')).length, 'boxes the teacher types in').toBe(4);
  expect(ms).toBeLessThan(MAX_MACHINE_MS);

  const host = r.host;
  // Every teacher has the Hub (no Teacher plan here): the live activity runs in the class's Hub, in its live layer.
  expect(new URL(host.url()).pathname).toBe(`/class/${r.classId}/hub`);
  // Share: the room's own join link (/join#<code>), its 7-digit code and a QR code, for anyone
  expect(r.code).toMatch(/^\d{7}$/);
  expect(new URL(r.link).pathname).toBe('/join');
  await expect(host.locator('#hr-lgsharebox')).toBeVisible();
  await expect(host.locator('#hr-lgsharebox [data-lgqr] svg')).toBeVisible();
  await expect(host.locator('#hr-lgsharebox .hr-lgcode')).toHaveText(/^\d{3} \d{4}$/);
  // Players see nicknames only: a guest has no cookie, and no player's screen shows the teacher's account or name.
  for (const p of r.players) {
    expect((await p.context().cookies()).length, 'a guest has no cookie').toBe(0);
    const text = await p.evaluate(() => document.body.innerText);
    expect(text).not.toContain(USERNAME);
    expect(text).not.toContain('Ms Rivera');
    await expect(p.locator('#lv-me-name')).not.toHaveText('');
  }
  // the game runs: every student's answer is in; then the teacher ends it and the students see the end
  await expect.poll(async () => (await Promise.all(r.frames.map(f => f.evaluate(() => { const s = window.__brbTest.state(); return !!(s.question && s.question.answered) || s.phase === 'between'; })))).every(Boolean)).toBe(true);
  await host.locator('.hr-liveplayer [data-lg="end"]:not([hidden])').click();      // the Hub's own End (it asks first)
  await answerDialog(host);
  await expect(r.players[0].locator('#lv-end')).toBeVisible({ timeout: 20_000 });
  for (const p of r.players) await p.context().close();
  await r.ctx.close();
});

test('who gets in: a child\'s account is never offered hosting; signed-out visitors land on the sign-up; no Quick game page', async ({ browser }) => {
  const ctx = await browser.newContext(); const kid = await ctx.newPage();
  await login(kid, 'DemoStudent', 'demo-pass-123');
  const r = await kid.goto('/teachers/host');
  expect(r.status()).toBe(200);
  await expect(kid.locator('#ql-signup')).toHaveCount(0);
  await expect(kid.locator('main')).toContainText('Teachers host live activities');
  await kid.goto('/live/quick');
  await expect.poll(() => new URL(kid.url()).pathname).toBe('/join');
  expect((await kid.request.post('/api/live/quick', { data: { mode: 'board' }, headers: { Origin: new URL(kid.url()).origin } })).status()).toBe(404);
  expect((await kid.request.get('/teach/keep-scores')).status()).toBe(404);
  await ctx.close();
  const out = await (await browser.newContext()).newPage();
  await out.goto('/live/quick');
  await expect.poll(() => new URL(out.url()).pathname).toBe('/teachers/host');
  await expect(out.locator('#ql-signup')).toBeVisible();
  // nothing is sold on the way in
  await expect(out.locator('main')).not.toContainText(/\$\s?\d|119|free trial/i);
  await out.context().close();
  // a host: /live/quick is no chooser any more, it goes on to /live (the Hub, or "Which class?" / "Make a class")
  const t = await (await browser.newContext()).newPage();
  await login(t, 'DemoTeacher', 'demo-pass-123');
  await t.goto('/live/quick');
  await expect.poll(() => new URL(t.url()).pathname).not.toBe('/live/quick');
  await expect(t.locator('#ql-go')).toHaveCount(0);
  await t.context().close();
});

// (/teachers and /teachers/live are the marketing pages' own: their tour's Back and Next buttons and one pair of sections
// have their own layout checks to pass, outside this path.)
test('layout: the way in (the sign-up) on phones and desktop, light and dark, Hebrew, Arabic, German and Spanish', async ({ browser }) => {
  expect(await layoutProblems(browser, ['/teachers/host'])).toEqual([]);
  for (const lang of ['he', 'ar', 'de', 'es']) expect(await layoutProblems(browser, ['/teachers/host'], { lang }), lang).toEqual([]);
  // RTL: the page really is right-to-left
  const ctx = await browser.newContext(); await ctx.addCookies([{ name: 'lang', value: 'he', url: test.info().project.use.baseURL }]);
  const p = await ctx.newPage(); await p.goto('/teachers/host');
  await expect(p.locator('html')).toHaveAttribute('dir', 'rtl');
  await ctx.close();
});

test('the landing at "/" (LANDING_AT_ROOT=1): the second button, the join door, and no price', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  await page.goto('/');
  test.skip(await page.locator('#lp-host-now').count() === 0, 'the landing is not at "/" in this run');
  await expect(page.locator('#lp-host-now')).toBeVisible();
  await expect(page.locator('#lp-host-now')).toHaveAttribute('href', '/teachers/host');
  const box = await page.locator('#lp-host-now').boundingBox(); expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await expect(page.locator('#lp-join')).toHaveAttribute('href', '/join');
  expect(await page.evaluate(() => document.body.innerText)).not.toMatch(/\$\s?\d|\b119\b/);
  // Every language: the new buttons are in the page's own words, and the page does not scroll sideways on a 360 px phone.
  const wide = [];
  for (const lang of ['de', 'fr', 'es', 'nl', 'ru', 'pt', 'it', 'he', 'ar', 'ja', 'zh-Hant', 'en-GB']) {
    await page.goto(`/?lang=${lang}`);
    await expect(page.locator('#lp-host-now')).not.toHaveAttribute('lang', 'en');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 1) wide.push(`${lang}: ${over}px ` + await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && e.getBoundingClientRect().width < innerWidth * 2).slice(0, 4).map(e => e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 40)).join(' | ')));
  }
  expect(wide, 'sideways scroll on "/" at 360 px').toEqual([]);
  await page.context().close();
});
