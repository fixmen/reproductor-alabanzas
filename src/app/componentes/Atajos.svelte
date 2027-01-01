<script lang="ts">
  import { navegacion } from '../estado/navegacion.svelte.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';
  import Cuadro from './Cuadro.svelte';

  const ATAJOS = [
    ['Espacio', 'Reproducir o pausar'], ['← →', 'Retroceder o adelantar 5 segundos'], ['Mayús + ← →', 'Pista anterior o siguiente'],
    ['Ctrl + clic', 'Elegir varias, de una en una'], ['Mayús + clic', 'Elegir todas las que hay en medio'],
    ['/', 'Buscar'], ['?', 'Ver estos atajos'],
  ] as const;
  let abierto = $state(false);

  function tecla(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, select, textarea, [contenteditable]')) return;
    const enBoton = !!t.closest('button, a');
    if (e.key === ' ' && !enBoton) reproductor.alternar();
    else if (e.key === 'ArrowLeft') void (e.shiftKey ? reproductor.anterior() : reproductor.buscar(reproductor.segundo - 5));
    else if (e.key === 'ArrowRight') void (e.shiftKey ? reproductor.siguiente() : reproductor.buscar(reproductor.segundo + 5));
    else if (e.key === '/' && !document.querySelector('dialog[open]')) {
      navegacion.ir('/buscar');
      setTimeout(() => document.getElementById('texto')?.focus());
    } else if (e.key === '?') abierto = true;
    else return;
    e.preventDefault();
  }
</script>

<svelte:window onkeydown={tecla} />
{#if abierto}
  <Cuadro titulo="Atajos de teclado" alCerrar={() => { abierto = false; }}>
    <dl>{#each ATAJOS as [k, q] (k)}<div><dt><kbd>{k}</kbd></dt><dd>{q}</dd></div>{/each}</dl>
  </Cuadro>
{/if}

<style>
  dl { margin: 0; }
  dl > div { display: flex; gap: 1rem; padding: 0.5rem 0; border-bottom: 1px solid var(--linea); }
  dt { flex: 0 0 9rem; }
  dd { margin: 0; }
  kbd { font: inherit; font-weight: 700; }
</style>
