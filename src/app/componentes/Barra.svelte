<script lang="ts">
  import { descargas } from '../estado/descargas.svelte.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';
  import Avance from './Avance.svelte';
  import Icono from './Icono.svelte';
  import Mandos from './Mandos.svelte';
  const { alAbrir }: { alAbrir: () => void } = $props();
  const p = $derived(reproductor.pista);
  const parte = $derived(reproductor.duracion ? (100 * reproductor.segundo) / reproductor.duracion : 0);
  const avance = $derived(p ? descargas.avance[p.id] : undefined);
</script>

{#if p}
  <section class="barra" aria-label="Sonando">
    <i class="linea" style:width={`${parte}%`}></i>
    <button type="button" class="abrir" onclick={alAbrir}>
      <span class="titulo">{p.titulo}</span>
      <span class="nota">{#if reproductor.esperando && descargas.sinRed}Esperando conexión{:else if reproductor.esperando}Bajando{avance ? `, ${Math.round(avance * 100)} %` : '…'}{:else}{p.interprete}{/if}</span>
      <span class="oculto">Abrir el reproductor</span>
    </button>
    <div class="movil">
      <button type="button" class="icono" aria-label={reproductor.activo ? 'Pausar' : 'Reproducir'} onclick={() => reproductor.alternar()}><Icono nombre={reproductor.activo ? 'pausa' : 'tocar'} lleno={!reproductor.activo} /></button>
      <button type="button" class="icono" aria-label="Siguiente" onclick={() => reproductor.siguiente()}><Icono nombre="siguiente" lleno /></button>
    </div>
    <div class="amplio"><Mandos /><Avance /></div>
    <button type="button" class="icono amplio-boton" aria-label="Ver letra y cola" onclick={alAbrir}><Icono nombre="cola" /></button>
  </section>
{/if}

<style>
  .barra {
    position: fixed; z-index: 3; inset: auto 0 calc(4rem + env(safe-area-inset-bottom)); height: 4rem; display: flex; align-items: center; gap: 0.25rem;
    padding: 0 0.5rem 0 var(--aire); background: var(--barra); color: var(--sobre-hondo); border-bottom: 1px solid var(--linea-honda);
  }
  .linea { position: absolute; left: 0; top: 0; height: 3px; background: var(--voz-1); }
  .abrir { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; border: 0; padding: 0; color: inherit; text-align: left; }
  .titulo, .nota { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.25; }
  .nota { font-weight: 400; font-size: 1rem; color: var(--sobre-hondo-suave); }
  .movil { display: flex; }
  .icono { color: var(--sobre-hondo); }
  .amplio, .amplio-boton { display: none; }
  @media (min-width: 600px) { .barra { inset: auto 0 0 5.5rem; padding-bottom: env(safe-area-inset-bottom); height: calc(4rem + env(safe-area-inset-bottom)); } }
  @media (min-width: 1024px) {
    .barra { left: 15.5rem; height: 6rem; gap: 2rem; padding: 0 2rem; }
    .linea, .movil { display: none; }
    .abrir { flex: 0 1 16rem; }
    .amplio { display: block; flex: 1; max-width: 44rem; margin: 0 auto; }
    .amplio :global(.avance) { margin-top: -0.5rem; }
    .amplio :global(.avance input) { height: 1.75rem; }
    .amplio-boton { display: inline-flex; }
  }
</style>
