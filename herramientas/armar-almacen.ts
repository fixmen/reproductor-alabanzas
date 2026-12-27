/**
 * Arma la carpeta del repositorio privado de himnos: plantilla + herramienta en un solo archivo.
 *   node herramientas/armar-almacen.ts <carpeta nueva>
 */
import { cpSync, copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';

const RAIZ = join(import.meta.dirname, '..');

export async function armar(destino: string): Promise<void> {
  if (existsSync(destino)) throw new Error(`${destino} ya existe`);
  mkdirSync(destino, { recursive: true });
  cpSync(join(RAIZ, 'almacen/plantilla'), destino, { recursive: true });
  copyFileSync(join(RAIZ, 'claves-publicas.txt'), join(destino, 'claves-publicas.txt'));
  for (const d of ['himnos', 'letras']) mkdirSync(join(destino, d));
  await build({
    input: join(RAIZ, 'herramientas/publicar.ts'), platform: 'node',
    output: { file: join(destino, 'publicar.mjs'), format: 'esm', codeSplitting: false },
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Uso: node herramientas/armar-almacen.ts <carpeta nueva>');
  await armar(process.argv[2]);
}
