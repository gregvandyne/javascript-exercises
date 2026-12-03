// Multiplying fractions: a problem is two factors, as the teacher wrote them. One factor
// is shown as cards (a mixed or whole number is several cards side by side) and the
// other as an overlay laid over every card. The product is read off the cells: the cells
// of one card make its denominator, and the overlap across every card its numerator.

export const MIN_DENOMINATOR = 1
export const MAX_DENOMINATOR = 12
/** The most whole cards a mixed or whole number can have. */
export const MAX_WHOLE_CARDS = 3

/** A number written as whole + numerator/denominator: 2 1/3, 3 (3 + 0/1) or 2/3 (0 + 2/3). */
export type Factor = { whole: number; numerator: number; denominator: number }

/** A problem row as typed in the editor or carried in a link: each factor as text. */
export type ProductRow = { a: string; b: string }

/** A problem that makes sense, in the order it's written. */
export type Product = { a: Factor; b: Factor }

// --- reading and writing factors ---

/**
 * "2 1/3", "3" or "2/3" as a factor, or null if it isn't one of those shapes. "1" is
 * read as 1/1, a fully shaded card or overlay, so it can sit on either side.
 */
export function parseFactor(text: string): Factor | null {
  const t = text.trim().replace(/\s+/g, ' ')
  let m = t.match(/^(\d+)$/)
  if (m) {
    const whole = Number(m[1])
    return whole === 1 ? { whole: 0, numerator: 1, denominator: 1 } : { whole, numerator: 0, denominator: 1 }
  }
  m = t.match(/^(\d+) ?\/ ?(\d+)$/)
  if (m) return { whole: 0, numerator: Number(m[1]), denominator: Number(m[2]) }
  m = t.match(/^(\d+) (\d+) ?\/ ?(\d+)$/)
  if (m) return { whole: Number(m[1]), numerator: Number(m[2]), denominator: Number(m[3]) }
  return null
}

/** "2 1/3", "3", "2/3". */
export function formatFactor({ whole, numerator, denominator }: Factor): string {
  if (!numerator) return String(whole)
  return whole ? `${whole} ${numerator}/${denominator}` : `${numerator}/${denominator}`
}

/** True for a mixed or whole number: it has whole cards. */
export const hasWholes = (f: Factor) => f.whole > 0

/** The factor as one fraction: 2 1/3 → 7/3, 3 → 3/1. */
export function improper(f: Factor): { numerator: number; denominator: number } {
  return { numerator: f.whole * f.denominator + f.numerator, denominator: f.denominator }
}

export function parseRow(row: ProductRow): Product | null {
  const a = parseFactor(row.a)
  const b = parseFactor(row.b)
  if (!a || !b) return null
  const product = { a, b }
  return isValidProduct(product) ? product : null
}

export const formatProduct = (p: Product): ProductRow => ({ a: formatFactor(p.a), b: formatFactor(p.b) })

// --- what makes a problem ---

export type ProductIssue = {
  side: 'a' | 'b' | 'both'
  message: string
  /** A rewrite of that side that would work, for a one-tap fix. */
  suggestion?: string
}

const isInt = Number.isInteger

/** Why one factor can't be used on its own, in a teacher's words. */
function factorIssue(text: string): Omit<ProductIssue, 'side'> | null {
  if (!text.trim()) return { message: 'Type a fraction, mixed number or whole number, like 2/3, 2 1/3 or 3.' }
  const f = parseFactor(text)
  if (!f) return { message: `“${text.trim()}” isn’t a fraction, mixed number or whole number. Write it like 2/3, 2 1/3 or 3.` }
  const { whole, numerator, denominator } = f
  if (!isInt(denominator) || denominator < MIN_DENOMINATOR || denominator > MAX_DENOMINATOR) {
    return { message: `The denominator must be from ${MIN_DENOMINATOR} to ${MAX_DENOMINATOR}, so a card has at most ${MAX_DENOMINATOR} strips.` }
  }
  if (whole > MAX_WHOLE_CARDS) {
    return { message: `A mixed or whole number can be at most ${MAX_WHOLE_CARDS} and a bit, so its cards still fit on the screen.` }
  }
  if (whole === 0) {
    if (numerator < 1) return { message: 'The numerator must be 1 or more.' }
    if (numerator > denominator) {
      const extra = Math.floor(numerator / denominator)
      const left = numerator % denominator
      const mixed = formatFactor({ whole: extra, numerator: left, denominator: left ? denominator : 1 })
      return extra <= MAX_WHOLE_CARDS
        ? { message: `${numerator}/${denominator} is more than one whole: write it as a mixed number.`, suggestion: mixed }
        : { message: `${numerator}/${denominator} is more than ${MAX_WHOLE_CARDS + 1} wholes, too many cards to fit.` }
    }
    return null
  }
  if (numerator && denominator < 2) return { message: 'A mixed number’s fraction needs a denominator of 2 or more.' }
  if (numerator >= denominator) {
    return { message: `In a mixed number the fraction is less than one: ${numerator}/${denominator} isn’t.` }
  }
  return null
}

/** Why a row can't be used. Empty exactly when it parses to a valid problem. */
export function productIssues(row: ProductRow): ProductIssue[] {
  const issues: ProductIssue[] = []
  for (const side of ['a', 'b'] as const) {
    const issue = factorIssue(row[side])
    if (issue) issues.push({ side, ...issue })
  }
  if (issues.length) return issues
  const a = parseFactor(row.a)!
  const b = parseFactor(row.b)!
  if (hasWholes(a) && hasWholes(b)) {
    issues.push({
      side: 'both',
      message: 'Only one of the two can be a mixed or whole number; the other is shown as an overlay, so it’s a fraction up to 1.',
    })
  }
  return issues
}

export function isValidProduct({ a, b }: Product): boolean {
  return productIssues(formatProduct({ a, b })).length === 0
}

// --- the model ---

/**
 * Which factor is the cards and which the overlay. A mixed or whole number is always the
 * cards, whichever side it's written on; with two fractions, the first is the card.
 */
export function roles(p: Product): { card: Factor; overlay: Factor; cardSide: 'a' | 'b' } {
  return hasWholes(p.b) && !hasWholes(p.a)
    ? { card: p.b, overlay: p.a, cardSide: 'b' }
    : { card: p.a, overlay: p.b, cardSide: 'a' }
}

/** How many cards: one per whole, and one for the fraction part. */
export const cardCount = (card: Factor) => card.whole + (card.numerator > 0 ? 1 : 0)

/** Rows shaded on card `index` (from 0): every row of a whole card, the numerator's on the last. */
export function shadedRowsOn(card: Factor, index: number): number {
  return index < card.whole ? card.denominator : card.numerator
}

/** The product, unsimplified: the cells of one card over the overlap across every card. */
export function productOf(p: Product): { numerator: number; denominator: number } {
  const { card, overlay } = roles(p)
  return {
    numerator: improper(card).numerator * overlay.numerator,
    denominator: card.denominator * overlay.denominator,
  }
}

/** A fraction more than one as a mixed number, unsimplified: 21/12 → 1 9/12, 6/2 → 3. */
export function asMixed(numerator: number, denominator: number): string | null {
  if (numerator < denominator || denominator === 1) return null
  const whole = Math.floor(numerator / denominator)
  const left = numerator % denominator
  return left ? `${whole} ${left}/${denominator}` : String(whole)
}

const frac = (f: { numerator: number; denominator: number }) => `${f.numerator}/${f.denominator}`

/**
 * The answer's lines: "2 1/3 × 3/4 = 7/3 × 3/4 = 21/12 = 1 9/12" and "7 × 3 = 21 and
 * 3 × 4 = 12". Nothing is simplified.
 */
export function answerLines(p: Product): { equation: string; working: string } {
  const answer = productOf(p)
  const parts = [`${formatFactor(p.a)} × ${formatFactor(p.b)}`]
  if (hasWholes(p.a) || hasWholes(p.b)) parts.push(`${frac(improper(p.a))} × ${frac(improper(p.b))}`)
  parts.push(frac(answer))
  const mixed = asMixed(answer.numerator, answer.denominator)
  if (mixed) parts.push(mixed)
  const a = improper(p.a)
  const b = improper(p.b)
  return {
    equation: parts.join(' = '),
    working: `${a.numerator} × ${b.numerator} = ${answer.numerator} and ${a.denominator} × ${b.denominator} = ${answer.denominator}`,
  }
}

// --- colours ---

export type Colour = 'blue' | 'yellow' | 'red' | 'green' | 'orange' | 'purple' | 'pink' | 'teal'

/** The palette a teacher picks the card and overlay colours from. */
export const COLOURS: Record<Colour, { label: string; hex: string }> = {
  blue: { label: 'Blue', hex: '#4aa3ff' },
  yellow: { label: 'Yellow', hex: '#ffe14d' },
  red: { label: 'Red', hex: '#ff6b6b' },
  green: { label: 'Green', hex: '#5fd38a' },
  orange: { label: 'Orange', hex: '#ffa94d' },
  purple: { label: 'Purple', hex: '#b48cff' },
  pink: { label: 'Pink', hex: '#ff8cc6' },
  teal: { label: 'Teal', hex: '#3fd0d4' },
}

export const COLOUR_NAMES = Object.keys(COLOURS) as Colour[]

export type Colours = { card: Colour; overlay: Colour }

export const DEFAULT_COLOURS: Colours = { card: 'blue', overlay: 'yellow' }

export const isColour = (value: unknown): value is Colour => typeof value === 'string' && value in COLOURS

/**
 * The overlap's colour: the two mixed as a see-through sheet mixes them, by multiplying
 * each channel (blue and yellow make green, red and yellow orange).
 */
export function mixColours(a: string, b: string): string {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const [x, y] = [channels(a), channels(b)]
  return '#' + x.map((c, i) => Math.round((c * y[i]) / 255).toString(16).padStart(2, '0')).join('')
}

/** The three shades an activity's cards are drawn in. */
export function shades(colours: Colours) {
  const card = COLOURS[colours.card].hex
  const overlay = COLOURS[colours.overlay].hex
  return { card, overlay, overlap: mixColours(card, overlay) }
}
