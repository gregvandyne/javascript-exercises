// Hub: a teacher's own files (docs/decisions.md "Hub: open your own files (1 Dec 2026)"; services/hub-files.js): what a
// file is comes from its bytes (PDF, PNG/JPEG/GIF/WebP, Word .docx; a PowerPoint file asks for a PDF; macros, old
// Office files, SVG and anything else refused; 10 MB), the class's teachers upload, only the owner fetches (and, while
// the owner shows it on the class screen, the class's projector), My library keeps it, and deleting the account takes
// the files with it.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const HF = await import('../../server/services/hub-files.js');
const D = await import('../../server/services/dash.js');
const { onDisk } = await import('./_disk.js');
const RL = await import('../../server/services/ratelimit.js');
const { deleteAccount } = await import('../../server/services/account-delete.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => RL._reset());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

/** A zip holding these (empty, stored) files: enough for the central directory the sniffing reads. */
export function zipOf(names) {
  const locals = [], centrals = []; let off = 0;
  for (const n of names) {
    const nb = Buffer.from(n, 'utf8');
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    locals.push(l, nb); centrals.push(c, nb); off += 30 + nb.length;
  }
  const cd = Buffer.concat(centrals), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(names.length, 8); e.writeUInt16LE(names.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, e]);
}
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const DOCX = zipOf(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
const DOCM = zipOf(['[Content_Types].xml', 'word/document.xml', 'word/vbaProject.bin']);
const PPTX = zipOf(['[Content_Types].xml', 'ppt/presentation.xml', 'ppt/slides/slide1.xml']);
const OLE = Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(64)]);
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

const boss = await createUser({ username: 'HfBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Files Oak' })).school;
const staff = async n => await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: n, role: 'teacher' })).user.id);
const lane = await staff('Ms Lane'), other = await staff('Mr Other');
for (const u of [lane, other]) await TOOLS.givePlan(u.id);
config.homeroom = true; config.homeroomUsers = [...(config.homeroomUsers || []), lane.username.toLowerCase(), other.username.toLowerCase()];
const A = (await S.createClass(boss, oak.id, { name: 'Room 7A', grade: '5', teacherId: lane.id })).class;
const B = (await S.createClass(boss, oak.id, { name: 'Room 7B', grade: '5', teacherId: other.id })).class;
const kid = await (async () => { const u = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ava Stone' })).user.id); await S.addToClass(boss, A.id, u.id); return await getUser(u.id); })();

const upload = async (who, cls, bytes, name) => fetch(`${base}/api/homeroom/${cls.id}/files`, { method: 'POST', headers: { cookie: await cookieFor(who.id), 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(name) }, body: bytes });
const get = async (who, p) => fetch(base + p, { headers: who ? { cookie: await cookieFor(who.id) } : {}, redirect: 'manual' });
const post = async (who, p, b) => fetch(base + p, { method: 'POST', headers: { cookie: await cookieFor(who.id), 'content-type': 'application/json' }, body: JSON.stringify(b) });

test('what a file is comes from its bytes, never its name', () => {
  assert.equal(HF.sniff(PDF).kind, 'pdf');
  assert.equal(HF.sniff(PNG).kind, 'image');
  assert.equal(HF.sniff(DOCX).kind, 'docx');
  assert.equal(HF.sniff(PPTX).code, 'pptx', 'PowerPoint: save it as a PDF');
  assert.equal(HF.sniff(DOCM).code, 'macro');
  assert.equal(HF.sniff(zipOf(['ppt/presentation.xml', 'ppt/vbaProject.bin'])).code, 'macro');
  assert.equal(HF.sniff(OLE).code, 'oldOffice');
  assert.equal(HF.sniff(zipOf(['Index/Document.iwa', 'Data/a.png'])).code, 'keynote');
  assert.equal(HF.sniff(zipOf(['mimetype', 'META-INF/manifest.xml', 'content.xml'])).code, 'odf');
  assert.equal(HF.sniff(SVG).code, 'badType', 'never an SVG');
  assert.equal(HF.sniff(Buffer.from('MZ\x90\x00 not a document')).code, 'badType');
  assert.equal(HF.sniff(zipOf(['a.txt'])).code, 'badType', 'a zip that is not a Word file');
  assert.equal(HF.sniff(Buffer.alloc(0)).code, 'empty');
  assert.equal(HF.sniff(Buffer.concat([PDF, Buffer.alloc(HF.MAX_BYTES)])).code, 'tooBig');
  assert.equal(HF.cleanTitle('Fractions <b>deck</b>\u0007.pdf'), 'Fractions bdeck b.pdf');
});

test('upload: the class\'s teacher only; a wrong type and too big refused; the owner fetches it, nobody else', async () => {
  const r = await upload(lane, A, PDF, 'Fractions.pdf');
  assert.equal(r.status, 200, await r.clone().text());
  const { file } = await r.json();
  assert.equal(file.kind, 'pdf'); assert.equal(file.title, 'Fractions.pdf'); assert.equal(file.kept, false);
  // the owner fetches it, sandboxed and never cached
  const f = await get(lane, `/api/homeroom/${A.id}/files/${file.id}`);
  assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'application/pdf');
  assert.match(f.headers.get('content-security-policy'), /sandbox/); assert.match(f.headers.get('cache-control'), /no-store/);
  assert.ok(Buffer.from(await f.arrayBuffer()).equals(PDF));
  // another teacher (of another class, and on this class's address) and a student: no
  assert.equal((await get(other, `/api/homeroom/${A.id}/files/${file.id}`)).status, 404, 'not their class');
  assert.equal((await get(other, `/api/homeroom/${B.id}/files/${file.id}`)).status, 404, 'not their file');
  assert.equal((await get(kid, `/api/homeroom/${A.id}/files/${file.id}`)).status, 404, 'a student never');
  assert.equal((await get(null, `/api/homeroom/${A.id}/files/${file.id}`)).status, 404, 'signed out never');
  // a student and another class's teacher cannot upload here
  assert.notEqual((await upload(kid, A, PDF, 'x.pdf')).status, 200);
  assert.notEqual((await upload(other, A, PDF, 'x.pdf')).status, 200);
  // wrong types and too big: refused with words that say what works (decks: with turning them into PDFs off; on, see
  // tests/unit/office-pdf.test.js)
  config.slidesToPdf = false;
  for (const [bytes, name, code] of [[SVG, 'pic.svg', 'badType'], [DOCM, 'x.docm', 'macro'], [PPTX, 'deck.pptx', 'pptx'], [OLE, 'old.ppt', 'oldOffice'], [PDF.subarray(0, 0), 'e.pdf', 'empty']]) {
    const x = await upload(lane, A, bytes, name);
    assert.equal(x.status, 400, name); const j = await x.json();
    assert.equal(j.code, code, name); assert.ok(j.error && !/homeroom\.files/.test(j.error), `${name}: words, not a key`);
  }
  config.slidesToPdf = true;
  const big = await upload(lane, A, Buffer.concat([PDF, Buffer.alloc(HF.MAX_BYTES + 10)]), 'big.pdf');
  assert.equal(big.status, 413);
});

test('a Word file and a picture open; My library keeps a file, lists it in any class, and Remove deletes it', async () => {
  const d = await (await upload(lane, A, DOCX, 'Unit plan.docx')).json();
  assert.equal(d.file.kind, 'docx');
  const img = await (await upload(lane, A, PNG, 'map.png')).json();
  assert.equal(img.file.kind, 'image');
  assert.equal((await get(lane, `/api/homeroom/${A.id}/files/${img.file.id}`)).headers.get('content-type'), 'image/png');
  // not kept yet: not in My library
  let lib = await (await get(lane, `/api/homeroom/${A.id}/files`)).json();
  assert.ok(!lib.files.some(x => x.id === d.file.id));
  const k = await post(lane, `/api/homeroom/${A.id}/files/${d.file.id}`, { keep: true });
  assert.equal(k.status, 200); assert.equal((await k.json()).file.kept, true);
  lib = await (await get(lane, `/api/homeroom/${A.id}/files`)).json();
  assert.ok(lib.files.some(x => x.id === d.file.id && x.title === 'Unit plan.docx'));
  // another teacher cannot keep or remove it
  assert.equal((await post(other, `/api/homeroom/${B.id}/files/${d.file.id}`, { keep: true })).status, 404);
  assert.equal((await post(other, `/api/homeroom/${B.id}/files/${d.file.id}`, { action: 'remove' })).status, 404);
  // the newest few not kept stay; older ones go (a kept one never)
  for (let i = 0; i < HF.UNKEPT_MAX + 2; i++) await upload(lane, A, PDF, `p${i}.pdf`);
  assert.equal((await qa.get("SELECT COUNT(*) n FROM dash_pictures WHERE owner_id=? AND use='hub' AND kept=0", lane.id)).n, HF.UNKEPT_MAX);
  assert.ok(await HF.fileOf(d.file.id), 'kept: never pruned');
  // Remove: the file and its row go
  assert.equal((await post(lane, `/api/homeroom/${A.id}/files/${d.file.id}`, { action: 'remove' })).status, 200);
  assert.equal(await HF.fileOf(d.file.id), null); assert.equal(fs.existsSync(onDisk(D.hubKey(d.file.id))), false);
});

test('shown on the class screen: the class\'s projector fetches it while it shows, and not after', async () => {
  const { file } = await (await upload(lane, A, PDF, 'Slides.pdf')).json();
  const sh = await post(lane, `/api/homeroom/${A.id}/present`, { fileId: file.id, page: 2 });
  assert.equal(sh.status, 200, await sh.clone().text());
  const p = (await sh.json()).present;
  assert.equal(p.file, file.id); assert.equal(p.kind, 'pdf'); assert.equal(p.page, 2); assert.equal(p.title, 'Slides.pdf');
  // the projector's poll says so
  const st = await (await get(lane, `/api/homeroom/${A.id}/state`)).json();
  assert.equal(st.present.file, file.id);
  // another teacher cannot show it
  assert.equal((await post(other, `/api/homeroom/${B.id}/present`, { fileId: file.id })).status, 404);
  // a co-teacher of the class sees it while it shows (in the Hub or on the projector), not after
  await S.addToClass(boss, A.id, other.id, 'teacher');
  assert.equal((await get(other, `/api/homeroom/${A.id}/files/${file.id}`)).status, 200, 'shown: the class\'s staff');
  assert.equal((await get(kid, `/api/homeroom/${A.id}/files/${file.id}`)).status, 404, 'a student\'s device never');
  await post(lane, `/api/homeroom/${A.id}/present`, { stop: true });
  assert.equal((await get(other, `/api/homeroom/${A.id}/files/${file.id}`)).status, 404, 'not shown: the owner only');
  // removed while it shows: off the class screen too
  const again = await (await upload(lane, A, PDF, 'Shown.pdf')).json();
  await post(lane, `/api/homeroom/${A.id}/present`, { fileId: again.file.id });
  assert.equal((await (await get(lane, `/api/homeroom/${A.id}/state`)).json()).present.file, again.file.id);
  assert.equal((await post(lane, `/api/homeroom/${A.id}/files/${again.file.id}`, { action: 'remove' })).status, 200);
  assert.equal((await (await get(lane, `/api/homeroom/${A.id}/state`)).json()).present, null, 'off the class screen');
  assert.equal((await qa.get('SELECT present FROM homeroom_rooms WHERE class_id=?', A.id)).present, '');
});

test('deleting the account takes the teacher\'s files with it', async () => {
  const t = await staff('Ms Gone'); await TOOLS.givePlan(t.id); config.homeroomUsers.push(t.username.toLowerCase());
  const C = (await S.createClass(boss, oak.id, { name: 'Room 7C', grade: '5', teacherId: t.id })).class;
  const a = await (await upload(t, C, PDF, 'a.pdf')).json();
  await post(t, `/api/homeroom/${C.id}/files/${a.file.id}`, { keep: true });
  assert.ok(fs.existsSync(onDisk(D.hubKey(a.file.id))));
  const del = await deleteAccount(t.id, null, { by: 'admin', parentMade: false, leaveSchools: true });
  assert.equal(del.ok, true, JSON.stringify(del));
  assert.equal((await qa.get("SELECT COUNT(*) n FROM dash_pictures WHERE owner_id=?", t.id)).n, 0);
  assert.equal(fs.existsSync(onDisk(D.hubKey(a.file.id))), false);
});

test('files on the board: the class\'s teachers place, move, resize and page them; only the owner\'s own files; Remove takes them off', async () => {
  const { file } = await (await upload(lane, A, PDF, 'Board.pdf')).json();
  const add = await post(lane, `/api/homeroom/${A.id}/board-files`, { action: 'add', fileId: file.id, x: 100, y: 200, w: 50, h: 9000 });
  assert.equal(add.status, 200, await add.clone().text());
  const a = await add.json(), o = a.files.find(x => x.id === a.id);
  assert.equal(o.fid, file.id); assert.equal(o.w, HF.MIN_W, 'never smaller than the least size'); assert.equal(o.h, HF.MAX_SIDE, 'never bigger than the most');
  assert.equal(o.title, 'Board.pdf'); assert.equal(o.mine, true);
  const set = await (await post(lane, `/api/homeroom/${A.id}/board-files`, { action: 'set', id: a.id, x: 300, y: 50, w: 640, h: 480, page: 3 })).json();
  assert.deepEqual((({ x, y, w, h, page }) => ({ x, y, w, h, page }))(set.files[0]), { x: 300, y: 50, w: 640, h: 480, page: 3 });
  // another class's teacher and a student: no; a co-teacher sees it on the board, not theirs to open
  assert.equal((await post(other, `/api/homeroom/${B.id}/board-files`, { action: 'add', fileId: file.id })).status, 404, 'not their file');
  assert.equal((await post(kid, `/api/homeroom/${A.id}/board-files`, { action: 'add', fileId: file.id })).status, 404);
  assert.equal((await HF.boardOf(other, await S.getClass(A.id))).find(x => x.id === a.id).mine, false);
  // taken off the board: the file stays in its owner's files
  const b2 = await (await post(lane, `/api/homeroom/${A.id}/board-files`, { action: 'add', fileId: file.id, x: 0, y: 0 })).json();
  assert.equal((await post(lane, `/api/homeroom/${A.id}/board-files`, { action: 'remove', id: b2.id })).status, 200);
  assert.ok(await HF.fileOf(file.id));
  // Remove (the file itself): off every board
  assert.equal((await post(lane, `/api/homeroom/${A.id}/files/${file.id}`, { action: 'remove' })).status, 200);
  assert.equal((await HF.boardOf(lane, await S.getClass(A.id))).filter(x => x.fid === file.id).length, 0, 'off the board');
});
