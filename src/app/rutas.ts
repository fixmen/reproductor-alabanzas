export interface Ruta { readonly camino: string; readonly nombre: string; readonly icono: Icono }
export type Icono = 'inicio' | 'buscar' | 'biblioteca' | 'descargas' | 'ajustes';

export const RUTAS = [
  { camino: '/', nombre: 'Inicio', icono: 'inicio' },
  { camino: '/buscar', nombre: 'Buscar', icono: 'buscar' },
  { camino: '/biblioteca', nombre: 'Biblioteca', icono: 'biblioteca' },
  { camino: '/descargas', nombre: 'Descargas', icono: 'descargas' },
  { camino: '/ajustes', nombre: 'Ajustes', icono: 'ajustes' },
] as const satisfies readonly Ruta[];

/** Quita la barra final y las repetidas: «/buscar/» y «/buscar» son la misma pantalla. */
export function normalizar(camino: string): string {
  const c = `/${camino.split('/').filter(Boolean).join('/')}`;
  return c === '/index.html' ? '/' : c;
}

export function buscarRuta(camino: string): Ruta | undefined {
  const c = normalizar(camino);
  return RUTAS.find((r) => r.camino === c);
}
