// My library: no All my lessons row, drag into collections (docs/decisions.md, 29 Nov). The owner: "Can we also get rid
// of the all my lessons folder since that is what clicking into my library does now" and "allow dragging and dropping
// lessons/activities into folders here". Over HTTP: the old All my lessons address redirects to My library's Games (on
// the class page and on a teacher's Build; kids keep All my games), the rows say what they are for the drag (kind, id),
// only one's own collections are drop targets, a drop uses the collections' add endpoint with that kind and id (every
// kind), a shared collection refuses it, Undo takes it out, and "+ New collection" makes one holding it.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { createApp } = await import('../../server/app.js');
const { qa } = await import('../../server/db.js');
const F = await import('../../server/services/game-folders.js');
const auth = await import('../../server/auth.js');
const { libraryWorld, cookieOf } = await import('../support/my-library-seed.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const as = who => async (path, { method = 'GET', body, headers = {} } = {}) => {
  const h = { cookie: await cookieOf(who.id), ...headers }; if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(base + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* html */ }
  return { status: r.status, text, json, location: r.headers.get('location') };
};

const w = await libraryWorld();
const math = (await F.createFolder(w.ana, 'Math')).folder;
const benShared = (await F.createFolder(w.ben, 'Ben shares')).folder; await F.shareFolder(w.ben, benShared.id, w.school.id);
const inMath = async () => (await qa.all('SELECT kind, game_id id FROM game_folder_items WHERE folder_id=? ORDER BY position', math.id)).map(r => `${r.kind}:${r.id}`);

test('the old All my lessons address redirects to My library (Games) on the class page and Build; kids keep All my games', async () => {
  const cls = await as(w.ana)(`/class/${w.cls.id}?view=all`);
  assert.equal(cls.status, 302); assert.equal(cls.location, `/class/${w.cls.id}?view=library&type=games`);
  // A teacher's Build is Teaching tools (docs/decisions.md "Teaching tools holds Build and My library"): /build?view=all
  // goes there, and there to My library's Games.
  const build = await as(w.ana)('/build?view=all');
  assert.equal(build.status, 302); assert.equal(build.location, '/tools?view=all');
  const tools = await as(w.ana)('/tools?view=all');
  assert.equal(tools.status, 302); assert.equal(tools.location, '/tools?view=library&type=games');
  // The sidebar's in-place fetch follows it to the same list.
  const sh = await fetch(`${base}/build?view=all`, { headers: { cookie: await cookieOf(w.ana.id), 'X-Shelf': '1' } }).then(r => r.json());
  assert.equal(sh.key, 'mylib'); assert.equal(sh.href, '/tools?view=library&type=games'); assert.match(sh.html, /Planet Hop/);
  // The landing list: no All my lessons item anywhere, on either screen.
  for (const p of [`/class/${w.cls.id}?view=library`, '/tools?view=library']) {
    const r = await as(w.ana)(p);
    assert.equal(r.status, 200, p);
    assert.doesNotMatch(r.text, /All my lessons|All my activities|All my games|data-shelf-key="all"|view=all/, p);
  }
  // A kid's Build (Study tools' My activities) has no My library, so All my games stays (its address too).
  const kid = await auth.createUser({ username: `DropKid${Date.now() % 1e5}`, password: 'secret123' });
  await qa.run('UPDATE users SET builder_enabled=1 WHERE id=?', kid.id);
  assert.equal((await as(kid)('/build?view=all')).location, '/study/mine?view=all');
  const k = await as(kid)('/study/mine?view=all');
  assert.equal(k.status, 200); assert.match(k.text, /data-shelf-key="all" aria-current="true"/);
});

test('rows say their kind and id; only her own collections (and New collection) take a drop, never a shared one', async () => {
  const p = (await as(w.ana)(`/class/${w.cls.id}?view=library`)).text;
  const phone = p.slice(0, p.indexOf('<div class="shelf shelf-class"'));
  assert.match(phone, /<ul class="ml-list" data-ml data-ml-drag>/);
  const rows = [...phone.matchAll(/<li class="ml-row" data-id="([^"]+)" data-kind="([^"]+)"/g)].map(m => [m[2], m[1]]);
  assert.deepEqual(rows.map(r => r[0]), ['rubric', 'quiz', 'book', 'plan', 'worksheet', 'board', 'activity', 'game']);
  assert.ok(rows.some(([k, id]) => k === 'activity' && id === `activity:${w.made.activity}`));
  assert.ok(rows.some(([k, id]) => k === 'game' && id === w.made.game.id), "a game's id is bare");
  assert.match(phone, new RegExp(`<a class="lib-item" href="/class/${w.cls.id}\\?folder=${math.id}" data-ml-drop="${math.id}">`));
  assert.match(phone, /<summary class="lib-item lib-add" data-ml-drop-new>/);
  assert.match(phone, new RegExp(`href="/class/${w.cls.id}\\?folder=${benShared.id}">`), "Ben's shared collection is listed");
  assert.doesNotMatch(p, new RegExp(`data-(?:ml-drop|drop-folder)="${benShared.id}"`), 'but never as a drop target');
  // The wider screens' sidebar: her folders take it ([data-drop-folder]), the shared one does not.
  assert.match(p, new RegExp(`data-drop-folder="${math.id}"`));
  // The words the drag says, in the page's language.
  assert.match(p, /<template id="ml-drop" data-added="Added to \{folder\}"[^>]*data-undo="Undo"/);
  const to = (await as(w.ana)(`/class/${w.cls.id}?view=library&lang=he`)).location;
  assert.match((await as(w.ana)(to)).text, /data-added="נוסף לאוסף \{folder\}"/);
  await as(w.ana)(`/class/${w.cls.id}?view=library&lang=en`);
  // A collection's own list is not a drag source (its order is reorder.js's).
  await F.addItem(w.ana, math.id, 'board', w.made.board);
  const inside = (await as(w.ana)(`/class/${w.cls.id}?folder=${math.id}`)).text;
  assert.doesNotMatch(inside.slice(0, inside.indexOf('<div class="shelf shelf-class"')), /data-ml-drag/);
  await F.removeItem(w.ana, math.id, 'board', w.made.board);
});

test('a drop adds with the add endpoint, the right kind and id, every kind; once only; Undo takes it out', async () => {
  const kinds = { game: w.made.game.id, activity: w.made.activity, board: w.made.board, worksheet: w.made.worksheet, plan: w.made.plan, book: w.made.book, quiz: w.made.quiz, rubric: w.made.rubric };
  for (const [kind, id] of Object.entries(kinds)) {
    const r = await as(w.ana)('/api/game-folders/items', { method: 'POST', body: { folderId: math.id, kind, id } });
    assert.equal(r.status, 200, `${kind}: ${r.text}`);
    assert.deepEqual(r.json, { ok: true, already: false, folder: { id: math.id, name: 'Math' } }, kind);
  }
  assert.deepEqual(await inMath(), Object.entries(kinds).map(([k, id]) => `${k}:${id}`));
  const again = await as(w.ana)('/api/game-folders/items', { method: 'POST', body: { folderId: math.id, kind: 'activity', id: w.made.activity } });
  assert.equal(again.json.already, true, 'no duplicates'); assert.equal((await inMath()).length, 8);
  // The phone's count says so.
  const p = (await as(w.ana)(`/class/${w.cls.id}?view=library`)).text;
  assert.match(p, new RegExp(`data-ml-drop="${math.id}">[\\s\\S]*?<span class="lib-n" aria-hidden="true">8</span>`));
  // Undo.
  const undo = await as(w.ana)(`/api/game-folders/${math.id}/items/delete`, { method: 'POST', body: { kind: 'activity', id: w.made.activity } });
  assert.equal(undo.status, 200); assert.ok(!(await inMath()).includes(`activity:${w.made.activity}`));
  for (const [kind, id] of Object.entries(kinds)) await F.removeItem(w.ana, math.id, kind, id);
});

test('a shared collection rejects a drop; someone else\'s thing cannot be dropped', async () => {
  const r = await as(w.ana)('/api/game-folders/items', { method: 'POST', body: { folderId: benShared.id, kind: 'activity', id: w.made.activity } });
  assert.equal(r.status, 404);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM game_folder_items WHERE folder_id=?', benShared.id)).n, 0);
  const benBoard = await as(w.ben)('/api/game-folders/items', { method: 'POST', body: { folderId: (await F.createFolder(w.ben, 'Mine')).folder.id, kind: 'board', id: w.made.board } });
  assert.equal(benBoard.status, 400, "Ana's board is not Ben's to collect");
});

test('dropped on + New collection: a collection with that name holding it; a refused item leaves none behind', async () => {
  const before = (await F.foldersOf(w.ana.id)).length;
  const r = await as(w.ana)('/api/game-folders', { method: 'POST', body: { name: 'Fractions week', kind: 'activity', id: w.made.activity, classId: w.cls.id } });
  assert.equal(r.status, 200); assert.equal(r.json.folder.name, 'Fractions week'); assert.equal(r.json.toast, 'Added to Fractions week');
  assert.deepEqual((await F.itemsIn(w.ana, r.json.folder.id)).map(x => `${x.kind}:${x.id}`), [`activity:${w.made.activity}`]);
  const bad = await as(w.ana)('/api/game-folders', { method: 'POST', body: { name: 'Nope', kind: 'board', id: 'not-a-board' } });
  assert.equal(bad.status, 400);
  assert.equal((await F.foldersOf(w.ana.id)).length, before + 1, 'no empty collection left');
  await F.deleteFolder(w.ana, r.json.folder.id);
});
