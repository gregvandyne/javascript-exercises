// Shared parts of the smoke journeys (docs/smoke-test.md): the test accounts from env, sign-in, a screenshot per step,
// and the console-error watch. Nothing here knows a password: they come from env, are typed into the sign-in form and
// are never printed.
import { test, expect } from '@playwright/test';
import { SHOT } from './shot.js';

/** The smoke accounts and class from env. -> { teacher, student, className, missing: [names of unset variables] } */
export function smokeEnv(env = process.env) {
  const need = ['SMOKE_TEACHER_USER', 'SMOKE_TEACHER_PASS', 'SMOKE_STUDENT_USER', 'SMOKE_STUDENT_PASS', 'SMOKE_CLASS'];
  return {
    teacher: { username: env.SMOKE_TEACHER_USER || '', password: env.SMOKE_TEACHER_PASS || '' },
    student: { username: env.SMOKE_STUDENT_USER || '', password: env.SMOKE_STUDENT_PASS || '' },
    className: env.SMOKE_CLASS || '',
    missing: need.filter(k => !String(env[k] || '').trim()),
  };
}
export const SMOKE = smokeEnv();

/** In a signed-in journey's describe: skip it, with the reason, when an account variable is missing (never a failure). */
export function needAccounts() {
  test.skip(SMOKE.missing.length > 0, `Signed-in journeys skipped: set ${SMOKE.missing.join(', ')} (docs/smoke-test.md)`);
}

/** A screenshot for a journey step, saved in test-results/ beside the test and attached to the report. At CSS scale
 *  (shot.js): at the phone's device scale, a screenshot could leave the next taps in a game frame landing elsewhere. */
export async function step(page, testInfo, name) {
  const n = String((testInfo.__smokeStep = (testInfo.__smokeStep || 0) + 1)).padStart(2, '0');
  const file = testInfo.outputPath(`${n}-${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`);
  await page.screenshot({ path: file, ...SHOT });
  await testInfo.attach(`${n} ${name}`, { path: file, contentType: 'image/png' });
}

/** Console errors (and uncaught page errors) on a page, collected from now on. */
export function watchErrors(page) {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  return errors;
}

/** Sign in through the real form. A fresh context per account keeps teacher and student apart. */
export async function signIn(page, who) {
  await page.goto('/login');
  await page.fill('#username', who.username);
  await page.fill('#password', who.password);
  await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 60_000 }), page.click('form button[type=submit]')]);
}

/** A new signed-in page in its own context, with the project's device settings. */
export async function signedInPage(browser, testInfo, who) {
  const ctx = await browser.newContext(contextOptions(testInfo));
  const page = await ctx.newPage();
  await signIn(page, who);
  return page;
}
/** The project's device settings (viewport, touch, user agent) for a context made by hand. */
export function contextOptions(testInfo) {
  const u = testInfo.project.use || {};
  const keep = ['viewport', 'userAgent', 'deviceScaleFactor', 'isMobile', 'hasTouch', 'locale', 'baseURL'];
  return Object.fromEntries(keep.filter(k => u[k] !== undefined).map(k => [k, u[k]]));
}

/** The teacher opens the smoke class from All classes. -> the class id. */
export async function openClass(page, className = SMOKE.className) {
  await page.goto('/teach?all=1');
  const link = page.locator('a.cc-name', { hasText: className }).first();
  await expect(link, `the class "${className}" is on the teacher's All classes page`).toBeVisible();
  await Promise.all([page.waitForURL(/\/class\/[^/?#]+/), link.click()]);
  await expect(page.locator('main h1')).toContainText(className);
  return new URL(page.url()).pathname.split('/')[2];
}

/** The game frame inside a play page, once it has loaded. */
export async function gameFrame(page) {
  await expect.poll(() => page.frames().some(f => f.url().includes('/frame/')), { timeout: 60_000, message: 'the game frame loads' }).toBe(true);
  return page.frames().find(f => f.url().includes('/frame/'));
}

/**
 * Cards from earlier runs stay in the chat history, and the chat shows only its latest turns, so counting cards stops
 * working once the history is full (a new card pushes an old one out). Instead: note the ids already on screen, then
 * wait for one that is not among them. -> the Set of ids now; newest(): the locator of the first new one, or null.
 */
export async function idsIn(log, sel, attr) {
  return new Set(await log.locator(sel).evaluateAll((els, a) => els.map(e => e.getAttribute(a)), attr));
}
export async function newId(log, sel, attr, seen) {
  const ids = await log.locator(sel).evaluateAll((els, a) => els.map(e => e.getAttribute(a)), attr);
  return ids.reverse().find(id => id && !seen.has(id)) || null;
}
export const byId = (log, sel, attr, id) => log.locator(`${sel}[${attr}="${String(id).replace(/["\\]/g, '\\$&')}"]`).first();
