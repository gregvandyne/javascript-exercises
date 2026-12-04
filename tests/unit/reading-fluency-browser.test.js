// Reading fluency in a real browser (public/js/reading-fluency.js; docs/decisions.md "Reading fluency (2 Dec 2026)"),
// with a fake microphone and a fake speech model (globalThis.__rfTest, set before the page loads):
//   - the teacher adds a passage from a .txt file (only its text is kept) and sees that a scanned PDF has no text;
//   - hands over: the student's screen covers the page (the site's bar and menus are out of reach), Start, Recording,
//     Done; the teacher continues to the review: the numbers, the marks, "What was heard" (not saved);
//   - a tap on a word marks an error and recomputes the numbers; Save corrections keeps them;
//   - switching the scale re-expresses the level without reading again;
//   - no request ever carries the sound, and nothing is written to IndexedDB, localStorage or sessionStorage.
// On a laptop and a phone: no console errors, no sideways scroll.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.readingFluency = true;
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const RF = await import('../../server/services/reading-fluency.js');

const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1243/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
let chromium = null, devices = {}; try { ({ chromium, devices } = await import('playwright-core')); } catch { /* not installed */ }
/** Set RF_SHOTS to a folder to save screenshots of the credit, the review and the history (to look at the wording). */
const SHOTS = process.env.RF_SHOTS || '';
const skip = !chromium || (!exe && !process.env.PLAYWRIGHT_BROWSERS_PATH) ? 'needs Chromium' : false;

const boss = await createUser({ username: 'RfBrowserBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Fluency Browser School' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Tia Reader', role: 'teacher' })).user.id);
const cls = (await S.createClass(boss, oak.id, { name: 'Room 3', grade: '3', teacherId: teacher.id })).class;
const pupil = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Mia Lopez' })).user.id);
await S.addToClass(boss, cls.id, pupil.id);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const PASSAGE = 'Sam and Pam went to camp. They saw a big brown bear by the lake.';
// A PDF with a page and no text on it (a scan has only a picture): pdf.js finds nothing to read.
const EMPTY_PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n';

/** Runs in the page before its scripts: a microphone that "records" 6 s of tone, a speech model that "hears" the
 *  passage with "went" skipped. Both note what they were given, so the test can see the sound went nowhere else. */
function fakes() {
  const log = { micOpened: 0, transcribed: 0, samplesLength: 0 };
  globalThis.__rfLog = log;
  globalThis.__rfTest = {
    mic: { open: async () => { log.micOpened++; return { start() {}, stop: async () => { const s = new Float32Array(16000 * 6); for (let i = 16000; i < 16000 * 5; i++) s[i] = Math.sin(i / 7) * 0.3; return { samples: s, sampleRate: 16000 }; }, close() {} }; } },
    transcriber: {
      load: async () => {},
      transcribe: async samples => {
        log.transcribed++; log.samplesLength = samples.length;
        const said = 'Sam and Pam to camp they saw a big brown bear by the lake'.split(' ');
        return { text: said.join(' '), words: said.map((w, i) => ({ text: w, start: 1 + i * 0.3, end: 1.25 + i * 0.3 })) };
      },
    },
  };
}

test('reading fluency in the browser: passage, handover, review, corrections, scale; no sound sent or stored', { skip, timeout: 120e3 }, async () => {
  const server = createApp().listen(0); server.keepAliveTimeout = 0;
  await new Promise(r => server.once('listening', r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: exe });
  const dir = fs.mkdtempSync('/tmp/rf-browser-');
  try {
    for (const [label, opts] of [['laptop', { viewport: { width: 1280, height: 860 } }], ['phone', devices['iPhone 13'] ? { ...devices['iPhone 13'], defaultBrowserType: undefined } : { viewport: { width: 390, height: 844 } }]]) {
      const ctx = await browser.newContext({ ...opts, baseURL: base });
      const [name, value] = (await cookieOf(teacher.id)).split('=');
      await ctx.addCookies([{ name, value, url: base }]);
      await ctx.addInitScript(fakes);
      const page = await ctx.newPage();
      const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      const sent = []; page.on('request', r => { if (r.method() !== 'GET') sent.push({ url: r.url(), type: r.headers()['content-type'] || '', body: r.postData() || '' }); });
      await page.goto(`/teach/reading-fluency?class=${cls.id}&student=${pupil.id}`);
      await page.waitForSelector('#rf-class');
      assert.equal(await page.inputValue('#rf-class'), cls.id); assert.equal(await page.inputValue('#rf-student'), pupil.id);

      // a passage from a .txt file; a scanned PDF is refused in words
      await page.click('#rf-add');
      const txt = `${dir}/Bears at camp.txt`; fs.writeFileSync(txt, `${PASSAGE}\r\n`);
      const pdf = `${dir}/scan.pdf`; fs.writeFileSync(pdf, EMPTY_PDF);
      await page.setInputFiles('#rf-file', pdf);
      await page.waitForFunction(() => /scan/i.test(document.getElementById('rf-file-msg').textContent));
      await page.setInputFiles('#rf-file', txt);
      await page.waitForFunction(() => document.getElementById('rf-text').value.includes('brown bear'));
      assert.equal(await page.inputValue('#rf-title'), 'Bears at camp');
      assert.match(await page.textContent('#rf-count'), /15 words.*paper copy/);
      await page.click('#rf-save');
      await page.waitForSelector('.rf-passage-card');
      const stored = await qa.get('SELECT * FROM reading_passages WHERE owner_id=? ORDER BY created_at DESC', teacher.id);
      assert.equal(stored.body, PASSAGE); assert.equal(stored.source, 'text');

      // hand over: the student's screens cover everything
      await page.click('#rf-go');
      await page.waitForSelector('#rf-start');
      const bar = await page.$('header.topbar');
      if (bar) assert.equal(await bar.evaluate(el => el.closest('[inert]') !== null || el.hasAttribute('inert')), true, 'the site\'s bar is out of reach');
      await page.click('#rf-start');
      await page.waitForSelector('#rf-done');
      assert.match(await page.textContent('.rf-stage'), /Recording/);
      // the passage is on the student's screen to read from, with Done in view
      assert.equal((await page.textContent('.rf-read-title')).trim(), 'Bears at camp');
      assert.equal((await page.textContent('#rf-read')).replace(/\s+/g, ' ').trim(), PASSAGE.replace(/\s+/g, ' ').trim());
      assert.equal(await page.isVisible('#rf-done'), true);
      await page.click('#rf-done');
      await page.waitForSelector('#rf-continue');
      await page.click('#rf-continue');
      await page.waitForSelector('.rf-review');
      assert.equal(await page.evaluate(() => document.querySelectorAll('[inert]').length), 0, 'the page is back');

      // the review: "went" skipped, so 14 of 15 correct
      const tiles = await page.textContent('.rf-tiles');
      assert.match(tiles, /93%/); assert.match(tiles, /Instructional/);
      assert.equal(await page.getAttribute('.rf-w[data-w="3"]', 'aria-pressed'), 'true', '"went" marked');
      assert.match(await page.textContent('.rf-heard'), /not saved/);
      assert.match(await page.textContent('.rf-ai-off'), /^AI marking is unavailable: AI isn't set up here\. The rate, words correct per minute and accuracy come from/, 'no AI here: said so (a passage not levelled yet: no level either)');
      // a tap marks "big" an error: 13 of 15
      await page.click('.rf-w[data-w="9"]');
      assert.match(await page.textContent('.rf-tiles'), /87%/);
      assert.match(await page.textContent('.rf-tiles'), /Frustration/);
      await page.click('#rf-save-marks');
      await page.waitForFunction(() => document.getElementById('rf-save-marks').disabled);
      const row = await qa.get('SELECT * FROM reading_fluency WHERE student_id=? ORDER BY read_at DESC', pupil.id);
      assert.equal(row.marked_by, 'teacher'); assert.equal(JSON.parse(row.marks).length, 2);

      // the fake mic's 6 s went to the transcriber, once (the page keeps no copy: checked below, nothing sent or stored)
      const log = await page.evaluate(() => globalThis.__rfLog);
      assert.equal(log.transcribed, 1); assert.equal(log.samplesLength, 16000 * 6);

      // the scale: a level from a passage level, re-expressed without reading again
      RF.hooks.create = null;
      await qa.run('UPDATE reading_fluency SET passage_levels=? WHERE id=?', JSON.stringify({ grade: 3, fp: 'N', lexile: '600L', atos: 3, dra: 30 }), row.id);
      await page.reload(); await page.waitForSelector('#rf-history .rf-table');
      await page.click('[data-open]');
      await page.waitForSelector('.rf-review .rf-level-v');
      const fp = await page.textContent('.rf-level-v');
      await page.selectOption('#rf-scale', 'lexile');
      await page.waitForFunction(v => document.querySelector('.rf-level-v') && document.querySelector('.rf-level-v').textContent !== v, fp);
      assert.match(await page.textContent('.rf-level-v'), /600L/);
      assert.equal(await RF.scaleOf(teacher), 'lexile');
      await page.selectOption('#rf-scale', 'fp');
      await page.waitForFunction(() => /(^|\s)N(\s|$)/.test(document.querySelector('.rf-level-v').textContent));
      assert.match(await page.textContent('.rf-levels'), /estimate/i);
      assert.match(await page.textContent('.rf-levels'), /This reading: (Reads N easily: at least N|About N: |Below N: )/, 'what this reading says, beside the level from all of them');

      // no sound anywhere: requests carry words and numbers only
      for (const r of sent) {
        assert.ok(!/audio|octet-stream|multipart/.test(r.type), `${r.url}: ${r.type}`);
        assert.ok(r.body.length < 8000, `${r.url}: ${r.body.length} bytes`);
        assert.ok(!/samples|audio|Float32|RIFF|data:audio/i.test(r.body), r.url);
      }
      const saved = sent.find(r => /\/api\/reading-fluency\/readings$/.test(r.url));
      assert.deepEqual(Object.keys(JSON.parse(saved.body)).sort(), ['classId', 'passageId', 'seconds', 'studentId', 'transcript']);
      const stores = await page.evaluate(async () => ({ idb: indexedDB.databases ? (await indexedDB.databases()).map(d => d.name) : [], local: Object.keys(localStorage), session: Object.keys(sessionStorage), caches: 'caches' in self ? await caches.keys() : [] }));
      assert.deepEqual(stores.idb, [], 'no IndexedDB'); assert.ok(!stores.local.some(k => /rf|fluency|audio/i.test(k)), String(stores.local));
      assert.deepEqual(stores.session.filter(k => /rf|fluency|audio/i.test(k)), []);
      assert.deepEqual(stores.caches, [], 'no Cache API entries (the fake model downloads nothing)');

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `${label}: no sideways scroll`);
      assert.deepEqual(errors, [], `${label}: console errors`);
      // the next pass starts from no readings and the default scale
      await qa.run('DELETE FROM reading_fluency'); await RF.setScale(teacher, 'fp');
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('nothing heard: no score and nothing saved, "couldn\'t hear" with Try again; on a phone the readings table fits', { skip, timeout: 120e3 }, async () => {
  const server = createApp().listen(0); server.keepAliveTimeout = 0;
  await new Promise(r => server.once('listening', r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: exe });
  const p = (await RF.addPassage(teacher, { title: 'A rather long passage title about bears at camp', text: PASSAGE, source: 'typed' })).passage;
  try {
    // a laptop, and a speech model that hears nothing (a silent room, a broken microphone)
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, baseURL: base });
    const [name, value] = (await cookieOf(teacher.id)).split('=');
    await ctx.addCookies([{ name, value, url: base }]);
    await ctx.addInitScript(fakes);
    await ctx.addInitScript(() => { globalThis.__rfTest.transcriber.transcribe = async () => ({ text: ' you', words: [{ text: 'you', start: 2, end: 2.2 }] }); });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    const posts = []; page.on('request', r => { if (r.method() === 'POST' && /\/readings$/.test(r.url())) posts.push(r.url()); });
    await page.goto(`/teach/reading-fluency?class=${cls.id}&student=${pupil.id}`);
    await page.waitForSelector('#rf-passage');
    await page.selectOption('#rf-passage', p.id);
    await page.click('#rf-go'); await page.click('#rf-start'); await page.click('#rf-done');
    await page.click('#rf-continue');
    await page.waitForSelector('#rf-again');
    assert.match(await page.textContent('.rf-stage'), /Oomba couldn't hear the reading\.[\s\S]*Check the microphone and try again\./);
    assert.equal(posts.length, 0, 'nothing sent to be scored');
    assert.equal((await qa.get('SELECT COUNT(*) n FROM reading_fluency WHERE student_id=?', pupil.id)).n, 0, 'nothing saved');
    await page.click('#rf-again');
    await page.waitForSelector('#rf-start');
    await page.click('#rf-back');
    await page.waitForSelector('#rf-go');
    assert.equal(await page.evaluate(() => document.querySelectorAll('[inert]').length), 0, 'the page is back');
    assert.deepEqual(errors, []);
    await ctx.close();

    // a phone with a few readings: the table stacks, nothing scrolls sideways, the privacy line clears the tab bar
    for (let i = 0; i < 3; i++) await RF.saveReading(teacher, { classId: cls.id, studentId: pupil.id, passageId: p.id, seconds: 8, transcript: PASSAGE.split(' ').map((w, k) => ({ text: w, start: 1 + k * 0.4, end: 1.3 + k * 0.4 })) });
    const ph = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL: base });
    await ph.addCookies([{ name, value, url: base }]);
    const pp = await ph.newPage();
    await pp.goto(`/teach/reading-fluency?class=${cls.id}&student=${pupil.id}`);
    await pp.waitForSelector('#rf-history .rf-table');
    await pp.selectOption('#rf-passage', p.id);
    assert.equal(await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `no sideways scroll (${await pp.evaluate(() => document.documentElement.scrollWidth)})`);
    const open = await pp.locator('#rf-history [data-open]').first().boundingBox();
    assert.ok(open.x >= 0 && open.x + open.width <= 390, `Open on the screen (${JSON.stringify(open)})`);
    // each number keeps its label (the header row is for screen readers only here)
    assert.deepEqual(await pp.$$eval('#rf-history .rf-table tbody tr:first-child td[data-label]', tds => tds.map(td => getComputedStyle(td, '::before').content)), ['"Words correct per minute"', '"Accuracy"', '"Level (Guided Reading (F&P))"']);
    const priv = pp.locator('.rf-setup p.small.muted').last();
    await priv.scrollIntoViewIfNeeded();
    const pb = await priv.boundingBox(), tab = await pp.evaluate(() => { const t = document.querySelector('.tabbar'); return t && getComputedStyle(t).display !== 'none' ? t.getBoundingClientRect().top : 844; });
    assert.ok(pb.y + pb.height <= tab, `the privacy line above the tab bar (${Math.round(pb.y + pb.height)} vs ${Math.round(tab)})`);
    await ph.close();
  } finally { await qa.run('DELETE FROM reading_fluency'); await browser.close(); server.close(); }
});

test('starters, passages by level and Try next: laptop and 390 px (docs/decisions.md "Reading fluency: starter passages, Try next, passages by level")', { skip, timeout: 180e3 }, async () => {
  const ST = await import('../../server/services/reading-fluency-starters.js');
  const C = await import('../../public/js/reading-fluency-core.js');
  const starter = ST.currentStarters().find(s => s.levels.fp === 'N');
  const server = createApp().listen(0); server.keepAliveTimeout = 0;
  await new Promise(r => server.once('listening', r));
  const base = `http://localhost:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: exe });
  await qa.run('DELETE FROM reading_fluency'); await RF.setScale(teacher, 'fp');
  await RF.addPassage(teacher, { title: 'Our own, not levelled', text: PASSAGE, source: 'typed' });
  try {
    for (const [label, opts] of [['laptop', { viewport: { width: 1280, height: 860 } }], ['phone', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }]]) {
      const ctx = await browser.newContext({ ...opts, baseURL: base });
      const [name, value] = (await cookieOf(teacher.id)).split('=');
      await ctx.addCookies([{ name, value, url: base }]);
      await ctx.addInitScript(fakes);
      // the fake speech model reads whatever passage the test says, every word right, quickly
      await ctx.addInitScript(() => { globalThis.__rfTest.transcriber.transcribe = async () => { const w = globalThis.__rfWords || []; return { text: w.join(' '), words: w.map((x, i) => ({ text: x, start: 0.2 + i * 0.25, end: 0.4 + i * 0.25 })) }; }; });
      const page = await ctx.newPage();
      const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
      const noSideways = async where => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, `${label}, ${where}: no sideways scroll (${await page.evaluate(() => document.documentElement.scrollWidth)})`);
      /** A screenshot of one part of the page (RF_SHOTS), the site's bar out of the way. */
      const shot = async (sel, name) => {
        await page.evaluate(() => document.querySelectorAll('body *').forEach(el => { const p = getComputedStyle(el).position; if ((p === 'sticky' || p === 'fixed') && !el.closest('#rf-app')) el.style.visibility = 'hidden'; }));
        await page.locator(sel).screenshot({ path: `${SHOTS}/${name}.png` });
      };
      await page.goto(`/teach/reading-fluency?class=${cls.id}&student=${pupil.id}`);

      // no readings yet: the starting level from the class's grade (3), and a starter picked there
      await page.waitForSelector('#rf-suggest .rf-suggest');
      assert.match(await page.textContent('#rf-suggest'), /No readings yet\. Starting level for grade 3/);
      const picked = await page.inputValue('#rf-passage');
      assert.ok(ST.starterById(picked), `a starter is picked (${picked})`);
      // the list: grouped by level on the scale, easiest first, the teacher's passage (not levelled) last
      const groups = await page.$$eval('#rf-passage optgroup', gs => gs.map(g => g.label));
      assert.match(groups[0], /^Guided Reading \(F&P\): A/);
      assert.ok(groups.indexOf(groups.find(g => /: N/.test(g))) < groups.indexOf(groups.find(g => /: Q/.test(g))), groups.join(' | '));
      assert.equal(groups.at(-1), 'Not leveled yet');
      assert.ok(await page.$eval('#rf-passage', s => [...s.options].some(o => / · Starter$/.test(o.textContent))), 'starters marked');

      // a starter: its credit (title, author, publisher, licence link) behind the info button by its title, read-only,
      // its text in a preview
      await page.selectOption('#rf-passage', starter.id);
      await page.waitForSelector('.rf-passage-card .rf-info');
      const info = page.locator('.rf-passage-card .rf-info');
      assert.equal(await info.getAttribute('aria-label'), 'About this passage');
      assert.equal(await info.getAttribute('aria-expanded'), 'false');
      assert.ok(!(await page.isVisible('.rf-passage-card .rf-credit')), 'the credit is not on the page until asked for');
      const ib = await info.boundingBox(); assert.ok(ib.width >= 44 && ib.height >= 44, `${label}: a 44 px target`);
      await info.focus(); await page.keyboard.press('Enter');
      await page.waitForSelector('.rf-passage-card .rf-credit', { state: 'visible' });
      assert.equal(await info.getAttribute('aria-expanded'), 'true');
      const credit = await page.textContent('.rf-passage-card .rf-credit-pop .rf-credit');
      assert.ok(credit.includes(starter.credits.book) && credit.includes(starter.credits.publisher) && credit.includes(starter.credits.licenseName), credit);
      if (starter.credits.namesChanged) assert.match(credit, starter.credits.adapted ? /Adapted \(trimmed, names and words changed\)\./ : /Adapted \(names and words changed\)\./);
      else if (starter.credits.adapted) assert.match(credit, /Adapted \(trimmed\)\./);
      assert.equal(await page.getAttribute('.rf-passage-card .rf-credit a[rel~="license"]', 'href'), starter.credits.licenseUrl);
      if (SHOTS && label === 'laptop') await shot('.rf-passage-card', 'credit-open');
      await page.keyboard.press('Escape');
      assert.equal(await info.getAttribute('aria-expanded'), 'false');
      assert.ok(!(await page.isVisible('.rf-passage-card .rf-credit')), 'Escape closes it');
      if (SHOTS && label === 'laptop') await shot('.rf-passage-card', 'credit-closed');
      assert.match(await page.textContent('.rf-passage-card'), /read-only/);
      assert.equal(await page.$('#rf-edit'), null, 'no Edit on a starter');
      await page.click('.rf-preview summary');
      assert.ok((await page.textContent('.rf-preview-text')).includes(C.passageWords(starter.text).slice(0, 6).join(' ').replace(/[.,!?]/g, '').split(' ')[0]));
      assert.ok(!(await page.$('.rf-preview .rf-credit')), 'no credit under the preview: it is behind the info button');
      await noSideways('setup');

      // read it: every word right, quickly -> Try next: harder, the next level up, one tap to the next reading
      await page.evaluate(w => { globalThis.__rfWords = w; }, C.passageWords(starter.text));
      await page.click('#rf-go'); await page.click('#rf-start'); await page.click('#rf-done'); await page.click('#rf-continue');
      await page.waitForSelector('.rf-review .rf-next');
      const next = await page.textContent('.rf-next');
      assert.match(next, /Try next: Try a harder passage: O \(Guided Reading \(F&P\)\)\./, next);
      // an easy reading is a floor: at least N, never a guess above it
      assert.equal(await page.textContent('.rf-review .rf-level-v'), 'At least N (not tested above yet)');
      assert.match(await page.textContent('.rf-review .rf-levels'), /This reading: Reads N easily: at least N\./);
      assert.ok(await page.$('.rf-review .rf-info'), 'the starter\'s credit is an info button on the review too');
      // no AI: only the marking is unavailable; a starter's level comes from the numbers
      const aiOff = await page.textContent('.rf-ai-off');
      assert.match(aiOff, /^AI marking is unavailable: AI isn't set up here\. The rate, words correct per minute, accuracy and level come from the app's own matching/, aiOff);
      assert.ok(!/reading level/.test(aiOff), 'never "the reading level is unavailable" beside a level');
      if (SHOTS && label === 'laptop') await shot('.rf-review', 'review-easy');
      const row = await qa.get('SELECT * FROM reading_fluency WHERE student_id=? ORDER BY read_at DESC', pupil.id);
      assert.equal(row.starter_id, starter.id);
      await noSideways('review');
      const btn = page.locator('#rf-next-read');
      assert.equal(await btn.count(), 1, 'a starter at O to read next');
      const bb = await btn.boundingBox(); assert.ok(bb.x >= 0 && bb.x + bb.width <= (label === 'phone' ? 390 : 1280), `${label}: the button fits`);
      const nextId = await btn.getAttribute('data-passage');
      assert.equal(ST.starterById(nextId).levels.fp, 'O', 'the next level up');
      await btn.click();
      await page.waitForSelector('#rf-start');
      assert.equal(await page.textContent('.rf-say'), ST.starterById(nextId).title, 'one tap: the student\'s Start screen for it');
      await page.click('#rf-back');
      // back on setup: at least N, so where Try next goes (O) is suggested, highlighted, its passages a tap away
      await page.waitForSelector('#rf-suggest .rf-suggest');
      assert.match(await page.textContent('#rf-suggest'), /Mia Lopez reads at least N \(Guided Reading \(F&P\)\)\. Try O next\./);
      const sug = await page.$$eval('#rf-passage optgroup', gs => gs.filter(g => / · Suggested$/.test(g.label)).map(g => g.label));
      assert.deepEqual(sug, ['Guided Reading (F&P): O · Suggested']);
      // the history: the level from all readings, and this reading's column says "at least N"
      await page.waitForSelector('#rf-history .rf-table');
      assert.equal(await page.textContent('#rf-history .rf-level-v'), 'At least N (not tested above yet)');
      assert.equal(await page.textContent('#rf-history .rf-table tbody tr:first-child td:nth-child(5)'), 'at least N');
      if (SHOTS && label === 'laptop') { await shot('#rf-suggest', 'suggest-easy'); await shot('#rf-history', 'history-easy'); }
      const chips = await page.$$eval('#rf-suggest .rf-chip', bs => bs.map(b => b.dataset.pick));
      assert.ok(chips.length >= 1 && chips.every(id => id !== starter.id));
      await page.click(`#rf-suggest .rf-chip[data-pick="${chips[0]}"]`);
      assert.equal(await page.inputValue('#rf-passage'), chips[0]);
      for (const b of await page.$$('#rf-suggest .rf-chip')) { const bb = await b.boundingBox(); assert.ok(bb.x >= 0 && bb.x + bb.width <= (label === 'phone' ? 390 : 1280) && bb.height >= 40, `${label}: chip fits, tall enough`); }
      // another scale: the same passages, grouped on it
      await page.selectOption('#rf-scale', 'lexile');
      await page.waitForFunction(() => [...document.querySelectorAll('#rf-passage optgroup')].some(g => /^Lexile: \d+L to \d+L/.test(g.label)));
      await page.selectOption('#rf-scale', 'fp');
      // Make a copy: the teacher's own, editable, keeps the credit
      await page.selectOption('#rf-passage', starter.id);
      await page.click('#rf-copy');
      await page.waitForSelector('#rf-text');
      assert.equal(await page.inputValue('#rf-text'), starter.text);
      await page.click('#rf-cancel');
      await page.waitForSelector('#rf-edit');
      assert.ok((await page.$('.rf-passage-card .rf-info')) && (await page.$('.rf-passage-card .rf-credit-pop .rf-credit')), 'the copy keeps the credit, behind its info button');
      const copy = await qa.get("SELECT * FROM reading_passages WHERE owner_id=? AND source='starter' ORDER BY created_at DESC", teacher.id);
      assert.equal(JSON.parse(copy.credits).book, starter.credits.book);
      // the copy stands in for its starter: one entry in the picker and the suggestions, not two the same
      const picks = await page.$$eval('#rf-passage option', os => os.map(o => o.value));
      assert.ok(picks.includes(copy.id) && !picks.includes(starter.id), `${label}: the copy, not its starter, in the picker`);
      assert.ok(!(await page.$(`#rf-suggest .rf-chip[data-pick="${starter.id}"]`)), `${label}: the starter is not suggested beside its copy`);
      await noSideways('after');
      assert.deepEqual(errors, [], `${label}: console errors`);
      await qa.run('DELETE FROM reading_fluency'); await qa.run("DELETE FROM reading_passages WHERE source='starter'");
      await ctx.close();
    }
  } finally { await qa.run('DELETE FROM reading_fluency'); await browser.close(); server.close(); }
});
