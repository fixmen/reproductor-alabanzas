/**
 * El catálogo público: un texto con la firma en la primera línea y los datos en la segunda.
 * Un hash detecta cambios; la firma demuestra que la lista de hashes la hizo el administrador.
 */
import * as v from 'valibot';
import { firmaValida } from './firma.ts';
import { fichaValida, type Bytes, type FichaArchivo } from './hash.ts';

const texto = (max: number) => v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(max));

const Alabanza = v.strictObject({
  id: v.pipe(v.string(), v.regex(/^[a-z0-9-]{3,80}$/)),
  titulo: texto(150),
  interprete: texto(150),
  /** Quién escribió la letra y la música, tal como se muestra. */
  autores: v.optional(texto(400)),
  album: v.optional(texto(150)),
  temas: v.pipe(v.array(texto(40)), v.maxLength(10)),
  letra: v.optional(texto(20_000)),
  duracion: v.pipe(v.number(), v.minValue(1), v.maxValue(6 * 3600)),
  ficha: v.custom<FichaArchivo>(fichaValida),
  derechos: v.strictObject({
    tipo: v.picklist(['dominio-publico', 'permiso', 'creative-commons', 'propia']),
    titular: texto(200),
    fuente: v.pipe(v.string(), v.url(), v.startsWith('https://')),
  }),
});

const Datos = v.pipe(
  v.strictObject({
    formato: v.literal(1),
    version: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
    fecha: v.pipe(v.string(), v.isoTimestamp()),
    alabanzas: v.pipe(v.array(Alabanza), v.maxLength(20_000)),
  }),
  v.check((d) => new Set(d.alabanzas.map((a) => a.id)).size === d.alabanzas.length, 'Hay identificadores repetidos'),
);

export type Alabanza = v.InferOutput<typeof Alabanza>;
export type Catalogo = v.InferOutput<typeof Datos>;

/** Más que esto no es un catálogo: es un intento de llenar la memoria. */
export const MAX_CATALOGO = 30 * 1024 * 1024;

export class CatalogoRechazado extends Error {
  readonly motivo: 'forma' | 'firma' | 'datos' | 'viejo';
  constructor(motivo: CatalogoRechazado['motivo'], detalle: string) {
    super(detalle);
    this.motivo = motivo;
  }
}

const aBytes = (s: string): Bytes => new Uint8Array(new TextEncoder().encode(s));

export function validar(datos: unknown): Catalogo {
  const r = v.safeParse(Datos, datos);
  if (!r.success) {
    const i = r.issues[0];
    throw new CatalogoRechazado('datos', `${v.getDotPath(i) ?? 'catálogo'}: ${i.message}`);
  }
  return r.output;
}

/** Comprueba la firma ANTES de interpretar los datos. */
export async function abrirCatalogo(sobre: string, claves: readonly JsonWebKey[], versionActual: number): Promise<Catalogo> {
  const corte = sobre.indexOf('\n');
  if (corte < 1 || sobre.length > MAX_CATALOGO) throw new CatalogoRechazado('forma', 'No parece un catálogo');
  const cuerpo = sobre.slice(corte + 1);
  let firma: Bytes;
  try {
    firma = Uint8Array.from(atob(sobre.slice(0, corte)), (c) => c.charCodeAt(0));
  } catch {
    throw new CatalogoRechazado('forma', 'La firma no se puede leer');
  }
  const datos = aBytes(cuerpo);
  let buena = false;
  // Dos claves: la actual y la de reserva, para poder cambiarla sin dejar a nadie fuera.
  for (const c of claves) buena ||= await firmaValida(datos, firma, c);
  if (!buena) throw new CatalogoRechazado('firma', 'La firma no es del administrador');
  const c = validar(JSON.parse(cuerpo));
  if (c.version < versionActual) throw new CatalogoRechazado('viejo', `Llegó la versión ${c.version} y ya se tiene la ${versionActual}`);
  return c;
}

export function sellar(c: Catalogo, firma: Bytes): string {
  return `${btoa(String.fromCharCode(...firma))}\n${JSON.stringify(c)}`;
}
export const cuerpoAFirmar = (c: Catalogo): Bytes => aBytes(JSON.stringify(c));
