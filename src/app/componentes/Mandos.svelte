<script lang="ts">
  import { reproductor } from '../estado/reproductor.svelte.ts';
  import Icono from './Icono.svelte';
  const { grande = false }: { grande?: boolean } = $props();
  const REPETIR = { no: 'Repetir: no', todas: 'Repetir: todas', una: 'Repetir: esta' };
</script>

<div class={['mandos', { grande }]}>
  <button type="button" class="icono extra" aria-pressed={reproductor.aleatorio} aria-label="Orden aleatorio" onclick={() => reproductor.cambiarAleatorio()}><Icono nombre="mezclar" /></button>
  <button type="button" class="icono" aria-label="Anterior" onclick={() => reproductor.anterior()}><Icono nombre="anterior" lleno /></button>
  <button type="button" class="icono principal" aria-label={reproductor.sonando ? 'Pausar' : 'Reproducir'} onclick={() => reproductor.alternar()}><Icono nombre={reproductor.sonando ? 'pausa' : 'tocar'} lleno={!reproductor.sonando} /></button>
  <button type="button" class="icono" aria-label="Siguiente" onclick={() => reproductor.siguiente()}><Icono nombre="siguiente" lleno /></button>
  <button type="button" class="icono extra" aria-pressed={reproductor.repetir !== 'no'} aria-label={REPETIR[reproductor.repetir]} onclick={() => reproductor.cambiarRepetir()}><Icono nombre="repetir" />{#if reproductor.repetir === 'una'}<b>1</b>{/if}</button>
</div>

<style>
  .mandos { display: flex; align-items: center; justify-content: center; gap: 0.25rem; }
  .mandos button { color: var(--sobre-hondo); position: relative; }
  .mandos .extra { color: var(--sobre-hondo-suave); }
  .mandos .extra[aria-pressed='true'] { color: var(--voz-1); }
  .mandos .extra[aria-pressed='true']::after { content: ''; position: absolute; bottom: 5px; left: 50%; width: 6px; height: 6px; margin-left: -3px; border-radius: 50%; background: var(--voz-1); }
  .mandos .principal { background: var(--voz-1); color: var(--hondo-fijo); border-radius: 50%; }
  b { position: absolute; top: 0.375rem; right: 0.375rem; font-size: 0.875rem; line-height: 1; }
  .grande { gap: min(1rem, 2.5vw); }
  .grande .principal { width: 4.5rem; height: 4.5rem; }
  .grande .principal :global(svg) { width: 2.25rem; height: 2.25rem; }
</style>
