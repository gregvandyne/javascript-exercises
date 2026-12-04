<svelte:options namespace="svg" />

<script lang="ts">
  // A Petri dish from above: a clear glass rim, then golden agar. No germs: the germs are the toppings.
  let { shine = false }: { shine?: boolean } = $props()
</script>

<circle cx="200" cy="200" r="186" fill="#d3e9ec" />
<circle cx="200" cy="200" r="184" fill="none" stroke="#9cc3c9" stroke-width="4" />
<!-- Rim shadow: the lower-right crescent between the rim and a circle nudged up-left. -->
<path fill="#2b2b3a" opacity="0.12" d="M268.61 27.12A186 186 0 1 1 16.27 228.98A180 180 0 1 0 268.61 27.12Z" />
<circle cx="203" cy="206" r="166" fill="#2b2b3a" opacity="0.14" />
<circle cx="200" cy="200" r="166" fill="#f5d273" class="frosting" />
<circle cx="200" cy="200" r="163" fill="none" stroke="#e5b64c" stroke-width="5" />
<circle cx="200" cy="200" r="146" fill="none" stroke="#fbe5a6" stroke-width="3" opacity="0.8" />
<g fill="none" stroke="#fff" stroke-linecap="round" stroke-width={shine ? 13 : 10} opacity={shine ? 0.7 : 0.55}>
  <path d="M25.2 153.2A181 181 0 0 1 144.1 27.9" />
  <path d="M43.2 290.5A181 181 0 0 1 25.2 246.8" />
</g>
