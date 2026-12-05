// AI spending cap. Every Claude API call records what it cost (from the response's usage), and once today's or this
// month's total reaches the limit the site stops calling Claude until the day/month rolls over:
//   - the Builder switches to the offline mock builder and says it is resting,
//   - picture uploads are refused (they can't be safety-checked without the model),
//   - the Builder chat classifier steps aside (the word filters still run, like when no key is set),
//   - public game reviews wait for a human.
// Limits: AI_DAILY_BUDGET_USD (default 5) and AI_MONTHLY_BUDGET_USD (default 150). Days and months are UTC.
// This is the site's own guard; also set a spend limit in the Anthropic Console as the hard backstop.
// Two money pools (docs/decisions.md "Paid plans" §3.3): 'free' (everything above, and free Builder messages) and 'paid'
// (family extra messages, with its own computed monthly ceiling), so the free pool resting never stops someone who
// paid. A site-wide hard ceiling (AI_HARD_MONTHLY_USD) stops both.
import { today, q } from '../db.js';
import { config } from '../config.js';

// US dollars per million tokens (Anthropic API list prices). Cache writes (5-minute TTL) bill at 1.25x input.
export const PRICES = {
  'claude-haiku-5-5': { input: 0.10, output: 0.50, cacheRead: 0.01 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.20 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.20 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.20 },
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.50 },
  'claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.50 },
  'claude-fable-5-1': { input: 10, output: 50, cacheRead: 0.25 },
};
// A model we don't know (e.g. a fallback) is priced like the most expensive one, so the cap errs on the safe side.
const UNKNOWN = { input: 10, output: 50, cacheRead: 1 };

/** One web search (the Builder's server tool): $10 per 1,000, on top of the tokens its results add. */
export const WEB_SEARCH_USD = 0.01;
/** Dollars for one response's usage block (web searches included). */
export function costOf(model, usage = {}) {
  const p = PRICES[String(model || '').replace(/-\d{8}$/, '')] || UNKNOWN;
  const u = usage || {};
  const usd = ((u.input_tokens || 0) * p.input
    + (u.cache_creation_input_tokens || 0) * p.input * 1.25
    + (u.cache_read_input_tokens || 0) * p.cacheRead
    + (u.output_tokens || 0) * p.output) / 1e6
    + ((u.server_tool_use && u.server_tool_use.web_search_requests) || 0) * WEB_SEARCH_USD;
  return Number.isFinite(usd) ? usd : 0;
}

// Picture models (the book maker's pictures, services/storybook-draw.js): US dollars per picture made (output) and per
// million input tokens (the prompt and the reference pictures). Gemini 3.1 Flash Image at 1K: 1,120 output tokens at
// $60 per million, about $0.067 a picture (Google's Gemini API price list; third-party lists round it to $0.07).
export const IMAGE_PRICES = {
  'gemini-3.1-flash-image': { image: 0.067, input: 0.5 },
  'gemini-3.1-flash-image-preview': { image: 0.067, input: 0.5 },
};
// A picture model we don't know is priced high, so the cap errs on the safe side.
const UNKNOWN_IMAGE = { image: 0.15, input: 2 };
/** Dollars for one picture call: usage is Google's usageMetadata (promptTokenCount); images: pictures that came back
 *  (a refused call still pays for its input). */
export function imageCostOf(model, usage = {}, images = 1) {
  const p = IMAGE_PRICES[String(model || '')] || UNKNOWN_IMAGE;
  const usd = ((usage && usage.promptTokenCount) || 0) * p.input / 1e6 + Math.max(0, images) * p.image;
  return Number.isFinite(usd) ? usd : 0;
}
/** Record one picture call (labelled image:<model> on the admin stats page). Returns the cost. */
export const recordImage = async (model, usage, images = 1) => await recordSpend(`image:${String(model || 'unknown').slice(0, 50)}`, imageCostOf(model, usage, images));

export const POOLS = ['free', 'paid'];
/** Record one API response. model: the model that served it (res.model) or the one requested. pool: the money pool
 *  that pays ('free' for everything today; paid plans add 'paid'). Returns the cost. */
export async function recordUsage(model, usage, day = today(), pool = 'free') {
  const usd = costOf(model, usage);
  await q.run('INSERT INTO ai_spend(day, usd, calls) VALUES (?,?,1) ON CONFLICT(day) DO UPDATE SET usd=ai_spend.usd+excluded.usd, calls=ai_spend.calls+1', day, usd);
  await q.run('INSERT INTO ai_spend_pool(day, pool, usd, calls) VALUES (?,?,?,1) ON CONFLICT(day, pool) DO UPDATE SET usd=ai_spend_pool.usd+excluded.usd, calls=ai_spend_pool.calls+1',
    day, POOLS.includes(pool) ? pool : 'free', usd);
  // Token counts per model, for the admin stats page.
  const u = usage || {}, m = String(model || 'unknown').replace(/-\d{8}$/, '').slice(0, 60);
  await q.run(`INSERT INTO ai_usage(day, model, calls, input, output, cache_read, cache_write, usd) VALUES (?,?,1,?,?,?,?,?)
    ON CONFLICT(day, model) DO UPDATE SET calls=ai_usage.calls+1, input=ai_usage.input+excluded.input, output=ai_usage.output+excluded.output,
    cache_read=ai_usage.cache_read+excluded.cache_read, cache_write=ai_usage.cache_write+excluded.cache_write, usd=ai_usage.usd+excluded.usd`,
  day, m, u.input_tokens || 0, u.output_tokens || 0, u.cache_read_input_tokens || 0, u.cache_creation_input_tokens || 0, usd);
  return usd;
}

/** Record spend that has no token usage (speech to text): label names it on the admin stats page (e.g. 'stt:openai'). */
export async function recordSpend(label, usd, pool = 'free', day = today()) {
  const v = Number.isFinite(+usd) && +usd > 0 ? +usd : 0;
  await q.run('INSERT INTO ai_spend(day, usd, calls) VALUES (?,?,1) ON CONFLICT(day) DO UPDATE SET usd=ai_spend.usd+excluded.usd, calls=ai_spend.calls+1', day, v);
  await q.run('INSERT INTO ai_spend_pool(day, pool, usd, calls) VALUES (?,?,?,1) ON CONFLICT(day, pool) DO UPDATE SET usd=ai_spend_pool.usd+excluded.usd, calls=ai_spend_pool.calls+1',
    day, POOLS.includes(pool) ? pool : 'free', v);
  await q.run(`INSERT INTO ai_usage(day, model, calls, input, output, cache_read, cache_write, usd) VALUES (?,?,1,0,0,0,0,?)
    ON CONFLICT(day, model) DO UPDATE SET calls=ai_usage.calls+1, usd=ai_usage.usd+excluded.usd`, day, String(label || 'other').slice(0, 60), v);
  return v;
}

export async function spent(day = today()) {
  const d = (await q.get('SELECT usd, calls FROM ai_spend WHERE day=?', day)) || { usd: 0, calls: 0 };
  const m = await q.get('SELECT COALESCE(SUM(usd),0) usd, COALESCE(SUM(calls),0) calls FROM ai_spend WHERE substr(day,1,7)=?', day.slice(0, 7));
  return { today: d.usd, todayCalls: d.calls, month: m.usd, monthCalls: m.calls };
}
/** What the paid pool spent today and this month. */
export async function paidSpent(day = today()) {
  const d = (await q.get("SELECT usd, calls FROM ai_spend_pool WHERE day=? AND pool='paid'", day)) || { usd: 0, calls: 0 };
  const m = await q.get("SELECT COALESCE(SUM(usd),0) usd, COALESCE(SUM(calls),0) calls FROM ai_spend_pool WHERE pool='paid' AND substr(day,1,7)=?", day.slice(0, 7));
  return { today: d.usd, todayCalls: d.calls, month: m.usd, monthCalls: m.calls };
}
/** The free pool's spend: the site total minus what the paid pool spent (so it equals the total while nobody pays). */
export async function freeSpent(day = today()) {
  const all = await spent(day), paid = await paidSpent(day);
  return { today: Math.max(0, all.today - paid.today), todayCalls: Math.max(0, all.todayCalls - paid.todayCalls), month: Math.max(0, all.month - paid.month), monthCalls: Math.max(0, all.monthCalls - paid.monthCalls) };
}

// The paid pool's monthly ceiling is computed from who pays (docs/decisions.md "Paid plans" §3.2): each paying owner
// kind registers how many US dollars a month it adds (families: entitled families x FAMILY_MONTHLY_AI_USD).
const paidSources = new Map();
export function registerPaidBudget(name, fn) { paidSources.set(name, fn); }
/** The paid pool's ceiling this month: the registered sources, capped by AI_PAID_MONTHLY_BUDGET_USD when set. */
export async function paidMonthly() {
  let usd = 0;
  for (const fn of paidSources.values()) { try { usd += Math.max(0, +(await fn()) || 0); } catch { /* a source that can't count adds nothing */ } }
  return config.aiPaidMonthlyBudgetUsd != null ? Math.min(usd, config.aiPaidMonthlyBudgetUsd) : usd;
}
/** The site-wide guard that stops every AI call: AI_HARD_MONTHLY_USD, else the free and paid monthly budgets together. */
export const hardMonthly = async () => (config.aiHardMonthlyUsd != null ? config.aiHardMonthlyUsd : config.aiMonthlyBudgetUsd + (await paidMonthly()));
export const limits = () => ({ daily: config.aiDailyBudgetUsd, monthly: config.aiMonthlyBudgetUsd });

/**
 * One money pool's state: { ok, reason, pool, today, month, daily, monthly, hard } — ok is false once a limit is
 * reached. 'free' (screening, uploads, reviews, free Builder messages): AI_DAILY_BUDGET_USD and AI_MONTHLY_BUDGET_USD
 * against the free pool's own spend. 'paid' (family extra messages): its computed monthly ceiling, no daily one. Both
 * stop at the site-wide hard ceiling (reason 'hard').
 */
export async function status(day = today(), pool = 'free') {
  const all = await spent(day), hard = await hardMonthly();
  if (pool === 'paid') {
    const p = await paidSpent(day), monthly = await paidMonthly();
    const reason = all.month >= hard ? 'hard' : p.month >= monthly ? 'monthly' : null;
    return { ok: !reason, reason, pool, ...p, daily: null, monthly, hard };
  }
  const f = await freeSpent(day), l = limits();
  const reason = f.today >= l.daily ? 'daily' : f.month >= l.monthly ? 'monthly' : all.month >= hard ? 'hard' : null;
  return { ok: !reason, reason, pool: 'free', ...f, ...l, hard };
}
export const ok = async (pool = 'free') => (await status(undefined, pool)).ok;
/** When the AI is back for a pool (ms): the next UTC midnight for the daily limit, the 1st of next month (UTC) for a
 *  monthly one, or null while the budget isn't spent. */
export async function resetsAt(now = Date.now(), pool = 'free') {
  const s = await status(new Date(now).toISOString().slice(0, 10), pool); if (s.ok) return null;
  const d = new Date(now);
  return s.reason === 'daily' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) : Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}
