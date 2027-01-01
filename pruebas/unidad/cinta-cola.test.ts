import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { corte, LARGO_REPETIDA, planear, ubicar, type Medio, type Repetir } from '../../src/nucleo/cinta.ts';
import { agregar, depurar, mezclar, mover, quitar, restablecer, siguiente, VACIA, type Cola } from '../../src/nucleo/cola.ts';

const medio = (n: number, segundos = 100, frecuencia = 44100): Medio => ({
  sha256: String(n), inicio: 10, fin: 10 + segundos * 100, duracion: segundos, frecuencia, canales: 2, paso: 0.5,
  marcas: Uint32Array.from({ length: segundos * 2 }, (_, i) => 10 + i * 50),
});
const A = medio(1), B = medio(2, 50), C = medio(3, 30);

describe('cinta', () => {
  it('une las pistas sin huecos', () => {
    expect(planear([A, B, C], 0, 0, 'no').map((t) => [t.indice, t.t0, t.duracion])).toEqual([[0, 0, 100], [1, 100, 50], [2, 150, 30]]);
  });
  it('empieza en el byte de la marca pedida', () => {
    const [t] = planear([A, B], 0, 42.3, 'no');
    expect(t).toMatchObject({ segundo: 42, desde: 10 + 84 * 50, duracion: 58, hasta: A.fin });
    expect(corte(A, 9999).segundo).toBe(99.5);
    expect(corte(A, -5)).toEqual({ byte: 10, segundo: 0 });
    expect(corte({ ...A, marcas: new Uint32Array() }, 5).byte).toBe(10);
  });
  it('salta las que no están en el dispositivo', () => {
    expect(planear([undefined, B, undefined, C], 0, 7, 'no').map((t) => t.indice)).toEqual([1, 3]);
    for (const r of ['no', 'una', 'todas'] as Repetir[]) expect(planear([undefined, undefined], 0, 0, r)).toEqual([]);
  });
  it('un cambio de formato corta la cinta', () => {
    expect(planear([A, medio(9, 10, 48000), C], 0, 0, 'no').map((t) => t.indice)).toEqual([0]);
    expect(planear([A, { ...B, canales: 1 }], 0, 0, 'no')).toHaveLength(1);
  });
  it('repetir alarga la cinta 12 horas', () => {
    const una = planear([A, B], 1, 10, 'una');
    expect(new Set(una.map((t) => t.indice))).toEqual(new Set([1]));
    expect(una[1]).toMatchObject({ segundo: 0, duracion: 50 });
    const todas = planear([A, B, C], 1, 0, 'todas');
    expect(todas.slice(0, 4).map((t) => t.indice)).toEqual([1, 2, 0, 1]);
    for (const x of [una, todas]) expect(x.at(-1)!.t0 + x.at(-1)!.duracion).toBeGreaterThanOrEqual(LARGO_REPETIDA);
  });
  it('fuera de la cola no hay cinta', () => {
    expect(planear([A], 1, 0, 'no')).toEqual([]);
    expect(planear([A], -1, 0, 'no')).toEqual([]);
    expect(ubicar([], 3)).toBeUndefined();
  });
  it('siempre se sabe qué suena, en cualquier segundo', () => {
    fc.assert(fc.property(
      fc.array(fc.option(fc.integer({ min: 1, max: 300 }), { nil: undefined }), { minLength: 1, maxLength: 12 }),
      fc.nat(11), fc.integer({ min: 0, max: 299 }), fc.double({ min: 0, max: 5000, noNaN: true }),
      (d, i, s, t) => {
        const cola = d.map((x, k) => (x === undefined ? undefined : medio(k, x)));
        const plan = planear(cola, i % d.length, s, 'no');
        let fin = 0;
        for (const x of plan) { expect(x.t0).toBeCloseTo(fin, 6); expect(x.desde).toBeLessThan(x.hasta); expect(x.duracion).toBeGreaterThan(0); fin += x.duracion; }
        const u = ubicar(plan, t);
        if (plan.length === 0) { expect(u).toBeUndefined(); return; }
        const x = plan[u!.tramo]!;
        expect(u!.indice).toBe(x.indice);
        expect(u!.segundo).toBeGreaterThanOrEqual(x.segundo);
        expect(u!.segundo).toBeLessThanOrEqual(x.segundo + x.duracion);
        if (t < fin) expect(t).toBeGreaterThanOrEqual(x.t0);
      },
    ), { numRuns: 3000 });
  });
});

describe('cola', () => {
  const c = (s: string, indice: number): Cola => ({ ids: [...s], indice });
  it('añade después de la actual o al final', () => {
    expect(agregar(VACIA, ['a'], 'final')).toEqual(c('a', 0));
    expect(agregar(c('abc', 1), ['x', 'y'], 'despues')).toEqual(c('abxyc', 1));
    expect(agregar(c('abc', 1), ['x'], 'final')).toEqual(c('abcx', 1));
    expect(agregar(c('a', 0), [], 'final')).toEqual(c('a', 0));
  });
  it('quitar la actual deja la siguiente', () => {
    expect(quitar(c('abc', 1), 1)).toEqual(c('ac', 1));
    expect(quitar(c('abc', 2), 2)).toEqual(c('ab', 1));
    expect(quitar(c('abc', 2), 0)).toEqual(c('bc', 1));
    expect(quitar(c('a', 0), 0)).toBe(VACIA);
    expect(quitar(c('a', 0), 5)).toEqual(c('a', 0));
  });
  it('mover nunca cambia la que suena ni pierde ninguna', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 20 }), fc.nat(19), fc.integer({ min: -2, max: 21 }), fc.integer({ min: -2, max: 21 }), (n, i, de, a) => {
      const x: Cola = { ids: Array.from({ length: n }, (_, k) => String(k)), indice: i % n };
      const y = mover(x, de, a);
      expect(y.ids[y.indice]).toBe(x.ids[x.indice]);
      expect([...y.ids].sort()).toEqual([...x.ids].sort());
    }), { numRuns: 1000 });
  });
  it('deshacer la mezcla conserva lo añadido, no revive lo quitado y respeta las repetidas', () => {
    const orden = [...'abca'];
    expect(restablecer(c('cbaa', 0), orden)).toEqual(c('abca', 2));
    expect(restablecer(c('cba', 0), orden)).toEqual(c('abc', 2)); // se quitó una «a»
    expect(restablecer(c('caxba', 2), orden)).toEqual(c('abcax', 4)); // se añadió «x»
    expect(restablecer(c('baa', 0), [...'ab'])).toEqual(c('aba', 1)); // se añadió otra «a»
    expect(restablecer(VACIA, orden)).toEqual(VACIA);
    fc.assert(fc.property(fc.array(fc.constantFrom('a', 'b', 'c', 'd'), { minLength: 1, maxLength: 12 }), fc.array(fc.constantFrom('a', 'b', 'x')), fc.nat(), (orden, ids, k) => {
      const cola = { ids: [...ids, orden[0]!], indice: k % (ids.length + 1) };
      const r = restablecer(cola, orden);
      expect([...r.ids].toSorted()).toEqual([...cola.ids].toSorted());
      expect(r.ids[r.indice]).toBe(cola.ids[cola.indice]);
    }));
  });
  it('mezclar conserva todas y deja primera la que suena', () => {
    const m = mezclar(c('abcdefgh', 3), () => 0);
    expect(m.ids[0]).toBe('d');
    expect(m.indice).toBe(0);
    expect([...m.ids].sort().join('')).toBe('abcdefgh');
    expect(m.ids.join('')).not.toBe('dabcefgh');
    expect(mezclar(c('a', 0))).toEqual(c('a', 0));
    expect(mezclar(c('abc', 1)).ids).toHaveLength(3);
  });
  it('depurar quita lo borrado', () => expect(depurar(c('abcd', 2), (x) => x !== 'a' && x !== 'c')).toEqual(c('bd', 1)));
  it('la siguiente salta las que no están, en ambos sentidos', () => {
    const hay = (x: string): boolean => 'ace'.includes(x);
    expect(siguiente(c('abcde', 0), 'no', hay)).toBe(2);
    expect(siguiente(c('abcde', 4), 'no', hay)).toBe(-1);
    expect(siguiente(c('abcde', 4), 'todas', hay)).toBe(0);
    expect(siguiente(c('abcde', 2), 'una', hay)).toBe(2);
    expect(siguiente(c('abcde', 1), 'una', hay)).toBe(2);
    expect(siguiente(c('abcde', 2), 'no', hay, -1)).toBe(0);
    expect(siguiente(c('abcde', 0), 'todas', hay, -1)).toBe(4);
    expect(siguiente(c('abcde', 0), 'no', hay, -1)).toBe(-1);
    expect(siguiente(c('bd', 0), 'todas', hay)).toBe(-1);
    expect(siguiente(VACIA, 'todas', hay)).toBe(-1);
  });
});
