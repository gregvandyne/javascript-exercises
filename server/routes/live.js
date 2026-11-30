// Oomba Live pages and APIs (docs/decisions.md "Oomba Live"; protocol and page hooks: docs/live-protocol.md).
//   /join                 one join page: a 7-digit live code here, a 6-character class code goes on to the class flow
//                         (routes/google.js), unchanged. Mounted before googleRoutes.
//   /api/live/join        a code -> a seat token (no cookie, no account, no database row for a guest)
//   /live                 the setup (pick a game or mode, questions, the class) in the Hub's live layer (?in=hr);
//                         on its own, the class's Hub with the layer open (services/live-start.js)
//   /live/host/:sid       the projector page; /live/play/:sid the player's page; /live/frame/:token the game frame
//   /live/results/:id     results (from memory for 10 minutes, then what was saved), .csv for saved runs
//   /live/sets            question sets; /api/live/sets... their API
//   /live/host/:sid/dash  the teacher's dashboard (part 3): the signed-in host only, a phone the class can't see
//   /api/live/prefs       the host's remembered game settings; /api/live/classes/:classId/teams|support the class's
//                         saved teams (the class teams editor) and saved support (LIVE_SAVE_SUPPORT)
//   /api/live/cohost/:sid co-hosts (part 4): the host's panel, invite / cancel / remove / make host; the invitee's
//                         answer; a co-host leaving. /live/cohost/:sid the invite page (LIVE_COHOST; 404 when off)
// Everything answers 404 while LIVE_CLASSROOM=0 (the class-code /join keeps working).
import { Router } from 'express';
import { config } from '../config.js';
import { readToken, requireAnyAccount } from '../auth.js';
import { page, notFound, VERSION } from '../views/layout.js';
import { rateLimit, allow } from '../services/ratelimit.js';
import { googleEnabled } from '../oidc.js';
import { requestOrigin, frameDocument, sendFrame, sendFrameText, frameOrigins } from '../services/frame.js';
import { localeInfo, normalizeCode, tFor } from '../i18n/index.js';
import { log } from '../services/log.js';
import * as games from '../services/games.js';
import * as S from '../services/schools.js';
import * as L from '../services/lessons.js';
import * as PROG from '../services/progress.js';
import * as LS from '../services/classlive-sessions.js';
import * as A from '../services/classlive-access.js';
import * as R from '../services/classlive-results.js';
import * as SETS from '../services/classlive-sets.js';
import * as C from '../services/classlive-check.js';
import * as T from '../services/classlive-teams.js';
import * as ST from '../services/classlive-settings.js';
import * as D from '../services/classlive-dash.js';
import * as CH from '../services/classlive-cohost.js';
import { BONUS_REASONS } from '../services/classlive-protocol.js';
import { nicksFor } from '../services/classlive-names.js';
import { gcLiveAnnounce } from './gclassroom.js';
import { STARTERS } from '../live/starters.js';
import { pickerFor, parseBankId, SUBJECTS as BANK_SUBJECTS, LEVELS as BANK_LEVELS, COUNTS as BANK_COUNTS } from '../live/bank/index.js';
import * as WYR from '../live/wyr.js';
import * as ATL from '../live/atlas.js';
import * as TUG from '../live/tug.js';
import * as DOO from '../live/doodle.js';
import { tug as tugGen } from '../live/tug-gen.js';
import { playedHtml } from '../builder/activity-data.js';
import { familyOfOwner, familiesOn } from '../services/family.js';
import { isGrownup } from '../auth.js';
import * as V from '../views/live.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { audit } from '../db.js';
import * as VC from '../services/verify-change.js';
import { draftQuestions, draftFromLesson, LESSON, KINDS as SET_AI_KINDS } from '../services/set-ai.js';
import * as focus from '../services/game-focus.js';
import * as LST from '../services/live-start.js';

export const router = Router();
const LOBBY_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../live/lobby.html');
const on = (req, res, next) => (LS.liveOn() ? next() : next('router'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const noStore = res => res.set('Cache-Control', 'no-store');
const apiErr = (req, res, status, code, extra = {}) => res.status(status).json({ error: req.t(`live.api.${code}`), code, ...extra });
const hostOnly = (req, res, next) => (A.canHost(req.user) ? next() : (req.originalUrl.startsWith('/api/') ? res.status(404).json({ error: req.t('errors.api.notFound') }) : res.redirect(302, '/join')));
const CODE_RE = /^\d{7}$/;
/** Part 4: this account's role in an open session ('host' | 'cohost' | null). */
const ctlRole = (s, u) => (s && u && s.phase !== 'ended' ? LS.roleOf(s, u.id) : null);
/** What a controller's pages need: { role, tier, cohosts: the co-host feature is on for this room }. */
const ctlInfo = (s, u) => { const role = LS.roleOf(s, u.id); return { role, tier: role === 'host' ? s.host.tier : (s.cohosts.get(u.id) || {}).tier || 'limited', cohosts: LS.cohostOn() && s.audience !== 'open' && role === 'host' }; };
const digits = v => String(v ?? '').replace(/[\s-]/g, '');

// ---------------------------------------------------------------- /join (live codes; class codes go on)
router.get('/join/:code', (req, res, next) => {
  if (!LS.liveOn() || !CODE_RE.test(digits(req.params.code))) return next();
  res.redirect(302, `/join#${digits(req.params.code)}`);
});
router.get('/join', (req, res, next) => {
  if (!LS.liveOn()) return next();
  const q = req.query;
  if (q.code !== undefined || q.gerr || q.jerr || q.bad) {
    // A live code typed without the page script: it goes to the page's #fragment (never kept in an address again).
    // go=1: from a game page's "Join" box, where the player already pressed Join (the join page goes straight on).
    if (CODE_RE.test(digits(q.code))) return res.redirect(302, `/join#${q.go === '1' ? 'go=' : ''}${digits(q.code)}`);
    if (googleEnabled()) return next();   // a class code: the class flow (routes/google.js)
    return joinPage(req, res, { bad: true });
  }
  joinPage(req, res);
});
function joinPage(req, res, { bad = false } = {}) {
  noStore(res);
  page(req, res, { title: req.t('live.join.title'), bare: true, bodyClass: 'lv-body', head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`,
    body: V.joinBody(req, { googleOn: googleEnabled(), bad, nicks: nicksFor(req.locale) }), scripts: ['/js/live-join.js'] });
}

/** A seat from a token in a request body: -> { s, seat } or null. */
function seatOf(tok) {
  const p = readToken(String(tok || ''));
  const s = p && LS.get(p.s);
  const seat = s && LS.seatFor(s, p);
  return seat && s.phase !== 'ended' ? { s, seat, p } : null;
}
const seatInfo = (s, seat) => ({ seat: seat.no, nick: seat.nick, name: s.nameMode === 'accounts' ? seat.name : '', avatar: seat.avatar });

router.post('/api/live/join', on, async (req, res) => {
  const t0 = Date.now();
  const key = LS.joinKeys(req);
  // Every answer takes at least 150 ms, so timing says nothing about which codes exist.
  const reply = async (status, body) => { const wait = LS.JOIN_LIMITS.minMs - (Date.now() - t0); if (wait > 0) await sleep(wait); noStore(res); res.status(status).json(body); };
  const err = (status, code, extra = {}) => reply(status, { error: req.t(`live.join.${code}`), code, ...extra });
  const why = LS.joinTry(key);
  if (why) return err(429, 'slowDown');
  const code = digits(req.body && req.body.code);
  if (!CODE_RE.test(code)) return err(400, 'badCode');
  const s = LS.byJoinCode(code);
  if (!s) { LS.joinMiss(key); return err(404, 'notFound'); }
  // "Play as a guest" in a class (or family) room: those rooms seat signed-in players as themselves, so say so rather
  // than seating them as themselves anyway.
  if (req.body && req.body.asGuest && s.audience !== 'open' && !s.shared && req.user && !req.user.is_guest) return err(400, 'onlyYou');
  const r = LS.join(s, req.user, { asGuest: !!(req.body && req.body.asGuest), useMine: !!(req.body && req.body.useMine), lang: req.locale });
  if (!r.ok) {
    const status = { signIn: 401, notMember: 403, removed: 403, takenDown: 404, locked: 409, full: 409, ended: 410 }[r.code] || 400;
    // A full room says how many it holds ("This game is full (30 players).").
    if (r.code === 'full') return reply(409, { error: req.t('live.join.full', { max: s.settings.maxPlayers }), code: 'full', max: s.settings.maxPlayers });
    return err(status, r.code, r.code === 'signIn' ? { login: '/login?next=%2Fjoin' } : {});
  }
  return reply(200, { sid: s.id, tok: r.token, ...seatInfo(s, r.seat), audience: s.audience, nameMode: s.nameMode, title: s.title, again: r.again, canReroll: !r.seat.everConnected && LS.mayReroll(s, r.seat), play: `/live/play/${s.id}` });
});

router.post('/api/live/reroll', on, (req, res) => {
  noStore(res);
  const x = seatOf(req.body && req.body.tok);
  if (!x) return res.status(404).json({ error: req.t('live.join.ended'), code: 'ended' });
  const seat = LS.reroll(x.s, x.seat);
  if (!seat) return res.status(429).json({ error: req.t('live.join.slowDown'), code: 'slowDown' });
  res.json(seatInfo(x.s, seat));
});

router.post('/api/live/report', on, (req, res) => {
  noStore(res);
  const x = seatOf(req.body && req.body.tok);
  if (!x) return res.status(404).json({ error: req.t('live.join.ended'), code: 'ended' });
  const reason = String((req.body && req.body.reason) || '');
  if (!R.REPORT_REASONS.includes(reason)) return res.status(400).json({ error: req.t('errors.api.badRequest') });
  if (!allow(`lv-rep:${x.seat.nonce}`, 3, 3600e3)) return res.status(429).json({ error: req.t('live.join.slowDown'), code: 'slowDown' });
  R.report(x.s, reason);
  x.s.reports++;
  // The host hears about every report (never who sent it); from the third, admins see it flagged in the log too.
  LS.toHost(x.s, { t: 'rp', n: x.s.reports });
  if (x.s.reports === 3) log('warn', 'live session reported 3 times', { sid: x.s.id });
  res.json({ ok: true, toast: req.t('live.play.reportThanks') });
});

// ---------------------------------------------------------------- /live: the host's landing
/** A built-in mode whose official game is hidden (ARCADE off, services/game-focus.js: Quest Race) is offered only to a
 *  host whose class has that game assigned, and to the platform admin. */
const modeOpen = (u, mode) => { const slug = A.MODES[mode]; if (!focus.slugHidden(slug)) return true; return focus.mayOpenHidden(u, games.getGameBySlug(slug)); };
const officialReady = () => games.listVisible(null, { official: true, limit: 100 }).filter(g => !Object.values(A.MODES).includes(g.slug));
router.get('/live', on, requireAnyAccount, hostOnly, (req, res) => {
  const t = req.t, u = req.user;
  // Live games start in the Hub (docs/decisions.md "Live games start in the Hub"; services/live-start.js): /live on its
  // own goes to the class's Hub with the live layer open and the game kept, or asks "Which class?", or says "Make a
  // class" first. The Hub's layer (?in=hr, then the frame's cookie) is the setup page. Never a 404: old links work.
  const family = isGrownup(u) && familiesOn(req) && !!familyOfOwner(u.id);
  const inHub = !!req.hrEmbed || req.query.in === 'hr';
  const to = inHub ? (S.classesOf(u.id, 'teacher').length || family ? null : { none: true }) : LST.startFor(u, req.query, { family });
  // A co-host never loses their invites or the rooms they help run (part 4): "Which class?" and the no-class page list
  // them, and a class's Hub shows them in its live layer (the setup page below, ?in=hr). Someone who only co-hosts (a
  // colleague or a specialist with no class of their own) gets them first, with "Make a class" as the way to run their own.
  const cohost = { invites: CH.invitesFor(u).map(x => ({ sid: x.s.id, title: x.s.title, from: x.from })), on: CH.cohostingFor(u).map(x => ({ sid: x.id, title: x.title })) };
  const cohosting = cohost.invites.length + cohost.on.length > 0;
  if (to && to.go) { noStore(res); return res.redirect(302, to.go); }
  if (to) {
    noStore(res);
    return page(req, res, { title: t(to.pick ? 'live.start.pickTitle' : cohosting ? 'live.start.cohostTitle' : 'live.start.noneTitle'), active: 'live', mid: true, head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`,
      body: V.startBody(req, { pick: to.pick && to.pick.map(c => ({ ...c, students: S.roster(c.id).filter(m => m.role === 'student').length })), hub: c => LST.hubLive(c.id, req.query), make: S.isSchoolStaff(u) ? '/teach?new=class' : '/signup/teacher/school', cohost }) });
  }
  const ready = list => list.filter(g => g.published_version_id && C.gameReady(g)).map(g => { const c = C.liveCheck(g.published_version_id); return { id: g.id, icon: g.icon, title: g.title, quiz: c.quiz, teams: !!c.teams, cap: A.capacityFor({ slug: g.slug, declared: c.maxPlayers }) }; });
  const mine = games.myGames(u.id, 200).filter(g => g.status === 'published' && !g.hidden_reason);
  const teaching = S.classesOf(u.id, 'teacher');
  const sharedSeen = new Set(mine.map(g => g.id));
  const shared = [];
  for (const c of teaching) for (const g of games.classGames(c.id, { limit: 100 })) if (!sharedSeen.has(g.id)) { sharedSeen.add(g.id); shared.push(g); }
  // Teachers see no just-for-fun games (A.NOT_FOR_CLASS); a parent hosting for their family may still pick them.
  const official = ready(officialReady().filter(g => !(A.teacherHost(u) && A.NOT_FOR_CLASS.has(g.slug))));
  const groups = [...(official.length ? [{ key: 'official', games: official }] : []), { key: 'mine', games: ready(mine) }, ...(teaching.length ? [{ key: 'shared', games: ready(shared) }] : [])];
  const modes = [
    { id: 'quest-race', icon: '🏝️', title: t('live.mode.questRace'), text: t('live.mode.questRaceText') },
    { id: 'battle', icon: '⚡', title: t('live.mode.battle'), text: t('live.mode.battleText') },
    { id: 'board', icon: '🌟', title: t('live.mode.board'), text: t('live.mode.boardText') },
    { id: 'wyr', icon: '🤔', title: t('live.mode.wyr'), text: t('live.mode.wyrText'), own: true },
    { id: 'atlas', icon: '🌍', title: t('live.mode.atlas'), text: t('live.mode.atlasText'), own: true },
    // Tug of Math Live is two teams: not offered while teams are switched off (LIVE_TEAMS=0)
    ...(LS.teamsOn() ? [{ id: 'tug', icon: '🪢', title: t('live.mode.tug'), text: t('live.mode.tugText'), own: true }] : []),
    { id: 'doodle', icon: '🦉', title: t('live.mode.doodle'), text: t('live.mode.doodleText'), own: true },
  ].filter(m => modeOpen(u, m.id)).map(m => ({ ...m, cap: A.capacityFor({ mode: m.id }) }));
  const starters = STARTERS.map(id => ({ id, title: t(`live.starter.title.${id.replace('-', '')}`) }));
  const q = req.query;
  // P6 (CS Quest): ?starter= fills the form with a platform starter a lesson plan names (unknown ones are ignored).
  const starter = starterPre(q.starter);
  const pre = {
    pick: q.game ? `game:${String(q.game)}` : q.mode ? `mode:${String(q.mode)}` : starter && starter.mode ? `mode:${starter.mode}` : '',
    classId: q.class ? String(q.class) : '', audience: q.class || q.cl ? 'class' : '',
    set: q.set ? `set:${String(q.set)}` : starter && starter.kind === 'bank' ? 'bank' : starter && starter.kind === 'fixed' ? `starter:${starter.id}` : '',
    clId: q.cl ? String(q.cl) : '', stepId: q.step ? String(q.step) : '', starter,
  };
  // From a lesson's "Host live": the class comes from the class lesson.
  if (pre.clId && !pre.classId) { const cl = L.getClassLesson(pre.clId); if (cl) pre.classId = cl.class_id; }
  noStore(res);
  // Opened from a class (its "Host a live game" or a lesson): a way back to it, and its name under the heading.
  const forClass = pre.classId ? teaching.find(c => c.id === pre.classId) : null;
  // In steps like the Builder's setup (/build/new): its stylesheet for the shared look (progress, cards, Back / Next).
  page(req, res, { title: t('live.landing.title'), active: 'live', mid: true, head: `<link rel="stylesheet" href="/css/build-setup.css?v=${VERSION}"><link rel="stylesheet" href="/css/live.css?v=${VERSION}">`, scripts: ['/js/live-sets.js'],
    ...(forClass ? { back: `/class/${forClass.id}`, backLabel: forClass.name } : {}),
    body: V.landingBody(req, { forClass, inHub, modes, groups, sets: SETS.listFor(u), starters, classes: teaching, family, pre, recent: R.hostRuns(u.id, 8), maxPlayers: A.maxPlayersFor(u, 'open', null) === 30 ? 30 : config.liveMaxPlayers, origin: requestOrigin(req),
      prefs: ST.loadPrefs(u.id), teamsOn: LS.teamsOn(), bank: pickerFor(req.locale), wyr: wyrPicker(req), atlas: atlasPicker(req), tug: LS.teamsOn() && modeOpen(u, 'tug') ? tugPicker(req) : null, doodle: doodlePicker(req),
      cohost }) });
});

/**
 * P6: a /live?starter=<id> preselect. The id is one the session API already understands (classlive-quiz.loadItems):
 * 'wyr:<topics|mix>:<count>:<secs>' (Would You Rather Live), 'atlas:<region>:<level>:<kinds>:<count>:<secs>',
 * 'bank:<subject|mixed>:<level>:<count>' or 'bank:board:<level>:<subject>+<subject>' (the question bank), or a fixed
 * starter ('science', 'geo', 'board', 'math-8'…). Anything else -> null, and the landing shows its defaults.
 * -> { id, kind: 'wyr'|'atlas'|'bank'|'fixed', mode: the mode it implies or null, wyr?, atlas?, bank? }
 */
export function starterPre(id) {
  // a '+' between topics or subjects arrives as a space when the link did not encode it: no id ever has a space
  const s = typeof id === 'string' ? id.replace(/ /g, '+') : '';
  if (!s || s.length > 80) return null;
  if (s.startsWith('wyr:')) { const p = WYR.parseId(s); return p ? { id: s, kind: 'wyr', mode: 'wyr', wyr: p } : null; }
  if (s.startsWith('atlas:')) { const p = ATL.parseId(s); return p ? { id: s, kind: 'atlas', mode: 'atlas', atlas: p } : null; }
  if (s.startsWith('tug:')) { const p = TUG.parseId(s); return p ? { id: s, kind: 'tug', mode: 'tug', tug: p } : null; }
  if (s.startsWith('doodle:')) { const p = DOO.parseId(s); return p ? { id: s, kind: 'doodle', mode: 'doodle', doodle: p } : null; }
  if (s.startsWith('bank:')) { const p = parseBankId(s); return p ? { id: s, kind: 'bank', mode: p.board ? 'board' : null, bank: p } : null; }
  return STARTERS.includes(s) ? { id: s, kind: 'fixed', mode: s === 'board' ? 'board' : null } : null;
}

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
/** The Would You Rather Live and Atlas Quest Live options on the landing (their own questions, no question set). */
const wyrPicker = req => ({ topics: WYR.topicsFor(req.locale), counts: WYR.COUNTS, secs: WYR.SECS });
const atlasPicker = req => {
  const t = req.t;
  return { regions: ATL.REGIONS.map(id => ({ id, name: t(`live.atlas.region.${id}`) })), levels: ATL.LEVELS.map(id => ({ id, name: t(`live.atlas.level.${id}`) })),
    kinds: ATL.KINDS.map(id => ({ id, name: t(`live.atlas.kind.${id}`) })), counts: ATL.COUNTS, secs: ATL.SECS };
};
/** Tug of Math Live's options on the landing: the grade (1-8) and the match length. */
const tugPicker = req => {
  const G = tugGen().TugGen, of = req.t('live.tugUi.of');
  const line = q => G.text(q, of) + (G.form(q) === 'value' ? ' = ?' : '');
  // three sample questions per grade (the game's own setup card shows the same ones)
  const samples = Object.fromEntries(TUG.GRADES.map(g => [g, [0, 1, 2].map(i => line(G.sample(g, i))).join(' · ')]));
  // each grade's name in the page's language ("Grade 3", "Groep 5", "Year 4", "כיתה ג׳": not every school counts the same)
  const names = req.t('live.tugUi.grades').split('|');
  return { grades: TUG.GRADES, lens: TUG.LENS, samples, names: Object.fromEntries(TUG.GRADES.map(g => [g, names[g - 1] || String(g)])) };
};
/** Doodle Hoot Live's options on the landing: the word language (each named in its own language), the level with
 *  three sample words, the rounds, the drawing time and how players guess (typing, or letter tiles). */
const LANG_NAMES = { en: 'English (US)', 'en-GB': 'English (UK)', es: 'Español', fr: 'Français', de: 'Deutsch', it: 'Italiano', pt: 'Português', nl: 'Nederlands', ru: 'Русский', ja: '日本語', 'zh-Hant': '繁體中文', ar: 'العربية', he: 'עברית' };
const doodlePicker = req => {
  const names = req.t('live.doodleUi.levels').split('|');
  const samples = Object.fromEntries(DOO.LANGS.map(l => [l, Object.fromEntries(DOO.LEVELS.map(v => [v, DOO.samples(l, v).join(' · ')]))]));
  return { langs: DOO.LANGS.map(id => ({ id, name: LANG_NAMES[id] || id })), lang: DOO.langFor(req.locale), levels: DOO.LEVELS.map(v => ({ v, name: names[v - 1] || String(v) })),
    rounds: DOO.ROUNDS, secs: DOO.SECS, samples };
};
const many = v => [].concat(v ?? []).map(String);
/** The landing form's Would You Rather Live / Atlas Quest Live fields -> their starter id. */
export const ownStarter = (b, mode) => (mode === 'wyr'
  ? WYR.makeId({ topics: many(b.wyrTopic), count: +b.wyrCount || 10, secs: +b.wyrSecs || 15 })
  : ATL.makeId({ region: String(b.atlasRegion || 'world'), level: String(b.atlasLevel || 'easy'), kinds: many(b.atlasKind), count: +b.atlasCount || 10, secs: +b.atlasSecs || 20 }));
const bankStarter = (b, pick) => { const c = bankChoice(b, pick); return c.board ? `bank:board:${c.level}:${(c.subs.length >= 2 ? c.subs : BANK_SUBJECTS.slice(0, 5)).join('+')}` : `bank:${c.subject}:${c.level}:${c.count}`; };

/** The landing's form ({ pick: 'mode:<id>'|'game:<id>', set: 'starter:<id>'|'set:<id>', audience, classId, ... }) or
 *  the same as JSON fields ({ mode, gameId, setId, starter, items, ... }). */
function sessionOpts(b, req) {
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
/** "Play the missed questions again" and "Play again with these teams" (a saved class run): the run's game, audience,
 *  class, settings and teams; the questions (missed: accuracy under 100 %, lowest first, at most 20) or the team plan.
 *  -> { ok, opts } | { ok: false, status, code } */
function fromRunOpts(req, b) {
  const u = req.user, id = String(b.fromRun || b.againRun || '');
  const mem = LS.get(id);
  const mine = mem && mem.host.userId === u.id && mem.summary ? mem : null;
  const saved = mine ? null : R.persisted(u, id);
  if (!mine && !saved) return { ok: false, status: 404, code: 'notFound' };
  const run = mine ? { mode: mine.mode, game_id: mine.gameId, audience: mine.audience, class_id: mine.classId, set_id: mine.setId, title: mine.title } : saved.run;
  const settings = mine ? mine.summary.settings : saved.settings;
  // A saved run's setup: its n and presets (runs saved since they were kept); an older run lists only the teams that
  // had a member, so those are renumbered 1..n in order and the plan follows (renumber: old k -> new k).
  let teamCfg = null, renumber = null;
  if (mine) teamCfg = T.setupOf(mine);
  else if (saved.teams && Array.isArray(saved.teams.list)) {
    const st = saved.teams, list = st.list.slice().sort((a, c) => a.k - c.k);
    if (Number.isInteger(st.n) && Array.isArray(st.presets)) teamCfg = { n: st.n, presets: st.presets, scoring: st.scoring };
    else { teamCfg = { n: list.length, presets: list.map(t => t.p), scoring: st.scoring }; renumber = new Map(list.map((t, i) => [t.k, i + 1])); }
  }
  const o = { mode: run.mode, gameId: run.mode === 'game' ? run.game_id : null, audience: run.audience, classId: run.class_id, lang: req.locale, replace: true, title: run.title,
    ...(settings ? { settings } : {}), ...(teamCfg && teamCfg.n >= 2 ? { teams: teamCfg } : {}) };
  if (run.audience === 'class' && !run.class_id) return { ok: false, status: 400, code: 'noClass' };
  // Would You Rather Live (a vote) and Atlas Quest Live (a map): nothing to play "missed"; play again asks the same
  // questions while the run is in memory, new ones of the same kind otherwise.
  if (b.fromRun && (A.OWN_QUESTIONS.has(run.mode) || A.GAME_MODES.has(run.mode))) return { ok: false, status: 400, code: 'noMissed' };
  // Tug of Math Live: the same grade and length (kept with the run's settings).
  if (run.mode === 'tug') o.starter = (mine && mine.tug && mine.tug.id) || (settings && TUG.parseId(settings.tug) ? settings.tug : TUG.DEFAULT_ID);
  // Doodle Hoot Live: the same language, level, rounds and time.
  if (run.mode === 'doodle') { o.starter = (mine && mine.doodle && mine.doodle.id) || (settings && DOO.parseId(settings.doodle) ? settings.doodle : DOO.DEFAULT_ID); delete o.teams; }
  if (A.OWN_QUESTIONS.has(run.mode) && mine && mine.allItems) o.trusted = mine.allItems.map(it => ({ ...it, secs: it.own || it.secs }));
  if (b.fromRun) {
    const m = R.missedOf(mine ? mine.summary.items : saved.items);
    if (!m.ok) return { ok: false, status: 400, code: m.code };
    o.items = m.items;
    o.settings = { ...(o.settings || {}), count: 0 };
  } else {
    // Play again with these teams: the run's questions again; the plan is who was on which team.
    if (mine && mine.allItems) o.items = mine.allItems.map(it => ({ q: it.q, choices: it.choices, answer: it.answer, secs: it.own || it.secs }));
    else if (run.set_id) o.setId = run.set_id;
    else { const all = (mine ? mine.summary.items : saved.items).map(R.asItem).filter(Boolean); if (all.length) o.items = all; }
    const plan = new Map();
    if (mine) { for (const seat of [...mine.seats.values(), ...(mine.gone || [])]) if (seat.userId && seat.team) plan.set(seat.userId, seat.team); }
    else for (const r of saved.scores) { const k = renumber ? renumber.get(r.team) : r.team; if (k) plan.set(r.user_id, k); }
    if (!o.teams) return { ok: false, status: 400, code: 'teamsOff' };
    o.plan = plan;
  }
  return { ok: true, opts: o };
}
router.post('/api/live/sessions', on, requireAnyAccount, hostOnly, rateLimit('lv-new', 30, 3600e3), (req, res) => {
  const b = req.body || {};
  // Play again with the same players (while they linger after the end).
  if (b.again) {
    const r = LS.rematch(LS.get(String(b.again)), req.user, { shuffle: b.shuffle === true || b.shuffle === '1' });
    if (!r.ok) return apiErr(req, res, r.code === 'againGone' ? 410 : 400, r.code === 'againGone' ? 'againGone' : r.code);
    return res.json({ sid: r.session.id, redirect: `/live/host/${r.session.id}`, moved: r.moved });
  }
  let opts;
  if (b.fromRun || b.againRun) {
    const f = fromRunOpts(req, b);
    if (!f.ok) return apiErr(req, res, f.status, f.code);
    opts = f.opts;
  } else opts = sessionOpts(b, req);
  // Tug of Math and Question Battle are off the site (game-focus.js removedGames): no new room in their modes, from any
  // form or saved run, unless the host may still open the game (the platform admin, a class with it assigned).
  if (opts.mode && focus.slugRemoved(A.MODES[opts.mode]) && !modeOpen(req.user, opts.mode)) return apiErr(req, res, 404, 'notFound');
  const r = LS.createSession(req.user, opts);
  if (!r.ok) {
    if (r.code === 'hasOpen') {
      // What the open room is, so the teacher can choose: go back to it, or end it and open the new one.
      const old = LS.get(r.sid);
      const players = old ? [...old.seats.values()].filter(x => x.conn).length : 0;
      return apiErr(req, res, 409, 'hasOpen', { sid: r.sid, host: `/live/host/${r.sid}`, title: old ? old.title : '', started: !!(old && old.startedAt), since: old ? old.createdAt : null, players });
    }
    const status = { off: 404, notHost: 404, notFound: 404, busy: 503 }[r.code] || 400;
    return apiErr(req, res, status, r.code, r.issue ? { issue: r.issue.code } : {});
  }
  // Remember where the questions came from, for next time (the landing preselects it).
  if (!b.again && !b.fromRun && !b.againRun && b.set) {
    const c = bankChoice(b, b.pick), set = String(b.set);
    try { ST.saveBankPref(req.user.id, { set: set === 'bank' || set.startsWith('set:') ? set : 'bank', subject: c.subject, level: c.level, count: c.count, ...(c.subs.length >= 2 ? { board: c.subs } : {}) }); } catch { /* not important */ }
  }
  res.json({ sid: r.session.id, redirect: `/live/host/${r.session.id}` });
});

// ---------------------------------------------------------------- the host's page
router.get('/live/host/:sid', on, requireAnyAccount, (req, res) => {
  const s = LS.get(req.params.sid);
  if (s && s.phase === 'ended' && (s.host.userId === req.user.id || (s.endCtl && s.endCtl.has(req.user.id)))) return res.redirect(302, `/live/results/${s.id}`);
  // The host, or a co-host (part 4: the projector slot is decided at hello).
  const role = ctlRole(s, req.user);
  if (!role) return notFound(req, res);
  if (role === 'host') s.host.lang = req.locale; else s.cohosts.get(req.user.id).lang = req.locale;
  noStore(res);
  page(req, res, { title: req.t('live.host.title'), bare: true, companion: 'live', bodyClass: 'lv-body lv-projector', head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`,
    body: V.hostBody(req, { s, origin: requestOrigin(req), token: LS.ctlToken(s, req.user.id), nicks: nicksFor(req.locale), classSignIn: s.audience !== 'open',
      teamsOn: LS.teamsOn(), hasLast: LS.teamsOn() && s.audience === 'class' && !!T.loadClassTeams(s.classId), ctl: ctlInfo(s, req.user),
      // Google Classroom (routes/gclassroom.js): the host of a class game can announce it in the linked Classroom stream.
      gcAnnounce: role === 'host' ? gcLiveAnnounce(req, s) : '',
      // Inside Homeroom (its layer or its projector view: routes/homeroom-liveembed.js): the class's students join from
      // their desks by themselves, so the join box says so and keeps the code small, for anyone not in Homeroom
      inHr: !!req.hrEmbed && s.audience === 'class',
      // One place for the code in the Hub (docs/decisions.md "Live games start in the Hub"): the layer's Share. The
      // layer's host screen shows no code; the projector view (?proj=1) shows it once the game is shared, for the
      // people outside the class in the room.
      hrCode: !!req.hrEmbed && req.query.proj === '1' && !!s.shared, hrLayer: !!req.hrEmbed && req.query.proj !== '1' }), scripts: ['/js/live-host.js'] });
});

// ---------------------------------------------------------------- the teacher's dashboard (part 3)
// The address holds only the session id (the projector shows it as a QR): the page needs the host's own sign-in, so a
// student who scans it gets the sign-in page, and anyone else signed in a 404. The host token is in the page only for
// that account, never in the address.
// Part 4: a co-host's Teacher view is this page with their own token; a pending invitee who scans the projector's QR is
// sent to their invite.
router.get('/live/host/:sid/dash', on, requireAnyAccount, (req, res) => {
  const s = LS.get(req.params.sid);
  if (s && s.phase === 'ended' && (s.host.userId === req.user.id || (s.endCtl && s.endCtl.has(req.user.id)))) return res.redirect(302, `/live/results/${s.id}`);
  const role = ctlRole(s, req.user);
  if (!role) {
    if (s && s.phase !== 'ended' && LS.cohostOn() && s.invites.has(req.user.id)) return res.redirect(302, `/live/cohost/${s.id}`);
    return notFound(req, res);
  }
  noStore(res);
  page(req, res, { title: req.t('live.dash.title'), bare: true, bodyClass: 'lv-body lv-dashboard', head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`,
    body: V.dashBody(req, { s, token: LS.ctlToken(s, req.user.id), nicks: nicksFor(req.locale), presets: T.presetsFor(req.t), saveSupport: LS.supportSaveOn(s), ctl: ctlInfo(s, req.user), origin: requestOrigin(req),
      rosterNames: s.audience === 'class' && rosterNames(req.user, s.classId).size > 0 }), scripts: ['/js/live-dash.js'] });
});
/** The Teacher view's "Show class-list names": { names: { seat: roster name } } for the seats of a class game, only for a
 *  full-tier controller who manages the class (rosterNames: its teachers, the school's admins). Asked for by the Teacher
 *  view when the teacher presses the button (off by default); never part of the session, so it cannot reach the
 *  projector, a player or a game frame. Everyone else: 404. */
router.get('/api/live/host/:sid/roster-names', on, requireAnyAccount, (req, res) => {
  const s = LS.get(req.params.sid);
  const role = ctlRole(s, req.user);
  if (!role || s.audience !== 'class' || ctlInfo(s, req.user).tier !== 'full') return res.status(404).json({ error: req.t('errors.api.notFound') });
  const rn = rosterNames(req.user, s.classId);
  if (!rn.size) return res.status(404).json({ error: req.t('errors.api.notFound') });
  const names = {};
  for (const seat of s.seats.values()) { const n = seat.userId && rn.get(seat.userId); if (n) names[seat.no] = n; }
  noStore(res);
  res.json({ names });
});

// ---------------------------------------------------------------- co-hosts (part 4)
const cohostOn = (req, res, next) => (LS.cohostOn() ? next() : res.status(404).json({ error: req.t('errors.api.notFound') }));
const notFoundJson = (req, res) => res.status(404).json({ error: req.t('errors.api.notFound') });
const cohostErr = (req, res, status, code) => res.status(status).json({ error: req.t(`live.api.cohost.${code}`), code });
/** The host's panel: who runs the game, who may be invited (names from lists the host already sees), the link. */
router.get('/api/live/cohost/:sid', on, cohostOn, requireAnyAccount, (req, res) => {
  const s = LS.get(req.params.sid);
  if (!s || s.phase === 'ended' || s.host.userId !== req.user.id) return notFoundJson(req, res);
  if (s.audience === 'open') return cohostErr(req, res, 400, 'cohostRoom');
  noStore(res);
  res.json(CH.view(s));
});
router.post('/api/live/cohost/:sid', on, cohostOn, requireAnyAccount, rateLimit('lv-cohost', 60, 3600e3), (req, res) => {
  const s = LS.get(req.params.sid), b = req.body || {};
  if (!s || s.phase === 'ended' || s.host.userId !== req.user.id) return notFoundJson(req, res);
  const fn = { invite: CH.invite, cancel: CH.cancel, remove: CH.remove, host: CH.makeHost }[String(b.a || '')];
  if (!fn) return res.status(400).json({ error: req.t('errors.api.badRequest') });
  const r = fn(s, req.user, String(b.userId || ''));
  if (!r.ok) return r.code === 'notFound' || r.code === 'off' ? notFoundJson(req, res) : cohostErr(req, res, 400, r.code);
  noStore(res);
  res.json({ ok: true, ...(b.a === 'host' ? {} : CH.view(s)), ...(b.a === 'invite' ? { toast: req.t('live.cohost.toastInvited') } : {}), ...(b.a === 'host' ? { redirect: `/live/host/${s.id}/dash` } : {}) });
});
const yes = v => v === true || v === 1 || v === '1' || v === 'yes';
router.post('/api/live/cohost/:sid/answer', on, cohostOn, requireAnyAccount, rateLimit('lv-cohost-ans', 30, 3600e3), (req, res) => {
  const s = LS.get(req.params.sid);
  const want = yes((req.body || {}).yes);
  const r = CH.answer(s, req.user, want);
  if (!r.ok) return cohostErr(req, res, 410, 'gone');
  noStore(res);
  res.json({ ok: true, redirect: want ? `/live/host/${s.id}/dash` : '/live' });
});
router.post('/api/live/cohost/:sid/leave', on, cohostOn, requireAnyAccount, (req, res) => {
  const s = LS.get(req.params.sid);
  const r = CH.leave(s, req.user);
  if (!r.ok) return notFoundJson(req, res);
  res.json({ ok: true, redirect: '/live', toast: req.t('live.cohost.left') });
});
/** The invite page: only for the invited account (anyone else gets the same 404 as an unknown session); a co-host or
 *  the host goes to their Teacher view. */
router.get('/live/cohost/:sid', on, requireAnyAccount, (req, res) => {
  const s = LS.get(req.params.sid);
  if (!LS.cohostOn() || !s || s.phase === 'ended') return notFound(req, res);
  if (ctlRole(s, req.user)) return res.redirect(302, `/live/host/${s.id}/dash`);
  CH.prune(s);
  const inv = s.invites.get(req.user.id);
  if (!inv) return notFound(req, res);
  noStore(res);
  page(req, res, { title: req.t('live.cohost.inviteTitle'), bare: true, mid: true, bodyClass: 'lv-body', head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`,
    body: V.cohostInviteBody(req, { s, from: s.names.get(inv.by) || '', tier: inv.tier }) });
});

// ---------------------------------------------------------------- remembered settings (part 3)
router.get('/api/live/prefs', on, requireAnyAccount, hostOnly, (req, res) => { noStore(res); res.json(ST.loadPrefs(req.user.id) || {}); });
router.post('/api/live/prefs', on, requireAnyAccount, hostOnly, rateLimit('lv-prefs', 60, 3600e3), (req, res) => {
  const b = req.body || {};
  const t = b.teams && typeof b.teams === 'object' ? b.teams : {};
  const p = ST.savePrefs(req.user.id, { settings: b.settings || {}, teams: { on: !!t.on, n: Number.isInteger(t.n) && t.n >= 2 && t.n <= 6 ? t.n : 2, scoring: t.scoring === 'sum' ? 'sum' : 'avg' } });
  res.json(p);
});
router.delete('/api/live/prefs', on, requireAnyAccount, hostOnly, (req, res) => { ST.resetPrefs(req.user.id); res.json({ ok: true }); });

// ---------------------------------------------------------------- a class's saved teams and support (class teachers)
/** The class, when the user teaches it (else null: 404). Archived classes only for deleting saved student data
 *  (archived: true), which must stay possible on demand. */
const taughtClass = (req, { archived = false } = {}) => { const c = S.getClass(String(req.params.classId || '')); return c && (archived || !c.archived_at) && S.teaches(req.user, c.id) ? c : null; };
const classStudents = classId => S.roster(classId).filter(r => r.role === 'student').map(r => ({ id: r.id, name: r.roster_name || r.display_name || r.username }));
router.get('/api/live/classes/:classId/teams', on, requireAnyAccount, (req, res) => {
  const c = taughtClass(req);
  if (!c || !LS.teamsOn()) return res.status(404).json({ error: req.t('errors.api.notFound') });
  noStore(res);
  const saved = T.loadClassTeams(c.id);
  res.json({ classId: c.id, students: classStudents(c.id), saved: saved ? { n: saved.cfg.n, presets: saved.cfg.presets, scoring: saved.cfg.scoring, plan: [...saved.plan], savedAt: saved.savedAt } : null });
});
router.put('/api/live/classes/:classId/teams', on, requireAnyAccount, rateLimit('lv-cteams', 120, 3600e3), (req, res) => {
  const c = taughtClass(req);
  if (!c || !LS.teamsOn()) return res.status(404).json({ error: req.t('errors.api.notFound') });
  const b = req.body || {};
  const n = +b.n;
  if (!Number.isInteger(n) || n < 2 || n > 6 || !Array.isArray(b.plan) || b.plan.length > 1000) return res.status(400).json({ error: req.t('errors.api.badRequest') });
  const plan = new Map();
  for (const x of b.plan) if (Array.isArray(x) && typeof x[0] === 'string' && Number.isInteger(x[1]) && x[1] >= 1 && x[1] <= n) plan.set(x[0], x[1]);
  T.saveClassPlan(c.id, { n, presets: Array.isArray(b.presets) ? b.presets.map(Number) : [], scoring: b.scoring }, plan, req.user.id);
  res.json({ ok: true, toast: req.t('live.team.saved') });
});
// Deleting saved student data works whatever the feature flags (Oomba Live, teams, LIVE_SAVE_SUPPORT) and for archived
// classes: data saved while a flag was on must stay deletable on demand after it is turned off (legal-review item 42).
router.delete('/api/live/classes/:classId/teams', requireAnyAccount, (req, res) => {
  const c = taughtClass(req, { archived: true });
  if (!c) return res.status(404).json({ error: req.t('errors.api.notFound') });
  T.forgetClassTeams(c.id);
  res.json({ ok: true });
});
const supportOn = (req, res, next) => (config.liveSaveSupport ? next() : res.status(404).json({ error: req.t('errors.api.notFound') }));
router.get('/api/live/classes/:classId/support', on, supportOn, requireAnyAccount, (req, res) => {
  const c = taughtClass(req);
  if (!c) return res.status(404).json({ error: req.t('errors.api.notFound') });
  noStore(res);
  res.json({ classId: c.id, support: R.classSupport(c.id).map(r => ({ userId: r.user_id, name: r.display_name || r.username, time: r.extra_time, read: !!r.read_aloud, simple: !!r.simple })) });
});
router.post('/api/live/classes/:classId/support', on, supportOn, requireAnyAccount, rateLimit('lv-sup', 300, 3600e3), (req, res) => {
  const c = taughtClass(req);
  if (!c) return res.status(404).json({ error: req.t('errors.api.notFound') });
  const b = req.body || {};
  const userId = String(b.userId || '');
  const m = S.classMember(c.id, userId);
  const time = +b.time;
  if (!m || m.role !== 'student' || ![100, 150, 200].includes(time)) return res.status(400).json({ error: req.t('errors.api.badRequest') });
  R.saveSupport(c.id, userId, { time, read: !!b.read, simple: !!b.simple }, req.user.id);
  res.json({ ok: true });
});
router.delete('/api/live/classes/:classId/support', requireAnyAccount, (req, res) => {
  const c = taughtClass(req, { archived: true });
  if (!c) return res.status(404).json({ error: req.t('errors.api.notFound') });
  res.json({ ok: true, cleared: R.clearClassSupport(c.id) });
});

// ---------------------------------------------------------------- the player's page
router.get('/live/play/:sid', on, (req, res) => {
  const s = LS.get(req.params.sid);
  const open = !!s && s.phase !== 'ended';
  noStore(res);
  // (keyboard: Doodle Hoot Live's guess box; an on-screen keyboard shrinks the page, so the box and the drawing stay in view)
  page(req, res, { title: s ? s.title : req.t('live.play.title'), bare: true, keyboard: !!(s && s.doodle), bodyClass: 'lv-body lv-player-page', head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`,
    body: V.playBody(req, { sid: s ? s.id : String(req.params.sid).slice(0, 40), title: s ? s.title : req.t('live.play.title'), nicks: nicksFor(req.locale), open }), scripts: ['/js/live-play.js'] }, open ? 200 : 404);
});

// ---------------------------------------------------------------- the game frame
router.get('/live/frame/:token', on, (req, res) => {
  const t = req.t;
  const tok = readToken(req.params.token);
  if (!tok || !tok.s || !['game', 'lobby'].includes(tok.f)) return sendFrameText(res, 403, t('play.frameExpired'));
  const s = LS.get(tok.s);
  if (!s || s.phase === 'ended') return sendFrameText(res, 404, t('live.play.gone'));
  // The host's frame, or (part 4) a co-host's who holds the projector slot: the token's account and nonce must be a
  // current controller's.
  const host = tok.r === 'h' || tok.r === 'c';
  const seat = host ? null : LS.seatFor(s, tok);
  if (host ? !LS.ctlNonceOk(s, tok.u, tok.k) : !seat) return sendFrameText(res, 403, t('play.frameExpired'));
  // The frame is same-site, so the sign-in cookie comes along: a signed-in seat's frame is theirs only.
  const u = req.user && !req.user.is_guest ? req.user : null;
  if (tok.u && (!u || u.id !== tok.u)) return sendFrameText(res, 403, t('play.frameExpired'));
  if (!host && !A.seatCanView(s, tok.u ? u : null)) return sendFrameText(res, 404, t('live.play.takenDown'));
  const lang = normalizeCode(tok.l) || req.locale;
  const nicks = nicksFor(lang);
  const own = host ? '' : LS.nameFor(s, seat, 'player');
  const name = typeof own === 'number' ? nicks[own] : own;
  let gameHtml, cacheKey, title = s.title;
  if (tok.f === 'lobby') {
    if (!fs.existsSync(LOBBY_FILE)) return sendFrameText(res, 404, t('errors.api.notFound'));
    gameHtml = fs.readFileSync(LOBBY_FILE, 'utf8'); cacheKey = null;
  } else {
    const v = games.getVersion(s.versionId);
    if (!v || v.id !== tok.v) return sendFrameText(res, 404, t('errors.api.notFound'));
    gameHtml = playedHtml(v); cacheKey = v.id;   // an older classroom activity on the newest kit, as in /frame/:token
  }
  const tl = tFor(lang);
  const init = {
    // The session's name only (a nickname, or the account name in a teacher's own class room), never the account's.
    user: { displayName: name, avatar: '🙂', isGuest: !(seat && seat.userId), character: host ? null : seat.avatar, lang, dir: localeInfo(lang).dir },
    game: { id: s.gameId, title },
    ...(req.theme === 'light' || req.theme === 'dark' ? { theme: req.theme } : {}),
    save: {}, canSave: false, preview: false,
    deviceText: { title: tl('play.device.title'), text: tl('play.device.text'), lostTitle: tl('play.device.lostTitle'), lostText: tl('play.device.lostText'), retry: tl('play.device.retry') },
    live: {
      v: 1, role: host ? 'host' : 'player', seat: host ? 0 : seat.no, frame: tok.f, nameMode: s.nameMode, mode: s.mode, nicks,
      // Doodle Hoot Live with typed guesses: the frame's one guess box (data-live-guess) may be typed in. What is typed
      // goes to the server only, as code points, is compared there and forgotten (services/classlive-doodle.js).
      ...(!host && s.doodle && !s.doodle.tiles ? { guess: 1 } : {}),
      view: req.query.view === '2d' ? '2d' : '3d',
      me: host ? null : { seat: seat.no, name, avatar: seat.avatar, team: seat.team },
      // Team presets with their names in the frame's language (the pack keeps no copy). Never anyone's support.
      teamPresets: T.presetsFor(tl),
    },
  };
  const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
  sendFrame(res, frameDocument(gameHtml, init, { cacheKey }), frameOrigins(req), { gzip });
});

// ---------------------------------------------------------------- results
// Split for a projector (T2): a class-safe part (team podium and table, hardest questions, question review; no student
// names) and "Student details" (closed): marks, bonus, needs help and the CSV.
router.get('/live/results/:id', on, requireAnyAccount, (req, res) => {
  const t = req.t, u = req.user;
  const id = String(req.params.id).replace(/\.csv$/, '');
  if (String(req.params.id).endsWith('.csv')) return resultsCsv(req, res, id);
  const s = LS.get(id);
  noStore(res);
  const presets = T.presetsFor(t);
  const common = { presets, homework: config.liveHomework && S.isStaff(u), sayTeams: LS.teamsOn(), classes: config.liveHomework ? S.classesOf(u.id, 'teacher') : [],
    // A guest game's results say what is kept; staff who may make a class are offered "Make a class to keep scores".
    keepScores: S.schoolsOf(u.id).some(x => x.role !== 'student' && S.canCreateClass(u, x.id)) };
  // Back to the class (its Overview > Progress, "Live games history"), never /live: a class run's results are the class's
  // (docs/decisions.md "Live games start in the Hub"). Only for someone who teaches the class.
  const backTo = classId => { const c = classId && S.getClass(classId); return c && S.teaches(u, c.id) ? { back: `/class/${c.id}/progress#live-games`, backLabel: c.name } : {}; };
  const tier = memTier(s, u);
  if (tier) {
    const sum = s.summary, limited = tier !== 'full';
    const rn = limited ? new Map() : rosterNames(u, s.classId), withRoster = p => ({ ...p, roster: (sum.userOf && rn.get(sum.userOf.get(p.seat))) || '' });
    // part 4: a limited controller (not a teacher of the class) gets the class-safe part only (no student details, no CSV)
    return page(req, res, { title: t('live.results.title'), ...backTo(s.classId), head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`, scripts: ['/js/live-results.js'],
      body: V.resultsBody(req, { ...common, id, classId: s.classId, title: sum.title, mode: sum.mode, players: limited ? [] : sum.players.map(withRoster), playerCount: sum.players.length, items: sum.items, teams: sum.teams, scoring: sum.scoring, guests: sum.guests, nicks: nicksFor(req.locale), nameMode: sum.nameMode,
        csv: s.startedAt && !limited ? `/live/results/${id}.csv` : null, gradebook: !!(s.clId && s.stepId && s.audience === 'class'), still: LS.lingering(s), quiz: !!s.quiz, setId: s.setId,
        againRun: s.audience === 'class' && sum.teams.length > 0, limited, guestRun: s.audience === 'open', hostActs: s.host.userId === u.id, runLog: tier === 'full' && s.cohostEver ? memLog(req, s) : [], logZone: zoneOfClass(s.classId) }) });
  }
  const p = R.persisted(u, id);
  if (!p) return notFound(req, res, t('live.results.gone'));
  const rn = rosterNames(u, p.run.class_id);
  const players = p.scores.map(r => ({ name: r.display_name || r.username, roster: rn.get(r.user_id) || '', score: r.score, bonus: r.bonus, team: r.team, marks: r.marks, correct: r.correct, answered: r.answered, help: r.answered >= 3 && r.correct / r.answered < 0.5 ? 'lowScore' : '' }));
  const teams = p.teams ? p.teams.list.map(x => ({ ...x, score: p.teams.scoring === 'sum' ? x.sum : x.avg })) : [];
  page(req, res, { title: t('live.results.title'), ...backTo(p.run.class_id), head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`, scripts: ['/js/live-results.js'],
    body: V.resultsBody(req, { ...common, id, classId: p.run.class_id, title: p.run.title, mode: p.run.mode, players, items: p.items, teams, scoring: p.teams ? p.teams.scoring : null, guests: p.run.guests, saved: true, csv: `/live/results/${id}.csv`, nameMode: 'accounts', guestRun: p.run.audience === 'open',
      quiz: p.run.scored_by === 'server' || p.items.some(it => R.asItem(it)), setId: p.run.set_id, againRun: !!(p.run.class_id && teams.length),
      runLog: R.runLog(p.run).map(x => ({ at: x.at, text: logText(req, x, presets, p.teams ? p.teams.list : []) })), logZone: zoneOfClass(p.run.class_id) }) });
});
/** Roster names (the school's real names) by account, for the teacher-only "Student details" and its CSV: only for
 *  someone who manages the class (its teachers, the school's admins: the people who see the same names on the class's
 *  Students tab and gradebook). An empty Map for everyone else (a host who does not teach the class, the platform admin).
 *  Never part of the session, the big screen, the class-safe results or anything a student's device gets. */
function rosterNames(u, classId) {
  const c = classId && S.getClass(classId);
  if (!c || !S.canManageClass(u, c)) return new Map();
  return new Map(S.roster(c.id).filter(p => p.role === 'student' && p.roster_name).map(p => [p.id, p.roster_name]));
}
/** A class's school time zone (IANA) or null. */
function zoneOfClass(classId) {
  const c = classId && S.getClass(classId);
  return c ? S.zoneOf(S.getSchool(c.school_id)) : null;
}
/** Part 4: the in-memory results for this account: the owner and everyone who controlled the game at its end, each
 *  with their tier ('full' | 'limited'), or null. */
function memTier(s, u) {
  if (!s || !s.summary || !u) return null;
  if (s.endCtl && s.endCtl.has(u.id)) {
    // details only while they still teach the class (access can fall after the end too); the owner keeps theirs
    const was = s.endCtl.get(u.id);
    return was === 'full' && s.owner !== u.id && A.controlTier(s, u) !== 'full' ? 'limited' : was;
  }
  return s.owner === u.id || s.host.userId === u.id ? 'full' : null;
}
const ACT_OF = { eyes: x => (x.detail === '0' ? 'eyesOff' : 'eyesOn'), bonus: x => (/^k\d+$/.test(x.detail) ? 'bonusTeam' : 'bonus') };
/** One line of "Who ran this game" (a saved run's log, or the session's in memory). */
function logText(req, x, presets = [], teamList = []) {
  const t = req.t, former = t('live.cohost.log.former');
  const a = ACT_OF[x.action] ? ACT_OF[x.action](x) : x.action;
  const k = /^k(\d+)$/.exec(x.detail || '');
  const team = k ? ((presets[(teamList.find(r => r.k === +k[1]) || {}).p] || {}).name || t('live.cohost.log.team')) : '';
  return t(`live.cohost.act.${V.ACT_KEYS.includes(a) ? a : 'settings'}`, { name: x.actor || former, other: x.other || former, player: x.target || t('live.cohost.log.player'), s: Number(x.detail) || 0, team });
}
/** The session's log while it is in memory (the host's results page right after the end). */
function memLog(req, s) {
  const nm = id => s.names.get(id) || '';
  return s.log.map(e => ({ at: e.at, text: logText(req, { action: e.a, actor: nm(e.by), other: nm(e.other), target: '', detail: e.v !== undefined ? String(e.v) : e.k !== undefined ? `k${e.k}` : '' }, T.presetsFor(req.t), s.summary ? s.summary.teams : []) }));
}
/** CSV: saved class runs (the host and the class's teachers), and in-memory runs (the host, 10 minutes; nicknames). */
function resultsCsv(req, res, id) {
  const tn = T.presetsFor(req.t);
  const teamName = (k, list) => { const x = list.find(r => r.k === k); return x ? tn[x.p].name : ''; };
  let body;
  const s = LS.get(id);
  if (s && memTier(s, req.user) === 'full' && s.startedAt) {
    const sum = s.summary, nicks = nicksFor(req.locale), rn = rosterNames(req.user, s.classId);
    body = R.csv({ players: sum.players.map(p => ({ ...p, name: typeof p.name === 'number' ? nicks[p.name] : p.name, roster: (sum.userOf && rn.get(sum.userOf.get(p.seat))) || '', team: teamName(p.team, sum.teams) })), items: sum.items });
  } else {
    const p = R.persisted(req.user, id);
    if (!p) return notFound(req, res, req.t('live.results.gone'));
    const list = p.teams ? p.teams.list : [], rn = rosterNames(req.user, p.run.class_id);
    body = R.csv({ players: p.scores.map(r => ({ name: r.display_name || r.username, roster: rn.get(r.user_id) || '', team: teamName(r.team, list), score: r.score, bonus: r.bonus, correct: r.correct, answered: r.answered, marks: r.marks })), items: p.items });
  }
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="live-${id}.csv"`, 'Cache-Control': 'no-store' });
  res.send(body);
}

// ---------------------------------------------------------------- question sets
const setErr = (req, res, r) => res.status(r.code === 'notFound' ? 404 : 400).json({ error: req.t(`live.api.set.${r.code}`, { n: (r.at || 0) + 1 }), code: r.code, ...(r.at !== undefined ? { at: r.at } : {}) });
router.get('/live/sets', on, requireAnyAccount, hostOnly, (req, res) => {
  noStore(res);
  // (back to Teaching tools, where its card is: /live itself goes to a class's Hub now)
  page(req, res, { title: req.t('live.sets.title'), active: 'live', back: S.isSchoolStaff(req.user) ? '/tools' : isGrownup(req.user) ? '/family' : '/', head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`, body: V.setsBody(req, { sets: SETS.listFor(req.user) }), scripts: ['/js/live-sets.js'] });
});
router.get('/api/live/sets', on, requireAnyAccount, hostOnly, (req, res) => res.json(SETS.listFor(req.user)));
router.get('/api/live/sets/:id', on, requireAnyAccount, hostOnly, (req, res) => {
  const set = SETS.getSet(req.params.id);
  if (!SETS.canUse(req.user, set)) return res.status(404).json({ error: req.t('errors.api.notFound') });
  res.json({ id: set.id, title: set.title, subject: set.subject, grade: set.grade, shared: !!set.shared, mine: set.owner_id === req.user.id, items: SETS.itemsOf(set) });
});
router.post('/api/live/sets', on, requireAnyAccount, hostOnly, rateLimit('lv-set', 120, 3600e3), (req, res) => {
  const b = req.body || {};
  const r = SETS.createSet(req.user, { title: b.title, subject: b.subject, grade: b.grade, items: b.items, shared: !!b.shared, lang: req.locale });
  if (!r.ok) return setErr(req, res, r);
  res.json({ id: r.set.id });
});
// "✨ Draft with AI": questions for the editor only (nothing is saved until the teacher saves the set).
router.post('/api/live/sets/draft', on, requireAnyAccount, hostOnly, rateLimit('lv-set-ai', 30, 3600e3), async (req, res) => {
  const b = req.body || {};
  if (!String(b.topic || '').trim()) return res.status(400).json({ error: req.t('live.api.set.topic'), code: 'topic' });
  let r;
  try { r = await draftQuestions({ topic: b.topic, level: b.level, count: b.count, kind: SET_AI_KINDS.includes(b.kind) ? b.kind : 'mixed', locale: req.locale, t: req.t }); }
  catch { r = { ok: false, code: 'aiFailed' }; }
  if (!r.ok) return res.status(503).json({ error: req.t(`live.api.set.${r.code}`), code: r.code });
  audit(req.user.id, 'live.set.draft', '', { count: r.items.length });
  // Checked work (services/verify-change.js): how many of the questions asked for came through the checks.
  res.json({ title: r.title, items: r.items, report: VC.kept({ asked: r.asked || r.items.length, kept: r.items.length, noun: 'questions' }) });
});
router.post('/api/live/sets/:id/copy', on, requireAnyAccount, hostOnly, rateLimit('lv-set', 120, 3600e3), (req, res) => {
  const r = SETS.copySet(req.user, req.params.id);
  if (!r.ok) return setErr(req, res, r);
  res.json({ id: r.set.id, redirect: `/live/sets#${r.set.id}` });
});
router.post('/api/live/sets/from-lesson/:lessonId', on, requireAnyAccount, hostOnly, rateLimit('lv-set', 120, 3600e3), (req, res) => {
  const r = SETS.fromLesson(req.user, req.params.lessonId);
  if (!r.ok) return setErr(req, res, r);
  res.json({ id: r.set.id, redirect: `/live/sets#${r.set.id}` });
});
router.post('/api/live/sets/:id', on, requireAnyAccount, hostOnly, rateLimit('lv-set', 120, 3600e3), (req, res) => {
  const b = req.body || {};
  const r = SETS.updateSet(req.user, req.params.id, { title: b.title, subject: b.subject, grade: b.grade, items: b.items, shared: b.shared === undefined ? undefined : !!b.shared });
  if (!r.ok) return setErr(req, res, r);
  res.json({ id: r.set.id });
});
router.post('/api/live/sets/:id/archive', on, requireAnyAccount, hostOnly, (req, res) => {
  const r = SETS.archiveSet(req.user, req.params.id);
  if (!r.ok) return setErr(req, res, r);
  res.json({ ok: true });
});

// ---------------------------------------------------------------- homework from a question set (LIVE_HOMEWORK, off)
const homeworkOn = (req, res, next) => (config.liveHomework ? next() : apiErr(req, res, 404, 'homeworkOff'));
router.post('/api/live/sets/:id/homework', on, homeworkOn, requireAnyAccount, hostOnly, rateLimit('lv-hw', 60, 3600e3), (req, res) => {
  const b = req.body || {};
  const r = SETS.homework(req.user, req.params.id, b.classId, { opensAt: b.opensAt || null, dueAt: b.dueAt || null });
  if (!r.ok) {
    if (r.code === 'noClass' || r.code === 'setIncomplete') return apiErr(req, res, 400, r.code);
    if (r.code === 'notFound') return res.status(404).json({ error: req.t('errors.api.notFound') });
    return res.status(400).json({ error: req.t('errors.api.badRequest'), code: r.code });
  }
  res.json({ ok: true, lessonId: r.lesson.id, classLessonId: r.classLesson.id, redirect: `/class/${r.classLesson.class_id}/progress` });
});
// ---------------------------------------------------------------- "Turn your lesson into a game" (/teach/make)
// A grown-up who may host pastes their lesson (or picks a PDF): the AI drafts questions from it (services/set-ai.js
// draftFromLesson), they check and edit every one in the question-set editor, save, then host it live or assign it to
// a class as a quiz step. The lesson goes to the AI for that one call and is never stored or logged; a child can never
// open any of this (hostOnly: kids never host).
const makeClasses = u => (config.quizSteps && S.isStaff(u) ? S.classesOf(u.id, 'teacher').filter(c => !c.archived_at) : []);
router.get('/teach/make', on, requireAnyAccount, hostOnly, (req, res) => {
  noStore(res);
  page(req, res, { title: req.t('live.make.title'), active: S.isSchoolStaff(req.user) ? 'classes' : 'live', back: S.isSchoolStaff(req.user) ? '/teach' : '/live',
    head: `<link rel="stylesheet" href="/css/live.css?v=${VERSION}">`, body: V.makeBody(req, { classes: makeClasses(req.user), limits: LESSON }), scripts: ['/js/live-sets.js', '/js/teach-make.js'] });
});
router.post('/api/teach/make/draft', on, requireAnyAccount, hostOnly, rateLimit('lv-make-ai', 20, 3600e3), async (req, res) => {
  const b = req.body || {};
  let pdf = null;
  if (b.pdf) {
    // base64 of at most LESSON.pdfBytes (the JSON body limit is above that)
    if (typeof b.pdf !== 'string' || b.pdf.length > Math.ceil(LESSON.pdfBytes / 3) * 4 + 4 || !/^[A-Za-z0-9+/]+=*$/.test(b.pdf)) return apiErr(req, res, 400, 'make.pdfBad');
    pdf = Buffer.from(b.pdf, 'base64');
  }
  let r;
  try { r = await draftFromLesson({ text: typeof b.text === 'string' ? b.text : '', pdf, level: b.level, count: b.count, kind: SET_AI_KINDS.includes(b.kind) ? b.kind : 'mixed', locale: req.locale, t: req.t }); }
  catch { r = { ok: false, code: 'aiFailed' }; }
  if (!r.ok) return apiErr(req, res, r.code === 'aiOff' || r.code === 'aiFailed' ? 503 : 400, `make.${r.code}`, { limits: { min: LESSON.min, max: LESSON.max } });
  // Only how many: never the lesson or the questions.
  audit(req.user.id, 'live.make.draft', '', { count: r.items.length, pdf: !!pdf });
  res.json({ title: r.title, items: r.items, report: VC.kept({ asked: r.asked || r.items.length, kept: r.items.length, noun: 'questions' }) });
});
// Assign the saved set to a class as a lesson with one quiz step (the same as "Set as homework" after a live game).
router.post('/api/teach/make/assign', on, requireAnyAccount, hostOnly, rateLimit('lv-hw', 60, 3600e3), (req, res) => {
  if (!config.quizSteps) return apiErr(req, res, 404, 'homeworkOff');
  const b = req.body || {};
  const r = SETS.homework(req.user, String(b.setId || ''), b.classId, { opensAt: null, dueAt: b.dueAt || null });
  if (!r.ok) {
    if (r.code === 'noClass' || r.code === 'setIncomplete') return apiErr(req, res, 400, r.code);
    if (r.code === 'notFound') return res.status(404).json({ error: req.t('errors.api.notFound') });
    return res.status(400).json({ error: req.t('errors.api.badRequest'), code: r.code });
  }
  res.json({ ok: true, lessonId: r.lesson.id, classLessonId: r.classLesson.id, redirect: `/class/${r.classLesson.class_id}?tab=lessons` });
});
// The student's quiz step: its questions (never the answers) and one answer at a time, checked here.
router.get('/api/lessons/:clId/steps/:stepId/quiz', on, homeworkOn, requireAnyAccount, (req, res) => {
  const r = PROG.quizFor(req.user, req.params.clId, req.params.stepId);
  if (!r.ok) return res.status(404).json({ error: req.t('errors.api.notFound') });
  noStore(res);
  res.json({ items: r.items, marks: r.marks });
});
router.post('/api/lessons/:clId/steps/:stepId/quiz', on, homeworkOn, requireAnyAccount, rateLimit('lv-quiz', 600, 3600e3), (req, res) => {
  const b = req.body || {};
  const r = PROG.quizAnswer(req.user, req.params.clId, req.params.stepId, +b.i, +b.c);
  if (!r.ok) return res.status(r.code === 'notFound' ? 404 : 400).json({ error: req.t(r.code === 'notFound' ? 'errors.api.notFound' : 'errors.api.badRequest'), code: r.code });
  res.json({ ok: r.right, answer: r.answer, next: r.next, score: r.score });
});

// ---------------------------------------------------------------- the host's open session (entry points ask first)
router.get('/api/live/mine', on, requireAnyAccount, hostOnly, (req, res) => {
  const s = LS.hostSession(req.user.id);
  // part 4: also the games this account co-hosts and its invites (only while co-hosts are on)
  const cohosting = CH.cohostingFor(req.user).map(x => ({ sid: x.id, title: x.title, dash: `/live/host/${x.id}/dash` }));
  const invites = CH.invitesFor(req.user).map(x => ({ sid: x.s.id, title: x.s.title, from: x.from, page: `/live/cohost/${x.s.id}` }));
  const extra = { ...(cohosting.length ? { cohosting } : {}), ...(invites.length ? { invites } : {}) };
  noStore(res);
  res.json({ ...(s && s.phase !== 'ended' ? { sid: s.id, title: s.title, host: `/live/host/${s.id}` } : {}), ...extra });
});

/** Is this game live-ready (its published version)? For game pages and the Studio. */
export const gameLiveReady = game => LS.liveOn() && C.gameReady(game);
