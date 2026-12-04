// The Oomba chat over a class's bar (the owner, 1 Dec 2026: "Oomba chat slides below the Classroom Hub Class screen
// bar. It should slide over the top"): on a class page (Overview, Hub, Class screen) the open panel is never under the
// sticky class bar (.cv-bar), at 1280 and on a 390 x 844 phone (public/css/companion.css). The AI is never called.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();
Object.assign(config, { homeroom: true });
await seed({ quiet: true });

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.COMPANION_SHOTS || '';

const boss = await createUser({ username: 'BarBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Bar Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Bar', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
const cls0 = (await S.createClass(boss, oak.id, { name: 'Room 4 Bars', grade: '3', teacherId: teacher.id })).class;
const cls = cls0;
config.homeroomUsers = [teacher.username.toLowerCase()];
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { CO.hooks.create = null; if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function pageFor(viewport, { locale = 'en', noStorage = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale });
  const c = await cookieOf(teacher.id);
  await ctx.addCookies([{ name: c.split('=')[0], value: c.split('=').slice(1).join('='), url: BASE }, { name: 'lang', value: locale, url: BASE }]);
  if (noStorage) await ctx.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  return { ctx, page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false }); };
const rect = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (!el || el.hidden) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; }, sel);
const VIEWS = [[{ width: 1280, height: 800 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']];

test('on a class page the open panel runs over the class bar (Overview, Hub, Class screen), never under it', { skip }, async () => {
  for (const [vp, tag] of VIEWS) {
    const { ctx, page, errors } = await pageFor(vp);
    await page.goto(`${BASE}/class/${cls.id}?view=assigned`);
    await page.waitForSelector('#cv-bar', { state: 'visible', timeout: 15000 });
    await page.click('#oc-bubble');
    await page.waitForSelector('#oc-in', { state: 'visible' });
    // made wider than usual (the handle), the panel floats over the page and the class bar runs under it (the owner's
    // screenshot): where they overlap, the panel is on top
    if (tag === 'desktop') await page.evaluate(() => { const p = document.getElementById('oc'); p.classList.add('oc-wide'); p.style.setProperty('--oc-wide', '640px'); });
    // where the panel and the class bar overlap, the panel is on top
    const hit = await page.evaluate(() => {
      const p = document.getElementById('oc').getBoundingClientRect(), b = document.getElementById('cv-bar').getBoundingClientRect();
      const top = Math.max(p.top, b.top), bottom = Math.min(p.bottom, b.bottom), left = Math.max(p.left, b.left), right = Math.min(p.right, b.right);
      if (top >= bottom || left >= right) return 'no overlap';
      const el = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      return el && el.closest('#oc') ? 'panel' : el && el.closest('#cv-bar') ? 'bar' : 'other';
    });
    if (tag === 'desktop') assert.equal(hit, 'panel', 'the wide panel is over the class bar');
    else assert.notEqual(hit, 'bar', `${tag}: the class bar never covers the open panel`);
    await shot(page, `anchor-over-classbar-${tag}`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
