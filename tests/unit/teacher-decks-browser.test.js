// Teacher decks in a real browser (docs/decisions.md "Teacher decks (4 Dec 2026)"): every layout filled to its limits
// still fits its slide (on a laptop and a phone, as a thumbnail and full size); the slideshow moves with the keys; the
// editor saves what is typed, adds a slide and lists a problem; Download as PowerPoint makes a file with one slide per
// deck slide; nothing breaks the page's CSP. Skipped with no Chromium. SHOTS=<dir> keeps screenshots.
import './_setup.js';
process.env.BRB_DATA_DIR = (await import('node:os')).tmpdir() + '/brb-tdeck-browser-' + process.pid;
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import JSZip from 'jszip';

const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const TD = await import('../../server/services/teacher-decks.js');
const DF = await import('../../server/services/deck-format.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
const SHOTS = process.env.SHOTS || '';

/** Words up to n characters (real words wrap as a teacher's do; one long run of x would not). */
const fill = (n, seed = 'multiply the numerators then the denominators and simplify') => {
  let s = ''; let i = 0; const w = seed.split(' ');
  while (s.length < n) s += (s ? ' ' : '') + w[i++ % w.length];
  return s.slice(0, n).trim();
};
/** Every layout at its limits: the longest fields, the most items, each item as long as it may be. */
function fullest() {
  const slides = DF.LAYOUT_IDS.map(layout => {
    const L = DF.LAYOUTS[layout], s = { layout };
    for (const [k, max] of Object.entries(L.fields)) s[k] = fill(max);
    for (const [k, [, max, each]] of Object.entries(L.lists || {})) s[k] = Array.from({ length: max }, (_, i) => fill(each, `${i + 1} times three fourths equals the product written in lowest terms`));
    if (L.words) s.words = Array.from({ length: L.words[1] }, () => ({ word: fill(L.words[2], 'denominator numerator'), means: fill(L.words[3]) }));
    if (layout === 'diagram') s.diagram = DF.blankSlide('diagram').diagram;
    s.notes = 'Read it aloud.';
    return s;
  });
  return { title: fill(DF.MAX_TITLE), slides };
}

test('a teacher\'s slides: they fit at their limits, present, edit, and download as PowerPoint', async t => {
  if (!pw) return t.skip('needs Playwright');
  let browser; try { browser = await launch(); } catch { return t.skip('no Chromium'); }
  const boss = await auth.createUser({ username: 'TDeckBoss', password: 'a-long-password-1', role: 'admin' });
  const school = (await S.createSchool(boss, { name: 'Slides School' })).school;
  const teacher = await auth.createUser({ username: 'TDeckTeach', password: 'a-long-password-1', displayName: 'Ms Slides' });
  await S.addMember(boss, school.id, teacher.id, 'teacher');
  const full = await TD.createDeck(teacher, fullest());
  const server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = ''; await auth.startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, teacher.id);
  const [name, value] = cookie.split('=');
  const problems = [];
  const watch = page => { page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); }); page.on('pageerror', e => problems.push(String(e))); };
  // Everything inside each shown slide stays inside it (nothing spills past its box or off its edge).
  const spills = page => page.evaluate(() => {
    const out = [];
    for (const s of document.querySelectorAll('.tds')) {
      if (!s.offsetParent) continue;
      const box = s.getBoundingClientRect();
      for (const el of s.querySelectorAll('.tds-in *')) {
        const r = el.getBoundingClientRect();
        if (!r.width && !r.height) continue;
        if (r.bottom > box.bottom + 1 || r.right > box.right + 1 || r.left < box.left - 1 || r.top < box.top - 1) out.push(`${s.className.split(' ')[1]}${s.closest('.tde-mini') ? ' (thumbnail)' : ''}: <${el.tagName.toLowerCase()} class="${el.className}"> spills ${['bottom', 'right', 'left', 'top'].filter((k, j) => [r.bottom > box.bottom + 1, r.right > box.right + 1, r.left < box.left - 1, r.top < box.top - 1][j]).join(' ')} (box ${Math.round(box.width)}x${Math.round(box.height)}, font ${getComputedStyle(el).fontSize})`);
      }
      const inner = s.querySelector('.tds-in');
      if (inner.scrollHeight > inner.clientHeight + 1) out.push(`${s.className.split(' ')[1]}: its content is ${inner.scrollHeight - inner.clientHeight}px taller than the slide`);
    }
    return out;
  });
  try {
    for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true });
      await ctx.addCookies([{ name, value, url: base }]);
      const page = await ctx.newPage(); watch(page);
      // the slideshow: each slide in turn with the arrow key, full size
      await page.goto(`${base}/decks/${full.id}`);
      const spilt = [];
      for (let i = 0; i < DF.LAYOUT_IDS.length; i++) {
        assert.equal(await page.locator('#tdp-count').textContent(), `Slide ${i + 1} of ${DF.LAYOUT_IDS.length}`);
        spilt.push(...(await spills(page)).map(x => `${vp.width}px, slide ${i + 1}: ${x}`));
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/show-${vp.width}-${i + 1}-${DF.LAYOUT_IDS[i]}.png` });
        await page.keyboard.press('ArrowRight');
      }
      assert.deepEqual(spilt, [], 'every layout fits at its limits');
      assert.match(page.url(), new RegExp(`#${DF.LAYOUT_IDS.length}$`), 'the place is in the address');
      await page.keyboard.press('Home');
      assert.equal(await page.locator('#tdp-count').textContent(), `Slide 1 of ${DF.LAYOUT_IDS.length}`);
      // the editor: every thumbnail and the preview fit too
      await page.goto(`${base}/decks/${full.id}/edit`);
      await page.waitForSelector('.tde-pick');
      assert.deepEqual(await page.evaluate(() => { document.querySelectorAll('.tde-mini .tds').forEach(x => { x.style.outline = '0'; }); return null; }), null);
      assert.deepEqual(await spills(page), [], `${vp.width}px: the editor's thumbnails and preview fit`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/edit-${vp.width}.png`, fullPage: true });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      assert.ok(over <= 1, `${vp.width}px: no sideways scroll (${over}px)`);
      await ctx.close();
    }

    // Make slides from Teaching tools, then edit: the title saves, a slide is added, a problem is listed
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
    await ctx.addCookies([{ name, value, url: base }]);
    const page = await ctx.newPage(); watch(page);
    await page.goto(`${base}/tools`);
    await page.click('[data-tool="slides"] .tls-go');
    await page.waitForURL(/\/decks\/\w+\/edit$/);
    const id = page.url().split('/').at(-2);
    await page.fill('#tde-title', 'Multiplying fractions');
    await page.fill('#tdf-title', 'Multiplying fractions');
    await page.waitForFunction(() => document.getElementById('tde-save').textContent === 'Saved');
    assert.equal((await TD.deckOf(teacher, id)).deck.title, 'Multiplying fractions');
    await page.click('#tde-addwrap summary');
    await page.click('#tde-add [data-layout="example"]');
    await page.waitForFunction(() => document.querySelectorAll('.tde-pick').length === 2);
    assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tdf-title', 'the new slide\'s first field has focus');
    await page.waitForFunction(() => document.getElementById('tde-save').textContent === 'Saved');
    // an example with no problem yet: listed, and its number marked
    assert.match(await page.locator('#tde-problems').textContent(), /Slide 2, Problem: This is empty/);
    assert.equal(await page.locator('.tde-thumb.tde-bad').count(), 1);
    await page.fill('#tdf-problem', '2/3 × 3/4');
    await page.fill('#tdf-steps', '2 × 3 = 6\n3 × 4 = 12\n6/12 = 1/2');
    await page.waitForFunction(() => document.getElementById('tde-problems').hidden);
    assert.deepEqual((await TD.deckOf(teacher, id)).deck.slides[1].steps, ['2 × 3 = 6', '3 × 4 = 12', '6/12 = 1/2']);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/edit-new.png`, fullPage: true });
    // Download as PowerPoint: one slide per deck slide (the leading title slide is the file's own)
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60e3 }), page.click('#deck-pptx')]);
    const zip = await JSZip.loadAsync(fs.readFileSync(await download.path()));
    const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    assert.equal(slides.length, 2);
    assert.equal(download.suggestedFilename(), 'Multiplying fractions.pptx');
    // Delete slide asks in the site's own box (never the browser's confirm()): Cancel keeps it, Delete removes it
    await page.click('#tde-del');
    await page.locator('dialog [data-ob="cancel"]').click();
    assert.equal(await page.locator('.tde-pick').count(), 2);
    await page.click('#tde-del');
    await page.locator('dialog [data-ob="ok"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.tde-pick').length === 1);
    await page.waitForFunction(() => document.getElementById('tde-save').textContent === 'Saved');
    assert.equal((await TD.deckOf(teacher, id)).deck.slides.length, 1);
    await ctx.close();
    assert.deepEqual(problems, [], 'no errors on the page (CSP included)');
  } finally {
    await browser.close();
    server.close();
  }
});
