import * as fc from 'fast-check';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analizarMp3 } from '../../src/nucleo/mp3.ts';

const DIR = 'fase0/public/tonos';
const tonos = readdirSync(DIR).map((f) => new Uint8Array(readFileSync(`${DIR}/${f}`)));

/** Construye cuadros MP3 vacíos con la cabecera indicada. */
function cuadros(cabecera: [number, number, number], largo: number, n: number, marca = '', en = 0): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(largo * n);
  for (let i = 0; i < n; i++) { b[i * largo] = 0xff; b.set(cabecera, i * largo + 1); }
  for (let i = 0; i < marca.length; i++) b[en + i] = marca.charCodeAt(i);
  return b;
}

describe('lectura de MP3', () => {
  it('mide las 10 pistas y descarta etiquetas y cuadro Info', () => {
    expect(tonos).toHaveLength(10);
    for (const t of tonos) {
      const i = analizarMp3(t)!;
      expect(i.duracion).toBeCloseTo(24, 0);
      expect(i).toMatchObject({ frecuencia: 44100, canales: 2, fin: t.length });
      expect(i.inicio).toBeGreaterThan(400);
      expect(t[i.inicio]).toBe(0xff);
    }
  });
  it('unir las pistas suma exactamente sus duraciones', () => {
    const partes = tonos.map((t) => { const i = analizarMp3(t)!; return { d: i.duracion, b: t.slice(i.inicio, i.fin) }; });
    const junto = new Uint8Array(partes.reduce((a, p) => a + p.b.length, 0));
    let k = 0;
    for (const p of partes) { junto.set(p.b, k); k += p.b.length; }
    const i = analizarMp3(junto)!;
    expect(i.inicio).toBe(0);
    expect(i.duracion).toBeCloseTo(partes.reduce((a, p) => a + p.d, 0), 6);
  });
  it('ignora una etiqueta ID3v1 al final', () => {
    const t = tonos[0]!;
    const b = new Uint8Array(t.length + 128);
    b.set(t); b.set([0x54, 0x41, 0x47], t.length);
    expect(analizarMp3(b)).toEqual(analizarMp3(t));
  });
  it('reconoce MPEG 1 mono, MPEG 2 y MPEG 2.5', () => {
    expect(analizarMp3(cuadros([0xfb, 0x90, 0xc0], 417, 5))).toMatchObject({ frecuencia: 44100, canales: 1, duracion: (5 * 1152) / 44100 });
    expect(analizarMp3(cuadros([0xf3, 0x80, 0x00], 208, 5))).toMatchObject({ frecuencia: 22050, canales: 2, duracion: (5 * 576) / 22050 });
    expect(analizarMp3(cuadros([0xe3, 0x80, 0xc0], 417, 5))).toMatchObject({ frecuencia: 11025, canales: 1 });
  });
  it('salta el cuadro Xing, Info o VBRI en cada variante', () => {
    expect(analizarMp3(cuadros([0xfb, 0x90, 0x00], 417, 5, 'Xing', 36))!.inicio).toBe(417);
    expect(analizarMp3(cuadros([0xfb, 0x90, 0xc0], 417, 5, 'Info', 21))!.inicio).toBe(417);
    expect(analizarMp3(cuadros([0xf3, 0x80, 0x00], 208, 5, 'Xing', 21))!.inicio).toBe(208);
    expect(analizarMp3(cuadros([0xf3, 0x80, 0xc0], 208, 5, 'Xing', 13))!.inicio).toBe(208);
    expect(analizarMp3(cuadros([0xfb, 0x90, 0x00], 417, 5, 'VBRI', 36))!.inicio).toBe(417);
  });
  it('un archivo con solo el cuadro informativo no tiene audio', () => {
    expect(analizarMp3(cuadros([0xfb, 0x90, 0x00], 417, 1, 'Info', 36))).toBeNull();
  });
  it('un archivo cortado no cuenta el cuadro incompleto', () => {
    const b = cuadros([0xfb, 0x90, 0x00], 417, 5);
    expect(analizarMp3(b.slice(0, 417 * 4 + 100))!.fin).toBe(417 * 4);
  });
  it('rechaza lo que no es MP3', () => {
    const t = (x: string) => new Uint8Array(new TextEncoder().encode(x));
    expect(analizarMp3(new Uint8Array(0))).toBeNull();
    expect(analizarMp3(t('<!doctype html><title>404</title>'))).toBeNull();
    expect(analizarMp3(t('RIFF....WAVEfmt '))).toBeNull();
    for (const c of [[0xfb, 0x00, 0], [0xfb, 0xf0, 0], [0xfb, 0x9c, 0], [0xeb, 0x90, 0], [0xfd, 0x90, 0]] as Array<[number, number, number]>) {
      expect(analizarMp3(cuadros(c, 417, 5))).toBeNull();
    }
  });
  it('con bytes al azar nunca falla ni se queda colgado', () => {
    fc.assert(fc.property(fc.uint8Array({ maxLength: 4000 }), (b) => {
      const i = analizarMp3(new Uint8Array(b));
      if (i) expect(i.fin).toBeLessThanOrEqual(b.length);
    }), { numRuns: 2000 });
  });
});
