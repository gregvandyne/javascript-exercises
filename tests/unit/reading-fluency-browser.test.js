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
const { q } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const RF = await import('../../server/services/reading-fluency.js');

const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1243/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
let chromium = null, devices = {}; try { ({ chromium, devices } = await import('playwright-core')); } catch { /* not installed */ }
const skip = !chromium || (!exe && !process.env.PLAYWRIGHT_BROWSERS_PATH) ? 'needs Chromium' : false;

const boss = createUser({ username: 'RfBrowserBoss', password: 'secret123', role: 'admin' });
const oak = S.createSchool(boss, { name: 'Fluency Browser School' }).school;
const teacher = getUser(S.createSchoolAccount(boss, oak.id, { rosterName: 'Tia Reader', role: 'teacher' }).user.id);
const cls = S.createClass(boss, oak.id, { name: 'Room 3', grade: '3', teacherId: teacher.id }).class;
const pupil = getUser(S.createSchoolAccount(boss, oak.id, { rosterName: 'Mia Lopez' }).user.id);
S.addToClass(boss, cls.id, pupil.id);
const cookieOf = id => { let c = ''; startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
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
      const [name, value] = cookieOf(teacher.id).split('=');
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
      const stored = q.get('SELECT * FROM reading_passages WHERE owner_id=? ORDER BY created_at DESC', teacher.id);
      assert.equal(stored.body, PASSAGE); assert.equal(stored.source, 'text');

      // hand over: the student's screens cover everything
      await page.click('#rf-go');
      await page.waitForSelector('#rf-start');
      const bar = await page.$('header.topbar');
      if (bar) assert.equal(await bar.evaluate(el => el.closest('[inert]') !== null || el.hasAttribute('inert')), true, 'the site\'s bar is out of reach');
      await page.click('#rf-start');
      await page.waitForSelector('#rf-done');
      assert.match(await page.textContent('.rf-stage'), /Recording/);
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
      assert.match(await page.textContent('.rf-ai-off'), /unavailable/, 'no AI here: said so');
      // a tap marks "big" an error: 13 of 15
      await page.click('.rf-w[data-w="9"]');
      assert.match(await page.textContent('.rf-tiles'), /87%/);
      assert.match(await page.textContent('.rf-tiles'), /Frustration/);
      await page.click('#rf-save-marks');
      await page.waitForFunction(() => document.getElementById('rf-save-marks').disabled);
      const row = q.get('SELECT * FROM reading_fluency WHERE student_id=? ORDER BY read_at DESC', pupil.id);
      assert.equal(row.marked_by, 'teacher'); assert.equal(JSON.parse(row.marks).length, 2);

      // the fake mic's 6 s went to the transcriber, once (the page keeps no copy: checked below, nothing sent or stored)
      const log = await page.evaluate(() => globalThis.__rfLog);
      assert.equal(log.transcribed, 1); assert.equal(log.samplesLength, 16000 * 6);

      // the scale: a level from a passage level, re-expressed without reading again
      RF.hooks.create = null;
      q.run('UPDATE reading_fluency SET passage_levels=? WHERE id=?', JSON.stringify({ grade: 3, fp: 'N', lexile: '600L', atos: 3, dra: 30 }), row.id);
      await page.reload(); await page.waitForSelector('#rf-history .rf-table');
      await page.click('[data-open]');
      await page.waitForSelector('.rf-review .rf-level-v');
      const fp = await page.textContent('.rf-level-v');
      await page.selectOption('#rf-scale', 'lexile');
      await page.waitForFunction(v => document.querySelector('.rf-level-v') && document.querySelector('.rf-level-v').textContent !== v, fp);
      assert.match(await page.textContent('.rf-level-v'), /L$/);
      assert.equal(RF.scaleOf(teacher), 'lexile');
      await page.selectOption('#rf-scale', 'fp');
      await page.waitForFunction(() => /^[A-Z]$/.test(document.querySelector('.rf-level-v').textContent));
      assert.match(await page.textContent('.rf-levels'), /estimate/i);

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
      q.run('DELETE FROM reading_fluency'); RF.setScale(teacher, 'fp');
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
