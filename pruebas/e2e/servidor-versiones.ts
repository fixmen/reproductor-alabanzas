/**
 * Sirve dist simulando publicaciones: /_publicar/N hace que exista la versión N;
 * /_publicar/rota publica una cuyo archivo principal llega alterado. Solo para pruebas.
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const DIST = join(import.meta.dirname, '../../dist');
const TIPOS: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.mp3': 'audio/mpeg' };
const pedidos: string[] = [];
let version = '1';

const pagina = (): Buffer => Buffer.from(readFileSync(join(DIST, 'index.html'), 'utf8').replace('<html lang="es">', `<html lang="es" data-version="${version}">`));
const huella = (b: Buffer): string => `sha256-${createHash('sha256').update(b).digest('base64')}`;

createServer((q, r) => {
  const ruta = decodeURIComponent(new URL(q.url!, 'http://x').pathname);
  if (ruta.startsWith('/_publicar/')) { version = ruta.slice(11); pedidos.length = 0; r.end('ok'); return; }
  if (ruta === '/_pedidos') { r.end(JSON.stringify(pedidos)); return; }
  pedidos.push(ruta);
  r.setHeader('Cache-Control', 'no-cache');
  try {
    let cuerpo: Buffer;
    if (ruta === '/') cuerpo = pagina();
    else if (ruta === '/sw.js') {
      const h = version === 'rota' ? huella(Buffer.from('otra cosa')) : huella(pagina());
      cuerpo = Buffer.from(readFileSync(join(DIST, 'sw.js'), 'utf8')
        .replace(/VERSION = '[^']+'/, `VERSION = 'v${version}'`)
        .replace(/\["\/","sha256-[^"]+"\]/, `["/","${h}"]`));
    } else cuerpo = readFileSync(join(DIST, normalize(ruta.endsWith('/') ? `${ruta}index.html` : ruta)));
    r.setHeader('Content-Type', TIPOS[extname(ruta)] ?? 'text/html');
    r.end(cuerpo);
  } catch { r.statusCode = 404; r.end('no existe'); }
}).listen(8788);
