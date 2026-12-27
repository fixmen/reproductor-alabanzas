/** SHA-256 en hexadecimal y ficha de integridad por trozos. */

export type Bytes = Uint8Array<ArrayBuffer>;

/** Lo que el catálogo firmado dice de un archivo. */
export interface FichaArchivo {
  /** SHA-256 del archivo completo. También es su nombre en el almacén. */
  readonly sha256: string;
  readonly tamano: number;
  readonly tamanoTrozo: number;
  /** SHA-256 de cada trozo, en orden. */
  readonly trozos: readonly string[];
}

export async function sha256(datos: Bytes): Promise<string> {
  const resumen = new Uint8Array(await crypto.subtle.digest('SHA-256', datos));
  let texto = '';
  for (const b of resumen) texto += b.toString(16).padStart(2, '0');
  return texto;
}

export function cuantosTrozos(tamano: number, tamanoTrozo: number): number {
  return Math.ceil(tamano / tamanoTrozo);
}

/** Límites [inicio, fin) del trozo i. */
export function limitesTrozo(ficha: FichaArchivo, i: number): [inicio: number, fin: number] {
  if (!Number.isInteger(i) || i < 0 || i >= ficha.trozos.length) {
    throw new RangeError(`Trozo fuera de rango: ${i}`);
  }
  const inicio = i * ficha.tamanoTrozo;
  return [inicio, Math.min(inicio + ficha.tamanoTrozo, ficha.tamano)];
}

export async function crearFicha(datos: Bytes, tamanoTrozo: number): Promise<FichaArchivo> {
  const trozos: string[] = [];
  for (let i = 0; i < datos.length; i += tamanoTrozo) {
    trozos.push(await sha256(datos.slice(i, i + tamanoTrozo)));
  }
  return { sha256: await sha256(datos), tamano: datos.length, tamanoTrozo, trozos };
}

const HEX64 = /^[0-9a-f]{64}$/;

/** Rechaza fichas imposibles antes de usarlas (tamaños falsos, trozos de más o de menos). */
export function fichaValida(f: unknown): f is FichaArchivo {
  if (typeof f !== 'object' || f === null) return false;
  const x = f as Record<string, unknown>;
  return (
    typeof x['sha256'] === 'string' && HEX64.test(x['sha256']) &&
    Number.isSafeInteger(x['tamano']) && (x['tamano'] as number) > 0 &&
    Number.isSafeInteger(x['tamanoTrozo']) && (x['tamanoTrozo'] as number) > 0 &&
    Array.isArray(x['trozos']) &&
    x['trozos'].length === cuantosTrozos(x['tamano'] as number, x['tamanoTrozo'] as number) &&
    x['trozos'].every((t) => typeof t === 'string' && HEX64.test(t))
  );
}
