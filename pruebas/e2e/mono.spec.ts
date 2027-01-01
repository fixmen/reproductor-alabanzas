/**
 * Un mono que toca todo al azar, con el servidor fallando a ratos. Tras cada tanda de toques se comprueba que
 * la app dice la verdad: el título es el del audio que suena, el botón coincide con el audio y nada queda trabado.
 * La semilla sale en el nombre: un fallo se repite con MONO_SEMILLA.
 */
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, test, type Sitio } from './vigilante.ts';

const tonos = JSON.parse(readFileSync('fase0/src/tonos.json', 'utf8')) as Array<{ ficha: { sha256: string } }>;
const audios = tonos.map((t) => readFileSync(`web/public/tonos/${t.ficha.sha256}.mp3`).toString('latin1'));
const NOMBRES = ['Santo, Señor', 'Cantaré a Jehová', 'Oíd la voz', 'Ñandú del valle', 'Gloria eterna', 'Roca firme', 'Paz perfecta', 'Día de gozo'];
const SEMILLA = Number(process.env['MONO_SEMILLA'] ?? 20270101);
const TANDAS = Number(process.env['MONO_TANDAS'] ?? 40);

/** Azar repetible. */
function dado(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

interface Foto { titulo: string; nota: string; boton: string; segundo: number; pausado: boolean; t: number; cargas: number; cabeza: string; mensaje: string; sinSrc: boolean }
const mirar = (p: Page): Promise<Foto | null> => p.evaluate(async () => {
  const w = window as unknown as { audio?: HTMLMediaElement; cargas: number; cinta?: Blob };
  const b = document.querySelector('.barra');
  if (!b) return null;
  const principal = [...b.querySelectorAll<HTMLElement>('[aria-label="Pausar"], [aria-label="Reproducir"]')].find((x) => x.checkVisibility());
  let cabeza = '';
  try { for (const x of new Uint8Array(await w.cinta!.slice(0, 300).arrayBuffer())) cabeza += String.fromCharCode(x); } catch { /* sin cinta */ }
  return {
    titulo: b.querySelector('.titulo')!.textContent, nota: b.querySelector('.nota')!.textContent, boton: principal?.getAttribute('aria-label') ?? '',
    segundo: Number(b.querySelector<HTMLInputElement>('input[type=range]')!.value), pausado: w.audio?.paused ?? true, t: w.audio?.currentTime ?? 0, cargas: w.cargas, cabeza,
    mensaje: document.querySelector('.mensaje')!.textContent, sinSrc: !w.audio?.getAttribute('src'),
  };
});

async function mono(page: Page, sitio: Sitio, semilla: number): Promise<void> {
  const azar = dado(semilla);
  const uno = <T>(xs: readonly T[]): T => xs[Math.floor(azar() * xs.length)]!;
  await page.addInitScript(() => {
    const w = window as unknown as { audio?: HTMLMediaElement; cargas: number; cinta?: Blob };
    w.cargas = 0;
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!;
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...src, set(x: string) { w.cargas++; w.audio = this as HTMLMediaElement; src.set!.call(this, x); } });
    const crear = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (b: Blob) => { if (b.type === 'audio/mpeg') w.cinta = b; return crear(b); };
  });
  await sitio.catalogo('1');
  await page.goto(sitio.url);
  await expect(page.getByRole('heading', { name: 'Todas (8)' })).toBeVisible();
  const diario: string[] = [];
  const tecla = (key: string, shiftKey = false) => page.evaluate(([k, s]) => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k as string, shiftKey: s as boolean, bubbles: true })); }, [key, shiftKey] as const);
  const clic = (sel: string, texto = '') => page.evaluate(([q, t]) => {
    const x = [...document.querySelectorAll<HTMLElement>(q!)].filter((e) => e.checkVisibility() && (e.textContent?.includes(t!) ?? false) && !(e as HTMLButtonElement).disabled);
    x[0]?.click();
    return x.length > 0;
  }, [sel, texto]);
  const menu = async (titulo: string, opcion: string): Promise<void> => {
    await clic(`[aria-label="Opciones de ${titulo}"]`);
    await page.waitForTimeout(30);
    if (!(await clic('dialog[open] button', opcion))) await clic('dialog[open] [aria-label="Cerrar"]');
  };
  const cola = async (): Promise<void> => {
    await clic('.barra .abrir');
    await page.waitForTimeout(40);
    await clic('dialog[open] .pestanas button', 'Cola');
    await page.waitForTimeout(40);
    await page.evaluate((r) => { const x = [...document.querySelectorAll<HTMLElement>('dialog[open] ol button')].filter((e) => !(e as HTMLButtonElement).disabled); x[Math.floor(r * x.length)]?.click(); }, azar());
    await page.waitForTimeout(20);
    await clic('dialog[open] [aria-label="Cerrar el reproductor"]');
  };
  const acciones: Array<[string, () => Promise<unknown>]> = [
    ['tocar', async () => { const n = uno(NOMBRES); diario.push(`  ${n}`); await clic('.fila .tocar', n); }],
    ['tocar', async () => { const n = uno(NOMBRES); diario.push(`  ${n}`); await clic('.fila .tocar', n); }],
    ['espacio', () => tecla(' ')], ['espacio', () => tecla(' ')],
    ['adelantar', () => tecla('ArrowRight')], ['atrasar', () => tecla('ArrowLeft')],
    ['siguiente', () => tecla('ArrowRight', true)], ['anterior', () => tecla('ArrowLeft', true)],
    ['todas', () => clic('.acciones button', 'Tocar todas')], ['mezclarlas', () => clic('.acciones button', 'Mezclarlas')],
    ['aleatorio', () => clic('.barra [aria-label="Orden aleatorio"]')], ['repetir', () => clic('.barra [aria-label^="Repetir"]')],
    ['después', () => menu(uno(NOMBRES), 'Que suene después')], ['a la cola', () => menu(uno(NOMBRES), 'Añadir a la cola')],
    ['borrar', () => menu(uno(NOMBRES), 'Borrar la descarga')], ['cancelar', () => menu(uno(NOMBRES), 'Cancelar la descarga')],
    ['descargar', () => menu(uno(NOMBRES), 'Descargar')], ['cola', cola], ['cola', cola],
    ['fallo', async () => { const f = uno(['ninguno', 'ninguno', 'ninguno', 'lento', 'cortar', '404', 'sinrango'] as const); diario.push(`  ${f}`); await sitio.fallo(f); }],
    ['catálogo', () => sitio.catalogo(uno(['1', '3']))],
    ['reabrir', async () => { if (azar() < 0.25) { diario.push('  sí'); await page.reload(); await page.waitForTimeout(200); } }],
  ];
  const decir = (x: unknown): string => `semilla ${semilla}\n${diario.slice(-60).join('\n')}\n${JSON.stringify(x, (k, v: unknown) => (k === 'cabeza' ? undefined : v))}`;
  for (let i = 0; i < TANDAS; i++) {
    diario.push(`— tanda ${i}`);
    for (let k = 1 + Math.floor(azar() * 6); k > 0; k--) {
      const [nombre, f] = uno(acciones);
      diario.push(nombre);
      await f();
      if (azar() < 0.5) await page.waitForTimeout(Math.floor(azar() * 250));
    }
    await page.waitForTimeout(700);
    const primera = await mirar(page);
    if (!primera) continue;
    let a = primera;
    // Con la red rota puede estar esperando; cuando la red vuelve, tiene que salir de ahí.
    if (/Bajando|Esperando/.test(a.nota)) {
      expect(a.boton, decir(a)).toBe('Pausar');
      expect(a.pausado, decir(a)).toBe(true);
      await sitio.fallo('ninguno');
      diario.push('  red bien');
      await expect.poll(async () => /Bajando|Esperando/.test((await mirar(page))?.nota ?? ''), { timeout: 45_000, message: decir(a) }).toBe(false);
      await page.waitForTimeout(700);
      a = (await mirar(page))!;
    }
    await page.waitForTimeout(500);
    const b = (await mirar(page))!;
    // Un instante de desacuerdo es normal mientras se recupera de un fallo; quedarse así, no.
    if ((a.boton === 'Pausar') === a.pausado) {
      await expect.poll(async () => { const c = await mirar(page); return !c || /Bajando|Esperando/.test(c.nota) || (c.boton === 'Pausar') !== c.pausado; }, { timeout: 5000, message: decir([a, b]) }).toBe(true);
      continue;
    }
    if (a.boton === 'Pausar' && b.boton === 'Pausar') {
      // El motor de Safari tarda en arrancar: lo que no puede es quedarse ahí.
      const avanza = (c: Foto | null): boolean => !c || c.t > a.t || c.cargas > a.cargas || c.titulo !== a.titulo;
      if (!avanza(b)) await expect.poll(async () => avanza(await mirar(page)), { timeout: 6000, message: `no avanza\n${decir([a, b])}` }).toBe(true);
    }
    // El principio de la cinta identifica la pista. Solo vale si aún no pasó a la siguiente.
    if (!b.sinSrc && b.titulo === a.titulo && b.cargas === a.cargas && b.t < 2.5 && b.segundo >= Math.floor(b.t)) {
      const de = audios.flatMap((x, n) => (x.includes(b.cabeza) ? [n] : []));
      const nombres = de.map((n) => (n >= 8 ? NOMBRES[n - 7] : NOMBRES[n])); // Los tonos 8 y 9 son las versiones corregidas de 1 y 2.
      expect(nombres, `suena otra\n${decir([a, b])}`).toContain(b.titulo);
    }
  }
}

test.describe('mono', () => {
  for (const n of Array.from({ length: Number(process.env['MONO_VECES'] ?? 1) }, (_, i) => SEMILLA + i)) {
    test(`semilla ${n}`, async ({ page, sitio }, info) => {
      test.skip(info.project.name === 'movil', 'Es el mismo motor que «escritorio».');
      await page.setViewportSize({ width: 1280, height: 800 }); // Con la barra ancha quedan a mano todos los mandos.
      test.setTimeout(600_000);
      await mono(page, sitio, n);
    });
  }
});
