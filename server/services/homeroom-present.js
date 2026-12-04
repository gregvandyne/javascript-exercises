// Hub: Figures on the class screen (docs/decisions.md "Hub: Start with my class"; public/js/homeroom-figscreen.js). Figures
// has no live room, so the teacher shows one of their own Figures worksheets one question at a time, full size, on the
// Hub's board and on the projector (public/js/homeroom-projector.js). What is shown is kept with the class
// (homeroom_rooms.present, migration 0156): JSON { ws (the worksheet), item (its question, from 0), ans (the answer
// shown), by (the teacher), at } or '' when nothing is shown. Only the class's own teachers who may use Figures show
// a worksheet, and only one of their own. The view (viewOf) is what a student may see: the figure drawn with the parts
// the teacher hid left out and its data-* attributes removed (as services/figures-steps.js figureSvg), the question,
// a choice question's options, and the answer only once the teacher shows it. Handing it out is Figures' own Assign to
// class (POST /api/figures/worksheets/:id/assign). Nothing here is about a student.
import { now, audit, qa } from '../db.js';
import * as H from './homeroom.js';
import * as F from './figures.js';
import { DEFAULT_GROUPS } from '../../public/js/homeroom-seats.js';

const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });
const json = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** What the class shows now: a worksheet { ws, item, ans, by, at }, a teacher's own file { file, page, by, at }
 *  (services/hub-files.js: docs/decisions.md "Hub: open your own files (1 Dec 2026)"), or null. */
export async function presentOf(classId) {
  const r = await qa.get('SELECT present FROM homeroom_rooms WHERE class_id=?', classId);
  const p = r && r.present ? json(r.present, null) : null;
  return p && typeof p === 'object' && (ID_RE.test(String(p.ws || '')) || ID_RE.test(String(p.file || ''))) ? p : null;
}
/** A teacher's own Hub file, if it is still theirs: its dash_pictures row. */
const fileRow = async (id, by) => (await qa.get("SELECT id, owner_id, title, kind, kept FROM dash_pictures WHERE id=? AND owner_id=? AND use='hub'", String(id || ''), String(by || ''))) || null;
async function write(classId, p) {
  const t = now();
  await qa.run('INSERT INTO homeroom_rooms(class_id, groups, created_at, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id) DO NOTHING', classId, JSON.stringify(DEFAULT_GROUPS), t, t);
  await qa.run('UPDATE homeroom_rooms SET present=? WHERE class_id=?', p ? JSON.stringify(p) : '', classId);
}
/** The worksheet a teacher shows, if it is still theirs: the row and its questions. */
async function sheetOf(p) {
  const w = await qa.get('SELECT * FROM question_sets WHERE id=? AND owner_id=?', p.ws, p.by);
  if (!w) return null;
  const items = await F.itemsOf(w.id);
  return items.length ? { w, items } : null;
}

/**
 * Show a worksheet on the class screen, move to a question, show or hide its answer, or stop.
 * body: { worksheetId, item, showAnswer } | { stop: true }. -> { ok, present: viewOf(...) | null } | { ok: false, code }
 */
export async function setPresent(u, c, body = {}, { lang = 'en' } = {}) {
  if (!(await H.canUseClass(u, c))) return fail('notFound');
  if (body.stop === true) { await write(c.id, null); return ok({ present: null }); }
  const cur = await presentOf(c.id);
  // A teacher's own file (a PDF's page, a picture, a Word file): { fileId, page }. Only its owner shows it.
  if (body.fileId !== undefined || (cur && cur.file && body.worksheetId === undefined && Number.isInteger(body.page))) {
    const id = body.fileId !== undefined ? String(body.fileId || '') : cur.file;
    if (!ID_RE.test(id) || !(await fileRow(id, u.id))) return fail('notFound');
    const same = cur && cur.file === id;
    const page = Number.isInteger(body.page) ? Math.min(9999, Math.max(1, body.page)) : same ? Math.max(1, cur.page | 0) : 1;
    await write(c.id, { file: id, page, by: u.id, at: now() });
    if (!same) await audit(u.id, 'homeroom.present_file', c.id, { file: id });
    return ok({ present: await viewOf(c.id, null, { lang }) });
  }
  if (!(await F.canMake(u))) return fail('notFound');
  const ws = body.worksheetId !== undefined ? String(body.worksheetId || '') : cur ? cur.ws : '';
  if (!ID_RE.test(ws) || !(await F.ownWorksheet(u, ws))) return fail('notFound');
  const items = await F.itemsOf(ws);
  if (!items.length) return fail('emptySheet');
  const same = cur && cur.ws === ws;
  const item = Number.isInteger(body.item) ? Math.min(items.length - 1, Math.max(0, body.item)) : same ? Math.min(items.length - 1, cur.item | 0) : 0;
  // a new question starts with its answer hidden
  const ans = typeof body.showAnswer === 'boolean' ? body.showAnswer : same && item === cur.item ? !!cur.ans : false;
  const p = { ws, item, ans, by: u.id, at: now() };
  await write(c.id, p);
  if (!same) await audit(u.id, 'homeroom.present', c.id, { worksheet: ws });
  return ok({ present: await viewOf(c.id, null, { lang }) });
}

/**
 * What the projector and the Hub draw: { ws, title, i, n, question, svg, choices?, answer? (with its unit), v } or null.
 * have: the version the page has (v): then only { ws, v } comes back, nothing to draw again.
 */
export async function viewOf(classId, have = null, { lang = 'en' } = {}) {
  const p = await presentOf(classId); if (!p) return null;
  // a teacher's own file: what it is and the page shown (the file itself: GET /hub/files/<id>?class=<class>)
  if (p.file) {
    const v = `f:${p.file}:${p.page | 0}:${p.at}`;
    if (have !== null && String(have) === v) return { file: p.file, v };
    const f = await fileRow(p.file, p.by); if (!f) return null;
    return { file: f.id, title: f.title || '', kind: f.kind, kept: !!f.kept, page: Math.max(1, p.page | 0), v };
  }
  const v = `${p.ws}:${p.item}:${p.ans ? 1 : 0}:${p.at}`;
  if (have !== null && String(have) === v) return { ws: p.ws, v };
  const s = await sheetOf(p); if (!s) return null;
  const i = Math.min(s.items.length - 1, Math.max(0, p.item | 0)), it = s.items[i];
  let svg = '';
  try { svg = F.kitFor(s.w.of_version).svg(it.kind, it.data, { lang, hide: p.ans ? false : it.hide, title: String(it.question || '').slice(0, 120) || it.kind, width: 360 }); } catch { svg = ''; }
  svg = String(svg || '').replace(/\sdata-(?!of=)[a-z0-9-]+="[^"]*"/gi, '');
  const a = p.ans ? F.answerOf(it, s.w.of_version) : null;
  const choice = it.answerType === 'choice' && Array.isArray(it.choices);
  const answer = !p.ans ? '' : a && a.type === 'choice' ? F.choiceText(a.choices, a.value) : String(it.answer || '');
  return { ws: p.ws, title: s.w.title || '', i, n: s.items.length, question: String(it.question || ''), svg,
    ...(choice ? { choices: it.choices.map((c, k) => F.choiceText(it.choices, k)) } : {}),
    ...(p.ans ? { answer } : {}), v };
}
