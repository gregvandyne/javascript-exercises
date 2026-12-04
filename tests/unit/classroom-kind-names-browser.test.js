// Studio's kind line in a real browser (docs/decisions.md "Students' Home: recheck fixes (1 Dec)" and "Students' Home:
// second recheck (1 Dec)"): staging could not show it, since making a canvas activity there needs the Builder's AI, so a
// canvas activity is seeded straight into the database here. Its Studio page says "Classroom lesson · results go to
// Progress" with "Make it an arcade game"; a canvas played on the board says "Classroom activity · on the board".
// Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.arcade = true;   // the line's switch to an arcade game (with the arcade off it says game: builder-focus.test.js)
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const { canvasTag } = await import('../../server/services/canvaskit.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'KindBoss', password: 'secret123', role: 'admin' });
const school = (await S.createSchool(boss, { name: 'Kind Names Primary' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, school.id, { rosterName: 'Ms Kind', role: 'teacher' })).user.id);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const DATA = { config: { lang: 'en', support: 'guided', supports: ['guided'], count: 2, fresh: false }, task: { title: 'Seeded Add-Up', say: 'Add them.' },
  problems: [{ tool: 'digits.add', a: 24, b: 13 }, { tool: 'digits.add', a: 31, b: 45 }], gen: null, steps: {}, hints: {} };
const page = (data, title) => `<title>${title}</title>\n${canvasTag()}\n<div id="oc-app"></div>\n<script type="application/json" id="oc-activity">\n${JSON.stringify(data)}\n</script>\n<script>Oc.activity(JSON.parse(document.getElementById('oc-activity').textContent));</script>`;
const seed = async (title, data) => {
  const g = await games.createGame(teacher.id, { title, icon: '🧮', cover: 'mint', category: 'learning' });
  await games.addVersion(g.id, page(data, title), { notes: 'Builder: made', createdBy: teacher.id, safetyStatus: 'pass' });
  return g;
};
const lesson = await seed('Seeded Add-Up', DATA);
const board = await seed('Seeded Board', { ...DATA, board: true });

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

test('Studio names a seeded canvas activity a Classroom lesson, and one on the board a Classroom activity', async t => {
  if (skip) return t.skip(skip);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const [name, value] = (await cookieOf(teacher.id)).split('=');
  await ctx.addCookies([{ name, value, url: BASE }]);
  const p = await ctx.newPage();
  for (const [g, line, button] of [[lesson, 'Classroom lesson · results go to Progress', 'Make it an arcade game'], [board, 'Classroom activity · on the board', 'Make it an arcade game']]) {
    const r = await p.goto(`${BASE}/studio/${g.id}`, { waitUntil: 'load' });
    assert.equal(r.status(), 200);
    await p.waitForSelector('#st-actcap .st-cap', { timeout: 10000 });
    assert.equal((await p.locator('#st-actcap .st-cap').textContent()).trim(), line, `${g.title}: Studio's kind line`);
    assert.equal((await p.locator('[data-act="canvas-switch"]').textContent()).trim(), button);
  }
  await ctx.close();
});
