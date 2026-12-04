import { describe, expect, it } from './shim.js'
import {
  fromItem,
  toItem,
  fromStored,
  isReady,
  newActivity,
  studentProblems,
  toStored,
  type ProductActivity,
} from '../src/lib/activity.ts'
import {
  answerLines,
  asMixed,
  cardCount,
  mixColours,
  parseFactor,
  parseRow,
  productIssues,
  productOf,
  roles,
  shadedRowsOn,
  shades,
} from '../src/lib/product.ts'
import { DEFAULT_PRODUCT_PLAN, makeProductRows, parseProductPlan, productPlanFits, storeProductPlan } from '../src/lib/productPlan.ts'
import { playProductStep, productHint, productTarget, stepsFor, type ProductStep } from '../src/lib/productSteps.ts'
import { seeded } from '../src/lib/random.ts'

const product = (a: string, b: string) => {
  const p = parseRow({ a, b })
  if (!p) throw new Error(`${a} × ${b} isn't a problem`)
  return p
}

describe('reading factors', () => {
  it('reads fractions, mixed numbers and whole numbers', () => {
    expect(parseFactor('2/3')).toEqual({ whole: 0, numerator: 2, denominator: 3 })
    expect(parseFactor(' 2  1/3 ')).toEqual({ whole: 2, numerator: 1, denominator: 3 })
    expect(parseFactor('3')).toEqual({ whole: 3, numerator: 0, denominator: 1 })
    expect(parseFactor('2 / 5')).toEqual({ whole: 0, numerator: 2, denominator: 5 })
  })

  it('reads 1 as 1/1, so it can be an overlay', () => {
    expect(parseFactor('1')).toEqual({ whole: 0, numerator: 1, denominator: 1 })
  })

  it('rejects anything else', () => {
    for (const text of ['', 'abc', '2.5', '-1/2', '1/2/3', '2 1']) expect(parseFactor(text)).toBeNull()
  })
})

describe('what makes a problem', () => {
  it('takes fractions up to 1, including 1/1 and d/d', () => {
    for (const [a, b] of [['2/3', '3/4'], ['4/4', '2/3'], ['1/1', '1/12'], ['1', '5/12']]) {
      expect(productIssues({ a, b })).toEqual([])
    }
  })

  it('takes one mixed or whole number on either side', () => {
    expect(productIssues({ a: '2 1/3', b: '3/4' })).toEqual([])
    expect(productIssues({ a: '3/4', b: '2 1/3' })).toEqual([])
    expect(productIssues({ a: '3', b: '2/5' })).toEqual([])
  })

  it('flags two mixed numbers', () => {
    expect(productIssues({ a: '1 1/2', b: '2 1/3' })).toMatchObject([{ side: 'both' }])
  })

  it('flags denominators past 12, and more than 3 whole cards', () => {
    expect(productIssues({ a: '1/13', b: '1/2' })).toMatchObject([{ side: 'a' }])
    expect(productIssues({ a: '4 1/2', b: '1/2' })).toMatchObject([{ side: 'a' }])
  })

  it('offers a fraction more than one as a mixed number', () => {
    expect(productIssues({ a: '7/3', b: '1/2' })).toMatchObject([{ side: 'a', suggestion: '2 1/3' }])
    expect(productIssues({ a: '1/2', b: '6/2' })).toMatchObject([{ side: 'b', suggestion: '3' }])
  })

  it('flags a mixed number whose fraction is a whole or more', () => {
    expect(productIssues({ a: '2 3/3', b: '1/2' })).toMatchObject([{ side: 'a' }])
  })

  it('flags empty and unreadable sides', () => {
    expect(productIssues({ a: '', b: 'x' })).toMatchObject([{ side: 'a' }, { side: 'b' }])
  })
})

describe('the model', () => {
  it('makes the mixed number the cards, whichever side it is written on', () => {
    expect(roles(product('3/4', '2 1/3'))).toMatchObject({ card: { whole: 2 }, overlay: { numerator: 3 }, cardSide: 'b' })
    expect(roles(product('2/3', '3/4'))).toMatchObject({ card: { numerator: 2 }, cardSide: 'a' })
  })

  it('lays out a card per whole and one for the fraction part', () => {
    expect(cardCount(parseFactor('2 1/3')!)).toBe(3)
    expect(cardCount(parseFactor('3')!)).toBe(3)
    expect(cardCount(parseFactor('2/3')!)).toBe(1)
    const card = parseFactor('2 1/3')!
    expect([0, 1, 2].map((i) => shadedRowsOn(card, i))).toEqual([3, 3, 1])
  })

  it('takes the denominator from one card and the numerator from every card', () => {
    expect(productOf(product('2 1/3', '3/4'))).toEqual({ numerator: 21, denominator: 12 })
    expect(productOf(product('2/3', '3/4'))).toEqual({ numerator: 6, denominator: 12 })
    expect(productOf(product('3', '2/5'))).toEqual({ numerator: 6, denominator: 5 })
  })

  it('writes the answer out, unsimplified', () => {
    expect(answerLines(product('2 1/3', '3/4'))).toEqual({
      equation: '2 1/3 × 3/4 = 7/3 × 3/4 = 21/12 = 1 9/12',
      working: '7 × 3 = 21 and 3 × 4 = 12',
    })
    expect(answerLines(product('3/4', '2 1/3')).equation).toBe('3/4 × 2 1/3 = 3/4 × 7/3 = 21/12 = 1 9/12')
    expect(answerLines(product('2/3', '3/4')).equation).toBe('2/3 × 3/4 = 6/12')
    expect(answerLines(product('3', '2/2')).equation).toBe('3 × 2/2 = 3/1 × 2/2 = 6/2 = 3')
  })

  it('writes improper fractions as mixed numbers, without simplifying', () => {
    expect(asMixed(21, 12)).toBe('1 9/12')
    expect(asMixed(6, 2)).toBe('3')
    expect(asMixed(5, 12)).toBeNull()
  })
})

describe('colours', () => {
  it('mixes the overlap as a see-through sheet would', () => {
    expect(mixColours('#ffffff', '#123456')).toBe('#123456')
    expect(mixColours('#0000ff', '#ffff00')).toBe('#000000')
    const { overlap } = shades({ card: 'blue', overlay: 'yellow' })
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(overlap.slice(i, i + 2), 16))
    expect(g).toBeGreaterThan(r)
    expect(g).toBeGreaterThan(b)
  })
})

describe('the steps', () => {
  it('has all ten for a mixed number', () => {
    expect(stepsFor(product('2 1/3', '3/4'))).toEqual([
      'question', 'cards', 'cardStrips', 'cardShade', 'overlayStrips', 'overlayShade', 'slide', 'countAll', 'countOverlap', 'answer',
    ])
  })

  it('skips Cards for a fraction, and Card shade for a whole number', () => {
    expect(stepsFor(product('2/3', '3/4'))).not.toContain('cards')
    expect(stepsFor(product('3', '2/5'))).toContain('cards')
    expect(stepsFor(product('3', '2/5'))).not.toContain('cardShade')
  })

  it('knows what each button needs', () => {
    const p = product('3/4', '2 1/3')
    expect(productTarget(p, 'cards')).toBe(3)
    expect(productTarget(p, 'cardStrips')).toBe(3)
    expect(productTarget(p, 'cardShade')).toBe(1)
    expect(productTarget(p, 'overlayStrips')).toBe(4)
    expect(productTarget(p, 'overlayShade')).toBe(3)
    expect(productTarget(p, 'countAll')).toBe(12)
  })

  it('hints more directly each try, pulsing from the third', () => {
    const p = product('2/3', '3/4')
    expect(productHint(p, 'cardStrips', 0)).toBeNull()
    expect(productHint(p, 'cardStrips', 1)?.text).toBe('Look at the bottom number of 2/3.')
    expect(productHint(p, 'cardStrips', 2)?.text).toBe('Thirds → 3 strips.')
    expect(productHint(p, 'cardStrips', 3)?.pulse).toBe(true)
  })

  it('tells a student who typed every card’s cells that a whole is one card', () => {
    const p = product('2 1/3', '3/4')
    expect(productHint(p, 'countAll', 1, 36)?.text).toBe('A whole is one card.')
    expect(productHint(p, 'countAll', 1, 10)?.text).toBe('How many cells are in one card?')
    expect(productHint(p, 'countAll', 2, 10)?.text).toBe('One card is 3 rows of 4 cells.')
    expect(productHint(product('2/3', '3/4'), 'countAll', 1, 24)?.text).toBe('How many cells are in one card?')
  })

  it('plays each step in Watch mode up to its button', async () => {
    const p = product('2 1/3', '3/4')
    const log: string[] = []
    let value = 1
    let shaded = 0
    let typed = ''
    const toSelect = [0, 1, 2]
    const player = {
      value: () => value,
      change: (d: number) => (value += d),
      confirm: () => log.push(`confirm ${value}`),
      shaded: () => shaded,
      shadeNext: () => (shaded += 1),
      type: (text: string) => (typed = text),
      cardsToSelect: () => [...toSelect],
      dragCard: async (card: number) => {
        toSelect.splice(toSelect.indexOf(card), 1)
      },
      start: () => log.push('start'),
      next: () => log.push('next'),
      wait: async () => {},
      current: () => true,
    }
    for (const step of ['question', 'cards'] as ProductStep[]) await playProductStep(step, p, player)
    expect(log).toEqual(['start', 'confirm 3'])
    await playProductStep('overlayShade', p, player)
    expect(shaded).toBe(3)
    await playProductStep('countAll', p, player)
    expect(typed).toBe('12')
    await playProductStep('countOverlap', p, player)
    expect(toSelect).toEqual([])
  })
})

describe('making problems from the settings', () => {
  it('starts with both denominators 2–6, no mixed numbers', () => {
    expect(DEFAULT_PRODUCT_PLAN).toMatchObject({ cardDenominators: [2, 6], overlayDenominators: [2, 6], mixed: false })
    const rows = makeProductRows(DEFAULT_PRODUCT_PLAN, 40, seeded(3))
    expect(rows).toHaveLength(40)
    for (const row of rows) {
      const p = parseRow(row)!
      expect(p).not.toBeNull()
      expect(p.a.whole + p.b.whole).toBe(0)
      for (const f of [p.a, p.b]) {
        expect(f.denominator).toBeGreaterThanOrEqual(2)
        expect(f.denominator).toBeLessThanOrEqual(6)
        expect(f.numerator).toBeLessThanOrEqual(f.denominator)
      }
    }
  })

  it('makes unit fractions only', () => {
    const rows = makeProductRows({ ...DEFAULT_PRODUCT_PLAN, unitOnly: true }, 20, seeded(4))
    for (const row of rows) {
      const p = parseRow(row)!
      expect([p.a.numerator, p.b.numerator]).toEqual([1, 1])
    }
  })

  it('makes mixed numbers on either side, with whole cards from the range', () => {
    const plan = { ...DEFAULT_PRODUCT_PLAN, mixed: true, wholeCards: [2, 3] as [number, number] }
    const rows = makeProductRows(plan, 40, seeded(5))
    const sides = new Set<string>()
    for (const row of rows) {
      const p = parseRow(row)!
      const { card, cardSide } = roles(p)
      sides.add(cardSide)
      expect(card.whole).toBeGreaterThanOrEqual(2)
      expect(card.whole).toBeLessThanOrEqual(3)
      expect(card.numerator).toBeLessThan(card.denominator)
    }
    expect(sides).toEqual(new Set(['a', 'b']))
  })

  it('makes whole numbers from card denominator 1', () => {
    const plan = {
      ...DEFAULT_PRODUCT_PLAN,
      mixed: true,
      cardDenominators: [1, 1] as [number, number],
      wholeCards: [2, 3] as [number, number],
    }
    for (const row of makeProductRows(plan, 10, seeded(6))) {
      const { card } = roles(parseRow(row)!)
      expect(card).toMatchObject({ numerator: 0, denominator: 1 })
      expect(card.whole).toBeGreaterThanOrEqual(2)
    }
  })

  it('reads settings back, keeping ranges in their limits', () => {
    const plan = { ...DEFAULT_PRODUCT_PLAN, unitOnly: true, mixed: true, wholeCards: [1, 2] as [number, number] }
    expect(parseProductPlan(storeProductPlan(plan))).toEqual(plan)
    expect(parseProductPlan({ c: [0, 40], o: 'x', w: [9, 9] })).toMatchObject({
      cardDenominators: [1, 12],
      overlayDenominators: [2, 6],
      wholeCards: [3, 3],
    })
    expect(productPlanFits(DEFAULT_PRODUCT_PLAN)).toBe(true)
  })
})

describe('Multiplying fractions activities', () => {
  const activity = (changes: Partial<ProductActivity> = {}): ProductActivity => ({
    ...(newActivity('multiplying', seeded(1)) as ProductActivity),
    ...changes,
  })

  it('starts with 5 problems in blue and yellow', () => {
    const a = activity()
    expect(a.problems).toHaveLength(5)
    expect(a.colours).toEqual({ card: 'blue', overlay: 'yellow' })
    expect(isReady(a)).toBe(true)
  })

  it('round-trips through storage with its kind letter, colours and settings', () => {
    const a = activity({ title: 'Area', colours: { card: 'red', overlay: 'teal' }, mode: 'watch' })
    const stored = toStored(a)
    expect(stored.t).toBe('m')
    expect(fromStored(stored)).toEqual(a)
  })

  it('round-trips through the question set item', () => {
    const a = activity({ problems: [{ a: '2 1/3', b: '3/4' }, { a: '3/4', b: '3' }] })
    const back = fromItem(JSON.parse(JSON.stringify(toItem(a))))
    expect(back?.kind).toBe('multiplying')
    expect(back?.problems).toEqual(a.problems)
  })

  it("isn't ready while a row isn't a problem, and a student link drops such rows", async () => {
    const a = activity({ problems: [{ a: '1/2', b: '1/3' }, { a: '5/2', b: '' }] })
    expect(isReady(a)).toBe(false)
    expect(fromStored(toStored(a), { forStudent: true })?.problems).toEqual([{ a: '1/2', b: '1/3' }])
  })

  it('gives each student a fresh set of the same size with Randomize per student', () => {
    const a = activity({ perStudent: true })
    const one = studentProblems(a, seeded(10))
    expect(one).toHaveLength(5)
    expect(studentProblems(a, seeded(10))).toEqual(one)
  })

  it('reads a Fraction of a whole item, which carries no kind letter', () => {
    expect(fromStored({ n: '', p: [[1, 4, 20]] })?.kind).toBe('fractionOfWhole')
    expect(fromStored({ t: 'z', n: '', p: [] })).toBeNull()
  })
})
