import MiniSearch from 'minisearch';
import type { Pista } from '../datos/base.ts';

/** «Señor» y «senor» son la misma palabra. */
export const plano = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

let indice: MiniSearch | undefined;
let de: ReadonlyMap<string, Pista> | undefined;

export function buscar(pistas: ReadonlyMap<string, Pista>, texto: string): Pista[] {
  if (plano(texto).trim() === '') return [];
  if (!indice || de !== pistas) {
    indice = new MiniSearch({
      fields: ['titulo', 'interprete', 'album', 'temas', 'letra'],
      extractField: (p, c) => { const x = (p as unknown as Record<string, unknown>)[c]; return Array.isArray(x) ? x.join(' ') : (x as string); },
      processTerm: (t) => plano(t) || null,
      searchOptions: { boost: { titulo: 5, interprete: 2 }, prefix: true, fuzzy: (t) => (t.length > 4 ? 0.2 : 0), combineWith: 'AND' },
    });
    indice.addAll([...pistas.values()]);
    de = pistas;
  }
  return indice.search(texto).map((r) => pistas.get(r.id as string)!);
}
