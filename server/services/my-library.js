// One My library (docs/decisions.md "One My library (29 Nov)"): everything a teacher made, of every kind, as one list in
// one shape. Before, each kind lived in its own place (Builder games on Build, an Arithmetic Lab activity only on that
// game's Assign page, boards in Manipulatives, worksheets in Figures, books in the Story Library...), so a class's
// Lessons tab could show "Assigned: Smoke test addition" while "My library" was empty. The class page's Lessons tab and
// Build (routes/game-shelf.js) draw this; Oomba's chat is meant to use it too ("find my ...", editing from anywhere).
//
// The API (all of it reads; nothing here changes anything, and nothing here is ever sent to an AI):
//
//   libraryOf(user, { type, q, classId, limit, cursor, shared, t, locale })
//     -> { items: [Item], next: cursor | null, kinds: [kind], filters: [{ key, kinds }] }
//     type     'all' (default), a filter key (FILTERS: 'games', 'activities', 'boards', 'worksheets', 'plans', 'books',
//              'quizzes', 'rubrics') or a kind ('game', 'activity', ...).
//     q        words to find in the title or what it is ("long division"); case and accents do not matter.
//     classId  a class the user may assign to: each item then says whether it is in that class (assigned, assignment).
//     limit    how many (default 60, at most 200); cursor: the `next` of the page before, to go on.
//     shared   false leaves out what colleagues shared with the user's schools (default true; marked readOnly).
//     t, locale  the reader's translator and language (default English) for subtitles and official games' titles.
//   Newest change first. The user's own things only, plus what their schools already share with them (lesson plans,
//   quiz sets, rubrics), never another teacher's private things. Students, kids and guests have no library: [].
//
//   Item = { kind, key ('kind:id'), id, title (the teacher's own words), icon (an emoji), cover ({ gameId, slug } of the
//     game whose cover it shows, or null), subtitle ("Arithmetic Lab activity · 10 problems", "Board · Base Ten Blocks"),
//     updatedAt (ms), openHref, editHref (null when it can't be edited here: read only), readOnly, owner (a colleague's
//     name, for shared items), assignable ('toggle': + Assign / ✓ Assigned right here; 'page': its Assign page;
//     'live': started live with the class; false), assignHref (the Assign page, for 'page'), assigned (with classId:
//     true / false, null when it can't be in a class), assignment ({ classLessonId } or null), actions: { duplicate,
//     delete | archive: { api, method } } (only those this kind already has; the endpoints are its own) }.
//   An item's database row is on it as `row` (not enumerable: never in JSON).
//
//   collectionOf(user, folderId, { classId, t, locale }) -> { folder, own, items: [Item] } | null: a collection (a
//     game folder) in its order, every kind in it, only what this user can open.
//   assignedIn(classId) -> Map('kind:id' -> { classLessonId }): what a class has, every kind, in two queries.
//   itemOf(user, kind, id, opts) -> Item | null: one of the user's things (or one shared with them).
//   hasLibrary(user): whether this person has a library at all.
import { q } from '../db.js';
import { sql } from '../db/dialect.js';
import { tEn } from '../i18n/index.js';
import { accountKind } from '../auth.js';
import { config } from '../config.js';
import * as S from './schools.js';
import * as games from './games.js';
import * as GS from './game-sets.js';
import * as M from './manipulatives.js';
import * as Fig from './figures.js';
import * as SB from './storybook.js';
import * as F from './game-folders.js';
import * as SA from './set-assign.js';
import { canHost as liveCanHost } from './classlive-access.js';
import { liveOn } from './classlive-sessions.js';
import { gameHidden, mayListHidden, unlisted } from './game-focus.js';
import { liveGameOf } from '../live/live-games.js';
import { TOOLS } from '../../public/js/manip-data.js';
import * as TD from './teacher-decks.js';

import { filterAsync } from '../db/each.js';

/** The kinds, in the order the filters show them. */
export const KINDS = ['game', 'activity', 'board', 'worksheet', 'plan', 'book', 'quiz', 'rubric', 'deck'];
/** The type filters (the chips): All, then one per kind. */
export const FILTERS = [{ key: 'all', kinds: KINDS }, { key: 'games', kinds: ['game'] }, { key: 'activities', kinds: ['activity'] },
  { key: 'boards', kinds: ['board'] }, { key: 'worksheets', kinds: ['worksheet'] }, { key: 'plans', kinds: ['plan'] },
  { key: 'books', kinds: ['book'] }, { key: 'quizzes', kinds: ['quiz'] }, { key: 'rubrics', kinds: ['rubric'] }, { key: 'decks', kinds: ['deck'] }];
/** A filter key or a kind -> the filter ('all' for anything else). */
export const filterOf = type => FILTERS.find(f => f.key === type) || FILTERS.find(f => f.kinds.length === 1 && f.kinds[0] === type) || FILTERS[0];
export const MAX_LIMIT = 200;
/** The most rows read of one kind when the list is searched (the words are matched here, in any language). */
const SEARCH_CAP = 500;
/** An emoji per kind (a Builder game shows its own). */
export const ICONS = { game: '🎮', activity: '🧩', board: '🧮', worksheet: '📐', test: '📝', plan: '📚', book: '📖', quiz: '📡', rubric: '📏', deck: '🖼️' };

/** A grown-up's or a teacher's account has a library (the same people as Build's "All my games" shelf with Find Oomba
 *  games: services/game-shelf.js shelfOn). Students, kids and guests never do. */
export const hasLibrary = async u => !!u && !u.is_guest && !u.banned && (['grownup', 'staff'].includes(await accountKind(u)) || u.signup_as === 'teacher');

/** The kinds this person can make (each with the check its own page already has). */
export async function kindsFor(u) {
  if (!(await hasLibrary(u))) return [];
  const staff = await S.isSchoolStaff(u);
  return await filterAsync(
    KINDS,
    async k => (k === 'board' ? await M.canHost(u) : k === 'worksheet' ? await Fig.canMake(u) : k === 'book' ? await SB.canMake(u)
      : k === 'quiz' ? liveOn() && (await liveCanHost(u)) : k === 'plan' || k === 'rubric' ? staff : k === 'deck' ? await TD.canMake(u) : true)
  );
}

// ---------------------------------------------------------------- the cursor (newest first, then kind, then id)
const rank = k => KINDS.indexOf(k);
const before = (a, b) => (a.updatedAt !== b.updatedAt ? a.updatedAt > b.updatedAt : rank(a.kind) !== rank(b.kind) ? rank(a.kind) < rank(b.kind) : a.id > b.id);
const encode = it => Buffer.from(JSON.stringify([it.updatedAt, it.kind, it.id])).toString('base64url');
function decode(c) {
  if (!c) return null;
  try { const [at, kind, id] = JSON.parse(Buffer.from(String(c), 'base64url').toString()); return Number.isFinite(at) && KINDS.includes(kind) && typeof id === 'string' ? { updatedAt: at, kind, id } : null; } catch { return null; }
}
/** SQL narrowing a kind's rows to those after the cursor: (at, id) with the id bound set by the kinds' order. */
function afterSql(kind, cur, atCol, idCol) {
  if (!cur) return { sql: '', params: [] };
  const idBound = rank(kind) > rank(cur.kind) ? '￿' : rank(kind) < rank(cur.kind) ? '' : cur.id;
  return { sql: ` AND (${atCol} < ? OR (${atCol} = ? AND ${idCol} < ?))`, params: [cur.updatedAt, cur.updatedAt, idBound] };
}
const fold = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
const matches = (it, words) => { if (!words.length) return true; const h = fold(`${it.title} ${it.subtitle}`); return words.every(w => h.includes(w)); };
const placeholders = list => list.map(() => '?').join(',');
const json = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

// ---------------------------------------------------------------- each kind: its rows and its item
// rows(u, { ids, own, cur, limit }) reads the rows (own: the user's own; ids: these, whoever owns them, for a collection);
// item(u, r, ctx) shapes one. Every read is one query on an owner (or primary key) index: no query per row.
const SIZE_UNIT = { 'arithmetic-lab': 'problems', 'time-master': 'problems', 'fraction-lab': 'problems', 'algebra-builder': 'questions', 'atlas-quest': 'questions', crossword: 'words', 'word-hunt': 'words', flashcards: 'cards', 'typing-zoo': 'characters', 'mistake-hunt': 'mistakes' };
const toolName = slug => (TOOLS.find(x => x.slug === slug) || {}).name || slug;
const ownerName = 'COALESCE(NULLIF(m.roster_name,\'\'), us.display_name, us.username) owner_name';
/** Rows shared with this person's schools, not their own (lesson plans, quiz sets, rubrics: the rules those pages have). */
const staffSchoolIds = async u => (await F.staffSchools(u)).map(s => s.id);

function base(kind, r, extra) {
  const it = { kind, key: `${kind}:${r.id}`, id: r.id, title: '', icon: ICONS[kind], cover: null, subtitle: '', updatedAt: r.at || 0, openHref: '', editHref: null,
    readOnly: false, owner: null, assignable: false, assignHref: null, assigned: null, assignment: null, actions: {}, ...extra };
  Object.defineProperty(it, 'row', { value: r, enumerable: false });
  return it;
}

const SPECS = {
  game: {
    async rows(u, { ids, cur, limit }) {
      const a = afterSql('game', cur, 'g.updated_at', 'g.id');
      if (ids) return await filterAsync(
        await q.all(`SELECT g.*, g.updated_at at FROM games g WHERE g.id IN (${placeholders(ids)}) AND g.status!='deleted'`, ...ids),
        async g => (await games.canView(u, g)) && !(await unlisted(u, g))
      );
      // A game nothing was built in yet is not a draft to list (Build's rule: games.myGames started).
      return await q.all(`SELECT g.*, g.updated_at at FROM games g WHERE g.owner_id=? AND g.status!='deleted' AND g.source!='seed'
        AND (g.current_version_id IS NOT NULL OR EXISTS (SELECT 1 FROM builder_turns bt WHERE bt.game_id=g.id))${a.sql} ORDER BY g.updated_at DESC, g.id DESC LIMIT ?`, u.id, ...a.params, limit);
    },
    item(u, r, { t, locale }) {
      const seed = r.source === 'seed', g = seed ? games.localizeGame(r, locale) : r, mine = r.owner_id === u.id && !seed;
      const draft = !r.published_version_id;
      const lg = seed ? liveGameOf(r) : null, liveOnly = !!(lg && !lg.play);
      const setFirst = seed && SA.needsSet(r);
      return base('game', r, {
        title: g.title, icon: r.icon || ICONS.game, cover: { gameId: r.id, slug: r.slug },
        subtitle: seed ? t('myLibrary.sub.oomba') : draft ? t('myLibrary.sub.gameDraft') : t('myLibrary.sub.game'),
        openHref: r.published_version_id || seed ? `/g/${r.slug}` : `/studio/${r.id}`, editHref: mine ? `/studio/${r.id}` : null, readOnly: !mine,
        assignable: setFirst || liveOnly || (mine && draft) ? 'page' : 'toggle', assignHref: `/teach/assign?id=${r.id}`,
        actions: mine ? { delete: { api: `/api/studio/${r.id}/delete`, method: 'POST' } } : {},
      });
    },
  },
  activity: {
    async rows(u, { ids, cur, limit }) {
      const slugs = [...GS.SET_GAMES.keys()];
      const a = afterSql('activity', cur, 's.updated_at', 's.id');
      const sql = `SELECT s.id, s.game_id, s.owner_id, s.items, s.title, s.updated_at at, g.slug, g.title game_title, g.icon, g.cover, g.source, g.l10n, g.status
        FROM game_sets s JOIN games g ON g.id=s.game_id WHERE g.source='seed' AND g.slug IN (${placeholders(slugs)})`;
      const rows = ids ? await q.all(`${sql} AND s.id IN (${placeholders(ids)}) AND s.owner_id=?`, ...slugs, ...ids, u.id)
        : await q.all(`${sql} AND s.owner_id=?${a.sql} ORDER BY s.updated_at DESC, s.id DESC LIMIT ?`, ...slugs, u.id, ...a.params, limit);
      // A Homeroom lesson keeps its versions as sets of its own (services/homeroom-lessons.js): those are the lesson's,
      // not activities the teacher made, so they are left out (one query for all of the teacher's lessons).
      const hr = new Set();
      for (const h of await q.all('SELECT base, versions FROM homeroom_lessons WHERE owner_id=?', u.id)) {
        const b = json(h.base, {}); if (b && b.set) hr.add(b.set);
        for (const v of json(h.versions, [])) if (v && v.set) hr.add(v.set);
      }
      // A hidden official game (ARCADE off, services/game-focus.js) only for a teacher whose class has it assigned
      // (mayListHidden: not the platform admin for being one), once per game.
      const listed = new Map(), isListed = async r => { if (!listed.has(r.game_id)) listed.set(r.game_id, !gameHidden({ source: 'seed', slug: r.slug }) || (await mayListHidden(u, { id: r.game_id }))); return listed.get(r.game_id); };
      return await filterAsync(rows, async r => !hr.has(r.id) && (await isListed(r)));
    },
    item(u, r, { t, locale }) {
      const items = json(r.items, []); if (!Array.isArray(items) || !items.length) return null;
      const g = games.localizeGame({ id: r.game_id, slug: r.slug, title: r.game_title, source: 'seed', l10n: r.l10n }, locale);
      const n = GS.sizeOf(r.slug, items), unit = SIZE_UNIT[r.slug] || 'questions';
      return base('activity', r, {
        title: r.title || GS.labelOf(r.slug, items), icon: r.icon || ICONS.activity, cover: { gameId: r.game_id, slug: r.slug },
        subtitle: t('myLibrary.sub.activity', { game: g.title, size: t(`myLibrary.size.${unit}`, { count: n }) }),
        openHref: `/play/${r.slug}?chapter=${r.id}&lock=1`, editHref: SA.editorHref({ slug: r.slug }),
        assignable: 'page', assignHref: `/teach/assign?id=${r.game_id}&opts=${encodeURIComponent(SA.setOptions(r.id))}`,
        actions: { duplicate: { api: `/api/games/${r.game_id}/sets/${r.id}/duplicate`, method: 'POST' }, delete: { api: `/api/games/${r.game_id}/sets/${r.id}`, method: 'DELETE' } },
      });
    },
  },
  board: {
    can: async u => await M.canHost(u),
    async rows(u, { ids, cur, limit }) {
      const at = 'MAX(b.created_at, b.updated_at)', a = afterSql('board', cur, at, 'b.id');
      if (ids) return await q.all(`SELECT b.id, b.tool, b.title, b.kind bkind, ${at} at FROM manip_boards b WHERE b.id IN (${placeholders(ids)}) AND b.owner_id=?`, ...ids, u.id);
      return await q.all(`SELECT b.id, b.tool, b.title, b.kind bkind, ${at} at FROM manip_boards b WHERE b.owner_id=?${a.sql} ORDER BY at DESC, b.id DESC LIMIT ?`, u.id, ...a.params, limit);
    },
    item(u, r, { t }) {
      return base('board', r, {
        title: r.title, subtitle: t(r.bkind === 'recent' ? 'myLibrary.sub.boardRecent' : 'myLibrary.sub.board', { tool: toolName(r.tool) }), tool: r.tool,
        openHref: `/manipulatives#board/${r.id}`, editHref: `/manipulatives#board/${r.id}`, assignable: 'live',
        actions: { duplicate: { api: `/api/manipulatives/boards/${r.id}/duplicate`, method: 'POST' }, delete: { api: `/api/manipulatives/boards/${r.id}/delete`, method: 'POST' } },
      });
    },
  },
  worksheet: {
    can: async u => await Fig.canMake(u),
    async rows(u, { ids, cur, limit }) {
      const a = afterSql('worksheet', cur, 's.updated_at', 's.id');
      const sql = `SELECT s.id, s.title, s.grade, s.purpose, s.updated_at at, (SELECT COUNT(*) FROM question_set_items i WHERE i.set_id=s.id) n FROM question_sets s
        WHERE s.owner_id=? AND s.purpose IN ('worksheet','test')`;
      if (ids) return await q.all(`${sql} AND s.id IN (${placeholders(ids)})`, u.id, ...ids);
      return await q.all(`${sql}${a.sql} ORDER BY s.updated_at DESC, s.id DESC LIMIT ?`, u.id, ...a.params, limit);
    },
    item(u, r, { t }) {
      const test = r.purpose === 'test';
      return base('worksheet', r, {
        title: r.title, icon: test ? ICONS.test : ICONS.worksheet, test,
        subtitle: t(test ? 'myLibrary.sub.test' : 'myLibrary.sub.worksheet', { count: r.n }),
        openHref: `/figures/worksheets/${r.id}`, editHref: `/figures/worksheets/${r.id}`, printHref: `/figures/worksheets/${r.id}/print`, assignable: 'toggle',
        actions: { delete: { api: `/api/figures/worksheets/${r.id}/delete`, method: 'POST' } },
      });
    },
  },
  plan: {
    can: async u => await S.isSchoolStaff(u),
    async rows(u, { ids, cur, limit, shared }) {
      const a = afterSql('plan', cur, 'l.updated_at', 'l.id');
      const cols = `l.id, l.title, l.school_id, l.owner_id, l.shared, l.updated_at at, (SELECT COUNT(*) FROM lesson_steps s WHERE s.lesson_id=l.id) steps`;
      const sch = await staffSchoolIds(u);
      const sharedSql = sch.length ? `SELECT ${cols}, ${ownerName} FROM lessons l JOIN users us ON us.id=l.owner_id LEFT JOIN school_members m ON m.school_id=l.school_id AND m.user_id=l.owner_id
        WHERE l.kind='lesson' AND l.archived_at IS NULL AND l.shared=1 AND l.owner_id!=? AND l.school_id IN (${placeholders(sch)})` : '';
      if (ids) {
        const own = await q.all(`SELECT ${cols}, '' owner_name FROM lessons l WHERE l.id IN (${placeholders(ids)}) AND l.owner_id=? AND l.kind='lesson' AND l.archived_at IS NULL`, ...ids, u.id);
        return sharedSql ? [...own, ...(await q.all(`${sharedSql} AND l.id IN (${placeholders(ids)})`, u.id, ...sch, ...ids))] : own;
      }
      const own = await q.all(`SELECT ${cols}, '' owner_name FROM lessons l WHERE l.owner_id=? AND l.kind='lesson' AND l.archived_at IS NULL${a.sql} ORDER BY l.updated_at DESC, l.id DESC LIMIT ?`, u.id, ...a.params, limit);
      return shared && sharedSql ? [...own, ...(await q.all(`${sharedSql}${a.sql} ORDER BY l.updated_at DESC, l.id DESC LIMIT ?`, u.id, ...sch, ...a.params, limit))] : own;
    },
    item(u, r, { t }) {
      const mine = r.owner_id === u.id;
      return base('plan', r, {
        title: r.title, subtitle: t('myLibrary.sub.plan', { count: r.steps }), schoolId: r.school_id,
        openHref: `/teach/lessons/${r.id}`, editHref: mine ? `/teach/lessons/${r.id}` : null, readOnly: !mine, owner: mine ? null : r.owner_name || '',
        // A colleague's lesson plan is copied first, then assigned (services/lessons.js assign): read only here.
        assignable: mine ? 'toggle' : false,
        actions: mine ? { duplicate: { api: `/api/lessons/${r.id}/copy`, method: 'POST' }, delete: { api: `/api/lessons/${r.id}/delete`, method: 'POST' } }
          : { duplicate: { api: `/api/lessons/${r.id}/copy`, method: 'POST' } },
      });
    },
  },
  book: {
    can: async u => await SB.canMake(u),
    async rows(u, { ids, cur, limit }) {
      const a = afterSql('book', cur, 'b.updated_at', 'b.id');
      if (ids) return await q.all(`SELECT b.id, b.title, b.kind bkind, b.updated_at at FROM made_books b WHERE b.id IN (${placeholders(ids)}) AND b.owner_id=?`, ...ids, u.id);
      return await q.all(`SELECT b.id, b.title, b.kind bkind, b.updated_at at FROM made_books b WHERE b.owner_id=?${a.sql} ORDER BY b.updated_at DESC, b.id DESC LIMIT ?`, u.id, ...a.params, limit);
    },
    async item(u, r, { t }) {
      return base('book', r, {
        title: r.title || t('myLibrary.untitledBook'), subtitle: t(r.bkind === 'cyoa' ? 'myLibrary.sub.bookCyoa' : 'myLibrary.sub.book'),
        openHref: `/library/made/${r.id}/read`, editHref: `/library/make/${r.id}`, assignable: (await SB.canShare(u)) ? 'toggle' : false,
        actions: { duplicate: { api: `/api/library/make/${r.id}/duplicate`, method: 'POST' }, delete: { api: `/api/library/make/${r.id}/delete`, method: 'POST' } },
      });
    },
  },
  quiz: {
    can: async u => liveOn() && (await liveCanHost(u)),
    async rows(u, { ids, cur, limit, shared }) {
      const a = afterSql('quiz', cur, 'l.updated_at', 'l.id');
      const cols = `l.id, l.title, l.owner_id, l.school_id, l.shared, l.updated_at at, ${sql.jsonLength('l.items')} n`;
      const sch = (await S.isSchoolStaff(u)) ? await staffSchoolIds(u) : [];
      const sharedSql = sch.length ? `SELECT ${cols}, ${ownerName} FROM live_sets l JOIN users us ON us.id=l.owner_id LEFT JOIN school_members m ON m.school_id=l.school_id AND m.user_id=l.owner_id
        WHERE l.archived_at IS NULL AND l.shared=1 AND l.owner_id!=? AND l.school_id IN (${placeholders(sch)})` : '';
      if (ids) {
        const own = await q.all(`SELECT ${cols}, '' owner_name FROM live_sets l WHERE l.id IN (${placeholders(ids)}) AND l.owner_id=? AND l.archived_at IS NULL`, ...ids, u.id);
        return sharedSql ? [...own, ...(await q.all(`${sharedSql} AND l.id IN (${placeholders(ids)})`, u.id, ...sch, ...ids))] : own;
      }
      const own = await q.all(`SELECT ${cols}, '' owner_name FROM live_sets l WHERE l.owner_id=? AND l.archived_at IS NULL${a.sql} ORDER BY l.updated_at DESC, l.id DESC LIMIT ?`, u.id, ...a.params, limit);
      return shared && sharedSql ? [...own, ...(await q.all(`${sharedSql}${a.sql} ORDER BY l.updated_at DESC, l.id DESC LIMIT ?`, u.id, ...sch, ...a.params, limit))] : own;
    },
    async item(u, r, { t }) {
      const mine = r.owner_id === u.id;
      return base('quiz', r, {
        title: r.title, subtitle: t('myLibrary.sub.quiz', { count: r.n || 0 }), openHref: `/live/sets#${r.id}`, editHref: mine ? `/live/sets#${r.id}` : null,
        readOnly: !mine, owner: mine ? null : r.owner_name || '',
        // Sent as homework only while LIVE_HOMEWORK is on (routes/live.js); otherwise it is hosted live from its page.
        assignable: config.liveHomework && (await S.isSchoolStaff(u)) ? 'toggle' : false,
        actions: mine ? { duplicate: { api: `/api/live/sets/${r.id}/copy`, method: 'POST' }, archive: { api: `/api/live/sets/${r.id}/archive`, method: 'POST' } }
          : { duplicate: { api: `/api/live/sets/${r.id}/copy`, method: 'POST' } },
      });
    },
  },
  rubric: {
    can: async u => await S.isSchoolStaff(u),
    async rows(u, { ids, cur, limit, shared }) {
      const a = afterSql('rubric', cur, 'r.updated_at', 'r.id');
      const cols = `r.id, r.title, r.owner_id, r.school_id, r.shared, r.updated_at at, ${sql.jsonLength('r.criteria')} n`;
      const sch = await staffSchoolIds(u);
      const sharedSql = sch.length ? `SELECT ${cols}, ${ownerName} FROM rubrics r JOIN users us ON us.id=r.owner_id LEFT JOIN school_members m ON m.school_id=r.school_id AND m.user_id=r.owner_id
        WHERE r.shared=1 AND r.owner_id!=? AND r.school_id IN (${placeholders(sch)})` : '';
      if (ids) {
        const own = await q.all(`SELECT ${cols}, '' owner_name FROM rubrics r WHERE r.id IN (${placeholders(ids)}) AND r.owner_id=?`, ...ids, u.id);
        return sharedSql ? [...own, ...(await q.all(`${sharedSql} AND r.id IN (${placeholders(ids)})`, u.id, ...sch, ...ids))] : own;
      }
      const own = await q.all(`SELECT ${cols}, '' owner_name FROM rubrics r WHERE r.owner_id=?${a.sql} ORDER BY r.updated_at DESC, r.id DESC LIMIT ?`, u.id, ...a.params, limit);
      return shared && sharedSql ? [...own, ...(await q.all(`${sharedSql}${a.sql} ORDER BY r.updated_at DESC, r.id DESC LIMIT ?`, u.id, ...sch, ...a.params, limit))] : own;
    },
    item(u, r, { t }) {
      const mine = r.owner_id === u.id;
      return base('rubric', r, {
        title: r.title, subtitle: t('myLibrary.sub.rubric', { count: r.n || 0 }), openHref: `/teach/rubrics/${r.id}`, editHref: mine ? `/teach/rubrics/${r.id}` : null,
        readOnly: !mine, owner: mine ? null : r.owner_name || '',
        actions: mine ? { duplicate: { api: `/api/rubrics/${r.id}/copy`, method: 'POST' }, delete: { api: `/api/rubrics/${r.id}/delete`, method: 'POST' } }
          : { duplicate: { api: `/api/rubrics/${r.id}/copy`, method: 'POST' } },
      });
    },
  },
  // Slide decks (services/teacher-decks.js; docs/decisions.md "Teacher decks (4 Dec 2026)"): open is the slideshow.
  deck: {
    can: async u => await TD.canMake(u),
    async rows(u, { ids, cur, limit }) {
      return await TD.rowsOf(u, { ids, after: afterSql('deck', cur, 'updated_at', 'id'), limit });
    },
    item(u, r, { t }) {
      const d = json(r.deck, { slides: [] }), n = Array.isArray(d.slides) ? d.slides.length : 0;
      return base('deck', r, {
        title: r.title || t('decks.untitled'), subtitle: t('myLibrary.sub.deck', { count: n }),
        openHref: `/decks/${r.id}`, editHref: `/decks/${r.id}/edit`,
        actions: { duplicate: { api: `/api/decks/${r.id}/duplicate`, method: 'POST' }, delete: { api: `/api/decks/${r.id}/delete`, method: 'POST' } },
      });
    },
  },
};

// ---------------------------------------------------------------- what a class has
/** What is assigned to (or, for a book, shared with) a class now, of every kind: Map('kind:id' -> { classLessonId }).
 *  Two queries on the class's own indexes, whatever the library holds. */
export async function assignedIn(classId) {
  const out = new Map();
  if (!classId) return out;
  const put = (key, clid) => { if (!out.has(key)) out.set(key, { classLessonId: clid }); };
  for (const r of await q.all(`SELECT cl.id clid, cl.lesson_id, l.kind lkind, s.kind skind, s.game_id, s.options, s.set_id FROM class_lessons cl JOIN lessons l ON l.id=cl.lesson_id
    LEFT JOIN lesson_steps s ON s.lesson_id=l.id WHERE cl.class_id=? AND cl.removed_at IS NULL ORDER BY cl.position, cl.assigned_at`, String(classId))) {
    if (r.lkind === 'game' && r.skind === 'game' && r.game_id) {
      const ch = new URLSearchParams(r.options || '').get('chapter');
      if (ch && GS.SET_ID.test(ch)) put(`activity:${ch}`, r.clid);
      put(`game:${r.game_id}`, r.clid);
    } else if (r.lkind === 'proofread' && r.set_id) put(`activity:${r.set_id}`, r.clid);
    else if (r.skind === 'figures' && r.set_id) put(`worksheet:${r.set_id}`, r.clid);
    else if (r.lkind === 'homework' && r.skind === 'quiz' && r.set_id) put(`quiz:${r.set_id}`, r.clid);
    else if (r.lkind === 'lesson') put(`plan:${r.lesson_id}`, r.clid);
  }
  for (const r of await q.all('SELECT book_id FROM made_book_classes WHERE class_id=?', String(classId))) put(`book:${r.book_id}`, null);
  return out;
}
/** The classes each of these books is shared with: Map(bookId -> [classId]) (one query). */
export async function bookClassesOf(ids) {
  const out = new Map(); if (!ids.length) return out;
  for (let i = 0; i < ids.length; i += 400) {
    const part = ids.slice(i, i + 400);
    for (const r of await q.all(`SELECT book_id, class_id FROM made_book_classes WHERE book_id IN (${placeholders(part)})`, ...part)) { if (!out.has(r.book_id)) out.set(r.book_id, []); out.get(r.book_id).push(r.class_id); }
  }
  return out;
}
/** How many classes each of these lesson plans is in now: Map(lessonId -> n) (one query; Delete's question says so). */
export async function planClassCounts(ids) {
  const out = new Map(); if (!ids.length) return out;
  for (let i = 0; i < ids.length; i += 400) {
    const part = ids.slice(i, i + 400);
    for (const r of await q.all(`SELECT lesson_id, COUNT(*) n FROM class_lessons WHERE removed_at IS NULL AND lesson_id IN (${placeholders(part)}) GROUP BY lesson_id`, ...part)) out.set(r.lesson_id, r.n);
  }
  return out;
}
/** Is this item in this class now? -> { classLessonId } (null for a book: shared, with no lesson) or null. */
export const assignedTo = async (item, classId, have) => {
  if (have === undefined)
    have = await assignedIn(classId);

  return (have.has(item.key) ? have.get(item.key) : null);
};

async function finish(u, items, { classId = null } = {}) {
  if (!classId) return items;
  const have = await assignedIn(classId);
  for (const it of items) {
    const a = it.assignable ? await assignedTo(it, classId, have) : null;
    it.assigned = it.assignable && it.assignable !== 'live' ? !!a : null;
    it.assignment = a && a.classLessonId ? { classLessonId: a.classLessonId } : null;
  }
  return items;
}

// ---------------------------------------------------------------- the library
/**
 * Everything this person made (and what their schools share with them), newest change first. See the top of the file.
 */
export async function libraryOf(
  user,
  { type = 'all', q: words = '', classId = null, limit = 60, cursor = null, shared = true, t = tEn, locale = 'en' } = {}
) {
  const f = filterOf(type), mine = new Set(await kindsFor(user));
  const kinds = f.kinds.filter(k => mine.has(k));
  const out = { items: [], next: null, kinds: [...mine], filters: FILTERS.filter(x => x.key === 'all' || x.kinds.some(k => mine.has(k))) };
  if (!kinds.length) return out;
  const n = Math.max(1, Math.min(MAX_LIMIT, Math.floor(+limit) || 60));
  const ws = fold(words).split(/\s+/).filter(Boolean).slice(0, 8);
  const cur = decode(cursor);
  const ctx = { t, locale };
  let all = [];
  for (const k of kinds) {
    const rows = await SPECS[k].rows(user, { cur: ws.length ? null : cur, limit: ws.length ? SEARCH_CAP : n + 1, shared });
    for (const r of rows) { const it = await SPECS[k].item(user, r, ctx); if (it && matches(it, ws) && (!cur || before(cur, it))) all.push(it); }
  }
  all.sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));
  if (all.length > n) { all = all.slice(0, n); out.next = encode(all[n - 1]); }
  out.items = await finish(user, all, { classId });
  return out;
}

/** Items by reference ([{ kind, id }]), in the order given, each only when this person can open it. */
export async function itemsByRef(user, refs, { classId = null, t = tEn, locale = 'en' } = {}) {
  const byKind = new Map();
  for (const r of refs) { if (!SPECS[r.kind]) continue; if (!byKind.has(r.kind)) byKind.set(r.kind, []); byKind.get(r.kind).push(String(r.id)); }
  const found = new Map(), ctx = { t, locale }, mine = new Set(await kindsFor(user));
  for (const [k, ids] of byKind) {
    // A kind this person can't open any more (a lapsed tool): its items are left out, as its own page leaves them out.
    if (k !== 'game' && !mine.has(k)) continue;
    for (let i = 0; i < ids.length; i += 400) {
      for (const r of await SPECS[k].rows(user, { ids: ids.slice(i, i + 400), shared: true })) { const it = await SPECS[k].item(user, r, ctx); if (it) found.set(it.key, it); }
    }
  }
  return await finish(user, refs.map(r => found.get(`${r.kind}:${r.id}`)).filter(Boolean), { classId });
}
/** One item (the user's own, or shared with them), or null. */
export const itemOf = async (user, kind, id, opts = {}) => ((await hasLibrary(user)) ? (await itemsByRef(user, [{ kind, id }], opts))[0] || null : null);

/** A collection in its order, every kind, only what this person can open (F.itemsIn's rules). -> { folder, own, items } | null */
export async function collectionOf(user, folderId, opts = {}) {
  const f = await F.getFolder(folderId); if (!f || !(await F.canSee(user, f))) return null;
  return { folder: f, own: f.owner_id === (user && user.id), items: await itemsByRef(user, await F.itemsIn(user, f.id), opts) };
}
