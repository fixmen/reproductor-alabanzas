import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Catalogo } from '../../nucleo/catalogo.ts';
import type { Medio, Repetir } from '../../nucleo/cinta.ts';
import type { FichaArchivo } from '../../nucleo/hash.ts';

export interface Pista {
  readonly id: string;
  readonly origen: 'catalogo' | 'propia';
  readonly titulo: string;
  readonly interprete: string;
  readonly album?: string;
  readonly autores?: string;
  /** De quién es el permiso y dónde se puede comprobar. */
  readonly derechos?: { readonly titular: string; readonly fuente: string };
  readonly temas: readonly string[];
  readonly letra?: string;
  readonly duracion: number;
  readonly ficha: FichaArchivo;
}
/** Una pista que está completa y comprobada en el dispositivo. Guarda sus datos: sigue sirviendo aunque salga del catálogo. */
export interface Guardada { readonly pista: Pista; readonly medio: Medio; readonly verificada: number; readonly agregada: number }
export type EstadoPedido = 'espera' | 'pausada' | 'danada' | 'sin_espacio' | 'sin_guardar' | 'rechazada';
export interface Pedido { readonly id: string; readonly orden: number; readonly estado: EstadoPedido }
export interface Lista { readonly id: string; readonly nombre: string; readonly pistas: readonly string[]; readonly creada: number }
/** «orden» es el que había antes de mezclar. */
export interface Sesion { ids: string[]; indice: number; segundo: number; repetir: Repetir; velocidad: number; orden?: string[] }

interface Esquema extends DBSchema {
  trozos: { key: [string, number]; value: true };
  guardadas: { key: string; value: Guardada };
  pedidos: { key: string; value: Pedido };
  favoritas: { key: string; value: number };
  listas: { key: string; value: Lista };
  /** Última vez que se escuchó cada una. */
  escuchadas: { key: string; value: number };
  varios: { key: string; value: Catalogo | Sesion };
}

let conexion: Promise<IDBPDatabase<Esquema>> | undefined;
export function base(): Promise<IDBPDatabase<Esquema>> {
  conexion ??= openDB<Esquema>('alabanzas', 1, {
    upgrade(db) {
      for (const a of ['trozos', 'guardadas', 'pedidos', 'favoritas', 'listas', 'escuchadas', 'varios'] as const) db.createObjectStore(a);
    },
    blocking(_a, _b, e) { (e.target as IDBDatabase).close(); conexion = undefined; },
    terminated() { conexion = undefined; },
  });
  conexion.catch(() => { conexion = undefined; });
  return conexion;
}
