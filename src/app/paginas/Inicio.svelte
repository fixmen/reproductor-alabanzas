<script lang="ts">
  import Instalar from '../componentes/Instalar.svelte';
  import Voces from '../componentes/Voces.svelte';
  import { copia } from '../estado/copia.svelte.ts';
  import { dispositivo } from '../estado/dispositivo.svelte.ts';
</script>

<section class="portada">
  <div class="voces"><Voces /></div>
  <h1 tabindex="-1">Canta aunque no haya señal</h1>
  <p>Himnos a capela para escuchar, descargar y llevar contigo.</p>
</section>

<div class="bloques">
  <section>
    <h2>Las alabanzas vienen en camino</h2>
    <p>Estamos preparando el primer grupo. Aparecerán aquí solas, sin que tengas que actualizar nada.</p>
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

<style>
  .portada {
    position: relative; overflow: hidden; background: var(--hondo); color: var(--sobre-hondo);
    margin: calc(-1 * var(--aire)) calc(-1 * var(--aire)) 0; padding: clamp(9.5rem, 34vw, 15rem) var(--aire) 2rem;
  }
  .voces { position: absolute; inset: 1.5rem 0 auto; height: clamp(7rem, 26vw, 12rem); }
  h1 { font-size: min(clamp(2.125rem, 8vw, 3.75rem), 12vw); line-height: 1; max-width: 12ch; letter-spacing: -0.015em; }
  .portada p { font-size: 1.1875rem; max-width: 30ch; margin: 0.75rem 0 0; color: var(--sobre-hondo-suave); }
  .bloques { display: grid; gap: 2rem 3rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); padding-top: 2rem; }
  h2 { font-size: 1.25rem; }
  .bloques p { margin: 0.375rem 0 0; }
  @media (min-width: 1024px) {
    .portada { margin: 0; border-radius: 1.25rem; padding: 16rem 2.5rem 2.5rem; }
    .voces { height: 13rem; }
  }
</style>
