// Screenshots: Studio games get a real cover picture, only the right people can see it, and the Builder's playtest
// tool shows the model pictures and problems. Needs a local Chromium; skipped when there is none.
import fs from 'node:fs';
import os from 'node:os';
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = process.env.BRB_CHROMIUM || LOCAL.find(f => fs.existsSync(f));
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1'; process.env.LOG_REQUESTS = '0';
process.env.PUBLIC_GAMES = '1';   // public games (off on the site by default: tests/unit/play-topics-private.test.js)
process.env.BRB_SNAPSHOTS = '1'; if (exe) process.env.BRB_CHROMIUM = exe;
process.env.BRB_DATA_DIR = fs.mkdtempSync(os.tmpdir() + '/brb-shots-');
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
const { qa } = await import('../../server/db.js');
const { createUser, startSession } = await import('../../server/auth.js');
const games = await import('../../server/services/games.js');
const shots = await import('../../server/services/shots.js');
const { onDisk } = await import('./_disk.js');
const snapshot = await import('../../server/services/snapshot.js');
const { toolbox } = await import('../../server/builder/tools.js');
const { stepRecorder } = await import('../../server/builder/steps.js');
const { createApp } = await import('../../server/app.js');
const { templateHtml } = await import('../../server/builder/catalog.js');
const { config } = await import('../../server/config.js');
const http = await import('node:http');

const skip = !exe && !process.env.PLAYWRIGHT_BROWSERS_PATH ? 'no Chromium on this machine' : false;
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { server.close(); await snapshot.closeBrowser(); });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const owner = await createUser({ username: 'ShotOwner', password: 'secret123' });
const other = await createUser({ username: 'ShotOther', password: 'secret123' });

test('a Studio version gets a cover picture; strangers only ever see the live one', { skip, timeout: 90_000 }, async () => {
  const g = await games.createGame(owner.id, { title: 'Catch' });
  const { html } = await templateHtml('catch');
  const v = await games.addVersion(g.id, html, { createdBy: owner.id, safetyStatus: 'pass' });
  assert.equal(await shots.takeShot(v.id), true);
  assert.ok(fs.statSync(onDisk(shots.keyFor(v.id))).size > 5000, 'a real JPEG');
  const url = await shots.urlFor(v.id); assert.match(url, new RegExp(`^/shots/${v.id}\\.jpg\\?v=`));
  const get = async (u, who) => fetch(base + u, { headers: who ? { cookie: await cookieFor(who.id) } : {} });
  // draft: owner yes, others no; the card art uses the picture only in the owner's draft view
  assert.equal((await get(url, owner)).status, 200);
  assert.equal((await get(url, other)).status, 404);
  assert.equal((await get(url)).status, 404);
  let row = await games.getGame(g.id);
  const { coverArt } = await import('../../server/views/components.js');
  assert.doesNotMatch(String(await coverArt(row)), /\/shots\//, 'not live yet');
  assert.match(String(await coverArt(row, '', { draft: true })), /\/shots\//);
  // live and public: everyone, cacheable
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v.id, g.id);
  row = await games.getGame(g.id);
  assert.match(String(await coverArt(row)), new RegExp(`/shots/${v.id}`));
  const r = await get(url); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.match(r.headers.get('cache-control'), /public/);
  assert.match(await (await get(`/g/${row.slug}`)).text(), new RegExp(`/shots/${v.id}\\.jpg`), 'the game page shows it');
  // an unreviewed update never leaks: its picture stays private
  const v2 = await games.addVersion(g.id, html.replace('</title>', ' 2</title>'), { createdBy: owner.id, safetyStatus: 'pass' });
  await shots.takeShot(v2.id);
  assert.equal((await get(await shots.urlFor(v2.id), other)).status, 404);
  // deleted: gone for players
  await games.deleteGame(g.id);
  assert.equal((await get(url)).status, 404);
  // garbage ids
  assert.equal((await get('/shots/..%2Fbrb.db')).status, 404);
});

test('the sweeper finds live versions without a picture; seed and failed versions are skipped', { skip }, async () => {
  const g = await games.createGame(owner.id, { title: 'Swept' });
  const v = await games.addVersion(g.id, '<title>x</title><p>hi</p>', { createdBy: owner.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v.id, g.id);
  const s = await games.createGame(owner.id, { title: 'Seedy', source: 'seed' });
  const sv = await games.addVersion(s.id, '<title>x</title>', { createdBy: owner.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", sv.id, s.id);
  const rows = (await qa.all('SELECT id FROM game_versions WHERE shot_at=0')).map(r => r.id);
  assert.ok(rows.includes(v.id));
  assert.ok((await shots.sweep(50)) >= 1);
});

test('playtest_game shows the model the phone pictures, every device side by side, the errors and the layout problems', { skip, timeout: 120_000 }, async () => {
  const g = await games.createGame(owner.id, { title: 'Broken' });
  await games.addVersion(g.id, `<title>Broken</title><style>.wide{width:900px;background:#f60;height:40px}</style>
    <div class="wide">This line is far too wide for a phone screen and runs off the side</div>
    <button style="width:20px;height:20px">x</button><button id="go" style="width:200px;height:80px" onclick="boom()">Play</button>
    <script>setTimeout(()=>{ undefinedThing.call(); }, 100)</script>`, { createdBy: owner.id, safetyStatus: 'pass' });
  const events = [];
  const emit = (n, d) => events.push([n, d]);
  const tb = await toolbox({ user: owner, gameId: g.id, emit, state: {}, locale: 'en', steps: stepRecorder(emit) });
  const r = await tb.exec('playtest_game', {});
  assert.equal(r.ok, true);
  assert.ok(Array.isArray(r.forModel));
  const pics = r.forModel.filter(b => b.type === 'image');
  assert.equal(pics.length, 4, 'phone title, phone after Play, then a sheet of every device for each');
  const text = r.forModel[0].text;
  assert.match(text, /undefinedThing/); assert.match(text, /boom/);
  assert.match(text, /wider than the phone/); assert.match(text, /div\.wide> from x=0 to x=900/); assert.match(text, /smaller than 40px/); assert.match(text, /__brbTest is missing/);
  assert.match(text, /tapped "Play"/);
  // Every device, by name and size, with what is wrong there: the 900px bar scrolls sideways on a tablet in portrait
  // (820px) but not on a desktop; the 20px button is too small everywhere.
  for (const v of ['phone portrait 390x844', 'tablet portrait 820x1180', 'phone landscape 844x390', 'tablet landscape 1180x820', 'desktop 1280x800']) assert.ok(text.includes(v), v);
  assert.match(text, /On tablet portrait \(820x1180\): [^\n]*scrolls sideways/);
  assert.doesNotMatch(text, /On desktop \(1280x800\): [^\n]*scrolls sideways/);
  assert.match(text, /On tablet landscape \(1180x820\): [^\n]*too small to tap \(20x20px/);
  assert.match(text, /Tablets \(portrait and landscape\) are what most kids play on/);
  if (process.env.BUILDER_SHOTS) {   // a copy of what the model sees, for a look by eye
    fs.mkdirSync(process.env.BUILDER_SHOTS, { recursive: true });
    pics.forEach((p, i) => fs.writeFileSync(`${process.env.BUILDER_SHOTS}/playtest-${i + 1}.jpg`, Buffer.from(p.source.data, 'base64')));
    fs.writeFileSync(`${process.env.BUILDER_SHOTS}/playtest.txt`, text);
  }
  // The live build step: started only once playtesting really runs, then the pictures and problem count.
  assert.deepEqual(events.map(e => e[0]), ['step', 'stepinfo', 'playtest']);
  assert.equal(events[0][1].key, 'playtest'); assert.equal(events[1][1].pics, 4); assert.ok(events[1][1].probs >= 6);
  assert.equal(events[1][1].probs, events[2][1].problems);
});

test('screenshot worker down, busy or refusing the token: no try is used up (covers come later); a game it cannot run uses one', async () => {
  let status = 401;
  const fake = http.createServer((req, res) => { req.resume(); req.on('end', () => { res.writeHead(status, { 'content-type': 'application/json' }); res.end('{"error":"x"}'); }); }).listen(0);
  await new Promise(r => fake.once('listening', r));
  const saved = { url: config.snapshotUrl, token: config.shotsToken };
  const g = await games.createGame(owner.id, { title: 'Waits' });
  const v = await games.addVersion(g.id, '<title>w</title><p>hi</p>', { createdBy: owner.id, safetyStatus: 'pass' });
  const tries = async () => (await qa.get('SELECT shot_tries FROM game_versions WHERE id=?', v.id)).shot_tries;
  try {
    config.snapshotUrl = `http://127.0.0.1:${fake.address().port}`; config.shotsToken = 'not-the-workers';
    await assert.rejects(snapshot.runGame('<p>x</p>'), e => e.workerDown === true && /refused SHOTS_TOKEN \(401\)/.test(e.message));
    assert.equal(await shots.takeShot(v.id), false); assert.equal(await tries(), 0, 'wrong token');
    status = 503;
    assert.equal(await shots.takeShot(v.id), false); assert.equal(await tries(), 0, 'busy');
    status = 500;   // the worker ran the game and it failed (froze, never loaded): that counts
    assert.equal(await shots.takeShot(v.id), false); assert.equal(await tries(), 1);
    await new Promise(r => fake.close(r));
    await assert.rejects(snapshot.runGame('<p>x</p>'), e => e.workerDown === true && /^screenshot worker unreachable \((ECONNREFUSED|UND_ERR_SOCKET)\)$/.test(e.message));
    assert.equal(await shots.takeShot(v.id), false); assert.equal(await tries(), 1, 'worker down');
    // The Builder's playtest says playtesting is unavailable instead of blaming the game.
    const tb = await toolbox({ user: owner, gameId: g.id, emit: () => {}, state: {}, locale: 'en' });
    const pt = await tb.exec('playtest_game', {});
    assert.equal(pt.ok, false); assert.match(pt.forModel, /not available on this server right now/);
    // BRB_SNAPSHOTS=0 turns screenshots off even with a worker named.
    assert.equal(snapshot.enabled(), true);
    config.snapshotsOff = true;
    assert.equal(snapshot.enabled(), false);
  } finally { config.snapshotUrl = saved.url; config.shotsToken = saved.token; config.snapshotsOff = false; fake.close(); }
});

test('a job that runs past the time limit waited in the worker\'s queue: busy, so no try is used up', async () => {
  const fake = http.createServer(() => {}).listen(0);   // takes the job and never answers
  await new Promise(r => fake.once('listening', r));
  const saved = { url: config.snapshotUrl, token: config.shotsToken };
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    config.snapshotUrl = `http://127.0.0.1:${fake.address().port}`; config.shotsToken = 'tok';
    const p = snapshot.runGame('<p>x</p>');
    await new Promise(r => setImmediate(r)); await new Promise(r => setImmediate(r));
    mock.timers.tick(snapshot.JOB_MS + 16_000);   // the job's own limit, plus the client's 15 s of grace
    await assert.rejects(p, e => e.workerDown === true && /timed out \(busy\)/.test(e.message));
  } finally { mock.timers.reset(); config.snapshotUrl = saved.url; config.shotsToken = saved.token; fake.closeAllConnections(); fake.close(); }
});
