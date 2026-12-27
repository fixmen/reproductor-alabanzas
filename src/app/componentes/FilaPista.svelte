<script lang="ts">
  import type { Pista } from '../datos/base.ts';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { tiempo } from '../estado/decidir.ts';
  import { descargas, EXPLICACION } from '../estado/descargas.svelte.ts';
  import { menu } from '../estado/menu.svelte.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';
  import Icono from './Icono.svelte';

  const { pista, alTocar, lista }: { pista: Pista; alTocar: () => void; lista?: string | undefined } = $props();
  const actual = $derived(reproductor.id === pista.id);
  const guardada = $derived(biblioteca.guardadas.has(pista.id));
  const pedido = $derived(descargas.pedidos.get(pista.id));
  const avance = $derived(descargas.avance[pista.id]);
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class={['fila', { actual }]} oncontextmenu={(e) => { e.preventDefault(); menu.abrir(pista, lista); }}>
  <button type="button" class="tocar" onclick={alTocar} aria-current={actual ? 'true' : undefined}>
    <span class="titulo">{pista.titulo}</span>
    <span class="nota">
      {#if avance !== undefined}Bajando, {Math.round(avance * 100)} %
      {:else if pedido}{EXPLICACION[pedido.estado]}
      {:else}{pista.interprete}{/if}
    </span>
  </button>
  {#if biblioteca.favoritas.has(pista.id)}<span class="marca" role="img" aria-label="Favorita"><Icono nombre="estrella" lleno /></span>{/if}
  {#if pista.origen === 'catalogo' && guardada}<span class="marca" role="img" aria-label="Descargada"><Icono nombre="listo" /></span>{/if}
  <span class="tiempo">{tiempo(pista.duracion)}</span>
  <button type="button" class="icono" aria-label={`Opciones de ${pista.titulo}`} onclick={() => menu.abrir(pista, lista)}><Icono nombre="mas" /></button>
</div>

<style>
  .fila { display: flex; align-items: center; gap: 0.5rem; height: 4rem; border-bottom: 1px solid var(--linea); position: relative; }
  .tocar {
    flex: 1; min-width: 0; height: 100%; min-height: 0; display: flex; flex-direction: column; align-items: flex-start; justify-content: center;
    padding: 0; border: 0; border-radius: 0.25rem; color: inherit; font-weight: 400; text-align: left;
  }
  .titulo, .nota { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .titulo { font-weight: 700; line-height: 1.25; }
  .nota, .tiempo { color: var(--suave); font-size: 1rem; line-height: 1.25; }
  .tiempo { font-variant-numeric: lining-nums tabular-nums; }
  .actual::before { content: ''; position: absolute; left: calc(-0.5 * var(--aire)); top: 0.5rem; bottom: 0.5rem; width: 4px; border-radius: 2px; background: var(--voz-2); }
  .actual .titulo { color: var(--accion); }
  .marca { color: var(--accion); }
  .marca :global(svg) { width: 1.125rem; height: 1.125rem; }
  @media (hover: hover) { .fila:hover { background: var(--resalte); } }
  @media (max-width: 380px) { .tiempo { display: none; } }
</style>
