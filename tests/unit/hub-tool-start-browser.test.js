// Teaching tools on the Hub's board (docs/decisions.md "Hub: Start with my class"), in a real browser:
//   - the drawer's choice for a Manipulatives tool: Start with my class, the groups and My desk (no Whole class chip),
//     Open full page; Start with my class puts the tool on every desk (its live room) and the board becomes that room,
//     teacher view, framed with ?in=hr&host=hub (the room's own bar hidden, no bar above it);
//   - the dock drives the room: Hands shows how many are up and opens the room's hands list, Bring everyone to me
//     brings, More opens the room's menu (its End session hidden); End, back to desks asks, takes the tool off every
//     desk and the desks come back; a reload while the room runs opens it again;
//   - the projector shows the room's teacher's area while it runs;
//   - Figures, Show on my screen: a worksheet one question at a time, Next and Show answer, and the projector the same;
//   - the search finds Manipulatives tools by "math", and its sticky row covers the cards scrolled under it.
// HUBTOOL_SHOTS=<dir> saves screenshots there. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
const { q } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HT = await import('../../server/services/homeroom-tools.js');
const MB = await import('../../server/services/manipulatives.js');
const LIVE = await import('../../server/services/manip-live.js');
const Fig = await import('../../server/services/figures.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUBTOOL_SHOTS || '';
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `hubtool-${name}.png`) }); };

const boss = createUser({ username: 'HtBoss', password: 'secret123', role: 'admin' });
const oak = S.createSchool(boss, { name: 'Tool Oak' }).school;
const teacher = getUser(S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Tool', role: 'teacher' }).user.id);
TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = S.createClass(boss, oak.id, { name: 'Room 7', teacherId: teacher.id }).class;
const kids = ['Ada', 'Ben', 'Cal'].map(n => { const u = getUser(S.createSchoolAccount(boss, oak.id, { rosterName: n }).user.id); S.addToClass(boss, cls.id, u.id); return getUser(u.id); });
H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const ws = Fig.createWorksheet(teacher, { title: 'Angles today', grade: '4' });
for (const k of ['rectangle', 'angles']) assert.ok(Fig.addItem(teacher, ws.id, Fig.starterItem(k)).ok);
const cookieOf = id => { let c = ''; startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(viewport, url = `/class/${cls.id}/hub`) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const [name, value] = cookieOf(teacher.id).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}${url}`);
  return { ctx, page, errors };
}
const drawerOpen = async page => { if (!(await page.isVisible('#hr-panel [data-cq]'))) await page.click('#hr-rail [data-hrrail="lessons"]'); await page.waitForSelector('#hr-panel [data-cq]'); };
const room = page => page.frames().find(f => f.url().includes('host=hub'));
const wholeTool = () => HT.boardList(cls).find(x => !x.ids) || null;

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
  // the choice: Start with my class, a group or My desk (no Whole class chip), Open full page
  await page.waitForSelector('#hr-givebar [data-hr="toolstart"]');
  assert.equal(await page.locator('#hr-givebar .hr-gchip.whole').count(), 0, 'no Whole class chip for a tool');
  assert.equal(await page.isVisible('#hr-groupchips [data-hrto="all"]'), false, 'the drawer\'s Whole class chip steps aside too');
  assert.equal(await page.isVisible('#hr-givehint'), false, 'and its tap hint');
  assert.ok(await page.isVisible('#hr-givebar [data-hrto="me"]'), 'My desk');
  assert.equal(await page.getAttribute('#hr-givebar .hr-givefull', 'href'), '/manipulatives#base-ten-blocks');
  await shot(page, 'choice');
  await page.click('#hr-givebar [data-hr="toolstart"]');
  await page.waitForSelector('.hr-croom .hr-crframe');
  const src = await page.getAttribute('.hr-crframe', 'src');
  assert.match(src, /^\/manipulatives\?in=hr&host=hub#live\/[A-Za-z0-9_-]+$/);
  const x = wholeTool(); assert.ok(x && x.tool === 'base-ten-blocks' && x.open, 'the tool is on every desk, its room open');
  assert.equal(src.split('#live/')[1], x.session);
  for (const k of kids) assert.ok(HT.deskCards(cls, k).some(c => c.tool === 'base-ten-blocks' && c.href.endsWith(x.session)), `${k.display_name} has its card`);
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
  MB.join(kids[0], { id: x.session }); assert.ok(MB.hand(kids[0], x.session, { up: true }).ok);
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
  q.run('INSERT INTO homeroom_asks(id, class_id, user_id, kind, text, at) VALUES (?,?,?,?,?,?)', 'htask1', cls.id, kids[1].id, 'help', '', Date.now());
  await page.waitForSelector('#hr-roomdock [data-hrpanel="hands"]', { timeout: 30000 });
  assert.match(await page.textContent('#hr-roomdock [data-hrpanel="hands"]'), /2/, 'the room hand and the desk question, one count');
  await page.click('#hr-roomdock [data-hrpanel="hands"]');
  await page.waitForSelector('#hr-flpanel:not([hidden])', { timeout: 5000 });
  assert.ok(await page.isVisible('#hr-flpanel'), 'the Hands panel shows over the room');
  // a question from a desk while class isn't started is not "from home": no At home label, the list is just Questions
  assert.equal(await page.locator('#hr-flpanel .hr-askrow .k-home').count(), 0, 'no At home label for a student not marked at home');
  assert.match(await page.textContent('#hr-flpanel'), /Questions/);
  assert.doesNotMatch(await page.textContent('#hr-flpanel'), /From home/);
  q.run('UPDATE homeroom_asks SET answered_at=? WHERE id=?', Date.now(), 'htask1');
  await page.click('#hr-flpanel .hr-flclose');
  // a board with steps: the dock gets the room's Back, Step n of N and Next
  const sess = MB.getSession(x.session), rst = JSON.parse(sess.room || '{}');
  rst.__steps = [{ id: 's1', text: 'Show 34 with rods and units' }, { id: 's2', text: 'Now show 43' }];
  q.run('UPDATE manip_sessions SET room=?, room_at=? WHERE id=?', JSON.stringify(rst), Date.now(), x.session); LIVE.publish(x.session, { t: 'dirty' });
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
  assert.equal(wholeTool(), null, 'off every desk');
  assert.equal(MB.getSession(x.session).status, 'ended');
  assert.ok(await page.isVisible('#hr-dock .hr-dockb'), 'the Hub dock is back');
  // a room ended anywhere else (End session on the Manipulatives page): the layer closes by itself, the desks come back
  const again = HT.handOutTool(teacher, cls, { tool: 'rekenreks', to: { kind: 'all' }, board: true }); assert.ok(again.ok);
  await page.reload(); await page.waitForSelector('#hr-roomdock [data-rd="end"]', { timeout: 15000 });
  assert.ok(MB.end(teacher, again.session.id).ok);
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
