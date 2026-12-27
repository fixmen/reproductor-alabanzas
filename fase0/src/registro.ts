import type { Evento } from './veredicto.ts';

const CLAVE = 'fase0-registro';
const MAXIMO = 600;

type SinSello<E> = E extends unknown ? Omit<E, 't' | 'oculto'> : never;

/** Escribe cada evento al momento: el sistema puede cerrar la app sin avisar. */
export class Registro {
  #ev: Evento[];
  alCambiar: (() => void) | undefined;

  constructor() {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
      this.#ev = Array.isArray(v) ? (v as Evento[]) : [];
    } catch {
      this.#ev = [];
    }
  }
  get eventos(): readonly Evento[] { return this.#ev; }

  anotar(e: SinSello<Evento>): void {
    this.#ev.push({ t: Date.now(), oculto: document.visibilityState === 'hidden', ...e } as Evento);
    if (this.#ev.length > MAXIMO) this.#ev = this.#ev.slice(-MAXIMO);
    this.#guardar();
    this.alCambiar?.();
  }
  borrar(): void {
    this.#ev = [];
    this.#guardar();
    this.alCambiar?.();
  }
  #guardar(): void {
    try { localStorage.setItem(CLAVE, JSON.stringify(this.#ev)); } catch { /* sin espacio: queda en memoria */ }
  }
}
