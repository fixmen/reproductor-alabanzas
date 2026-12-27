import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expect, test, type Sitio } from './vigilante.ts';

const tonos = JSON.parse(readFileSync('fase0/src/tonos.json', 'utf8')) as Array<{ ficha: { sha256: string } }>;
const mp3 = (i: number) => readFileSync(`web/public/tonos/${tonos[i]!.ficha.sha256}.mp3`);

/** Apunta cada audio que se carga, permite apagar la «pantalla» y acelerar. */
async function preparar(p: Page, velocidad = 1): Promise<void> {
  await p.addInitScript((v) => {
    const w = window as unknown as { cargas: number; audio?: HTMLMediaElement; pantalla: (x: boolean) => void };
    w.cargas = 0;
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!;
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...src, set(x: string) { w.cargas++; w.audio = this as HTMLMediaElement; src.set!.call(this, x); } });
    if (v !== 1) {
      const rate = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!;
      Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', { ...rate, set(x: number) { rate.set!.call(this, x * v); } });
    }
    let oculta = false;
    Object.defineProperty(document, 'visibilityState', { get: () => (oculta ? 'hidden' : 'visible') });
    w.pantalla = (x) => { oculta = !x; document.dispatchEvent(new Event('visibilitychange')); };
  }, velocidad);
}
const cargas = (p: Page) => p.evaluate(() => (window as unknown as { cargas: number }).cargas);
const pantalla = (p: Page, x: boolean) => p.evaluate((y) => (window as unknown as { pantalla: (z: boolean) => void }).pantalla(y), x);
const barra = (p: Page) => p.getByRole('region', { name: 'Sonando' });
const fila = (p: Page, titulo: string) => p.getByRole('listitem').filter({ hasText: titulo });
const corre = (p: Page) => p.evaluate(() => { const a = (window as unknown as { audio?: HTMLMediaElement }).audio; return !!a && !a.paused && a.currentTime > 0.3; });

async function conCatalogo(p: Page, sitio: Sitio, cual: '1' | '2' = '1'): Promise<void> {
  await sitio.catalogo(cual);
  await p.goto(sitio.url);
  await expect(p.getByRole('heading', { name: `Todas (${cual === '1' ? 8 : 10})` })).toBeVisible();
}
async function descargarTodo(p: Page, sitio: Sitio): Promise<void> {
  await conCatalogo(p, sitio);
  await p.getByRole('link', { name: 'Descargas', exact: true }).click();
  await p.getByRole('button', { name: /Descargar todo \(8/ }).click();
  await expect(p.getByText('8 alabanzas, 3 MB.')).toBeVisible({ timeout: 30_000 });
}

test.describe('catálogo', () => {
  test('llega solo, y solo se acepta el firmado y más nuevo', async ({ page, sitio }) => {
    await page.goto(sitio.url);
    await expect(page.getByText('Las alabanzas vienen en camino')).toBeVisible();
    for (const malo of ['ajeno', 'alterado'] as const) {
      await sitio.catalogo(malo);
      await page.reload();
      await page.waitForTimeout(400);
      await expect(page.getByText('Las alabanzas vienen en camino')).toBeVisible();
    }
    await conCatalogo(page, sitio, '2');
    for (const malo of ['viejo', 'ajeno', 'alterado', 'ninguno'] as const) {
      await sitio.catalogo(malo);
      await page.reload();
      await page.waitForTimeout(400);
      await expect(page.getByRole('heading', { name: 'Todas (10)' })).toBeVisible();
    }
  });
});

test.describe('descargas', () => {
  test('descarga todo, y en modo avión suena, busca y muestra la letra', async ({ page, context, sitio }) => {
    await preparar(page);
    await descargarTodo(page, sitio);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.close();
    await context.setOffline(true);
    const p = await context.newPage();
    await preparar(p);
    await p.goto(`${sitio.url}/buscar`);
    await p.getByLabel('Título, intérprete o una frase de la letra').fill('senor');
    await p.getByRole('button', { name: /^Santo, Señor/ }).click();
    await expect.poll(() => corre(p)).toBe(true);
    await barra(p).getByRole('button', { name: /Santo, Señor/ }).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Letra', exact: true }).click();
    await expect(p.getByText('Segunda línea para probar')).toBeVisible();
  });

  test('tocar una que no está la baja, la comprueba y suena; las siguientes se adelantan', async ({ page, sitio }) => {
    await preparar(page);
    await conCatalogo(page, sitio);
    await page.getByRole('button', { name: /^Amén|^Cantaré/ }).first().click();
    await expect.poll(() => corre(page), { timeout: 10_000 }).toBe(true);
    await expect(page.getByRole('img', { name: 'Descargada' })).toHaveCount(3, { timeout: 10_000 });
  });

  test('un archivo alterado nunca se da por bueno', async ({ page, sitio }) => {
    await conCatalogo(page, sitio);
    await sitio.fallo('alterar');
    await page.goto(`${sitio.url}/descargas`);
    await page.getByRole('button', { name: /Descargar todo/ }).click();
    await expect(page.getByText('Llegó dañada tres veces. No se guardó.')).toHaveCount(8, { timeout: 40_000 });
    await sitio.fallo('ninguno');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByText('8 alabanzas, 3 MB.')).toBeVisible({ timeout: 30_000 });
  });

  test('pausar, cerrar la app y volver: sigue donde quedó, sin repetir', async ({ page, context, sitio }) => {
    await conCatalogo(page, sitio);
    await sitio.fallo('lento');
    await page.goto(`${sitio.url}/descargas`);
    await page.getByRole('button', { name: /Descargar todo/ }).click();
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: 'Pausar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'En pausa' })).toBeVisible();
    await page.close();
    await sitio.fallo('ninguno');
    const p = await context.newPage();
    await p.goto(`${sitio.url}/descargas`);
    await expect(p.getByRole('heading', { name: 'En pausa' })).toBeVisible();
    expect((await sitio.pedidos()).filter((x) => x.startsWith('/a/'))).toEqual([]);
    await p.getByRole('button', { name: 'Continuar' }).click();
    await expect(p.getByText('8 alabanzas, 3 MB.')).toBeVisible({ timeout: 30_000 });
    expect((await sitio.pedidos()).some((x) => x.includes(' bytes='))).toBe(true);
  });

  test('sin red espera, y al volver termina sola', async ({ page, context, sitio }) => {
    await conCatalogo(page, sitio);
    await sitio.fallo('lento');
    await page.goto(`${sitio.url}/descargas`);
    await page.getByRole('button', { name: /Descargar todo/ }).click();
    await page.waitForTimeout(800);
    await context.setOffline(true);
    await expect(page.getByRole('heading', { name: 'Esperando conexión' })).toBeVisible({ timeout: 40_000 });
    await sitio.fallo('ninguno');
    await context.setOffline(false);
    await expect(page.getByText('8 alabanzas, 3 MB.')).toBeVisible({ timeout: 30_000 });
  });

  test('con dos ventanas solo descarga una, y ambas se enteran', async ({ page, context, sitio }) => {
    await conCatalogo(page, sitio);
    const otra = await context.newPage();
    await otra.goto(`${sitio.url}/descargas`);
    await page.goto(`${sitio.url}/descargas`);
    await otra.getByRole('button', { name: /Descargar todo/ }).click();
    for (const p of [page, otra]) await expect(p.getByText('8 alabanzas, 3 MB.')).toBeVisible({ timeout: 30_000 });
    const audios = (await sitio.pedidos()).filter((x) => x.startsWith('/a/'));
    expect(new Set(audios).size).toBe(audios.length);
  });

  test('sin espacio se detiene, avisa y conserva lo que había', async ({ page, sitio }) => {
    await page.addInitScript(() => { navigator.storage.estimate = async () => ({ usage: 1e9, quota: 1.1e9 }); });
    await conCatalogo(page, sitio);
    await page.goto(`${sitio.url}/descargas`);
    await page.getByRole('button', { name: /Descargar todo/ }).click();
    await expect(page.getByText('No queda espacio en el dispositivo.')).toHaveCount(8);
    expect((await sitio.pedidos()).filter((x) => x.startsWith('/a/'))).toEqual([]);
  });

  test('comprobar pistas encuentra la dañada y la repara', async ({ page, sitio }) => {
    await descargarTodo(page, sitio);
    await page.evaluate(async (n) => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('audio');
      const w = await (await d.getFileHandle(n)).createWritable({ keepExistingData: true });
      await w.write({ type: 'write', position: 5000, data: new Uint8Array([1, 2, 3, 4]) });
      await w.close();
    }, tonos[2]!.ficha.sha256);
    await page.goto(`${sitio.url}/ajustes`);
    await page.getByRole('button', { name: 'Comprobar pistas' }).click();
    await expect(page.getByText('1 alabanza dañada: se están reparando.')).toBeVisible();
    await expect.poll(async () => (await sitio.pedidos()).filter((x) => x.startsWith('/a/')).length).toBeGreaterThan(8);
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: 'Comprobar pistas' }).click();
    await expect(page.getByText('Todo está bien: 8 pistas intactas.')).toBeVisible();
  });

  test('borrar una descarga libera el archivo y se puede volver a bajar', async ({ page, sitio }) => {
    await descargarTodo(page, sitio);
    const archivos = () => page.evaluate(async () => { let n = 0; for await (const _ of (await (await navigator.storage.getDirectory()).getDirectoryHandle('audio')).keys()) n++; return n; });
    expect(await archivos()).toBe(8);
    await page.getByRole('button', { name: 'Opciones de Roca firme' }).click();
    await page.getByRole('button', { name: 'Borrar la descarga' }).click();
    await expect(page.getByText('7 alabanzas, 3 MB.')).toBeVisible();
    await expect.poll(archivos).toBe(7);
    await expect(page.getByRole('button', { name: /Descargar todo \(1/ })).toBeVisible();
  });
});

test('cada himno dice quién canta, quién lo escribió y de dónde viene el permiso', async ({ page, sitio }) => {
  await preparar(page);
  await conCatalogo(page, sitio);
  await page.getByRole('button', { name: 'Opciones de Santo, Señor' }).click();
  const cuadro = page.getByRole('dialog', { name: 'Santo, Señor' });
  await expect(cuadro.getByText('Letra: Persona de Prueba (1800–1850)')).toBeVisible();
  await expect(cuadro.getByText('Coro de Prueba')).toBeVisible();
  const enlace = cuadro.getByRole('link', { name: 'Ver la fuente' });
  await expect(enlace).toHaveAttribute('href', 'https://example.org/');
  await expect(enlace).toHaveAttribute('rel', 'noopener noreferrer');
});

test('se explora por tema y por álbum, también sin internet', async ({ page, context, sitio }) => {
  await conCatalogo(page, sitio);
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Biblioteca', exact: true }).click();
  await page.getByRole('link', { name: 'Gozo 4 pistas' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Gozo' })).toBeFocused();
  await expect(page.getByRole('listitem')).toHaveCount(4 + 5); // cuatro pistas y los cinco enlaces de navegación
  await page.goBack();
  await page.getByRole('link', { name: /^Voces del Valle/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Voces del Valle' })).toBeVisible();
  await expect(fila(page, 'Oíd la voz')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Temas' })).toBeVisible();
});

test('elegir varias: cola, lista, descarga y tramo con Mayús', async ({ page, sitio }, info) => {
  await conCatalogo(page, sitio);
  const lista = page.getByRole('list', { name: 'Todas las pistas' });
  await page.getByRole('button', { name: 'Elegir varias' }).click();
  const caja = (n: RegExp) => lista.getByRole('checkbox', { name: n });
  await caja(/^Cantaré/).click();
  await expect(caja(/^Cantaré/)).toBeChecked();
  await caja(/^Gloria/).click({ modifiers: ['Shift'] });
  const grupo = page.getByRole('group', { name: 'Con las elegidas' });
  await expect(grupo.getByRole('status')).toHaveText('3 elegidas');
  await caja(/^Día/).click();
  await expect(grupo.getByRole('status')).toHaveText('2 elegidas');
  await page.screenshot({ path: `test-results/${info.project.name}-elegir.png` });
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  await grupo.getByRole('button', { name: 'Añadir a una lista' }).click();
  await page.getByLabel('Nombre de la lista nueva').fill('Domingo');
  await page.getByRole('button', { name: 'Crear lista' }).click();
  await expect(grupo).toBeHidden();

  await page.getByRole('button', { name: 'Elegir varias' }).click();
  await grupo.getByRole('button', { name: 'Elegir todas' }).click();
  await grupo.getByRole('button', { name: 'Descargar' }).click();
  await expect(page.getByRole('img', { name: 'Descargada' })).toHaveCount(8, { timeout: 30_000 });

  await page.getByRole('button', { name: 'Elegir varias' }).click();
  await caja(/^Cantaré/).click();
  await page.keyboard.press('Escape');
  await expect(grupo).toBeHidden();
  await page.getByRole('link', { name: 'Biblioteca', exact: true }).click();
  await page.getByRole('link', { name: /^Domingo/ }).click();
  const nombres = page.getByRole('list', { name: 'Domingo' }).locator('.titulo');
  await expect(nombres).toHaveText(['Cantaré a Jehová', 'Gloria eterna']);
});

test('en la computadora se ordena por columnas y Ctrl + clic elige; en el celular, con un menú', async ({ page, sitio }, info) => {
  await conCatalogo(page, sitio);
  const titulos = page.getByRole('list', { name: 'Todas las pistas' }).locator('.titulo');
  await expect(titulos.first()).toHaveText('Cantaré a Jehová');
  if (info.project.name === 'movil') {
    await expect(page.getByRole('group', { name: 'Ordenar por' })).toBeHidden();
    await page.getByRole('combobox', { name: 'Ordenar por' }).selectOption('Duración');
    await expect(titulos).toHaveCount(8);
    return;
  }
  const columna = page.getByRole('group', { name: 'Ordenar por' }).getByRole('button', { name: /^Título/ });
  await columna.click();
  await expect(titulos.first()).toHaveText('Santo, Señor');
  await expect(columna).toHaveAttribute('aria-pressed', 'true');
  await titulos.nth(0).click({ modifiers: ['ControlOrMeta'] });
  await expect(page.getByRole('group', { name: 'Con las elegidas' }).getByRole('status')).toHaveText('1 elegida');
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.getByRole('group', { name: 'Con las elegidas' }).getByRole('status')).toHaveText('8 elegidas');
  await expect(barra(page)).toBeHidden(); // elegir no hace sonar nada
});

test.describe('reproductor', () => {
  test('toca la cola entera con la pantalla apagada y UNA sola carga de audio', async ({ page, sitio }) => {
    await preparar(page, 12);
    await descargarTodo(page, sitio);
    await page.getByRole('link', { name: 'Inicio', exact: true }).click();
    await page.getByRole('button', { name: 'Tocar todas' }).click();
    await expect.poll(() => corre(page)).toBe(true);
    await pantalla(page, false);
    const antes = await cargas(page);
    // Ocho pistas de 24 s a 12×: al acabar, la cola vuelve a la primera y se queda en silencio.
    await page.waitForFunction(() => (window as unknown as { audio: HTMLMediaElement }).audio.getAttribute('src') === null, undefined, { timeout: 60_000 });
    expect(await cargas(page)).toBe(antes);
    await pantalla(page, true);
    await page.goto(`${sitio.url}/biblioteca?ver=escuchadas`);
    await expect(page.locator('.fila')).toHaveCount(8);
  });

  test('siguiente, anterior, buscar en la pista y pausar', async ({ page, sitio }) => {
    await preparar(page);
    await descargarTodo(page, sitio);
    await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
    await barra(page).getByRole('button', { name: /Cantaré/ }).click();
    const d = page.getByRole('dialog', { name: 'Reproductor' });
    await d.getByRole('button', { name: 'Siguiente' }).click();
    await expect(d.getByRole('heading')).toHaveText('Día de gozo');
    await d.getByLabel('Posición en la pista').fill('15');
    await expect(d.getByLabel('Posición en la pista')).toHaveAttribute('aria-valuetext', /0:1[4-6] de 0:24/);
    await expect.poll(() => corre(page)).toBe(true);
    await d.getByRole('button', { name: 'Anterior' }).click(); // Más de 3 s: vuelve al principio.
    await expect(d.getByRole('heading')).toHaveText('Día de gozo');
    await d.getByRole('button', { name: 'Anterior' }).click();
    await expect(d.getByRole('heading')).toHaveText('Cantaré a Jehová');
    await d.getByRole('button', { name: 'Pausar' }).click();
    await expect(d.getByRole('button', { name: 'Reproducir' })).toBeVisible();
    expect(await corre(page)).toBe(false);
  });

  test('editar la cola mientras suena no corta la que suena y cambia lo que viene', async ({ page, sitio }) => {
    await preparar(page, 6);
    await descargarTodo(page, sitio);
    await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
    await expect.poll(() => corre(page)).toBe(true);
    const n = await cargas(page);
    await page.getByRole('button', { name: 'Opciones de Santo, Señor' }).click();
    await page.getByRole('button', { name: 'Que suene después' }).click();
    expect(await cargas(page)).toBe(n);
    await expect(barra(page)).toContainText('Santo, Señor', { timeout: 10_000 });
    await expect.poll(() => corre(page)).toBe(true);
  });

  test('la cola se ordena, se quita y se conserva al volver a abrir', async ({ page, sitio }) => {
    await preparar(page);
    await descargarTodo(page, sitio);
    await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
    await barra(page).getByRole('button', { name: /Cantaré/ }).click();
    const d = page.getByRole('dialog', { name: 'Reproductor' });
    await d.getByRole('button', { name: 'Cola' }).click();
    const nombres = () => d.getByRole('list', { name: 'Cola' }).locator('.nombre').allInnerTexts();
    expect((await nombres()).slice(0, 3)).toEqual(['Cantaré a Jehová', 'Día de gozo', 'Gloria eterna']);
    await d.getByRole('button', { name: 'Subir Gloria eterna' }).click();
    await d.getByRole('button', { name: 'Quitar Día de gozo de la cola' }).click();
    expect((await nombres()).slice(0, 2)).toEqual(['Cantaré a Jehová', 'Gloria eterna']);
    await d.getByRole('button', { name: 'Pausar' }).click();
    await page.waitForTimeout(300);
    await page.reload();
    await expect(barra(page)).toContainText('Cantaré a Jehová');
    await barra(page).getByRole('button', { name: 'Reproducir' }).first().click();
    await expect.poll(() => corre(page)).toBe(true);
  });

  test('apagar al terminar la pista', async ({ page, sitio }) => {
    await preparar(page, 8);
    await descargarTodo(page, sitio);
    await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
    await barra(page).getByRole('button', { name: /Cantaré/ }).click();
    const d = page.getByRole('dialog', { name: 'Reproductor' });
    await d.getByLabel('Apagar').selectOption('pista');
    await expect(d.getByRole('button', { name: 'Reproducir' })).toBeVisible({ timeout: 10_000 });
    await expect(d.getByRole('heading')).toHaveText('Día de gozo');
    await expect(d.getByLabel('Apagar')).toHaveValue('');
  });

  test('saltar 20 veces seguidas deja sonando la correcta', async ({ page, sitio }) => {
    await preparar(page);
    await descargarTodo(page, sitio);
    await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
    await barra(page).getByRole('button', { name: /Cantaré/ }).click();
    const d = page.getByRole('dialog', { name: 'Reproductor' });
    await d.getByRole('button', { name: /^Repetir/ }).click();
    for (let i = 0; i < 20; i++) await d.getByRole('button', { name: 'Siguiente' }).click();
    // 20 pasos en una cola de 8 que se repite: 4 más allá de la primera.
    await expect(d.getByRole('heading')).toHaveText('Oíd la voz');
    await expect.poll(() => corre(page)).toBe(true);
  });

  test('tras 80 saltos la memoria no crece y solo queda viva una cinta', async ({ page, context, sitio }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { vivas: Set<string> };
      w.vivas = new Set();
      const crear = URL.createObjectURL.bind(URL), soltar = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (x) => { const u = crear(x); w.vivas.add(u); return u; };
      URL.revokeObjectURL = (u) => { w.vivas.delete(u); soltar(u); };
    });
    await descargarTodo(page, sitio);
    await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
    const cdp = await context.newCDPSession(page);
    const uso = async (): Promise<number> => {
      await cdp.send('HeapProfiler.collectGarbage');
      return (await cdp.send('Runtime.getHeapUsage')).usedSize;
    };
    const siguiente = barra(page).getByRole('button', { name: 'Siguiente' }).locator('visible=true');
    const saltos = async (n: number): Promise<void> => {
      for (let i = 0; i < n; i++) { if (i % 6 === 0) await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click(); else await siguiente.click(); }
    };
    await saltos(20);
    const antes = await uso();
    await saltos(80);
    await page.waitForTimeout(500);
    expect((await uso()) / antes).toBeLessThan(1.1);
    expect(await page.evaluate(() => (window as unknown as { vivas: Set<string> }).vivas.size)).toBe(1);
  });

  test('si el archivo desapareció, avisa, lo vuelve a bajar y sigue', async ({ page, sitio }) => {
    await preparar(page);
    await descargarTodo(page, sitio);
    await page.evaluate(async (n) => { await (await (await navigator.storage.getDirectory()).getDirectoryHandle('audio')).removeEntry(n); }, tonos[1]!.ficha.sha256);
    await page.reload();
    await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
    await expect(page.getByText('«Cantaré a Jehová» no se pudo leer. Se volverá a descargar.')).toBeVisible();
    await expect(barra(page)).toContainText('Día de gozo');
    await expect.poll(() => corre(page)).toBe(true);
    await expect(fila(page, 'Cantaré a Jehová').getByRole('img', { name: 'Descargada' })).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('mi música y biblioteca', () => {
  const archivos = [
    { name: '01 - Himno del Alba.mp3', mimeType: 'audio/mpeg', buffer: mp3(0) },
    { name: '<img src=x onerror=alert(1)>.mp3', mimeType: 'audio/mpeg', buffer: mp3(1) },
    { name: 'falso.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('no soy audio'.repeat(500)) },
  ];

  test('añade MP3 propios, que suenan en modo avión y nunca salen del dispositivo', async ({ page, context, sitio }) => {
    await preparar(page);
    await page.goto(sitio.url);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.locator('input[type=file]').setInputFiles(archivos);
    await expect(page.getByText('Se añadieron 2 archivos. «falso.mp3» no es un MP3 que se pueda leer.')).toBeVisible();
    await page.getByRole('button', { name: /^Himno del Alba/ }).click();
    await expect.poll(() => corre(page)).toBe(true);
    expect(await page.locator('img[src=x]').count()).toBe(0);
    await context.setOffline(false);
    expect((await sitio.pedidos()).filter((x) => /POST|PUT/.test(x))).toEqual([]);
  });

  test('borrar una propia pide confirmación y la saca de la cola', async ({ page, sitio }) => {
    await preparar(page);
    await page.goto(sitio.url);
    await page.locator('input[type=file]').setInputFiles(archivos.slice(0, 2));
    await page.getByRole('button', { name: /^Himno del Alba/ }).click();
    await expect.poll(() => corre(page)).toBe(true);
    await page.getByRole('button', { name: 'Opciones de Himno del Alba' }).click();
    await page.getByRole('button', { name: 'Borrar de la app' }).click();
    await page.getByRole('button', { name: /Sí, borrarla/ }).click();
    await expect(page.locator('.fila')).toHaveCount(1);
    await expect(barra(page)).not.toContainText('Himno del Alba');
  });

  test('listas: crear, añadir, renombrar, quitar y borrar', async ({ page, sitio }) => {
    await conCatalogo(page, sitio);
    await page.getByRole('button', { name: 'Opciones de Roca firme' }).click();
    await page.getByRole('button', { name: 'Añadir a una lista' }).click();
    await page.getByLabel('Nombre de la lista nueva').fill('Culto');
    await page.getByRole('button', { name: 'Crear lista' }).click();
    await page.getByRole('button', { name: 'Opciones de Paz perfecta' }).click();
    await page.getByRole('button', { name: 'Añadir a una lista' }).click();
    await page.getByRole('button', { name: /^Culto/ }).click();
    await page.getByRole('link', { name: 'Biblioteca', exact: true }).click();
    await page.getByRole('link', { name: /^Culto/ }).click();
    await expect(page.locator('.fila')).toHaveCount(2);
    await page.getByRole('button', { name: 'Cambiar nombre' }).click();
    await page.getByLabel('Nombre de la lista').fill('Culto del domingo');
    await page.getByRole('button', { name: 'Guardar nombre' }).click();
    await page.getByRole('button', { name: 'Opciones de Roca firme' }).click();
    await page.getByRole('button', { name: 'Quitar de «Culto del domingo»' }).click();
    await expect(page.locator('.fila')).toHaveCount(1);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Culto del domingo');
    await page.getByRole('button', { name: 'Borrar lista' }).click();
    await page.getByRole('button', { name: 'Sí, borrar la lista' }).click();
    await expect(page).toHaveURL(`${sitio.url}/biblioteca`);
  });

  test('el respaldo pasa favoritas y listas a otro dispositivo, y rechaza archivos ajenos', async ({ page, browser, sitio }) => {
    await conCatalogo(page, sitio);
    await page.getByRole('button', { name: 'Opciones de Roca firme' }).click();
    await page.getByRole('button', { name: 'Marcar como favorita' }).click();
    await expect(page.getByRole('img', { name: 'Favorita' })).toHaveCount(1);
    await page.goto(`${sitio.url}/ajustes`);
    const [bajada] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Guardar respaldo' }).click()]);
    const texto = readFileSync(await bajada.path(), 'utf8');
    const c = await browser.newContext();
    const p = await c.newPage();
    await p.goto(`${sitio.url}/ajustes`);
    const entrada = p.locator('input[type=file]');
    await entrada.setInputFiles({ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('{"app":"otra"}') });
    await expect(p.getByText('El archivo no es un respaldo de esta app.')).toBeVisible();
    await entrada.setInputFiles({ name: 'r.txt', mimeType: 'text/plain', buffer: Buffer.from(texto) });
    await expect(p.getByText('Se añadieron 1 favoritas y 0 listas.')).toBeVisible();
    await p.goto(`${sitio.url}/biblioteca?ver=favoritas`);
    await expect(p.getByText('Roca firme')).toBeVisible();
    await c.close();
  });
});

test('con música puesta: accesible, sin nada cortado y sin tapar el contenido', async ({ page, sitio }, info) => {
  await preparar(page);
  await descargarTodo(page, sitio);
  await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
  await expect.poll(() => corre(page)).toBe(true);
  const revisar = async (donde: string): Promise<void> => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => `${donde} ${v.id}: ${v.nodes.map((n) => n.target).join()}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), donde).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `reports/${info.project.name}-${donde}.png` });
  };
  await revisar('descargas');
  await page.getByRole('link', { name: 'Inicio', exact: true }).click();
  await revisar('inicio');
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const ultima = (await page.locator('.fila').last().boundingBox())!;
  const b = (await barra(page).boundingBox())!;
  expect(ultima.y + ultima.height).toBeLessThanOrEqual(b.y + 1);
  await page.getByRole('button', { name: /^Opciones de/ }).last().click();
  await revisar('menu');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await barra(page).getByRole('button', { name: /Cantaré/ }).click();
  await revisar('reproductor');
  await page.getByRole('dialog').getByRole('button', { name: 'Cola' }).click();
  await revisar('cola');
});

test('teclado: espacio, flechas, barra e interrogación', async ({ page, sitio }) => {
  await preparar(page);
  await descargarTodo(page, sitio);
  await fila(page, 'Cantaré a Jehová').getByRole('button', { name: /^Cantaré/ }).click();
  await expect.poll(() => corre(page)).toBe(true);
  await page.locator('h1').focus();
  await page.keyboard.press(' ');
  await expect.poll(() => corre(page)).toBe(false);
  await page.keyboard.press('Shift+ArrowRight');
  await expect(barra(page)).toContainText('Día de gozo');
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Atajos de teclado' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('/');
  await expect(page.getByLabel('Título, intérprete o una frase de la letra')).toBeFocused();
});
