<svelte:options namespace="svg" />

<script lang="ts">
  // One sprout: a short stem with two leaves out of a little mound of soil, leaning a little.
  let { rotation = 0 }: { rotation?: number; toward?: number } = $props()
  const lean = $derived((rotation % 30) - 15)
</script>

<ellipse cx="0.5" cy="8" rx="7" ry="3.2" fill="#4b321c" />
<g transform={`rotate(${lean} 0 8)`}>
  <path d="M0 8L0 -3" stroke="#3f8a3a" stroke-width="2.6" stroke-linecap="round" />
  <path d="M0 -2C-2.5 -11 -12.5 -11.5 -12.5 -5C-7 -2.5 -3 -2.5 0 -2Z" fill="#6cc25e" stroke="#3f8a3a" stroke-width="1.4" />
  <path d="M0 -2C2.5 -11 12.5 -11.5 12.5 -5C7 -2.5 3 -2.5 0 -2Z" fill="#86d677" stroke="#3f8a3a" stroke-width="1.4" />
</g>
