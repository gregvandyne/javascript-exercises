// Game queries: visibility rules, rails for the home page, search, ratings, saves, scores, versions.
// Reused from the starter. Changes: canView is the single visibility gate (also respects report auto-hide),
// search also returns builders, and versions carry review status for updates to published games.
import { uid, now, q, tx } from '../db.js';
import * as presence from './presence.js';
import { current } from '../i18n/index.js';
import { queueShot } from './shots.js';
import { OFFICIAL } from '../auth.js';
import * as funnel from './funnel.js';
import { hasProfanity, personalInfo, looksLikeLinkCode } from './textfilter.js';

import { COURSE_GAME_SLUGS } from './course-catalog.js';
import { hiddenSql } from './game-focus.js';
import { config } from '../config.js';
import { canonicalSlug, SLUG_ALIASES } from './slug-aliases.js';
export const CATEGORIES = [
  ['arcade', '🕹️', 'Arcade'], ['sports', '⚽', 'Sports'], ['puzzle', '🧩', 'Puzzle'], ['words', '🔤', 'Words'],
  ['board', '🎲', 'Board'], ['adventure', '🗺️', 'Adventure'], ['learning', '📚', 'Learning'], ['music', '🎵', 'Music'], ['silly', '🤪', 'Silly']
];
export const CATEGORY_KEYS = CATEGORIES.map(c => c[0]);
export const categoryInfo = k => { const c = CATEGORIES.find(x => x[0] === k) || CATEGORIES[0]; return { key: c[0], icon: c[1], label: c[2] }; };
export const COVERS = ['sunset', 'ocean', 'forest', 'candy', 'night', 'lava', 'mint', 'gold'];
/** Sharing levels, narrow to wide (the Studio's share dialog lists them in this order). 'family' (the owner and their
 *  linked children) is for grown-up builders only, and 'class' and 'school' for kids only (services/schools.js
 *  sharingOptions says who may pick what). */
export const VISIBILITIES = ['private', 'family', 'friends', 'class', 'school', 'public'];
export const ORIENTATIONS = ['any', 'portrait', 'landscape'];

export const slugify = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'game';
export async function uniqueSlug(title, exceptId = null) {
  const base = slugify(title); let s = base, i = 2;
  while (SLUG_ALIASES.has(s) || (await q.get('SELECT 1 FROM games WHERE slug=? AND id IS DISTINCT FROM ?', s, exceptId))) s = `${base}-${i++}`;
  return s;
}

export const getGame = async id => (id ? await q.get('SELECT * FROM games WHERE id=?', id) : null) || null;
// An old slug (services/slug-aliases.js) finds the game under its new one.
export const getGameBySlug = async slug => (await q.get('SELECT * FROM games WHERE slug=?', String(canonicalSlug(slug) || ''))) || null;
export const getVersion = async id => (id ? await q.get('SELECT * FROM game_versions WHERE id=?', id) : null) || null;
export const getOwner = async game => (await q.get('SELECT id, username, display_name, avatar, color, photo_at, account_type, is_guest FROM users WHERE id=?', game.owner_id)) || null;

/** Same school (both active members)? Games shared with 'My school' are for schoolmates. */
export const sameSchool = async (a, b) => !!(a && b && (await q.get("SELECT 1 FROM school_members x JOIN school_members y ON y.school_id=x.school_id WHERE x.user_id=? AND y.user_id=? AND x.status='active' AND y.status='active'", a, b)));
export async function areFriends(a, b) {
  if (!a || !b) return false;
  return !!(await q.get("SELECT 1 FROM friends WHERE user_id=? AND friend_id=? AND status='accepted'", a, b));
}

// ---------------------------------------------------------------- "Share with my classes" (visibility 'class')
// The one place that knows the class rule. canView and visibleWhere both use CLASS_SQL, so they can't disagree
// (tests/unit/class-sharing.test.js compares them across a matrix of viewers and games).

/** "Classroom c is live for person <who>": an active member of the class (student or teacher) who is still an active
 *  member of its school. (c must already be joined as a non-archived classroom of a non-archived school.) */
const LIVE_IN_CLASS = who => `EXISTS (SELECT 1 FROM class_members m JOIN school_members sm ON sm.school_id=c.school_id
    AND sm.user_id=m.user_id AND sm.status='active' WHERE m.class_id=c.id AND m.user_id=${who} AND m.status='active')`;
/** The live classes of game g: chosen by the owner, not taken off by a teacher, class and school not archived, and the
 *  owner still a live member of the class. A JOIN fragment on game_classes gc / classrooms c / schools s. */
const LINK_JOINS = `JOIN classrooms c ON c.id=gc.class_id AND c.archived_at IS NULL
    JOIN schools s ON s.id=c.school_id AND s.archived_at IS NULL`;
const LIVE_LINK_WHERE = `gc.removed_at IS NULL AND ${LIVE_IN_CLASS('g.owner_id')}`;
/** Is the viewer (param) an active school admin of class c's school? */
const SCHOOL_ADMIN_OF_C = "EXISTS (SELECT 1 FROM school_members a WHERE a.school_id=c.school_id AND a.user_id=? AND a.role='admin' AND a.status='active')";
/** The classes a viewer (param) can see class games in: the ones they are a live member of, and every class of a school
 *  they are an active admin of. Not correlated with the outer query, so SQLite builds it once per query. Params: 2× viewer. */
const VIEWER_CLASSES = `SELECT vm.class_id FROM class_members vm JOIN classrooms vc ON vc.id=vm.class_id
      JOIN school_members vsm ON vsm.school_id=vc.school_id AND vsm.user_id=vm.user_id AND vsm.status='active'
      WHERE vm.user_id=? AND vm.status='active'
    UNION SELECT ac.id FROM school_members a JOIN classrooms ac ON ac.school_id=a.school_id
      WHERE a.user_id=? AND a.role='admin' AND a.status='active'`;
/** The class branch of THE rule (used by canView AND visibleWhere). Params: viewerId, viewerId.
 *  A 'class' game reaches a viewer through any of its live classes (chosen by the owner, not taken off, class and
 *  school not archived, owner still a live member) when the viewer is a live member of that class or a school admin of
 *  its school (they moderate what is shared inside their classes). Driven from the viewer's own classes, so its cost
 *  follows the viewer's classes, not the number of class games on the site. */
export const CLASS_SQL = `(g.visibility='class' AND g.id IN (SELECT gc.game_id FROM game_classes gc ${LINK_JOINS}
    JOIN games og ON og.id=gc.game_id
    JOIN class_members om ON om.class_id=c.id AND om.user_id=og.owner_id AND om.status='active'
    JOIN school_members osm ON osm.school_id=c.school_id AND osm.user_id=og.owner_id AND osm.status='active'
    WHERE gc.removed_at IS NULL AND gc.class_id IN (${VIEWER_CLASSES})))`;
/** Does this game reach this viewer through one of its classes? (The same SQL as listings use.) */
const classReach = async (userId, gameId) => !!(await q.get(`SELECT 1 FROM games g WHERE g.id=? AND ${CLASS_SQL}`, gameId, userId, userId));

// ---------------------------------------------------------------- "My family" (visibility 'family', grown-up builders)
// The one place that knows the family rule, used by canView AND visibleWhere: a grown-up's 'family' game reaches the
// children linked to the family they own (a confirmed link, not a pending request, not unlinked). Nobody else: not
// another family's children, not the grown-up's connections. Which children belong to a grown-up is never shown
// anywhere public; this rule only decides who may open the game.
const LINKED_CHILD = "fc.status='linked' AND fc.unlinked_at IS NULL";
const FAMILY_SQL = `SELECT 1 FROM families f JOIN family_children fc ON fc.family_id=f.id WHERE f.owner_id=? AND fc.child_id=? AND ${LINKED_CHILD}`;
/** Is viewerId a linked child of the family ownerId owns? */
export const inFamilyOf = async (ownerId, viewerId) => !!(ownerId && viewerId && (await q.get(FAMILY_SQL, ownerId, viewerId)));
/** The family branch of visibleWhere. Params: viewerId. */
const FAMILY_WHERE = `(g.visibility='family' AND g.owner_id IN (SELECT f.owner_id FROM families f JOIN family_children fc ON fc.family_id=f.id WHERE fc.child_id=? AND ${LINKED_CHILD}))`;

// ---------------------------------------------------------------- "Everyone" (visibility 'public') and PUBLIC_GAMES
// The owner (24 Nov 2026; docs/decisions.md "No public games: share with connections and classes"): players no longer
// publish games for everyone. With PUBLIC_GAMES off (config.publicGames, the default) only the official games (seed-games/,
// by Oomba Academy) are open to everyone. A player's game that was already public before is not changed in the database:
// it is read as shared with its maker's connections and classes, so a link a classmate was given still works:
//   connections: accepted friends (a grown-up's are other grown-ups), a family link either way (the grown-up and their
//   linked child), and the people in a live class with the maker (students and teachers).
// The maker and the platform admin always open it; anyone else (and a signed-out visitor) gets the normal "not shared"
// page, and it is on no list for them. 'My school' follows the same rule (legacySchool below). PUBLIC_GAMES=1 brings back
// the old rules (public is everyone, school is the school) and both options.
/** Is this game open to everyone (signed out too)? */
export const openToAll = g => !!(g && g.visibility === 'public' && (config.publicGames || g.source === 'seed'));
/** A player's game left at 'public' from before, while PUBLIC_GAMES is off: its maker's connections and classes only. */
export const legacyPublic = g => !!(g && g.visibility === 'public' && !openToAll(g));
/** 'My school' is not offered either while PUBLIC_GAMES is off (the owner: "only with your connections and classrooms"):
 *  a game left at 'school' from before reaches its maker's connections and classes, like an older public game. */
export const legacySchool = g => !!(g && g.visibility === 'school' && !config.publicGames);
/** Either of the two: a game left at a level nobody can pick now, read as "Friends and classes". */
export const legacyWide = g => legacyPublic(g) || legacySchool(g);
/** SQL: g is open to everyone. */
export const OPEN_SQL = () => (config.publicGames ? "g.visibility='public'" : "(g.visibility='public' AND g.source='seed')");
/** SQL: the person (who, e.g. '?') is connected to the person ownerExpr: friends, a family link either way, or in a live
 *  class together. Four params of who. */
const CONNECTED_SQL = (ownerExpr, who = '?') => `(${ownerExpr} IN (SELECT friend_id FROM friends WHERE user_id=${who} AND status='accepted')
    OR ${ownerExpr} IN (SELECT f.owner_id FROM families f JOIN family_children fc ON fc.family_id=f.id WHERE fc.child_id=${who} AND ${LINKED_CHILD})
    OR ${ownerExpr} IN (SELECT fc.child_id FROM families f JOIN family_children fc ON fc.family_id=f.id WHERE f.owner_id=${who} AND ${LINKED_CHILD})
    OR ${ownerExpr} IN (SELECT y.user_id FROM class_members x JOIN class_members y ON y.class_id=x.class_id JOIN classrooms c ON c.id=x.class_id
      WHERE x.user_id=${who} AND x.status='active' AND y.status='active' AND c.archived_at IS NULL))`;
/** The 'public' branch of visibleWhere (and canView), and while PUBLIC_GAMES is off the 'school' one too. Params:
 *  viewerId x4 while PUBLIC_GAMES is off, none while on. */
const publicWhere = () => (config.publicGames ? { sql: "g.visibility='public'", params: 0 }
  : { sql: `((g.visibility='public' AND g.source='seed') OR (g.visibility IN ('public','school') AND ${CONNECTED_SQL('g.owner_id')}))`, params: 4 });
/** Is viewerId one of ownerId's connections (friends, family link, a live class together)? */
export const connected = async (ownerId, viewerId) => !!(ownerId && viewerId && ownerId !== viewerId
  && (await q.get(`SELECT 1 WHERE ${CONNECTED_SQL('?')}`, ownerId, viewerId, ownerId, viewerId, ownerId, viewerId, ownerId, viewerId)));
/** Does a 'public' (or, while PUBLIC_GAMES is off, a 'school') game reach class classId (the class can play it)? Open to
 *  everyone, or (left from before) its maker is a live member of the class. */
export const publicReachesClass = async (g, classId) => openToAll(g) || (legacyWide(g) && !!classId
  && !!(await q.get("SELECT 1 FROM class_members m JOIN classrooms c ON c.id=m.class_id AND c.archived_at IS NULL WHERE m.class_id=? AND m.user_id=? AND m.status='active'", classId, g.owner_id)));

/** THE visibility rule. Can this user open/play this game's published version?
 *  Private: owner and admins. Family: the grown-up owner's linked children. Friends: owner, admins, accepted friends (a
 *  grown-up's are other grown-ups only). School: schoolmates. Class: the members (and
 *  school admins) of the classes the owner chose, while the owner is still in them (CLASS_SQL). Public: everyone for an
 *  official game (and every game while PUBLIC_GAMES is on); else the maker's connections and classes (openToAll above).
 *  Everything except owner/admin only while published and not hidden. */
export async function canView(user, game) {
  if (!game) return false;
  if (user && user.role === 'admin') return true;
  if (game.status === 'deleted') return false;
  if (user && user.id === game.owner_id) return true;
  if (game.status !== 'published' || !game.published_version_id || game.hidden_reason) return false;
  if (game.visibility === 'public') return openToAll(game) || (!!user && (await connected(game.owner_id, user.id)));
  if (game.visibility === 'family') return !!user && (await inFamilyOf(game.owner_id, user.id));
  if (game.visibility === 'friends') return !!user && (await areFriends(game.owner_id, user.id));
  if (game.visibility === 'school') return !!user && (config.publicGames ? await sameSchool(game.owner_id, user.id) : await connected(game.owner_id, user.id));
  if (game.visibility === 'class') return !!user && (await classReach(user.id, game.id));
  return false;
}
export const canEdit = (user, game) => !!user && !!game && game.status !== 'deleted' && (user.id === game.owner_id || user.role === 'admin');

/** A builder deletes their game. Kept in the database (reports and the audit trail still point at it) but gone
 *  for everyone: off every list, out of the review queue, and the Studio and play page say not found. Starter games can't be deleted. */
export async function deleteGame(gameId) {
  await tx(async () => {
    await q.run("UPDATE games SET status='deleted', visibility='private', pending_version_id=NULL, pending_visibility='', pending_classes='', featured=0, updated_at=? WHERE id=?", now(), gameId);
    await q.run('DELETE FROM game_classes WHERE game_id=?', gameId);
  });
}

/** SQL fragment + params restricting listings to games this viewer may see (mirrors canView exactly for everyone but
 *  platform admins, whose listings follow the normal rule; listings never show other people's private games).
 *  Signed out: open to everyone only (openToAll). Any future sitemap, feed or embed list must use visibleWhere(null). */
export function visibleWhere(user) {
  const base = "g.status='published' AND g.published_version_id IS NOT NULL AND g.hidden_reason=''";
  if (!user) return { sql: `${base} AND ${OPEN_SQL()}`, params: [] };
  const pub = publicWhere();
  return {
    sql: `${base} AND (${pub.sql} OR g.owner_id=? OR (g.visibility='friends' AND g.owner_id IN (SELECT friend_id FROM friends WHERE user_id=? AND status='accepted'))
      OR (${config.publicGames ? 'TRUE' : 'FALSE'} AND g.visibility='school' AND g.owner_id IN (SELECT a.user_id FROM school_members a JOIN school_members b ON b.school_id=a.school_id WHERE b.user_id=? AND a.status='active' AND b.status='active'))
      OR ${FAMILY_WHERE}
      OR ${CLASS_SQL})`,
    params: [...Array(pub.params).fill(user.id), user.id, user.id, user.id, user.id, user.id, user.id]
  };
}
const COLS = `g.id, g.slug, g.owner_id, g.title, g.description, g.icon, g.cover, g.category, g.tags, g.visibility, g.status, g.plays, g.likes, g.rating_sum, g.rating_count, g.featured, g.course_only, g.shelf, g.players_max, g.orientation, g.source, g.published_at, g.updated_at, g.created_at, g.current_version_id, g.published_version_id, g.pending_version_id, g.review_note, g.hidden_reason, g.l10n,
  u.username AS owner_name, u.display_name AS owner_display, u.avatar AS owner_avatar, u.color AS owner_color, u.photo_at AS owner_photo_at, u.account_type AS owner_type`;
export const SELECT = `SELECT ${COLS} FROM games g JOIN users u ON u.id=g.owner_id`;

export const avgRating = g => (g.rating_count ? g.rating_sum / g.rating_count : 0);
/** Launch games carry translated descriptions (seed JSON "l10n"): show the one for the page's language.
 *  Read-only view helper: never save its result back (the stored title/description stay the originals). */
export function localizeGame(g, locale = current().locale) {
  if (!g || !g.l10n || !locale || locale === 'en') return g;
  let m; try { m = JSON.parse(g.l10n); } catch { return g; }
  const e = (m && (m[locale] || m[locale.split('-')[0]])) || null;
  if (!e) return g;
  return { ...g, title: e.title || g.title, description: e.description || g.description, tags: e.tags || g.tags };
}
export function decorate(rows) {
  const pc = presence.counts(rows.map(r => r.id));
  return rows.map(r => localizeGame(r)).map(r => ({ ...r, playing: pc[r.id] || 0, rating: avgRating(r), tagList: r.tags ? r.tags.split(',').map(s => s.trim()).filter(Boolean) : [] }));
}
const ORDERS = {
  plays: 'g.featured DESC, g.plays DESC, g.published_at DESC',
  popular: 'g.plays DESC, g.likes DESC, g.published_at DESC',
  new: 'g.published_at DESC',
  rated: 'CASE WHEN g.rating_count>0 THEN (g.rating_sum*1.0+3*2)/(g.rating_count+2) ELSE 0 END DESC, g.rating_count DESC, g.plays DESC',
  likes: 'g.likes DESC', title: 'g.title ASC'
};
/** Course games are played only inside their course, so open lists leave them out: both the games a course owns
 *  in services/course-catalog.js (unshared entries) and any game flagged course_only on its row (migration 0047:
 *  games built solely as a course's modules, e.g. Cyber Defenders' Trick Inbox and Escape the Post Office).
 *  Every public catalogue surface (rails, search, similar, playing now, the sitemap) must apply this fragment. It also
 *  leaves out the official arcade games hidden while ARCADE is off (services/game-focus.js hiddenSql). */
export const NOT_COURSE = () => ` AND g.course_only=0${COURSE_GAME_SLUGS.length ? ` AND g.slug NOT IN (${COURSE_GAME_SLUGS.map(x => `'${x.replace(/'/g, '')}'`).join(',')})` : ''}${hiddenSql('g')}`;
// ---------------------------------------------------------------- the two shelves (docs/decisions.md "Play and Learn")
export const SHELVES = ['play', 'learn'];
/** A game's shelf: the one its row carries (official games: seed JSON "shelf"), else 'learn' for a player's game in the
 *  Learning or Words category (Play has no chips or rows for those) and 'play' for every other player's game (they stay
 *  on Play and search as before). */
export const LEARN_CATEGORIES = ['learning', 'words'];
export const SHELF_SQL = `(CASE WHEN g.shelf<>'' THEN g.shelf WHEN g.category IN (${LEARN_CATEGORIES.map(c => `'${c}'`).join(',')}) THEN 'learn' ELSE 'play' END)`;
/** The JS twin of SHELF_SQL. */
export const shelfOf = g => (g && (g.shelf === 'play' || g.shelf === 'learn') ? g.shelf : g && LEARN_CATEGORIES.includes(g.category) ? 'learn' : 'play');
const shelfWhere = (shelf, params) => { if (!SHELVES.includes(shelf)) return ''; params.push(shelf); return ` AND ${SHELF_SQL}=?`; };
/** shelf: 'play' | 'learn' (SHELF_SQL); minPlayers: only games for at least that many players on one screen (2 to 8). */
export async function listVisible(
  user,
  { order = 'popular', limit = 24, category = null, ownerId = null, featured = false, offset = 0, official = false, shelf = null, minPlayers = 0 } = {}
) {
  const v = visibleWhere(user); const params = [...v.params]; let where = v.sql + NOT_COURSE();
  if (official) { where += " AND g.source='seed' AND u.username=?"; params.push(OFFICIAL); }   // launch games only
  if (category) { where += ' AND g.category=?'; params.push(category); }
  where += shelfWhere(shelf, params);
  if (minPlayers) { where += ' AND g.players_max BETWEEN ? AND 8'; params.push(minPlayers); }
  if (ownerId) { where += ' AND g.owner_id=?'; params.push(ownerId); }
  if (featured) where += ' AND g.featured>0';   // 1 = featured, 2 = also the home-page hero (seed JSON "hero": true)
  return decorate(await q.all(`${SELECT} WHERE ${where} ORDER BY ${ORDERS[order] || ORDERS.popular} LIMIT ? OFFSET ?`, ...params, limit, offset));
}
export async function playingNow(user, limit = 12, { shelf = null } = {}) {
  const top = presence.top(60); if (!top.length) return [];
  const ids = top.map(t => t[0]); const v = visibleWhere(user); const sp = []; const sw = shelfWhere(shelf, sp);
  const rows = await q.all(`${SELECT} WHERE ${v.sql}${NOT_COURSE()}${sw} AND g.id IN (${ids.map(() => '?').join(',')})`, ...v.params, ...sp, ...ids);
  const order = new Map(top); return decorate(rows).sort((a, b) => (order.get(b.id) || 0) - (order.get(a.id) || 0)).slice(0, limit);
}
export async function fromFriends(user, limit = 12, { shelf = null } = {}) {
  if (!user) return [];
  const sp = []; const sw = shelfWhere(shelf, sp);
  return decorate(await q.all(`${SELECT} WHERE g.status='published' AND g.published_version_id IS NOT NULL AND g.hidden_reason=''${NOT_COURSE()}${sw} AND g.visibility IN ('public','friends') AND g.owner_id IN (SELECT friend_id FROM friends WHERE user_id=? AND status='accepted') ORDER BY g.published_at DESC LIMIT ?`, ...sp, user.id, limit));
}
/** "Keep playing": the games this player opened most recently (one row per game), that they may still see. */
export async function recentlyPlayed(user, limit = 12, { shelf = null } = {}) {
  if (!user || user.is_guest) return [];
  const v = visibleWhere(user); const sp = []; const sw = shelfWhere(shelf, sp);
  return decorate(await q.all(`${SELECT} JOIN (SELECT game_id, MAX(started_at) AS last_at FROM plays WHERE user_id=? GROUP BY game_id) p ON p.game_id=g.id
    WHERE ${v.sql}${NOT_COURSE()}${sw} ORDER BY p.last_at DESC LIMIT ?`, user.id, ...v.params, ...sp, limit));
}
/** A player's favorites (the games they tapped ❤️ on), newest first. Only games this viewer may still see. */
export async function favorites(viewer, userId, limit = 24, offset = 0) {
  const v = visibleWhere(viewer);
  // A child's likes on their own grown-up's games (left from when the game was 'family') are shown only to that family:
  // anyone else would learn whose child they are.
  const fam = viewer && (viewer.role === 'admin' || viewer.id === userId) ? '' : ` AND NOT (${OWNERS_CHILD('l.user_id', 'g.owner_id')} AND g.owner_id IS DISTINCT FROM ? AND ${viewer ? `NOT ${OWNERS_CHILD('?', 'g.owner_id')}` : 'TRUE'})`;
  const famParams = fam ? (viewer ? [viewer.id, viewer.id] : [null]) : [];
  return decorate(await q.all(`${SELECT} JOIN likes l ON l.game_id=g.id AND l.user_id=? WHERE ${v.sql}${hiddenSql('g')}${fam} ORDER BY l.created_at DESC LIMIT ? OFFSET ?`, userId, ...v.params, ...famParams, limit, offset));
}
/** All of a builder's own games (any status) for "My games". */
/** The owner's games, newest change first. started: only games something was built in, or sent to the Builder (a
 *  version, or a Builder build): an empty game the teacher left before their first message is no draft to list
 *  (docs/decisions.md "Builder in the chat and Studio: audit 6"). */
export async function myGames(userId, limit = 50, { started = false } = {}) {
  const only = started ? ' AND (g.current_version_id IS NOT NULL OR EXISTS (SELECT 1 FROM builder_turns bt WHERE bt.game_id=g.id))' : '';
  return decorate(await q.all(`${SELECT} WHERE g.owner_id=? AND g.status!='deleted'${only} ORDER BY g.updated_at DESC LIMIT ?`, userId, limit));
}
const likeEsc = t => `%${t.replace(/[\\%_]/g, '')}%`;
export async function search(user, { text = '', category = null, order = 'relevance', limit = 40 } = {}) {
  const v = visibleWhere(user); const params = [...v.params]; let where = v.sql + NOT_COURSE();
  const t = String(text || '').trim().slice(0, 60);
  if (t) {
    const like = likeEsc(t);
    where += ' AND (g.title LIKE ? OR g.description LIKE ? OR g.tags LIKE ? OR u.username LIKE ? OR u.display_name LIKE ? OR g.category LIKE ? OR g.l10n LIKE ?)';
    params.push(like, like, like, like, like, like, like);
  }
  if (category) { where += ' AND g.category=?'; params.push(category); }
  let orderSql = ORDERS.popular;
  if (order === 'new') orderSql = ORDERS.new;
  else if (order === 'rated') orderSql = ORDERS.rated;
  else if (order === 'popular') orderSql = ORDERS.popular;
  else if (t && order !== 'playing') { const pre = `${t.replace(/[\\%_]/g, '')}%`; orderSql = `CASE WHEN g.title LIKE ? THEN 0 WHEN u.username LIKE ? OR u.display_name LIKE ? THEN 1 WHEN g.title LIKE ? THEN 2 ELSE 3 END, g.plays DESC`; params.push(pre, pre, pre, likeEsc(t)); }
  let rows = decorate(await q.all(`${SELECT} WHERE ${where} ORDER BY ${orderSql} LIMIT ?`, ...params, limit));
  if (order === 'playing') rows = rows.sort((a, b) => b.playing - a.playing || b.plays - a.plays);
  return rows;
}
/** Builders whose username or display name match (only builders with at least one game the viewer can see). */
export async function searchBuilders(user, text, limit = 8) {
  const t = String(text || '').trim().slice(0, 40); if (t.length < 2) return [];
  const v = visibleWhere(user); const like = likeEsc(t);
  return await q.all(`SELECT u.id, u.username, u.display_name, u.avatar, u.color, u.photo_at, COUNT(g.id) AS games, COALESCE(SUM(g.plays),0) AS plays
    FROM users u JOIN games g ON g.owner_id=u.id WHERE ${v.sql}${NOT_COURSE()} AND u.account_type!='grownup' AND (u.username LIKE ? OR u.display_name LIKE ?) GROUP BY u.id ORDER BY plays DESC LIMIT ?`, ...v.params, like, like, limit);
}
/** official: only launch games (an indexed page shown signed out carries no text a child wrote). */
const tagsOf = g => String(g.tags || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
/** How alike two games are by their tags (a subject or topic tag 2, a grade 1): "More like this" puts the closest first
 *  (the pilot playthrough, 5 Dec 2026: Slope Slide's were whatever learning games were most played). */
const alike = (a, b) => { const mine = new Set(tagsOf(a)); return tagsOf(b).reduce((n, x) => n + (mine.has(x) ? (/^grade /.test(x) ? 1 : 2) : 0), 0); };
export async function similar(user, game, limit = 6, { official = false } = {}) {
  const rows = (await listVisible(user, { category: game.category, limit: limit + 1, official })).filter(g => g.id !== game.id);
  // Close kin first, of any kind (two topic tags or more in common: Algebra Builder for Slope Slide), at most half the row;
  // the rest is its own kind as before.
  if (tagsOf(game).length) {
    const kin = (await listVisible(user, { limit: 120, official })).filter(g => g.id !== game.id)
      .map((g, i) => ({ g, i, n: alike(game, g) })).filter(x => x.n >= 4).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, Math.floor(limit / 2)).map(x => x.g);
    rows.splice(0, rows.length, ...kin, ...rows.filter(r => !kin.some(k => k.id === r.id)));
  }
  if (rows.length < limit) (await listVisible(user, { limit: limit * 2, official })).forEach(g => { if (g.id !== game.id && !rows.find(r => r.id === g.id) && rows.length < limit) rows.push(g); });
  return rows.slice(0, limit);
}

// ---------------------------------------------------------------- class pages and "Shared with"
const LIVE_CLASS_GAME = "g.status='published' AND g.published_version_id IS NOT NULL AND g.hidden_reason='' AND g.visibility='class'";
/** Games live in this class right now (live, shared 'class' with it, owner still in it, link not taken off), newest share
 *  first. Callers gate the class page (canViewClass / canManageClass): every viewer who passes that gate can open every
 *  game listed (a live member of the class, or a school admin of its school). */
export async function classGames(classId, { limit = 48 } = {}) {
  return decorate(await q.all(`SELECT ${COLS}, gc.added_at AS shared_at FROM games g JOIN users u ON u.id=g.owner_id
    JOIN game_classes gc ON gc.game_id=g.id AND gc.class_id=? ${LINK_JOINS}
    WHERE ${LIVE_CLASS_GAME} AND ${LIVE_LINK_WHERE} ORDER BY gc.added_at DESC LIMIT ?`, classId, limit));
}
/** Games a teacher took off this class (the teacher's "Put back" list), newest first. Titles only: no covers or links. */
/** Games a teacher took off this class (newest first). Callers must only show a title/icon the viewer canView now. */
export const removedClassGames = async classId => await q.all(`SELECT g.*, gc.removed_at, gc.removed_by,
    u.username AS owner_name, u.display_name AS owner_display FROM game_classes gc JOIN games g ON g.id=gc.game_id JOIN users u ON u.id=g.owner_id
  WHERE gc.class_id=? AND gc.removed_at IS NOT NULL AND g.status!='deleted' ORDER BY gc.removed_at DESC LIMIT 100`, classId);
/** Is this game live in this class right now? (Lessons: can the class play this game step?) */
export const gameLiveInClass = async (gameId, classId) => !!(gameId && classId && (await q.get(`SELECT 1 FROM games g JOIN game_classes gc ON gc.game_id=g.id AND gc.class_id=? ${LINK_JOINS}
  WHERE g.id=? AND ${LIVE_CLASS_GAME} AND ${LIVE_LINK_WHERE}`, classId, gameId)));
/** Live class games shared with a class this person teaches in this school (not their own): the lesson editor's
 *  "Shared with my classes" group. Never sent to the AI lesson-draft catalog. */
export const classGamesForTeacher = async (userId, schoolId, limit = 100) => await q.all(`SELECT DISTINCT g.id, g.title, g.icon, g.slug, g.status, g.visibility, g.source, g.published_at
  FROM games g JOIN game_classes gc ON gc.game_id=g.id ${LINK_JOINS}
  WHERE ${LIVE_CLASS_GAME} AND ${LIVE_LINK_WHERE} AND c.school_id=? AND g.owner_id!=?
    AND EXISTS (SELECT 1 FROM class_members t WHERE t.class_id=c.id AND t.user_id=? AND t.role='teacher' AND t.status='active')
  ORDER BY g.published_at DESC LIMIT ?`, schoolId, userId, userId, limit);
/** The classes a game reaches through its list right now (whatever its status: the Studio shows the owner where a live
 *  'class' game is shared): [{ id, name, school_id, school_name, mine }] ordered by school and name. mine: the viewer
 *  (viewerId) is a live member of the class or a school admin of its school. */
export async function liveClasses(gameId, viewerId = null) {
  return (await q.all(`SELECT c.id, c.name, c.school_id, s.name AS school_name, (${LIVE_IN_CLASS('?')} OR ${SCHOOL_ADMIN_OF_C}) AS mine
    FROM games g JOIN game_classes gc ON gc.game_id=g.id ${LINK_JOINS} WHERE g.id=? AND ${LIVE_LINK_WHERE}
    ORDER BY lower(s.name), lower(c.name)`, viewerId, viewerId, gameId)).map(r => ({ ...r, mine: !!r.mine }));
}
/** "Shared with: 5B, Art Club" for a 'class' game, for a viewer who can already see it: the owner and platform admins
 *  get every class name; anyone else gets the names of the classes they are in (or run as a school admin) and a count
 *  of the others, so a child's other classes and clubs aren't shown to everyone. -> { names, others } or null. */
export async function classNamesFor(game, viewer) {
  if (!game || game.visibility !== 'class') return null;
  const list = await liveClasses(game.id, viewer ? viewer.id : null);
  const all = !!viewer && (viewer.id === game.owner_id || viewer.role === 'admin');
  const shown = all ? list : list.filter(c => c.mine);
  return { names: shown.map(c => c.name), others: list.length - shown.length };
}

export async function rate(gameId, userId, stars) {
  stars = Math.max(1, Math.min(5, Math.round(+stars || 0)));
  await tx(async () => {
    await q.run('INSERT INTO ratings(game_id,user_id,stars,created_at) VALUES(?,?,?,?) ON CONFLICT(game_id,user_id) DO UPDATE SET stars=excluded.stars, created_at=excluded.created_at', gameId, userId, stars, now());
    const agg = await q.get('SELECT COALESCE(SUM(stars),0) s, COUNT(*) c FROM ratings WHERE game_id=?', gameId);
    await q.run('UPDATE games SET rating_sum=?, rating_count=? WHERE id=?', agg.s, agg.c, gameId);
  });
  const g = await q.get('SELECT rating_sum, rating_count FROM games WHERE id=?', gameId);
  return { stars, sum: g.rating_sum, count: g.rating_count, average: g.rating_count ? g.rating_sum / g.rating_count : 0 };
}
export async function toggleLike(gameId, userId) {
  // Read, flipped and counted under the game's likes lock, in one transaction (race audit): a double tap is two flips,
  // never an error, and the count sees every like (Postgres' recount would otherwise miss one committed meanwhile).
  const had = await tx(async () => {
    await q.lock(`likes:${gameId}`);
    const had = await q.get('SELECT 1 FROM likes WHERE game_id=? AND user_id=?', gameId, userId);
    if (had) await q.run('DELETE FROM likes WHERE game_id=? AND user_id=?', gameId, userId); else await q.run('INSERT INTO likes(game_id,user_id,created_at) VALUES(?,?,?)', gameId, userId, now());
    await q.run('UPDATE games SET likes=(SELECT COUNT(*) FROM likes WHERE game_id=?) WHERE id=?', gameId, gameId);
    return had;
  });
  return { liked: !had, likes: (await q.get('SELECT likes FROM games WHERE id=?', gameId)).likes };
}
export async function userRating(gameId, userId) { const r = userId ? await q.get('SELECT stars FROM ratings WHERE game_id=? AND user_id=?', gameId, userId) : null; return r ? r.stars : 0; }
export async function userLiked(gameId, userId) { return !!(userId && (await q.get('SELECT 1 FROM likes WHERE game_id=? AND user_id=?', gameId, userId))); }
/** True if this user opened this game recently (a recorded play in the window): a cheap gate before accepting a score. */
export const hasRecentPlay = async (gameId, userId, windowMs = 24 * 3600e3) => !!userId && !!(await q.get('SELECT 1 FROM plays WHERE game_id=? AND user_id=? AND started_at > ?', gameId, userId, now() - windowMs));
/** A play begins. via: how it was opened ('' on one's own, 'lesson' or 'course': services/also-played.js). */
export async function recordPlay(gameId, userId, via = '') {
  const id = uid();
  await tx(async () => {
    await q.run('INSERT INTO plays(id, game_id, user_id, started_at, via) VALUES (?,?,?,?,?)', id, gameId, userId || null, now(), ['lesson', 'course'].includes(via) ? via : '');
    await q.run('UPDATE games SET plays=plays+1 WHERE id=?', gameId);
    await funnel.bump('kid.play');   // the guardrail's daily total (services/funnel.js); the play row above is the game's own
  });
  return id;
}
export async function endPlay(playId, userId) {
  const p = await q.get('SELECT * FROM plays WHERE id=? AND user_id IS NOT DISTINCT FROM ?', playId, userId || null); if (!p) return;
  const t = now(); await q.run('UPDATE plays SET ended_at=?, seconds=? WHERE id=?', t, Math.min(6 * 3600, Math.round((t - p.started_at) / 1000)), playId);
}
/** SQL: is the player `childCol` one of the linked children of the game's (grown-up) owner `ownerCol`? */
const OWNERS_CHILD = (childCol, ownerCol) => `${childCol} IN (SELECT fc.child_id FROM families f JOIN family_children fc ON fc.family_id=f.id WHERE f.owner_id=${ownerCol} AND ${LINKED_CHILD})`;
/** A player's own best score for a game ({ score, label } or null). There is no leaderboard: scores are never ranked
 *  or shown to anyone but the player (docs/decisions.md "No leaderboards"); progress, the gradebook and Homeroom read
 *  the same rows through services/scores.js. */
export async function myBest(gameId, userId) {
  return userId ? (await q.get('SELECT score, label FROM scores WHERE game_id=? AND user_id=? ORDER BY score DESC LIMIT 1', gameId, userId)) || null : null;
}
/** A score's label ("3 stars", "lap 2") is shown beside the player's own best and in a teacher's progress views, so a
 *  game can't use it to store what a player typed: anything with blocked words, personal details or a family link code
 *  is dropped. */
export function cleanScoreLabel(label) {
  const v = String(label ?? '').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 40);
  if (!v || hasProfanity(v) || personalInfo(v) || looksLikeLinkCode(v)) return '';
  return v;
}
export async function submitScore(gameId, userId, score, label = '') {
  score = Math.max(0, Math.min(1e9, Math.floor(+score || 0)));
  // The best is read and replaced under the player's score lock, in one transaction (race audit): a lower score sent at
  // the same moment never replaces a higher one.
  return await tx(async () => {
    await q.lock(`score:${gameId}:${userId}`);
    const best = await q.get('SELECT score FROM scores WHERE game_id=? AND user_id=? ORDER BY score DESC LIMIT 1', gameId, userId);
    if (best && best.score >= score) return { best: best.score, improved: false };
    await q.run('DELETE FROM scores WHERE game_id=? AND user_id=?', gameId, userId);
    await q.run('INSERT INTO scores(id, game_id, user_id, score, label, created_at) VALUES (?,?,?,?,?,?)', uid(), gameId, userId, score, cleanScoreLabel(label), now());
    return { best: score, improved: true };
  });
}
export async function getSave(gameId, userId) { const r = userId ? await q.get('SELECT data FROM saves WHERE game_id=? AND user_id=?', gameId, userId) : null; try { return r ? JSON.parse(r.data) : {}; } catch { return {}; } }
export const SAVE_MAX = 500_000;
export async function putSave(gameId, userId, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('save must be an object');
  for (const [k, v] of Object.entries(data)) if (typeof v !== 'string' || k.length > 200) throw new Error('save values must be strings');
  const s = JSON.stringify(data); if (s.length > SAVE_MAX) throw new Error('save too large');
  await q.run('INSERT INTO saves(game_id,user_id,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(game_id,user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at', gameId, userId, s, now());
}

/** Create a game shell owned by a user (no version yet). */
export async function createGame(
  ownerId,
  { title = 'Untitled activity', icon = '🎮', cover = 'sunset', category = 'arcade', description = '', tags = '', source = 'studio', orientation = 'any', players_max = 1, slug = null } = {}
) {
  const id = uid(10); const t = now();
  await q.run('INSERT INTO games(id, slug, owner_id, title, description, icon, cover, category, tags, source, orientation, players_max, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    id, slug && !SLUG_ALIASES.has(slug) && !(await getGameBySlug(slug)) ? slug : await uniqueSlug(title), ownerId, title, description, icon, COVERS.includes(cover) ? cover : 'sunset', CATEGORY_KEYS.includes(category) ? category : 'arcade', tags, source, orientation, players_max, t, t);
  return await getGame(id);
}
const META_FIELDS = { title: 60, description: 600, icon: 8, cover: 12, category: 12, tags: 200, orientation: 10, players_max: 2 };
export async function updateMeta(gameId, fields) {
  const sets = [], params = [];
  for (const [k, v] of Object.entries(fields)) {
    if (!(k in META_FIELDS) || v === undefined || v === null) continue;
    let val = k === 'players_max' ? Math.max(1, Math.min(8, Math.round(+v || 1))) : String(v).slice(0, META_FIELDS[k]);
    if (k === 'category' && !CATEGORY_KEYS.includes(val)) continue;
    if (k === 'cover' && !COVERS.includes(val)) continue;
    if (k === 'orientation' && !ORIENTATIONS.includes(val)) continue;
    if (k === 'title' && !val.trim()) continue;
    sets.push(`${k}=?`); params.push(val);
  }
  if (!sets.length) return await getGame(gameId);
  await q.run(`UPDATE games SET ${sets.join(', ')}, updated_at=? WHERE id=?`, ...params, now(), gameId);
  return await getGame(gameId);
}
export async function addVersion(
  gameId,
  html,
  { notes = '', createdBy = null, safetyStatus = 'unchecked', safetyReport = {} } = {}
) {
  const id = uid(10);
  await tx(async () => {
    await q.lock(`game-versions:${gameId}`);   // numbered one at a time on every instance (race audit)
    const last = await q.get('SELECT MAX(number) n FROM game_versions WHERE game_id=?', gameId);
    const number = (last && last.n ? last.n : 0) + 1;
    await q.run('INSERT INTO game_versions(id, game_id, number, html, notes, safety_status, safety_report, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?)', id, gameId, number, html, String(notes).slice(0, 500), safetyStatus, JSON.stringify(safetyReport), createdBy, now());
    await q.run('UPDATE games SET current_version_id=?, updated_at=? WHERE id=?', id, now(), gameId);
  });
  if (safetyStatus !== 'fail') await queueShot(id);   // its cover picture, in the background (skips launch games)
  return await getVersion(id);
}
/** The Studio's Activity panel (routes/activity-panel.js) only: a save within a minute of the same person's last one joins
 *  that version, while it is the version being edited and is neither live nor waiting for a check (the route checks). */
/** replay: the Builder's own save in a chat build (builder/tools.js buildVersion): the playthrough of the earlier page no
 *  longer applies, so it is played again when it is needed. */
export async function replaceVersion(
  versionId,
  html,
  { notes = '', safetyStatus = 'unchecked', safetyReport = {}, replay = false } = {}
) {
  await q.run('UPDATE game_versions SET html=?, notes=?, safety_status=?, safety_report=?, created_at=? WHERE id=?', html, String(notes).slice(0, 500), safetyStatus, JSON.stringify(safetyReport), now(), versionId);
  if (replay) await q.run("UPDATE game_versions SET playthrough_status='', playthrough_report='' WHERE id=?", versionId);
  await q.run('UPDATE games SET updated_at=? WHERE id=(SELECT game_id FROM game_versions WHERE id=?)', now(), versionId);
  if (safetyStatus !== 'fail') await queueShot(versionId);
  return await getVersion(versionId);
}
/** Restore = copy an old version forward as a new version (history is never rewritten). */
export async function restoreVersion(gameId, versionId, userId) {
  const v = await getVersion(versionId); if (!v || v.game_id !== gameId) return null;
  return await addVersion(gameId, v.html, { notes: `Restored version ${v.number}`, createdBy: userId, safetyStatus: v.safety_status, safetyReport: JSON.parse(v.safety_report || '{}') });
}
export const listVersions = async gameId => await q.all('SELECT id, game_id, number, notes, safety_status, review_status, created_by, created_at, length(html) AS size FROM game_versions WHERE game_id=? ORDER BY number DESC', gameId);
