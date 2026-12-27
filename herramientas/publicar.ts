/**
 * Prepara el catálogo para subirlo. No sube nada: deja los archivos listos en una carpeta.
 *
 *   node herramientas/publicar.ts <lista.json> <carpeta de MP3> <carpeta de salida> <versión>
 *
 * La clave privada llega en CLAVE_FIRMA (JWK) y nunca se escribe en disco ni en pantalla.
 * Por cada himno: exige permiso, quita etiquetas, empareja el volumen sin recomprimir,
 * calcula los hashes y relee lo escrito para comprobarlo.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { abrirCatalogo, cuerpoAFirmar, sellar, validar, type Alabanza } from '../src/nucleo/catalogo.ts';
import { firmar } from '../src/nucleo/firma.ts';
import { crearFicha, sha256, type Bytes } from '../src/nucleo/hash.ts';
import { ajustarVolumen, analizarMp3, DB_POR_PASO } from '../src/nucleo/mp3.ts';

export const TROZO = 1024 * 1024;
export const VOLUMEN = -16; // LUFS
const PICO_MAXIMO = -0.5; // dBTP: por encima se oiría distorsión
/** Freno antes de los 10 GB gratuitos de R2. */
const TOPE_TOTAL = 9e9;

export type Entrada = Omit<Alabanza, 'ficha' | 'duracion'> & { archivo: string };

/** Pasos de 1.5 dB para acercarse al volumen común sin que el pico distorsione. */
export function pasosDeVolumen(lufs: number, pico: number): number {
  const deseados = Math.round((VOLUMEN - lufs) / DB_POR_PASO);
  return Math.min(deseados, Math.floor((PICO_MAXIMO - pico) / DB_POR_PASO));
}

export function medir(archivo: string): { lufs: number; pico: number } {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', archivo, '-map', '0:a', '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const t = r.stderr.toString('latin1');
  if (r.status !== 0) throw new Error(`ffmpeg no pudo leer ${archivo}`);
  return { lufs: Number([...t.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)![1]), pico: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(t)![1]) };
}

export async function preparar(e: Entrada, origen: string, salida: string): Promise<Alabanza> {
  const ruta = join(origen, e.archivo);
  const datos: Bytes = new Uint8Array(readFileSync(ruta));
  const info = analizarMp3(datos);
  if (!info) throw new Error(`${e.archivo}: no es un MP3 que se pueda leer`);
  const { lufs, pico } = medir(ruta);
  const limpio = ajustarVolumen(datos, info, pasosDeVolumen(lufs, pico));
  const final = analizarMp3(limpio)!;
  if (final.inicio !== 0 || final.fin !== limpio.length || Math.abs(final.duracion - info.duracion) > 1e-6) {
    throw new Error(`${e.archivo}: el audio cambió al limpiarlo`);
  }
  const ficha = await crearFicha(limpio, TROZO);
  const destino = join(salida, 'a', `${ficha.sha256}.mp3`);
  writeFileSync(destino, limpio);
  if ((await sha256(new Uint8Array(readFileSync(destino)))) !== ficha.sha256) throw new Error(`${e.archivo}: el disco no guardó bien`);
  const { archivo: _, ...resto } = e;
  return { ...resto, duracion: Math.round(final.duracion * 100) / 100, ficha };
}

async function principal([lista, origen, salida, version]: string[]): Promise<void> {
  if (!lista || !origen || !salida || !version || !process.env['CLAVE_FIRMA']) {
    throw new Error('Uso: CLAVE_FIRMA=… node herramientas/publicar.ts <lista.json> <origen> <salida> <versión>');
  }
  const jwk = JSON.parse(process.env['CLAVE_FIRMA']) as JsonWebKey;
  const privada = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  mkdirSync(join(salida, 'a'), { recursive: true });
  const alabanzas: Alabanza[] = [];
  for (const e of JSON.parse(readFileSync(lista, 'utf8')) as Entrada[]) {
    const a = await preparar(e, origen, salida);
    alabanzas.push(a);
    console.log(`${a.titulo}: ${(a.ficha.tamano / 1e6).toFixed(1)} MB`);
  }
  const total = alabanzas.reduce((s, a) => s + a.ficha.tamano, 0);
  if (total > TOPE_TOTAL) throw new Error(`Son ${total} bytes: se pasaría del espacio gratuito`);
  const catalogo = validar({ formato: 1, version: Number(version), fecha: new Date().toISOString(), alabanzas });
  const sobre = sellar(catalogo, await firmar(cuerpoAFirmar(catalogo), privada));
  // Última barrera: abrirlo igual que lo hará la app.
  await abrirCatalogo(sobre, [{ kty: jwk.kty!, crv: jwk.crv!, x: jwk.x!, y: jwk.y! }], 0);
  writeFileSync(join(salida, 'catalogo.txt'), sobre);
  console.log(`Catálogo ${version}: ${alabanzas.length} alabanzas, ${(total / 1e6).toFixed(1)} MB`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await principal(process.argv.slice(2));
