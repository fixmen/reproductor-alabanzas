<script lang="ts">
  import { tiempo } from '../estado/decidir.ts';
  import { reproductor } from '../estado/reproductor.svelte.ts';
  /** Mientras se arrastra, manda el dedo; se salta al soltar. */
  let arrastre = $state<number | undefined>();
  const valor = $derived(arrastre ?? reproductor.segundo);
</script>

<div class="avance">
  <span>{tiempo(valor)}</span>
  <input
    type="range" min="0" max={Math.max(1, Math.floor(reproductor.duracion))} step="1" value={Math.floor(valor)}
    aria-label="Posición en la pista" aria-valuetext={`${tiempo(valor)} de ${tiempo(reproductor.duracion)}`}
    style:--parte={`${reproductor.duracion ? (100 * valor) / reproductor.duracion : 0}%`}
    oninput={(e) => { arrastre = e.currentTarget.valueAsNumber; }}
    onchange={(e) => { const s = e.currentTarget.valueAsNumber; arrastre = undefined; void reproductor.buscar(s); }}
  />
  <span>{tiempo(reproductor.duracion)}</span>
</div>

<style>
  .avance { display: flex; align-items: center; gap: 0.75rem; font-variant-numeric: lining-nums tabular-nums; font-size: 1rem; color: var(--sobre-hondo-suave); }
  input { flex: 1; min-width: 0; height: 3rem; margin: 0; appearance: none; background: none; cursor: pointer; }
  input::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--voz-1) var(--parte), var(--voz-4) 0); }
  input::-moz-range-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--voz-1) var(--parte), var(--voz-4) 0); }
  input::-webkit-slider-thumb { appearance: none; width: 20px; height: 20px; margin-top: -7px; border-radius: 50%; background: var(--voz-1); }
  input::-moz-range-thumb { width: 20px; height: 20px; border: 0; border-radius: 50%; background: var(--voz-1); }
</style>
