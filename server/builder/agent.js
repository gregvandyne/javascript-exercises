// One Builder build: screening -> turn limit (charge + the user's message saved + row running, in one transaction) ->
// provider agent loop (Claude or mock) -> final reply saved. It runs inside a runner Job (runner.js), apart from any
// HTTP request, so closing the page or signing out never stops it.
// Events (job.emit, see runner.js): text, ask, version, meta, notes, refused, step, stepinfo, playtest, error, done,
// plus turn (a build started), inbox (follow-ups: waiting, refused, reading, read, carried, dropped), eta (the time
// estimate: start, then tail at the first version and msg when a follow-up is read; eta.js) and restart (the server is
// restarting); step/stepinfo are the live build steps (steps.js), and 'done' carries their compact record when the
// build got past screening.
import * as games from '../services/games.js';
import { audit, today, txa } from '../db.js';
import { config } from '../config.js';
import { screenInput } from './screen.js';
import { takeTurn, turnsLeft, allowanceFor, limitMessage, trustedMaker, turnCapMs } from './usage.js';
import { loadChat, appendChat } from './chat.js';
import { toolbox } from './tools.js';
import { takeForTurn } from './uploads.js';
import * as mock from './mock.js';
import * as claude from './claude.js';
import { resting } from './anthropic.js';
import { tEn } from '../i18n/index.js';
import * as turns from './turns.js';
import * as eta from './eta.js';
import * as runner from './runner.js';
import * as autotest from './autotest.js';
import { log } from '../services/log.js';
export { isBusy, busyCount } from './runner.js';

export const MAX_INPUT = 2000;
/** Which provider runs the Builder: Claude when a key is set, the mock otherwise (BRB_BUILDER_PROVIDER=mock forces the mock).
 *  pool: the AI money pool that pays the message ('free', or 'paid' for a family's extra messages). */
export async function providerName(pool = 'free') {
  if (process.env.BRB_BUILDER_PROVIDER === 'mock' || !config.anthropicKey) return 'mock';
  if (await resting(pool)) return 'mock';   // that pool's AI budget is spent for today or this month
  return 'claude';
}
/** What a provider is, for rows, records and the page: 'ai' or 'blocks' (never a model id). */
export function providerKind(name) { return name === 'claude' ? 'ai' : 'blocks'; }
const PROVIDERS = { mock, claude };
/** Tests: an extra provider (e.g. one that waits for the test before it goes on). */
export function registerProvider(name, impl) { PROVIDERS[name] = impl; }
/** Tests may replace the screening (e.g. to make it slow). */
export const hooks = { screen: (text, opts) => screenInput(text, opts) };

const STATUS = { ok: 'done', refused: 'done', limit: 'done', error: 'failed', timeout: 'failed', restart: 'failed', deleted: 'cancelled', banned: 'cancelled', disabled: 'cancelled', stopped: 'cancelled' };
export function statusOf(end) { return STATUS[end] || 'failed'; }
/** The refund rule: a build that ended badly for a server-side reason without saving a version gives its turn back
 *  (not for a ban, nor for an outside stop). */
export function refundable(status, end, versions) { return (status === 'failed' || status === 'cancelled') && end !== 'banned' && end !== 'stopped' && versions === 0; }
const uploadMeta = u => ({ id: u.id, name: u.name, kind: u.kind, mime: u.mime });

/**
 * Run one build inside its Job. opts: { user, game, text, pro, wanted (upload rows), t, prescreened?, resume?, uploads?,
 * continueOf? (the row of the build being carried on), provider?, maxRounds?, carried?, plan? }.
 * plan: the setup steps' choices (builder/plan.js), already checked; text is then the plan's own sentence. It is screened
 * exactly like a typed message (below), saved on the builder's message, and handed to the provider beside the words.
 * resume: { versions, original?, cont? } for an attempt carried on after a restart (no screening, no charge, no user
 * entry). carried: a follow-on build started by follow-ups that arrived too late for the build before (already screened
 * and charged by the runner; they wait in job.waiting). t: the builder's language. Never throws for model errors (they
 * are streamed as 'error').
 */
export async function executeTurn(job, { user, game, text = '', pro = false, wanted = [], t = tEn, prescreened = null, resume = null, uploads = [], continueOf = null, provider = null, maxRounds = null, carried = false, plan = null }) {
  const locale = t.locale || 'en';
  const emit = job.emit, steps = job.steps;
  job.ctx = { user, t, pro: !!pro, name: null };
  // Chosen after screening (the classifier can spend the last of the AI budget), and recorded on the row as it runs.
  // A resumed or carried build was charged already: its own pool (job.pool, from the row's charged_to) picks the provider,
  // not what the allowance says now (the carried message may have used the family's last extra).
  let name = provider || (await providerName((resume || carried) && job.pool ? job.pool : (await allowanceFor(user)).pool));
  if (!resume && !carried) {
    // 1. Screening, before any model sees the message.
    let s = prescreened;
    if (text && !s) { steps.start('screen'); s = await hooks.screen(text, { t }); }
    if (job.handedOff || job.ended) return;              // handed off while screening: the row stays queued
    if (job.ac.signal.aborted) return await endUncharged(job, String(job.ac.signal.reason));
    if (s && !s.ok) {
      await audit(user.id, 'builder.refused', game.id, { category: s.category, by: s.by, text: text.slice(0, 300) });
      emit('refused', { message: s.message, suggestion: s.suggestion, chips: s.chips, category: s.category });
      await appendChat(game.id, user.id, [
        { role: 'user', text, at: Date.now(), refused: true, turn: job.id },
        { role: 'assistant', text: `${s.message} ${s.suggestion}`, at: Date.now(), refused: true, events: s.chips.length ? [['ask', { question: t('builder.refusals.tryThese'), options: s.chips }]] : [], turn: job.id },
      ]);
      return await endUncharged(job, 'refused', { refused: s.category });
    }
    // 2. The daily turn limit. Charge, save the message and mark the build running in one transaction: from here the
    //    message is durable (a restart carries the build on).
    name = provider || (await providerName((await allowanceFor(user)).pool)); const day = today();
    const taken = await txa(async () => {
      const charge = await takeTurn(user, day, { pro: !!pro, turnId: job.id });
      if (!charge) return null;
      if (!provider) name = await providerName(charge.pool);   // the pool that pays this very message
      const ups = await takeForTurn(game.id, wanted.map(u => u.id));
      await appendChat(game.id, user.id, [{ role: 'user', text, at: Date.now(), uploads: ups.map(uploadMeta), turn: job.id, ...(plan ? { plan } : {}) }]);
      job.base = await turns.newestVersion(game.id);
      await turns.markRunning(job.id, { chargedDay: day, provider: providerKind(name), attempt: 1, baseVersion: job.base, chargedTo: charge.source, weight: charge.weight });
      job.pool = charge.pool;
      return ups;
    });
    if (!taken) {
      emit('error', { message: await limitMessage(user, t), code: 'limit' });
      return await endUncharged(job, 'limit');
    }
    uploads = taken; job.attempt = 1; job.phase = 'running'; job.resolveScreened(true);
    // A follow-up already on its way (it waited for this screening) is stored first, so round 1 reads it.
    if (job.inflight) { await job.accepting; if (job.handedOff || job.ended) return; }
  }

  // 3. The agent loop. History is every transcript entry that is not this build's own (runner.historyFor).
  job.ctx.name = name; job.provider = providerKind(name);
  const chat = await loadChat(game.id);
  const history = runner.historyFor(job, chat.messages);
  const state = { ...chat.state, scanFails: 0 }; job.state = state;
  // The builder's own words for this game (every message so far and this one): the style check never undoes what they asked for.
  const requests = [...chat.messages.filter(m => m && m.role === 'user' && typeof m.text === 'string').map(m => m.text), text, ...job.waiting.map(e => e.text)].filter(Boolean).slice(-40);
  // Where the build's time goes (logged at its end, endBuild): model rounds and their time, playtests, playthroughs, fix rounds.
  const perf = job.perf = { rounds: 0, modelMs: 0, tests: 0, testMs: 0, plays: 0, playMs: 0, fixes: 0 };
  // A build from the Oomba chat (request.one, or a chat plan): all its saves are one version (tools.js), so the teacher's
  // card counts one version per build (docs/decisions.md "Builder in the chat and Studio: audit 5 fixes").
  const one = !!((job.request && job.request.one) || (plan && plan.chat));
  const tb = await toolbox({ user, gameId: game.id, emit, state, locale, steps, signal: job.ac.signal, requests, plan, one, base: job.base, perf });
  // The time estimate, once the build is charged and before the provider starts (a follow-on build's words are its
  // carried messages). Resumed attempts get a fresh one from now.
  const words = text || job.waiting.map(e => e.text).join('\n');
  job.est = await eta.estimate(eta.predict({ provider: name, pro, cur: await tb.current(), state, text: words }), { capMs: await turnCapMs(user) });
  if (job.est) emit('eta', { ...job.est.start, el: Date.now() - job.t0 });
  // A chat build of a classroom activity: the canvas starter is its draft from the start (tools.js seedCanvas).
  if (plan) { try { await tb.seedCanvas(); } catch { /* the model starts it itself */ } }
  if (job.handedOff || job.ended) return;
  // A Continue carries on an earlier build that stopped: the provider gets what it saved and its message.
  const carry = resume || (continueOf ? { versions: await turns.versionsSince(game.id, continueOf.base_version), original: continueOf.request.text, cont: true } : null);
  let usage = { tokensIn: 0, tokensOut: 0, model: name };
  job.usage = usage;
  // Each model call's cost (US dollars) goes on the row as soon as it is paid (turns.addCost), so a crash, a hand-off
  // or a call that finishes after the backstop closed the build loses nothing. A resumed attempt pays from the pool
  // its message was charged to (only 'free' exists today).
  job.pool = job.pool || (await allowanceFor(user)).pool;
  try {
    usage = { ...usage, ...(await PROVIDERS[name].run({
      user, game, text, pro: !!pro, history, uploads, state, tools: tb, emit, steps, signal: job.ac.signal, locale, t, turn: job.id,
      between: (round, o) => runner.between(job, round, o), settle: async () => await runner.settle(job), pending: async () => { await runner.caughtUp(job); return job.waiting.length; },   // one being stored counts
      pool: job.pool, cost: async usd => { try { await turns.addCost(job.id, usd); } catch { /* the database is closing */ } },
      resume: carry, maxRounds, trusted: await trustedMaker(user), plan,
      // the automatic playtest's fix rounds (autotest.js), and when the build's time cap ends it
      autoFixes: await autotest.fixRounds(user), deadline: job.t0 + (await turnCapMs(user)), perf,
    })) };
  } catch (e) {
    // An abort (time cap, delete, ban, hand-off) is not the Builder getting muddled.
    if (!job.ac.signal.aborted) emit('error', { message: t('builder.errors.muddled') });
    usage.error = e.message || String(e);
  }
  job.usage = usage;
  if (job.handedOff || job.ended) return;                // handed off, or already ended by the backstop
  // A setup plan with 2D art whose build saved nothing (the model refused or failed every time, or the time ran out):
  // the server starts the game itself with the characters they picked (tools.js planFallback), so a child never ends
  // up with no game. Not after a stop, a delete or a ban.
  const why = job.ac.signal.aborted ? String(job.ac.signal.reason) : '';
  // A chat build's starter the Builder never changed (tools.js draft): saved now, as it always was.
  if (plan && plan.chat && (!why || why === 'timeout') && !(await turns.versionsSince(game.id, job.base)).length) { try { await tb.flushDraft(); } catch { /* nothing saved */ } }
  if (plan && (!why || why === 'timeout') && !(await turns.versionsSince(game.id, job.base)).length) {
    let r = null; try { r = await tb.planFallback(); } catch { r = null; }
    if (job.handedOff || job.ended) return;
    if (r && r.ok) emit('text', { text: `${job.seg.text.trim() ? '\n\n' : ''}${t('builder.planStarted')}` });
  }
  await endBuild(job, { usage });
}

/** A build that ended before it was charged (refused, no turns left, stopped while screening): no transcript reply. */
async function endUncharged(job, end, extra = {}) {
  if (job.ended || job.handedOff) return;
  job.end = end;
  await turns.finish(job.id, { status: statusOf(end), end, durationMs: Date.now() - job.t0 });
  const left = await turnsLeft(job.userId);
  job.emit('done', { turnsLeft: left });
  await runner.ended(job, { ok: false, ...(extra.refused ? { refused: extra.refused } : { error: end }), turnsLeft: left });
}

/**
 * The single end of a charged build (executeTurn, or the runner's backstop when a provider ignores its stop):
 * the final reply (with the steps record and the Builder state), the row, the refund rule, 'done', then runner.ended.
 * A second call, or a call after the hand-off, does nothing.
 */
export async function endBuild(job, { usage = job.usage || {} } = {}) {
  if (job.ended || job.handedOff) return;
  const reason = job.ac.signal.aborted ? String(job.ac.signal.reason) : null;
  if (job.phase === 'screening') return await endUncharged(job, STATUS[reason] ? reason : usage.error ? 'error' : 'stopped');
  const { t = tEn, pro = false, name = null } = job.ctx || {};
  const end = reason ? (STATUS[reason] ? reason : 'stopped') : usage.error ? 'error' : 'ok';
  const versions = (await turns.versionsSince(job.gameId, job.base)).length;
  if (end === 'timeout') job.emit('text', { text: `${job.seg.text.trim() ? '\n\n' : ''}${t(versions ? 'builder.turnTimeout' : 'builder.turnTimeoutNothing')}` });
  if (end === 'disabled') job.emit('error', { message: t('builder.errors.disabled') });
  const state = job.state; if (state) delete state.scanFails;
  // The steps record (keys, numbers and the AI's short plan; no text) goes last, so a reload shows the same summary.
  const rec = job.steps.record({ p: providerKind(name), ti: usage.tokensIn || 0, to: usage.tokensOut || 0, end, fu: job.read });
  const events = [...job.lead, ...job.seg.events, ...(rec ? [['steps', rec]] : [])];
  const last = [{ role: 'assistant', text: job.seg.text.trim(), at: Date.now(), events, model: usage.model || name, pro: !!pro, turn: job.id, ...(job.attempt > 1 ? { resumed: true } : {}) }];
  const lastOpts = { ...(state ? { state } : {}), tokensIn: usage.tokensIn || 0, tokensOut: usage.tokensOut || 0, before: job.hold };   // above a follow-up that came mid-sentence
  job.seg = { text: '', events: [] }; job.lead = []; job.hold = null;   // written: nothing of it may be written again
  await job.saved;   // the reply's earlier parts (flush) are saved first, in order
  await appendChat(job.gameId, job.userId, last, lastOpts);
  const status = statusOf(end); job.end = end; const durationMs = Date.now() - job.t0;
  await turns.finish(job.id, { status, end, versions, modelCalls: rec ? rec.r : 0, tokensIn: usage.tokensIn || 0, tokensOut: usage.tokensOut || 0, durationMs, canContinue: end === 'timeout' && !!job.request.text });
  await eta.finish({ id: job.id, est: job.est, versions, base: job.base, firstVersionMs: job.firstV, followups: job.read, end, attempt: job.attempt, chain: job.chain, durationMs, capMs: await turnCapMs(job.userId) });
  const refunded = refundable(status, end, versions) && (await turns.refund(job.id));
  // One line per build with where its time went (numbers only: no words, no code, no names), so a slow build can be
  // read from the logs (docs/decisions.md "Builder: audit 5 fixes": the logs had only the job's total).
  if (job.perf) log('info', 'builder build ended', { turn: job.id, game: job.gameId, end, ms: durationMs, firstV: job.firstV || 0, versions, ...job.perf, otherMs: Math.max(0, durationMs - job.perf.modelMs - job.perf.testMs - job.perf.playMs), canvas: !!(state && state.canvas) });
  const left = await turnsLeft(job.userId);
  job.emit('done', { turnsLeft: left, ...(rec ? { steps: rec } : {}), ...(refunded ? { refunded: true } : {}), end });
  await runner.ended(job, { ok: end === 'ok', ...(end === 'ok' ? {} : { error: end === 'error' ? usage.error : end }), turnsLeft: left });
}

/**
 * Run one build and wait for it: the streamed POST of pages loaded before builds ran on their own, and unit tests.
 * opts: { user, gameId, text, pro, uploadIds, emit, signal, provider, t, cid?, continueOf? }. emit gets every event of
 * the build (no hello/caughtup/turn) until the game is idle. A game that is already building answers
 * builder.errors.busy, exactly as before. Resolves to { ok, refused?, error?, turnsLeft }.
 */
export async function runTurn({ user, gameId, text = '', pro = false, uploadIds = [], emit = () => {}, signal = null, provider = null, t = tEn, cid = null, continueOf = null }) {
  const game = await games.getGame(gameId);
  if (!game) { emit('error', { message: t('game.api.notFound') }); return { ok: false, error: 'not_found' }; }
  const r = await runner.submit({ user, game, text, pro, uploadIds, cid, continueOf, t, provider, compat: true });
  if (!r.job) {
    if (r.body && r.body.error) emit('error', { message: r.body.error });
    const left = await turnsLeft(user.id); emit('done', { turnsLeft: left });
    return { ok: false, error: r.code, turnsLeft: left };
  }
  if (signal) {
    if (signal.aborted) runner.cancel(r.job, 'stopped');
    else signal.addEventListener('abort', () => runner.cancel(r.job, 'stopped'), { once: true });
  }
  const sub = await runner.attachFn(gameId, emit, { userId: user.id, locale: t.locale || 'en' });
  const out = await runner.idle(r.job);
  await runner.delivered(sub);   // the last events (done looks up the turns left) reach emit before runTurn returns
  return out;
}
