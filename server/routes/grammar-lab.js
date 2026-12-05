// Grammar Lab (services/grammar-lab.js, views/grammar-lab.js): the course page, a unit, a topic's practice, its teaching
// card and its look-back list, and the quiz APIs. Every path here answers the normal 404 unless GRAMMAR_LAB lets the
// visitor in (services/grammar-lab-access.js): with the flag off, for everyone, the platform admin included.
// Grading is on the server: the page never has an answer before the player has given theirs. POSTs are same-origin only
// (csrfCheck in app.js).
import { Router } from 'express';
import { page, notFound } from '../views/layout.js';
import { createGuest, startSession, isGrownup, endedUser } from '../auth.js';
import { rateLimit, ipOf, GUESTS_PER_IP_HOUR, sharedAllow } from '../services/ratelimit.js';
import { log } from '../services/log.js';
import * as seo from '../seo.js';
import * as GL from '../services/grammar-lab.js';
import { mayOpenGrammarLab, grammarLabOn, GRAMMAR_LAB_PATH, reachOf, unitInReach } from '../services/grammar-lab-access.js';
import * as GLA from '../services/grammar-lab-assign.js';
import { localeOn } from '../services/tts.js';
import { honourPendingWins } from './courses.js';
import * as V from '../views/grammar-lab.js';

export const router = Router();
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// The gate: nothing of Grammar Lab exists for a visitor the flag does not let in.
router.use(async (req, res, next) => {
  if (!GRAMMAR_LAB_PATH.test(req.path) || (await mayOpenGrammarLab(req.user))) return next();
  // (a sign-in that ended on this device, the flag on: sign in again and carry on, the run is kept on the account)
  if (!req.user && grammarLabOn() && endedUser(req) !== null) {
    return req.path.startsWith('/api/') ? res.status(401).json({ error: req.t('errors.api.signedOut'), signedOut: true })
      : res.redirect(302, `/login?next=${encodeURIComponent(req.originalUrl)}&signedout=1`);
  }
  return req.path.startsWith('/api/') ? res.status(404).json({ error: req.t('errors.api.notFound') }) : await notFound(req, res);
});

/** A visitor without a session becomes a guest (like one tap on Play), so the quiz can run on the server. Browsers only.
 *  Never when a sign-in just ended on this device (it timed out, or ended on another device): that player is sent to
 *  sign in again and comes back to their own run, rather than starting over as a guest. */
async function ensureUser(req, res) {
  if (req.user) return req.user;
  if (endedUser(req) !== null) return null;
  if (seo.isBot(req.headers['user-agent']) || !(await sharedAllow(`guestip:${ipOf(req)}`, GUESTS_PER_IP_HOUR, 3600e3))) return null;
  const guest = await createGuest(); await startSession(res, guest.id, req.headers['user-agent']); req.user = guest;
  return guest;
}
// Pending wins honored, and the student's Grammar Lab assignments brought up to date (a topic mastered before it was
// assigned counts at once).
const honor = async u => { if (u && !u.is_guest && !isGrownup(u)) { await honourPendingWins(u); await GLA.syncUser(u); } };
const guestOf = u => !u || !!u.is_guest;
/** Is this topic read aloud here: a K-2 card or question (services/grammar-lab.js readsAloud), and the AI voice on for
 *  English (the course text is English, so the "en" switch at /admin/voices governs it, whatever the page's language).
 *  Off: no speaker button on the page and no request to the voice at all. */
const voiceOn = async (tp, p) => GL.readsAloud(tp, p) && (await localeOn('en'));

/** The unit and topic of a topic URL, the topic's state in that unit, or null (a 404 already sent). */
async function loadTopic(req, res) {
  const { band, unit, topic } = req.params;
  const p = ID.test(unit) && ID.test(band) ? GL.pathway(unit, band) : null;
  const tp = p && ID.test(topic) && p.topics.includes(topic) ? GL.topic(topic) : null;
  const reach = await reachOf(req.user);
  if (!tp || !unitInReach(reach, p.id)) { await notFound(req, res); return null; }
  const s = (await GL.unitStates(req.user, p, reach)).find(x => x.topic.id === tp.id);
  return { p, tp, s };
}

router.get('/courses/grammar-lab', async (req, res) => {
  const t = req.t, u = req.user;
  await honor(u);
  const reach = await reachOf(u);
  // Placement (services/grammar-lab.js placeOf): the band a teacher chose, else the student's grade's; a visit that
  // asks for a band (?band=, or a guest's ?grade=) opens that one. With none, the page asks for the grade.
  const place = await GL.placeOf(u);
  const asked = GL.BAND_IDS.includes(req.query.band) ? req.query.band : req.query.grade !== undefined && GL.gradeNumber(req.query.grade) !== null ? GL.bandOfGrade(GL.gradeNumber(req.query.grade)) : null;
  const open = asked || place.band;
  // A student who reaches only assigned work sees those units, in their bands.
  const list = await Promise.all((await Promise.all(GL.bands().map(async b => ({
    band: b,

    units: await Promise.all(
      GL.pathwaysOf(b.id).filter(p => unitInReach(reach, p.id)).map(async p => ({
        p,
        prog: await GL.unitProgress(u, p, reach),
        assigned: !reach.all
      }))
    )
  }))))
    .filter(x => x.units.length).map(async x => ({
    ...x,
    counts: await GL.bandProgress(u, x.units)
  })));
  const pending = (await GL.pendingSet(u)).size > 0;
  await page(req, res, { title: t('grammarLab.title'), active: 'learn', head: V.HEAD, body: V.coursePage({ t, list, guest: guestOf(u), pending, open, place, all: reach.all, askGrade: reach.all && !open }),
    description: t('grammarLab.sub') });
});
/** The student's grade, declared on the course page (accounts only; a guest's pick is only for that visit). */
router.post('/api/courses/grammar-lab/grade', rateLimit('grammar-lab-grade', 30, 60e3), async (req, res) => {
  const u = req.user;
  if (!u || u.is_guest || isGrownup(u)) return res.status(401).json({ error: req.t('errors.api.signInFirst') });
  const p = await GL.declareGrade(u, (req.body || {}).grade);
  if (!p) return res.status(400).json({ error: req.t('errors.api.badRequest') });
  res.json({ ok: true, place: p, redirect: `/courses/grammar-lab#gl-band-${p.band}` });
});

router.get('/courses/grammar-lab/:band/:unit', async (req, res) => {
  const t = req.t, u = req.user;
  const p = ID.test(req.params.unit) && ID.test(req.params.band) ? GL.pathway(req.params.unit, req.params.band) : null;
  const reach = await reachOf(u);
  if (!p || !unitInReach(reach, p.id)) return await notFound(req, res);
  await honor(u);
  await page(req, res, { title: `${p.title} · ${t('grammarLab.title')}`, active: 'learn', head: V.HEAD, body: V.unitPage({ t, p, states: await GL.unitStates(u, p, reach), guest: guestOf(u) }) });
});

router.get('/courses/grammar-lab/:band/:unit/:topic', async (req, res) => {
  if (isGrownup(req.user)) return res.redirect(302, '/courses/grammar-lab');
  let x = await loadTopic(req, res); if (!x) return;
  // A browser opening a topic with no session becomes a guest, so its quiz can run on the server.
  if (!req.user && req.headers['sec-fetch-mode'] === 'navigate' && endedUser(req) !== null) return res.redirect(302, `/login?next=${encodeURIComponent(req.originalUrl)}&signedout=1`);
  if (!req.user && req.headers['sec-fetch-mode'] === 'navigate' && (await ensureUser(req, res))) x = await loadTopic(req, res);
  const { p, tp, s } = x, t = req.t, u = req.user;
  await honor(u);
  if (!s.open) return res.redirect(302, V.unitHref(p) + `#gl-topic-${tp.id}`);
  const run = u ? await GL.currentRun(u, tp.id) : null;
  const again = req.query.again === '1';
  const live = run && !run.mastered && !again;
  const data = {
    topic: tp.id, unit: p.id, band: p.band, again, mastered: s.mastered, capfix: tp.format === 'capfix',
    // A run in progress goes straight back to its question; otherwise the welcome screen starts one.
    run: live ? { summary: GL.summaryOf(run), question: GL.questionFor(tp, run) } : null,
    glossary: Object.fromEntries(V.GLOSSARY.map(k => [k, { word: t(`grammarLab.glossaryWord.${k}`), def: t(`grammarLab.glossary.${k}`) }])),
    // The double-tap tip's demo sentence, in the page's language.
    tip: { before: t('grammarLab.tip.before'), word: t('grammarLab.glossaryWord.adjective'), after: t('grammarLab.tip.after'), def: t('grammarLab.tip.def'), replay: t('grammarLab.tip.replay') },
    unitTitle: p.title,
    signedIn: !!(u && !u.is_guest),
    login: `/login?next=${encodeURIComponent(V.topicHref(p, tp.id))}`,
    // K-2 read-aloud: the question's and the hint's listen buttons (only when the English voice is on)
    ...((await voiceOn(tp, p)) ? { listen: { label: t('grammarLab.practice.listen'), stop: t('grammarLab.card.stop') } } : {}),
  };
  await page(req, res, { title: `${tp.title} · ${t('grammarLab.title')}`, active: 'learn', mid: true, head: V.PRACTICE_HEAD, bodyClass: 'gl-page',
    body: V.practicePage({ t, p, tp, data, guest: guestOf(u), listen: !!data.listen }), scripts: ['/js/grammar-lab.js'] });
});

router.get('/courses/grammar-lab/:band/:unit/:topic/card', async (req, res) => {
  const x = await loadTopic(req, res); if (!x) return;
  const { p, tp } = x, t = req.t, listen = await voiceOn(tp, p);
  await page(req, res, { title: `${tp.title} · ${t('grammarLab.card.heading')}`, active: 'learn', mid: true, head: V.HEAD,
    body: V.cardPage({ t, p, tp, listen }), scripts: listen ? ['/js/grammar-lab-card.js'] : [] });
});

router.get('/courses/grammar-lab/:band/:unit/:topic/review', async (req, res) => {
  const x = await loadTopic(req, res); if (!x) return;
  const { p, tp, s } = x, t = req.t;
  await honor(req.user);
  // Looking back opens once the topic is mastered (a guest's win waiting for sign-in counts for their own sitting).
  const list = s.mastered || s.pending ? await GL.reviewOf(req.user, tp) : [];
  await page(req, res, { title: `${tp.title} · ${t('grammarLab.review.heading')}`, active: 'learn', mid: true, head: V.HEAD, body: V.reviewPage({ t, p, tp, list }) });
});

// ------------------------------------------------------------------------------------------------- APIs
const api = [rateLimit('grammar-lab', 240, 60e3)];
async function apiTopic(req, res, { forRoom = false } = {}) {
  const tp = ID.test(req.params.topic) ? GL.topic(req.params.topic) : null;
  // The unit the page names, in the band it was opened in (a topic shared from K-2 into a 3-5 unit answers there too).
  const p = tp && typeof (req.body || {}).unit === 'string' && ID.test(req.body.unit) ? GL.unitFor(req.body.unit, req.body.band) : null;
  if (!tp || !p || !p.topics.includes(tp.id)) { res.status(404).json({ error: req.t('errors.api.notFound') }); return null; }
  const u = req.user;
  if (!u || isGrownup(u)) { res.status(401).json({ error: req.t('errors.api.signInFirst'), ...(endedUser(req) !== null ? { signedOut: true } : {}) }); return null; }
  const reach = await reachOf(u);
  const s = unitInReach(reach, p.id) ? (await GL.unitStates(u, p, reach)).find(x => x.topic.id === tp.id) : null;
  // (a proofread room assigned on its own opens without its topic)
  if (!s || !(forRoom && s.room ? s.room.open : s.open)) { res.status(403).json({ error: req.t('errors.api.notFound') }); return null; }
  return { tp, p, u };
}
/** The mastery screen's facts: how many questions, how many right on the first try, the next topic (never a mastered
 *  one), the room, and the other units this topic counts in. Worked out after the run is saved: a failure here never
 *  loses the mastery (the next topic is then left out). */
async function closingOf(u, tp, p, sm, win) {
  let next = null;
  try { const nxt = await GL.nextTopic(u, p, tp.id); next = nxt ? { title: nxt.topic.title, href: V.topicHref(nxt.unit, nxt.topic.id) } : null; } catch (e) { log('warn', 'grammar-lab next topic', { topic: tp.id, error: String(e && e.message) }); }
  return { answered: sm.counter, firstTry: sm.firstTry, of: sm.answered, base: sm.base, added: sm.added, misses: sm.misses, extra: sm.extra, next, win,
    also: GL.alsoIn(tp.id, p).map(x => x.title), ...(GL.room(tp.id) ? { room: GL.roomHref(p.id, tp.id, p.band) } : {}) };
}
/** Where this player's run stands now, for a page to pick up from (a try that failed, a stale page, a second device):
 *  a run in progress -> { summary, question }; a mastered one -> { mastered, summary, closing }; none -> { none }. */
async function runState(u, tp, p) {
  const run = await GL.currentRun(u, tp.id);
  if (run && !run.mastered && run.cur) return { summary: GL.summaryOf(run), question: GL.questionFor(tp, run) };
  if (run && run.mastered) { const sm = GL.summaryOf(run); return { mastered: true, summary: sm, closing: await closingOf(u, tp, p, sm, u.is_guest ? 'pending' : 'mastered') }; }
  return { none: true };
}
/** The run as the server has it (the page re-syncs from this after any failed try). */
router.post('/api/courses/grammar-lab/topic/:topic/state', ...api, async (req, res) => {
  const x = await apiTopic(req, res); if (!x) return;
  res.json(await runState(x.u, x.tp, x.p));
});
/** Start a run (a run in progress is kept; again: true starts over). */
router.post('/api/courses/grammar-lab/topic/:topic/start', ...api, async (req, res) => {
  const x = await apiTopic(req, res); if (!x) return;
  const run = await GL.startRun(x.u, x.tp, { again: (req.body || {}).again === true });
  res.json({ summary: GL.summaryOf(run), question: GL.questionFor(x.tp, run) });
});
/** One try: { unit, band?, id, marked }: word places, gaps, [the option picked], or for a fix the typed sentence (a
 *  string) or, once missed, [the version picked]. Graded here; the answer never goes to the page. */
router.post('/api/courses/grammar-lab/topic/:topic/answer', ...api, async (req, res) => {
  const x = await apiTopic(req, res); if (!x) return;
  const b = req.body || {};
  if (typeof b.id !== 'string') return res.status(400).json({ error: req.t('errors.api.badRequest') });
  const run = await GL.currentRun(x.u, x.tp.id);
  // A try for a question that is no longer on screen (a second tab, a double send) changes nothing.
  const on = run && GL.questionFor(x.tp, run);
  // (the page picks up from where the run is: its question, or the mastery screen when it was finished elsewhere)
  if (!on || on.id !== b.id) return res.status(409).json({ error: req.t('errors.api.badRequest'), ...(await runState(x.u, x.tp, x.p)) });
  const r = await GL.answerRun(x.u, x.tp, b.marked, { hinted: b.hinted === true });
  if (!r) return res.status(400).json({ error: req.t('errors.api.badRequest') });
  const out = { result: r.result, kind: r.kind, levelDone: r.levelDone, mastered: r.mastered, summary: r.summary, question: r.question, hint: r.hint, ...(r.after ? { after: r.after } : {}) };
  // The next topic, worked out now: never a mastered one (this unit first, then the band's other units).
  if (r.mastered) out.closing = await closingOf(x.u, x.tp, x.p, r.summary, r.win);
  res.json(out);
});
/** A Mistake Hunt room's fixes, from the game (public/js/play.js proofForGame): { unit, edits, handIn?, hint? }. Saved,
 *  hinted or handed in and checked here (services/grammar-lab.js roomSave); the key never goes to the page before. */
router.post('/api/courses/grammar-lab/topic/:topic/room', ...api, async (req, res) => {
  const x = await apiTopic(req, res, { forRoom: true }); if (!x) return;
  if (!GL.room(x.tp.id)) return res.status(404).json({ error: req.t('errors.api.notFound') });
  const b = req.body || {};
  const r = await GL.roomSave(x.u, x.tp.id, b.edits, { handIn: b.handIn === true, hint: Number.isInteger(b.hint) ? b.hint : null });
  if (!r.ok) return res.status(r.code === 'notFound' ? 404 : r.code === 'handedIn' ? 409 : 400).json({ error: req.t('errors.api.badRequest'), code: r.code });
  res.json({ view: r.view, ...('hint' in r ? { hint: r.hint } : {}), ...('passed' in r ? { passed: r.passed } : {}) });
});
/** "Report a problem" on a question: logged for the content team (no text is taken from the player). */
router.post('/api/courses/grammar-lab/topic/:topic/flag', rateLimit('grammar-lab-flag', 10, 60e3), async (req, res) => {
  const x = await apiTopic(req, res); if (!x) return;
  const id = String((req.body || {}).id || '');
  if (!x.tp.items.some(it => it.id === id)) return res.status(400).json({ error: req.t('errors.api.badRequest') });
  log('info', 'grammar-lab flag', { topic: x.tp.id, item: id, user: x.u.id });
  res.json({ ok: true });
});
