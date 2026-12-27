<script lang="ts">
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';
  import Icono from './Icono.svelte';
  let arrastrada = $state<number | undefined>();
  let encima = $state<number | undefined>();
  /** Con colas enormes se muestran las cercanas a la que suena. */
  const VENTANA = 100;
  const desde = $derived(Math.max(0, reproductor.cola.indice - 20));
  const visibles = $derived(reproductor.cola.ids.slice(desde, desde + VENTANA).map((id, k) => ({ id, i: desde + k, p: biblioteca.pistas.get(id) })));
  const resto = $derived(reproductor.cola.ids.length - desde - visibles.length);
</script>

<ol aria-label="Cola">
  {#each visibles as { id, i, p } (`${i}-${id}`)}
    <li
      class={{ actual: i === reproductor.cola.indice, encima: encima === i }} draggable="true"
      ondragstart={(e) => { arrastrada = i; e.dataTransfer?.setData('text/plain', String(i)); }}
      ondragover={(e) => { if (arrastrada !== undefined) { e.preventDefault(); encima = i; } }}
      ondrop={(e) => { e.preventDefault(); if (arrastrada !== undefined) reproductor.mover(arrastrada, i); arrastrada = encima = undefined; }}
      ondragend={() => { arrastrada = encima = undefined; }}
    >
      <button type="button" class="nombre" aria-current={i === reproductor.cola.indice ? 'true' : undefined} onclick={() => reproductor.saltar(i)}>{p?.titulo ?? 'Ya no está en el catálogo'}</button>
      <button type="button" class="icono" aria-label={`Subir ${p?.titulo ?? ''}`} disabled={i === 0} onclick={() => reproductor.mover(i, i - 1)}><Icono nombre="subir" /></button>
      <button type="button" class="icono" aria-label={`Bajar ${p?.titulo ?? ''}`} disabled={i === reproductor.cola.ids.length - 1} onclick={() => reproductor.mover(i, i + 1)}><Icono nombre="bajar" /></button>
      <button type="button" class="icono" aria-label={`Quitar ${p?.titulo ?? ''} de la cola`} onclick={() => reproductor.quitar(i)}><Icono nombre="cerrar" /></button>
    </li>
  {/each}
</ol>
{#if resto > 0}<p>Y {resto} más.</p>{/if}

<style>
  ol { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; border-bottom: 1px solid var(--linea-honda); }
  li.encima { box-shadow: inset 0 3px var(--voz-1); }
  .nombre { flex: 1; min-width: 0; display: block; border: 0; padding: 0.625rem 0; text-align: left; color: var(--sobre-hondo); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .actual .nombre { color: var(--voz-1); font-weight: 700; }
  li .icono { color: var(--sobre-hondo-suave); }
  li .icono:disabled { opacity: 0.3; }
  p { color: var(--sobre-hondo-suave); }
</style>
