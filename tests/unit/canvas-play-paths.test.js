// One rule on every path an older classroom activity is played or printed (docs/decisions.md "Audit 6 follow-up (29
// Nov)"): a column game saved on Oomba Canvas 1.6.0, as Barnyard Add-Up was (the Builder's plan path, a game: a generator
// with a theme and fixed 64 + 58 and 93 + 19), plays on the newest kit for a student's lesson step, the teacher's own
// Play, Homeroom's layer, the Studio's preview (the newest version, an older one, "As a student"), the live frame and
// its printed sheet; the stored version keeps its own kit. A version the newest kit's self-test does not take plays on
// its own kit everywhere.
process.env.BRB_DB = ':memory:'; process.env.BRB_SILENT = '1'; process.env.LOG_REQUESTS = '0';
process.env.PUBLIC_GAMES = '1';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { qa } = await import('../../server/db.js');
const { createUser, startSession } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const games = await import('../../server/services/games.js');
const { canvasTag, canvasVersion, selfTestHtml, CANVAS_LATEST } = await import('../../server/services/canvaskit.js');
const { playedHtml, upgradeCanvas } = await import('../../server/builder/activity-data.js');
const { previewUrl } = await import('../../server/builder/tools.js');
const { createApp } = await import('../../server/app.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.closeAllConnections(); server.close(); });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const as = who => async (path, { method = 'GET', body, headers = {} } = {}) => {
  const h = { cookie: await cookieFor(who.id), ...headers }; if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const raw = await r.text(); let json = null; try { json = JSON.parse(raw); } catch { /* html */ }
  return { status: r.status, text: raw, json };
};

const boss = await createUser({ username: 'PathsBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Oak Paths' })).school;
const ana = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ana Paths', role: 'teacher' })).user;
await qa.run('UPDATE users SET builder_enabled=1 WHERE id=?', ana.id);
const cls = (await S.createClass(ana, oak.id, { name: 'Ana 3A' })).class;
const jamie = (await S.createSchoolAccount(ana, oak.id, { rosterName: 'Jamie Paths' })).user; await S.addToClass(ana, cls.id, jamie.id);

const DATA = {
  config: { lang: 'en', support: 'guided', supports: ['watch', 'guided', 'own'], count: 8, purpose: ['screen'] },
  task: { title: 'Barnyard Add-Up', say: 'Add the farm animals. Carry when a column makes ten or more.', theme: { icon: '🐔', cheers: ['Egg-cellent!'], end: 'The barn is full!' } },
  problems: [{ tool: 'digits.add', a: 64, b: 58 }, { tool: 'digits.add', a: 93, b: 19 }],
  gen: { tool: 'digits.add', digits: 2, regroup: 'some' }, steps: {}, hints: {},
};
const pageOf = (kit, data = DATA) => `<!doctype html><title>Barnyard Add-Up</title>\n${canvasTag(kit)}\n<div id="oc-app"></div>\n<script type="application/json" id="oc-activity">\n${JSON.stringify(data, null, 2)}\n</script>\n<script>Oc.activity(JSON.parse(document.getElementById('oc-activity').textContent));</script>`;
const kitIn = html => (/\/vendor\/oomba-canvas\/(\d+\.\d+\.\d+)\//.exec(html) || [])[1] || null;
const frameOf = text => (/data-src="(\/frame\/[^"?]+)/.exec(text) || [])[1];

async function activity(title, html) {
  const g = await games.createGame(ana.id, { title });
  const v1 = await games.addVersion(g.id, html, { createdBy: ana.id, safetyStatus: 'pass' });
  const v2 = await games.addVersion(g.id, html.replace('Barnyard Add-Up</title>', 'Barnyard Add-Up!</title>'), { createdBy: ana.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v2.id, g.id);
  const lesson = (await L.createLesson(ana, oak.id, { title })).lesson;
  const step = (await L.addStep(ana, lesson.id, { kind: 'game', gameId: g.id, body: 'Play it' })).step;
  const cl = (await L.assign(ana, cls.id, lesson.id, {})).classLesson;
  return { g: await games.getGame(g.id), v1, v2, step, cl };
}

test('Barnyard\'s data passes the newest kit\'s self-test; the upgrade changes only the kit tag', () => {
  assert.equal(selfTestHtml(pageOf('1.6.0')).ok, true, 'on its own kit');
  assert.equal(selfTestHtml(pageOf(CANVAS_LATEST)).ok, true, 'on the newest kit');
  assert.equal(upgradeCanvas(pageOf('1.6.0')), pageOf(CANVAS_LATEST));
});

test('every path a student or teacher plays the 1.6.0 activity on serves it on the newest kit; the stored page keeps 1.6.0', async () => {
  const a = await activity('Barnyard Add-Up', pageOf('1.6.0'));
  const frame = async (who, path, headers) => { const r = await as(who)(path, { headers }); assert.equal(r.status, 200, path); const f = frameOf(r.text); assert.ok(f, `a frame on ${path}`); const fr = await as(who)(f); assert.equal(fr.status, 200); return fr.text; };
  // a student's lesson step
  const student = await frame(jamie, `/play/${a.g.slug}?lesson=${a.cl.id}&step=${a.step.id}`);
  assert.equal(kitIn(student), CANVAS_LATEST, 'the lesson step');
  // Homeroom's layer (?in=hr in a frame of this site)
  assert.equal(kitIn(await frame(jamie, `/play/${a.g.slug}?lesson=${a.cl.id}&step=${a.step.id}&in=hr`, { 'sec-fetch-dest': 'iframe' })), CANVAS_LATEST, 'Homeroom');
  // the teacher's own Play
  assert.equal(kitIn(await frame(ana, `/play/${a.g.slug}`)), CANVAS_LATEST, 'the teacher\'s Play');
  // the Studio's preview: the newest version (its state), an older one (the Version picker, History) and "As a student"
  const st = await as(ana)(`/api/studio/${a.g.id}`);
  assert.equal(st.status, 200);
  assert.equal(kitIn((await as(ana)(st.json.preview)).text), CANVAS_LATEST, 'the Studio preview');
  assert.equal(kitIn((await as(ana)(previewUrl(a.v1, a.g, ana.id))).text), CANVAS_LATEST, 'an older version in the Studio preview');
  assert.equal(kitIn((await as(ana)(previewUrl(a.v2, a.g, ana.id, null, true))).text), CANVAS_LATEST, '"As a student"');
  // the stored versions are unchanged
  assert.equal(canvasVersion((await games.getVersion(a.v1.id)).html), '1.6.0');
  assert.equal(canvasVersion((await games.getVersion(a.v2.id)).html), '1.6.0');
  assert.equal(playedHtml(await games.getVersion(a.v2.id)), pageOf(CANVAS_LATEST).replace('Barnyard Add-Up</title>', 'Barnyard Add-Up!</title>'));
});

test('the printed sheet and the live frame go by the same rule', async () => {
  const { canvasPrintHtml } = await import('../../server/services/canvas-print.js');
  const sheet = { ...DATA, config: { ...DATA.config, purpose: ['screen', 'worksheet'] } };
  const a = await activity('Barnyard Sheet', pageOf('1.6.0', sheet));
  const doc = { k: 'canvas', seed: 7, n: 4 };
  const pr = await as(ana)(`/api/games/${a.g.id}/print`, { method: 'POST', body: { doc, v: a.v2.id } });
  assert.equal(pr.status, 200);
  const { tFor } = await import('../../server/i18n/index.js');
  const opts = { t: tFor('en'), dir: 'ltr', lang: 'en', set: null }, clean = { ...doc, paper: 'a4', key: false };
  assert.equal(pr.json.html, canvasPrintHtml(playedHtml(await games.getVersion(a.v2.id)), clean, opts), 'the sheet of the page as played (the newest kit)');
  const src = (await import('node:fs')).readFileSync(new URL('../../server/routes/live.js', import.meta.url), 'utf8');
  assert.match(src, /gameHtml = playedHtml\(v\)/, 'the live frame plays a version by the same rule');
});

test('data the newest kit does not take plays on its own kit on every path', async () => {
  // 1.6.0 data the newest kit refuses: the page keeps its own kit
  const bad = pageOf('1.6.0').replace('"a": 64', '"a": "sixty-four"');
  assert.equal(upgradeCanvas(bad), null, 'the newest kit\'s self-test refuses it');
  const a = await activity('Barnyard Old', bad);
  const r = await as(jamie)(`/play/${a.g.slug}?lesson=${a.cl.id}&step=${a.step.id}`);
  assert.equal(kitIn((await as(jamie)(frameOf(r.text))).text), '1.6.0');
  assert.equal(kitIn((await as(ana)(previewUrl(a.v1, a.g, ana.id))).text), '1.6.0');
});
