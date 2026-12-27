/** Trozos ya comprobados y lista de pistas, en IndexedDB. */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Progreso } from './descarga.ts';
import type { FichaArchivo } from './hash.ts';

export interface PistaGuardada {
  readonly titulo: string;
  readonly ficha: FichaArchivo;
  readonly origen: 'tono' | 'propia';
  /** Límites del audio dentro del archivo, sin etiquetas. */
  readonly inicio: number;
  readonly fin: number;
  readonly duracion: number;
  readonly orden: number;
}

interface Esquema extends DBSchema {
  trozos: { key: [string, number]; value: true };
  pistas: { key: string; value: PistaGuardada };
}

let conexion: Promise<IDBPDatabase<Esquema>> | undefined;

export function base(): Promise<IDBPDatabase<Esquema>> {
  conexion ??= openDB<Esquema>('alabanzas-fase0', 1, {
    upgrade(db) {
      db.createObjectStore('trozos');
      db.createObjectStore('pistas');
    },
    terminated() { conexion = undefined; },
  });
  return conexion;
}

const rango = (n: string): IDBKeyRange => IDBKeyRange.bound([n, 0], [n, Number.MAX_SAFE_INTEGER]);

export class ProgresoIdb implements Progreso {
  async comprobados(n: string): Promise<Set<number>> {
    return new Set((await (await base()).getAllKeys('trozos', rango(n))).map((k) => k[1]));
  }
  async anotar(n: string, i: number): Promise<void> {
    await (await base()).put('trozos', true, [n, i]);
  }
  async olvidar(n: string, trozos?: readonly number[]): Promise<void> {
    const db = await base();
    if (!trozos) await db.delete('trozos', rango(n));
    else {
      const tx = db.transaction('trozos', 'readwrite');
      await Promise.all([...trozos.map((i) => tx.store.delete([n, i])), tx.done]);
    }
  }
}
