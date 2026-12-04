// Oomba Live: who may host, which games each audience may run, who may join, and how names show
// (docs/decisions.md "Oomba Live", docs/safety.md §12). Every rule is a small function with no side effects, so the
// whole matrix is unit-tested (tests/unit/live-access.test.js).
//
// Audiences, chosen when a session is made:
//   class   a teacher's own class: only signed-in active students of that class join. No guests.
//   family  a grown-up's family: only the family's linked children (and the host) join.
//   open    anyone with the code. Guests play without an account; everyone, signed in or not, shows as a nickname.
import { isGrownup, OFFICIAL, getUser } from '../auth.js';
import { qa } from '../db.js';
import * as S from './schools.js';
import * as games from './games.js';
import { familyOfOwner, familiesOn } from './family.js';
import { config } from '../config.js';

export const AUDIENCES = ['open', 'class', 'family'];
/** Built-in modes, and the official game each one runs as (seed-games/<slug>.html). */
export const MODES = { 'quest-race': 'quest-race', battle: 'question-battle', board: 'brain-board', wyr: 'would-you-rather-live', atlas: 'atlas-quest-live', tug: 'tug-of-math', doodle: 'doodle-hoot' };
/** Built-in modes whose questions the platform makes (not a question set): Would You Rather Live (the class votes on
 *  dilemmas) and Atlas Quest Live (everyone taps the country on a world map). */
export const OWN_QUESTIONS = new Set(['wyr', 'atlas']);
/** Built-in modes that are games, not quizzes: Tug of Math Live (each player answers their own maths questions on a
 *  keypad; the server makes and checks them, services/classlive-tug.js) and Doodle Hoot Live (one player draws, the
 *  others spell the word with letter tiles; services/classlive-doodle.js). No question set, no shared question. */
export const GAME_MODES = new Set(['tug', 'doodle']);
/** Built-in modes played in turns (Doodle Hoot Live: one drawer at a time): made for a family or a small group, not a
 *  class of 30 (16 at most; docs/live-capacity.md). */
export const TURN_MODES = new Set(['doodle']);
/** Official games made for fun, not for class: never hosted for a class room, and left out of a teacher's live picker
 *  (a parent may still host them for their family or an open room). */
export const NOT_FOR_CLASS = new Set(['hero-of-sunvale']);
/** Does this host get the class picker (teaches a class, or is school staff or the platform admin)? */
export const teacherHost = async u => !!u && ((await S.isStaff(u)) || S.isPlatformAdmin(u) || (await S.classesOf(u.id, 'teacher')).length > 0);
/** The most players a grown-up's open room may have, whatever LIVE_MAX_PLAYERS says (self-declared adults). */
export const GROWNUP_OPEN_MAX = 30;

/** Teachers and school admins, grown-ups and the platform admin. Kids and guests never host. */
export const canHost = async u => !!u && !u.is_guest && !u.banned && ((await S.isStaff(u)) || isGrownup(u) || S.isPlatformAdmin(u));

/** A launch game: made by the official account from seed-games/. */
export async function isOfficial(game) {
  if (!game || game.source !== 'seed') return false;
  const o = await qa.get('SELECT username FROM users WHERE id=?', game.owner_id);
  return !!o && o.username === OFFICIAL;
}

/** The family a grown-up host owns (only while families are on), or null. */
const hostFamily = async host => (isGrownup(host) && familiesOn() ? await familyOfOwner(host.id) : null);

/**
 * Can host open a room for this audience? opts: { classId }. -> null when fine, or a refusal code:
 * 'audience' (unknown), 'notTeacher' (class: not a teacher of it), 'noFamily' (family: no family).
 */
export async function audienceRefusal(host, audience, { classId = null } = {}) {
  if (!AUDIENCES.includes(audience)) return 'audience';
  if (audience === 'class') {
    const c = classId && (await S.getClass(classId));
    if (!c || c.archived_at || !(await S.teaches(host, c.id))) return 'notTeacher';
  }
  if (audience === 'family' && !(await hostFamily(host))) return 'noFamily';
  return null;
}

/**
 * May this host run this game for this audience? -> { ok: true, versionId } | { ok: false, code }.
 * Official games: any audience. Other games: their published version only, and the room must be one where its players
 * can see it: open rooms run public games only (reviewed); class rooms games that reach the class (class or school
 * sharing, or public); family rooms the host's family games (or public). The host must be able to see it too.
 */
export async function hostable(host, game, audience, { classId = null } = {}) {
  if (!game || game.status === 'deleted') return { ok: false, code: 'notFound' };
  if (audience === 'class' && NOT_FOR_CLASS.has(game.slug)) return { ok: false, code: 'notForClass' };
  if (await isOfficial(game)) return game.published_version_id ? { ok: true, versionId: game.published_version_id, official: true } : { ok: false, code: 'notFound' };
  if (!game.published_version_id || game.status !== 'published' || game.hidden_reason) return { ok: false, code: 'notPublished' };
  if (!(await games.canView(host, game))) return { ok: false, code: 'notFound' };
  const vis = game.visibility;
  if (vis === 'public' && games.openToAll(game)) return { ok: true, versionId: game.published_version_id };
  // PUBLIC_GAMES off: a player's game left at 'public' is for its maker's connections and classes (services/games.js):
  // a class room of a class its maker is in, or a family room of the maker's own family.
  if (vis === 'public' && audience === 'class') return classId && (await games.publicReachesClass(game, classId)) ? { ok: true, versionId: game.published_version_id } : { ok: false, code: 'notShared' };
  if (vis === 'public' && audience === 'family') return game.owner_id === host.id ? { ok: true, versionId: game.published_version_id } : { ok: false, code: 'notShared' };
  if (audience === 'open') return { ok: false, code: 'notPublic' };
  if (audience === 'class') {
    if (vis === 'class' && classId && (await games.gameLiveInClass(game.id, classId))) return { ok: true, versionId: game.published_version_id };
    // PUBLIC_GAMES off: a 'school' game left from before reaches the classes its maker is in (services/games.js).
    if (vis === 'school' && games.legacySchool(game)) return classId && (await games.publicReachesClass(game, classId)) ? { ok: true, versionId: game.published_version_id } : { ok: false, code: 'notShared' };
    if (vis === 'school') {
      const c = classId && (await S.getClass(classId));
      if (c && (await S.membership(c.school_id, game.owner_id))) return { ok: true, versionId: game.published_version_id };
    }
    return { ok: false, code: 'notShared' };
  }
  if (audience === 'family') return vis === 'family' && game.owner_id === host.id ? { ok: true, versionId: game.published_version_id } : { ok: false, code: 'notShared' };
  return { ok: false, code: 'notShared' };
}

/** 'accounts' only in a class room hosted by a teacher of that class; everywhere else 'nicknames' (everyone). */
export const nameMode = async (host, audience, classId) => (audience === 'class' && classId && (await S.teaches(host, classId)) ? 'accounts' : 'nicknames');

/**
 * How many players each live game is made for (docs/live-capacity.md, measured with scripts/live-load.js at 10, 20
 * and 30 players). max: the most a room of this game may have (LIVE_MAX_PLAYERS still caps it); best: the range it
 * plays best at, shown on the game's card; teamsAbove: above this many, the room suggests teams. Keyed by built-in
 * mode or by official game slug. Any other live game (a Builder game): BUILDER_DEFAULT_MAX, or what it declares with
 * Oomba.live.ready({ maxPlayers: n }).
 */
export const CAPACITY = {
  'quest-race': { max: 40, best: [2, 40] },
  battle: { max: 60, best: [2, 60] },
  board: { max: 40, best: [2, 40], teamsAbove: 16 },
  'hero-of-sunvale': { max: 30, best: [2, 30] },
  // a vote: two buttons and two bars, the same small messages for 2 or 60 (docs/live-capacity.md)
  wyr: { max: 60, best: [2, 60] },
  // a map: the projector shows one bubble per tapped country (not a pin per player), so a big class stays readable
  atlas: { max: 60, best: [2, 60] },
  // two teams on keypads: each player gets only their own question and right/wrong; the rope is one small shared state
  // about 5 times a second, whatever the class size (docs/live-capacity.md)
  tug: { max: 60, best: [2, 60] },
  // turns: each player draws once a round, so 16 players is about 25 minutes a round at 80 s (docs/live-capacity.md)
  doodle: { max: 16, best: [3, 10] },
};
export const BUILDER_DEFAULT_MAX = 30;
/** The capacity of a game: by mode (built-in), by slug (official), else declared by the game (2-60), else 30. */
export function capacityFor({ mode = null, slug = null, declared = null } = {}) {
  const c = (mode && CAPACITY[mode]) || (slug && CAPACITY[slug]);
  const top = Math.min(config.liveMaxPlayers, 60);
  if (c) return { ...c, max: Math.min(c.max, config.liveMaxPlayers), best: [c.best[0], Math.min(c.best[1], config.liveMaxPlayers)] };
  const d = Number.isInteger(declared) && declared >= 2 ? Math.min(declared, top) : Math.min(BUILDER_DEFAULT_MAX, top);
  return { max: d, best: [2, d], declared: Number.isInteger(declared) && declared >= 2 };
}

/** The most players this room may have: what the host asked (if any), never above the game's capacity, the site's
 *  LIVE_MAX_PLAYERS, or (a grown-up's open room) GROWNUP_OPEN_MAX. cap: capacityFor(...) of the game. */
export async function maxPlayersFor(host, audience, asked, cap = null) {
  const ceiling = Math.min(config.liveMaxPlayers, cap && cap.max ? cap.max : config.liveMaxPlayers);
  let max = Math.min(ceiling, Number.isInteger(asked) && asked >= 2 ? asked : ceiling);
  if (audience === 'open' && isGrownup(host) && !(await S.isStaff(host))) max = Math.min(max, GROWNUP_OPEN_MAX);
  return max;
}

/**
 * May this person take a seat? user: the signed-in account, or null (a guest; a guest-cookie account counts as null).
 * -> { ok: true, kind: 'student'|'member'|'account'|'guest' } | { ok: false, code: 'signIn'|'notMember' }
 */
export async function joinCheck(session, user) {
  const u = user && !user.is_guest && !user.banned ? user : null;
  if (session.audience === 'class') {
    const m = u && (await S.classMember(session.classId, u.id));
    const c = await S.getClass(session.classId);
    if (m && m.role === 'student' && c && (await S.canViewClass(u, c))) return { ok: true, kind: 'student' };
    // Shared from the Hub (docs/decisions.md "Live games start in the Hub"): anyone with the code joins too, as in an
    // open room (a guest, or an account that is not the class's student). Their scores are never saved to the class.
    if (session.shared) return { ok: true, kind: u ? 'account' : 'guest' };
    return { ok: false, code: u ? 'notMember' : 'signIn' };
  }
  if (session.audience === 'family') {
    if (!u) return { ok: false, code: 'signIn' };
    // The family is the creator's (session.owner), whoever runs the game now (part 4: a co-host may be the host).
    const owner = ownerOf(session);
    const fam = await familyOfOwner(owner);
    const linked = fam && (await qa.get("SELECT 1 FROM family_children WHERE family_id=? AND child_id=? AND status='linked' AND unlinked_at IS NULL", fam.id, u.id));
    if (!linked && u.id !== owner) return { ok: false, code: 'notMember' };
    return { ok: true, kind: 'member' };
  }
  return { ok: true, kind: u ? 'account' : 'guest' };
}

/** The game must still be visible to this player (a game hidden or unshared mid-session stops reaching them).
 *  Official games and built-in modes: always. */
export async function seatCanView(session, user) {
  if (!session.gameId) return true;
  const g = await games.getGame(session.gameId);
  if (!g) return false;
  if (session.official) return g.status !== 'deleted';
  const u = user && !user.is_guest ? user : null;
  return (await games.canView(u, g)) && !g.hidden_reason;
}

// ---------------------------------------------------------------- part 4: co-hosts (docs/decisions.md "Oomba Live, part 4")
/** The most co-hosts a session may have (pending invites count). */
export const COHOST_MAX = 3;
/** The session's creator: never changes (a handoff moves s.host, not s.owner). */
export const ownerOf = s => (s && (s.owner || (s.host && s.host.userId))) || null;
/** The seam for a future "second grown-up in a family" feature: today a family has exactly one grown-up, its owner
 *  (families.owner_id is unique), so no one else can co-host a family room. Tests stub it. */
export const hooks = { familyGrownups: fam => (fam ? [fam.owner_id] : []) };

/**
 * The tier a person would have as a controller of this session: 'full' (sees student details: the same rule that gives
 * the host account names, saved runs and support), 'limited' (controls only), or null (may not control it).
 *   class:  active staff (teacher or admin) of the class's school, never a student of the class; 'full' when they
 *           teach the class or are an admin of its school (the owner's call, docs/decisions.md). A platform admin's all-access does not count: school membership only.
 *   family: the owner ('full'), or another grown-up of the owner's family ('limited'; nobody today, see hooks).
 *   open:   the owner only. Guests, banned accounts and kids never control a session.
 */
export async function controlTier(s, u) {
  if (!s || !u || u.is_guest || u.banned) return null;
  const owner = ownerOf(s);
  if (s.audience === 'class') {
    const c = await S.getClass(s.classId);
    if (!c || c.archived_at) return null;
    const cm = await S.classMember(c.id, u.id);
    if (cm && cm.role === 'student') return null;
    const m = await S.membership(c.school_id, u.id);
    if (!m || (m.role !== 'teacher' && m.role !== 'admin')) return null;
    return (await S.teaches(u, c.id)) || m.role === 'admin' ? 'full' : 'limited';
  }
  if (s.audience === 'family') {
    if (u.id === owner) return 'full';
    const fam = await familyOfOwner(owner);
    if (!isGrownup(u) || !fam || !hooks.familyGrownups(fam).includes(u.id)) return null;
    return 'limited';
  }
  return u.id === owner ? 'full' : null;
}

/** Why u can't be invited as a co-host now: null, or 'cohostRoom' (open rooms have none), 'self', 'already',
 *  'notEligible' or 'full' (COHOST_MAX, pending invites included). */
export async function cohostRefusal(s, u) {
  if (!s || s.audience === 'open') return 'cohostRoom';
  if (!u) return 'notEligible';
  if (u.id === s.host.userId) return 'self';
  if ((s.cohosts && s.cohosts.has(u.id)) || (s.invites && s.invites.has(u.id))) return 'already';
  if (!(await controlTier(s, u))) return 'notEligible';
  if (((s.cohosts && s.cohosts.size) || 0) + ((s.invites && s.invites.size) || 0) >= COHOST_MAX) return 'full';
  return null;
}

/** An adult's name as other adults of this room know it: the school roster name in class rooms, else the display name. */
export async function adultName(s, u) {
  if (!u) return '';
  if (s && s.audience === 'class') {
    const c = await S.getClass(s.classId);
    const m = c && (await S.membership(c.school_id, u.id));
    if (m && m.roster_name) return String(m.roster_name).slice(0, 60);
  }
  return String(u.display_name || u.username || '').slice(0, 60);
}

/** The people the host may invite: [{ id, name, tier }]. Class rooms: the school's staff list a class teacher already
 *  sees under "Add a teacher" (no search, no free text); family rooms: the family's other grown-ups. Minus the host,
 *  current co-hosts, pending invites, and anyone not eligible. */
export async function cohostCandidates(s) {
  if (!s || s.audience === 'open') return [];
  let ids = [];
  if (s.audience === 'class') {
    const c = await S.getClass(s.classId);
    if (!c) return [];
    ids = (await S.members(c.school_id, 'staff')).filter(m => !m.banned).map(m => m.id);
  } else if (s.audience === 'family') {
    const fam = await familyOfOwner(ownerOf(s));
    ids = fam ? hooks.familyGrownups(fam) : [];
  }
  const out = [];
  for (const id of ids) {
    if (id === s.host.userId || (s.cohosts && s.cohosts.has(id)) || (s.invites && s.invites.has(id))) continue;
    const u = await getUser(id);
    const tier = await controlTier(s, u);
    if (tier) out.push({ id, name: await adultName(s, u), tier });
  }
  return out;
}
