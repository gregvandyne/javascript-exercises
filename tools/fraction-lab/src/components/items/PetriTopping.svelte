<svelte:options namespace="svg" />

<script lang="ts">
  // One friendly germ: a round body with knobbed spikes, two eyes and a smile. Its colour
  // follows its random turn, so a dish holds a mix; its face always stays upright.
  let { rotation = 0 }: { rotation?: number; toward?: number } = $props()
  const KINDS = [
    { body: '#57b96a', ink: '#2c7a3b' },
    { body: '#9470dc', ink: '#5a3a9e' },
    { body: '#ef7a6b', ink: '#b13d31' },
    { body: '#4aa6e0', ink: '#22679b' },
  ]
  const kind = $derived(KINDS[Math.abs(Math.round(rotation)) % KINDS.length])
  const SPIKES = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2)
</script>

<g transform="translate(1 2.5)"><circle r="11.5" fill="#2b2b3a" opacity="0.18" /></g>
<g transform={`rotate(${rotation})`} stroke={kind.ink} stroke-linecap="round">
  {#each SPIKES as a (a)}
    <line x1={Math.cos(a) * 7.6} y1={Math.sin(a) * 7.6} x2={Math.cos(a) * 10.5} y2={Math.sin(a) * 10.5} stroke-width="2" />
    <circle cx={Math.cos(a) * 10.6} cy={Math.sin(a) * 10.6} r="1.6" fill={kind.ink} stroke="none" />
  {/each}
</g>
<circle r="8.4" fill={kind.body} stroke={kind.ink} stroke-width="1.6" />
<circle cx="-3.2" cy="-3.6" r="2" fill="#fff" opacity="0.55" />
<circle cx="-2.7" cy="0.2" r="1.35" fill="#1d2b22" />
<circle cx="2.7" cy="0.2" r="1.35" fill="#1d2b22" />
<path d="M-2.4 3.2Q0 5.3 2.4 3.2" fill="none" stroke="#1d2b22" stroke-width="1.3" stroke-linecap="round" />
