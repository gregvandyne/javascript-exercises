// Daily Builder turn limit per user (builder_usage table). One user message to the Builder = one turn ("Pro quality"
// messages use PRO_TURN_WEIGHT turns, 1 by default).
// Messages refused by screening do not use a turn (the endpoint is rate-limited separately), and a build that ended
// badly for a server-side reason without saving anything gives its turns back (turns.refund, runner.js).
// allowanceFor(user) is the one place that says how many messages a user gets and who pays for them: every limit check
// and every "{count} messages" reads it (docs/decisions.md "Paid plans" §3.1).
//   free     everyone: BUILDER_DAILY_TURNS a UTC day, paid by the free AI pool.
//   family   a confirmed child of a family with a plan: the same free daily messages first; beyond them, or while the
//            free AI pool rests, the family's extra messages (FAMILY_EXTRA_MESSAGES a UTC month, shared by its children,
//            Pro weight counted), paid by the paid pool. Limits (disclosed on /plans): FAMILY_CHILD_DAILY_MAX extra
//            messages per child per day, and FAMILY_MONTHLY_AI_USD of AI cost per family per month.
//            The Basic plan is the same for one child: BASIC_EXTRA_MESSAGES a month and BASIC_MONTHLY_AI_USD, for the
//            family's first linked child only (a Family plan switched to Basic keeps its links; the others use the free
//            messages, and /family says so). The grown-up who owns the family builds on the same terms: free messages
//            first, then the same extras pool, always covered while the plan is (never counted in maxChildren).
//   school   an active student or staff member of a school with a plan whose pool has messages left: every message
//            comes from the school's pool (paid AI pool), up to the school's daily cap per person (never below the free
//            daily messages), so they never "rest" with free users. With the pool empty: the free messages, never the
//            family's extras (no family money in class).
//   teacher  a teacher with the Teacher plan (their own, or a seat of their school's teacher seats), and every active
//            student of their classes: every message comes from the teacher's pool, TEACHER_DAILY_MESSAGES a UTC day
//            shared by the teacher and all their classes (paid AI pool). A student of several paid teachers builds from
//            the first one with messages left, in the order they joined the classes (services/teacher-plan.js). With
//            the pool empty: the free messages, never the family's extras or Spark Packs (no family money in class).
//   spark    the family's Spark Packs (services/sparks.js): one-time top-ups a grown-up bought, shared by the family's
//            grown-up and its first FAMILY_MAX_CHILDREN linked children, plan or no plan. Used last: after the free
//            daily messages and the plan's extras (or while the free pool rests, after the extras), up to
//            SPARK_PACK_DAILY_MAX a builder a day, paid by the paid pool. Never for a member of a school with a plan.
// Class contexts (an active student of any school, or anyone building from a school's pool) see only "{left} left
// today", never a total, and their limit message names the class: children in a class are never compared by plan.
// builder_turns.charged_to records who paid each message; a refund gives it back to the same source (turns.refund).
import { today, q, tx } from '../db.js';
import { config } from '../config.js';
import * as aiBudget from '../services/ai-budget.js';
import { ownerPlan, planLimits } from '../services/billing.js';
import { schoolSide } from '../services/school-billing.js';
import { teacherSide } from '../services/teacher-plan.js';
import { resting } from './anthropic.js';
import { isStaff, classesOf, unlimitedAi } from '../services/schools.js';
import { getUser } from '../auth.js';
import * as sparks from '../services/sparks.js';

/** Makers who get the full Builder: the Pro model (the strongest) on every message, counted as one message (never the
 *  Pro weight), a longer time cap, more model calls and more playtest fix rounds (docs/decisions.md "Trusted makers
 *  build with the Pro model", "Everyone builds like a teacher"). With BUILDER_FULL_FOR_ALL on (the default) that is
 *  every signed-in account in good standing; off, only the platform admin, school staff and class teachers. Guests
 *  never. user: a user row or a user id. */
export async function trustedMaker(user) {
  const u = user && typeof user === 'object' ? user : (user ? await getUser(user) : null);
  if (!u || u.is_guest || u.banned) return false;
  if (config.builderFullForAll) return true;
  return (await isStaff(u)) || (await classesOf(u.id, 'teacher')).length > 0;
}
/** How long one build attempt may run for this builder (runner.js cap, the time estimate). */
export const turnCapMs = async user => ((await trustedMaker(user)) ? config.builderStaffTurnMaxMs : config.builderTurnMaxMs);

export const dailyTurns = () => Math.max(0, config.builderDailyTurns | 0);
/** Turns one message uses: PRO_TURN_WEIGHT for "Pro quality", else 1. */
export const weightOf = pro => (pro ? Math.max(1, config.proTurnWeight | 0) : 1);
const idOf = user => (user && typeof user === 'object' ? user.id : user);
/** The platform admin (unlimitedAi), from the user row or, given only an id, the row read from the database. */
const unlimited = async user => !!user && unlimitedAi(typeof user === 'object' ? user : await getUser(user));
/** The first and last calendar day of day's UTC month ('YYYY-MM-01', 'YYYY-MM-31': days are compared as text). */
const monthRange = day => [day.slice(0, 8) + '01', day.slice(0, 8) + '31'];

/** The linked children a family's plan covers, first linked first: all of them (up to the plan's maxChildren) for a
 *  Family plan, only the first linked child for Basic. -> [child id] */
export async function coveredChildren(familyId, plan) {
  const max = planLimits(plan).maxChildren;
  return (await q.all("SELECT child_id FROM family_children WHERE family_id=? AND status='linked' AND unlinked_at IS NULL ORDER BY linked_at, requested_at, child_id", familyId))
    .slice(0, max).map(r => r.child_id);
}
/** The family whose plan pays a builder's extra messages: the grown-up owner's own family while its plan is entitled, or a
 *  child's confirmed (linked) family, when it has a plan that covers this child (billing off: never). -> family id or null.
 *  Never for a member of a school with a plan (docs/decisions.md "Paid plans" §3.1, §4.3): they build from the school's
 *  pool, and family money is never used in class. A family child in a school without a plan keeps the family's extras,
 *  but as a class context sees only "{left} left today" (no "+N extra" counter). */
export async function familyOf(userId, side = null) {
  if (!userId) return null;
  if ((side || (await classSide(userId))).entitled) return null;
  // A grown-up builder: their own family's plan covers them while it is entitled (Basic too), outside maxChildren.
  const own = await q.get('SELECT id FROM families WHERE owner_id=?', userId);
  if (own) return (await ownerPlan('family', own.id)).entitled ? own.id : null;
  const r = await q.get("SELECT family_id FROM family_children WHERE child_id=? AND status='linked' AND unlinked_at IS NULL", userId);
  if (!r) return null;
  const p = await ownerPlan('family', r.family_id);
  return p.entitled && (await coveredChildren(r.family_id, p.plan)).includes(userId) ? r.family_id : null;
}
/** A family's extra messages this UTC month: { used (turns, Pro weight counted, refunds given back), usd (what their AI
 *  calls cost, refunded builds included: those calls were paid) }. beforeDay: only up to the end of the day before
 *  (the grown-up's page never shows today, so it can't tell when a child is building). */
export async function familyMonth(familyId, day = today(), { beforeDay = false } = {}) {
  const [from, to] = monthRange(day);
  const r = await q.get(`SELECT COALESCE(SUM(CASE WHEN refunded=0 THEN weight ELSE 0 END), 0) used, COALESCE(SUM(usd), 0) usd FROM builder_turns
    WHERE charged_to=? AND charged_day BETWEEN ? AND ? AND charged_day < ?`, `family:${familyId}`, from, to, beforeDay ? day : '9999');
  return { used: r.used, usd: r.usd };
}
/** The school and Teacher plan sides of a user together: { school, teacher, entitled (either has a plan: no family
 *  money in class), student }. */
export async function classSide(userId, day = today()) {
  const side = await schoolSide(userId), ts = await teacherSide(userId, day);
  return { ...side, teacher: ts.teacher, entitled: side.entitled || ts.entitled };
}
/** Extra messages of one family a child used on one UTC day. */
const childExtrasOn = async (userId, familyId, day) => (await q.get('SELECT COALESCE(SUM(weight), 0) n FROM builder_turns WHERE user_id=? AND charged_to=? AND charged_day=? AND refunded=0',
  userId, `family:${familyId}`, day)).n;

/**
 * What a user may send to the Builder today and who pays. user: a user row or a user id.
 * -> { source, pool, daily, proWeight, left, freeLeft, familyId, extraLeft, extraToday, schoolId, classContext }
 *    source: what the next message is charged to (builder_turns.charged_to): 'free' | 'family:<id>' | 'school:<id>'.
 *    pool: the AI money pool that pays its model calls ('free' | 'paid', services/ai-budget.js).
 *    daily: messages per UTC day (the free ones; a school's daily cap for school-paid users). proWeight: turns one Pro
 *    message uses.
 *    left: messages that can still be sent today (free and extra). freeLeft: free messages left today.
 *    familyId: the paying family (null when none). extraLeft: the family's extra messages left this month as this child
 *    may use them (null when no family pays, and in class contexts); extraToday: how many of them this child can still
 *    use today.
 *    schoolId: the school whose pool pays (null when none). classContext: show "{left} left today" only (no totals).
 *    sparkFamilyId: the family whose Spark Packs this builder may use (null when none, or none left); sparkLeft: the
 *    family's Spark Pack messages left (null when none, and in class contexts); sparkToday: how many this builder can
 *    still use today.
 */
export async function allowanceFor(user, day = today()) {
  const id = idOf(user), daily = dailyTurns(), proWeight = (await trustedMaker(user)) ? 1 : weightOf(true);
  // The platform admin: no daily cap (the free pool pays, while the site's AI budget allows); takeTurn counts nothing.
  if (await unlimited(user)) return { source: 'free', pool: 'free', daily, proWeight, left: Math.max(1, daily), freeLeft: Math.max(1, daily), familyId: null, extraLeft: null, extraToday: 0, schoolId: null, classContext: false, sparkFamilyId: null, sparkLeft: null, sparkToday: 0 };
  const used = id ? await turnsUsed(id, day) : 0;
  const side = await classSide(id, day);
  const classContext = side.student || !!side.school || !!side.teacher;
  // 1. A school with a plan pays every message (its pool and the paid AI pool permitting), up to its daily cap.
  if (side.school && (await aiBudget.ok('paid'))) {
    const cap = side.school.cap;
    const left = Math.min(Math.max(0, cap - used), side.school.pool.left);
    return { source: `school:${side.school.id}`, pool: 'paid', daily: cap, proWeight, left, freeLeft: left, familyId: null, extraLeft: null, extraToday: 0, schoolId: side.school.id, teacherId: null, classContext: true, sparkFamilyId: null, sparkLeft: null, sparkToday: 0 };
  }
  // 2. The Teacher plan: the teacher's classes share its daily pool (the paid AI pool permitting).
  if (side.teacher && (await aiBudget.ok('paid'))) {
    const p = side.teacher.pool;
    return { source: `teacher:${side.teacher.id}`, pool: 'paid', daily: p.size, proWeight, left: p.left, freeLeft: p.left, familyId: null, extraLeft: null, extraToday: 0, schoolId: null, teacherId: side.teacher.id, classContext: true, sparkFamilyId: null, sparkLeft: null, sparkToday: 0 };
  }
  const fam = await familyOf(id, side);
  // Spark Packs: the last source, after the free messages and the plan's extras (the paid pool permitting).
  const bfam = await sparks.builderFamily(id, side);
  const sUsed = bfam ? await sparks.usedOn(id, bfam, day) : 0;
  const sfam = bfam && (await sparks.balance(bfam)) > 0 ? bfam : null;
  const sLeft = sfam && (await aiBudget.ok('paid')) ? await sparks.balance(sfam) : 0;
  const sparkToday = Math.min(sLeft, Math.max(0, config.sparkDailyMax - sUsed));
  const spark = { sparkFamilyId: sfam, sparkLeft: sfam && !classContext ? sLeft : null, sparkToday };
  if (!fam) {
    const freeLeft = Math.max(0, daily - (used - sUsed));
    const viaSpark = sparkToday > 0 && (freeLeft <= 0 || (await resting('free')));
    return { source: viaSpark ? `spark:${sfam}` : 'free', pool: viaSpark ? 'paid' : 'free', daily, proWeight, left: freeLeft + sparkToday, freeLeft: classContext ? freeLeft + sparkToday : freeLeft, familyId: null, extraLeft: null, extraToday: 0, schoolId: null, classContext, ...spark };
  }
  const month = await familyMonth(fam, day), mine = await childExtrasOn(id, fam, day);
  const lim = planLimits((await ownerPlan('family', fam)).plan);
  // The $ backstop and the paid pool's ceiling stop the extras (the child then has the free messages, like anyone).
  const usable = month.usd < lim.aiUsd && (await aiBudget.ok('paid'));
  const extraLeft = usable ? Math.max(0, lim.extra - month.used) : 0;
  const extraToday = Math.min(extraLeft, Math.max(0, config.familyChildDailyMax - mine));
  const freeLeft = Math.max(0, daily - (used - mine - sUsed));
  // The free daily messages come first; extras after them, or while the free pool rests; Spark Packs last.
  const viaFamily = extraToday > 0 && (freeLeft <= 0 || (await resting('free')));
  const viaSpark = !viaFamily && sparkToday > 0 && (freeLeft <= 0 || (await resting('free')));
  const left = freeLeft + extraToday + sparkToday;
  // In a class context the extras are not shown apart (only "{left} left today").
  return { source: viaFamily ? `family:${fam}` : viaSpark ? `spark:${sfam}` : 'free', pool: viaFamily || viaSpark ? 'paid' : 'free', daily, proWeight, left, freeLeft: classContext ? left : freeLeft, familyId: fam, extraLeft: classContext ? null : extraLeft, extraToday, schoolId: null, classContext, ...spark };
}
/** The Builder's "no messages left" words for an allowance: [key, vars]. A class context names the class and no number;
 *  with a family plan, no number either (they used more than the free ones, and a child is never told about plans). */
export function limitKey(a) {
  if (a.classContext) return ['builder.errors.limitClass'];
  if (a.familyId || a.sparkFamilyId) return ['builder.errors.limitToday'];
  return ['builder.errors.limit', { count: a.daily }];
}
export async function limitMessage(user, t) {
  const [key, vars] = limitKey(await allowanceFor(user));
  return vars ? t(key, vars) : t(key);
}
/** The Studio counter's numbers: { turnsLeft, freeLeft, extraLeft, sparkLeft, classContext }. */
export async function counter(user) {
  const a = await allowanceFor(user);
  return { turnsLeft: a.left, freeLeft: a.freeLeft, extraLeft: a.extraLeft, sparkLeft: a.sparkLeft, classContext: a.classContext };
}

export async function turnsUsed(user, day = today()) {
  const r = await q.get('SELECT turns FROM builder_usage WHERE user_id=? AND day=?', idOf(user), day);
  return r ? r.turns : 0;
}
export const turnsLeft = async (user, day = today()) => (await allowanceFor(user, day)).left;
/** Use a message's turns. -> false (and nothing recorded) when no message is left today, else { source, pool, weight }.
 *  A message is taken while any turn is left; a Pro message may then use the last ones and count past the cap (the
 *  count shown never goes below 0). Runs inside the charge transaction (agent.js), so the family's month is read and
 *  charged at once. turnId: the build's row id (Spark Pack credits are recorded against it). */
export async function takeTurn(user, day = today(), { pro = false, turnId = null } = {}) {
  // The check and the charge in one transaction (a savepoint inside the callers' charge transaction), under the
  // builder's lock and then, for a pool several builders share, the pool's: two messages at once (two tabs, two
  // instances) can't both take the last turn (docs/plans/db-async-rmw.md). Locks are always taken in that order.
  return await tx(async () => {
    await q.lock(`builder-turn:${idOf(user)}`);
    let a = await allowanceFor(user, day);
    if (a.left > 0 && a.source !== 'free') { await q.lock(`builder-pool:${a.source}`); a = await allowanceFor(user, day); }
    return await chargeTurn(user, day, a, { pro, turnId });
  });
}
async function chargeTurn(user, day, a, { pro, turnId }) {
  if (a.left <= 0) return false;
  const weight = pro ? a.proWeight : 1;   // a trusted maker's Pro message is one message
  // A Spark Pack message takes its credits now, in the same transaction (never more than are left; turnId: the build,
  // so giving it back returns these very credits).
  if (a.source.startsWith('spark:') && !(await sparks.take(a.sparkFamilyId, idOf(user), weight, { turnId, day }))) return false;
  if (await unlimited(user)) return { source: a.source, pool: a.pool, weight };   // not counted
  await q.run('INSERT INTO builder_usage(user_id, day, turns) VALUES (?,?,?) ON CONFLICT(user_id, day) DO UPDATE SET turns=builder_usage.turns+excluded.turns', idOf(user), day, weight);
  return { source: a.source, pool: a.pool, weight };
}
/** Give back a message's turns (a build that ended badly for a server-side reason without saving anything). Never below 0. */
export async function refundTurn(userId, day, weight = 1) {
  if (day) await q.run('UPDATE builder_usage SET turns=MAX(0, turns-?) WHERE user_id=? AND day=?', Math.max(1, weight | 0), userId, day);
}
