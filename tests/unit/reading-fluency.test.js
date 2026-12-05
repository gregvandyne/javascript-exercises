// Reading fluency, the server (routes/reading-fluency.js, services/reading-fluency.js; docs/decisions.md "Reading fluency
// (2 Dec 2026)"):
//   - READING_FLUENCY off (the default): every route is the site's 404, signed in or not; no Teaching tools card, no
//     student page section, no how-to and no chat line names it; migration 0161's tables exist but stay empty.
//   - On: the page has the microphone (this page only) and its CSP; teachers and school admins of the class only (never
//     an aide, another teacher, a student); passages hold text only; a reading is saved with marks and numbers and never
//     its transcript or any audio; the AI gets the passage text and the transcript only (no name, no id); resting, the
//     numbers still come; corrections recompute; the scale is per teacher; deleting cleans up.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { q } = await import('../../server/db.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const RF = await import('../../server/services/reading-fluency.js');
const RL = await import('../../server/services/ratelimit.js');
const H = await import('../../server/services/companion-help.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../public/js/reading-fluency-core.js');
const { translate: tr } = await import('../../server/i18n/index.js');
const AIDES = await import('../../server/services/homeroom-aides.js');
const { deleteAccount } = await import('../../server/services/account-delete.js');
const { createApp } = await import('../../server/app.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { RF.hooks.create = null; config.readingFluency = false; server.close(); });
test.beforeEach(() => RL._reset());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const call = who => async (p, { method, body } = {}) => {
  const headers = who ? { cookie: await cookieFor(who.id) } : {};
  if (body !== undefined) { headers['content-type'] = 'application/json'; headers['sec-fetch-site'] = 'same-origin'; }
  const r = await fetch(base + p, { method: method || (body !== undefined ? 'POST' : 'GET'), headers, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, headers: r.headers };
};
const pageData = text => { const m = /<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/.exec(text); return m ? JSON.parse(m[1]) : null; };
const on = v => { config.readingFluency = v; };

const boss = await createUser({ username: 'RfBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Fluency Oak' })).school;
const staff = async (name, role = 'teacher') => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: name, role })).user.id);
const teacher = await staff('Tess Teacher');
const other = await staff('Otto Other');
const aide = await staff('Ada Aide');
const cls = (await S.createClass(boss, oak.id, { name: '3R', grade: '3', teacherId: teacher.id })).class;
const pupil = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Zelda Quill' })).user.id);
await S.addToClass(boss, cls.id, pupil.id);
{
  const r = await AIDES.addStaff(teacher, await S.getClass(cls.id), aide.id);
  if (!r.ok) await q.run("INSERT INTO homeroom_aides(id, class_id, user_id, status, invited_by, created_at, joined_at, expires_at) VALUES ('rfaide',?,?,'active',?,?,?,?)", cls.id, aide.id, teacher.id, Date.now(), Date.now(), Date.now() + 864e5);
}
const PASSAGE = 'Sam and Pam went to camp. They saw a big brown bear by the lake.';
const heard = (text, start = 0, step = 0.4) => text.split(/\s+/).map((w, i) => ({ text: w, start: start + i * step, end: start + i * step + 0.3 }));
const ST = await import('../../server/services/reading-fluency-starters.js');
const STARTER = ST.currentStarters().find(s => s.levels.grade === 3);
const ROUTES = [['GET', '/teach/reading-fluency'], ['GET', '/api/reading-fluency/passages'], ['POST', '/api/reading-fluency/passages'], ['GET', '/api/reading-fluency/starters'], ['POST', `/api/reading-fluency/starters/${STARTER.id}/copy`], ['POST', '/api/reading-fluency/readings'], ['PUT', '/api/reading-fluency/scale'], ['GET', `/api/reading-fluency/history/${cls.id}/${pupil.id}`]];

test('flag off (the default): every route is the site\'s 404, nothing links or talks about it, the tables are there', async () => {
  on(false);
  assert.equal(RF.fluencyOn(), false);
  for (const who of [null, teacher, boss]) {
    for (const [method, p] of ROUTES) {
      const r = await call(who)(p, { method, body: method === 'GET' ? undefined : {} });
      assert.ok(r.status === 404 || (!who && r.status === 302 && method === 'GET' && !p.startsWith('/api')) || (!who && r.status === 401), `${who ? who.username : 'signed out'} ${method} ${p} -> ${r.status}`);
      if (who && method === 'GET' && !p.startsWith('/api')) assert.equal(r.status, 404);
    }
  }
  // signed out: the page is a plain 404 too (never the sign-in page that would say it exists)
  assert.equal((await call(null)('/teach/reading-fluency')).status, 404);
  const tools = await call(teacher)('/tools');
  assert.equal(tools.status, 200); assert.ok(!tools.text.includes('reading-fluency') && !tools.text.includes('data-tool="readingFluency"'), 'no Teaching tools card');
  const sp = await call(teacher)(`/class/${cls.id}/student/${pupil.id}`);
  assert.equal(sp.status, 200); assert.ok(!sp.text.includes('id="fluency"') && !sp.text.includes('reading-fluency'), 'no student page section');
  assert.ok(!(await H.tasksFor(teacher)).some(k => k.startsWith('reading-fluency')), 'no how-to');
  assert.match((await H.howTo(teacher, 'reading-fluency-run')).error || '', /Unknown task/);
  const howTo = (await CO.toolsFor({ type: 'teach' }, teacher)).find(x => x.name === 'howTo');
  assert.ok(!JSON.stringify(howTo).includes('fluency'), 'the howTo tool names none');
  assert.ok(!(await CO.explainFor(teacher)).includes('fluency') && !(await CO.explainFor(teacher)).includes('Reading fluency'));
  // the starters too: none listed, none copied, nothing read (the service says so as well as the routes)
  assert.deepEqual(await RF.startersFor(teacher), []);
  assert.equal((await RF.copyStarter(teacher, STARTER.id)).code, 'notFound');
  assert.equal((await RF.saveReading(teacher, { classId: cls.id, studentId: pupil.id, passageId: STARTER.id, seconds: 6, transcript: heard('a b c d') })).code, 'notFound');
  for (const t of ['reading_passages', 'reading_fluency', 'reading_fluency_prefs']) assert.equal((await q.get(`SELECT COUNT(*) n FROM ${t}`)).n, 0, t);
  // no table can hold sound
  for (const t of ['reading_passages', 'reading_fluency', 'reading_fluency_prefs']) {
    const cols = (await q.all(`SELECT * FROM pragma_table_info('${t}')`)).map(c => c.name);
    assert.ok(!cols.some(c => /audio|sound|wav|blob|recording|transcript/i.test(c)), `${t}: ${cols}`);
  }
});

test('flag on: the page for a class\'s teacher, with the microphone and the speech model\'s CSP on this page only', async () => {
  on(true);
  const r = await call(teacher)(`/teach/reading-fluency?class=${cls.id}&student=${pupil.id}`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('permissions-policy'), /microphone=\(self\)/);
  assert.ok(!/microphone=\*/.test(r.headers.get('permissions-policy')));
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'/); assert.match(csp, /worker-src 'self'/);
  assert.ok(!/huggingface|jsdelivr|unpkg|cdnjs/.test(csp), 'no CDN or model hub');
  const d = pageData(r.text);
  assert.deepEqual(d.pick, { classId: cls.id, studentId: pupil.id });
  // the starters, for every teacher, read-only, with their levels and credits
  assert.ok(d.starters.length >= 24);
  assert.ok(d.starters.every(x => x.starter && x.levels && x.credits && x.credits.licenseName && x.source === 'starter'));
  assert.equal(d.classes[0].students[0].name, 'Zelda Quill');
  assert.ok(d.asr === null || /^\/vendor\/asr\//.test(d.asr.transformers), 'the model only from our origin');
  // every other page keeps the site's headers
  for (const p of ['/tools', '/teach', `/class/${cls.id}`]) {
    const o = await call(teacher)(p);
    assert.match(o.headers.get('permissions-policy') || '', /microphone=\(\)/, p);
    assert.ok(!(o.headers.get('content-security-policy') || '').includes('wasm-unsafe-eval'), p);
  }
  const tools = await call(teacher)('/tools');
  assert.match(tools.text, /data-tool="readingFluency"[\s\S]*href="\/teach\/reading-fluency"/, 'the Teaching tools card');
});

test('the speech model\'s worker runs under the page\'s CSP (a worker takes its own response\'s), the site\'s elsewhere and with the flag off', async () => {
  const SITE = (await import('../../server/app.js')).SITE_CSP;
  try {
    on(true);
    for (const p of ['/js/reading-fluency-worker.js', `/js/reading-fluency-worker.js?v=1`]) {
      const w = await call(null)(p);
      assert.equal(w.status, 200, p); assert.match(w.headers.get('content-type'), /javascript/);
      const csp = w.headers.get('content-security-policy');
      assert.match(csp, /script-src 'self' 'wasm-unsafe-eval'/, p); assert.match(csp, /worker-src 'self'/, p);
      assert.ok(!/huggingface|jsdelivr|unpkg|cdnjs/.test(csp), 'no CDN or model hub');
    }
    // every other script, page and the rest keep the site's CSP exactly
    for (const p of ['/js/reading-fluency.js', '/js/reading-fluency-worklet.js', '/js/app.js', '/css/reading-fluency.css', '/tools']) {
      assert.equal((await call(teacher)(p)).headers.get('content-security-policy'), SITE, p);
    }
    on(false);
    assert.equal((await call(null)('/js/reading-fluency-worker.js')).headers.get('content-security-policy'), SITE, 'flag off: the site\'s');
  } finally { on(true); }
});

test('who: a class teacher and a school admin; never an aide, another teacher, a student or a kid', async () => {
  on(true);
  const kid = await createUser({ username: 'RfKid', password: 'secret123' });
  const admin = await staff('Sue Admin', 'admin');
  const ar = await call(admin)(`/teach/reading-fluency?class=${cls.id}&student=${pupil.id}`);
  assert.equal(ar.status, 200, 'a school admin');
  assert.deepEqual(pageData(ar.text).pick, { classId: cls.id, studentId: pupil.id }, 'a class they do not teach, picked from the student page');
  assert.equal((await call(boss)('/teach/reading-fluency')).status, 404, 'the site admin is not school staff');
  for (const who of [pupil, kid]) assert.equal((await call(who)('/teach/reading-fluency')).status, 404, who.username);
  // another teacher of the school has the tool, but none of this teacher's classes or students
  const o = await call(other)(`/teach/reading-fluency?class=${cls.id}&student=${pupil.id}`);
  assert.equal(o.status, 200); assert.deepEqual(pageData(o.text).classes, []); assert.deepEqual(pageData(o.text).pick, { classId: '', studentId: '' });
  assert.ok(!o.text.includes('Zelda'));
  assert.equal(await RF.mayClass(aide, await S.getClass(cls.id)), false, 'an aide never');
  assert.equal((await RF.classesFor(aide)).length, 0);
  assert.equal((await RF.classesFor(other)).length, 0);
  // another teacher, an aide: no history, no saving for this class
  const p = (await call(teacher)('/api/reading-fluency/passages', { body: { title: 'Bears', text: PASSAGE } })).json.passage;
  for (const who of [other, aide]) {
    assert.equal((await call(who)(`/api/reading-fluency/history/${cls.id}/${pupil.id}`)).status, 404, who.username);
    const s = await call(who)('/api/reading-fluency/readings', { body: { classId: cls.id, studentId: pupil.id, passageId: p.id, seconds: 30, transcript: [] } });
    assert.equal(s.status, 404, who.username);
  }
  assert.equal((await call(other)(`/api/reading-fluency/passages/${p.id}`, { method: 'DELETE' })).status, 404, 'another teacher\'s passage');
});

test('passages: text only, a word count, a used passage\'s text is locked, title-less ones get their first words', async () => {
  on(true);
  const a = await call(teacher)('/api/reading-fluency/passages', { body: { title: '', text: `  ${PASSAGE}\r\n\r\n\r\n`, source: 'pdf', fileName: 'bears/../x.pdf', file: 'JVBERi0xLjQK' } });
  assert.equal(a.status, 200);
  const p = a.json.passage;
  assert.equal(p.wordCount, 15); assert.equal(p.source, 'pdf'); assert.equal(p.title, 'Sam and Pam went to camp.');
  assert.ok(!p.fileName.includes('/'));
  assert.equal(p.text, PASSAGE);
  const row = await q.get('SELECT * FROM reading_passages WHERE id=?', p.id);
  assert.ok(!JSON.stringify(row).includes('JVBERi0'), 'the file is never kept');
  assert.equal((await call(teacher)('/api/reading-fluency/passages', { body: { text: '  ' } })).json.code, 'emptyText');
  assert.equal((await call(teacher)('/api/reading-fluency/passages', { body: { text: 'word '.repeat(2001) } })).status, 413);
});

test('a reading: aligned, marked by the AI from the passage and transcript only, saved without the transcript or audio', async () => {
  on(true);
  config.anthropicKey = 'test';
  const calls = [];
  RF.hooks.create = async params => {
    calls.push(params);
    return { model: params.model, usage: { input_tokens: 10, output_tokens: 10 }, content: [{ type: 'text', text: JSON.stringify({ marks: [{ w: 9, kind: 'error', type: 'substitution', heard: 'small' }, { w: 4, kind: 'self-correction', type: 'none' }], attempted: 15, note: 'Read smoothly — one substitution.' }) }] };
  };
  try {
    const p = (await call(teacher)('/api/reading-fluency/passages', { body: { title: 'Bear walk', text: PASSAGE } })).json.passage;
    const transcript = heard('Sam and Pam went to camp they saw a small brown bear by the lake');
    const r = await call(teacher)('/api/reading-fluency/readings', { body: { classId: cls.id, studentId: pupil.id, passageId: p.id, seconds: 7.5, transcript, audio: 'UklGRiQAAABXQVZF', samples: [0.1, 0.2] } });
    assert.equal(r.status, 200, r.text);
    const x = r.json.reading;
    assert.equal(x.ai, 'ok'); assert.equal(x.markedBy, 'ai');
    assert.deepEqual(x.marks, [{ w: 4, k: 'sc' }, { w: 9, k: 'e', t: 'substitution' }]);
    assert.equal(x.numbers.errors, 1); assert.equal(x.numbers.selfCorrections, 1); assert.equal(x.numbers.attempted, 15);
    assert.ok(x.seconds <= 7.5 && x.seconds > 5, 'the time from the first to the last matched word');
    assert.ok(Math.abs(x.numbers.accuracy - 14 / 15) < 1e-9);
    assert.ok(!x.aiNote.includes('—'), 'no em dash in the note');
    assert.deepEqual(r.json.heard, { 9: 'small' });
    // the AI got the passage and the transcript: no name, no id, no class, no school
    const sent = JSON.stringify(calls.at(-1));
    for (const s of ['Zelda', 'Quill', pupil.id, pupil.username, teacher.id, 'Tess', cls.id, '3R', oak.id, 'Fluency Oak', 'Bear walk']) assert.ok(!sent.includes(s), `the AI got ${s}`);
    assert.match(sent, /0:Sam 1:and/); assert.match(sent, /small \[/);
    // stored: no transcript, no audio
    const row = await q.get('SELECT * FROM reading_fluency WHERE id=?', x.id);
    const stored = JSON.stringify(row);
    for (const s of ['small', 'UklGR', '0.1,0.2', 'lake [']) assert.ok(!stored.includes(s), `stored ${s}`);
    // the teacher's corrections recompute the numbers
    const c = await call(teacher)(`/api/reading-fluency/readings/${x.id}`, { method: 'PATCH', body: { marks: [{ w: 9, k: 'e', t: 'substitution' }, { w: 10, k: 'e', t: 'omission' }], attempted: 12 } });
    assert.equal(c.status, 200);
    assert.equal(c.json.reading.markedBy, 'teacher'); assert.equal(c.json.reading.numbers.errors, 2); assert.equal(c.json.reading.numbers.attempted, 12);
    assert.ok(Math.abs(c.json.reading.numbers.accuracy - 10 / 12) < 1e-9);
    // the passage's text is locked now; its title is not
    assert.equal((await call(teacher)(`/api/reading-fluency/passages/${p.id}`, { method: 'PATCH', body: { text: 'A new text.' } })).json.code, 'usedText');
    assert.equal((await call(teacher)(`/api/reading-fluency/passages/${p.id}`, { method: 'PATCH', body: { title: 'Bears!' } })).json.passage.title, 'Bears!');
    // the level: estimated by the AI from the text alone, kept on the passage, taken by the reading
    RF.hooks.create = async params => { calls.push(params); return { model: params.model, usage: {}, content: [{ type: 'text', text: JSON.stringify({ grade: 2.5, fp: 'K', lexile: '450L', atos: 2.5, dra: 18 }) }] }; };
    const lv = await call(teacher)(`/api/reading-fluency/passages/${p.id}/level`, { body: {} });
    assert.equal(lv.json.ai, 'ok'); assert.equal(lv.json.passage.levels.fp, 'K');
    assert.ok(!JSON.stringify(calls.at(-1)).includes('Bears!'), 'the title is not sent');
    const n0 = calls.length;
    await call(teacher)(`/api/reading-fluency/passages/${p.id}/level`, { body: {} });
    assert.equal(calls.length, n0, 'cached on the passage');
    const withLevel = (await call(teacher)(`/api/reading-fluency/readings/${x.id}/levels`, { body: {} })).json.reading;
    assert.equal(withLevel.passageLevels.fp, 'K'); assert.ok(withLevel.level.level);
    // the scale is per teacher, and switching re-expresses the same reading
    assert.equal((await call(teacher)('/api/reading-fluency/scale', { method: 'PUT', body: { scale: 'lexile' } })).status, 200);
    assert.equal(await RF.scaleOf(teacher), 'lexile'); assert.equal(await RF.scaleOf(boss), 'fp');
    const h = await call(teacher)(`/api/reading-fluency/history/${cls.id}/${pupil.id}`);
    assert.match(h.json.readings.at(-1).level.level, /L$|^BR/);
    assert.match(h.json.charts, /rf-chart[\s\S]*Words correct per minute[\s\S]*Accuracy/);
    assert.equal((await call(teacher)('/api/reading-fluency/scale', { method: 'PUT', body: { scale: 'nope' } })).json.code, 'badScale');
    // the student page: the charts, the latest reading and Run a reading
    const sp = await call(teacher)(`/class/${cls.id}/student/${pupil.id}`);
    assert.match(sp.text, /id="fluency"[\s\S]*rf-chart[\s\S]*\/teach\/reading-fluency\?class=/);
  } finally { RF.hooks.create = null; config.anthropicKey = ''; }
});

test('AI resting, off or failing: the numbers still come from the app\'s own marks, and say why the rest is missing', async () => {
  on(true);
  const p = (await call(teacher)('/api/reading-fluency/passages', { body: { title: 'Resting', text: PASSAGE } })).json.passage;
  const body = { classId: cls.id, studentId: pupil.id, passageId: p.id, seconds: 8, transcript: heard('Sam and Pam to camp they saw a big brown bear by the lake') };
  // no key: off
  const off = (await call(teacher)('/api/reading-fluency/readings', { body })).json.reading;
  assert.equal(off.ai, 'off'); assert.equal(off.markedBy, 'app');
  assert.deepEqual(off.marks, [{ w: 3, k: 'e', t: 'omission' }], '"went" skipped, by the app\'s own matching');
  assert.ok(off.numbers.wcpm > 0 && off.numbers.accuracy === 14 / 15);
  // resting (the AI budget is spent)
  config.anthropicKey = 'test';
  const prev = config.aiDailyBudgetUsd; config.aiDailyBudgetUsd = 0;
  let called = false; RF.hooks.create = async () => { called = true; throw new Error('never'); };
  try {
    const rest = (await call(teacher)('/api/reading-fluency/readings', { body })).json.reading;
    assert.equal(rest.ai, 'resting'); assert.ok(rest.numbers); assert.equal(called, false);
    const lv = (await call(teacher)(`/api/reading-fluency/passages/${p.id}/level`, { body: {} })).json;
    assert.equal(lv.ai, 'resting'); assert.equal(lv.passage.levels, null);
  } finally { config.aiDailyBudgetUsd = prev; }
  // failing
  RF.hooks.create = async () => { throw new Error('boom'); };
  try {
    const bad = (await call(teacher)('/api/reading-fluency/readings', { body })).json.reading;
    assert.equal(bad.ai, 'failed'); assert.ok(bad.numbers);
  } finally { RF.hooks.create = null; config.anthropicKey = ''; }
  // nothing heard (no transcript, or a word or two from a silent room): no score, nothing saved, a plain message
  const before = (await call(teacher)(`/api/reading-fluency/history/${cls.id}/${pupil.id}`)).json.readings.length;
  RF.hooks.create = async () => { throw new Error('the AI is never asked'); };
  try {
    for (const transcript of [[], [{ text: 'you', start: 1, end: 1.2 }], [{ text: 'Thank', start: 1, end: 1.2 }, { text: 'you.', start: 1.2, end: 1.5 }, { text: '...', start: 2, end: 2.1 }]]) {
      const r = await call(teacher)('/api/reading-fluency/readings', { body: { ...body, seconds: 8, transcript } });
      assert.equal(r.status, 422, JSON.stringify(transcript)); assert.equal(r.json.code, 'noTranscript');
      assert.match(r.json.error, /couldn't hear the reading/);
    }
    // a long recording with only a handful of words is not a reading either (8 words in 60 seconds)
    const few = body.transcript.slice(0, 8);
    assert.equal((await call(teacher)('/api/reading-fluency/readings', { body: { ...body, seconds: 60, transcript: few } })).json.code, 'noTranscript');
  } finally { RF.hooks.create = null; }
  assert.equal((await call(teacher)(`/api/reading-fluency/history/${cls.id}/${pupil.id}`)).json.readings.length, before, 'nothing saved');
  assert.equal((await call(teacher)('/api/reading-fluency/readings', { body: { ...body, seconds: 0 } })).json.code, 'badTime');
  assert.equal((await call(teacher)('/api/reading-fluency/readings', { body: { ...body, studentId: other.id } })).json.code, 'notStudent');
});

test('starters: the same read-only set for every teacher; a reading keeps the starter\'s id; Make a copy keeps the credit', async () => {
  on(true);
  const list = await call(teacher)('/api/reading-fluency/starters');
  assert.equal(list.status, 200);
  assert.deepEqual(list.json.starters.map(x => x.id), (await call(other)('/api/reading-fluency/starters')).json.starters.map(x => x.id), 'the same for another teacher');
  assert.equal((await call(pupil)('/api/reading-fluency/starters')).status, 404, 'never a student');
  // read-only: there is no route that changes one (a starter is not the teacher's passage)
  assert.equal((await call(teacher)(`/api/reading-fluency/passages/${STARTER.id}`, { method: 'PATCH', body: { text: 'Changed.' } })).status, 404);
  assert.equal((await call(teacher)(`/api/reading-fluency/passages/${STARTER.id}`, { method: 'DELETE' })).status, 404);
  // a reading of a starter: its words, its stored levels (no AI needed for the level), its id kept
  const words = C.passageWords(STARTER.text);
  const r = await call(teacher)('/api/reading-fluency/readings', { body: { classId: cls.id, studentId: pupil.id, passageId: STARTER.id, seconds: words.length * 0.5, transcript: heard(words.join(' '), 0.5, 0.5) } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.reading.passageId, STARTER.id); assert.equal(r.json.reading.starter, true);
  assert.deepEqual(r.json.reading.passageLevels, STARTER.levels);
  assert.equal(r.json.reading.wordCount, words.length);
  assert.ok(r.json.reading.level.level, 'a level, with the AI off');
  const row = await q.get('SELECT * FROM reading_fluency WHERE id=?', r.json.reading.id);
  assert.equal(row.starter_id, STARTER.id); assert.equal(row.passage_id, null);
  // the history finds it, and its levels refresh from the seed
  const h = await call(teacher)(`/api/reading-fluency/history/${cls.id}/${pupil.id}`);
  assert.ok(h.json.readings.some(x => x.passageId === STARTER.id));
  assert.equal((await call(teacher)(`/api/reading-fluency/readings/${row.id}/levels`, { body: {} })).json.reading.passageLevels.grade, STARTER.levels.grade);
  // every word right, quickly: a floor ("at least"), not a guess above the passage; the student page says the level
  // from all the readings in the same words (docs/decisions.md "Reading fluency: levels from all readings, an easy
  // reading is a floor (2 Dec 2026)")
  const sc = r.json.reading.scale, scName = tr('en', `fluency.scale.${sc}`);
  assert.equal(r.json.reading.level.kind, 'floor'); assert.equal(r.json.reading.level.level, STARTER.levels[sc]);
  const t = (k, v = {}) => tr('en', k, v);
  assert.equal(RF.levelText(RF.levelOf([h.json.readings.find(x => x.passageId === STARTER.id)], sc, '3'), sc, t), `Estimated level (${scName}): at least ${STARTER.levels[sc]} (not tested above yet).`);
  const all = RF.levelOf(h.json.readings, sc, '3');
  const sp = await call(teacher)(`/class/${cls.id}/student/${pupil.id}`);
  assert.ok(sp.text.includes(RF.levelText(all, sc, t).replace(/&/g, '&amp;')), 'the student page: the level from all the readings');
  // Make a copy: the teacher's own passage, editable, with the levels and the credit
  const cp = await call(teacher)(`/api/reading-fluency/starters/${STARTER.id}/copy`, { body: {} });
  assert.equal(cp.status, 200, cp.text);
  const mine = cp.json.passage;
  assert.equal(mine.text, STARTER.text); assert.equal(mine.source, 'starter'); assert.deepEqual(mine.levels, STARTER.levels);
  assert.equal(mine.credits.book, STARTER.credits.book); assert.equal(mine.credits.license, STARTER.credits.license); assert.equal(mine.credits.starter, STARTER.id);
  assert.ok(!(await call(other)('/api/reading-fluency/passages')).json.passages.some(x => x.id === mine.id), 'only for the teacher who copied it');
  const ed = await call(teacher)(`/api/reading-fluency/passages/${mine.id}`, { method: 'PATCH', body: { text: `${STARTER.text} The end.` } });
  assert.equal(ed.status, 200);
  assert.equal(ed.json.passage.credits.edited, true, 'edited: the credit says so'); assert.equal(ed.json.passage.credits.book, STARTER.credits.book);
  assert.equal(ed.json.passage.levels, null, 'a changed text loses its level');
  // saved as a new passage from the copy: the credit goes with it
  const nw = await call(teacher)('/api/reading-fluency/passages', { body: { title: 'Mine', text: 'A shorter one. It ends here.', creditsFrom: mine.id } });
  assert.equal(nw.json.passage.credits.book, STARTER.credits.book); assert.equal(nw.json.passage.credits.edited, true);
  assert.equal((await call(teacher)('/api/reading-fluency/passages', { body: { title: 'Plain', text: 'Nothing to credit here.' } })).json.passage.credits, undefined);
  assert.equal((await call(teacher)('/api/reading-fluency/starters/nope/copy', { body: {} })).status, 404);
  await q.run('DELETE FROM reading_fluency WHERE id=?', row.id);
});

test('chat: with the flag on, the how-tos and the prompt line are there for the teacher; never for an aide', async () => {
  on(true);
  for (const k of ['reading-fluency-run', 'reading-fluency-passages', 'reading-fluency-numbers', 'reading-fluency-privacy']) {
    assert.ok((await H.tasksFor(teacher)).includes(k), k);
    const r = await H.howTo(teacher, k, { lang: 'en' });
    assert.ok(!r.error && r.steps.length >= 3, k);
  }
  assert.match((await H.howTo(teacher, 'reading-fluency-run', { lang: 'en' })).steps[0], /\[Reading fluency\]\(\/teach\/reading-fluency\)/);
  assert.ok((await CO.toolsFor({ type: 'teach' }, teacher)).find(x => x.name === 'howTo').input_schema.properties.task.enum.includes('reading-fluency-run'));
  assert.match(await CO.explainFor(teacher), /Reading fluency/);
  assert.match(CO.FLUENCY_LINE, /estimate/); assert.match(CO.FLUENCY_LINE, /no audio is ever kept or sent/);
  assert.ok(!CO.FLUENCY_LINE.includes('—'));
  assert.match(CO.FLUENCY_LINE, /starter passages/); assert.match(CO.FLUENCY_LINE, /Try next/); assert.match(CO.FLUENCY_LINE, /grouped by level/);
  assert.match((await H.howTo(teacher, 'reading-fluency-passages', { lang: 'en' })).steps.join(' '), /Make a copy[\s\S]*harder passage[\s\S]*resting/);
  assert.ok(!(await H.tasksFor(pupil)).some(k => k.startsWith('reading-fluency')), 'a student never');
});

test('deleting: an account takes its readings, passages and scale; a student leaving the class takes theirs', async () => {
  on(true);
  const t2 = await staff('Del Teacher');
  const c2 = (await S.createClass(boss, oak.id, { name: '4D', grade: '4', teacherId: t2.id })).class;
  const kid2 = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Del Kid' })).user.id);
  await S.addToClass(boss, c2.id, kid2.id);
  const p = (await RF.addPassage(t2, { title: 'D', text: PASSAGE })).passage;
  await RF.setScale(t2, 'dra');
  const r = await RF.saveReading(t2, { classId: c2.id, studentId: kid2.id, passageId: p.id, seconds: 6, transcript: heard('Sam and Pam went to camp') });
  assert.ok(r.ok);
  await deleteAccount(kid2.id, boss, { by: 'admin', parentMade: false, leaveSchools: true });
  assert.equal((await q.get('SELECT COUNT(*) n FROM reading_fluency WHERE student_id=?', kid2.id)).n, 0, 'the student\'s readings');
  await deleteAccount(t2.id, boss, { by: 'admin', parentMade: false, leaveSchools: true });
  assert.equal((await q.get('SELECT COUNT(*) n FROM reading_passages WHERE owner_id=?', t2.id)).n, 0, 'the teacher\'s passages');
  assert.equal((await q.get('SELECT COUNT(*) n FROM reading_fluency_prefs WHERE user_id=?', t2.id)).n, 0, 'the teacher\'s scale');
});
