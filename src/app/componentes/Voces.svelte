<!-- Las cuatro voces de un himno a capela: soprano, contralto, tenor y bajo. Es la firma visual de la app. -->
<script lang="ts">
  const VOCES = [
    'M-10 58C120 58 150 18 270 18S470 74 610 74 800 40 1010 40',
    'M-10 104C130 104 170 78 290 78S480 118 620 118 820 96 1010 96',
    'M-10 150C120 150 190 172 310 172S500 148 630 148 830 164 1010 164',
    'M-10 200C110 200 180 236 300 236S500 192 640 192 840 222 1010 222',
  ];
</script>

<svg viewBox="0 0 1000 250" preserveAspectRatio="none" aria-hidden="true">
  {#each VOCES as d, i (i)}<path {d} class="v{i}" vector-effect="non-scaling-stroke" />{/each}
</svg>

<style>
  svg { display: block; width: 100%; height: 100%; }
  path { fill: none; stroke-width: 5; stroke-linecap: round; }
  .v0 { stroke: var(--voz-1); } .v1 { stroke: var(--voz-2); } .v2 { stroke: var(--voz-3); } .v3 { stroke: var(--voz-4); }
</style>
