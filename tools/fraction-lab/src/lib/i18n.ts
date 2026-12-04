// The game's words in the 13 site languages. English (strings.ts) is the source and the fallback for a missing key; the
// others are tools/fraction-lab/i18n/<locale>.json, which build.mjs writes into the page's marked I18N block (a plain
// script before the app, `var I18N = {...}`, so server/services/tts-lines.js can read it as it reads every game's).
// The language is the player's site language (BRB.user.lang), set once in main.ts before the app mounts.
//   t('key', { n: 3 })        a line, its {places} filled
//   tn('key', 3, { ... })     a line that changes with a count: key.one, key.few, key.many, key.other (Intl.PluralRules)
import { EN } from './strings.ts'

type Table = Record<string, string>
type Vars = Record<string, string | number>

let lang = 'en'
let row: Table = EN
let rules = new Intl.PluralRules('en')

/** Use `code` (a site language: 'es', 'en-GB', 'zh-Hant'); any other is English. */
export function setLang(code: unknown): void {
  const all = (globalThis as { I18N?: Record<string, Table> }).I18N
  const want = typeof code === 'string' ? code : 'en'
  const own = all?.[want] ?? all?.[want.split('-')[0]]
  lang = own ? (all?.[want] ? want : want.split('-')[0]) : 'en'
  row = own ? { ...EN, ...own } : EN
  try {
    rules = new Intl.PluralRules(lang)
  } catch {
    rules = new Intl.PluralRules('en')
  }
}

export const currentLang = () => lang
/** English (en, en-GB) says numbers and fractions in words ("three fourths"); the others with digits ("3/4"). */
export const inWords = () => lang === 'en' || lang.startsWith('en-')

export function t(key: string, vars: Vars = {}): string {
  const s = row[key] ?? EN[key] ?? key
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

/** The form of `key` for `count`: key.one / key.two / key.few / key.many / key.other, as the language has them. */
export function tn(key: string, count: number, vars: Vars = {}): string {
  const form = `${key}.${rules.select(count)}`
  return t(row[form] !== undefined ? form : `${key}.other`, { n: count, ...vars })
}
