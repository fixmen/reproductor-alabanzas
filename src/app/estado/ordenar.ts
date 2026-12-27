/** Orden y agrupación de pistas. Sin navegador, para poder probarlo a fondo. */
export interface Ordenable { readonly id: string; readonly titulo: string; readonly interprete: string; readonly duracion: number }
export const CAMPOS = { titulo: 'Título', interprete: 'Intérprete', guardada: 'Descarga', duracion: 'Duración' } as const;
export type Campo = keyof typeof CAMPOS;

const letras = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

/** Los empates se resuelven siempre por título, también al invertir. */
export function ordenar<P extends Ordenable>(pistas: readonly P[], campo: Campo, alReves: boolean, guardadas: { has(id: string): boolean }): P[] {
  const peso = (p: P): number => (campo === 'duracion' ? p.duracion : guardadas.has(p.id) ? 0 : 1);
  const comparar = (a: P, b: P): number =>
    campo === 'titulo' || campo === 'interprete' ? letras.compare(a[campo], b[campo]) : peso(a) - peso(b);
  return [...pistas].sort((a, b) => (alReves ? -1 : 1) * comparar(a, b) || letras.compare(a.titulo, b.titulo));
}

export interface Grupo<P> { readonly clave: string; readonly nombre: string; readonly pistas: readonly P[] }

/** Junta «Gozo» y «gozo». Se muestra la primera forma que aparece, con mayúscula inicial. */
export function agrupar<P>(pistas: readonly P[], de: (p: P) => readonly string[]): Grupo<P>[] {
  const m = new Map<string, { clave: string; nombre: string; pistas: P[] }>();
  for (const p of pistas) {
    for (const crudo of new Set(de(p).map((t) => t.trim()).filter(Boolean))) {
      const clave = crudo.toLocaleLowerCase('es');
      const g = m.get(clave) ?? { clave, nombre: crudo.charAt(0).toLocaleUpperCase('es') + crudo.slice(1), pistas: [] };
      if (g.pistas.at(-1) !== p) g.pistas.push(p);
      m.set(clave, g);
    }
  }
  return [...m.values()].sort((a, b) => letras.compare(a.nombre, b.nombre));
}

/** Lo que queda entre dos filas, ambas incluidas, sin importar cuál va primero. */
export function tramo(ids: readonly string[], a: string | undefined, b: string): string[] {
  const j = ids.indexOf(b);
  const i = a === undefined ? j : ids.indexOf(a);
  if (j < 0) return [];
  return ids.slice(Math.min(i < 0 ? j : i, j), Math.max(i, j) + 1);
}
