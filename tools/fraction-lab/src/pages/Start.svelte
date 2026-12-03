<script lang="ts">
  // Who's playing? Opened without a link or a lesson, the game asks first: a teacher goes on to their activities, a
  // student to their own screen: a class code from their teacher, or practicing alone (5 problems made fresh from the
  // starting settings, a new set each time). On the student path (BRB.asStudent) the student's screen is the first one.
  import { fromItem, newActivity } from '../lib/activity'
  import { KINDS, type KindName } from '../lib/kinds'
  import { NAME } from '../lib/name'
  import { go, show } from '../lib/nav.svelte'
  import { findSet, studentOnly } from '../lib/oomba'

  let { student = false }: { student?: boolean } = $props()

  let code = $state('')
  let busy = $state(false)
  let error = $state('')
  const ERRORS: Record<string, string> = {
    short: 'A class code has 10 letters and numbers, like ABCDE 23456.',
    none: 'That code doesn’t open an activity. Check it with your teacher.',
    offline: 'That didn’t work. Check the connection and try again.',
    preview: 'Class codes work once the game is published.',
  }

  async function openCode(event: SubmitEvent | MouseEvent) {
    event.preventDefault()
    if (busy) return
    busy = true
    error = ''
    const r = await findSet(code)
    busy = false
    if ('error' in r) {
      error = ERRORS[r.error] ?? ERRORS.offline
      return
    }
    const activity = fromItem(r.item)
    if (!activity) {
      error = ERRORS.none
      return
    }
    go({ name: 'play', activity, from: 'code', setId: r.id })
  }

  function practice(kind: KindName) {
    go({ name: 'play', activity: { ...newActivity(kind), perStudent: true }, from: 'code' })
  }
</script>

<div class="page">
  <main>
    <p class="brand"><span class="mark" aria-hidden="true">½</span>{NAME}</p>
    {#if !student}
      <h1>Who’s playing?</h1>
      <div class="paths">
        <button type="button" class="path widget g-time" onclick={() => go({ name: 'student' })}>
          <span class="who"><span class="wicon" aria-hidden="true">✏️</span>I’m a student</span>
          <span class="what">Type the class code from your teacher, or practice on your own.</span>
          <span class="go">Let’s go</span>
        </button>
        <button type="button" class="path teacher widget g-class" onclick={() => go({ name: 'home' })}>
          <span class="who"><span class="wicon" aria-hidden="true">📋</span>I’m a teacher</span>
          <span class="what">Make fraction activities and share them with your class.</span>
          <span class="go">Your activities</span>
        </button>
      </div>
    {:else}
      <h1>Ready to play?</h1>
      <!-- No <form>: the game frame blocks form submits. -->
      <section class="box widget g-join" aria-labelledby="code-title">
        <h2 id="code-title"><span class="wicon" aria-hidden="true">🔑</span>Got a class code?</h2>
        <div class="code-row">
          <input
            type="text"
            bind:value={code}
            placeholder="ABCDE 23456"
            aria-label="Class code"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            maxlength="16"
            onkeydown={(e) => e.key === 'Enter' && openCode(e as unknown as MouseEvent)}
          />
          <button type="button" class="btn-primary" disabled={busy} onclick={openCode}>{busy ? 'Opening…' : 'Open'}</button>
        </div>
        {#if error}<p class="error" role="alert">{error}</p>{/if}
      </section>
      <section class="box widget g-tools" aria-labelledby="practice-title">
        <h2 id="practice-title"><span class="wicon" aria-hidden="true">½</span>Practice on your own</h2>
        <div class="kinds">
          {#each KINDS as k (k.name)}
            <button type="button" class="kind" onclick={() => practice(k.name)}>
              <b>{k.title}</b>
              <small>{k.tagline}</small>
            </button>
          {/each}
        </div>
      </section>
      {#if !studentOnly()}
        <button type="button" class="back" onclick={() => show({ name: 'start' })}>← Who’s playing?</button>
      {/if}
    {/if}
  </main>
</div>

<style>
  .page {
    height: 100dvh;
    overflow-y: auto;
    user-select: text;
    -webkit-user-select: text;
  }
  main {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    max-width: 760px;
    margin: 0 auto;
    padding: 32px 16px 48px;
    text-align: center;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font: 700 30px/1 var(--font);
    color: var(--accent);
  }
  .mark {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 13px;
    background: var(--accent);
    color: var(--on-hot);
    font-size: 26px;
  }
  h1 {
    margin: 4px 0 0;
    font: 700 clamp(30px, 6vw, 40px) / 1.1 var(--font);
  }
  .paths {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    width: 100%;
  }
  .path {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    min-height: 190px;
    padding: 22px 20px;
    border: none;
    border-radius: 24px;
    background: var(--card);
    box-shadow: var(--shadow);
    text-align: start;
    color: var(--ink);
  }
  .path:hover {
    box-shadow: var(--shadow-hi);
  }
  .who {
    display: flex;
    align-items: center;
    gap: 10px;
    font: 700 26px/1.1 var(--font);
  }
  .what {
    flex: 1;
    font: 400 17px/1.4 var(--font-text);
    color: var(--ink-soft);
  }
  .go {
    padding: 10px 18px;
    border-radius: 999px;
    background: var(--go);
    color: var(--on-hot);
    font: 700 17px/1 var(--font);
  }
  .teacher .go {
    background: var(--accent);
  }
  .box {
    display: grid;
    gap: 12px;
    width: 100%;
    padding: 20px;
    border-radius: 24px;
    background: var(--card);
    box-shadow: var(--shadow);
  }
  h2 {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    margin: 0;
    font: 700 22px/1.1 var(--font);
  }
  .code-row {
    display: flex;
    justify-content: center;
    gap: 10px;
  }
  .code-row input {
    width: min(100%, 260px);
    min-width: 0;
    padding: 10px 14px;
    border: 2px solid var(--line);
    border-radius: 14px;
    font: 700 22px/1.1 var(--font);
    letter-spacing: 0.06em;
    text-align: center;
    text-transform: uppercase;
    color: var(--ink);
  }
  .error {
    margin: 0;
    color: var(--coral);
    font: 700 16px/1.3 var(--font-text);
  }
  .kinds {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 10px;
  }
  .kind {
    display: grid;
    gap: 4px;
    padding: 14px 16px;
    border: 2px solid var(--line);
    border-radius: 18px;
    background: var(--card2);
    text-align: start;
    color: var(--ink);
  }
  .kind b {
    font: 700 19px/1.2 var(--font);
  }
  .kind small {
    font: 400 15px/1.35 var(--font-text);
    color: var(--ink-soft);
  }
  .back {
    border: none;
    background: none;
    color: var(--go);
    font: 700 17px/1.2 var(--font);
  }
  @media (max-width: 560px) {
    .paths {
      grid-template-columns: 1fr;
    }
    .path {
      min-height: 0;
    }
  }
</style>
