/** De los MP3 originales a la descarga comprobada, con la herramienta y el servidor de verdad. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { armar } from '../../herramientas/armar-almacen.ts';
import { abrirCatalogo, type Catalogo } from '../../src/nucleo/catalogo.ts';
import { descargar, type Almacen } from '../../src/nucleo/descarga.ts';
import { analizarMp3 } from '../../src/nucleo/mp3.ts';
import { sha256, type Bytes } from '../../src/nucleo/hash.ts';

const TONOS = join(import.meta.dirname, '../../web/public/tonos');
const EC = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const PUERTO = 8791;
const SITIO = `http://localhost:${PUERTO}`;
const raiz = mkdtempSync(join(tmpdir(), 'almacen-'));
const repo = join(raiz, 'repo');
let publica: JsonWebKey;
let privada: JsonWebKey;
let servidor: ChildProcess;
let catalogo: Catalogo;

const ficha = (n: number, mas: object = {}): object => ({
  id: `himno-${n}`, titulo: `Himno ${n}`, interprete: 'Coro de Prueba', temas: ['prueba'], archivo: `${n}.mp3`,
  escuchado: 'Pruebas, 2026-12-27', derechos: { tipo: 'propia', titular: 'Pruebas', fuente: 'https://example.org/' }, ...mas,
});

function publicar(lista: object[], salida: string, claves: JsonWebKey[] = [publica], clave = privada): { ok: boolean; texto: string } {
  writeFileSync(join(repo, 'lista.json'), JSON.stringify(lista));
  const r = spawnSync('node', ['publicar.mjs', 'lista.json', 'himnos', salida, '1000'], {
    cwd: repo, encoding: 'utf8', env: { ...process.env, CLAVE_FIRMA: JSON.stringify(clave), CLAVES_PUBLICAS: JSON.stringify(claves) },
  });
  return { ok: r.status === 0, texto: r.stdout + r.stderr };
}

const recorrer = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? recorrer(join(d, e.name)) : [join(d, e.name)]));

beforeAll(async () => {
  const par = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  publica = await crypto.subtle.exportKey('jwk', par.publicKey);
  privada = await crypto.subtle.exportKey('jwk', par.privateKey);
  await armar(repo);
  const tonos = readdirSync(TONOS).sort().map((n) => readFileSync(join(TONOS, n)));
  const solo = (b: Buffer): Uint8Array => { const m = analizarMp3(new Uint8Array(b))!; return b.subarray(m.inicio, m.fin); };
  // Uno largo, de más de 1 MiB, para que tenga varios trozos.
  writeFileSync(join(repo, 'himnos/1.mp3'), Buffer.concat(tonos.map(solo)));
  writeFileSync(join(repo, 'himnos/2.mp3'), tonos[7]!);

  writeFileSync(join(repo, 'letras/himno-1.txt'), 'Primera línea\r\n\r\nCoro\r\nñandú\r\n\n');
  const r = publicar([ficha(1), ficha(2)], 'salida');
  expect(r.texto).toContain('2 alabanzas');
  expect(r.ok).toBe(true);
  // Lo mismo que hace publicar.yml antes de entregar a Cloudflare.
  copyFileSync(join(repo, 'wrangler.jsonc'), join(repo, 'salida/wrangler.jsonc'));
  copyFileSync(join(repo, '_headers'), join(repo, 'salida/publico/_headers'));
  servidor = spawn('npx', ['wrangler', 'dev', '--port', String(PUERTO), '--show-interactive-dev-session=false', '--config', join(repo, 'salida/wrangler.jsonc')], {
    detached: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  await vi.waitFor(async () => { if (!(await fetch(`${SITIO}/catalogo/actual.txt`)).ok) throw new Error('aún no'); }, { timeout: 60_000, interval: 500 });
  catalogo = await abrirCatalogo(await (await fetch(`${SITIO}/catalogo/actual.txt`)).text(), [publica], 0);
});
afterAll(() => {
  if (servidor?.pid) process.kill(-servidor.pid);
  rmSync(raiz, { recursive: true, force: true });
});

test('el catálogo servido abre con la clave pública y no lleva datos internos', () => {
  expect(catalogo.version).toBe(1000);
  expect(catalogo.alabanzas.map((a) => a.id)).toEqual(['himno-1', 'himno-2']);
  expect(catalogo.alabanzas.map((a) => a.letra)).toEqual(['Primera línea\n\nCoro\nñandú', undefined]);
  expect(JSON.stringify(catalogo)).not.toMatch(/escuchado|\.mp3|2026-12-27, /);
});

test('la clave privada no aparece en nada de lo que se sirve', () => {
  for (const f of recorrer(join(repo, 'salida'))) expect(readFileSync(f).includes(privada.d!)).toBe(false);
  expect(recorrer(join(repo, 'salida/publico')).length).toBe(4);
});

test('una descarga cortada se completa aunque el servidor no sepa reanudar', async () => {
  const f = catalogo.alabanzas[0]!.ficha;
  expect(f.trozos.length).toBeGreaterThan(1);
  let disco = new Uint8Array(0) as Bytes;
  const almacen: Almacen = {
    escribir: async (_, p, d) => { const n = new Uint8Array(Math.max(disco.length, p + d.length)); n.set(disco); n.set(d, p); disco = n; },
    leer: async (_, i, fin) => disco.slice(i, fin),
    tamano: async () => disco.length,
    recortar: async (_, t) => { disco = disco.slice(0, t); },
    borrar: async () => { disco = new Uint8Array(0); },
  };
  const hechos = new Set<number>();
  const progreso = { comprobados: async () => new Set(hechos), anotar: async (_: string, t: number) => { hechos.add(t); }, olvidar: async () => { hechos.clear(); } };
  const url = `${SITIO}/a/${f.sha256}.mp3`;
  const corte = new AbortController();
  expect(await descargar(url, f, almacen, progreso, { pedir: fetch, senal: corte.signal, alAvanzar: () => corte.abort() })).toEqual({ estado: 'pausada' });
  expect([...hechos]).toEqual([0]);
  expect(await descargar(url, f, almacen, progreso, { pedir: fetch })).toEqual({ estado: 'lista' });
  expect(await sha256(disco)).toBe(f.sha256);
});

test('cabeceras: el audio no caduca, el catálogo siempre se revalida y nada se puede alterar en el camino', async () => {
  const audio = await fetch(`${SITIO}/a/${catalogo.alabanzas[1]!.ficha.sha256}.mp3`);
  expect(audio.headers.get('cache-control')).toMatch(/immutable.*no-transform/);
  expect(audio.headers.get('content-type')).toBe('audio/mpeg');
  const cat = await fetch(`${SITIO}/catalogo/actual.txt`);
  expect(cat.headers.get('cache-control')).toMatch(/max-age=0, must-revalidate, no-transform/);
  for (const r of [audio, cat]) {
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  }
  for (const n of ['/', '/lista.json', '/a/', '/wrangler.jsonc', '/publicar.mjs']) expect((await fetch(SITIO + n)).status, n).toBe(404);
});

test.each([
  ['sin permiso anotado', () => ficha(2, { derechos: undefined }), /derechos/],
  ['sin haberse escuchado', () => ficha(2, { escuchado: '' }), /falta anotar quién lo escuchó/],
  ['fuera de la carpeta', () => ficha(2, { archivo: '../publicar.mjs' }), /carpeta de himnos/],
  ['que no es un MP3', () => ficha(2, { archivo: 'falso.mp3' }), /no es un MP3/],
  ['con el identificador repetido', () => ficha(2, { id: 'himno-1' }), /repetidos/],
])('no publica un himno %s', (_, malo, motivo) => {
  writeFileSync(join(repo, 'himnos/falso.mp3'), 'esto no es audio');
  const r = publicar([ficha(1), malo()], `mala-${Math.random()}`);
  expect(r.ok).toBe(false);
  expect(r.texto).toMatch(motivo);
});

test('cambio de clave: firma con la de reserva; con una desconocida no publica', async () => {
  const par = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  const reserva = await crypto.subtle.exportKey('jwk', par.publicKey);
  const suPrivada = await crypto.subtle.exportKey('jwk', par.privateKey);
  const no = publicar([ficha(2)], 'ajena', [publica], suPrivada);
  expect(no.ok).toBe(false);
  expect(no.texto).toMatch(/no conoce esta clave/);
  expect(existsSync(join(repo, 'ajena'))).toBe(false);

  expect(publicar([ficha(2)], 'reserva', [publica, reserva], suPrivada).ok).toBe(true);
  const sobre = readFileSync(join(repo, 'reserva/publico/catalogo/actual.txt'), 'utf8');
  expect((await abrirCatalogo(sobre, [publica, reserva], 0)).alabanzas).toHaveLength(1);
  // Cuando la app ya solo acepte la nueva, lo firmado con la vieja deja de valer.
  const viejo = readFileSync(join(repo, 'salida/publico/catalogo/actual.txt'), 'utf8');
  await expect(abrirCatalogo(viejo, [reserva], 0)).rejects.toMatchObject({ motivo: 'firma' });
});
