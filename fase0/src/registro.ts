import type { Evento } from './veredicto.ts';

const CLAVE = 'fase0-registro';
const MAXIMO = 600;

type SinSello<E> = E extends unknown ? Omit<E, 't' | 'oculto'> : never;

/** Escribe cada evento al momento: el sistema puede cerrar la app sin avisar. */
export class Registro {
  #ev: Evento[];
  #guarda = true;
  alCambiar: (() => void) | undefined;

  constructor() {
    this.#ev = this.#leer();
    // La app instalada y la pestaña del navegador comparten este registro.
    addEventListener('storage', (e) => {
      if (e.key !== CLAVE && e.key !== null) return;
      this.#ev = this.#leer();
      this.alCambiar?.();
    });
  }
  #leer(): Evento[] {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '[]');
      return Array.isArray(v) ? (v as Evento[]) : [];
    } catch {
      return [];
    }
  }
  get eventos(): readonly Evento[] { return this.#ev; }

  anotar(e: SinSello<Evento>): void {
    // Se relee antes de escribir, para no borrar lo que anotó la otra ventana.
    if (this.#guarda) this.#ev = this.#leer();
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
    try { localStorage.setItem(CLAVE, JSON.stringify(this.#ev)); } catch { this.#guarda = false; /* sin espacio: queda en memoria */ }
  }
}
