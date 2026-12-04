// Hub: a teacher's own files (docs/decisions.md "Hub: open your own files (1 Dec 2026)"). The owner: "Make sure that you
// can also drag and drop PowerPoint slides, pdfs, word docs, etc into the hub and then open them in there. Also, there
// should be a button in the side bar under activities that says upload from your computer [...]. You should also be able
// to add these to your library."
//
// A file dropped on the Hub (or picked with Upload from your computer) is stored like the Class Board's PDFs: a
// dash_pictures row with use 'hub' (so account and school deletion take it: dash.js forgetUser, school-delete.js) and
// the file <dataDir>/dash-pictures/<id>.file. What it is comes from its bytes, never its name or the browser's type:
//   - pdf: the "%PDF-" header (dash.js isPdf);
//   - image: PNG, JPEG, GIF or WebP by their signatures (never SVG: it can carry scripts);
//   - docx: a zip with word/document.xml and no macros (vbaProject.bin: a .docm is refused).
// A PowerPoint deck (.pptx, the older .ppt and other old Office files, OpenDocument) becomes a PDF here (docs/decisions.md
// "Hub: PowerPoint slides open (4 Dec 2026)": services/office-pdf.js, LibreOffice on our own server) and is stored and
// opened as one, every slide a page; its name stays the deck's. Where that is off (SLIDES_TO_PDF=0, or no LibreOffice),
// and for Keynote, the teacher is asked to save it as a PDF first, as before. Macros: always refused. Anything else is
// refused with what works. At most 10 MB.
//
// Who sees a file: its owner, and, while the owner shows it on the class screen (homeroom-present.js, kind 'file'), the
// class's projector and the class's other teachers in the Hub. Never a student's own device, never another teacher
// otherwise, never an AI, never an outside viewer: the Hub draws PDFs with the self-hosted pdf.js, images as they are, and
// Word files with the self-hosted docx-preview in a sandboxed frame (no scripts run). The owner keeps a file in My library
// (kept); the files not kept are the newest UNKEPT_MAX, older ones go.
import * as blob from './blobstore.js';
import { now, uid, audit, q, tx } from '../db.js';
import * as D from './dash.js';
import * as H from './homeroom.js';
import { presentOf } from './homeroom-present.js';
import * as OP from './office-pdf.js';

export const MAX_BYTES = D.PDF_MAX_BYTES;   // 10 MB, as the Class Board's PDFs
export const UNKEPT_MAX = 12;
export const KEPT_MAX = 200;
export const KINDS = ['pdf', 'image', 'docx'];
const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });
const json = (v, d) => { try { const x = JSON.parse(v); return x ?? d; } catch { return d; } };

/** The names of a zip's files, from its central directory (no file is unpacked). -> [name] | null (not a zip) */
export function zipNames(b) {
  if (!Buffer.isBuffer(b) || b.length < 22 || b.readUInt32LE(0) !== 0x04034b50) return null;
  // the end of central directory record: within the last 64 KB + 22 bytes
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) return null;
  const count = b.readUInt16LE(e + 10), start = b.readUInt32LE(e + 16);
  if (start >= b.length) return null;
  const names = [];
  let p = start;
  for (let n = 0; n < count && n < 5000; n++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) return null;
    const nl = b.readUInt16LE(p + 28), xl = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32);
    if (p + 46 + nl > b.length) return null;
    names.push(b.toString('utf8', p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
  }
  return names;
}
const IMAGE_SIGS = [
  ['image/png', b => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/jpeg', b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/gif', b => b.length > 6 && /^GIF8[79]a$/.test(b.toString('latin1', 0, 6))],
  ['image/webp', b => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'],
];
/**
 * What a file is, from its bytes. -> { kind, mime } | { code } where code is: badType (not one that opens here),
 * macro (a Word or PowerPoint file with macros), pptx (a PowerPoint file: save it as a PDF), tooBig, empty.
 */
export function sniff(b) {
  if (!Buffer.isBuffer(b) || !b.length) return { code: 'empty' };
  if (b.length > MAX_BYTES) return { code: 'tooBig' };
  if (D.isPdf(b)) return { kind: 'pdf', mime: 'application/pdf' };
  for (const [mime, is] of IMAGE_SIGS) if (is(b)) return { kind: 'image', mime };
  // the old binary Office files (.doc, .ppt, .xls): an OLE container
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return { code: 'oldOffice' };
  const names = zipNames(b);
  if (names) {
    const has = n => names.includes(n);
    const macros = names.some(n => /(^|\/)vbaProject\.bin$/i.test(n) || /(^|\/)vbaData\.xml$/i.test(n));
    if (has('ppt/presentation.xml')) return { code: macros ? 'macro' : 'pptx' };
    if (has('word/document.xml')) return macros ? { code: 'macro' } : { kind: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    // Keynote (its Index of .iwa files) and OpenDocument (.odp, .odt, ...: a manifest and content.xml): save as PDF too
    if (names.some(n => /^Index\/.*\.iwa$/.test(n)) || has('Index.zip')) return { code: 'keynote' };
    if (has('META-INF/manifest.xml') && has('content.xml')) return { code: 'odf' };
  }
  return { code: 'badType' };
}
/** A file's name as the teacher sees it: no control characters, no angle brackets or slashes, at most 120 characters. */
export function cleanTitle(name) {
  const s = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/[\\/]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, 120);
}
const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
/** The type a stored file is served as (an image's own, from its first bytes again, read through the blobstore). */
export async function mimeOf(pic) {
  if (pic.kind === 'image') { try { const buf = await blob.get(D.hubKey(pic.id), { first: 16 }); if (buf) for (const [m, is] of IMAGE_SIGS) if (is(buf)) return m; } catch { /* gone */ } return 'application/octet-stream'; }
  return MIME[pic.kind] || 'application/octet-stream';
}
/** May this person open the Hub here as its teacher (the class's own teachers, as the Hub page itself)? */
const staffHere = async (u, c) => !!u && !!c && !u.is_guest && (await H.canUseClass(u, c));

/** The kinds a deck can be that become a PDF here (services/office-pdf.js), when that is on. */
export const SLIDES = ['pptx', 'odf', 'oldOffice'];
/** Does this server turn decks into PDFs (the Hub's words about what opens follow it)? */
export const slidesOpen = () => OP.enabled();
/**
 * Store a file a teacher dropped on the Hub (or picked) for this class. -> Promise<{ ok, file } | { ok: false, code }>
 * (code: notFound, empty, tooBig, badType, oldOffice, pptx, odf, keynote, macro, tooMany; for a deck: busy, convert). A
 * deck is stored as the PDF made from it. The file is stored before its row.
 */
export async function saveFile(u, c, bytes, name = '') {
  if (!(await staffHere(u, c)) || u.role === 'student') return fail('notFound');
  let s = sniff(bytes), from = '';
  if (s.code && SLIDES.includes(s.code) && OP.enabled()) {
    const r = await OP.toPdf(bytes, s.code);
    if (!r.ok) return fail(r.code === 'off' ? s.code : r.code);
    if (!D.isPdf(r.pdf)) return fail('convert');
    from = s.code; bytes = r.pdf; s = { kind: 'pdf', mime: 'application/pdf' };
  }
  if (s.code) return fail(s.code);
  const id = uid(16), title = cleanTitle(name) || s.kind.toUpperCase();
  await blob.put(D.hubKey(id), bytes, { type: s.mime });
  await q.run("INSERT INTO dash_pictures(id, owner_id, class_id, bytes, created_at, use, title, kind, kept) VALUES (?,?,?,?,?,'hub',?,?,0)", id, u.id, c.id, bytes.length, now(), title, s.kind);
  // the files not kept: the newest UNKEPT_MAX (never the one on the class screen now)
  const shown = ((await presentOf(c.id)) || {}).file || '';
  const old = (await q.all("SELECT id FROM dash_pictures WHERE owner_id=? AND use='hub' AND kept=0 ORDER BY created_at DESC, rowid DESC", u.id)).slice(UNKEPT_MAX);
  for (const p of old) if (p.id !== shown) await D.dropPicture(p.id);
  await audit(u.id, 'hub.file', c.id, { file: id, kind: s.kind, bytes: bytes.length, ...(from ? { from } : {}) });
  return ok({ file: viewOf(await fileOf(id)) });
}
export const fileOf = async id => { const p = await D.getPicture(id); return p && p.use === 'hub' ? p : null; };
/** A file as the Hub lists it. */
export const viewOf = p => (p ? { id: p.id, title: p.title || '', kind: p.kind, kept: !!p.kept, bytes: p.bytes, at: p.created_at } : null);

/**
 * May this request fetch this file in class c's Hub (role: the Hub gate's: teacher, aide or sub)? Its owner, always (a
 * file in My library opens in any of their classes). While its owner shows it on c's class screen: the class's own
 * teachers, aides and a substitute in the Hub or on its projector. Never a student's device (the gate lets none in).
 */
export async function canSee(viewer, pic, c = null, role = '') {
  if (!pic || pic.use !== 'hub') return false;
  if (viewer && !viewer.is_guest && viewer.id === pic.owner_id) return true;
  if (!c || !['teacher', 'aide', 'sub'].includes(role)) return false;
  const p = await presentOf(c.id);
  return !!p && p.file === pic.id && p.by === pic.owner_id;
}

/** My library's files: the teacher's kept ones, newest first. */
export async function listMine(u) {
  if (!u) return [];
  return (await q.all("SELECT * FROM dash_pictures WHERE owner_id=? AND use='hub' AND kept=1 ORDER BY created_at DESC, rowid DESC LIMIT ?", u.id, KEPT_MAX)).map(viewOf);
}
/** Add to My library (or take out of it): the owner only. -> { ok, file } */
export async function keep(u, id, on = true) {
  const p = await fileOf(id);
  if (!u || !p || p.owner_id !== u.id) return fail('notFound');
  if (on && !p.kept && (await q.get("SELECT COUNT(*) n FROM dash_pictures WHERE owner_id=? AND use='hub' AND kept=1", u.id)).n >= KEPT_MAX) return fail('tooMany');
  await q.run('UPDATE dash_pictures SET kept=? WHERE id=?', on ? 1 : 0, p.id);
  await audit(u.id, on ? 'hub.file_kept' : 'hub.file_unkept', p.class_id, { file: p.id });
  return ok({ file: viewOf(await fileOf(p.id)) });
}
/** Delete one of the owner's files (and stop showing it, wherever it shows). */
export async function remove(u, id) {
  const p = await fileOf(id);
  if (!u || !p || p.owner_id !== u.id) return fail('notFound');
  await D.dropPicture(p.id);
  // (off every board it was placed on)
  for (const r of await q.all("SELECT class_id FROM homeroom_rooms WHERE board_files LIKE ?", `%${p.id}%`)) {
    await tx(async () => {   // each board's list read locked (race audit): a file placed meanwhile stays
      const list = json(((await q.getForUpdate('SELECT board_files FROM homeroom_rooms WHERE class_id=?', r.class_id)) || {}).board_files, []); const left = list.filter(o => o.fid !== p.id);
      if (left.length !== list.length) await q.run('UPDATE homeroom_rooms SET board_files=? WHERE class_id=?', JSON.stringify(left), r.class_id);
    });
  }
  // (off every class screen that shows it: homeroom-present.js, kind 'file')
  for (const r of await q.all("SELECT class_id, present FROM homeroom_rooms WHERE present LIKE ?", `%${p.id}%`)) {
    try { if (JSON.parse(r.present).file === p.id) await q.run("UPDATE homeroom_rooms SET present='' WHERE class_id=?", r.class_id); } catch { /* not JSON: left as it is */ }
  }
  await audit(u.id, 'hub.file_removed', p.class_id, { file: p.id });
  return ok();
}

// ---------------------------------------------------------------- files on the board (docs/decisions.md "Hub: files on the board (2 Dec 2026)")
// The owner: "When you add pdfs or ppts or other docs to the hub you should be able to add them anywhere to the hub, zoom
// in, and navigate the doc." A file placed on a class's board is an object there: { id, fid, x, y, w, h (board pixels),
// page }, kept in homeroom_rooms.board_files, moved, resized and paged by the class's teachers, removed from the board
// (the file stays in My library). Only the class's teachers' Hub has them (the file itself still opens only for its owner,
// and on the class screen only while shown: canSee above); never a student, an aide or the projector.
export const BOARD_MAX = 12, BOARD_W = 6000, BOARD_H = 4000, MIN_W = 160, MIN_H = 120, MAX_SIDE = 3000;
const OBJ_ID = /^bf-[A-Za-z0-9]{4,16}$/;
const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(lo, n))) : d; };
const boardRow = async c => await q.get('SELECT board_files FROM homeroom_rooms WHERE class_id=?', c.id);
async function writeBoard(c, list) {
  const t = now();
  await q.run('INSERT INTO homeroom_rooms(class_id, groups, created_at, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id) DO NOTHING', c.id, '[]', t, t);
  await q.run('UPDATE homeroom_rooms SET board_files=? WHERE class_id=?', JSON.stringify(list), c.id);
}
const cleanObj = o => ({ id: o.id, fid: o.fid, x: num(o.x, -1000, BOARD_W, 0), y: num(o.y, -1000, BOARD_H, 0), w: num(o.w, MIN_W, MAX_SIDE, 480), h: num(o.h, MIN_H, MAX_SIDE, 360), page: num(o.page, 1, 9999, 1) });
/** A class's board files as its teachers' Hub draws them: each object with its file's title and kind, or gone: true
 *  (the file was removed by its owner, or is not theirs to open: another teacher's file shows its name only). */
export async function boardOf(u, c) {
  const r = await boardRow(c); const list = r ? json(r.board_files, []) : [];
  return await Promise.all(
    (Array.isArray(list) ? list : []).filter(o => o && OBJ_ID.test(String(o.id))).slice(0, BOARD_MAX).map(async o => {
      const f = await fileOf(o.fid);
      return { ...cleanObj(o), ...(f ? { title: f.title || '', kind: f.kind, kept: !!f.kept, mine: !!u && f.owner_id === u.id } : { gone: true }) };
    })
  );
}
/**
 * Change the board's files (the class's teachers only): { action: 'add', fileId, x, y, w, h } (one of the teacher's own
 * files), { action: 'set', id, x, y, w, h, page }, { action: 'remove', id }. -> { ok, files: boardOf } | { ok: false, code }
 */
export async function setBoard(u, c, x = {}) {
  if (!(await staffHere(u, c))) return fail('notFound');
  // The board's list read locked and written in one transaction (race audit): two teachers placing files at once keep both.
  return await tx(async () => await setBoardLocked(u, c, x));
}
async function setBoardLocked(u, c, x) {
  const t0 = now();
  await q.run('INSERT INTO homeroom_rooms(class_id, groups, created_at, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id) DO NOTHING', c.id, '[]', t0, t0);
  const r = await q.getForUpdate('SELECT board_files FROM homeroom_rooms WHERE class_id=?', c.id); let list = r ? json(r.board_files, []) : []; if (!Array.isArray(list)) list = [];
  if (x.action === 'add') {
    const f = await fileOf(String(x.fileId || ''));
    if (!f || f.owner_id !== u.id) return fail('notFound');
    if (list.length >= BOARD_MAX) return fail('boardFull');
    const id = `bf-${uid(8).replace(/[^A-Za-z0-9]/g, 'x')}`;
    list.push(cleanObj({ id, fid: f.id, x: x.x, y: x.y, w: x.w, h: x.h, page: 1 }));
    await writeBoard(c, list);
    await audit(u.id, 'hub.file_placed', c.id, { file: f.id });
    return ok({ id, files: await boardOf(u, c) });
  }
  const i = list.findIndex(o => o && o.id === String(x.id || ''));
  if (i < 0) return fail('notFound');
  if (x.action === 'remove') list.splice(i, 1);
  else if (x.action === 'set') list[i] = cleanObj({ ...list[i], ...['x', 'y', 'w', 'h', 'page'].reduce((m, k) => (x[k] !== undefined ? { ...m, [k]: x[k] } : m), {}) });
  else return fail('badAction');
  await writeBoard(c, list);
  return ok({ files: await boardOf(u, c) });
}
