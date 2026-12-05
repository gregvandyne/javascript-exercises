// Numbers for the admin stats page (/admin/stats). Read-only queries over the main tables plus the traffic and
// ai_usage tables. Days are UTC, like the rest of the site.
import { today, q } from '../db.js';
import { sql } from '../db/dialect.js';
import * as aiBudget from './ai-budget.js';
import { config } from '../config.js';

const DAY = 86400e3;
const startOf = day => Date.parse(day + 'T00:00:00Z');
/** The last n days, oldest first, as YYYY-MM-DD. */
export function lastDays(n, end = today()) {
  const t = startOf(end);
  return Array.from({ length: n }, (_, i) => today(t - (n - 1 - i) * DAY));
}
const one = async (sql, ...p) => { const r = await q.get(sql, ...p); return r ? Object.values(r)[0] || 0 : 0; };
/** { day: value } from rows of { day, n }. */
const byDay = rows => Object.fromEntries(rows.map(r => [r.day, r.n || 0]));
const dayExpr = col => sql.day(col);

/** The headline numbers. */
export async function kpis(now = Date.now()) {
  const d = today(now), t0 = startOf(d), w0 = now - 7 * DAY, m = d.slice(0, 7);
  const traffic = async (from, area = null) => await one(`SELECT COALESCE(SUM(views),0) FROM traffic WHERE day>=? AND ${area ? 'area=?' : "area!='_visitors'"}`, from, ...(area ? [area] : []));
  const week = lastDays(7, d)[0];
  const ai = await aiBudget.status(d);
  const tok = async from => await q.get('SELECT COALESCE(SUM(input+cache_read+cache_write),0) input, COALESCE(SUM(output),0) output FROM ai_usage WHERE day>=?', from);
  return {
    users: {
      accounts: await one("SELECT COUNT(*) FROM users WHERE is_guest=0"),
      guests: await one('SELECT COUNT(*) FROM users WHERE is_guest=1'),
      newToday: await one('SELECT COUNT(*) FROM users WHERE is_guest=0 AND created_at>=?', t0),
      newWeek: await one('SELECT COUNT(*) FROM users WHERE is_guest=0 AND created_at>=?', w0),
      guestsWeek: await one('SELECT COUNT(*) FROM users WHERE is_guest=1 AND created_at>=?', w0),
      activeToday: await one('SELECT COUNT(*) FROM users WHERE last_seen>=?', t0),
      activeWeek: await one('SELECT COUNT(*) FROM users WHERE last_seen>=?', w0),
      banned: await one('SELECT COUNT(*) FROM users WHERE banned=1'),
    },
    games: {
      built: await one("SELECT COUNT(*) FROM games WHERE source!='seed' AND status!='deleted'"),
      live: await one("SELECT COUNT(*) FROM games WHERE source!='seed' AND status='published'"),
      livePublic: await one("SELECT COUNT(*) FROM games WHERE source!='seed' AND status='published' AND visibility='public'"),
      waiting: await one('SELECT COUNT(*) FROM games WHERE pending_version_id IS NOT NULL'),
      launch: await one("SELECT COUNT(*) FROM games WHERE source='seed' AND status='published'"),
      newToday: await one("SELECT COUNT(*) FROM games WHERE source!='seed' AND created_at>=?", t0),
      newWeek: await one("SELECT COUNT(*) FROM games WHERE source!='seed' AND created_at>=?", w0),
      deleted: await one("SELECT COUNT(*) FROM games WHERE status='deleted'"),
    },
    plays: {
      total: await one('SELECT COUNT(*) FROM plays'),
      today: await one('SELECT COUNT(*) FROM plays WHERE started_at>=?', t0),
      week: await one('SELECT COUNT(*) FROM plays WHERE started_at>=?', w0),
      minutesWeek: Math.round((await one('SELECT COALESCE(SUM(seconds),0) FROM plays WHERE started_at>=?', w0)) / 60),
      players: await one('SELECT COUNT(DISTINCT user_id) FROM plays WHERE started_at>=? AND user_id IS NOT NULL', w0),
    },
    visits: {
      visitorsToday: await traffic(d, '_visitors'), viewsToday: await traffic(d),
      visitorsWeek: await traffic(week, '_visitors'), viewsWeek: await traffic(week),
    },
    ai: {
      today: ai.today, month: ai.month, daily: ai.daily, monthly: ai.monthly, callsToday: ai.todayCalls, callsMonth: ai.monthCalls, ok: ai.ok, reason: ai.reason,
      tokensToday: await tok(d), tokensMonth: await tok(m + '-01'),
      turnsToday: await one('SELECT COALESCE(SUM(turns),0) FROM builder_usage WHERE day=?', d),
      buildersToday: await one('SELECT COUNT(*) FROM builder_usage WHERE day=? AND turns>0', d),
    },
  };
}

/** Daily series for the charts: one entry per day, oldest first. */
export async function daily(n = 30, end = today()) {
  const days = lastDays(n, end), from = days[0], t = startOf(from);
  const views = byDay(await q.all("SELECT day, SUM(views) n FROM traffic WHERE day>=? AND area!='_visitors' GROUP BY day", from));
  const visitors = byDay(await q.all("SELECT day, views n FROM traffic WHERE day>=? AND area='_visitors'", from));
  const signups = byDay(await q.all(`SELECT ${dayExpr('created_at')} AS day, COUNT(*) n FROM users WHERE is_guest=0 AND created_at>=? GROUP BY day`, t));
  const guests = byDay(await q.all(`SELECT ${dayExpr('created_at')} AS day, COUNT(*) n FROM users WHERE is_guest=1 AND created_at>=? GROUP BY day`, t));
  const plays = byDay(await q.all(`SELECT ${dayExpr('started_at')} AS day, COUNT(*) n FROM plays WHERE started_at>=? GROUP BY day`, t));
  const minutes = byDay(await q.all(`SELECT ${dayExpr('started_at')} AS day, ROUND(SUM(seconds)/60.0) n FROM plays WHERE started_at>=? GROUP BY day`, t));
  const built = byDay(await q.all(`SELECT ${dayExpr('created_at')} AS day, COUNT(*) n FROM games WHERE source!='seed' AND created_at>=? GROUP BY day`, t));
  const turns = byDay(await q.all('SELECT day, SUM(turns) n FROM builder_usage WHERE day>=? GROUP BY day', from));
  const usd = byDay(await q.all('SELECT day, usd n FROM ai_spend WHERE day>=?', from));
  const calls = byDay(await q.all('SELECT day, calls n FROM ai_spend WHERE day>=?', from));
  const tokIn = byDay(await q.all('SELECT day, SUM(input+cache_read+cache_write) n FROM ai_usage WHERE day>=? GROUP BY day', from));
  const tokOut = byDay(await q.all('SELECT day, SUM(output) n FROM ai_usage WHERE day>=? GROUP BY day', from));
  return days.map(day => ({
    day, views: views[day] || 0, visitors: visitors[day] || 0, signups: signups[day] || 0, guests: guests[day] || 0,
    plays: plays[day] || 0, minutes: minutes[day] || 0, built: built[day] || 0, turns: turns[day] || 0,
    usd: usd[day] || 0, calls: calls[day] || 0, tokensIn: tokIn[day] || 0, tokensOut: tokOut[day] || 0,
  }));
}

/** Most played games in the last `days` days (by plays started). */
export async function topGames(days = 7, limit = 10, now = Date.now()) {
  return await q.all(`SELECT g.id, g.slug, g.title, g.icon, g.source, u.username owner, COUNT(p.id) plays, ROUND(SUM(p.seconds)/60.0) minutes,
      COUNT(DISTINCT p.user_id) players
    FROM plays p JOIN games g ON g.id=p.game_id JOIN users u ON u.id=g.owner_id
    WHERE p.started_at>=? AND g.status!='deleted' GROUP BY g.id, u.id ORDER BY plays DESC LIMIT ?`, now - days * DAY, limit);
}
/** All-time favourites: plays, likes and ratings. */
export async function topGamesAllTime(limit = 10) {
  return await q.all(`SELECT g.slug, g.title, g.icon, g.source, u.username owner, g.plays, g.likes, g.rating_count,
      CASE WHEN g.rating_count>0 THEN ROUND(1.0*g.rating_sum/g.rating_count, 1) ELSE NULL END rating
    FROM games g JOIN users u ON u.id=g.owner_id WHERE g.status='published' ORDER BY g.plays DESC LIMIT ?`, limit);
}
/** Builders whose games are played most (Studio games only). */
export async function topBuilders(limit = 10) {
  return await q.all(`SELECT u.id, u.username, u.display_name, u.avatar, u.color, u.photo_at, u.account_type, COUNT(g.id) games, SUM(CASE WHEN g.status='published' THEN 1 ELSE 0 END) live,
      COALESCE(SUM(g.plays),0) plays
    FROM games g JOIN users u ON u.id=g.owner_id WHERE g.source!='seed' AND g.status!='deleted'
    GROUP BY u.id ORDER BY plays DESC, games DESC LIMIT ?`, limit);
}
/** Page views by area over the last `days` days. */
export async function areas(days = 7, end = today()) {
  return await q.all("SELECT area, SUM(views) views FROM traffic WHERE day>=? AND area!='_visitors' GROUP BY area ORDER BY views DESC", lastDays(days, end)[0]);
}
/** AI usage by model over the last `days` days. */
export async function aiByModel(days = 30, end = today()) {
  return await q.all(`SELECT model, SUM(calls) calls, SUM(input) input, SUM(output) output, SUM(cache_read) cache_read, SUM(cache_write) cache_write, SUM(usd) usd
    FROM ai_usage WHERE day>=? GROUP BY model ORDER BY usd DESC`, lastDays(days, end)[0]);
}
/** The newest accounts. */
export async function newestUsers(limit = 10) {
  return await q.all('SELECT id, username, display_name, avatar, color, photo_at, is_guest, account_type, created_at, last_seen FROM users WHERE is_guest=0 ORDER BY created_at DESC LIMIT ?', limit);
}

// ---- Cost per Builder message (docs/decisions.md "Paid plans", chunk 1)
const LIVE_TURN = "('queued','running','interrupted')";
/** The value at fraction p of a sorted list (nearest rank). */
const quantile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] : 0);
function summary(costs) {
  const s = costs.map(c => c.usd).sort((a, b) => a - b), total = s.reduce((a, b) => a + b, 0);
  return { n: s.length, estimated: costs.filter(c => c.estimated).length, total, avg: s.length ? total / s.length : 0, median: quantile(s, 0.5), p90: quantile(s, 0.9) };
}
/** $ per input token for a model over the window, from its real calls in ai_usage (cached prompt tokens are cheaper
 *  than fresh ones, so this blends them as the Builder really used them). No calls: the list input price. */
async function inputRate(model, from) {
  const outPerToken = aiBudget.costOf(model, { output_tokens: 1 });
  const listIn = aiBudget.costOf(model, { input_tokens: 1 });
  const r = await q.get('SELECT COALESCE(SUM(input+cache_read+cache_write),0) tin, COALESCE(SUM(output),0) tout, COALESCE(SUM(usd),0) usd FROM ai_usage WHERE model=? AND day>=?', model, from);
  if (!r || !r.tin) return listIn;
  const rate = (r.usd - r.tout * outPerToken) / r.tin;
  return Number.isFinite(rate) && rate > 0 ? Math.min(rate, listIn * 1.25) : listIn;
}
/**
 * What one Builder message costs, from builder_turns (rows are kept 35 days, so at most the last 30 days count).
 * A message = a charged build the AI ran (charged_day set, provider 'ai', ended), refunded or not: its model calls were
 * paid either way. Builds from before costs were stored are estimated from their token counts (estimated).
 * -> { days, from, activeDays, spendDays, normal, pro, all: { n, estimated, total, avg, median, p90 }, perDay, perDay7, builderUsd, otherUsd,
 *      spentUsd, monthly, daily, expectedPerMonth, expectedPerMonthAll, perDayCap, projectedMonth }
 */
export async function messageCosts(days = 30, end = today()) {
  days = Math.max(1, Math.min(30, days | 0));
  const list = lastDays(days, end), from = list[0];
  const rows = await q.all(`SELECT pro, usd, usd_known, tokens_in, tokens_out FROM builder_turns
    WHERE charged_day>=? AND charged_day<=? AND provider='ai' AND status NOT IN ${LIVE_TURN}`, from, end);
  const rates = {};
  const estimate = async r => {
    const model = r.pro ? config.builderProModel : config.builderModel;
    if (!(model in rates)) rates[model] = await inputRate(model, from);
    return (r.tokens_in || 0) * rates[model] + aiBudget.costOf(model, { output_tokens: r.tokens_out || 0 });
  };
  const costs = await Promise.all(rows.map(async r => ({
    pro: !!r.pro,
    estimated: !r.usd_known,
    usd: r.usd_known ? r.usd : await estimate(r)
  })));
  const normal = summary(costs.filter(c => !c.pro)), pro = summary(costs.filter(c => c.pro)), all = summary(costs);
  // Messages per day: charged builds that were not given back (a Pro message is one message, whatever turns it used),
  // over the days since the first message in the window.
  const usage = await q.all(`SELECT charged_day AS day, COUNT(*) n FROM builder_turns WHERE charged_day>=? AND charged_day<=? AND refunded=0
    GROUP BY charged_day`, from, end);
  const since = day => (day ? Math.round((startOf(end) - startOf(day)) / DAY) + 1 : days);
  const firstDay = usage.filter(u => u.n > 0).map(u => u.day).sort()[0];
  const activeDays = since(firstDay);
  const turns = usage.reduce((a, u) => a + (u.n || 0), 0);
  const last7 = lastDays(7, end)[0];
  const turns7 = usage.filter(u => u.day >= last7).reduce((a, u) => a + (u.n || 0), 0);
  // The free budget also pays for screening, picture checks, reviews and lesson help: what those cost over the same
  // days, per month, comes off the top before Builder messages. Spend is paced over the days since the first free
  // spend or the first message, whichever came first (screening and reviews often run before anyone builds).
  const spentUsd = await one('SELECT COALESCE(SUM(usd),0) FROM ai_spend_pool WHERE pool=? AND day>=? AND day<=?', 'free', from, end);
  const firstSpend = await q.get("SELECT MIN(day) AS day FROM ai_spend_pool WHERE pool='free' AND usd>0 AND day>=? AND day<=?", from, end);
  const spendFrom = [firstSpend && firstSpend.day, firstDay].filter(Boolean).sort()[0];
  const spendDays = since(spendFrom);
  const builderUsd = all.total, otherUsd = Math.max(0, spentUsd - builderUsd);
  const { daily, monthly } = aiBudget.limits();
  const perMonth = usd => (usd / spendDays) * 30;
  const per = usd => (all.avg > 0 ? Math.floor(usd / all.avg) : null);
  return {
    days, from, activeDays, spendDays, normal, pro, all, rows: costs.length,
    perDay: turns / activeDays, perDay7: turns7 / Math.min(7, activeDays),
    builderUsd, otherUsd, spentUsd, monthly, daily,
    expectedPerMonthAll: per(monthly),                                         // if the whole budget went to Builder messages
    expectedPerMonth: per(Math.max(0, monthly - perMonth(otherUsd))),          // after the other AI use at its current pace
    perDayCap: per(daily),                                                     // what the daily cap allows
    projectedMonth: perMonth(spentUsd),                                        // a 30-day month at the current pace
  };
}
