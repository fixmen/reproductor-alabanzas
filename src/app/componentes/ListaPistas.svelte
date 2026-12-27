<!-- Lista larga: solo existen en la página las filas que se ven. -->
<script lang="ts">
  import type { Pista } from '../datos/base.ts';
  import { avisos } from '../estado/avisos.svelte.ts';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { cuantas } from '../estado/decidir.ts';
  import { descargas } from '../estado/descargas.svelte.ts';
  import { menu } from '../estado/menu.svelte.ts';
  import { navegacion } from '../estado/navegacion.svelte.ts';
  import { CAMPOS, type Campo } from '../estado/ordenar.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';
  import { orden, seleccion } from '../estado/seleccion.svelte.ts';
  import FilaPista from './FilaPista.svelte';
  import Icono from './Icono.svelte';

  const { pistas, lista, nombre, ordenable = false }: { pistas: readonly Pista[]; lista?: string; nombre: string; ordenable?: boolean } = $props();
  const COLUMNAS = Object.entries(CAMPOS) as Array<[Campo, string]>;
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

  // Al cambiar de pantalla no queda nada elegido que ya no se ve.
  $effect(() => { void navegacion.camino; void navegacion.ver; return () => seleccion.terminar(); });
  const ids = $derived(pistas.map((p) => p.id));
  const elegidas = $derived(pistas.filter((p) => seleccion.ids.has(p.id)));

  function tocar(e: MouseEvent, k: number): void {
    const id = ids[k]!;
    if (e.shiftKey) seleccion.hasta(id, ids);
    else if (seleccion.activa || e.ctrlKey || e.metaKey) seleccion.alternar(id);
    else void reproductor.tocar(ids, k);
  }
  function con(f: (p: readonly Pista[]) => unknown): () => void {
    return () => { const p = elegidas; seleccion.terminar(); void f(p); };
  }
  const aLaCola = con((p) => { reproductor.agregar(p.map((x) => x.id), 'final'); avisos.decir(p.length === 1 ? 'Añadida al final de la cola.' : `${p.length} añadidas al final de la cola.`); });
  const aUnaLista = con((p) => { menu.paraLista = p.map((x) => x.id); });
  const aFavoritas = con(async (p) => {
    for (const x of p) if (!biblioteca.favoritas.has(x.id)) await biblioteca.alternarFavorita(x.id);
    avisos.decir(p.length === 1 ? 'Marcada como favorita.' : `${p.length} marcadas como favoritas.`);
  });
  const porBajar = $derived(elegidas.filter((p) => descargas.necesita(p)));

  function tecla(e: KeyboardEvent): void {
    if (!seleccion.activa || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest('input, select, textarea')) return;
    if (e.key === 'Escape') seleccion.terminar();
    else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey)) { seleccion.ids = new Set(ids); e.preventDefault(); }
  }
</script>

<svelte:window onscroll={medir} onresize={medir} onkeydown={tecla} />

{#if seleccion.activa}
  <div class="elegidas" role="group" aria-label="Con las elegidas">
    <strong role="status">{cuantas(elegidas.length, 'elegida', 'elegidas')}</strong>
    <button type="button" class="icono" aria-label={elegidas.length === pistas.length ? 'No elegir ninguna' : 'Elegir todas'} title="Elegir todas" onclick={() => seleccion.todas(ids)}><Icono nombre="listo" /></button>
    <button type="button" class="icono" aria-label="Añadir a la cola" title="Añadir a la cola" disabled={elegidas.length === 0} onclick={aLaCola}><Icono nombre="cola" /></button>
    <button type="button" class="icono" aria-label="Añadir a una lista" title="Añadir a una lista" disabled={elegidas.length === 0} onclick={aUnaLista}><Icono nombre="biblioteca" /></button>
    <button type="button" class="icono" aria-label="Marcar como favoritas" title="Marcar como favoritas" disabled={elegidas.length === 0} onclick={aFavoritas}><Icono nombre="estrella" /></button>
    <button type="button" class="icono" aria-label="Descargar" title="Descargar" disabled={porBajar.length === 0} onclick={con((p) => descargas.pedir(p))}><Icono nombre="descargas" /></button>
    <button type="button" class="icono" aria-label="Dejar de elegir" title="Dejar de elegir" onclick={() => seleccion.terminar()}><Icono nombre="cerrar" /></button>
  </div>
{:else}
  <div class="controles">
    {#if ordenable}
      <label class="orden">Ordenar por
        <select value={orden.campo} onchange={(e) => { orden.alReves = false; orden.campo = e.currentTarget.value as Campo; }}>
          {#each COLUMNAS as [c, n] (c)}<option value={c}>{n}</option>{/each}
        </select>
      </label>
    {/if}
    <button type="button" class="elegir" onclick={() => { seleccion.activa = true; }}>Elegir varias</button>
  </div>
{/if}
{#if ordenable}
  <div class="columnas" role="group" aria-label="Ordenar por">
    {#each COLUMNAS as [c, n] (c)}
      <button type="button" class={c} aria-pressed={orden.campo === c} onclick={() => orden.elegir(c)}>
        {n}{#if orden.campo === c}<Icono nombre={orden.alReves ? 'bajar' : 'subir'} /><span class="oculto">{orden.alReves ? 'de mayor a menor' : 'de menor a mayor'}</span>{/if}
      </button>
    {/each}
  </div>
{/if}

<div bind:this={caja} class="lista" style:height={`${pistas.length * alto}px`} role="list" aria-label={nombre}>
  {#each visibles as p, k (p.id)}
    <div role="listitem" aria-setsize={pistas.length} aria-posinset={desde + k + 1} style:transform={`translateY(${(desde + k) * alto}px)`}>
      <FilaPista pista={p} {lista} alTocar={(e) => tocar(e, desde + k)} />
    </div>
  {/each}
</div>

<style>
  .controles, .elegidas { margin-top: 0.25rem; }
  .controles { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 1rem; }
  .orden { color: var(--suave); font-size: 1rem; }
  select { min-height: 3rem; margin-left: 0.25rem; padding: 0 0.25rem; font: inherit; font-weight: 700; color: var(--accion); background: var(--fondo); border: 0; border-radius: 0.25rem; }
  .elegir { border: 0; padding: 0 0.25rem; margin-left: auto; font-size: 1rem; }
  .elegidas { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; margin-inline: calc(-0.5 * var(--aire)); padding: 0 calc(0.5 * var(--aire)); background: var(--aviso); }
  .elegidas strong { flex: 1 0 5rem; padding: 0.5rem 0; white-space: nowrap; }
  @media (max-width: 410px) { .elegidas strong { flex-basis: 100%; padding-bottom: 0; } }
  .elegidas .icono { color: var(--tinta); }
  .columnas { display: none; }
  @media (min-width: 1024px) {
    .orden { display: none; }
    .columnas { display: flex; gap: 0.5rem; }
    .columnas button { justify-content: flex-start; gap: 0.125rem; min-height: 2.5rem; padding: 0; border: 0; font-size: 1rem; font-weight: 500; color: var(--suave); }
    .columnas button[aria-pressed='true'] { color: var(--accion); font-weight: 700; }
    .columnas :global(svg) { width: 1rem; height: 1rem; }
    .columnas .titulo { flex: 1; min-width: 0; }
    .columnas .interprete { width: 13rem; }
    .columnas .guardada { width: 6rem; justify-content: center; }
    .columnas .duracion { width: 6rem; justify-content: flex-end; margin-right: 3.5rem; }
  }
  .lista { position: relative; border-top: 1px solid var(--linea); }
  .lista > div { position: absolute; inset: 0 0 auto; }
</style>
