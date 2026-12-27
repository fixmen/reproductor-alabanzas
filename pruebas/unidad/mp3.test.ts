import * as fc from 'fast-check';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ajustarVolumen, analizarMp3 } from '../../src/nucleo/mp3.ts';

const DIR = 'web/public/tonos';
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

describe('volumen sin recomprimir', () => {
  it('subir y bajar lo mismo devuelve el archivo idéntico', () => {
    for (const t of tonos.slice(0, 3)) {
      const i = analizarMp3(t)!;
      const original = t.slice(i.inicio, i.fin);
      for (const pasos of [-4, 3]) {
        const otro = ajustarVolumen(t, i, pasos);
        expect(otro).toHaveLength(original.length);
        expect(otro).not.toEqual(original);
        const j = analizarMp3(otro)!;
        expect(j).toMatchObject({ inicio: 0, fin: otro.length, duracion: i.duracion });
        expect(ajustarVolumen(otro, j, -pasos)).toEqual(original);
      }
      expect(ajustarVolumen(t, i, 0)).toEqual(original);
    }
  });
  it.each([
    ['MPEG 1 estéreo', [0xfb, 0x90, 0x00], 417, 4, 20], ['MPEG 1 mono', [0xfb, 0x90, 0xc0], 417, 2, 18],
    ['MPEG 2 estéreo', [0xf3, 0x80, 0x00], 208, 2, 10], ['MPEG 2 mono', [0xf3, 0x80, 0xc0], 208, 1, 9],
  ] as const)('%s: toca solo el campo de ganancia y respeta el silencio', (_n, cab, largo, campos, antes) => {
    const b = cuadros([...cab] as [number, number, number], largo, 3);
    const paso = antes >= 18 ? 59 : 63;
    const poner = (v: number): void => { for (let c = 0; c < 3; c++) for (let g = 0; g < campos; g++) for (let k = 0; k < 8; k++) {
      const bit = (c * largo + 4) * 8 + antes + g * paso + 21 + k;
      b[bit >> 3] = (b[bit >> 3]! & ~(128 >> (bit & 7))) | ((v >> (7 - k)) & 1 ? 128 >> (bit & 7) : 0);
    } };
    const info = { inicio: 0, fin: b.length };
    expect(ajustarVolumen(b, info, 5)).toEqual(b); // ganancia 0: silencio
    poner(100);
    const mas = ajustarVolumen(b, info, 5);
    poner(105);
    expect(mas).toEqual(b);
    poner(254);
    const tope = ajustarVolumen(b, info, 9);
    poner(255);
    expect(tope).toEqual(b);
  });
  it('recalcula la suma de control donde la hay', () => {
    const b = cuadros([0xfa, 0x90, 0x00], 417, 2);
    const uno = ajustarVolumen(b, { inicio: 0, fin: b.length }, 0);
    expect(uno.slice(4, 6)).not.toEqual(b.slice(4, 6));
    expect(ajustarVolumen(uno, { inicio: 0, fin: uno.length }, 0)).toEqual(uno);
  });
});

describe('marcas para saltar', () => {
  it('cada marca cae en el principio de un cuadro y a su tiempo exacto', () => {
    for (const t of tonos.slice(0, 2)) {
      const i = analizarMp3(t)!;
      expect(i.marcas[0]).toBe(i.inicio);
      expect(i.paso).toBeCloseTo(0.5224, 3);
      i.marcas.forEach((m, k) => {
        const resto = analizarMp3(new Uint8Array(t.slice(m)))!;
        expect(resto.inicio).toBe(0);
        expect(resto.duracion).toBeCloseTo(i.duracion - k * i.paso, 6);
      });
    }
  });
});
