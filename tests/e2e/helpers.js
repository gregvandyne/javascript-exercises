import { expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Words the server refuses in names: the lists in server/i18n/blocklists (ROT13) and in server/services/textfilter.js.
// Random consonants spell one of their abbreviations about once in a hundred names, which made sign-ups fail at random.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rot13 = s => s.replace(/[a-z]/gi, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b); });
const LISTS = path.join(ROOT, 'server/i18n/blocklists');
const REFUSED = fs.readdirSync(LISTS).filter(f => f.endsWith('.txt'))
  .flatMap(f => fs.readFileSync(path.join(LISTS, f), 'utf8').split('\n')).map(l => l.trim())
  .filter(l => l && !l.startsWith('#') && !l.startsWith('!')).map(l => rot13(l.replace(/^=/, '').trim()).toLowerCase())
  .filter(w => /^[a-z]{2,}$/.test(w))
  .concat(...[...fs.readFileSync(path.join(ROOT, 'server/services/textfilter.js'), 'utf8').matchAll(/^(?:export )?const (?:BLOCK|NAME_ONLY) = \[([^\]]*)\]/gm)].map(m => m[1].match(/[a-z]+/g)));
// Consonants only: names with long digit runs are refused (they look like phone numbers), and no vowels means no rude words by chance.
export function uniq(p = 'U') {
  for (;;) {
    const n = p + Array.from({ length: 6 }, () => 'bcdfghjkmnpqrstvwxz'[Math.floor(Math.random() * 19)]).join('');
    if (!REFUSED.some(w => n.toLowerCase().includes(w))) return n;
  }
}
export async function gameFrame(page) {
  await expect.poll(() => page.frames().some(f => f.url().includes('/frame/')), { timeout: 15000 }).toBe(true);
  const f = page.frames().find(f => f.url().includes('/frame/'));
  await f.waitForFunction(() => typeof window.BRB === 'object');
  return f;
}
// Each test "household" gets its own client IP (the server trusts one proxy hop, like production behind Render's proxy),
// so per-IP limits such as 10 signups per hour behave as they would for real, separate families.
const randomIp = () => `10.${1 + Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;
export async function ownIp(page) { await page.context().setExtraHTTPHeaders({ 'X-Forwarded-For': randomIp() }); }
export async function signup(page, username = uniq('Kid'), password = 'secret123') {
  await ownIp(page);
  // The sign-up's kid step (routes/onboarding.js), then "Skip for now" on the optional class-code step.
  await page.goto('/signup/kid');
  await page.fill('#username', username); await page.fill('#password', password);
  await Promise.all([page.waitForURL(u => u.pathname !== '/signup/kid'), page.click('button[type=submit]')]);
  if (new URL(page.url()).pathname === '/signup/kid/code') await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/signup')), page.click('#ob-skip')]);
  return { username, password };
}
/** A teacher through the one sign-up (routes/onboarding.js): the account, "Create my school" (with a work email when
 *  given), one class, and on until My classes (the Classroom step is skipped when it shows). -> { username, password } */
export async function teacherSignup(page, { username = uniq('Tch').slice(0, 16), password = 'blue-otter-fortech-42', name = 'Ana Rivera', school = `${uniq('Oak')} Primary`, email = '' } = {}) {
  await ownIp(page);
  await page.goto('/signup/teacher');
  await page.check('#adult'); await page.fill('#username', username); await page.fill('#password', password); await page.fill('#confirm', password);
  await Promise.all([page.waitForURL(/\/signup\/teacher\/school/), page.click('button.btn-primary[type=submit]')]);
  await Promise.all([page.waitForURL(/how=create/), page.click('a.ob-create')]);
  await page.fill('#ob-school', school); await page.fill('#ob-name', name); if (email) await page.fill('#ob-email', email);
  await Promise.all([page.waitForURL(/\/signup\/teacher\/classes/), page.click('button[type=submit]')]);
  await page.fill('#ob-cn-0', '4B'); await page.selectOption('#ob-cg-0', '4');
  await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/signup/teacher/classes')), page.click('form[data-api="/api/onboarding/classes"] button[type=submit]')]);
  if (new URL(page.url()).pathname === '/signup/teacher/classroom') await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/signup')), page.click('#ob-skip')]);
  return { username, password, school };
}
export async function login(page, username, password) {
  await ownIp(page);
  await page.goto('/login');
  await page.fill('#username', username); await page.fill('#password', password);
  await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
}
export const ADMIN = { username: 'admin', password: 'admin-pass-123' };

/** A fresh browser context signed in as the admin. */
export async function adminPage(browser) {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await login(page, ADMIN.username, ADMIN.password);
  return page;
}

/** Studio state for a game, as the signed-in owner sees it. */
export const studioState = async (page, id) => (await page.request.get(`/api/studio/${id}`)).json();

/** Start a game from a template (as the setup steps do), give it a unique name, and return { id, slug, title }. */
export async function templateGame(page, { title = uniq('Game '), template = 'catch' } = {}) {
  const made = await page.request.post('/api/studio/new', { data: { template } });
  expect(made.ok()).toBeTruthy();
  const { id, url } = await made.json();
  await page.goto(url);
  await expect(page.locator('#st-frame')).toHaveAttribute('src', /\/frame\//);
  await page.fill('#st-title', title); await page.press('#st-title', 'Enter');
  await expect.poll(async () => (await studioState(page, id)).game.title).toBe(title);
  const st = await studioState(page, id);
  return { id, slug: st.game.slug, title };
}

/** Publish from the Studio with the share sheet. Must be on the game's Studio page. */
export async function publishFromStudio(page, visibility) {
  await page.click('#st-publish');
  const sheet = page.locator('.sheet').filter({ has: page.locator('#vis-go') });
  await sheet.locator(`[data-vis="${visibility}"]`).click();
  await sheet.locator('#vis-go').click();
  await expect(page.locator('#vis-go')).toHaveCount(0);
}

/** Admin approves the pending version of a game from the /admin review queue. */
export async function adminApprove(admin, gameId) {
  await admin.goto('/admin?tab=queue');
  const btn = admin.locator(`[data-act="approve"][data-id="${gameId}"]`);
  await expect(btn).toBeVisible();
  await Promise.all([admin.waitForResponse(r => r.url().includes(`/api/admin/games/${gameId}/approve`) && r.ok()), btn.click()]);
}

/** Make two signed-in users friends with friend codes, through the Friends page. */
export async function makeFriends(a, b) {
  await a.goto('/friends');
  const code = (await a.locator('#mycode').textContent()).trim();
  await b.goto('/friends');
  await b.fill('#code', code);
  await Promise.all([b.waitForResponse(r => r.url().endsWith('/api/friends/add') && r.ok()), b.click('#addform [type=submit]')]);
  await a.goto('/friends');
  await Promise.all([a.waitForResponse(r => /\/api\/friends\/[^/]+\/accept$/.test(r.url()) && r.ok()), a.locator('[data-act="accept"]').first().click()]);
}

/** The platform admin (a page signed in as ADMIN) makes a school and appoints an existing own account as its school
 *  admin (and, with teacher, another as a teacher there). -> { id, slug, name } */
export async function schoolWithAdmin(admin, username, { teacher = null, name = `${uniq('Elm')} School` } = {}) {
  const made = await admin.request.post('/api/admin/schools', { data: { name } });
  expect(made.ok()).toBe(true);
  const slug = (await made.json()).redirect.match(/\/school\/([^?]+)/)[1];
  const html = await (await admin.request.get(`/school/${slug}?tab=people`)).text();
  const id = html.match(/\/api\/schools\/([A-Za-z0-9]+)\/staff/)[1];
  for (const [who, role, rosterName] of [[username, 'admin', 'Ms Head'], [teacher, 'teacher', 'Mr Teach']]) {
    if (!who) continue;
    const add = await admin.request.post(`/api/schools/${id}/staff`, { data: { account: 'existing', username: who, rosterName, role } });
    expect(add.ok(), await add.text()).toBe(true);
  }
  return { id, slug, name };
}

/** The /live landing is in steps like the Builder's setup (play, questions, who, open): Next or Back until `key` shows.
 *  (A game with no questions has no questions step.) */
export async function liveStep(page, key) {
  const ORDER = ['play', 'questions', 'who', 'open'];
  for (let i = 0; i < 6; i++) {
    const cur = await page.locator('#lv-new .lv-wstep.is-on').getAttribute('data-step');
    if (cur === key) return;
    const dir = ORDER.indexOf(key) > ORDER.indexOf(cur) ? 'next' : 'back';
    await page.locator(`#lv-new [data-go="${dir}"]:visible`).first().click();
  }
  throw new Error(`the /live step "${key}" never showed`);
}
/** On /live: go to the last step and press "Open the room". */
export async function openLiveRoom(page) {
  await liveStep(page, 'open');
  await page.locator('#lv-new button[type=submit]').click();
}
/**
 * Live games start in the Hub (docs/decisions.md "Live games start in the Hub"). The signed-in teacher opens /live?<qs>
 * (?mode=board, ?game=<id>...), which lands on their class's Hub with the live layer open and the game picked;
 * setup(ui) fills the setup page in the layer's frame (ui: a FrameLocator, used like a page: ui.locator(...)); the room
 * opens (an earlier room of theirs is replaced); Share on the layer gives the join code for players outside the class.
 * Then the host screen itself (/live/host/<sid>) opens in this tab, so a spec drives the game's controls as before.
 * -> { code, sid, classId }
 */
export async function hostInHub(host, qs, setup = async () => {}) {
  // a room this teacher left open (an earlier spec): ended first, so the layer opens on a new setup, not on that game
  const mine = await (await host.request.get('/api/live/mine')).json();
  if (mine.sid) {
    await host.goto(mine.host);
    await host.locator('#lv-controls [data-lv-act="end"]:not([hidden])').click();
    await answerDialog(host);
    await expect.poll(async () => (await (await host.request.get('/api/live/mine')).json()).sid || null).toBe(null);
  }
  await host.goto(`/live?${qs}`);
  await host.waitForURL(/\/class\/[^/]+\/hub/);
  const classId = new URL(host.url()).pathname.split('/')[2];
  await host.locator('.hr-liveplayer:not([hidden]) .hr-liveframe').waitFor();
  const ui = host.frameLocator('.hr-liveframe');
  await ui.locator('#lv-new').waitFor();
  await setup(ui);
  await openLiveRoom(ui);
  const path = () => host.evaluate(() => { try { return document.querySelector('.hr-liveframe').contentWindow.location.pathname; } catch { return ''; } });
  // an earlier room of this teacher's still open: "Replace it?" yes, as a teacher starting a new game would answer
  await expect.poll(async () => {
    if ((await path()).startsWith('/live/host/')) return true;
    const replace = ui.locator('#lv-open-replace');
    if (await replace.isVisible().catch(() => false)) { await replace.click(); await ui.locator('dialog.ob-dialog[open] [data-ob="ok"]').click({ timeout: 2000 }).catch(() => {}); }
    return false;
  }, { timeout: 45_000 }).toBe(true);
  const sid = (await path()).split('/')[3];
  await host.locator('.hr-liveplayer [data-lg="share"]:not([hidden])').click({ timeout: 20_000 });
  const link = await host.locator('#hr-lglink').inputValue({ timeout: 10_000 });
  const code = link.split('#')[1];
  expect(code).toMatch(/^\d{7}$/);
  await host.goto(`/live/host/${sid}`);
  await expect(host.locator('#lv-code')).toHaveText(/\d{3}\s?\d{4}/);
  return { code, sid, classId };
}
/**
 * Brain Board (the live quiz that replaced Question Battle and Tug of Math: services/game-focus.js REMOVED_GAMES): the
 * host picks a tile from the projector page's game frame, which opens its question on every device. With i (and n, the
 * room's item count, items without categories), the tile of item i (services/classlive-board.js layout: n < 10 items
 * fill ceil(n / rows) columns row by row), so questions open in the set's order as Next opened them in Question Battle;
 * without i, the first tile still waiting.
 */
export async function boardPick(host, i = null, n = 0) {
  let f = null;
  await expect.poll(async () => {
    f = host.frames().find(x => /\/live\/frame\//.test(x.url()));
    if (!f) return false;
    try { return await f.evaluate(() => !!(window.__brbTest && window.__brbTest.state && window.__brbTest.state().canPick)); } catch { return false; }
  }, { timeout: 30_000 }).toBe(true);
  let at = null;
  if (i !== null) {
    const m = Math.min(n, 30), rows = m >= 10 ? 5 : Math.max(1, Math.ceil(m / 2)), k = Math.min(6, Math.ceil(m / rows));
    at = [i % k, Math.floor(i / k)];
  }
  await f.evaluate(at => {
    const s = window.__brbTest.state();
    if (!at) for (let c = 0; c < s.board.done.length && !at; c++) { const r = s.board.done[c].indexOf(0); if (r >= 0) at = [c, r]; }
    window.__brbTest.pick(at[0], at[1]);
  }, at);
}

/** A teacher's lesson made through the API, for the specs that test the lesson editor (ready-made course copies use it;
 *  there is no lesson library page any more: games, not lessons). -> the editor's URL */
export async function newLesson(page, title, classId = '') {
  const school = (await (await page.request.get('/teach?all=1')).text()).match(/name="schoolId" value="([^"]+)"/)[1];
  const r = await page.request.post('/api/lessons', { data: { schoolId: school, title, ...(classId ? { classId } : {}) } });
  return (await r.json()).redirect;
}

/** The site's own question box (public/js/app.js ask/tell/askText, a <dialog class="ob-dialog">): waits for it, checks
 *  its words when given, presses OK ('ok') or Cancel ('cancel') and waits for it to close. -> its text */
export async function answerDialog(page, answer = 'ok', { text } = {}) {
  const d = page.locator('dialog.ob-dialog[open]');
  await expect(d).toBeVisible();
  if (text) await expect(d).toContainText(text);
  const said = (await d.locator('.ob-dialog-text').textContent()) || '';
  await d.locator(`[data-ob="${answer}"]`).click();
  await expect(page.locator('dialog.ob-dialog[open]')).toHaveCount(0);
  return said;
}
/** From now on, every question the page asks in the site's box is answered at once (this page and the ones it goes
 *  to), as page.on('dialog', d => d.accept()) did for the browser's own. answer: 'ok' or 'cancel'. */
export async function autoAnswer(page, answer = 'ok') {
  const arm = a => {
    window.__obAuto = a;
    if (window.__obAutoOn) return;
    window.__obAutoOn = true;
    const look = () => {
      const d = document.querySelector('dialog.ob-dialog[open]:not([data-auto])');
      if (!d || !window.__obAuto) return;
      d.dataset.auto = '1';
      setTimeout(() => { const b = d.querySelector(`[data-ob="${window.__obAuto}"]`); if (b) b.click(); }, 0);
    };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  };
  await page.addInitScript(arm, answer);
  await page.evaluate(arm, answer).catch(() => {});
}
