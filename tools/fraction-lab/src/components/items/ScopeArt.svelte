<svelte:options namespace="svg" />

<script lang="ts">
  // The round view down a microscope: a dark eyepiece ring round a bright, pale-blue field.
  // No cells: the cells are the toppings.
  let { shine = false }: { shine?: boolean } = $props()
</script>

<circle cx="200" cy="200" r="186" fill="#34343f" />
<circle cx="200" cy="200" r="176" fill="#484856" />
<circle cx="200" cy="200" r="168" fill="#c6def0" class="frosting" />
<circle cx="200" cy="200" r="158" fill="#dcecf8" />
<circle cx="200" cy="200" r="132" fill="#ecf5fc" />
<circle cx="200" cy="200" r="96" fill="#f7fbfe" />
<g fill="none" stroke="#fff" stroke-linecap="round" stroke-width={shine ? 11 : 8} opacity={shine ? 0.5 : 0.3}>
  <path d="M28.5 153A178 178 0 0 1 140 30" />
</g>
