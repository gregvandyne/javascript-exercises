// A school with a teacher, a class of students and a Story Library book assigned (tests/unit/library-*.test.js and
// the screenshots). Call after the database is set up (tests/unit/_setup.js) and the site is seeded.
import * as auth from '../../server/auth.js';
import * as S from '../../server/services/schools.js';
import * as LIB from '../../server/services/library.js';

export async function librarySeed(
  { names = ['Ava Lopez', 'Leo Chen', 'Mia Brown', 'Noah Kim', 'Zoe Park'], book = 'sw-0001' } = {}
) {
  const boss = await auth.createUser({ username: `LibBoss${Math.random().toString(36).slice(2, 7)}`, password: 'secret123', role: 'admin' });
  const school = (await S.createSchool(boss, { name: 'Maple Elementary' })).school;
  const head = (await S.createSchoolAccount(boss, school.id, { rosterName: 'Head', role: 'admin' })).user;
  const teacher = (await S.createSchoolAccount(head, school.id, { rosterName: 'Ms Rivera', role: 'teacher' })).user;
  const cls = (await S.createClass(teacher, school.id, { name: '2nd grade · Room 4' })).class;
  const kids = await Promise.all(
    names.map(async n => { const k = (await S.createSchoolAccount(teacher, school.id, { rosterName: n })).user; await S.addToClass(teacher, cls.id, k.id); return k; })
  );
  const outsider = await auth.createUser({ username: `Outsider${Math.random().toString(36).slice(2, 7)}`, password: 'secret123' });
  const assigned = book ? await LIB.assignStory(teacher, cls.id, book, {}) : null;
  return { boss, school, head, teacher, cls, kids, outsider, assigned };
}
/** A session cookie "name=value" for a user (to open pages as them). */
export async function cookieOf(id) { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; }
