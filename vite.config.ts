import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const SALIDA = join(import.meta.dirname, 'dist');

/** Escribe sw.js con la lista de archivos de la app y el hash de cada uno. */
function trabajadorSinInternet(): Plugin {
  const recorrer = (d: string): string[] =>
    readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? recorrer(join(d, n)) : [join(d, n)]));
  return {
    name: 'trabajador-sin-internet',
    apply: 'build',
    closeBundle() {
      const lista = recorrer(SALIDA)
        .map((f) => ({ f, ruta: `/${relative(SALIDA, f).split(sep).join('/')}` }))
        .filter(({ ruta }) => !/^\/(?:tonos\/|_headers$|sw\.js$|version\.json$)/.test(ruta))
        .sort((a, b) => (a.ruta < b.ruta ? -1 : 1))
        .map(({ f, ruta }) => [
          ruta === '/index.html' ? '/' : ruta,
          `sha256-${createHash('sha256').update(readFileSync(f)).digest('base64')}`,
        ]);
      const plantilla = readFileSync(join(import.meta.dirname, 'fase0/sw.plantilla.js'), 'utf8');
      const version = createHash('sha256').update(plantilla + JSON.stringify(lista)).digest('hex').slice(0, 12);
      writeFileSync(join(SALIDA, 'sw.js'), plantilla.replace('__VERSION__', version).replace('__ARCHIVOS__', JSON.stringify(lista)));
      writeFileSync(join(SALIDA, 'version.json'), JSON.stringify({ version }));
    },
  };
}

export default defineConfig({
  root: 'fase0',
  build: { outDir: SALIDA, emptyOutDir: true, target: 'es2022', modulePreload: { polyfill: false }, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  plugins: [trabajadorSinInternet()],
});
