// Audit 7c: Hub fixes in a real browser (docs/decisions.md "Audit 7c: Hub fixes (29 Nov)"):
//   3. a shared device's desk reloaded after End class lands on /hr, the class sign-in;
//   5. the desk panel in French has none of the English it had (Today, Here, Absent today, At home today, K-2 desk,
//      Supports, Extra time, Read aloud, On, Off), nor the catalog's search box or the teacher's area label;
//   6. "Your teacher can see your screen" never covers a dock button (Library) at 1024, 768 and 390, light and dark,
//      in Hebrew too;
//   8. the selection toolbar's Delete is never under the "While you were out" card at 1280 (and in Hebrew);
//   9. the /hr name buttons keep names whole at 1024 and 390 (smaller, or an ellipsis with the full name as the title).
// HR_SHOTS=<dir> saves screenshots there (hr7c-*.png). Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { qa } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HW = await import('../../server/services/homeroom-watch.js');
const SI = await import('../../server/services/homeroom-signin.js');
const SB = await import('../../server/services/homeroom-sub.js');
const HV = await import('../../server/services/homeroom-live.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HR_SHOTS || '';
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/hr7c-${name}.png` }); } };

const boss = await createUser({ username: 'Hr7cbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Audit Browser Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Lane', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 7', teacherId: teacher.id })).class;
// (display names as the audit had them: one long word each, and one of two words)
const NAMES = ['audkidawdcy', 'CosmicBeaver17', 'Ana Lopez Garcia', 'Bo'];
const kids = await Promise.all(
  NAMES.map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); await qa.run('UPDATE users SET display_name=? WHERE id=?', n, u.id); return await getUser(u.id); })
);
const [, , ana, bo] = kids;
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
async function cookieOf(id, device = null) {
  let c = ''; const sid = await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id);
  if (device) await qa.run('UPDATE sessions SET class_device=? WHERE id=?', device, sid);
  return c;
}

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(cookie, path, viewport, { lang = '', dark = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light' });
  const cookies = [];
  if (cookie) { const [name, value] = cookie.split('='); cookies.push({ name, value, url: BASE }); }
  if (lang) cookies.push({ name: 'lang', value: lang, url: BASE });
  if (dark) cookies.push({ name: 'theme', value: 'dark', url: BASE });
  if (cookies.length) await ctx.addCookies(cookies);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE + path);
  return { ctx, page, errors };
}
const overlap = (a, b) => !!a && !!b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const noSideways = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('6: "Your teacher can see your screen" never covers the dock (1024, 768, 390; dark; Hebrew)', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  await H.setLive(teacher, cls, 'start');
  const look = setInterval(async () => await HW.watch(cls, { tiles: [ana.id] }), 1500);
  try {
    for (const [vp, opts] of [[{ width: 1024, height: 768 }, {}], [{ width: 768, height: 1024 }, { dark: true }], [{ width: 390, height: 844 }, {}], [{ width: 1024, height: 768 }, { lang: 'he', dark: true }]]) {
      const label = `${vp.width}${opts.lang ? ` ${opts.lang}` : ''}${opts.dark ? ' dark' : ''}`;
      await HW.watch(cls, { tiles: [ana.id] });
      const { ctx, page, errors } = await open(await cookieOf(ana.id, cls.id), `/class/${cls.id}/desk`, vp, opts);
      await page.waitForSelector('#hd-see .hd-seeon', { timeout: 15000 });
      if (opts.lang === 'he') assert.equal(await page.evaluate(() => document.documentElement.dir), 'rtl');
      await shot(page, `pill-${label.replace(/ /g, '-')}`);
      const pill = await page.locator('#hd-see .hd-see').boundingBox();
      assert.ok(pill.x >= 0 && pill.x + pill.width <= vp.width + 1, `${label}: on screen`);
      for (const b of await page.locator('.hd-dock .hd-dockbtn').all()) {
        const r = await b.boundingBox();
        assert.ok(!overlap(pill, r), `${label}: the pill (${JSON.stringify(pill)}) covers "${(await b.innerText()).trim()}" (${JSON.stringify(r)})`);
      }
      // and Library is still the thing under a tap on its middle
      const lib = await page.locator('.hd-dockbtn[data-hd="library"]').boundingBox();
      assert.ok(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-hd="library"]'), [lib.x + lib.width / 2, lib.y + lib.height / 2]), `${label}: Library is reachable`);
      assert.ok((await noSideways(page)) <= 1, `${label}: nothing sideways`);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { clearInterval(look); await H.setLive(teacher, cls, 'end'); }
});

test('3: a shared-device desk reloaded after End class lands on the class sign-in', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  await H.setLive(teacher, cls, 'start');
  const { ctx, page, errors } = await open(await cookieOf(bo.id, cls.id), `/class/${cls.id}/desk`, { width: 1024, height: 768 });
  await page.waitForSelector('#hd');
  // (the open desk's own poll would go to /hr by itself: this is the reload, so the poll is kept from noticing first)
  await page.route('**/api/desk/**', r => r.abort());
  await H.setLive(teacher, cls, 'end');
  await page.reload();
  await page.waitForURL(u => new URL(u).pathname === '/hr', { timeout: 15000 });
  assert.equal(await page.locator('.hs-ended').count(), 1, 'Class ended');
  assert.equal(await page.locator('.hs-codeform').count(), 1, 'the class sign-in');
  assert.equal(await page.locator('.pagenote').count(), 0, 'no "You were signed out" banner');
  assert.doesNotMatch(await page.textContent('body'), /Lost the map/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('5: the desk panel in French has no English left (and the catalog search, the teacher\'s area)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open(await cookieOf(teacher.id), `/class/${cls.id}/hub`, { width: 1366, height: 768 }, { lang: 'fr' });
  await page.waitForSelector(`.hr-namebtn[data-hrdmenu="${ana.id}"]`);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'fr');
  const ph = await page.getAttribute('#hr-cq', 'placeholder');
  assert.ok(ph && ph !== 'Search activities and tools', `the search box: ${ph}`);
  const area = await page.textContent('.hr-area .rm-label');
  assert.doesNotMatch(area, /Teacher's area|everyone can see this/, `the teacher's area: ${area}`);
  await page.click(`.hr-namebtn[data-hrdmenu="${ana.id}"]`);
  await page.waitForSelector('.hr-supbox');
  await shot(page, 'deskmenu-fr');
  const text = await page.textContent('.hr-dmenu');
  const ENGLISH = ['Today', 'Here', 'Absent today', 'At home today', 'K-2 desk', 'Supports', 'Extra time', 'Read aloud', 'Simpler wording', 'Bigger text', 'Save supports', 'Handouts on this desk', 'As the class'];
  for (const w of ENGLISH) assert.ok(!text.includes(w), `"${w}" is still English in: ${text}`);
  const choices = (await page.locator('.hr-dmenu .hr-segb').allTextContents()).map(s => s.trim());
  for (const w of ['On', 'Off']) assert.ok(!choices.includes(w), `"${w}" is still a choice: ${choices.join(' | ')}`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('8: the selection toolbar stays clear of "While you were out" at 1280 (and in Hebrew)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  // a sub used today's link: the teacher's board shows the card
  const made = await SB.createLink(teacher, cls, { day: 'today' }); assert.ok(made.ok, made.code);
  const link = await qa.get('SELECT * FROM homeroom_sub_links WHERE class_id=? ORDER BY rowid DESC LIMIT 1', cls.id);
  await SB.log(link, 'live:start'); await SB.log(link, 'hand:answer');
  for (const lang of ['', 'he']) {
    // a sticky note just beside the card (the inline end of the board), so its toolbar would be under the card
    const x = lang === 'he' ? 0.3 : 0.6;
    await H.saveArea(teacher, cls, { __ann: { notes: [{ id: 'n1', text: 'Warm-up', x, y: 0.08, by: 't' }], texts: [], strokes: [] }, shapes: [] });
    const { ctx, page, errors } = await open(await cookieOf(teacher.id), `/class/${cls.id}/hub`, { width: 1280, height: 800 }, { lang });
    await page.waitForSelector('.hr-outnote');
    // (the board as wide as the window, as it was when this was found: no drawer beside it)
    if ((await page.getAttribute('#hr-rail [data-hrrail="lessons"]', 'aria-pressed')) === 'true') { await page.click('#hr-rail [data-hrrail="lessons"]'); await page.click('[data-hr="fit"]'); await page.waitForTimeout(300); }
    await page.waitForSelector('.hr-area [data-note]');
    const nb = await page.locator('.hr-area [data-note]').first().boundingBox();
    await page.mouse.click(nb.x + nb.width / 2, nb.y + 6);
    await page.waitForSelector('#hr-seltools:not([hidden]) [data-hrsel="delete"]');
    await page.waitForTimeout(200);
    await shot(page, `seltools-${lang || 'en'}`);
    const del = await page.locator('#hr-seltools [data-hrsel="delete"]').boundingBox(), bar = await page.locator('#hr-seltools').boundingBox();
    for (const n of await page.locator('.hr-outnote').all()) {
      const r = await n.boundingBox();
      assert.ok(!overlap(bar, r), `${lang || 'en'}: the toolbar (${JSON.stringify(bar)}) is under the card (${JSON.stringify(r)})`);
    }
    assert.ok(await page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest('[data-hrsel="delete"]'), [del.x + del.width / 2, del.y + del.height / 2]), `${lang || 'en'}: Delete is reachable`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

// Staging recheck of the Hub layout (#775): the Hands panel opened under "While you were out", so a click on Answered hit
// Got it; at 390 the floating drawer covered the card. Panels from the dock sit above the card (public/css/homeroom.css
// .hr-fl); a floating drawer hides the card until it closes.
test('8b: Hands opens above "While you were out" (Answered is clickable, 1440); at 390 an open drawer hides the card', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const made = await SB.createLink(teacher, cls, { day: 'today' }); assert.ok(made.ok || made.code, made.code);
  const link = await qa.get('SELECT * FROM homeroom_sub_links WHERE class_id=? ORDER BY rowid DESC LIMIT 1', cls.id);
  await SB.log(link, 'live:start'); await SB.log(link, 'hand:answer');
  await H.setLive(teacher, cls, 'start');
  assert.ok((await HV.raiseHand(bo, cls, 'question')).ok);
  try {
    const { ctx, page, errors } = await open(await cookieOf(teacher.id), `/class/${cls.id}/hub`, { width: 1440, height: 900 });
    await page.waitForSelector('.hr-outnote');
    // (test 8 left its own used link, so its card shows too: each sub link that was used has one)
    const cards = await page.locator('.hr-outnote').count();
    await page.click('[data-hrpanel="hands"]');
    const answered = page.locator('#hr-flpanel:not([hidden]) [data-hrhand^="answer:"]').first();
    await answered.waitFor();
    const r = await answered.boundingBox(), c = await page.locator('#hr-outnotes').boundingBox();
    assert.ok(overlap(r, c), `the case that was found: Answered (${JSON.stringify(r)}) is where the card is (${JSON.stringify(c)})`);
    assert.ok(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-hrhand^="answer:"]'), [r.x + r.width / 2, r.y + r.height / 2]), 'Answered is on top, not the card');
    await shot(page, 'hands-over-outnote-1440');
    await answered.click();
    await page.waitForFunction(() => !document.querySelector('#hr-flpanel [data-hrhand^="answer:"]'));
    assert.equal(await page.locator('.hr-outnote').count(), cards, 'Got it was not clicked: every card is still there');
    assert.deepEqual(errors, []);
    await ctx.close();
    // 390: a drawer floats over the board; the card waits behind it and is back when the drawer closes
    const P = await open(await cookieOf(teacher.id), `/class/${cls.id}/hub`, { width: 390, height: 844 });
    await P.page.waitForSelector('.hr-outnote');
    await P.page.click('#hr-rail [data-hrrail="today"]');
    await P.page.waitForSelector('#hr-dr-today:not([hidden])');
    assert.equal(await P.page.isVisible('#hr-outnotes'), false, 'the card is hidden under an open drawer');
    await shot(P.page, 'drawer-outnote-390');
    await P.page.click('#hr-dr-today [data-hrdrx]');
    await P.page.waitForSelector('#hr-outnotes', { state: 'visible' });
    await P.ctx.close();
  } finally { await HV.lowerHand(bo, cls); await H.setLive(teacher, cls, 'end'); }
});

test('9: /hr name buttons keep names whole at 1024 and 390', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  assert.ok((await SI.openSignin(teacher, cls)).ok);
  const code = (await SI.signinOf(cls.id)).code;
  for (const vp of [{ width: 1024, height: 768 }, { width: 390, height: 844 }]) {
    const { ctx, page, errors } = await open('', `/hr#${code}`, vp);
    await page.waitForSelector('.hs-name');
    await page.waitForTimeout(200);
    await shot(page, `names-${vp.width}`);
    const out = await page.evaluate(() => [...document.querySelectorAll('.hs-name')].map(b => {
      const n = b.querySelector('bdi'), text = n.textContent, words = [];
      // each word's own boxes: one box means it is on one line (never broken mid-word)
      let i = 0;
      for (const w of text.split(' ')) {
        const r = document.createRange(); r.setStart(n.firstChild, i); r.setEnd(n.firstChild, i + w.length); i += w.length + 1;
        words.push({ w, lines: new Set([...r.getClientRects()].map(x => Math.round(x.top))).size });
      }
      return { text, words, cut: n.scrollWidth > n.clientWidth + 1, title: b.title || '' };
    }));
    for (const x of out) {
      for (const w of x.words) assert.equal(w.lines, 1, `${vp.width}: "${w.w}" of "${x.text}" is broken across lines`);
      if (x.cut) assert.equal(x.title, x.text, `${vp.width}: "${x.text}" is cut, so its title has the whole name`);
    }
    assert.ok(out.some(x => x.text === 'CosmicBeaver17'));
    assert.ok((await noSideways(page)) <= 1);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
