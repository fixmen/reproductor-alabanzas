import type { Pista } from '../datos/base.ts';
import { biblioteca } from './biblioteca.svelte.ts';
import { ordenar, tramo, type Campo } from './ordenar.ts';

/** El orden elegido vale para todas las listas largas, no para las que ordenó el usuario. */
class Orden {
  campo = $state<Campo>('titulo');
  alReves = $state(false);
  aplicar(pistas: readonly Pista[]): Pista[] { return ordenar(pistas, this.campo, this.alReves, biblioteca.guardadas); }
  /** Tocar la columna ya elegida la invierte. */
  elegir(c: Campo): void { this.alReves = c === this.campo && !this.alReves; this.campo = c; }
}
export const orden = new Orden();

/** Varias pistas a la vez. */
class Seleccion {
  activa = $state(false);
  ids = $state.raw<ReadonlySet<string>>(new Set());
  #ancla: string | undefined;

  alternar(id: string): void {
    const s = new Set(this.ids);
    if (!s.delete(id)) s.add(id);
    this.ids = s;
    this.#ancla = id;
    this.activa = true;
  }
  hasta(id: string, visibles: readonly string[]): void {
    this.ids = new Set([...this.ids, ...tramo(visibles, this.#ancla, id)]);
    this.#ancla ??= id;
    this.activa = true;
  }
  todas(visibles: readonly string[]): void {
    this.ids = this.ids.size === visibles.length ? new Set() : new Set(visibles);
    this.activa = true;
  }
  terminar(): void { this.activa = false; this.ids = new Set(); this.#ancla = undefined; }
}
export const seleccion = new Seleccion();
