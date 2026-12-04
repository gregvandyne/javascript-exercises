// The Oomba team's automatic welcomes for grown-ups and teachers (docs/decisions.md "Automatic welcome from the Oomba
// team"): parents at their first sign-in, teachers and school staff when they become staff (or at a first sign-in as
// staff, or when a grown-up's "Set up my school" request is done), each once per person and audience, only for new
// accounts; a teacher signing up on a teacher's way never gets the kids' text; the admin's three on/off + text panels.
// The kids' welcome itself is in admin-review.test.js.
import { auth, db, PW, KID_PW, call, as, kid, grownup, fresh, q } from './_made.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteOnly } from './_backend.js';
const team = await import('../../server/services/team.js');
const S = await import('../../server/services/schools.js');

const admin = await auth.createUser({ username: `WelBoss${fresh()}`, password: PW, role: 'admin' });
const RES = { setHeader() {}, getHeader() { return undefined; }, append() {} };
const signIn = (u, opts) => auth.startSession(RES, u.id, 'test', opts);
/** The team's messages to this person (all kinds, sent or unsent), oldest first. */
const msgs = async id => await q.all('SELECT m.* FROM chat_messages m JOIN users u ON u.id=m.from_id WHERE m.to_id=? AND u.username=? ORDER BY m.created_at, m.rowid', id, auth.OFFICIAL);
const welcomes = async id => (await msgs(id)).filter(m => m.kind === 'team' && !m.sent_by && m.status === 'ok');
const KID = /Here are a few fun things to try/, PARENT = /A few things your family can try/, TEACHER = /Here's what to do first/;
const newSchool = async () => (await S.createSchool(admin, { name: `Welcome School ${fresh()}` })).school;
const grownupSignup = async (cookie = null, extra = {}) => {
  const name = `Wel${fresh()}`;
  const r = await call(cookie, '/api/grown-ups/signup', { method: 'POST', body: { username: name, password: PW, confirm: PW, adult: '1', ...extra } });
  assert.equal(r.status, 200, r.text);
  return { user: await auth.getUserByName(name), cookie: r.cookie };
};
const teacherCookie = setCookies => (setCookies.map(c => c.split(';')[0]).find(c => c.startsWith(`${auth.TEACHER_WAY}=`) && c !== `${auth.TEACHER_WAY}=`) || null);
const clean = async () => { for (const k of Object.values(team.WELCOME_KEYS)) await q.run('DELETE FROM settings WHERE key=?', k); };
test.beforeEach(clean);

test('parents: a new grown-up gets the parents\' welcome at their first sign-in, once, with their first name; they read it at /chat/OombaAcademy and see the badge on /family', async () => {
  const { user: g, cookie } = await grownupSignup();
  let w = await welcomes(g.id);
  assert.equal(w.length, 1);
  assert.match(w[0].body, new RegExp(`^Hi ${g.display_name.split(' ')[0]}! 👋\\n\\nWelcome to Oomba Academy!`));
  assert.match(w[0].body, PARENT); assert.doesNotMatch(w[0].body, KID); assert.doesNotMatch(w[0].body, TEACHER);
  assert.match(w[0].body, /Family page/); assert.match(w[0].body, /\n• Play: /); assert.doesNotMatch(w[0].body, /Number Quest|CS Quest|Cyber Defenders|course/);
  const a = await q.get("SELECT * FROM audit_log WHERE action='team.welcome' AND target=?", g.id);
  assert.equal(JSON.parse(a.details).audience, 'grownup');
  // Signing in again: no second one.
  await signIn(g); await signIn(g);
  assert.equal((await welcomes(g.id)).length, 1);
  // The badge on /family, the thread at /chat/OombaAcademy (not /chat), and a reply goes to the team.
  assert.match((await call(cookie, '/family')).text, /1 new message from the Oomba team/);
  assert.equal((await call(cookie, '/chat')).status, 404);
  const th = await call(cookie, `/chat/${auth.OFFICIAL}`);
  assert.equal(th.status, 200); assert.match(th.text, /A few things your family can try/);
  assert.equal((await team.canReply(g)).ok, true);
  assert.equal((await call(cookie, `/api/chat/${auth.OFFICIAL}`, { method: 'POST', body: { kind: 'text', body: 'Thanks Greg!' } })).status, 200);
  // The admin's thread shows it as the automatic welcome, with Unsend.
  const page = (await as(admin)(`/admin/messages/${g.username}`)).text;
  assert.match(page, /automatic welcome/); assert.match(page, /Unsend/);
  assert.equal((await team.unsendDirect(admin, w[0].id)).ok, true);
  assert.equal((await welcomes(g.id)).length, 0);
});

test('teachers: becoming a teacher or school admin sends the teachers\' welcome once (People tab, staff login card, role change); old accounts get nothing', async () => {
  const s = await newSchool();
  // An existing account added as a teacher on the People tab (the real API, as the platform admin).
  const t1 = await kid(`Teach${fresh()}`); await q.run('UPDATE users SET last_login_at=1 WHERE id=?', t1.id);   // signed in before, long ago
  const r = await as(admin)(`/api/schools/${s.id}/staff`, { method: 'POST', body: { account: 'existing', username: t1.username, rosterName: 'Ms Owl', role: 'teacher' } });
  assert.equal(r.status, 200, r.text);
  let w = await welcomes(t1.id);
  assert.equal(w.length, 1); assert.match(w[0].body, TEACHER);
  assert.match(w[0].body, /Greg@oomba\.ai/); assert.match(w[0].body, /demo or a training session/);
  assert.equal(JSON.parse((await q.get("SELECT details FROM audit_log WHERE action='team.welcome' AND target=?", t1.id)).details).audience, 'teacher');
  // Made school admin as well: still one.
  await S.updateMember(admin, s.id, t1.id, { role: 'admin' }); await S.addMember(admin, s.id, t1.id, 'admin');
  assert.equal((await welcomes(t1.id)).length, 1);
  // A staff login card (a school account made as school admin): welcomed before it ever signs in; its first sign-in adds nothing.
  const made = await S.createSchoolAccount(admin, s.id, { rosterName: 'Mr Fox', role: 'admin' });
  assert.equal((await welcomes(made.user.id)).length, 1); assert.match((await welcomes(made.user.id))[0].body, TEACHER);
  await signIn(made.user);
  assert.equal((await welcomes(made.user.id)).length, 1);
  // A student account made a teacher (role change).
  const st = await S.createSchoolAccount(admin, s.id, { rosterName: 'Sam Student', role: 'student' });
  assert.equal((await welcomes(st.user.id)).length, 0);
  await S.updateMember(admin, s.id, st.user.id, { role: 'teacher' });
  assert.equal((await welcomes(st.user.id)).length, 1); assert.match((await welcomes(st.user.id))[0].body, TEACHER);
  // Teachers read it in their chat inbox.
  const inbox = await as(t1)('/api/chat');
  assert.ok(inbox.json.threads.some(x => x.team && x.unread >= 1));
  assert.match((await as(t1)(`/chat/${auth.OFFICIAL}`)).text, /what to do first/);
  // An account made 40 days ago becoming a teacher: nothing. A platform admin: nothing.
  const old = await kid(`OldTeach${fresh()}`); await q.run('UPDATE users SET created_at=? WHERE id=?', Date.now() - 40 * 86400e3, old.id);
  await S.addMember(admin, s.id, old.id, 'teacher');
  assert.equal((await welcomes(old.id)).length, 0);
  await S.addMember(admin, s.id, admin.id, 'admin');
  assert.equal((await welcomes(admin.id)).length, 0);
});

test('teachers: a first sign-in that is already staff gets the teachers\' welcome (when it was off as they joined), never the kids\'', async () => {
  const s = await newSchool();
  await team.saveWelcome(admin, { audience: 'teacher', on: false, text: team.DEFAULT_WELCOME_TEACHER });
  const t = await kid(`Staffy${fresh()}`); await S.addMember(admin, s.id, t.id, 'teacher');
  assert.equal((await welcomes(t.id)).length, 0);
  await team.saveWelcome(admin, { audience: 'teacher', on: true, text: 'Hello {name}, teacher!' });
  await signIn(t);
  const w = await welcomes(t.id);
  assert.equal(w.length, 1); assert.equal(w[0].body, `Hello ${t.display_name.split(' ')[0]}, teacher!`);
});

test('a grown-up who later has a school set up gets both welcomes: the parents\' at sign-up, the teachers\' when their "Set up my school" request is done', async () => {
  const { user: g, cookie } = await grownupSignup();
  assert.equal((await welcomes(g.id)).length, 1);
  const sent = await call(cookie, '/api/teachers/school-request', { method: 'POST', body: { school: 'Hill Primary', role: 'teacher', email: 'me@hill.sch.uk', students: 120, country: 'UK' } });
  assert.equal(sent.status, 200, sent.text);
  assert.equal((await welcomes(g.id)).length, 1, 'not on sending the request');
  const rq = await q.get('SELECT id FROM school_requests WHERE user_id=?', g.id);
  assert.equal((await as(admin)('/api/admin/schools', { method: 'POST', body: { name: 'Hill Primary', request: rq.id } })).status, 200);
  const w = await welcomes(g.id);
  assert.equal(w.length, 2);
  assert.match(w[0].body, PARENT); assert.match(w[1].body, TEACHER);
  // Their badge counts both.
  assert.match((await call(cookie, '/family')).text, /2 new messages from the Oomba team/);
});

test('the teacher sign-up way: "I\'m a teacher" or "Set up my school" marks this browser; a kid-type sign-up then waits for the kids\' welcome and gets the teachers\' one when made staff, never the kids\'', async () => {
  // "I'm a teacher" signed out: the cookie.
  const door = await call(null, '/signup/for/teacher');
  assert.equal(door.status, 302); assert.equal(door.location, '/signup/teacher');
  const tc = teacherCookie(door.setCookies); assert.ok(tc, 'the teacher way is remembered');
  // "Set up my school" sent signed out: the same.
  const form = await call(null, '/api/teachers/school-request', { method: 'POST', body: { school: 'Lake School', role: 'leader', email: 'head@lake.org', students: 300, country: 'Ireland' } });
  assert.equal(form.status, 200, form.text); assert.ok(teacherCookie(form.setCookies));
  // "My child" doesn't.
  assert.equal(teacherCookie((await call(null, '/signup/for/kid')).setCookies), null);
  // The teacher then makes an account with the (kid) sign-up form on that browser: no kids' welcome, the cookie is used up.
  const name = `Teachy${fresh()}`;
  const su = await call(tc, '/api/auth/signup', { method: 'POST', body: { username: name, password: KID_PW } });
  assert.equal(su.status, 200, su.text);
  assert.ok(su.setCookies.some(c => c.startsWith(`${auth.TEACHER_WAY}=;`)), 'cleared');
  const t = await auth.getUserByName(name);
  assert.equal((await msgs(t.id)).length, 0);
  assert.equal((await q.get("SELECT state FROM team_welcomes WHERE user_id=? AND audience='kid'", t.id)).state, 'wait');
  await signIn(t);   // signing in again within the wait: still nothing
  assert.equal((await msgs(t.id)).length, 0);
  // Their school adds them as a teacher: the teachers' welcome only, and the kids' one never comes.
  const s = await newSchool(); await S.addMember(admin, s.id, t.id, 'teacher');
  let w = await welcomes(t.id); assert.equal(w.length, 1); assert.match(w[0].body, TEACHER);
  await q.run("UPDATE team_welcomes SET at=? WHERE user_id=? AND audience='kid'", Date.now() - 10 * 86400e3, t.id);
  await signIn(t);
  assert.ok((await msgs(t.id)).every(m => !KID.test(m.body)));
  assert.equal((await q.get("SELECT state FROM team_welcomes WHERE user_id=? AND audience='kid'", t.id)).state, 'skipped');
  // Someone who came that way but turned out to be a kid: the kids' welcome at a sign-in after the wait.
  const name2 = `Maybe${fresh()}`;
  assert.equal((await call(tc, '/api/auth/signup', { method: 'POST', body: { username: name2, password: KID_PW } })).status, 200);
  const k = await auth.getUserByName(name2);
  assert.equal((await msgs(k.id)).length, 0);
  await q.run("UPDATE team_welcomes SET at=? WHERE user_id=? AND audience='kid'", Date.now() - (team.TEACHER_WAIT_DAYS + 1) * 86400e3, k.id);
  await signIn(k);
  assert.equal((await welcomes(k.id)).length, 1); assert.match((await welcomes(k.id))[0].body, KID);
});

test('a teacher whose account got the kids\' welcome before becoming staff: it is taken back (audited) and the teachers\' one goes', async () => {
  const t = await kid(`Late${fresh()}`); await signIn(t);
  const kw = await welcomes(t.id); assert.equal(kw.length, 1); assert.match(kw[0].body, KID);
  const s = await newSchool(); await S.addMember(admin, s.id, t.id, 'admin');
  const w = await welcomes(t.id);
  assert.equal(w.length, 1); assert.match(w[0].body, TEACHER);
  assert.equal((await q.get('SELECT status FROM chat_messages WHERE id=?', kw[0].id)).status, 'unsent');
  assert.ok(await q.get("SELECT 1 FROM audit_log WHERE action='team.welcome.withdraw' AND target=?", t.id));
  // A kid who wrote back keeps it (the conversation stays as it was).
  const t2 = await kid(`Wrote${fresh()}`); await signIn(t2);
  assert.equal((await team.reply(await auth.getUser(t2.id), { kind: 'text', body: 'Hi Greg' })).ok, true);
  await S.addMember(admin, s.id, t2.id, 'teacher');
  const w2 = await welcomes(t2.id); assert.equal(w2.length, 2); assert.match(w2[0].body, KID); assert.match(w2[1].body, TEACHER);
});

test('grown-ups on a teacher\'s way get the teachers\' welcome instead of the parents\' (the teacher door, or "Host a game" from /teachers/live)', async () => {
  const door = await call(null, '/signup/for/teacher');
  const { user: g1 } = await grownupSignup(teacherCookie(door.setCookies));
  assert.equal((await welcomes(g1.id)).length, 1); assert.match((await welcomes(g1.id))[0].body, TEACHER);
  const { user: g2 } = await grownupSignup(null, { next: '/live' });
  assert.equal((await welcomes(g2.id)).length, 1); assert.match((await welcomes(g2.id))[0].body, TEACHER);
  // An old grown-up's first sign-in: nothing.
  const old = await grownup(); await q.run('UPDATE users SET created_at=? WHERE id=?', Date.now() - 40 * 86400e3, old.id);
  await signIn(old);
  assert.equal((await msgs(old.id)).length, 0);
});

test('admin: three panels, each with its own on/off and text (line breaks kept); the kids\' storage is unchanged; admin-only', async () => {
  const page = (await as(admin)('/admin?tab=messages')).text;
  for (const h of ['Welcome message for new kids', 'Welcome message for new parents', 'Welcome message for new teachers and school staff']) assert.ok(page.includes(h), h);
  for (const a of ['kid', 'grownup', 'teacher']) assert.match(page, new RegExp(`name="audience" value="${a}"`));
  assert.match(page, /Send it to new parents/); assert.match(page, /Send it to new teachers and school staff/);
  assert.ok(page.includes('Greg@oomba.ai'), 'the teachers\' default text is shown');
  // Save each one.
  const save = (body, u = admin) => as(u)('/api/admin/team/welcome', { method: 'POST', body });
  assert.equal((await save({ audience: 'grownup', on: '1', text: 'Hi {name}!\n\nParents line.' })).status, 200);
  assert.equal((await save({ audience: 'teacher', text: 'Teachers line.' })).status, 200);
  assert.equal((await save({ on: '1', text: 'Kids line.' })).status, 200);   // no audience: the kids' (as before)
  assert.deepEqual(JSON.parse((await q.get("SELECT value FROM settings WHERE key='team.welcome'")).value), { on: true, text: 'Kids line.' });
  assert.equal((await team.welcomeSettings('grownup')).text, 'Hi {name}!\n\nParents line.');
  assert.equal((await team.welcomeSettings('teacher')).on, false);
  assert.ok(await q.get("SELECT 1 FROM audit_log WHERE action='admin.team.welcome' AND target='team.welcome.grownup'"));
  assert.equal((await save({ audience: 'nobody', on: '1', text: 'x' })).status, 400);
  // Off means off; the parents' text with {name} and its blank line.
  const { user: g } = await grownupSignup();
  assert.equal((await welcomes(g.id))[0].body, `Hi ${g.display_name.split(' ')[0]}!\n\nParents line.`);
  const s = await newSchool(); const t = await kid(`Offy${fresh()}`); await S.addMember(admin, s.id, t.id, 'teacher');
  assert.equal((await welcomes(t.id)).length, 0);
  // Not for anyone else.
  const someone = await grownup();
  assert.equal((await save({ audience: 'teacher', on: '1', text: 'x' }, someone)).status, 404);
  assert.equal((await save({ audience: 'teacher', on: '1', text: 'x' }, await kid())).status, 404);
  assert.equal((await team.welcomeSettings('teacher')).text, 'Teachers line.');
});

test('the backfill: kids welcomed before this change (audit team.welcome) are not welcomed again', sqliteOnly('replays a SQLite migration'), async () => {
  const k = await kid(`Back${fresh()}`);
  await q.run("INSERT INTO audit_log(id, actor_id, action, target, details, created_at) VALUES ('wb1', NULL, 'team.welcome', ?, ?, ?)", k.id, JSON.stringify({ message: 'm-old', child: true }), Date.now());
  const sql = db.MIGRATIONS.find(m => m[0] === '0057_team_welcomes')[1];
  db.db.exec(sql);
  assert.deepEqual({ ...(await q.get("SELECT state, message_id FROM team_welcomes WHERE user_id=? AND audience='kid'", k.id)) }, { state: 'sent', message_id: 'm-old' });
  await signIn(k);
  assert.equal((await msgs(k.id)).length, 0);
});

test('welcome refresh (Nov 2026): each default text matches the product today, fits a team message, and the teacher who sets up their own school is greeted by name', async () => {
  for (const [a, text] of Object.entries(team.DEFAULT_WELCOMES)) {
    assert.ok(text.replace('{name}', 'Ms Alexandra').length <= team.MAX_TEAM_LEN, `${a}: fits a team message`);
    assert.doesNotMatch(text, /—|Cuisenaire|Jeopardy|Miro|\bPro\b|\$\s?\d|price|upgrade|course/i, `${a}: house style`);
  }
  const kidText = team.DEFAULT_WELCOMES.kid;
  // Kids are never sold to, and nothing suggests chatting with other players.
  assert.doesNotMatch(kidText, /plan|buy|pay|free|friend|chat/i); assert.match(kidText, /Play: [\s\S]*Read: [\s\S]*Build: /); assert.match(kidText, /My desk/);
  // Students' own bars (2 Dec 2026): Home, Study tools and Me; no Learn, Read or Build tab to send them to.
  assert.match(kidText, /Home[\s\S]*Study tools and tap Build an activity/); assert.doesNotMatch(kidText, /tap (Learn|Build)\b(?! an)|\bgames?\b/i);
  assert.match(team.DEFAULT_WELCOMES.grownup, /oomba\.ai\/safety/); assert.match(team.DEFAULT_WELCOMES.grownup, /Family page/); assert.doesNotMatch(team.DEFAULT_WELCOMES.grownup, /plan/i);
  const tt = team.DEFAULT_WELCOMES.teacher;
  assert.match(tt, /Make a class[\s\S]*Open the Hub[\s\S]*Hand out an activity, a lesson plan or a worksheet[\s\S]*Start a live activity from the Hub[\s\S]*Try a manipulative[\s\S]*Start with my class/);
  // The chat only as part of the Teacher plan (CLAUDE.md); activity, lesson plan, worksheet; the Class screen by its name.
  assert.match(tt, /The Hub, the Manipulatives, Figures and the Class screen are free for every teacher\. The Oomba chat, which plans your day and makes worksheets with you, is part of the Teacher plan\./);
  assert.doesNotMatch(tt, /\bgames?\b|\blessons?\b(?! plan)|Classroom Dashboard|Live (tab|page)/i);
  assert.match(tt, /Greg@oomba\.ai/); assert.match(tt, /demo or a training session/);
  // Their own school: the name they typed is in place before the teachers' welcome goes ("Hi Ms Rivera!", not the username).
  const u = await auth.createUser({ username: `RivT${fresh()}`, password: PW });
  await q.run("UPDATE users SET signup_as='teacher' WHERE id=?", u.id);
  assert.equal((await S.setUpOwnSchool(await auth.getUser(u.id), { name: 'Ms Rivera', school: `Maple ${fresh()}` })).ok, true);
  const w = await welcomes(u.id); assert.equal(w.length, 1); assert.match(w[0].body, /^Hi Ms Rivera! 👋/); assert.match(w[0].body, TEACHER);
});

test('a saved default follows the new one (2 Dec 2026): the first kids\' text saved by a Save gives way to today\'s; the admin\'s own words stay; Use the default text', async () => {
  // The kids' text of 8 Nov, as the Team inbox's Save stored it (a student got it on 2 Dec).
  const OLD_KID = "Hi {name}! 👋\n\nWelcome to Oomba Academy! I'm Greg from the Oomba team, and I wanted to say hi.\n\nHere are a few fun things to try:\n• Play: lots of free games, from math racing to geography and chess.\n• Build: tap Build, tell the AI your game idea, and it makes it for you to play and share with friends.\n• Learn: try a course like Number Quest (math), CS Quest (coding) or Cyber Defenders (staying safe online).\n\nGot a question, or something that felt confusing? Just write back here. I read every message!\n\nGreg & the Oomba team";
  await q.run("INSERT INTO settings(key, value) VALUES ('team.welcome', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify({ on: true, text: OLD_KID.replace(/\n/g, '\r\n') }));
  let s = await team.welcomeSettings('kid');
  assert.equal(s.on, true); assert.equal(s.custom, false); assert.equal(s.text, team.DEFAULT_WELCOME);
  const k = await kid(`Fresh${fresh()}`); await signIn(k);
  const w = await welcomes(k.id); assert.equal(w.length, 1);
  assert.doesNotMatch(w[0].body, /Number Quest|CS Quest|Cyber Defenders|math racing|game/); assert.match(w[0].body, /Study tools/);
  // Saving the default (switching it off and on) stores no text, so the next default reaches it too.
  const save = body => as(admin)('/api/admin/team/welcome', { method: 'POST', body });
  assert.equal((await save({ audience: 'teacher', text: team.DEFAULT_WELCOME_TEACHER })).status, 200);
  assert.deepEqual(JSON.parse((await q.get("SELECT value FROM settings WHERE key='team.welcome.teacher'")).value), { on: false });
  let page = (await as(admin)('/admin?tab=messages')).text;
  assert.match(page, /data-wel-text="default"/); assert.doesNotMatch(page, /Use the default text/);
  // The admin's own words are kept, marked as theirs, with Use the default text.
  assert.equal((await save({ audience: 'grownup', on: '1', text: 'Hi {name}! My own words.' })).status, 200);
  s = await team.welcomeSettings('grownup'); assert.equal(s.custom, true); assert.equal(s.text, 'Hi {name}! My own words.');
  page = (await as(admin)('/admin?tab=messages')).text;
  assert.match(page, /data-wel-text="custom"/); assert.match(page, /Use the default text/);
  assert.equal((await save({ audience: 'grownup', on: '1', reset: '1' })).status, 200);
  s = await team.welcomeSettings('grownup'); assert.equal(s.custom, false); assert.equal(s.on, true); assert.equal(s.text, team.DEFAULT_WELCOME_GROWNUP);
});
