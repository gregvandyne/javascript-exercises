<!--
  One square of the area model: a card (cut into horizontal strips, some shaded), an
  overlay (see-through, cut into vertical strips), or an overlay laid on a card. The
  overlay is drawn with a multiply blend, as a see-through sheet mixes its colour with
  what's under it, so the overlap shows in the two shades mixed.
-->
<script lang="ts" module>
  /** A rectangle of cells, first and last row and column. */
  export type Box = { r0: number; c0: number; r1: number; c1: number }
</script>

<script lang="ts">
  import { t } from '../lib/i18n'
  type Shades = { card: string; overlay: string; overlap: string }

  type Props = {
    shades: Shades
    /** The card's strips; 0 draws no card, just the overlay on its own. */
    rows?: number
    /** False while the strips are only a preview: dotted lines. */
    rowsCut?: boolean
    shadedRows?: Iterable<number>
    /** The overlay's strips; 0 draws no overlay. */
    columns?: number
    columnsCut?: boolean
    shadedColumns?: Iterable<number>
    /** The overlay lies on the card. */
    overlaid?: boolean
    /** An overlay on its own, drawn see-through, for laying over something else (as it slides onto a card). */
    seeThrough?: boolean
    /** Selected cells, as "row:column". */
    selected?: ReadonlySet<string>
    /** Which cells can be selected: the overlap. */
    selectable?: (row: number, column: number) => boolean
    /**
     * Selecting cells: a tap toggles one; a drag adds every selectable cell in its
     * rectangle. Turns the square into a surface to tap and drag on.
     */
    onSelect?: (cells: [number, number][], how: 'toggle' | 'add') => void
    /** A tap or a drag that found nothing it could select. */
    onRefuse?: () => void
    /** A drag rectangle drawn from outside (Watch mode's), in cells. */
    dragging?: Box | null
    /** Tapping a strip to shade it: a card's rows, or an overlay's columns when there's no card. */
    onStripTap?: (strip: number) => void
    /** Strips the third hint points at. */
    pulse?: ReadonlySet<number>
    /** Faded back, as a card that isn't being shaded. */
    faded?: boolean
    label?: string
  }

  let {
    shades,
    rows = 0,
    rowsCut = true,
    shadedRows = [],
    columns = 0,
    columnsCut = true,
    shadedColumns = [],
    overlaid = false,
    seeThrough = false,
    selected = new Set(),
    selectable = () => false,
    onSelect,
    onRefuse,
    dragging = null,
    onStripTap,
    pulse = new Set(),
    faded = false,
    label = '',
  }: Props = $props()

  const uid = $props.id()
  const clip = `url(#clip-${uid})`
  const X = 4
  const SIZE = 92
  const rowH = $derived(rows ? SIZE / rows : 0)
  const colW = $derived(columns ? SIZE / columns : 0)
  const shadedRowSet = $derived(new Set(shadedRows))
  const shadedColumnSet = $derived(new Set(shadedColumns))
  const overlayAlone = $derived(!rows && columns > 0 && !seeThrough)
  const showOverlay = $derived(columns > 0 && (!rows || overlaid))
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)

  // --- Selecting cells by tapping or dragging ---
  let svg: SVGSVGElement
  let drag = $state<{ pointer: number; from: [number, number]; to: [number, number] } | null>(null)

  /** The cell under a pointer, held to the square's edges so a drag stays on this card. */
  function cellAt(event: PointerEvent): [number, number] {
    const box = svg.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * 100 - X
    const y = ((event.clientY - box.top) / box.height) * 100 - X
    const clamp = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v)))
    return [clamp(y / rowH, rows), clamp(x / colW, columns)]
  }

  const boxOf = (a: [number, number], b: [number, number]): Box => ({
    r0: Math.min(a[0], b[0]),
    c0: Math.min(a[1], b[1]),
    r1: Math.max(a[0], b[0]),
    c1: Math.max(a[1], b[1]),
  })

  function down(event: PointerEvent) {
    if (!onSelect || drag || !event.isPrimary) return
    event.preventDefault()
    svg.setPointerCapture(event.pointerId)
    const cell = cellAt(event)
    drag = { pointer: event.pointerId, from: cell, to: cell }
  }

  // --- Shading strips by tapping or dragging across them ---
  // The first strip touched says which way the drag goes: shading if it was blank,
  // unshading if it was shaded. Every strip the pointer then passes over follows.
  let paint: { pointer: number; shade: boolean } | null = null
  const stripShaded = (strip: number) => (rows ? shadedRowSet : shadedColumnSet).has(strip)

  function stripDown(event: PointerEvent, strip: number) {
    event.preventDefault()
    if (!event.isPrimary) return
    svg.setPointerCapture(event.pointerId)
    paint = { pointer: event.pointerId, shade: !stripShaded(strip) }
    onStripTap?.(strip)
  }

  function paintMove(event: PointerEvent) {
    if (!paint || paint.pointer !== event.pointerId || !onStripTap) return
    const [r, c] = cellAt(event)
    const strip = rows ? r : c
    if (stripShaded(strip) !== paint.shade) onStripTap(strip)
  }

  function move(event: PointerEvent) {
    paintMove(event)
    if (drag?.pointer !== event.pointerId) return
    drag = { ...drag, to: cellAt(event) }
  }

  function up(event: PointerEvent) {
    if (paint?.pointer === event.pointerId) paint = null
    if (drag?.pointer !== event.pointerId) return
    const { from, to } = drag
    drag = null
    if (from[0] === to[0] && from[1] === to[1]) {
      return selectable(from[0], from[1]) ? onSelect?.([from], 'toggle') : onRefuse?.()
    }
    const b = boxOf(from, to)
    const cells: [number, number][] = []
    for (let r = b.r0; r <= b.r1; r++) for (let c = b.c0; c <= b.c1; c++) if (selectable(r, c)) cells.push([r, c])
    if (cells.length) onSelect?.(cells, 'add')
    else onRefuse?.()
  }

  const shownBox = $derived(drag ? boxOf(drag.from, drag.to) : dragging)
  const pickedCells = $derived([...selected].map((k) => k.split(':').map(Number) as [number, number]))
</script>

<svg
  class="square"
  class:faded
  class:picking={!!onSelect || !!onStripTap}
  viewBox="0 0 100 100"
  role="img"
  aria-label={label}
  bind:this={svg}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={() => {
    drag = null
    paint = null
  }}
>
  <defs>
    <clipPath id={`clip-${uid}`}><rect x={X} y={X} width={SIZE} height={SIZE} rx="4" /></clipPath>
  </defs>
  {#if rows}
    <!-- The card: white, its shaded strips, then its strip lines. -->
    <rect class="card" x={X} y={X} width={SIZE} height={SIZE} rx="4" />
    <g clip-path={clip}>
    {#each range(rows) as r (r)}
      <rect
        class="fill"
        x={X}
        y={X + r * rowH}
        width={SIZE}
        height={rowH}
        fill={shades.card}
        opacity={shadedRowSet.has(r) ? 1 : 0}
      />
    {/each}
    </g>
    {#each range(rows - 1) as r (r)}
      <line class="cut" class:preview={!rowsCut} x1={X} x2={X + SIZE} y1={X + (r + 1) * rowH} y2={X + (r + 1) * rowH} />
    {/each}
  {/if}

  {#if showOverlay}
    <g
      class="overlay"
      class:alone={overlayAlone}
      class:floating={seeThrough}
    >
      <rect class="sheet" x={X} y={X} width={SIZE} height={SIZE} rx="4" />
      <g clip-path={clip}>
      {#each range(columns) as c (c)}
        <rect
          class="fill"
          x={X + c * colW}
          y={X}
          width={colW}
          height={SIZE}
          fill={shades.overlay}
          opacity={shadedColumnSet.has(c) ? 1 : 0}
        />
      {/each}
      </g>
      {#each range(columns - 1) as c (c)}
        <line class="cut" class:preview={!columnsCut} y1={X} y2={X + SIZE} x1={X + (c + 1) * colW} x2={X + (c + 1) * colW} />
      {/each}
      <rect class="edge" x={X} y={X} width={SIZE} height={SIZE} rx="4" />
    </g>
  {/if}

  {#if rows}
    <rect class="edge" x={X} y={X} width={SIZE} height={SIZE} rx="4" />
  {/if}

  <!-- Selected cells, and the rectangle being dragged. -->
  {#each pickedCells as [r, c] (`${r}:${c}`)}
    <rect class="picked" x={X + c * colW + 0.9} y={X + r * rowH + 0.9} width={colW - 1.8} height={rowH - 1.8} rx="1.2" />
  {/each}
  {#if shownBox}
    <rect
      class="box"
      x={X + shownBox.c0 * colW}
      y={X + shownBox.r0 * rowH}
      width={(shownBox.c1 - shownBox.c0 + 1) * colW}
      height={(shownBox.r1 - shownBox.r0 + 1) * rowH}
      rx="1.5"
    />
  {/if}

  <!-- Tap targets laid over everything: strips to shade. -->
  {#if onStripTap}
    {#if rows}
      {#each range(rows) as r (r)}
        <rect
          class="tap"
          class:pulse={pulse.has(r)}
          x={X}
          y={X + r * rowH}
          width={SIZE}
          height={rowH}
          role="button"
          tabindex="-1"
          aria-label={t(shadedRowSet.has(r) ? 'a11y.stripShaded' : 'a11y.strip', { n: r + 1 })}
          onpointerdown={(e) => stripDown(e, r)}
        />
      {/each}
    {:else}
      {#each range(columns) as c (c)}
        <rect
          class="tap"
          class:pulse={pulse.has(c)}
          x={X + c * colW}
          y={X}
          width={colW}
          height={SIZE}
          role="button"
          tabindex="-1"
          aria-label={t(shadedColumnSet.has(c) ? 'a11y.stripShaded' : 'a11y.strip', { n: c + 1 })}
          onpointerdown={(e) => stripDown(e, c)}
        />
      {/each}
    {/if}
  {/if}
</svg>

<style>
  .square {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
    transition: opacity 0.4s;
  }

  .faded {
    opacity: 0.5;
  }

  .card {
    fill: #fff;
    filter: drop-shadow(0 1.2px 1.5px #2b2b3a33);
  }

  .edge {
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.1;
  }

  .fill {
    transition: opacity 0.3s;
  }

  .cut {
    stroke: var(--ink);
    stroke-width: 0.7;
  }

  .preview {
    stroke-dasharray: 2 1.6;
    opacity: 0.7;
  }

  /* A see-through sheet: what's under it shows through, mixed with its colour. */
  .overlay {
    mix-blend-mode: multiply;
    transform-box: view-box;
    transition:
      transform 0.6s cubic-bezier(0.34, 1.2, 0.64, 1),
      opacity 0.25s;
  }

  .sheet {
    fill: transparent;
  }

  /* On its own there's nothing under it to mix with: drawn plainly, with a faint
     tint so it reads as a sheet, not a hole. */
  .alone {
    mix-blend-mode: normal;
  }

  .alone .sheet {
    fill: #f6f9fe;
  }

  .overlay .edge {
    stroke-width: 0.9;
  }

  /* Blended by whatever holds it, against what it's laid over. */
  .floating {
    mix-blend-mode: normal;
  }

  /* Touch drags select cells instead of scrolling the page. */
  .picking {
    touch-action: none;
    cursor: pointer;
  }

  .picked {
    fill: #ffffff59;
    stroke: var(--accent);
    stroke-width: 1.3;
    pointer-events: none;
  }

  .box {
    fill: #ffffff26;
    stroke: var(--ink);
    stroke-width: 0.8;
    stroke-dasharray: 2 1.4;
    pointer-events: none;
  }

  .tap {
    fill: transparent;
    cursor: pointer;
    outline: none;
  }

  @media (hover: hover) {
    .tap:hover {
      fill: #ffffff40;
    }
  }

  .pulse {
    animation: pulse 0.9s ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      fill: #ffd23f88;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .overlay {
      transition: none;
    }
  }
</style>
