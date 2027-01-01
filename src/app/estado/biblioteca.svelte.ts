import * as v from 'valibot';
import { abrirCatalogo, CatalogoRechazado, MAX_CATALOGO, type Catalogo } from '../../nucleo/catalogo.ts';
import { archivoGuardado, archivosGuardados } from '../../nucleo/opfs.ts';
import { CLAVES, ORIGEN } from '../config.ts';
import { base, type Guardada, type Lista, type Pista } from '../datos/base.ts';
import { taller } from '../datos/taller.ts';
import type { Importado } from '../datos/taller.worker.ts';
import { avisos } from './avisos.svelte.ts';

const Respaldo = v.object({
  app: v.literal('alabanzas'),
  formato: v.literal(1),
  favoritas: v.pipe(v.array(v.pipe(v.string(), v.maxLength(100))), v.maxLength(50_000)),
  listas: v.pipe(v.array(v.object({
    nombre: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
    pistas: v.pipe(v.array(v.pipe(v.string(), v.maxLength(100))), v.maxLength(50_000)),
  })), v.maxLength(1000)),
});

const porTitulo = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
/** Al volver a la app se pregunta por himnos nuevos, pero no más seguido que esto. */
const REVISAR = 10 * 60_000;
/** Un archivo que ya no es de nadie se borra al abrir, si no es reciente: otra ventana podría estar guardándolo. */
const HUERFANO = 24 * 3600_000;
const canal = 'BroadcastChannel' in globalThis ? new BroadcastChannel('alabanzas-biblioteca') : undefined;

class Biblioteca {
  lista = $state(false);
  error = $state('');
  catalogo = $state.raw<Catalogo | undefined>();
  guardadas = $state.raw<ReadonlyMap<string, Guardada>>(new Map());
  favoritas = $state.raw<ReadonlySet<string>>(new Set());
  listas = $state.raw<readonly Lista[]>([]);
  escuchadas = $state.raw<ReadonlyMap<string, number>>(new Map());
  importando = $state<{ hechas: number; total: number } | undefined>();
  /** Los pone el reproductor: si está sonando de ese archivo, y qué hacer cuando otra ventana cambia algo. */
  enUso: ((sha256: string) => boolean) | undefined;
  alCargar: (() => void) | undefined;
  #porSoltar = new Set<string>();
  #revisado = 0;
  #fila: Promise<void> = Promise.resolve();

  /** Todo lo que existe: el catálogo más lo guardado, aunque ya no esté en él. */
  pistas = $derived.by((): ReadonlyMap<string, Pista> => {
    const m = new Map<string, Pista>();
    for (const a of this.catalogo?.alabanzas ?? []) {
      const { derechos: { titular, fuente }, album, autores, letra, ...x } = a;
      m.set(a.id, { ...x, origen: 'catalogo', derechos: { titular, fuente }, ...(autores ? { autores } : {}), ...(album ? { album } : {}), ...(letra ? { letra } : {}) });
    }
    for (const [id, g] of this.guardadas) if (!m.has(id)) m.set(id, g.pista);
    return m;
  });
  todas = $derived([...this.pistas.values()].sort((a, b) => porTitulo.compare(a.titulo, b.titulo)));
  propias = $derived(this.todas.filter((p) => p.origen === 'propia'));

  async cargar(): Promise<void> {
    try {
      const db = await base();
      const [cat, ids, gs, favs, listas, eIds, eTs] = await Promise.all([
        db.get('varios', 'catalogo'), db.getAllKeys('guardadas'), db.getAll('guardadas'), db.getAllKeys('favoritas'),
        db.getAll('listas'), db.getAllKeys('escuchadas'), db.getAll('escuchadas'),
      ]);
      this.catalogo = cat as Catalogo | undefined;
      this.guardadas = new Map(ids.map((id, i) => [id, gs[i]!]));
      this.favoritas = new Set(favs);
      this.listas = listas.sort((a, b) => porTitulo.compare(a.nombre, b.nombre));
      this.escuchadas = new Map(eIds.map((id, i) => [id, eTs[i]!]));
      this.error = '';
    } catch {
      this.error = 'No se pudo leer lo guardado en este dispositivo. Cierra otras ventanas de la app y vuelve a abrirla.';
    }
    this.lista = true;
  }

  iniciar(): Promise<void> {
    canal?.addEventListener('message', () => void this.cargar().then(() => this.alCargar?.()));
    addEventListener('online', () => void this.sincronizar());
    // En el celular la app queda abierta días enteros: sin esto no se enteraría de los himnos nuevos.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - this.#revisado > REVISAR) void this.sincronizar();
    });
    return this.cargar().then(() => { void this.sincronizar(); });
  }
  #cambio(): void { canal?.postMessage('cambio'); }

  /** Trae el catálogo si hay uno nuevo. Si algo no cuadra, se queda con el que tenía. */
  async sincronizar(): Promise<void> {
    if (CLAVES.length === 0 || !navigator.onLine) return;
    this.#revisado = Date.now();
    try {
      const r = await fetch(`${ORIGEN}/catalogo/actual.txt`, { cache: 'no-cache', credentials: 'omit' });
      if (!r.ok || Number(r.headers.get('Content-Length') ?? 0) > MAX_CATALOGO) return;
      const actual = this.catalogo?.version ?? 0;
      const c = await abrirCatalogo(await r.text(), CLAVES, actual);
      if (c.version <= (this.catalogo?.version ?? 0)) return;
      await (await base()).put('varios', c, 'catalogo');
      this.catalogo = c;
      this.#cambio();
    } catch (e) {
      if (e instanceof CatalogoRechazado) console.warn(`Catálogo rechazado (${e.motivo}): ${e.message}`);
    }
  }

  async guardar(g: Guardada): Promise<void> {
    const previa = this.guardadas.get(g.pista.id);
    await (await base()).put('guardadas', g, g.pista.id);
    this.guardadas = new Map(this.guardadas).set(g.pista.id, g);
    if (previa && previa.medio.sha256 !== g.medio.sha256) await this.soltar(previa.medio.sha256);
    this.#cambio();
  }

  /** Borra el archivo solo si ninguna otra pista lo usa. Si está sonando, espera a que deje de sonar. */
  async soltar(sha256: string): Promise<void> {
    for (const g of this.guardadas.values()) if (g.medio.sha256 === sha256) return;
    if (this.enUso?.(sha256)) { this.#porSoltar.add(sha256); return; }
    await taller.pedir({ tipo: 'borrar', sha256 }).catch(() => { /* lo tiene otra ventana: se borrará al abrir otro día */ });
  }
  async soltarPendientes(): Promise<void> {
    const ya = [...this.#porSoltar].filter((s) => !this.enUso?.(s));
    for (const s of ya) this.#porSoltar.delete(s);
    for (const s of ya) await this.soltar(s);
  }
  /** Borra lo que quedó en el disco sin dueño, por ejemplo al cerrar la app a mitad de un cambio. */
  async limpiar(enCamino: ReadonlySet<string>): Promise<void> {
    for await (const [nombre, modificado] of archivosGuardados()) {
      if (!enCamino.has(nombre) && Date.now() - modificado > HUERFANO) await this.soltar(nombre);
    }
  }

  async borrarGuardada(id: string): Promise<void> {
    const g = this.guardadas.get(id);
    if (!g) return;
    await (await base()).delete('guardadas', id);
    const m = new Map(this.guardadas);
    m.delete(id);
    this.guardadas = m;
    await this.soltar(g.medio.sha256);
    this.#cambio();
  }

  /** Deja de darse por descargada, pero conserva los trozos buenos para repararla. */
  async marcarDanada(id: string): Promise<void> {
    await (await base()).delete('guardadas', id);
    const m = new Map(this.guardadas);
    m.delete(id);
    this.guardadas = m;
    this.#cambio();
  }

  async importar(archivos: readonly File[]): Promise<string[]> {
    if (this.importando) { avisos.decir('Espera a que se terminen de añadir las anteriores.'); return []; }
    const nuevas: string[] = [];
    const errores: string[] = [];
    this.importando = { hechas: 0, total: archivos.length };
    void navigator.storage.persist?.().catch(() => false); // Firefox lo pregunta: no se espera la respuesta.
    for (const [i, archivo] of archivos.entries()) {
      try {
        const { ficha, medio } = await taller.pedir<Importado>({ tipo: 'importar', archivo });
        const id = `propia-${ficha.sha256.slice(0, 24)}`;
        const titulo = tituloDe(archivo.name);
        await this.guardar({
          pista: { id, origen: 'propia', titulo, interprete: 'Mi música', temas: [], duracion: medio.duracion, ficha },
          medio, verificada: Date.now(), agregada: Date.now() + i,
        });
        nuevas.push(id);
      } catch (e) {
        errores.push(`«${archivo.name}» ${e instanceof Error ? e.message : 'no se pudo añadir'}`);
      }
      this.importando = { hechas: i + 1, total: archivos.length };
    }
    this.importando = undefined;
    const bien = nuevas.length === 1 ? 'Se añadió 1 archivo' : `Se añadieron ${nuevas.length} archivos`;
    avisos.decir(errores.length === 0 ? `${bien} a Mi música.` : `${nuevas.length > 0 ? `${bien}. ` : ''}${errores.slice(0, 2).join('. ')}${errores.length > 2 ? ` y ${errores.length - 2} más` : ''}.`);
    return nuevas;
  }

  /** Los toques hacen fila: dos seguidos se anulan. La estrella cambia cuando ya quedó guardada, nunca antes. */
  alternarFavorita(id: string): Promise<void> {
    const turno = this.#fila.then(async () => {
      const db = await base();
      const s = new Set(this.favoritas);
      if (s.delete(id)) await db.delete('favoritas', id);
      else { s.add(id); await db.put('favoritas', Date.now(), id); }
      this.favoritas = s;
      this.#cambio();
    });
    this.#fila = turno.catch(() => {});
    return turno;
  }

  async anotarEscuchada(id: string): Promise<void> {
    const t = Date.now();
    this.escuchadas = new Map(this.escuchadas).set(id, t);
    await (await base()).put('escuchadas', t, id);
  }

  async guardarLista(l: Lista): Promise<void> {
    await (await base()).put('listas', l, l.id);
    this.listas = [...this.listas.filter((x) => x.id !== l.id), l].sort((a, b) => porTitulo.compare(a.nombre, b.nombre));
    this.#cambio();
  }
  async crearLista(nombre: string, pistas: readonly string[] = []): Promise<Lista> {
    const l: Lista = { id: crypto.randomUUID(), nombre: nombre.trim().slice(0, 80), pistas: [...new Set(pistas)], creada: Date.now() };
    await this.guardarLista(l);
    return l;
  }
  async borrarLista(id: string): Promise<void> {
    await (await base()).delete('listas', id);
    this.listas = this.listas.filter((x) => x.id !== id);
    this.#cambio();
  }

  respaldo(): string {
    return JSON.stringify({
      app: 'alabanzas', formato: 1, fecha: new Date().toISOString(),
      favoritas: [...this.favoritas], listas: this.listas.map(({ nombre, pistas }) => ({ nombre, pistas })),
    }, null, 1);
  }
  /** Suma lo del respaldo a lo que ya hay: nunca borra. */
  async restaurar(texto: string): Promise<{ favoritas: number; listas: number }> {
    let datos: unknown;
    try { datos = JSON.parse(texto); } catch { throw new Error('El archivo no es un respaldo de esta app'); }
    const r = v.safeParse(Respaldo, datos);
    if (!r.success) throw new Error('El archivo no es un respaldo de esta app');
    const db = await base();
    const nuevas = r.output.favoritas.filter((id) => !this.favoritas.has(id));
    const tx = db.transaction('favoritas', 'readwrite');
    await Promise.all([...nuevas.map((id) => tx.store.put(Date.now(), id)), tx.done]);
    this.favoritas = new Set([...this.favoritas, ...nuevas]);
    let listas = 0;
    for (const l of r.output.listas) {
      const igual = this.listas.some((x) => x.nombre === l.nombre && x.pistas.join() === [...new Set(l.pistas)].join());
      if (!igual) { await this.crearLista(l.nombre, l.pistas); listas++; }
    }
    this.#cambio();
    return { favoritas: nuevas.length, listas };
  }

  /** Los archivos de audio listos para sonar sin esperas. */
  archivo(sha256: string): Promise<File> { return archivoGuardado(sha256); }
}

/** «01 - Santo Santo.mp3» → «Santo Santo». */
export function tituloDe(nombre: string): string {
  const t = nombre.replace(/\.mp3$/i, '').replace(/_/g, ' ').replace(/^\s*\d{1,3}\s*(?:[.)-]\s*|\s+)(?=\p{L})/u, '').trim();
  return (t || 'Sin título').slice(0, 150);
}

export const biblioteca = new Biblioteca();
