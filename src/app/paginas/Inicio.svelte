<script lang="ts">
  import Anadir from '../componentes/Anadir.svelte';
  import Icono from '../componentes/Icono.svelte';
  import Instalar from '../componentes/Instalar.svelte';
  import ListaPistas from '../componentes/ListaPistas.svelte';
  import Voces from '../componentes/Voces.svelte';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { copia } from '../estado/copia.svelte.ts';
  import { dispositivo } from '../estado/dispositivo.svelte.ts';
  import { orden } from '../estado/seleccion.svelte.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';

  const pistas = $derived(orden.aplicar(biblioteca.todas));
</script>

<section class={['portada', { breve: biblioteca.todas.length > 0 }]}>
  <div class="voces"><Voces /></div>
  <h1 tabindex="-1">Canta aunque no haya señal</h1>
  <p>Himnos a capela para escuchar, descargar y llevar contigo.</p>
</section>

{#if biblioteca.todas.length > 0}
  <div class="acciones">
    <button type="button" class="principal" onclick={() => reproductor.tocar(pistas.map((p) => p.id))}><Icono nombre="tocar" lleno />Tocar todas</button>
    <button type="button" onclick={() => reproductor.tocarMezcladas(biblioteca.todas.map((p) => p.id))}><Icono nombre="mezclar" />Mezclarlas</button>
  </div>
  <h2>Todas ({biblioteca.todas.length})</h2>
  <ListaPistas {pistas} nombre="Todas las pistas" ordenable />
{:else if biblioteca.lista}
  <div class="bloques">
    <section>
      <h2>Las alabanzas vienen en camino</h2>
      <p>Estamos preparando el primer grupo. Aparecerán aquí solas, sin que tengas que actualizar nada.</p>
    </section>
    <section>
      <h2>Mientras tanto, usa tu música</h2>
      <p>Añade los MP3 que ya tienes. Se quedan en este dispositivo y suenan sin internet.</p>
      <Anadir />
    </section>
    <section>
      <h2>Sin internet</h2>
      <p role="status">
        {#if copia.estado === 'guardada'}La app ya está guardada en este dispositivo. Puedes abrirla en modo avión.
        {:else if copia.estado === 'guardando'}Guardando la app en este dispositivo…
        {:else if copia.estado === 'fallida'}Todavía no se pudo guardar la app. Déjala abierta con internet un momento.
        {:else}Este navegador no permite guardar la app. Prueba con Chrome, Edge, Firefox o Safari.{/if}
      </p>
    </section>
    {#if !dispositivo.instalada}
      <section>
        <h2>Tenla a mano</h2>
        <Instalar />
      </section>
    {/if}
  </div>
{/if}

<style>
  .portada {
    position: relative; overflow: hidden; background: var(--hondo); color: var(--sobre-hondo);
    margin: calc(-1 * var(--aire)) calc(-1 * var(--aire)) 0; padding: clamp(9.5rem, 34vw, 15rem) var(--aire) 2rem;
  }
  .voces { position: absolute; inset: 1.5rem 0 auto; height: clamp(7rem, 26vw, 12rem); }
  h1 { font-size: min(clamp(2.125rem, 8vw, 3.75rem), 12vw); line-height: 1; max-width: 12ch; letter-spacing: -0.015em; }
  .portada p { font-size: 1.1875rem; max-width: 30ch; margin: 0.75rem 0 0; color: var(--sobre-hondo-suave); }
  .breve { padding-top: clamp(6.5rem, 24vw, 8rem); padding-bottom: 1.25rem; }
  .breve .voces { inset: 0.75rem 0 auto; height: clamp(5rem, 19vw, 6.5rem); }
  .breve h1 { font-size: min(clamp(1.75rem, 6vw, 2.5rem), 12vw); max-width: none; }
  .breve p { display: none; }
  .bloques { display: grid; gap: 2rem 3rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); padding-top: 2rem; }
  h2 { font-size: 1.25rem; }
  .bloques p { margin: 0.375rem 0 0.75rem; }
  h2 + :global(.lista) { margin-top: 0.75rem; }
  @media (min-width: 1024px) {
    .portada { margin: 0; border-radius: 1.25rem; padding: 14rem 2.5rem 2.5rem; }
    .voces { height: 12rem; }
    .breve { padding: 8.5rem 2.5rem 1.5rem; }
    .breve .voces { height: 7rem; }
  }
</style>
