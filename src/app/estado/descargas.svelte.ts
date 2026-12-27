import { ORIGEN } from '../config.ts';
import { base, type EstadoPedido, type Pedido, type Pista } from '../datos/base.ts';
import { taller } from '../datos/taller.ts';
import type { Descargado } from '../datos/taller.worker.ts';
import { avisos } from './avisos.svelte.ts';
import { biblioteca } from './biblioteca.svelte.ts';

/** Espacio que siempre se deja libre en el dispositivo. */
export const MARGEN = 200e6;
const canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('alabanzas-descargas') : undefined;

export const EXPLICACION: Record<EstadoPedido, string> = {
  espera: 'En espera',
  pausada: 'En pausa',
  danada: 'Llegó dañada tres veces. No se guardó.',
  sin_espacio: 'No queda espacio en el dispositivo.',
  rechazada: 'El servidor no la entregó.',
};

class Descargas {
  pedidos = $state.raw<ReadonlyMap<string, Pedido>>(new Map());
  /** Parte descargada (0 a 1) de las que están bajando ahora. */
  avance = $state<Record<string, number>>({});
  sinRed = $state(false);
  /** Lo pone el reproductor, para tocar en cuanto llegue lo que se pidió. */
  alLlegar: ((id: string) => void) | undefined;
  #enCurso = new Set<string>();
  #duena = false;
  #orden = 0;
  #reintento: ReturnType<typeof setTimeout> | undefined;

  bajando = $derived([...this.pedidos.values()].filter((p) => p.estado === 'espera'));
  detenidas = $derived([...this.pedidos.values()].filter((p) => p.estado !== 'espera'));

  async iniciar(): Promise<void> {
    await this.#leer();
    canal?.addEventListener('message', () => void this.#leer().then(() => this.#seguir()));
    addEventListener('online', () => { this.sinRed = false; this.#seguir(); });
    // Con dos ventanas abiertas, solo una descarga; si se cierra, la otra toma el relevo.
    const trabajar = (): Promise<never> => { this.#duena = true; this.#seguir(); return new Promise(() => {}); };
    if (navigator.locks) void navigator.locks.request('alabanzas-descargas', trabajar);
    else void trabajar();
  }

  async #leer(): Promise<void> {
    const todos = await (await base()).getAll('pedidos');
    this.pedidos = new Map(todos.sort((a, b) => a.orden - b.orden).map((p) => [p.id, p]));
    this.#orden = Math.max(this.#orden, ...todos.map((p) => p.orden), 0);
  }

  async #poner(ps: readonly Pedido[]): Promise<void> {
    const tx = (await base()).transaction('pedidos', 'readwrite');
    await Promise.all([...ps.map((p) => tx.store.put(p, p.id)), tx.done]);
    await this.#leer();
    canal?.postMessage('cambio');
  }
  async #quitar(id: string): Promise<void> {
    await (await base()).delete('pedidos', id);
    await this.#leer();
    canal?.postMessage('cambio');
  }

  necesita(p: Pista): boolean {
    return p.origen === 'catalogo' && biblioteca.guardadas.get(p.id)?.medio.sha256 !== p.ficha.sha256;
  }

  /** Pide pistas. «antes» las pone delante de todas: alguien quiere oírlas ya. */
  async pedir(pistas: readonly Pista[], antes = false): Promise<number> {
    const faltan = pistas.filter((p) => this.necesita(p) && (antes || this.pedidos.get(p.id)?.estado !== 'espera'));
    if (faltan.length === 0) return 0;
    if (!antes) await navigator.storage.persist?.().catch(() => false);
    const primero = Math.min(0, ...[...this.pedidos.values()].map((p) => p.orden)) - faltan.length;
    await this.#poner(faltan.map((p, i) => ({ id: p.id, estado: 'espera', orden: antes ? primero + i : ++this.#orden })));
    this.#seguir();
    return faltan.length;
  }

  async pausar(id?: string): Promise<void> {
    const ps = [...this.pedidos.values()].filter((p) => p.estado === 'espera' && (!id || p.id === id));
    await this.#poner(ps.map((p) => ({ ...p, estado: 'pausada' })));
    for (const p of ps) this.#cortar(p.id);
  }
  async continuar(id?: string): Promise<void> {
    await this.#poner([...this.pedidos.values()].filter((p) => p.estado !== 'espera' && (!id || p.id === id)).map((p) => ({ ...p, estado: 'espera' })));
    this.sinRed = false;
    this.#seguir();
  }
  async cancelar(id: string): Promise<void> {
    await this.#quitar(id);
    this.#cortar(id);
    const p = biblioteca.pistas.get(id);
    if (p && this.necesita(p)) await taller.pedir({ tipo: 'borrar', sha256: p.ficha.sha256 }).catch(() => {});
  }
  #cortar(id: string): void {
    const p = biblioteca.pistas.get(id);
    if (p) void taller.pedir({ tipo: 'pausar', sha256: p.ficha.sha256 });
  }

  #seguir(): void {
    if (!this.#duena || this.sinRed) return;
    const maximo = matchMedia('(min-width: 1024px)').matches ? 4 : 2;
    for (const p of this.bajando) {
      if (this.#enCurso.size >= maximo) return;
      if (!this.#enCurso.has(p.id)) void this.#bajar(p);
    }
  }

  async #bajar(pedido: Pedido): Promise<void> {
    const { id } = pedido;
    const pista = biblioteca.pistas.get(id);
    if (!pista || !this.necesita(pista)) { await this.#quitar(id); this.#seguir(); return; }
    this.#enCurso.add(id);
    this.avance[id] ??= 0;
    let estado: EstadoPedido | 'lista' | 'sin_red';
    try {
      const e = await navigator.storage.estimate();
      if (e.quota !== undefined && e.quota - (e.usage ?? 0) < pista.ficha.tamano + MARGEN) estado = 'sin_espacio';
      else {
        const r = await taller.pedir<Descargado>(
          { tipo: 'descargar', url: `${ORIGEN}/a/${pista.ficha.sha256}.mp3`, ficha: pista.ficha },
          (parte) => { this.avance[id] = parte; },
        );
        estado = r.estado;
        if ('medio' in r) {
          await biblioteca.guardar({ pista, medio: r.medio, verificada: Date.now(), agregada: Date.now() });
          this.alLlegar?.(id);
        }
      }
    } catch (x) {
      console.warn('Descarga:', x);
      estado = 'danada';
    }
    this.#enCurso.delete(id);
    delete this.avance[id];
    const actual = this.pedidos.get(id);
    if (estado === 'lista') await this.#quitar(id);
    else if (estado === 'sin_red') {
      this.sinRed = true;
      clearTimeout(this.#reintento);
      this.#reintento = setTimeout(() => { this.sinRed = false; this.#seguir(); }, 30_000);
    } else if (estado !== 'pausada' && actual?.estado === 'espera') {
      if (estado === 'sin_espacio') {
        await this.#poner(this.bajando.map((p) => ({ ...p, estado: 'sin_espacio' as const })));
        avisos.decir('No queda espacio. Lo ya descargado se conserva.');
      } else await this.#poner([{ ...actual, estado }]);
    }
    this.#seguir();
  }
}
export const descargas = new Descargas();
