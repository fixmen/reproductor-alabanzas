import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { agrupar, CAMPOS, ordenar, tramo, type Campo } from '../../src/app/estado/ordenar.ts';

const p = (id: string, titulo: string, interprete = 'X', duracion = 10) => ({ id, titulo, interprete, duracion });
const L = [p('1', 'Ñandú', 'Beto', 30), p('2', 'árbol', 'Ana', 20), p('3', 'Zorro', 'ana', 20), p('4', 'Himno 10', 'Beto', 5), p('5', 'Himno 2', 'Beto', 5)];
const de = (c: Campo, r = false, g = new Set(['3', '1'])): string => ordenar(L, c, r, g).map((x) => x.id).join('');

describe('ordenar', () => {
  it('por título, en orden español y con números naturales', () => { expect(de('titulo')).toBe('25413'); expect(de('titulo', true)).toBe('31452'); });
  it('por intérprete sin distinguir mayúsculas, y desempata por título', () => { expect(de('interprete')).toBe('23541'); expect(de('interprete', true)).toBe('54123'); });
  it('por duración', () => { expect(de('duracion')).toBe('54231'); expect(de('duracion', true)).toBe('12354'); });
  it('primero las descargadas', () => { expect(de('guardada')).toBe('13254'); expect(de('guardada', true)).toBe('25413'); });
  it('nunca pierde ni repite pistas, ni toca la lista original', () => {
    fc.assert(fc.property(fc.uniqueArray(fc.record({ id: fc.string({ minLength: 1 }), titulo: fc.string(), interprete: fc.string(), duracion: fc.nat() }), { selector: (x) => x.id }), fc.constantFrom(...(Object.keys(CAMPOS) as Campo[])), fc.boolean(), (xs, c, r) => {
      const antes = [...xs];
      expect(new Set(ordenar(xs, c, r, new Set()))).toEqual(new Set(xs));
      expect(ordenar(xs, c, r, new Set())).toHaveLength(xs.length);
      expect(xs).toEqual(antes);
    }));
  });
});

describe('agrupar', () => {
  it('junta mayúsculas y minúsculas, sin contar dos veces la misma pista', () => {
    const g = agrupar([['gozo', 'Gozo ', ''], ['Gozo'], ['ánimo', 'gozo']], (x) => x);
    expect(g.map((x) => [x.clave, x.nombre, x.pistas.length])).toEqual([['ánimo', 'Ánimo', 1], ['gozo', 'Gozo', 3]]);
  });
  it('sin temas no hay grupos', () => { expect(agrupar([[]], (x: string[]) => x)).toEqual([]); });
});

describe('tramo', () => {
  const ids = ['a', 'b', 'c', 'd'];
  it('incluye los dos extremos en cualquier dirección', () => { expect(tramo(ids, 'b', 'd')).toEqual(['b', 'c', 'd']); expect(tramo(ids, 'd', 'b')).toEqual(['b', 'c', 'd']); });
  it('sin punto de partida, o si ya no se ve, elige solo una', () => { expect(tramo(ids, undefined, 'c')).toEqual(['c']); expect(tramo(ids, 'z', 'c')).toEqual(['c']); expect(tramo(ids, 'a', 'z')).toEqual([]); });
});
