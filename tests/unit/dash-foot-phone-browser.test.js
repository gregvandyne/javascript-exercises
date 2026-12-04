// The Class screen's footer on a phone (owner's screenshot, Nov 30): Eyes up and Push to students each stay on one
// line, in the projector too, and share the row without overflowing it.
import fs from 'node:fs';
import os from 'node:os';
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1'; process.env.LOG_REQUESTS = '0';
process.env.BRB_DATA_DIR = fs.mkdtempSync(`${os.tmpdir()}/brb-dashfoot-`);

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const D = await import('../../server/services/dash.js');
const { createApp } = await import('../../server/app.js');
const { tFor } = await import('../../server/i18n/index.js');

const exe = [process.env.BRB_CHROMIUM, '/opt/pw-browsers/chromium'].find(p => p && fs.existsSync(p));
let chromium = null;
try { ({ chromium } = await import('@playwright/test')); } catch { chromium = null; }
let haveBrowser = false;
if (chromium) { try { const b = await chromium.launch(exe ? { executablePath: exe } : {}); await b.close(); haveBrowser = true; } catch { haveBrowser = false; } }

const boss = await createUser({ username: 'FootPhoneBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Foot Phone School' })).school;
const T = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Teacher', role: 'teacher' })).user.id);
const C = (await S.createClass(T, school.id, { name: '4B Math' })).class;
await D.ensureLayouts(T, C, tFor('en'));

test('phone, normal and projector: Eyes up and Push to students are one line each and fit the row', { skip: haveBrowser ? false : 'no Chromium installed' }, async () => {
  const server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = ''; await startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, T.id);
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  try {
    for (const width of [360, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      const [cn, cv] = cookie.split('=');
      await ctx.addCookies([{ name: cn, value: cv, url: base }, { name: 'lang', value: 'en', url: base }]);
      const page = await ctx.newPage();
      await page.goto(`${base}/class/${C.id}/dashboard`);
      await page.waitForSelector('#dash-push');
      for (const mode of ['normal', 'projector']) {
        if (mode === 'projector') { await page.click('#dash-projector'); await page.waitForFunction(() => document.body.classList.contains('dash-projector')); }
        const m = await page.evaluate(() => {
          const one = id => { const b = document.getElementById(id); const r = b.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(b).lineHeight) || 20; return { h: r.height, right: r.right, oneLine: b.scrollHeight <= Math.max(r.height, lh * 1.6 + 24) && getComputedStyle(b).whiteSpace === 'nowrap' }; };
          return { eyes: one('dash-eyes-btn'), push: one('dash-push'), vw: innerWidth, wide: document.documentElement.scrollWidth };
        });
        assert.ok(m.eyes.oneLine && m.push.oneLine, `${width} ${mode}: both buttons on one line`);
        assert.ok(m.push.right <= m.vw + 1 && m.eyes.right <= m.vw + 1, `${width} ${mode}: inside the screen`);
        assert.ok(m.wide <= m.vw + 1, `${width} ${mode}: no sideways scroll`);
        if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/dash-foot-${width}-${mode}.png` });
      }
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
});
