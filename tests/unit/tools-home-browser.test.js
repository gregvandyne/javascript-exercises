// Teaching tools in a real browser (routes/tools-home.js): its three tabs (Make, My library, Find Oomba activities) are
// one width each, evenly spread, on an iPhone (where they fill the row) and a laptop (the owner, 4 Dec 2026: "Separate
// these evenly horizontally"). TOOLS_SHOTS=<dir> also saves screenshots there. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.TOOLS_SHOTS || '';

const boss = await createUser({ username: 'TlsBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Tools Browser Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

test('the three tabs are one width each, evenly spread: an iPhone (filling the row) and a laptop', { timeout: 60000 }, async t => {
  if (skip) return t.skip(skip);
  for (const [name, vp] of [['390', { width: 390, height: 844 }], ['1280', { width: 1280, height: 800 }]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: SHOTS ? 2 : 1 });
    const [k, v] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name: k, value: v, url: BASE }]);
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(`${BASE}/tools?lang=en`);
    const m = await page.evaluate(() => {
      const nav = document.querySelector('.tls-tabs'), N = nav.getBoundingClientRect();
      const tabs = [...nav.querySelectorAll('a')].map(a => a.getBoundingClientRect());
      const main = nav.parentElement.getBoundingClientRect();
      return { widths: tabs.map(r => Math.round(r.width)), gaps: tabs.slice(1).map((r, i) => Math.round(r.left - tabs[i].right)), nav: Math.round(N.width), row: Math.round(main.width), scroll: document.documentElement.scrollWidth - innerWidth };
    });
    assert.equal(m.widths.length, 3);
    assert.ok(Math.max(...m.widths) - Math.min(...m.widths) <= 1, `${name}: one width each (${m.widths})`);
    assert.ok(Math.max(...m.gaps) - Math.min(...m.gaps) <= 1, `${name}: even gaps (${m.gaps})`);
    if (name === '390') assert.ok(m.nav >= m.row - 1, `${name}: the tabs fill the row (${m.nav} of ${m.row})`);
    assert.ok(m.scroll <= 0, `${name}: nothing sideways`);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/tools-tabs-${name}.png` }); }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
