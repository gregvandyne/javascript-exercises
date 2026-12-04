// The round lab sample a problem is worked on, and the words students see for it (in the player's language: i18n.ts).
// The samples replaced six foods (docs/decisions.md "Fraction Lab: lab samples instead of food"); a saved activity or
// link that names a food opens with the sample in its place (itemOf).
import { t, tn } from './i18n.ts'

export type Item = 'petri' | 'scope' | 'colony' | 'crystal' | 'beaker' | 'seeds'

/** Every item, in the order the editor lists them. The Petri dish is the default. */
export const ITEMS: Item[] = ['petri', 'scope', 'colony', 'crystal', 'beaker', 'seeds']

/** The food each sample took the place of, as saved activities and links may still name them. */
const FORMER: Record<string, Item> = { donut: 'petri', pizza: 'scope', cookie: 'colony', cake: 'crystal', watermelon: 'beaker', cheese: 'seeds' }

/** An item from a saved or sent name (a sample, or the food it replaced), or null for anything else. */
export function itemOf(value: unknown): Item | null {
  if (typeof value !== 'string') return null
  return ITEMS.find((item) => item === value) ?? (Object.hasOwn(FORMER, value) ? FORMER[value] : null)
}

export type ItemWords = {
  /** For a list of items to choose from: "Petri dish". */
  label: string
  /** More than one topping, as a prompt asks for them: "germs". */
  toppings: string
}

/** An item's words in the player's language (item.<item>, item.<item>.name, top.<item>.other). */
export const ITEM_WORDS: Record<Item, ItemWords> = Object.fromEntries(
  ITEMS.map((item) => [
    item,
    {
      get label() {
        return t(`item.${item}`)
      },
      get toppings() {
        return t(`top.${item}.other`)
      },
    },
  ]),
) as Record<Item, ItemWords>

/**
 * How an item's toppings arrive: thrown in an arc from the edge of the screen, or
 * popping up in place, for toppings that grow where they are (colonies, bubbles, sprouts).
 */
export type Arrival = 'throw' | 'pop'

export const ARRIVAL: Record<Item, Arrival> = {
  petri: 'throw',
  scope: 'throw',
  colony: 'pop',
  crystal: 'throw',
  beaker: 'pop',
  seeds: 'pop',
}

/** Reads `?item=scope`, `?item=seeds` (or a former food) and so on. Anything else is a Petri dish. */
export function itemFromParams(params: URLSearchParams): Item {
  return itemOf(params.get('item')) ?? 'petri'
}

/** "1 germ", "2 germs": the topping word for a count. */
export function toppingsFor(item: Item, count: number): string {
  return tn(`top.${item}`, count)
}
