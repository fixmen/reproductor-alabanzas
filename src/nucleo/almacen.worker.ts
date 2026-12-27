/** Proceso aparte: descarga, hash y disco, sin trabar la pantalla. */
import { descargar, trozosMalos, type Resultado } from './descarga.ts';
import { crearFicha, fichaValida, type FichaArchivo } from './hash.ts';
import { analizarMp3 } from './mp3.ts';
import { AlmacenOpfs } from './opfs.ts';
import { base, ProgresoIdb, type PistaGuardada } from './progreso-idb.ts';

export type Orden =
  | { tipo: 'descargar'; url: string; titulo: string; orden: number; ficha: FichaArchivo }
  | { tipo: 'pausar' }
  | { tipo: 'verificar'; ficha: FichaArchivo }
  | { tipo: 'importar'; archivo: File; orden: number }
  | { tipo: 'danar'; nombre: string; posicion: number }
  | { tipo: 'medir' };

export type Respuesta =
  | { id: number; avance: [hechos: number, total: number] }
  | { id: number; valor: unknown }
  | { id: number; error: string };

const TROZO = 1024 * 1024;
const MAXIMO_IMPORTADO = 60 * 1024 * 1024;
const almacen = new AlmacenOpfs();
const progreso = new ProgresoIdb();
let corte = new AbortController();

async function guardarPista(p: Omit<PistaGuardada, 'inicio' | 'fin' | 'duracion'>): Promise<PistaGuardada> {
  const datos = await almacen.leer(p.ficha.sha256, 0, p.ficha.tamano);
  const info = analizarMp3(datos);
  if (!info) throw new Error('No es un MP3 que se pueda leer');
  const pista: PistaGuardada = { ...p, inicio: info.inicio, fin: info.fin, duracion: info.duracion };
  await (await base()).put('pistas', pista, p.ficha.sha256);
  return pista;
}

async function atender(id: number, o: Orden): Promise<unknown> {
  switch (o.tipo) {
    case 'descargar': {
      if (!fichaValida(o.ficha)) throw new Error('Ficha no válida');
      const senal = corte.signal;
      let r: Resultado;
      try {
        r = await descargar(o.url, o.ficha, almacen, progreso, {
          pedir: (u, i) => fetch(u, i),
          senal,
          alAvanzar: (h, t) => postMessage({ id, avance: [h, t] } satisfies Respuesta),
        });
        if (r.estado === 'lista') {
          await guardarPista({ titulo: o.titulo, ficha: o.ficha, origen: 'tono', orden: o.orden });
        }
      } finally {
        await almacen.cerrar(o.ficha.sha256);
      }
      return r;
    }
    case 'pausar':
      corte.abort();
      corte = new AbortController();
      return null;
    case 'verificar':
      try {
        return await trozosMalos(o.ficha, almacen);
      } finally {
        await almacen.cerrar(o.ficha.sha256);
      }
    case 'importar': {
      if (o.archivo.size > MAXIMO_IMPORTADO) throw new Error('El archivo pasa de 60 MB');
      const datos = new Uint8Array(await o.archivo.arrayBuffer());
      if (!analizarMp3(datos)) throw new Error('No es un MP3 que se pueda leer');
      const ficha = await crearFicha(datos, TROZO);
      try {
        await almacen.escribir(ficha.sha256, 0, datos);
        await almacen.recortar(ficha.sha256, datos.length);
        if ((await trozosMalos(ficha, almacen)).length > 0) throw new Error('El disco no guardó bien el archivo');
        const titulo = o.archivo.name.replace(/\.mp3$/i, '').slice(0, 120);
        return await guardarPista({ titulo, ficha, origen: 'propia', orden: o.orden });
      } finally {
        await almacen.cerrar(ficha.sha256);
      }
    }
    case 'danar': {
      // Solo para la prueba: cambia un byte ya guardado, como haría un disco defectuoso.
      const b = await almacen.leer(o.nombre, o.posicion, o.posicion + 1);
      b[0]! ^= 0xff;
      await almacen.escribir(o.nombre, o.posicion, b);
      await almacen.cerrar(o.nombre);
      return null;
    }
    case 'medir': {
      const b = new Uint8Array(TROZO);
      const t = performance.now();
      for (let i = 0; i < 16; i++) await crypto.subtle.digest('SHA-256', b);
      return Math.round(16 / ((performance.now() - t) / 1000));
    }
  }
}

// Las órdenes que tocan archivos van de una en una; «pausar» pasa siempre.
let turno: Promise<unknown> = Promise.resolve();
addEventListener('message', (e: MessageEvent<{ id: number; orden: Orden }>) => {
  const { id, orden } = e.data;
  const hacer = (): Promise<void> =>
    atender(id, orden).then(
      (valor) => postMessage({ id, valor } satisfies Respuesta),
      (x: unknown) => postMessage({ id, error: x instanceof Error ? `${x.name}: ${x.message}` : String(x) } satisfies Respuesta),
    );
  if (orden.tipo === 'pausar') void hacer();
  else turno = turno.then(hacer);
});
