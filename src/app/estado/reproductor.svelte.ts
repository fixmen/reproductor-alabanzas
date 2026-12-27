import { planear, ubicar, type Medio, type Repetir, type Tramo } from '../../nucleo/cinta.ts';
import * as C from '../../nucleo/cola.ts';
import { base, type Pista, type Sesion } from '../datos/base.ts';
import { avisos } from './avisos.svelte.ts';
import { biblioteca } from './biblioteca.svelte.ts';
import { copia } from './copia.svelte.ts';
import { descargas } from './descargas.svelte.ts';

/** Una pausa que nadie pidió, justo al empezar una cinta, se intenta remediar. */
const VENTANA_INICIO = 2000;
const MAX_REINTENTOS = 3;
/** Con esto ya cuenta como escuchada. */
const ESCUCHADA = 10;
/** Pistas siguientes que se van bajando mientras suena una. */
const ADELANTO = 2;
export const VELOCIDADES = [0.75, 1, 1.25, 1.5] as const;

class Reproductor {
  cola = $state.raw<C.Cola>(C.VACIA);
  sonando = $state(false);
  segundo = $state(0);
  repetir = $state<Repetir>('no');
  aleatorio = $state(false);
  velocidad = $state(1);
  /** Hora a la que se detendrá, o «pista» para parar al terminar la actual. */
  temporizador = $state<number | 'pista' | undefined>();
  /** Pista que se pidió y aún se está bajando. */
  esperando = $state<string | undefined>();

  id = $derived(this.cola.ids[this.cola.indice]);
  pista = $derived(this.id === undefined ? undefined : biblioteca.pistas.get(this.id));
  duracion = $derived(this.pista ? (biblioteca.guardadas.get(this.pista.id)?.medio.duracion ?? this.pista.duracion) : 0);

  readonly #a = new Audio();
  #tramos: Tramo[] = [];
  /** La cola tal como estaba al cortar la cinta. */
  #idsCinta: readonly string[] = [];
  #tramo = 0;
  #url = '';
  #archivos = new Map<string, File>();
  #orden: readonly string[] | undefined;
  #vieja = false;
  #pausaPedida = false;
  #cargadaEn = 0;
  #reintentos = 0;
  #turno = 0;
  #contada = '';
  #guardadoEn = 0;
  readonly #canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('alabanzas-suena') : undefined;

  iniciar(): void {
    const a = this.#a;
    a.preload = 'auto';
    try { (navigator as { audioSession?: { type: string } }).audioSession!.type = 'playback'; } catch { /* solo en iOS */ }
    a.addEventListener('timeupdate', () => this.#avance());
    a.addEventListener('ended', () => this.#alAcabarCinta());
    a.addEventListener('playing', () => this.#estado(true));
    a.addEventListener('pause', () => { if (!a.ended) this.#alPausar(); });
    a.addEventListener('error', () => { if (a.src) this.#alFallar(); });
    // Si se abre en la app y en el navegador, solo suena la última que se puso.
    this.#canal?.addEventListener('message', () => { if (this.sonando) this.pausar(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') return;
      // La cinta se pone al día antes de apagar la pantalla: después no conviene cambiar de audio.
      if (this.#vieja && this.sonando) void this.#cargar(this.cola.indice, this.segundo, true);
      void this.#guardar();
    });
    addEventListener('pagehide', () => void this.#guardar());
    this.#mandos();
  }

  async restaurar(): Promise<void> {
    const s = (await (await base()).get('varios', 'sesion')) as Sesion | undefined;
    if (!s || this.cola.ids.length > 0) return;
    const c = C.depurar({ ids: s.ids, indice: s.indice }, (id) => biblioteca.pistas.has(id));
    if (c.ids.length === 0) return;
    this.cola = c;
    this.repetir = s.repetir;
    this.velocidad = s.velocidad;
    this.segundo = c.ids[c.indice] === s.ids[s.indice] ? s.segundo : 0;
    this.#metadatos();
  }

  // ————— Órdenes —————

  async tocar(ids: readonly string[], indice = 0): Promise<void> {
    if (ids.length === 0) return;
    this.#orden = undefined;
    this.aleatorio = false;
    this.cola = { ids: [...ids], indice };
    await this.saltar(indice);
  }
  async tocarMezcladas(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    this.#orden = [...ids];
    this.aleatorio = true;
    this.cola = C.mezclar({ ids: [...ids], indice: Math.floor(Math.random() * ids.length) });
    await this.saltar(0);
  }

  async saltar(indice: number, segundo = 0): Promise<void> {
    const id = this.cola.ids[indice];
    if (id === undefined) return;
    this.cola = { ids: this.cola.ids, indice };
    this.segundo = segundo;
    this.#metadatos();
    if (biblioteca.guardadas.has(id)) {
      this.esperando = undefined;
      await this.#cargar(indice, segundo, true);
      return;
    }
    // No está en el dispositivo: se baja, se comprueba y suena.
    this.#a.pause();
    this.#pausaPedida = false;
    const p = biblioteca.pistas.get(id);
    if (!p || !navigator.onLine) {
      avisos.decir(p ? `«${p.titulo}» no está descargada y no hay internet.` : 'Esa pista ya no existe.');
      const otra = C.siguiente(this.cola, 'no', (x) => biblioteca.guardadas.has(x));
      if (otra !== -1) await this.saltar(otra);
      return;
    }
    this.esperando = id;
    await descargas.pedir([p], true);
  }

  /** Lo llama la biblioteca cuando una descarga termina. */
  async alLlegar(id: string): Promise<void> {
    if (this.esperando === id && this.id === id) {
      this.esperando = undefined;
      await this.#cargar(this.cola.indice, this.segundo, true);
    } else if (this.cola.ids.includes(id)) this.#vieja = true;
  }

  alternar(): void {
    if (this.sonando) this.pausar();
    else if (this.#tramos.length > 0 && this.#a.src) this.#tocar();
    else if (this.id !== undefined) void this.saltar(this.cola.indice, this.segundo);
  }
  pausar(): void {
    this.#pausaPedida = true;
    this.#a.pause();
  }
  async siguiente(): Promise<void> {
    const c = this.cola;
    const i = C.siguiente(c, this.repetir === 'una' ? 'todas' : this.repetir, (id) => this.#sirve(id));
    if (i !== -1) await this.saltar(i);
  }
  async anterior(): Promise<void> {
    if (this.segundo > 3) { await this.buscar(0); return; }
    const i = C.siguiente(this.cola, this.repetir === 'una' ? 'todas' : this.repetir, (id) => this.#sirve(id), -1);
    if (i !== -1) await this.saltar(i);
    else await this.buscar(0);
  }
  async buscar(segundo: number): Promise<void> {
    const s = Math.max(0, Math.min(this.duracion - 1, segundo));
    if (this.id === undefined || !biblioteca.guardadas.has(this.id)) return;
    this.segundo = s;
    await this.#cargar(this.cola.indice, s, this.sonando);
  }

  agregar(ids: readonly string[], donde: 'despues' | 'final'): void {
    const vacia = this.cola.ids.length === 0;
    this.#cambiarCola(C.agregar(this.cola, ids, donde));
    if (vacia) this.#metadatos();
    this.#adelantar();
  }
  mover(de: number, a: number): void { this.#cambiarCola(C.mover(this.cola, de, a)); }
  quitar(i: number): void {
    const actual = i === this.cola.indice;
    this.#cambiarCola(C.quitar(this.cola, i));
    if (!actual) return;
    if (this.cola.ids.length === 0) this.vaciar();
    else if (this.sonando) void this.saltar(this.cola.indice);
    else { this.#soltar(); this.segundo = 0; this.#metadatos(); }
  }
  vaciar(): void {
    this.pausar();
    this.#soltar();
    this.cola = C.VACIA;
    this.segundo = 0;
    this.esperando = undefined;
    this.temporizador = undefined;
    this.#orden = undefined;
    this.aleatorio = false;
    this.#metadatos();
    void this.#guardar();
  }
  /** Una pista se borró del todo: sale de la cola. */
  olvidar(id: string): void {
    for (let i = this.cola.ids.length - 1; i >= 0; i--) if (this.cola.ids[i] === id) this.quitar(i);
    this.#archivos.clear();
  }

  cambiarRepetir(): void {
    this.repetir = this.repetir === 'no' ? 'todas' : this.repetir === 'todas' ? 'una' : 'no';
    this.#vieja = true;
  }
  cambiarAleatorio(): void {
    this.aleatorio = !this.aleatorio;
    const id = this.id;
    if (this.aleatorio) {
      this.#orden = this.cola.ids;
      this.#cambiarCola(C.mezclar(this.cola), true);
    } else if (this.#orden && id !== undefined) {
      // Vuelve al orden de antes, con lo que se haya añadido desde entonces al final.
      const previas = this.#orden.filter((x) => this.cola.ids.includes(x));
      const ids = [...previas, ...this.cola.ids.filter((x) => !previas.includes(x))];
      this.#orden = undefined;
      this.#cambiarCola({ ids, indice: Math.max(0, ids.indexOf(id)) }, true);
    }
  }
  cambiarVelocidad(v: number): void {
    this.velocidad = v;
    this.#a.defaultPlaybackRate = v;
    this.#a.playbackRate = v;
    this.#ubicacion();
  }
  dormirEn(minutos: number | 'pista' | undefined): void {
    this.temporizador = typeof minutos === 'number' ? Date.now() + minutos * 60_000 : minutos;
  }

  // ————— La cinta —————

  #sirve(id: string): boolean { return biblioteca.guardadas.has(id) || (navigator.onLine && biblioteca.pistas.has(id)); }
  #cambiarCola(c: C.Cola, conservaOrden = false): void {
    if (!conservaOrden) this.#orden = this.#orden && this.aleatorio ? this.#orden : undefined;
    this.cola = c;
    this.#vieja = true;
    void this.#guardar();
  }

  async #cargar(indice: number, segundo: number, sonar: boolean): Promise<void> {
    const turno = ++this.#turno;
    const medios = this.cola.ids.map((id): Medio | undefined => biblioteca.guardadas.get(id)?.medio);
    const plan = planear(medios, indice, segundo, this.repetir);
    try {
      const faltan = [...new Set(plan.map((t) => t.sha256))].filter((s) => !this.#archivos.has(s));
      if (faltan.length > 0) {
        const fs = await Promise.all(faltan.map((s) => biblioteca.archivo(s)));
        faltan.forEach((s, i) => this.#archivos.set(s, fs[i]!));
      }
    } catch {
      if (turno === this.#turno) this.#alFallar();
      return;
    }
    if (turno !== this.#turno || plan.length === 0) return;
    // El Blob solo apunta a los archivos en disco: no los copia a la memoria.
    const cinta = new Blob(plan.map((t) => this.#archivos.get(t.sha256)!.slice(t.desde, t.hasta)), { type: 'audio/mpeg' });
    const anterior = this.#url;
    this.#url = URL.createObjectURL(cinta);
    this.#tramos = plan;
    this.#idsCinta = this.cola.ids;
    this.#tramo = 0;
    this.#vieja = false;
    this.#cargadaEn = Date.now();
    this.#reintentos = 0;
    this.#a.src = this.#url;
    this.#a.defaultPlaybackRate = this.velocidad;
    this.#a.playbackRate = this.velocidad;
    if (anterior) URL.revokeObjectURL(anterior);
    this.segundo = plan[0]!.segundo;
    if (sonar) this.#tocar();
    this.#adelantar();
  }
  #soltar(): void {
    this.#turno++;
    this.#tramos = [];
    this.#a.removeAttribute('src');
    this.#a.load();
    if (this.#url) URL.revokeObjectURL(this.#url);
    this.#url = '';
    this.#archivos.clear();
    this.#estado(false);
  }

  #tocar(): void {
    this.#canal?.postMessage('suena aquí');
    this.#pausaPedida = false;
    this.#a.play().catch((e: unknown) => {
      if ((e as DOMException).name === 'NotAllowedError') avisos.decir('Toca reproducir para empezar.');
    });
  }

  #avance(): void {
    const u = ubicar(this.#tramos, this.#a.currentTime);
    if (!u) return;
    if (typeof this.temporizador === 'number' && Date.now() >= this.temporizador) {
      this.temporizador = undefined;
      this.pausar();
      return;
    }
    if (u.tramo !== this.#tramo) {
      this.#tramo = u.tramo;
      if (!this.#alCambiarPista(u.indice)) return;
    }
    this.segundo = u.segundo;
    const id = this.id;
    if (id !== undefined && u.segundo >= ESCUCHADA && this.#contada !== `${id}/${u.tramo}`) {
      this.#contada = `${id}/${u.tramo}`;
      void biblioteca.anotarEscuchada(id);
    }
    if (Date.now() - this.#guardadoEn > 5000) void this.#guardar();
  }

  /** La cinta pasó sola a otra pista. Devuelve false si hubo que cortar una nueva. */
  #alCambiarPista(indiceCinta: number): boolean {
    const suena = this.#idsCinta[indiceCinta];
    const toca = C.siguiente(this.cola, this.repetir, (id) => biblioteca.guardadas.has(id));
    if (this.temporizador === 'pista') {
      this.temporizador = undefined;
      if (toca !== -1) this.cola = { ids: this.cola.ids, indice: toca };
      this.pausar();
      this.segundo = 0;
      this.#vieja = true;
      this.#soltar();
      this.#metadatos();
      return false;
    }
    if (toca === -1) { // La cola se acortó mientras sonaba.
      this.pausar();
      this.#soltar();
      this.segundo = 0;
      return false;
    }
    if (this.cola.ids[toca] !== suena) { void this.saltar(toca); return false; }
    this.cola = { ids: this.cola.ids, indice: toca };
    this.#metadatos();
    this.#adelantar();
    return true;
  }

  #alAcabarCinta(): void {
    const porPista = this.temporizador === 'pista';
    this.temporizador = porPista ? undefined : this.temporizador;
    const toca = C.siguiente(this.cola, this.repetir, (id) => this.#sirve(id));
    if (toca !== -1 && !porPista) { void this.saltar(toca); return; }
    this.#soltar();
    this.segundo = 0;
    if (toca === -1 && this.cola.ids.length > 0) this.cola = { ids: this.cola.ids, indice: 0 };
    this.#metadatos();
    void this.#guardar();
  }

  #alPausar(): void {
    this.#estado(false);
    const pedida = this.#pausaPedida;
    this.#pausaPedida = false;
    void this.#guardar();
    // Lejos del inicio puede ser una llamada o unos audífonos desconectados: ahí NO se reanuda.
    if (pedida || !this.#a.src || Date.now() - this.#cargadaEn > VENTANA_INICIO || this.#reintentos >= MAX_REINTENTOS) return;
    const turno = this.#turno;
    const n = ++this.#reintentos;
    setTimeout(() => { if (turno === this.#turno && this.#a.paused && !this.#pausaPedida) this.#tocar(); }, 250 * n);
  }

  /** El archivo no se pudo leer: se marca para reparar y se sigue con otra. */
  #alFallar(): void {
    const p = this.pista;
    this.#soltar();
    if (!p) return;
    avisos.decir(`«${p.titulo}» no se pudo leer. ${p.origen === 'catalogo' ? 'Se volverá a descargar.' : 'Añádela otra vez.'}`);
    const indice = this.cola.indice;
    void (p.origen === 'catalogo' ? biblioteca.marcarDanada(p.id) : biblioteca.borrarGuardada(p.id)).then(async () => {
      if (p.origen === 'catalogo') await descargas.pedir([p]);
      const otra = C.siguiente({ ids: this.cola.ids, indice }, 'no', (id) => biblioteca.guardadas.has(id));
      if (otra !== -1) await this.saltar(otra);
    });
  }

  /** Va bajando las siguientes, para que no haya que esperar. */
  #adelantar(): void {
    if (!navigator.onLine) return;
    const proximas = this.cola.ids.slice(this.cola.indice + 1, this.cola.indice + 1 + ADELANTO)
      .map((id) => biblioteca.pistas.get(id)).filter((p): p is Pista => !!p && descargas.necesita(p) && !descargas.pedidos.has(p.id));
    if (proximas.length > 0) void descargas.pedir(proximas);
  }

  #estado(sonando: boolean): void {
    this.sonando = sonando;
    copia.sonando = sonando;
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = this.id === undefined ? 'none' : sonando ? 'playing' : 'paused';
    this.#ubicacion();
  }

  async #guardar(): Promise<void> {
    this.#guardadoEn = Date.now();
    const s: Sesion = { ids: [...this.cola.ids], indice: this.cola.indice, segundo: this.segundo, repetir: this.repetir, velocidad: this.velocidad };
    try { await (await base()).put('varios', s, 'sesion'); } catch { /* se guardará en la próxima */ }
  }

  // ————— Pantalla bloqueada, audífonos y teclas multimedia —————

  #mandos(): void {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const al = (a: MediaSessionAction, h: MediaSessionActionHandler): void => { try { ms.setActionHandler(a, h); } catch { /* no lo admite */ } };
    al('play', () => { if (!this.sonando) this.alternar(); });
    al('pause', () => this.pausar());
    al('stop', () => this.pausar());
    al('nexttrack', () => void this.siguiente());
    al('previoustrack', () => void this.anterior());
    al('seekto', (d) => { if (d.seekTime !== undefined) void this.buscar(d.seekTime); });
  }
  #metadatos(): void {
    if (!('mediaSession' in navigator)) return;
    const p = this.pista;
    navigator.mediaSession.metadata = p ? new MediaMetadata({
      title: p.titulo, artist: p.interprete, album: p.album ?? 'Alabanzas',
      artwork: [{ src: '/iconos/icono-512.png', sizes: '512x512', type: 'image/png' }],
    }) : null;
    this.#ubicacion();
  }
  #ubicacion(): void {
    try {
      if (this.duracion > 0) navigator.mediaSession.setPositionState({ duration: this.duracion, position: Math.min(this.duracion, this.segundo), playbackRate: this.velocidad });
    } catch { /* opcional */ }
  }
}
export const reproductor = new Reproductor();
