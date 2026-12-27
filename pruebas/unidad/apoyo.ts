import { crearFicha, type Bytes, type FichaArchivo } from '../../src/nucleo/hash.ts';
import type { Almacen, Opciones, Progreso } from '../../src/nucleo/descarga.ts';

export class AlmacenMemoria implements Almacen {
  readonly archivos = new Map<string, Uint8Array>();
  escrituras: Array<[posicion: number, largo: number]> = [];
  alEscribir: ((posicion: number, datos: Bytes) => void) | undefined;

  async escribir(nombre: string, posicion: number, datos: Bytes): Promise<void> {
    this.alEscribir?.(posicion, datos);
    const previo = this.archivos.get(nombre) ?? new Uint8Array(0);
    const nuevo = new Uint8Array(Math.max(previo.length, posicion + datos.length));
    nuevo.set(previo);
    nuevo.set(datos, posicion);
    this.archivos.set(nombre, nuevo);
    this.escrituras.push([posicion, datos.length]);
  }
  async leer(nombre: string, inicio: number, fin: number): Promise<Bytes> {
    return new Uint8Array((this.archivos.get(nombre) ?? new Uint8Array(0)).slice(inicio, fin));
  }
  async tamano(nombre: string): Promise<number> { return this.archivos.get(nombre)?.length ?? -1; }
  async recortar(nombre: string, n: number): Promise<void> {
    this.archivos.set(nombre, this.archivos.get(nombre)!.slice(0, n));
  }
  async borrar(nombre: string): Promise<void> { this.archivos.delete(nombre); }
}

export class ProgresoMemoria implements Progreso {
  readonly datos = new Map<string, Set<number>>();
  async comprobados(n: string): Promise<Set<number>> { return new Set(this.datos.get(n)); }
  async anotar(n: string, i: number): Promise<void> {
    const s = this.datos.get(n) ?? new Set<number>();
    this.datos.set(n, s.add(i));
  }
  async olvidar(n: string, t?: readonly number[]): Promise<void> {
    if (!t) this.datos.delete(n);
    else for (const i of t) this.datos.get(n)?.delete(i);
  }
}

export interface Fallo {
  /** Corta la conexión tras estos bytes de cuerpo. */
  cortarEn?: number;
  /** Cambia un byte de esa posición absoluta del archivo. */
  alterar?: number;
  estado?: number;
  /** Falla antes de responder. */
  caida?: boolean;
  /** Responde 206 con un rango distinto del pedido. */
  rangoFalso?: boolean;
}

export interface Servidor {
  pedir: Opciones['pedir'];
  peticiones: string[];
}

/** Servidor de mentira. fallos[n] se aplica a la petición n; después responde bien. */
export function servidor(datos: Bytes, fallos: Fallo[] = [], conf: { sinRango?: boolean; paso?: number } = {}): Servidor {
  const peticiones: string[] = [];
  const pedir: Opciones['pedir'] = async (_url, init) => {
    const f = fallos[peticiones.length] ?? {};
    const rango = new Headers(init.headers).get('Range') ?? '';
    peticiones.push(rango);
    if (f.caida) throw new TypeError('Failed to fetch');
    if (f.estado) return new Response('<h1>Error</h1>', { status: f.estado });
    const desde = conf.sinRango || !rango ? 0 : Number(/bytes=(\d+)-/.exec(rango)![1]);
    let cuerpo = datos.slice(desde);
    if (f.alterar !== undefined && f.alterar >= desde) cuerpo[f.alterar - desde]! ^= 1;
    const corte = f.cortarEn !== undefined && f.cortarEn < cuerpo.length;
    if (corte) cuerpo = cuerpo.slice(0, f.cortarEn);
    const paso = conf.paso ?? 7;
    let i = 0;
    const flujo = new ReadableStream<Uint8Array>({
      pull(c) {
        if (init.signal?.aborted) return c.error(new DOMException('cancelada', 'AbortError'));
        if (i < cuerpo.length) { c.enqueue(cuerpo.slice(i, i + paso)); i += paso; }
        else if (corte) c.error(new TypeError('network error'));
        else c.close();
      },
    });
    const parcial = !!rango && !conf.sinRango;
    const headers: Record<string, string> = parcial
      ? { 'Content-Range': `bytes ${f.rangoFalso ? desde + 1 : desde}-${datos.length - 1}/${datos.length}` }
      : {};
    return new Response(flujo, { status: parcial ? 206 : 200, headers });
  };
  return { pedir, peticiones };
}

export const datosPrueba = (n: number): Bytes => Uint8Array.from({ length: n }, (_, i) => (i * 31 + (i >> 8) * 7 + 5) & 255);

export async function caso(n = 95, trozo = 10): Promise<{ datos: Bytes; ficha: FichaArchivo; almacen: AlmacenMemoria; progreso: ProgresoMemoria }> {
  const datos = datosPrueba(n);
  return { datos, ficha: await crearFicha(datos, trozo), almacen: new AlmacenMemoria(), progreso: new ProgresoMemoria() };
}
