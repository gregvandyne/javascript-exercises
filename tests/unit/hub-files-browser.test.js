// Hub: open your own files, in the browser (docs/decisions.md "Hub: open your own files (1 Dec 2026)"): a PDF dropped on
// the Hub opens over the board (a drop target while dragging; Back and Next through its pages), Show on class screen puts
// the same page on the projector, Add to my library lists it in the Activities drawer, where it opens again; a Word file
// picked with Upload from your computer draws in its sandboxed frame; a picture opens; a PowerPoint file and a wrong
// type say what to do. HUBFILES_SHOTS=<dir> saves screenshots.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const { config } = await import('../../server/config.js');
const { deckOf } = await import('./_deck.js');
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUBFILES_SHOTS || '';

const boss = await createUser({ username: 'HfbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Files Browser Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms File', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 3F', teacherId: teacher.id })).class;
for (const n of ['Ada', 'Ben']) { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); }
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

/** A real PDF: pages with one line of big text each. */
function pdfOf(lines) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', ''], kids = [];
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');   // 3
  for (const l of lines) {
    const content = `BT /F1 48 Tf 72 400 Td (${l}) Tj ET`;
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Contents ${objs.length} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`);
    kids.push(`${objs.length} 0 R`);
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(n => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
/** A real zip (stored entries, with their CRCs). */
function zipOf(files) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const nb = Buffer.from(name), data = Buffer.from(text), crc = zlib.crc32(data);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt32LE(crc, 14); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    locals.push(l, nb, data); centrals.push(c, nb); off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(centrals), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(centrals.length / 2, 8); e.writeUInt16LE(centrals.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}
const DOCX = zipOf({
  '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  'word/document.xml': '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Unit plan: fractions</w:t></w:r></w:p><w:p><w:r><w:t>Day one: halves and quarters.</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>',
});
const PPTX = zipOf({ '[Content_Types].xml': '<Types/>', 'ppt/presentation.xml': '<p:presentation/>' });
const PNG = (() => { const raw = Buffer.from([0, 0x2e, 0x8b, 0x57]); const chunk = (type, data) => { const t = Buffer.from(type), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); })();

async function pageFor(vp = { width: 1280, height: 820 }) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/class/${cls.id}/hub`);
  await page.waitForSelector('#hr-stage');
  return { ctx, page, errors };
}
/** Drag a file in over the Hub and drop it (the drop target shows while dragging). */
async function dropFile(page, buf, name, type) {
  const dt = await page.evaluateHandle(({ b64, name, type }) => { const d = new DataTransfer(); const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); d.items.add(new File([bytes], name, { type })); return d; }, { b64: buf.toString('base64'), name, type });
  await page.dispatchEvent('#homeroom', 'dragenter', { dataTransfer: dt });
  await page.waitForSelector('.hr-filedrop', { timeout: 3000 });
  const tgt = await page.locator('.hr-filedrop').innerText();
  await page.dispatchEvent('#homeroom', 'drop', { dataTransfer: dt });
  return tgt;
}
/** The Activities drawer open (it may be open already). */
const drawer = async page => { if (!(await page.isVisible('#hr-panel [data-cq]'))) await page.click('#hr-rail [data-hrrail="lessons"]'); await page.waitForSelector('#hr-panel [data-cq]', { state: 'visible' }); };
const shot = async (page, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); } };

test('a PDF dropped on the Hub opens over the board; Next and Back; Show on class screen; Add to my library, then it opens again from the drawer', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await pageFor();
  // (the page counter never says "Page 1 of 1" before the PDF's own count is known)
  await page.evaluate(() => { window.__pages = []; new MutationObserver(() => { const e = document.querySelector('.hr-fvpage'); if (e && e.textContent) window.__pages.push(e.textContent); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  const tgt = await dropFile(page, pdfOf(['Slide one: halves', 'Slide two: quarters', 'Slide three: eighths']), 'Fractions deck.pdf', 'application/pdf');
  assert.match(tgt, /Drop to open it here/);
  // (it lands on the board: docs/decisions.md "Hub: files on the board"; Open big is the file viewer over the board)
  await page.waitForSelector('.hr-bf .hfv-page', { timeout: 20000 });
  assert.equal(await page.locator('.hr-filedrop').count(), 0, 'the drop target goes');
  await page.click('.hr-bf [data-bfa="big"]');
  await page.waitForSelector('.hr-filescreen .hfv-page', { timeout: 20000 });
  assert.match(await page.locator('.hr-filescreen .hr-crt').innerText(), /Fractions deck\.pdf/);
  await page.waitForFunction(() => /Page 1 of 3/.test(document.querySelector('.hr-fvpage')?.textContent || ''), null, { timeout: 10000 });
  assert.deepEqual((await page.evaluate(() => window.__pages)).filter(x => /of 1$/.test(x)), [], 'never "Page 1 of 1" first');
  const box = await page.locator('.hr-filescreen .hfv-page').boundingBox();
  assert.ok(box.width > 400 && box.height > 250, `the page is big (${box.width}x${box.height})`);
  await shot(page, 'pdf-open');
  await page.click('[data-hf="next"]');
  await page.waitForFunction(() => /Page 2 of 3/.test(document.querySelector('.hr-fvpage')?.textContent || ''));
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => /Page 3 of 3/.test(document.querySelector('.hr-fvpage')?.textContent || ''));
  assert.equal(await page.locator('[data-hf="next"]').isDisabled(), true);
  await page.click('[data-hf="prev"]');
  await page.waitForFunction(() => /Page 2 of 3/.test(document.querySelector('.hr-fvpage')?.textContent || ''));
  // Show on class screen: the projector shows the same page
  await page.click('[data-hf="screen"]');
  await page.waitForSelector('.hr-filescreen .hr-crlive');
  const proj = await ctx.newPage();
  await proj.goto(`${BASE}/class/${cls.id}/hub/projector`);
  await proj.waitForSelector('.hr-projfile .hfv-page', { timeout: 20000 });
  assert.match(await proj.locator('.hr-projfile .hr-projrbar').innerText(), /Fractions deck\.pdf/);
  await proj.screenshot({ path: SHOTS ? path.join(SHOTS, 'projector-pdf.png') : path.join('/tmp', 'hubfiles-proj.png') });
  await proj.close();
  // Add to my library: in the drawer's My library, and it opens again from there
  await page.click('[data-hf="keep"]');
  await page.waitForSelector('.hr-fkept');
  await page.click('[data-hf="close"]');
  assert.equal(await page.locator('.hr-filescreen').count(), 0);
  await drawer(page);
  await page.waitForSelector('#hr-panel [data-csec="library"] [data-hrfile]', { timeout: 15000 });
  await shot(page, 'library');
  await page.click('#hr-panel [data-csec="library"] [data-hrfile]');
  await page.waitForFunction(() => document.querySelectorAll('.hr-bf').length === 2, null, { timeout: 15000 });
  await page.locator('.hr-bf [data-bfa="big"]').last().click();
  await page.waitForSelector('.hr-filescreen .hfv-page', { timeout: 20000 });
  assert.match(await page.locator('.hr-filescreen .hr-fkept').innerText(), /In my library/);
  // Remove (asked first): gone from My library, and off the class screen where it showed
  await page.click('[data-hf="screen"]');
  await page.waitForSelector('.hr-filescreen .hr-crlive');
  await page.click('[data-hf="remove"]');
  await page.waitForSelector('.ob-dialog', { timeout: 5000 });
  assert.match(await page.locator('.ob-dialog').innerText(), /Remove “Fractions deck\.pdf”\?/);
  await page.locator('.ob-dialog').getByRole('button', { name: 'Remove' }).click();
  await page.waitForSelector('.hr-filescreen', { state: 'detached' });
  const st = await page.evaluate(async cid => (await fetch(`/api/homeroom/${cid}/state`)).json(), cls.id);
  assert.equal(st.present, null, 'off the class screen');
  await drawer(page);
  await page.waitForFunction(() => !document.querySelector('#hr-panel [data-csec="library"] [data-hrfile]'), null, { timeout: 15000 });
  assert.equal(await page.locator('.hr-bf').count(), 0, 'removed: off the board too');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Upload from your computer: a Word file draws in its sandboxed frame; a picture opens; a PowerPoint deck opens as pages; a wrong type says what to do', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await pageFor();
  await drawer(page);
  const up = page.locator('#hr-panel [data-hrupload]');
  await up.waitFor();
  assert.match(await up.innerText(), /Upload from your computer/);
  const choose = async (buf, name, type) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), up.click()]); await fc.setFiles({ name, mimeType: type, buffer: buf }); };
  await choose(DOCX, 'Unit plan.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  await page.waitForSelector('.hr-bf iframe.hfv-doc', { timeout: 20000 });
  const fr = page.frameLocator('.hr-bf iframe.hfv-doc');
  await fr.locator('text=Unit plan: fractions').waitFor({ timeout: 15000 });
  assert.equal(await page.locator('.hr-bf iframe.hfv-doc').getAttribute('sandbox'), 'allow-same-origin', 'no scripts in the frame');
  await shot(page, 'docx-open');
  // a picture
  await dropFile(page, PNG, 'map.png', 'image/png');
  await page.waitForSelector('.hr-bf img.hfv-img', { timeout: 15000 });
  const placed = await page.locator('.hr-bf').count();
  // PowerPoint (docs/decisions.md "Hub: PowerPoint slides open"): a real deck lands on the board as pages; one that does
  // not open says save it as a PDF; with the converter off, the old answer. A wrong type: what works.
  const DECK = deckOf(['Slide one: halves', 'Slide two: thirds']);
  const pptx = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (DECK) {
    assert.match(await page.locator('#hr-panel .hr-cuploadhint').innerText(), /PowerPoint slides/);
    await dropFile(page, DECK, 'Week 3.pptx', pptx);
    await page.waitForFunction(n => document.querySelectorAll('.hr-bf').length > n && [...document.querySelectorAll('.hr-bf')].some(b => b.querySelector('.hfv-page')), placed, { timeout: 60000 });
    await shot(page, 'pptx-open');
    await drawer(page);
    await choose(PPTX, 'Hollow.pptx', pptx);
    await page.waitForFunction(() => [...document.querySelectorAll('.toast.bad')].some(x => /Save it as a PDF/.test(x.textContent)), null, { timeout: 60000 });
  }
  config.slidesToPdf = false;
  try {
    await drawer(page);
    await choose(PPTX, 'Deck.pptx', pptx);
    await page.waitForFunction(() => [...document.querySelectorAll('.toast.bad')].some(x => /Save it as PDF in PowerPoint/.test(x.textContent)), null, { timeout: 10000 });
  } finally { config.slidesToPdf = true; }
  const placedNow = await page.locator('.hr-bf').count();
  await dropFile(page, Buffer.from('just some text'), 'notes.txt', 'text/plain');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast.bad')].some(x => /can't open in the Hub/.test(x.textContent)), null, { timeout: 10000 });
  assert.equal(await page.locator('.hr-bf').count(), placedNow, 'nothing placed');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a PDF kept in My library opens at once on a fresh page (pdf.js is ready before it is picked)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const HF = await import('../../server/services/hub-files.js');
  const r = await HF.saveFile(teacher, cls, pdfOf(['One', 'Two', 'Three']), 'Quick.pdf'); await HF.keep(teacher, r.file.id, true);
  const { ctx, page, errors } = await pageFor();
  await drawer(page);
  const card = page.locator(`#hr-panel [data-hrfile="${r.file.id}"]`);
  await card.waitFor({ state: 'attached' });
  await card.scrollIntoViewIfNeeded();
  await card.hover();
  // (the staging recheck of #841: "Loading..." for over 3 s, pdf.js and its worker fetched only on the click)
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(e => /pdf\.worker\.min\.mjs/.test(e.name)), null, { timeout: 15000 });
  const t0 = Date.now();
  await card.click();
  await page.waitForFunction(() => [...document.querySelectorAll('.hr-bf')].some(b => /^1 \/ 3$/.test(b.querySelector('.hr-bfpage')?.textContent || '') && b.querySelector('.hfv-page')), null, { timeout: 15000 });
  const ms = Date.now() - t0;
  assert.ok(ms < 1500, `drawn in ${ms} ms`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a file on the board: tap it and press Delete, and it goes (typing elsewhere never takes it off)', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await pageFor();
  const before = await page.locator('.hr-bf').count();
  await dropFile(page, PNG, 'delete me.png', 'image/png');
  await page.waitForFunction(n => document.querySelectorAll('.hr-bf').length === n + 1, before, { timeout: 15000 });
  const bf = page.locator('.hr-bf').last();
  // Delete with nothing chosen does nothing
  await page.click('#hr-stage', { position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press('Delete');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.hr-bf').count(), before + 1, 'nothing chosen: still there');
  // chosen, then Delete: off the board, and the board's own list says so
  const b = await bf.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForFunction(() => document.querySelector('.hr-bf.on'));
  await page.keyboard.press('Delete');
  await page.waitForFunction(n => document.querySelectorAll('.hr-bf').length === n, before, { timeout: 10000 });
  await page.reload(); await page.waitForSelector('#hr-stage'); await page.waitForTimeout(500);
  assert.equal(await page.locator('.hr-bf').count(), before, 'gone after a reload too');
  assert.deepEqual(errors, []);
  await ctx.close();
});
