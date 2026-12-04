import { t, tn } from './i18n.ts'
import { toppingsFor, type Item } from './items.ts'
import { fractionName, fractionWords, numberWord, shareOf, type Problem } from './problem.ts'

export type Step = 'question' | 'groups' | 'sprinkles' | 'count' | 'pick' | 'answer'

export const STEPS: Step[] = ['question', 'groups', 'sprinkles', 'count', 'pick', 'answer']

export function nextStep(step: Step): Step {
  return STEPS[Math.min(STEPS.indexOf(step) + 1, STEPS.length - 1)]
}


/** The value a step's confirm button needs. */
export function targetFor(problem: Problem, step: Step): number | null {
  switch (step) {
    case 'groups':
      return problem.denominator
    case 'sprinkles':
      return problem.whole
    case 'count':
      return shareOf(problem)
    case 'pick':
      return problem.numerator
    default:
      return null
  }
}

export type Hint = {
  text: string
  /** Pulse the control that moves toward the answer. */
  pulse: boolean
}

/** Hints get more direct with each wrong try (attempt 1, 2, 3+), but never set the value. */
export function hintFor(problem: Problem, step: Step, attempt: number, item: Item = 'petri'): Hint | null {
  if (attempt < 1) return null
  const { numerator: n, denominator: d, whole: w } = problem
  const pieces = fractionName(d, 2)
  const fw = fractionWords(problem)
  // Every place a hint may use, in words (English) or digits: hint.* in the player's language.
  const v = { n, d, w, nw: numberWord(n), f: `${n}/${d}`, pieces, Pieces: capitalise(pieces), fw, Fw: capitalise(fw), tops: toppingsFor(item, w) }
  const level = Math.min(attempt, 3)
  const texts: Partial<Record<Step, [string, string]>> = {
    groups: [t('hint.groups1', v), t('hint.groups2', v)],
    sprinkles: [t('hint.share1', v), t('hint.share2', v)],
    pick: [t('hint.pick1', v), tn('hint.pick2', n, v)],
  }
  const pair = texts[step]
  if (!pair) return null
  return { text: level === 1 ? pair[0] : pair[1], pulse: level >= 3 }
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}
