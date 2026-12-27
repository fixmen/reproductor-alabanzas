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

/** 75 → «1:15»; 3725 → «1:02:05». */
export function tiempo(segundos: number): string {
  const s = Number.isFinite(segundos) ? Math.max(0, Math.floor(segundos)) : 0;
  const dos = (n: number): string => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h > 0 ? `${h}:${dos(Math.floor(s / 60) % 60)}:${dos(s % 60)}` : `${Math.floor(s / 60)}:${dos(s % 60)}`;
}

export function cuantas(n: number, una: string, varias: string): string {
  return n === 0 ? 'Ninguna' : `${n.toLocaleString('es-DO')} ${n === 1 ? una : varias}`;
}
