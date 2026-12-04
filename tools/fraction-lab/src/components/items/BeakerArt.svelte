<svelte:options namespace="svg" />

<script lang="ts">
  // A beaker seen from above: its glass lip round teal liquid. No bubbles: they rise in it as the toppings.
  let { shine = false }: { shine?: boolean } = $props()
</script>

<circle cx="200" cy="200" r="186" fill="#e1eff3" />
<circle cx="200" cy="200" r="183" fill="none" stroke="#8fb2bd" stroke-width="6" />
<path fill="#2b2b3a" opacity="0.12" d="M268.61 27.12A186 186 0 1 1 16.27 228.98A180 180 0 1 0 268.61 27.12Z" />
<circle cx="200" cy="200" r="170" fill="#62c9bd" class="frosting" />
<circle cx="200" cy="200" r="166" fill="none" stroke="#3aa597" stroke-width="5" />
<circle cx="200" cy="200" r="122" fill="#7ad5ca" opacity="0.7" />
<g fill="none" stroke="#fff" stroke-linecap="round" stroke-width={shine ? 13 : 10} opacity={shine ? 0.7 : 0.55}>
  <path d="M25.2 153.2A181 181 0 0 1 144.1 27.9" />
  <path d="M43.2 290.5A181 181 0 0 1 25.2 246.8" />
</g>
