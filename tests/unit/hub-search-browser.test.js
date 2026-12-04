// The Hub's Lessons drawer is search only (docs/decisions.md "Hub: the Lessons drawer is search only"), in a real browser:
//   - laptop (1280): no filter chips and no grade menu; the search box, Select, the hand-out targets and the hint stay;
//     with nothing searched the parts show under their headers (Activities, Live activities, Teaching tools, then the
//     teacher's activities and lesson plans); the search finds by title and also by subject ("math"), grade ("grade 3",
//     "3rd", "g3"), kind ("live", "manipulatives", "tools", "my", "lesson plan"), every word together ("math grade 2");
//     a word nothing has says what to try;
//   - phone (390): the sheet has the same search and no chips; "live" and "lesson plan" find theirs;
//   - My library lists everything the teacher made that the Hub can use (docs/decisions.md "Hub: My library lists
//     everything"): saved Manipulatives boards (Open goes to the board) and a worksheet beside the activity, See all
//     with more than four; "beads", "rekenrek", "board", "counters" and "worksheet" find them.
// HUBSEARCH_SHOTS=<dir> saves screenshots there. Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
config.liveClassroom = true;
const { qa } = await import('../../server/db.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const HL = await import('../../server/services/homeroom-lessons.js');
const games = await import('../../server/services/games.js');
const MB = await import('../../server/services/manipulatives.js');
const Fig = await import('../../server/services/figures.js');
const M = await import('../../public/js/homeroom-lesson-make.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.HUBSEARCH_SHOTS || '';
const shot = async (page, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `hubsearch-${name}.png`) }); };

const boss = await createUser({ username: 'HsBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Search Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Search', role: 'teacher' })).user.id);
await TOOLS.givePlan(teacher.id);
Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()], manipulativesUsers: [teacher.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 4', teacherId: teacher.id })).class;
for (const n of ['Ada', 'Ben']) await S.addToClass(boss, cls.id, (await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id);
await H.saveSeats(teacher, cls, { preset: 'rows', seats: {} });
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
async function made(title, slug, icon, htmlText = `<title>${title}</title><h1>${title}</h1>`) {
  const g = await games.createGame(official.id, { title });
  const v = await games.addVersion(g.id, htmlText, { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run(`UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug=?, icon=? WHERE id=?`, v.id, slug, icon, g.id);
  return await games.getGame(g.id);
}
await made('Sum Racer', 'sum-racer', '🏎️');
await made('Word Hunt', 'word-hunt', '🔎');
await made('Sudoku', 'sudoku', '🔢');
await made('Typing Zoo', 'typing-zoo', '⌨️');
await made('Brain Board', 'brain-board', '🌟', fs.readFileSync('seed-games/brain-board.html', 'utf8'));
await made('Algebra Builder', 'algebra-builder', '⚖️', fs.readFileSync('seed-games/algebra-builder.html', 'utf8'));
await made('Would You Rather Live', 'would-you-rather-live', '🤔', fs.readFileSync('seed-games/would-you-rather-live.html', 'utf8'));
// the teacher's own activity and a lesson plan
const own = await games.createGame(teacher.id, { title: 'Comet Count' });
const ov = await games.addVersion(own.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: teacher.id, safetyStatus: 'pass' });
await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, current_version_id=? WHERE id=?", ov.id, ov.id, own.id);
assert.ok((await HL.saveLesson(teacher, { slug: 'algebra-builder', title: 'Balance practice', base: M.defaults('algebra-builder', 2) })).ok);
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v2) => { c = v2.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });
async function open(viewport, { touch = false } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch });
  const [name, value] = (await cookieOf(teacher.id)).split('='); await ctx.addCookies([{ name, value, url: BASE }]);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(`${BASE}/class/${cls.id}/hub`);
  await page.waitForSelector('.hr-desk[data-sid]');
  await page.evaluate(() => { const b = document.querySelector('#hr-rail [data-hrrail="lessons"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); });
  return { ctx, page, errors };
}
const sideways = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
// the cards showing: title, kind and grades
const cards = (page, sel) => page.$$eval(`${sel.includes('data-csec') ? sel : `${sel} [data-catalog]`} .hr-cc:not([hidden])`, l => l.filter(x => x.offsetParent).map(x => ({ t: x.querySelector('.hr-itemt').textContent.trim(), k: x.dataset.k, gf: x.dataset.gf === undefined ? null : +x.dataset.gf, gt: x.dataset.gt === undefined ? null : +x.dataset.gt, s: x.dataset.subject || '' })));
const titles = async (page, sel) => (await cards(page, sel)).map(x => x.t);
async function search(page, sel, text) { await page.fill(`${sel} [data-cq]`, text); await page.waitForTimeout(60); return cards(page, sel); }

test('laptop: no chips or grade menu; the search finds by title, subject, grade and kind, every word together', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  const T = await open({ width: 1280, height: 800 });
  const P = '#hr-panel';
  await T.page.waitForSelector(`${P} [data-plans] .hr-lrow`);
  // gone: the chips and the grade menu; kept: search, Select, the hand-out targets and the hint
  for (const sel of ['[data-csubj]', '.hr-csubjects', '[data-cg]', 'select.hr-cg']) assert.equal(await T.page.locator(`${P} ${sel}`).count(), 0, sel);
  assert.equal(await T.page.getAttribute(`${P} [data-cq]`, 'placeholder'), 'Search by name, subject or grade');
  assert.equal(await T.page.isVisible(`${P} [data-cselect]`), true);
  assert.equal(await T.page.$eval(`${P} [data-cq]`, el => { const c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(el); c.font = `${cs.fontSize} ${cs.fontFamily}`;
    const w = c.measureText(el.placeholder).width, room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); return w <= room || `${w} > ${room}`; }), true, "the placeholder fits");
  // (and in every language: the same box, the same font)
  const LOCS = fs.readdirSync('server/i18n/locales').map(f => [f, JSON.parse(fs.readFileSync(`server/i18n/locales/${f}`, 'utf8')).homeroom?.catalog?.search]).filter(x => x[1]);
  assert.deepEqual(await T.page.$eval(`${P} [data-cq]`, (el, locs) => { const c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(el); c.font = `${cs.fontSize} ${cs.fontFamily}`;
    const room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); return locs.filter(([, v]) => c.measureText(v).width > room).map(([f, v]) => `${f}: ${v} (${Math.round(c.measureText(v).width)} > ${room})`); }, LOCS), []);
  assert.equal(await T.page.isVisible('#hr-groupchips'), true);
  assert.match(await T.page.textContent('#hr-givehint'), /Tap an activity, then a desk/);
  for (const w of ['Whole class', 'Stretch', 'On track', 'Building']) assert.match(await T.page.textContent('#hr-groupchips'), new RegExp(w), w);
  // nothing searched: the parts in order under their headers, each its first few
  const order = await T.page.$$eval(`${P} [data-catalog] > .hr-csec:not([hidden])`, l => l.map(x => x.dataset.csec));
  assert.deepEqual(order, ['games', 'live', 'tools', 'library', 'lessons']);
  assert.equal(await T.page.isVisible(`${P} [data-csec="live"] > .hr-cap`), true);
  assert.equal(await T.page.isVisible(`${P} [data-csec="tools"] [data-cseeall]`), true);
  const all = await titles(T.page, P);
  for (const x of ['Sum Racer', 'Brain Board', 'Comet Count', 'Balance practice']) assert.ok(all.includes(x), `${x} in ${all}`);
  await shot(T.page, '1280-empty');

  // a subject: the math activities, not Words or Typing
  let got = await search(T.page, P, 'math');
  assert.ok(got.some(x => x.t === 'Sum Racer') && got.every(x => x.s === 'math'), JSON.stringify(got));
  for (const [w, title] of [['thinking', 'Sudoku'], ['words', 'Word Hunt'], ['typing', 'Typing Zoo']]) {
    got = await search(T.page, P, w);
    assert.ok(got.some(x => x.t === title) && !got.some(x => x.t === 'Sum Racer'), `${w}: ${JSON.stringify(got)}`);
  }
  // a grade, said three ways: only cards whose grades cover 3
  for (const g of ['grade 3', '3rd', 'g3']) {
    got = await search(T.page, P, g);
    assert.ok(got.length > 3, `${g}: ${got.length}`);
    for (const x of got) assert.ok(x.gf !== null && x.gf <= 3 && 3 <= x.gt, `${g}: ${JSON.stringify(x)}`);
  }
  // every word together: math activities for grade 3
  got = await search(T.page, P, 'math grade 3');
  assert.ok(got.length && got.every(x => x.gf <= 3 && 3 <= x.gt) && got.some(x => x.t === 'Sum Racer') && !got.some(x => x.t === 'Word Hunt'), JSON.stringify(got));
  await shot(T.page, '1280-math-grade-3');
  // kinds
  got = await search(T.page, P, 'live');
  assert.ok(got.some(x => x.t === 'Brain Board') && got.some(x => x.t === 'Would You Rather Live') && !got.some(x => x.t === 'Sum Racer'), JSON.stringify(got));
  assert.ok(got.every(x => x.k === 'live'), 'live: only live activities');
  await shot(T.page, '1280-live');
  for (const w of ['manipulatives', 'teaching tools', 'tools']) {
    got = await search(T.page, P, w);
    assert.ok(got.some(x => x.t === 'Base Ten Blocks'), `${w}: ${got.map(x => x.t)}`);
    assert.ok(got.every(x => ['tool', 'task', 'figures'].includes(x.k)), `${w}: ${JSON.stringify(got.filter(x => !['tool', 'task', 'figures'].includes(x.k)))}`);
  }
  await search(T.page, P, 'manipulatives'); await shot(T.page, '1280-manipulatives');
  for (const w of ['my', 'mine', 'my activities']) {
    got = await search(T.page, P, w);
    assert.ok(got.some(x => x.t === 'Comet Count'), `${w}: ${got.map(x => x.t)}`);
    assert.ok(!got.some(x => x.t === 'Sum Racer' || x.t === 'Brain Board'), `${w}: ${got.map(x => x.t)}`);
  }
  got = await search(T.page, P, 'lesson plan');
  assert.ok(got.some(x => x.t === 'Balance practice') && got.every(x => x.k === 'plan'), JSON.stringify(got));
  await shot(T.page, '1280-lesson-plan');
  // the title still finds, and a word nothing has says what to try
  got = await search(T.page, P, 'sudoku');
  assert.deepEqual(got.map(x => x.t), ['Sudoku']);
  got = await search(T.page, P, 'zzqxw');
  assert.equal(got.length, 0);
  assert.match(await T.page.textContent(`${P} [data-cnone]`), /Try a name, a subject like Math, a grade like Grade 3/);
  assert.equal(await T.page.isVisible(`${P} [data-cnone]`), true);
  await shot(T.page, '1280-none');
  await search(T.page, P, '');
  assert.deepEqual(await titles(T.page, P), all, 'cleared: back to the parts');
  assert.ok((await sideways(T.page)) <= 0);
  assert.deepEqual(T.errors, []);
  await T.ctx.close();
});

test('phone (390): the sheet has the search and no chips; "live", "lesson plan" and "math grade 3" find theirs', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  const T = await open({ width: 390, height: 844 }, { touch: true });
  await shot(T.page, '390-drawer');
  await T.page.locator('[data-hr="catalog"]').tap();
  await T.page.waitForSelector('.hr-csheet [data-cq]');
  const S = '.hr-csheet';
  await T.page.waitForSelector(`${S} [data-plans] .hr-lrow`).catch(() => {});
  for (const sel of ['[data-csubj]', '[data-cg]']) assert.equal(await T.page.locator(`${S} ${sel}`).count(), 0, sel);
  // the search box the sheet's width, its words whole; Select under it
  const [qb, sb] = [await T.page.locator(`${S} [data-cq]`).boundingBox(), await T.page.locator(`${S} [data-cselect]`).boundingBox()];
  assert.ok(qb.width > 300 && sb.y >= qb.y + qb.height - 1 && sb.x + sb.width <= 390, `${JSON.stringify(qb)} ${JSON.stringify(sb)}`);
  assert.equal(await T.page.$eval(`${S} [data-cq]`, el => { const c = document.createElement('canvas').getContext('2d'), cs = getComputedStyle(el); c.font = `${cs.fontSize} ${cs.fontFamily}`;
    const w = c.measureText(el.placeholder).width, room = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); return w <= room || `${w} > ${room}`; }), true, "the placeholder fits");
  await T.page.evaluate(() => document.activeElement && document.activeElement.blur());
  await T.page.waitForTimeout(500);
  await shot(T.page, '390-empty');
  let got = await search(T.page, S, 'live');
  assert.ok(got.some(x => x.t === 'Brain Board') && got.every(x => x.k === 'live'), JSON.stringify(got));
  await shot(T.page, '390-live');
  got = await search(T.page, S, 'math grade 3');
  assert.ok(got.some(x => x.t === 'Sum Racer') && got.every(x => x.gf <= 3 && 3 <= x.gt), JSON.stringify(got));
  await shot(T.page, '390-math-grade-3');
  got = await search(T.page, S, 'manipulatives');
  assert.ok(got.some(x => x.t === 'Base Ten Blocks'));
  await shot(T.page, '390-manipulatives');
  got = await search(T.page, S, 'lesson plan');
  assert.ok(got.some(x => x.t === 'Balance practice'), JSON.stringify(got));
  got = await search(T.page, S, 'zzqxw');
  assert.equal(await T.page.isVisible(`${S} [data-cnone]`), true);
  await shot(T.page, '390-none');
  assert.ok((await sideways(T.page)) <= 0);
  assert.deepEqual(T.errors, []);
  await T.ctx.close();
});

test('My library: saved boards and a worksheet with the activity, See all, Open, and the search finds them', { timeout: 240000 }, async t => {
  if (skip) return t.skip(skip);
  config.figures = true;
  const t0 = Date.now();
  for (const [i, [tool, title]] of [['rekenreks', 'How Many Beads?'], ['place-value-disks', 'Place Value Disks'], ['two-color-counters', 'Two-Color Counters']].entries()) {
    const b = await MB.saveBoard(teacher, { tool, title, state: {} });
    assert.ok(b.board, JSON.stringify(b));
    await qa.run('UPDATE manip_boards SET created_at=?, updated_at=? WHERE id=?', t0 - i * 1000, t0 - i * 1000, b.board.id);
  }
  const ws = await Fig.createWorksheet(teacher, { title: 'Angles in triangles', items: [Fig.starterItem(Fig.KINDS[0].id)] });
  assert.ok(ws && ws.id, 'a worksheet');
  const beads = (await qa.get("SELECT id FROM manip_boards WHERE owner_id=? AND title='How Many Beads?'", teacher.id)).id;
  const T = await open({ width: 1280, height: 800 });
  const P = '#hr-panel', L = `${P} [data-csec="library"]`;
  const lib = await cards(T.page, L);
  assert.equal(lib.length, 4, `its first four: ${lib.map(x => x.t)}`);
  assert.equal(await T.page.isVisible(`${L} [data-cseeall]`), true, 'See all');
  await T.page.click(`${L} [data-cseeall]`);
  const every = (await cards(T.page, L)).map(x => x.t);
  for (const x of ['How Many Beads?', 'Place Value Disks', 'Two-Color Counters', 'Angles in triangles', 'Comet Count']) assert.ok(every.includes(x), `${x} in ${every}`);
  // each with its kind's label; a board is picked like a teaching tool, its Full page the board's own page
  // (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)")
  const card = `${L} [data-hritem="B:${beads}"]`;
  assert.equal(await T.page.getAttribute(card, 'data-full'), `/manipulatives#board/${beads}`);
  assert.match(await T.page.textContent(card), /How Many Beads\?.*Board · Rekenrek/s);
  assert.equal(await T.page.getAttribute(card, 'data-tool'), 'rekenreks');
  await T.page.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), card);
  await shot(T.page, '1280-library');
  // the search finds them by title, tool and kind
  const find = async w => (await search(T.page, P, w)).map(x => x.t);
  const bd = await find('beads');
  assert.ok(bd.includes('How Many Beads?') && !bd.includes('Place Value Disks'), `beads: ${bd}`);
  assert.ok((await find('rekenrek')).includes('How Many Beads?'));
  const boards = await find('board');
  for (const x of ['How Many Beads?', 'Place Value Disks', 'Two-Color Counters']) assert.ok(boards.includes(x), `board: ${boards}`);
  assert.ok(!boards.includes('Comet Count') && !boards.includes('Angles in triangles'), `board: ${boards}`);
  assert.ok((await find('counters')).includes('Two-Color Counters'));
  assert.ok((await find('worksheet')).includes('Angles in triangles'));
  assert.ok((await find('my board')).length === 3, 'every word: my boards');
  await search(T.page, P, 'board'); await shot(T.page, '1280-search-board');
  // a tap picks it: the tool bar, Start with my class and its Full page
  await search(T.page, P, 'beads');
  await T.page.click(card);
  await T.page.waitForSelector('#hr-givebar [data-hr="toolstart"]');
  assert.equal(await T.page.getAttribute('#hr-givebar .hr-givefull', 'href'), `/manipulatives#board/${beads}`);
  await T.page.click('#hr-givebar [data-hr="unpick"]');
  assert.deepEqual(T.errors, []);
  await T.ctx.close();
  // the phone's sheet: the same cards, found the same way
  const Ph = await open({ width: 390, height: 844 }, { touch: true });
  await Ph.page.locator('[data-hr="catalog"]').tap();
  await Ph.page.waitForSelector('.hr-csheet [data-cq]');
  const got = (await search(Ph.page, '.hr-csheet', 'rekenrek')).map(x => x.t);
  assert.ok(got.includes('How Many Beads?'), got);
  await Ph.page.evaluate(() => document.activeElement && document.activeElement.blur()); await Ph.page.waitForTimeout(400);
  await shot(Ph.page, '390-search-rekenrek');
  assert.ok((await sideways(Ph.page)) <= 0);
  await Ph.ctx.close();
});
