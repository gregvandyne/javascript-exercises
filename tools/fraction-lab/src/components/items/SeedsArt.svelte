<svelte:options namespace="svg" />

<script lang="ts">
  // A round seed tray from above: a clay rim round dark soil flecked with crumbs. No sprouts: they grow as the toppings.
  let { shine = false }: { shine?: boolean } = $props()
  // Crumbs at fixed places (a golden-angle spiral), so every tray looks the same.
  const CRUMBS = Array.from({ length: 46 }, (_, i) => {
    const a = i * 2.39996, r = 150 * Math.sqrt((i + 0.5) / 46)
    return { x: 200 + r * Math.cos(a), y: 200 + r * Math.sin(a), r: 1.8 + (i % 3) * 0.8 }
  })
</script>

<circle cx="200" cy="200" r="186" fill="#eeb871" />
<path fill="#2b2b3a" opacity="0.14" d="M268.61 27.12A186 186 0 1 1 16.27 228.98A180 180 0 1 0 268.61 27.12Z" />
<circle cx="200" cy="200" r="186" fill="none" stroke="#c98d43" stroke-width="4" />
<circle cx="203" cy="206" r="168" fill="#2b2b3a" opacity="0.16" />
<circle cx="200" cy="200" r="168" fill="#7a5433" class="frosting" />
<g fill="#5d3f24">
  {#each CRUMBS as c, i (i)}<circle cx={c.x} cy={c.y} r={c.r} />{/each}
</g>
<g fill="none" stroke="#fff" stroke-linecap="round" stroke-width={shine ? 12 : 9} opacity={shine ? 0.5 : 0.35}>
  <path d="M25.2 153.2A181 181 0 0 1 144.1 27.9" />
</g>
