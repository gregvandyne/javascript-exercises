// An activity, and its compact form: JSON with short keys. The teacher's own copy is kept in their game save in this
// form, and a shared one is saved on Oomba as a question set whose one item is this form without the title (toItem;
// server/services/game-sets.js cleanFractionItems checks it the same way). Both are read back through the same checks,
// so a stale or hand-edited entry can shift an activity but never break it. Later versions must keep reading older items.

import { ITEMS, itemOf, type Item } from './items.ts'
import { kind, type KindName } from './kinds.ts'
import { DEFAULT_PLAN, MAX_PROBLEMS, parsePlan, makeProblems, planFits, storePlan, SET_SIZE, type Plan } from './plan.ts'
import { isValidProblem, type Mode, type Problem } from './problem.ts'
import { DEFAULT_COLOURS, isColour, parseRow, type Colours, type Product, type ProductRow } from './product.ts'
import {
  DEFAULT_PRODUCT_PLAN,
  makeProductRows,
  parseProductPlan,
  productPlanFits,
  storeProductPlan,
  type ProductPlan,
} from './productPlan.ts'

/** One item for every problem, or Mixed: each problem on the next item in turn. */
export type ItemChoice = Item | 'mixed'

/** What every activity has, whatever its kind. */
type Shared = {
  /** As the teacher typed it; empty until they give one. */
  title: string
  mode: Mode
  /** Randomize per student: a fresh set from the plan, every time the link opens. */
  perStudent: boolean
}

/** A Fraction of a whole activity. */
export type FractionActivity = Shared & {
  kind: 'fractionOfWhole'
  /**
   * The problem set. In the teacher's copy a row may not be a problem yet (a number
   * missing or out of range) while they type; a student link has only real problems.
   */
  problems: Problem[]
  item: ItemChoice
  /** The problem settings the set is made from. */
  plan: Plan
}

/** A Multiplying fractions activity. */
export type ProductActivity = Shared & {
  kind: 'multiplying'
  /** Each problem's two factors as written ("2 1/3", "3/4"); a row may not parse yet while it's typed. */
  problems: ProductRow[]
  colours: Colours
  plan: ProductPlan
}

/** An activity: a kind, its problem set, and how it's worked. */
export type Activity = FractionActivity | ProductActivity

/** A new activity of a kind, with a fresh set from the default settings. */
export function newActivity(kindName: KindName, random: () => number = Math.random): Activity {
  const shared: Shared = { title: '', mode: 'interactive', perStudent: false }
  if (kindName === 'multiplying') {
    return {
      ...shared,
      kind: 'multiplying',
      problems: makeProductRows(DEFAULT_PRODUCT_PLAN, SET_SIZE, random),
      colours: { ...DEFAULT_COLOURS },
      plan: { ...DEFAULT_PRODUCT_PLAN },
    }
  }
  return {
    ...shared,
    kind: 'fractionOfWhole',
    problems: makeProblems(DEFAULT_PLAN, SET_SIZE, random),
    item: 'petri',
    plan: { ...DEFAULT_PLAN },
  }
}

/** What an activity is called: its title, or its kind's name if it has none. */
export const displayTitle = (activity: Pick<Activity, 'title' | 'kind'>) =>
  activity.title.trim() || kind(activity.kind).title

/** The item problem `index` (from 0) is worked on: Mixed goes Petri dish, microscope view, colony plate… and round again. */
export const itemFor = (choice: ItemChoice, index: number): Item =>
  choice === 'mixed' ? ITEMS[index % ITEMS.length] : choice

/** True when a row in the activity's set is a real problem. */
export function isProblem(activity: Activity, index: number): boolean {
  return activity.kind === 'multiplying'
    ? parseRow(activity.problems[index]) !== null
    : isValidProblem(activity.problems[index])
}

/** True when every problem is a real one, so the activity can have a student link. */
export const isReady = (activity: Activity) =>
  activity.problems.length > 0 && activity.problems.every((_, i) => isProblem(activity, i))

/** True when the activity's settings allow at least one problem. */
export const fits = (activity: Activity) =>
  activity.kind === 'multiplying' ? productPlanFits(activity.plan) : planFits(activity.plan)

/**
 * Replaces the activity's problems with `count` fresh ones from its settings. Returns
 * false (and changes nothing) when the settings allow none.
 */
export function remakeProblems(activity: Activity, count: number, random: () => number = Math.random): boolean {
  if (activity.kind === 'multiplying') {
    const made = makeProductRows(activity.plan, count, random)
    if (made.length) activity.problems = made
    return made.length > 0
  }
  const made = makeProblems(activity.plan, count, random)
  if (made.length) activity.problems = made
  return made.length > 0
}

/** Adds `count` fresh problems to the end of the set, or a blank row if the settings allow none. */
export function addProblems(activity: Activity, count: number, random: () => number = Math.random) {
  if (activity.kind === 'multiplying') {
    const made = makeProductRows(activity.plan, count, random)
    activity.problems.push(...(made.length ? made : [{ a: '', b: '' }]))
  } else {
    const made = makeProblems(activity.plan, count, random)
    activity.problems.push(...(made.length ? made : [{ numerator: NaN, denominator: NaN, whole: NaN }]))
  }
}

/**
 * The problems a student works: the activity's own, or with Randomize per student, a
 * fresh set of the same size from the plan.
 */
export function studentProblems(activity: FractionActivity, random?: () => number): Problem[]
export function studentProblems(activity: ProductActivity, random?: () => number): Product[]
export function studentProblems(activity: Activity, random: () => number = Math.random): Problem[] | Product[] {
  const size = activity.problems.length || SET_SIZE
  if (activity.kind === 'multiplying') {
    const own = activity.problems.map(parseRow).filter((p): p is Product => p !== null)
    if (!activity.perStudent) return own
    const fresh = makeProductRows(activity.plan, size, random).map(parseRow).filter((p): p is Product => p !== null)
    return fresh.length ? fresh : own
  }
  if (!activity.perStudent) return activity.problems
  const fresh = makeProblems(activity.plan, size, random)
  return fresh.length ? fresh : activity.problems
}

// --- the compact form ---

export type StoredActivity = {
  /** The kind's letter: "m" for Multiplying fractions; Fraction of a whole has none, as the first kind. */
  t?: string
  /** The title. */
  n: string
  /**
   * The problems. Fraction of a whole: [numerator, denominator, whole], null for a number
   * not typed yet. Multiplying fractions: the two factors as written, ["2 1/3", "3/4"].
   */
  p: unknown[][]
  /** Fraction of a whole's item, or "mixed"; a Petri dish when it's missing. */
  i?: string
  /** Multiplying fractions' card and overlay colours; blue and yellow when it's missing. */
  c?: string[]
  /** "w" for Watch; Interactive when it's missing. */
  m?: string
  /** 1 for Randomize per student. */
  r?: number
  /** The problem settings: always in the teacher's copy, in a link only with Randomize per student. */
  g?: Record<string, unknown>
}

const KIND_LETTERS: Partial<Record<KindName, string>> = { multiplying: 'm' }

const asNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : NaN)

export function toStored(activity: Activity): StoredActivity {
  const stored: StoredActivity = { n: activity.title, p: [] }
  const letter = KIND_LETTERS[activity.kind]
  if (letter) stored.t = letter
  if (activity.kind === 'multiplying') {
    stored.p = activity.problems.map(({ a, b }) => [a, b])
    stored.g = storeProductPlan(activity.plan)
    const { card, overlay } = activity.colours
    if (card !== DEFAULT_COLOURS.card || overlay !== DEFAULT_COLOURS.overlay) stored.c = [card, overlay]
  } else {
    stored.p = activity.problems.map(({ numerator, denominator, whole }) =>
      [numerator, denominator, whole].map((n) => (Number.isFinite(n) ? n : null)),
    )
    stored.g = storePlan(activity.plan)
    if (activity.item !== 'petri') stored.i = activity.item
  }
  if (activity.mode === 'watch') stored.m = 'w'
  if (activity.perStudent) stored.r = 1
  return stored
}

/**
 * An activity read back from storage or a link, or null if it doesn't make sense. A
 * student's copy keeps only real problems; the teacher's keeps rows still being typed.
 */
export function fromStored(data: unknown, { forStudent = false } = {}): Activity | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  // A kind letter this version doesn't know is from a newer one: nothing to show.
  const kindName: KindName | undefined =
    d.t === undefined
      ? 'fractionOfWhole'
      : (Object.keys(KIND_LETTERS) as KindName[]).find((k) => KIND_LETTERS[k] === d.t)
  if (!kindName) return null
  const rows = (Array.isArray(d.p) ? d.p : []).filter(Array.isArray) as unknown[][]
  const shared: Shared = {
    title: typeof d.n === 'string' ? d.n : '',
    mode: d.m === 'w' ? 'watch' : 'interactive',
    perStudent: d.r === 1,
  }
  if (kindName === 'multiplying') {
    const problems: ProductRow[] = rows
      .map(([a, b]) => ({ a: typeof a === 'string' ? a : '', b: typeof b === 'string' ? b : '' }))
      .filter((row) => !forStudent || parseRow(row) !== null)
      .slice(0, MAX_PROBLEMS)
    if (forStudent && !problems.length) return null
    const [card, overlay] = Array.isArray(d.c) ? d.c : []
    return {
      ...shared,
      kind: 'multiplying',
      problems,
      colours: {
        card: isColour(card) ? card : DEFAULT_COLOURS.card,
        overlay: isColour(overlay) ? overlay : DEFAULT_COLOURS.overlay,
      },
      plan: d.g ? parseProductPlan(d.g) : { ...DEFAULT_PRODUCT_PLAN },
    }
  }
  const problems: Problem[] = rows
    .map(([numerator, denominator, whole]) => ({
      numerator: asNumber(numerator),
      denominator: asNumber(denominator),
      whole: asNumber(whole),
    }))
    .filter((p) => !forStudent || isValidProblem(p))
    .slice(0, MAX_PROBLEMS)
  if (forStudent && !problems.length) return null
  // (a food saved before the lab samples opens as the sample that replaced it: items.ts itemOf)
  const item = d.i === 'mixed' ? 'mixed' : itemOf(d.i) ?? 'petri'
  return {
    ...shared,
    kind: 'fractionOfWhole',
    problems,
    item,
    plan: d.g ? parsePlan(d.g) : { ...DEFAULT_PLAN },
  }
}

/** The student link's copy: the plan only when each student gets their own problems. */
function forLink(activity: Activity): StoredActivity {
  const stored = toStored(activity)
  if (!activity.perStudent) delete stored.g
  return stored
}

// --- the question set's item ---

/**
 * The item a shared activity is saved as on Oomba (BRB.saveQuestionSet, one item per set): its compact form without
 * the title (the title is the set's own name, kept beside it, so the teacher's own words never travel with the
 * problems) and with the problem settings only for Randomize per student.
 */
export function toItem(activity: Activity): StoredActivity {
  const { n: _title, ...item } = forLink(activity)
  return item as StoredActivity
}

/** A shared activity from its item (a student link, a class code, a lesson), or null if it doesn't make sense. */
export const fromItem = (data: unknown): Activity | null => fromStored(data, { forStudent: true })
