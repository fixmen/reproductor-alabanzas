<script lang="ts">
  import Vacio from '../componentes/Vacio.svelte';
  import { tamanoLegible } from '../estado/decidir.ts';
  import { dispositivo } from '../estado/dispositivo.svelte.ts';
  const e = $derived(dispositivo.espacio);
</script>

<h1 tabindex="-1">Descargas</h1>
{#if e && e.total > 0}
  <div class="espacio">
    <meter min="0" max={e.total} value={e.usado} aria-label="Espacio usado"></meter>
    <p>La app usa {tamanoLegible(e.usado)}. Este navegador le permite hasta {tamanoLegible(e.total)}.</p>
  </div>
{/if}
<Vacio titulo="Nada descargado todavía">
  Podrás bajar una alabanza, una lista o todas a la vez. El único límite es el espacio de tu dispositivo.
</Vacio>

<style>
  .espacio { margin: 1rem 0 2rem; max-width: 36rem; }
  meter { width: 100%; height: 1rem; }
  p { color: var(--suave); margin: 0.25rem 0 0; }
</style>
