/** Dónde está el catálogo. Vacío = el mismo dominio de la app. */
export const ORIGEN: string = __ORIGEN__;
/** Claves públicas aceptadas: la actual y la de reserva. Sin claves no se acepta ningún catálogo. */
export const CLAVES: readonly JsonWebKey[] = __CLAVES__;
