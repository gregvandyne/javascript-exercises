// Builder builds run here, apart from any HTTP request: one Job per game, in this process.
// The jobs map and the live streams live in memory. Each build's row carries a lease (server/db/lease.js: this
// instance, renewed every 15 s while the build is in `jobs`), so on Postgres, where two instances overlap during a
// deploy, recover() takes only rows whose lease ended or was handed off (the old instance's handOff), at start-up and
// in the periodic sweep; on SQLite (one process) every unfinished row at start-up was the stopped process's, as before.
// Across instances the start gate is the unique live-row index plus a named lock on the game (begin): a message on
// another instance while a game builds is told builderWorking, and the page comes back to the building one.
//
// A build: submit() -> builder_turns row (queued) -> Job -> agent.executeTurn (screen, charge + user entry, provider,
// final entry) -> done -> ended(). Every event leaves through job.emit: it fills the open segment (the reply so far),
// a small replay buffer (steps, cards, the open text) and every subscriber of the game's channel, tailored per viewer
// (version previews and turnsLeft are minted for each viewer). A page that subscribes mid-build gets hello (the build
// and its transcript entries), the replay, caughtup, then live events.
// A build ends exactly once (normal end, the time-cap backstop, a cancel, or the shutdown hand-off); after that
// job.emit is a no-op, tools refuse (the signal is aborted) and executeTurn's own end does nothing.
// Shutdown: drain() (no new builds, idle streams told to come back), then handOff() a few seconds before the grace ends:
// the reply so far and the Builder state are saved, the row is marked interrupted, and recover() carries it on at the
// next boot, once.
// Follow-ups: while a build runs, a new message from the builder who started it is screened like a first message, then
// stored as a transcript entry { followUp, status: 'waiting' } (the transcript is the queue). The provider takes waiting
// messages at its next round (between: 'reading'); they are 'read' once the model has answered that round (settle).
// Messages still waiting when the build ends start a follow-on build (one turn), or are dropped with a reason.
import { config } from '../config.js';
import * as games from '../services/games.js';
import { getUser } from '../auth.js';
import { register } from '../services/jobs.js';
import { log } from '../services/log.js';
import { audit, today, uid, tx, q, afterCommit } from '../db.js';
import { tEn, tFor } from '../i18n/index.js';
import * as turns from './turns.js';
import * as eta from './eta.js';
import { stepRecorder } from './steps.js';
import { previewUrl } from './tools.js';
import { restingUntil } from './anthropic.js';
import { teacherHost } from '../services/classlive-access.js';
import { turnsLeft, takeTurn, allowanceFor, limitMessage, limitKey, counter, trustedMaker, turnCapMs } from './usage.js';
import { loadChat, appendChat, updateChat } from './chat.js';
import { getUpload, LIMITS as UPLOADS } from './uploads.js';
import { maxStepsFor } from './claude.js';
import { executeTurn, endBuild, refundable, providerName, providerKind, hooks, MAX_INPUT } from './agent.js';
import { normalisePlan, planSentence } from './plan.js';
import { scrubPlan, scrub, studentNames } from './lesson.js';
import { background } from '../db/background.js';
import * as lease from '../db/lease.js';
import { isUniqueViolation } from '../db/errors.js';
export { registerProvider } from './agent.js';

export const LIMITS = {
  backstopMs: 15e3,            // a build that ignores its abort is ended by the runner this long after it
  bufEntries: 400, bufBytes: 256 * 1024, segTextMax: 64 * 1024,   // the replay buffer
  subsPerGame: 8, subsPerUser: 12, slowBytes: 512 * 1024,           // live streams (live.js)
  handoffMs: 3000,             // the hand-off runs this long before the shutdown grace ends
  resumeWithinMs: 6 * 3600e3,  // older unfinished builds are not carried on at boot (the child has moved on)
  maxFollowUps: 3, maxRefused: 3, maxChain: 3,
  maxRoundsOnResume: 4,        // a resumed attempt gets at least this many model calls
  maxPerUser: 2,               // builds running at once per builder
};
const DEFAULT_LIMITS = { ...LIMITS };
/** Tests: beforeCarry(job) is awaited in a build's end just before it carries its follow-ups into the next build (the
 *  hand-off a database's latency stretches). */
export const _hooks = { beforeCarry: null };
/** draining: set by drain() at SIGTERM; new builds are refused (503 studio.api.restarting). */
export const life = { draining: false };

const jobs = new Map();       // gameId -> Job
// One start at a time per game: whether a build runs and the new build's start (begin awaits the database before
// jobs.set) happen under this gate, so two messages at once start one build and the second joins it as a follow-up
// (race audit, docs/plans/db-async-rmw.md). In process only: across instances the unfinished-row unique index refuses
// a second build (builderWorking), and builds are handed between instances by PR 4.
const starting = new Map();   // gameId -> promise that settles when the start in progress has
async function gate(gameId) {
  while (starting.has(gameId)) await starting.get(gameId);
  let open; starting.set(gameId, new Promise(r => { open = r; }));
  return () => { starting.delete(gameId); open(); };
}
const channels = new Map();   // gameId -> Set of subscribers
const CID = /^[A-Za-z0-9_-]{8,64}$/;
const CARDS = new Set(['ask', 'version', 'meta', 'notes', 'playtest']);
const NOT_COMPAT = new Set(['hello', 'caughtup', 'turn']);   // the streamed POST (old pages, runTurn) never gets these
const TEXT_SLACK = 8 * 1024;  // the open text is trimmed back to segTextMax once it is this far over (not every chunk)

// A build that ended with follow-ups still waiting hands the game to the next build (carryOver): from the moment it
// leaves `jobs` until the next one is in it (or the follow-ups are dropped), the game is in `carrying`, so it never
// looks idle in between (isBusy, busyCount) and a message sent meanwhile waits for the hand-off, then joins the next
// build. Before this the gap was a few awaits wide: unseen on SQLite, where they settle at once, but Postgres's real
// I/O opened it (builder-followups FU-5 to FU-24 on Postgres).
const carrying = new Map();   // gameId -> promise that settles when the hand-off has
const handedOver = async gameId => { while (carrying.has(gameId)) await carrying.get(gameId); };
export const isBusy = async gameId => jobs.has(gameId) || carrying.has(gameId) || !!(await turns.liveFor(gameId));
/** Builds running now (a shutdown waits for them, even when nobody is watching), hand-offs to a next build included. */
export const busyCount = () => jobs.size + carrying.size;
export const jobFor = gameId => jobs.get(gameId) || null;

// ---------------------------------------------------------------------------------------------------- jobs
/** The AI money pool a charged row's message is paid from (builder_turns.charged_to): 'free', else 'paid'. */
export const poolOf = chargedTo => (chargedTo && chargedTo !== 'free' ? 'paid' : 'free');
async function newJob(row, { attempt = row.attempt } = {}) {
  const t0 = Date.now();
  const request = row.request || {};
  const job = {
    id: row.id, gameId: row.game_id, userId: row.user_id, cid: request.cid || null, attempt, chain: row.chain || 0, t0,
    createdAt: row.created_at, request, pro: !!row.pro, locale: row.locale || 'en', base: row.base_version ?? null,
    ac: new AbortController(), timers: {}, phase: 'screening',
    buf: [], bytes: 0, textChars: 0, stepAt: new Map(),   // replay buffer
    seg: { text: '', events: [] }, lead: [],              // the open reply; lead = events the final entry starts with
    open: false, hold: null,                               // text is streaming; the follow-up the open reply goes before
    waiting: [], reading: [], fu: { accepted: 0, refused: 0 }, read: 0, waiters: [],   // follow-ups (see the header)
    accepting: Promise.resolve(), inflight: 0,             // follow-ups are accepted one at a time, in arrival order
    stores: new Set(),                                     // follow-ups past their screening, being stored (caughtUp)
    est: null, firstV: 0, versions: 0, state: null, usage: null, ctx: null, provider: providerKind(await providerName(poolOf(row.charged_to))), pool: poolOf(row.charged_to),
    handedOff: false, ended: false, next: null,
  };
  job.screened = new Promise(r => { job.resolveScreened = r; });
  job.done = new Promise(r => { job.resolveDone = r; });
  job.emit = (name, data) => {
    if (job.ended || job.handedOff) return;
    capture(job, name, data); publish(job.gameId, name, data, job);
    if (name === 'version' && job.versions === 1) { const tl = eta.tail(job.est, job.firstV); if (tl) job.emit('eta', tl); }   // "Saved! Finishing up…"
  };
  job.steps = stepRecorder((n, d) => job.emit(n, d), t0);
  // Not unref'd: every way a build ends clears its timers, and a build must not be dropped because nothing else runs.
  job.timers.cap = setTimeout(() => cancel(job, 'timeout'), Math.max(1, await turnCapMs(row.user_id)));
  return job;
}
// After the caller's transaction (if any) has ended: on Postgres a build started inside it would run its first writes in
// it, or miss its rows. always: a rollback starts it too (its row is gone, so it fails and ends, leaving no job behind).
function start(job, opts) {
  afterCommit(() => {
    executeTurn(job, opts).catch(async e => {
      log('error', 'builder turn failed', { turn: job.id, error: e.message });
      if (job.ended || job.handedOff) return;
      try { await endBuild(job, { usage: { ...(job.usage || {}), error: e.message } }); } catch (e2) {
        log('error', 'builder turn could not end cleanly', { turn: job.id, error: e2.message });
        try { await turns.finish(job.id, { status: 'failed', end: 'error', durationMs: Date.now() - job.t0 }); } catch { /* the database is gone */ }
        await ended(job, { ok: false, error: 'error', turnsLeft: 0 });
      }
    });
  }, { always: true });
}
const clearTimers = job => { for (const k of Object.keys(job.timers)) clearTimeout(job.timers[k]); job.timers = {}; };
const fail = (t, status, key, code, vars) => ({ status, body: { error: t(key, vars), code }, code });
const wake = job => { const w = job.waiters.splice(0); for (const f of w) f(); };

/**
 * Start a build (or answer why not). opts: { user, game, text, pro, uploadIds, cid, continueOf, t, provider?, compat?, plan? }.
 * plan: the choices of the setup steps (builder/plan.js). The message is then the plan's own sentence, in the builder's
 * language (whatever text came with it is not used), screened like any typed message; the plan rides on the build's row.
 * A classroom activity's plan may carry told: the first message as the teacher edited it on the plan screen (and a
 * game's plan too when it carries brief: true, a brief from Oomba's chat). It is
 * sent instead of the sentence (the plan and its LESSON CONTEXT still go with it), with the names of this teacher's
 * students taken out, and screened like any typed message (emails, phone numbers and links are refused there).
 * one: a build from the Oomba chat (services/companion-build.js): every save of this build is one version (the first
 * save adds it, later saves of the same build replace it: builder/tools.js), kept on the row as request.one.
 * A plan only ever starts a game's first build: it is dropped when the game already has a version or is building.
 * -> { status, body, code?, job? }: 202 with the job when a build started. compat: the streamed POST of old pages and
 * runTurn, which answers builder.errors.busy while the game is building. Steps 3-6 run under the game's start gate, so
 * two requests at once can never start two builds: the second one sees the first job.
 */
export async function submit({ user, game, text = '', pro = false, uploadIds = [], cid = null, continueOf = null, t = tEn, provider = null, compat = false, plan = null, one = false }) {
  const err = (status, key, code, vars) => fail(t, status, key, code, vars);
  // 1. Checks, in the order the Builder always had.
  if (!user.builder_enabled) return err(403, 'builder.errors.disabled', 'disabled');
  // Trusted makers (the admin, school staff, class teachers) always build with the Pro model (usage.js trustedMaker).
  if (await trustedMaker(user)) pro = true;
  // The teacher-only classroom types (a class survey, an exit ticket) come only from staff and class teachers.
  // A game started by /build/new's "I'll just describe it" with Classroom activity picked (routes/studio.js POST
  // /api/studio/new describe): an empty game whose Builder state keeps the plan it starts with (state.start: the
  // activity kind, chat: true), so the first message builds an activity on the canvas starter as a draft and its first
  // save is Version 1; no starter is saved for a game the teacher has not built yet (docs/decisions.md "Builder in the
  // chat and Studio: audit 6").
  if (!plan && !continueOf && !game.current_version_id && !jobs.has(game.id)) {
    const st = (await loadChat(game.id)).state;
    if (st && st.start && typeof st.start === 'object' && st.start.kind === 'activity') plan = { ...st.start, told: String(text || '') };
  }
  // An activity's, or a game plan's that carries a brief from Oomba's chat (brief: true, chat audit 3: the brief is the
  // first message, word for word); any other game plan still sends its own sentence.
  const told = plan && typeof plan.told === 'string' && (plan.kind === 'activity' || plan.brief === true) ? plan.told.replace(/\r\n/g, '\n').trim().slice(0, MAX_INPUT) : '';
  plan = plan && !game.current_version_id && !jobs.has(game.id) ? normalisePlan(plan, { forKid: !(await teacherHost(user)) }) : null;
  // A classroom activity's typed words and lesson: the names of this teacher's students, emails, phone numbers and links
  // taken out, and a lesson that fails the Builder's pre-filter left out (builder/lesson.js). The row keeps this plan.
  if (plan) plan = (await scrubPlan(plan, user)).plan;
  text = String(text || '').replace(/\r\n/g, '\n').trim().slice(0, MAX_INPUT);
  const wanted = (await Promise.all(
    (Array.isArray(uploadIds) ? uploadIds : []).slice(0, UPLOADS.perMessage).map(getUpload)
  )).filter(u => u && u.game_id === game.id && !u.used_at);
  if (plan) text = told ? scrub(told, await studentNames(user), { contacts: false }).text : planSentence(plan, t, { files: wanted.length }).slice(0, MAX_INPUT);
  if (!text && !wanted.length) return err(400, 'builder.errors.empty', 'empty');
  cid = typeof cid === 'string' && CID.test(cid) ? cid : null;
  // 2. Shutting down: the text goes back in the box.
  if (life.draining) return err(503, 'studio.api.restarting', 'restarting');
  // 3. One build per game. A retried first message (its reply was lost) gets that build, not a copy of itself; any other
  //    message while it runs is a follow-up (the streamed POST of old pages still answers "busy").
  const release = await gate(game.id);
  let cur;
  try {
    await handedOver(game.id);
    cur = jobs.get(game.id);
    if (!cur) {
      // A follow-up sent again after its build ended (its answer was lost): it was stored then, so it gets that answer.
      const had = cid && !compat && (await sent(game.id, cid, user.id)); if (had) return had;
      return await begin({ user, game, text, pro, wanted, cid, continueOf, t, provider, compat, plan, one });
    }
  } finally { release(); }
  if (cid && cid === cur.cid && !compat) return { status: 202, body: { ok: true, turn: { id: cur.id, status: cur.phase === 'screening' ? 'queued' : 'running' } }, job: cur, retried: true };
  if (compat) return err(409, 'builder.errors.busy', 'busy');
  return followUp(cur, { user, game, text, cid, wanted, pro, t, provider, one });
}
/** submit steps 3b-8: a new build for an idle game. prescreened: a follow-up's screening, when its build ended meanwhile. */
async function begin(
  { user, game, text, pro, wanted, cid, continueOf, t, provider, compat, prescreened = null, plan = null, one = false }
) {
  const err = (status, key, code, vars) => fail(t, status, key, code, vars);
  // 3b. Builds no longer need an open tab: at most 2 at once per builder.
  let mine = 0; for (const j of jobs.values()) if (j.userId === user.id) mine++;
  if (mine >= LIMITS.maxPerUser) return err(429, 'builder.errors.tooMany', 'tooMany');
  // The site's AI budget is spent for today (or this month): no build at all (the simple building blocks would ask
  // questions it can't follow up on). Nothing is stored or charged; the page says when the AI is back, in local time.
  const allowance = await allowanceFor(user);
  const until = provider ? null : await restingUntil(allowance.pool);
  if (until) return { status: 503, body: { error: t('builder.errors.resting'), code: 'resting', resting: { until } }, code: 'resting' };
  // No turns left today: said before anything is stored, so the page puts the message back in the box (the charge
  // itself is still checked when screening passes). The streamed POST keeps its old order: screening first.
  if (!compat && allowance.left <= 0) { const [key, vars] = limitKey(allowance); return err(429, key, 'limit', vars); }
  // 4. "Carry on building": only the game's last build, only when it offers it, only once.
  let orig = null;
  if (continueOf) {
    orig = await turns.lastEnded(game.id);
    if (!orig || orig.id !== String(continueOf) || !orig.can_continue || !orig.request.text) return err(409, 'studio.api.cantContinue', 'cantContinue');
  }
  // 5. The row (queued, not charged yet).
  // Across instances (Postgres, a deploy's overlap) the game's start is one transaction under its named lock: another
  // instance's unfinished build is seen and answered builderWorking (the unique live-row index is the backstop).
  let row;
  try {
    row = await tx(async () => {
      await q.lock(`builder-start:${game.id}`);
      if (await turns.liveFor(game.id)) return null;
      return await turns.create({ gameId: game.id, userId: user.id, request: { text, uploadIds: wanted.map(u => u.id), cid, ...(orig ? { continueOf: orig.id } : {}), ...(plan ? { plan } : {}), ...(one ? { one: true } : {}) }, locale: t.locale || 'en', pro });
    });
  } catch (e) {
    if (isUniqueViolation(e)) return err(409, 'studio.api.builderWorking', 'builderWorking');
    throw e;
  }
  if (!row) return err(409, 'studio.api.builderWorking', 'builderWorking');
  if (orig) await turns.setContinue(orig.id, 0);
  // 6-7. The job; executeTurn starts on the next turn of the event loop, after the caller attached its subscriber.
  const job = await newJob(row);
  job.provider = providerKind(provider || (await providerName(allowance.pool))); job.providerArg = provider;
  jobs.set(game.id, job);
  job.emit('turn', {});
  start(job, { user, game, text, pro, wanted, t, provider, continueOf: orig, prescreened, plan });
  return { status: 202, body: { ok: true, turn: { id: job.id, status: 'queued' } }, job };
}

// ---------------------------------------------------------------------------------------------------- follow-ups
/** A message sent while the game builds. Accepted one at a time per build, in the order they arrived, so the transcript
 *  keeps that order and the caps are checked when each is stored. -> { status, body }. */
function followUp(job, o) {
  job.inflight++;
  const p = job.accepting.then(() => accept(job, o)).catch(e => {
    log('error', 'builder follow-up failed', { turn: job.id, error: e.message });
    return fail(o.t, 500, 'studio.api.wentWrong', 'error');
  }).finally(() => { job.inflight--; });
  job.accepting = p.then(() => {}, () => {});
  return p;
}
async function accept(job, o) {
  const early = await check(job, o); if (early) return early;
  // A message sent while the first one is still being screened waits for it, so it lands after it in the chat.
  await job.screened;
  const s = o.screened || (await hooks.screen(o.text, { t: o.t }));
  // The build may have ended, been handed off or carried on into a new build during the two awaits.
  if (life.draining) return fail(o.t, 503, 'studio.api.restarting', 'restarting');
  const release = await gate(o.game.id);
  let cur;
  try {
    await handedOver(o.game.id);
    cur = jobs.get(o.game.id);
    if (!cur) return await begin({ ...o, continueOf: null, compat: false, prescreened: s });   // it ended: this message is the next build
  } finally { release(); }
  // A newer build (carried on, or started by another message, maybe still screening): join it like any follow-up, after
  // its screening. If it ends before that, this message is the next build (above), screened only once.
  if (cur !== job) return followUp(cur, { ...o, screened: s });
  return storing(cur, async () => (await check(cur, o)) || (await store(cur, o.user, o.text, o.cid, s)));
}
/** Past its screening, a follow-up is stored before the build can end or read its next round (caughtUp): one sync
 *  step before the database became async. Registered with no await after jobs.get, so ended() can't miss it. */
function storing(job, fn) {
  const p = fn();
  job.stores.add(p); p.then(() => job.stores.delete(p), () => job.stores.delete(p));
  return p;
}
/** Who may add to this build, and how many more. -> an answer, or null to go on. */
async function check(job, { user, cid, wanted, t }) {
  if (job.userId !== user.id) return fail(t, 409, 'builder.followUps.notYours', 'notYours');   // an admin can't spend a child's turns
  if (wanted.length) return fail(t, 409, 'builder.followUps.noUploads', 'uploads');
  const had = cid && (await sent(job.gameId, cid, job.userId, job)); if (had) return had;            // a retry: no second screening
  if (job.fu.accepted >= LIMITS.maxFollowUps) return fail(t, 429, 'builder.followUps.cap', 'cap', { max: LIMITS.maxFollowUps });
  if (job.fu.refused >= LIMITS.maxRefused) return fail(t, 429, 'builder.followUps.refusedCap', 'refusedCap');
  return null;
}
const leftFor = job => Math.max(0, LIMITS.maxFollowUps - job.fu.accepted);
/** The follow-up already stored with this cid (its answer was lost), as it was answered then. job: the running build. */
async function sent(gameId, cid, userId, job = null) {
  const msgs = (await loadChat(gameId)).messages;
  const k = msgs.findIndex(m => m.followUp && m.cid === cid); if (k < 0) return null;
  const m = msgs[k];
  if (m.refused) return { status: 200, body: { refused: { message: (msgs[k + 1] && msgs[k + 1].refused && msgs[k + 1].text) || '', suggestion: '' } } };
  return { status: 200, body: { followUp: { id: m.id, cid, status: m.status }, left: job ? leftFor(job) : 0, turnsLeft: await turnsLeft(userId) } };
}
/** Store a screened follow-up (its transcript write is queued before any await, so its place is exact). s: the screening result. */
async function store(job, user, text, cid, s) {
  const at = Date.now();
  if (s && !s.ok) {
    // Refused: the kind reply (no idea chips: a chip tapped mid-build would be another follow-up). Never queued, never
    // sent to the model, no turn used.
    await audit(user.id, 'builder.refused', job.gameId, { category: s.category, by: s.by, followUp: true, text: text.slice(0, 300) });
    job.fu.refused++;
    const id = uid(12); below(job, id);   // the reply so far is queued for saving first (appendChat takes the lock in call order)
    await appendChat(job.gameId, job.userId, [
      { role: 'user', id, cid, text, at, followUp: true, refused: true, turn: job.id },
      { role: 'assistant', text: `${s.message} ${s.suggestion}`, at, refused: true, events: [], turn: job.id },
    ]);
    job.emit('inbox', { status: 'refused', cid, text, message: s.message, suggestion: s.suggestion });
    return { status: 200, body: { refused: { category: s.category, message: s.message, suggestion: s.suggestion } } };
  }
  job.fu.accepted++;
  const entry = { role: 'user', id: uid(12), cid, text, at, followUp: true, status: 'waiting', turn: job.id };
  below(job, entry.id);
  // Waiting at once (the build may read it next round). The reply so far was queued for saving first (flush): appendChat's
  // transaction takes the lock in call order, so it is written above this one.
  const saving = appendChat(job.gameId, job.userId, [entry]);
  job.waiting.push({ ...entry });
  await saving;
  job.emit('inbox', { status: 'waiting', entry, left: leftFor(job) });
  wake(job);
  return { status: 200, body: { followUp: { id: entry.id, cid, status: 'waiting' }, left: leftFor(job), turnsLeft: await turnsLeft(user.id) } };
}
/** A follow-up (entry id) goes after the reply so far. In the middle of a sentence it waits below it instead, and the
 *  reply is written in front of it once the sentence ends (capture), so a sentence is never cut in two. */
function below(job, id) {
  if (!job.open) flush(job);
  else if (!job.hold) job.hold = id;
}
/** The reply so far goes into the transcript as a part (so a follow-up sits after what the builder saw when they sent
 *  it), and its text and cards leave the replay buffer (steps and estimates stay). */
function flush(job) {
  const text = job.seg.text.trim();
  if (text || job.seg.events.length) {
    // capture() stays sync (every event goes through it): the part is saved in the background, in order (appendChat's
    // transaction takes the lock in call order), and ended() waits for it before the build is done.
    const entry = { role: 'assistant', text, at: Date.now(), events: [...job.lead, ...job.seg.events], part: true, turn: job.id }, before = job.hold;
    job.saved = Promise.all([job.saved, background('builder reply', async () => await appendChat(job.gameId, job.userId, [entry], { before }))]);
    job.lead = [];
  }
  job.seg = { text: '', events: [] }; job.hold = null;
  job.buf = job.buf.filter(e => e[0] === 'step' || e[0] === 'eta');
  job.bytes = job.buf.reduce((n, e) => n + e[2], 0); job.textChars = 0;
}
/** Change follow-up entries in the transcript (an undefined value removes that field). */
async function mark(gameId, ids, patch) {
  await updateChat(gameId, ms => {
    for (const m of ms) {
      if (!m.followUp || !ids.has(m.id)) continue;
      for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete m[k]; else m[k] = v; }
    }
  });
}
/** The events sent so far have reached every viewer of the game (deliver), and the follow-ups accepted meanwhile are
 *  stored: what was one synchronous step before the database became async. */
export async function caughtUp(job) {
  for (const sub of [...(channels.get(job.gameId) || [])]) await delivered(sub);
  while (job.stores.size) await Promise.allSettled([...job.stores]);
}
/** Tests: store a follow-up as if its screening had just passed (s), so a test picks the checkpoint it reaches. */
export async function _acceptScreened(gameId, user, text, cid = null, s = { ok: true }) {
  const job = jobs.get(gameId); if (!job) return null;
  // As a real follow-up past its screening: in arrival order, and stored before the build reads on or ends (caughtUp).
  const p = storing(job, () => job.accepting.then(async () => (await check(job, { user, cid, wanted: [], t: tEn })) || (await store(job, user, String(text).trim().slice(0, MAX_INPUT), cid, s))));
  job.accepting = p.then(() => {}, () => {});
  return p;
}

/**
 * The one hook into a provider's loop (ctx.between), at the top of every round (the building blocks: at the start and
 * after each pass): stop when the build was aborted, the game deleted, the builder banned or their Builder turned off;
 * otherwise hand over the follow-ups waiting now (they become 'reading'). waitMs (the building blocks in tests and
 * demos only): wait up to this long for a follow-up when none is waiting. hold: check for a stop only and hand nothing
 * over (a round that can't carry messages: a paused answer going on, or a turn of tool results only).
 * -> { stop: reason | null, add: [entries] }.
 */
export async function between(job, round, { waitMs = 0, hold = false } = {}) {
  if (job.ac.signal.aborted) return { stop: String(job.ac.signal.reason), add: [] };
  const g = await games.getGame(job.gameId);
  if (!g || g.status === 'deleted') { cancel(job, 'deleted'); return { stop: 'deleted', add: [] }; }
  const u = await getUser(job.userId);
  if (!u || u.banned) { cancel(job, 'banned'); return { stop: 'banned', add: [] }; }
  if (!u.builder_enabled) { cancel(job, 'disabled'); return { stop: 'disabled', add: [] }; }
  await caughtUp(job);   // what a viewer sent back to the events before this checkpoint is handed over now
  if (!job.waiting.length && waitMs > 0) {
    await new Promise(r => { const tm = setTimeout(r, waitMs); job.waiters.push(() => { clearTimeout(tm); r(); }); });
    if (job.ac.signal.aborted) return { stop: String(job.ac.signal.reason), add: [] };
  }
  if (job.ended || job.handedOff) return { stop: 'stopped', add: [] };
  if (hold) return { stop: null, add: [] };   // this round can't carry new messages: they keep waiting for the next
  const add = job.waiting.splice(0);
  if (add.length) {
    job.reading.push(...add);
    await mark(job.gameId, new Set(add.map(e => e.id)), { status: 'reading', round, readTurn: job.id });
    job.emit('inbox', { status: 'reading', ids: add.map(e => e.id), n: round });
    // A change takes a little longer. Round 1's messages were there when the estimate was made (a follow-on or resumed
    // build's own messages), so they don't move it.
    const m = round > 1 && (await eta.onFollowUp(job.est, Date.now() - job.t0)); if (m) job.emit('eta', m);
  }
  return { stop: null, add };
}
/** ctx.settle(): the model answered the round that carried what between() handed over, so it really read them. A round
 *  that fails never settles: its messages go back to waiting at the end (dropped, or read again after a restart). */
export async function settle(job) {
  if (!job.reading.length || job.ended || job.handedOff) return;
  const done = job.reading.splice(0);
  await mark(job.gameId, new Set(done.map(e => e.id)), { status: 'read', by: job.provider });
  job.read += done.length;
  job.emit('inbox', { status: 'read', ids: done.map(e => e.id) });
}

/** What a build sees as history, on a first run, a follow-on build and a resume alike: every entry that is not its own. */
export const historyFor = (job, messages) => (messages || []).filter(m => m.turn !== job.id && m.readTurn !== job.id);

/** The build ended (agent.endBuild, after 'done'; job.end says how). Synchronous from 'done' to the carry-over
 *  decision, so no follow-up slips in between. result: what runTurn resolves to. */
export async function ended(job, result) {
  if (job.ended || job.ending) return;
  job.ending = true;
  clearTimers(job);
  // 'done' has reached every viewer, and what they sent back meanwhile is waiting: from here to the carry-over decision
  // nothing awaits, so no follow-up slips in between.
  await caughtUp(job);
  job.phase = 'ending'; job.ended = true;
  // Handed to the model but never answered: not read. They wait again, in order, with the others.
  if (job.reading.length) job.waiting.unshift(...job.reading.splice(0));
  const carry = job.waiting.length > 0;   // decided now (sync from 'done'); then the reply's parts are saved first
  // The game stays busy through the hand-off: it goes into `carrying` in the same turn as it leaves `jobs`.
  let handed = null;
  if (carry && jobs.get(job.gameId) === job) { let open; handed = new Promise(r => { open = r; }); handed.open = open; carrying.set(job.gameId, handed); }
  if (jobs.get(job.gameId) === job) jobs.delete(job.gameId);
  job.resolveScreened(false); wake(job);
  try {
    await job.saved;
    if (carry && _hooks.beforeCarry) await _hooks.beforeCarry(job);
    if (carry) {
      try { await carryOver(job); } catch (e) { log('error', 'builder follow-ups could not be carried over', { turn: job.id, error: e.message }); }
    }
  } finally {
    if (handed) { if (carrying.get(job.gameId) === handed) carrying.delete(job.gameId); handed.open(); }
  }
  job.resolveDone(result);
}
/** Follow-ups still waiting at the end: a build that finished well starts the next build with them (one turn, at most
 *  maxChain in a row, only while the builder may still build); otherwise they are dropped, with why. */
async function carryOver(job) {
  const list = job.waiting.splice(0); const ids = new Set(list.map(e => e.id));
  const end = job.end || 'error';
  const g = await games.getGame(job.gameId), u = await getUser(job.userId);
  // A refused first message doesn't stop the follow-ups that passed: they are the next build (spec decision 21).
  let why = end !== 'ok' && end !== 'refused' ? (end === 'error' ? 'error' : 'stopped')
    : job.chain >= LIMITS.maxChain ? 'chain'
    : !g || g.status === 'deleted' || !u || u.banned || !u.builder_enabled ? 'stopped' : null;
  let row = null;
  if (!why) {
    const day = today();
    row = await tx(async () => {
      const id = uid(16);
      const charge = await takeTurn(job.userId, day, { pro: !!job.pro, turnId: id });
      // The provider follows the pool this message is charged to (a forced provider, e.g. in tests, stays).
      const kind = job.providerArg ? job.provider : providerKind(await providerName(charge ? charge.pool : 'free'));
      return charge ? await turns.create({ id, gameId: job.gameId, userId: job.userId, status: 'running', request: { followUpIds: [...ids], ...(job.request && job.request.one ? { one: true } : {}) }, locale: job.locale, pro: job.pro,
        chain: job.chain + 1, attempt: 1, chargedDay: day, provider: kind, baseVersion: await turns.newestVersion(job.gameId), startedAt: Date.now(),
        chargedTo: charge.source, weight: charge.weight }) : null;
    });
    if (!row) why = 'limit';
  }
  const clear = { round: undefined, readTurn: undefined, by: undefined };
  if (why) {
    await mark(job.gameId, ids, { ...clear, status: 'dropped', why });
    publish(job.gameId, 'inbox', { status: 'dropped', ids: [...ids], why }, null);
    if (why === 'limit') publish(job.gameId, 'error', { message: await limitMessage(job.userId, tFor(job.locale)), code: 'limit' }, null);
    return;
  }
  await mark(job.gameId, ids, { ...clear, status: 'carried' });
  publish(job.gameId, 'inbox', { status: 'carried', ids: [...ids] }, null);
  // The next build: no screening (each message was screened when it arrived), no second charge; round 1 reads them.
  const next = await newJob(row);
  next.phase = 'running'; next.resolveScreened(true);
  next.provider = job.providerArg ? job.provider : providerKind(await providerName(next.pool)); next.providerArg = job.providerArg;
  next.carried = list.length; next.lead = [['carried', { n: list.length }]];
  next.waiting = list.map(e => ({ ...e, status: 'carried' }));
  job.next = next; jobs.set(job.gameId, next);
  next.emit('turn', {});
  start(next, { user: u, game: g, pro: job.pro, t: tFor(job.locale), provider: job.providerArg, carried: true });
}
/** Resolves with the result of the build (and of the builds it carries on into) once the game is idle. */
export function idle(target) {
  const job = typeof target === 'string' ? jobs.get(target) : target;
  if (!job) return Promise.resolve(null);
  return job.done.then(async r => {
    if (job.next) return idle(job.next);
    // Its last events (done looks up the turns left) have reached every subscriber of the game.
    for (const sub of [...(channels.get(job.gameId) || [])]) await delivered(sub);
    return r;
  });
}

// ---------------------------------------------------------------------------------------------------- cancel
/** Stop a build (job or game id). reason: timeout | deleted | banned | disabled | stopped. Providers stop at their next
 *  await; if one doesn't within LIMITS.backstopMs, the runner ends the build itself. 'deleted' also tells every
 *  viewer (gone) and closes their streams. -> true when a running build was told to stop. */
export function cancel(target, reason = 'stopped') {
  const job = typeof target === 'string' ? jobs.get(target) : target;
  const gameId = typeof target === 'string' ? target : job && job.gameId;
  let hit = false;
  if (job && !job.ended && !job.handedOff) {
    if (!job.ac.signal.aborted) job.ac.abort(reason);
    wake(job);
    if (!job.timers.backstop) job.timers.backstop = setTimeout(async () => await backstop(job), LIMITS.backstopMs);
    hit = true;
  }
  if (reason === 'deleted' && gameId) { publish(gameId, 'gone', {}, job); closeAll(gameId, { live: true }); }
  return hit;
}
async function backstop(job) {
  if (job.ended || job.handedOff) return;
  log('warn', 'builder turn ignored its stop: ended by the runner', { turn: job.id, reason: String(job.ac.signal.reason) });
  try { await endBuild(job, { usage: job.usage || {} }); } catch (e) {
    log('error', 'builder turn could not end cleanly', { turn: job.id, error: e.message });
    await ended(job, { ok: false, error: String(job.ac.signal.reason), turnsLeft: 0 });
  }
}

// ---------------------------------------------------------------------------------------------------- events
/** Does this event end the streaming text? Not the card's updates (stepinfo, eta), nor a follow-up arriving. */
const endsText = (name, d) => name !== 'text' && name !== 'stepinfo' && name !== 'eta' && !(name === 'inbox' && (d.status === 'waiting' || d.status === 'refused'));
function capture(job, name, data) {
  // The reply is saved in parts split where the page splits it (studio.js onEvent), so a reload shows what was seen:
  // text after a card starts a new part, and the sentence a follow-up interrupted ends first (below).
  if (name === 'text') { if (job.seg.events.length) flush(job); job.open = true; }
  else if (endsText(name, data)) { if (job.hold) flush(job); job.open = false; }
  if (name === 'text') job.seg.text += data.text || '';
  else if (name === 'error') job.seg.events.push(['error', { message: data.message }]);   // kept, so a redraw still says it
  else if (CARDS.has(name)) {
    job.seg.events.push([name, name === 'version' ? { ...data, preview: undefined } : data]);
    if (name === 'version') { job.versions++; if (!job.firstV) job.firstV = Math.max(1, Date.now() - job.t0); }
  }
  if (name === 'step') { const e = ['step', { ...data }]; job.stepAt.set(data.i, e); bufPush(job, e); }
  else if (name === 'stepinfo') {
    const e = job.stepAt.get(data.i);
    if (e) { const { i, ...f } = data; void i; Object.assign(e[1], f); const n = sizeOf(e); job.bytes += n - e[2]; e[2] = n; }
  } else if (name === 'text') bufText(job, data.text || '');
  else if (name === 'eta' || name === 'refused' || name === 'error') bufPush(job, [name, data]);
  else if (CARDS.has(name)) { const d = { ...data }; delete d.preview; bufPush(job, [name, d]); }
  trim(job);
}
const sizeOf = e => e[0].length + Buffer.byteLength(JSON.stringify(e[1]));
function bufPush(job, e) { e[2] = sizeOf(e); job.buf.push(e); job.bytes += e[2]; }
function bufText(job, s) {
  if (!s) return;
  const last = job.buf[job.buf.length - 1]; const n = Buffer.byteLength(s);
  if (last && last[0] === 'text') { last[1] = { text: last[1].text + s }; last[2] += n; } else job.buf.push(['text', { text: s }, n + 20]);
  job.bytes += n; job.textChars += s.length;
}
/** Bounded memory: the open text keeps its tail (with "…" in front); then the oldest text, then the oldest cards go.
 *  Step and eta entries are never dropped (the recorder caps steps at 80). */
function trim(job) {
  if (job.textChars > LIMITS.segTextMax + TEXT_SLACK) cutText(job, job.textChars - LIMITS.segTextMax);
  while ((job.buf.length > LIMITS.bufEntries || job.bytes > LIMITS.bufBytes) && dropOldest(job)) { /* keep dropping */ }
}
function cutText(job, n) {
  for (let k = 0; k < job.buf.length && n > 0;) {
    const e = job.buf[k];
    if (e[0] !== 'text') { k++; continue; }
    const s = e[1].text;
    if (s.length <= n + 1) { job.buf.splice(k, 1); job.bytes -= e[2]; job.textChars -= s.length; n -= s.length; continue; }
    let rest = s.slice(n + 1); if (/^[\udc00-\udfff]/.test(rest)) rest = rest.slice(1);   // never half a surrogate pair
    const kept = `…${rest}`; const size = Buffer.byteLength(kept) + 20;
    job.bytes += size - e[2]; job.textChars += kept.length - s.length; e[1] = { text: kept }; e[2] = size;
    n = 0;
  }
}
function dropOldest(job) {
  let k = job.buf.findIndex(e => e[0] === 'text');
  if (k < 0) k = job.buf.findIndex(e => e[0] !== 'step' && e[0] !== 'eta');
  if (k < 0) return false;
  const [e] = job.buf.splice(k, 1); job.bytes -= e[2]; if (e[0] === 'text') job.textChars -= e[1].text.length;
  return true;
}

/** One event for one viewer: version previews and turnsLeft are theirs (frame tokens are bound to the viewer). */
// 'version' (its preview link), 'done' (the turns left) and 'turn' (the build's messages) are looked up in the
// database for each subscriber.
const LOOKS_UP = new Set(['version', 'done', 'turn']);
async function tailorLater(name, data, sub, job) {
  if (name === 'version') {
    const v = await games.getVersion(data.id); const g = v && (await games.getGame(v.game_id));
    return { ...data, preview: v && g ? previewUrl(v, g, sub.userId, sub.locale) : undefined };
  }
  if (name === 'done') return { ...data, ...(await counter(sub.userId)) };
  if (name === 'turn') return await publicTurn(job, sub);
  return tailor(name, data, sub, job);
}
function tailor(name, data, sub, job) {
  if (name === 'inbox' && data.left !== undefined && !(job && sub.userId === job.userId)) return { ...data, left: 0 };
  if (name === 'step' && sub.compat) { const { at, ...rest } = data; void at; return rest; }
  return { ...data };
}
function publish(gameId, name, data, job = jobs.get(gameId)) {
  const subs = channels.get(gameId); if (!subs || !subs.size) return;
  for (const sub of [...subs]) {
    if (sub.compat && NOT_COMPAT.has(name)) continue;
    if (name === 'turn' && !job) continue;
    deliver(sub, name, data, job);
  }
}
/** One event to one subscriber, in order: one that needs a lookup (LOOKS_UP), and anything behind it, waits in the
 *  subscriber's queue; the rest goes at once (publish and attach stay sync: capture and the replay never split). */
function deliver(sub, name, data, job) {
  const send = d => { try { sub.send(name, d); } catch (e) { log('warn', 'builder subscriber failed', { error: e.message }); detach(sub); } };
  if (!LOOKS_UP.has(name) && !sub.queue) { send(tailor(name, data, sub, job)); return; }
  const q = (sub.queue || Promise.resolve()).then(() => tailorLater(name, data, sub, job)).then(send)
    .catch(e => log('warn', 'builder subscriber failed', { error: e && e.message }));
  sub.queue = q;
  q.then(() => { if (sub.queue === q) sub.queue = null; });
}
/** Close a game's subscribers (live streams; with live: false also the streamed POSTs of runTurn). */
function closeAll(gameId, { live = false } = {}) {
  const subs = channels.get(gameId); if (!subs) return;
  for (const sub of [...subs]) {
    if (live && sub.compat) continue;
    detach(sub);
    try { sub.close && sub.close(); } catch { /* already closed */ }
  }
}

/**
 * Subscribe to a game's builds. sub: { userId, locale, compat, send(name, data), close() }. A live subscriber gets, in
 * one synchronous run (so nothing is missed or sent twice): hello {now, turn}, the replay of the running build,
 * caughtup; then live events. It stays in the channel with or without a build, so the next build reaches it too.
 */
export async function attach(gameId, sub) {
  const job = jobs.get(gameId);
  if (!sub.compat) {
    sub.send('hello', { now: Date.now(), turn: job ? await publicTurn(job, sub) : null });
    if (job) for (const [n, d] of job.buf) if (!(job.hold && n === 'text')) deliver(sub, n, d, job);   // held: in hello
    deliver(sub, 'caughtup', {}, job);
  }
  let set = channels.get(gameId); if (!set) channels.set(gameId, (set = new Set()));
  set.add(sub); sub.gameId = gameId;
  return sub;
}
export function detach(sub) {
  const set = channels.get(sub.gameId); if (!set) return;
  set.delete(sub); if (!set.size) channels.delete(sub.gameId);
}
/** Resolves when every event queued for one subscriber (deliver: the ones that look something up) has been sent. */
export async function delivered(sub) { while (sub.queue) await sub.queue; }
/** runTurn's compat subscriber: a function that gets the build's events (no hello/caughtup/turn) until the game is idle. */
export async function attachFn(gameId, fn, { userId, locale = 'en' } = {}) {
  const job = jobs.get(gameId);
  const sub = { userId, locale, compat: true, send: (n, d) => fn(n, d), close: () => {} };
  if (!job) return sub;
  await attach(gameId, sub);
  idle(job).then(() => detach(sub));
  return sub;
}

/** The running build as one viewer sees it (hello, turn, the Studio state). viewer: a subscriber or a user. */
export async function publicTurn(target, viewer = null) {
  const job = typeof target === 'string' ? jobs.get(target) : target;
  if (!job) return null;
  const vid = viewer && (viewer.userId || viewer.id);
  const mine = !!vid && vid === job.userId;
  let entries = (await loadChat(job.gameId)).messages.filter(m => m.turn === job.id);
  if (job.phase === 'screening' && !entries.some(m => m.role === 'user')) {
    const uploads = (await Promise.all((job.request.uploadIds || []).map(getUpload))).filter(Boolean).map(u => ({ id: u.id, name: u.name, kind: u.kind, mime: u.mime }));
    entries = [{ role: 'user', text: job.request.text || '', at: job.createdAt, uploads, turn: job.id }, ...entries];
  }
  if (job.hold) {
    // The sentence a follow-up came in the middle of is still streaming: it goes above that message (open: the page
    // streams on into it), and attach() leaves its text out of the replay.
    const k = entries.findIndex(m => m.id === job.hold);
    const text = job.buf.filter(e => e[0] === 'text').map(e => e[1].text).join('');
    entries.splice(k < 0 ? entries.length : k, 0, { role: 'assistant', text, at: Date.now(), events: [], part: true, open: true, turn: job.id });
  }
  return {
    id: job.id, attempt: job.attempt, chain: job.chain, carried: job.carried || 0, provider: job.provider, mine, cid: job.cid,
    elapsed: Date.now() - job.t0, entries, waiting: job.waiting.length, left: mine ? Math.max(0, LIMITS.maxFollowUps - job.fu.accepted) : 0,
  };
}
/** The game's last finished build: { id, end, refunded, cid, cont, putBack? }. putBack (the owner only): the text of a
 *  message that was never screened because the server kept stopping, until their next build starts. */
export async function lastTurn(gameId, viewer = null) {
  const r = await turns.lastEnded(gameId); if (!r) return null;
  const vid = viewer && (viewer.userId || viewer.id); const g = await games.getGame(gameId);
  const out = { id: r.id, end: r.end_reason, refunded: !!r.refunded, cid: r.request.cid || null, cont: !!r.can_continue && !!r.request.text };
  if (r.started_at == null && r.status === 'failed' && r.end_reason === 'restart' && r.request.text && g && vid === g.owner_id
    && !jobs.has(gameId) && !(await turns.hasNewer(gameId, r))) out.putBack = r.request.text;
  return out;
}

// ---------------------------------------------------------------------------------------------------- shutdown
/** At SIGTERM: refuse new builds; streams of games with no running build are told to come back and closed (so the
 *  server can close); viewers of running builds stay, so a build that finishes inside the grace is seen live. */
export function drain() {
  life.draining = true;
  for (const gameId of [...channels.keys()]) if (!jobs.has(gameId)) { publish(gameId, 'restart', { retryMs: 5000, resume: false }, null); closeAll(gameId); }
}
/** A few seconds before the grace ends: save every running build for the next boot. Synchronous (better-sqlite3), so
 *  it is done before the database closes. -> the number of builds handed off. */
export async function handOff() {
  const list = [...jobs.values()];
  for (const job of list) {
    job.handedOff = true; clearTimers(job);
    const resume = job.phase === 'screening' ? job.attempt < 1 : job.attempt < 2;
    try {
      // Still screening: the row stays queued and the next boot screens it again. Otherwise the reply so far (with the
      // Builder's state, so the resumed attempt remembers its questions and choices) goes into the transcript.
      if (job.phase !== 'screening') {
        const usage = job.usage || {}; const name = job.ctx && job.ctx.name;
        const rec = job.steps.record({ p: providerKind(name), ti: usage.tokensIn || 0, to: usage.tokensOut || 0, end: 'restart' });
        const text = job.seg.text.trim();
        const state = job.state ? { ...job.state } : undefined; if (state) delete state.scanFails;
        const entries = text || job.seg.events.length ? [{ role: 'assistant', text, at: Date.now(), events: [...job.lead, ...job.seg.events, ...(rec ? [['steps', rec]] : [])], turn: job.id, interrupted: true }] : [];
        await job.saved;
        if (entries.length || state) await appendChat(job.gameId, job.userId, entries, { ...(state ? { state } : {}), before: job.hold });
        await turns.interrupt(job.id, { durationMs: Date.now() - job.t0, modelCalls: rec ? rec.r : 0, versions: (await turns.versionsSince(job.gameId, job.base)).length });
      }
    } catch (e) { log('error', 'builder hand-off failed', { turn: job.id, error: e.message }); }
    // Free for the next instance at once (its sweep, or the next boot), not after the lease runs out.
    try { await lease.handOff('builder_turns', [job.id]); } catch { /* the database is closing */ }
    job.ac.abort('restart');
    if (jobs.get(job.gameId) === job) jobs.delete(job.gameId);
    job.resolveScreened(false); wake(job);
    publish(job.gameId, 'restart', { retryMs: 5000, resume }, job);
    closeAll(job.gameId);
    let left = 0; try { left = await turnsLeft(job.userId); } catch { /* database closing */ }
    job.resolveDone({ ok: false, error: 'restart', turnsLeft: left });
  }
  return list.length;
}

// ---------------------------------------------------------------------------------------------------- boot recovery
/**
 * At boot, before listen (and on Postgres every 15 s, server/db/lease.js startLeases): every unfinished row this
 * instance may take (lease.take: on SQLite every one, the stopped process's; on Postgres one with no live lease of
 * another instance) is taken. A queued row (never charged) is screened again, once; a running or interrupted row is
 * carried on once, within 6 hours, on the same kind of Builder. Otherwise it stops: the turn is given back when
 * nothing was saved, and the chat offers "Carry on building".
 */
export async function recover() {
  const out = { resumed: 0, rerun: 0, stopped: 0, cancelled: 0 };
  for (const row of await turns.live()) {
    try {
      if (jobs.has(row.game_id) || carrying.has(row.game_id)) continue;
      if (!(await lease.take('builder_turns', row.id, { where: "status IN ('queued','running','interrupted')" }))) continue;
      if (row.status === 'queued') {
        if (row.attempt >= 1) { await giveUpQueued(row); out.stopped++; continue; }   // a second boot found it queued
        await turns.bump(row.id);                                                    // counted before it runs
        if (await runQueued({ ...row, attempt: row.attempt + 1 })) out.rerun++; else out.cancelled++;
        continue;
      }
      const g = await games.getGame(row.game_id), u = await getUser(row.user_id);
      const why = !g || g.status === 'deleted' ? 'deleted' : !u || u.banned ? 'banned' : !u.builder_enabled ? 'disabled'
        : row.attempt >= 2 ? 'restart'                                          // carried on once already
        : Date.now() - row.created_at > LIMITS.resumeWithinMs ? 'restart'
        : row.provider === 'ai' && (await providerName(poolOf(row.charged_to))) !== 'claude' ? 'ai'          // the AI is resting or its key is gone
        : null;
      if (why) { await stopRow(row, why); out[why === 'restart' || why === 'ai' ? 'stopped' : 'cancelled']++; } else { await resume(row, g, u); out.resumed++; }
    } catch (e) {
      log('error', 'builder recover failed', { turn: row.id, error: e.message });
      // Never leave a row unfinished with no job: the game would look busy for ever.
      if (!jobs.has(row.game_id)) try { await turns.finish(row.id, { status: 'failed', end: 'error' }); } catch { /* the database is gone */ }
    }
  }
  if (out.resumed + out.rerun + out.stopped + out.cancelled) log('info', 'recovered Builder turns', out);
  return out;
}
async function runQueued(row) {
  const g = await games.getGame(row.game_id), u = await getUser(row.user_id);
  const why = !g || g.status === 'deleted' ? 'deleted' : !u || u.banned ? 'banned' : !u.builder_enabled ? 'disabled' : null;
  if (why) { await turns.finish(row.id, { status: 'cancelled', end: why }); await dropUnread(row); return false; }   // never charged: nothing to give back
  const job = await newJob(row);
  // Follow-ups stored while it was screening wait again (read in round 1, or carried on if it is refused now).
  job.waiting = (await followUpsOf(row)).map(m => ({ ...m, status: 'waiting' }));
  job.fu.accepted = job.waiting.length;
  jobs.set(row.game_id, job);
  job.emit('turn', {});
  const wanted = (await Promise.all((row.request.uploadIds || []).map(getUpload))).filter(x => x && x.game_id === row.game_id && !x.used_at);
  const orig = row.request.continueOf ? await turns.get(row.request.continueOf) : null;
  start(job, { user: u, game: g, text: row.request.text || '', pro: !!row.pro, wanted, t: tFor(row.locale), continueOf: orig, plan: normalisePlan(row.request.plan) });
  return true;
}
async function giveUpQueued(row) {
  // Never screened, so never written as a user entry: the owner gets "Put it back in the box" (lastTurn.putBack).
  await turns.finish(row.id, { status: 'failed', end: 'restart' });
  await appendChat(row.game_id, row.user_id, [{ role: 'assistant', text: '', at: Date.now(), events: [['stopped', { why: 'restart' }]], turn: row.id }]);
  await dropUnread(row);
}
async function stopRow(row, why) {
  const versions = (await turns.versionsSince(row.game_id, row.base_version)).length;
  const cancelled = why === 'deleted' || why === 'banned' || why === 'disabled';
  const status = cancelled ? 'cancelled' : 'failed', end = cancelled ? why : 'restart';
  await turns.finish(row.id, { status, end, versions, durationMs: row.duration_ms || 0, canContinue: !cancelled && !!row.request.text });
  if (!cancelled) await appendChat(row.game_id, row.user_id, [{ role: 'assistant', text: '', at: Date.now(), events: [['stopped', { why }]], turn: row.id }]);
  if (refundable(status, end, versions)) await turns.refund(row.id);
  await dropUnread(row);
}
/** A build that won't run again: its follow-ups not read yet are dropped (stopped), never left waiting. */
async function dropUnread(row) {
  const unread = (await followUpsOf(row)).filter(m => m.status !== 'read');
  if (unread.length) await mark(row.game_id, new Set(unread.map(m => m.id)), { status: 'dropped', why: 'stopped', round: undefined, readTurn: undefined, by: undefined });
}
/** The follow-ups a build carries (a follow-on build's carried messages first), then every follow-up sent during it or
 *  handed to it that is read, being read or waiting, in transcript order, without duplicates. */
async function followUpsOf(row) {
  const msgs = (await loadChat(row.game_id)).messages.filter(m => m.followUp && !m.refused && m.id);
  const out = [], seen = new Set();
  const add = m => { if (m && !seen.has(m.id)) { seen.add(m.id); out.push(m); } };
  for (const id of row.request.followUpIds || []) add(msgs.find(m => m.id === id && m.status !== 'dropped'));
  for (const m of msgs) if ((m.readTurn === row.id || m.turn === row.id) && ['read', 'reading', 'waiting'].includes(m.status)) add(m);
  return out;
}
async function resume(row, g, u) {
  const name = await providerName(poolOf(row.charged_to));
  await turns.resumeRow(row.id, providerKind(name));                              // the attempt is counted first
  const job = await newJob(row, { attempt: row.attempt + 1 });
  job.provider = providerKind(name); job.phase = 'running'; job.resolveScreened(true);
  jobs.set(row.game_id, job);
  job.emit('turn', {});
  const cur = await turns.newestVersion(row.game_id);
  job.steps.start('resume', cur ? { v: cur } : {});
  job.lead = [['resumed', cur ? { v: cur } : {}]];
  // Its follow-ups are read again in round 1 (the model's answer to them was cut off with the rest); the ones it
  // accepted still count against its cap.
  job.waiting = (await followUpsOf(row)).map(m => ({ ...m }));
  job.fu.accepted = (await loadChat(row.game_id)).messages.filter(m => m.followUp && !m.refused && m.turn === row.id).length;
  job.carried = row.chain ? (row.request.followUpIds || []).length : 0;
  const orig = row.request.continueOf ? await turns.get(row.request.continueOf) : null;
  start(job, {
    user: u, game: g, text: row.request.text || '', pro: !!row.pro, t: tFor(row.locale), plan: normalisePlan(row.request.plan),
    uploads: (await Promise.all((row.request.uploadIds || []).map(getUpload))).filter(x => x && x.game_id === row.game_id),
    resume: { versions: await turns.versionsSince(row.game_id, row.base_version), ...(orig && orig.request.text ? { original: orig.request.text, cont: true } : {}) },
    maxRounds: Math.max(LIMITS.maxRoundsOnResume, maxStepsFor(await trustedMaker(u)) - (row.model_calls || 0)),
  });
}

// ---------------------------------------------------------------------------------------------------- setup
let started = false;
/** Registers the retention job (call before services/jobs.startJobs). */
export function startRunner() {
  if (started) return; started = true;
  lease.keep('builder_turns', () => [...jobs.values()].map(j => j.id));
  register('builder-turns-retention', 6 * 3600e3, async () => await turns.forget());
}
/** Tests: forget every job, stream and setting. */
export function _reset() {
  for (const job of jobs.values()) { clearTimers(job); job.handedOff = true; if (!job.ac.signal.aborted) job.ac.abort('stopped'); job.resolveScreened(false); job.resolveDone(null); }
  jobs.clear(); starting.clear(); carrying.clear(); channels.clear(); life.draining = false; _hooks.beforeCarry = null;
  Object.assign(LIMITS, DEFAULT_LIMITS);
}
