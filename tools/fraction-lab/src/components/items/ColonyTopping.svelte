<svelte:options namespace="svg" />

<script lang="ts">
  // One colony: a round cream spot with a brighter middle and a glint; its size varies a little.
  let { rotation = 0 }: { rotation?: number; toward?: number } = $props()
  const r = $derived(8.5 + (Math.abs(Math.round(rotation)) % 5) * 0.6)
</script>

<circle cx="0.8" cy="2" r={r} fill="#2b2b3a" opacity="0.16" />
<circle r={r} fill="#fff3d3" stroke="#e2c789" stroke-width="1.6" />
<circle r={r * 0.55} fill="#ffe6a6" />
<circle cx={-r * 0.38} cy={-r * 0.38} r={r * 0.22} fill="#fff" opacity="0.85" />
