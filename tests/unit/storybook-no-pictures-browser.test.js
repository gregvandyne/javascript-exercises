// A "No pictures" book (docs/decisions.md "Audit 7 fixes (29 Nov)", SB-1 and SB-2).
//   SB-1, in Chromium on the real setup page (/library/make), phone and laptop, light and dark, English, German and
//   Hebrew (RTL): after "No pictures" the "Add pictures" control is gone (switching back brings it, and the pictures
//   already added, back); Check says "No pictures" for Your pictures (the chip's own words, in each language), never
//   "Nothing"; pictures added before are never sent.
//   SB-2: the writer is never told about art for a book with no pictures (no art kit, no "art" in the cast, no "pic"),
//   the book it keeps has no picture and no art, and a reply that talks about art ("the ducks are shown as Goldfish
//   since there is no duck art") reaches the teacher without that sentence. A pictured book drawn from the art packs
//   asks the writer to say a stand-in plainly ("There's no duck picture yet, so I used a goldfish").
// No AI: the writer is the tests' stand-in (SB.hooks.create), the pictures the stand-in (tests/support/fake-gemini.js).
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
const SB = await import('../../server/services/storybook.js');
const D = await import('../../server/services/storybook-draw.js');
const G = await import('../../server/services/storybook-gemini.js');
const RL = await import('../../server/services/ratelimit.js');
const { ILLUSTRATORS } = await import('../../server/services/storybook-illustrator.js');
const { fakeGemini, paint } = await import('../support/fake-gemini.js');

const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
let chromium = null; try { ({ chromium } = await import('playwright-core')); } catch { /* not installed */ }
const skip = !chromium || (!exe && !process.env.PLAYWRIGHT_BROWSERS_PATH) ? 'needs Chromium' : false;

const boss = await createUser({ username: 'NoPicsBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'No Pictures School' })).school;
const tia = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Tia Books', role: 'teacher' })).user.id);
await S.createClass(boss, oak.id, { name: '2N', grade: '2', teacherId: tia.id });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE, browser;
test.before(async () => {
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  Object.assign(config, { storybookPlanPerDay: 60, storybookFreePerDay: 60, storybookPicturesPlanPerDay: 200, storybookPicturesFreePerDay: 200, geminiKey: '', aiDailyBudgetUsd: 1000, aiMonthlyBudgetUsd: 100000 });
  fakeGemini(G);
  D.hooks.screenImage = async () => 'allow'; SB.hooks.screenImage = async () => 'allow'; SB.hooks.classify = async () => null;
  if (!skip) browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] });
});
test.after(async () => { SB.hooks.create = null; SB.hooks.screenImage = null; D.hooks.screenImage = null; SB.hooks.classify = null; G.hooks.generate = null; if (browser) await browser.close(); server.closeAllConnections(); server.close(); });
test.beforeEach(async () => { RL._reset(); await qa.run('DELETE FROM made_book_ai_days'); });

// ---------------------------------------------------------------- SB-2: what the writer is told, and what it keeps
const SETUP = { source: 'ai', kind: 'linear', grade: '2', length: 'short', level: 'growing', about: 'Two ducks look for their pond.' };
const answer = obj => ({ content: [{ type: 'text', text: JSON.stringify(obj) }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 }, model: 'test' });
const DUCKS = { title: 'The Duck Pond', kind: 'linear', cast: [{ name: 'Dot', art: 'goldfish' }, { name: 'Dash', art: 'goldfish' }], pages: [
  { id: 'p1', text: 'Dot and Dash waddle to the pond.', alt: 'Two ducks by a pond.', pic: { world: 'meadow', mood: 'bright', chars: [{ name: 'Dot', pos: 'left' }] } },
  { id: 'p2', text: 'They splash and quack all day.', alt: 'Ducks splashing.', pic: { world: 'meadow', mood: 'bright', chars: [{ name: 'Dash', pos: 'right' }] } },
] };
const ART_REPLY = 'Here is your book about two ducks. The ducks are shown as Goldfish since there is no duck art. Ask me for any changes!';

test('SB-2: a "No pictures" book: the writer hears nothing of pictures or art, keeps none, and its reply has no art talk', async () => {
  const none = SB.systemPrompt({ ...SETUP, pictures: 'none', lang: 'en' });
  assert.match(none, /PICTURES: none/);
  assert.doesNotMatch(none, /CHARACTERS:|WORLDS|closest|"pic": \{|"art": "/, 'no art kit, no art or picture asked for');
  assert.match(none, /"cast": \[\{"name": "\.\.\."\}\]/, 'the cast by name only');
  assert.doesNotMatch(SB.draftMessage({ ...SETUP, pictures: 'none', pics: ['x'] }), /picture/i);
  // the first draft, through the writer stand-in that still sends art and a reply about it
  const calls = [];
  SB.hooks.create = async params => { calls.push(params); return answer({ reply: ART_REPLY, book: DUCKS }); };
  try {
    const id = (await SB.createBook(tia, { ...SETUP, pictures: 'none' })).id;
    const row = async () => await qa.get('SELECT * FROM made_books WHERE id=?', id);
    const r = await SB.writeBook(tia, await row(), { text: '' });
    assert.equal(r.reply, 'Here is your book about two ducks. Ask me for any changes!');
    assert.ok(r.book.pages.every(p => !p.pic && !p.upload), 'no picture on any page');
    assert.ok(r.book.cast.every(c => !c.art), 'no art for anyone');
    assert.doesNotMatch(calls[0].system, /CHARACTERS:|WORLDS|goldfish|picture books/);
    // a change: the book is sent without pictures or art
    await SB.applyBook(tia, id, SB.bookOf(await row()), r.book, {});
    const r2 = await SB.writeBook(tia, await row(), { text: 'Make Dash a little braver.' });
    assert.ok(r2.book);
    const sent = calls.at(-1).messages[0].content;
    assert.doesNotMatch(sent, /"art"|"pic"|"alt"|ownPicture/, 'the book as the writer sees it has no pictures or art');
    assert.doesNotMatch(r2.reply, /art|Goldfish/);
  } finally { SB.hooks.create = null; }
  // the backstop on its own
  assert.equal(SB.picFree('Done! The ducks are drawn as goldfish.'), 'Done!');
  assert.equal(SB.picFree('Dot is a brave duck.'), 'Dot is a brave duck.');
});

test('SB-2: a pictured book drawn from the art packs says a stand-in plainly', () => {
  const own = SB.systemPrompt({ ...SETUP, pictures: 'own', lang: 'en' });
  assert.match(own, /There's no duck picture yet, so I used a goldfish\./);
  assert.match(ILLUSTRATORS.packs.prompt(), /Never mention ids, sprites, packs or how art is matched/);
});

// ---------------------------------------------------------------- SB-1: the setup page
const PNG = paint('Mood: bright pond', { w: 320, h: 240 });
async function open(viewport, { lang = 'en', theme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: theme, ...(viewport.width < 600 ? { isMobile: true, hasTouch: true } : {}) });
  const [name, value] = (await cookieOf(tia.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }, { name: 'theme', value: theme, url: BASE }]);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/library/make?lang=${lang}`);
  return { ctx, page, errors };
}
const picsRow = page => page.evaluate(() => { const rows = [...document.querySelectorAll('#sb-check .sb-sum-row')]; const r = rows[rows.length - 1]; return r ? r.querySelector('dd').textContent.trim() : null; });
const checkReady = page => page.waitForFunction(() => document.querySelector('#sb-check .sb-sum'), null, { timeout: 15e3 });
for (const [viewport, opts] of [[{ width: 390, height: 844 }, { lang: 'en' }], [{ width: 1280, height: 800 }, { lang: 'en' }], [{ width: 1280, height: 800 }, { lang: 'de', theme: 'dark' }], [{ width: 390, height: 844 }, { lang: 'he', theme: 'dark' }]]) {
  test(`SB-1: "No pictures" hides Add pictures, and Check says so (${viewport.width} px, ${opts.lang}, ${opts.theme || 'light'})`, { skip, timeout: 120e3 }, async () => {
    const { ctx, page, errors } = await open(viewport, opts);
    try {
      const sent = [];
      page.on('request', r => { if (/\/api\/library\/make\/(check|start)$/.test(r.url())) sent.push(JSON.parse(r.postData() || '{}').setup); });
      await page.click('[data-g="source"][data-v="ai"]');
      await page.click('[data-g="kind"][data-v="linear"][data-src="ai"]');
      await page.click('[data-step="options"] [data-go="context"]');
      // a picture added while "Oomba paints them"
      await page.setInputFiles('#sb-pic', { name: 'pond.png', mimeType: 'image/png', buffer: PNG });
      await page.locator('#sb-pics li').first().waitFor({ timeout: 20e3 });
      // then "No pictures"
      await page.click('[data-step="context"] [data-go="options"]');
      const noneChip = (await page.locator('[data-g="pictures"][data-v="none"]').textContent()).trim();
      await page.click('[data-g="pictures"][data-v="none"]');
      await page.click('[data-step="options"] [data-go="context"]');
      assert.equal(await page.locator('#sb-pic-btn').isVisible(), false, 'no Add pictures');
      assert.equal(await page.locator('#sb-pic-box').isHidden(), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
      await page.click('[data-step="context"] [data-go="check"]');
      await checkReady(page);
      assert.equal(await picsRow(page), noneChip, 'Check says the "No pictures" chip\'s own words');
      assert.notEqual(noneChip, '');
      assert.deepEqual(sent.at(-1).pics, [], 'the picture added before is not sent');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
      // back to "Oomba paints them": Add pictures and the picture come back
      // (the Your pictures row's Edit goes to the choices, where "No pictures" was picked)
      await page.click('#sb-check .sb-sum-row:last-child [data-go="options"]');
      await page.click('[data-g="pictures"][data-v="ai"]');
      await page.click('[data-step="options"] [data-go="context"]');
      assert.equal(await page.locator('#sb-pic-btn').isVisible(), true, 'Add pictures is back');
      assert.equal(await page.locator('#sb-pics li').count(), 1, 'with the picture added before');
      await page.click('[data-step="context"] [data-go="check"]');
      await checkReady(page);
      assert.notEqual(await picsRow(page), noneChip);
      assert.equal(sent.at(-1).pics.length, 1);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}
