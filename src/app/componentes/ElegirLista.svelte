<script lang="ts">
  import { avisos } from '../estado/avisos.svelte.ts';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { cuantas } from '../estado/decidir.ts';
  import { menu } from '../estado/menu.svelte.ts';
  import type { Lista } from '../datos/base.ts';
  import Cuadro from './Cuadro.svelte';

  const { ids }: { ids: readonly string[] } = $props();
  let nombre = $state('');
  let creando = false;
  const cerrar = (): void => { menu.paraLista = undefined; };

  async function anadir(l: Lista): Promise<void> {
    const nuevas = ids.filter((id) => !l.pistas.includes(id));
    if (nuevas.length > 0) await biblioteca.guardarLista({ ...l, pistas: [...l.pistas, ...nuevas] });
    avisos.decir(nuevas.length === 0 ? `Ya estaba en «${l.nombre}».` : nuevas.length === 1 ? `Añadida a «${l.nombre}».` : `${nuevas.length} añadidas a «${l.nombre}».`);
    cerrar();
  }
  async function crear(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (creando || !nombre.trim()) return;
    creando = true;
    const l = await biblioteca.crearLista(nombre, ids);
    avisos.decir(`Lista «${l.nombre}» creada.`);
    cerrar();
  }
</script>

<Cuadro titulo={ids.length > 0 ? 'Añadir a una lista' : 'Lista nueva'} alCerrar={cerrar}>
  {#if ids.length > 0}
    <ul>
      {#each biblioteca.listas as l (l.id)}
        <li><button type="button" class="lista" onclick={() => anadir(l)}><span>{l.nombre}</span><small>{cuantas(l.pistas.length, 'pista', 'pistas')}</small></button></li>
      {/each}
    </ul>
  {/if}
  <form onsubmit={crear}>
    <label for="nombre-lista">Nombre de la lista nueva</label>
    <input id="nombre-lista" class="campo" bind:value={nombre} maxlength="80" autocomplete="off" placeholder="Culto del domingo" />
    <button type="submit" class="principal" disabled={!nombre.trim()}>Crear lista</button>
  </form>
</Cuadro>

<style>
  ul { list-style: none; margin: 0 0 1rem; padding: 0; }
  .lista { width: 100%; justify-content: space-between; gap: 1rem; border: 0; border-bottom: 1px solid var(--linea); border-radius: 0; padding: 0.5rem 0; color: var(--tinta); text-align: left; }
  small { color: var(--suave); font-weight: 400; font-size: 1rem; white-space: nowrap; }
  label { color: var(--suave); }
  .campo { margin: 0.375rem 0 0.75rem; }
</style>
