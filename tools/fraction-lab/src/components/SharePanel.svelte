<!--
  Sharing an activity with students, in the editor: Share saves it on Oomba (a question set: lib/activities.svelte.ts
  shareActivity), then the panel shows its student link (Copy), its class code, and Assign to a class for a teacher who
  may assign. A shared activity changed since keeps its link and code: "Update for students" saves it again under them.
-->
<script lang="ts">
  import { isShared, shareActivity, type SavedActivity } from '../lib/activities.svelte'
  import { assign, canAssign, canSave, classCode, copy, setLink } from '../lib/oomba'

  let { activity, ready }: { activity: SavedActivity; ready: boolean } = $props()

  let busy = $state(false)
  let error = $state('')
  let copied = $state(false)
  let copyTimer = 0

  const shared = $derived(isShared(activity))
  const link = $derived(setLink(activity.setId))

  async function share() {
    if (busy || !ready) return
    busy = true
    error = ''
    const r = await shareActivity(activity)
    busy = false
    if (r.error) error = r.error
  }

  async function copyLink() {
    if (!link) return
    copied = await copy(link)
    if (!copied) error = 'Copying didn’t work here. Select the link and copy it.'
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => (copied = false), 2500)
  }

  async function assignIt() {
    if (!shared) await share()
    if (activity.setId && isShared(activity)) assign(activity.setId)
  }
</script>

{#if ready && canSave()}
  <section class="share widget g-join" aria-label="Share with students">
    {#if !activity.setId}
      <div class="row">
        <p class="what">Share it to get a class code and a student link{canAssign() ? ', or assign it to a class' : ''}.</p>
        <div class="buttons">
          {#if canAssign()}
            <button type="button" class="btn-ghost" disabled={busy} onclick={assignIt}>Assign to a class</button>
          {/if}
          <button type="button" class="btn-primary" disabled={busy} onclick={share}>{busy ? 'Saving…' : 'Share with students'}</button>
        </div>
      </div>
    {:else}
      <div class="row">
        <div class="where">
          <span class="label">Class code</span>
          <b class="code" data-code>{classCode(activity.setId)}</b>
        </div>
        {#if link}
          <div class="where grow">
            <span class="label">Student link</span>
            <input class="link" type="text" readonly value={link} aria-label="Student link" onfocus={(e) => e.currentTarget.select()} />
          </div>
        {/if}
        <div class="buttons">
          {#if link}
            <button type="button" class="btn-ghost" onclick={copyLink}>{copied ? 'Copied' : 'Copy link'}</button>
          {/if}
          {#if canAssign()}
            <button type="button" class="btn-ghost" disabled={busy} onclick={assignIt}>Assign to a class</button>
          {/if}
        </div>
      </div>
      {#if !shared}
        <div class="row changed">
          <p class="what">You changed this activity since you shared it. Students still get it as it was.</p>
          <button type="button" class="btn-primary" disabled={busy} onclick={share}>{busy ? 'Saving…' : 'Update for students'}</button>
        </div>
      {/if}
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  .share {
    display: grid;
    gap: 12px;
    padding: 16px 18px;
    border-radius: 20px;
    background: var(--card);
    box-shadow: var(--shadow);
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 12px 16px;
  }
  .changed {
    align-items: center;
    padding-top: 12px;
    border-top: 2px solid var(--line);
  }
  .what {
    flex: 1 1 260px;
    margin: 0;
    font: 400 17px/1.4 var(--font-text);
    color: var(--ink-soft);
  }
  .where {
    display: grid;
    gap: 4px;
  }
  .grow {
    flex: 1 1 240px;
    min-width: 0;
  }
  .label {
    font: 700 13px/1 var(--font);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .code {
    font: 700 24px/1.2 var(--font);
    letter-spacing: 0.06em;
    white-space: nowrap;
  }
  .link {
    width: 100%;
    min-width: 0;
    padding: 8px 10px;
    border: 2px solid var(--line);
    border-radius: 12px;
    font: 400 15px/1.2 var(--font-text);
    color: var(--ink);
    background: var(--card2);
    user-select: text;
    -webkit-user-select: text;
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .error {
    margin: 0;
    color: var(--coral);
    font: 700 16px/1.3 var(--font-text);
  }
</style>
