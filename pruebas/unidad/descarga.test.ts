import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { descargar, ESPERAS, trozosMalos } from '../../src/nucleo/descarga.ts';
import { crearFicha } from '../../src/nucleo/hash.ts';
import { AlmacenMemoria, ProgresoMemoria, caso, datosPrueba, servidor, type Fallo } from './apoyo.ts';

const sinEspera = async (): Promise<void> => {};

describe('descarga normal', () => {
  it('guarda el archivo exacto con una sola petición', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const s = servidor(datos);
    const avances: number[] = [];
    const r = await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, alAvanzar: (n) => avances.push(n) });
    expect(r).toEqual({ estado: 'lista' });
    expect(almacen.archivos.get(ficha.sha256)).toEqual(datos);
    expect(s.peticiones).toEqual(['']);
    expect(avances).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it.each([1, 9, 10, 11, 20])('funciona con archivos de %i bytes, en el límite del trozo', async (n) => {
    const { datos, ficha, almacen, progreso } = await caso(n);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir })).toEqual({ estado: 'lista' });
    expect(almacen.archivos.get(ficha.sha256)).toEqual(datos);
  });

  it('pide sin caché, sin credenciales y sin seguir redirecciones', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const s = servidor(datos);
    const pedir = vi.fn(s.pedir);
    await descargar('u', ficha, almacen, progreso, { pedir });
    expect(pedir.mock.calls[0]![1]).toMatchObject({ cache: 'no-store', credentials: 'omit', redirect: 'error' });
  });

  it('no pide nada si ya está completa', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir });
    const s = servidor(datos);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir })).toEqual({ estado: 'lista' });
    expect(s.peticiones).toEqual([]);
  });

  it('acepta un cuerpo entregado en un único bloque', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos, [], { paso: 1000 }).pedir })).toEqual({ estado: 'lista' });
  });
});

describe('cortes de red', () => {
  it('se puede cortar en CADA byte y siempre termina bien, sin repetir trozos', async () => {
    for (let corte = 0; corte < 95; corte++) {
      const { datos, ficha, almacen, progreso } = await caso();
      const s = servidor(datos, [{ cortarEn: corte }]);
      const r = await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera });
      expect(r, `corte en ${corte}`).toEqual({ estado: 'lista' });
      const guardados = almacen.escrituras.map(([p]) => p);
      expect(new Set(guardados).size, `trozos repetidos con corte en ${corte}`).toBe(guardados.length);
      expect(almacen.archivos.get(ficha.sha256)).toEqual(datos);
    }
  });

  it('espera cada vez más y se rinde como «sin_red»', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const esperas: number[] = [];
    const s = servidor(datos, Array.from({ length: 9 }, () => ({ caida: true })));
    const r = await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: async (ms) => { esperas.push(ms); } });
    expect(r).toEqual({ estado: 'sin_red' });
    expect(esperas).toEqual([...ESPERAS]);
    expect(s.peticiones).toHaveLength(4);
  });

  it('si avanza entre cortes no se rinde', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const s = servidor(datos, Array.from({ length: 9 }, () => ({ cortarEn: 12 })));
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera })).toEqual({ estado: 'lista' });
  });

  it('reanuda después de cerrar la app', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos, Array.from({ length: 9 }, (_, i) => i === 0 ? { cortarEn: 45 } : { caida: true })).pedir, esperar: sinEspera });
    const s = servidor(datos);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir })).toEqual({ estado: 'lista' });
    expect(s.peticiones).toEqual(['bytes=40-']);
  });
});

describe('servidores que se portan mal', () => {
  it('soporta un servidor que ignora la reanudación', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const s = servidor(datos, [{ cortarEn: 45 }], { sinRango: true });
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera })).toEqual({ estado: 'lista' });
    expect(new Set(almacen.escrituras.map(([p]) => p)).size).toBe(almacen.escrituras.length);
  });
  it.each([400, 403, 404, 410, 416])('no insiste ante un %i', async (estado) => {
    const { datos, ficha, almacen, progreso } = await caso();
    const s = servidor(datos, [{ estado }]);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera })).toEqual({ estado: 'rechazada', codigo: estado });
    expect(s.peticiones).toHaveLength(1);
  });
  it.each([408, 429, 500, 503])('reintenta ante un %i', async (estado) => {
    const { datos, ficha, almacen, progreso } = await caso();
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos, [{ estado }]).pedir, esperar: sinEspera })).toEqual({ estado: 'lista' });
  });
  it('no acepta un rango distinto del pedido', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const s = servidor(datos, [{ cortarEn: 45 }, { rangoFalso: true }]);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera })).toEqual({ estado: 'lista' });
    expect(s.peticiones).toHaveLength(3);
  });
  it('no acepta un 206 sin Content-Range ni una respuesta vacía', async () => {
    const { ficha, almacen, progreso } = await caso();
    await progreso.anotar(ficha.sha256, 0);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: async () => new Response('x', { status: 206 }), esperar: sinEspera })).toEqual({ estado: 'sin_red' });
    expect(await descargar('u', ficha, almacen, progreso, { pedir: async () => new Response(null, { status: 200 }), esperar: sinEspera })).toEqual({ estado: 'sin_red' });
  });
  it.each(['x bytes 10-94/95', 'bytes 10-94/95 y algo más', 'bytes -10/95', ''])('no acepta un rango mal escrito: «%s»', async (rango) => {
    const { datos, ficha, almacen, progreso } = await caso();
    await progreso.anotar(ficha.sha256, 0);
    const pedir = async (): Promise<Response> => new Response(datos.slice(10), { status: 206, headers: { 'Content-Range': rango } });
    expect(await descargar('u', ficha, almacen, progreso, { pedir, esperar: sinEspera })).toEqual({ estado: 'sin_red' });
    expect(almacen.escrituras).toEqual([]);
  });
  it('si quedaron anotados trozos que la ficha ya no tiene, no cuentan como avance', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    for (const i of [10, 11, 40]) await progreso.anotar(ficha.sha256, i);
    const avances: number[] = [];
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir, alAvanzar: (n) => avances.push(n) })).toEqual({ estado: 'lista' });
    expect(avances).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
  it('pausar durante la espera de un reintento responde al momento', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const c = new AbortController();
    setTimeout(() => c.abort(), 20);
    const antes = performance.now();
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos, [{ caida: true }]).pedir, senal: c.signal })).toEqual({ estado: 'pausada' });
    expect(performance.now() - antes).toBeLessThan(ESPERAS[0] / 2);
  });
  it('una página de error entregada como si fuera audio nunca queda lista', async () => {
    const { ficha, almacen, progreso } = await caso();
    const r = await descargar('u', ficha, almacen, progreso, { pedir: async () => new Response('<html>'.repeat(50)), esperar: sinEspera });
    expect(r).toEqual({ estado: 'danada', trozo: 0 });
    expect(almacen.escrituras).toEqual([]);
  });
});

describe('datos alterados', () => {
  it('detecta un byte cambiado en CUALQUIER posición y repite solo ese trozo', async () => {
    for (let b = 0; b < 95; b += 3) {
      const { datos, ficha, almacen, progreso } = await caso();
      const s = servidor(datos, [{ alterar: b }]);
      expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera })).toEqual({ estado: 'lista' });
      const t = Math.floor(b / 10);
      expect(s.peticiones).toEqual(['', t === 0 ? '' : `bytes=${t * 10}-`]);
      expect(almacen.archivos.get(ficha.sha256)).toEqual(datos);
    }
  });
  it('tras 3 fallos del mismo trozo la marca dañada y no guarda el malo', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const s = servidor(datos, Array.from({ length: 9 }, () => ({ alterar: 33 })));
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera })).toEqual({ estado: 'danada', trozo: 3 });
    expect(s.peticiones).toHaveLength(3);
    expect(await progreso.comprobados(ficha.sha256)).toEqual(new Set([0, 1, 2]));
  });
  it('si el disco guardó mal, la relectura lo descubre y lo repara', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir });
    almacen.archivos.get(ficha.sha256)![52]! ^= 1;
    expect(await trozosMalos(ficha, almacen)).toEqual([5]);
    const s = servidor(datos);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir })).toEqual({ estado: 'lista' });
    expect(s.peticiones).toEqual(['bytes=50-']);
    expect(almacen.archivos.get(ficha.sha256)).toEqual(datos);
  });
  it('un disco que siempre guarda mal termina en dañada, no en un bucle', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const leer = almacen.leer.bind(almacen);
    almacen.leer = async (n, a, b) => { const d = await leer(n, a, b); if (a === 20) d[0]! ^= 1; return d; };
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir, esperar: sinEspera })).toEqual({ estado: 'danada', trozo: 2 });
  });
  it('un registro que miente no la da por buena', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    for (let i = 0; i < 14; i++) await progreso.anotar(ficha.sha256, i);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir })).toEqual({ estado: 'lista' });
    expect(almacen.archivos.get(ficha.sha256)).toEqual(datos);
  });
  it('recorta lo que sobre al final', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    almacen.archivos.set(ficha.sha256, new Uint8Array(200));
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir })).toEqual({ estado: 'lista' });
    expect(almacen.archivos.get(ficha.sha256)).toEqual(datos);
  });
});

describe('pausa y espacio', () => {
  it('se puede pausar en cada trozo y reanudar', async () => {
    for (let k = 1; k < 10; k++) {
      const { datos, ficha, almacen, progreso } = await caso();
      const c = new AbortController();
      const r = await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir, senal: c.signal, alAvanzar: (n) => { if (n === k) c.abort(); } });
      expect(r).toEqual({ estado: 'pausada' });
      expect((await progreso.comprobados(ficha.sha256)).size).toBe(k);
      expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir })).toEqual({ estado: 'lista' });
    }
  });
  it('pausada antes de empezar no pide nada', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const s = servidor(datos);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, senal: AbortSignal.abort() })).toEqual({ estado: 'pausada' });
    expect(s.peticiones).toEqual([]);
  });
  it('pausar durante la espera entre reintentos responde al momento', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const c = new AbortController();
    const p = descargar('u', ficha, almacen, progreso, { pedir: servidor(datos, [{ caida: true }]).pedir, senal: c.signal });
    setTimeout(() => c.abort(), 20);
    const t = performance.now();
    expect(await p).toEqual({ estado: 'pausada' });
    expect(performance.now() - t).toBeLessThan(500);
  });
  it('pausar mientras el servidor no responde cancela la petición', async () => {
    const { ficha, almacen, progreso } = await caso();
    const c = new AbortController();
    const p = descargar('u', ficha, almacen, progreso, {
      senal: c.signal,
      pedir: (_u, i) => new Promise((_ok, mal) => i.signal!.addEventListener('abort', () => mal(new DOMException('x', 'AbortError')))),
    });
    setTimeout(() => c.abort(), 5);
    expect(await p).toEqual({ estado: 'pausada' });
  });
  it('con el disco lleno conserva lo comprobado y luego continúa', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    almacen.alEscribir = (p) => { if (p === 60) throw new DOMException('lleno', 'QuotaExceededError'); };
    expect(await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir })).toEqual({ estado: 'sin_espacio' });
    expect((await progreso.comprobados(ficha.sha256)).size).toBe(6);
    almacen.alEscribir = undefined;
    const s = servidor(datos);
    expect(await descargar('u', ficha, almacen, progreso, { pedir: s.pedir })).toEqual({ estado: 'lista' });
    expect(s.peticiones).toEqual(['bytes=60-']);
  });
  it('otro fallo del disco sale a la luz, no se disfraza de falta de red', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    almacen.alEscribir = () => { throw new DOMException('bloqueado', 'InvalidStateError'); };
    await expect(descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir, esperar: sinEspera })).rejects.toThrow('bloqueado');
  });
  it('nunca anota un trozo antes de guardarlo', async () => {
    const { datos, ficha, almacen, progreso } = await caso();
    const orden: string[] = [];
    almacen.alEscribir = (p) => orden.push(`g${p / 10}`);
    const anotar = progreso.anotar.bind(progreso);
    progreso.anotar = async (n, i) => { orden.push(`a${i}`); return anotar(n, i); };
    await descargar('u', ficha, almacen, progreso, { pedir: servidor(datos).pedir });
    expect(orden).toEqual(Array.from({ length: 10 }, (_, i) => [`g${i}`, `a${i}`]).flat());
  });
});

describe('propiedades: con cualquier mezcla de fallos', () => {
  it('«lista» implica archivo idéntico, y al reintentar siempre se completa', async () => {
    const fallo: fc.Arbitrary<Fallo> = fc.oneof(
      fc.record({ cortarEn: fc.nat(600) }),
      fc.record({ alterar: fc.nat(599) }),
      fc.record({ estado: fc.constantFrom(500, 503, 429) }),
      fc.constant({ caida: true }),
      fc.constant({ rangoFalso: true }),
    );
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 600 }), fc.integer({ min: 1, max: 97 }), fc.array(fallo, { maxLength: 12 }),
        fc.boolean(), fc.integer({ min: 1, max: 200 }), fc.uniqueArray(fc.nat(700), { maxLength: 8 }),
        async (n, trozo, fallos, sinRango, paso, mentiras) => {
          const datos = datosPrueba(n);
          const ficha = await crearFicha(datos, trozo);
          const almacen = new AlmacenMemoria();
          const progreso = new ProgresoMemoria();
          for (const m of mentiras) await progreso.anotar(ficha.sha256, m);
          const s = servidor(datos, fallos, { sinRango, paso });
          let r = await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera });
          for (let i = 0; r.estado !== 'lista' && i < 13; i++) {
            r = await descargar('u', ficha, almacen, progreso, { pedir: s.pedir, esperar: sinEspera });
          }
          expect(r).toEqual({ estado: 'lista' });
          expect(almacen.archivos.get(ficha.sha256)).toEqual(datos);
        },
      ),
      { numRuns: 1500 },
    );
  }, 60_000);
});
