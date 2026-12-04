import { describe, expect, it } from './shim.js'
import { angleOf, CENTER, countingOrder, dealTo, focusOn, SHAPES, sprinkleSlots } from '../src/lib/donut.ts'
import { planFlight, positionAt } from '../src/lib/flight.ts'
import { ARRIVAL, ITEM_WORDS, itemFromParams, itemOf, ITEMS, toppingsFor, type Item } from '../src/lib/items.ts'
import { answerOf, DEFAULT_PROBLEM, fractionWords, MAX_WHOLE, problemFromParams, shareOf } from '../src/lib/problem.ts'
import { hintFor, nextStep, STEPS, targetFor } from '../src/lib/steps.ts'

const params = (query: string) => new URLSearchParams(query)

describe('problemFromParams', () => {
  it('defaults to one fourth of 20', () => {
    expect(problemFromParams(params(''))).toEqual(DEFAULT_PROBLEM)
  })

  it('reads elevenths and twelfths', () => {
    expect(problemFromParams(params('n=3&d=11&of=33'))).toEqual({ numerator: 3, denominator: 11, whole: 33 })
    expect(problemFromParams(params('n=5&d=12&of=36'))).toEqual({ numerator: 5, denominator: 12, whole: 36 })
  })

  it('reads a valid problem', () => {
    expect(problemFromParams(params('n=2&d=6&of=24'))).toEqual({
      numerator: 2,
      denominator: 6,
      whole: 24,
    })
  })

  it.each([
    'n=1&d=4&of=21', // not shared equally
    'n=1&d=13&of=39', // too many groups
    'n=3&d=11', // 20 doesn't share into elevenths
    'n=1&d=1&of=5',
    'n=4&d=4&of=20', // not a proper fraction
    'n=0&d=4&of=20',
    'n=1&d=4&of=64', // too many sprinkles
    'n=1&d=4&of=abc',
    'n=1.5&d=4&of=20',
  ])('falls back to the default for %s', (query) => {
    expect(problemFromParams(params(query))).toEqual(DEFAULT_PROBLEM)
  })
})

describe('words and answers', () => {
  it('names the fraction', () => {
    expect(fractionWords({ numerator: 1, denominator: 4, whole: 20 })).toBe('one fourth')
    expect(fractionWords({ numerator: 3, denominator: 8, whole: 48 })).toBe('three eighths')
    expect(fractionWords({ numerator: 1, denominator: 2, whole: 8 })).toBe('one half')
    expect(fractionWords({ numerator: 5, denominator: 12, whole: 36 })).toBe('five twelfths')
  })

  it('finds the share and the answer', () => {
    const problem = { numerator: 2, denominator: 4, whole: 20 }
    expect(shareOf(problem)).toBe(5)
    expect(answerOf(problem)).toBe(10)
  })
})

describe('steps', () => {
  it('always ends Count → Pick → Answer, even for a unit fraction', () => {
    expect(STEPS).toEqual(['question', 'groups', 'sprinkles', 'count', 'pick', 'answer'])
    expect(nextStep('count')).toBe('pick')
    expect(nextStep('pick')).toBe('answer')
  })

  it('knows what each step needs', () => {
    const problem = { numerator: 2, denominator: 4, whole: 20 }
    expect(targetFor(problem, 'groups')).toBe(4)
    expect(targetFor(problem, 'sprinkles')).toBe(20)
    expect(targetFor(problem, 'count')).toBe(5)
    expect(targetFor(problem, 'pick')).toBe(2)
  })
})

describe('hints', () => {
  it('get more direct and pulse on the third try', () => {
    expect(hintFor(DEFAULT_PROBLEM, 'groups', 0)).toBeNull()
    expect(hintFor(DEFAULT_PROBLEM, 'groups', 1)).toEqual({
      text: 'Fourths means how many equal groups?',
      pulse: false,
    })
    expect(hintFor(DEFAULT_PROBLEM, 'groups', 2)?.text).toBe('Fourths → 4 equal groups.')
    expect(hintFor(DEFAULT_PROBLEM, 'groups', 5)?.pulse).toBe(true)
  })
})

describe('dealing', () => {
  it('deals sprinkles round the groups in turn', () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => dealTo(n, 4))).toEqual([
      { group: 0, slot: 0 },
      { group: 1, slot: 0 },
      { group: 2, slot: 0 },
      { group: 3, slot: 0 },
      { group: 0, slot: 1 },
      { group: 1, slot: 1 },
    ])
  })

  it('places sprinkles far enough apart to tell apart', () => {
    for (const groups of [2, 3, 4, 6, 8, 10, 12]) {
      const slots = sprinkleSlots(0, groups, Math.ceil(MAX_WHOLE / groups))
      const closest = Math.min(
        ...slots.flatMap((a, i) => slots.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))),
      )
      expect(closest).toBeGreaterThan(14)
    }
  })

  it('counts every sprinkle exactly once', () => {
    const slots = sprinkleSlots(0, 4, 12)
    expect([...countingOrder(slots, 0, 4)].sort((a, b) => a - b)).toEqual(
      slots.map((_, i) => i),
    )
  })
})

describe('items', () => {
  it('reads ?item=scope and treats anything else as a Petri dish', () => {
    expect(itemFromParams(params('item=scope&n=1&d=4&of=20'))).toBe('scope')
    expect(itemFromParams(params(''))).toBe('petri')
    expect(itemFromParams(params('item=Scope'))).toBe('petri')
    expect(itemFromParams(params('item=bagel'))).toBe('petri')
    expect(itemFromParams(params('item=toString'))).toBe('petri')
    expect(itemFromParams(params('item=constructor'))).toBe('petri')
  })

  it.each(['petri', 'scope', 'colony', 'crystal', 'beaker', 'seeds'] as const)('reads ?item=%s', (item) => {
    expect(itemFromParams(params(`n=1&d=4&of=20&item=${item}`))).toBe(item)
  })

  it('opens an older link or set that names a food with the sample that replaced it', () => {
    const was = { donut: 'petri', pizza: 'scope', cookie: 'colony', cake: 'crystal', watermelon: 'beaker', cheese: 'seeds' }
    for (const [food, item] of Object.entries(was)) {
      expect(itemFromParams(params(`item=${food}`))).toBe(item)
      expect(itemOf(food)).toBe(item)
    }
    expect(itemOf('sushi')).toBe(null)
    expect(itemOf(3)).toBe(null)
  })

  it('lists every item once, the Petri dish first, each with a label', () => {
    expect(ITEMS).toEqual(['petri', 'scope', 'colony', 'crystal', 'beaker', 'seeds'])
    expect(ITEMS.map((item) => ITEM_WORDS[item].label)).toEqual([
      'Petri dish',
      'Microscope view',
      'Colony plate',
      'Crystal dish',
      'Beaker',
      'Seed tray',
    ])
  })

  it('throws toppings onto some items, but colonies, bubbles and sprouts grow in place', () => {
    expect(ITEMS.filter((item) => ARRIVAL[item] === 'pop')).toEqual(['colony', 'beaker', 'seeds'])
  })

  it('names the pieces for each item', () => {
    expect(toppingsFor('petri', 1)).toBe('germ')
    expect(toppingsFor('petri', 20)).toBe('germs')
    expect(hintFor(DEFAULT_PROBLEM, 'sprinkles', 2)?.text).toBe("We're sharing 20 germs.")
    expect(toppingsFor('scope', 1)).toBe('cell')
    expect(toppingsFor('scope', 2)).toBe('cells')
    expect(hintFor(DEFAULT_PROBLEM, 'sprinkles', 2, 'scope')?.text).toBe("We're sharing 20 cells.")
    expect(toppingsFor('colony', 1)).toBe('colony')
    expect(toppingsFor('colony', 2)).toBe('colonies')
    expect(toppingsFor('crystal', 1)).toBe('crystal')
    expect(toppingsFor('crystal', 3)).toBe('crystals')
    expect(toppingsFor('beaker', 1)).toBe('bubble')
    expect(toppingsFor('beaker', 0)).toBe('bubbles')
    expect(toppingsFor('seeds', 1)).toBe('sprout')
    expect(toppingsFor('seeds', 12)).toBe('sprouts')
    expect(hintFor(DEFAULT_PROBLEM, 'sprinkles', 2, 'seeds')?.text).toBe("We're sharing 20 sprouts.")
  })
})

describe('toppings on items without a hole', () => {
  const solid: Item[] = [...ITEMS]
  // Every item and group count, with the most toppings each group can get (MAX_WHOLE shared out).
  const cases = solid.flatMap((item) =>
    Array.from({ length: 11 }, (_, i) => i + 2).map((groups) => ({ item, groups, count: Math.floor(MAX_WHOLE / groups) })),
  )

  it.each(cases)('never overlap on a $item in $groups groups of $count', ({ item, groups, count }) => {
    const { toppingRadius } = SHAPES[item]
    for (let index = 0; index < groups; index += 1) {
      const slots = sprinkleSlots(index, groups, count, item)
      const closest = Math.min(
        ...slots.flatMap((a, i) => slots.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))),
      )
      // A clear gap between neighbours, not just touching.
      expect(closest).toBeGreaterThan(toppingRadius * 2 + 2)
    }
  })

  it.each(cases)('stay whole inside their slice and on a $item in $groups groups', ({ item, groups, count }) => {
    const { toppingRadius, faceRadius } = SHAPES[item]
    expect(faceRadius).toBeDefined()
    for (let index = 0; index < groups; index += 1) {
      const start = angleOf(index, groups)
      const span = (Math.PI * 2) / groups
      for (const p of sprinkleSlots(index, groups, count, item)) {
        const radius = Math.hypot(p.x - CENTER, p.y - CENTER)
        const turn = (((Math.atan2(p.y - CENTER, p.x - CENTER) - start) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
        expect(turn).toBeLessThanOrEqual(span)
        // Straight-line distance to each cut is more than a topping's radius.
        const toCut = (t: number) => (t >= Math.PI / 2 ? radius : radius * Math.sin(t))
        expect(toCut(turn)).toBeGreaterThan(toppingRadius + 1)
        expect(toCut(span - turn)).toBeGreaterThan(toppingRadius + 1)
        // On the item's top, clear of its edge (crust, rind, border).
        expect(radius + toppingRadius).toBeLessThanOrEqual(faceRadius!)
      }
    }
  })

  it.each(solid)('lay out a %s the same way every time', (item) => {
    for (const [index, groups, count] of [[5, 12, 4], [1, 3, 16], [0, 2, 30]]) {
      expect(sprinkleSlots(index, groups, count, item)).toEqual(sprinkleSlots(index, groups, count, item))
    }
  })

  it.each(solid)('zoom keeps a %s slice inside the clear middle of the view', (item) => {
    for (let groups = 2; groups <= 12; groups += 1) {
      const { scale } = focusOn(0, groups, item)
      expect(scale).toBeGreaterThanOrEqual(1)
      expect(scale).toBeLessThanOrEqual(2.4)
    }
  })
})

describe('flight', () => {
  it('lands on the target at the end of the throw', () => {
    const flight = planFlight({ x: -30, y: 700 }, { x: 600, y: 400 }, 0.8)
    const end = positionAt(flight, 0.8)
    expect(end.x).toBeCloseTo(600)
    expect(end.y).toBeCloseTo(400)
  })

  it('arcs above both ends', () => {
    const flight = planFlight({ x: 0, y: 700 }, { x: 600, y: 400 }, 0.8)
    expect(positionAt(flight, 0.4).y).toBeLessThan(400)
  })
})
