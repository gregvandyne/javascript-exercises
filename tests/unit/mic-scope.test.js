// Loudness is for a game's PLAY PAGE (and the Studio page, for the preview), never for a game frame
// (server/services/mic-games.js; docs/safety.md "Loudness"). Who gets it: the official noise meters (slug, official,
// published, not hidden) and, since 13 Nov 2026, Builder games whose code uses BRB.loudness (not hidden; MIC_BUILDER=0
// turns that off). A real app with the real seed games: those play pages get microphone=(self) and page-data.mic; every
// other game and page, an online match and the site-wide off switch get nothing. The frame's sandbox, CSP and iframe
// attributes are exactly as for every other game, and the scanner still fails a game that asks for the mic itself.
process.env.BRB_DB = ':memory:';
process.env.PUBLIC_GAMES = '1';   // public games (off on the site by default: tests/unit/play-topics-private.test.js)
process.env.BRB_SILENT = '1';
process.env.LOG_REQUESTS = '0';
process.env.BRB_DATA_DIR = (await import('node:os')).tmpdir() + '/brb-mic-scope-' + process.pid;
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const { config } = await import('../../server/config.js');
config.arcade = true; config.courses = true;   // the arcade games and courses this file tests (both hidden on the site by default)
config.anthropicKey = '';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const games = await import('../../server/services/games.js');
const auth = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const { micGame, MIC_GAMES, MIC_POLICY } = await import('../../server/services/mic-games.js');
const { SANDBOX, frameCsp } = await import('../../server/services/frame.js');
const { scanVersion } = await import('../../server/services/scanner.js');
await seed({ quiet: true });

const server = createApp().listen(0); server.keepAliveTimeout = 0;
await new Promise(r => server.once('listening', r));
const BASE = `http://127.0.0.1:${server.address().port}`;
test.after(() => { server.closeAllConnections(); server.close(); fs.rmSync(process.env.BRB_DATA_DIR, { recursive: true, force: true }); });

const get = async path => { const r = await fetch(BASE + path, { redirect: 'manual' }); return { status: r.status, headers: r.headers, text: await r.text() }; };
const pageData = text => { const m = /<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(text); return m ? JSON.parse(m[1]) : null; };
const micOf = h => (/microphone=([^,]*)/.exec(h.get('permissions-policy') || '') || [])[1];
const REMI = 'remis-quiet-meadow', html = fs.readFileSync(`seed-games/${REMI}.html`, 'utf8');
const kid = await auth.createUser({ username: 'MicKid', password: 'secret123' });
async function publish(owner, body, { slug = null, title = 'G', source = 'studio' } = {}) {
  const g = await games.createGame(owner.id, { title, source, slug });
  const v = await games.addVersion(g.id, body, { createdBy: owner.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, current_version_id=? WHERE id=?", v.id, v.id, g.id);
  return await games.getGame(g.id);
}

test('Remi\'s play page may listen: microphone=(self) for this page, page-data.mic, the pill\'s words', async () => {
  assert.deepEqual([...MIC_GAMES], [REMI, 'quiet-bounce', 'popcorn-hush'], 'the three official noise meters, nothing else');
  const r = await get(`/play/${REMI}`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('permissions-policy'), MIC_POLICY); assert.equal(micOf(r.headers), '(self)');
  assert.ok(!/microphone=\*/.test(r.headers.get('permissions-policy')), 'never *');
  assert.equal(r.headers.get('x-frame-options'), 'DENY', 'no other site can frame the page and borrow its permission');
  assert.equal(pageData(r.text).mic, true);
  assert.ok(r.text.includes('"js.loudness.listening"') || r.text.includes('js.loudness'), 'the pill\'s words ship with the page');
});

test('Remi\'s game frame is exactly like every other frame: same sandbox, same allow, microphone=(), same CSP', async () => {
  const r = await get(`/play/${REMI}`);
  const tag = /<iframe id="gameframe"[^>]*>/.exec(r.text)[0];
  assert.match(tag, new RegExp(`sandbox="${SANDBOX}"`)); assert.match(tag, /allow="fullscreen; autoplay"/);
  assert.ok(!/microphone/.test(tag) && !/allow-same-origin/.test(tag));
  // (Atlas Quest: an official game never hidden; Tug of Math was taken off the site, docs/decisions.md "Tug of Math and
  // Question Battle taken off")
  const other = await get('/play/atlas-quest'), otherTag = /<iframe id="gameframe"[^>]*>/.exec(other.text)[0];
  assert.equal(tag.replace(/data-src="[^"]*"|title="[^"]*"/g, ''), otherTag.replace(/data-src="[^"]*"|title="[^"]*"/g, ''), 'the same iframe as Atlas Quest');
  const f = await get(/data-src="([^"]+)"/.exec(tag)[1]);
  assert.equal(f.status, 200);
  assert.equal(micOf(f.headers), '()'); assert.match(f.headers.get('permissions-policy'), /camera=\(\), microphone=\(\)/);
  const csp = f.headers.get('content-security-policy');
  assert.ok(csp.startsWith(`sandbox ${SANDBOX};`)); assert.ok(!csp.includes('allow-same-origin')); assert.match(csp, /connect-src blob: https?:\/\/[^\s;\/]+\/vendor\/themes\/;/, 'fetch reaches only Kit 2 theme art');
  const norm = c => c.replace(/https?:\/\/[^ ;]+/g, '').replace(/\s+/g, ' ').replace(/ ;/g, ';');
  assert.equal(norm(csp), norm(frameCsp(['https://oomba.example'])), 'the standard frame CSP');
  assert.ok(f.text.includes('BRB.loudness') || f.text.includes('loudApi'), 'the SDK only talks to the page');
});

test('every other game and page keeps microphone=() and gets no mic flag', async () => {
  for (const p of ['/play/atlas-quest', '/play/sum-racer', '/play/would-you-rather', `/g/${REMI}`, '/', '/teachers']) {
    const r = await get(p); assert.ok([200, 301, 302].includes(r.status), `${p} ${r.status}`);
    assert.equal(micOf(r.headers), '()', p);
    const d = pageData(r.text); assert.ok(!d || !d.mic, `${p}: no mic in page-data`);
  }
});

test('Builder games: code that uses BRB.loudness gets the same page-side listening; code that does not gets nothing', async () => {
  const uses = await publish(kid, html, { title: 'Spooky Farm' });                 // any Builder game that uses BRB.loudness
  const plain = await publish(kid, '<!doctype html><html><body><canvas></canvas><script>BRB.ready && BRB.ready();</script></body></html>', { title: 'Plain' });
  assert.equal(await micGame(uses, (await games.getVersion(uses.published_version_id)).html), true);
  const r = await get(`/play/${uses.slug}`); assert.equal(r.status, 200);
  assert.equal(micOf(r.headers), '(self)'); assert.equal(pageData(r.text).mic, true);
  assert.match(/<iframe id="gameframe"[^>]*>/.exec(r.text)[0], new RegExp(`sandbox="${SANDBOX}"`), 'the frame is unchanged');
  assert.equal(await micGame(plain, (await games.getVersion(plain.published_version_id)).html), false);
  const p = await get(`/play/${plain.slug}`); assert.equal(micOf(p.headers), '()'); assert.ok(!pageData(p.text).mic);
  assert.equal(await micGame(uses), false, 'no code, no microphone');
  assert.equal(await micGame({ ...uses, hidden_reason: 'review' }, html), false, 'a hidden game never listens');
  config.micBuilder = false;
  try {
    const off = await get(`/play/${uses.slug}`); assert.equal(micOf(off.headers), '()'); assert.ok(!pageData(off.text).mic, 'MIC_BUILDER=0');
    assert.equal(micOf((await get(`/play/${REMI}`)).headers), '(self)', 'the official ones keep it');
  } finally { config.micBuilder = true; }
  // the official list is still checked on its own: a row claiming Remi's slug that is not official needs the code
  const official = await games.getGameBySlug(REMI);
  assert.equal(await micGame({ ...official, owner_id: kid.id }), false, 'owner checked');
  assert.equal(await micGame({ ...official, source: 'studio' }), false, 'source checked');
  assert.equal(await micGame(official), true);
});

test('Remi hidden or unpublished, in an online match, or switched off site-wide: no microphone', async () => {
  const g = await games.getGameBySlug(REMI);
  assert.equal(await micGame({ ...g, hidden_reason: 'review' }), false);
  assert.equal(await micGame({ ...g, status: 'draft' }), false);
  assert.equal(await micGame({ ...g, published_version_id: null }), false);
  // an online match link that is not the viewer's goes back to the plain game page, and the route never listens in a match
  const m = await get(`/play/${REMI}?match=nope`); assert.equal(m.status, 302); assert.equal(micOf(m.headers), '()');
  const route = fs.readFileSync('server/routes/games.js', 'utf8');
  assert.match(route, /const mic = !inMatch && \(await micGame\(g, /);
  config.micGames = false;
  try {
    const r = await get(`/play/${REMI}`); assert.equal(micOf(r.headers), '()'); assert.ok(!pageData(r.text).mic);
  } finally { config.micGames = true; }
  await qa.run("UPDATE games SET hidden_reason='review' WHERE id=?", g.id);
  try { const r = await get(`/play/${REMI}`); assert.notEqual(micOf(r.headers), '(self)'); } finally { await qa.run("UPDATE games SET hidden_reason='' WHERE id=?", g.id); }
});

test('nothing else grants the microphone: no iframe allow names it, SANDBOX is unchanged, only Studio and Remi set (self)', () => {
  const files = [];
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = `${d}/${f.name}`; if (f.isDirectory()) walk(p); else if (/\.(js|mjs)$/.test(f.name)) files.push(p); } };
  ['server', 'public/js', 'public/sdk'].forEach(walk);
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    // The one exception: the Hub's game layer passes the microphone on to the same-site play page it shows, so a quiet
    // game opened with Show on my screen can listen on its own play page (docs/decisions.md "Hub: the quiet games on my
    // screen (1 Dec 2026)"); never to another origin (no `microphone *`), and the game frame inside keeps microphone=().
    // (HUB_WINDOWS: its game windows use the same one attribute, docs/decisions.md "Hub: games, quiet games and live in
    // windows (3 Dec 2026)")
    if (f === 'public/js/homeroom-player.js') {
      const allows = [...s.matchAll(/allow="([^"]*)"/g)].map(m => m[1]).filter(a => /microphone/.test(a));
      assert.deepEqual(allows, ['fullscreen; autoplay; microphone'], `${f}: only the game layer, same origin only`);
    } else assert.ok(!/allow="[^"]*microphone/.test(s) && !/allow\s*=\s*['`][^'`]*microphone/.test(s), `${f}: an iframe allow= naming the microphone`);
    // Classroom dashboards, stage 5: the class's teacher's own dashboard page (the noise meter, after the teacher's tap;
    // never a student's page: tests/unit/dash-stage5.test.js).
    // Oomba, the teaching companion: only pages that show its bubble, for Teacher plan staff (views/layout.js
    // companionPage; never a kid's or student's page: tests/unit/companion.test.js).
    // Reading fluency (docs/decisions.md "Reading fluency (2 Dec 2026)"): its own page only, behind READING_FLUENCY, after
    // the student's Start tap (tests/unit/reading-fluency.test.js checks the headers both ways).
    if (/microphone=\(self\)|microphone=\*/.test(s)) assert.ok(['server/routes/studio.js', 'server/services/mic-games.js', 'server/services/dash-media.js', 'server/views/layout.js', 'server/routes/reading-fluency.js'].includes(f), `${f} grants the microphone`);
  }
  assert.equal(SANDBOX, 'allow-scripts allow-pointer-lock allow-orientation-lock');
  assert.match(fs.readFileSync('public/js/live-common.js', 'utf8'), /allow-scripts allow-pointer-lock allow-orientation-lock/);
  for (const f of ['public/js/live-common.js', 'public/js/live-host.js', 'public/js/live-play.js']) {
    if (fs.existsSync(f)) assert.ok(!fs.readFileSync(f, 'utf8').includes('brb:loud'), `${f} never handles loudness`);
  }
});

test('the scanner has no exemption: asking for the microphone fails, even inside a copy of Remi', () => {
  const ask = ['navigator.mediaDevices.getUserMedia({ audio: true })', "navigator.mediaDevices['getUser' + 'Media']({ audio: true })", 'var k = "getUserMedia"; navigator.mediaDevices[k]({audio:true})'];
  for (const a of ask) {
    const bad = html.replace('</script>\n', `\n${a};\n</script>\n`);
    assert.notEqual(scanVersion(bad).status, 'pass', a);
  }
  assert.equal(scanVersion(html).status, 'pass', 'Remi himself never asks');
});

test('play.js: brb:loud is accepted only with a known op; a page without the flag answers off', () => {
  const src = fs.readFileSync('public/js/play.js', 'utf8');
  const start = src.indexOf('const TYPES = {'), end = src.indexOf('let saveTimer');
  const validMessage = new Function(src.slice(start, end).replace('export function', 'function') + '\nreturn validMessage;')();
  const frame = {}, ev = data => ({ source: frame, origin: 'null', data });
  for (const op of ['hello', 'start', 'keep', 'stop']) assert.ok(validMessage(ev({ brb: 1, type: 'brb:loud', op }), frame), op);
  for (const op of ['record', 'open', undefined, 1]) assert.equal(validMessage(ev({ brb: 1, type: 'brb:loud', op }), frame), null, String(op));
  assert.equal(validMessage({ source: {}, origin: 'null', data: { brb: 1, type: 'brb:loud', op: 'start' } }, frame), null, 'only our frame');
  assert.match(src, /case 'brb:loud': if \(!d\.mic\) toFrame\(\{ type: 'brb:loudState', state: 'off' \}\); else loudMessage\(m\); break;/);
});

test('play.js: a start left over from before a reload never opens the mic for the new game; hello needs no module load', async () => {
  const src = fs.readFileSync('public/js/play.js', 'utf8');
  const a = src.indexOf('let loudBridge = null'), b = src.indexOf("function stopLoud() {");
  const end = src.indexOf('\n', b);
  const sent = [], log = [];
  let release;
  // the module loads slowly: the frame reloads (stopLoud) before it arrives
  const importer = () => new Promise(r => { release = () => r({ bridge: () => ({ message: (m, tap) => { log.push([m.op, tap]); }, stop: () => log.push(['stop']) }) }); });
  const make = new Function('toFrame', 'tappedJustNow', 'stage', 't', 'importLoud',
    src.slice(a, end).replace("import('/js/loudness.js')", 'importLoud()') + '\nreturn { loudMessage, stopLoud };');
  const { loudMessage, stopLoud } = make(m => sent.push(m.state), () => true, {}, k => k, importer);
  loudMessage({ op: 'hello' });
  assert.deepEqual(sent, ['ready'], 'hello is answered at once, before loudness.js loads');
  loudMessage({ op: 'start' });
  stopLoud();   // the frame reloaded
  release(); await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(log, [], 'the old start is dropped');
  loudMessage({ op: 'start' }); await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(log, [['start', true]], 'a fresh start goes through');
});

// Oomba, the teaching companion: the live speech relay's teacher allowance (services/stt-live.js companionRoute,
// /api/companion/listen). Only Teacher plan staff with the companion on (companionFor) open it; a kid, a student, staff
// without the plan and the signed-out are refused before the upgrade, and the kid route keeps its own rules.
test('the companion\'s live mic: teachers with Oomba only; never a kid, a student or staff without the plan; the kid route unchanged', async () => {
  const { default: WebSocket } = await import('ws');
  const live = await import('../../server/services/stt-live.js');
  const S = await import('../../server/services/schools.js');
  const TT = await import('./_tools-plan.js');
  live.attachLive(server);
  const prev = { p: config.sttProvider, l: config.sttLive, u: config.manipulativesUsers };
  config.sttProvider = 'mock'; config.sttLive = true;
  const cookie = async u => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, u.id); return c; };
  const open = (u, path = '/api/companion/listen') => new Promise(async r => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}${path}`, { headers: { origin: BASE, ...(u ? { cookie: await cookie(u) } : {}) } });
    ws.on('unexpected-response', (req, res) => r({ status: res.statusCode }));
    ws.on('message', d => { const m = JSON.parse(String(d)); if (m.type === 'open' || m.type === 'error') { ws.close(); r({ status: 101, m }); } });
    ws.on('error', () => r({ status: 0 }));
  });
  try {
    const boss = await auth.createUser({ username: 'MicBoss', password: 'secret123', role: 'admin' });
    const oak = (await S.createSchool(boss, { name: 'Mic Oak' })).school;
    const staff = async name => await auth.getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role: 'teacher' })).user.id);
    const tester = await staff('Tia Tester'), free = await staff('Fay Free');
    const pupil = await auth.getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Pip Pupil' })).user.id);
    config.manipulativesUsers = [tester.username.toLowerCase()];
    const ok = await open(tester);
    assert.equal(ok.status, 101); assert.equal(ok.m.type, 'open', 'a teacher with Oomba: the live mic opens');
    assert.equal((await open(boss)).status, 101, 'the platform admin');
    for (const [u, why] of [[kid, 'a kid'], [pupil, 'a student'], [free, 'staff without the plan (plans off)'], [null, 'signed out']]) assert.notEqual((await open(u)).status, 101, why);
    TT.plansOn(true);
    try { assert.equal((await open(free)).status, 404, 'staff without the plan (plans on)'); } finally { TT.plansOn(false); }
    // The kid route keeps its own rules: a teacher with Oomba gets nothing more there.
    assert.notEqual((await open(tester, '/api/studio/not-a-game/listen')).status, 101);
    const src = fs.readFileSync('server/services/stt-live.js', 'utf8');
    assert.match(src, /if \(!teacher && !user\.builder_enabled\)/, 'the Builder check stays for every kid session');
    assert.match(src, /session\(ws, req, g\.user, g\.game, \{ teacher: true \}\)/);
    assert.equal((src.match(/teacher: true/g) || []).length, 1, 'only the companion route opens a teacher session');
  } finally { config.sttProvider = prev.p; config.sttLive = prev.l; config.manipulativesUsers = prev.u; }
});
