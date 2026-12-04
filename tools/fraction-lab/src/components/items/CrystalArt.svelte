<svelte:options namespace="svg" />

<script lang="ts">
  // A glass crystal dish from above: a pale blue bowl, deeper towards the middle. No crystals: they are the toppings.
  let { shine = false }: { shine?: boolean } = $props()
</script>

<circle cx="200" cy="200" r="186" fill="#d6e4f1" />
<circle cx="200" cy="200" r="184" fill="none" stroke="#9db3c8" stroke-width="4" />
<path fill="#2b2b3a" opacity="0.12" d="M268.61 27.12A186 186 0 1 1 16.27 228.98A180 180 0 1 0 268.61 27.12Z" />
<circle cx="200" cy="200" r="168" fill="#c3d7ee" class="frosting" />
<circle cx="200" cy="200" r="138" fill="#cfe0f3" />
<circle cx="200" cy="200" r="100" fill="#dce9f7" />
<g fill="none" stroke="#fff" stroke-linecap="round" stroke-width={shine ? 13 : 10} opacity={shine ? 0.75 : 0.6}>
  <path d="M25.2 153.2A181 181 0 0 1 144.1 27.9" />
  <path d="M43.2 290.5A181 181 0 0 1 25.2 246.8" />
</g>
