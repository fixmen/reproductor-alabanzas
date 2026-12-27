import type { Evento } from './veredicto.ts';

const PREFIJO = 'fase0:';
const MAXIMO = 600;

type SinSello<E> = E extends unknown ? Omit<E, 't' | 'oculto'> : never;

/**
 * Escribe cada evento al momento: el sistema puede cerrar la app sin avisar.
 * Cada uno va en su propia clave, porque la app instalada y la pestaña del navegador
 * comparten este almacén: con una lista única, dos ventanas a la vez se borrarían lo anotado.
 */
export class Registro {
  #ev: Evento[] = [];
  #n = 0;
  readonly #ventana = crypto.randomUUID().slice(0, 8);
  alCambiar: (() => void) | undefined;

  constructor() {
    localStorage.removeItem('fase0-registro'); // Formato anterior.
    this.#leer();
    addEventListener('storage', (e) => {
      if (e.key !== null && !e.key.startsWith(PREFIJO)) return;
      this.#leer();
      this.alCambiar?.();
    });
  }
  get eventos(): readonly Evento[] { return this.#ev; }

  #claves(): string[] {
    return Object.keys(localStorage).filter((k) => k.startsWith(PREFIJO)).sort();
  }
  #leer(): void {
    this.#ev = this.#claves().flatMap((k) => {
      try { return [JSON.parse(localStorage.getItem(k)!) as Evento]; } catch { return []; }
    });
  }

  anotar(e: SinSello<Evento>): void {
    const t = Date.now();
    const evento = { t, oculto: document.visibilityState === 'hidden', ...e } as Evento;
    try {
      const claves = this.#claves();
      for (const k of claves.slice(0, Math.max(0, claves.length + 1 - MAXIMO))) localStorage.removeItem(k);
      localStorage.setItem(`${PREFIJO}${t}:${String(this.#n++).padStart(6, '0')}:${this.#ventana}`, JSON.stringify(evento));
      this.#leer();
    } catch {
      this.#ev.push(evento); // Sin espacio: queda en memoria.
    }
    this.alCambiar?.();
  }
  borrar(): void {
    for (const k of this.#claves()) localStorage.removeItem(k);
    this.#ev = [];
    this.alCambiar?.();
  }
}
