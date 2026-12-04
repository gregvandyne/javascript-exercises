import { describe, expect, it } from './shim.js'
import {
  fromItem,
  fromStored,
  isReady,
  itemFor,
  newActivity,
  studentProblems,
  toItem,
  toStored,
  type FractionActivity,
} from '../src/lib/activity.ts'
import { DEFAULT_PLAN, fitRange, makeProblems, MAX_PROBLEMS, parsePlan, planFits, SET_SIZE } from '../src/lib/plan.ts'
import { isValidProblem } from '../src/lib/problem.ts'
import { seeded } from '../src/lib/random.ts'

const activity = (changes: Partial<FractionActivity> = {}): FractionActivity => ({
  ...(newActivity('fractionOfWhole', seeded(1)) as FractionActivity),
  ...changes,
})

describe('making problems from the settings', () => {
  it('starts with 5 problems, denominators 2–6 and wholes up to 30', () => {
    expect(SET_SIZE).toBe(5)
    expect(DEFAULT_PLAN).toEqual({ denominators: [2, 6], wholes: [2, 30], unitOnly: false })
    expect(newActivity('fractionOfWhole').problems).toHaveLength(5)
  })

  it('only makes real problems inside the ranges', () => {
    const plan = { denominators: [3, 5] as [number, number], wholes: [10, 40] as [number, number], unitOnly: false }
    for (const p of makeProblems(plan, 200, seeded(7))) {
      expect(isValidProblem(p)).toBe(true)
      expect(p.denominator).toBeGreaterThanOrEqual(3)
      expect(p.denominator).toBeLessThanOrEqual(5)
      expect(p.whole).toBeGreaterThanOrEqual(10)
      expect(p.whole).toBeLessThanOrEqual(40)
    }
  })

  it('keeps every numerator at 1 for unit fractions only', () => {
    const problems = makeProblems({ ...DEFAULT_PLAN, unitOnly: true }, 50, seeded(3))
    expect(problems.every((p) => p.numerator === 1)).toBe(true)
  })

  it("doesn't repeat a problem until the settings run out of new ones", () => {
    // Halves of 2 or 4, unit only: just two problems.
    const plan = { denominators: [2, 2] as [number, number], wholes: [2, 4] as [number, number], unitOnly: true }
    const problems = makeProblems(plan, 4, seeded(5))
    expect(new Set(problems.slice(0, 2).map((p) => p.whole))).toEqual(new Set([2, 4]))
    expect(problems).toHaveLength(4)
  })

  it('makes nothing when nothing fits', () => {
    const plan = { denominators: [7, 7] as [number, number], wholes: [2, 6] as [number, number], unitOnly: false }
    expect(planFits(plan)).toBe(false)
    expect(makeProblems(plan, 5)).toEqual([])
  })

  it('makes the same set from the same seed', () => {
    expect(makeProblems(DEFAULT_PLAN, 5, seeded(42))).toEqual(makeProblems(DEFAULT_PLAN, 5, seeded(42)))
  })

  it('keeps ranges in order and inside their limits', () => {
    expect(fitRange([9, 3], [2, 12])).toEqual([3, 9])
    expect(fitRange([0, 99], [2, 12])).toEqual([2, 12])
    expect(fitRange([NaN, 4.6], [2, 12])).toEqual([2, 5])
  })

  it('reads odd settings back as the default', () => {
    expect(parsePlan(null)).toEqual(DEFAULT_PLAN)
    expect(parsePlan({ d: [5, 3], w: [100, 1], u: 1 })).toEqual({ denominators: [3, 5], wholes: [2, 60], unitOnly: true })
  })
})

describe('items', () => {
  it('uses one item for every problem, or each in turn for Mixed', () => {
    expect([0, 1, 7].map((i) => itemFor('scope', i))).toEqual(['scope', 'scope', 'scope'])
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => itemFor('mixed', i))).toEqual([
      'petri',
      'scope',
      'colony',
      'crystal',
      'beaker',
      'seeds',
      'petri',
    ])
  })
})

describe('the stored form', () => {
  it('round-trips an activity', () => {
    const a = activity({ title: 'Friday', item: 'mixed', mode: 'watch', perStudent: true })
    expect(fromStored(JSON.parse(JSON.stringify(toStored(a))))).toEqual(a)
  })

  it('leaves the defaults out', () => {
    const stored = toStored(activity())
    expect(stored).not.toHaveProperty('i')
    expect(stored).not.toHaveProperty('m')
    expect(stored).not.toHaveProperty('r')
    expect(stored).not.toHaveProperty('t')
  })

  it("keeps a teacher's half-typed problem, but a student's copy drops it", () => {
    const a = activity({ problems: [{ numerator: 1, denominator: 4, whole: 20 }, { numerator: 1, denominator: NaN, whole: 22 }] })
    const stored = JSON.parse(JSON.stringify(toStored(a)))
    expect(stored.p[1]).toEqual([1, null, 22])
    expect(fromStored(stored)?.problems).toHaveLength(2)
    expect(fromStored(stored, { forStudent: true })?.problems).toEqual([{ numerator: 1, denominator: 4, whole: 20 }])
    expect(isReady(a)).toBe(false)
  })

  it('holds at most 20 problems', () => {
    const problems = makeProblems(DEFAULT_PLAN, 30, seeded(2))
    expect(fromStored(toStored(activity({ problems })))?.problems).toHaveLength(MAX_PROBLEMS)
  })

  it("doesn't read a kind it doesn't know", () => {
    expect(fromStored({ ...toStored(activity()), t: 'z' })).toBeNull()
    expect(fromStored('nonsense')).toBeNull()
  })
})

describe('the question set item', () => {
  it('round-trips through toItem, without the title', () => {
    const a = activity({ title: 'Quarters', item: 'seeds' })
    const item = toItem(a)
    expect('n' in item).toBe(false)
    const back = fromItem(JSON.parse(JSON.stringify(item)))
    expect(back?.problems).toEqual(a.problems)
    expect(back?.title).toBe('')
    expect(back?.kind === 'fractionOfWhole' && back.item).toBe('seeds')
  })

  it('opens a set saved with a food as the lab sample that replaced it', () => {
    const back = fromItem({ p: [[1, 4, 20]], i: 'pizza' })
    expect(back?.kind === 'fractionOfWhole' && back.item).toBe('scope')
    const plain = fromItem({ p: [[1, 4, 20]] })
    expect(plain?.kind === 'fractionOfWhole' && plain.item).toBe('petri')
    expect(toItem(plain!).i).toBe(undefined)
  })

  it('carries the settings only with Randomize per student', () => {
    const fixed = fromItem(toItem(activity({ plan: { ...DEFAULT_PLAN, unitOnly: true } })))
    expect(fixed?.plan).toEqual(DEFAULT_PLAN)
    const own = fromItem(toItem(activity({ perStudent: true, plan: { ...DEFAULT_PLAN, unitOnly: true } })))
    expect(own?.plan.unitOnly).toBe(true)
  })

  it("doesn't open an item that isn't an activity", () => {
    expect(fromItem(null)).toBeNull()
    expect(fromItem({ p: [] })).toBeNull()
    expect(fromItem({ p: [[9, 4, 20]] })).toBeNull()
  })

  it('gives each student their own set with Randomize per student, the same for the same seed', () => {
    const a = activity({ perStudent: true, plan: { ...DEFAULT_PLAN, unitOnly: true } })
    const mine = studentProblems(a, seeded(11))
    expect(mine).toHaveLength(a.problems.length)
    expect(mine.every((p) => p.numerator === 1)).toBe(true)
    expect(studentProblems(a, seeded(11))).toEqual(mine)
    expect(studentProblems(activity(), seeded(11))).toEqual(activity().problems)
  })
})

