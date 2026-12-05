// Funnel step counts for /admin/stats (the navigation proposal's "How we'll know it worked"; docs/decisions.md
// "Funnel counts"). Counted on the server, like services/traffic.js counts visits:
// - one daily total per step (funnel_counts: day, step, n) and nothing else: no user, family, school or class ids, no
//   cookies, no third-party trackers;
// - a step is counted where it happens (a sign-up, a checkout, a webhook), never by watching a person move from page to
//   page, so the report compares totals, not people;
// - kid pages add only the guardrail totals (kid sign-ups, games played), which are the same daily totals.
import { today, q } from '../db.js';

/** The funnels, in order. Each step: [key, label]. Labels are admin-only English (the admin pages aren't translated). */
export const FUNNELS = Object.freeze([
  { key: 'parent', title: 'Parents', steps: [
    ['parent.view', 'Parent page views'], ['parent.signup', 'Grown-up sign-ups'], ['parent.child', 'Child linked'],
    ['parent.checkout', 'Checkout started'], ['parent.paid', 'Paid (webhook)']] },
  { key: 'teacher', title: 'Teachers', steps: [
    ['teacher.view', 'Teacher page views'], ['teacher.request', 'School requests'], ['teacher.school', 'Schools set up'],
    ['teacher.class', 'First class with students'], ['teacher.trial', 'Teacher trials started'], ['teacher.plan', 'Paid plan (teacher or school)']] },
  { key: 'guardrail', title: 'Guardrail (must not drop)', guardrail: true, steps: [
    ['kid.signup', 'Kid sign-ups'], ['kid.play', 'Games played']] },
  // Which door signed-out visitors and guests take on the home page (routes/discover.js /go/<door>), and the top bar's
  // "▶ Play now". Clicks, not a funnel: no "of step before".
  { key: 'doors', title: 'Home doors (signed out)', tally: true, steps: [
    ['door.kid', 'I’m a kid — play now'], ['door.parent', 'I’m a parent'], ['door.teacher', 'I’m a teacher'],
    ['door.bar', 'Top bar ▶ Play now']] },
  // "Who's this for?" on Start free (routes/auth.js /signup/for/<who>). Choices, not a funnel: no "of step before".
  { key: 'who', title: 'Who’s this for? (sign-up)', tally: true, steps: [
    ['who.grownup', 'Me (a grown-up)'], ['who.kid', 'My child'], ['who.teacher', 'I’m a teacher']] },
  // The teacher landing page at "/" (routes/landing.js): signed-out views and its buttons' clicks (a beacon, POST
  // /landing/count/<cta>). Clicks, not a funnel: no "of step before".
  { key: 'landing', title: 'Teacher landing (signed out)', tally: true, steps: [
    ['landing.view', 'Landing views'], ['landing.trial', 'Start free trial'], ['landing.signup', 'Create a teacher account'], ['landing.play', 'Just Play'],
    ['landing.how', 'See how it works'], ['landing.pricing', 'Plans & pricing'], ['landing.host', 'Host a live game now']] },
  // A first live game (routes/quick-live.js): the short teacher sign-up page, the accounts it made, the rooms the
  // old "Quick game" chooser and one-tap API opened (POST /api/live/quick; no page calls it any more: live games start
  // in the Hub). Totals, not a funnel of people.
  { key: 'quick', title: 'First live game (Host a live game now)', tally: true, steps: [
    ['quick.view', 'Sign-up page views (signed out)'], ['quick.signup', 'Teacher accounts made'], ['quick.room', 'Rooms opened through POST /api/live/quick']] },
]);
export const STEPS = Object.freeze(FUNNELS.flatMap(f => f.steps.map(s => s[0])));
const KNOWN = new Set(STEPS);

/** Adds n to a step's total for the day. Unknown steps are refused (a typo must not make a new row). Never throws: a
 *  count must never break a sign-up, a checkout or a webhook. -> true if counted */
export async function bump(step, n = 1, day = today()) {
  if (!KNOWN.has(step) || !(n > 0)) return false;
  try {
    await q.run('INSERT INTO funnel_counts(day, step, n) VALUES (?,?,?) ON CONFLICT(day, step) DO UPDATE SET n=funnel_counts.n+excluded.n', day, step, n | 0);
    return true;
  } catch { return false; }
}

// Page views: the grown-up pages only (the path after the language prefix, which server/seo.js pathLocale removes).
// /learn is left out: its subject pages are for teachers and its age pages for parents, and the funnel would mix them.
const PAGES = [[/^\/parents(\/[^/]+)?$/, 'parent.view'], [/^\/(teachers|plans\/schools)$/, 'teacher.view']];
/** The view step a page path counts toward, or null (every kid page, and anything else). */
export const viewStepOf = path => (PAGES.find(([re]) => re.test(String(path || ''))) || [null, null])[1];

const DAY = 86400e3;
const shift = (day, days) => today(Date.parse(day + 'T00:00:00Z') + days * DAY);
const sums = async (from, to) => Object.fromEntries((await q.all('SELECT step, SUM(n) n FROM funnel_counts WHERE day>=? AND day<=? GROUP BY step', from, to)).map(r => [r.step, r.n || 0]));
/** A change in percent, or null when there was nothing before. */
export const change = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/**
 * The weekly report: the last 7 days (ending `end`, today by default) against the 7 before.
 * -> { last: { from, to }, prev: { from, to }, funnels: [{ key, title, guardrail, steps: [{ key, label, last, prev,
 *      change, rate }] }] }, where rate is this step's share of the step before it over the last 7 days (null for a
 *      first step, a guardrail, a tally of clicks (the home doors) or nothing before).
 */
export async function weekly(end = today()) {
  const last = { from: shift(end, -6), to: end }, prev = { from: shift(end, -13), to: shift(end, -7) };
  const a = await sums(last.from, last.to), b = await sums(prev.from, prev.to);
  return {
    last, prev,
    funnels: FUNNELS.map(f => ({
      key: f.key, title: f.title, guardrail: !!f.guardrail, tally: !!f.tally,
      steps: f.steps.map(([key, label], i) => {
        const before = i ? a[f.steps[i - 1][0]] || 0 : 0;
        return { key, label, last: a[key] || 0, prev: b[key] || 0, change: change(a[key] || 0, b[key] || 0),
          rate: !f.guardrail && !f.tally && i && before ? Math.round(((a[key] || 0) / before) * 1000) / 10 : null };
      }),
    })),
  };
}
