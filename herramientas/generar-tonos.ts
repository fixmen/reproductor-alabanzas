/**
 * Genera las 10 pistas sintéticas de la fase 0: melodías propias, sin derechos de nadie.
 * Uso: node herramientas/generar-tonos.ts   (necesita ffmpeg)
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { crearFicha } from '../src/nucleo/hash.ts';
import { analizarMp3 } from '../src/nucleo/mp3.ts';

const DIR = 'fase0/public/tonos';
const FRECUENCIA = 44100;
const SEGUNDOS = 24;
const TROZO = 65536;
const ESCALA = [0, 2, 4, 7, 9, 12, 14, 16];

function pista(n: number): Buffer {
  const muestras = FRECUENCIA * SEGUNDOS;
  const s = new Float32Array(muestras);
  const nota = (en: number, semitono: number, volumen: number, largo: number): void => {
    const f = 220 * 2 ** ((semitono + n) / 12);
    const desde = Math.floor(en * FRECUENCIA);
    for (let i = 0; i < largo * FRECUENCIA && desde + i < muestras; i++) {
      const t = i / FRECUENCIA;
      const sobre = Math.min(1, t / 0.01) * Math.exp(-t * 2.4);
      s[desde + i]! += volumen * sobre * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t));
    }
  };
  // Tantas campanadas como el número de pista, para reconocerla de oído.
  for (let k = 0; k < n; k++) nota(0.2 + k * 0.32, 24, 0.22, 0.6);
  for (let k = 0; k < 34; k++) {
    const en = 4 + k * 0.55;
    if (en > SEGUNDOS - 2.2) break;
    nota(en, ESCALA[(k * (n + 2) + (k >> 2)) % ESCALA.length]!, 0.24, 1.6);
    if (k % 4 === 0) nota(en, ESCALA[(k + n) % 5]! - 12, 0.2, 2);
  }
  const pcm = Buffer.alloc(muestras * 4);
  for (let i = 0; i < muestras; i++) {
    const v = Math.round(Math.max(-1, Math.min(1, s[i]!)) * 32000);
    pcm.writeInt16LE(v, i * 4);
    pcm.writeInt16LE(v, i * 4 + 2);
  }
  return pcm;
}

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
const lista = [];
for (let n = 1; n <= 10; n++) {
  const temporal = `${DIR}/tmp.mp3`;
  const r = spawnSync('ffmpeg', [
    '-v', 'error', '-y', '-f', 's16le', '-ar', String(FRECUENCIA), '-ac', '2', '-i', '-',
    '-c:a', 'libmp3lame', '-b:a', '128k', '-metadata', `title=Tono ${n}`, temporal,
  ], { input: pista(n) });
  if (r.status !== 0) throw new Error(String(r.stderr));
  const datos = new Uint8Array(readFileSync(temporal));
  const info = analizarMp3(datos);
  if (!info || Math.abs(info.duracion - SEGUNDOS) > 0.1) throw new Error(`Pista ${n}: duración inesperada`);
  const ficha = await crearFicha(datos, TROZO);
  renameSync(temporal, `${DIR}/${ficha.sha256}.mp3`);
  lista.push({ titulo: `Tono ${n}`, ficha });
}
writeFileSync('fase0/src/tonos.json', `${JSON.stringify(lista, null, 1)}\n`);
console.log(`${lista.length} pistas, ${lista.reduce((a, x) => a + x.ficha.tamano, 0)} bytes`);
