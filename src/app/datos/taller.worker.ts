/** Proceso aparte: red, hash y disco, para que la pantalla nunca se trabe. */
import type { Medio } from '../../nucleo/cinta.ts';
import { descargar, trozosMalos, type Resultado } from '../../nucleo/descarga.ts';
import { crearFicha, fichaValida, type FichaArchivo } from '../../nucleo/hash.ts';
import { analizarMp3 } from '../../nucleo/mp3.ts';
import { AlmacenOpfs } from '../../nucleo/opfs.ts';
import { ProgresoIdb } from '../../nucleo/progreso-idb.ts';
import { base } from './base.ts';

export type Orden =
  | { tipo: 'descargar'; url: string; ficha: FichaArchivo }
  | { tipo: 'pausar'; sha256: string }
  | { tipo: 'verificar'; ficha: FichaArchivo }
  | { tipo: 'importar'; archivo: File }
  | { tipo: 'borrar'; sha256: string };
export type Descargado = Resultado | { estado: 'lista'; medio: Medio };
export interface Importado { ficha: FichaArchivo; medio: Medio }
export type Respuesta = { id: number; avance: number } | { id: number; valor: unknown } | { id: number; error: string };

const TROZO = 1024 * 1024;
const MAXIMO_PROPIO = 60 * 1024 * 1024;
const almacen = new AlmacenOpfs();
const progreso = new ProgresoIdb(base);
/** Lo que se está bajando: cómo cortarlo y cuándo termina de verdad. */
const cortes = new Map<string, { corte: AbortController; fin: Promise<void> }>();

async function leerMedio(ficha: FichaArchivo): Promise<Medio> {
  const info = analizarMp3(await almacen.leer(ficha.sha256, 0, ficha.tamano));
  if (!info) throw new Error('No es un MP3 que se pueda leer');
  return { sha256: ficha.sha256, ...info };
}

async function atender(id: number, o: Orden): Promise<unknown> {
  switch (o.tipo) {
    case 'descargar': {
      if (!fichaValida(o.ficha)) throw new Error('Ficha no válida');
      const corte = new AbortController();
      let terminar = (): void => {};
      cortes.set(o.ficha.sha256, { corte, fin: new Promise((ok) => { terminar = ok; }) });
      try {
        const r = await descargar(o.url, o.ficha, almacen, progreso, {
          pedir: (u, i) => fetch(u, i),
          senal: corte.signal,
          alAvanzar: (h, t) => postMessage({ id, avance: h / t } satisfies Respuesta),
        });
        return r.estado === 'lista' ? { ...r, medio: await leerMedio(o.ficha) } : r;
      } finally {
        cortes.delete(o.ficha.sha256);
        await almacen.cerrar(o.ficha.sha256);
        terminar();
      }
    }
    case 'pausar':
      cortes.get(o.sha256)?.corte.abort();
      return null;
    case 'verificar':
      try {
        const malos = await trozosMalos(o.ficha, almacen);
        if (malos.length > 0) await progreso.olvidar(o.ficha.sha256, malos);
        return malos.length;
      } finally {
        await almacen.cerrar(o.ficha.sha256);
      }
    case 'importar': {
      if (o.archivo.size > MAXIMO_PROPIO) throw new Error('pasa de 60 MB');
      const datos = new Uint8Array(await o.archivo.arrayBuffer());
      if (!analizarMp3(datos)) throw new Error('no es un MP3 que se pueda leer');
      const ficha = await crearFicha(datos, TROZO);
      try {
        // Si ya está y está bien, no se toca: puede ser la que suena en este momento.
        if ((await almacen.tamano(ficha.sha256)) !== datos.length || (await trozosMalos(ficha, almacen)).length > 0) {
          await almacen.escribir(ficha.sha256, 0, datos);
          await almacen.recortar(ficha.sha256, datos.length);
        }
        if ((await trozosMalos(ficha, almacen)).length > 0) throw new Error('el disco no lo guardó bien');
        return { ficha, medio: await leerMedio(ficha) } satisfies Importado;
      } finally {
        await almacen.cerrar(ficha.sha256);
      }
    }
    case 'borrar':
      // Borrar antes de que la descarga suelte el archivo lo haría reaparecer a medias.
      cortes.get(o.sha256)?.corte.abort();
      await cortes.get(o.sha256)?.fin;
      await almacen.borrar(o.sha256);
      await progreso.olvidar(o.sha256);
      return null;
  }
}

addEventListener('message', (e: MessageEvent<{ id: number; orden: Orden }>) => {
  const { id, orden } = e.data;
  atender(id, orden).then(
    (valor) => postMessage({ id, valor } satisfies Respuesta),
    (x: unknown) => {
      // Los errores del propio navegador vienen en inglés y no le dicen nada a nadie.
      const error = !(x instanceof DOMException) ? (x instanceof Error ? x.message : String(x))
        : x.name === 'QuotaExceededError' ? 'no queda espacio en el dispositivo'
          : `no se pudo guardar. En modo privado el navegador no lo permite (${x.name})`;
      postMessage({ id, error } satisfies Respuesta);
    },
  );
});
