// Multiplying fractions' problem settings, and making a problem set from them.

import { fitRange, type Range } from './plan.ts'
import {
  formatFactor,
  MAX_DENOMINATOR,
  MAX_WHOLE_CARDS,
  MIN_DENOMINATOR,
  parseFactor,
  type Factor,
  type ProductRow,
} from './product.ts'

export type ProductPlan = {
  /** The card's denominator: 1 to 12. With Mixed numbers on, 1 makes whole numbers. */
  cardDenominators: Range
  /** The overlay's denominator: 1 to 12. */
  overlayDenominators: Range
  /** Every numerator is 1 (a mixed number's fraction too). */
  unitOnly: boolean
  /** The cards are a mixed or whole number, with whole cards from the range below. */
  mixed: boolean
  wholeCards: Range
}

export const DEFAULT_PRODUCT_PLAN: ProductPlan = {
  cardDenominators: [2, 6],
  overlayDenominators: [2, 6],
  unitOnly: false,
  mixed: false,
  wholeCards: [1, 3],
}

export const PRODUCT_DENOMINATOR_LIMITS: Range = [MIN_DENOMINATOR, MAX_DENOMINATOR]
export const WHOLE_CARD_LIMITS: Range = [1, MAX_WHOLE_CARDS]

export function parseProductPlan(data: unknown): ProductPlan {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const range = (value: unknown, fallback: Range, limits: Range): Range =>
    Array.isArray(value) && value.length === 2 ? fitRange([Number(value[0]), Number(value[1])], limits) : fallback
  return {
    cardDenominators: range(d.c, DEFAULT_PRODUCT_PLAN.cardDenominators, PRODUCT_DENOMINATOR_LIMITS),
    overlayDenominators: range(d.o, DEFAULT_PRODUCT_PLAN.overlayDenominators, PRODUCT_DENOMINATOR_LIMITS),
    unitOnly: d.u === 1,
    mixed: d.m === 1,
    wholeCards: range(d.w, DEFAULT_PRODUCT_PLAN.wholeCards, WHOLE_CARD_LIMITS),
  }
}

export function storeProductPlan(plan: ProductPlan): Record<string, unknown> {
  return {
    c: plan.cardDenominators,
    o: plan.overlayDenominators,
    ...(plan.unitOnly ? { u: 1 } : {}),
    ...(plan.mixed ? { m: 1, w: plan.wholeCards } : {}),
  }
}

/** Written and read back, so 1 whole card comes out as 1/1, as typing "1" would. */
const tidy = (f: Factor): Factor => parseFactor(formatFactor(f))!

/** Every card factor the plan allows, grouped by denominator so each gets a fair chance. */
function cardChoices(plan: ProductPlan): Factor[][] {
  const groups: Factor[][] = []
  const [lo, hi] = plan.cardDenominators
  for (let denominator = lo; denominator <= hi; denominator++) {
    const group: Factor[] = []
    if (plan.mixed) {
      const [wLo, wHi] = plan.wholeCards
      for (let whole = wLo; whole <= wHi; whole++) {
        // Denominator 1 is a whole number: whole cards and no fraction part.
        if (denominator === 1) group.push(tidy({ whole, numerator: 0, denominator: 1 }))
        else for (let n = 1; n <= (plan.unitOnly ? 1 : denominator - 1); n++) group.push({ whole, numerator: n, denominator })
      }
    } else {
      for (let n = 1; n <= (plan.unitOnly ? 1 : denominator); n++) group.push({ whole: 0, numerator: n, denominator })
    }
    if (group.length) groups.push(group)
  }
  return groups
}

/** Every overlay factor: a fraction up to 1, grouped by denominator. */
function overlayChoices(plan: ProductPlan): Factor[][] {
  const groups: Factor[][] = []
  const [lo, hi] = plan.overlayDenominators
  for (let denominator = lo; denominator <= hi; denominator++) {
    const group: Factor[] = []
    for (let n = 1; n <= (plan.unitOnly ? 1 : denominator); n++) group.push({ whole: 0, numerator: n, denominator })
    groups.push(group)
  }
  return groups
}

/** True when the plan allows at least one problem. */
export const productPlanFits = (plan: ProductPlan) => cardChoices(plan).length > 0 && overlayChoices(plan).length > 0

/**
 * `count` problems from the plan, in random order. With Mixed numbers on, the mixed
 * number is written first or second at random; the cards are always the mixed number.
 * A problem only repeats once the plan has run out of new ones. Empty when nothing fits.
 */
export function makeProductRows(plan: ProductPlan, count: number, random: () => number = Math.random): ProductRow[] {
  const cards = cardChoices(plan)
  const overlays = overlayChoices(plan)
  if (!cards.length || !overlays.length) return []
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
  const total = cards.reduce((s, g) => s + g.length, 0) * overlays.reduce((s, g) => s + g.length, 0)
  const rows: ProductRow[] = []
  const key = (r: ProductRow) => `${r.a}×${r.b}`
  const make = (): ProductRow => {
    const card = formatFactor(pick(pick(cards)))
    const overlay = formatFactor(pick(pick(overlays)))
    return plan.mixed && random() < 0.5 ? { a: overlay, b: card } : { a: card, b: overlay }
  }
  for (let i = 0; i < count; i++) {
    const fresh = rows.length % total
    const recent = new Set(rows.slice(rows.length - fresh).map(key))
    let next = make()
    for (let tries = 0; tries < 30 && recent.has(key(next)); tries++) next = make()
    rows.push(next)
  }
  return rows
}
