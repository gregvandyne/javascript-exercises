<script lang="ts">
  // Home: "Your activities", every activity in the teacher's game save, newest first. New
  // activity makes a fresh set of the kind picked and opens it in the editor; each card's
  // ⋯ menu opens it, copies its student link (sharing it first) or deletes it.
  import Donut, { type LandedSprinkle } from '../components/Donut.svelte'
  import Page from '../components/Page.svelte'
  import {
    createActivity,
    deleteActivity,
    isShared,
    shareActivity,
    sortedActivities,
    type SavedActivity,
  } from '../lib/activities.svelte'
  import AreaSquare from '../components/AreaSquare.svelte'
  import { displayTitle, isProblem, isReady } from '../lib/activity'
  import { go, show } from '../lib/nav.svelte'
  import { canSave, copy, isPreview, setLink, studentOnly } from '../lib/oomba'
  import { ITEM_WORDS } from '../lib/items'
  import { KINDS, kind, type KindName } from '../lib/kinds'
  import { COLOURS, shades } from '../lib/product'

  const activities = $derived(sortedActivities())

  const open = (a: SavedActivity) => go({ name: 'edit', id: a.id })

  /** The New activity menu: one kind for now, more to come. */
  let choosing = $state(false)
  const create = (name: KindName) => open(createActivity(name))

  /** A card's problems, written out: "1/4 of 20, 3/4 of 24" or "2/3 × 3/4, 2 1/3 × 1/2". */
  function written(a: SavedActivity, count?: number): string {
    const ok = (_: unknown, i: number) => isProblem(a, i)
    const rows =
      a.kind === 'multiplying'
        ? a.problems.filter(ok).map((p) => `${p.a.trim()} × ${p.b.trim()}`)
        : a.problems.filter(ok).map((p) => `${p.numerator}/${p.denominator} of ${p.whole}`)
    return rows.slice(0, count).join(', ')
  }

  /** A card's second line: what kind, how many problems, on what, worked how. */
  function summary(a: SavedActivity): string {
    const n = a.problems.length
    const look =
      a.kind === 'multiplying'
        ? `${COLOURS[a.colours.card].label} and ${COLOURS[a.colours.overlay].label.toLowerCase()}`
        : a.item === 'mixed'
          ? 'Mixed foods'
          : ITEM_WORDS[a.item].label
    const mode = a.mode === 'watch' ? 'Watch' : 'Interactive'
    return `${kind(a.kind).title} · ${n} ${n === 1 ? 'problem' : 'problems'} · ${look} · ${mode}${a.perStudent ? ' · different for each student' : ''}`
  }

  // A few toppings on each card's picture.
  const COLORS = ['#ff4d4d', '#ffb020', '#ffe14d', '#2fbf71', '#3d8bff', '#9b5cff']
  const sample: LandedSprinkle[] = Array.from({ length: 8 }, (_, n) => ({
    id: n,
    deal: n,
    group: 0,
    slot: n,
    color: COLORS[(n * 5) % COLORS.length],
    rotation: (n * 53) % 180,
  }))

  // --- each card's ⋯ menu ---

  let menuFor = $state<string | null>(null)
  let confirmingDelete = $state<string | null>(null)
  let copied = $state<string | null>(null)
  let opener: HTMLElement | null = null
  let newButton = $state<HTMLButtonElement>()

  function toggleMenu(id: string, button: HTMLElement) {
    menuFor = menuFor === id ? null : id
    confirmingDelete = null
    opener = button
  }

  // Escape closes an open menu and puts focus back on the button that opened it.
  function onKey(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    if (choosing) {
      choosing = false
      newButton?.focus()
    } else if (menuFor) {
      menuFor = null
      confirmingDelete = null
      opener?.focus()
    }
  }

  function closeMenus(event: PointerEvent) {
    // The path is taken when the press happened, so a menu that redraws itself on the
    // press (as Delete does) still counts as inside.
    const inside = event
      .composedPath()
      .some((el) => el instanceof HTMLElement && el.classList.contains('menu-wrap'))
    if (!inside) {
      choosing = false
      menuFor = null
      confirmingDelete = null
    }
  }

  /** Copy student link: shares it first (or again, when it changed since), then copies the link. */
  let copyError = $state<string | null>(null)
  async function copyLink(a: SavedActivity) {
    copyError = null
    if (!isShared(a)) {
      const r = await shareActivity(a)
      if (r.error) {
        copyError = r.error
        return
      }
    }
    if (await copy(setLink(a.setId))) {
      copied = a.id
      setTimeout(() => {
        copied = null
        menuFor = null
      }, 1200)
    } else copyError = 'Copying didn’t work here. Open the activity to see its class code and student link.'
  }

  function remove(a: SavedActivity) {
    deleteActivity(a.id)
    menuFor = null
    confirmingDelete = null
  }
</script>

<svelte:window onpointerdown={closeMenus} onkeydown={onKey} />

<Page wide>
  <header class="top">
    <div>
      <h1>Your activities</h1>
      <p class="lede">
        Each activity is a set of fraction problems, worked step by step with food cut into equal groups or
        cards and see-through overlays. Share one with a link or a class code, or assign it to a class.
      </p>
    </div>
    <div class="top-actions">
      {#if !studentOnly()}
        <button type="button" class="btn-ghost" onclick={() => show({ name: 'start' })}>Not a teacher?</button>
      {/if}
      <div class="menu-wrap new-wrap">
        <button
          type="button"
          class="btn-primary"
          aria-haspopup="menu"
          aria-expanded={choosing}
          bind:this={newButton}
          onclick={() => (choosing = !choosing)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          New activity
        </button>
        {#if choosing}
          <div class="menu" role="menu">
            {#each KINDS as k (k.name)}
              <button type="button" role="menuitem" onclick={() => create(k.name)}>
                <b>{k.title}</b>
                <small>{k.tagline}</small>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </header>

  {#if !activities.length}
    <div class="empty">
      <p>No activities yet. Make your first one:</p>
      <div class="empty-actions">
        {#each KINDS as k (k.name)}
          <button type="button" class="btn-primary" onclick={() => create(k.name)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            {k.title}
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <ul class="grid">
    {#each activities as a (a.id)}
      <li class="card widget g-class">
        <button type="button" class="open" onclick={() => open(a)}>
          <span class="thumb" aria-hidden="true">
            {#if a.kind === 'multiplying'}
              <AreaSquare rows={3} shadedRows={[0, 1]} columns={4} shadedColumns={[0, 1, 2]} overlaid shades={shades(a.colours)} />
            {:else}
              <Donut item={a.item === 'mixed' ? 'donut' : a.item} groups={1} chopped sprinkles={sample} />
            {/if}
          </span>
          <span class="text">
            <span class="title">{displayTitle(a)}</span>
            <span class="snippet">
              {#if a.perStudent}
                A fresh set for each student, like {written(a, 3)} …
              {:else}
                {written(a)}
              {/if}
            </span>
            <span class="meta">{summary(a)}</span>
          </span>
        </button>
        <div class="menu-wrap">
          <button
            type="button"
            class="iconbtn"
            aria-haspopup="menu"
            aria-expanded={menuFor === a.id}
            aria-label={`More for ${displayTitle(a)}`}
            onclick={(event) => toggleMenu(a.id, event.currentTarget)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"
              ><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg
            >
          </button>
          {#if menuFor === a.id}
            <div class="menu" role="menu">
              {#if confirmingDelete === a.id}
                <p class="confirm">Delete “{displayTitle(a)}” for good?</p>
                <div class="confirm-row">
                  <button type="button" class="btn-danger" onclick={() => remove(a)}>Delete</button>
                  <button type="button" class="btn-ghost" onclick={() => (confirmingDelete = null)}>Keep</button>
                </div>
              {:else}
                <button type="button" role="menuitem" onclick={() => open(a)}>Open</button>
                {#if canSave() && !isPreview()}
                  <button type="button" role="menuitem" disabled={!isReady(a)} onclick={() => copyLink(a)}>
                    {copied === a.id ? 'Copied the student link' : isReady(a) ? 'Copy student link' : 'Fix its problems to share it'}
                  </button>
                  {#if copyError}<p class="confirm" role="alert">{copyError}</p>{/if}
                {/if}
                <button type="button" role="menuitem" class="danger" onclick={() => (confirmingDelete = a.id)}
                  >Delete</button
                >
              {/if}
            </div>
          {/if}
        </div>
      </li>
    {/each}
  </ul>
</Page>

<style>
  .top {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px 24px;
    margin-bottom: 8px;
  }

  @media (max-width: 720px) {
    .top {
      flex-wrap: wrap;
    }
  }

  h1 {
    margin: 0;
    font: 700 clamp(30px, 6vw, 40px) / 1.1 var(--font);
  }

  .lede {
    max-width: 44rem;
    margin: 6px 0 0;
    color: var(--ink-soft);
    font: 400 18px/1.45 var(--font-text);
  }

  .top-actions {
    display: flex;
    flex: none;
    gap: 10px;
  }

  .new-wrap {
    position: relative;
  }

  .empty {
    padding: 36px 24px;
    text-align: center;
    border: 3px dashed color-mix(in srgb, var(--ink) 15%, transparent);
    border-radius: 24px;
    color: var(--ink-soft);
    font: 400 18px/1.4 var(--font-text);
  }

  .empty p {
    margin: 0;
  }

  .empty-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    margin-top: 16px;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
    gap: 16px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .card {
    position: relative;
    border-radius: 22px;
    background: var(--card);
    box-shadow: var(--shadow);
    transition: box-shadow 0.15s;
  }

  .card:hover {
    box-shadow: var(--shadow-hi);
  }

  .open {
    display: flex;
    width: 100%;
    gap: 14px;
    border: 0;
    background: none;
    text-align: start;
    font: inherit;
    padding: 16px 18px;
    border-radius: 22px;
    color: var(--ink);
    text-decoration: none;
  }

  .thumb {
    flex: none;
    width: 56px;
    height: 56px;
  }

  .text {
    display: grid;
    gap: 6px;
    min-width: 0;
    padding-right: 30px;
  }

  .title {
    overflow: hidden;
    font: 700 20px/1.2 var(--font);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .snippet {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    color: var(--ink-soft);
    font: 400 15px/1.45 var(--font-text);
    font-variant-numeric: tabular-nums;
  }

  .meta {
    color: var(--ink-soft);
    font: 400 13px/1.35 var(--font-text);
    opacity: 0.85;
  }

  .menu-wrap:not(.new-wrap) {
    position: absolute;
    top: 10px;
    right: 10px;
  }

  .iconbtn {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 2px solid transparent;
    border-radius: 12px;
    background: none;
    color: var(--ink-soft);
  }

  .iconbtn svg {
    width: 20px;
    height: 20px;
    fill: currentColor;
  }

  .iconbtn:hover,
  .iconbtn[aria-expanded='true'] {
    border-color: color-mix(in srgb, var(--ink) 12%, transparent);
    background: var(--card2);
  }

  .menu {
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 8;
    display: flex;
    flex-direction: column;
    min-width: 220px;
    padding: 6px;
    border-radius: 16px;
    background: var(--card);
    box-shadow: var(--shadow-hi);
  }

  .new-wrap .menu {
    min-width: 300px;
  }

  .menu button[role='menuitem'] {
    padding: 9px 12px;
    border: none;
    border-radius: 10px;
    background: none;
    color: var(--ink);
    font: 400 16px/1.3 var(--font-text);
    text-align: left;
  }

  .menu button[role='menuitem']:hover:not(:disabled) {
    background: var(--card2);
  }

  .menu button[role='menuitem']:disabled {
    color: var(--ink-soft);
    cursor: not-allowed;
  }

  .menu button[role='menuitem'] b,
  .menu button[role='menuitem'] small {
    display: block;
  }

  .menu button[role='menuitem'] b {
    font: 700 17px/1.3 var(--font);
  }

  .menu button[role='menuitem'] small {
    margin-top: 2px;
    color: var(--ink-soft);
    font-size: 14px;
  }

  .menu .danger {
    color: var(--coral) !important;
  }

  .confirm {
    margin: 0;
    padding: 6px 8px;
    font: 400 15px/1.4 var(--font-text);
  }

  .confirm-row {
    display: flex;
    gap: 8px;
    padding: 0 6px 6px;
  }

  .confirm-row button {
    padding: 7px 14px;
    font-size: 15px;
  }
</style>
