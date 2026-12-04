// Homeroom: the teacher's own desk (docs/decisions.md "Homeroom: the teacher's desk"). The "Teacher's desk" on the board is
// a real desk: the teacher drops or tap-places any game, tool or lesson on it, even in a class with no students yet, to
// try it (Play / Preview opens the game, the lesson's own question set or the tool, as the teacher) and hand it out
// later (Hand out picks it, then a desk, a group or Whole class, as from the left panel; or the card is dragged there).
//
// Items on the teacher's desk are staged, not assigned: nothing here is a class assignment and nothing reaches a student.
// Stored per class in homeroom_rooms.staged (migration 0129) as [{ id, kind: 'game' | 'lesson' | 'tool', ref, by, at }]
// (ref: a game id, a Homeroom lesson id, or 'manipulatives' / 'figures'; by: the teacher who put it there). Only the
// class's own teachers (the Homeroom gate, services/homeroom.js canUseClass) read or change it; a lesson shows only to
// its owner (lessons are personal: services/homeroom-lessons.js getMine), and a game or lesson that is gone, or that this
// teacher can no longer hand out, simply isn't shown. The desk, See the room, the projector and every state endpoint
// never read this column. Gone with the class and the school (the room row); a teacher's own items go with their
// account (services/account-delete.js, step 11c2).
import { now, audit, q, tx } from '../db.js';
import { config } from '../config.js';
import * as H from './homeroom.js';
import * as HO from './homeroom-handouts.js';
import * as HL from './homeroom-lessons.js';
import * as games from './games.js';
import * as F from './figures.js';
import { codeOf } from './game-sets.js';
import { freeToolAccess } from './teacher-tools.js';
import { DEFAULT_GROUPS } from '../../public/js/homeroom-seats.js';
import { toolOf as manipTool } from '../../public/js/manip-data.js';

const ok = (x = {}) => ({ ok: true, ...x });
const fail = code => ({ ok: false, code });
const json = (s, d) => { try { const v = JSON.parse(s); return v ?? d; } catch { return d; } };
/** At most this many items on a teacher's desk (per class). */
export const STAGED_MAX = 24;
export const KINDS = ['game', 'lesson', 'tool', 'sheet'];
/** The tools a teacher can put on their desk to open (handing tools out comes next, as in the panel). */
export const TOOLS = {
  manipulatives: { icon: '🧮', href: '/manipulatives', on: () => config.manipulatives },
  figures: { icon: '📐', href: '/figures', on: () => config.figures },
};
// Free for every school staff member (services/teacher-tools.js freeToolAccess), behind each tool's switch.
const toolOk = async (u, k) => !!TOOLS[k] && (await freeToolAccess(u, TOOLS[k].on())) === 'yes';

/** What is stored for the class (every teacher's items, unresolved). */
const cleanList = r => (r ? json(r.staged, []) : []).filter(x => x && typeof x === 'object' && KINDS.includes(x.kind) && x.id && x.ref);
export async function storedOf(classId) {
  return cleanList(await q.get('SELECT staged FROM homeroom_rooms WHERE class_id=?', classId));
}
/** Change the stored list: fn(list) -> the new list, or a result to return unchanged ({ done }). The list is read
 *  locked and written in one transaction, so two tabs adding at once never lose one (docs/plans/db-async-rmw.md). */
async function change(classId, fn) {
  return await tx(async () => {
    const t = now();
    // A room row may not exist yet (a class nobody arranged): made with the defaults, as services/homeroom.js does. The
    // room's updated_at is left alone (desks and the projector use it as the teacher's area's version).
    await q.run('INSERT INTO homeroom_rooms(class_id, groups, created_at, updated_at) VALUES (?,?,?,?) ON CONFLICT(class_id) DO NOTHING', classId, JSON.stringify(DEFAULT_GROUPS), t, t);
    const r = fn(cleanList(await q.getForUpdate('SELECT staged FROM homeroom_rooms WHERE class_id=?', classId)));
    if (r.list) await q.run('UPDATE homeroom_rooms SET staged=? WHERE class_id=?', JSON.stringify(r.list.slice(0, STAGED_MAX)), classId);
    return r.done;
  });
}
/** One stored item as this teacher's desk shows it, or null when they can't use it (gone, another teacher's lesson). */
async function viewOf(u, x, locale, t) {
  if (x.kind === 'game') {
    const g = await games.getGame(String(x.ref));
    if (!(await HO.handable(u, g))) return null;
    const l = games.localizeGame(g, locale);
    return { id: x.id, kind: 'game', ref: g.id, pick: g.id, title: l.title, icon: g.icon || '🎮', href: g.slug ? `/play/${encodeURIComponent(g.slug)}` : null };
  }
  if (x.kind === 'lesson') {
    const l = await HL.getMine(u, String(x.ref));
    if (!l) return null;
    const g = await games.getGame(l.game_id);
    if (!(await HO.handable(u, g))) return null;
    const set = l.base && l.base.set;
    return { id: x.id, kind: 'lesson', ref: l.id, pick: `L:${l.id}`, title: l.title, icon: g.icon || '📄', lesson: true,
      href: g.slug && set ? `/play/${encodeURIComponent(g.slug)}?chapter=${encodeURIComponent(set)}&lock=1` : null, code: set ? codeOf(set) : '' };
  }
  // One of the teacher's own Figures worksheets ('sheet', docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec
  // 2026)": Keep it for later from the chat's Open in Hub): kept for its owner only, picked again as W:<id>.
  if (x.kind === 'sheet') {
    const w = (await toolOk(u, 'figures')) && x.by === u.id ? await F.ownWorksheet(u, String(x.ref)) : null;
    if (!w) return null;
    return { id: x.id, kind: 'sheet', ref: w.id, pick: `W:${w.id}`, title: w.title || (t ? t('figures.sheet.untitled') : ''), icon: w.purpose === 'test' ? '📝' : '📐', href: `/figures/worksheets/${encodeURIComponent(w.id)}`, tool: true };
  }
  // One Manipulatives tool ('manip:<slug>', docs/decisions.md "Homeroom: watching desks and the full catalog"): it opens
  // in the player over the board exactly as its own page does, and it can be handed out (services/homeroom-tools.js).
  const mt = /^manip:([a-z0-9-]{1,40})$/.exec(String(x.ref));
  if (mt) {
    const tl = manipTool(mt[1]);
    if (!tl || !(await toolOk(u, 'manipulatives'))) return null;
    return { id: x.id, kind: 'tool', ref: x.ref, pick: `T:${x.ref}`, title: tl.name, icon: tl.emoji, href: `/manipulatives#${tl.slug}`, tool: true, manip: tl.slug };
  }
  if (!(await toolOk(u, x.ref))) return null;
  const tool = TOOLS[x.ref];
  return { id: x.id, kind: 'tool', ref: x.ref, pick: `T:${x.ref}`, title: t ? t(`homeroom.panel.${x.ref}`) : x.ref, icon: tool.icon, href: tool.href, tool: true };
}
/** The teacher's desk as this teacher sees it, oldest first: [{ id, kind, ref, pick, title, icon, href, lesson?, tool? }]. */
export async function stagedFor(u, c, locale = 'en', t = null) {
  if (!(await H.canUseClass(u, c))) return [];
  return (await Promise.all((await storedOf(c.id)).map(async x => await viewOf(u, x, locale, t)))).filter(Boolean);
}
/** What a pick id from the board names: a game id, 'L:<lesson id>' or 'T:<tool>'. */
export function parsePick(pick) {
  const p = String(pick || '');
  if (p.startsWith('L:')) return { kind: 'lesson', ref: p.slice(2) };
  if (p.startsWith('W:')) return { kind: 'sheet', ref: p.slice(2) };
  if (p.startsWith('T:')) return { kind: 'tool', ref: p.slice(2) };
  return { kind: 'game', ref: p };
}
/**
 * Put a game, lesson or tool on the teacher's desk ({ kind, ref }, or { pick }). Works with no students in the class.
 * Already there: nothing changes (already: true). The class's teachers only. -> { ok, item, already? }
 */
export async function stage(u, c, { kind, ref, pick } = {}) {
  if (!(await H.canUseClass(u, c))) return fail('notFound');
  const want = pick !== undefined ? parsePick(pick) : { kind: String(kind || ''), ref: String(ref || '') };
  if (!KINDS.includes(want.kind) || !want.ref) return fail('badStage');
  const item = { id: `d${Math.random().toString(36).slice(2, 10)}`, kind: want.kind, ref: want.ref.slice(0, 64), by: u.id, at: now() };
  const view = await viewOf(u, item, 'en', null);
  if (!view) return fail(want.kind === 'lesson' ? 'noLesson' : want.kind === 'tool' || want.kind === 'sheet' ? 'badStage' : 'pickGame');
  item.ref = view.ref;
  const done = await change(c.id, list => {
    const have = list.find(x => x.kind === item.kind && x.ref === item.ref && (!['lesson', 'sheet'].includes(item.kind) || x.by === u.id));
    if (have) return { done: ok({ item: have, already: true }) };
    if (list.length >= STAGED_MAX) return { done: fail('deskFull') };
    return { list: [...list, item], done: ok({ item }) };
  });
  if (done.ok && !done.already) await audit(u.id, 'homeroom.stage', c.id, { kind: item.kind, ref: item.ref });
  return done;
}
/** Take an item off the teacher's desk. The class's teachers only. -> { ok } */
export async function unstage(u, c, id) {
  if (!(await H.canUseClass(u, c))) return fail('notFound');
  const it = (await storedOf(c.id)).find(x => x.id === String(id || ''));
  if (!it || !(await viewOf(u, it, 'en', null))) return fail('notStaged');
  // Taken off the list as it is now (another tab may have added or taken off one meanwhile).
  const gone = await change(c.id, list => (list.some(x => x.id === it.id) ? { list: list.filter(x => x.id !== it.id), done: true } : { done: false }));
  if (!gone) return fail('notStaged');
  await audit(u.id, 'homeroom.unstage', c.id, { kind: it.kind, ref: it.ref });
  return ok();
}
