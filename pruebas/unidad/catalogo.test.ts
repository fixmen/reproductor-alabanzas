import { beforeAll, describe, expect, it } from 'vitest';
import { pasosDeVolumen } from '../../herramientas/publicar.ts';
import { abrirCatalogo, cuerpoAFirmar, MAX_CATALOGO, sellar, validar, type Catalogo } from '../../src/nucleo/catalogo.ts';
import { firmar } from '../../src/nucleo/firma.ts';
import { crearFicha } from '../../src/nucleo/hash.ts';
import { datosPrueba } from './apoyo.ts';

const EC = { name: 'ECDSA', namedCurve: 'P-256' } as const;
let admin: CryptoKeyPair, reserva: CryptoKeyPair, ajeno: CryptoKeyPair;
let claves: JsonWebKey[];
let base: Catalogo;
beforeAll(async () => {
  const par = () => crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  [admin, reserva, ajeno] = await Promise.all([par(), par(), par()]);
  claves = await Promise.all([admin, reserva].map((k) => crypto.subtle.exportKey('jwk', k.publicKey)));
  base = {
    formato: 1, version: 7, fecha: '2026-12-27T12:00:00.000Z',
    alabanzas: [{ id: 'santo-santo', titulo: 'Santo, Santo', interprete: 'Antonio Shappley', temas: ['adoración'], duracion: 90, ficha: await crearFicha(datosPrueba(99), 50), derechos: { tipo: 'permiso', titular: 'Antonio Shappley', fuente: 'https://editoriallapaz.org/himnos_en_audio.htm' } }],
  };
});
const sellado = async (c: Catalogo, k: CryptoKeyPair = admin) => sellar(c, await firmar(cuerpoAFirmar(c), k.privateKey));
const motivo = (m: string) => expect.objectContaining({ motivo: m });

describe('abrir el catálogo', () => {
  it('acepta la clave actual y la de reserva, con acentos intactos', async () => {
    expect(await abrirCatalogo(await sellado(base), claves, 0)).toEqual(base);
    expect(await abrirCatalogo(await sellado(base, reserva), claves, 7)).toEqual(base);
  });
  it('rechaza una firma ajena, ninguna clave o cualquier letra cambiada', async () => {
    await expect(abrirCatalogo(await sellado(base, ajeno), claves, 0)).rejects.toEqual(motivo('firma'));
    await expect(abrirCatalogo(await sellado(base), [], 0)).rejects.toEqual(motivo('firma'));
    const s = await sellado(base);
    for (let i = s.indexOf('\n') + 1; i < s.length; i += 37) {
      const x = s.slice(0, i) + (s[i] === 'a' ? 'b' : 'a') + s.slice(i + 1);
      await expect(abrirCatalogo(x, claves, 0)).rejects.toEqual(motivo('firma'));
    }
  });
  it('rechaza uno más viejo que el que ya se tiene', async () => {
    await expect(abrirCatalogo(await sellado(base), claves, 8)).rejects.toEqual(motivo('viejo'));
  });
  it('rechaza páginas de error, vacíos y tamaños absurdos', async () => {
    for (const x of ['', '\n', '\n{}', 'hola', '<!doctype html>\n<title>404</title>', '***\n{}', `YQ==\n${'x'.repeat(MAX_CATALOGO)}`]) {
      await expect(abrirCatalogo(x, claves, 0), x.slice(0, 20)).rejects.toEqual(motivo('forma'));
    }
  });
});

describe('validar', () => {
  const con = (x: object) => ({ ...base, alabanzas: [{ ...base.alabanzas[0]!, ...x }] });
  it('nada se publica sin permiso registrado', () => {
    for (const d of [undefined, {}, { tipo: 'permiso', titular: '', fuente: 'https://x.org' }, { tipo: 'youtube', titular: 'x', fuente: 'https://x.org' }, { tipo: 'permiso', titular: 'x', fuente: 'javascript:alert(1)' }]) {
      expect(() => validar(con({ derechos: d })), JSON.stringify(d)).toThrow(/derechos/);
    }
  });
  it('rechaza identificadores raros, campos de más, repetidos y fichas falsas', () => {
    for (const x of [{ id: '../x' }, { id: 'A' }, { titulo: ' ' }, { titulo: 'x'.repeat(151) }, { duracion: 0 }, { extra: 1 }, { ficha: { ...base.alabanzas[0]!.ficha, tamano: 5000 } }]) {
      expect(() => validar(con(x)), JSON.stringify(x)).toThrow();
    }
    expect(() => validar({ ...base, alabanzas: [base.alabanzas[0], base.alabanzas[0]] })).toThrow(/repetidos/);
    expect(() => validar(null)).toThrow(/catálogo/);
    expect(() => validar(con({ autores: '' }))).toThrow(/autores/);
    expect(validar(con({ autores: 'Letra: X' })).alabanzas[0]!.autores).toBe('Letra: X');
    expect(() => validar({ ...base, version: 0 })).toThrow(/version/);
  });
});

describe('volumen parejo', () => {
  it('se acerca al volumen común sin pasar del pico', () => {
    expect(pasosDeVolumen(-16, -3)).toBe(0);
    expect(pasosDeVolumen(-10.4, 0)).toBe(-4);
    expect(pasosDeVolumen(-19, -6)).toBe(2);
    expect(pasosDeVolumen(-19, -1)).toBe(0);
    expect(pasosDeVolumen(-16, 1)).toBe(-1);
  });
});
