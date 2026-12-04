// The teaching loop, Plan → Play → Check → Feedback (docs/decisions.md "The teaching loop"): the Classroom home's card
// that ticks each step off from real data, Hide / Show again, /teach/loop, who may see and change any of it (staff only,
// each teacher only their own), the section on the teacher landing at "/" and on /teachers, the four screenshots and the
// words in every language.
import './_setup.js';
process.env.TEACH_LOOP_CARD = '1';   // the card is off by default; this file tests it switched on
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

process.env.LANDING_AT_ROOT = '1';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const auth = await import('../../server/auth.js');
const SC = await import('../../server/services/schools.js');
const L = await import('../../server/services/lessons.js');
const P = await import('../../server/services/progress.js');
const F = await import('../../server/services/family.js');
const TL = await import('../../server/services/teach-loop.js');
const V = await import('../../server/views/teacher-loop.js');
const { setting } = await import('../../server/db.js');
const { CODES } = await import('../../server/i18n/index.js');
const { _reset: resetLimits } = await import('../../server/services/ratelimit.js');
const { deicon } = await import('../support/deicon.js');  // icons read back as the emoji they stand for

await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => resetLimits());
const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const H = { accept: 'text/html', 'user-agent': 'Mozilla/5.0 Chrome/141.0' };
const get = async (p, u) => { const r = await fetch(base + p, { headers: { ...H, ...(u ? { cookie: await cookieFor(u.id) } : {}) }, redirect: 'manual' }); return { status: r.status, text: deicon(await r.text()), location: r.headers.get('location') }; };
const post = async (p, u, body = {}) => {
  const r = await fetch(base + p, { method: 'POST', redirect: 'manual', headers: { ...H, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', ...(u ? { cookie: await cookieFor(u.id) } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const PRICE = /[$€£]\s?\d|\d\s?(?:€|USD|EUR|GBP)\b/;
const card = s => { const i = s.indexOf('id="teach-loop"'); return i < 0 ? '' : s.slice(i, s.indexOf('</section>', i)); };

const boss = await auth.createUser({ username: 'LoopBoss', password: 'boss-password-1', role: 'admin' });
const school = (await SC.createSchool(boss, { name: 'Loop School' })).school;
const head = (await SC.createSchoolAccount(boss, school.id, { rosterName: 'Mrs Loophead', role: 'admin' })).user;
const teacher = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Ms Lia Loop', role: 'teacher' })).user;
const other = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Mr Otto Other', role: 'teacher' })).user;
const pupil = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Pip Pupil' })).user;
const cls = (await SC.createClass(teacher, school.id, { name: 'Loop 4C' })).class;
assert.ok((await SC.addToClass(teacher, cls.id, pupil.id)).ok);
const kid = await auth.createUser({ username: 'LoopKid', password: 'rainbow-77' });
const grownup = await (async () => { const u = await auth.createUser({ username: 'LoopParent', password: 'a-long-password-1', accountType: 'grownup' }); await F.ensureFamily(u); return await auth.getUser(u.id); })();
const guest = await auth.createGuest();

test('a new teacher: the card near the top of /teach, nothing ticked, links to the real tools for their first class', async () => {
  const r = await get('/teach?all=1', teacher); assert.equal(r.status, 200);
  const c = card(r.text);
  assert.ok(c, 'the card is there');
  assert.ok(r.text.indexOf('id="teach-loop"') < r.text.indexOf('id="my-classes"'), 'above My classes');
  assert.match(c, /Your teaching loop/);
  assert.match(c, /0 of 4 done/);
  assert.match(c, /Try each step once with Loop 4C\./);
  assert.equal((c.match(/class="tl-mstep(?: is-next)?"/g) || []).length, 4, 'four steps, none done');
  assert.equal((c.match(/class="tl-mstep is-next"/g) || []).length, 1, 'one next step (the only one open on a phone)');
  assert.match(c, /class="tl-mstep is-next"><span class="tl-tick"[^]*?Plan/, 'Plan is next');
  assert.doesNotMatch(c, /teach\.loop\.home\.makeClass|Make your first class/, 'they have a class');
  // Games, not lessons: Plan is Build (games and folders) and the Builder.
  for (const href of ['/tools?view=library', '/build/new', `/class/${cls.id}/progress`, `/class/${cls.id}/progress#to-review`]) assert.ok(c.includes(`href="${href}"`), href);
  assert.doesNotMatch(c, /\/teach\/lessons|Draft with AI|Lesson library/, 'no lesson library or lesson drafting');
  assert.ok(!c.includes(`/class/${cls.id}/standards`), 'no Standards link (taken off 12 Nov 2026)');
  assert.match(c, /data-api="\/api\/teach\/loop\/hide"/);
  assert.match(c, /href="\/teach\/loop"/);
  assert.doesNotMatch(r.text, /id="teach-loop-link"/, 'no small link while the card shows');
  assert.doesNotMatch(r.text, PRICE);
});

test('each step ticks itself off from real data: a lesson, assigning it, opening the gradebook, reviewing an answer', async () => {
  const st = async () => (await TL.loopState(await auth.getUser(teacher.id))).done;
  assert.deepEqual(await st(), { plan: false, play: false, check: false, feedback: false });
  const lesson = (await L.createLesson(teacher, school.id, { title: 'Loop lesson' })).lesson;
  const q = (await L.addStep(teacher, lesson.id, { kind: 'question', title: 'Exit ticket', body: 'Why?' })).step;
  assert.equal((await st()).plan, true, 'Plan: a lesson in their library');
  assert.equal((await TL.loopLinks(await auth.getUser(teacher.id))).builder, '/build/new', 'New game: the Builder');
  const cl = (await L.assign(teacher, cls.id, lesson.id, {})).classLesson;
  assert.equal((await st()).play, true, 'Play: assigned to a class');
  // Check: only the teacher's own class pages count; another teacher's 404 doesn't tick theirs.
  assert.equal((await get(`/class/${cls.id}/progress`, other)).status, 404);
  assert.equal((await TL.loopState(await auth.getUser(other.id))).done.check, false);
  assert.equal((await get(`/class/${cls.id}/progress`, teacher)).status, 200);
  assert.equal((await st()).check, true, 'Check: the gradebook');
  await P.answer(pupil, cl.id, q.id, 'Because.');
  assert.equal((await st()).feedback, false);
  await P.review(teacher, cl.id, q.id, pupil.id, 'Good thinking!');
  assert.equal((await st()).feedback, true, 'Feedback: an answer reviewed');
  // All four done: the card goes, the small "How Oomba fits your week" link stays among the tools.
  const r = await get('/teach?all=1', teacher);
  assert.equal(card(r.text), '');
  assert.match(r.text, /<p class="tl-week"><a href="\/teach\/loop" id="teach-loop-link">🗓️ How Oomba fits your week<\/a><\/p>/);
});

test('Check from the Standards tab, the CSV and one lesson\'s progress too (and "Needs attention first" lands sorted)', async () => {
  for (const [i, p] of [`/class/${cls.id}/standards`, `/class/${cls.id}/progress.csv`].entries()) {
    const t = (await SC.createSchoolAccount(head, school.id, { rosterName: `Co Teacher ${'AB'[i]}`, role: 'teacher' })).user;
    assert.ok((await SC.addToClass(head, cls.id, t.id, 'teacher')).ok);
    assert.equal((await TL.loopState(await auth.getUser(t.id))).done.check, false);
    assert.equal((await get(p, t)).status, 200, p);
    assert.equal((await TL.loopState(await auth.getUser(t.id))).done.check, true, p);
  }
  const cl = (await L.classLessons(cls.id))[0];
  const r = await get(`/class/${cls.id}/progress/${cl.id}`, teacher);
  assert.equal(r.status, 200);
  assert.ok((await TL.loopLinks(await auth.getUser(teacher.id))).attention.endsWith(`/progress/${cl.id}#needs-attention`));
  // The link's anchor and sort chip are there for any class size (this class has one student).
  assert.match(r.text, /id="needs-attention" hidden><button class="chip" type="button" aria-pressed="false" data-sort="lp-steps">/);
});

test('Hide and Show again: per teacher, staff only; the card stays hidden until shown', async () => {
  const fresh = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Nia New', role: 'teacher' })).user;
  assert.ok(card((await get('/teach', fresh)).text));
  assert.equal((await post('/api/teach/loop/hide', fresh)).status, 200);
  const r = await get('/teach', fresh);
  assert.equal(card(r.text), '');
  assert.match(r.text, /id="teach-loop-link"/);
  assert.ok(card((await get('/teach?all=1', teacher)).text) === '', 'another teacher (all done) is unaffected either way');
  const lp = await get('/teach/loop', fresh);
  assert.match(lp.text, /data-api="\/api\/teach\/loop\/show"/);
  assert.equal((await post('/api/teach/loop/show', fresh)).status, 200);
  assert.ok(card((await get('/teach', fresh)).text));
  assert.equal(JSON.parse(await setting(`teach.loop:${fresh.id}`)).hidden, undefined);
});

test('who may see and change it: staff only; students, kids, grown-ups and guests get 404, signed out goes to sign in', async () => {
  const ok = await get('/teach/loop', teacher);
  assert.equal(ok.status, 200);
  assert.match(ok.text, /<h1>🗓️ How Oomba fits your week<\/h1>/);
  assert.match(ok.text, new RegExp(`href="/class/${cls.id}/progress.csv" download`));
  assert.equal((ok.text.match(/class="panel tl-step is-done"/g) || []).length, 4);
  assert.equal((await get('/teach/loop', head)).status, 200, 'a school admin is staff too');
  for (const [who, u] of [['student', pupil], ['kid', kid], ['grown-up', grownup], ['guest', guest]]) {
    assert.equal((await get('/teach/loop', u)).status, 404, who);
    for (const a of ['hide', 'show']) assert.equal((await post(`/api/teach/loop/${a}`, u)).status, 404, `${who} ${a}`);
    assert.equal(await setting(`teach.loop:${u.id}`), null, `${who}: nothing stored`);
    assert.doesNotMatch((await get('/classes', u)).text, /id="teach-loop"/, `${who}: no card`);
  }
  assert.match((await get('/teach/loop')).location || '', /\/login/);
  assert.equal((await post('/api/teach/loop/hide')).status, 401);
  // Opening a student's own lesson never counts as a teacher's Check.
  await TL.markCheck(pupil); assert.equal(await setting(`teach.loop:${pupil.id}`), null);
});

test('the landing at "/" has no teaching-loop section any more (docs/decisions.md "Homepage: the one classroom tool for everything"); /teachers keeps it', async () => {
  const s = (await get('/')).text;
  assert.match(s, /<h1 id="lp-h1" class="lp-h1"/);
  assert.doesNotMatch(s, /class="lp-sec lp-loop"/);
  assert.doesNotMatch(s, /\$\d|€\d|£\d|\d+\s*(?:USD|dollars)/i);
  assert.deepEqual(V.PAIR, ['gradebook', 'feedback']);
  for (const name of V.PAIR) {
    const file = path.resolve('public/img/teach-loop', `${name}.webp`);
    assert.ok(fs.existsSync(file) && fs.statSync(file).size < 80 * 1024, name);
  }
});

test('/teachers: the same section; plain words for visitors, real links for staff', async () => {
  const out = (await get('/teachers')).text;
  const sec = out.slice(out.indexOf('id="teach-loop"'), out.indexOf('</section>', out.indexOf('id="teach-loop"')));
  // The teacher site's look (views/teacher-loop.js variant 'landing'; public/css/landing.css), not the app's panels.
  assert.match(out, /<section class="lp-sec" id="teach-loop"/);
  assert.match(sec, /<ol class="lp-loop"><li class="lp-card lp-loop-step" id="teach-loop-plan"/);
  assert.match(sec, /Gradebook with CSV download/);
  assert.doesNotMatch(sec, /href=/);
  assert.match(out, /\/css\/landing\.css/);
  assert.doesNotMatch(out, /\/css\/teach-loop\.css/);
  const staff = (await get('/teachers', teacher)).text;
  assert.match(staff.slice(staff.indexOf('id="teach-loop"')), new RegExp(`href="/class/${cls.id}/progress"`));
  const kidView = (await get('/teachers', kid)).text;
  assert.doesNotMatch(kidView.slice(kidView.indexOf('id="teach-loop"'), kidView.indexOf('</section>', kidView.indexOf('id="teach-loop"'))), /href=/, 'a kid gets words, no class links');
});

test('words: teach.loop in every language, the same placeholders, tool names the same as the app\'s buttons', () => {
  const read = c => JSON.parse(fs.readFileSync(path.resolve('server/i18n/locales', `${c}.json`), 'utf8'));
  const en = read('en').teach.loop;
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
  const enFlat = flat(en);
  for (const c of CODES.filter(x => x !== 'en-GB')) {
    const d = read(c), loop = d.teach && d.teach.loop;
    assert.ok(loop, c);
    const m = new Map(flat(loop));
    for (const [k, v] of enFlat) {
      assert.ok(m.has(k) && m.get(k).trim(), `${c}: ${k}`);
      assert.deepEqual((m.get(k).match(/\{\w+\}/g) || []).sort(), (v.match(/\{\w+\}/g) || []).sort(), `${c}: ${k} placeholders`);
      if (c !== 'en' && !/^tools\.(csv|live)$/.test(k) && v.length > 12) assert.notEqual(m.get(k), v, `${c}: ${k} is translated`);
    }
    assert.equal(loop.tools.library, d.lessons.library.title, `${c}: the library's own name`);
    assert.equal(loop.tools.attention, d.progress.lesson.attention, `${c}: the button's own name`);
  }
});

test('no class yet: the class tools are plain words and one "Make your first class" button, not links that all go to /teach', async () => {
  const solo = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Nell Noclass', role: 'teacher' })).user;
  const links = await TL.loopLinks(await auth.getUser(solo.id));
  assert.equal(links.class, null);
  assert.equal(links.makeClass, '/teach?new=class');
  for (const k of ['assign', 'gradebook', 'csv', 'attention', 'standards', 'review', 'written']) assert.equal(links[k], null, k);
  for (const p of ['/teach?all=1', '/teach/loop']) {
    const r = await get(p, solo); assert.equal(r.status, 200, p);
    const c = p !== '/teach/loop' ? card(r.text) : r.text.slice(r.text.indexOf('id="teach-loop"'));
    assert.equal((c.match(/href="\/teach\?new=class"/g) || []).length, 1, `${p}: one Make your first class button`);
    assert.match(c, /class="btn btn-primary" href="\/teach\?new=class">🍎 Make your first class<\/a>/, p);
    assert.doesNotMatch(c, /href="\/class\//, `${p}: no class links`);
    if (p === '/teach/loop') for (const w of ['Assign to a class', 'Gradebook with CSV download', 'Needs attention first', 'Answers to review', 'Written feedback students see']) assert.ok(c.includes(`<span>${w}</span></li>`), `${w}: plain words`);
  }
});

test('no class, and only the school admin makes classes: no Make your first class button, one line to ask the admin', async () => {
  const strict = (await SC.createSchool(boss, { name: 'Admins Make Classes' })).school;
  await SC.updateSchool(boss, strict.id, { settings: { teachersCreateClasses: false } });
  const sam = (await SC.createSchoolAccount(boss, strict.id, { rosterName: 'Sam Asks', role: 'teacher' })).user;
  const links = await TL.loopLinks(await auth.getUser(sam.id));
  assert.equal(links.makeClass, null, 'the form would refuse them');
  assert.equal(links.askAdmin, true);
  for (const p of ['/teach?all=1', '/teach/loop']) {
    const r = await get(p, sam); assert.equal(r.status, 200, p);
    const c = p !== '/teach/loop' ? card(r.text) : r.text.slice(r.text.indexOf('id="teach-loop"'));
    assert.doesNotMatch(c, /href="\/teach\?new=class"|Make your first class/, `${p}: no button`);
    assert.equal((c.match(/the school admin makes classes/g) || []).length, 1, `${p}: one line to ask the admin`);
  }
  // The same school's admin still gets the button.
  const adm = (await SC.createSchoolAccount(boss, strict.id, { rosterName: 'Ada Admin', role: 'admin' })).user;
  assert.equal((await TL.loopLinks(await auth.getUser(adm.id))).makeClass, '/teach?new=class');
  assert.equal((await TL.loopLinks(await auth.getUser(adm.id))).askAdmin, false);
});

test('deleting an account removes its teaching-loop row', async () => {
  const { deleteAccount } = await import('../../server/services/account-delete.js');
  const u = await auth.createUser({ username: 'LoopLeaver', password: 'leaver-pass-123', accountType: 'grownup' });
  await setting(`teach.loop:${u.id}`, JSON.stringify({ check: Date.now() }));
  assert.ok(await setting(`teach.loop:${u.id}`));
  assert.equal((await deleteAccount(u.id, null, { by: 'admin', parentMade: false })).ok, true);
  assert.equal(await setting(`teach.loop:${u.id}`), null);
});

test('off by default (TEACH_LOOP_CARD unset): no card and no small link on /teach or a class, /teach/loop still opens', async () => {
  const { config } = await import('../../server/config.js');
  config.teachLoopCard = false;
  try {
    const fresh = (await SC.createSchoolAccount(head, school.id, { rosterName: 'Nell Nocard', role: 'teacher' })).user;
    for (const p of ['/teach', '/teach?all=1']) {
      const r = await get(p, fresh); assert.equal(r.status, 200, p);
      assert.equal(card(r.text), '', `${p}: no card`);
      assert.doesNotMatch(r.text, /id="teach-loop-link"|tl-compact/, `${p}: no link either`);
    }
    assert.equal((await get('/teach/loop', fresh)).status, 200);
  } finally { config.teachLoopCard = true; }
});
