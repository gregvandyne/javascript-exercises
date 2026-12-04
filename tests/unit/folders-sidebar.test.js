// The folder sidebar on Build and the class page's Games tab (docs/decisions.md "Folders in a sidebar, on Build and the
// class page"): the same left column on both pages for a teacher, the picked item in the address, the right side alone
// for public/js/shelf.js (X-Shelf), the old folder page redirecting, colleagues' folders read-only, "Assign all", and
// for students and kids only their own folders (no Assign, sharing or colleagues' folders). The browser side is tests/unit/folders-sidebar-browser.test.js.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { qa } = await import('../../server/db.js');
const { createUser, startSession } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const F = await import('../../server/services/game-folders.js');
const games = await import('../../server/services/games.js');
const { createApp } = await import('../../server/app.js');
const { deicon } = await import('../support/deicon.js');  // icons read back as the emoji they stand for

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const as = who => async (path, { method = 'GET', body, headers = {} } = {}) => {
  const h = { cookie: await cookieFor(who.id), ...headers }; if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const raw = await r.text(), text = deicon(raw); let json = null; try { json = JSON.parse(raw, (k, v) => typeof v === 'string' ? deicon(v) : v); } catch { /* html */ }
  return { status: r.status, text, json, location: r.headers.get('location'), vary: r.headers.get('vary') || '' };
};
const shelfOnly = { 'X-Shelf': '1' };

const boss = await createUser({ username: 'ShelfHttpBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Oak Shelf' })).school;
const head = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Head', role: 'admin' })).user;
const ana = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Ana Teacher', role: 'teacher' })).user;
const ben = (await S.createSchoolAccount(head, oak.id, { rosterName: 'Ben Teacher', role: 'teacher' })).user;
const cls = (await S.createClass(ana, oak.id, { name: 'Ana 5C' })).class;
const kid = (await S.createSchoolAccount(ana, oak.id, { rosterName: 'Kid' })).user; await S.addToClass(ana, cls.id, kid.id);
const homeKid = await createUser({ username: 'ShelfHomeKid', password: 'secret123' });
async function made(owner, { title = 'G', seed = false } = {}) {
  const g = await games.createGame(owner.id, { title });
  const v = await games.addVersion(g.id, '<title>x</title><p>x</p><script>1</script>', { createdBy: owner.id, safetyStatus: 'pass' });
  await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v.id, g.id);
  if (seed) await qa.run("UPDATE games SET source='seed' WHERE id=?", g.id);
  return await games.getGame(g.id);
}
const o1 = await made(boss, { title: 'Sum Sprint', seed: true }), o2 = await made(boss, { title: 'Map Hop', seed: true }), o3 = await made(boss, { title: 'Word Owl', seed: true });
const anaGame = await made(ana, { title: 'Ana Maze' });
const fun = (await F.createFolder(ana, 'Fun Games')).folder; await F.addGame(ana, fun.id, o1.id); await F.addGame(ana, fun.id, o2.id);
const spare = (await F.createFolder(ana, 'Spare')).folder;
const benF = (await F.createFolder(ben, 'Grade 4 math')).folder; await F.addGame(ben, benF.id, o3.id); await F.addGame(ben, benF.id, o1.id);
const benPrivate = (await F.createFolder(ben, 'Ben private')).folder; await F.addGame(ben, benPrivate.id, o2.id);
await F.shareFolder(ben, benF.id, oak.id);

test('the sidebar renders for a teacher on Build and on the class page, the same items in the same markup', async () => {
  const build = await as(ana)('/tools?view=library');
  assert.equal(build.status, 200); assert.match(build.vary, /X-Shelf/i);
  assert.match(build.text, /<div class="shelf" data-shelf>/);
  assert.match(build.text, /<a class="btn btn-primary shelf-go" href="\/build\/new" id="newgame">/, 'New game');
  // No All my lessons for a teacher (the owner, 29 Nov: "that is what clicking into my library does now"; docs/decisions.md
  // "My library: no All my lessons row, drag into collections (29 Nov)"): My library is picked, and is Build's list.
  assert.match(build.text, /data-shelf-key="mylib" aria-current="true">[^]*?My library<\/span>/, 'My library, picked');
  assert.doesNotMatch(build.text, /data-shelf-key="all"|All my lessons|All my activities/);
  assert.match(build.text, new RegExp(`href="/tools\\?folder=${fun.id}" data-shelf-key="f-${fun.id}"`));
  assert.match(build.text, /Shared by colleagues/); assert.match(build.text, new RegExp(`href="/tools\\?folder=${benF.id}"`));
  assert.doesNotMatch(build.text, /Ben private/, "a colleague's folder that isn't shared");
  assert.match(build.text, /data-tools-tab="library" aria-current="page"/, 'Teaching tools\' My library tab (docs/decisions.md "Teaching tools holds Build and My library")');
  assert.match(build.text, /data-reorder="\/api\/game-folders\/order"/, 'folders can be dragged into order');
  assert.match(build.text, /<script type="module" src="\/js\/shelf\.js/);
  // My library: one's own game with ⋯ (Open, Edit, Rename, Delete).
  assert.match(build.text, new RegExp(`<li class="ml-row" data-id="${anaGame.id}" data-kind="game"`)); assert.match(build.text, /data-rename/); assert.match(build.text, new RegExp(`data-api="/api/studio/${anaGame.id}/delete"`));
  assert.match(build.text, new RegExp(`href="/studio/${anaGame.id}"`), 'Edit');
  const klass = await as(ana)(`/class/${cls.id}`);
  assert.equal(klass.status, 200);
  assert.match(klass.text, /<div class="shelf shelf-class" data-shelf id="lessons">/);
  assert.match(klass.text, /id="cl-newgame">[^]*?Build new activity/);
  for (const w of ['Assigned to Ana 5C', 'Find Oomba activities', 'My folders', 'New folder', 'Shared by colleagues', 'Activities students shared']) assert.ok(klass.text.includes(w), w);
  assert.match(klass.text, new RegExp(`href="/class/${cls.id}\\?folder=${fun.id}"`)); assert.match(klass.text, new RegExp(`href="/class/${cls.id}\\?view=students"`));
  // Nothing assigned yet: the first folder is picked, with Assign to the class and Assign all.
  assert.match(klass.text, new RegExp(`data-shelf-key="f-${fun.id}" aria-current="true"`));
  assert.match(klass.text, /Assign to Ana 5C/); assert.match(klass.text, /Assign all 2/);
  // The other tabs are unchanged.
  for (const tab of ['students', 'settings']) assert.doesNotMatch((await as(ana)(`/class/${cls.id}?tab=${tab}`)).text, /data-shelf/, tab);
});

test('picking: ?folder= and ?view= in the address; X-Shelf answers the right side alone as JSON', async () => {
  const r = await as(ana)(`/tools?folder=${fun.id}`, { headers: shelfOnly });
  assert.equal(r.status, 200); assert.equal(r.json.key, `f-${fun.id}`); assert.equal(r.json.href, `/tools?folder=${fun.id}`);
  assert.match(r.json.html, /<h2 id="shelf-h" tabindex="-1" dir="auto">Fun Games<\/h2>/); assert.match(r.json.html, /Sum Sprint/); assert.match(r.json.html, /Map Hop/);
  assert.doesNotMatch(r.json.html, /shelf-side|<html/, 'only the right side');
  // The old All my lessons address: My library's Games (a bookmark, or the sidebar's fetch, which follows it).
  const all = await as(ana)('/tools?view=all', { headers: shelfOnly });
  assert.equal(all.status, 302); assert.equal(all.location, '/tools?view=library&type=games');
  const lib = await as(ana)(all.location, { headers: shelfOnly });
  assert.equal(lib.json.key, 'mylib'); assert.equal(lib.json.href, '/tools?view=library&type=games'); assert.match(lib.json.html, /Ana Maze/);
  const students = await as(ana)(`/class/${cls.id}?view=students`, { headers: shelfOnly });
  assert.equal(students.json.key, 'students'); assert.match(students.json.html, /Activities students shared/);
  // A folder that is not yours and not shared with you: never shown (the default instead).
  const theirs = await as(ana)(`/tools?folder=${benPrivate.id}`, { headers: shelfOnly });
  assert.equal(theirs.json.key, 'mylib'); assert.doesNotMatch(theirs.json.html, /Ben private/);
});

test('the old folder page redirects to Build with the folder picked; one you cannot open is still not found', async () => {
  const r = await as(ana)(`/build/folders/${fun.id}`);
  assert.equal(r.status, 302); assert.equal(r.location, `/tools?folder=${fun.id}`);
  assert.equal((await as(ana)(`/build/folders/${benF.id}`)).location, `/tools?folder=${benF.id}`, 'shared with you');
  assert.equal((await as(ana)(`/build/folders/${benPrivate.id}`)).status, 404);
  assert.equal((await as(ana)('/build/folders/nope')).status, 404);
  // New folders and copies open in the sidebar of the page they were made on.
  const made1 = await as(ana)('/api/game-folders', { method: 'POST', body: { name: 'From Build' } });
  assert.match(made1.json.redirect, /^\/tools\?folder=/);
  const made2 = await as(ana)('/api/game-folders', { method: 'POST', body: { name: 'From the class', classId: cls.id } });
  assert.match(made2.json.redirect, new RegExp(`^/class/${cls.id}\\?folder=`));
  const sneaky = await as(ben)('/api/game-folders', { method: 'POST', body: { name: 'Not his class', classId: cls.id } });
  assert.match(sneaky.json.redirect, /^\/tools\?folder=/, 'only back to a class you manage');
  const gone = await as(ana)(`/api/game-folders/${(await F.foldersOf(ana.id)).find(f => f.name === 'From the class').id}/delete`, { method: 'POST', body: { classId: cls.id } });
  assert.equal(gone.json.redirect, `/class/${cls.id}`);
});

test("a colleague's shared folder is read-only: no menu, no Remove, no reorder; every change refused", async () => {
  const r = await as(ana)(`/tools?folder=${benF.id}`, { headers: shelfOnly });
  assert.equal(r.json.key, `f-${benF.id}`);
  assert.match(r.json.html, /Copy to my folders/); assert.match(r.json.html, /by Ben Teacher · Shared with Oak Shelf/);
  assert.match(r.json.html, /Word Owl/);
  assert.doesNotMatch(r.json.html, /Remove from folder|data-reorder|data-grip|Rename|Stop sharing|Delete folder|\/api\/game-folders\/[^/"]+\/(delete|up|down|share|order)"/);
  assert.match(r.json.html, new RegExp(`href="/build/save\\?id=${o3.id}">📁 Save to folder`), 'save a game to your own folder');
  for (const [path, body] of [[`/api/game-folders/${benF.id}`, { name: 'Mine now' }], [`/api/game-folders/${benF.id}/delete`, {}], [`/api/game-folders/${benF.id}/games`, { gameId: o2.id }],
    [`/api/game-folders/${benF.id}/games/${o3.id}/delete`, {}], [`/api/game-folders/${benF.id}/order`, { ids: [o1.id, o3.id] }], [`/api/game-folders/${benF.id}/share`, { schoolId: '' }], [`/api/game-folders/${benF.id}/up`, {}]]) {
    assert.equal((await as(ana)(path, { method: 'POST', body })).status, 404, path);
  }
  assert.equal((await F.getFolder(benF.id)).name, 'Grade 4 math'); assert.equal((await F.gamesIn(ben, benF.id)).length, 2);
  // On the class page: Assign to the class from it, and Copy comes back to the class.
  const k = await as(ana)(`/class/${cls.id}?folder=${benF.id}`, { headers: shelfOnly });
  assert.match(k.json.html, /Assign to Ana 5C/); assert.match(k.json.html, /name="classId" value="[^"]+"><button class="btn btn-primary" type="submit">📁 Copy to my folders/);
});

test('Assign all: each game the class can play, once; skips what it has; back on Assigned', async () => {
  assert.ok((await F.assignGame(ana, cls.id, o1.id)).ok);
  const r = await as(ana)('/api/teach/assign-folder', { method: 'POST', body: { folderId: fun.id, classId: cls.id, dueAt: '2030-02-01' } });
  assert.equal(r.status, 200); assert.equal(r.json.toast, '1 activity assigned to Ana 5C · 1 skipped'); assert.equal(r.json.redirect, `/class/${cls.id}?view=assigned`);
  assert.ok(await F.assignmentOf(cls.id, o2.id));
  const again = await as(ana)('/api/teach/assign-folder', { method: 'POST', body: { folderId: fun.id, classId: cls.id } });
  assert.equal(again.status, 400); assert.match(again.json.error, /Nothing new to assign/);
  assert.equal((await as(ana)('/api/teach/assign-folder', { method: 'POST', body: { folderId: benPrivate.id, classId: cls.id } })).status, 404, "not a folder you can open");
  assert.equal((await as(ben)('/api/teach/assign-folder', { method: 'POST', body: { folderId: benF.id, classId: cls.id } })).status, 404, "not a class you manage");
  assert.equal((await as(kid)('/api/teach/assign-folder', { method: 'POST', body: { folderId: fun.id, classId: cls.id } })).status, 404, 'never a student');
  // Assigning one from a folder comes back to that folder.
  const one = await as(ana)('/api/teach/assign-game', { method: 'POST', body: { gameId: o3.id, classId: cls.id, folder: benF.id } });
  assert.equal(one.json.redirect, `/class/${cls.id}?folder=${benF.id}`);
  // With assignments, the class page opens on them, with their due dates and existing actions.
  const page = await as(ana)(`/class/${cls.id}`);
  assert.match(page.text, /data-shelf-key="assigned" aria-current="true"/);
  assert.match(page.text, /<h2 id="shelf-h" tabindex="-1" dir="auto">Assigned to Ana 5C<\/h2><p class="small muted">3 items<\/p>/);
  assert.match(page.text, /Due /); assert.match(page.text, /Remove from class/); assert.match(page.text, /📊 Scores/);
  // In a folder, a game already in the class says so.
  assert.match((await as(ana)(`/class/${cls.id}?folder=${fun.id}`)).text, /✅ Assigned/);
});

test("students and kids: never a teacher's folders or Assign; on Build their own folders as before, with no assign, share or colleagues", async () => {
  // The class page: the student view, whatever is asked for.
  const page = await as(kid)(`/class/${cls.id}?folder=${fun.id}`, { headers: shelfOnly });
  assert.equal(page.status, 200); assert.equal(page.json, null, 'the student page, not a shelf answer');
  assert.doesNotMatch(page.text, /data-shelf|Fun Games|My folders|Assign to|assign-folder|game-folders/);
  for (const who of [kid, homeKid]) {
    const own = (await F.createFolder(who, `${who.username} picks`)).folder, other = (await F.createFolder(who, `${who.username} more`)).folder;
    const mineGame = await made(who, { title: `${who.username} game` });
    assert.ok((await F.addGame(who, own.id, o1.id)).ok); assert.ok((await F.addGame(who, own.id, mineGame.id)).ok);
    const b = await as(who)('/study/mine');
    assert.equal(b.status, 200); assert.match(b.text, /id="newgame"/);
    assert.match(b.text, /All my activities/); assert.match(b.text, /My folders/); assert.match(b.text, /New folder/);
    assert.match(b.text, new RegExp(`href="/study/mine\\?folder=${own.id}"`)); assert.match(b.text, /data-reorder="\/api\/game-folders\/order"/, 'drag to reorder');
    assert.match(b.text, new RegExp(`href="/build/save\\?id=${mineGame.id}">📁 Save to folder`));
    assert.doesNotMatch(b.text, /Fun Games|Shared by colleagues|Grade 4 math|\/teach\/assign|Find Oomba activities/, "no teacher's folders, no colleagues, no Assign, no Find Oomba activities on All");
    // Their own folder: its games, Remove from folder, Save to another folder, drag; still no assign or share.
    const f = await as(who)(`/study/mine?folder=${own.id}`, { headers: shelfOnly });
    assert.equal(f.json.key, `f-${own.id}`); assert.match(f.json.html, /Sum Sprint/);
    assert.match(f.json.html, new RegExp(`/api/game-folders/${own.id}/games/${o1.id}/delete`)); assert.match(f.json.html, /Save to another folder/);
    assert.match(f.json.html, new RegExp(`data-reorder="/api/game-folders/${own.id}/order"`)); assert.match(f.json.html, /Find Oomba activities/, 'as on the old folder page');
    assert.doesNotMatch(f.json.html, /\/teach\/assign|assign-folder|Assign|\/share"|Share with|Stop sharing/);
    assert.equal((await as(who)(`/build/folders/${own.id}`)).location, `/build?folder=${own.id}`, 'the old folder address: Build, which is My activities');
    // A teacher's folder stays out of reach, by address or API.
    assert.doesNotMatch((await as(who)(`/study/mine?folder=${fun.id}`)).text, /Fun Games/);
    assert.equal((await as(who)(`/build/folders/${fun.id}`)).status, 404);
    assert.equal((await as(who)(`/build/folders/${benF.id}`)).status, 404, "a colleague's shared folder is staff only");
    assert.equal((await as(who)(`/api/game-folders/${own.id}/share`, { method: 'POST', body: { schoolId: oak.id } })).status, 404, 'no school to share with');
    assert.equal((await as(who)('/api/teach/assign-folder', { method: 'POST', body: { folderId: own.id, classId: cls.id } })).status, 404);
    assert.ok((await as(who)(`/api/game-folders/order`, { method: 'POST', body: { ids: [other.id, own.id] } })).json.ok);
    assert.deepEqual((await F.foldersOf(who.id)).map(x => x.id), [other.id, own.id]);
  }
});

test('Find Oomba activities opens on the right of the class page: the side item, one strip of filters, and the games', async () => {
  // Two official Learn games (owned by Oomba Academy, on the learn shelf, with a subject and grades in learn.js).
  const off = (await qa.get("SELECT * FROM users WHERE username='OombaAcademy'")) || (await createUser({ username: 'OombaAcademy', password: 'secret123', role: 'admin' }));
  const official = async (slug, title) => { const g = await made(off, { title, seed: true }); await qa.run("UPDATE games SET slug=?, shelf='learn', status='published', visibility='public' WHERE id=?", slug, g.id); return await games.getGame(g.id); };
  const sum = await official('sum-racer', 'Sum Racer'), trail = await official('word-trail', 'Word Trail');
  const page = (await as(ana)(`/class/${cls.id}?view=oomba`)).text;
  assert.match(page, new RegExp(`<a class="shelf-item is-on" href="/class/${cls.id}\\?view=oomba" data-shelf-key="oomba" aria-current="true">`), 'the side item, picked');
  assert.match(page, /<h2 id="shelf-h" tabindex="-1">🦉 Oomba activities<\/h2>/);
  assert.match(page, /<form class="oomba-bar" method="get"/); assert.match(page, /placeholder="Search Oomba activities"/); assert.match(page, /data-oomba-grade/);
  assert.doesNotMatch(page.slice(page.indexOf('id="shelf-main"')), /e\.g\. 3\.OA|How you play/, 'no standard box or "How you play" row');
  assert.match(page, new RegExp(`data-id="${sum.id}"`)); assert.match(page, new RegExp(`data-id="${trail.id}"`));
  // The shelf's own reply (what public/js/shelf.js swaps in), filtered by subject, grade and search.
  const part = async qs => (await as(ana)(`/class/${cls.id}?view=oomba${qs}`, { headers: shelfOnly })).json;
  let r = await part('&subject=math');
  assert.equal(r.key, 'oomba'); assert.equal(r.href, `/class/${cls.id}?view=oomba&subject=math`);
  assert.match(r.html, new RegExp(`data-id="${sum.id}"`)); assert.doesNotMatch(r.html, new RegExp(`data-id="${trail.id}"`));
  r = await part('&grade=7'); assert.doesNotMatch(r.html, new RegExp(`data-id="${sum.id}"`), 'Sum Racer is grades 1–5');
  r = await part('&q=trail'); assert.match(r.html, new RegExp(`data-id="${trail.id}"`)); assert.doesNotMatch(r.html, new RegExp(`data-id="${sum.id}"`));
  assert.match(r.html, /Assign to Ana 5C/); assert.match(r.html, new RegExp(`/build/save\\?id=${trail.id}`));
  // Not for students or another teacher's class page.
  assert.doesNotMatch((await as(kid)(`/class/${cls.id}?view=oomba`)).text, /class="oomba-bar"/);
  assert.notEqual((await as(ben)(`/class/${cls.id}?view=oomba`, { headers: shelfOnly })).json?.key, 'oomba');
});
