// Multiplying fractions' steps, what each step's button needs, its hints, and Watch
// mode's way of playing each one with the same actions a student's taps would trigger.

import { ramp } from './autoplay.ts'
import { t, tn } from './i18n.ts'
import { fractionName } from './problem.ts'
import { cardCount, formatFactor, hasWholes, roles, type Factor, type Product } from './product.ts'

export type ProductStep =
  | 'question'
  | 'cards'
  | 'cardStrips'
  | 'cardShade'
  | 'overlayStrips'
  | 'overlayShade'
  | 'slide'
  | 'countAll'
  | 'countOverlap'
  | 'answer'

export const PRODUCT_STEPS: ProductStep[] = [
  'question',
  'cards',
  'cardStrips',
  'cardShade',
  'overlayStrips',
  'overlayShade',
  'slide',
  'countAll',
  'countOverlap',
  'answer',
]

/**
 * The steps this problem has, in order: Cards only for a mixed or whole number, and no
 * Card shade for a whole number, whose cards all come shaded.
 */
export function stepsFor(p: Product): ProductStep[] {
  const { card } = roles(p)
  return PRODUCT_STEPS.filter(
    (s) => (s !== 'cards' || hasWholes(card)) && (s !== 'cardShade' || card.numerator > 0),
  )
}

/** The value a step's button needs. */
export function productTarget(p: Product, step: ProductStep): number | null {
  const { card, overlay } = roles(p)
  switch (step) {
    case 'cards':
      return cardCount(card)
    case 'cardStrips':
      return card.denominator
    case 'cardShade':
      return card.numerator
    case 'overlayStrips':
      return overlay.denominator
    case 'overlayShade':
      return overlay.numerator
    case 'countAll':
      return card.denominator * overlay.denominator
    default:
      return null
  }
}

export type ProductHint = { text: string; pulse: boolean }

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
const pieces = (d: number) => (d === 1 ? t('wholes') : fractionName(d, 2))
const fracOf = (f: Factor) => `${f.numerator}/${f.denominator}`

/**
 * Hints get more direct with each wrong try (attempt 1, 2, 3+), but never set the
 * value. For Count all, `typed` is the number the student typed: every card's cells,
 * for a mixed number, gets "A whole is one card."
 */
export function productHint(p: Product, step: ProductStep, attempt: number, typed?: number): ProductHint | null {
  if (attempt < 1) return null
  const { card, overlay } = roles(p)
  const level = Math.min(attempt, 3)
  const written = formatFactor(card)
  const cards = cardCount(card)
  // hint.* lines in the player's language; a count's words change with it (tn).
  const c = { written, f: fracOf(card), w: card.whole, cards, d: card.denominator, pieces: pieces(card.denominator), Pieces: cap(pieces(card.denominator)) }
  const o = { f: fracOf(overlay), d: overlay.denominator, pieces: pieces(overlay.denominator), Pieces: cap(pieces(overlay.denominator)) }
  const texts: Partial<Record<ProductStep, [string, string]>> = {
    cards: [
      t('phint.cards1', c),
      card.numerator ? tn('phint.cards2mixed', card.whole, c) : tn('phint.cards2whole', cards, c),
    ],
    cardStrips: card.numerator
      ? [t('phint.bottom', c), tn('phint.strips2', card.denominator, c)]
      : [t('phint.wholeCut1'), t('phint.wholeCut2')],
    cardShade: [
      t('phint.shade1', c),
      tn(hasWholes(card) ? 'phint.shade2last' : 'phint.shade2', card.numerator, c),
    ],
    overlayStrips: [t('phint.bottom', o), tn('phint.strips2', overlay.denominator, o)],
    overlayShade: [t('phint.shade1', o), tn('phint.shade2', overlay.numerator, o)],
    countAll: [
      t('phint.count1'),
      t('phint.count2', { rows: tn('unit.rows', card.denominator), cells: tn('unit.cells', overlay.denominator) }),
    ],
  }
  const cells = card.denominator * overlay.denominator
  if (step === 'countAll' && cards > 1 && typed !== undefined && typed % cells === 0 && typed > cells)
    return { text: t('phint.oneCard'), pulse: false }
  const pair = texts[step]
  if (!pair) return null
  return { text: level === 1 ? pair[0] : pair[1], pulse: level >= 3 }
}

// --- Watch mode ---

/** What Watch mode needs from the problem on screen. */
export type ProductPlayer = {
  value(): number
  change(delta: number): void
  confirm(): void
  /** Card shade and Overlay shade: strips shaded so far, and shading the next. */
  shaded(): number
  shadeNext(): void
  /** Count all: types into the number box. */
  type(text: string): void
  /** Count overlap: the cards with overlap cells still to select, and dragging across one card's overlap. */
  cardsToSelect(): number[]
  dragCard(card: number): Promise<void>
  start(): void
  next(): void
  wait(ms: number): Promise<void>
  /** False once the student has gone Back, so the rest of the step is dropped. */
  current(): boolean
}

/** Plays one step from wherever it stands to the step's own button. */
export async function playProductStep(step: ProductStep, p: Product, player: ProductPlayer): Promise<void> {
  const target = productTarget(p, step)
  switch (step) {
    case 'question':
      return player.start()
    case 'cards':
    case 'cardStrips':
    case 'overlayStrips': {
      await player.wait(250)
      for (let n = 0; player.value() !== target; n += 1) {
        if (!player.current()) return
        player.change(player.value() < target! ? 1 : -1)
        await player.wait(ramp(n, 480, 0.92, 260))
      }
      await player.wait(300)
      if (player.current()) player.confirm()
      return
    }
    case 'cardShade':
    case 'overlayShade': {
      await player.wait(200)
      for (let n = 0; player.shaded() < target!; n += 1) {
        if (!player.current()) return
        player.shadeNext()
        await player.wait(ramp(n, 520, 0.9, 300))
      }
      await player.wait(400)
      if (player.current()) player.confirm()
      return
    }
    case 'slide':
      await player.wait(200)
      if (player.current()) player.confirm()
      return
    case 'countAll': {
      // Typed a digit at a time, as a student would.
      const digits = String(target)
      await player.wait(300)
      for (let i = 1; i <= digits.length; i++) {
        if (!player.current()) return
        player.type(digits.slice(0, i))
        await player.wait(380)
      }
      await player.wait(350)
      if (player.current()) player.confirm()
      return
    }
    case 'countOverlap': {
      // One drag across each card's overlap, card by card.
      await player.wait(200)
      for (const card of player.cardsToSelect()) {
        if (!player.current()) return
        await player.dragCard(card)
        await player.wait(250)
      }
      await player.wait(350)
      if (player.current()) player.confirm()
      return
    }
    case 'answer':
      return player.next()
  }
}
