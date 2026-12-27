<script lang="ts">
  const SECCIONES = [
    ['Favoritas', 'Las que marques con la estrella.'],
    ['Mis listas', 'Agrúpalas para el culto, el ensayo o la casa.'],
    ['Escuchadas', 'Para volver a la última que sonó.'],
    ['Mi música', 'Los MP3 que añadas desde este dispositivo. No salen de él.'],
  ] as const;
</script>

<h1 tabindex="-1">Biblioteca</h1>
<dl>
  {#each SECCIONES as [nombre, nota] (nombre)}
    <div><dt>{nombre}</dt><dd>{nota}</dd><dd class="cuenta">Ninguna</dd></div>
  {/each}
</dl>
<p>Todo lo que guardes aquí se queda en este dispositivo y funciona sin internet.</p>

<style>
  dl { margin: 1rem 0 1.5rem; border-top: 1px solid var(--linea); }
  dl > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 min(1rem, 4vw); padding: 1rem 0; border-bottom: 1px solid var(--linea); }
  dt { font-size: 1.1875rem; font-weight: 700; }
  dd { margin: 0; color: var(--suave); grid-column: 1; }
  .cuenta { grid-area: 1 / 2 / 3 / 3; align-self: center; }
  p { color: var(--suave); }
</style>
