import type { Orden, Respuesta } from './taller.worker.ts';

interface Espera { ok: (v: unknown) => void; mal: (e: Error) => void; avance?: (parte: number) => void }

class Taller {
  #w: Worker | undefined;
  readonly #esperas = new Map<number, Espera>();
  #n = 0;

  #trabajador(): Worker {
    if (this.#w) return this.#w;
    const w = (this.#w = new Worker(new URL('./taller.worker.ts', import.meta.url), { type: 'module' }));
    w.addEventListener('message', (e: MessageEvent<Respuesta>) => {
      const x = this.#esperas.get(e.data.id);
      if (!x) return;
      if ('avance' in e.data) { x.avance?.(e.data.avance); return; }
      this.#esperas.delete(e.data.id);
      if ('error' in e.data) x.mal(new Error(e.data.error));
      else x.ok(e.data.valor);
    });
    w.addEventListener('error', (e) => {
      for (const x of this.#esperas.values()) x.mal(new Error(e.message || 'El proceso de descargas falló'));
      this.#esperas.clear();
      this.#w = undefined; // La próxima orden arranca uno nuevo.
      w.terminate();
    });
    return w;
  }

  /** Lo arranca ya: si otra ventana actualiza la app, el archivo de este proceso dejaría de existir. */
  encender(): void { this.#trabajador(); }

  pedir<T>(orden: Orden, avance?: (parte: number) => void): Promise<T> {
    const id = ++this.#n;
    return new Promise<T>((ok, mal) => {
      this.#esperas.set(id, { ok: ok as (v: unknown) => void, mal, ...(avance ? { avance } : {}) });
      this.#trabajador().postMessage({ id, orden });
    });
  }
}
export const taller = new Taller();
