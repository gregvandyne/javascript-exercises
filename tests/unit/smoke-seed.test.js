// The smoke test's accounts (server/services/smoke-seed.js, docs/smoke-test.md): opt-in with SMOKE_SEED=1, refused on
// production, idempotent, and the passwords never reach a log line, a progress line or the result.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const { qa } = await import('../../server/db.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const { smokeSeed, productionReason, SMOKE_SCHOOL } = await import('../../server/services/smoke-seed.js');

// Random passwords made for this run only (none is written in the file).
const pw = () => crypto.randomBytes(12).toString('base64url');
const admin = await auth.createUser({ username: 'seedadmin', password: pw(), displayName: 'Admin', role: 'admin' });
const T_PASS = pw(), S_PASS = pw();
const STAGING = { SMOKE_SEED: '1', PUBLIC_URL: 'https://oomba-staging.onrender.com', SMOKE_TEACHER_PASS: T_PASS, SMOKE_STUDENT_PASS: S_PASS,
  SMOKE_TEACHER_USER: 'smoke_teacher', SMOKE_STUDENT_USER: 'smoke_student', SMOKE_CLASS: 'Smoke Test Class' };
const schoolsNamed = async () => await qa.all('SELECT id FROM schools WHERE name=?', SMOKE_SCHOOL);

/** Run fn with every way of writing out (stdout, stderr, console) captured and logging switched on. -> [result, text] */
async function captured(fn) {
  const out = [], silent = process.env.BRB_SILENT;
  const keep = { o: process.stdout.write, e: process.stderr.write, log: console.log, warn: console.warn, error: console.error, info: console.info };
  const grab = (...a) => { out.push(a.map(String).join(' ')); return true; };
  process.env.BRB_SILENT = '0';
  process.stdout.write = grab; process.stderr.write = grab;
  console.log = console.warn = console.error = console.info = grab;
  try { const r = await fn(out); return [r, out.join('\n')]; } finally {
    process.stdout.write = keep.o; process.stderr.write = keep.e;
    Object.assign(console, { log: keep.log, warn: keep.warn, error: keep.error, info: keep.info });
    process.env.BRB_SILENT = silent;
  }
}

test('off unless SMOKE_SEED=1', async () => {
  const r = await smokeSeed(admin, { env: { ...STAGING, SMOKE_SEED: '' } });
  assert.equal(r.ok, false);
  assert.equal((await schoolsNamed()).length, 0);
  assert.equal(await auth.getUserByName('smoke_teacher'), null);
});

test('refuses on production: PUBLIC_URL https://oomba.ai or any host name with oomba.ai', async () => {
  for (const env of [
    { PUBLIC_URL: 'https://oomba.ai' }, { PUBLIC_URL: 'https://oomba.ai/' }, { PUBLIC_URL: 'https://www.oomba.ai' },
    { PUBLIC_URL: 'https://oomba-staging.onrender.com', RENDER_EXTERNAL_HOSTNAME: 'oomba.ai' },
    { PUBLIC_URL: 'https://oomba-staging.onrender.com', REDIRECT_HOSTS: 'old.example.com, app.oomba.ai' },
    { MOVED_TO_URL: 'https://oomba.ai' },
  ]) {
    const full = { ...STAGING, PUBLIC_URL: '', ...env };
    assert.ok(productionReason(full), JSON.stringify(env));
    const [r, text] = await captured(async () => await smokeSeed(admin, { env: full }));
    assert.equal(r.ok, false, JSON.stringify(env));
    assert.match(r.skipped, /production/);
    assert.match(text, /smoke seed refused/);
  }
  assert.equal((await schoolsNamed()).length, 0, 'nothing made on production');
  assert.equal(await auth.getUserByName('smoke_teacher'), null);
  assert.equal(productionReason({ PUBLIC_URL: 'https://oomba-staging.onrender.com', RENDER_EXTERNAL_HOSTNAME: 'oomba-staging.onrender.com' }), '');
  assert.equal(productionReason({}), '');
});

test('skipped without both passwords', async () => {
  for (const env of [{ SMOKE_TEACHER_PASS: '' }, { SMOKE_STUDENT_PASS: '' }]) assert.equal((await smokeSeed(admin, { env: { ...STAGING, ...env } })).ok, false);
  assert.equal((await schoolsNamed()).length, 0);
});

test('makes the school, teacher, class and student on staging; idempotent; the passwords are never written out', async () => {
  const said = [];
  const [r, text] = await captured(async () => await smokeSeed(admin, { env: STAGING, say: l => said.push(l) }));
  assert.equal(r.ok, true, r.skipped);
  assert.equal(r.school.name, SMOKE_SCHOOL);
  assert.equal(r.cls.name, 'Smoke Test Class');
  assert.equal(await S.roleIn(r.teacher, r.school.id), 'teacher');
  assert.equal(await S.roleIn(r.student, r.school.id), 'student');
  assert.equal(r.student.managed_school, r.school.id, 'the student is a school account');
  const roster = await S.roster(r.cls.id);
  assert.deepEqual(roster.map(p => [p.username, p.role]).sort(), [['smoke_student', 'student'], ['smoke_teacher', 'teacher']]);
  assert.ok(auth.verifyPassword(await auth.getUserByName('smoke_teacher'), T_PASS));
  assert.ok(auth.verifyPassword(await auth.getUserByName('smoke_student'), S_PASS));
  assert.ok(said.length >= 4, 'progress lines were said');

  // Again: the same rows, nothing new; a new password from env is applied.
  const counts = async () => ({
    schools: (await schoolsNamed()).length,
    classes: (await qa.get('SELECT COUNT(*) n FROM classrooms WHERE school_id=?', r.school.id)).n,
    users: (await qa.get('SELECT COUNT(*) n FROM users')).n,
    members: (await qa.get('SELECT COUNT(*) n FROM class_members WHERE class_id=?', r.cls.id)).n
  });
  const before = await counts();
  const T2 = pw();
  const [r2, text2] = await captured(async () => await smokeSeed(admin, { env: { ...STAGING, SMOKE_TEACHER_PASS: T2 }, say: l => said.push(l) }));
  assert.equal(r2.ok, true);
  assert.deepEqual(await counts(), before);
  assert.equal(r2.school.id, r.school.id); assert.equal(r2.cls.id, r.cls.id);
  assert.equal(r2.teacher.id, r.teacher.id); assert.equal(r2.student.id, r.student.id);
  assert.ok(auth.verifyPassword(await auth.getUserByName('smoke_teacher'), T2));
  assert.ok(!auth.verifyPassword(await auth.getUserByName('smoke_teacher'), T_PASS));

  // Never a password in a log line, a progress line or the result.
  const everything = [text, text2, ...said, JSON.stringify(r), JSON.stringify(r2)].join('\n');
  assert.match(text, /smoke seed ready/, 'logging was on while captured');
  for (const p of [T_PASS, S_PASS, T2]) assert.ok(!everything.includes(p), 'a password was written out');
});

test('defaults: smoke_teacher, smoke_student, "Smoke Test Class"', async () => {
  const env = { SMOKE_SEED: '1', SMOKE_TEACHER_PASS: T_PASS, SMOKE_STUDENT_PASS: S_PASS };
  const r = await smokeSeed(admin, { env });
  assert.equal(r.ok, true);
  assert.equal(r.teacher.username, 'smoke_teacher');
  assert.equal(r.student.username, 'smoke_student');
  assert.equal(r.cls.name, 'Smoke Test Class');
});
