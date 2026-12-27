<script lang="ts">
  import Anadir from '../componentes/Anadir.svelte';
  import Icono from '../componentes/Icono.svelte';
  import ListaPistas from '../componentes/ListaPistas.svelte';
  import Vacio from '../componentes/Vacio.svelte';
  import type { Pista } from '../datos/base.ts';
  import { avisos } from '../estado/avisos.svelte.ts';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { cuantas } from '../estado/decidir.ts';
  import { descargas } from '../estado/descargas.svelte.ts';
  import { menu } from '../estado/menu.svelte.ts';
  import { navegacion } from '../estado/navegacion.svelte.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';

  const lista = $derived(biblioteca.listas.find((l) => `lista:${l.id}` === navegacion.ver));
  const favoritas = $derived(biblioteca.todas.filter((p) => biblioteca.favoritas.has(p.id)));
  const escuchadas = $derived(
    [...biblioteca.escuchadas].sort((a, b) => b[1] - a[1]).map(([id]) => biblioteca.pistas.get(id)).filter((p): p is Pista => !!p),
  );
  const VISTAS = $derived([
    { ver: 'favoritas', nombre: 'Favoritas', nota: 'Las que marques con la estrella.', pistas: favoritas },
    { ver: 'escuchadas', nombre: 'Escuchadas', nota: 'Para volver a la última que sonó.', pistas: escuchadas },
    { ver: 'propias', nombre: 'Mi música', nota: 'Los MP3 que añadas desde este dispositivo. No salen de él.', pistas: biblioteca.propias },
  ]);
  const vista = $derived(
    lista
      ? { ver: navegacion.ver, nombre: lista.nombre, nota: 'Añade pistas desde el menú de cada una.', pistas: lista.pistas.map((id) => biblioteca.pistas.get(id)).filter((p): p is Pista => !!p) }
      : VISTAS.find((v) => v.ver === navegacion.ver),
  );
  const faltan = $derived(vista?.pistas.filter((p) => descargas.necesita(p)) ?? []);
  let confirmar = $state(false);
  let renombrando = $state(false);
  let nombre = $state('');
  $effect(() => { void navegacion.ver; confirmar = renombrando = false; });

  async function borrarLista(): Promise<void> {
    if (!lista) return;
    const n = lista.nombre;
    await biblioteca.borrarLista(lista.id);
    navegacion.ir('/biblioteca');
    avisos.decir(`Lista «${n}» borrada. Las pistas siguen en la app.`);
  }
  async function renombrar(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    if (lista && nombre.trim()) await biblioteca.guardarLista({ ...lista, nombre: nombre.trim() });
    renombrando = false;
  }
</script>

{#if vista}
  <a class="volver" href="/biblioteca">Volver a la biblioteca</a>
  <h1 tabindex="-1">{vista.nombre}</h1>
  <div class="acciones">
    {#if vista.pistas.length > 0}
      <button type="button" class="principal" onclick={() => reproductor.tocar(vista.pistas.map((p) => p.id))}><Icono nombre="tocar" lleno />Tocar</button>
      <button type="button" onclick={() => reproductor.tocarMezcladas(vista.pistas.map((p) => p.id))}><Icono nombre="mezclar" />Mezclar</button>
    {/if}
    {#if faltan.length > 0}<button type="button" onclick={() => descargas.pedir(faltan)}><Icono nombre="descargas" />Descargar {faltan.length}</button>{/if}
    {#if vista.ver === 'propias'}<Anadir />{/if}
    {#if lista}
      <button type="button" onclick={() => { nombre = lista.nombre; renombrando = !renombrando; }}>Cambiar nombre</button>
      {#if confirmar}<button type="button" class="peligro" onclick={borrarLista}>Sí, borrar la lista</button>
      {:else}<button type="button" onclick={() => { confirmar = true; }}>Borrar lista</button>{/if}
    {/if}
  </div>
  {#if renombrando}
    <form onsubmit={renombrar}>
      <label for="nuevo-nombre">Nombre de la lista</label>
      <input id="nuevo-nombre" class="campo" bind:value={nombre} maxlength="80" autocomplete="off" />
      <button type="submit" class="principal" disabled={!nombre.trim()}>Guardar nombre</button>
    </form>
  {/if}
  {#if vista.pistas.length > 0}<ListaPistas pistas={vista.pistas} nombre={vista.nombre} {...(lista ? { lista: lista.id } : {})} />
  {:else}<Vacio titulo="Todavía no hay ninguna">{vista.nota}</Vacio>{/if}
{:else if navegacion.ver !== '' && biblioteca.lista}
  <h1 tabindex="-1">Esa lista ya no existe</h1>
  <p><a href="/biblioteca">Volver a la biblioteca</a></p>
{:else}
  <h1 tabindex="-1">Biblioteca</h1>
  <ul>
    {#each VISTAS as v (v.ver)}
      <li><a href={`/biblioteca?ver=${v.ver}`}><strong>{v.nombre}</strong><span>{v.nota}</span><em>{cuantas(v.pistas.length, 'pista', 'pistas')}</em></a></li>
    {/each}
  </ul>
  <div class="encabezado"><h2>Mis listas</h2><button type="button" onclick={() => { menu.paraLista = []; }}><Icono nombre="agregar" />Lista nueva</button></div>
  {#if biblioteca.listas.length > 0}
    <ul>
      {#each biblioteca.listas as l (l.id)}
        <li><a href={`/biblioteca?ver=lista:${l.id}`}><strong>{l.nombre}</strong><em>{cuantas(l.pistas.length, 'pista', 'pistas')}</em></a></li>
      {/each}
    </ul>
  {:else}
    <p>Agrupa pistas para el culto, el ensayo o la casa.</p>
  {/if}
  <p>Todo lo que guardes aquí se queda en este dispositivo y funciona sin internet.</p>
{/if}

<style>
  ul { list-style: none; margin: 1rem 0 1.5rem; padding: 0; border-top: 1px solid var(--linea); }
  li a { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 min(1rem, 4vw); min-height: 4rem; align-content: center; padding: 0.75rem 0; border-bottom: 1px solid var(--linea); color: inherit; text-decoration: none; }
  strong { font-size: 1.1875rem; }
  li span { color: var(--suave); grid-column: 1; }
  em { font-style: normal; color: var(--suave); grid-area: 1 / 2 / 3 / 3; align-self: center; }
  li a:not(:has(span)) em { grid-row: 1; }
  p { color: var(--suave); }
  .volver { display: inline-flex; align-items: center; min-height: 3rem; }
  .encabezado { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; margin-top: 2rem; }
  .encabezado h2 { font-size: 1.5rem; }
  .encabezado button { gap: 0.5rem; }
  .peligro { color: var(--peligro); border-color: var(--peligro); }
  form { max-width: 30rem; margin-bottom: 1.5rem; }
  form .campo { margin: 0.375rem 0 0.75rem; }
  @media (hover: hover) { li a:hover { background: var(--resalte); } }
</style>
