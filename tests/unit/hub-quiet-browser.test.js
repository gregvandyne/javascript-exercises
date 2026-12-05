// Hub: the quiet games on my screen (docs/decisions.md "Hub: the quiet games on my screen (1 Dec 2026)"; the owner: "Just
// allow them to open any of the quiet games in the hub"). The classroom noise meters (services/mic-games.js MIC_GAMES:
// Remi's Quiet Meadow, Quiet Bounce, Popcorn Hush) are in the Hub's Activities drawer (Teaching tools, Quiet games) and
// open on the teacher's own screen in the Hub's game layer: their own play page, never handed out. The microphone stays
// where mic-games.js keeps it: the play page may use it (the Hub, for the class's teachers, passes it on, 'self' only),
// the game frame inside never (opaque, microphone=()). The chat's card for one has Open in Hub with Show on my screen.
// A class's aide (their Hub) and a sub with the class's link (the sub page) open them too, from a Quiet games button (the
// owner, 2 Dec 2026: "Aides and subs should also be able to"); the chat's tap to speak stays the Teacher plan's.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { filterAsync } from '../../server/db/each.js';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const CO = await import('../../server/services/companion.js');
const games = await import('../../server/services/games.js');
const { MIC_GAMES } = await import('../../server/services/mic-games.js');
const TOOLS = await import('./_tools-plan.js');
const HA = await import('../../server/services/homeroom-aides.js');
const SB = await import('../../server/services/homeroom-sub.js');
const { q } = await import('../../server/db.js');
TOOLS.plansOn();
await seed({ quiet: true });

let pw = null;try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;

const boss = await createUser({ username: 'HqBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Quiet Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Hush', role: 'teacher' })).user.id);
const aide = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Mr Aide', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 2Q', teacherId: teacher.id })).class;
for (const n of ['Ada', 'Ben']) { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); }
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };
const QUIET = await filterAsync(
  [...MIC_GAMES],
  async s => { const g = await games.getGameBySlug(s); return g && g.status === 'published'; }
);

let server, BASE;
test.before(async () => {
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; }
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
const get = async (p, who) => fetch(BASE + p, { headers: who ? { cookie: await cookieOf(who.id) } : {}, redirect: 'manual' });

test('the microphone stays on the play page: the Hub passes it on (its teachers only), the play page may use it, the game frame never', async t => {
  if (!QUIET.length) return t.skip('the quiet games are not seeded here');
  const hub = await get(`/class/${cls.id}/hub`, teacher);
  assert.equal(hub.status, 200);
  assert.match(hub.headers.get('permissions-policy'), /microphone=\(self\)/, 'the Hub, for its teacher: self only');
  assert.doesNotMatch(hub.headers.get('permissions-policy'), /microphone=\*/);
  const html = await hub.text();
  for (const slug of QUIET) assert.ok(html.includes(`data-hrquiet="${slug}"`), `${slug} in the drawer`);
  assert.ok(html.includes('data-oc='), 'the teacher (Teacher plan) has the Oomba chat, the check below means something');
  for (const slug of QUIET) {
    const p = await get(`/play/${slug}?in=hr`, teacher);
    assert.equal(p.status, 200, slug);
    assert.match(p.headers.get('permissions-policy'), /microphone=\(self\)/, `${slug}: its play page may listen`);
    const page = await p.text(), src = (/data-src="(\/frame\/[^"]+)"/.exec(page) || [])[1];
    assert.ok(src, `${slug}: its game frame`);
    const sandbox = (/<iframe id="gameframe"[^>]*sandbox="([^"]*)"/.exec(page) || [])[1] || '';
    assert.doesNotMatch(sandbox, /allow-same-origin/, `${slug}: the frame is opaque`);
    const f = await get(src.replace(/&amp;/g, '&'), teacher);
    assert.match(f.headers.get('permissions-policy') || '', /microphone=\(\)/, `${slug}: the game frame never gets the microphone`);
  }
});

test('the chat\'s card for a quiet game: Open in Hub shows it on my screen, never Hand out', async t => {
  if (!QUIET.length) return t.skip('not seeded');
  const g = await games.getGameBySlug('popcorn-hush'); if (!g) return t.skip('no Popcorn Hush');
  const hit = (await CO.searchGames({ topic: games.localizeGame(g).title })).find(x => x.id === 'popcorn-hush');
  assert.ok(hit); assert.equal(hit.handOut, false); assert.ok(hit.quiet);
});

test('each quiet game opens on the teacher\'s screen in the Hub, its play page allowed the microphone and its game frame not', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  if (!QUIET.length) return t.skip('not seeded');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/class/${cls.id}/hub`);
  await page.waitForSelector('#hr-stage');
  for (const slug of QUIET) {
    if (!(await page.isVisible('#hr-panel [data-cq]'))) await page.click('#hr-rail [data-hrrail="lessons"]');
    await page.fill('#hr-panel [data-cq]', 'quiet');
    const card = page.locator(`#hr-panel [data-hrquiet="${slug}"]`);
    await card.waitFor({ state: 'visible', timeout: 10000 });
    assert.match(await card.innerText(), /Show on my screen/);
    await card.click();
    await page.waitForSelector('.hr-player iframe.hr-playframe');
    const fr = page.locator('.hr-player iframe.hr-playframe');
    assert.match(await fr.getAttribute('src'), new RegExp(`^/play/${slug}\\?in=hr`));
    assert.match(await fr.getAttribute('allow'), /microphone/);
    const play = page.frames().find(f => f.url().includes(`/play/${slug}`));
    await play.waitForLoadState('domcontentloaded');
    assert.equal(await play.evaluate(() => !!(document.featurePolicy && document.featurePolicy.allowsFeature('microphone'))), true, `${slug}: the play page may ask for the microphone`);
    assert.equal(await play.evaluate(() => { const g = document.querySelector('#gameframe, template#gameframe-tpl'); const el = g && g.tagName === 'TEMPLATE' ? g.content.querySelector('iframe') : g; return !!el && !/allow-same-origin/.test(el.getAttribute('sandbox') || '') && !/microphone/.test(el.getAttribute('allow') || ''); }), true, `${slug}: the game frame is opaque and not allowed the microphone`);
    await page.click('.hr-player [data-hrplayer="close"]');
    await page.waitForSelector('.hr-player', { state: 'detached' });
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ---------------------------------------------------------------- an aide and a sub
const helperCase = async (who) => {
  if (who === 'aide') {
    const inv = await HA.invite(teacher, cls, {}); assert.ok(inv.ok, JSON.stringify(inv));
    const acc = await HA.accept(aide, inv.token); assert.ok(acc.ok, JSON.stringify(acc));
    return { path: `/class/${cls.id}/hub`, cookie: await cookieOf(aide.id) };
  }
  const made = await SB.createLink(teacher, cls, { day: 'today' }); assert.ok(made.ok, JSON.stringify(made));
  const row = await q.get('SELECT * FROM homeroom_sub_links WHERE class_id=? ORDER BY rowid DESC LIMIT 1', cls.id);
  return { path: '/sub', cookie: `${SB.COOKIE}=${SB.cookieValue(made.token, row)}` };
};
for (const who of ['aide', 'sub']) {
  test(`${who}: the Quiet games button opens each quiet game on this screen; the page passes the microphone on, the game frame never gets it, and no chat is unlocked`, { timeout: 150000 }, async t => {
    if (!QUIET.length) return t.skip('not seeded');
    const h = await helperCase(who);
    const r = await fetch(BASE + h.path, { headers: { cookie: h.cookie }, redirect: 'manual' });
    assert.equal(r.status, 200, `${who}: ${h.path}`);
    assert.match(r.headers.get('permissions-policy'), /microphone=\(self\)/, `${who}: self only`);
    const html = await r.text();
    assert.ok(html.includes('data-quietopen'), `${who}: the Quiet games button`);
    for (const slug of QUIET) assert.ok(html.includes(`data-hrquiet="${slug}"`), `${who}: ${slug}`);
    // the chat (and its tap to speak) stays the Teacher plan's: neither gets it from this
    assert.ok(!html.includes('id="oc-bubble"') && !html.includes('data-oc='), `${who}: no Oomba chat`);
    if (skip) return;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
    const [name, ...rest] = h.cookie.split('='); await ctx.addCookies([{ name, value: rest.join('='), url: BASE }]);
    const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
    await page.goto(BASE + h.path);
    for (const slug of QUIET) {
      await page.click('[data-quietopen]');
      await page.waitForSelector(`.sheet [data-hrquiet="${slug}"]`);
      await page.click(`.sheet [data-hrquiet="${slug}"]`);
      await page.waitForSelector('.hr-player iframe.hr-playframe');
      const fr = page.locator('.hr-player iframe.hr-playframe');
      assert.match(await fr.getAttribute('src'), new RegExp(`^/play/${slug}\\?in=hr`));
      assert.match(await fr.getAttribute('allow'), /microphone/);
      // (the frame's own page: waited for, as on a busy machine the frame may not have navigated yet)
      const play = await (await fr.elementHandle()).contentFrame();
      await play.waitForURL(new RegExp(`/play/${slug}`)); await play.waitForLoadState('domcontentloaded');
      assert.equal(await play.evaluate(() => !!(document.featurePolicy && document.featurePolicy.allowsFeature('microphone'))), true, `${who} ${slug}: the play page may ask`);
      assert.equal(await play.evaluate(() => { const g = document.querySelector('#gameframe, template#gameframe-tpl'); const el = g && g.tagName === 'TEMPLATE' ? g.content.querySelector('iframe') : g; return !!el && !/allow-same-origin/.test(el.getAttribute('sandbox') || '') && !/microphone/.test(el.getAttribute('allow') || ''); }), true, `${who} ${slug}: the game frame never`);
      await page.click('.hr-player [data-hrplayer="close"]');
      await page.waitForSelector('.hr-player', { state: 'detached' });
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
