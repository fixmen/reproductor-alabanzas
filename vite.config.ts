import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import { RUTAS } from './src/app/rutas.ts';

const RAIZ = import.meta.dirname;
const SALIDA = join(RAIZ, process.env['SALIDA'] ?? 'dist');
/** Tope del código inicial de la app, comprimido. */
const TOPE_INICIAL = 90 * 1024;
/** El cortafuegos del dominio responde 403 a estas rutas: mejor enterarse aquí que en producción. */
const VETADOS = /\.json|\.sh|\.bson|\.ps1|\.mdb|license|changelog|tsconfig|babel\.config/i;

function recorrer(d: string): string[] {
  return readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? recorrer(join(d, n)) : [join(d, n)]));
}

/** Prepara dist para funcionar sin internet: páginas de cada ruta, sw.js con los hashes, y control de tamaño. */
function paraSinInternet(): Plugin {
  return {
    name: 'para-sin-internet',
    apply: 'build',
    closeBundle() {
      const index = join(SALIDA, 'index.html');
      const html = readFileSync(index, 'utf8');
      const inicial = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)]
        .reduce((s, m) => s + gzipSync(readFileSync(join(SALIDA, m[1]!))).length, 0);
      if (inicial > TOPE_INICIAL) throw new Error(`La app pesa ${inicial} bytes al abrir; el tope es ${TOPE_INICIAL}`);

      const vetado = recorrer(SALIDA).find((f) => VETADOS.test(relative(SALIDA, f)));
      if (vetado) throw new Error(`El cortafuegos bloquearía este archivo: ${vetado}`);

      const lista = recorrer(SALIDA)
        .map((f) => ({ f, ruta: `/${relative(SALIDA, f).split(sep).join('/')}` }))
        .filter(({ ruta }) => !/^\/(?:tonos\/|_headers$)/.test(ruta))
        .sort((a, b) => (a.ruta < b.ruta ? -1 : 1))
        .map(({ f, ruta }) => [
          ruta.replace(/index\.html$/, ''),
          `sha256-${createHash('sha256').update(readFileSync(f)).digest('base64')}`,
        ]);
      const plantilla = readFileSync(join(RAIZ, 'src/sw.plantilla.js'), 'utf8');
      const version = createHash('sha256').update(plantilla + JSON.stringify(lista)).digest('hex').slice(0, 12);
      writeFileSync(join(SALIDA, 'sw.js'), plantilla.replace('__VERSION__', version).replace('__ARCHIVOS__', JSON.stringify(lista)));
      writeFileSync(join(SALIDA, 'version.txt'), version);
      // Una página por ruta: así /buscar responde 200 y una dirección inventada, 404.
      for (const r of RUTAS) if (r.camino !== '/') copyFileSync(index, join(SALIDA, `${r.camino}.html`));
      copyFileSync(index, join(SALIDA, '404.html'));
      console.log(`Código inicial: ${(inicial / 1024).toFixed(1)} KB de ${TOPE_INICIAL / 1024}. Versión ${version}`);
    },
  };
}

/** Las claves públicas y el origen del catálogo. Las de prueba solo entran si se piden, y nunca en producción. */
const claves = process.env['CLAVES_PUBLICAS'] ?? readFileSync(join(RAIZ, 'claves-publicas.txt'), 'utf8').trim();
const origen = process.env['ORIGEN_CATALOGO'] ?? '';
if (process.env['WORKERS_CI'] && process.env['CLAVES_PUBLICAS']) throw new Error('En producción solo valen las claves de claves-publicas.txt');

export default defineConfig({
  root: 'web',
  define: { __CLAVES__: claves || '[]', __ORIGEN__: JSON.stringify(origen) },
  build: {
    outDir: SALIDA, emptyOutDir: true, target: 'es2022', modulePreload: { polyfill: false }, assetsInlineLimit: 0,
    rolldownOptions: { input: { app: join(RAIZ, 'web/index.html'), prueba: join(RAIZ, 'web/prueba/index.html') } },
  },
  worker: { format: 'es' },
  plugins: [svelte({ configFile: join(RAIZ, 'svelte.config.js') }), paraSinInternet()],
});
