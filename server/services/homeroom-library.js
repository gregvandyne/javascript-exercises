// The Hub catalog's My library section (docs/decisions.md "Hub catalog: My library section (29 Nov)"). The owner:
// "Activities you've built should show here. Or maybe a My Library section here above the Lessons and Lesson plans."
// It is the one My library (services/my-library.js libraryOf), narrowed to what the Hub can hand out, as catalog cards:
//   - game: the teacher's own Builder games that can go on a desk (homeroom-handouts.js handable); pick id: the game id,
//     handed out as any game is (HO.handOut);
//   - activity: their own activities of the set games (Arithmetic Lab, Time Master, Algebra Builder, Crossword...) whose
//     game can go on a desk; pick id 'A:<set id>', handed out as that game opening at the set (HO.handOut with setId:
//     the lesson options a game's Assign page sends, chapter=<set>&lock=1);
//   - plan: their own Classroom lesson plans of this class's school; pick id 'P:<lesson id>', handed out as the class
//     page assigns one (HO.handOutPlan: services/lessons.js assign, to these students, with a due day).
// Left out, because the Hub can't hand them out: Manipulatives boards (the Hub hands out a tool's live room, not a saved
// board), Figures worksheets and tests (Figures is on My desk only in the Hub), books the teacher made (Reading hands out
// Story Library books), live quiz sets (hosted live: they are under Live games already), rubrics, and what colleagues
// share read only (a colleague's lesson plan is copied first, then assigned).
// Titles are the teacher's own words; nothing here is sent to an AI. Students never get a catalog (the Hub's own gate).
import * as ML from './my-library.js';
import * as HO from './homeroom-handouts.js';
import * as games from './games.js';
import { SHELF_INFO } from '../learn.js';

/** The library kinds the Hub hands out, and their pick ids. */
export const HUB_KINDS = ['game', 'activity', 'plan'];
export const pickOf = it => (it.kind === 'activity' ? `A:${it.id}` : it.kind === 'plan' ? `P:${it.id}` : it.id);
const MAX = 200;

/**
 * The teacher's library items the Hub can hand out in this class, newest change first:
 * [{ id (the pick id), kind, icon, title, kindLine (what it is: the library's own line), sub (search words), subject?,
 *    grades? ({ from, to }), updatedAt }].
 */
export function hubLibrary(u, c, { t, locale = 'en' } = {}) {
  if (!ML.hasLibrary(u) || !c) return [];
  const opts = { limit: MAX, shared: false, ...(t ? { t } : {}), locale };
  const gameOk = new Map();
  const handable = id => { if (!gameOk.has(id)) gameOk.set(id, HO.handable(u, games.getGame(id))); return gameOk.get(id); };
  const out = [];
  for (const kind of HUB_KINDS) {
    for (const it of ML.libraryOf(u, { ...opts, type: kind }).items) {
      if (it.readOnly) continue;
      if (kind === 'game' && !HO.handable(u, it.row)) continue;
      if (kind === 'activity' && !(it.cover && handable(it.cover.gameId))) continue;
      if (kind === 'plan' && it.schoolId !== c.school_id) continue;
      const slug = kind === 'activity' && it.cover ? it.cover.slug : '';
      const info = slug ? SHELF_INFO[slug] : null;
      out.push({ id: pickOf(it), kind, icon: it.icon, title: it.title, kindLine: it.subtitle, sub: `${it.subtitle} ${kind}`,
        ...(info ? { subject: info.subject, grades: { from: info.from, to: info.to } } : {}), updatedAt: it.updatedAt });
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1));
}
