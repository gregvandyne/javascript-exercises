// The kinds of fraction practice, in the order the New activity menu lists them.
// Each has its own problems, problem settings and student screens. Their words are in the player's language (i18n.ts).
import { t } from './i18n.ts'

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
    get title() {
      return t('kind.whole')
    },
    get tagline() {
      return t('kind.whole.tag')
    },
  },
  {
    name: 'multiplying',
    get title() {
      return t('kind.multiply')
    },
    get tagline() {
      return t('kind.multiply.tag')
    },
  },
]

export const kind = (name: KindName): Kind => KINDS.find((k) => k.name === name) ?? KINDS[0]
