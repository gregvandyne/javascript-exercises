// The auditor's recheck of staging at f4e39a2 (docs/decisions.md "Audit recheck: small fixes (30 Nov)"):
//   1. the book maker's "Your story" / "Your ideas" hint never offers pictures, so the No pictures flow never mentions
//      them, in every locale;
//   3. the Hub's Look: a student who signed in with the class sign-in (/hr: password, picture password, Google) is in
//      the room even while their desk is closed; a desk seen lately on another session still is not;
//   4. the Manipulatives page has no "Testing: only you can see this" label (free for every teacher since #743/#750).
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { now, qa } = await import('../../server/db.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const H = await import('../../server/services/homeroom.js');
const SI = await import('../../server/services/homeroom-signin.js');
const HW = await import('../../server/services/homeroom-watch.js');
const RL = await import('../../server/services/ratelimit.js');
const BK = await import('../../server/services/companion-book.js');
const { makeT, CODES } = await import('../../server/i18n/index.js');
const { classSignInHooks } = await import('../../server/routes/google.js');
const { createApp } = await import('../../server/app.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => RL._reset());
const LOCALES = path.join(ROOT, 'server/i18n/locales');

// ---------------------------------------------------------------- 1. the book maker's hint
// "picture" in each language, as the hints used to say it
const PIC = /picture|image|imagem|imagen|immagin|dibujo|bild|plaatje|картин|صور|תמונ|絵|圖片/i;
test('the book maker: the words step\'s hint never offers pictures, in every locale (No pictures says nothing of them)', () => {
  const files = fs.readdirSync(LOCALES).filter(f => f.endsWith('.json'));
  assert.equal(files.filter(f => f !== 'en-GB.json').length, 12);
  for (const f of files) {
    const c = (JSON.parse(fs.readFileSync(path.join(LOCALES, f), 'utf8')).storybook || {}).chat || {};
    for (const k of ['contextUpload', 'contextAi']) if (c[k] !== undefined) {
      assert.doesNotMatch(c[k], PIC, `${f} storybook.chat.${k}: ${c[k]}`);
      assert.doesNotMatch(c[k], /—/, `${f} ${k}: no em dash`);
    }
  }
  // the card itself, as the chat shows it: Upload your own book and Have AI make one, with No pictures
  const d = source => ({ id: 'x', v: 1, state: 'context', setup: { source, kind: 'linear', grade: '2', length: 'short', endings: 0, level: 'growing', theme: '', pictures: 'none', about: '', story: '' }, given: [], files: [], pics: [] });
  for (const code of CODES) for (const source of ['upload', 'ai']) {
    const v = BK.viewOf(d(source), makeT(code));
    assert.ok(v.hint, `${code} ${source}: a hint`);
    assert.doesNotMatch(v.hint, PIC, `${code} ${source}: ${v.hint}`);
  }
});

// ---------------------------------------------------------------- 3. Look and the class sign-in
const boss = await createUser({ username: 'RecheckBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Recheck Oak' })).school;
const rivera = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Rivera', role: 'teacher' })).user.id);
await TOOLS.givePlan(rivera.id);
Object.assign(config, { homeroom: true, homeroomUsers: [rivera.username.toLowerCase()] });
const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: rivera.id })).class;
const PW = {};
const kidIn = async (rosterName, display) => {
  const r = await S.createSchoolAccount(boss, oak.id, { rosterName }); await S.addToClass(boss, cls.id, r.user.id);
  await qa.run('UPDATE users SET display_name=? WHERE id=?', display, r.user.id); PW[r.user.id] = r.password; return await getUser(r.user.id);
};
const [ava, ben, cleo, dev, eve] = await Promise.all(
  [['Ava Stone', 'Ava S'], ['Ben Hill', 'Ben H'], ['Cleo Park', 'Cleo P'], ['Dev Rao', 'Dev R'], ['Eve Lund', 'Eve L']].map(async ([r, d]) => await kidIn(r, d))
);
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
async function call(p, { body, cookie = '' } = {}) {
  const headers = cookie ? { cookie } : {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(base + p, { method: body !== undefined ? 'POST' : 'GET', headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  const set = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map(x => x.split(';')[0]).find(x => x.startsWith('brb_session=') && x !== 'brb_session=');
  return { status: r.status, text, json, cookie: set || '' };
}
const teacher = await cookieFor(rivera.id);
const keyFor = async (code, name) => (await call('/api/hr/open', { body: { code } })).json.students.find(s => s.name === name).k;

test('Look: a sign-in through /hr (password, picture password, Google) is in the room with the desk closed; others are not', async () => {
  assert.equal((await call(`/api/homeroom/${cls.id}/live`, { body: { action: 'start' }, cookie: teacher })).status, 200);
  const code = (await SI.signinOf(cls.id)).code; assert.ok(code, 'live class opens the class sign-in');
  // Ava: her password at /hr; Ben: his picture password at /hr; Cleo: Google from /hr (the same hook the Google callback calls)
  const a = await call('/api/hr/signin', { body: { code, k: await keyFor(code, 'Ava S'), password: PW[ava.id] } });
  assert.equal(a.status, 200, a.text);
  const pics = (await SI.setMode(rivera, cls, ben.id, 'picture')).pics; assert.equal(pics.length, 3);
  const b = await call('/api/hr/signin', { body: { code, k: await keyFor(code, 'Ben H'), pics } });
  assert.equal(b.status, 200, b.text);
  const cleoSid = await startSession({ append() {} }, cleo.id);
  assert.equal((await classSignInHooks.mark(cleoSid, cleo, cls.id)), `/class/${cls.id}/desk`);
  // Dev signed in normally (at home); Eve with the class sign-in, but her desk is open lately on another session
  const devHome = await cookieFor(dev.id);
  await call('/api/hr/signin', { body: { code, k: await keyFor(code, 'Eve L'), password: PW[eve.id] } });
  const eveHome = await cookieFor(eve.id);
  assert.equal((await call(`/api/desk/${cls.id}/state`, { cookie: eveHome })).status, 200);
  // nobody's class-sign-in desk is open (the 08:55 sign-in, Look at 08:56)
  for (const u of [ava, ben, cleo]) {
    assert.equal(await HW.seeOf(cls, u.id), 'room', u.display_name);
    const look = await call(`/api/homeroom/${cls.id}/look/${u.id}`, { cookie: teacher });
    assert.equal(look.status, 200, look.text); assert.equal(look.json.see, 'room', `${u.display_name}: Look says in the room`);
  }
  assert.equal(await HW.seeOf(cls, dev.id), 'none', 'a normal sign-in is not the class sign-in');
  assert.equal((await call(`/api/homeroom/${cls.id}/look/${dev.id}`, { cookie: teacher })).json.see, 'none');
  assert.equal(await HW.seeOf(cls, eve.id), 'none', 'a desk open lately on another session still says no');
  void devHome;
  // the board's own pulse reads the same, in one query for the class
  const board = await call(`/api/homeroom/${cls.id}/pulse?hv=&w=${[ava, ben, cleo, dev].map(u => u.id).join(',')}`, { cookie: teacher });
  assert.equal(board.status, 200, board.text);
  for (const u of [ava, ben, cleo]) assert.equal(board.json.desks[u.id].see, 'room', u.display_name);
  assert.equal(board.json.desks[dev.id].see, 'none');
  assert.deepEqual([...(await HW.classSignIns(cls))].sort(), [ava.id, ben.id, cleo.id, eve.id].sort());
  // a class sign-in from another day, or one that ended, does not count
  await qa.run('UPDATE sessions SET created_at=? WHERE user_id=? AND class_device=?', now() - 86400e3, ava.id, cls.id);
  assert.equal(await HW.seeOf(cls, ava.id), 'none');
  // End class signs every shared device out
  await call(`/api/homeroom/${cls.id}/live`, { body: { action: 'end' }, cookie: teacher });
  assert.equal((await HW.classSignIns(cls)).size, 0);
});

// ---------------------------------------------------------------- 4. Manipulatives: no tester label
test('Manipulatives: no "Testing: only you can see this" label anywhere', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public/js/manip.js'), 'utf8');
  assert.doesNotMatch(js, /home\.testing/);
  for (const f of fs.readdirSync(LOCALES)) {
    const s = fs.readFileSync(path.join(LOCALES, f), 'utf8');
    assert.equal(((JSON.parse(s).js || {}).manip || {}).home?.testing, undefined, f);
  }
});
