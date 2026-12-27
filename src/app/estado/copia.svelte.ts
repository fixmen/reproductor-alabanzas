import { AUSENCIA, conviene } from './decidir.ts';

const ESPERAS = [2000, 10_000, 30_000, 60_000];
const MARCA = 'recarga-por-version';

export interface Comprobacion { version: string; total: number; reparados: number; malos: string[] }

/** La copia de la app guardada en el dispositivo, y cómo pasa a la versión nueva. */
class Copia {
  estado = $state<'guardando' | 'guardada' | 'fallida' | 'imposible'>('guardando');
  actualizando = $state(false);
  hayNueva = $state(false);
  /** Lo pondrá el reproductor: nunca se actualiza a mitad de una alabanza. */
  sonando = false;
  #registro: ServiceWorkerRegistration | undefined;
  #apertura = performance.now();
  #tocoAlgo = false;
  #ocultaDesde = 0;

  iniciar(): void {
    if (!('serviceWorker' in navigator)) { this.estado = 'imposible'; return; }
    if (navigator.serviceWorker.controller) this.estado = 'guardada';
    addEventListener('pointerdown', () => { this.#tocoAlgo = true; }, { capture: true, passive: true });
    addEventListener('keydown', () => { this.#tocoAlgo = true; }, { capture: true });
    addEventListener('online', () => { if (this.estado === 'fallida') void this.#registrar(); });
    document.addEventListener('visibilitychange', () => this.#alVolver());
    void this.#registrar();
  }

  async #registrar(): Promise<void> {
    for (let i = 0; ; i++) {
      try {
        const r = (this.#registro = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }));
        r.addEventListener('updatefound', () => this.#seguir(r.installing));
        if (r.waiting && navigator.serviceWorker.controller) this.#nueva(r.waiting);
        await this.#esperarInstalada(r);
        this.estado = 'guardada';
        return;
      } catch {
        this.estado = navigator.serviceWorker.controller ? 'guardada' : 'fallida';
        const espera = ESPERAS[i];
        if (espera === undefined) return;
        await new Promise((ok) => setTimeout(ok, espera));
      }
    }
  }

  #esperarInstalada(r: ServiceWorkerRegistration): Promise<void> {
    if (r.active) return Promise.resolve();
    const w = r.installing ?? r.waiting;
    if (!w) return Promise.reject(new Error('No se pudo iniciar'));
    return new Promise((ok, mal) => {
      const mirar = (): void => {
        if (w.state === 'activated') ok();
        else if (w.state === 'redundant') mal(new Error('La copia llegó incompleta o alterada'));
      };
      w.addEventListener('statechange', mirar);
      mirar();
    });
  }

  #seguir(w: ServiceWorker | null): void {
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) this.#nueva(w);
    });
  }

  #nueva(w: ServiceWorker): void {
    this.hayNueva = true;
    if (conviene({ msDesdeApertura: performance.now() - this.#apertura, sonando: this.sonando, tocoAlgo: this.#tocoAlgo })) this.#aplicar(w);
  }

  #aplicar(w: ServiceWorker): void {
    // Freno: si ya se recargó por esto hace un momento, no entra en un bucle.
    const ultima = Number(sessionStorage.getItem(MARCA) ?? 0);
    if (this.actualizando || Date.now() - ultima < 15_000) return;
    this.actualizando = true;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      sessionStorage.setItem(MARCA, String(Date.now()));
      location.reload();
    }, { once: true });
    w.postMessage('activar');
    setTimeout(() => { this.actualizando = false; }, 10_000);
  }

  /** En el celular la app se queda abierta días: volver tras un buen rato cuenta como abrirla. */
  #alVolver(): void {
    if (document.visibilityState === 'hidden') { this.#ocultaDesde = Date.now(); return; }
    if (!this.#ocultaDesde || Date.now() - this.#ocultaDesde < AUSENCIA) return;
    this.#apertura = performance.now();
    this.#tocoAlgo = false;
    const r = this.#registro;
    if (r?.waiting) this.#nueva(r.waiting);
    else void r?.update().catch(() => { /* sin internet: se intentará en otra ocasión */ });
  }

  /** Recalcula el hash de cada archivo de la app guardado y repara los que fallen. */
  comprobar(): Promise<Comprobacion> {
    const w = navigator.serviceWorker?.controller;
    if (!w) return Promise.reject(new Error('La app todavía no está guardada en este dispositivo'));
    return new Promise((ok, mal) => {
      const canal = new MessageChannel();
      const t = setTimeout(() => mal(new Error('La comprobación tardó demasiado')), 20_000);
      canal.port1.onmessage = (e: MessageEvent<Comprobacion>) => { clearTimeout(t); ok(e.data); };
      w.postMessage('comprobar', [canal.port2]);
    });
  }
}
export const copia = new Copia();
