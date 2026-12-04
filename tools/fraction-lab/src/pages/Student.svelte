<script lang="ts">
  // The student page: an activity's problem set, worked one problem after another, then an end screen. The activity
  // comes from its student link, a class code, a lesson step or Hub handout (BRB.questionSet), or the teacher's Try it.
  // With Randomize per student each run makes a fresh set from the activity's settings.
  // Each problem done is reported for a lesson step (BRB.setProgress), the end screen finishes it (BRB.gameOver), and
  // while a set is under way the play page asks before it leaves (BRB.leaveGuard).
  import { onDestroy } from 'svelte'
  import Confetti from '../components/Confetti.svelte'
  import FractionProblem from '../components/FractionProblem.svelte'
  import ProductProblem from '../components/ProductProblem.svelte'
  import { displayTitle, itemFor, studentProblems, type Activity } from '../lib/activity'
  import { finished as finish, guardLeave, progress } from '../lib/oomba'
  import type { Problem } from '../lib/problem'
  import type { Product } from '../lib/product'
  import { play, preloadSounds } from '../lib/sound'
  import { stepHistory } from '../lib/stepHistory'
  import { t, tn } from '../lib/i18n'

  type Extra = { label: string; onclick: () => void }
  let { activity, extra, preview = false }: { activity: Activity; extra?: Extra; preview?: boolean } = $props()

  preloadSounds()

  const make = (): Problem[] | Product[] =>
    activity.kind === 'multiplying' ? studentProblems(activity) : studentProblems(activity)
  // svelte-ignore state_referenced_locally
  let problems = $state<Problem[] | Product[]>(make())
  /** The problem being worked, from 0; the set's length is the end screen. */
  let index = $state(0)
  let confetti: Confetti | undefined = $state()
  /** Bumped by Start again, so the first problem starts afresh. */
  let run = $state(0)
  /** BRB.gameOver once per run through the set. */
  let reported = false

  const total = $derived(problems.length)
  const done = $derived(total > 0 && index >= total)

  stepHistory.reset()
  // The play page asks before it leaves a set under way (never in the teacher's Try it).
  const ask = async () => confirmLeave()
  let leaving = $state<((ok: boolean) => void) | null>(null)
  function confirmLeave(): Promise<boolean> {
    return new Promise((resolve) => (leaving = (ok) => ((leaving = null), resolve(ok))))
  }
  $effect(() => {
    if (preview) return
    guardLeave(!done && index > 0 ? ask : null)
  })
  onDestroy(() => guardLeave(null))

  /** On to the next problem, or the end screen after the last. */
  function next() {
    index += 1
    stepHistory.reset()
    if (!preview) progress(Math.min(index, total), total)
  }

  function startAgain() {
    play('click')
    if (activity.perStudent) problems = make()
    index = 0
    run += 1
    reported = false
    stepHistory.reset()
  }

  $effect(() => {
    if (!done) return
    play('success')
    play('cheer', { volume: 0.7 })
    confetti?.burst({ few: matchMedia('(prefers-reduced-motion: reduce)').matches })
    if (!reported && !preview) {
      reported = true
      finish(total)
    }
  })
</script>

{#if !done}
  {#key `${run}:${index}`}
    {#if activity.kind === 'multiplying'}
      <ProductProblem
        problem={problems[index] as Product}
        colours={activity.colours}
        watch={activity.mode === 'watch'}
        {index}
        {total}
        title={activity.title.trim()}
        onNext={next}
      />
    {:else}
      <FractionProblem
        problem={problems[index] as Problem}
        item={itemFor(activity.item, index)}
        watch={activity.mode === 'watch'}
        {index}
        {total}
        title={activity.title.trim()}
        onNext={next}
      />
    {/if}
  {/key}
{:else}
  <main class="end">
    <Confetti bind:this={confetti} />
    <div class="card widget g-show">
      <span class="wicon" aria-hidden="true">🎉</span>
      <p class="title">{displayTitle(activity)}</p>
      <h1>{t('end.title')}</h1>
      <p class="lede">
        {tn('end.body', total)}
      </p>
      <button type="button" class="go" onclick={startAgain}>{activity.perStudent ? t('newProblems') : t('end.again')}</button>
    </div>
  </main>
{/if}

{#if extra}
  <button type="button" class="extra" onclick={extra.onclick}>{extra.label}</button>
{/if}

{#if leaving}
  <div class="ask-back" role="presentation"></div>
  <div class="ask" role="alertdialog" aria-modal="true" aria-labelledby="ask-title">
    <h2 id="ask-title">{t('leave.title')}</h2>
    <p>{t('leave.body', { done: Math.min(index, total), total })}</p>
    <div class="ask-row">
      <button type="button" class="stay" onclick={() => leaving?.(false)}>{t('leave.stay')}</button>
      <button type="button" class="leave" onclick={() => leaving?.(true)}>{t('leave.go')}</button>
    </div>
  </div>
{/if}

<style>
  .end {
    height: 100dvh;
    display: grid;
    place-items: center;
    padding: 96px 16px 48px;
  }

  .card {
    display: grid;
    justify-items: center;
    gap: 14px;
    max-width: 560px;
    padding: 36px 32px;
    border-radius: 28px;
    background: var(--card);
    box-shadow: var(--shadow);
    text-align: center;
  }

  h1 {
    margin: 0;
    font: 700 clamp(40px, 7vw, 64px) / 1.05 var(--font);
    color: var(--accent);
  }

  .card p {
    margin: 0;
  }

  .title {
    color: var(--ink-soft);
    font: 700 20px/1.2 var(--font);
  }

  .lede {
    font: 400 clamp(18px, 2vw, 22px) / 1.4 var(--font-text);
  }

  .go {
    margin-top: 8px;
    padding: 14px 36px;
    border: none;
    border-radius: 999px;
    background: var(--go);
    color: var(--on-hot);
    font: 700 28px/1 var(--font);
    box-shadow: none;
    touch-action: manipulation;
  }

  .go:active {
    transform: translateY(4px);
    box-shadow: none;
  }

  .extra {
    /* top left: the sound and step-back buttons are top right */
    position: fixed;
    top: 12px;
    left: 12px;
    z-index: 7;
    padding: 9px 16px;
    border: none;
    border-radius: 999px;
    background: var(--card);
    color: var(--go);
    font: 700 16px/1.1 var(--font);
    box-shadow: var(--shadow);
  }

  /* On a phone the top middle holds the problem count and the step dots: the button waits under them. */
  @media (max-width: 640px) {
    .extra {
      top: 64px;
      font-size: 14px;
      padding: 7px 12px;
    }
  }

  .ask-back {
    position: fixed;
    inset: 0;
    z-index: 20;
    background: color-mix(in srgb, var(--ink) 40%, transparent);
  }

  .ask {
    position: fixed;
    z-index: 21;
    top: 50%;
    left: 50%;
    width: min(420px, calc(100% - 32px));
    transform: translate(-50%, -50%);
    display: grid;
    gap: 12px;
    padding: 24px;
    border-radius: 24px;
    background: var(--card);
    text-align: center;
  }

  .ask h2 {
    margin: 0;
    font: 700 26px/1.1 var(--font);
  }

  .ask p {
    margin: 0;
    font: 400 18px/1.4 var(--font-text);
  }

  .ask-row {
    display: flex;
    justify-content: center;
    gap: 10px;
  }

  .ask-row button {
    padding: 12px 22px;
    border: none;
    border-radius: 999px;
    font: 700 19px/1 var(--font);
  }

  .stay {
    background: var(--go);
    color: var(--on-hot);
  }

  .leave {
    background: var(--line);
    color: var(--ink);
  }
</style>
