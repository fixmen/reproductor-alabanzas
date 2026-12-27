<script lang="ts">
  import Icono from '../componentes/Icono.svelte';
  import ListaPistas from '../componentes/ListaPistas.svelte';
  import Vacio from '../componentes/Vacio.svelte';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { cuantas, tamanoLegible } from '../estado/decidir.ts';
  import { descargas, EXPLICACION } from '../estado/descargas.svelte.ts';
  import { dispositivo } from '../estado/dispositivo.svelte.ts';

  const e = $derived(dispositivo.espacio);
  const delCatalogo = $derived(biblioteca.todas.filter((p) => p.origen === 'catalogo'));
  const faltan = $derived(delCatalogo.filter((p) => descargas.necesita(p)));
  const listas = $derived(delCatalogo.filter((p) => biblioteca.guardadas.has(p.id)));
  const pendientes = $derived([...descargas.bajando, ...descargas.detenidas].slice(0, 60).map((p) => ({ ...p, a: descargas.avance[p.id] })));
  const peso = (ps: typeof faltan): string => tamanoLegible(ps.reduce((s, p) => s + p.ficha.tamano, 0));
  const situacion = $derived(descargas.sinRed ? 'Esperando conexión' : descargas.bajando.length > 0 ? `Quedan ${descargas.bajando.length}` : 'En pausa');
  $effect(() => { void biblioteca.guardadas; void dispositivo.medir(); });
</script>

<h1 tabindex="-1">Descargas</h1>
{#if e && e.total > 0}
  <div class="espacio">
    <meter min="0" max={e.total} value={e.usado} aria-label="Espacio usado"></meter>
    <p>La app usa {tamanoLegible(e.usado)}. Este navegador le permite hasta {tamanoLegible(e.total)}.</p>
  </div>
{/if}

{#if descargas.pedidos.size > 0}
  <section>
    <h2>{situacion}</h2>
    <p class="oculto" role="status">{situacion}</p>
    <div class="acciones">
      {#if descargas.bajando.length > 0}<button type="button" onclick={() => descargas.pausar()}><Icono nombre="pausa" />Pausar</button>{/if}
      {#if descargas.detenidas.length > 0}<button type="button" class="principal" onclick={() => descargas.continuar()}><Icono nombre="tocar" lleno />Continuar</button>{/if}
    </div>
    <ul>
      {#each pendientes as p (p.id)}
        <li>
          <div><strong>{biblioteca.pistas.get(p.id)?.titulo ?? 'Ya no está en el catálogo'}</strong>
            {#if p.a !== undefined}<progress max="1" value={p.a} aria-label="Avance"></progress>{:else}<span>{EXPLICACION[p.estado]}</span>{/if}</div>
          <button type="button" class="icono" aria-label={`Cancelar ${biblioteca.pistas.get(p.id)?.titulo ?? ''}`} onclick={() => descargas.cancelar(p.id)}><Icono nombre="cerrar" /></button>
        </li>
      {/each}
    </ul>
    {#if descargas.pedidos.size > pendientes.length}<p>Y {descargas.pedidos.size - pendientes.length} más.</p>{/if}
  </section>
{/if}

{#if faltan.length > descargas.pedidos.size}
  <div class="acciones"><button type="button" class="principal" onclick={() => descargas.pedir(faltan)}><Icono nombre="descargas" />Descargar todo ({faltan.length}, {peso(faltan)})</button></div>
{/if}

{#if listas.length > 0}
  <h2>En este dispositivo</h2>
  <p>{cuantas(listas.length, 'alabanza', 'alabanzas')}, {peso(listas)}.</p>
  <ListaPistas pistas={listas} nombre="Descargadas" />
{:else if descargas.pedidos.size === 0}
  <Vacio titulo="Nada descargado todavía">Podrás bajar una alabanza, una lista o todas a la vez. El único límite es el espacio de tu dispositivo.</Vacio>
{/if}

<style>
  .espacio { margin: 1rem 0 2rem; max-width: 36rem; }
  meter { width: 100%; height: 1rem; }
  h2 { font-size: 1.375rem; }
  p { color: var(--suave); margin: 0.25rem 0 0.75rem; }
  section { margin-bottom: 2rem; }
  ul { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--linea); }
  li { display: flex; align-items: center; gap: 1rem; min-height: 4rem; border-bottom: 1px solid var(--linea); }
  li > div { flex: 1; min-width: 0; }
  strong { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  li span { color: var(--suave); }
  progress { width: 100%; height: 0.5rem; accent-color: var(--accion); display: block; }
</style>
