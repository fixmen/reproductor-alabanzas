<!-- Cuadro sobre la pantalla: sube desde abajo en el celular y se centra en la computadora. -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icono from './Icono.svelte';
  const { titulo, alCerrar, children }: { titulo: string; alCerrar: () => void; children: Snippet } = $props();
  let d = $state<HTMLDialogElement>();
  $effect(() => { d?.showModal(); });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={d} aria-label={titulo} onclose={alCerrar} onclick={(e) => { if (e.target === d) d?.close(); }}>
  <div class="dentro">
    <header><h2>{titulo}</h2><button type="button" class="icono" aria-label="Cerrar" onclick={() => d?.close()}><Icono nombre="cerrar" /></button></header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog {
    width: 100%; max-width: 30rem; max-height: 85dvh; margin: auto auto 0; padding: 0; border: 0; color: var(--tinta); background: var(--superficie);
    border-radius: 1rem 1rem 0 0; overflow: auto; overscroll-behavior: contain;
  }
  dialog::backdrop { background: rgb(22 28 12 / 0.6); }
  .dentro { padding: 1rem 1.25rem calc(1.25rem + env(safe-area-inset-bottom)); }
  header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 0.5rem; }
  h2 { font-size: 1.375rem; min-width: 0; }
  @media (min-width: 600px) { dialog { margin: auto; border-radius: 1rem; } }
</style>
