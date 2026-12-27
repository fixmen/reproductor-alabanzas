<script lang="ts">
  import { dispositivo } from '../estado/dispositivo.svelte.ts';
</script>

{#if dispositivo.instalada}
  <p>Ya la estás usando como app instalada.</p>
{:else if dispositivo.puedeInstalar}
  <p>Se abre desde su propio icono y es más seguro que el teléfono conserve lo descargado.</p>
  <button type="button" class="principal" onclick={() => dispositivo.instalar()}>Instalar la app</button>
{:else if dispositivo.esIphone}
  <p>Instálala antes de descargar, para que el iPhone conserve las alabanzas.</p>
  <ol>
    <li>Abre esta página en Safari.</li>
    <li>Toca el botón Compartir.</li>
    <li>Elige «Añadir a pantalla de inicio».</li>
  </ol>
{:else}
  <p>Abre el menú del navegador y elige «Instalar aplicación» o «Añadir a pantalla de inicio».</p>
{/if}

<style>
  p { margin: 0.375rem 0 0.75rem; }
</style>
