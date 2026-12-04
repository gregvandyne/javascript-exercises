// The smoke test's accounts (docs/smoke-test.md): a test school, a teacher, a class and a student on a fresh staging
// database, so the post-deploy smoke test (tests/smoke/) can sign in. Opt-in and never on production:
//   - nothing happens unless SMOKE_SEED=1;
//   - it refuses when the site is production: PUBLIC_URL is https://oomba.ai, or any of the site's host names
//     (PUBLIC_URL, MOVED_TO_URL, RENDER_EXTERNAL_HOSTNAME, REDIRECT_HOSTS) contains oomba.ai;
//   - the passwords come from SMOKE_TEACHER_PASS and SMOKE_STUDENT_PASS on the server and are never logged or returned;
//     without both, nothing is made.
// Usernames: SMOKE_TEACHER_USER (default smoke_teacher) and SMOKE_STUDENT_USER (default smoke_student); the class is
// SMOKE_CLASS (default "Smoke Test Class") in the school "Smoke Test School". Idempotent: run on every start (from
// scripts/seed.js), it finds what is there, makes what is missing and resets the two passwords to the env values (like
// the demo teacher's), so changing a secret on the host is enough. It only ever touches its own school.
// Ask Oomba (the teaching companion) needs the Teacher plan rule (services/teacher-tools.js toolAccess): on staging, put
// the smoke teacher's username in MANIPULATIVES_USERS. The seeder never changes that list itself.
import { qa } from '../db.js';
import { createUser, getUserByName, setPassword } from '../auth.js';
import * as schools from './schools.js';
import { log } from './log.js';

export const SMOKE_SCHOOL = 'Smoke Test School';
export const DEFAULTS = { teacher: 'smoke_teacher', student: 'smoke_student', className: 'Smoke Test Class' };
const PROD_URL = 'https://oomba.ai';

/** Every host name the site answers to or names, from env. */
function siteHosts(env) {
  const out = [];
  for (const k of ['PUBLIC_URL', 'MOVED_TO_URL']) {
    const v = String(env[k] || '').trim();
    if (!v) continue;
    try { out.push(new URL(v).hostname); } catch { out.push(v); }
  }
  if (env.RENDER_EXTERNAL_HOSTNAME) out.push(String(env.RENDER_EXTERNAL_HOSTNAME));
  for (const h of String(env.REDIRECT_HOSTS || '').split(',')) if (h.trim()) out.push(h.trim());
  return out.map(h => h.toLowerCase());
}
/** Is this the production site? -> a reason string, or '' when it is not. */
export function productionReason(env = process.env) {
  if (String(env.PUBLIC_URL || '').trim().replace(/\/+$/, '').toLowerCase() === PROD_URL) return 'PUBLIC_URL is the production address';
  const h = siteHosts(env).find(x => x.includes('oomba.ai'));
  return h ? `the host name ${h} is production` : '';
}

/** The smoke settings from env (no passwords in the result). */
export function smokeNames(env = process.env) {
  return {
    teacher: String(env.SMOKE_TEACHER_USER || '').trim() || DEFAULTS.teacher,
    student: String(env.SMOKE_STUDENT_USER || '').trim() || DEFAULTS.student,
    className: String(env.SMOKE_CLASS || '').trim() || DEFAULTS.className,
  };
}

/**
 * Make (or find) the smoke school, teacher, class and student. by: the account recorded as making the school (the
 * platform admin). -> { ok: true, school, teacher, student, cls } or { ok: false, skipped: reason }. say: progress lines
 * (never a password).
 */
export async function smokeSeed(by, { env = process.env, say = () => {} } = {}) {
  if (env.SMOKE_SEED !== '1') return { ok: false, skipped: 'SMOKE_SEED is not 1' };
  const prod = productionReason(env);
  if (prod) {
    log('warn', 'smoke seed refused: this is the production site', { reason: prod });
    say(`Smoke seed refused: ${prod}`);
    return { ok: false, skipped: `production: ${prod}` };
  }
  const tPass = String(env.SMOKE_TEACHER_PASS || ''), sPass = String(env.SMOKE_STUDENT_PASS || '');
  if (!tPass || !sPass) {
    log('warn', 'smoke seed skipped: SMOKE_TEACHER_PASS and SMOKE_STUDENT_PASS must both be set');
    say('Smoke seed skipped: set SMOKE_TEACHER_PASS and SMOKE_STUDENT_PASS');
    return { ok: false, skipped: 'passwords missing' };
  }
  if (!by) return { ok: false, skipped: 'no admin account' };
  const names = smokeNames(env);

  let school = await qa.get('SELECT * FROM schools WHERE name=? COLLATE NOCASE AND archived_at IS NULL ORDER BY created_at LIMIT 1', SMOKE_SCHOOL);
  if (!school) {
    const r = await schools.createSchool(by, { name: SMOKE_SCHOOL });
    if (!r.ok) return { ok: false, skipped: `could not create the school (${r.code})` };
    school = r.school; say(`Created the smoke school "${school.name}"`);
  }

  let teacher = await getUserByName(names.teacher);
  if (teacher && (teacher.is_guest || teacher.account_type === 'grownup')) return { ok: false, skipped: `@${names.teacher} is not a school account` };
  if (!teacher) { teacher = await createUser({ username: names.teacher, password: tPass, displayName: 'Smoke Teacher', avatar: '🍎', color: '#2f6bff' }); say(`Created the smoke teacher @${teacher.username}`); }
  else await setPassword(teacher.id, tPass);
  const tRole = await schools.roleIn(teacher, school.id);
  if (tRole !== 'teacher' && tRole !== 'admin') {
    const r = await schools.addMember(by, school.id, teacher.id, 'teacher', { rosterName: 'Smoke Teacher' });
    if (!r.ok) return { ok: false, skipped: `could not add the teacher to the school (${r.code})` };
  }

  let cls = (await schools.classesOf(teacher.id, 'teacher')).find(c => c.school_id === school.id && c.name.toLowerCase() === names.className.toLowerCase());
  if (!cls) {
    const r = await schools.createClass(teacher, school.id, { name: names.className, grade: '4' });
    if (!r.ok) return { ok: false, skipped: `could not create the class (${r.code})` };
    say(`Created the smoke class "${names.className}"`);
    cls = (await schools.classesOf(teacher.id, 'teacher')).find(c => c.school_id === school.id && c.name.toLowerCase() === names.className.toLowerCase());
  }

  let student = await getUserByName(names.student);
  if (student && (student.is_guest || student.account_type === 'grownup')) return { ok: false, skipped: `@${names.student} is not a school account` };
  if (!student) {
    student = await createUser({ username: names.student, password: sPass, displayName: names.student, avatar: '🐙', color: '#e0457b' });
    await qa.run('UPDATE users SET managed_school=? WHERE id=?', school.id, student.id);
    say(`Created the smoke student @${student.username}`);
  } else await setPassword(student.id, sPass);
  if (!(await schools.membership(school.id, student.id))) {
    const r = await schools.addMember(teacher, school.id, student.id, 'student', { rosterName: 'Riley Smoke', grade: '4' });
    if (!r.ok) return { ok: false, skipped: `could not add the student to the school (${r.code})` };
  }
  if (cls && !(await qa.get("SELECT 1 FROM class_members WHERE class_id=? AND user_id=? AND status='active'", cls.id, student.id))) await schools.addToClass(teacher, cls.id, student.id);

  log('info', 'smoke seed ready', { school: school.id, class: cls && cls.id, teacher: teacher.username, student: student.username });
  return { ok: true, school: await schools.getSchool(school.id), teacher: await getUserByName(names.teacher), student: await getUserByName(names.student), cls };
}
