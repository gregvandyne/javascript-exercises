<script lang="ts">
  // The editor: one activity's title, problem settings, problems, item (or for
  // Multiplying fractions, its card and overlay colours) and mode, and sharing it (SharePanel: its link, class code and
  // Assign). Every change is saved as it happens, in the teacher's game save. Changing a setting or pressing
  // New problems makes a new set, asking first if the problems were edited by hand;
  // How many adds problems to the end or takes them off the end.
  import { tick } from 'svelte'
  import AiPanel from '../components/AiPanel.svelte'
  import AreaSquare from '../components/AreaSquare.svelte'
  import Donut, { type LandedSprinkle } from '../components/Donut.svelte'
  import Modal from '../components/Modal.svelte'
  import Page from '../components/Page.svelte'
  import SharePanel from '../components/SharePanel.svelte'
  import { getActivity, saveActivity, snapshot } from '../lib/activities.svelte'
  import {
    addProblems,
    fits,
    fromStored,
    isReady,
    remakeProblems,
    toStored,
    type ItemChoice,
  } from '../lib/activity'
  import { go, goBack } from '../lib/nav.svelte'
  import { canDraft, type Drafted } from '../lib/oomba'
  import { ITEM_WORDS, ITEMS } from '../lib/items'
  import { kind } from '../lib/kinds'
  import { DENOMINATOR_LIMITS, fitRange, MAX_PROBLEMS, WHOLE_LIMITS, type Range } from '../lib/plan'
  import { answerOf, isValidProblem, problemIssues, type Problem, type ProblemField } from '../lib/problem'
  import {
    asMixed,
    COLOUR_NAMES,
    COLOURS,
    parseRow,
    productIssues,
    productOf,
    shades,
    type Colour,
    type ProductRow,
  } from '../lib/product'
  import { PRODUCT_DENOMINATOR_LIMITS, WHOLE_CARD_LIMITS, type ProductPlan } from '../lib/productPlan'

  let { id }: { id: string } = $props()

  // svelte-ignore state_referenced_locally
  const activity = getActivity(id)
  // An activity never changes kind, so each kind's view of it is fixed.
  const fa = activity?.kind === 'fractionOfWhole' ? activity : undefined
  const pa = activity?.kind === 'multiplying' ? activity : undefined

  // --- saving and sharing ---

  const ready = $derived(activity ? isReady(activity) : false)

  function save() {
    if (activity) saveActivity(activity.id)
  }

  /** Try it: the activity as students get it, right here (Back to the editor from its corner). */
  function tryIt() {
    if (!activity || !ready) return
    go({ name: 'play', activity: fromStored(toStored(snapshot(activity)), { forStudent: true }) ?? snapshot(activity), from: 'editor' })
  }

  // --- making the set from the settings ---

  /** Bumped to put the range boxes back to the plan when a change is kept from happening. */
  let resetKey = $state(0)
  let pendingReplace = $state<(() => void) | null>(null)
  /** Shown when the settings allow no problems at all. */
  let nothingFits = $state(false)

  /** Runs a change that makes a new set, asking first when there are hand edits to lose. */
  function replacing(change: () => void) {
    if (activity?.edited) pendingReplace = change
    else change()
  }

  function confirmReplace() {
    pendingReplace?.()
    pendingReplace = null
  }

  function keepProblems() {
    pendingReplace = null
    resetKey += 1
  }

  // --- problems made with AI (components/AiPanel.svelte) ---

  /** What the AI did last, said under the panel. */
  let madeNote = $state('')

  /** The AI's problems in place of these (asking first when there are hand edits to lose). They count as hand-made:
   *  New problems asks before replacing them, and each student gets these, not a fresh set from the settings. */
  function useDrafted(made: Drafted) {
    replacing(() => {
      if (!activity || !made.problems?.length) return
      if (fa) {
        fa.problems = made.problems.map(([numerator, denominator, whole]) => ({
          numerator: Number(numerator),
          denominator: Number(denominator),
          whole: Number(whole),
        }))
        if (made.food && (made.food === 'mixed' || (ITEMS as string[]).includes(made.food))) fa.item = made.food as ItemChoice
      } else if (pa) {
        pa.problems = made.problems.map(([a, b]) => ({ a: String(a), b: String(b) }))
      }
      if (!activity.title.trim() && made.title) activity.title = made.title
      const wasPerStudent = activity.perStudent
      activity.perStudent = false
      activity.edited = true
      nothingFits = false
      resetKey += 1
      save()
      const n = made.problems.length
      madeNote = `The AI made ${n} problem${n === 1 ? '' : 's'}. Check them before you share.${wasPerStudent ? ' Every student now gets these, not a new set each.' : ''}`
    })
  }

  /** Changes the settings, then makes a new set from them, the same size as now. */
  function remake(change: () => void = () => {}) {
    if (!activity) return
    change()
    nothingFits = !fits(activity)
    if (!nothingFits) {
      remakeProblems(activity, activity.problems.length || 1)
      activity.edited = false
    }
    save()
  }

  /** A settings change that makes a new set, asking first if there are hand edits. */
  function changeSettings(change: () => void) {
    replacing(() => remake(change))
    resetKey += 1
  }

  function setRange(key: 'denominators' | 'wholes', from: number, to: number) {
    if (!fa) return
    const range = fitRange([from, to], key === 'denominators' ? DENOMINATOR_LIMITS : WHOLE_LIMITS)
    changeSettings(() => (fa.plan = { ...fa.plan, [key]: range }))
  }

  type ProductRangeKey = 'cardDenominators' | 'overlayDenominators' | 'wholeCards'

  function setProductRange(key: ProductRangeKey, from: number, to: number) {
    if (!pa) return
    const range = fitRange([from, to], key === 'wholeCards' ? WHOLE_CARD_LIMITS : PRODUCT_DENOMINATOR_LIMITS)
    changeSettings(() => (pa.plan = { ...pa.plan, [key]: range }))
  }

  function setUnitOnly(on: boolean) {
    if (!activity) return
    changeSettings(() => (activity.plan = { ...activity.plan, unitOnly: on } as typeof activity.plan))
  }

  function setMixed(on: boolean) {
    if (!pa) return
    changeSettings(() => (pa.plan = { ...pa.plan, mixed: on }))
  }

  function setCount(n: number) {
    if (!activity || !Number.isFinite(n)) return
    const count = Math.min(MAX_PROBLEMS, Math.max(1, Math.round(n)))
    const now = activity.problems.length
    if (count > now) addProblems(activity, count - now)
    else activity.problems.splice(count)
    resetKey += 1
    save()
  }

  // --- the problems, by hand ---

  const FIELDS: ProblemField[] = ['numerator', 'denominator', 'whole']

  function setField(index: number, field: ProblemField, text: string) {
    if (!fa) return
    fa.problems[index][field] = text.trim() === '' ? NaN : Number(text)
    fa.edited = true
    save()
  }

  function useWhole(index: number, whole: number) {
    if (!fa) return
    fa.problems[index].whole = whole
    fa.edited = true
    save()
  }

  /** A Multiplying fractions row's side, as typed: "2 1/3", "3" or "2/3". */
  function setSide(index: number, side: keyof ProductRow, text: string) {
    if (!pa) return
    pa.problems[index][side] = text
    pa.edited = true
    save()
  }

  /** The product as the row's answer: "21/12 = 1 9/12". */
  function productAnswer(row: ProductRow): string {
    const p = parseRow(row)
    if (!p) return ''
    const { numerator, denominator } = productOf(p)
    const mixed = asMixed(numerator, denominator)
    return `${numerator}/${denominator}${mixed ? ` = ${mixed}` : ''}`
  }

  let rows: HTMLOListElement | undefined = $state()

  async function add() {
    if (!activity || activity.problems.length >= MAX_PROBLEMS) return
    addProblems(activity, 1)
    activity.edited = true
    save()
    await tick()
    rows?.querySelector<HTMLInputElement>('li:last-of-type input')?.focus()
  }

  function remove(index: number) {
    if (!activity || activity.problems.length <= 1) return
    activity.problems.splice(index, 1)
    activity.edited = true
    save()
  }

  const shown = (n: number) => (Number.isFinite(n) ? String(n) : '')

  // --- item and mode ---

  const CHOICES: ItemChoice[] = [...ITEMS, 'mixed']
  const label = (choice: ItemChoice) => (choice === 'mixed' ? 'Mixed' : ITEM_WORDS[choice].label)

  function setItem(choice: ItemChoice) {
    if (!fa) return
    fa.item = choice
    save()
  }

  function setColour(which: 'card' | 'overlay', colour: Colour) {
    if (!pa) return
    pa.colours = { ...pa.colours, [which]: colour }
    save()
  }

  // A few toppings on each item's picture, so a pizza reads as pepperoni pizza.
  const COLORS = ['#ff4d4d', '#ffb020', '#ffe14d', '#2fbf71', '#3d8bff', '#9b5cff']
  const sample: LandedSprinkle[] = Array.from({ length: 8 }, (_, n) => ({
    id: n,
    deal: n,
    group: 0,
    slot: n,
    color: COLORS[(n * 5) % COLORS.length],
    rotation: (n * 53) % 180,
  }))

  const issuesFor = (problem: Problem) => problemIssues(problem)
</script>

{#snippet rangeRow(name: string, set: (from: number, to: number) => void, range: Range, limits: Range, help: string)}
  <div class="range-row" role="group" aria-label={name}>
    <span class="range-name">{name}</span>
    <span class="range-boxes">
      <input
        class="box"
        type="number"
        inputmode="numeric"
        min={limits[0]}
        max={limits[1]}
        aria-label={`${name}, from`}
        value={range[0]}
        onchange={(event) => set(Number(event.currentTarget.value), range[1])}
      />
      <span class="to">to</span>
      <input
        class="box"
        type="number"
        inputmode="numeric"
        min={limits[0]}
        max={limits[1]}
        aria-label={`${name}, to`}
        value={range[1]}
        onchange={(event) => set(range[0], Number(event.currentTarget.value))}
      />
    </span>
    <span class="range-help">{help}</span>
  </div>
{/snippet}

{#if !activity}
  <Page>
    <button type="button" class="back-text" onclick={goBack}>← Your activities</button>
    <h1 class="missing">This activity isn’t in your activities</h1>
    <p class="lede">It may have been deleted. Go back to your activities to pick another one or make a new one.</p>
  </Page>
{:else}
  <Page wide>
    <header class="top">
      <button type="button" class="back-icon" onclick={goBack} aria-label="Your activities">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <input
        class="title"
        type="text"
        placeholder={kind(activity.kind).title}
        aria-label="Title"
        maxlength="60"
        bind:value={activity.title}
        oninput={save}
      />
      <div class="top-actions">
        <button type="button" class="btn-ghost" disabled={!ready} onclick={tryIt}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>
          Try it
        </button>
      </div>
    </header>
    <SharePanel {activity} {ready} />
    {#if !ready}
      <p class="no-link" role="status">Fix the problems marked below to share this activity.</p>
    {/if}

    <div class="layout">
      <aside class="card settings widget g-tools" aria-labelledby="settings-title">
        <h2 id="settings-title"><span class="wicon" aria-hidden="true">⚙️</span>Settings</h2>

        <!-- What the problems are: changing one makes a new set. -->
        <div class="group">
          {#key resetKey}
            {#if fa}
              {@render rangeRow(
                'Denominator',
                (from, to) => setRange('denominators', from, to),
                fa.plan.denominators,
                DENOMINATOR_LIMITS,
                `How many equal groups, ${DENOMINATOR_LIMITS[0]} to ${DENOMINATOR_LIMITS[1]}.`,
              )}
              {@render rangeRow(
                'Whole',
                (from, to) => setRange('wholes', from, to),
                fa.plan.wholes,
                WHOLE_LIMITS,
                `What’s shared, up to ${WHOLE_LIMITS[1]}. Only wholes that split evenly are used.`,
              )}
            {:else if pa}
              {@render rangeRow(
                'Card denominator',
                (from, to) => setProductRange('cardDenominators', from, to),
                pa.plan.cardDenominators,
                PRODUCT_DENOMINATOR_LIMITS,
                `How many strips the cards are cut into, ${PRODUCT_DENOMINATOR_LIMITS[0]} to ${PRODUCT_DENOMINATOR_LIMITS[1]}.`,
              )}
              {@render rangeRow(
                'Overlay denominator',
                (from, to) => setProductRange('overlayDenominators', from, to),
                pa.plan.overlayDenominators,
                PRODUCT_DENOMINATOR_LIMITS,
                `How many strips the overlay is cut into, ${PRODUCT_DENOMINATOR_LIMITS[0]} to ${PRODUCT_DENOMINATOR_LIMITS[1]}.`,
              )}
            {/if}
            <label class="switch-row">
              <input
                type="checkbox"
                role="switch"
                checked={activity.plan.unitOnly}
                onchange={(event) => setUnitOnly(event.currentTarget.checked)}
              />
              <span class="switch" aria-hidden="true"></span>
              <span class="switch-text">
                <strong>Unit fractions only</strong>
                {#if pa}
                  Every numerator is 1: ⅓ × ¼, 2 ½ × ⅓.
                {:else}
                  Every numerator is 1: ¼ of 20, ⅓ of 12.
                {/if}
              </span>
            </label>
            {#if pa}
              <label class="switch-row">
                <input
                  type="checkbox"
                  role="switch"
                  checked={pa.plan.mixed}
                  onchange={(event) => setMixed(event.currentTarget.checked)}
                />
                <span class="switch" aria-hidden="true"></span>
                <span class="switch-text">
                  <strong>Mixed numbers</strong>
                  The cards are a mixed number, like 2 ⅓: whole cards and one more for its fraction. Card denominator 1
                  makes whole numbers, like 3.
                </span>
              </label>
              {#if pa.plan.mixed}
                {@render rangeRow(
                  'Whole cards',
                  (from, to) => setProductRange('wholeCards', from, to),
                  pa.plan.wholeCards,
                  WHOLE_CARD_LIMITS,
                  `How many fully shaded cards come before the fraction, ${WHOLE_CARD_LIMITS[0]} to ${WHOLE_CARD_LIMITS[1]}.`,
                )}
              {/if}
            {/if}
          {/key}
          {#if nothingFits}
            <p class="note" role="status">No problems fit these settings. These are the problems from before.</p>
          {/if}
        </div>

        <!-- How students work them. -->
        {#if fa}
        <fieldset class="group choice">
          <legend>Item</legend>
          <div class="items">
            {#each CHOICES as choice (choice)}
              <label class="item" class:on={fa.item === choice}>
                <input
                  type="radio"
                  name="item"
                  value={choice}
                  checked={fa.item === choice}
                  onchange={() => setItem(choice)}
                />
                {#if choice === 'mixed'}
                  <span class="thumb mixed" aria-hidden="true">
                    {#each ['pizza', 'cookie', 'donut'] as const as it (it)}
                      <span class="mini"><Donut item={it} groups={1} chopped sprinkles={sample} /></span>
                    {/each}
                  </span>
                {:else}
                  <span class="thumb" aria-hidden="true"><Donut item={choice} groups={1} chopped sprinkles={sample} /></span>
                {/if}
                {label(choice)}
              </label>
            {/each}
          </div>
          {#if fa.item === 'mixed'}
            <p class="help">Each problem is on the next food in turn: donut, pizza, cookie, cake, watermelon, cheese.</p>
          {/if}
        </fieldset>
        {:else if pa}
          {@const mix = shades(pa.colours)}
          {#each [['card', 'Card color'], ['overlay', 'Overlay color']] as const as [which, name] (which)}
            <fieldset class="group choice">
              <legend>{name}</legend>
              <div class="swatches">
                {#each COLOUR_NAMES as colour (colour)}
                  <label class="swatch" class:on={pa.colours[which] === colour} title={COLOURS[colour].label}>
                    <input
                      type="radio"
                      name={which}
                      value={colour}
                      checked={pa.colours[which] === colour}
                      onchange={() => setColour(which, colour)}
                    />
                    <span class="chip" style={`background: ${COLOURS[colour].hex}`} aria-hidden="true"></span>
                    <span class="visually-hidden">{COLOURS[colour].label}</span>
                  </label>
                {/each}
              </div>
            </fieldset>
          {/each}
          <div class="group preview">
            <span class="thumb big" aria-hidden="true">
              <AreaSquare rows={3} shadedRows={[0, 1]} columns={4} shadedColumns={[0, 1, 2]} overlaid shades={mix} />
            </span>
            <p class="help">
              <span class="key" style={`background: ${mix.card}`}></span> Card
              <span class="key" style={`background: ${mix.overlay}`}></span> Overlay
              <span class="key" style={`background: ${mix.overlap}`}></span> Overlap, the two mixed. Pick the colors your
              class’s set uses.
            </p>
          </div>
        {/if}

        <fieldset class="group choice">
          <legend>Mode</legend>
          <div class="modes">
            <label class="mode" class:on={activity.mode === 'interactive'}>
              <input type="radio" name="mode" value="interactive" bind:group={activity.mode} onchange={save} />
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L4.3 15.3a1.6 1.6 0 0 1 2.5-2L9 15.5"
                />
              </svg>
              <span><strong>Interactive</strong>Students do each step</span>
            </label>
            <label class="mode" class:on={activity.mode === 'watch'}>
              <input type="radio" name="mode" value="watch" bind:group={activity.mode} onchange={save} />
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M10 8.5v7l6-3.5z" class="fill" /></svg>
              <span><strong>Watch</strong>Each press plays a step</span>
            </label>
          </div>
        </fieldset>

        <label class="switch-row">
          <input type="checkbox" role="switch" bind:checked={activity.perStudent} onchange={save} />
          <span class="switch" aria-hidden="true"></span>
          <span class="switch-text">
            <strong>Randomize per student</strong>
            Each student gets their own {activity.problems.length}
            {activity.problems.length === 1 ? 'problem' : 'problems'}, made fresh from these settings every time
            they open it. Off, everyone works the problems here, in this order.
          </span>
        </label>
      </aside>

      <section class="card problems widget g-check" aria-labelledby="problems-title">
        <div class="problems-head">
          <h2 id="problems-title"><span class="wicon" aria-hidden="true">½</span>Problems</h2>
          <div class="make">
            <label class="count">
              How many
              {#key resetKey}
                <input
                  class="box"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  max={MAX_PROBLEMS}
                  value={activity.problems.length}
                  onchange={(event) => setCount(Number(event.currentTarget.value))}
                />
              {/key}
            </label>
            <button type="button" class="btn-ghost" onclick={() => replacing(() => remake())}>
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1" class="dot" /><circle
                  cx="15"
                  cy="15"
                  r="1"
                  class="dot"
                /><circle cx="15" cy="9" r="1" class="dot" /><circle cx="9" cy="15" r="1" class="dot" /></svg
              >
              New problems
            </button>
          </div>
        </div>
        {#if canDraft()}
          <AiPanel kind={pa ? 'multiply' : 'whole'} onmade={useDrafted} />
          {#if madeNote}<p class="help made" role="status">{madeNote}</p>{/if}
        {/if}
        {#if activity.perStudent}
          <p class="help">Each student gets a set like this one, made fresh from the settings.</p>
        {/if}

        <ol class="rows" bind:this={rows}>
          {#if fa}
          {#each fa.problems as problem, i (i)}
            {@const issues = issuesFor(problem)}
            <li class="row" class:faulty={issues.length > 0}>
              <span class="n" aria-hidden="true">{i + 1}</span>
              <span class="sentence" role="group" aria-label={`Problem ${i + 1}`}>
                <span>What is</span>
                <span class="frac">
                  {@render field(i, problem, 'numerator', 'Numerator', issues)}
                  <span class="bar" aria-hidden="true"></span>
                  {@render field(i, problem, 'denominator', 'Denominator', issues)}
                </span>
                <span>of</span>
                {@render field(i, problem, 'whole', 'Whole', issues)}
                <span>?</span>
              </span>
              <span class="answer">
                {#if isValidProblem(problem)}= <strong>{answerOf(problem)}</strong>{/if}
              </span>
              <button
                type="button"
                class="remove"
                aria-label={`Remove problem ${i + 1}`}
                disabled={fa.problems.length <= 1}
                onclick={() => remove(i)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
              </button>
              {#if issues.length}
                <div class="issues" role="alert">
                  {#each issues as issue (issue.field + issue.message)}
                    <p class="issue">
                      {issue.message}
                      {#if issue.suggestions?.length}
                        Try
                        {#each issue.suggestions as suggestion, s (suggestion)}
                          {#if s > 0}{' or '}{/if}<button type="button" class="suggestion" onclick={() => useWhole(i, suggestion)}
                            >{suggestion}</button
                          >
                        {/each}
                      {/if}
                    </p>
                  {/each}
                </div>
              {/if}
            </li>
          {/each}
          {:else if pa}
            {#each pa.problems as row, i (i)}
              {@const issues = productIssues(row)}
              <li class="row" class:faulty={issues.length > 0}>
                <span class="n" aria-hidden="true">{i + 1}</span>
                <span class="sentence" role="group" aria-label={`Problem ${i + 1}`}>
                  <span>What is</span>
                  {@render side(i, row, 'a', 'First number', issues)}
                  <span>×</span>
                  {@render side(i, row, 'b', 'Second number', issues)}
                  <span>?</span>
                </span>
                <span class="answer">
                  {#if !issues.length}= <strong>{productAnswer(row)}</strong>{/if}
                </span>
                <button
                  type="button"
                  class="remove"
                  aria-label={`Remove problem ${i + 1}`}
                  disabled={pa.problems.length <= 1}
                  onclick={() => remove(i)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                </button>
                {#if issues.length}
                  <div class="issues" role="alert">
                    {#each issues as issue (issue.side + issue.message)}
                      <p class="issue">
                        {issue.message}
                        {#if issue.suggestion && issue.side !== 'both'}
                          {@const fix = issue.suggestion}
                          {@const where = issue.side}
                          Try <button type="button" class="suggestion" onclick={() => setSide(i, where, fix)}>{fix}</button>
                        {/if}
                      </p>
                    {/each}
                  </div>
                {/if}
              </li>
            {/each}
          {/if}
        </ol>
        {#if activity.problems.length < MAX_PROBLEMS}
          <button type="button" class="add" onclick={add}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            Add a problem
          </button>
        {/if}
      </section>
    </div>
  </Page>

  {#if pendingReplace}
    <Modal title="Replace your problems?" closeLabel="Keep my problems" onclose={keepProblems}>
      <p>This will replace your problems, including the changes you made by hand.</p>
      <div class="dialog-actions">
        <button type="button" class="btn-ghost" onclick={keepProblems}>Keep my problems</button>
        <button type="button" class="btn-primary" onclick={confirmReplace}>Replace them</button>
      </div>
    </Modal>
  {/if}
{/if}

{#snippet side(index: number, row: ProductRow, name: keyof ProductRow, label: string, issues: { side: string }[])}
  {@const bad = issues.some((issue) => issue.side === name || issue.side === 'both')}
  <input
    class="num factor"
    class:invalid={bad}
    type="text"
    inputmode="text"
    autocomplete="off"
    spellcheck="false"
    placeholder="2/3"
    aria-label={`Problem ${index + 1}: ${label}`}
    aria-invalid={bad ? 'true' : undefined}
    value={row[name]}
    oninput={(event) => setSide(index, name, event.currentTarget.value)}
  />
{/snippet}

{#snippet field(index: number, problem: Problem, name: ProblemField, label: string, issues: { field: ProblemField }[])}
  {@const bad = issues.some((issue) => issue.field === name)}
  <input
    class="num"
    class:invalid={bad}
    type="number"
    inputmode="numeric"
    step="1"
    aria-label={`Problem ${index + 1}: ${label}`}
    aria-invalid={bad ? 'true' : undefined}
    value={shown(problem[name])}
    oninput={(event) => setField(index, name, event.currentTarget.value)}
  />
{/snippet}

<style>
  .back-text {
    justify-self: start;
    padding: 0;
    border: 0;
    background: none;
    color: var(--go);
    font: 700 18px/1.2 var(--font);
    text-decoration: none;
  }

  .missing {
    margin: 0;
    font: 700 clamp(28px, 5vw, 36px) / 1.15 var(--font);
  }

  .lede {
    margin: 0;
    color: var(--ink-soft);
    font: 400 18px/1.45 var(--font-text);
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .back-icon {
    padding: 0;
    border: 0;
    background: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    color: var(--go);
  }

  .back-icon:hover {
    background: color-mix(in srgb, var(--hot) 8%, transparent);
  }

  .back-icon svg {
    width: 26px;
    height: 26px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .title {
    flex: 1 1 260px;
    min-width: 0;
    padding: 6px 12px;
    border: 2px solid transparent;
    border-radius: 14px;
    background: transparent;
    color: var(--ink);
    font: 700 clamp(26px, 4vw, 34px) / 1.2 var(--font);
  }

  .title::placeholder {
    color: var(--ink);
    opacity: 0.5;
  }

  .title:hover {
    border-color: color-mix(in srgb, var(--ink) 12%, transparent);
  }

  .title:focus {
    outline: none;
    border-color: var(--go);
    background: var(--card);
  }

  .top-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .no-link {
    margin: -8px 0 0;
    color: var(--coral);
    font: 400 16px/1.4 var(--font-text);
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(0, 380px) minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }

  @media (max-width: 900px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .card {
    display: grid;
    gap: 18px;
    padding: 22px;
    border-radius: 24px;
    background: var(--card);
    box-shadow: var(--shadow);
  }

  h2 {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font: 700 22px/1.2 var(--font);
  }

  .group {
    display: grid;
    gap: 14px;
    margin: 0;
    padding: 0 0 18px;
    border: none;
    border-bottom: 2px solid color-mix(in srgb, var(--ink) 6%, transparent);
  }

  .range-row {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 4px 12px;
  }

  .range-name,
  legend {
    padding: 0;
    font: 700 17px/1.2 var(--font);
  }

  legend {
    margin-bottom: 10px;
  }

  .range-boxes {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }

  .to {
    color: var(--ink-soft);
    font: 400 15px/1 var(--font-text);
  }

  .range-help,
  .help {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--ink-soft);
    font: 400 14px/1.4 var(--font-text);
  }

  .note {
    margin: 0;
    padding: 8px 12px;
    border-radius: 12px;
    background: var(--spark-t);
    font: 400 15px/1.4 var(--font-text);
  }

  .box {
    width: 68px;
    height: 42px;
    border: 2px solid color-mix(in srgb, var(--ink) 15%, transparent);
    border-radius: 12px;
    background: var(--card2);
    color: var(--ink);
    text-align: center;
    font: 700 20px/1 var(--font);
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .box:focus,
  .num:focus {
    outline: none;
    border-style: solid;
    border-color: var(--go);
    background: var(--card);
  }

  .box::-webkit-inner-spin-button,
  .box::-webkit-outer-spin-button,
  .num::-webkit-inner-spin-button,
  .num::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  /* A checkbox drawn as a switch. */
  .switch-row {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    cursor: pointer;
  }

  .switch-row input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .switch {
    flex: none;
    position: relative;
    width: 46px;
    height: 28px;
    margin-top: 1px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--ink) 20%, transparent);
    transition: background-color 0.15s;
  }

  .switch::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--card);
    box-shadow: var(--shadow);
    transition: transform 0.15s;
  }

  .switch-row input:checked + .switch {
    background: var(--go);
  }

  .switch-row input:checked + .switch::after {
    transform: translateX(18px);
  }

  .switch-row input:focus-visible + .switch {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  .switch-text {
    display: grid;
    gap: 2px;
    color: var(--ink-soft);
    font: 400 14px/1.4 var(--font-text);
  }

  .switch-text strong {
    color: var(--ink);
    font: 700 17px/1.2 var(--font);
  }

  /* Radios are visually replaced by the cards around them. */
  .choice input[type='radio'] {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 8px;
  }

  .item,
  .mode {
    border: 2px solid color-mix(in srgb, var(--ink) 10%, transparent);
    border-radius: 16px;
    background: var(--card);
    color: var(--ink-soft);
    cursor: pointer;
    transition:
      border-color 0.15s,
      background-color 0.15s;
  }

  .item {
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 8px 4px;
    font: 700 15px/1.2 var(--font);
  }

  .thumb {
    width: 52px;
    height: 52px;
    pointer-events: none;
  }

  .thumb.mixed {
    position: relative;
  }

  .mini {
    position: absolute;
    width: 32px;
    height: 32px;
  }

  .mini:nth-child(1) {
    left: 0;
    top: 2px;
  }

  .mini:nth-child(2) {
    right: 0;
    top: 2px;
  }

  .mini:nth-child(3) {
    left: 10px;
    bottom: 0;
  }

  .item:hover,
  .mode:hover {
    border-color: color-mix(in srgb, var(--ink) 25%, transparent);
  }

  .item.on,
  .mode.on {
    border-color: var(--go);
    background: color-mix(in srgb, var(--hot) 6%, transparent);
    color: var(--ink);
  }

  .item:has(input:focus-visible),
  .mode:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  .modes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .mode {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
  }

  .mode svg {
    flex: none;
    width: 28px;
    height: 28px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mode .fill {
    fill: currentColor;
  }

  .mode.on svg {
    color: var(--go);
  }

  .mode span {
    display: grid;
    gap: 2px;
    font: 400 13px/1.3 var(--font-text);
  }

  .mode strong {
    color: var(--ink);
    font: 700 16px/1.2 var(--font);
  }

  .problems-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .make {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .count {
    display: flex;
    align-items: center;
    gap: 8px;
    font: 700 16px/1 var(--font);
  }

  .make .btn-ghost .dot {
    fill: currentColor;
    stroke: none;
  }

  .rows {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto 36px;
    align-items: center;
    gap: 6px 12px;
    padding: 10px 12px;
    border-radius: 18px;
    background: var(--card2);
  }

  .row.faulty {
    background: var(--coral-t);
  }

  .n {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: var(--card);
    color: var(--ink-soft);
    font: 700 15px/1 var(--font);
  }

  .sentence {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font: 700 24px/1 var(--font);
  }

  .frac {
    display: inline-grid;
    justify-items: center;
    gap: 4px;
  }

  .frac .bar {
    width: 100%;
    height: 3px;
    border-radius: 2px;
    background: var(--ink);
  }

  .num {
    width: 58px;
    height: 42px;
    border: 2px dashed color-mix(in srgb, var(--ink) 25%, transparent);
    border-radius: 12px;
    background: var(--card);
    color: var(--ink);
    text-align: center;
    font: 700 22px/1 var(--font);
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .frac .num {
    width: 50px;
    height: 34px;
    font-size: 19px;
  }

  .num.invalid {
    border-style: solid;
    border-color: var(--coral);
  }

  .answer {
    color: var(--ink-soft);
    font: 700 22px/1 var(--font);
    white-space: nowrap;
  }

  .answer strong {
    color: var(--accent);
  }

  .remove {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--ink-soft);
  }

  .remove:hover:not(:disabled) {
    background: var(--card);
    color: var(--coral);
  }

  .remove:disabled {
    opacity: 0.25;
    cursor: not-allowed;
  }

  .remove svg,
  .add svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
  }

  .issues {
    grid-column: 2 / -1;
    display: grid;
    gap: 6px;
  }

  .issue {
    margin: 0;
    color: var(--ink);
    font: 400 15px/1.5 var(--font-text);
  }

  .suggestion {
    padding: 1px 10px;
    margin: 0 2px;
    border: 2px solid var(--go);
    border-radius: 999px;
    background: var(--card);
    color: var(--go);
    font: 700 15px/1.3 var(--font);
  }

  .suggestion:hover {
    background: var(--go);
    color: var(--on-hot);
  }

  .add {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
    border: 2px dashed color-mix(in srgb, var(--ink) 20%, transparent);
    border-radius: 16px;
    background: none;
    color: var(--ink-soft);
    font: 700 16px/1 var(--font);
  }

  .add:hover {
    border-color: var(--go);
    color: var(--go);
  }

  .num.factor {
    width: 96px;
    font-size: 20px;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .swatch {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2px solid transparent;
    border-radius: 50%;
    cursor: pointer;
  }

  .swatch .chip {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--ink) 20%, transparent);
  }

  .swatch.on {
    border-color: var(--ink);
  }

  .swatch:has(input:focus-visible) {
    outline: 3px solid var(--focus);
    outline-offset: 2px;
  }

  .preview {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .thumb.big {
    flex: none;
    width: 76px;
    height: 76px;
  }

  .key {
    display: inline-block;
    width: 12px;
    height: 12px;
    margin: 0 2px 0 6px;
    border-radius: 3px;
    vertical-align: -1px;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 20%, transparent);
  }

  .key:first-child {
    margin-left: 0;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .dialog-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 16px;
  }

  @media (max-width: 520px) {
    .card {
      padding: 16px;
    }

    .row {
      grid-template-columns: minmax(0, 1fr) auto 32px;
      padding: 10px;
    }

    .n {
      display: none;
    }

    .issues {
      grid-column: 1 / -1;
    }

    .sentence {
      font-size: 20px;
      gap: 6px;
    }

    .modes {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
