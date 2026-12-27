<script lang="ts">
  import Vacio from '../componentes/Vacio.svelte';
  let texto = $state('');
</script>

<h1 tabindex="-1">Buscar</h1>
<label for="texto">Título, intérprete o una frase de la letra</label>
<input id="texto" type="search" bind:value={texto} autocomplete="off" enterkeyhint="search" maxlength="100" />
<Vacio titulo={texto.trim() ? `Nada con «${texto.trim()}»` : 'Aún no hay alabanzas'}>
  Cuando se publique el primer grupo podrás buscarlo desde aquí, también sin internet.
</Vacio>

<style>
  label { display: block; margin-top: 1rem; color: var(--suave); }
  input {
    display: block; width: 100%; max-width: 36rem; min-height: 3.25rem; margin: 0.375rem 0 2rem; padding: 0.5rem 1rem;
    font: inherit; font-size: 1.125rem; color: var(--tinta); background: var(--superficie);
    border: 2px solid var(--borde-fuerte); border-radius: 0.5rem;
  }
</style>
