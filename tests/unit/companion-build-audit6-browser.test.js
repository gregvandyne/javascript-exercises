// The Builder in the chat and Studio: audit 6, in a real browser (docs/decisions.md "Builder in the chat and Studio:
// audit 6"), with the arcade side off as on the live site: after Save in Studio ("Saved as version 3", the picker
// "Version 3 of 3"), the preview shows version 3 (it stayed on version 2 until a reload). Laptop light and phone dark.
process.env.ARCADE = '0';
await import('./_setup.js');
const test = (await import('node:test')).default;
const assert = (await import('node:assert/strict')).default;
const fs = (await import('node:fs')).default;

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.liveClassroom = true;
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const games = await import('../../server/services/games.js');
const PT = await import('../../server/services/playthrough.js');
const { q } = await import('../../server/db.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'A6Boss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Audit Six Oak' })).school;
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };
let tn = 0;
async function teacherNow() {
  const t = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: `Ms Vega ${++tn}`, role: 'teacher' })).user.id);
  await TOOLS.givePlan(t.id);
  config.manipulativesUsers = [...(config.manipulativesUsers || []), t.username.toLowerCase()];
  await q.run('UPDATE users SET builder_enabled=1 WHERE id=?', t.id);
  await S.createClass(boss, oak.id, { name: '4b math', grade: '4', teacherId: t.id });
  return await getUser(t.id);
}
const page = n => `<!doctype html><title>Fruit Market</title><style>html,body{margin:0;background:#FFF6D8;font-family:system-ui}h1{padding:20px}</style><h1>Fruit Market ${n}</h1><button>Sell</button><script>document.querySelector("button").onclick = () => BRB.gameOver({ won: true, score: 1 });</script>`;

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  PT.hooks.run = async () => ({ end: true, kind: 'free', ms: 900, score: 1 });
});
test.after(async () => { PT.hooks.run = null; if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(viewport, scheme, user) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: scheme });
  const c = await cookieOf(user.id);
  await ctx.addCookies([{ name: c.split('=')[0], value: c.split('=').slice(1).join('='), url: BASE }]);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(String(e)));
  return { ctx, page: p, errors };
}
/** The version a preview address is for (its signed token: { v: versionId, ... }). */
const versionOf = src => { const tok = String(src || '').split('/frame/')[1] || ''; try { return JSON.parse(Buffer.from(tok.split('.')[0], 'base64url').toString()).v; } catch { return null; } };

for (const [vp, scheme, label] of [[{ width: 1280, height: 800 }, 'light', 'laptop light'], [{ width: 390, height: 844 }, 'dark', 'phone dark']]) {
  test(`Studio in Chromium, ${label}: after Save the preview shows the saved version`, { skip, timeout: 120000 }, async () => {
    const t = await teacherNow();
    const g = await games.createGame(t.id, { title: 'Fruit Market', icon: '🍎' });
    await games.addVersion(g.id, page(1), { notes: 'First', createdBy: t.id, safetyStatus: 'pass' });
    const v2 = await games.addVersion(g.id, page(2), { notes: 'Second', createdBy: t.id, safetyStatus: 'pass' });
    const { ctx, page: p, errors } = await open(vp, scheme, t);
    await p.goto(`${BASE}/studio/${g.id}`);
    await p.frameLocator('#st-frame').locator('h1', { hasText: 'Fruit Market 2' }).waitFor({ timeout: 15000 });
    assert.equal(versionOf(await p.getAttribute('#st-frame', 'src')), v2.id, 'version 2 in the preview');
    await p.click('#st-save');
    await p.fill('#save-note', 'Ready for class');
    await p.click('#saveform button[type="submit"]');
    await p.waitForFunction(() => /Saved as version 3/.test(document.body.innerText), null, { timeout: 15000 });
    const v3 = (await games.getGame(g.id)).current_version_id;
    assert.notEqual(v3, v2.id);
    await p.waitForFunction(id => { const s = document.getElementById('st-frame').getAttribute('src') || ''; try { return JSON.parse(atob(s.split('/frame/')[1].split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).v === id; } catch { return false; } }, v3, { timeout: 10000 });
    assert.equal(versionOf(await p.getAttribute('#st-frame', 'src')), v3, 'the preview shows version 3 without a reload');
    await p.frameLocator('#st-frame').locator('h1', { hasText: 'Fruit Market 2' }).waitFor({ timeout: 15000 });   // the saved page (a copy of 2)
    const pick = p.locator('#st-vsel');
    if (await pick.count()) assert.match(await pick.evaluate(s => s.options[s.selectedIndex].textContent), /Version 3 of 3/, 'the picker and the preview agree');
    assert.deepEqual(errors, [], 'no page errors');
    await ctx.close();
  });
}

// The audit 6 follow-up (docs/decisions.md "Audit 6 follow-up (29 Nov)"): the preview on an older version ("Version 3 of
// 4") when Save is pressed. Save keeps the newest (version 4) as version 5, and the sheet says so; after it the preview,
// the picker, the docked chat's line and Reload are all on version 5.
const srcVersion = id => { const s = document.getElementById('st-frame').getAttribute('src') || ''; try { return JSON.parse(atob(s.split('/frame/')[1].split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).v === id; } catch { return false; } };
for (const [vp, scheme, label] of [[{ width: 1280, height: 800 }, 'light', 'laptop light'], [{ width: 390, height: 844 }, 'dark', 'phone dark']]) {
  test(`Studio in Chromium, ${label}: Save with an older version in the preview shows the saved version everywhere`, { skip, timeout: 120000 }, async () => {
    const t = await teacherNow();
    const g = await games.createGame(t.id, { title: 'Fruit Market', icon: '🍎' });
    const vs = [];   // one after another: version 4 is the newest (in parallel, Postgres may save them in any order)
    for (const n of [1, 2, 3, 4]) vs.push(await games.addVersion(g.id, page(n), { notes: `Version ${n}`, createdBy: t.id, safetyStatus: 'pass' }));
    const { ctx, page: p, errors } = await open(vp, scheme, t);
    await p.goto(`${BASE}/studio/${g.id}`);
    await p.frameLocator('#st-frame').locator('h1', { hasText: 'Fruit Market 4' }).waitFor({ timeout: 15000 });
    assert.equal(await p.locator('#st-vsel').count(), 1, 'the chat is docked: the Version picker is there');
    // The picker on version 3 of 4: the preview and the chat's line follow it.
    await p.selectOption('#st-vsel', vs[2].id);
    await p.frameLocator('#st-frame').locator('h1', { hasText: 'Fruit Market 3' }).waitFor({ timeout: 15000 });
    await p.waitForFunction(() => /Studio, version 3/.test((document.getElementById('oc-sees') || {}).textContent || ''), null, { timeout: 10000 });
    await p.click('#st-save');
    const older = await p.locator('.st-save-older').textContent();
    assert.match(older, /The preview shows version 3\. Save keeps the newest, version 4, as version 5\. To keep version 3 instead, use "Bring back" in Versions\./);
    await p.click('#saveform button[type="submit"]');
    await p.waitForFunction(() => /Saved as version 5/.test(document.body.innerText), null, { timeout: 15000 });
    const v5 = (await games.getGame(g.id)).current_version_id;
    assert.equal((await games.getVersion(v5)).number, 5);
    assert.equal((await games.getVersion(v5)).html, page(4), 'Save kept the newest version (4), not the one in the preview');
    await p.waitForFunction(srcVersion, v5, { timeout: 10000 });
    await p.frameLocator('#st-frame').locator('h1', { hasText: 'Fruit Market 4' }).waitFor({ timeout: 15000 });
    assert.match(await p.locator('#st-vsel').evaluate(s => s.options[s.selectedIndex].textContent), /Version 5 of 5/, 'the picker');
    assert.equal((await p.textContent('#oc-sees')).trim(), 'Studio, version 5', 'the docked chat sees the saved version');
    // Reload keeps the saved version.
    await p.click('#st-reload');
    await p.waitForTimeout(400);
    await p.frameLocator('#st-frame').locator('h1', { hasText: 'Fruit Market 4' }).waitFor({ timeout: 15000 });
    assert.equal(versionOf(await p.getAttribute('#st-frame', 'src')), v5, 'Reload: still version 5');
    // On the newest version, the sheet has no such line.
    await p.click('#st-save');
    await p.waitForSelector('#saveform');
    assert.equal(await p.locator('.st-save-older').count(), 0);
    assert.deepEqual(errors, [], 'no page errors');
    await ctx.close();
  });
}
