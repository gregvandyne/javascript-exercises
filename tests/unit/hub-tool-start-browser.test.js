// Teaching tools on the Hub's board (docs/decisions.md "Hub: Start with my class"), in a real browser:
//   - the drawer's choice for a Manipulatives tool: Start with my class, the groups and My desk (no Whole class chip),
//     Open full page; Start with my class puts the tool on every desk (its live room) and the board becomes that room,
//     teacher view, framed with ?in=hr&host=hub (the room's own bar hidden, no bar above it);
//   - the dock drives the room: Hands shows how many are up and opens the room's hands list, Bring everyone to me
//     brings, More opens the room's menu (its End session hidden); End, back to desks asks, takes the tool off every
//     desk and the desks come back; a reload while the room runs opens it again;
//   - the projector shows the room's teacher's area while it runs;
//   - Figures, Show on my screen: a worksheet one question at a time, Next and Show answer, and the projector the same;
//   - the search finds Manipulatives tools by "math", and its sticky row covers the cards scrolled under it;
//   - the tool bar's two rows (the tool, its sentence and Cancel; Start with my class, Hand out, Full page), Hand out's
//     panel (Hand out to: the groups and My desk, or tap a desk) opening and closing, a desk tap still handing out, and
//     no overflow on a phone (360, 390, 430: Start full width, then Hand out and an icon-only Full page).
// HUBTOOL_SHOTS=<dir> saves screenshots there. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const {
  q
} = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HT = await import('../../server/services/homeroom-tools.js');
const MB = await import('../../server/services/manipulatives.js');
const LIVE = await import('../../server/services/manip-live.js');
const Fig = await import('../../server/services/figures.js');
const { newBoard } = await import('../../public/js/manip-board.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUBTOOL_SHOTS || '';
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `hubtool-${name}.png`) }); };

const boss = await createUser({ username: 'HtBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Tool Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Tool', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 7', teacherId: teacher.id })).class;
const kids = await Promise.all(
  ['Ada', 'Ben', 'Cal'].map(async n => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, cls.id, u.id); return await getUser(u.id); })
);
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const groups = (await H.roomOf(cls.id)).groups;
assert.ok((await H.saveGroups(teacher, cls, { groups, members: Object.fromEntries(kids.map((k, i) => [k.id, groups[i % groups.length].id])) })).ok);
const ws = await Fig.createWorksheet(teacher, { title: 'Angles today', grade: '4' });
for (const k of ['rectangle', 'angles']) assert.ok((await Fig.addItem(teacher, ws.id, Fig.starterItem(k))).ok);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(viewport, url = `/class/${cls.id}/hub`, deviceScaleFactor = 1) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}${url}`);
  return { ctx, page, errors };
}
const drawerOpen = async page => { if (!(await page.isVisible('#hr-panel [data-cq]'))) await page.click('#hr-rail [data-hrrail="lessons"]'); await page.waitForSelector('#hr-panel [data-cq]'); };
const room = page => page.frames().find(f => f.url().includes('host=hub'));
const wholeTool = async () => (await HT.boardList(cls)).find(x => !x.ids) || null;

test('Start with my class: the board becomes the room, every desk gets it, the dock runs it, End takes it off', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open({ width: 1280, height: 800 });
  await page.waitForSelector('#hr-dock .hr-dockb');
  await drawerOpen(page);
  // "math" finds the Manipulatives tools (each carries the subject math)
  await page.fill('#hr-panel [data-cq]', 'math rekenreks');
  await page.waitForTimeout(200);
  assert.ok(await page.isVisible('#hr-panel [data-hritem="T:manip:rekenreks"]'), '"math rekenreks" finds Rekenreks');
  await page.fill('#hr-panel [data-cq]', 'base ten');
  await page.click('#hr-panel [data-hritem="T:manip:base-ten-blocks"]');
  // the choice: Start with my class, Hand out (a group or My desk, no Whole class chip), Full page
  await page.waitForSelector('#hr-givebar [data-hr="toolstart"]');
  assert.equal(await page.isVisible('#hr-groupchips [data-hrto="all"]'), false, 'the drawer\'s Whole class chip steps aside too');
  assert.equal(await page.isVisible('#hr-givehint'), false, 'and its tap hint');
  await page.click('#hr-givebar [data-hr="handout"]');
  assert.equal(await page.locator('#hr-givebar .hr-gchip.whole').count(), 0, 'no Whole class chip for a tool');
  assert.ok(await page.isVisible('#hr-givebar [data-hrto="me"]'), 'My desk');
  assert.equal(await page.getAttribute('#hr-givebar .hr-givefull', 'href'), '/manipulatives#base-ten-blocks');
  await shot(page, 'choice');
  await page.click('#hr-givebar [data-hr="toolstart"]');
  await page.waitForSelector('.hr-croom .hr-crframe');
  const src = await page.getAttribute('.hr-crframe', 'src');
  assert.match(src, /^\/manipulatives\?in=hr&host=hub#live\/[A-Za-z0-9_-]+$/);
  const x = await wholeTool(); assert.ok(x && x.tool === 'base-ten-blocks' && x.open, 'the tool is on every desk, its room open');
  assert.equal(src.split('#live/')[1], x.session);
  for (const k of kids) assert.ok((await HT.deskCards(cls, k)).some(c => c.tool === 'base-ten-blocks' && c.href.endsWith(x.session)), `${k.display_name} has its card`);
  // the room's own bar is hidden (body.mp-onhub), nothing above the room, the Hub's dock is the room's
  await page.waitForSelector('#hr-roomdock [data-rd="hands"]', { timeout: 15000 });
  const f = room(page);
  assert.equal(await f.evaluate(() => document.body.classList.contains('mp-onhub')), true);
  assert.equal(await f.evaluate(() => getComputedStyle(document.getElementById('rm-bar')).visibility), 'hidden');
  assert.equal(await page.isVisible('#hr-dock'), false, 'the Hub dock steps aside for the room dock');
  const top = await page.evaluate(() => [document.querySelector('.hr-croom').getBoundingClientRect().top, document.getElementById('hr-stage').getBoundingClientRect().top]);
  assert.ok(Math.abs(top[0] - top[1]) < 2, 'the room starts at the top of the board region');
  // the palette: the Add tile (named, focusable) in place of the three "Add a ..." buttons
  await f.waitForSelector('#rm-pal .mp-palette[data-hradd][tabindex="0"]');
  // a student raises a hand: the dock says how many, and Hands opens the room's own list
  await MB.join(kids[0], { id: x.session }); assert.ok((await MB.hand(kids[0], x.session, { up: true })).ok);
  await page.waitForFunction(() => /1/.test(document.querySelector('#hr-roomdock [data-rd="hands"]')?.textContent || ''), null, { timeout: 15000 });
  await page.click('#hr-roomdock [data-rd="hands"]');
  await f.waitForSelector('#rm-handlist .rm-handlist');
  await page.click('#hr-roomdock [data-rd="hands"]');
  // Bring everyone to me goes through the room's own button
  const seq = LIVE.bringOf(x.session).seq;
  await page.click('#hr-roomdock [data-rd="bring"]');
  await page.waitForFunction(() => true); await page.waitForTimeout(800);
  assert.ok(LIVE.bringOf(x.session).seq > seq, 'Bring everyone to me reached the room');
  // More: the room's menu, without End session
  await page.click('#hr-roomdock [data-rd="more"]');
  await f.waitForSelector('#rm-menu .rm-menu');
  assert.equal(await f.isVisible('#rm-menu .rm-menu-foot'), false);
  await page.click('#hr-roomdock [data-rd="more"]');
  // the tool chip's menu opens (staging recheck of #809: it closed on the same click) and closes again
  await page.click('#hr-roomdock [data-rd="chip"]');
  await page.waitForSelector('#hr-roomdock .hr-rdpop [data-rd="switch"]', { timeout: 5000 });
  assert.equal(await page.getAttribute('#hr-roomdock [data-rd="chip"]', 'aria-expanded'), 'true');
  await page.click('#hr-roomdock [data-rd="chip"]');
  await page.waitForFunction(() => !document.querySelector('#hr-roomdock .hr-rdpop'));
  // a desk's Ask my teacher reaches the Hub's Hands: the room dock counts it and opens the Hub's Hands panel
  await q.run('INSERT INTO homeroom_asks(id, class_id, user_id, kind, text, at) VALUES (?,?,?,?,?,?)', 'htask1', cls.id, kids[1].id, 'help', '', Date.now());
  await page.waitForSelector('#hr-roomdock [data-hrpanel="hands"]', { timeout: 30000 });
  assert.match(await page.textContent('#hr-roomdock [data-hrpanel="hands"]'), /2/, 'the room hand and the desk question, one count');
  await page.click('#hr-roomdock [data-hrpanel="hands"]');
  await page.waitForSelector('#hr-flpanel:not([hidden])', { timeout: 5000 });
  assert.ok(await page.isVisible('#hr-flpanel'), 'the Hands panel shows over the room');
  // a question from a desk while class isn't started is not "from home": no At home label, the list is just Questions
  assert.equal(await page.locator('#hr-flpanel .hr-askrow .k-home').count(), 0, 'no At home label for a student not marked at home');
  assert.match(await page.textContent('#hr-flpanel'), /Questions/);
  assert.doesNotMatch(await page.textContent('#hr-flpanel'), /From home/);
  await q.run('UPDATE homeroom_asks SET answered_at=? WHERE id=?', Date.now(), 'htask1');
  await page.click('#hr-flpanel .hr-flclose');
  // a board with steps: the dock gets the room's Back, Step n of N and Next
  const sess = await MB.getSession(x.session), rst = JSON.parse(sess.room || '{}');
  rst.__steps = [{ id: 's1', text: 'Show 34 with rods and units' }, { id: 's2', text: 'Now show 43' }];
  await q.run('UPDATE manip_sessions SET room=?, room_at=? WHERE id=?', JSON.stringify(rst), Date.now(), x.session); LIVE.publish(x.session, { t: 'dirty' });
  await page.waitForSelector('#hr-roomdock [data-rd="next"]', { timeout: 15000 });
  assert.match(await page.textContent('#hr-roomdock .hr-rdstepnow'), /1/);
  await page.click('#hr-roomdock [data-rd="next"]');
  await page.waitForFunction(() => /2/.test(document.querySelector('#hr-roomdock .hr-rdstepnow')?.textContent || ''), null, { timeout: 10000 });
  await shot(page, 'room');
  // the projector shows the room's teacher's area
  const pj = await ctx.newPage(); await pj.goto(`${BASE}/class/${cls.id}/hub/projector`);
  await pj.waitForSelector('.hr-projroom .hr-mscreen', { timeout: 10000 });
  assert.match(await pj.textContent('.hr-projrbar'), /Base Ten Blocks/);
  await pj.close();
  // a reload while it runs opens the room again
  await page.reload();
  await page.waitForSelector('#hr-roomdock [data-rd="end"]', { timeout: 15000 });
  // End, back to desks: asks, takes it off every desk, the desks come back (the work is kept)
  await page.click('#hr-roomdock [data-rd="end"]');
  await page.click('dialog [data-ob="ok"]');
  await page.waitForSelector('.hr-croom', { state: 'detached' });
  assert.equal(await wholeTool(), null, 'off every desk');
  assert.equal((await MB.getSession(x.session)).status, 'ended');
  assert.ok(await page.isVisible('#hr-dock .hr-dockb'), 'the Hub dock is back');
  // a room ended anywhere else (End session on the Manipulatives page): the layer closes by itself, the desks come back
  const again = await HT.handOutTool(teacher, cls, { tool: 'rekenreks', to: { kind: 'all' }, board: true }); assert.ok(again.ok);
  await page.reload(); await page.waitForSelector('#hr-roomdock [data-rd="end"]', { timeout: 15000 });
  assert.ok((await MB.end(teacher, again.session.id)).ok);
  await page.waitForSelector('.hr-croom', { state: 'detached', timeout: 40000 });
  assert.ok(await page.isVisible('#hr-dock .hr-dockb'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('Figures, Show on my screen: one question at a time, Show answer, and the projector the same', { timeout: 180000 }, async t => {
  if (skip) return t.skip(skip);
  const { ctx, page, errors } = await open({ width: 1280, height: 800 });
  await page.waitForSelector('#hr-dock .hr-dockb');
  await drawerOpen(page);
  await page.fill('#hr-panel [data-cq]', 'figures');
  await page.click('#hr-panel [data-hritem="T:figures"]');
  await page.click('#hr-givebar [data-hr="toolstart"]');
  await page.click(`[data-fsw="${ws.id}"]`);
  await page.waitForSelector('.hr-figscreen .hr-fsfig svg');
  assert.match(await page.textContent('.hr-figscreen .hr-fsn'), /1 of 2/);
  await page.click('[data-fs="next"]');
  await page.waitForFunction(() => /2 of 2/.test(document.querySelector('.hr-figscreen .hr-fsn')?.textContent || ''));
  assert.equal(await page.isVisible('.hr-figscreen .hr-fsans'), false, 'the answer hidden at first');
  const pj = await ctx.newPage(); await pj.goto(`${BASE}/class/${cls.id}/hub/projector`);
  await pj.waitForSelector('.hr-projfig .hr-fsfig svg');
  assert.match(await pj.textContent('.hr-projfig .hr-fsn'), /2 of 2/);
  assert.equal(await pj.locator('.hr-projfig .hr-fsans').count(), 0, 'no answer on the projector yet');
  await page.click('[data-fs="ans"]');
  await page.waitForSelector('.hr-figscreen .hr-fsans');
  await pj.waitForSelector('.hr-projfig .hr-fsans', { timeout: 10000 });
  await shot(pj, 'figures-projector');
  // a reload shows it again; Close, back to desks stops it everywhere
  await page.reload(); await page.waitForSelector('.hr-figscreen .hr-fsfig svg');
  await page.click('[data-fs="close"]');
  await pj.waitForSelector('.hr-projfig', { state: 'detached', timeout: 10000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the search row stays on top of the cards it scrolls over, in the drawer and the phone sheet', { timeout: 120000 }, async t => {
  if (skip) return t.skip(skip);
  for (const vp of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    const { ctx, page } = await open(vp);
    await page.waitForSelector('#hr-dock', { state: 'attached' });
    let box;
    if (vp.width < 820) {
      await page.click('#hr-rail [data-hrrail="lessons"]'); await page.click('#hr-panel [data-hr="catalog"]');
      box = '.sheet'; await page.waitForSelector('.hr-csheet .hr-cfind');
    } else { await drawerOpen(page); box = '#hr-panel'; }
    // scroll the cards under the sticky row, then look at the strip above it and its sides
    await page.evaluate(sel => { const b = document.querySelector(sel); b.scrollTop = 600; }, box);
    await page.waitForTimeout(200);
    const hits = await page.evaluate(sel => {
      const b = document.querySelector(sel), f = b.querySelector('.hr-cfind'), r = f.getBoundingClientRect(), br = b.getBoundingClientRect();
      const pts = [[br.left + 30, br.top + 3], [(br.left + br.right) / 2, br.top + 3], [br.right - 30, br.top + 3], [br.left + 30, r.top + r.height / 2], [br.right - 12, r.top + r.height / 2]];
      return pts.map(([x, y]) => { const el = document.elementFromPoint(x, y); return el && el.closest('.hr-ccard, .hr-cc') ? 'card' : 'ok'; });
    }, box);
    assert.deepEqual(hits, ['ok', 'ok', 'ok', 'ok', 'ok'], `${vp.width}: no card shows around the search row`);
    await ctx.close();
  }
});

test('the tool bar: two rows, Hand out opens the groups and My desk, a desk tap hands out, no overflow on a phone', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  // (a phone: the drawer's Find activities sheet)
  const pickPhone = async (page, id, q) => {
    if (!(await page.isVisible('#hr-panel [data-hr="catalog"]'))) await page.click('#hr-rail [data-hrrail="lessons"]');
    await page.click('#hr-panel [data-hr="catalog"]'); await page.waitForSelector('.hr-csheet .hr-cfind');
    await page.fill('.hr-csheet [data-cq]', q); await page.click(`.hr-csheet [data-hritem="${id}"]`);
    await page.waitForSelector('#hr-givebar:not([hidden]) [data-hr="toolstart"]');
  };
  const pickTool = async (page, id, q) => { await drawerOpen(page); await page.fill('#hr-panel [data-cq]', q); await page.click(`#hr-panel [data-hritem="${id}"]`); await page.waitForSelector('#hr-givebar:not([hidden]) [data-hr="toolstart"]'); };
  const rows = page => page.evaluate(() => {
    const bar = document.getElementById('hr-givebar'), top = el => el ? Math.round(el.getBoundingClientRect().top) : null;
    const choice = bar.querySelector('.hr-givechoice');
    return {
      title: top(bar.querySelector('.hr-givet b')), cancel: top(bar.querySelector('[data-hr="unpick"]')),
      start: top(bar.querySelector('[data-hr="toolstart"]')), hand: top(bar.querySelector('[data-hr="handout"]')), full: top(bar.querySelector('.hr-givefull')),
      lead: bar.querySelector('.hr-givet > span').textContent.trim(), between: [...choice.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).length + choice.querySelectorAll(':scope > span').length,
    };
  });
  const SHOTDIR = process.env.HUBTOOL_SHOTS2 || '';
  const shot2 = async (page, name) => { if (!SHOTDIR) return; fs.mkdirSync(SHOTDIR, { recursive: true }); await page.screenshot({ path: path.join(SHOTDIR, `${name}.png`) }); };
  // a laptop: row 1 the tool, its one sentence and Cancel; row 2 Start with my class, Hand out, Full page, nothing between
  {
    const { ctx, page, errors } = await open({ width: 1280, height: 800 }, undefined, 2);
    await page.waitForSelector('#hr-dock .hr-dockb');
    await pickTool(page, 'T:manip:rekenreks', 'rekenreks');
    const r = await rows(page);
    assert.equal(r.lead, 'Your board becomes the room and every desk gets it.');
    assert.ok(r.start > r.title + 10 && r.start > r.cancel + 10, 'the buttons sit under the title row');
    assert.ok(Math.abs(r.start - r.hand) < 3 && Math.abs(r.start - r.full) < 3, 'Start, Hand out and Full page on one row');
    assert.equal(r.between, 0, 'no text between the buttons');
    assert.match(await page.textContent('#hr-givebar [data-hr="handout"]'), /Hand out/);
    assert.match(await page.textContent('#hr-givebar .hr-givefull'), /Full page/);
    assert.equal(await page.getAttribute('#hr-givebar .hr-givefull', 'href'), '/manipulatives#rekenreks');
    assert.doesNotMatch(await page.textContent('#hr-givebar'), /or tap a desk/, 'the hint waits for Hand out');
    // Hand out closed: no group chips or My desk in the bar
    assert.equal(await page.getAttribute('#hr-givebar [data-hr="handout"]', 'aria-expanded'), 'false');
    assert.equal(await page.locator('#hr-givebar [data-hrto]').count(), 0);
    await shot2(page, 'tool-1280-closed');
    // Hand out opens the panel: Hand out to, the groups, My desk and the hint; no Whole class chip
    await page.click('#hr-givebar [data-hr="handout"]');
    await page.waitForSelector('#hr-givebar .hr-gtpanel');
    assert.equal(await page.getAttribute('#hr-givebar [data-hr="handout"]', 'aria-expanded'), 'true');
    assert.match(await page.textContent('#hr-givebar .hr-gtto'), /Hand out to/);
    for (const g of groups) assert.ok(await page.isVisible(`#hr-givebar [data-hrto="group:${g.id}"]`), `the ${g.id} chip`);
    assert.ok(await page.isVisible('#hr-givebar [data-hrto="me"]'), 'My desk');
    assert.equal(await page.locator('#hr-givebar [data-hrto="all"]').count(), 0, 'no Whole class chip');
    assert.match(await page.textContent('#hr-givebar .hr-gtpanel'), /or tap a desk on the board/);
    await shot2(page, 'tool-1280-handout');
    // it closes again, and it shuts when the pick changes
    await page.click('#hr-givebar [data-hr="handout"]');
    await page.waitForSelector('#hr-givebar .hr-gtpanel', { state: 'detached' });
    await page.click('#hr-givebar [data-hr="handout"]');
    await page.waitForSelector('#hr-givebar .hr-gtpanel');
    await page.fill('#hr-panel [data-cq]', 'base ten');
    await page.click('#hr-panel [data-hritem="T:manip:base-ten-blocks"]');
    await page.waitForFunction(() => /Base Ten/.test(document.querySelector('#hr-givebar .hr-givet b')?.textContent || ''));
    assert.equal(await page.locator('#hr-givebar .hr-gtpanel').count(), 0, 'a new pick starts closed');
    // a desk tap still hands out (the sheet, then Put on desks)
    await page.click(`.hr-desk[data-sid="${kids[1].id}"]`, { position: { x: 40, y: 30 } });
    await page.waitForSelector('.hr-giveform');
    await page.click('.hr-giveok');
    await page.waitForSelector('.toast');
    const given = (await HT.storedOf(cls.id)).find(x => x.tool === 'base-ten-blocks');
    assert.ok(given && given.students.includes(kids[1].id), 'handed out to the desk tapped');
    assert.ok((await HT.removeTool(teacher, cls, given.id)).ok);
    // Figures: Show on my screen and Full page, no Hand out
    await pickTool(page, 'T:figures', 'figures');
    assert.equal(await page.locator('#hr-givebar [data-hr="handout"]').count(), 0, 'Figures has no Hand out');
    assert.match(await page.textContent('#hr-givebar [data-hr="toolstart"]'), /Show on my screen/);
    assert.equal(await page.getAttribute('#hr-givebar .hr-givefull', 'href'), '/figures');
    await shot2(page, 'figures-1280');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
  // a phone: Start the full width, then Hand out and an icon-only Full page (named); nothing runs off the edge
  for (const width of [360, 390, 430]) {
    const { ctx, page, errors } = await open({ width, height: 844 }, undefined, 2);
    await page.waitForSelector('#hr-dock', { state: 'attached' });
    await pickPhone(page, 'T:manip:rekenreks', 'rekenreks');
    await page.waitForTimeout(300);
    const fits = () => page.evaluate(() => {
      const bar = document.getElementById('hr-givebar'), b = bar.getBoundingClientRect();
      const out = [...bar.querySelectorAll('*')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > b.right + 1 || r.left < b.left - 1); }).map(el => el.className || el.tagName);
      return { out, page: document.documentElement.scrollWidth <= innerWidth, inside: b.right <= innerWidth && b.left >= 0, wide: bar.scrollWidth <= bar.clientWidth };
    });
    let f = await fits();
    assert.deepEqual(f, { out: [], page: true, inside: true, wide: true }, `${width}: the bar fits`);
    const box = sel => page.locator(`#hr-givebar ${sel}`).boundingBox();
    const [start, hand, full, choice] = await Promise.all([box('[data-hr="toolstart"]'), box('[data-hr="handout"]'), box('.hr-givefull'), box('.hr-givechoice')]);
    assert.ok(start.width > choice.width - 4, `${width}: Start runs the full width`);
    assert.ok(hand.y > start.y + 10 && Math.abs(hand.y - full.y) < 3, `${width}: then Hand out and Full page on one row`);
    assert.ok(full.width < 60, `${width}: Full page is an icon`);
    assert.equal(await page.isVisible('#hr-givebar .hr-gtfull'), false);
    assert.equal(await page.getAttribute('#hr-givebar .hr-givefull', 'aria-label'), 'Full page');
    if (width === 390) await shot2(page, 'tool-390-closed');
    await page.click('#hr-givebar [data-hr="handout"]');
    await page.waitForSelector('#hr-givebar .hr-gtpanel');
    await page.waitForTimeout(200);
    f = await fits();
    assert.deepEqual(f, { out: [], page: true, inside: true, wide: true }, `${width}: the bar fits with Hand out open`);
    assert.ok(await page.isVisible('#hr-givebar [data-hrto="me"]'));
    if (width === 390) {
      await shot2(page, 'tool-390-handout');
      await pickPhone(page, 'T:figures', 'figures');
      await page.waitForTimeout(200);
      f = await fits();
      assert.deepEqual(f, { out: [], page: true, inside: true, wide: true }, '390: Figures fits');
      await shot2(page, 'figures-390');
    }
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

// The staging recheck of #815: while the class's tool room runs, a saved board or another tool picked in Activities (or
// after the dock's Switch tool) shows its yellow bar over the room, and Start with my class asks first (Load ...? for a
// board of the running tool, the swap for another tool); the Oomba bubble and its pill stay tappable over the room,
// clear of the room dock's End. At 1280 and 390. HUBROOM_SHOTS=<dir> saves the bar over the room.
test('while a room runs: a saved board or another tool picked shows its bar over the room, Start asks first; the chat bubble stays on top', { timeout: 280000 }, async t => {
  if (skip) return t.skip(skip);
  const ROOMSHOTS = process.env.HUBROOM_SHOTS || '';
  const shot3 = async (page, name) => { if (!ROOMSHOTS) return; fs.mkdirSync(ROOMSHOTS, { recursive: true }); await page.screenshot({ path: path.join(ROOMSHOTS, `${name}.png`) }); };
  const r0 = await MB.saveBoard(teacher, { tool: 'base-ten-blocks', title: 'Tens and ones today', state: JSON.stringify(newBoard('base-ten-blocks')) });
  assert.ok(r0.ok, JSON.stringify(r0));
  const bid = r0.board.id;
  // (what is on top at an element's center: the element itself, or something inside it)
  const onTop = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); if (!el) return 'missing'; const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit && (hit === el || el.contains(hit)) ? 'top' : hit ? `${hit.tagName}.${hit.className}` : 'none'; }, sel);
  const overlap = (page, a, b) => page.evaluate(([x, y]) => { const p = document.querySelector(x)?.getBoundingClientRect(), q2 = document.querySelector(y)?.getBoundingClientRect(); return !!p && !!q2 && p.left < q2.right && q2.left < p.right && p.top < q2.bottom && q2.top < p.bottom; }, [a, b]);
  const confirmAsk = async (page, re) => { await page.waitForSelector('dialog[open] [data-ob="ok"]', { timeout: 10000 }); assert.match(await page.textContent('dialog[open]'), re); await page.click('dialog[open] [data-ob="ok"]'); };
  for (const [vp, tag] of [[{ width: 1280, height: 800 }, '1280'], [{ width: 390, height: 844 }, '390']]) {
    for (const x of await HT.boardList(cls)) await HT.removeTool(teacher, cls, x.id);
    const run = await HT.handOutTool(teacher, cls, { tool: 'base-ten-blocks', to: { kind: 'all' }, board: true }); assert.ok(run.ok);
    await q.run('UPDATE manip_sessions SET room=? WHERE id=?', JSON.stringify({ v: 2, objects: [] }), run.session.id);
    const { ctx, page, errors } = await open(vp, undefined, 2);
    await page.waitForSelector('#hr-roomdock [data-rd="end"]', { timeout: 15000 });
    await page.waitForTimeout(600);
    // (d) the chat's bubble is on top of the room, clear of End; minimized, its pill too
    await page.waitForSelector('#oc-bubble:not([hidden])', { timeout: 15000 });
    assert.equal(await onTop(page, '#oc-bubble'), 'top', `${tag}: the bubble is on top over the room`);
    assert.equal(await overlap(page, '#oc-bubble', '#hr-roomdock .hr-rdend'), false, `${tag}: the bubble clear of End`);
    assert.equal(await onTop(page, '#hr-roomdock .hr-rdend'), 'top', `${tag}: End still on top`);
    if (await page.isVisible('#oc-tuck')) {
      await page.click('#oc-tuck');
      await page.waitForSelector('#oc-bubble.oc-pill');
      assert.equal(await onTop(page, '#oc-bubble'), 'top', `${tag}: the pill is on top over the room`);
      assert.equal(await overlap(page, '#oc-bubble', '#hr-roomdock .hr-rdend'), false, `${tag}: the pill clear of End`);
      await page.evaluate(() => { try { for (const k of Object.keys(localStorage)) if (k.startsWith('oc-tuck')) localStorage.removeItem(k); } catch { /* */ } });
    }
    // (a) a saved board of the running tool, picked: the bar over the room; Start asks Load ...?, then the board is the teacher's area
    const pickIn = async (id, qs) => {
      if (vp.width >= 820) { await drawerOpen(page); await page.fill('#hr-panel [data-cq]', qs); await page.click(`#hr-panel [data-hritem="${id}"]`); return; }
      await page.click('#hr-panel [data-hr="catalog"]'); await page.waitForSelector('.hr-csheet .hr-cfind');
      await page.fill('.hr-csheet [data-cq]', qs); await page.click(`.hr-csheet [data-hritem="${id}"]`);
    };
    const switchTool = async () => {
      await page.click('#hr-roomdock [data-rd="chip"]');
      await page.click('#hr-roomdock .hr-rdpop [data-rd="switch"]');
      await page.waitForSelector(vp.width >= 820 ? '#hr-panel [data-cq]' : '#hr-panel [data-hr="catalog"]', { state: 'visible', timeout: 5000 });
    };
    if (vp.width >= 820) await pickIn(`B:${bid}`, 'tens and ones today'); else { await switchTool(); await pickIn(`B:${bid}`, 'tens and ones today'); }
    await page.waitForSelector('#hr-givebar:not([hidden]) [data-hr="toolstart"]', { state: 'visible', timeout: 5000 });
    assert.equal(await onTop(page, '#hr-givebar [data-hr="toolstart"]'), 'top', `${tag}: the board's Start with my class is on top of the room`);
    assert.match(await page.textContent('#hr-givebar .hr-givet b'), /Tens and ones today/);
    // Hand out still opens its groups over the room (no tap-a-desk hint: the desks are under the room)
    await page.click('#hr-givebar [data-hr="handout"]');
    await page.waitForSelector('#hr-givebar .hr-gtpanel');
    assert.equal(await onTop(page, `#hr-givebar [data-hrto="group:${groups[0].id}"]`), 'top');
    assert.equal(await page.locator('#hr-givebar .hr-gthint').count(), 0, 'no tap-a-desk hint over the room');
    await page.waitForTimeout(300);
    await shot3(page, `bar-over-room-board-${tag}`);
    await page.click('#hr-givebar [data-hr="handout"]');
    await page.click('#hr-givebar [data-hr="toolstart"]');
    await confirmAsk(page, /Load “Tens and ones today”\?/);
    await page.waitForFunction(sid => { const f = document.querySelector('.hr-crframe'); return !!f && f.src.includes(sid); }, run.session.id, { timeout: 15000 });
    await page.waitForFunction(() => document.getElementById('hr-givebar')?.hidden, null, { timeout: 5000 });
    { const roomObjs = async () => JSON.parse((await MB.getSession(run.session.id)).room || '{}').objects || [];
      let objs = await roomObjs();   // the room is saved a moment after it loads (on Postgres, after the bar has gone)
      for (let i = 0; i < 50 && !objs.some(o => o.k === 'pv-chart'); i++) { await page.waitForTimeout(100); objs = await roomObjs(); }
      assert.ok(objs.some(o => o.k === 'pv-chart'), `${tag}: the board is in the teacher's area (it has: ${JSON.stringify(objs.map(o => o.k))})`); }
    // (b) Switch tool, another tool picked: the bar over the room; Start asks to end the running tool, then swaps
    await page.waitForSelector('#hr-roomdock [data-rd="chip"]', { timeout: 15000 });
    await switchTool();
    await pickIn('T:manip:rekenreks', 'rekenreks');
    await page.waitForSelector('#hr-givebar:not([hidden]) [data-hr="toolstart"]', { state: 'visible', timeout: 5000 });
    assert.equal(await onTop(page, '#hr-givebar [data-hr="toolstart"]'), 'top', `${tag}: after Switch tool the bar is on top of the room`);
    await page.waitForTimeout(300);
    await shot3(page, `bar-over-room-switch-${tag}`);
    await page.click('#hr-givebar [data-hr="toolstart"]');
    await confirmAsk(page, /Base Ten Blocks/);
    await page.waitForFunction(() => /Rekenreks/i.test(document.querySelector('#hr-roomdock .hr-rdchip')?.getAttribute('aria-label') || ''), null, { timeout: 20000 });
    assert.equal((await wholeTool()).tool, 'rekenreks', `${tag}: the room swapped`);
    assert.equal((await MB.getSession(run.session.id)).status, 'ended', `${tag}: the old room ended`);
    assert.equal(await onTop(page, '#oc-bubble'), 'top', `${tag}: the bubble still on top`);
    assert.deepEqual(errors.filter(e => !/ResizeObserver/.test(e)), [], `${tag}: no page errors`);
    await ctx.close();
  }
  for (const x of await HT.boardList(cls)) await HT.removeTool(teacher, cls, x.id);
});
