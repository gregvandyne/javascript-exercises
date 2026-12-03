// The kinds of fraction practice, in the order the New activity menu lists them.
// Each has its own problems, problem settings and student screens.

export type KindName = 'fractionOfWhole' | 'multiplying'

export type Kind = {
  name: KindName
  /** In the New activity menu, and an untitled activity's name. */
  title: string
  /** Under the title in the New activity menu. */
  tagline: string
}

export const KINDS: Kind[] = [
  {
    name: 'fractionOfWhole',
    title: 'Fraction of a whole',
    tagline: 'Cut a food into equal groups and share its toppings to find ¾ of 24.',
  },
  {
    name: 'multiplying',
    title: 'Multiplying fractions',
    tagline: 'Slide a see-through overlay onto shaded cards and count the cells to find ⅔ × ¾.',
  },
]

export const kind = (name: KindName): Kind => KINDS.find((k) => k.name === name) ?? KINDS[0]
