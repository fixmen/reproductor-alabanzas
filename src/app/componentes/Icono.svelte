<script lang="ts">
  import type { Icono } from '../rutas.ts';
  const { nombre }: { nombre: Icono } = $props();
  const TRAZOS: Record<Icono, string> = {
    inicio: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
    buscar: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.4 15.4 20.5 20.5',
    biblioteca: 'M5 4.5v15M9.5 4.5v15M14 5l4.6 14.3',
    descargas: 'M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14',
    ajustes: 'M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.3 9.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM8.7 18.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
  };
</script>

<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d={TRAZOS[nombre]} /></svg>

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; flex: none; }
</style>
