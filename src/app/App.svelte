<script lang="ts">
  import Atajos from './componentes/Atajos.svelte';
  import Barra from './componentes/Barra.svelte';
  import ElegirLista from './componentes/ElegirLista.svelte';
  import Icono from './componentes/Icono.svelte';
  import MenuPista from './componentes/MenuPista.svelte';
  import Reproductor from './componentes/Reproductor.svelte';
  import { avisos } from './estado/avisos.svelte.ts';
  import { biblioteca } from './estado/biblioteca.svelte.ts';
  import { menu } from './estado/menu.svelte.ts';
  import { reproductor } from './estado/reproductor.svelte.ts';
  import { copia } from './estado/copia.svelte.ts';
  import { dispositivo } from './estado/dispositivo.svelte.ts';
  import { navegacion } from './estado/navegacion.svelte.ts';
  import Ajustes from './paginas/Ajustes.svelte';
  import Biblioteca from './paginas/Biblioteca.svelte';
  import Buscar from './paginas/Buscar.svelte';
  import Descargas from './paginas/Descargas.svelte';
  import Inicio from './paginas/Inicio.svelte';
  import { RUTAS } from './rutas.ts';

  const PAGINAS = { inicio: Inicio, buscar: Buscar, biblioteca: Biblioteca, descargas: Descargas, ajustes: Ajustes };
  const Pagina = $derived(navegacion.ruta ? PAGINAS[navegacion.ruta.icono] : undefined);
  let abierto = $state(false);
  let arrastrando = $state(false);
  const traeArchivos = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');

  function soltar(e: DragEvent): void {
    if (!traeArchivos(e)) return;
    e.preventDefault();
    arrastrando = false;
    const f = [...(e.dataTransfer?.files ?? [])];
    if (f.length > 0) void biblioteca.importar(f);
  }
  $effect(() => {
    const n = navegacion.ruta?.nombre ?? 'Página no encontrada';
    document.title = n === 'Inicio' ? 'Alabanzas' : `${n} | Alabanzas`;
  });
</script>

<svelte:window
  ondragover={(e) => { if (traeArchivos(e)) { e.preventDefault(); arrastrando = true; } }}
  ondragleave={(e) => { if (!e.relatedTarget) arrastrando = false; }}
  ondrop={soltar}
/>
<a class="saltar" href="#contenido">Ir al contenido</a>
<div class={['marco', { suena: !!reproductor.pista }]}>
  <nav aria-label="Principal">
    <a class="marca" href="/" tabindex="-1" aria-hidden="true">Alabanzas</a>
    <ul>
      {#each RUTAS as r (r.camino)}
        <li><a href={r.camino} aria-current={navegacion.ruta?.camino === r.camino ? 'page' : undefined}><Icono nombre={r.icono} /><span>{r.nombre}</span></a></li>
      {/each}
    </ul>
  </nav>
  <main id="contenido" tabindex="-1">
    {#if !dispositivo.enLinea}<p class="aviso" role="status">Sin internet. Lo que ya tienes guardado funciona igual.</p>{/if}
    {#if biblioteca.error}<p class="aviso" role="alert">{biblioteca.error}</p>{/if}
    {#if Pagina}
      <Pagina />
    {:else}
      <h1 tabindex="-1">Esta página no existe</h1>
      <p>Puede que la dirección esté mal escrita. <a href="/">Volver al inicio</a></p>
    {/if}
  </main>
</div>
<Barra alAbrir={() => { abierto = true; }} />
{#if abierto}<Reproductor alCerrar={() => { abierto = false; }} />{/if}
{#if menu.pista}<MenuPista pista={menu.pista} />{/if}
{#if menu.paraLista}<ElegirLista ids={menu.paraLista} />{/if}
<Atajos />
<p class={['mensaje', { visible: avisos.texto !== '' }]} role="status">{avisos.texto}</p>
{#if arrastrando}<div class="soltar">Suelta aquí tus MP3 para añadirlos a Mi música</div>{/if}
{#if copia.actualizando}
  <div class="actualizando" role="status"><span>Actualizando…</span><i></i></div>
{/if}

<style>
  .marco { min-height: 100dvh; }
  main { padding: var(--aire); padding-bottom: calc(6.5rem + env(safe-area-inset-bottom)); outline: none; }
  nav {
    position: fixed; inset: auto 0 0; z-index: 2; background: var(--hondo); color: var(--sobre-hondo);
    padding: 0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
  }
  .marca { display: none; }
  ul { display: flex; list-style: none; margin: 0; padding: 0; }
  li { flex: 1; min-width: 0; }
  li a {
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.125rem; min-height: 4rem;
    color: var(--sobre-hondo-suave); text-decoration: none; font-size: min(0.8125rem, 4.1vw); font-weight: 500; -webkit-tap-highlight-color: transparent;
  }
  li a[aria-current] { color: var(--voz-1); box-shadow: inset 0 3px var(--voz-1); font-weight: 700; }
  .aviso { background: var(--aviso); color: var(--tinta); margin: calc(-1 * var(--aire)) calc(-1 * var(--aire)) var(--aire); padding: 0.625rem var(--aire); padding-top: max(0.625rem, env(safe-area-inset-top)); font-weight: 500; }
  .saltar { position: fixed; left: 1rem; top: -5rem; z-index: 5; background: var(--accion); color: var(--sobre-accion); padding: 0.75rem 1rem; border-radius: 0.5rem; }
  .saltar:focus { top: 1rem; }
  .actualizando { position: fixed; inset: 0; z-index: 9; display: grid; place-content: center; gap: 1rem; background: var(--hondo); color: var(--sobre-hondo); font-size: 1.375rem; font-weight: 700; text-align: center; }
  .actualizando i { width: 14rem; height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--voz-1) 40%, var(--voz-4) 0) 0 0 / 200% 100%; animation: pasar 1.1s linear infinite; }
  @keyframes pasar { from { background-position: 100% 0; } to { background-position: -100% 0; } }

  .mensaje { position: fixed; z-index: 8; left: 50%; bottom: calc(9rem + env(safe-area-inset-bottom)); translate: -50% 0; width: max-content; max-width: calc(100vw - 2rem); margin: 0; padding: 0.75rem 1.125rem; border-radius: 0.5rem; background: var(--tinta); color: var(--fondo); font-weight: 500; visibility: hidden; }
  .mensaje.visible { visibility: visible; }
  .soltar { position: fixed; inset: 1rem; z-index: 7; display: grid; place-content: center; border: 4px dashed var(--voz-1); border-radius: 1rem; background: rgb(22 28 12 / 0.85); color: #f4f6f1; font-size: 1.75rem; font-weight: 800; text-align: center; pointer-events: none; }
  .suena main { padding-bottom: calc(10.5rem + env(safe-area-inset-bottom)); }

  @media (min-width: 600px) {
    .mensaje { bottom: 7rem; }
    .marco { display: grid; grid-template-columns: 5.5rem minmax(0, 1fr); }
    main { padding-bottom: var(--aire); }
    .suena main { padding-bottom: 8rem; }
    nav { position: sticky; top: 0; height: 100dvh; padding: env(safe-area-inset-top) 0 0 env(safe-area-inset-left); }
    ul { flex-direction: column; padding-top: 0.75rem; }
    li a[aria-current] { box-shadow: inset 4px 0 var(--voz-1); }
    .aviso { border-radius: 0.5rem; margin: 0 0 var(--aire); padding: 0.625rem 1rem; }
  }
  @media (min-width: 1024px) {
    .marco { grid-template-columns: 15.5rem minmax(0, 1fr); }
    main { width: 100%; max-width: 70rem; }
    .marca { display: block; color: var(--sobre-hondo); text-decoration: none; font-size: 1.75rem; font-weight: 800; letter-spacing: -0.015em; padding: 1.75rem 1.5rem 0.75rem; }
    li a { flex-direction: row; justify-content: flex-start; gap: 0.875rem; padding: 0 1.5rem; min-height: 3.25rem; font-size: 1.125rem; }
    li a:hover { color: var(--sobre-hondo); }
  }
</style>
