// Hub: files on the board (docs/decisions.md "Hub: files on the board (2 Dec 2026)"; public/js/homeroom-boardfiles.js): a
// dropped PDF lands where it was dropped; moved, resized and paged, it stays so after a reload; at 200% its page is drawn
// at more pixels; the arrow keys turn its pages; Show on class screen puts its page on the projector, which follows; on a
// phone, zoomed out, its bar keeps a size a finger can use. HUBBOARD_SHOTS=<dir> saves screenshots.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const { config } = await import('../../server/config.js');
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
const SHOTS = process.env.HUBBOARD_SHOTS || '';

const boss = await createUser({ username: 'HbfBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Board Files Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Board', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 3B', teacherId: teacher.id })).class;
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
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: vp.width < 500 });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/class/${cls.id}/hub`);
  await page.waitForSelector('#hr-stage');
  await page.waitForSelector('#hr-bflayer', { state: 'attached' });
  return { ctx, page, errors };
}
async function dropAt(page, buf, name, type, cx, cy) {
  const dt = await page.evaluateHandle(({ b64, name, type }) => { const d = new DataTransfer(); const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); d.items.add(new File([bytes], name, { type })); return d; }, { b64: buf.toString('base64'), name, type });
  await page.dispatchEvent('#homeroom', 'dragenter', { dataTransfer: dt });
  await page.dispatchEvent('#hr-board', 'drop', { dataTransfer: dt, clientX: cx, clientY: cy });
}
const shot = async (page, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `${n}.png`) }); } };
const pageText = page => page.locator('.hr-bf .hr-bfpage').first().innerText();
const pdf3 = () => pdfOf(['Slide one: halves', 'Slide two: quarters', 'Slide three: eighths']);

test('a dropped PDF lands where it was dropped; Next, Back and the arrow keys; moved and resized, it stays so after a reload; crisper at 200%', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await pageFor();
  const b = await page.locator('#hr-board').boundingBox(), cx = Math.round(b.x + b.width * 0.55), cy = Math.round(b.y + b.height * 0.5);
  await dropAt(page, pdf3(), 'Fractions deck.pdf', 'application/pdf', cx, cy);
  await page.waitForSelector('.hr-bf .hfv-page', { timeout: 20000 });
  const r = await page.locator('.hr-bf').first().boundingBox();
  assert.ok(cx >= r.x && cx <= r.x + r.width, `dropped point inside it horizontally (${cx} in ${r.x}..${r.x + r.width})`);
  assert.ok(Math.abs(r.y - cy) < 60, `its top near the drop point (${r.y} vs ${cy})`);
  await page.waitForFunction(() => /^1 \/ 3$/.test(document.querySelector('.hr-bf .hr-bfpage')?.textContent || ''), null, { timeout: 10000 });
  await shot(page, 'board-pdf');
  await page.click('.hr-bf [data-bfa="next"]');
  await page.waitForFunction(() => /^2 \/ 3$/.test(document.querySelector('.hr-bf .hr-bfpage')?.textContent || ''));
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => /^3 \/ 3$/.test(document.querySelector('.hr-bf .hr-bfpage')?.textContent || ''));
  assert.equal(await page.locator('.hr-bf [data-bfa="next"]').isDisabled(), true);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => /^2 \/ 3$/.test(document.querySelector('.hr-bf .hr-bfpage')?.textContent || ''));
  await page.click('.hr-bf [data-bfa="prev"]');
  await page.waitForFunction(() => /^1 \/ 3$/.test(document.querySelector('.hr-bf .hr-bfpage')?.textContent || ''));
  await page.click('.hr-bf [data-bfa="next"]');
  await page.waitForFunction(() => /^2 \/ 3$/.test(document.querySelector('.hr-bf .hr-bfpage')?.textContent || ''));
  // move by its bar, resize by its corner
  const bar = await page.locator('.hr-bf .hr-bft').first().boundingBox();
  await page.mouse.move(bar.x + 10, bar.y + bar.height / 2); await page.mouse.down(); await page.mouse.move(bar.x - 160, bar.y + bar.height / 2 - 60, { steps: 6 }); await page.mouse.up();
  const se = await page.locator('.hr-bf .hr-bfh-se').first().boundingBox();
  await page.mouse.move(se.x + se.width / 2, se.y + se.height / 2); await page.mouse.down(); await page.mouse.move(se.x + 90, se.y + 70, { steps: 6 }); await page.mouse.up();
  await page.waitForTimeout(900);
  const before = await page.evaluate(() => { const el = document.querySelector('.hr-bf'); return { l: el.style.left, t: el.style.top, w: el.style.width, h: el.style.height }; });
  assert.notEqual(before.w, '480px', 'resized');
  await page.reload(); await page.waitForSelector('.hr-bf .hfv-page', { timeout: 20000 });
  const after = await page.evaluate(() => { const el = document.querySelector('.hr-bf'); return { l: el.style.left, t: el.style.top, w: el.style.width, h: el.style.height }; });
  assert.deepEqual(after, before, 'the same place and size after a reload');
  await page.waitForFunction(() => /^2 \/ 3$/.test(document.querySelector('.hr-bf .hr-bfpage')?.textContent || ''), null, { timeout: 10000 });
  // zoom to 200%: its page drawn at more pixels
  const w0 = await page.evaluate(() => document.querySelector('.hr-bf .hfv-page').width);
  for (let i = 0; i < 12 && (await page.evaluate(() => parseFloat(document.querySelector('#hr-zoom .rm-pct').textContent))) < 200; i++) await page.click('#hr-zoom [data-hr="zin"]');
  await page.waitForFunction(w => (document.querySelector('.hr-bf .hfv-page')?.width || 0) > w * 1.5, w0, { timeout: 10000 });
  const w1 = await page.evaluate(() => document.querySelector('.hr-bf .hfv-page').width);
  assert.ok(w1 > w0 * 1.5, `more pixels at 200% (${w0} -> ${w1})`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Show on class screen from the board: the projector shows its page and follows Next; Take off the board', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await pageFor();
  await page.waitForSelector('.hr-bf .hfv-page', { timeout: 20000 });
  await page.click('.hr-bf [data-bfa="screen"]');
  await page.waitForSelector('.hr-bf.showing');
  const proj = await ctx.newPage();
  await proj.goto(`${BASE}/class/${cls.id}/hub/projector`);
  await proj.waitForSelector('.hr-projfile .hfv-page', { timeout: 20000 });
  const st0 = await proj.evaluate(async c => (await fetch(`/api/homeroom/${c}/state`)).json(), cls.id);
  const p0 = st0.present.page;
  await page.click('.hr-bf [data-bfa="next"]');
  await proj.waitForFunction(async ([c, p]) => { const s = await (await fetch(`/api/homeroom/${c}/state`)).json(); return s.present && s.present.page === p + 1; }, [cls.id, p0], { timeout: 10000, polling: 500 });
  await proj.close();
  await page.click('.hr-bf [data-bfa="off"]');
  await page.waitForFunction(() => !document.querySelector('.hr-bf'));
  assert.equal((await page.evaluate(async c => (await fetch(`/api/homeroom/${c}/state`)).json(), cls.id)).present, null, 'taken off the board: off the class screen too');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a phone: a file on the board, zoomed out, keeps a bar a finger can use', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const HF = await import('../../server/services/hub-files.js');
  const r = await HF.saveFile(teacher, cls, pdf3(), 'Phone deck.pdf');
  await HF.setBoard(teacher, cls, { action: 'add', fileId: r.file.id, x: 400, y: 300, w: 480, h: 340 });
  const { ctx, page, errors } = await pageFor({ width: 390, height: 844 });
  await page.waitForSelector('.hr-bf .hfv-page', { timeout: 20000 });
  const z = await page.evaluate(() => parseFloat(document.querySelector('#hr-zoom .rm-pct')?.textContent || '100') / 100);
  // (the file's bar comes with its page count, a moment after the first page shows: on a busy runner, later)
  await page.locator('.hr-bf [data-bfa="next"]').first().waitFor({ state: 'visible', timeout: 15000 });
  const nb = await page.locator('.hr-bf [data-bfa="next"]').first().boundingBox();
  assert.ok(nb.width >= 28 && nb.height >= 28, `Next is ${nb.width}x${nb.height} on screen at ${Math.round(z * 100)}%`);
  // (every button of its bar on the screen, the last one too)
  const last = await page.locator('.hr-bf .hr-bfbar .hr-bfb').last().boundingBox();
  assert.ok(last.x + last.width <= 390 && last.width >= 26, `the bar's last button on the screen (${JSON.stringify(last)})`);
  await page.locator('.hr-bf [data-bfa="next"]').first().tap();
  await page.waitForFunction(() => /^2 \/ 3$/.test(document.querySelector('.hr-bf .hr-bfpage')?.textContent || ''), null, { timeout: 10000 });
  await shot(page, 'board-phone');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a laptop, zoomed out: the bar over a file is never much wider than the file, and sits over it', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const HF = await import('../../server/services/hub-files.js');
  for (const o of await HF.boardOf(teacher, cls)) await HF.setBoard(teacher, cls, { action: 'remove', id: o.id });
  const r = await HF.saveFile(teacher, cls, pdf3(), 'A rather long proposal title for the class.pdf');
  await HF.setBoard(teacher, cls, { action: 'add', fileId: r.file.id, x: 600, y: 600, w: 900, h: 640 });
  const { ctx, page, errors } = await pageFor({ width: 1366, height: 820 });
  await page.waitForSelector('.hr-bf .hfv-page', { timeout: 20000 });
  const check = async what => {
    await page.waitForTimeout(250);
    const f = await page.locator('.hr-bf .hr-bfbox').boundingBox(), b = await page.locator('.hr-bf .hr-bfbar').boundingBox();
    const fit = Math.max(f.width, 290);
    assert.ok(b.width <= fit + 2, `${what}: the bar ${Math.round(b.width)} wide over a file ${Math.round(f.width)} wide`);
    const mid = b.x + b.width / 2;
    assert.ok(mid >= f.x - 2 && mid <= f.x + f.width + 2, `${what}: the bar over the file (${Math.round(b.x)}..${Math.round(b.x + b.width)} over ${Math.round(f.x)}..${Math.round(f.x + f.width)})`);
    const nb = await page.locator('.hr-bf [data-bfa="next"]').boundingBox();
    assert.ok(nb.height >= 26, `${what}: Next still ${Math.round(nb.height)} tall`);
    return { f, b };
  };
  await check('at the start');
  for (let i = 0; i < 6; i++) await page.click('[data-hr="zout"]');
  const { f } = await check('zoomed out');
  assert.ok(f.width < 290, `the file got small (${Math.round(f.width)})`);
  assert.equal(await page.locator('.hr-bf .hr-bft b').isVisible(), false, 'its title made way for the buttons');
  for (let i = 0; i < 9; i++) await page.click('[data-hr="zin"]');
  await check('zoomed in');
  await shot(page, 'board-bar-fit');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a phone: Upload from your computer in Find activities closes the sheet and puts the file in the middle of the free board', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await pageFor({ width: 390, height: 844 });
  const n0 = await page.locator('.hr-bf').count();
  await page.evaluate(() => document.querySelector('[data-hr="catalog"]')?.click());
  await page.waitForSelector('.hr-csheet [data-hrupload]', { timeout: 10000 });
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('.hr-csheet [data-hrupload]')]);
  await fc.setFiles({ name: 'Middle.pdf', mimeType: 'application/pdf', buffer: pdf3() });
  await page.waitForFunction(n => document.querySelectorAll('.hr-bf').length > n, n0, { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.hr-csheet'), null, { timeout: 5000 });
  const b = await page.locator('#hr-board').boundingBox(), o = await page.locator('.hr-bf').last().boundingBox();
  const cy = o.y + o.height / 2, mid = b.y + 12 + (b.height - 12 - 96 - 120) / 2;
  assert.ok(Math.abs(cy - mid) < 90, `its middle near the free board's middle (${Math.round(cy)} vs about ${Math.round(mid)})`);
  await shot(page, 'phone-upload-middle');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// Drag a picture by itself (docs/decisions.md "Hub: drag a picture by itself"): the owner, "Should I be able to drag an
// image around in the hub on mobile?" A finger on a picture moves it and the place is saved; a tap only selects it. A
// PDF's page keeps its swipe; held, then dragged, it moves. With a mouse a PDF moves by its page too.
/** One finger (Chrome's touch events): from pts[0] through the rest; holdMs still first. */
async function finger(ctx, page, pts, { holdMs = 0 } = {}) {
  const s = await ctx.newCDPSession(page);
  await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0].x, y: pts[0].y }] });
  if (holdMs) await page.waitForTimeout(holdMs);
  for (const p of pts.slice(1)) { await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y }] }); await page.waitForTimeout(16); }
  await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const path8 = (a, dx, dy) => Array.from({ length: 9 }, (_, i) => ({ x: a.x + dx * i / 8, y: a.y + dy * i / 8 }));
async function onlyOnBoard(files) {
  const HF = await import('../../server/services/hub-files.js');
  for (const o of await HF.boardOf(teacher, cls)) await HF.setBoard(teacher, cls, { action: 'remove', id: o.id });
  for (const [buf, name, at] of files) { const r = await HF.saveFile(teacher, cls, buf, name); await HF.setBoard(teacher, cls, { action: 'add', fileId: r.file.id, ...at }); }
  return async () => await HF.boardOf(teacher, cls);
}
const mid = b => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

test('a phone: a finger drags a picture by itself and its place is saved; a tap only selects it; a PDF held, then dragged, moves', { timeout: 150000 }, async t => {
  if (skip) return t.skip(skip);
  const board = await onlyOnBoard([[PNG, 'Map.png', { x: 300, y: 260, w: 480, h: 360 }], [pdf3(), 'Held deck.pdf', { x: 1000, y: 260, w: 480, h: 340 }]]);
  const { ctx, page, errors } = await pageFor({ width: 390, height: 844 });
  const img = '.hr-bf[data-kind="image"]', pdf = '.hr-bf[data-kind="pdf"]';
  await page.waitForSelector(`${img} .hfv-img`, { timeout: 20000 });
  await page.waitForSelector(`${pdf} .hfv-page`, { timeout: 20000 });
  const z = await page.evaluate(() => parseFloat(document.querySelector('#hr-zoom .rm-pct')?.textContent || '100') / 100);
  const at = async () => Object.fromEntries((await board()).map(o => [o.kind, { x: o.x, y: o.y }]));
  const before = (await at());
  // a tap: selected, not moved
  const b0 = await page.locator(`${img} .hr-bfbox`).boundingBox();
  await finger(ctx, page, [mid(b0)]);
  await page.waitForFunction(s => document.querySelector(s)?.classList.contains('on'), img);
  await page.waitForTimeout(400);
  assert.deepEqual((await at()).image, before.image, 'a tap never moves it');
  // a drag on the picture itself (not its bar): it moves with the finger, and is saved
  await finger(ctx, page, path8(mid(b0), 60, 90));
  await page.waitForFunction(({ x, y }) => { const o = [...document.querySelectorAll('.hr-bf[data-kind="image"]')][0]; return o && (parseInt(o.style.left, 10) !== x || parseInt(o.style.top, 10) !== y); }, before.image);
  for (let i = 0; i < 40 && (await at()).image.y === before.image.y; i++) await page.waitForTimeout(100);
  const moved = (await at()).image;
  assert.ok(Math.abs(moved.x - before.image.x - 60 / z) < 6 / z + 2 && Math.abs(moved.y - before.image.y - 90 / z) < 6 / z + 2, `saved where the finger left it (${JSON.stringify([before.image, moved, z])})`);
  await shot(page, 'phone-image-dragged');
  // a PDF's page: a quick swipe up and down does not move it; held, then dragged, it moves
  const p0 = mid(await page.locator(`${pdf} .hr-bfbox`).boundingBox());
  await finger(ctx, page, path8(p0, 0, 40));
  await page.waitForTimeout(400);
  assert.deepEqual((await at()).pdf, before.pdf, 'a quick drag on its page leaves it');
  await finger(ctx, page, path8(p0, -40, 50), { holdMs: 650 });
  for (let i = 0; i < 40 && (await at()).pdf.y === before.pdf.y; i++) await page.waitForTimeout(100);
  assert.notDeepEqual((await at()).pdf, before.pdf, 'held, then dragged: moved and saved');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('a laptop: a mouse drags a picture or a PDF by its page; a click only selects', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  const board = await onlyOnBoard([[PNG, 'Map.png', { x: 500, y: 300, w: 480, h: 360 }], [pdf3(), 'Mouse deck.pdf', { x: 1100, y: 300, w: 480, h: 340 }]]);
  const { ctx, page, errors } = await pageFor();
  await page.waitForSelector('.hr-bf[data-kind="image"] .hfv-img', { timeout: 20000 });
  await page.waitForSelector('.hr-bf[data-kind="pdf"] .hfv-page', { timeout: 20000 });
  const at = async () => Object.fromEntries((await board()).map(o => [o.kind, { x: o.x, y: o.y }]));
  const before = (await at());
  for (const k of ['image', 'pdf']) {
    const c = mid(await page.locator(`.hr-bf[data-kind="${k}"] .hr-bfbox`).boundingBox());
    await page.mouse.click(c.x, c.y);
    await page.waitForTimeout(300);
    assert.deepEqual((await at())[k], before[k], `${k}: a click never moves it`);
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + 40, c.y + 30, { steps: 8 }); await page.mouse.up();
    for (let i = 0; i < 40 && (await at())[k].x === before[k].x; i++) await page.waitForTimeout(100);
    assert.notDeepEqual((await at())[k], before[k], `${k}: dragged by its page, moved and saved`);
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});
