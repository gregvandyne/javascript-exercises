// The round food a problem is worked on, and the words students see for it (in the player's language: i18n.ts).
import { t, tn } from './i18n.ts'

export type Item = 'donut' | 'pizza' | 'cookie' | 'cake' | 'watermelon' | 'cheese'

/** Every item, in the order the editor lists them. The donut is the default. */
export const ITEMS: Item[] = ['donut', 'pizza', 'cookie', 'cake', 'watermelon', 'cheese']

export type ItemWords = {
  /** For a list of items to choose from: "Donut". */
  label: string
  /** More than one topping, as a prompt asks for them: "sprinkles". */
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
 * popping up in place, for toppings that grow out of the food (seeds, holes).
 */
export type Arrival = 'throw' | 'pop'

export const ARRIVAL: Record<Item, Arrival> = {
  donut: 'throw',
  pizza: 'throw',
  cookie: 'throw',
  cake: 'throw',
  watermelon: 'pop',
  cheese: 'pop',
}

/** Reads `?item=pizza`, `?item=cheese` and so on. Anything else is a donut. */
export function itemFromParams(params: URLSearchParams): Item {
  const value = params.get('item')
  return ITEMS.find((item) => item === value) ?? 'donut'
}

/** "1 sprinkle", "2 sprinkles": the topping word for a count. */
export function toppingsFor(item: Item, count: number): string {
  return tn(`top.${item}`, count)
}
