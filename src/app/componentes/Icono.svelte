<script lang="ts" module>
  const TRAZOS = {
    inicio: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
    buscar: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.4 15.4 20.5 20.5',
    biblioteca: 'M5 4.5v15M9.5 4.5v15M14 5l4.6 14.3',
    descargas: 'M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14',
    ajustes: 'M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.3 9.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6zM8.7 18.8a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z',
    tocar: 'M8 5.5v13l10.5-6.5z',
    pausa: 'M8.5 5.5v13M15.5 5.5v13',
    siguiente: 'M6 6v12l9-6zM18 6v12',
    anterior: 'M18 6v12l-9-6zM6 6v12',
    mezclar: 'M4 7h3.5L16 17h4M4 17h3.5L10 14M13.5 10 16 7h4M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5',
    repetir: 'M5 12V9.5A2.5 2.5 0 0 1 7.5 7H19M16 4l3 3-3 3M19 12v2.5a2.5 2.5 0 0 1-2.5 2.5H5M8 20l-3-3 3-3',
    estrella: 'M12 4.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 16.3l-4.6 2.5.9-5.2L4.5 10l5.2-.7z',
    mas: 'M12 6.5v.01M12 12v.01M12 17.5v.01',
    cerrar: 'M6 6l12 12M18 6 6 18',
    abajo: 'M5.5 9.5 12 16l6.5-6.5',
    subir: 'M12 19V6M6.5 11 12 5.5 17.5 11',
    bajar: 'M12 5v13M6.5 13l5.5 5.5 5.5-5.5',
    listo: 'M5 12.5 10 17.5 19 7',
    luna: 'M19 14.5A8 8 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
    cola: 'M4 6.5h12M4 12h12M4 17.5h7M16 14.5v5.5l4.5-2.7z',
    letra: 'M5 6h14M5 10h9M5 14h14M5 18h9',
    agregar: 'M12 5v14M5 12h14',
    alerta: 'M12 5v8.5M12 18v.01',
  };
  export type NombreIcono = keyof typeof TRAZOS;
</script>

<script lang="ts">
  const { nombre, lleno = false }: { nombre: NombreIcono; lleno?: boolean } = $props();
</script>

<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" class={{ lleno, punto: nombre === 'mas' }}><path d={TRAZOS[nombre]} /></svg>

<style>
  svg { fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; flex: none; display: block; }
  .lleno { fill: currentColor; }
  .punto { stroke-width: 3; }
</style>
