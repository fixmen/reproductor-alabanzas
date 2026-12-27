/**
 * Un solo elemento de audio y tres formas de pasar a la pista siguiente:
 *  - cambio: al terminar una, se carga la otra (lo normal).
 *  - anticipado: se cambia un instante antes del final, sin que el audio llegue a parar.
 *  - continuo: todas las pistas unidas en un solo audio; no hay cambio que el sistema pueda frenar.
 */
import type { PistaGuardada } from '../../src/nucleo/progreso-idb.ts';
import { archivoGuardado } from '../../src/nucleo/opfs.ts';
import type { Registro } from './registro.ts';
import type { Metodo } from './veredicto.ts';

const ANTICIPO = 0.4;
const YA_SUENA = 0.5;
/** Una pausa sin que nadie la pida, justo al cambiar de pista, se intenta remediar. */
const VENTANA_CAMBIO = 2000;
const MAX_REINTENTOS = 3;

export class Reproductor {
  readonly #a: HTMLAudioElement;
  readonly #registro: Registro;
  #pistas: readonly PistaGuardada[] = [];
  #urls: string[] = [];
  #inicios: number[] = [];
  #metodo: Metodo = 'cambio';
  #i = 0;
  #confirmada = -1;
  #activo = false;
  #intento = 0;
  #pausaPedida = false;
  #cambioEn = 0;
  #reintentos = 0;
  readonly #canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('fase0-reproductor') : undefined;
  alCambiar: (() => void) | undefined;

  constructor(audio: HTMLAudioElement, registro: Registro) {
    this.#a = audio;
    this.#registro = registro;
    audio.addEventListener('timeupdate', () => this.#avance());
    audio.addEventListener('ended', () => this.#alTerminar());
    audio.addEventListener('error', () => {
      if (this.#activo) registro.anotar({ tipo: 'error', texto: `Audio ${audio.error?.code ?? '?'}: ${audio.error?.message ?? ''}`.trim() });
      this.alCambiar?.();
    });
    audio.addEventListener('pause', () => {
      if (this.#activo && !audio.ended && !audio.error) this.#alPausar();
      this.#estadoSistema();
    });
    audio.addEventListener('playing', () => {
      if (this.#activo && this.#confirmada === this.#i) registro.anotar({ tipo: 'reanuda' });
      this.#estadoSistema();
    });
    this.#mandos();
    // Si se abre a la vez en la app y en el navegador, solo suena la última que se puso.
    this.#canal?.addEventListener('message', () => {
      if (!this.#activo) return;
      registro.anotar({ tipo: 'nota', texto: 'se detuvo: empezó a sonar en otra ventana' });
      this.detener();
    });
  }

  get activo(): boolean { return this.#activo; }
  get sonando(): boolean { return this.#activo && !this.#a.paused; }
  get actual(): PistaGuardada | undefined { return this.#activo ? this.#pistas[this.#i] : undefined; }
  get posicion(): number { return this.#i; }

  /** Deja las direcciones listas ANTES del toque, para poder llamar a play() sin esperas. */
  async preparar(pistas: readonly PistaGuardada[], metodo: Metodo): Promise<void> {
    const intento = ++this.#intento;
    this.detener();
    const archivos = await Promise.all(pistas.map((p) => archivoGuardado(p.ficha.sha256)));
    if (intento !== this.#intento) return;
    this.#soltar();
    this.#pistas = pistas;
    this.#metodo = metodo;
    if (metodo === 'continuo') {
      // El Blob apunta a los archivos en disco: no los copia a la memoria.
      const partes = archivos.map((f, i) => f.slice(pistas[i]!.inicio, pistas[i]!.fin));
      this.#urls = [URL.createObjectURL(new Blob(partes, { type: 'audio/mpeg' }))];
      let s = 0;
      this.#inicios = pistas.map((p) => { const x = s; s += p.duracion; return x; });
    } else {
      this.#urls = archivos.map((f) => URL.createObjectURL(f.slice(0, f.size, 'audio/mpeg')));
      this.#inicios = pistas.map(() => 0);
    }
  }

  empezar(): void {
    if (this.#pistas.length === 0) return;
    this.#canal?.postMessage('suena aquí');
    this.#activo = true;
    this.#registro.anotar({ tipo: 'inicio', metodo: this.#metodo, pistas: this.#pistas.length });
    this.#ir(0);
  }

  alternar(): void {
    if (!this.#activo) this.empezar();
    else if (this.#a.paused) this.#tocar();
    else this.#pausar();
  }

  #pausar(): void {
    this.#pausaPedida = true;
    this.#a.pause();
  }

  #alPausar(): void {
    const quien = this.#pausaPedida ? 'usuario' : 'sistema';
    this.#pausaPedida = false;
    this.#registro.anotar({ tipo: 'pausa', quien });
    if (quien === 'usuario') return;
    const desde = Date.now() - this.#cambioEn;
    this.#registro.anotar({ tipo: 'nota', texto: `parada a ${this.#a.currentTime.toFixed(1)} s, ${desde} ms tras el cambio, datos ${this.#a.readyState}, red ${this.#a.networkState}` });
    // Lejos de un cambio puede ser una llamada o unos audífonos desconectados: ahí NO se reanuda.
    if (this.#confirmada === this.#i || desde > VENTANA_CAMBIO || this.#reintentos >= MAX_REINTENTOS) return;
    const n = ++this.#reintentos;
    const intento = this.#intento;
    setTimeout(() => {
      if (!this.#activo || intento !== this.#intento || !this.#a.paused) return;
      this.#registro.anotar({ tipo: 'nota', texto: `reintento ${n}` });
      this.#tocar();
    }, 250 * n);
  }

  detener(): void {
    if (!this.#activo) return;
    this.#activo = false;
    this.#registro.anotar({ tipo: 'fin', motivo: 'detenida' });
    this.#cerrar();
  }

  #cerrar(): void {
    this.#a.pause();
    this.#a.removeAttribute('src');
    this.#a.load();
    this.#estadoSistema();
    this.alCambiar?.();
  }

  #soltar(): void {
    for (const u of this.#urls) URL.revokeObjectURL(u);
    this.#urls = [];
  }

  #ir(i: number): void {
    this.#i = i;
    this.#confirmada = -1;
    this.#cambioEn = Date.now();
    this.#reintentos = 0;
    this.#registro.anotar({ tipo: 'cambia', pista: i });
    this.#metadatos();
    if (this.#metodo === 'continuo') {
      const url = this.#urls[0]!;
      if (this.#a.src !== url) this.#a.src = url;
      this.#a.currentTime = this.#inicios[i]!;
    } else {
      // Se asigna siempre de nuevo: evita el fallo 295518 de iOS al reabrir la app.
      this.#a.src = this.#urls[i]!;
    }
    this.#tocar();
    this.alCambiar?.();
  }

  #tocar(): void {
    this.#a.play().catch((e: unknown) => {
      const x = e as DOMException;
      if (x.name === 'AbortError') { // Otra carga la reemplazó, o algo la pausó: se anota, no es un error.
        this.#registro.anotar({ tipo: 'nota', texto: `play() interrumpido: ${x.message}` });
        return;
      }
      this.#registro.anotar({ tipo: 'error', texto: `play() ${x.name}: ${x.message}` });
    });
  }

  #avance(): void {
    if (!this.#activo) return;
    const t = this.#a.currentTime;
    if (this.#metodo === 'continuo') {
      const i = this.#inicios.findLastIndex((x) => t >= x);
      if (i > this.#i) {
        this.#i = i;
        this.#confirmada = -1;
        this.#registro.anotar({ tipo: 'cambia', pista: i });
        this.#metadatos();
        this.alCambiar?.();
      }
    }
    const dentro = t - (this.#inicios[this.#i] ?? 0);
    if (this.#confirmada !== this.#i && dentro >= YA_SUENA && !this.#a.paused) {
      this.#confirmada = this.#i;
      this.#registro.anotar({ tipo: 'suena', pista: this.#i, duracion: this.#pistas[this.#i]!.duracion });
      this.#ubicacion();
      this.alCambiar?.();
    }
    if (
      this.#metodo === 'anticipado' && this.#i + 1 < this.#pistas.length &&
      this.#a.duration > 0 && this.#a.duration - t < ANTICIPO
    ) this.#ir(this.#i + 1);
  }

  #alTerminar(): void {
    if (!this.#activo) return;
    if (this.#metodo !== 'continuo' && this.#i + 1 < this.#pistas.length) { this.#ir(this.#i + 1); return; }
    this.#activo = false;
    this.#registro.anotar({ tipo: 'fin', motivo: 'completa' });
    this.#cerrar();
  }

  #mandos(): void {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const al = (accion: MediaSessionAction, nombre: string, hacer: () => void): void => {
      try {
        ms.setActionHandler(accion, () => {
          if (!this.#activo) return;
          this.#registro.anotar({ tipo: 'mando', accion: nombre });
          hacer();
        });
      } catch { /* mando que este navegador no conoce */ }
    };
    al('play', 'reproducir', () => this.#tocar());
    al('pause', 'pausar', () => this.#pausar());
    al('nexttrack', 'siguiente', () => { if (this.#i + 1 < this.#pistas.length) this.#ir(this.#i + 1); });
    al('previoustrack', 'anterior', () => this.#ir(Math.max(0, this.#i - 1)));
  }

  #metadatos(): void {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: this.#pistas[this.#i]!.titulo,
      artist: `Pista ${this.#i + 1} de ${this.#pistas.length}`,
      album: 'Prueba de audio',
      artwork: [{ src: '/iconos/icono-512.png', sizes: '512x512', type: 'image/png' }],
    });
  }

  #estadoSistema(): void {
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = !this.#activo ? 'none' : this.#a.paused ? 'paused' : 'playing';
    }
    this.alCambiar?.();
  }

  #ubicacion(): void {
    try {
      const d = this.#pistas[this.#i]!.duracion;
      const p = Math.min(d, Math.max(0, this.#a.currentTime - this.#inicios[this.#i]!));
      navigator.mediaSession.setPositionState({ duration: d, position: p, playbackRate: 1 });
    } catch { /* opcional */ }
  }
}
