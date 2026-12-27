<!-- Lista larga: solo existen en la página las filas que se ven. -->
<script lang="ts">
  import type { Pista } from '../datos/base.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';
  import FilaPista from './FilaPista.svelte';

  const { pistas, lista, nombre }: { pistas: readonly Pista[]; lista?: string; nombre: string } = $props();
  const MARGEN = 6;
  let caja = $state<HTMLElement>();
  let alto = $state(64);
  let desde = $state(0);
  let hasta = $state(20);

  function medir(): void {
    if (!caja) return;
    alto = 4 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    const y = -caja.getBoundingClientRect().top;
    desde = Math.max(0, Math.floor(y / alto) - MARGEN);
    hasta = Math.ceil((y + innerHeight) / alto) + MARGEN;
  }
  $effect(() => { void pistas.length; medir(); });
  const visibles = $derived(pistas.slice(desde, Math.max(hasta, desde)));
</script>

<svelte:window onscroll={medir} onresize={medir} />

<div bind:this={caja} class="lista" style:height={`${pistas.length * alto}px`} role="list" aria-label={nombre}>
  {#each visibles as p, k (p.id)}
    <div role="listitem" aria-setsize={pistas.length} aria-posinset={desde + k + 1} style:transform={`translateY(${(desde + k) * alto}px)`}>
      <FilaPista pista={p} {lista} alTocar={() => void reproductor.tocar(pistas.map((x) => x.id), desde + k)} />
    </div>
  {/each}
</div>

<style>
  .lista { position: relative; border-top: 1px solid var(--linea); }
  .lista > div { position: absolute; inset: 0 0 auto; }
</style>
