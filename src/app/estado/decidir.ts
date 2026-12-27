/** Tiempo tras abrir la app en que actualizarla todavía no interrumpe a nadie. */
export const MARGEN_APERTURA = 20_000;
/** Volver a la app tras este rato cuenta como abrirla. */
export const AUSENCIA = 30 * 60_000;

export interface Situacion {
  readonly msDesdeApertura: number;
  readonly sonando: boolean;
  readonly tocoAlgo: boolean;
}

/** ¿Se puede pasar ya a la versión nueva, o espera a la próxima apertura? */
export function conviene(s: Situacion): boolean {
  return !s.sonando && !s.tocoAlgo && s.msDesdeApertura < MARGEN_APERTURA;
}

export function tamanoLegible(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 MB';
  if (bytes < 1e9) return `${Math.round(bytes / 1e6)} MB`;
  return `${(bytes / 1e9).toLocaleString('es-DO', { maximumFractionDigits: 1 })} GB`;
}
