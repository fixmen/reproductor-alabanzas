import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { crearFicha, cuantosTrozos, fichaValida, limitesTrozo, sha256 } from '../../src/nucleo/hash.ts';
import { firmar, firmaValida } from '../../src/nucleo/firma.ts';
import { datosPrueba } from './apoyo.ts';

const texto = (t: string) => new Uint8Array(new TextEncoder().encode(t));

describe('hash', () => {
  it('coincide con los valores oficiales de SHA-256', async () => {
    expect(await sha256(texto('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256(texto(''))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
  it('los trozos cubren el archivo entero, sin huecos ni solapes', async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 500 }), fc.integer({ min: 1, max: 60 }), async (n, t) => {
      const f = await crearFicha(datosPrueba(n), t);
      expect(f.trozos).toHaveLength(cuantosTrozos(n, t));
      let p = 0;
      for (let i = 0; i < f.trozos.length; i++) { const [a, b] = limitesTrozo(f, i); expect(a).toBe(p); expect(b).toBeGreaterThan(a); p = b; }
      expect(p).toBe(n);
      expect(fichaValida(f)).toBe(true);
    }), { numRuns: 200 });
  });
  it('limitesTrozo rechaza índices imposibles', async () => {
    const f = await crearFicha(datosPrueba(30), 10);
    for (const i of [-1, 3, 1.5, NaN]) expect(() => limitesTrozo(f, i)).toThrow(RangeError);
  });
  it('fichaValida rechaza fichas manipuladas', async () => {
    const f = await crearFicha(datosPrueba(30), 10);
    const malas: unknown[] = [
      null, 7, 'x', {}, { ...f, sha256: 1 }, { ...f, sha256: '../../etc' }, { ...f, sha256: f.sha256.toUpperCase() },
      { ...f, tamano: 0 }, { ...f, tamano: -5 }, { ...f, tamano: 31 }, { ...f, tamano: 1e300 }, { ...f, tamanoTrozo: 0 },
      { ...f, tamanoTrozo: 1.5 }, { ...f, trozos: 'abc' }, { ...f, trozos: f.trozos.slice(1) }, { ...f, trozos: [...f.trozos.slice(1), 'zz'] }, { ...f, trozos: [1, 2, 3] },
      { ...f, tamano: 0, trozos: [] }, { ...f, tamanoTrozo: Infinity, trozos: [] }, { ...f, sha256: [f.sha256] }, { ...f, trozos: [f.trozos[0], [f.trozos[1]], f.trozos[2]] },
    ];
    for (const m of malas) expect(fichaValida(m), JSON.stringify(m)).toBe(false);
  });
});

describe('firma', () => {
  it('acepta la firma buena y rechaza datos, firma o clave cambiados', async () => {
    const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const otro = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pub = await crypto.subtle.exportKey('jwk', par.publicKey);
    const datos = texto('catálogo v7');
    const firma = await firmar(datos, par.privateKey);
    expect(firma).toHaveLength(64);
    expect(await firmaValida(datos, firma, pub)).toBe(true);
    expect(await firmaValida(texto('catálogo v8'), firma, pub)).toBe(false);
    for (const i of [0, 31, 32, 63]) { const f = firma.slice(); f[i]! ^= 1; expect(await firmaValida(datos, f, pub)).toBe(false); }
    expect(await firmaValida(datos, firma.slice(0, 63), pub)).toBe(false);
    expect(await firmaValida(datos, firma, await crypto.subtle.exportKey('jwk', otro.publicKey))).toBe(false);
    expect(await firmaValida(datos, firma, { kty: 'EC' })).toBe(false);
  });
});
