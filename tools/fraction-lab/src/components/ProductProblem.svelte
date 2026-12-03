<script lang="ts">
  import { untrack } from 'svelte'
  import { stepHistory, type StepState } from '../lib/stepHistory'
  import { fly, scale } from 'svelte/transition'
  // One Multiplying fractions problem, worked through its steps: lay out the cards, cut
  // and shade them, cut and shade the overlay, slide it onto every card, then count the
  // cells of one card (the denominator) and the overlap across every card (the numerator).
  // The student page shows one of these for each problem in the set, in turn.
  import AreaSquare, { type Box } from './AreaSquare.svelte'
  import Confetti from './Confetti.svelte'
  import ProductIsland, { type ProductHighlight } from './ProductIsland.svelte'
  import Stepper from './Stepper.svelte'
  import { fractionName } from '../lib/problem'
  import {
    answerLines,
    cardCount,
    hasWholes,
    MAX_DENOMINATOR,
    MAX_WHOLE_CARDS,
    productOf,
    roles,
    shades as shadesOf,
    type Colours,
    type Product,
  } from '../lib/product'
  import {
    PRODUCT_STEPS,
    playProductStep,
    productHint,
    productTarget,
    stepsFor,
    type ProductStep,
  } from '../lib/productSteps'
  import { isMuted, play, setMuted, stepDown, stepUp, swoosh, unlockAudio } from '../lib/sound'

  type Props = {
    problem: Product
    colours: Colours
    /** Watch mode: no −/+ or taps; each press plays the next step by itself. */
    watch: boolean
    /** This problem's place in the set, from 0, and how many there are. */
    index: number
    total: number
    /** The activity's title, shown with "Problem 2 of 5" on the question. */
    title?: string
    /** Next! on the answer: on to the next problem, or the end screen after the last. */
    onNext: () => void
  }

  const props: Props = $props()
  // A problem's props don't change: the student page makes a new one for each problem.
  const { problem, colours, watch, index, total, title = '', onNext } = untrack(() => props)
  const shades = shadesOf(colours)
  const { card, overlay } = roles(problem)
  const STEPS = stepsFor(problem)
  const CARDS = cardCount(card)
  /** The card the fraction part is shaded on: the last one (or the only one). */
  const LAST = CARDS - 1
  const product = productOf(problem)
  const lines = answerLines(problem)
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  let step = $state<ProductStep>('question')
  /** How many cards are laid out (Cards step), and whether Lay out! has been pressed. */
  let cards = $state(hasWholes(card) ? 1 : CARDS)
  let laidOut = $state(!hasWholes(card))
  let cardRows = $state(1)
  let cardCut = $state(false)
  /** Strips shaded on the last card. */
  let cardShaded = $state(new Set<number>())
  let overlayColumns = $state(1)
  let overlayCut = $state(false)
  let overlayShaded = $state(new Set<number>())
  let slid = $state(false)
  /** Count all: the number the student has typed. */
  let typed = $state('')
  /** Count all: cells marked to help count, as "card:row:column"; marking fills the box. */
  let marked = $state(new Set<string>())
  /** Count overlap: the selected cells, as "card:row:column". */
  let selected = $state(new Set<string>())
  /** Watch mode's drag across one card's overlap, as it grows. */
  let watchDrag = $state<{ card: number; box: Box } | null>(null)
  /** The number a wrong Count all was given, for its hint. */
  let missedWith = $state<number | undefined>()
  let attempts = $state(0)
  let wobble = $state(false)
  let busy = $state(false)
  let autoplaying = $state(false)
  let muted = $state(isMuted())
  let showAnswer = $state(false)
  let confetti: Confetti | undefined = $state()

  const at = (s: ProductStep) => PRODUCT_STEPS.indexOf(s)
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)

  const hint = $derived(productHint(problem, step, attempts, missedWith))
  const target = $derived(productTarget(problem, step))

  const highlight: ProductHighlight = $derived(
    (
      {
        cards: 'cardWhole',
        cardStrips: 'cardDenominator',
        cardShade: 'cardNumerator',
        overlayStrips: 'overlayDenominator',
        overlayShade: 'overlayNumerator',
      } as Partial<Record<ProductStep, ProductHighlight>>
    )[step] ?? null,
  )

  /** Rows shaded on card `c` as it stands: every row of a whole card once laid out, the student's on the last. */
  function shadedOn(c: number): Set<number> {
    if (c < card.whole) return laidOut ? new Set(range(cardRows)) : new Set()
    return c === LAST && card.numerator ? cardShaded : new Set()
  }

  const cellKey = (c: number, r: number, col: number) => `${c}:${r}:${col}`
  const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b)

  /** A cell is in the overlap when its row is shaded on its card and its column on the overlay. */
  const isOverlap = (c: number, r: number, col: number) => shadedOn(c).has(r) && overlayShaded.has(col)

  /** Every overlap cell, card by card, top down, left to right. */
  const overlapCells = $derived(
    range(CARDS).flatMap((c) => sorted(shadedOn(c)).flatMap((r) => sorted(overlayShaded).map((col) => [c, r, col] as const))),
  )

  /** Count all needs a number typed; Count overlap stops until every overlap cell is selected. */
  const allCounted = $derived(
    step === 'countAll' ? typed !== '' : step === 'countOverlap' ? selected.size === overlapCells.length : true,
  )

  /** Card `c`'s cells in `set`, as "row:column". */
  const cellsOn = (set: Set<string>, c: number) =>
    new Set([...set].filter((k) => k.startsWith(`${c}:`)).map((k) => k.slice(k.indexOf(':') + 1)))
  const selectedOn = (c: number) => cellsOn(selected, c)

  function promptFor(s: ProductStep): string {
    const name = (d: number, n = 2) => (d === 1 ? 'wholes' : fractionName(d, n))
    return {
      question: '',
      cards: 'How many cards do we need?',
      cardStrips: `How many strips is each card cut into?`,
      cardShade: `How many ${name(card.denominator)} do we shade?`,
      overlayStrips: 'How many strips is the overlay cut into?',
      overlayShade: `How many ${name(overlay.denominator)} do we shade?`,
      slide: CARDS > 1 ? 'Slide the overlay onto every card.' : 'Slide the overlay onto the card.',
      countAll: 'How many cells make one whole?',
      countOverlap: 'How many cells are in the overlap?',
      answer: '',
    }[s]
  }

  const instruction = $derived(
    watch
      ? ''
      : step === 'cardShade'
        ? `Tap or drag the strips to shade${hasWholes(card) ? ' on the last card' : ''}.`
        : step === 'overlayShade'
          ? 'Tap or drag the strips to shade.'
          : step === 'countAll'
            ? 'Type the number, or tap and drag the cells.'
            : step === 'countOverlap'
              ? 'Tap or drag across the overlap cells.'
              : '',
  )

  const pulse = $derived.by((): 'minus' | 'plus' | null => {
    if (!hint?.pulse || target === null) return null
    const value = step === 'cards' ? cards : step === 'cardStrips' ? cardRows : overlayColumns
    return value < target ? 'plus' : 'minus'
  })

  /** On the third hint, the strips to tap: unshaded ones when too few, shaded ones when too many. */
  const pulseStrips = $derived.by(() => {
    if (!hint?.pulse || (step !== 'cardShade' && step !== 'overlayShade')) return new Set<number>()
    const [shaded, strips, want] =
      step === 'cardShade' ? [cardShaded, cardRows, card.numerator] : [overlayShaded, overlayColumns, overlay.numerator]
    const tooFew = shaded.size < want
    return new Set(range(strips).filter((s) => shaded.has(s) !== tooFew))
  })

  function wait(ms: number) {
    return new Promise<void>((resolve) => setTimeout(resolve, ms))
  }

  function nextStepAfter(s: ProductStep): ProductStep {
    return STEPS[Math.min(STEPS.indexOf(s) + 1, STEPS.length - 1)]
  }

  async function advance(delay = 0, sound: 'whoosh' | 'intro' = 'whoosh') {
    busy = true
    const run = epoch
    await wait(delay)
    if (run !== epoch) return
    attempts = 0
    hintShown = false
    missedWith = undefined
    step = nextStepAfter(step)
    autoplaying = false
    pushStep(step)
    play(sound, { volume: sound === 'intro' ? 0.8 : 0.35 })
    busy = false
    if (step === 'answer') celebrate()
  }

  // --- Step history (lib/stepHistory.ts) ---
  // Each step gets its own history entry, so the step-back button returns to the step before. Forward
  // is ignored, because a later step can't be rebuilt from the address alone.
  let epoch = 0

  function pushStep(s: ProductStep) {
    stepHistory.push({ step: s, p: index })
  }

  // Each problem starts from its question.
  stepHistory.replace({ step: 'question', p: index })

  let leaving = false
  $effect(() => stepHistory.listen((state) => onHistory({ state })))
  /** The step-back button (in place of the browser's Back, which belongs to the play page here). */
  let canStepBack = $state(false)
  $effect(() => {
    void step
    canStepBack = stepHistory.canBack(index)
  })

  function onHistory(event: { state: StepState }) {
    if ((event.state?.p ?? 0) !== index) return
    const back: ProductStep = STEPS.includes(event.state?.step) ? event.state.step : 'question'
    if (leaving && back === 'question') {
      leaving = false
      return onNext()
    }
    if (STEPS.indexOf(back) > STEPS.indexOf(step)) stepHistory.back()
    else if (back !== step) goBackTo(back)
  }

  /** Puts everything back as it was when `back` began. */
  function goBackTo(back: ProductStep) {
    epoch += 1
    busy = false
    autoplaying = false
    attempts = 0
    hintShown = false
    showAnswer = false
    confetti?.clear()
    const b = at(back)
    watchDrag = null
    missedWith = undefined
    if (b <= at('countOverlap')) selected = new Set()
    if (b <= at('countAll')) {
      typed = ''
      marked = new Set()
    }
    if (b <= at('slide')) slid = false
    if (b <= at('overlayShade')) overlayShaded = new Set()
    if (b <= at('overlayStrips')) overlayCut = false
    if (b < at('overlayStrips')) overlayColumns = 1
    if (b <= at('cardShade')) cardShaded = new Set()
    if (b <= at('cardStrips')) cardCut = false
    if (b < at('cardStrips')) cardRows = 1
    if (b <= at('cards')) laidOut = !hasWholes(card)
    if (back === 'question') cards = hasWholes(card) ? 1 : CARDS
    step = back
    play('whoosh', { volume: 0.35 })
  }

  // --- Hints ---
  const HINT_SECONDS = 4
  let hintShown = $state(false)
  let hintTimer = 0

  function miss() {
    attempts += 1
    play('wrong')
    hintShown = true
    clearTimeout(hintTimer)
    hintTimer = setTimeout(() => (hintShown = false), HINT_SECONDS * 1000)
    shake()
  }

  function shake() {
    if (reduceMotion) return
    wobble = false
    requestAnimationFrame(() => (wobble = true))
    setTimeout(() => (wobble = false), 520)
  }

  // --- the steps ---
  function start() {
    unlockAudio()
    advance(0, 'intro')
  }

  /** −/+ on Cards, Card strips and Overlay strips. */
  function change(delta: number) {
    // Once a step is confirmed it's playing out, and its value must stay as checked.
    if (busy) return
    const [value, max] =
      step === 'cards' ? [cards, MAX_WHOLE_CARDS + 1] : step === 'cardStrips' ? [cardRows, MAX_DENOMINATOR] : [overlayColumns, MAX_DENOMINATOR]
    const next = value + delta
    if (next < 1 || next > max) return play('limit')
    if (step === 'cards') cards = next
    else if (step === 'cardStrips') cardRows = next
    else overlayColumns = next
    if (delta > 0) stepUp(next - 1)
    else stepDown(next - 1)
  }

  const value = () => (step === 'cards' ? cards : step === 'cardStrips' ? cardRows : overlayColumns)

  function layOut() {
    if (cards !== CARDS) return miss()
    laidOut = true
    play('pop')
    advance(700)
  }

  function cut() {
    if (step === 'cardStrips' ? cardRows !== card.denominator : overlayColumns !== overlay.denominator) return miss()
    if (step === 'cardStrips') cardCut = true
    else overlayCut = true
    play('chop')
    advance(800)
  }

  function toggleStrip(strip: number) {
    const shaded = new Set(step === 'cardShade' ? cardShaded : overlayShaded)
    if (shaded.has(strip)) {
      shaded.delete(strip)
      stepDown(shaded.size)
    } else {
      shaded.add(strip)
      play('pop')
    }
    if (step === 'cardShade') cardShaded = shaded
    else overlayShaded = shaded
  }

  /** Watch mode and the keyboard: shade the next strip from the top (or the left). */
  function shadeNext() {
    const [shaded, strips] = step === 'cardShade' ? [cardShaded, cardRows] : [overlayShaded, overlayColumns]
    const next = range(strips).find((s) => !shaded.has(s))
    if (next === undefined) return play('limit')
    toggleStrip(next)
  }

  function unshadeLast() {
    const shaded = step === 'cardShade' ? cardShaded : overlayShaded
    const last = [...shaded].sort((a, b) => b - a)[0]
    if (last === undefined) return play('limit')
    toggleStrip(last)
  }

  function shade() {
    const [shaded, want] = step === 'cardShade' ? [cardShaded, card.numerator] : [overlayShaded, overlay.numerator]
    if (shaded.size !== want) return miss()
    play('success', { volume: 0.4 })
    advance(600)
  }

  async function slide() {
    busy = true
    slid = true
    // A copy of the overlay slides onto each card in turn, left to right.
    for (let c = 0; c < CARDS; c++) setTimeout(() => swoosh(0.5, 1 + c * 0.08), c * SLIDE_GAP)
    advance(reduceMotion ? 300 : SLIDE_GAP * (CARDS - 1) + 1000)
  }

  /** Count overlap: a tap toggles one cell; a drag adds a rectangle of them. */
  function select(c: number, cells: [number, number][], how: 'toggle' | 'add') {
    const next = new Set(selected)
    for (const [r, col] of cells) {
      const k = cellKey(c, r, col)
      if (how === 'toggle' && next.has(k)) next.delete(k)
      else next.add(k)
    }
    const grew = next.size > selected.size
    selected = next
    if (grew) play('pop', { rate: Math.min(1.8, 0.9 + next.size * 0.02) })
    else stepDown(0)
  }

  /** Count all: a tap toggles any cell, a drag adds a rectangle, and the box shows how many are marked. */
  function mark(c: number, cells: [number, number][], how: 'toggle' | 'add') {
    const next = new Set(marked)
    for (const [r, col] of cells) {
      const k = cellKey(c, r, col)
      if (how === 'toggle' && next.has(k)) next.delete(k)
      else next.add(k)
    }
    const grew = next.size > marked.size
    marked = next
    typed = next.size ? String(next.size) : ''
    if (grew) play('pop', { rate: Math.min(1.8, 0.9 + next.size * 0.02) })
    else stepDown(0)
  }

  /** A tap or a drag that found no overlap cell. */
  function refuse() {
    play('limit', { volume: 0.4 })
    shake()
  }

  /** The keyboard: select the next overlap cell. */
  function selectNext() {
    const next = overlapCells.find(([c, r, col]) => !selected.has(cellKey(c, r, col)))
    if (!next) return play('limit')
    select(next[0], [[next[1], next[2]]], 'add')
  }

  /** Puts the cursor in the count box once it's on screen, opening a phone's number pad. */
  function focusOnStart(node: HTMLInputElement, on: boolean) {
    if (on) setTimeout(() => node.focus({ preventScroll: true }), 450)
  }

  /** Count all: digits only, three at most. */
  function onType(event: Event & { currentTarget: HTMLInputElement }) {
    typed = event.currentTarget.value.replace(/\D/g, '').slice(0, 3)
    event.currentTarget.value = typed
  }

  function doneCounting() {
    if (!allCounted) return
    if (step === 'countAll') {
      const n = Number(typed)
      if (n !== target) {
        missedWith = n
        return miss()
      }
      play('success', { volume: 0.4 })
    }
    advance(200)
  }

  // --- Watch mode's drags ---
  const cardsToSelect = () => range(CARDS).filter((c) => overlapCells.some(([cc, r, col]) => cc === c && !selected.has(cellKey(c, r, col))))

  /** Drags from the top-left of card `c`'s overlap to its bottom-right, then selects it. */
  async function dragCard(c: number) {
    const run = epoch
    const cells = overlapCells.filter(([cc]) => cc === c).map(([, r, col]) => [r, col] as [number, number])
    if (!cells.length) return
    const rs = cells.map(([r]) => r)
    const cs = cells.map(([, col]) => col)
    const [r0, r1, c0, c1] = [Math.min(...rs), Math.max(...rs), Math.min(...cs), Math.max(...cs)]
    const steps = Math.max(r1 - r0, c1 - c0)
    for (let i = 0; i <= steps; i++) {
      if (run !== epoch) return
      watchDrag = { card: c, box: { r0, c0, r1: Math.min(r1, r0 + i), c1: Math.min(c1, c0 + i) } }
      await wait(reduceMotion ? 0 : 110)
    }
    if (run !== epoch) return
    watchDrag = null
    select(c, cells, 'add')
  }

  // --- Answer ---
  async function celebrate() {
    const run = epoch
    await wait(500)
    if (run !== epoch) return
    play('success')
    play('cheer', { volume: 0.7 })
    confetti?.burst({ few: reduceMotion })
    showAnswer = true
  }

  function next() {
    play('click')
    const steps = STEPS.indexOf(step)
    if (steps > 0) {
      leaving = true
      stepHistory.go(-steps)
    } else onNext()
  }

  // --- Controls ---
  function confirmStep() {
    if (busy || autoplaying) return
    if (watch) return watchStep()
    if (step === 'question') start()
    else if (step === 'cards') layOut()
    else if (step === 'cardStrips' || step === 'overlayStrips') cut()
    else if (step === 'cardShade' || step === 'overlayShade') shade()
    else if (step === 'slide') slide()
    else if (step === 'countAll' || step === 'countOverlap') doneCounting()
    else next()
  }

  /** The step's own action, as a student's press of its button would run it. */
  function act() {
    if (step === 'question') start()
    else if (step === 'cards') layOut()
    else if (step === 'cardStrips' || step === 'overlayStrips') cut()
    else if (step === 'cardShade' || step === 'overlayShade') shade()
    else if (step === 'slide') slide()
    else if (step === 'countAll' || step === 'countOverlap') doneCounting()
  }

  // --- Watch mode ---
  function watchStep() {
    const run = epoch
    if (step !== 'question' && step !== 'answer') autoplaying = true
    if (step === 'question') unlockAudio()
    void playProductStep(step, problem, {
      value,
      change,
      confirm: act,
      shaded: () => (step === 'cardShade' ? cardShaded.size : overlayShaded.size),
      shadeNext,
      type: (text) => (typed = text),
      cardsToSelect,
      dragCard,
      start,
      next,
      wait,
      current: () => run === epoch,
    })
  }

  function onKey(event: KeyboardEvent) {
    if (busy || autoplaying || (event.repeat && event.key === 'Enter')) return
    // The count box handles its own keys.
    if ((event.target as Element).closest?.('input')) return
    const more = ['+', '=', 'ArrowRight', 'ArrowUp'].includes(event.key)
    const less = ['-', '_', 'ArrowLeft', 'ArrowDown'].includes(event.key)
    if (more || less) {
      event.preventDefault()
      if (watch) return
      if (step === 'cards' || step === 'cardStrips' || step === 'overlayStrips') change(more ? 1 : -1)
      else if (step === 'cardShade' || step === 'overlayShade') (more ? shadeNext : unshadeLast)()
      else if (step === 'countOverlap' && more) selectNext()
    } else if (event.key === 'Enter' || event.key === ' ') {
      if ((event.target as Element).closest?.('button, a, input, [role="button"]')) return
      event.preventDefault()
      confirmStep()
    }
  }

  function toggleMute() {
    muted = !muted
    setMuted(muted)
    if (!muted) play('click')
  }

  const LABELS: Record<ProductStep, string> = {
    question: 'Start!',
    cards: 'Lay out!',
    cardStrips: 'Cut!',
    cardShade: 'Shade!',
    overlayStrips: 'Cut!',
    overlayShade: 'Shade!',
    slide: 'Slide!',
    countAll: 'Done!',
    countOverlap: 'Done!',
    answer: 'Next!',
  }
  const confirmLabel = $derived(watch && (step === 'countAll' || step === 'countOverlap') ? 'Count!' : LABELS[step])
  const goHidden = $derived(
    (step === 'answer' && !showAnswer) || (watch ? autoplaying : (step === 'countAll' || step === 'countOverlap') && !allCounted),
  )

  // --- The stage and its camera ---
  // The cards and the overlay lie side by side on one stage, as on a desk: the cards on
  // the left, the overlay to their right. Each step points a camera at part of it.
  let stageWidth = $state(0)
  let stageHeight = $state(0)
  const GAP = 14
  const MAX_SQUARE = 520

  type View = 'cards' | 'overlay' | 'both'
  /**
   * Where the camera looks at each step. The card steps are zoomed in on the cards; the
   * overlay steps pan right to the overlay; Slide zooms out to show both, so the student
   * sees the overlay slide across; the counts zoom back in on the cards. To zoom out at
   * a different moment (straight after the overlay's Cut!, say), change it here.
   */
  const VIEWS: Record<ProductStep, View> = {
    question: 'cards',
    cards: 'cards',
    cardStrips: 'cards',
    cardShade: 'cards',
    overlayStrips: 'overlay',
    overlayShade: 'overlay',
    slide: 'both',
    countAll: 'cards',
    countOverlap: 'cards',
    answer: 'cards',
  }

  const shownCards = $derived(step === 'cards' ? cards : CARDS)

  /**
   * The stage in its own pixels. A square is drawn at its largest on-screen size (the
   * overlay seen on its own), and the camera only ever scales down, so nothing blurs.
   */
  const stage = $derived.by(() => {
    const n = shownCards
    // The cards' grid: as many columns as make them biggest when the camera's on them.
    let best = { columns: 1, size: 0 }
    for (let columns = 1; columns <= n; columns++) {
      const lines = Math.ceil(n / columns)
      const size = Math.min((stageWidth - (columns - 1) * GAP) / columns, (stageHeight - (lines - 1) * GAP) / lines)
      if (size > best.size) best = { columns, size }
    }
    const cardSize = Math.max(1, Math.min(best.size, MAX_SQUARE))
    const S = Math.max(cardSize, Math.min(stageWidth, stageHeight, MAX_SQUARE), 1)
    const zoomCards = cardSize / S
    const gap = GAP / zoomCards
    const columns = best.columns
    const lines = Math.ceil(n / columns)
    const cardsW = columns * S + (columns - 1) * gap
    const cardsH = lines * S + (lines - 1) * gap
    // Close together, as on a desk. The camera's lens hugs whichever it's on, so the
    // other stays out of sight until the camera pans or zooms out.
    const apart = S * 0.3
    const overlayX = cardsW + apart
    const overlayY = (cardsH - S) / 2
    const width = overlayX + S
    // Slide! brings the cards and the overlay together in the middle: the cards move right
    // by half the space between them, the overlay left by the other half.
    const meet = (overlayX - (cardsW - S)) / 2
    const shift = slid ? meet : 0
    const spots = range(n).map((c) => ({ x: (c % columns) * (S + gap), y: Math.floor(c / columns) * (S + gap) }))
    const zoomBoth = Math.min(1, stageWidth / (width + apart), stageHeight / cardsH)
    const views: Record<View, { zoom: number; x: number; y: number; lens: number }> = {
      cards: { zoom: zoomCards, x: cardsW / 2 + shift, y: cardsH / 2, lens: (cardsW + apart * 1.2) * zoomCards + 2 * LENS_FADE },
      overlay: { zoom: 1, x: overlayX + S / 2, y: cardsH / 2, lens: S + apart * 1.2 + 2 * LENS_FADE },
      both: { zoom: zoomBoth, x: width / 2, y: cardsH / 2, lens: stageWidth + 2 * LENS_FADE },
    }
    return { S, spots, shift, meet, overlayX, overlayY, views }
  })

  const camera = $derived(stage.views[VIEWS[step]])

  /** The overlay is on the cards once the slide's done: the cards draw it from then on. */
  const landed = $derived(at(step) > at('slide'))
  /** How far the lens may reach past the stage on each side: its fade, in the stage's padding. */
  const LENS_FADE = 14
  // Each copy is nearly down before the next leaves, so copies never cross in the air.
  const SLIDE_GAP = reduceMotion ? 0 : 560

  // The camera glides only once the stage has been measured, never in from nothing.
  let measured = $state(false)
  $effect(() => {
    if (measured || !stageWidth || !stageHeight) return
    requestAnimationFrame(() => requestAnimationFrame(() => (measured = true)))
  })

  const shownSteps = STEPS.slice(1)
</script>

<svelte:window onkeydown={onKey} />

<main class="app" class:started={step !== 'question'} data-step={step} data-problem={index}>
  <ProductIsland
    {problem}
    mode={step === 'question' ? 'full' : step === 'answer' ? 'answer' : 'pinned'}
    {highlight}
    answer={step === 'answer' ? product : null}
  />
  <Confetti bind:this={confetti} />

  <button class="mute" onclick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
    {#if muted}
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16 9l5 6M21 9l-5 6" class="line" /></svg>
    {:else}
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" class="line" /></svg>
    {/if}
  </button>

  {#if canStepBack}
    <button type="button" class="settings" onclick={() => stepHistory.back()} aria-label="Step back" title="Step back">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
    </button>
  {/if}

  {#if step === 'question' && (total > 1 || title)}
    <header class="set-label">
      {#if title}<p class="title">{title}</p>{/if}
      {#if total > 1}<p class="count">Problem {index + 1} of {total}</p>{/if}
    </header>
  {/if}

  {#if step !== 'question'}
    <div class="where" class:gone={step === 'answer'}>
      {#if total > 1}
        <p class="progress">Problem {index + 1} of {total}</p>
      {/if}
      <ol class="dots" aria-label="Steps">
        {#each shownSteps as s, i (s)}
          <li class:done={STEPS.indexOf(step) > i + 1} class:current={step === s}></li>
        {/each}
      </ol>
    </div>

    <section class="prompt" aria-live="polite">
      {#key step}
        <h2 class:blank={step === 'answer'} in:fly={{ y: 24, duration: 400, delay: 150 }}>{promptFor(step) || ' '}</h2>
      {/key}
    </section>

    <section class="stage" in:scale={{ start: 0.6, duration: 500, delay: 200 }}>
      <div class="fit" bind:clientWidth={stageWidth} bind:clientHeight={stageHeight}>
        <div class="shake" class:wobble>
          <div class="lens" class:glide={measured && !reduceMotion} style={`width: ${Math.min(camera.lens, stageWidth + 2 * LENS_FADE)}px`}>
          <div
            class="world"
            class:glide={measured && !reduceMotion}
            style={`transform: scale(${camera.zoom}) translate(${-camera.x}px, ${-camera.y}px)`}
          >
            {#each range(shownCards) as c (c)}
              {@const spot = stage.spots[c]}
              <div
                class="square card"
                class:glide={measured && !reduceMotion}
                style={`left: ${spot.x}px; top: ${spot.y}px; width: ${stage.S}px; height: ${stage.S}px; transform: translateX(${stage.shift}px)`}
                in:scale={{ start: 0.7, duration: 250 }}
              >
                <AreaSquare
                  {shades}
                  rows={cardRows}
                  rowsCut={cardCut}
                  shadedRows={shadedOn(c)}
                  columns={landed ? overlayColumns : 0}
                  shadedColumns={overlayShaded}
                  overlaid={landed}
                  selected={step === 'countOverlap' ? selectedOn(c) : step === 'countAll' ? cellsOn(marked, c) : new Set()}
                  selectable={(r, col) => step === 'countAll' || isOverlap(c, r, col)}
                  onSelect={watch || busy
                    ? undefined
                    : step === 'countOverlap'
                      ? (cells, how) => select(c, cells, how)
                      : step === 'countAll'
                        ? (cells, how) => mark(c, cells, how)
                        : undefined}
                  onRefuse={refuse}
                  dragging={step === 'countOverlap' && watchDrag?.card === c ? watchDrag.box : null}
                  onStripTap={step === 'cardShade' && c === LAST && !watch && !busy ? toggleStrip : undefined}
                  pulse={step === 'cardShade' && c === LAST ? pulseStrips : new Set()}
                  faded={step === 'cardShade' && c !== LAST}
                  label={`Card ${c + 1}`}
                />
              </div>
            {/each}

            {#if step === 'slide'}
              <!-- One see-through copy for each card, under the overlay, sliding out from under it onto its card. -->
              {#each range(CARDS) as c (c)}
                {@const spot = stage.spots[c]}
                <div
                  class="square copy"
                  class:moving={slid}
                  aria-hidden="true"
                  style={`left: ${stage.overlayX}px; top: ${stage.overlayY}px; width: ${stage.S}px; height: ${stage.S}px; --to-x: ${spot.x + stage.meet - stage.overlayX}px; --to-y: ${spot.y - stage.overlayY}px; --delay: ${c * SLIDE_GAP}ms`}
                >
                  <AreaSquare {shades} columns={overlayColumns} shadedColumns={overlayShaded} seeThrough />
                </div>
              {/each}
            {/if}

            <!-- The overlay, beside the cards: drawn over the copies, so a copy only shows once it slides out from under it. -->
            <div
              class="square slot"
              class:gone={slid}
              style={`left: ${stage.overlayX}px; top: ${stage.overlayY}px; width: ${stage.S}px; height: ${stage.S}px; --delay: ${SLIDE_GAP * (CARDS - 1)}ms`}
            >
              <AreaSquare
                {shades}
                columns={overlayColumns}
                columnsCut={overlayCut}
                shadedColumns={overlayShaded}
                onStripTap={step === 'overlayShade' && !watch && !busy ? toggleStrip : undefined}
                pulse={step === 'overlayShade' ? pulseStrips : new Set()}
                label={`The overlay, cut into ${overlayColumns} ${overlayColumns === 1 ? 'strip' : 'strips'}`}
              />
            </div>
          </div>
          </div>
        </div>
      </div>
    </section>
  {/if}

  <footer class="control">
    {#if step === 'answer'}
      <div class="summary" class:shown={showAnswer}>
        <p><strong>{lines.equation}</strong></p>
        <p>{lines.working}</p>
        <p class="soft">
          One whole is {product.denominator} cells; the overlap is {product.numerator}.
        </p>
      </div>
    {/if}

    <div class="hint-spot" aria-live="polite">
      {#if hint && hintShown}
        {#key attempts}
          <p class="hint" in:fly={{ y: 16, duration: 280 }} out:fly={{ y: 16, duration: 320 }}>{hint.text}</p>
        {/key}
      {/if}
    </div>
    {#if step !== 'question'}
      <p class="instruction">{instruction || ' '}</p>
    {/if}
    {#if step === 'cards' || step === 'cardStrips' || step === 'overlayStrips'}
      {@const n = value()}
      {@const word = step === 'cards' ? (n === 1 ? 'card' : 'cards') : n === 1 ? 'strip' : 'strips'}
      {#if watch}
        <div class="picked" aria-live="polite">
          {#key n}<span class="number">{n}</span>{/key}
          <span class="label">{word}</span>
        </div>
      {:else}
        <div class="slot"><Stepper value={n} label={word} onMinus={() => change(-1)} onPlus={() => change(1)} {pulse} /></div>
      {/if}
    {:else if step === 'cardShade' || step === 'overlayShade'}
      {@const shaded = step === 'cardShade' ? cardShaded.size : overlayShaded.size}
      {@const d = step === 'cardShade' ? card.denominator : overlay.denominator}
      <div class="picked" aria-live="polite">
        {#key shaded}<span class="number">{shaded}</span>{/key}
        <span class="label">{d === 1 ? (shaded === 1 ? 'whole' : 'wholes') : fractionName(d, shaded)} shaded</span>
      </div>
    {:else if step === 'countAll'}
      <label class="picked typed">
        <input
          value={typed}
          inputmode="numeric"
          pattern="[0-9]*"
          autocomplete="off"
          readonly={watch}
          aria-label="Cells in one card"
          use:focusOnStart={!watch}
          oninput={onType}
          onkeydown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            confirmStep()
          }}
        />
        <span class="label">cells in one whole</span>
      </label>
    {:else if step === 'countOverlap'}
      <div class="picked" aria-live="polite">
        {#key selected.size}<span class="number">{selected.size}</span>{/key}
        <span class="label">{selected.size === 1 ? 'cell' : 'cells'} selected</span>
      </div>
    {:else if step === 'slide'}
      <div class="picked" aria-hidden="true"><span class="number">&nbsp;</span><span class="label">&nbsp;</span></div>
    {/if}
    <button
      class="go"
      class:big={step === 'question'}
      class:waiting={goHidden}
      onclick={confirmStep}
      disabled={busy || goHidden}
      aria-hidden={goHidden}>{confirmLabel}</button
    >
  </footer>
</main>

<style>
  .app {
    height: 100dvh;
    display: grid;
    grid-template-rows: 176px auto minmax(0, 1fr) auto;
    grid-template-columns: minmax(0, 1fr);
    overflow: hidden;
    position: relative;
  }

  .mute,
  .settings {
    position: fixed;
    top: 18px;
    right: 18px;
    z-index: 6;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    border: none;
    background: var(--card);
    box-shadow: var(--shadow);
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  .settings {
    right: 82px;
  }

  .mute svg {
    width: 26px;
    height: 26px;
    fill: var(--ink);
  }

  .mute .line {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.2;
    stroke-linecap: round;
  }

  .settings svg {
    width: 26px;
    height: 26px;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .settings:focus-visible {
    outline: 4px solid var(--focus);
    outline-offset: 3px;
  }

  @media (max-width: 560px) {
    .settings {
      top: 80px;
      right: 18px;
    }
  }

  .set-label {
    position: fixed;
    left: 0;
    right: 0;
    top: 18%;
    z-index: 4;
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 0 16px;
    text-align: center;
    pointer-events: none;
  }

  .set-label p {
    margin: 0;
  }

  .set-label .title {
    font: 700 clamp(22px, 3vw, 32px) / 1.2 var(--font);
  }

  .set-label .count {
    padding: 4px 16px;
    border-radius: 999px;
    background: var(--card);
    box-shadow: var(--shadow);
    color: var(--ink-soft);
    font: 700 clamp(16px, 1.8vw, 20px) / 1.3 var(--font);
  }

  /* Above the island: where in the set, then the problem under it. */
  .where {
    grid-row: 1;
    align-self: start;
    margin-top: 22px;
    justify-self: center;
    display: flex;
    align-items: center;
    gap: 14px;
    transition: opacity 0.4s;
  }

  .where.gone {
    opacity: 0;
  }

  /* On phones the row would run into the corner buttons, so the dots go under the count. */
  @media (max-width: 560px) {
    .where {
      flex-direction: column;
      gap: 8px;
      margin-top: 18px;
    }
  }

  .progress {
    margin: 0;
    color: var(--ink-soft);
    font: 700 15px/1 var(--font);
  }

  .dots {
    display: flex;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .dots li {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--ink) 15%, transparent);
    transition:
      background-color 0.3s,
      transform 0.3s;
  }

  .dots .done {
    background: var(--accent);
  }

  .dots .current {
    background: var(--ink);
    transform: scale(1.3);
  }

  .prompt {
    grid-row: 2;
    text-align: center;
    padding: 18px 16px 0;
  }

  .prompt h2 {
    margin: 0;
    font: 700 clamp(22px, 3.2vw, 38px) / 1.2 var(--font);
  }

  .prompt h2.blank {
    visibility: hidden;
  }

  @media (max-width: 700px) {
    .prompt h2 {
      min-height: 2.4em;
      display: grid;
      align-items: center;
    }
  }

  .stage {
    position: relative;
    grid-row: 3;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    padding: 12px 16px 44px;
  }

  .fit {
    position: relative;
    min-height: 0;
  }

  /* The wobble turns the whole view, around the middle of the screen. */
  .shake {
    position: absolute;
    inset: 0;
  }

  /* What the camera sees: just wide enough for what it's on, fading at its sides, so
     whatever lies beside it slides into view as the camera pans or zooms out. */
  .lens {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    transform: translateX(-50%);
    overflow: hidden;
    /* It can reach into the stage's side padding, so only that much ever fades. */
    mask-image: linear-gradient(to right, transparent, #000 14px, #000 calc(100% - 14px), transparent);
  }

  /* The stage, with the camera's view of it centred: zoom, then look at a point. */
  .world {
    position: absolute;
    left: 50%;
    top: 50%;
    transform-origin: 0 0;
  }

  .world.glide {
    transition: transform 0.9s cubic-bezier(0.65, 0, 0.35, 1);
  }

  .lens.glide {
    transition: width 0.9s cubic-bezier(0.65, 0, 0.35, 1);
  }

  /* The cards' half of the meeting, in step with the first copy of the overlay. */
  .card.glide {
    transition: transform 0.65s cubic-bezier(0.5, 0, 0.25, 1);
  }

  .square {
    position: absolute;
  }

  /* Hidden once the last copy has left it. */
  .slot.gone {
    opacity: 0;
    pointer-events: none;
    transition: opacity 0s var(--delay);
  }

  /* A see-through copy of the overlay: what's under it shows through, mixed with its colour. */
  .copy {
    mix-blend-mode: multiply;
    pointer-events: none;
    opacity: 0;
  }

  .copy.moving {
    opacity: 1;
    transform: translate(var(--to-x), var(--to-y));
    transition:
      transform 0.65s cubic-bezier(0.5, 0, 0.25, 1) var(--delay),
      opacity 0s var(--delay);
  }

  .wobble {
    animation: wobble 0.5s ease-in-out;
  }

  @keyframes wobble {
    20% {
      transform: rotate(-3deg);
    }
    40% {
      transform: rotate(3deg);
    }
    60% {
      transform: rotate(-2deg);
    }
    80% {
      transform: rotate(1deg);
    }
  }

  .control {
    position: relative;
    grid-row: 4;
    display: grid;
    justify-items: center;
    gap: 14px;
    padding: 8px 16px 28px;
    z-index: 4;
  }

  .hint-spot {
    position: absolute;
    left: 0;
    right: 0;
    bottom: calc(100% + 4px);
    display: grid;
    justify-items: center;
    padding: 0 16px;
    pointer-events: none;
  }

  .hint-spot > * {
    grid-area: 1 / 1;
  }

  .hint {
    margin: 0;
    box-shadow: var(--shadow-hi);
    text-align: center;
    padding: 8px 18px;
    border-radius: 999px;
    background: var(--spark);
    color: var(--on-spark);
    font: 700 clamp(17px, 2vw, 22px) / 1.3 var(--font-text);
  }

  .summary {
    position: absolute;
    left: 0;
    right: 0;
    margin-inline: auto;
    bottom: 96px;
    z-index: 2;
    width: max-content;
    max-width: calc(100vw - 32px);
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 8px 24px 10px;
    border-radius: 20px;
    background: var(--card);
    box-shadow: var(--shadow);
    font: 400 clamp(15px, 1.7vw, 19px) / 1.35 var(--font-text);
    text-align: center;
    opacity: 0;
    transform: translateY(12px);
    transition:
      opacity 0.45s,
      transform 0.45s;
  }

  .summary.shown {
    opacity: 1;
    transform: none;
  }

  .summary p {
    margin: 0;
  }

  .summary strong {
    color: var(--accent);
    font: 700 clamp(17px, 2vw, 23px) / 1.3 var(--font);
  }

  .soft {
    color: var(--ink-soft);
    font-weight: 600;
  }

  .go {
    min-width: 200px;
    padding: 14px 36px;
    border: none;
    border-radius: 999px;
    background: var(--go);
    color: var(--on-hot);
    font: 700 30px/1 var(--font);
    box-shadow: none;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1),
      opacity 0.2s;
  }

  .go:active {
    transform: translateY(4px);
    box-shadow: none;
  }

  .go:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .go.waiting {
    visibility: hidden;
    transform: scale(0.6);
  }

  .go.big {
    font-size: 40px;
    padding: 20px 56px;
  }

  @media (hover: hover) {
    .go.big:hover {
      animation: breathe 1.4s ease-in-out infinite;
    }
  }

  @keyframes breathe {
    50% {
      transform: scale(1.06);
    }
  }

  /* The same height at every step, typed box included, so the stage above never
     resizes between steps and the camera has no reason to move. */
  .picked {
    display: grid;
    justify-items: center;
    line-height: 1;
    height: 100px;
    align-content: center;
  }

  .slot {
    height: 100px;
    display: grid;
    place-items: center;
  }

  /* Count all's box: a number, typed. */
  .typed input {
    width: 3.4ch;
    padding: 4px 8px;
    border: 3px solid var(--ink);
    border-radius: 16px;
    background: var(--card);
    color: var(--ink);
    text-align: center;
    font: 700 52px/1 var(--font);
    caret-color: var(--accent);
  }

  .typed input:focus-visible {
    outline: 4px solid var(--focus);
    outline-offset: 2px;
  }

  .typed .label {
    margin-top: 6px;
  }

  .picked .number {
    font: 700 56px/1 var(--font);
  }

  .picked .label {
    font: 600 18px/1.2 var(--font);
    color: var(--ink-soft);
  }

  .instruction {
    margin: 0;
    font: 400 clamp(16px, 1.8vw, 20px) / 1.3 var(--font-text);
    color: var(--ink-soft);
    text-align: center;
  }

  .app:not(.started) {
    grid-template-rows: 1fr auto;
  }

  .app:not(.started) .control {
    grid-row: 2;
    padding-bottom: 8vh;
  }

  @media (max-width: 520px) {
    .control {
      gap: 8px;
      padding-bottom: 18px;
    }

    .picked,
    .slot {
      height: 84px;
    }

    .picked .number {
      font-size: 46px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .go.big {
      animation: none;
    }

    .wobble {
      animation: none;
    }

    .copy.moving {
      transition: none;
    }
  }
</style>
