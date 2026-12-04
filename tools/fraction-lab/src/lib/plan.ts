// Fraction of a whole's problem settings, and making a problem set from them.

import { isValidProblem, MAX_DENOMINATOR, MAX_WHOLE, MIN_DENOMINATOR, type Problem } from './problem.ts'

export type Range = [from: number, to: number]

export type Plan = {
  /** How many equal groups: 2 to 12. */
  denominators: Range
  /** The number shared out; only multiples of the denominator get made. */
  wholes: Range
  /** Every numerator is 1. */
  unitOnly: boolean
}

export const DEFAULT_PLAN: Plan = { denominators: [2, 6], wholes: [2, 30], unitOnly: false }

export const DENOMINATOR_LIMITS: Range = [MIN_DENOMINATOR, MAX_DENOMINATOR]
export const WHOLE_LIMITS: Range = [MIN_DENOMINATOR, MAX_WHOLE]

/** How many problems a new activity starts with, and the most it can hold. */
export const SET_SIZE = 5
export const MAX_PROBLEMS = 20

/** A range kept inside its limits, from ≤ to. */
export function fitRange([a, b]: Range, [min, max]: Range): Range {
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(Number.isFinite(n) ? n : min)))
  const [from, to] = [clamp(a), clamp(b)]
  return from <= to ? [from, to] : [to, from]
}

/** A plan read back from storage or a link: anything odd becomes the default. */
export function parsePlan(data: unknown): Plan {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const range = (value: unknown, fallback: Range, limits: Range): Range =>
    Array.isArray(value) && value.length === 2 ? fitRange([Number(value[0]), Number(value[1])], limits) : fallback
  return {
    denominators: range(d.d, DEFAULT_PLAN.denominators, DENOMINATOR_LIMITS),
    wholes: range(d.w, DEFAULT_PLAN.wholes, WHOLE_LIMITS),
    unitOnly: d.u === 1,
  }
}

/** The compact form, with short keys, for storage and links. */
export function storePlan(plan: Plan): Record<string, unknown> {
  return { d: plan.denominators, w: plan.wholes, ...(plan.unitOnly ? { u: 1 } : {}) }
}

/** Every problem the plan allows, grouped by denominator so each gets a fair chance. */
function candidates(plan: Plan): Problem[][] {
  const groups: Problem[][] = []
  const [dLo, dHi] = plan.denominators
  const [wLo, wHi] = plan.wholes
  for (let denominator = dLo; denominator <= dHi; denominator++) {
    const group: Problem[] = []
    for (let whole = Math.max(wLo, denominator); whole <= wHi; whole++) {
      if (whole % denominator) continue
      const top = plan.unitOnly ? 1 : denominator - 1
      for (let numerator = 1; numerator <= top; numerator++) {
        const problem = { numerator, denominator, whole }
        if (isValidProblem(problem)) group.push(problem)
      }
    }
    if (group.length) groups.push(group)
  }
  return groups
}

/** True when the plan allows at least one problem. */
export const planFits = (plan: Plan) => candidates(plan).length > 0

const same = (a: Problem, b: Problem) =>
  a.numerator === b.numerator && a.denominator === b.denominator && a.whole === b.whole

/**
 * `count` problems from the plan, in random order: a denominator first, then a problem
 * with it, so 2–6 doesn't fill up with sixths. A problem only repeats once the plan has
 * run out of new ones. Empty when nothing fits.
 */
export function makeProblems(plan: Plan, count: number, random: () => number = Math.random): Problem[] {
  const groups = candidates(plan)
  if (!groups.length) return []
  const total = groups.reduce((sum, g) => sum + g.length, 0)
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
  const problems: Problem[] = []
  for (let i = 0; i < count; i++) {
    const fresh = problems.length % total
    let next = pick(pick(groups))
    // Try a few times for one not used yet in this round of the plan.
    for (let tries = 0; tries < 30 && problems.slice(problems.length - fresh).some((p) => same(p, next)); tries++) {
      next = pick(pick(groups))
    }
    problems.push(next)
  }
  return problems
}
