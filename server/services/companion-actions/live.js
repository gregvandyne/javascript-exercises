// Oomba's action cards for live games (registry: ./index.js; helpers: ./shared.js; strings: js.companion.act.live.*).
// A live room lives in memory (services/classlive-sessions.js), not in the database, so these actions have no dry run:
// `dry: false` and check() says why it cannot be done now (the framework calls it before the card and again at the tap).
// hostLive is the live setup in the chat (docs/decisions.md "Chat: live setup in the chat (1 Dec 2026)"): its card asks
// the Hub's setup questions itself (the activity, its questions, the class, who can join, most players, teams and how
// they score) as short steps of chips, and Open the room opens the SAME room the Hub's setup form opens
// (services/live-setup.js sessionOpts and LS.createSession, with the form's own checks and limits). The room is then open
// in the class's Hub with no setup layer: the card's Open in the Hub goes there (?live=room: the Live pill, never the
// setup). endLive ends it as the host page's End does (LS.endSession). Nothing about the players goes to the AI.
import * as S from '../schools.js';
import * as LS from '../classlive-sessions.js';
import * as A from '../classlive-access.js';
import * as ST from '../classlive-settings.js';
import * as QL from '../quick-live.js';
import * as LSU from '../live-setup.js';
import * as HLG from '../homeroom-livegame.js';
import { SUBJECTS, LEVELS, COUNTS, pickerFor } from '../../live/bank/index.js';
import { no, clean, whichClass, classesOf, className, P, CLASS_REF } from './shared.js';
import { canUseClass as hubFor } from '../homeroom.js';

import { filterAsync } from '../../db/each.js';

const OFF = 'Live activities are not available here.';
const canTeach = async (u, c) => !!c && !c.archived_at && (await S.teaches(u, c.id));
/** The teacher's open room (one they host), or null. */
const openRoom = u => { const s = LS.hostSession(u.id); return s && s.phase !== 'ended' && LS.roleOf(s, u.id) === 'host' ? s : null; };
/** Why a room cannot be opened now, for the AI (or ''). */
async function hostWhy(u, classId) {
  if (!LS.liveOn() || !(await A.canHost(u))) return OFF;
  if (classId && !(await canTeach(u, await S.getClass(classId)))) return 'That is not one of the teacher\'s classes any more.';
  const old = LS.hostSession(u.id);
  if (old && old.phase !== 'ended') return 'The teacher has a live activity open already: they end it (or go back to it in the class\'s Hub, where it is the live pill) first.';
  return '';
}
/** The card's answers so far (a card from before the chat's setup kept { mode, subject, level }). */
const defsOf = d => (d.pick && d.pick.pick ? d.pick : { pick: `mode:${(d.pick && d.pick.mode) || 'board'}`, set: 'bank', subject: (d.pick && d.pick.subject) || 'mixed', level: (d.pick && d.pick.level) || 'a8', count: QL.QUICK_COUNT, teams: 0, scoring: 'avg', share: false });
const dataOf = d => ({ ...d, pick: defsOf(d), classes: d.classes || [] });
/** The class the card plans with: its own, else the first it offers. */
const planClass = async d => await S.getClass(d.classId || (d.classes || [])[0] || '');
const pickName = (t, p) => (p.mode ? t(`live.mode.${LSU.MODE_KEY[p.mode]}`) : p.title || '');
// Live games start in the Hub (docs/decisions.md "Live games start in the Hub"): the room is open in the class's Hub,
// where the Live pill shows it (?live=room: never the setup layer); a class without a Hub for this teacher: its host screen.
const hostLink = async (u, classId, sid, t) => {
  const c = await S.getClass(classId);
  return c && (await hubFor(u, c)) ? { href: `/class/${encodeURIComponent(c.id)}/hub?live=room`, label: t('js.companion.act.live.host.openHub'), primary: true } : { href: `/live/host/${encodeURIComponent(sid)}`, label: t('js.companion.act.live.host.open'), primary: true };
};
/** The room's setup as the done card says it: "Brain Board · A bit of everything · Ages 6–7", then who can join, "Most
 *  players: 10" and the teams ("Teams: Off", or "Teams: 3 · Total points"), all read back from the room when it was
 *  opened. (A card from before who can join was read back has no join line.) */
function setupLines(st, t) {
  if (!st) return [];
  const bank = pickerFor(t.locale || 'en');
  const subj = st.subject ? (st.subject === 'mixed' ? bank.mixed : (bank.subjects.find(x => x.id === st.subject) || {}).name || '') : '';
  const lvl = st.level ? (bank.levels.find(x => x.id === st.level) || {}).name || '' : '';
  const first = [st.title, subj, lvl, st.count ? `${t('live.bankUi.count')}: ${st.count}` : ''].filter(Boolean).join(' · ');
  const join = typeof st.shared === 'boolean' ? t(`js.companion.act.live.setup.${st.shared ? 'share' : 'only'}`) : '';
  const teams = st.teams ? `${t('live.team.heading')}: ${st.teams} · ${t(st.scoring === 'sum' ? 'live.team.scoringSum' : 'live.team.scoringAvg')}` : `${t('live.team.heading')}: ${t('live.team.off')}`;
  const second = [join, `${t('live.landing.maxPlayers')}: ${st.max}`, teams].filter(Boolean).join(' · ');
  return [first, second].filter(Boolean);
}
const has = v => (typeof v === 'string' && v.trim() !== '') || typeof v === 'number';

export default [
  // The live setup in the chat. Undo ends the room while nobody has started it; once the activity has begun it is ended
  // on the host page (or the Hub's pill) instead.
  {
    id: 'hostLive', area: 'live', risk: 'students', warn: 'host', undoable: true, dry: false,
    label: 'Host a live activity with a class. The card asks the setup questions itself, as short steps with chips: which live activity (when the teacher named none), its questions (the question bank\'s subject, level and number, or one of their question sets), the class, who can join (the class, or also anyone with the code), most players, teams (off, 2, 3 or 4) and how teams score. Fill in only what the teacher said; the card has the rest. Open the room on the card opens the room in the class\'s Hub, already set up, with no setup layer.',
    params: {
      classRef: CLASS_REF,
      game: P(`Optional: the built-in live activity, only when the teacher named one: one of ${LSU.CHAT_MODES.join(', ')} (the app says which are on offer).`),
      gameId: P('Optional: an activity id from a card or searchGames, when the teacher asked to host that activity live.'),
      topic: P(`Optional: the question bank subject, mixed (the default) or one of ${SUBJECTS.join(', ')}.`),
      level: P(`Optional: the question bank level, one of ${LEVELS.join(', ')} (a6 is ages 6 to 7, a12 is 12 and up). Leave out for the class's grade.`),
      players: P('Optional: the most players, a whole number, only when the teacher said one (the app says the activity\'s limit).'),
      teams: P('Optional: 0 for no teams, or 2, 3 or 4 teams, only when the teacher said.'),
      scoring: P('Optional: how teams score, avg (average per player, the default) or sum (total points), only when the teacher said.'),
    },
    async plan(u, ctx, p) {
      if (!LS.liveOn() || !(await A.canHost(u))) return no(OFF);
      // The class: the page's, the one named, or their only one; with several and none named, the card asks which.
      let c = null, classes = [];
      const w = await whichClass(u, ctx, p.classRef, { fit: async x => await canTeach(u, x) });
      if (w.c) c = w.c;
      else if (w.ask) classes = (await filterAsync(await classesOf(u), async x => await canTeach(u, x))).slice(0, 6).map(x => x.id);
      else return w;
      const cc = c || (await S.getClass(classes[0]));
      const why = await hostWhy(u, c ? c.id : null); if (why) return no(why);
      const gameId = has(p.gameId) ? String(p.gameId).trim().slice(0, 40) : null;
      const picks = await LSU.chatPicks(u, cc, gameId);
      if (!picks.length) return no(gameId ? 'That activity cannot be played live with a class (or is not shared with it). The built-in live activities can: ask which one they want.' : OFF);
      const modes = picks.map(x => x.mode).filter(Boolean);
      if (!gameId && has(p.game) && !modes.includes(p.game)) return no(`That activity is not on offer for a live activity from the chat. On offer: ${modes.join(', ')}.`);
      if (has(p.topic) && p.topic !== 'mixed' && !SUBJECTS.includes(p.topic)) return no(`The question bank has no such subject. It has: mixed, ${SUBJECTS.join(', ')}.`);
      if (has(p.level) && !LEVELS.includes(p.level)) return no(`The question bank has no such level. It has: ${LEVELS.join(', ')}.`);
      const q = await QL.quickPlan(u, cc, { mode: p.game, subject: p.topic, level: p.level });
      const pick = gameId ? picks[0] : picks.find(x => x.mode === (has(p.game) ? p.game : q.mode)) || picks[0];
      const cap = await LSU.capOf(u, pick);
      let max = cap;
      if (has(p.players)) { max = Number(p.players); if (!Number.isInteger(max) || max < 2 || max > cap) return no(`Most players for this activity is 2 to ${cap}.`); }
      const prefs = ((await ST.loadPrefs(u.id)) || {}).teams || {};
      let teams = LSU.teamsFor(pick) && prefs.on && LSU.CHAT_TEAMS.includes(prefs.n) ? prefs.n : 0;
      if (has(p.teams)) {
        teams = Number(p.teams);
        if (!LSU.CHAT_TEAMS.includes(teams)) return no('Teams are off, or 2, 3 or 4 teams.');
        if (teams && !LSU.teamsFor(pick)) return no('That activity has no teams to choose.');
      }
      let scoring = prefs.scoring === 'sum' ? 'sum' : 'avg';
      if (has(p.scoring)) { const s = String(p.scoring).toLowerCase(); scoring = /^(sum|total)/.test(s) ? 'sum' : /^av/.test(s) ? 'avg' : ''; if (!scoring) return no('Teams score by avg (average per player) or sum (total points).'); }
      const defs = { pick: pick.v, set: 'bank', subject: q.subject, level: q.level, count: QL.QUICK_COUNT, max, teams, scoring, share: false };
      const what = pick.mode || `the activity "${clean(ctx, pick.title, 60)}"`;
      const where = c ? clean(ctx, c.name) : 'one of the teacher\'s classes (the card asks which)';
      const qs = pick.quiz && !pick.own ? `, ${q.subject}, level ${q.level}, ${QL.QUICK_COUNT} questions from the question bank` : ' (it makes its own questions)';
      return {
        data: { classId: c ? c.id : null, classes, gameId, pick: defs, lang: ctx.lang || 'en' },
        ai: `Set up a live activity for ${where}: ${what}${qs}, up to ${max} players, ${teams ? `${teams} teams scored by ${scoring}` : 'no teams'}. The card asks the setup questions itself with these answers filled in (activity, questions, who can join, most players, teams): the teacher changes any of them there and taps Open the room. Never ask them again in words, never send the teacher to the Hub's own setup, and never say the room is open yet. Once open it is in the class's Hub (the Live pill), and the class's students join from their desks. Say "hosting a live activity" (never a lesson): its results reach the class's Progress page only once it is played and ended.`,
      };
    },
    check: async (u, d) => await hostWhy(u, d.classId),
    // The tap's answers, checked against the card's menu now (services/live-setup.js chatBody): '' or why not.
    tap: async (u, d, value) => { const r = await LSU.chatBody(u, dataOf(d), value); return r.ok ? (await hostWhy(u, r.c.id)) ? 'other' : '' : r.code === 'liveSetup' ? 'liveSetup' : 'other'; },
    async view(u, d0, t) {
      const d = dataOf(d0), c = await planClass(d), def = d.pick, lang = t.locale || 'en', bank = pickerFor(lang);
      const picks = await LSU.chatPicks(u, c, d.gameId || null);
      const on = picks.find(x => x.v === def.pick) || picks[0];
      const subj = def.subject === 'mixed' ? bank.mixed : (bank.subjects.find(x => x.id === def.subject) || {}).name || bank.mixed;
      const line = on ? [pickName(t, on), ...(on.quiz && !on.own ? [subj, (bank.levels.find(x => x.id === def.level) || {}).name] : [])].filter(Boolean).join(' · ') : '';
      const L = k => t(`js.companion.act.live.setup.${k}`);
      return {
        title: d.classId ? t('js.companion.act.live.host.ask', { class: await className(d.classId) }) : L('askAny'),
        lines: line ? [line] : [],
        form: {
          kind: 'live', named: !!d.gameId,
          classes: d.classId ? [] : await Promise.all(d.classes.map(async id => ({
            v: id,
            label: await className(id)
          }))),
          picks: await Promise.all(
            picks.map(async x => { const cap = await LSU.capOf(u, x); return { v: x.v, label: pickName(t, x), icon: x.mode ? LSU.MODE_ICON[x.mode] : x.icon, ask: !!(x.quiz && !x.own), teams: LSU.teamsFor(x), cap, players: LSU.playerChips(cap) }; })
          ),
          sets: [{ v: 'bank', label: t('live.bankUi.bankGroup') }, ...(await LSU.readySets(u)).map(s => ({ v: `set:${s.id}`, label: s.title }))],
          subjects: [{ v: 'mixed', label: bank.mixed }, ...bank.subjects.map(x => ({ v: x.id, label: x.name }))],
          levels: bank.levels.map(x => ({ v: x.id, label: x.name })),
          counts: COUNTS.map(n => ({ v: n, label: String(n) })),
          teams: LSU.CHAT_TEAMS.map(n => ({ v: n, label: n ? String(n) : t('live.team.off') })),
          scoring: [{ v: 'avg', label: t('live.team.scoringAvg') }, { v: 'sum', label: t('live.team.scoringSum') }],
          join: [{ v: 0, label: L('only') }, { v: 1, label: L('share') }],
          def,
          words: {
            play: t('live.wiz.play.title'), questions: t('live.wiz.questions.title'), who: t('live.wiz.who.title'), teams: t('live.team.heading'),
            cls: t('live.landing.classPick'), join: t('live.landing.who'), max: t('live.landing.maxPlayers'), source: t('live.wiz.row.questions'),
            subject: t('live.bankUi.subject'), level: t('live.bankUi.level'), count: t('live.bankUi.count'), scoring: t('live.team.scoringHow'),
            step: t('live.wiz.progress', { n: '{n}', total: '{total}' }), back: t('live.wiz.back'), next: t('live.wiz.next'), open: t('live.landing.open'),
            own: L('own'), ready: t('live.wiz.open.title'),
          },
        },
      };
    },
    async run(u, d0, value) {
      const d = dataOf(d0);
      const r = await LSU.chatBody(u, d, value);
      if (!r.ok) return { ok: false, code: r.code === 'notFound' ? 'notFound' : 'error' };
      if (await hostWhy(u, r.c.id)) return { ok: false, code: 'error' };
      // The form's own path (routes/live.js POST /api/live/sessions): its fields -> the room's options -> the room.
      const o = await LS.createSession(u, LSU.sessionOpts(r.body, { locale: d.lang || 'en' }));
      if (!o.ok) return { ok: false, code: o.code === 'notFound' ? 'notFound' : 'error' };
      // Who can join: also anyone with the code (the Hub's Share: services/homeroom-livegame.js share).
      if (r.share) HLG.share(r.c, u);
      // Remembered for next time, as the form remembers it (where the questions came from; a quick room's pick).
      if (r.body.set) { try { await ST.saveBankPref(u.id, { set: r.body.set, subject: r.body.bankSubject, level: r.body.bankLevel, count: r.body.bankCount, ...(r.body.bankBoard ? { board: r.body.bankBoard } : {}) }); } catch { /* not important */ } }
      const back = LS.get(o.session.id);
      return { ok: true, landed: !!back && back.phase !== 'ended' && back.classId === r.c.id, done: { classId: r.c.id, sid: o.session.id, hub: !!(await hubFor(u, r.c)), share: !!r.share,
        // (what the room was made with, read back from the room itself: the card's lines say it, so the teacher sees the
        // room has their picks; the staging recheck, 1 Dec 2026)
        setup: { title: back ? back.title : '', ...(r.body.set === 'bank' ? { subject: r.body.bankSubject, level: r.body.bankLevel, ...(r.pick.mode === 'board' ? {} : { count: r.body.bankCount }) } : {}),
          shared: !!(back && back.shared), max: back ? back.settings.maxPlayers : r.body.maxPlayers, teams: back && back.teams && back.teams.on ? back.teams.n : 0, scoring: back && back.teams && back.teams.on ? back.teams.scoring : null } }, undo: { sid: o.session.id } };
    },
    // Chat audit 3: a room's results are saved when it is played and ended (classlive-results.js save), and the
    // Progress page shows an open room meanwhile. The card says so, and where the room is now.
    doneView: async (u, d, t) => {
      const hub = d.hub && (await hubFor(u, await S.getClass(d.classId)));
      return { lines: [t(hub ? 'js.companion.act.live.setup.doneHub' : 'js.companion.act.live.host.done', { class: await className(d.classId) }), ...setupLines(d.setup, t), ...(hub ? [t('js.companion.act.live.setup.pill')] : []), ...(d.share ? [t('js.companion.act.live.setup.shared')] : []), t('js.companion.act.live.host.results')],
        links: [await hostLink(u, d.classId, d.sid, t), { href: `/class/${encodeURIComponent(d.classId)}/progress#live-games`, label: t('js.companion.act.live.host.progress') }] };
    },
    // Only a room nobody has started yet: a game being played is ended on the host page.
    async undo(u, d) {
      const s = LS.get(d.sid);
      if (!s || s.phase === 'ended') return { ok: true, skipped: 1 };
      if (LS.roleOf(s, u.id) !== 'host') return { ok: false, code: 'notFound' };
      if (s.startedAt) return { ok: false, code: 'started' };
      await LS.endSession(s.id, 'ended');
      return { ok: true, skipped: 0 };
    },
  },

  // The host page's End (classlive-sessions.js endSession; homeroom-livegame.js end): the teacher's own open room.
  {
    id: 'endLive', area: 'live', risk: 'students', warn: 'end', undoable: false, dry: false,
    label: 'End the live activity the teacher is hosting now (it ends on every screen in it; an activity that was played keeps its results).',
    params: {},
    async plan(u, ctx) {
      if (!LS.liveOn() || !(await A.canHost(u))) return no(OFF);
      const s = openRoom(u); if (!s) return no('The teacher has no live activity open.');
      return { data: { sid: s.id }, ai: `End the teacher's live activity "${clean(ctx, s.title, 60)}" (${s.startedAt ? 'being played' : 'not started yet'}).` };
    },
    check(u, d) { const s = openRoom(u); return s && s.id === d.sid ? '' : 'That live activity is not open any more.'; },
    view(u, d, t) {
      const s = LS.get(d.sid);
      return { title: t('js.companion.act.live.end.ask', { title: s ? s.title : '' }), lines: s ? [t('js.companion.act.live.end.players', { count: s.seats.size })] : [] };
    },
    async run(u, d) {
      const s = openRoom(u); if (!s || s.id !== d.sid) return { ok: false, code: 'notFound' };
      const played = !!s.startedAt, title = s.title;
      await LS.endSession(s.id, 'ended');
      const back = LS.get(s.id);
      return { ok: true, landed: !back || back.phase === 'ended', done: { sid: s.id, title, played } };
    },
    doneView: (u, d, t) => ({ lines: [t('js.companion.act.live.end.done', { title: d.title || '' }), ...(d.played ? [] : [t('js.companion.act.live.end.notPlayed')])], links: d.played ? [{ href: `/live/results/${encodeURIComponent(d.sid)}`, label: t('js.companion.act.live.end.results') }] : [] }),
  },
];
