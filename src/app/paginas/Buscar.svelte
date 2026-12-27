<script lang="ts">
  import ListaPistas from '../componentes/ListaPistas.svelte';
  import Vacio from '../componentes/Vacio.svelte';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { buscar } from '../estado/busqueda.ts';
  import { cuantas } from '../estado/decidir.ts';
  let texto = $state('');
  const halladas = $derived(buscar(biblioteca.pistas, texto));
</script>

<h1 tabindex="-1">Buscar</h1>
<label for="texto">Título, intérprete o una frase de la letra</label>
<input id="texto" class="campo" type="search" bind:value={texto} autocomplete="off" enterkeyhint="search" maxlength="100" />
{#if biblioteca.todas.length === 0}
  <Vacio titulo="Aún no hay nada que buscar">Cuando se publique el primer grupo, o añadas tus MP3, podrás buscar desde aquí también sin internet.</Vacio>
{:else if texto.trim() === ''}
  <p class="nota">Hay {cuantas(biblioteca.todas.length, 'pista', 'pistas')}. No hace falta poner los acentos.</p>
{:else if halladas.length === 0}
  <Vacio titulo={`Nada con «${texto.trim()}»`}>Prueba con menos palabras o con otra parte del título.</Vacio>
{:else}
  <p class="nota" role="status">{cuantas(halladas.length, 'resultado', 'resultados')}</p>
  <ListaPistas pistas={halladas} nombre="Resultados" />
{/if}

<style>
  label { display: block; margin-top: 1rem; color: var(--suave); }
  .campo { max-width: 36rem; margin: 0.375rem 0 1.25rem; }
  .nota { color: var(--suave); }
</style>
