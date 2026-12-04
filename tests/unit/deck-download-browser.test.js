// Download as PowerPoint on a course step, in a real browser (public/js/deck-download.js; docs/decisions.md "Deck themes
// and brands (4 Dec 2026)"): a teacher with their own brand taps it on a step with drawn diagrams and screenshots; the
// file is made in the page (no Chromium on the server), opens, has a title slide and one slide per deck slide, the
// pictures as PNG, the brand's background and logo; nothing breaks the page's CSP. Also: the committed browser module
// (public/js/deck-pptx.js) is what its sources build. Skipped with no Chromium (and the build check with no esbuild).
// DECK_OUT=<file.pptx> keeps the downloaded file.
import './_setup.js';
process.env.BRB_DATA_DIR = (await import('node:os')).tmpdir() + '/brb-deck-browser-' + process.pid;
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import JSZip from 'jszip';

const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const B = await import('../../server/services/brands.js');
const C = await import('../../server/services/courses.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }

test('the committed browser module is what its sources build', async t => {
  let build; try { await import('esbuild'); ({ build } = await import('../../scripts/build-deck-pptx.js')); } catch { return t.skip('needs esbuild (a devDependency)'); }
  assert.equal(fs.readFileSync(new URL('../../public/js/deck-pptx.js', import.meta.url), 'utf8'), await build(), 'run node scripts/build-deck-pptx.js');
});

function png(w, h) {
  const crc = buf => { let c, r = ~0; for (const b of buf) { c = (r ^ b) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 200)]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

test('a teacher downloads a course step as a PowerPoint file made in the browser, in their brand', async t => {
  if (!pw) return t.skip('needs Playwright');
  let browser; try { browser = await launch(); } catch { return t.skip('no Chromium'); }
  const boss = await auth.createUser({ username: 'DeckBoss', password: 'a-long-password-1', role: 'admin' });
  const school = (await S.createSchool(boss, { name: 'Deck School' })).school;
  const teacher = await auth.createUser({ username: 'DeckTeach', password: 'a-long-password-1', displayName: 'Ms Deck' });
  await S.addMember(boss, school.id, teacher.id, 'teacher');
  await B.saveOwnBrand(teacher, { preset: 'chalkboard', logoPng: `data:image/png;base64,${png(120, 60).toString('base64')}` });
  const server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = ''; await auth.startSession({ append: (k, v) => { cookie = v.split(';')[0]; } }, teacher.id);
  const [name, value] = cookie.split('=');
  try {
    const ctx = await browser.newContext({ acceptDownloads: true });
    await ctx.addCookies([{ name, value, url: base }]);
    const page = await ctx.newPage();
    const problems = [];
    page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('pageerror', e => problems.push(String(e)));
    const course = C.getCourse('number-quest'), step = C.getStep(course, 'explorer-1.2');
    await page.goto(`${base}/courses/number-quest/explorer-1.2`);
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60e3 }), page.click('#deck-pptx')]);
    assert.equal(download.suggestedFilename(), `${step.title}.pptx`);
    const file = await download.path();
    if (process.env.DECK_OUT) fs.copyFileSync(file, process.env.DECK_OUT);   // DECK_OUT=<file.pptx> keeps it to look at
    const zip = await JSZip.loadAsync(fs.readFileSync(file));
    const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    const deck = await C.slidesFor(teacher, course, step);
    assert.equal(slides.length, deck.length + 1, 'a title slide, then one per deck slide');
    const media = Object.keys(zip.files).filter(f => /^ppt\/media\/./.test(f));
    assert.ok(media.length >= 2 && media.every(f => /\.png$/.test(f)), `the pictures, as PNG only: ${media.join(', ')}`);
    const xml = (await Promise.all(Object.keys(zip.files).filter(f => /\.xml$/.test(f)).map(f => zip.file(f).async('string')))).join('\n');
    assert.match(xml, /srgbClr val="23352B"/, 'the Chalkboard ground');
    assert.match(xml, /descr="Logo"/, 'their logo');
    // A drawn diagram became a real picture (not blank): its PNG is more than a few hundred bytes.
    const sizes = await Promise.all(media.map(async f => (await zip.file(f).async('uint8array')).length));
    assert.ok(sizes.some(n => n > 5000), `a drawn picture: ${sizes.join(', ')}`);
    assert.equal(await page.locator('#deck-pptx').isEnabled(), true, 'the button is back');
    assert.deepEqual(problems.filter(p => !/favicon/.test(p)), [], 'no errors and nothing the CSP refused');
  } finally {
    await browser.close(); server.close();
  }
});
