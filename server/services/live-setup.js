// A live room's setup, shared by the Hub's setup form (/live in the Hub's layer: routes/live.js POST /api/live/sessions)
// and the Oomba chat's live setup (services/companion-actions/live.js hostLive; docs/decisions.md "Chat: live setup in
// the chat (1 Dec 2026)"). The owner: "When I press host live, it takes me to the hub but the process for getting
// started is super wonky. Maybe we can just answer these questions in the chat?"
//
// - sessionOpts(): the form's fields -> the options LS.createSession takes (the one place that reads them, so a room
//   set up in the chat is the same room the form opens: the same activity, questions, class, most players, teams and
//   scoring, each checked again by createSession and its helpers).
// - chatPicks() / chatBody(): what the chat's card offers this teacher for this class (only what the form offers: the
//   built-in live activities that are not hidden, an activity the teacher named that can be played live, the question
//   bank and the teacher's ready question sets, Most players up to the activity's own cap, teams Off or 2 to 4 and how
//   they score, the class only or also anyone with the code), and the tap read back into the form's own fields,
//   refused when anything is not on the menu. Nothing here goes to the AI; the card is the teacher's page only.
import * as A from './classlive-access.js';
import * as LS from './classlive-sessions.js';
import * as ST from './classlive-settings.js';
import * as C from './classlive-check.js';
import * as SETS from './classlive-sets.js';
import * as games from './games.js';
import * as focus from './game-focus.js';
import * as S from './schools.js';
import { ttsEnabled } from './tts.js';
import * as WYR from '../live/wyr.js';
import * as ATL from '../live/atlas.js';
import * as TUG from '../live/tug.js';
import * as DOO from '../live/doodle.js';
import { SUBJECTS as BANK_SUBJECTS, LEVELS as BANK_LEVELS, COUNTS as BANK_COUNTS } from '../live/bank/index.js';

/** A built-in mode whose official game is hidden (ARCADE off, services/game-focus.js: Quest Race) is offered only to a
 *  host whose class has that game assigned, and to the platform admin. */
export const modeOpen = async (u, mode) => { const slug = A.MODES[mode]; if (!focus.slugHidden(slug)) return true; return await focus.mayOpenHidden(u, await games.getGameBySlug(slug)); };
/** Is a built-in mode on the live landing's list of modes for this host? As modeOpen, but a hidden one only for a host
 *  whose class has its game assigned (game-focus.js mayListHidden), never for being the platform admin. */
export const modeListed = async (u, mode) => { const slug = A.MODES[mode]; if (!focus.slugHidden(slug)) return true; return await focus.mayListHidden(u, await games.getGameBySlug(slug)); };

/** The question bank part of the landing form -> a bank starter id (server/live/bank/index.js parseBankId). A board
 *  (Brain Board) takes the ticked subjects, anything else one subject (or mixed) and a number of questions. */
export function bankChoice(b, pick) {
  const level = BANK_LEVELS.includes(String(b.bankLevel)) ? String(b.bankLevel) : 'a8';
  const board = String(pick || '') === 'mode:board';
  const subs = [].concat(b.bankBoard ?? []).map(String).filter(x => BANK_SUBJECTS.includes(x));
  const subject = b.bankSubject === 'mixed' || BANK_SUBJECTS.includes(String(b.bankSubject)) ? String(b.bankSubject) : 'mixed';
  const count = BANK_COUNTS.includes(+b.bankCount) ? +b.bankCount : 10;
  return { board, level, subject, count, subs: [...new Set(subs)].slice(0, 6) };
}
const many = v => [].concat(v ?? []).map(String);
/** The landing form's Would You Rather Live / Atlas Quest Live fields -> their starter id. */
export const ownStarter = (b, mode) => (mode === 'wyr'
  ? WYR.makeId({ topics: many(b.wyrTopic), count: +b.wyrCount || 10, secs: +b.wyrSecs || 15 })
  : ATL.makeId({ region: String(b.atlasRegion || 'world'), level: String(b.atlasLevel || 'easy'), kinds: many(b.atlasKind), count: +b.atlasCount || 10, secs: +b.atlasSecs || 20 }));
export const bankStarter = (b, pick) => { const c = bankChoice(b, pick); return c.board ? `bank:board:${c.level}:${(c.subs.length >= 2 ? c.subs : BANK_SUBJECTS.slice(0, 5)).join('+')}` : `bank:${c.subject}:${c.level}:${c.count}`; };

/** The landing's form ({ pick: 'mode:<id>'|'game:<id>', set: 'starter:<id>'|'set:<id>', audience, classId, ... }) or
 *  the same as JSON fields ({ mode, gameId, setId, starter, items, ... }). */
export function sessionOpts(b, req) {
  const o = { audience: String(b.audience || 'open'), classId: b.classId ? String(b.classId) : null, clId: b.clId ? String(b.clId) : null, stepId: b.stepId ? String(b.stepId) : null,
    maxPlayers: Number.isInteger(+b.maxPlayers) && +b.maxPlayers > 0 ? +b.maxPlayers : null, replace: b.replace === true || b.replace === '1', lang: req.locale };
  const pick = String(b.pick || '');
  if (pick.startsWith('mode:')) o.mode = pick.slice(5);
  else if (pick.startsWith('game:')) { o.mode = 'game'; o.gameId = pick.slice(5); }
  else { o.mode = b.mode ? String(b.mode) : null; o.gameId = b.gameId ? String(b.gameId) : null; }
  const set = String(b.set || '');
  if (set === 'bank') o.starter = bankStarter(b, pick);
  else if (set.startsWith('starter:')) o.starter = set.slice(8);
  else if (set.startsWith('set:')) o.setId = set.slice(4);
  if (b.setId) o.setId = String(b.setId);
  if (b.starter) o.starter = String(b.starter);
  if (Array.isArray(b.items)) o.items = b.items;
  // Would You Rather Live and Atlas Quest Live make their own questions: never a set, a starter or typed items.
  if (A.OWN_QUESTIONS.has(o.mode)) {
    const own = b.starter && String(b.starter).startsWith(`${o.mode}:`) ? String(b.starter) : ownStarter(b, o.mode);
    o.starter = own; delete o.setId; delete o.items;
  }
  // Tug of Math Live: its grade and length (the landing's fields, or a starter id); the server makes the questions.
  if (o.mode === 'tug') {
    o.starter = b.starter && TUG.parseId(String(b.starter)) ? String(b.starter) : TUG.makeId({ grade: +b.tugGrade || 3, len: b.tugLen === undefined || b.tugLen === '' ? 90 : +b.tugLen });
    delete o.setId; delete o.items;
  }
  // Doodle Hoot Live: the word language, level, rounds, drawing time and guessing (the landing's fields, or a starter id).
  if (o.mode === 'doodle') {
    o.starter = b.starter && DOO.parseId(String(b.starter)) ? String(b.starter)
      : DOO.makeId({ lang: DOO.LANGS.includes(String(b.doodleLang)) ? String(b.doodleLang) : DOO.langFor(req.locale), lvl: +b.doodleLevel || 1, rounds: +b.doodleRounds || 2, secs: +b.doodleSecs || 80, tiles: String(b.doodleTiles) === '1' });
    delete o.setId; delete o.items;
  }
  // Game settings: a JSON object, or the landing form's flat fields (classlive-settings checks every value).
  const flat = Object.fromEntries(Object.keys(ST.KEYS).filter(k => b[k] !== undefined).map(k => [k, b[k]]));
  o.settings = b.settings && typeof b.settings === 'object' && !Array.isArray(b.settings) ? b.settings : flat;
  // The landing's late-join box doesn't know the audience: open rooms keep locking at start (the host can still allow
  // late joiners in the room's settings).
  if (o.audience === 'open' && o.settings === flat) delete o.settings.late;
  // Teams: { n, scoring, presets } (JSON) or the form's teams (0 = off, 2-6) and scoring.
  const tn = b.teams && typeof b.teams === 'object' ? +b.teams.n : +[].concat(b.teams ?? '').pop();
  if (Number.isInteger(tn) && tn >= 2 && tn <= 6) {
    const sc = b.teams && typeof b.teams === 'object' ? b.teams.scoring : [].concat(b.scoring ?? '').pop();
    o.teams = { n: tn, scoring: sc === 'sum' ? 'sum' : 'avg', ...(b.teams && Array.isArray(b.teams.presets) ? { presets: b.teams.presets.map(Number) } : {}) };
  }
  return o;
}

// ---------------------------------------------------------------- the chat's live setup
/** Teams the chat offers (0 = off): the form's teams row has 2 to 6, the chat's card the usual 2 to 4. */
export const CHAT_TEAMS = Object.freeze([0, 2, 3, 4]);
/** Most players: these chips under the activity's own cap, and the cap itself (the form's default). */
export const CHAT_PLAYERS = Object.freeze([10, 20, 30, 40]);
/** The built-in live activities in the form's order. */
export const CHAT_MODES = Object.freeze(['battle', 'quest-race', 'board', 'wyr', 'atlas', 'tug', 'doodle']);
export const MODE_ICON = Object.freeze({ 'quest-race': '🏝️', battle: '⚡', board: '🌟', wyr: '🤔', atlas: '🌍', tug: '🪢', doodle: '🦉' });
export const MODE_KEY = Object.freeze({ 'quest-race': 'questRace', battle: 'battle', board: 'board', wyr: 'wyr', atlas: 'atlas', tug: 'tug', doodle: 'doodle' });
// (the form's own-question settings: Atlas Quest uses points and voices, Would You Rather only voices; Tug of Math and
// Doodle Hoot none of the quiz settings)
const OWN_USED = { atlas: ['points', 'voices'], wyr: ['voices'], tug: [], doodle: [] };

/** A built-in mode the chat offers: never a hidden one (the chat never offers a hidden game, even to an admin), and
 *  Tug of Math only while teams are on. -> a pick or null */
async function modePick(m) {
  const slug = A.MODES[m];
  if (!slug || focus.slugHidden(slug) || (m === 'tug' && !LS.teamsOn())) return null;
  const g = await games.getGameBySlug(slug);
  if (!g || !g.published_version_id) return null;
  return { v: `mode:${m}`, mode: m, quiz: !A.GAME_MODES.has(m), own: A.OWN_QUESTIONS.has(m) || A.GAME_MODES.has(m), teams: m !== 'tug' && m !== 'doodle', cap: A.capacityFor({ mode: m }).max };
}
/** An activity the teacher named (a search card's Host live): its built-in mode, or the activity itself when it can be
 *  played live and hosted for this class (the form's "ready" rule and A.hostable). -> a pick or null */
async function gamePick(u, c, id) {
  const g = id ? await games.getGame(String(id)) : null;
  if (!g || g.status === 'deleted') return null;
  const mode = Object.keys(A.MODES).find(k => A.MODES[k] === g.slug);
  if (mode) return await modePick(mode);
  if (A.NOT_FOR_CLASS.has(g.slug) || !(await C.gameReady(g)) || focus.gameHidden(g)) return null;
  const h = await A.hostable(u, g, 'class', { classId: c ? c.id : null });
  if (!h.ok) return null;
  const chk = await C.liveCheck(h.versionId);
  return { v: `game:${g.id}`, gameId: g.id, title: g.title, icon: g.icon || '🎮', quiz: !!chk.quiz, own: false, teams: true, cap: A.capacityFor({ slug: g.slug, declared: chk.maxPlayers }).max };
}
/** The picks the chat offers: the named activity alone, or every built-in live activity on offer. */
export async function chatPicks(u, c, gameId = null) {
  if (gameId) { const p = await gamePick(u, c, gameId); return p ? [p] : []; }
  return (await Promise.all(CHAT_MODES.map(modePick))).filter(Boolean);
}
/** The teacher's question sets that are ready to play (theirs, then the school's): at most 8, newest first. */
export async function readySets(u) {
  const l = await SETS.listFor(u);
  return [...l.mine, ...l.school].filter(s => s.ready).slice(0, 8);
}
/** The most players for a pick in a class room (the form's ceiling: A.maxPlayersFor with the activity's capacity). */
export const capOf = async (u, pick) => await A.maxPlayersFor(u, 'class', null, { max: pick.cap });
/** Most players' chips for a cap. */
export const playerChips = cap => [...CHAT_PLAYERS.filter(n => n < cap), cap];
/** The class's grade as Tug of Math's (1-8), or 3 (the form's default). */
const tugGrade = c => { const m = c && /\d+/.exec(String(c.grade || '')); const g = m ? +m[0] : 0; return TUG.GRADES.includes(g) ? g : 3; };
/** Teams on in the chat: the server's teams and the pick's own (Tug of Math and Doodle Hoot have none to choose). */
export const teamsFor = pick => LS.teamsOn() && !!pick && pick.teams;

/** The settings the form sends for a class room (views/live.js landingBody values: its defaults, then the teacher's
 *  remembered ones; Voices only while read-aloud is on). */
export async function formSettings(u) {
  const v = { secs: 0, count: 0, shuffleQ: false, shuffleA: true, points: 'speed', late: true, names: 'names', sound: true, emotes: true, ...((((await ST.loadPrefs(u.id)) || {}).settings) || {}) };
  const out = {};
  for (const k of Object.keys(ST.KEYS)) if (v[k] !== undefined) out[k] = typeof v[k] === 'boolean' ? (v[k] ? '1' : '0') : v[k];
  if (ttsEnabled()) out.voices = v.voices || 'ai'; else delete out.voices;
  return out;
}
/**
 * A tap on the chat's card (JSON: { classId, pick, set, subject, level, count, max, teams, scoring, share }; a missing
 * key is the card's default, d.pick) read into the form's own fields, each one checked against the menu now.
 * d: the card's data { classId, classes, gameId, pick: defaults }. -> { ok, c, pick, body, share } | { ok: false, code }
 */
export async function chatBody(u, d, value) {
  let tap = {};
  if (value) { try { tap = JSON.parse(String(value).slice(0, 2000)); } catch { return { ok: false, code: 'liveSetup' }; } }
  if (!tap || typeof tap !== 'object' || Array.isArray(tap)) return { ok: false, code: 'liveSetup' };
  const def = d.pick || {};
  const has = k => tap[k] !== undefined && tap[k] !== null && tap[k] !== '';
  const val = k => (has(k) ? tap[k] : def[k]);
  // The class: the card's, or one of the classes it offered (still one this teacher teaches).
  const classId = d.classId || String(val('classId') || '');
  if (!classId || (!d.classId && !(d.classes || []).includes(classId)) || (d.classId && has('classId') && String(tap.classId) !== d.classId)) return { ok: false, code: 'liveSetup' };
  const c = await S.getClass(classId);
  if (!c || c.archived_at || !(await S.teaches(u, c.id))) return { ok: false, code: 'notFound' };
  const picks = await chatPicks(u, c, d.gameId || null);
  const pick = picks.find(p => p.v === String(val('pick') || ''));
  if (!pick) return { ok: false, code: 'liveSetup' };
  const body = { pick: pick.v, audience: 'class', classId: c.id };
  // Questions: only for an activity that asks a set (the form's question step); the others make their own.
  if (pick.quiz && !pick.own) {
    const set = String(val('set') || 'bank');
    if (set !== 'bank' && !(set.startsWith('set:') && (await readySets(u)).some(s => `set:${s.id}` === set))) return { ok: false, code: 'liveSetup' };
    body.set = set;
    if (set === 'bank') {
      const subject = String(val('subject') || 'mixed'), level = String(val('level') || ''), count = Number(val('count') || 10);
      if (!(subject === 'mixed' || BANK_SUBJECTS.includes(subject)) || !BANK_LEVELS.includes(level) || !BANK_COUNTS.includes(count)) return { ok: false, code: 'liveSetup' };
      Object.assign(body, { bankSubject: subject, bankLevel: level, bankCount: count });
      // Brain Board: a board of subjects, the one picked first, then others to make five (as a quick room's board).
      if (pick.mode === 'board' && subject !== 'mixed') body.bankBoard = [...new Set([subject, ...BANK_SUBJECTS])].slice(0, 5);
    }
  }
  if (pick.mode === 'tug') body.tugGrade = tugGrade(c);
  // Most players: 2 to the activity's cap (the form's field; the server clamps it too, but the chat refuses instead).
  const cap = await capOf(u, pick), max = has('max') ? Number(tap.max) : Math.min(cap, Number(def.max) || cap);
  if (!Number.isInteger(max) || max < 2 || max > cap) return { ok: false, code: 'liveSetup' };
  body.maxPlayers = max;
  // Teams: off, or 2 to 4 with how they score (avg or sum), only where the form shows the teams row.
  const n = has('teams') ? Number(tap.teams) : (teamsFor(pick) ? Number(def.teams || 0) : 0);
  if (!CHAT_TEAMS.includes(n) || (n && !teamsFor(pick))) return { ok: false, code: 'liveSetup' };
  const scoring = String(val('scoring') || 'avg');
  if (!['avg', 'sum'].includes(scoring)) return { ok: false, code: 'liveSetup' };
  if (n) Object.assign(body, { teams: n, scoring });
  // The game settings the teacher keeps (the form shows them filled in from live_prefs and sends what the pick uses).
  const st = await formSettings(u);
  const used = pick.own ? OWN_USED[pick.mode] || [] : null;
  for (const k of Object.keys(st)) if (!(used && ST.QUIZ_ONLY.includes(k) && !used.includes(k))) body[k] = st[k];
  const share = has('share') ? tap.share === true || tap.share === 1 || tap.share === '1' : !!def.share;
  return { ok: true, c, pick, body, share };
}
