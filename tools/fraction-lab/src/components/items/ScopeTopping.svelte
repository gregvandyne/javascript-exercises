<svelte:options namespace="svg" />

<script lang="ts">
  // One cell under the microscope: a see-through green oval with a purple nucleus and two specks.
  let { rotation = 0 }: { rotation?: number; toward?: number } = $props()
</script>

<g transform={`rotate(${rotation})`}>
  <ellipse cx="0.8" cy="2.2" rx="12" ry="7.6" fill="#2b2b3a" opacity="0.12" />
  <ellipse rx="12" ry="7.6" fill="#b8e3a6" stroke="#5b9d4b" stroke-width="1.8" />
  <circle cx="3.5" cy="-0.6" r="3.4" fill="#7a5bb5" />
  <circle cx="-6.5" cy="2.4" r="1.4" fill="#5b9d4b" />
  <circle cx="-3.2" cy="-3.6" r="1.1" fill="#5b9d4b" />
  <path d="M-8 -3.5Q-4 -6.4 1 -6.2" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity="0.7" />
</g>
