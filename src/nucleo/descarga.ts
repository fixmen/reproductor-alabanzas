/**
 * Descarga reanudable y comprobada trozo a trozo.
 *
 * No conoce el navegador: recibe la red, el almacén y el registro como piezas,
 * para poder provocar cualquier fallo en las pruebas.
 *
 * Reglas que nunca se rompen:
 *  1. Solo devuelve «lista» si TODOS los trozos releídos del almacén coinciden.
 *  2. Un trozo comprobado no se vuelve a pedir, salvo que la relectura final lo desmienta.
 *  3. Un trozo se anota después de guardarse, nunca antes.
 */
import { limitesTrozo, sha256, type Bytes, type FichaArchivo } from './hash.ts';

export interface Almacen {
  escribir(nombre: string, posicion: number, datos: Bytes): Promise<void>;
  /** Devuelve menos bytes de los pedidos si el archivo es más corto. */
  leer(nombre: string, inicio: number, fin: number): Promise<Bytes>;
  /** -1 si no existe. */
  tamano(nombre: string): Promise<number>;
  recortar(nombre: string, tamano: number): Promise<void>;
  borrar(nombre: string): Promise<void>;
}

export interface Progreso {
  comprobados(nombre: string): Promise<Set<number>>;
  anotar(nombre: string, trozo: number): Promise<void>;
  olvidar(nombre: string, trozos?: readonly number[]): Promise<void>;
}

export interface Opciones {
  readonly pedir: (url: string, init: RequestInit) => Promise<Response>;
  readonly esperar?: (ms: number, senal?: AbortSignal) => Promise<void>;
  readonly alAvanzar?: (comprobados: number, total: number) => void;
  readonly senal?: AbortSignal;
}

export type Resultado =
  | { estado: 'lista' }
  | { estado: 'danada'; trozo: number }
  | { estado: 'pausada' }
  | { estado: 'sin_red' }
  | { estado: 'sin_espacio' }
  | { estado: 'rechazada'; codigo: number };

/** Esperas entre reintentos, en milisegundos. */
export const ESPERAS = [1000, 4000, 16000] as const;
export const MAX_FALLOS_TROZO = 3;

class TrozoMalo extends Error {
  readonly trozo: number;
  constructor(trozo: number) {
    super(`El trozo ${trozo} no coincide con su hash`);
    this.trozo = trozo;
  }
}
class FalloLocal extends Error {
  readonly causa: unknown;
  constructor(causa: unknown) {
    super('No se pudo guardar');
    this.causa = causa;
  }
}
class Rechazo extends Error {
  readonly codigo: number;
  constructor(codigo: number) {
    super(`El servidor respondió ${codigo}`);
    this.codigo = codigo;
  }
}

const dormir = (ms: number, senal?: AbortSignal): Promise<void> =>
  new Promise((ok) => {
    const t = setTimeout(ok, ms);
    senal?.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true });
  });

const esFaltaDeEspacio = (e: unknown): boolean =>
  e instanceof Error && e.name === 'QuotaExceededError';

/** Trozos que no coinciden con la ficha, leyendo lo que hay de verdad en el almacén. */
export async function trozosMalos(
  ficha: FichaArchivo,
  almacen: Almacen,
  indices: Iterable<number> = ficha.trozos.keys(),
): Promise<number[]> {
  const malos: number[] = [];
  for (const i of indices) {
    const [inicio, fin] = limitesTrozo(ficha, i);
    const datos = await almacen.leer(ficha.sha256, inicio, fin);
    if (datos.length !== fin - inicio || (await sha256(datos)) !== ficha.trozos[i]) malos.push(i);
  }
  return malos;
}

export async function descargar(
  url: string,
  ficha: FichaArchivo,
  almacen: Almacen,
  progreso: Progreso,
  op: Opciones,
): Promise<Resultado> {
  const esperar = op.esperar ?? dormir;
  const nombre = ficha.sha256;
  const total = ficha.trozos.length;
  const hechos = await progreso.comprobados(nombre);
  for (const i of hechos) if (i >= total) hechos.delete(i);
  const fallosTrozo = new Map<number, number>();
  let fallosRed = 0;

  const contarFallo = (i: number): boolean => {
    const n = (fallosTrozo.get(i) ?? 0) + 1;
    fallosTrozo.set(i, n);
    return n >= MAX_FALLOS_TROZO;
  };

  for (;;) {
    if (op.senal?.aborted) return { estado: 'pausada' };
    const pendiente = primeroPendiente(hechos, total);

    if (pendiente === -1) {
      if ((await almacen.tamano(nombre)) > ficha.tamano) await almacen.recortar(nombre, ficha.tamano);
      const malos = await trozosMalos(ficha, almacen);
      if (malos.length === 0) return { estado: 'lista' };
      await progreso.olvidar(nombre, malos);
      let agotado = -1;
      for (const i of malos) {
        hechos.delete(i);
        if (contarFallo(i) && agotado === -1) agotado = i;
      }
      if (agotado !== -1) return { estado: 'danada', trozo: agotado };
      continue;
    }

    const antes = hechos.size;
    try {
      await recibir(pendiente);
    } catch (e) {
      if (op.senal?.aborted) return { estado: 'pausada' };
      if (e instanceof FalloLocal) {
        if (esFaltaDeEspacio(e.causa)) return { estado: 'sin_espacio' };
        throw e.causa; // Un disco que falla no es un problema de red: que se vea.
      }
      if (e instanceof Rechazo && e.codigo >= 400 && e.codigo < 500 && e.codigo !== 408 && e.codigo !== 429) {
        return { estado: 'rechazada', codigo: e.codigo };
      }
      if (e instanceof TrozoMalo) {
        if (contarFallo(e.trozo)) return { estado: 'danada', trozo: e.trozo };
        await esperar(ESPERAS[0], op.senal);
        continue;
      }
      // Fallo de red: si hubo avance, el contador vuelve a empezar.
      fallosRed = hechos.size > antes ? 0 : fallosRed;
      const espera = ESPERAS[fallosRed];
      if (espera === undefined) return { estado: 'sin_red' };
      fallosRed++;
      await esperar(espera, op.senal);
    }
  }

  /** Pide desde el primer trozo pendiente y comprueba cada uno según llega. */
  async function recibir(desde: number): Promise<void> {
    const corte = new AbortController();
    const alParar = (): void => corte.abort();
    op.senal?.addEventListener('abort', alParar, { once: true });
    try {
      const [inicio] = limitesTrozo(ficha, desde);
      const r = await op.pedir(url, {
        headers: inicio > 0 ? { Range: `bytes=${inicio}-` } : {},
        signal: corte.signal,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
      });
      // 200 = el servidor ignoró la petición de reanudar: llega todo desde el principio.
      let posicion: number;
      if (r.status === 200) posicion = 0;
      else if (r.status === 206 && inicioDeRango(r) === inicio) posicion = inicio;
      else throw new Rechazo(r.status === 206 ? 502 : r.status);
      if (!r.body) throw new Error('Respuesta sin contenido');

      let trozo = desde;
      let [ini, fin] = limitesTrozo(ficha, trozo);
      let bufer = new Uint8Array(fin - ini);
      const lector = r.body.getReader();
      while (trozo < total) {
        const { done, value } = await lector.read();
        if (done) throw new Error('La conexión se cortó antes de terminar');
        let k = 0;
        while (k < value.length && trozo < total) {
          if (posicion < ini) {
            const salto = Math.min(ini - posicion, value.length - k);
            k += salto;
            posicion += salto;
            continue;
          }
          const n = Math.min(fin - posicion, value.length - k);
          bufer.set(value.subarray(k, k + n), posicion - ini);
          k += n;
          posicion += n;
          if (posicion < fin) continue;

          if (!hechos.has(trozo)) {
            if ((await sha256(bufer)) !== ficha.trozos[trozo]) throw new TrozoMalo(trozo);
            try {
              await almacen.escribir(nombre, ini, bufer);
              await progreso.anotar(nombre, trozo);
            } catch (e) {
              throw new FalloLocal(e);
            }
            hechos.add(trozo);
            op.alAvanzar?.(hechos.size, total);
            if (op.senal?.aborted) return;
          }
          trozo++;
          // Si lo que sigue ya está comprobado, no se baja otra vez.
          if (trozo >= total || primeroPendiente(hechos, total, trozo) === -1) return;
          [ini, fin] = limitesTrozo(ficha, trozo);
          bufer = new Uint8Array(fin - ini);
        }
      }
    } finally {
      op.senal?.removeEventListener('abort', alParar);
      corte.abort();
    }
  }
}

function primeroPendiente(hechos: ReadonlySet<number>, total: number, desde = 0): number {
  for (let i = desde; i < total; i++) if (!hechos.has(i)) return i;
  return -1;
}

function inicioDeRango(r: Response): number {
  const m = /^bytes (\d+)-\d+\/(?:\d+|\*)$/.exec(r.headers.get('Content-Range') ?? '');
  return m ? Number(m[1]) : -1;
}
