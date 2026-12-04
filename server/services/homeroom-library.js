// The Hub catalog's My library section (docs/decisions.md "Hub catalog: My library section (29 Nov)"). The owner:
// "Activities you've built should show here. Or maybe a My Library section here above the Lessons and Lesson plans."
// It is the one My library (services/my-library.js libraryOf), narrowed to what the Hub can hand out, as catalog cards:
//   - game: the teacher's own Builder games that can go on a desk (homeroom-handouts.js handable); pick id: the game id,
//     handed out as any game is (HO.handOut);
//   - activity: their own activities of the set games (Arithmetic Lab, Time Master, Algebra Builder, Crossword...) whose
//     game can go on a desk; pick id 'A:<set id>', handed out as that game opening at the set (HO.handOut with setId:
//     the lesson options a game's Assign page sends, chapter=<set>&lock=1);
//   - plan: their own Classroom lesson plans of this class's school; pick id 'P:<lesson id>', handed out as the class
//     page assigns one (HO.handOutPlan: services/lessons.js assign, to these students, with a due day);
//   - board: their saved Manipulatives boards (docs/decisions.md "Hub: My library lists everything (1 Dec)"). The Hub has
//     no hand-out of a saved board (it hands out a tool's live room, under Teaching tools), so the card opens the board
//     (openHref, /manipulatives#board/<id>); tool is the board's tool, for its name in the search;
//   - worksheet: their Figures worksheets and tests: the card opens it (the Hub hands Figures out only on My desk);
//   - quiz: their live quiz sets: hosted live with the class (routes/homeroom.js), or opened when it isn't ready;
//   - deck: their slides (docs/decisions.md "Teacher decks (4 Dec 2026)"): the card opens the slideshow, in a Hub window
//     when the Hub has them (public/js/homeroom.js data-hrdeck), else its page.
// Left out: books the teacher made (Reading hands out Story Library books), rubrics, and what colleagues share read
// only (a colleague's lesson plan is copied first, then assigned).
// Titles are the teacher's own words; nothing here is sent to an AI. Students never get a catalog (the Hub's own gate).
import * as ML from './my-library.js';
import * as HO from './homeroom-handouts.js';
import * as games from './games.js';
import { SHELF_INFO } from '../learn.js';
import * as HF from './hub-files.js';

/** The library kinds the Hub lists, and their pick ids (a board, a worksheet and a quiz set are not picked: they open
 *  or host live, so their id is only a key). */
export const HUB_KINDS = ['game', 'activity', 'board', 'worksheet', 'plan', 'quiz', 'deck'];
export const OPEN_KINDS = ['board', 'worksheet', 'quiz', 'deck'];
export const pickOf = it => (it.kind === 'activity' ? `A:${it.id}` : it.kind === 'plan' ? `P:${it.id}` : OPEN_KINDS.includes(it.kind) ? `${it.kind}:${it.id}` : it.id);
const MAX = 200;

/**
 * The teacher's library items the Hub can hand out in this class, newest change first:
 * [{ id (the pick id), kind, icon, title, kindLine (what it is: the library's own line), sub (search words), subject?,
 *    grades? ({ from, to }), updatedAt, and for a board, worksheet or quiz set: ref (its own id), openHref, tool? }].
 */
export async function hubLibrary(u, c, { t, locale = 'en' } = {}) {
  if (!c) return [];
  // the teacher's own files kept in My library (services/hub-files.js): they open over the board, in any class
  const files = (await HF.listMine(u)).map(f => ({ id: `F:${f.id}`, kind: 'file', icon: f.kind === 'image' ? '🖼️' : f.kind === 'docx' ? '📝' : '📄', title: f.title,
    kindLine: t ? t(`homeroom.files.kind.${f.kind}`) : f.kind, sub: `${t ? t(`homeroom.files.kind.${f.kind}`) : f.kind} file ${f.kind} upload`, updatedAt: f.at, file: { id: f.id, kind: f.kind } }));
  if (!(await ML.hasLibrary(u))) return files;
  const opts = { limit: MAX, shared: false, ...(t ? { t } : {}), locale };
  const gameOk = new Map();
  const listed = async id => { if (!gameOk.has(id)) gameOk.set(id, await HO.listable(u, await games.getGame(id))); return gameOk.get(id); };
  const out = [...files];
  for (const kind of HUB_KINDS) {
    for (const it of (await ML.libraryOf(u, { ...opts, type: kind })).items) {
      if (it.readOnly) continue;
      if (kind === 'game' && !(await HO.listable(u, it.row))) continue;
      if (kind === 'activity' && !(it.cover && (await listed(it.cover.gameId)))) continue;
      if (kind === 'plan' && it.schoolId !== c.school_id) continue;
      const slug = kind === 'activity' && it.cover ? it.cover.slug : '';
      const info = slug ? SHELF_INFO[slug] : null;
      out.push({ id: pickOf(it), kind, icon: it.icon, title: it.title, kindLine: it.subtitle, sub: `${it.subtitle} ${kind}${kind === 'deck' ? ' slides slideshow powerpoint' : ''}${it.tool ? ` ${it.tool.replace(/-/g, ' ')}` : ''}`,
        ...(info ? { subject: info.subject, grades: { from: info.from, to: info.to } } : {}), updatedAt: it.updatedAt,
        ...(OPEN_KINDS.includes(kind) ? { ref: it.id, openHref: it.openHref, ...(it.tool ? { tool: it.tool } : {}) } : {}) });
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? 1 : -1));
}
