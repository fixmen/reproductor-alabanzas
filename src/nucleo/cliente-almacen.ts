import type { Orden, Respuesta } from './almacen.worker.ts';

interface Espera { ok: (v: unknown) => void; mal: (e: Error) => void; avance?: (h: number, t: number) => void }

export class ClienteAlmacen {
  readonly #w: Worker;
  readonly #esperas = new Map<number, Espera>();
  #n = 0;

  constructor() {
    this.#w = new Worker(new URL('./almacen.worker.ts', import.meta.url), { type: 'module' });
    this.#w.addEventListener('message', (e: MessageEvent<Respuesta>) => {
      const m = e.data;
      const x = this.#esperas.get(m.id);
      if (!x) return;
      if ('avance' in m) { x.avance?.(...m.avance); return; }
      this.#esperas.delete(m.id);
      if ('error' in m) x.mal(new Error(m.error));
      else x.ok(m.valor);
    });
    this.#w.addEventListener('error', (e) => {
      for (const x of this.#esperas.values()) x.mal(new Error(e.message || 'El proceso de descargas falló'));
      this.#esperas.clear();
    });
  }

  pedir<T>(orden: Orden, avance?: (h: number, t: number) => void): Promise<T> {
    const id = ++this.#n;
    return new Promise<T>((ok, mal) => {
      this.#esperas.set(id, { ok: ok as (v: unknown) => void, mal, ...(avance ? { avance } : {}) });
      this.#w.postMessage({ id, orden });
    });
  }
}
