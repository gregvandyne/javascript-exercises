<!--
  The frame for a teacher page (Home, the editor): it scrolls, unlike the student page, under a small header with the
  game's name.
-->
<script lang="ts">
  import type { Snippet } from 'svelte'
  import { t } from '../lib/i18n'

  let { wide = false, children }: { wide?: boolean; children: Snippet } = $props()
</script>

<div class="scroller">
  <div class="page">
    <p class="brand" aria-hidden="true"><span class="mark">½</span>{t('name')}</p>
    <main class:wide>
      {@render children()}
    </main>
  </div>
</div>
<style>
  .scroller {
    height: 100dvh;
    overflow-y: auto;
    user-select: text;
    -webkit-user-select: text;
  }

  /* The corner buttons sit on this, so they scroll with the page. */
  .page {
    position: relative;
    min-height: 100%;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 1120px;
    margin: 0 auto;
    padding: 18px 20px 0;
    font: 700 19px/1 var(--font);
    color: var(--ink);
  }

  .mark {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 9px;
    background: var(--accent);
    color: var(--on-hot);
    font-size: 17px;
  }

  main {
    max-width: 820px;
    margin: 0 auto;
    padding: 20px 20px 64px;
    display: grid;
    gap: 20px;
    align-content: start;
  }

  main.wide {
    max-width: 1120px;
  }

  @media (max-width: 520px) {
    main {
      padding-inline: 16px;
    }
  }
</style>
