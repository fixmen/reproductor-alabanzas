/**
 * Lectura mínima de MP3 (MPEG capa III): dónde empieza y acaba el audio de verdad,
 * cuánto dura y con qué formato. Sirve para unir varias pistas en un solo audio continuo.
 */
import type { Bytes } from './hash.ts';

export interface InfoMp3 {
  /** Límites [inicio, fin) de los cuadros de audio, sin etiquetas. */
  readonly inicio: number;
  readonly fin: number;
  readonly duracion: number;
  readonly frecuencia: number;
  readonly canales: 1 | 2;
  /** Byte donde empieza uno de cada CUADROS_POR_MARCA cuadros: permite saltar con exactitud aunque la tasa varíe. */
  readonly marcas: Uint32Array<ArrayBuffer>;
  /** Segundos entre dos marcas. */
  readonly paso: number;
}

/** Con 44.1 kHz, una marca cada medio segundo. */
export const CUADROS_POR_MARCA = 20;

const TASAS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] as const;
const TASAS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] as const;
const FRECUENCIAS = [44100, 48000, 32000] as const;

interface Cuadro { largo: number; muestras: number; frecuencia: number; canales: 1 | 2; v1: boolean }

function cuadro(b: Bytes, p: number): Cuadro | null {
  if (p + 4 > b.length || b[p] !== 0xff || (b[p + 1]! & 0xe0) !== 0xe0) return null;
  const version = (b[p + 1]! >> 3) & 3; // 0 = 2.5, 2 = 2, 3 = 1
  const capa = (b[p + 1]! >> 1) & 3; // 1 = capa III
  const tasa = b[p + 2]! >> 4;
  const f = FRECUENCIAS[(b[p + 2]! >> 2) & 3];
  if (version === 1 || capa !== 1 || tasa === 0 || tasa === 15 || f === undefined) return null;
  const v1 = version === 3;
  const frecuencia = v1 ? f : version === 2 ? f / 2 : f / 4;
  const kbps = (v1 ? TASAS_V1 : TASAS_V2)[tasa]!;
  const relleno = (b[p + 2]! >> 1) & 1;
  return {
    largo: Math.floor(((v1 ? 144 : 72) * kbps * 1000) / frecuencia) + relleno,
    muestras: v1 ? 1152 : 576,
    frecuencia,
    canales: b[p + 3]! >> 6 === 3 ? 1 : 2,
    v1,
  };
}

function letras(b: Bytes, p: number, texto: string): boolean {
  for (let i = 0; i < texto.length; i++) if (b[p + i] !== texto.charCodeAt(i)) return false;
  return true;
}

export function analizarMp3(b: Bytes): InfoMp3 | null {
  let p = 0;
  while (letras(b, p, 'ID3') && p + 10 <= b.length) {
    p += 10 + (((b[p + 6]! & 127) << 21) | ((b[p + 7]! & 127) << 14) | ((b[p + 8]! & 127) << 7) | (b[p + 9]! & 127));
  }
  // Un cuadro solo se acepta si detrás viene otro, o si con él acaba el archivo.
  const tope = Math.min(b.length, p + 65536);
  let primero: Cuadro | null = null;
  for (; p < tope; p++) {
    const c = cuadro(b, p);
    if (c && (cuadro(b, p + c.largo) !== null || p + c.largo === b.length)) { primero = c; break; }
  }
  if (!primero) return null;

  // El cuadro Xing/Info/VBRI describe el archivo y no suena.
  const lado = primero.v1 ? (primero.canales === 1 ? 17 : 32) : primero.canales === 1 ? 9 : 17;
  if (letras(b, p + 4 + lado, 'Xing') || letras(b, p + 4 + lado, 'Info') || letras(b, p + 36, 'VBRI')) {
    p += primero.largo;
  }
  const inicio = p;
  let muestras = 0;
  let cuadros = 0;
  const marcas: number[] = [];
  for (;;) {
    const c = cuadro(b, p);
    if (!c || c.frecuencia !== primero.frecuencia || p + c.largo > b.length) break;
    if (cuadros++ % CUADROS_POR_MARCA === 0) marcas.push(p);
    muestras += c.muestras;
    p += c.largo;
  }
  if (muestras === 0) return null;
  return {
    inicio,
    fin: p,
    duracion: muestras / primero.frecuencia,
    frecuencia: primero.frecuencia,
    canales: primero.canales,
    marcas: Uint32Array.from(marcas),
    paso: (CUADROS_POR_MARCA * primero.muestras) / primero.frecuencia,
  };
}

/** Suma de control de MPEG audio: cubre media cabecera y la información lateral. */
function crc16(b: Bytes, partes: ReadonlyArray<readonly [desde: number, hasta: number]>): number {
  let r = 0xffff;
  for (const [a, z] of partes) {
    for (let i = a; i < z; i++) {
      r ^= b[i]! << 8;
      for (let k = 0; k < 8; k++) r = r & 0x8000 ? ((r << 1) ^ 0x8005) & 0xffff : (r << 1) & 0xffff;
    }
  }
  return r;
}

/** Decibelios que suma cada paso de ganancia de un MP3. */
export const DB_POR_PASO = 1.5;

/**
 * Sube o baja el volumen cambiando el campo «global_gain» de cada cuadro.
 * No descomprime ni vuelve a comprimir: la calidad queda intacta y se puede deshacer.
 * Devuelve solo los cuadros de audio, sin etiquetas.
 */
export function ajustarVolumen(b: Bytes, info: Pick<InfoMp3, 'inicio' | 'fin'>, pasos: number): Bytes {
  const s = b.slice(info.inicio, info.fin);
  for (let p = 0; p < s.length; ) {
    const c = cuadro(s, p)!;
    const conSuma = (s[p + 1]! & 1) === 0;
    const lado = p + (conSuma ? 6 : 4);
    const ch = c.canales;
    const granulos = c.v1 ? 2 : 1;
    // Bits antes del primer gránulo: main_data_begin, privados y scfsi.
    const antes = c.v1 ? 9 + (ch === 1 ? 5 : 3) + 4 * ch : 8 + (ch === 1 ? 1 : 2);
    const largoGranulo = c.v1 ? 59 : 63;
    for (let i = 0; i < granulos * ch; i++) {
      const bit = lado * 8 + antes + i * largoGranulo + 21;
      const k = bit >> 3;
      const d = bit & 7;
      const par = (s[k]! << 8) | s[k + 1]!;
      const ganancia = (par >> (8 - d)) & 255;
      // 0 es silencio digital: subirlo lo convertiría en ruido.
      const nueva = ganancia === 0 ? 0 : Math.max(1, Math.min(255, ganancia + pasos));
      const cambiado = (par & ~(255 << (8 - d))) | (nueva << (8 - d));
      s[k] = cambiado >> 8;
      s[k + 1] = cambiado & 255;
    }
    if (conSuma) {
      const largoLado = c.v1 ? (ch === 1 ? 17 : 32) : ch === 1 ? 9 : 17;
      const suma = crc16(s, [[p + 2, p + 4], [lado, lado + largoLado]]);
      s[p + 4] = suma >> 8;
      s[p + 5] = suma & 255;
    }
    p += c.largo;
  }
  return s;
}
