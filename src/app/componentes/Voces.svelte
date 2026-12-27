<!-- Las cuatro voces de un himno a capela: soprano, contralto, tenor y bajo. Es la firma visual de la app. -->
<script lang="ts">
  const { suena = false }: { suena?: boolean } = $props();
  const VOCES = [
    'M-10 58C120 58 150 18 270 18S470 74 610 74 800 40 1010 40',
    'M-10 104C130 104 170 78 290 78S480 118 620 118 820 96 1010 96',
    'M-10 150C120 150 190 172 310 172S500 148 630 148 830 164 1010 164',
    'M-10 200C110 200 180 236 300 236S500 192 640 192 840 222 1010 222',
  ];
</script>

<svg viewBox="0 0 1000 250" preserveAspectRatio="none" aria-hidden="true" class={{ suena }}>
  {#each VOCES as d, i (i)}<path {d} class="v{i}" vector-effect="non-scaling-stroke" />{/each}
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; }
  path { fill: none; stroke-width: 5; stroke-linecap: round; }
  .v0 { stroke: var(--voz-1); } .v1 { stroke: var(--voz-2); } .v2 { stroke: var(--voz-3); } .v3 { stroke: var(--voz-4); }
  .suena path { animation: ondear 4s ease-in-out infinite alternate; transform-origin: 50% 50%; }
  .suena .v1 { animation-duration: 4.8s; } .suena .v2 { animation-duration: 5.7s; } .suena .v3 { animation-duration: 6.9s; }
  @keyframes ondear { from { transform: scaleY(1) translateY(0); } to { transform: scaleY(0.82) translateY(9px); } }
</style>
