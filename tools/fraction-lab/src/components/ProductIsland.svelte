<script lang="ts" module>
  /** Which part of the problem matters for the current step. */
  export type ProductHighlight = 'cardWhole' | 'cardNumerator' | 'cardDenominator' | 'overlayNumerator' | 'overlayDenominator' | null
</script>

<script lang="ts">
  // Multiplying fractions' island: "What is 2 1/3 × 3/4?" full screen at the start,
  // pinned top-middle while working (the part that matters lit up), then the answer line.
  import { onMount } from 'svelte'
  import { formatFactor, roles, type Factor, type Product } from '../lib/product'
  import type { IslandMode } from './Island.svelte'
  import { t } from '../lib/i18n'

  const LEAD = t('q.what').split(' ').filter(Boolean)

  type Props = {
    problem: Product
    mode: IslandMode
    highlight?: ProductHighlight
    /** The product, shown after "=" in answer mode. */
    answer?: { numerator: number; denominator: number } | null
  }

  let { problem, mode, highlight = null, answer = null }: Props = $props()

  const cardSide = $derived(roles(problem).cardSide)

  let width = $state(innerWidth)
  let height = $state(innerHeight)
  let ready = $state(false)

  const fullSize = $derived(Math.min(width * 0.075, height * 0.15, 140))
  const scale = $derived(
    mode === 'pinned' ? Math.min(50, width * 0.075) / fullSize : mode === 'answer' ? Math.min(56, width * 0.065) / fullSize : 1,
  )

  /** The highlight names for side `a` or `b`: the card's or the overlay's parts. */
  const lit = (side: 'a' | 'b', part: 'Whole' | 'Numerator' | 'Denominator') =>
    highlight === `${side === cardSide ? 'card' : 'overlay'}${part}`

  onMount(() => {
    const show = () => (ready = true)
    document.fonts?.ready.then(show)
    const fallback = setTimeout(show, 1200)
    return () => clearTimeout(fallback)
  })
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

{#snippet factor(f: Factor, side: 'a' | 'b', i: number)}
  <span class="word number" dir="ltr" style={`--i: ${i}`}>
    {#if f.whole}<span class="part" class:lit={lit(side, 'Whole')}>{f.whole}</span>{/if}
    {#if f.numerator}
      <span class="fraction">
        <span class="part" class:lit={lit(side, 'Numerator')}>{f.numerator}</span>
        <span class="bar"></span>
        <span class="part" class:lit={lit(side, 'Denominator')}>{f.denominator}</span>
      </span>
    {/if}
  </span>
{/snippet}

<h1
  class="island {mode}"
  class:ready
  style={`font-size: ${fullSize}px; --scale: ${scale}`}
  aria-label={mode === 'answer' && answer
    ? t('a11y.panswer', { a: formatFactor(problem.a), b: formatFactor(problem.b), n: answer.numerator, d: answer.denominator })
    : t('a11y.pask', { a: formatFactor(problem.a), b: formatFactor(problem.b) })}
>
  {#if LEAD.length}
    <span class="lead" aria-hidden="true">
      {#each LEAD as word, i (i)}<span class="word" style={`--i: ${i}`}>{word}</span>{/each}
    </span>
  {/if}
  <span class="sum" aria-hidden="true">
    {@render factor(problem.a, 'a', 2)}
    <span class="word" style="--i: 3">×</span>
    {@render factor(problem.b, 'b', 4)}
  </span>
  <span class="word mark" style="--i: 4" aria-hidden="true"><span class="q">{t('q.mark') || '?'}</span><span class="eq">=</span></span>
  {#if mode === 'answer' && answer}
    <span class="fraction result" aria-hidden="true">
      <span>{answer.numerator}</span>
      <span class="bar"></span>
      <span>{answer.denominator}</span>
    </span>
  {/if}
</h1>

<style>
  .island {
    position: fixed;
    left: 50%;
    top: 42%;
    z-index: 5;
    margin: 0;
    padding: 0.12em 0.7em;
    border-radius: 999px;
    white-space: nowrap;
    font-family: var(--font);
    font-weight: 700;
    line-height: 1.15;
    color: var(--ink);
    display: flex;
    align-items: center;
    gap: 0.25em;
    opacity: 0;
    transform: translate(-50%, -50%) scale(var(--scale));
    transition:
      top 0.6s cubic-bezier(0.65, 0, 0.35, 1),
      transform 0.6s cubic-bezier(0.65, 0, 0.35, 1),
      background-color 0.4s,
      box-shadow 0.4s,
      opacity 0.3s;
  }

  .ready {
    opacity: 1;
  }

  .ready.full .word {
    animation: word-in 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
    animation-delay: calc(var(--i) * 110ms + 150ms);
  }

  @keyframes word-in {
    from {
      opacity: 0;
      transform: translateY(-0.6em) scale(0.6);
    }
  }

  /* The problem in the dark Now bar (the classroom look). */
  .pinned,
  .answer {
    top: 114px;
    background: var(--current);
    color: var(--on-current);
    box-shadow: var(--shadow);
  }

  .answer {
    top: 160px;
  }

  .lead,
  .sum {
    display: inline-flex;
    align-items: center;
    gap: 0.25em;
  }

  .lead {
    max-width: 4em;
    overflow: hidden;
    transition:
      max-width 0.5s,
      opacity 0.3s,
      visibility 0s 0.3s,
      margin 0.5s;
  }

  /* Once pinned, only the multiplication is left: no "What is", no "?". */
  .pinned .lead,
  .answer .lead {
    max-width: 0;
    opacity: 0;
    /* Gone once faded, so in a right-to-left language its words never spill out past the other side. */
    visibility: hidden;
    margin-inline-end: -0.25em;
  }

  .number {
    display: inline-flex;
    align-items: center;
    gap: 0.08em;
  }

  .fraction {
    display: inline-grid;
    justify-items: center;
    font-size: 0.6em;
    line-height: 1;
    transition: font-size 0.5s;
  }

  .bar {
    width: 100%;
    min-width: 0.9em;
    height: 0.1em;
    margin: 0.06em 0;
    background: currentColor;
  }

  .result {
    color: var(--accent);
    animation: land 0.45s cubic-bezier(0.34, 1.8, 0.64, 1);
  }

  .part {
    display: inline-block;
    border-radius: 0.2em;
    transition:
      background-color 0.3s,
      box-shadow 0.3s,
      transform 0.3s;
  }

  .lit {
    background: var(--spark);
    color: var(--on-spark);
    box-shadow:
      0.1em 0 0 var(--spark),
      -0.1em 0 0 var(--spark);
    transform: scale(1.12);
  }

  .mark {
    display: inline-grid;
    margin-inline-start: -0.25em;
    max-width: 1em;
    transition:
      max-width 0.5s,
      opacity 0.3s;
  }

  .mark > span {
    grid-area: 1 / 1;
    text-align: center;
    transition:
      opacity 0.35s,
      transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .eq {
    opacity: 0;
    transform: rotate(-90deg) scale(0.4);
  }

  .answer .mark {
    margin-inline-start: 0;
  }

  .pinned .mark {
    max-width: 0;
    opacity: 0;
    overflow: hidden;
  }

  /* Bigger stacked fractions while pinned, so the numbers can be read across the room. */
  .pinned .fraction {
    font-size: 0.75em;
  }

  .answer .q {
    opacity: 0;
    transform: rotate(90deg) scale(0.4);
  }

  .answer .eq {
    opacity: 1;
    transform: none;
  }

  @keyframes land {
    0% {
      transform: scale(1.4);
    }
    40% {
      transform: scale(0.9);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ready.full .word,
    .result {
      animation: none;
    }
  }
</style>
