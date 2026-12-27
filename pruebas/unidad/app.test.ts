import { describe, expect, it } from 'vitest';
import { AUSENCIA, conviene, cuantas, MARGEN_APERTURA, tamanoLegible, tiempo } from '../../src/app/estado/decidir.ts';
import { buscarRuta, normalizar, RUTAS } from '../../src/app/rutas.ts';

describe('rutas', () => {
  it('encuentra cada pantalla, con o sin barra final', () => {
    for (const r of RUTAS) {
      expect(buscarRuta(r.camino)).toBe(r);
      expect(buscarRuta(`${r.camino}/`)).toBe(r);
    }
    expect(buscarRuta('/index.html')?.nombre).toBe('Inicio');
  });
  it('lo desconocido no se confunde con otra pantalla', () => {
    for (const c of ['/nada', '/buscar/x', '/Buscar', '/prueba/', '/ajustes.html']) expect(buscarRuta(c)).toBeUndefined();
  });
  it('normaliza barras repetidas', () => expect(normalizar('//a///b/')).toBe('/a/b'));
});

describe('cuándo actualizar', () => {
  const s = { msDesdeApertura: 1000, sonando: false, tocoAlgo: false };
  it('solo recién abierta, en silencio y sin que nadie haya tocado nada', () => {
    expect(conviene(s)).toBe(true);
    expect(conviene({ ...s, sonando: true })).toBe(false);
    expect(conviene({ ...s, tocoAlgo: true })).toBe(false);
    expect(conviene({ ...s, msDesdeApertura: MARGEN_APERTURA })).toBe(false);
    expect(AUSENCIA).toBeGreaterThan(MARGEN_APERTURA);
  });
});

describe('tamaños', () => {
  it.each([[0, '0 MB'], [-1, '0 MB'], [NaN, '0 MB'], [299e6, '299 MB'], [2.14e9, '2.1 GB'], [10e9, '10 GB']])('%d se lee %s', (n, t) => {
    expect(tamanoLegible(n)).toBe(t);
  });
});

describe('textos', () => {
  it.each([[0, '0:00'], [9.9, '0:09'], [75, '1:15'], [3725, '1:02:05'], [-4, '0:00'], [NaN, '0:00']])('%d s se lee %s', (n, t) => expect(tiempo(n)).toBe(t));
  it('cuenta con singular y plural', () => {
    expect(['0', '1', '2'].map((n) => cuantas(Number(n), 'lista', 'listas'))).toEqual(['Ninguna', '1 lista', '2 listas']);
  });
});
