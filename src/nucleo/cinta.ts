/**
 * La «cinta»: la cola convertida en un único audio continuo.
 *
 * En el teléfono de prueba, cargar un audio nuevo en cada canción dejaba un hueco en el que
 * Android daba el turno a otra app y la nuestra quedaba en pausa. Con la cinta no hay cambio de audio.
 * Todo salto se hace cortando una cinta nueva en el byte exacto: nunca se le pide al navegador
 * que busque un segundo, porque en un MP3 de tasa variable acertaría solo por aproximación.
 */

/** Datos de un MP3 ya guardado y comprobado. */
export interface Medio {
  readonly sha256: string;
  readonly inicio: number;
  readonly fin: number;
  readonly duracion: number;
  readonly frecuencia: number;
  readonly canales: 1 | 2;
  readonly marcas: Uint32Array<ArrayBuffer>;
  readonly paso: number;
}

export type Repetir = 'no' | 'todas' | 'una';

export interface Tramo {
  /** Posición en la cola. */
  readonly indice: number;
  readonly sha256: string;
  /** Bytes [desde, hasta) del archivo. */
  readonly desde: number;
  readonly hasta: number;
  /** Segundo de la cinta en que empieza. */
  readonly t0: number;
  /** Segundo de la pista en que empieza (mayor que 0 si se saltó dentro de ella). */
  readonly segundo: number;
  readonly duracion: number;
}

/** La cinta no pasa de aquí. No ocupa más: son referencias a los mismos archivos. */
export const LARGO = 12 * 3600;
/** El motor de Safari recorre la cinta entera antes de sonar: con 12 horas tardaba hasta 7 segundos; con 2, medio. */
export const LARGO_SAFARI = 2 * 3600;
/** Más tramos harían lento preparar la cinta; al acabarse, se corta la siguiente. */
const MAX_TRAMOS = 1000;

const mismoFormato = (a: Medio, b: Medio): boolean => a.frecuencia === b.frecuencia && a.canales === b.canales;

/** Marca de audio más cercana por debajo de ese segundo. */
export function corte(m: Medio, segundo: number): { byte: number; segundo: number } {
  const i = Math.max(0, Math.min(m.marcas.length - 1, Math.floor(segundo / m.paso + 1e-6)));
  return { byte: m.marcas[i] ?? m.inicio, segundo: i * m.paso };
}

/**
 * Prepara la cinta desde una pista y un segundo.
 * Las pistas que no están en el dispositivo (undefined) se saltan. Un cambio de formato
 * corta la cinta, y también llegar al largo máximo: el resto irá en la siguiente.
 */
export function planear(cola: ReadonlyArray<Medio | undefined>, indice: number, segundo: number, repetir: Repetir, largo = LARGO): Tramo[] {
  const tramos: Tramo[] = [];
  const n = cola.length;
  if (indice < 0 || indice >= n) return tramos;
  let formato: Medio | undefined;
  let t = 0;
  let i = indice;
  let desde = segundo;
  for (let vistas = 0; tramos.length < MAX_TRAMOS; vistas++) {
    const m = cola[i];
    if (m) {
      if (formato && !mismoFormato(formato, m)) break;
      formato ??= m;
      const c = desde > 0 ? corte(m, desde) : { byte: m.inicio, segundo: 0 };
      const duracion = m.duracion - c.segundo;
      tramos.push({ indice: i, sha256: m.sha256, desde: c.byte, hasta: m.fin, t0: t, segundo: c.segundo, duracion });
      t += duracion;
    }
    desde = 0;
    if (t >= largo) break;
    if (repetir === 'no') {
      if (++i >= n) break;
    } else {
      if (repetir === 'todas') i = (i + 1) % n;
      // Una vuelta entera sin nada que sonar: no hay pistas disponibles.
      if (tramos.length === 0 && vistas >= n) break;
    }
  }
  return tramos;
}

export interface Lugar { readonly tramo: number; readonly indice: number; readonly segundo: number }

/** Qué suena en un segundo dado de la cinta. */
export function ubicar(tramos: readonly Tramo[], t: number): Lugar | undefined {
  let a = 0;
  let b = tramos.length - 1;
  if (b < 0) return undefined;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (tramos[m]!.t0 <= t) a = m; else b = m - 1;
  }
  const x = tramos[a]!;
  return { tramo: a, indice: x.indice, segundo: x.segundo + Math.max(0, Math.min(x.duracion, t - x.t0)) };
}
