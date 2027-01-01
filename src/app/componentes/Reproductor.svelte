<script lang="ts">
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { tiempo } from '../estado/decidir.ts';
  import { descargas } from '../estado/descargas.svelte.ts';
  import { reproductor, VELOCIDADES } from '../estado/reproductor.svelte.ts';
  import Avance from './Avance.svelte';
  import Cola from './Cola.svelte';
  import Icono from './Icono.svelte';
  import Mandos from './Mandos.svelte';
  import Voces from './Voces.svelte';

  const { alCerrar }: { alCerrar: () => void } = $props();
  type Panel = 'voces' | 'letra' | 'cola';
  let panel = $state<Panel>('voces');
  let d = $state<HTMLDialogElement>();
  let ahora = $state(Date.now());
  let inicioY = 0;
  let inicioX = 0;
  const p = $derived(reproductor.pista);
  const faltan = $derived(typeof reproductor.temporizador === 'number' ? Math.max(0, (reproductor.temporizador - ahora) / 1000) : 0);
  const avance = $derived(p ? descargas.avance[p.id] : undefined);

  $effect(() => { d?.showModal(); });
  $effect(() => { if (!p) d?.close(); });
  $effect(() => { const t = setInterval(() => { ahora = Date.now(); }, 1000); return () => clearInterval(t); });
  // Leyendo la letra, la pantalla no se apaga.
  $effect(() => {
    if (panel !== 'letra' || !('wakeLock' in navigator)) return;
    let candado: WakeLockSentinel | undefined;
    let vivo = true;
    // El teléfono suelta el candado cada vez que se sale de la app: al volver hay que pedirlo otra vez.
    const pedir = (): void => {
      if (document.visibilityState !== 'visible') return;
      void navigator.wakeLock.request('screen').then((c) => { if (vivo) candado = c; else void c.release(); }, () => {});
    };
    pedir();
    document.addEventListener('visibilitychange', pedir);
    return () => { vivo = false; document.removeEventListener('visibilitychange', pedir); void candado?.release(); };
  });

  function soltar(e: TouchEvent): void {
    const t = e.changedTouches[0]!;
    if (t.clientY - inicioY > 90 && Math.abs(t.clientX - inicioX) < 60) d?.close();
  }
</script>

<dialog bind:this={d} aria-label="Reproductor" onclose={alCerrar}>
  {#if p}
    <div class="todo">
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <header ontouchstart={(e) => { inicioY = e.touches[0]!.clientY; inicioX = e.touches[0]!.clientX; }} ontouchend={soltar}>
        <button type="button" class="icono" aria-label="Cerrar el reproductor" onclick={() => d?.close()}><Icono nombre="abajo" /></button>
        <div class="pestanas" role="group" aria-label="Ver">
          <button type="button" aria-pressed={panel === 'letra'} onclick={() => { panel = panel === 'letra' ? 'voces' : 'letra'; }}>Letra</button>
          <button type="button" aria-pressed={panel === 'cola'} onclick={() => { panel = panel === 'cola' ? 'voces' : 'cola'; }}>Cola</button>
        </div>
        <button type="button" class="icono" aria-label={biblioteca.favoritas.has(p.id) ? 'Quitar de favoritas' : 'Marcar como favorita'} aria-pressed={biblioteca.favoritas.has(p.id)} onclick={() => biblioteca.alternarFavorita(p.id)}><Icono nombre="estrella" lleno={biblioteca.favoritas.has(p.id)} /></button>
      </header>
      <div class={['panel', { voces: panel === 'voces' }]}>
        {#if panel === 'cola'}<Cola />
        {:else if panel === 'letra'}{#if p.letra}<p class="letra">{p.letra}</p>{:else}<p>Esta pista no tiene letra guardada.</p>{/if}
        {:else}<Voces suena={reproductor.sonando} />{/if}
      </div>
      <div class="pie">
        <h2>{p.titulo}</h2>
        <p role="status">{#if reproductor.esperando && descargas.sinRed}Esperando conexión{:else if reproductor.esperando}Bajando antes de sonar{avance ? `, ${Math.round(avance * 100)} %` : '…'}{:else}{p.interprete}{/if}</p>
        <Avance />
        <Mandos grande />
        <div class="opciones">
          <label>Velocidad
            <select value={reproductor.velocidad} onchange={(e) => reproductor.cambiarVelocidad(Number(e.currentTarget.value))}>
              {#each VELOCIDADES as v (v)}<option value={v}>{v === 1 ? 'Normal' : `${String(v).replace('.', ',')}×`}</option>{/each}
            </select>
          </label>
          <label>Apagar
            <select value={reproductor.temporizador === undefined ? '' : reproductor.temporizador === 'pista' ? 'pista' : 'hora'}
              onchange={(e) => { const x = e.currentTarget.value; reproductor.dormirEn(x === '' ? undefined : x === 'pista' ? 'pista' : Number(x)); }}>
              <option value="">Nunca</option>
              {#if typeof reproductor.temporizador === 'number'}<option value="hora">En {tiempo(faltan)}</option>{/if}
              <option value="pista">Al terminar esta</option>
              {#each [10, 20, 30, 60] as m (m)}<option value={m}>En {m} min</option>{/each}
            </select>
          </label>
        </div>
      </div>
    </div>
  {/if}
</dialog>

<style>
  dialog { width: 100%; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: var(--hondo); color: var(--sobre-hondo); color-scheme: dark; scrollbar-color: var(--voz-4) transparent; overscroll-behavior: contain; }
  .todo { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; gap: 0.5rem; padding: max(0.5rem, env(safe-area-inset-top)) max(1.25rem, env(safe-area-inset-right)) max(1rem, env(safe-area-inset-bottom)) max(1.25rem, env(safe-area-inset-left)); max-width: 34rem; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; margin: 0 -0.75rem; }
  header .icono { color: var(--sobre-hondo); }
  header .icono[aria-pressed='true'] { color: var(--voz-1); }
  .pestanas { display: flex; gap: 0.25rem; }
  .pestanas button { color: var(--sobre-hondo-suave); border-color: transparent; padding: 0 1rem; }
  .pestanas button[aria-pressed='true'] { color: var(--voz-1); border-color: var(--voz-4); }
  .panel { overflow: auto; min-height: 0; }
  .panel.voces { margin: 0 -1.25rem; display: grid; align-items: center; overflow: hidden; }
  .panel.voces :global(svg) { height: min(100%, 18rem); }
  .letra { white-space: pre-line; font-size: 1.375rem; line-height: 1.5; margin: 1rem 0; }
  .pie { text-align: center; }
  .pie h2 { font-size: clamp(1.5rem, 6vw, 2rem); font-weight: 800; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .pie p { margin: 0.25rem 0 0; color: var(--sobre-hondo-suave); }
  .opciones { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.5rem 1.5rem; margin-top: 0.75rem; }
  label { display: flex; align-items: center; gap: 0.5rem; color: var(--sobre-hondo-suave); }
  select { min-height: 3rem; font: inherit; font-weight: 700; color: var(--sobre-hondo); background: var(--hondo); border: 2px solid var(--voz-4); border-radius: 0.5rem; padding: 0 0.5rem; }
  @media (max-height: 520px) {
    .todo { max-width: none; grid-template-columns: 1fr 1fr; grid-template-rows: auto minmax(0, 1fr); column-gap: 2rem; }
    header { grid-column: 1 / 3; }
    .pie { overflow: auto; }
  }
  @media (min-width: 1024px) and (min-height: 521px) {
    .todo { max-width: 64rem; grid-template-columns: 1fr 1fr; grid-template-rows: auto minmax(0, 1fr); column-gap: 4rem; padding: 2rem; }
    header { grid-column: 1 / 3; }
    .pie { align-self: center; }
  }
</style>
