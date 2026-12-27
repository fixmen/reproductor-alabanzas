<script lang="ts">
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import Icono from './Icono.svelte';
</script>

<label class="boton">
  <Icono nombre="agregar" />
  {biblioteca.importando ? `Añadiendo ${biblioteca.importando.hechas} de ${biblioteca.importando.total}…` : 'Añadir mis MP3'}
  <input
    type="file" accept="audio/mpeg,.mp3" multiple disabled={!!biblioteca.importando}
    onchange={(e) => { const f = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ''; if (f.length > 0) void biblioteca.importar(f); }}
  />
</label>

<style>
  label { position: relative; gap: 0.5rem; }
  label:focus-within { outline: 3px solid var(--voz-2); outline-offset: 2px; }
  input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; font-size: 1rem; }
</style>
