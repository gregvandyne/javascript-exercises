<svelte:options namespace="svg" />

<script lang="ts">
  // One bubble: a see-through ring with a white glint; its size varies a little.
  let { rotation = 0 }: { rotation?: number; toward?: number } = $props()
  const r = $derived(8 + (Math.abs(Math.round(rotation)) % 5) * 0.6)
</script>

<circle r={r} fill="#eafcff" fill-opacity="0.55" stroke="#2f8fab" stroke-width="1.8" />
<path d={`M${-r * 0.62} ${-r * 0.05}A${r * 0.62} ${r * 0.62} 0 0 1 ${-r * 0.05} ${-r * 0.62}`} fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" />
<circle cx={r * 0.35} cy={r * 0.4} r={r * 0.13} fill="#fff" opacity="0.8" />
