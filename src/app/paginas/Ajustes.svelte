<script lang="ts">
  import Instalar from '../componentes/Instalar.svelte';
  import { avisos } from '../estado/avisos.svelte.ts';
  import { biblioteca } from '../estado/biblioteca.svelte.ts';
  import { copia } from '../estado/copia.svelte.ts';
  import { dispositivo } from '../estado/dispositivo.svelte.ts';
  import { diagnostico } from '../estado/diagnostico.svelte.ts';
  import { tema, type Tema } from '../estado/tema.svelte.ts';

  const TEMAS: ReadonlyArray<[Tema, string]> = [['claro', 'Claro'], ['oscuro', 'Oscuro']];
  let resultado = $state('');
  let comprobando = $state(false);

  function guardarRespaldo(): void {
    const url = URL.createObjectURL(new Blob([biblioteca.respaldo()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `alabanzas-respaldo-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  async function restaurar(e: Event & { currentTarget: HTMLInputElement }): Promise<void> {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!f) return;
    try {
      if (f.size > 20e6) throw new Error('El archivo es demasiado grande');
      const r = await biblioteca.restaurar(await f.text());
      avisos.decir(`${r.favoritas} ${r.favoritas === 1 ? 'favorita' : 'favoritas'} y ${r.listas} ${r.listas === 1 ? 'lista' : 'listas'} añadidas.`);
    } catch (x) {
      avisos.decir(`${x instanceof Error ? x.message : 'No se pudo leer el archivo'}.`);
    }
  }

  async function comprobar(): Promise<void> {
    comprobando = true;
    resultado = '';
    try {
      const r = await copia.comprobar();
      resultado = r.malos.length > 0
        ? `${r.malos.length} de ${r.total} archivos están dañados y no se pudieron reparar. Conéctate a internet y vuelve a comprobar.`
        : r.reparados > 0
          ? `Se repararon ${r.reparados} de ${r.total} archivos. Todo está bien.`
          : `Los ${r.total} archivos están intactos. Versión ${r.version}.`;
    } catch (e) {
      resultado = e instanceof Error ? `${e.message}.` : 'No se pudo comprobar.';
    } finally {
      comprobando = false;
    }
  }
</script>

<h1 tabindex="-1">Ajustes</h1>

<section>
  <fieldset>
    <legend>Aspecto</legend>
    <div class="temas">
      {#each TEMAS as [id, nombre] (id)}
        <label><input type="radio" name="tema" value={id} checked={tema.actual === id} onchange={() => tema.cambiar(id)} />{nombre}</label>
      {/each}
    </div>
  </fieldset>
</section>

<section>
  <h2>Instalar</h2>
  <Instalar />
</section>

<section>
  <h2>Comprobar la app</h2>
  <p>Compara cada archivo guardado con su hash, para confirmar que nada se dañó ni fue alterado.</p>
  <button type="button" onclick={comprobar} disabled={comprobando}>{comprobando ? 'Comprobando…' : 'Comprobar ahora'}</button>
  <p role="status" class="resultado">{resultado}</p>
</section>

<section>
  <h2>Comprobar la música</h2>
  <p>Vuelve a calcular el hash de cada pista guardada. Las dañadas se descargan otra vez.</p>
  <button type="button" onclick={() => diagnostico.verificarTodo()} disabled={!!diagnostico.avance || biblioteca.guardadas.size === 0}>
    {diagnostico.avance ? `Comprobando ${diagnostico.avance.hechas} de ${diagnostico.avance.total}…` : 'Comprobar pistas'}
  </button>
  <p role="status" class="resultado">{diagnostico.resultado}</p>
</section>

<section>
  <h2>Respaldo</h2>
  <p>Guarda tus favoritas y listas en un archivo, para pasarlas a otro dispositivo. No incluye el audio.</p>
  <div class="temas">
    <button type="button" onclick={guardarRespaldo}>Guardar respaldo</button>
    <label class="archivo">Restaurar respaldo<input type="file" accept=".txt,.json,text/plain,application/json" onchange={restaurar} /></label>
  </div>
</section>

<section>
  <h2>Almacenamiento</h2>
  <p>
    {#if dispositivo.permanente}El navegador se comprometió a no borrar lo que descargues.
    {:else}El navegador podría borrar lo descargado si el dispositivo se queda sin espacio. Instalar la app lo hace menos probable.{/if}
  </p>
</section>

<section>
  <h2>Prueba de audio</h2>
  <p>Revisa si este teléfono sigue tocando con la pantalla bloqueada.</p>
  <a class="boton" href="/prueba/">Abrir la prueba</a>
</section>

<style>
  section { padding: 1.25rem 0; border-bottom: 1px solid var(--linea); max-width: 40rem; }
  section:last-child { border: 0; }
  h2, legend { font-size: 1.1875rem; font-weight: 700; padding: 0; }
  p { margin: 0.25rem 0 0.75rem; color: var(--suave); }
  .resultado { color: var(--tinta); margin: 0.75rem 0 0; min-height: 1.5em; }
  fieldset { border: 0; margin: 0; padding: 0; }
  .temas { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.5rem; }
  label {
    display: flex; align-items: center; gap: 0.5rem; min-height: 3rem; padding: 0 1.125rem; cursor: pointer;
    border: 2px solid var(--borde-fuerte); border-radius: 0.5rem; font-weight: 500;
  }
  label:has(:checked) { background: var(--accion); color: var(--sobre-accion); border-color: var(--accion); }
  .archivo { position: relative; color: var(--accion); border-color: var(--accion); font-weight: 700; }
  .archivo input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
  .archivo:focus-within { outline: 3px solid var(--voz-2); outline-offset: 2px; }
  input { accent-color: var(--voz-1); width: 1.125rem; height: 1.125rem; margin: 0; }
</style>
