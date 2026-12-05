// The chat's diagram card in a real browser (public/js/companion-diagram.js; docs/decisions.md "Chat: makeDiagram (4 Dec
// 2026)"): a teacher asks Oomba for a bar model; the card shows the drawing with its alt text and three downloads, each a
// real file: a PNG, an SVG with the site's font and its alt as its title, and a one-slide PowerPoint with the picture.
// Nothing sideways on a phone; no console errors (the CSP included). DIA_SHOTS=<dir> saves a screenshot. Skipped with no
// Chromium. The slides card too (public/js/companion-deck.js; docs/decisions.md "Chat: makeDeck (4 Dec 2026)"): its first
// slides drawn, Open, Edit, a real PowerPoint file and Open in Hub's Show on my screen.
import './_setup.js';
process.env.BRB_DATA_DIR = (await import('node:os')).tmpdir() + '/brb-diagram-browser-' + process.pid;
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const MD = await import('../../server/services/make-diagram.js');
const CO = await import('../../server/services/companion.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }

// The card's parts through locators (see the note where it is used): $eval / $$eval as on a handle.
const cardOf = (page, kind) => {
  const loc = page.locator(`.oc-made[data-made="${kind}"]`).last();
  return {
    $eval: (sel, fn) => loc.locator(sel).first().evaluate(fn),
    $$eval: (sel, fn) => loc.locator(sel).evaluateAll(fn),
    getAttribute: name => loc.getAttribute(name),
    screenshot: o => loc.screenshot(o),
  };
};

test('a teacher asks for a bar model: the card, its alt, and PNG, SVG and PowerPoint downloads', async t => {
  if (!pw) return t.skip('needs Playwright');
  let browser; try { browser = await launch(); } catch { return t.skip('no Chromium'); }
  const boss = await auth.createUser({ username: 'DiaBrBoss', password: 'a-long-password-1', role: 'admin' });
  const oak = (await S.createSchool(boss, { name: 'Diagram Browser Oak' })).school;
  const teacher = await auth.getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Bea Bars', role: 'teacher' })).user.id);
  await S.createClass(boss, oak.id, { name: '5B', grade: '5', teacherId: teacher.id });
  config.manipulativesUsers = [...(config.manipulativesUsers || []), teacher.username.toLowerCase()];
  let n = 0;
  CO.hooks.create = async params => {
    const base0 = { model: params.model, usage: { input_tokens: 5, output_tokens: 5 } };
    if (n++) return { ...base0, stop_reason: 'end_turn', content: [{ type: 'text', text: 'Here is a bar model for 3/4 of 24.' }] };
    return { ...base0, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu1', name: 'makeDiagram', input: MD.KINDS.bars.example }] };
  };
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = ''; await auth.startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, teacher.id);
  const [name, value] = cookie.split('=');
  try {
    for (const viewport of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
      n = 0;
      const ctx = await browser.newContext({ acceptDownloads: true, viewport });
      await ctx.addCookies([{ name, value, url: base }]);
      const page = await ctx.newPage();
      const problems = [];
      page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
      page.on('pageerror', e => problems.push(String(e)));
      await page.goto(`${base}/teach`);
      await page.click('#oc-bubble');
      await page.waitForSelector('#oc-in', { state: 'visible' });
      await page.fill('#oc-in', 'A bar model for 3/4 of 24');
      await page.click('#oc-send');
      await page.waitForSelector('.oc-made[data-made="diagram"]', { timeout: 30000 });
      // A locator, not a handle: the chat may draw its turns again once the answer is saved (on Postgres, after the
      // card first shows), and a handle to the first drawing measures 0 x 0.
      const card = cardOf(page, 'diagram');
      assert.match(await card.$eval('h4', h => h.textContent), /3\/4 of 24/);
      assert.match(await card.$eval('figure', f => f.getAttribute('aria-label')), /A bar for 24 in 4 parts: 6, 6, 6 and unknown/);
      assert.equal(await card.$eval('figure', f => f.getAttribute('role')), 'img');
      const box = await card.$eval('figure svg', s => { const b = s.getBoundingClientRect(); return { w: b.width, h: b.height }; });
      assert.ok(box.w > 150 && box.h > 30, `the drawing shows (${JSON.stringify(box)})`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${viewport.width}: no sideways scroll`);
      if (process.env.DIA_SHOTS) await card.screenshot({ path: `${process.env.DIA_SHOTS}/diagram-card-${viewport.width}.png` });
      if (viewport.width > 400) {
        const get = async kind => {
          const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), card.$eval(`[data-oc-dia="${kind}"]`, b => b.click())]);
          return { file: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) };
        };
        const png = await get('png');
        assert.equal(png.file, '3 4 of 24.png');
        assert.equal(png.bytes.subarray(1, 4).toString(), 'PNG');
        assert.ok(png.bytes.length > 3000, 'a real picture');
        const svg = await get('svg');
        assert.equal(svg.file, '3 4 of 24.svg');
        const text = svg.bytes.toString();
        assert.match(text, /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
        assert.match(text, /<title>3\/4 of 24\. A bar for 24/);
        assert.match(text, /@font-face\{font-family:B;src:url\(data:font\/woff2;base64,/);
        assert.doesNotMatch(text, /aria-hidden/);
        const pptx = await get('pptx');
        assert.equal(pptx.file, '3 4 of 24.pptx');
        const zip = await JSZip.loadAsync(pptx.bytes);
        const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f));
        assert.equal(slides.length, 1, 'one slide, no title slide');
        const xml = await zip.file(slides[0]).async('string');
        assert.match(xml, /3\/4 of 24/); assert.match(xml, /<p:pic>/); assert.match(xml, /descr="3\/4 of 24\. A bar for 24/);
      }
      assert.deepEqual(problems.filter(p => !/favicon/.test(p)), [], 'no errors and nothing the CSP refused');
      await ctx.close();
    }
  } finally {
    CO.hooks.create = null; await browser.close(); server.close();
  }
});

test('a teacher asks for a PowerPoint: the slides card, its slides, a real PowerPoint file and Open in Hub', async t => {
  if (!pw) return t.skip('needs Playwright');
  let browser; try { browser = await launch(); } catch { return t.skip('no Chromium'); }
  const { FRACTIONS: deck } = await import('./_deck-fixture.js');
  const boss = await auth.createUser({ username: 'DeckBrBoss', password: 'a-long-password-1', role: 'admin' });
  const oak = (await S.createSchool(boss, { name: 'Deck Browser Oak' })).school;
  const teacher = await auth.getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Sid Slides', role: 'teacher' })).user.id);
  await S.createClass(boss, oak.id, { name: '5S', grade: '5', teacherId: teacher.id });
  config.manipulativesUsers = [...(config.manipulativesUsers || []), teacher.username.toLowerCase()];
  // the class's Hub, with its windows (HUB_WINDOWS): Show on my screen opens the slideshow in one
  const prev = { homeroom: config.homeroom, homeroomUsers: config.homeroomUsers, hubWindows: config.hubWindows, hubWindowsUsers: config.hubWindowsUsers };
  Object.assign(config, { homeroom: true, homeroomUsers: [...(config.homeroomUsers || []), teacher.username.toLowerCase()], hubWindows: true, hubWindowsUsers: [teacher.username.toLowerCase()] });
  let n = 0;
  CO.hooks.create = async params => {
    const base0 = { model: params.model, usage: { input_tokens: 5, output_tokens: 5 } };
    if (n++) return { ...base0, stop_reason: 'end_turn', content: [{ type: 'text', text: 'Here are slides on multiplying fractions.' }] };
    return { ...base0, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu1', name: 'makeDeck', input: deck }] };
  };
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = ''; await auth.startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, teacher.id);
  const [name, value] = cookie.split('=');
  try {
    for (const viewport of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
      n = 0;
      const ctx = await browser.newContext({ acceptDownloads: true, viewport });
      await ctx.addCookies([{ name, value, url: base }]);
      const page = await ctx.newPage();
      const problems = [];
      page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
      page.on('pageerror', e => problems.push(String(e)));
      await page.goto(`${base}/teach`);
      await page.click('#oc-bubble');
      await page.waitForSelector('#oc-in', { state: 'visible' });
      await page.fill('#oc-in', 'Build me a PowerPoint for multiplying fractions. A step by step guide for this.');
      await page.click('#oc-send');
      await page.waitForSelector('.oc-made[data-made="deck"]', { timeout: 30000 });
      // A locator, not a handle: the chat may draw its turns again once the answer is saved (on Postgres, after the
      // card first shows), and a handle to the first drawing measures 0 x 0.
      const card = cardOf(page, 'deck');
      assert.match(await card.$eval('h4', h => h.textContent), /Multiplying fractions/);
      assert.match(await card.$eval('.oc-hsub', h => h.textContent), /Made and checked: 9 slides/);
      assert.equal(await card.$$eval('.oc-deck-strip .tds', x => x.length), 8);
      assert.match(await card.$eval('.oc-deck-more', x => x.textContent), /\+1 more/);
      const box = await card.$eval('.oc-deck-strip .tds', s => { const b = s.getBoundingClientRect(); return { w: b.width, h: b.height }; });
      assert.ok(box.w > 120 && Math.abs(box.w / box.h - 16 / 9) < 0.05, `a 16:9 slide shows (${JSON.stringify(box)})`);
      assert.equal(await card.$eval('.oc-deck-strip .tds-svg svg', s => s.getBoundingClientRect().width > 20), true, 'the diagram slide drawn');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, `${viewport.width}: no sideways scroll`);
      const id = await card.getAttribute('data-id');
      assert.equal(await card.$eval('a.btn-primary', a => a.getAttribute('href')), `/decks/${id}`);
      if (process.env.DIA_SHOTS) await card.screenshot({ path: `${process.env.DIA_SHOTS}/deck-card-${viewport.width}.png` });
      if (viewport.width > 400) {
        const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), card.$eval('[data-oc-deck="pptx"]', b => b.click())]);
        assert.equal(d.suggestedFilename(), 'Multiplying fractions.pptx');
        const zip = await JSZip.loadAsync(fs.readFileSync(await d.path()));
        const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f));
        assert.equal(slides.length, 9, 'the title slide and the eight after it');
        // Open in Hub: Show on my screen, in this teacher's class
        await card.$eval('[data-hub="toggle"]', b => b.click());
        const go = await page.waitForSelector('.oc-hubc[data-kind="deck"][data-how="show"]', { timeout: 10000 });
        assert.equal(await go.getAttribute('data-id'), id);
        // Show on my screen: the class's Hub opens the slideshow in a Hub window
        await go.click();
        await page.waitForSelector(`iframe[src="/decks/${id}?in=hr"]`, { timeout: 30000 });
        assert.match(page.url(), /\/class\/[^/?]+\/hub$/, 'in the class\'s Hub, the address forgets ?use=');
      }
      assert.deepEqual(problems.filter(p => !/favicon/.test(p)), [], 'no errors and nothing the CSP refused');
      await ctx.close();
    }
  } finally {
    Object.assign(config, prev);
    CO.hooks.create = null; await browser.close(); server.close();
  }
});
