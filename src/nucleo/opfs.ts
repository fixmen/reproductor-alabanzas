/** Almacén sobre OPFS con acceso síncrono. Solo funciona dentro de un Web Worker. */
import type { Almacen } from './descarga.ts';
import type { Bytes } from './hash.ts';

interface AccesoSincrono {
  read(b: Uint8Array, o?: { at: number }): number | Promise<number>;
  write(b: Uint8Array, o?: { at: number }): number | Promise<number>;
  flush(): void | Promise<void>;
  close(): void | Promise<void>;
  getSize(): number | Promise<number>;
  truncate(n: number): void | Promise<void>;
}
type Manejador = FileSystemFileHandle & { createSyncAccessHandle(): Promise<AccesoSincrono> };

export const CARPETA = 'audio';

export async function carpeta(): Promise<FileSystemDirectoryHandle> {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(CARPETA, { create: true });
}

const noExiste = (e: unknown): boolean => e instanceof DOMException && e.name === 'NotFoundError';

export class AlmacenOpfs implements Almacen {
  readonly #abiertos = new Map<string, AccesoSincrono>();

  async #abrir(nombre: string, crear: boolean): Promise<AccesoSincrono | null> {
    const ya = this.#abiertos.get(nombre);
    if (ya) return ya;
    try {
      const m = (await (await carpeta()).getFileHandle(nombre, { create: crear })) as Manejador;
      const a = await m.createSyncAccessHandle();
      this.#abiertos.set(nombre, a);
      return a;
    } catch (e) {
      if (noExiste(e)) return null;
      throw e;
    }
  }

  async escribir(nombre: string, posicion: number, datos: Bytes): Promise<void> {
    const a = (await this.#abrir(nombre, true))!;
    const n = await a.write(datos, { at: posicion });
    // Algunos navegadores escriben de menos, en lugar de fallar, cuando no queda espacio.
    if (n !== datos.length) throw new DOMException('Escritura incompleta', 'QuotaExceededError');
    await a.flush();
  }

  async leer(nombre: string, inicio: number, fin: number): Promise<Bytes> {
    const a = await this.#abrir(nombre, false);
    if (!a) return new Uint8Array(0);
    const b = new Uint8Array(fin - inicio);
    const n = await a.read(b, { at: inicio });
    return n === b.length ? b : b.slice(0, n);
  }

  async tamano(nombre: string): Promise<number> {
    const a = await this.#abrir(nombre, false);
    return a ? a.getSize() : -1;
  }

  async recortar(nombre: string, n: number): Promise<void> {
    const a = await this.#abrir(nombre, false);
    if (!a) return;
    await a.truncate(n);
    await a.flush();
  }

  async borrar(nombre: string): Promise<void> {
    await this.cerrar(nombre);
    try {
      await (await carpeta()).removeEntry(nombre);
    } catch (e) {
      if (!noExiste(e)) throw e;
    }
  }

  /** Suelta el archivo para que el reproductor pueda leerlo. */
  async cerrar(nombre: string): Promise<void> {
    const a = this.#abiertos.get(nombre);
    this.#abiertos.delete(nombre);
    await a?.close();
  }
}

/** Nombre y fecha de cada archivo de audio en el disco. */
export async function* archivosGuardados(): AsyncGenerator<[nombre: string, modificado: number]> {
  const todos = (await carpeta()) as FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
  const nombres: string[] = [];
  for await (const h of todos.values()) if (h.kind === 'file') nombres.push(h.name);
  for (const n of nombres) {
    const f = await archivoGuardado(n).catch(() => undefined);
    if (f) yield [n, f.lastModified];
  }
}

/** El archivo tal como está en disco, sin cargarlo en memoria. */
export async function archivoGuardado(nombre: string): Promise<File> {
  return (await (await carpeta()).getFileHandle(nombre)).getFile();
}
