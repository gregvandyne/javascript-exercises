<svelte:options namespace="svg" />

<script lang="ts">
  // One crystal: a faceted gem, purple, pink or teal by its random turn, tilted a little.
  let { rotation = 0 }: { rotation?: number; toward?: number } = $props()
  const KINDS = [
    { fill: '#a98be8', ink: '#6748b0' },
    { fill: '#f08fc0', ink: '#b04f83' },
    { fill: '#5fcfc3', ink: '#2b8d83' },
  ]
  const kind = $derived(KINDS[Math.abs(Math.round(rotation)) % KINDS.length])
  const tilt = $derived((rotation % 50) - 25)
  const GEM = 'M0 -12.5L8.5 -3.5L5.5 11L-5.5 11L-8.5 -3.5Z'
</script>

<g transform={`translate(1 2.5) rotate(${tilt})`}><path d={GEM} fill="#2b2b3a" opacity="0.18" /></g>
<g transform={`rotate(${tilt})`}>
  <path d={GEM} fill={kind.fill} stroke={kind.ink} stroke-width="1.6" stroke-linejoin="round" />
  <path d="M0 -12.5L2.5 -2.5L0 11M-8.5 -3.5L2.5 -2.5L8.5 -3.5" fill="none" stroke={kind.ink} stroke-width="1.1" stroke-linejoin="round" />
  <path d="M-5 -5L-1.8 -8.6" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity="0.8" />
</g>
