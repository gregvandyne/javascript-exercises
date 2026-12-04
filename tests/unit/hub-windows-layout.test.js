// Hub windows (docs/decisions.md "Hub: windows (3 Dec 2026)"; public/js/hub-windows-layout.js, services/hub-windows.js):
// the layout math (the room beside the open chat and above the dock, clamp, snap, resize from every edge, keyboard
// steps, fractions), the limits (6 open, 3 running frames: which to pause), cycling, and the HUB_WINDOWS flag: off, the
// Hub page is exactly as before (no flag in its data, no window styles or strings); on, a class's teacher gets them, and
// HUB_WINDOWS_USERS narrows it.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const L = await import('../../public/js/hub-windows-layout.js');
const { config } = await import('../../server/config.js');
const HW = await import('../../server/services/hub-windows.js');

const AREA = { x: 8, y: 8, w: 1000, h: 600 };

test('workArea: the stage less a gap, above the dock, beside the open chat (never under it)', () => {
  assert.deepEqual(L.workArea({ width: 1200, height: 800 }), { x: 8, y: 8, w: 1184, h: 784 });
  assert.deepEqual(L.workArea({ width: 1200, height: 800 }, { dockTop: 720 }), { x: 8, y: 8, w: 1184, h: 704 }, 'stops 8px above the dock');
  assert.deepEqual(L.workArea({ width: 1200, height: 800 }, { dockTop: 720, areaBottom: 150 }), { x: 8, y: 158, w: 1184, h: 554 }, 'starts 8px under the Teacher Area');
  assert.deepEqual(L.workArea({ width: 1200, height: 800 }, { areaBottom: 0 }), { x: 8, y: 8, w: 1184, h: 784 });
  // the chat floats at the end side (LTR: the right)
  const a = L.workArea({ width: 1200, height: 800 }, { chat: { left: 780, right: 1184 } });
  assert.equal(a.x + a.w, 772, 'stops 8px before the chat');
  // the chat on the start side (RTL: the left)
  const b = L.workArea({ width: 1200, height: 800 }, { chat: { left: 16, right: 420 } });
  assert.equal(b.x, 428);
  assert.equal(b.x + b.w, 1192);
  // a chat outside the stage changes nothing; a tiny stage never gives a negative room
  assert.deepEqual(L.workArea({ width: 1200, height: 800 }, { chat: { left: 1300, right: 1700 } }), { x: 8, y: 8, w: 1184, h: 784 });
  assert.deepEqual(L.workArea({ width: 10, height: 10 }), { x: 8, y: 8, w: 0, h: 0 });
});

test('clampRect: inside the room, at least the minimum, never bigger than the room', () => {
  assert.deepEqual(L.clampRect({ x: 100, y: 100, w: 400, h: 300 }, AREA), { x: 100, y: 100, w: 400, h: 300 });
  assert.deepEqual(L.clampRect({ x: -50, y: -50, w: 400, h: 300 }, AREA), { x: 8, y: 8, w: 400, h: 300 }, 'pushed back in at the top-left');
  assert.deepEqual(L.clampRect({ x: 900, y: 500, w: 400, h: 300 }, AREA), { x: 608, y: 308, w: 400, h: 300 }, 'pushed back in at the bottom-right');
  assert.deepEqual(L.clampRect({ x: 0, y: 0, w: 10, h: 10 }, AREA), { x: 8, y: 8, w: L.MIN.w, h: L.MIN.h }, 'never under the minimum');
  assert.deepEqual(L.clampRect({ x: 0, y: 0, w: 5000, h: 5000 }, AREA), { x: 8, y: 8, w: 1000, h: 600 }, 'never over the room');
  const small = { x: 0, y: 0, w: 200, h: 100 };
  assert.deepEqual(L.clampRect({ x: 50, y: 50, w: 400, h: 300 }, small), { x: 0, y: 0, w: 200, h: 100 }, 'a room smaller than the minimum: the room');
  assert.deepEqual(L.clampRect({ x: 'a', y: null, w: undefined, h: NaN }, AREA), { x: 8, y: 8, w: L.MIN.w, h: L.MIN.h }, 'nonsense numbers');
});

test('snap: the top edge maximizes, the sides snap to halves; moving along the top never maximizes', () => {
  assert.equal(L.snapZone(500, 8, AREA), 'max');
  assert.equal(L.snapZone(500, -40, AREA), 'max', 'past the top');
  assert.equal(L.snapZone(500, 20, AREA), null, 'just under the top: a move, not a snap');
  assert.equal(L.snapZone(10, 300, AREA), 'left');
  assert.equal(L.snapZone(-30, 300, AREA), 'left');
  assert.equal(L.snapZone(1000, 300, AREA), 'right');
  assert.equal(L.snapZone(500, 300, AREA), null);
  assert.deepEqual(L.snapRect('max', AREA), AREA);
  const l = L.snapRect('left', AREA), r = L.snapRect('right', AREA);
  assert.deepEqual(l, { x: 8, y: 8, w: 496, h: 600 });
  assert.deepEqual(r, { x: 512, y: 8, w: 496, h: 600 });
  assert.ok(l.x + l.w < r.x, 'a gap between the halves');
  // dragging a snapped window: its own size back, under the pointer at the same share
  const u = L.unsnapRect(l, { x: 200, y: 200, w: 400, h: 300 }, 256, 20, AREA);
  assert.equal(u.w, 400); assert.equal(u.h, 300);
  assert.ok(u.x <= 256 && u.x + u.w >= 256, 'still under the pointer');
});

test('resizeRect: every edge and corner; the opposite edge stays; minimum and room kept', () => {
  const s = { x: 100, y: 100, w: 400, h: 300 };
  assert.deepEqual(L.resizeRect(s, 'e', 50, 0, AREA), { x: 100, y: 100, w: 450, h: 300 });
  assert.deepEqual(L.resizeRect(s, 's', 0, 40, AREA), { x: 100, y: 100, w: 400, h: 340 });
  assert.deepEqual(L.resizeRect(s, 'w', -50, 0, AREA), { x: 50, y: 100, w: 450, h: 300 });
  assert.deepEqual(L.resizeRect(s, 'n', 0, -60, AREA), { x: 100, y: 40, w: 400, h: 360 });
  assert.deepEqual(L.resizeRect(s, 'se', 20, 30, AREA), { x: 100, y: 100, w: 420, h: 330 });
  assert.deepEqual(L.resizeRect(s, 'nw', -20, -30, AREA), { x: 80, y: 70, w: 420, h: 330 });
  assert.deepEqual(L.resizeRect(s, 'ne', 20, -30, AREA), { x: 100, y: 70, w: 420, h: 330 });
  assert.deepEqual(L.resizeRect(s, 'sw', -20, 30, AREA), { x: 80, y: 100, w: 420, h: 330 });
  assert.deepEqual(L.resizeRect(s, 'w', 1000, 0, AREA), { x: 500 - L.MIN.w, y: 100, w: L.MIN.w, h: 300 }, 'the right edge stays; the minimum width');
  assert.deepEqual(L.resizeRect(s, 'se', 5000, 5000, AREA), { x: 100, y: 100, w: 908, h: 508 }, 'never past the room');
  assert.deepEqual(L.resizeRect(s, 'nw', -5000, -5000, AREA), { x: 8, y: 8, w: 492, h: 392 });
});

test('moving, a new window\'s place (LTR and RTL), and the keyboard steps', () => {
  assert.deepEqual(L.moveRect({ x: 100, y: 100, w: 400, h: 300 }, 30, -20, AREA), { x: 130, y: 80, w: 400, h: 300 });
  assert.deepEqual(L.moveRect({ x: 100, y: 100, w: 400, h: 300 }, -500, 0, AREA), { x: 8, y: 100, w: 400, h: 300 });
  const a = L.cascadeRect(0, AREA), b = L.cascadeRect(1, AREA);
  assert.equal(a.x, 32); assert.equal(b.x - a.x, 32); assert.equal(b.y - a.y, 32);
  const r = L.cascadeRect(0, AREA, { rtl: true });
  assert.equal(r.x + r.w, AREA.x + AREA.w - 24, 'RTL: from the right');
  assert.ok(a.w <= AREA.w * 0.7 && a.h <= AREA.h * 0.8);
  const s = { x: 100, y: 100, w: 400, h: 300 };
  assert.deepEqual(L.keyRect(s, 'move', 'ArrowRight', false, AREA), { x: 100 + L.KEY_STEP, y: 100, w: 400, h: 300 });
  assert.deepEqual(L.keyRect(s, 'move', 'ArrowUp', true, AREA), { x: 100, y: 8, w: 400, h: 300 }, 'Shift: ten steps (kept in the room)');
  assert.deepEqual(L.keyRect(s, 'resize', 'ArrowDown', false, AREA), { x: 100, y: 100, w: 400, h: 300 + L.KEY_STEP });
  assert.deepEqual(L.keyRect(s, 'resize', 'ArrowLeft', true, AREA), { x: 100, y: 100, w: 300, h: 300 });
  assert.deepEqual(L.keyRect(s, 'move', 'Enter', false, AREA), s);
});

test('limits: 6 open (a 7th refused); 3 running frames: which to pause', () => {
  assert.equal(L.LIMITS.open, 6); assert.equal(L.LIMITS.running, 3);
  assert.equal(L.canOpen(5), true); assert.equal(L.canOpen(6), false); assert.equal(L.canOpen(7), false);
  const w = (id, used, o = {}) => ({ id, used, frame: true, paused: false, minimized: false, ...o });
  assert.deepEqual(L.toPause([w('a', 1), w('b', 2), w('c', 3)]), [], 'three run');
  assert.deepEqual(L.toPause([w('a', 1), w('b', 2), w('c', 3), w('d', 4)]), ['a'], 'the least recently used goes');
  assert.deepEqual(L.toPause([w('a', 1), w('b', 2, { minimized: true }), w('c', 3), w('d', 4)]), ['b'], 'a minimized one first');
  assert.deepEqual(L.toPause([w('a', 1), w('b', 2), w('c', 3), w('d', 4, { minimized: true }), w('e', 5, { minimized: true })]), ['d', 'a'], 'minimized first, then the least recently used');
  assert.deepEqual(L.toPause([w('a', 9, { minimized: true }), w('b', 2), w('c', 3), w('d', 4)]), ['b'], 'the one in front (latest used) never, even minimized');
  assert.deepEqual(L.toPause([w('a', 1), w('b', 2), w('c', 3, { paused: true }), w('d', 4)]), [], 'a paused one does not run');
  assert.deepEqual(L.toPause([w('a', 1, { frame: false }), w('b', 2), w('c', 3), w('d', 4)]), [], 'a file is no frame');
});

test('the limit with games, quiet games and the live game in windows (PR 2): every one is a frame; files are not', () => {
  // (homeroom-player.js and homeroom-livegame.js open their windows with frame: true; a board file's window has none)
  const w = (id, used, o = {}) => ({ id, used, frame: true, paused: false, minimized: false, ...o });
  const desk = [w('play:sudoku', 1), w('quiet:remis-quiet-meadow', 2), w('live', 3), w('file:f1', 4, { frame: false }), w('file:f2', 5, { frame: false })];
  assert.deepEqual(L.toPause(desk), [], 'three frames and two files: all run');
  assert.deepEqual(L.toPause([...desk, w('play:door:atlas-quest', 6)]), ['play:sudoku'], 'a 4th frame: the least recently used frame pauses');
  assert.deepEqual(L.toPause([...desk.map(x => (x.id === 'live' ? { ...x, minimized: true } : x)), w('play:door:atlas-quest', 6)]), ['live'], 'a minimized one first, the live game too');
  // resuming one (it comes in front): another pauses instead, never the one resumed
  const after = [w('play:sudoku', 7), w('quiet:remis-quiet-meadow', 2), w('live', 3, { paused: true }), w('play:door:atlas-quest', 6)];
  assert.deepEqual(L.toPause(after), [], 'three run again');
  assert.deepEqual(L.toPause(after.map(x => (x.id === 'live' ? { ...x, paused: false, used: 8 } : x))), ['quiet:remis-quiet-meadow'], 'Tap to resume: the oldest other pauses');
  assert.equal(L.canOpen(6), false, 'six windows of any kind: a 7th refused');
});

test('cycle (Alt+F6, Ctrl+`) and fractions for a remembered layout', () => {
  assert.equal(L.cycle(['a', 'b', 'c'], 'a'), 'b');
  assert.equal(L.cycle(['a', 'b', 'c'], 'c'), 'a');
  assert.equal(L.cycle(['a', 'b', 'c'], 'a', true), 'c');
  assert.equal(L.cycle(['a', 'b', 'c'], null), 'a');
  assert.equal(L.cycle([], null), null);
  const r = { x: 258, y: 158, w: 500, h: 300 };
  const f = L.toFrac(r, AREA);
  assert.deepEqual(f, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
  assert.deepEqual(L.fromFrac(f, AREA), r);
  const big = { x: 0, y: 0, w: 2000, h: 1200 };
  assert.deepEqual(L.fromFrac(f, big), { x: 500, y: 300, w: 1000, h: 600 }, 'the same share of a bigger screen');
  assert.deepEqual(L.fromFrac({ x: -3, y: 9, w: 'x', h: 2 }, AREA), { x: 8, y: 8, w: L.MIN.w, h: 600 }, 'nonsense kept in the room');
});

test('HUB_WINDOWS: off by default; on for every teacher, or only those in HUB_WINDOWS_USERS', () => {
  const was = { on: config.hubWindows, users: config.hubWindowsUsers };
  try {
    const u = { id: 'u1', username: 'MsWin' };
    config.hubWindows = false; config.hubWindowsUsers = [];
    assert.equal(HW.hubWindowsOn(), false); assert.equal(HW.hubWindowsFor(u), false);
    config.hubWindows = true;
    assert.equal(HW.hubWindowsFor(u), true);
    assert.equal(HW.hubWindowsFor(null), false);
    assert.equal(HW.hubWindowsFor({ ...u, is_guest: 1 }), false);
    config.hubWindowsUsers = ['someoneelse'];
    assert.equal(HW.hubWindowsFor(u), false);
    config.hubWindowsUsers = ['mswin'];
    assert.equal(HW.hubWindowsFor(u), true, 'a name, any case');
    config.hubWindowsUsers = ['*'];
    assert.equal(HW.hubWindowsFor(u), true);
  } finally { config.hubWindows = was.on; config.hubWindowsUsers = was.users; }
});

test('the Hub page: flag off, nothing changes; on, the class\'s teacher gets the windows', async () => {
  const { createApp } = await import('../../server/app.js');
  const { createUser, startSession, getUser } = await import('../../server/auth.js');
  const S = await import('../../server/services/schools.js');
  const TOOLS = await import('./_tools-plan.js');
  TOOLS.plansOn();
  const boss = await createUser({ username: 'HwBoss', password: 'secret123', role: 'admin' });
  const oak = (await S.createSchool(boss, { name: 'Windows Oak' })).school;
  const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Win', role: 'teacher' })).user.id);
  await TOOLS.givePlan(teacher.id);
  const cls = (await S.createClass(boss, oak.id, { name: 'Room 9', teacherId: teacher.id })).class;
  const was = { homeroom: config.homeroom, homeroomUsers: config.homeroomUsers, on: config.hubWindows, users: config.hubWindowsUsers };
  Object.assign(config, { homeroom: true, homeroomUsers: [teacher.username.toLowerCase()] });
  const cookie = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
  const server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const hub = async () => { const r = await fetch(`${base}/class/${cls.id}/hub`, { headers: { cookie: await cookie(teacher.id) } }); assert.equal(r.status, 200); return r.text(); };
  try {
    Object.assign(config, { hubWindows: false, hubWindowsUsers: [] });
    const off = await hub();
    assert.doesNotMatch(off, /hubWindows/, 'no flag in the page data');
    assert.doesNotMatch(off, /hub-windows\.css/, 'no window styles');
    assert.doesNotMatch(off, /"js\.hub-windows\./, 'no window strings');
    Object.assign(config, { hubWindows: true });
    const on = await hub();
    assert.match(on, /"hubWindows":true/);
    assert.match(on, /hub-windows\.css/);
    assert.match(on, /js\.hub-windows\.tooMany/);
    Object.assign(config, { hubWindowsUsers: ['nobody'] });
    assert.doesNotMatch(await hub(), /"hubWindows":true/, 'not on HUB_WINDOWS_USERS: as before');
  } finally {
    Object.assign(config, { homeroom: was.homeroom, homeroomUsers: was.homeroomUsers, hubWindows: was.on, hubWindowsUsers: was.users });
    server.closeAllConnections(); server.close();
  }
});
