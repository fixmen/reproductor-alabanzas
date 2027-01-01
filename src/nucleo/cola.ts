/** Operaciones sobre la cola. Siempre devuelven una nueva y dicen dónde quedó la que sonaba. */

export interface Cola { readonly ids: readonly string[]; readonly indice: number }

export const VACIA: Cola = { ids: [], indice: -1 };

export function agregar(c: Cola, ids: readonly string[], donde: 'despues' | 'final'): Cola {
  if (ids.length === 0) return c;
  if (c.ids.length === 0) return { ids: [...ids], indice: 0 };
  const p = donde === 'final' ? c.ids.length : c.indice + 1;
  return { ids: [...c.ids.slice(0, p), ...ids, ...c.ids.slice(p)], indice: c.indice };
}

/** Quitar la que suena deja en su lugar la siguiente (o la última, si era el final). */
export function quitar(c: Cola, i: number): Cola {
  if (i < 0 || i >= c.ids.length) return c;
  const ids = c.ids.filter((_, k) => k !== i);
  if (ids.length === 0) return VACIA;
  const indice = i < c.indice ? c.indice - 1 : c.indice;
  return { ids, indice: Math.min(indice, ids.length - 1) };
}

export function mover(c: Cola, de: number, a: number): Cola {
  const n = c.ids.length;
  if (de === a || de < 0 || a < 0 || de >= n || a >= n) return c;
  const ids = [...c.ids];
  const [x] = ids.splice(de, 1);
  ids.splice(a, 0, x!);
  let indice = c.indice;
  if (de === indice) indice = a;
  else if (de < indice && a >= indice) indice--;
  else if (de > indice && a <= indice) indice++;
  return { ids, indice };
}

/** Desordena lo que falta por sonar; la actual queda primera. */
export function mezclar(c: Cola, azar: () => number = Math.random): Cola {
  if (c.ids.length < 2) return c;
  const resto = c.ids.filter((_, k) => k !== c.indice);
  for (let i = resto.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [resto[i], resto[j]] = [resto[j]!, resto[i]!];
  }
  return { ids: [c.ids[c.indice]!, ...resto], indice: 0 };
}

/** Deshace la mezcla: vuelve al orden de antes, sin perder lo añadido ni revivir lo quitado, aunque haya repetidas. */
export function restablecer(c: Cola, orden: readonly string[]): Cola {
  const quedan = new Map<string, number>();
  for (const id of c.ids) quedan.set(id, (quedan.get(id) ?? 0) + 1);
  const toma = (id: string): boolean => {
    const n = quedan.get(id) ?? 0;
    quedan.set(id, n - 1);
    return n > 0;
  };
  const previas = orden.filter(toma);
  // De atrás hacia delante: lo añadido va al final de la cola.
  const nuevas = c.ids.toReversed().filter(toma).toReversed();
  const ids = [...previas, ...nuevas];
  return { ids, indice: c.indice < 0 ? c.indice : ids.indexOf(c.ids[c.indice]!) };
}

/** Quita de la cola lo que ya no existe, sin perder el lugar. */
export function depurar(c: Cola, existe: (id: string) => boolean): Cola {
  let r = c;
  for (let i = c.ids.length - 1; i >= 0; i--) if (!existe(c.ids[i]!)) r = quitar(r, i);
  return r;
}

/** Posición de la siguiente que se puede tocar, o -1 si no hay. Con «una» es la misma. */
export function siguiente(c: Cola, repetir: 'no' | 'todas' | 'una', disponible: (id: string) => boolean, paso: 1 | -1 = 1): number {
  const n = c.ids.length;
  if (repetir === 'una' && n > 0 && disponible(c.ids[c.indice]!)) return c.indice;
  for (let k = 1; k <= n; k++) {
    const crudo = c.indice + k * paso;
    if (repetir !== 'todas' && (crudo < 0 || crudo >= n)) return -1;
    const i = ((crudo % n) + n) % n;
    if (disponible(c.ids[i]!)) return i;
  }
  return -1;
}
