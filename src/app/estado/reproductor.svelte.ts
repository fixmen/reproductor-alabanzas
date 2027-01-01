import { LARGO, LARGO_SAFARI, planear, ubicar, type Medio, type Repetir, type Tramo } from '../../nucleo/cinta.ts';
import * as C from '../../nucleo/cola.ts';
import { base, type EstadoPedido, type Pista, type Sesion } from '../datos/base.ts';
import { taller } from '../datos/taller.ts';
import { avisos } from './avisos.svelte.ts';
import { biblioteca } from './biblioteca.svelte.ts';
import { copia } from './copia.svelte.ts';
import { descargas } from './descargas.svelte.ts';

/** Una pausa que nadie pidió, justo al empezar una cinta, se intenta remediar. */
const VENTANA_INICIO = 2000;
const MAX_REINTENTOS = 3;
/** El audio está en el dispositivo: si pasa este rato sin avanzar, es que no se puede leer. Al empezar se da más margen. */
const ATASCO = 4000;
const ATASCO_INICIO = 20_000;
/** Al arrancar en frío, el motor de Safari rechaza a veces un audio que está intacto. Esperas antes de cada nuevo intento. */
const OTRA_VEZ = [0, 300, 800, 2000];
const MAXIMO = navigator.vendor.startsWith('Apple') ? LARGO_SAFARI : LARGO;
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
  /** Lo último que se pidió: que suene o que no. El botón sigue a esto, aunque el audio todavía esté arrancando o bajando. */
  activo = $state(false);

  id = $derived(this.cola.ids[this.cola.indice]);
  pista = $derived(this.id === undefined ? undefined : biblioteca.pistas.get(this.id));
  duracion = $derived(this.pista ? (biblioteca.guardadas.get(this.pista.id)?.medio.duracion ?? this.pista.duracion) : 0);

  readonly #a = new Audio();
  #tramos: readonly Tramo[] = [];
  /** Lo que llevará la cinta que se está cortando: esos archivos tampoco se pueden borrar. */
  #porCortar: readonly Tramo[] = [];
  /** La cola tal como estaba al cortar la cinta. */
  #idsCinta: readonly string[] = [];
  #tramo = 0;
  #url = '';
  #archivos = new Map<string, File>();
  #orden: readonly string[] | undefined;
  #vieja = false;
  #cargadaEn = 0;
  #reintentos = 0;
  #turno = 0;
  #turnoCinta = 0;
  #fallos = 0;
  #restaurada = false;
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
    a.addEventListener('error', () => { if (a.src && this.#tramos.length > 0) void this.#alFallar(); });
    a.addEventListener('waiting', () => this.#vigilar());
    // Si se abre en la app y en el navegador, solo suena la última que se puso.
    this.#canal?.addEventListener('message', () => { if (this.activo) this.pausar(); });
    biblioteca.enUso = (sha256) => [this.#tramos, this.#porCortar].some((x) => x.some((t) => t.sha256 === sha256));
    biblioteca.alCargar = () => { if (this.esperando !== undefined && biblioteca.guardadas.has(this.esperando)) void this.alLlegar(this.esperando); };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'hidden') return;
      // La cinta se pone al día antes de apagar la pantalla: después no conviene cambiar de audio.
      if (this.#vieja && this.sonando) void this.#cargar(this.cola.indice, this.segundo);
      void this.#guardar();
    });
    addEventListener('pagehide', () => void this.#guardar());
    this.#mandos();
  }

  async restaurar(): Promise<void> {
    const s = (await (await base()).get('varios', 'sesion').catch(() => undefined)) as Sesion | undefined;
    this.#restaurada = true;
    if (!s || this.cola.ids.length > 0) return;
    const c = C.depurar({ ids: s.ids, indice: s.indice }, (id) => biblioteca.pistas.has(id));
    if (c.ids.length === 0) return;
    this.cola = c;
    this.repetir = s.repetir;
    this.#orden = s.orden;
    this.aleatorio = !!s.orden;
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
    this.esperando = undefined;
    this.activo = true;
    this.#fallos = 0;
    this.#metadatos();
    if (biblioteca.guardadas.has(id)) {
      await this.#cargar(indice, segundo);
      return;
    }
    // No está en el dispositivo: se baja, se comprueba y suena.
    this.#callar();
    const p = biblioteca.pistas.get(id);
    if (!p || !navigator.onLine) {
      avisos.decir(p ? `«${p.titulo}» no está descargada y no hay internet.` : 'Esa pista ya no existe.');
      const otra = C.siguiente(this.cola, 'no', (x) => biblioteca.guardadas.has(x));
      if (otra !== -1) await this.saltar(otra);
      else this.activo = false;
      return;
    }
    this.esperando = id;
    await descargas.pedir([p], true);
  }

  /** Lo llama la biblioteca cuando una descarga termina. */
  async alLlegar(id: string): Promise<void> {
    const g = biblioteca.guardadas.get(id);
    if (g) this.#archivos.delete(g.medio.sha256); // Si se reparó, lo que se tenía apuntado ya no sirve.
    if (this.esperando === id && this.id === id) {
      this.esperando = undefined;
      await this.#cargar(this.cola.indice, this.segundo);
    } else if (this.cola.ids.includes(id)) this.#vieja = true;
  }
  /** Lo que se pidió no va a llegar por ahora: la música sigue con otra, en vez de quedarse esperando. */
  noLlega(id: string, motivo: EstadoPedido | 'sin_red' | 'cancelada'): void {
    if (this.esperando !== id) return;
    const adrede = motivo === 'cancelada' || motivo === 'pausada';
    const otra = adrede ? -1 : C.siguiente(this.cola, 'no', (x) => biblioteca.guardadas.has(x));
    if (!adrede) avisos.decir(motivo === 'sin_red' ? `No hay conexión para bajar «${this.pista?.titulo}».` : `«${this.pista?.titulo}» no se pudo descargar.`);
    if (otra !== -1) { void this.saltar(otra); return; }
    if (motivo === 'sin_red') return; // No hay otra: cuando vuelva la conexión, llegará.
    this.esperando = undefined;
    this.activo = false;
  }

  alternar(): void {
    if (this.activo) this.pausar();
    else if (this.#tramos.length > 0 && !this.#vieja) this.#tocar();
    else if (this.id !== undefined) void this.saltar(this.cola.indice, this.segundo);
  }
  pausar(): void {
    this.activo = false;
    this.esperando = undefined;
    this.#a.pause();
    this.#estado(false); // El aviso del navegador llega después, o nunca si enseguida se cambia de audio.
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
    await this.#cargar(this.cola.indice, s);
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
    this.esperando = undefined;
    if (this.cola.ids.length === 0) this.vaciar();
    else if (this.activo) void this.saltar(this.cola.indice);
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
  /** Se borró del dispositivo. Una propia deja de existir y sale de la cola; una del catálogo se queda, sin bajarla otra vez. */
  seBorro(p: Pista): void {
    if (p.origen === 'propia') {
      const actual = this.id === p.id;
      const quedan = this.cola.ids.map((_, i) => i).filter((i) => this.cola.ids[i] !== p.id);
      if (quedan.length === 0) { if (actual) this.vaciar(); return; }
      if (quedan.length === this.cola.ids.length) return;
      const indice = quedan.findIndex((i) => i >= this.cola.indice);
      this.#cambiarCola({ ids: quedan.map((i) => this.cola.ids[i]!), indice: indice === -1 ? quedan.length - 1 : indice });
      if (!actual) return;
      if (this.activo) void this.saltar(this.cola.indice);
      else { this.#soltar(); this.segundo = 0; this.#metadatos(); }
    } else if (this.id === p.id) {
      const otra = this.activo ? C.siguiente(this.cola, this.repetir === 'una' ? 'no' : this.repetir, (x) => biblioteca.guardadas.has(x)) : -1;
      if (otra !== -1) { void this.saltar(otra); return; }
      this.activo = false;
      this.#soltar();
      this.segundo = 0;
      this.#metadatos();
    } else this.#vieja = true;
  }

  cambiarRepetir(): void {
    this.repetir = this.repetir === 'no' ? 'todas' : this.repetir === 'todas' ? 'una' : 'no';
    this.#vieja = true;
  }
  cambiarAleatorio(): void {
    this.aleatorio = !this.aleatorio;
    const orden = this.#orden;
    this.#orden = this.aleatorio ? this.cola.ids : undefined;
    if (this.aleatorio) this.#cambiarCola(C.mezclar(this.cola));
    else if (orden) this.#cambiarCola(C.restablecer(this.cola, orden));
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
  #cambiarCola(c: C.Cola): void {
    this.cola = c;
    this.#vieja = true;
    void this.#guardar();
  }

  /** Corta la cinta desde ahí. Suena si al terminar de cortarla todavía se quiere que suene. */
  async #cargar(indice: number, segundo: number): Promise<void> {
    const turno = ++this.#turno;
    const { cola: { ids }, repetir } = this;
    const medios = ids.map((id): Medio | undefined => biblioteca.guardadas.get(id)?.medio);
    const plan = planear(medios, indice, segundo, repetir, MAXIMO);
    this.#porCortar = plan;
    const faltan = [...new Set(plan.map((t) => t.sha256))].filter((s) => !this.#archivos.has(s));
    const perdidos: string[] = [];
    await Promise.all(faltan.map((s) => biblioteca.archivo(s).then((f) => { this.#archivos.set(s, f); }, () => { perdidos.push(s); })));
    if (turno !== this.#turno) return;
    if (plan.length === 0) { this.activo = false; this.#soltar(); return; }
    if (perdidos.length > 0) { await this.#reparar(perdidos, segundo); return; }
    // El Blob solo apunta a los archivos en disco: no los copia a la memoria.
    const cinta = new Blob(plan.map((t) => this.#archivos.get(t.sha256)!.slice(t.desde, t.hasta)), { type: 'audio/mpeg' });
    const anterior = this.#url;
    this.#url = URL.createObjectURL(cinta);
    this.#tramos = plan;
    this.#porCortar = [];
    this.#idsCinta = ids;
    this.#tramo = 0;
    this.#turnoCinta = turno;
    // Si la cola cambió mientras se cortaba, esta cinta ya nace vieja.
    this.#vieja = ids !== this.cola.ids || repetir !== this.repetir;
    this.#cargadaEn = Date.now();
    this.#reintentos = 0;
    this.#a.src = this.#url;
    this.#a.defaultPlaybackRate = this.velocidad;
    this.#a.playbackRate = this.velocidad;
    if (anterior) URL.revokeObjectURL(anterior);
    this.segundo = plan[0]!.segundo;
    if (this.activo) this.#tocar();
    this.#adelantar();
    void biblioteca.soltarPendientes();
  }
  /** La cinta deja de valer, pero no se suelta el audio: en el teléfono, soltarlo puede dormir la app a media descarga. */
  #callar(): void {
    this.#turno++;
    this.#tramos = this.#porCortar = [];
    this.#archivos.clear();
    this.#a.pause();
    this.#estado(false);
  }
  #soltar(): void {
    this.#turno++;
    this.#tramos = this.#porCortar = [];
    this.#a.removeAttribute('src');
    this.#a.load();
    if (this.#url) URL.revokeObjectURL(this.#url);
    this.#url = '';
    this.#archivos.clear();
    this.#estado(false);
    void biblioteca.soltarPendientes();
  }

  #tocar(): void {
    this.#canal?.postMessage('suena aquí');
    this.activo = true;
    // Si venció estando en pausa, ya cumplió: no debe cortar lo que se pone ahora.
    if (typeof this.temporizador === 'number' && Date.now() >= this.temporizador) this.temporizador = undefined;
    this.#a.play().catch((e: unknown) => {
      if ((e as DOMException).name !== 'NotAllowedError') return;
      this.activo = false;
      avisos.decir('Toca reproducir para empezar.');
    });
  }

  #avance(): void {
    // Mientras se corta otra cinta, la que sonaba ya no dice la verdad sobre la cola.
    const u = this.#turnoCinta === this.#turno ? ubicar(this.#tramos, this.#a.currentTime) : undefined;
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
      this.#fallos = 0;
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
    this.activo = false;
    this.#soltar();
    this.segundo = 0;
    if (toca === -1 && this.cola.ids.length > 0) this.cola = { ids: this.cola.ids, indice: 0 };
    this.#metadatos();
    void this.#guardar();
  }

  #alPausar(): void {
    this.#estado(false);
    void this.#guardar();
    if (!this.activo || this.#tramos.length === 0) return;
    // Lejos del inicio puede ser una llamada o unos audífonos desconectados: ahí NO se reanuda.
    if (Date.now() - this.#cargadaEn > VENTANA_INICIO || this.#reintentos >= MAX_REINTENTOS) { this.activo = false; return; }
    const turno = this.#turno;
    const n = ++this.#reintentos;
    setTimeout(() => { if (turno === this.#turno && this.#a.paused && this.activo) this.#tocar(); }, 250 * n);
  }

  /** Si el archivo cambia a mitad de la música, el navegador no avisa: se queda mudo. */
  #vigilar(): void {
    const turno = this.#turno;
    const t = this.#a.currentTime;
    setTimeout(() => { if (turno === this.#turno && !this.#a.paused && !this.#a.ended && this.#a.currentTime === t) void this.#alFallar(); }, this.#a.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? ATASCO : ATASCO_INICIO);
  }

  /** El audio no se pudo leer. Antes de culpar a nadie, se comprueba el hash de la que suena y de la que viene. */
  async #alFallar(): Promise<void> {
    const cerca = [...new Set(this.#tramos.slice(this.#tramo, this.#tramo + 2).map((t) => t.sha256))];
    const { segundo } = this;
    this.#callar();
    const turno = this.#turno;
    const malos: string[] = [];
    for (const g of biblioteca.guardadas.values()) {
      const { sha256 } = g.medio;
      if (!cerca.includes(sha256) || malos.includes(sha256) || g.pista.ficha.sha256 !== sha256) continue;
      if (await taller.pedir<number>({ tipo: 'verificar', ficha: g.pista.ficha }).catch(() => 0) > 0) malos.push(sha256);
    }
    if (turno !== this.#turno) return;
    if (malos.length > 0) await this.#reparar(malos, segundo);
    else if (this.#fallos < OTRA_VEZ.length) { // Está intacta: basta con volver a abrirla.
      const espera = OTRA_VEZ[this.#fallos++];
      if (espera) await new Promise((ok) => setTimeout(ok, espera));
      if (turno === this.#turno) await this.#cargar(this.cola.indice, segundo);
    } else {
      avisos.decir(`«${this.pista?.titulo}» no se pudo tocar en este navegador.`);
      const otra = C.siguiente(this.cola, 'no', (id) => biblioteca.guardadas.has(id));
      if (otra !== -1) await this.saltar(otra);
      else { this.activo = false; this.#soltar(); }
    }
  }

  /** Aparta las dañadas: las del catálogo se vuelven a bajar. La música sigue donde iba o, si era una de ellas, con la próxima. */
  async #reparar(malos: readonly string[], segundo: number): Promise<void> {
    const turno = this.#turno;
    const rotas = [...biblioteca.guardadas.values()].filter((g) => malos.includes(g.medio.sha256)).map((g) => g.pista);
    const deCatalogo = rotas.filter((p) => p.origen === 'catalogo');
    for (const p of rotas) await biblioteca.marcarDanada(p.id);
    if (rotas.length > 0) avisos.decir(`«${rotas[0]!.titulo}» no se pudo leer. ${rotas[0]!.origen === 'catalogo' ? 'Se volverá a descargar.' : 'Añádela otra vez.'}`);
    await descargas.pedir(deCatalogo.map((p) => biblioteca.pistas.get(p.id)).filter((p): p is Pista => !!p));
    if (turno !== this.#turno) return;
    if (this.id !== undefined && biblioteca.guardadas.has(this.id)) { await this.#cargar(this.cola.indice, segundo); return; }
    const otra = this.activo ? C.siguiente(this.cola, 'no', (id) => biblioteca.guardadas.has(id)) : -1;
    if (otra !== -1) await this.saltar(otra);
    else if (this.activo && this.id !== undefined && this.#sirve(this.id)) await this.saltar(this.cola.indice, segundo);
    else { this.activo = false; this.#soltar(); }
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
    // Cerrar la app antes de que termine de abrir no debe borrar la cola de la vez anterior.
    if (!this.#restaurada && this.cola.ids.length === 0) return;
    this.#guardadoEn = Date.now();
    const s: Sesion = { ids: [...this.cola.ids], indice: this.cola.indice, segundo: this.segundo, repetir: this.repetir, velocidad: this.velocidad, ...(this.aleatorio && this.#orden ? { orden: [...this.#orden] } : {}) };
    try { await (await base()).put('varios', s, 'sesion'); } catch { /* se guardará en la próxima */ }
  }

  // ————— Pantalla bloqueada, audífonos y teclas multimedia —————

  #mandos(): void {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const al = (a: MediaSessionAction, h: MediaSessionActionHandler): void => { try { ms.setActionHandler(a, h); } catch { /* no lo admite */ } };
    al('play', () => { if (!this.activo) this.alternar(); });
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
