// The live room in a real browser (public/js/manip-room.js, public/css/manipulatives.css), a Rekenrek on the teacher's
// area as in class 4B Math (docs/decisions.md "Manipulatives: a clean pan, and Print is the board"):
//   - dragging the board (a slow pan of the teacher's area) leaves no trail: while it moves the world is its own layer
//     (will-change), and the strip the area's left edge moved out of matches the empty board, pixel for pixel;
//   - Print with no student yet prints the board (the Rekenrek in its current state) under the task (the steps), with
//     the times in the browser's own time zone, never a work log or UTC;
//   - with students, a sheet offers their squares after the board (off until ticked) and the work log (PDF) in the
//     browser's time zone.
// WebKit is used too when Playwright has it (it is not installed here: skipped). MANIP_SHOTS=<dir> saves pictures.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const M = await import('../../server/services/manipulatives.js');
const { newBoard } = await import('../../public/js/manip-board.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p));
async function launch(type = 'chromium') {
  if (type !== 'chromium') return pw[type].launch();
  try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); }
}
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.MANIP_SHOTS || '';

const boss = await createUser({ username: 'PrintBoss', password: 'secret123', role: 'admin' });
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const oak = (await S.createSchool(boss, { name: 'Print Oak' })).school;
await S.addMember(boss, oak.id, boss.id, 'teacher', { rosterName: 'Ms Boss' });
const STEPS = [{ id: 's1', text: 'Show 7 on the top row.' }, { id: 's2', text: 'How many more make 10?' }];
/** A Rekenreks session in a new class, started from a board with a Rekenrek and two steps; kids join. */
async function session(name, kids = []) {
  const c = (await S.createClass(boss, oak.id, { name })).class;
  const b = (await M.saveBoard(boss, { tool: 'rekenreks', title: 'Rekenreks session', state: { ...newBoard('rekenreks'), __steps: STEPS } })).board;
  const s = (await M.createSession(boss, { classId: c.id, boardId: b.id })).session;
  const users = await Promise.all(
    kids.map(async k => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: k })).user.id); await S.addToClass(boss, c.id, u.id); assert.ok((await M.join(u, { code: s.code })).ok); return u; })
  );
  return { s, users };
}

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

async function open(b, who, sid, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'en-US', ...opts });
  const [name, value] = (await cookieOf(who.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/manipulatives#live/${sid}`);
  await page.waitForSelector('.rm-area[data-key="t"] .mp-bead'); await page.waitForTimeout(600);
  return { ctx, page, errors };
}
/** The pixels of a screenshot (decoded in a blank page). -> { w, h, d: number[] } */
async function pixels(ctx, png) {
  const p = await ctx.newPage();
  const out = await p.evaluate(async src => {
    const im = new Image(); im.src = src; await im.decode();
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    return { w: c.width, h: c.height, d: Array.from(x.getImageData(0, 0, c.width, c.height).data) };
  }, `data:image/png;base64,${png.toString('base64')}`);
  await p.close(); return out;
}

async function dragLeavesNoTrail(b, label) {
  const { s } = await session(`4B Math ${label}`);
  const { ctx, page, errors } = await open(b, boss, s.id);
  const desk = await page.locator('.rm-area[data-key="t"]').boundingBox();
  // The strip the desk's left edge (its border and shadow) moves out of: from just left of it to DX right of it.
  const DX = 180, clip = { x: Math.round(desk.x) - 8, y: Math.round(desk.y) + 6, width: DX - 16, height: Math.round(desk.height) - 12 };
  const before = await pixels(ctx, await page.screenshot({ clip }));
  const dark = px => { let n = 0; for (let i = 0; i < px.d.length; i += 4) if (px.d[i] + px.d[i + 1] + px.d[i + 2] < 3 * 140) n++; return n; };
  assert.ok(dark(before) > clip.height, `${label}: the desk's left edge is in the strip before the drag (${dark(before)} dark pixels)`);
  // A slow drag of the desk with the middle button (a pan): many small moves, a picture half way and at the end, still held.
  const x0 = desk.x + desk.width - 60, y0 = desk.y + desk.height - 30;
  await page.mouse.move(x0, y0); await page.mouse.down({ button: 'middle' });
  const shots = [];
  for (let i = 1; i <= 60; i++) {
    await page.mouse.move(x0 + i * (DX / 60), y0 + (i % 3) - 1); await page.waitForTimeout(8);
    if (i === 20) assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('rm-world')).willChange), 'transform', `${label}: moving, the board is its own layer`);
    if (i === 30 || i === 60) shots.push(await pixels(ctx, await page.screenshot({ clip: { ...clip, width: Math.round(DX * i / 60) - 16 } })));
  }
  await page.mouse.up({ button: 'middle' }); await page.waitForTimeout(400);
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.getElementById('rm-world')).willChange), 'transform', `${label}: still again, drawn sharp (no layer)`);
  const moved = await page.locator('.rm-area[data-key="t"]').boundingBox();
  assert.ok(Math.abs(moved.x - desk.x - DX) < 3, `${label}: the desk moved ${moved.x - desk.x}px`);
  // The reference: the same strip with the board panned far away (the empty board, the same dots: they stay put).
  await page.mouse.move(700, 800); await page.mouse.down({ button: 'middle' }); await page.mouse.move(700, 880, { steps: 4 }); await page.mouse.move(1400, 880, { steps: 8 }); await page.mouse.up({ button: 'middle' }); await page.waitForTimeout(400);
  const away = await page.locator('.rm-area[data-key="t"]').boundingBox();
  assert.ok(away.x > clip.x + DX + 20 || away.y > clip.y + clip.height + 20, `${label}: the reference strip is empty board`);
  const ref = await pixels(ctx, await page.screenshot({ clip }));
  for (const [k, px] of shots.entries()) {
    let off = 0;
    for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
      const i = (y * px.w + x) * 4, j = (y * ref.w + x) * 4;
      if (Math.abs(px.d[i] - ref.d[j]) + Math.abs(px.d[i + 1] - ref.d[j + 1]) + Math.abs(px.d[i + 2] - ref.d[j + 2]) > 24) off++;
    }
    assert.equal(off, 0, `${label}: shot ${k + 1}, the strip the desk left is clean board (${off} pixels left behind)`);
    assert.equal(dark(px), 0, `${label}: shot ${k + 1}, no dark lines`);
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/drag-${label}.png` });
  assert.deepEqual(errors, []);
  await ctx.close();
}

test('dragging the teacher\'s area with a Rekenrek on it leaves no trail on the board', async t => {
  if (skip) return t.skip(skip);
  await dragLeavesNoTrail(browser, 'chromium');
});

test('the same drag in WebKit (Safari), when Playwright has it', async t => {
  if (skip) return t.skip(skip);
  let wk = null; try { wk = await launch('webkit'); } catch { return t.skip('WebKit is not installed'); }
  try { await dragLeavesNoTrail(wk, 'webkit'); } finally { await wk.close(); }
});

test('Print with no student work prints the board and the task, with times in the browser\'s time zone', async t => {
  if (skip) return t.skip(skip);
  const { s } = await session('4B Math print');
  const ZONE = 'Pacific/Auckland';   // UTC+13 on Nov 30: a time in UTC would read 13 hours early
  const { ctx, page, errors } = await open(browser, boss, s.id, { timezoneId: ZONE });
  // The Rekenrek in its current state: 7 beads on the top row.
  await page.locator('.rm-area[data-key="t"] .mp-bead[data-r="0"][data-i="6"]').click(); await page.waitForTimeout(300);
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  const reqs = []; page.on('request', r => reqs.push(r.url()));
  await page.click('[data-rtool="menu"]'); await page.click('[data-rtool="print"]'); await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__printed), 1, 'no student yet: straight to the print dialog');
  assert.equal(await page.locator('.rm-printsheet').count(), 0, 'no sheet to choose from');
  assert.ok(!reqs.some(u => /export\.pdf/.test(u)), 'not the work log');
  const p = await page.evaluate(() => {
    const el = document.getElementById('mpp');
    return el && { h1: el.querySelector('h1').textContent, meta: [...el.querySelectorAll('.mpp-meta')].map(x => x.textContent), task: [...el.querySelectorAll('.mpp-task li')].map(x => x.textContent),
      beads: el.querySelectorAll('.mpp-board .mp-bead').length, on: el.querySelectorAll('.mpp-board .mp-bead.on').length, work: el.querySelectorAll('.mpp-sq').length, text: el.textContent };
  });
  assert.ok(p, 'the printout is on the page');
  assert.equal(p.h1, 'Rekenreks session');
  assert.match(p.meta[0], /Rekenrek/); assert.match(p.meta[0], /4B Math print/);
  assert.deepEqual(p.task, STEPS.map(x => x.text), 'the task: the steps');
  assert.ok(p.beads >= 20, `the Rekenrek is drawn (${p.beads} beads)`); assert.equal(p.on, 7, 'in its current state');
  assert.equal(p.work, 0, 'no students: no work');
  assert.doesNotMatch(p.text, /No student work yet|UTC/);
  const started = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: ZONE }).format(new Date((await M.getSession(s.id)).created_at));
  assert.ok(p.meta[1].includes(`Started ${started}`), `local time: "${p.meta[1]}" has "${started}"`);
  // In print, the printout is all there is: the room and the site's bars are not.
  await page.emulateMedia({ media: 'print' });
  assert.ok(await page.locator('#mpp').isVisible());
  assert.equal(await page.locator('main#main').isVisible(), false);
  assert.ok(await page.locator('#mpp .mpp-board .mp-rek').isVisible());
  const pdf = await page.pdf({ format: 'A4' });
  assert.ok(pdf.length > 20000, `a real printout, not a few lines of text (${pdf.length} bytes)`);
  if (SHOTS) { fs.writeFileSync(`${SHOTS}/print-board.pdf`, pdf); await page.screenshot({ path: `${SHOTS}/print-board.png`, fullPage: true }); }
  await page.emulateMedia({ media: 'screen' });
  // The dialog closed: the printout goes.
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  assert.equal(await page.locator('#mpp').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Print with students: the board first, their squares only when ticked, the work log in the browser\'s time zone', async t => {
  if (skip) return t.skip(skip);
  const { s, users } = await session('4B Math work', ['Ada Lovelace', 'Ben Okri']);
  assert.ok((await M.saveArea(users[0], s.id, users[0].id, { ...newBoard('rekenreks', { w: 600, h: 400 }) })).ok);
  const { ctx, page, errors } = await open(browser, boss, s.id, { timezoneId: 'America/Los_Angeles' });
  await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
  await page.click('[data-rtool="menu"]'); await page.click('[data-rtool="print"]');
  await page.waitForSelector('.rm-printsheet');
  assert.equal(await page.locator('[data-printwork]').isChecked(), false, 'the work is a choice, off');
  assert.match(await page.locator('.rm-printsheet a[download]').getAttribute('href'), /export\.pdf\?tz=America%2FLos_Angeles$/);
  // Just the board.
  await page.click('[data-printgo]');
  assert.equal(await page.evaluate(() => window.__printed), 1);
  assert.equal(await page.locator('#mpp .mpp-sq').count(), 0);
  assert.ok(await page.locator('#mpp .mpp-board .rm-area.teach').count());
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  // With the work: each student's square, named, after the board.
  await page.click('[data-rtool="menu"]'); await page.click('[data-rtool="print"]'); await page.waitForSelector('.rm-printsheet');
  await page.check('[data-printwork]'); await page.click('[data-printgo]');
  const names = await page.locator('#mpp .mpp-sq figcaption b').allTextContents();
  assert.deepEqual(names.sort(), ['Ada Lovelace', 'Ben Okri']);
  assert.ok(await page.evaluate(() => { const el = document.getElementById('mpp'); return el.querySelector('.mpp-board').compareDocumentPosition(el.querySelector('.mpp-work')) & Node.DOCUMENT_POSITION_FOLLOWING; }), 'the board comes first');
  // The work log, as the link asks for it: its times in that zone, not UTC.
  const r = await page.evaluate(async u => { const x = await fetch(u); return { status: x.status, text: await x.text() }; }, `/api/manipulatives/live/${s.id}/export.pdf?tz=America%2FLos_Angeles`);
  assert.equal(r.status, 200); assert.doesNotMatch(r.text, / UTC/);
  // (The title wraps onto two lines, so the time is checked on its own; Intl's narrow space before AM is a plain one.)
  const at = new Date((await M.getSession(s.id)).created_at).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', timeStyle: 'short' }).replace(/[\u202f\u00a0]/g, ' ');
  assert.ok(r.text.includes(at), `the log's start time in the browser's zone (${at})`);
  assert.doesNotMatch(r.text, /\?[AP]M/, 'no unprintable space');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the work log has what is on the teacher\'s area now: a new room\'s rekenrek, a bead just moved and a text still being written', async t => {
  if (skip) return t.skip(skip);
  // A room started without a board (its area never saved: the page draws the tool's start), as in class 4B Math.
  const c = (await S.createClass(boss, oak.id, { name: '4B Math log' })).class;
  const s = (await M.createSession(boss, { classId: c.id, tool: 'rekenreks', title: 'Rekenreks' })).session;
  const kid = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Cleo Clay' })).user.id); await S.addToClass(boss, c.id, kid.id); assert.ok((await M.join(kid, { code: s.code })).ok);
  assert.equal((await M.getSession(s.id)).room, '{}');
  const { ctx, page, errors } = await open(browser, boss, s.id, { timezoneId: 'America/New_York', acceptDownloads: true });
  // Seven beads on the top row, then a text, still being written (not committed) when Print opens.
  await page.click('.rm-area[data-key="t"] .mp-bead[data-r="0"][data-i="6"]');
  await page.click('[data-rtool="text"]');
  const box = await page.locator('.rm-area[data-key="t"] .rm-in').boundingBox();
  await page.mouse.click(box.x + box.width * 0.85, box.y + box.height * 0.2);
  await page.waitForSelector('.rm-area[data-key="t"] .mp-textin');
  await page.keyboard.type('Show 7 on the rekenrek.');
  await page.click('[data-rtool="menu"]'); await page.click('[data-rtool="print"]'); await page.waitForSelector('.rm-printsheet');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.rm-printsheet a[download]')]);
  const text = fs.readFileSync(await dl.path(), 'latin1');
  assert.doesNotMatch(text, /Nothing on the board yet/);
  assert.match(text, /Rekenrek: showing 7 \\\(row 1: 7, row 2: 0\\\)/);
  assert.match(text, /Text: Show 7 on the rekenrek\./);
  assert.match(text, /\(Task\) Tj\nT\* \(  1\. Show 7 on the rekenrek\.\) Tj/);
  // The printout says the same.
  await page.click('.rm-printsheet [data-close]');
  await page.click('[data-rtool="menu"]'); await page.click('[data-rtool="print"]'); await page.waitForSelector('.rm-printsheet');
  await page.evaluate(() => { window.print = () => {}; }); await page.click('[data-printgo]');
  assert.deepEqual(await page.locator('#mpp .mpp-task li').allTextContents(), ['Show 7 on the rekenrek.']);
  assert.deepEqual(errors, []);
  await ctx.close();
});
