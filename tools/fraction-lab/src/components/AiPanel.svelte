<!--
  "Make problems with AI" in the editor (BRB.draftFractions; only for a grown-up who may host, with the AI on): the
  teacher says what they want in a line, and the AI picks the numbers. The server checks every problem by the game's own
  rules; the problems land in the list for the teacher to check and change. Nothing is saved or shared until they share.
  The AI look: a calm grape panel with a small "✨ AI" chip, as Crossword's and Word Hunt's.
-->
<script lang="ts">
  import { DRAFT_ERRORS, draftProblems, type Drafted } from '../lib/oomba'

  let { kind, onmade }: { kind: 'whole' | 'multiply'; onmade: (made: Drafted) => void } = $props()

  const COUNTS = [5, 10, 15, 20]
  let ask = $state('')
  let count = $state(10)
  let busy = $state(false)
  let error = $state('')

  async function make() {
    if (busy) return
    busy = true
    error = ''
    const r = await draftProblems(ask.replace(/\s+/g, ' ').trim(), kind, count)
    busy = false
    if (r.error || !r.problems?.length) error = DRAFT_ERRORS[r.error ?? 'aiFailed'] ?? DRAFT_ERRORS.aiFailed
    else onmade(r)
  }
</script>

<section class="ai ai-panel" aria-labelledby="ai-title" aria-busy={busy}>
  <h3 id="ai-title"><span class="ai-chip" aria-hidden="true">✨ AI</span>Make problems with AI</h3>
  <p class="what">
    Say what you’d like and the AI picks the numbers. Every problem is checked to fit the game, and you can change any of
    them.
  </p>
  <!-- No <form>: the game frame blocks form submits. -->
  <div class="fields">
    <label class="line">
      <span class="label">What should the problems be? (optional)</span>
      <input
        type="text"
        bind:value={ask}
        maxlength="200"
        placeholder={kind === 'multiply' ? 'For example: a fraction times a mixed number, grade 5' : 'For example: halves and fourths for grade 3'}
        onkeydown={(e) => e.key === 'Enter' && make()}
      />
    </label>
    <label class="how">
      <span class="label">How many</span>
      <select bind:value={count}>
        {#each COUNTS as n (n)}<option value={n}>{n}</option>{/each}
      </select>
    </label>
    <button type="button" class="btn-primary btn-ai" disabled={busy} onclick={make}>{busy ? 'Making…' : 'Make problems'}</button>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .ai {
    display: grid;
    gap: 10px;
    padding: 14px 16px;
  }
  h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font: 800 18px/1.2 var(--font);
  }
  .what {
    margin: 0;
    font: 400 15px/1.4 var(--font);
    color: var(--muted);
  }
  .fields {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px;
  }
  label {
    display: grid;
    gap: 4px;
  }
  .line {
    flex: 1 1 260px;
    min-width: 0;
  }
  .label {
    font: 700 14px/1.2 var(--font);
    color: var(--muted);
  }
  input,
  select {
    min-height: 48px;
    padding: 8px 12px;
    border: 2px solid var(--line);
    border-radius: var(--r-sm);
    font: 400 16px/1.2 var(--font);
    background: var(--card);
    user-select: text;
    -webkit-user-select: text;
  }
  input {
    width: 100%;
  }
  .error {
    margin: 0;
    color: var(--coral);
    font: 700 15px/1.3 var(--font);
  }
</style>
