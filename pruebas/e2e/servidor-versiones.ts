/**
 * Servidor solo para pruebas, sobre una construcción con clave de prueba (dist-pruebas).
 * Cada prueba usa su propio nombre (x123.localhost) y tiene su propio estado, para no estorbarse.
 * Se maneja desde /_de/NOMBRE seguido de:
 *  /_publicar/N     existe la versión N de la app; «rota» llega alterada.
 *  /_catalogo/X     cambia lo que se entrega como catálogo: 1, 2, viejo, ajeno, alterado, ninguno.
 *                   «3» trae otro archivo para «Cantaré a Jehová» y «Oíd la voz», y retira los de antes.
 *  /_fallo/X        cómo se portan las descargas: ninguno, alterar, cortar, lento, sinrango, 404.
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { extname, join, normalize } from 'node:path';
import { cuerpoAFirmar, sellar, type Alabanza, type Catalogo } from '../../src/nucleo/catalogo.ts';
import { firmar } from '../../src/nucleo/firma.ts';
import type { FichaArchivo } from '../../src/nucleo/hash.ts';

const RAIZ = join(import.meta.dirname, '../..');
const DIST = join(RAIZ, 'dist-pruebas');
const EC = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const admin = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
const ajena = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
const publica = await crypto.subtle.exportKey('jwk', admin.publicKey);
const r = spawnSync('npx', ['vite', 'build'], { cwd: RAIZ, env: { ...process.env, SALIDA: 'dist-pruebas', CLAVES_PUBLICAS: JSON.stringify([publica]), WORKERS_CI: '' }, shell: process.platform === 'win32' });
if (r.status !== 0 || !existsSync(DIST)) throw new Error(String(r.stderr));

const tonos = JSON.parse(readFileSync(join(RAIZ, 'fase0/src/tonos.json'), 'utf8')) as Array<{ titulo: string; ficha: FichaArchivo }>;
const NOMBRES = ['Santo, Señor', 'Cantaré a Jehová', 'Oíd la voz', 'Ñandú del valle', 'Gloria eterna', 'Roca firme', 'Paz perfecta', 'Día de gozo', 'Luz del alba', 'Amén, amén'];
const alabanza = (i: number): Alabanza => ({
  id: `prueba-${i}`, titulo: NOMBRES[i]!, interprete: 'Coro de Prueba', temas: [i % 2 ? 'gozo' : 'adoración'], duracion: 24, ficha: tonos[i]!.ficha,
  ...(i < 3 ? { album: 'Voces del Valle' } : {}),
  ...(i === 0 ? { autores: 'Letra: Persona de Prueba (1800–1850)', letra: 'Primera línea inventada\nSegunda línea para probar' } : {}),
  derechos: { tipo: 'propia', titular: 'Pruebas', fuente: 'https://example.org/' },
});
const catalogo = (version: number, cuantas: number): Catalogo => ({ formato: 1, version, fecha: '2026-12-27T00:00:00.000Z', alabanzas: Array.from({ length: cuantas }, (_, i) => alabanza(i)) });
const sobre = async (c: Catalogo, k = admin): Promise<string> => sellar(c, await firmar(cuerpoAFirmar(c), k.privateKey));
const CATALOGOS: Record<string, string> = {
  '1': await sobre(catalogo(5, 8)), '2': await sobre(catalogo(6, 10)), viejo: await sobre(catalogo(1, 3)), ajeno: await sobre(catalogo(99, 1), ajena),
};
const corregido = catalogo(7, 8);
CATALOGOS['3'] = await sobre({ ...corregido, alabanzas: corregido.alabanzas.map((a, i) => (i === 1 || i === 2 ? { ...a, ficha: tonos[i + 7]!.ficha } : a)) });
const RETIRADOS = [1, 2].map((i) => `/a/${tonos[i]!.ficha.sha256}.mp3`);
CATALOGOS['alterado'] = CATALOGOS['2']!.replace('"version":6', '"version":60');

const TIPOS: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.mp3': 'audio/mpeg' };
interface Estado { pedidos: string[]; version: string; cual: string; fallo: string }
const estados = new Map<string, Estado>();
function estadoDe(nombre: string): Estado {
  const e = estados.get(nombre) ?? { pedidos: [], version: '1', cual: 'ninguno', fallo: 'ninguno' };
  estados.set(nombre, e);
  return e;
}

const pagina = (version: string): Buffer => Buffer.from(readFileSync(join(DIST, 'index.html'), 'utf8').replace('<html lang="es">', `<html lang="es" data-version="${version}">`));
const huella = (b: Buffer): string => `sha256-${createHash('sha256').update(b).digest('base64')}`;

createServer((q, r) => {
  const ruta = decodeURIComponent(new URL(q.url!, 'http://x').pathname);
  const orden = /^\/_de\/(\w+)\/_(publicar|catalogo|fallo|pedidos)(?:\/(\w+))?$/.exec(ruta);
  if (orden) {
    const e = estadoDe(orden[1]!);
    if (orden[2] === 'pedidos') { r.end(JSON.stringify(e.pedidos)); return; }
    if (orden[2] === 'publicar') e.version = orden[3]!;
    else if (orden[2] === 'catalogo') e.cual = orden[3]!;
    else e.fallo = orden[3]!;
    e.pedidos.length = 0;
    r.end('ok');
    return;
  }
  const { pedidos, version, cual, fallo } = estadoDe((q.headers.host ?? '').split('.')[0]!);
  pedidos.push(ruta + (q.headers.range ? ` ${q.headers.range}` : ''));
  r.setHeader('Cache-Control', 'no-cache');
  try {
    if (ruta === '/catalogo/actual.txt') {
      if (!CATALOGOS[cual]) throw new Error('ninguno');
      r.end(CATALOGOS[cual]);
      return;
    }
    if (ruta.startsWith('/a/')) {
      if (fallo === '404' || (cual === '3' && RETIRADOS.includes(ruta))) throw new Error('404');
      let b = Buffer.from(readFileSync(join(RAIZ, 'web/public/tonos', normalize(ruta.slice(3)))));
      const total = b.length;
      const desde = fallo === 'sinrango' ? 0 : Number(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0);
      if (fallo === 'alterar') b[1000]! ^= 1;
      if (desde > 0) { r.statusCode = 206; r.setHeader('Content-Range', `bytes ${desde}-${total - 1}/${total}`); b = b.subarray(desde); }
      r.setHeader('Content-Type', 'audio/mpeg');
      r.setHeader('Content-Length', b.length);
      if (fallo === 'cortar') { r.write(b.subarray(0, 150_000)); setTimeout(() => r.destroy(), 50); return; }
      if (fallo === 'lento') {
        let i = 0;
        const t = setInterval(() => { if (i >= b.length || r.destroyed) { clearInterval(t); r.end(); return; } r.write(b.subarray(i, i + 40_000)); i += 40_000; }, 150);
        return;
      }
      r.end(b);
      return;
    }
    let cuerpo: Buffer;
    if (ruta === '/' || ['/buscar', '/biblioteca', '/descargas', '/ajustes'].includes(ruta)) cuerpo = pagina(version);
    else if (ruta === '/sw.js') {
      const h = version === 'rota' ? huella(Buffer.from('otra cosa')) : huella(pagina(version));
      cuerpo = Buffer.from(readFileSync(join(DIST, 'sw.js'), 'utf8')
        .replace(/VERSION = '[^']+'/, `VERSION = 'v${version}'`)
        .replace(/\["\/","sha256-[^"]+"\]/, `["/","${h}"]`));
    } else cuerpo = readFileSync(join(DIST, normalize(ruta.endsWith('/') ? `${ruta}index.html` : ruta)));
    r.setHeader('Content-Type', TIPOS[extname(ruta)] ?? 'text/html');
    r.end(cuerpo);
  } catch { r.statusCode = 404; r.end('no existe'); }
}).listen(8788);
writeFileSync(join(DIST, 'listo.txt'), 'ok');
