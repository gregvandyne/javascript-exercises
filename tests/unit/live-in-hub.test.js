// Live games start in the Hub (docs/decisions.md "Live games start in the Hub"), on the server:
//   - no Live in the teacher's or school admin's top bar or phone tab bar; kids and students keep Join a game;
//   - /live on its own: one class with a Hub -> its Hub with ?live=<the preselect> (game, mode, cl, step, starter, set
//     kept); ?class= picks the class; several -> "Which class?" (each class's Hub, the preselect kept); no class -> "Make a
//     class" first; classes without a Hub (no Teacher plan) -> the setup page as before, for the class only;
//     /live/quick -> /live; never a 404;
//   - the setup page in the Hub's layer (?in=hr): no "Anyone with the code", the class fixed, My question sets and Turn
//     your notes into a lesson linked (a tab of their own);
//   - Share: the join link (/join#<code>) and its QR for the game's host; before it, only the class's students join;
//     after it, anyone with the code (a guest, another school's account), and players see nicknames only;
//   - results: Back goes to the class's Overview > Progress (Live activities history), New game to the class's Hub flow.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.manipulatives = true;
config.liveClassroom = true;
const { qa } = await import('../../server/db.js');
const { createUser, startSession, getUser, OFFICIAL, getUserByName } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const LS = await import('../../server/services/classlive-sessions.js');
const LST = await import('../../server/services/live-start.js');
const games = await import('../../server/services/games.js');
const { shellFor } = await import('../../server/views/layout.js');
const { createApp } = await import('../../server/app.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { for (const s of LS.openSessions()) await LS.endSession(s.id); server.close(); });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
async function call(p, { body, cookie = '', headers = {} } = {}) {
  const h = { ...headers, ...(cookie ? { cookie } : {}) };
  if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, location: r.headers.get('location') };
}
const as = who => async (p, o = {}) => call(p, { ...o, cookie: `${who ? await cookieFor(who.id) : ''}${o.cookie ? `; ${o.cookie}` : ''}` });

const boss = await createUser({ username: 'LihBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Hub Live Oak' })).school;
const staff = async (n, role = 'teacher') => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n, role })).user.id);
const reyes = await staff('Ms Reyes'), kim = await staff('Mr Kim'), nova = await staff('Ms Nova'), plain = await staff('Mr Plain'), head = await staff('Dr Head', 'admin');
for (const u of [reyes, kim]) await TOOLS.givePlan(u.id);
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: reyes.id })).class;
const k1 = (await S.createClass(boss, oak.id, { name: 'Kim A', teacherId: kim.id, grade: '4' })).class;
const k2 = (await S.createClass(boss, oak.id, { name: 'Kim B', teacherId: kim.id })).class;
const pc = (await S.createClass(boss, oak.id, { name: 'Plain Room', teacherId: plain.id })).class;
const kid = async (n, c) => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n })).user.id); await S.addToClass(boss, c.id, u.id); return await getUser(u.id); };
const ada = await kid('Ada', cls);
const outsider = await createUser({ username: 'LihOutsider', password: 'secret123' });
Object.assign(config, { homeroom: true, homeroomUsers: [reyes, kim].map(u => u.username.toLowerCase()), manipulativesUsers: [reyes.username.toLowerCase()] });
const official = (await getUserByName(OFFICIAL)) || (await createUser({ username: OFFICIAL, password: 'official-pass-123' }));
{
  const g = await games.createGame(official.id, { title: 'Brain Board' });
  const v = await games.addVersion(g.id, fs.readFileSync('seed-games/brain-board.html', 'utf8'), { createdBy: official.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=?, source='seed', shelf='learn', slug='brain-board', icon='🌟' WHERE id=?", v.id, g.id);
}
const hub = (c, live) => `/class/${c.id}/hub?live=${encodeURIComponent(live)}`;
const topnav = s => (/<nav class="topnav"[\s\S]*?<\/nav>/.exec(s) || [''])[0];
const tabbar = s => (/<nav class="tabbar"[\s\S]*?<\/nav>/.exec(s) || [''])[0];

test('no Live in the top bar or the phone tab bar for teachers and school admins; kids and students join on their Home', async () => {
  for (const u of [reyes, head]) {
    const s = await shellFor(await getUser(u.id), {});
    assert.ok(!s.top.some(([k]) => k === 'live') && !s.tabs.some(([k]) => k === 'live'), u.username);
    const page = (await as(u)('/teach')).text;
    assert.doesNotMatch(topnav(page) + tabbar(page), /href="\/live"/, `${u.username}: no Live link`);
  }
  // (Join a live activity is on Home, never in a student's bar: docs/decisions.md "Students: Home, Study tools, Me")
  const home = (await as(ada)('/home')).text;
  assert.match(home, /<form class="kh-joinform" action="\/join" method="get">/, 'a student joins on Home');
  assert.doesNotMatch(home, /class="btn joinnow/);
});

test('/live on its own: one class -> its Hub with the live layer, every preselect kept; ?class= picks it', async () => {
  const me = as(reyes);
  assert.equal((await me('/live')).location, hub(cls, '1'));
  for (const [qs, live] of [['game=g123', 'game=g123'], ['mode=board', 'mode=board'], ['cl=cl1&step=s1', 'cl=cl1&step=s1'], ['starter=bank%3Aa8', 'starter=bank%3Aa8'], ['set=set%3Aabc', 'set=set%3Aabc'],
    [`mode=wyr&class=${cls.id}`, 'mode=wyr'], ['mode=board&junk=1', 'mode=board']]) {
    const r = await me(`/live?${qs}`);
    assert.equal(r.status, 302, qs); assert.equal(r.location, hub(cls, live), qs);
  }
  // the address helpers agree (services/live-start.js)
  assert.equal(LST.hubLive(cls.id, { game: 'x', mode: 'board', other: 'y' }), hub(cls, 'game=x&mode=board'));
  // /live/quick: no Quick game any more, on to /live (the class kept)
  assert.equal((await me('/live/quick')).location, '/live');
  assert.equal((await me(`/live/quick?class=${cls.id}`)).location, `/live?class=${cls.id}`);
  // and the Hub page itself opens
  assert.equal((await me(hub(cls, 'mode=board'))).status, 200);
});

test('several classes: "Which class?", each going to its Hub with the preselect; ?class= goes straight there', async () => {
  const r = await as(kim)('/live?mode=board');
  assert.equal(r.status, 200);
  assert.match(r.text, /<h1>[\s\S]*?Which class\?<\/h1>/);
  const links = [...r.text.matchAll(/<a class="lv-aud lv-classpick-a" href="([^"]+)">/g)].map(m => m[1].replace(/&amp;/g, '&'));
  assert.deepEqual(links, [hub(k1, 'mode=board'), hub(k2, 'mode=board')]);
  // unambiguous: the grade as a grade, and how many students (as My classes says it)
  assert.match(r.text, /Kim A<\/span><span class="small muted lv-classpick-g" dir="auto">Grade 4 · 0 students<\/span>/);
  assert.match(r.text, /Kim B<\/span><span class="small muted lv-classpick-g" dir="auto">0 students<\/span>/);
  // K is Kindergarten
  const V = await import('../../server/views/live.js');
  const { tFor } = await import('../../server/i18n/index.js');
  assert.match(String(V.startBody({ t: tFor('en') }, { pick: [{ id: 'x', name: 'Bees', grade: 'K', students: 1 }] })), /Kindergarten · 1 student</);
  assert.equal((await as(kim)(`/live?class=${k2.id}&game=g9`)).location, hub(k2, 'game=g9'));
  // a class that is not theirs is not picked
  assert.equal((await as(kim)(`/live?class=${cls.id}`)).status, 200);
});

test('no class: "Make a class" first, never a 404 and never a room outside a class', async () => {
  for (const p of ['/live', '/live?mode=board', '/live?game=x', '/live?in=hr']) {
    const r = await as(nova)(p);
    assert.equal(r.status, 200, p);
    assert.match(r.text, /Start a live activity/);
    assert.match(r.text, /<a class="btn btn-primary btn-big" id="lv-make-class" href="\/teach\?new=class">/);
    assert.doesNotMatch(r.text, /id="lv-new"/, 'no setup form');
  }
});

test('classes without a Hub (no Teacher plan): the setup page as before, for the class only; never "Anyone with the code"', async () => {
  const r = await as(plain)(`/live?mode=board&class=${pc.id}`);
  assert.equal(r.status, 200);
  assert.match(r.text, /id="lv-new"/);
  assert.doesNotMatch(r.text, /name="audience" value="open"|Anyone with the code/);
  assert.match(r.text, /name="audience" value="class" checked/);
});

test('the setup page in the Hub\'s layer: no "Anyone with the code", the class fixed, My question sets and Turn your notes into an activity', async () => {
  const r = await as(reyes)(`/live?mode=board&class=${cls.id}&in=hr`);
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.text, /value="open"|Anyone with the code|Guests get a made-up name/);
  assert.match(r.text, /<input type="hidden" id="lv-class" name="classId" value="[^"]+" data-name="Room 9">/);
  assert.match(r.text, /<div class="lv-auds" hidden>/);
  const links = (/<p class="small lv-setlinks" id="lv-setlinks">[\s\S]*?<\/p>/.exec(r.text) || [''])[0];
  assert.match(links, /<a href="\/live\/sets" target="_blank" rel="noopener">[\s\S]*?My question sets<\/a>/);
  assert.match(links, /<a href="\/teach\/make" target="_blank" rel="noopener">[\s\S]*?Turn your notes into an activity<\/a>/);
  // they open for the teacher
  for (const p of ['/live/sets', '/teach/make']) assert.equal((await as(reyes)(p)).status, 200, p);
  assert.match((await as(reyes)('/live/sets')).text, /class="backlink" href="\/tools"/, 'My question sets: back to Teaching tools, not /live');
});

test('Share: the join link and QR for anyone; before it only the class joins, after it anyone with the code, with nicknames', async () => {
  const r = await LS.createSession(reyes, { mode: 'board', audience: 'class', classId: cls.id, starter: 'bank:board:a8:math+science', replace: true });
  assert.ok(r.ok, r.code);
  const s = r.session;
  const C = `/api/homeroom/${cls.id}`;
  // before Share: a guest and an outsider's account cannot join with the code
  assert.equal((await as(null)('/api/live/join', { body: { code: s.code } })).status, 401);
  assert.equal((await as(outsider)('/api/live/join', { body: { code: s.code } })).status, 403);
  assert.equal((await as(reyes)(`${C}/livegame`)).json.game.shared, false);
  // nobody else shares it: another teacher (not the class's), a student
  assert.equal((await as(kim)(`${C}/livegame/share`, { body: {} })).status, 404);
  assert.equal((await as(ada)(`${C}/livegame/share`, { body: {} })).status, 404);
  // one place for the code in the Hub: the layer's host screen shows none (Share says so), nor the projector before Share
  const FR = { 'sec-fetch-dest': 'iframe' };
  const box = t => (/<section class="lv-joinbox[^"]*"/.exec(t) || [''])[0];
  const layerHost = await as(reyes)(`/live/host/${s.id}?in=hr`, { headers: FR });
  assert.match(box(layerHost.text), /is-hr is-hrnocode/); assert.match(layerHost.text, /id="lv-hrshare">Someone outside the class joining\? Use Share at the top\./);
  assert.match(box((await as(reyes)(`/live/host/${s.id}?proj=1&in=hr`, { headers: FR })).text), /is-hrnocode/);
  const sh = await as(reyes)(`${C}/livegame/share`, { body: {} });
  assert.equal(sh.status, 200, sh.text);
  assert.equal(sh.json.code, s.code);
  assert.equal(sh.json.url, `${base}/join#${s.code}`);
  assert.equal(sh.json.at, `${base.replace(/^https?:\/\//, '')}/join`);
  assert.match(sh.json.qr, /^<svg[\s\S]*<\/svg>$/);
  assert.equal(s.shared, true);
  assert.equal((await as(reyes)(`${C}/livegame`)).json.game.shared, true);
  // shared: the projector view shows the code for the people outside the class in the room; the layer still does not
  const proj = await as(reyes)(`/live/host/${s.id}?proj=1&in=hr`, { headers: FR });
  assert.doesNotMatch(box(proj.text), /is-hrnocode/); assert.doesNotMatch(proj.text, /id="lv-hrshare"/);
  assert.match(box((await as(reyes)(`/live/host/${s.id}?in=hr`, { headers: FR })).text), /is-hrnocode/);
  assert.equal((await as(reyes)(`${C}/state`)).json.livegame.shared, true, 'the projector view is told, and opens the host screen again');
  // after: a guest and another account join with the code; the class's student still joins from the desk
  const g = await as(null)('/api/live/join', { body: { code: s.code } });
  assert.equal(g.status, 200, g.text);
  assert.equal(g.json.canReroll, true, 'a guest gets a made-up name and may pick another, as in an open room');
  const o = await as(outsider)('/api/live/join', { body: { code: s.code } });
  assert.equal(o.status, 200, o.text);
  assert.equal((await as(ada)(`/api/desk/${cls.id}/livegame`, { body: {} })).status, 200);
  const kinds = [...s.seats.values()].map(x => x.kind).sort();
  assert.deepEqual(kinds, ['account', 'guest', 'student']);
  // players see nicknames only (account names in the Teacher view)
  assert.equal(LS.nameModeFor(s, 'player'), 'nicknames');
  const adaSeat = s.seats.get(s.byUser.get(ada.id));
  assert.equal(LS.nameFor(s, adaSeat, 'player'), adaSeat.nick);
  await LS.endSession(s.id);
});

test('results: Back goes to the class\'s Overview > Progress (Live activities history), New game to the class\'s Hub flow', async () => {
  const r = await LS.createSession(reyes, { mode: 'board', audience: 'class', classId: cls.id, starter: 'bank:board:a8:math+science', replace: true });
  assert.ok(r.ok, r.code);
  const s = r.session;
  s.startedAt = Date.now() - 60e3;
  await LS.endSession(s.id, 'ended');
  const res = await as(reyes)(`/live/results/${s.id}`);
  assert.equal(res.status, 200, res.text.slice(0, 300));
  assert.match(res.text, new RegExp(`<a class="backlink" href="/class/${cls.id}/progress#live-games"><span class="flip" aria-hidden="true">←</span> Room 9</a>`));
  assert.match(res.text, new RegExp(`<a class="btn" id="lv-new-game" href="/live\\?class=${cls.id}">`));
  assert.doesNotMatch(res.text, /class="backlink" href="\/live"/);
  // the saved run too (from the database)
  const saved = await qa.get('SELECT id FROM live_runs WHERE class_id=? ORDER BY ended_at DESC LIMIT 1', cls.id);
  if (saved && saved.id !== s.id) assert.match((await as(reyes)(`/live/results/${saved.id}`)).text, /class="backlink" href="\/class\/[^"]+\/progress#live-games"/);
});

// A co-host never loses their way in (part 4, LIVE_COHOST): someone with no class of their own (a colleague or a
// specialist invited into a teacher's room) sees their invites and the rooms they help run at /live, not a bare "Make a
// class"; a teacher with classes sees them on "Which class?" and in the Hub's live layer; the invite page and the
// projector QR's redirect to it still work.
const CH = await import('../../server/services/classlive-cohost.js');
const room = async (host, c) => { const r = await LS.createSession(host, { mode: 'board', audience: 'class', classId: c.id, starter: 'bank:board:a8:math+science', replace: true }); assert.ok(r.ok, r.code); return r.session; };

test('co-host with no class: /live lists the invite (Accept / No thanks) with "Make a class" second; the invite page and the QR redirect work', async () => {
  const s = await room(reyes, cls);
  try {
    assert.ok((await CH.invite(s, reyes, nova.id)).ok);
    for (const p of ['/live', '/live?mode=board', '/live?in=hr']) {
      const r = await as(nova)(p);
      assert.equal(r.status, 200, p);
      assert.match(r.text, /data-lv-page="start-cohost"/, p);
      assert.doesNotMatch(r.text, /data-lv-page="start-none"/, `${p}: not a bare "Make a class"`);
      assert.match(r.text, /<h1>[\s\S]*?Co-host a live activity<\/h1>/);
      assert.match(r.text, /<h2 id="lv-start-inv-h">Invites to co-host<\/h2>/);
      const row = (new RegExp(`<li class="lv-start-chrow" data-lv-cohost-invite="${s.id}">[\\s\\S]*?</li>`).exec(r.text) || [''])[0];
      assert.match(row, /Ms Reyes invited you to co-host/);
      assert.match(row, new RegExp(`data-api="/api/live/cohost/${s.id}/answer"><input type="hidden" name="yes" value="1"><button class="btn btn-primary" type="submit">Accept</button>`));
      assert.match(row, /name="yes" value="0"><button class="btn" type="submit">No thanks<\/button>/);
      assert.doesNotMatch(r.text, /Rooms you&#39;re helping run/, 'no rooms yet');
      // "Make a class" is still there, as the second way
      assert.match(r.text, /<a class="btn" id="lv-make-class" href="\/teach\?new=class">/);
      assert.doesNotMatch(r.text, /id="lv-new"/, 'no setup form');
      const own = (/<div class="lv lv-start"[\s\S]*?<\/main>/.exec(r.text) || [''])[0].replace(/<[^>]+>/g, ' ');
      assert.doesNotMatch(own, /\bgames?\b|[\u2013\u2014]/i, 'the page says "activity", never "game", and has no dashes');
    }
    // the invite page is not sent away by "Live games start in the Hub"
    const inv = await as(nova)(`/live/cohost/${s.id}`);
    assert.equal(inv.status, 200);
    assert.match(inv.text, /data-lv-page="cohost-invite"/);
    // the projector's QR (the Teacher view's address) sends a pending invitee to their invite
    assert.equal((await as(nova)(`/live/host/${s.id}/dash`)).location, `/live/cohost/${s.id}`);
    // someone else: still a 404
    assert.equal((await as(kim)(`/live/cohost/${s.id}`)).status, 404);
    // No thanks: back to /live, a bare "Make a class" again (nothing left to co-host)
    const no = await as(nova)(`/api/live/cohost/${s.id}/answer`, { body: { yes: false } });
    assert.equal(no.json.redirect, '/live');
    const after = await as(nova)('/live');
    assert.match(after.text, /data-lv-page="start-none"/);
    assert.match(after.text, /<a class="btn btn-primary btn-big" id="lv-make-class"/);
  } finally { await LS.endSession(s.id); }
});

test('co-host with no class who co-hosts an open room: /live lists it with Open Teacher view', async () => {
  const s = await room(reyes, cls);
  try {
    assert.ok((await CH.invite(s, reyes, nova.id)).ok);
    const yes = await as(nova)(`/api/live/cohost/${s.id}/answer`, { body: { yes: true } });
    assert.equal(yes.json.redirect, `/live/host/${s.id}/dash`);
    // the invite page now goes to the Teacher view
    assert.equal((await as(nova)(`/live/cohost/${s.id}`)).location, `/live/host/${s.id}/dash`);
    const r = await as(nova)('/live');
    assert.equal(r.status, 200);
    assert.match(r.text, /data-lv-page="start-cohost"/);
    assert.match(r.text, /<h2 id="lv-start-on-h">Rooms you&#39;re helping run<\/h2>/);
    assert.match(r.text, new RegExp(`data-lv-cohost-on="${s.id}"><span class="lv-start-cht" dir="auto">You&#39;re co-hosting[\\s\\S]*?<a class="btn" href="/live/host/${s.id}/dash">Open Teacher view</a>`));
    assert.doesNotMatch(r.text, /Invites to co-host/);
    assert.match(r.text, /id="lv-make-class"/);
    // the room ends: nothing to help run, a bare "Make a class"
    await LS.endSession(s.id);
    assert.match((await as(nova)('/live')).text, /data-lv-page="start-none"/);
  } finally { await LS.endSession(s.id); }
});

test('a teacher with classes and an invite: "Which class?" lists it above the classes; one class: the Hub, whose live layer shows it', async () => {
  const s = await room(reyes, cls);
  try {
    assert.ok((await CH.invite(s, reyes, kim.id)).ok);
    const r = await as(kim)('/live?mode=board');
    assert.equal(r.status, 200);
    assert.match(r.text, /data-lv-page="start-pick"/);
    const at = re => r.text.search(re);
    assert.ok(at(/id="lv-start-cohost"/) > 0 && at(/id="lv-start-cohost"/) < at(/id="lv-classpick"/), 'the invites above the class cards');
    assert.match(r.text, new RegExp(`data-lv-cohost-invite="${s.id}"[\\s\\S]*?Ms Reyes invited you to co-host`));
    // the class cards still go to their Hubs with the preselect
    assert.ok(r.text.includes(hub(k1, 'mode=board').replace(/&/g, '&amp;')));
  } finally { await LS.endSession(s.id); }
  // one class (Reyes, invited into Kim's room): straight to the Hub as before; its live layer (?in=hr) shows the invite
  const k = await room(kim, k1);
  try {
    assert.ok((await CH.invite(k, kim, reyes.id)).ok);
    assert.equal((await as(reyes)('/live')).location, hub(cls, '1'));
    const layer = await as(reyes)('/live?in=hr', { headers: { 'sec-fetch-dest': 'iframe' } });
    assert.equal(layer.status, 200);
    assert.match(layer.text, new RegExp(`class="notice good lv-cohost-invite" data-lv-cohost-invite="${k.id}"[\\s\\S]*?href="/live/cohost/${k.id}">See invite</a>`));
  } finally { await LS.endSession(k.id); }
});
