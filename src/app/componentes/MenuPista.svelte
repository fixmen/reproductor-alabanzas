<script lang="ts">
  import { untrack } from 'svelte';
  import type { Pista } from '../datos/base.ts';
  import { avisos } from '../estado/avisos.svelte.ts';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { tamanoLegible } from '../estado/decidir.ts';
  import { descargas } from '../estado/descargas.svelte.ts';
  import { menu } from '../estado/menu.svelte.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';
  import Cuadro from './Cuadro.svelte';
  import Icono from './Icono.svelte';

  const datos: { pista: Pista } = $props();
  // Se queda con la pista con la que se abrió: al cerrar el menú, la de fuera deja de existir.
  const pista = untrack(() => datos.pista);
  const guardada = $derived(biblioteca.guardadas.has(pista.id));
  const pedido = $derived(descargas.pedidos.get(pista.id));
  const favorita = $derived(biblioteca.favoritas.has(pista.id));
  const lista = $derived(biblioteca.listas.find((l) => l.id === menu.lista));
  let confirmar = $state(false);

  function hacer(f: () => unknown): () => void {
    return () => { menu.cerrar(); void f(); };
  }
  async function borrar(): Promise<void> {
    await biblioteca.borrarGuardada(pista.id);
    if (pista.origen === 'propia') reproductor.olvidar(pista.id);
    avisos.decir(pista.origen === 'propia' ? `«${pista.titulo}» se borró de la app.` : `Se liberaron ${tamanoLegible(pista.ficha.tamano)}.`);
  }
</script>

<Cuadro titulo={pista.titulo} alCerrar={() => menu.cerrar()}>
  <ul>
    <li><button type="button" onclick={hacer(() => { reproductor.agregar([pista.id], 'despues'); avisos.decir('Sonará a continuación.'); })}><Icono nombre="cola" />Que suene después</button></li>
    <li><button type="button" onclick={hacer(() => { reproductor.agregar([pista.id], 'final'); avisos.decir('Añadida al final de la cola.'); })}><Icono nombre="agregar" />Añadir a la cola</button></li>
    <li><button type="button" onclick={hacer(() => biblioteca.alternarFavorita(pista.id))}><Icono nombre="estrella" lleno={favorita} />{favorita ? 'Quitar de favoritas' : 'Marcar como favorita'}</button></li>
    <li><button type="button" onclick={hacer(() => { menu.paraLista = [pista.id]; })}><Icono nombre="biblioteca" />Añadir a una lista</button></li>
    {#if lista}
      <li><button type="button" onclick={hacer(() => biblioteca.guardarLista({ ...lista, pistas: lista.pistas.filter((x) => x !== pista.id) }))}><Icono nombre="cerrar" />Quitar de «{lista.nombre}»</button></li>
    {/if}
    {#if pedido}
      <li><button type="button" onclick={hacer(() => descargas.cancelar(pista.id))}><Icono nombre="cerrar" />Cancelar la descarga</button></li>
    {:else if descargas.necesita(pista)}
      <li><button type="button" onclick={hacer(() => descargas.pedir([pista]))}><Icono nombre="descargas" />{guardada ? 'Descargar la versión corregida' : `Descargar (${tamanoLegible(pista.ficha.tamano)})`}</button></li>
    {/if}
    {#if guardada}
      {#if pista.origen === 'propia' && !confirmar}
        <li><button type="button" onclick={() => { confirmar = true; }}><Icono nombre="cerrar" />Borrar de la app</button></li>
      {:else}
        <li><button type="button" class={{ peligro: confirmar }} onclick={hacer(borrar)}><Icono nombre="cerrar" />{confirmar ? 'Sí, borrarla. No se puede deshacer' : 'Borrar la descarga'}</button></li>
      {/if}
    {/if}
  </ul>
  {#if pista.derechos}
    <dl>
      <dt>Canta</dt><dd>{pista.interprete}</dd>
      {#if pista.autores}<dt>Letra y música</dt><dd>{pista.autores}</dd>{/if}
      <dt>Permiso</dt><dd>{pista.derechos.titular}. <a href={pista.derechos.fuente} target="_blank" rel="noopener noreferrer">Ver la fuente</a></dd>
    </dl>
  {/if}
</Cuadro>

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  dl { margin: 1rem 0 0; padding: 1rem 0.5rem 0; border-top: 1px solid var(--linea); font-size: 0.9375rem; color: var(--suave); overflow-wrap: anywhere; }
  dt { font-weight: 700; }
  dd { margin: 0 0 0.5rem; }
  dl a { display: inline-block; padding: 0.75rem 0; margin: -0.75rem 0; }
  button { width: 100%; justify-content: flex-start; gap: 0.875rem; border: 0; border-radius: 0.5rem; padding: 0.5rem; color: var(--tinta); font-weight: 500; text-align: left; }
  button.peligro { color: var(--peligro); font-weight: 700; }
  @media (hover: hover) { button:hover { background: var(--resalte); } }
</style>
