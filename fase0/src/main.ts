import './estilo.css';
import { ClienteAlmacen } from '../../src/nucleo/cliente-almacen.ts';
import type { Resultado } from '../../src/nucleo/descarga.ts';
import { firmar, firmaValida } from '../../src/nucleo/firma.ts';
import { base, type PistaGuardada } from '../../src/nucleo/progreso-idb.ts';
import { Registro } from './registro.ts';
import { Reproductor } from './reproductor.ts';
import tonos from './tonos.json';
import { bloqueo, mandos, reabrir, sinInternet, type Evento, type Metodo, type Veredicto } from './veredicto.ts';

const METODOS: ReadonlyArray<[Metodo, string, string]> = [
  ['cambio', 'Método 1 · Cambio normal', 'Pruébalo primero. Si se supera, no hacen falta los otros.'],
  ['anticipado', 'Método 2 · Cambio anticipado', 'Solo si falla el 1.'],
  ['continuo', 'Método 3 · Audio continuo', 'Solo si fallan el 1 y el 2.'],
];
const NOMBRES = { pendiente: 'Pendiente', superada: '✓ Superada', fallida: '✗ Falló', incompleta: '… Incompleta' } as const;

/** Crea un elemento. El contenido siempre es texto: nunca se interpreta como HTML. */
function el<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K, atributos: Record<string, string> = {}, ...hijos: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  e.append(...hijos);
  return e;
}
function boton(texto: string, hacer: () => void, clase = ''): HTMLButtonElement {
  const b = el('button', { type: 'button', ...(clase ? { class: clase } : {}) }, texto);
  b.addEventListener('click', hacer);
  return b;
}

const esperar = <T>(p: Promise<T>, ms: number, siNo: T): Promise<T> =>
  Promise.race([p, new Promise<T>((ok) => setTimeout(() => ok(siNo), ms))]);

const instalada = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const esIphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const registro = new Registro();
const almacen = new ClienteAlmacen();
const audio = new Audio();
audio.preload = 'auto';
const reproductor = new Reproductor(audio, registro);
try {
  // Indica a iOS que es música: suena con el interruptor de silencio y en segundo plano.
  (navigator as { audioSession?: { type: string } }).audioSession!.type = 'playback';
} catch { /* no disponible */ }

let pistas: PistaGuardada[] = [];
let fuente: 'tono' | 'propia' = 'tono';
let metodo: Metodo = 'cambio';
let ocupado = false;
let informeEquipo: Record<string, string> = {};
let versionApp = '?';

// ————— Pantalla —————

interface Paso { caja: HTMLElement; poner(v: Veredicto): void }
function paso(titulo: string, ...cuerpo: Array<Node | string>): Paso {
  const estado = el('span', { class: 'estado', 'data-e': 'pendiente' }, NOMBRES.pendiente);
  const detalle = el('p', { class: 'detalle', role: 'status' });
  const caja = el('section', { class: 'paso' }, el('div', { class: 'cabeza' }, el('h2', {}, titulo), estado), ...cuerpo, detalle);
  return {
    caja,
    poner(v) {
      if (estado.dataset['e'] !== v.estado) { estado.dataset['e'] = v.estado; estado.textContent = NOMBRES[v.estado]; }
      if (detalle.textContent !== v.detalle) detalle.textContent = v.detalle;
    },
  };
}

const botonInstalar = boton('Instalar', () => void instalar(), 'principal');
botonInstalar.hidden = true;
const pInstalar = paso(
  '1. Instalar',
  ...(instalada ? [] : [
    esIphone
      ? el('ol', {}, el('li', {}, 'Abre esta página en Safari.'), el('li', {}, 'Toca Compartir y luego «Añadir a pantalla de inicio».'), el('li', {}, 'Cierra Safari y ábrela desde el icono nuevo.'))
      : el('p', {}, 'Usa el botón, o el menú del navegador → «Instalar aplicación». Después ábrela desde el icono.'),
    el('div', { class: 'fila' }, botonInstalar),
  ]),
);

const avance = el('progress', { max: '1', value: '0', 'aria-label': 'Avance de la descarga' });
avance.hidden = true;
const bDescargar = boton('Descargar las 10 pistas', () => void hacer(descargarTonos), 'principal');
const bPausar = boton('Pausar', () => { pausada = true; void almacen.pedir({ tipo: 'pausar' }); });
bPausar.hidden = true;
const bDano = boton('Dañar una y reparar', () => void hacer(probarDano));
const entrada = el('input', { type: 'file', accept: 'audio/mpeg,.mp3', multiple: '' });
entrada.addEventListener('change', () => void hacer(importar));
const pDescarga = paso(
  '2. Descargar y comprobar',
  el('p', {}, 'Son 4 MB de tonos de prueba. Cada trozo se compara con su hash. También puedes usar tus propios MP3: se quedan en este dispositivo.'),
  avance,
  el('div', { class: 'fila' }, bDescargar, bPausar, bDano, el('label', { class: 'boton' }, 'Usar mis MP3', entrada)),
);

const bEmpezar = boton('Empezar', () => reproductor.empezar(), 'principal');
const grupo = el('fieldset', {}, el('legend', {}, 'Cómo pasar a la siguiente'));
for (const [id, nombre, nota] of METODOS) {
  const r = el('input', { type: 'radio', name: 'metodo', value: id, ...(id === metodo ? { checked: '' } : {}) });
  r.addEventListener('change', () => { metodo = id; void preparar(); });
  grupo.append(el('label', { class: 'opcion' }, r, el('span', {}, nombre, el('small', {}, nota))));
}
const pBloqueo = paso(
  '3. Pantalla bloqueada',
  el('ol', {}, el('li', {}, 'Toca «Empezar» y comprueba que suena.'), el('li', {}, 'Bloquea la pantalla enseguida y no la toques durante 4 minutos.'), el('li', {}, 'Cada pista empieza con tantas campanadas como su número. Al oír 10, desbloquea.')),
  grupo,
  el('div', { class: 'fila' }, bEmpezar),
);
const pMandos = paso(
  '4. Mandos con la pantalla bloqueada',
  el('ol', {}, el('li', {}, 'Con el audio sonando, bloquea la pantalla.'), el('li', {}, 'Desde ahí, pulsa «siguiente».'), el('li', {}, 'Pulsa pausa, espera 15 segundos y pulsa reproducir.')),
);
const pReabrir = paso(
  '5. Cerrar y volver a abrir',
  el('ol', {}, el('li', {}, 'Cierra la app del todo, deslizándola fuera de las recientes.'), el('li', {}, 'Ábrela desde su icono y toca «Empezar».')),
);
const pSinRed = paso(
  '6. Sin internet',
  el('ol', {}, el('li', {}, 'Cierra la app y activa el modo avión, con el wifi apagado.'), el('li', {}, 'Ábrela desde su icono y toca «Empezar».')),
);

const informe = el('textarea', { readonly: '', 'aria-label': 'Informe', spellcheck: 'false' });
const bCopiar = boton('Copiar informe', () => void copiar(), 'principal');
const cajaInforme = el('section', { class: 'paso' },
  el('h2', {}, '7. Enviar el informe'),
  el('p', {}, 'Cópialo y pégalo en el chat. Lleva el modelo del navegador y los resultados, sin datos personales.'),
  informe,
  el('div', { class: 'fila' }, bCopiar, boton('Borrar resultados', () => { reproductor.detener(); registro.borrar(); anotarApertura(ultimaApertura); void preparar(); })));

const nombreActual = el('strong');
const bAlternar = boton('Pausar', () => reproductor.alternar());
const barra = el('div', { class: 'barra' }, el('div', {}, nombreActual, bAlternar, boton('Detener', () => { reproductor.detener(); void preparar(); })));
barra.hidden = true;

document.getElementById('app')!.replaceChildren(
  el('h1', {}, 'Prueba de audio en segundo plano'),
  el('p', { class: 'entrada' }, 'Comprueba si este teléfono sigue tocando con la pantalla bloqueada y sin internet. Sigue los pasos en orden; el resultado se anota solo.'),
  pInstalar.caja, pDescarga.caja, pBloqueo.caja, pMandos.caja, pReabrir.caja, pSinRed.caja, cajaInforme, barra,
);

// ————— Acciones —————

let estadoDescarga: Veredicto = { estado: 'pendiente', detalle: '' };
let pausada = false;

async function hacer(tarea: () => Promise<void>): Promise<void> {
  if (ocupado) return;
  ocupado = true;
  pintar();
  try {
    await tarea();
  } catch (e) {
    const texto = e instanceof Error ? e.message : String(e);
    registro.anotar({ tipo: 'error', texto });
    estadoDescarga = { estado: 'fallida', detalle: texto };
  } finally {
    ocupado = false;
    avance.hidden = true;
    bPausar.hidden = true;
    entrada.value = '';
    pintar();
  }
}

const MENSAJES: Record<Exclude<Resultado['estado'], 'lista'>, string> = {
  danada: 'Un trozo llegó mal 3 veces. No se dio por buena.',
  pausada: 'En pausa. Al continuar seguirá desde el último trozo comprobado.',
  sin_red: 'No hay conexión. Lo descargado se conserva.',
  sin_espacio: 'No queda espacio. Lo descargado se conserva.',
  rechazada: 'El servidor no entregó el archivo.',
};

async function descargarTonos(): Promise<void> {
  reproductor.detener();
  pausada = false;
  await navigator.storage.persist?.().catch(() => false);
  avance.hidden = bPausar.hidden = false;
  const total = tonos.reduce((n, x) => n + x.ficha.trozos.length, 0);
  let previos = 0;
  for (const [orden, x] of tonos.entries()) {
    const r: Resultado = pausada ? { estado: 'pausada' } : await almacen.pedir<Resultado>(
      { tipo: 'descargar', url: `/tonos/${x.ficha.sha256}.mp3`, titulo: x.titulo, orden, ficha: x.ficha },
      (h) => { avance.value = (previos + h) / total; },
    );
    if (r.estado !== 'lista') {
      estadoDescarga = { estado: 'incompleta', detalle: MENSAJES[r.estado] };
      return;
    }
    previos += x.ficha.trozos.length;
    avance.value = previos / total;
  }
  fuente = 'tono';
  await cargarPistas();
}

async function probarDano(): Promise<void> {
  reproductor.detener();
  const x = tonos[3]!;
  const antes = await almacen.pedir<number[]>({ tipo: 'verificar', ficha: x.ficha });
  await almacen.pedir({ tipo: 'danar', nombre: x.ficha.sha256, posicion: 200_000 });
  const malos = await almacen.pedir<number[]>({ tipo: 'verificar', ficha: x.ficha });
  const r = await almacen.pedir<Resultado>({ tipo: 'descargar', url: `/tonos/${x.ficha.sha256}.mp3`, titulo: x.titulo, orden: 3, ficha: x.ficha });
  const despues = await almacen.pedir<number[]>({ tipo: 'verificar', ficha: x.ficha });
  const bien = antes.length === 0 && malos.length === 1 && r.estado === 'lista' && despues.length === 0;
  informeEquipo['Daño y reparación'] = bien ? 'detectado y reparado' : `mal: ${antes}|${malos}|${r.estado}|${despues}`;
  estadoDescarga = bien
    ? { estado: 'superada', detalle: `Se cambió un byte, se detectó en el trozo ${malos[0]! + 1} y se reparó bajando solo ese trozo.` }
    : { estado: 'fallida', detalle: r.estado === 'sin_red' ? 'Hace falta conexión para reparar.' : 'La reparación no funcionó como se esperaba.' };
  await preparar();
}

async function importar(): Promise<void> {
  const archivos = [...(entrada.files ?? [])];
  if (archivos.length === 0) return;
  reproductor.detener();
  await navigator.storage.persist?.().catch(() => false);
  avance.hidden = false;
  const db = await base();
  for (const p of await db.getAll('pistas')) if (p.origen === 'propia') await db.delete('pistas', p.ficha.sha256);
  const errores: string[] = [];
  for (const [i, archivo] of archivos.entries()) {
    try {
      await almacen.pedir({ tipo: 'importar', archivo, orden: i });
    } catch (e) {
      errores.push(`${archivo.name}: ${e instanceof Error ? e.message : e}`);
    }
    avance.value = (i + 1) / archivos.length;
  }
  if (errores.length < archivos.length) fuente = 'propia';
  await cargarPistas();
  if (errores.length > 0) estadoDescarga = { estado: 'incompleta', detalle: errores.join(' · ') };
}

async function cargarPistas(): Promise<void> {
  const todas = (await (await base()).getAll('pistas')).sort((a, b) => a.orden - b.orden);
  const propias = todas.filter((p) => p.origen === 'propia');
  if (fuente === 'propia' && propias.length === 0) fuente = 'tono';
  pistas = fuente === 'propia' ? propias : todas.filter((p) => p.origen === 'tono');
  const completa = fuente === 'propia' ? pistas.length > 0 : pistas.length === tonos.length;
  const minutos = Math.round(pistas.reduce((s, p) => s + p.duracion, 0) / 60);
  estadoDescarga = completa
    ? { estado: 'superada', detalle: `${pistas.length} ${fuente === 'propia' ? 'MP3 tuyos' : 'pistas'} listas y comprobadas, ${minutos} min en total.` }
    : { estado: 'pendiente', detalle: pistas.length > 0 ? `${pistas.length} de ${tonos.length} pistas listas` : '' };
  await preparar();
}

async function preparar(): Promise<void> {
  try {
    await reproductor.preparar(pistas, metodo);
  } catch (e) {
    registro.anotar({ tipo: 'error', texto: `Al leer las pistas: ${e instanceof Error ? e.message : e}` });
    estadoDescarga = { estado: 'fallida', detalle: 'Faltan archivos en el dispositivo. Descárgalos otra vez.' };
    pistas = [];
  }
  pintar();
}

interface EventoInstalar extends Event { prompt(): Promise<unknown> }
let peticionInstalar: EventoInstalar | undefined;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  peticionInstalar = e as EventoInstalar;
  botonInstalar.hidden = false;
});
async function instalar(): Promise<void> {
  await peticionInstalar?.prompt();
  peticionInstalar = undefined;
  botonInstalar.hidden = true;
}

async function copiar(): Promise<void> {
  informe.value = textoInforme();
  try {
    await navigator.clipboard.writeText(informe.value);
    bCopiar.textContent = 'Copiado ✓';
  } catch {
    informe.select();
    bCopiar.textContent = 'Mantén pulsado el texto y cópialo';
  }
  setTimeout(() => { bCopiar.textContent = 'Copiar informe'; }, 3000);
}

// ————— Resultados —————

function resultados(): Array<[string, Veredicto]> {
  const ev = registro.eventos;
  const ahora = Date.now();
  return [
    ['Descarga y hash', estadoDescarga],
    ...METODOS.map(([id, n]): [string, Veredicto] => [`Bloqueo, ${n.split(' · ')[0]!.toLowerCase()}`, bloqueo(ev, id, ahora)]),
    ['Mandos', mandos(ev)], ['Reabrir', reabrir(ev)], ['Sin internet', sinInternet(ev)],
  ];
}

function linea(e: Evento): string {
  const { t, oculto, tipo, ...resto } = e;
  return `${new Date(t).toLocaleTimeString('es', { hour12: false })} ${oculto ? 'apagada' : 'visible'} ${tipo} ${Object.values(resto).join(' ')}`.trimEnd();
}

function textoInforme(): string {
  return [
    `FASE 0 · versión ${versionApp} · ${new Date().toLocaleString('es')}`,
    ...Object.entries({ Instalada: instalada ? 'sí' : 'no', ...informeEquipo }).map(([k, v]) => `${k}: ${v}`),
    '', ...resultados().map(([k, v]) => `[${v.estado}] ${k}: ${v.detalle}`),
    '', ...registro.eventos.slice(-150).map(linea),
  ].join('\n');
}

let pintura = 0;
function pintar(): void {
  if (pintura || document.visibilityState === 'hidden') return;
  pintura = requestAnimationFrame(() => {
    pintura = 0;
    const ev = registro.eventos;
    pInstalar.poner(instalada ? { estado: 'superada', detalle: 'Abierta como app instalada.' } : { estado: 'pendiente', detalle: '' });
    pDescarga.poner(estadoDescarga);
    pBloqueo.poner(bloqueo(ev, metodo, Date.now()));
    pMandos.poner(mandos(ev));
    pReabrir.poner(reabrir(ev));
    const red = sinInternet(ev);
    pSinRed.poner(red.estado !== 'pendiente' ? red : {
      estado: 'pendiente',
      detalle: { guardando: 'Guardando la app en este dispositivo…', guardada: 'La app ya está guardada: puedes hacer esta prueba.', 'falló': 'La app aún no se ha podido guardar. Mantenla abierta con internet.' }[copia],
    });
    informe.value = textoInforme();
    bDescargar.disabled = bDano.disabled = entrada.disabled = ocupado;
    bDano.hidden = pistas.length === 0 || fuente === 'propia';
    bEmpezar.disabled = ocupado || pistas.length === 0 || reproductor.activo;
    const p = reproductor.actual;
    barra.hidden = !p;
    if (p) {
      nombreActual.textContent = `${reproductor.posicion + 1}/${pistas.length} · ${p.titulo}`;
      bAlternar.textContent = reproductor.sonando ? 'Pausar' : 'Seguir';
    }
  });
}
registro.alCambiar = pintar;
reproductor.alCambiar = pintar;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    cancelAnimationFrame(pintura);
    pintura = 0;
    if (reproductor.activo) registro.anotar({ tipo: 'oculta' });
  } else {
    if (reproductor.activo) registro.anotar({ tipo: 'visible', sonando: reproductor.sonando });
    pintar();
  }
});

// ————— Arranque —————

let ultimaApertura = { conRed: true, desdeCopia: false };
function anotarApertura(a: typeof ultimaApertura): void {
  ultimaApertura = a;
  registro.anotar({ tipo: 'abrir', instalada, ...a });
}

async function hayRed(): Promise<boolean> {
  if (!navigator.onLine) return false;
  // Cualquier respuesta, aunque sea un error del servidor, demuestra que hay conexión.
  return esperar(fetch('/version.txt', { cache: 'no-store' }).then(() => true, () => false), 4000, false);
}

async function revisarEquipo(): Promise<void> {
  const caja: Record<string, string> = { Navegador: navigator.userAgent };
  caja['Guardado permanente'] = (await navigator.storage.persisted?.().catch(() => false)) ? 'concedido' : 'no concedido';
  const e = await navigator.storage.estimate?.().catch(() => undefined);
  if (e?.quota) caja['Espacio disponible'] = `${(e.quota / 1e9).toFixed(1)} GB (en uso ${((e.usage ?? 0) / 1e6).toFixed(1)} MB)`;
  caja['Velocidad de hash'] = await almacen.pedir<number>({ tipo: 'medir' }).then((v) => `${v} MiB/s`, (x: Error) => `falló: ${x.message}`);
  caja['Firma ECDSA'] = await (async () => {
    const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const datos = new Uint8Array([1, 2, 3]);
    const firma = await firmar(datos, par.privateKey);
    const pub = await crypto.subtle.exportKey('jwk', par.publicKey);
    const bien = await firmaValida(datos, firma, pub);
    datos[0] = 9;
    return bien && !(await firmaValida(datos, firma, pub)) ? 'funciona' : 'no funciona';
  })().catch((x: unknown) => `falló: ${x}`);
  informeEquipo = { ...informeEquipo, ...caja };
  pintar();
}

/** Esperas entre intentos de guardar la app, en milisegundos. */
const ESPERAS_COPIA = [2000, 10_000, 30_000, 60_000];
let copia: 'guardando' | 'guardada' | 'falló' = 'guardando';

/** Guarda la app para usarla sin internet. Si falla, insiste; y si no lo logra, se ve en pantalla. */
async function guardarCopia(): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      const r = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      const nuevo = r.installing ?? r.waiting ?? r.active;
      if (!nuevo) throw new Error('No se pudo iniciar');
      // «ready» no sirve aquí: si la instalación falla, se queda esperando para siempre.
      await new Promise<void>((ok, mal) => {
        const mirar = (): void => {
          if (nuevo.state === 'activated') ok();
          else if (nuevo.state === 'redundant') mal(new Error('La copia llegó incompleta o alterada'));
        };
        nuevo.addEventListener('statechange', mirar);
        mirar();
      });
      copia = 'guardada';
      informeEquipo['Copia sin internet'] = 'guardada';
      for (const c of await caches.keys()) if (c.startsWith('app-')) versionApp = c.slice(4);
      pintar();
      return;
    } catch (e) {
      // Si ya hay una versión guardada funcionando, un fallo al actualizar no la quita.
      copia = navigator.serviceWorker.controller ? 'guardada' : 'falló';
      informeEquipo['Copia sin internet'] = `${copia} (intento ${i + 1}: ${e instanceof Error ? e.message : e})`;
      pintar();
      const espera = ESPERAS_COPIA[i];
      if (espera === undefined) return;
      await new Promise((ok) => setTimeout(ok, espera));
    }
  }
}
addEventListener('online', () => { if (copia === 'falló') void guardarCopia(); });

async function arrancar(): Promise<void> {
  const desdeCopia = !!navigator.serviceWorker?.controller;
  // Se anota antes de nada: lo que suene después pertenece a esta apertura.
  anotarApertura({ conRed: await hayRed(), desdeCopia });
  await cargarPistas();
  void revisarEquipo();
  if ('serviceWorker' in navigator && import.meta.env.PROD) void guardarCopia();
}
void arrancar();

