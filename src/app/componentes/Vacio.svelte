<script lang="ts">
  import type { Snippet } from 'svelte';
  const { titulo, children }: { titulo: string; children: Snippet } = $props();
</script>

<div class="vacio">
  <h2>{titulo}</h2>
  <p>{@render children()}</p>
</div>

<style>
  .vacio { border-left: 4px solid var(--voz-2); padding: 0.25rem 0 0.25rem 1.125rem; max-width: 34rem; }
  h2 { font-size: 1.25rem; }
  p { color: var(--suave); margin: 0.25rem 0 0; }
</style>
