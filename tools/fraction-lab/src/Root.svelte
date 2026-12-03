<script lang="ts">
  // Fraction Lab. Opened with an activity (a student link, a class code, a lesson step or Hub handout) it goes straight
  // to the student page for it; otherwise it asks who's playing: a teacher goes on to their activities, a student to a
  // class code. On the student path (BRB.asStudent) it never asks, and the teacher's screens are out of reach
  // (lib/nav.svelte.ts).
  import Editor from './pages/Editor.svelte'
  import Home from './pages/Home.svelte'
  import Start from './pages/Start.svelte'
  import Student from './pages/Student.svelte'
  import { adopt, loadList } from './lib/activities.svelte'
  import { fromItem } from './lib/activity'
  import { go, goBack, nav, show } from './lib/nav.svelte'
  import { assignFirst, openedSet, studentOnly } from './lib/oomba'

  // The teacher's activities, read from the game save once here: never first inside a screen's derived values, where
  // Svelte doesn't allow a change to state.
  loadList()

  const opened = openedSet()
  if (opened === 'missing') nav.view = { name: 'invalid' }
  else if (opened) {
    const activity = fromItem(opened.item)
    nav.view = activity ? { name: 'play', activity, from: 'link', setId: opened.id, mine: opened.mine } : { name: 'invalid' }
  } else if (assignFirst() && !studentOnly()) nav.view = { name: 'home' }

  // The tests' view of the game (window.__brbTest, which the SDK makes): which screen, and on the student page which
  // problem and step (FractionProblem and ProductProblem mark their <main> with them).
  try {
    const w = window as unknown as { __brbTest?: Record<string, unknown> }
    w.__brbTest = Object.assign(w.__brbTest ?? {}, {
      flState: () => {
        const m = document.querySelector<HTMLElement>('main[data-step]')
        return {
          view: nav.view.name,
          kind: nav.view.name === 'play' ? nav.view.activity.kind : null,
          step: m?.dataset.step ?? null,
          problem: m ? Number(m.dataset.problem) : null,
          done: !!document.querySelector('main.end'),
        }
      },
    })
  } catch {
    /* no test hook */
  }

  /** The teacher's own activity, opened from its link: into the editor (added to their activities if it isn't there). */
  function editOwn() {
    const v = nav.view
    if (v.name !== 'play' || !v.setId) return
    const a = adopt(v.setId, v.activity)
    show({ name: 'home' })
    go({ name: 'edit', id: a.id })
  }
</script>

{#if nav.view.name === 'start' || nav.view.name === 'student'}
  <Start student={nav.view.name === 'student'} />
{:else if nav.view.name === 'home'}
  <Home />
{:else if nav.view.name === 'edit'}
  {#key nav.view.id}
    <Editor id={nav.view.id} />
  {/key}
{:else if nav.view.name === 'play'}
  {#key nav.view}
    <Student
      activity={nav.view.activity}
      preview={nav.view.from === 'editor'}
      extra={nav.view.from === 'editor'
        ? { label: '← Back to the editor', onclick: goBack }
        : nav.view.from === 'code'
          ? { label: '← Back', onclick: goBack }
          : nav.view.mine && !studentOnly()
            ? { label: 'Edit this activity', onclick: editOwn }
            : undefined}
    />
  {/key}
{:else}
  <main class="broken">
    <h1>This activity isn’t there any more</h1>
    <p>Its teacher may have deleted it. Ask your teacher for the link or class code again.</p>
  </main>
{/if}

<style>
  .broken {
    max-width: 32rem;
    margin: 4rem auto;
    padding: 1.5rem;
    border-radius: 24px;
    background: #fff;
    box-shadow: 0 6px 24px #2b2b3a1a;
  }
  h1 {
    margin: 0;
    font: 700 28px/1.1 var(--font);
  }
  p {
    margin: 0.5rem 0 0;
    font: 400 18px/1.4 var(--font-text);
    color: var(--ink-soft);
  }
</style>
