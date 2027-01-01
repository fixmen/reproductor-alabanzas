/** Usos raros: órdenes cruzadas, dos ventanas, archivos que cambian a mitad de la música. Cada prueba nació de un error real. */
import type { Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { analizarMp3 } from '../../src/nucleo/mp3.ts';
import { expect, test, type Sitio } from './vigilante.ts';

const tonos = JSON.parse(readFileSync('fase0/src/tonos.json', 'utf8')) as Array<{ ficha: { sha256: string } }>;
const mp3 = (i: number) => readFileSync(`web/public/tonos/${tonos[i]!.ficha.sha256}.mp3`);

/** Los diez tonos pegados y sin etiquetas: casi 4 MB y cuatro minutos, como un himno de verdad. */
const limpios = (): Buffer => Buffer.concat([...Array(10).keys()].map((i) => { const b = new Uint8Array(mp3(i)); const x = analizarMp3(b)!; return Buffer.from(b.subarray(x.inicio, x.fin)); }));

/** Deja ver el audio desde la prueba. */
async function preparar(p: Page, velocidad = 1): Promise<void> {
  await p.addInitScript((v) => {
    const w = window as unknown as { audio?: HTMLMediaElement; cargas: number };
    w.cargas = 0;
    const src = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!;
    Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...src, set(x: string) { w.cargas++; w.audio = this as HTMLMediaElement; src.set!.call(this, x); } });
    if (v !== 1) {
      const rate = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate')!;
      Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', { ...rate, set(x: number) { rate.set!.call(this, x * v); } });
    }
  }, velocidad);
}
const suena = (p: Page) => p.evaluate(() => { const a = (window as unknown as { audio?: HTMLMediaElement }).audio; return !!a && !a.paused && a.currentTime > 0.2; });
const cargas = (p: Page) => p.evaluate(() => (window as unknown as { cargas: number }).cargas);
const barra = (p: Page) => p.getByRole('region', { name: 'Sonando' });
const pista = (p: Page, t: string) => p.getByRole('listitem').getByRole('button', { name: new RegExp(`^${t}`) });
const mando = (p: Page, n: string) => barra(p).getByRole('button', { name: n, exact: true }).filter({ visible: true });

async function abrir(p: Page, sitio: Sitio, cual: '1' | '3' = '1'): Promise<void> {
  await sitio.catalogo(cual);
  await p.goto(sitio.url);
  await expect(p.getByRole('heading', { name: 'Todas (8)' })).toBeVisible();
}
async function bajarTodo(p: Page, sitio: Sitio): Promise<void> {
  await abrir(p, sitio);
  await p.getByRole('link', { name: 'Descargas', exact: true }).click();
  await p.getByRole('button', { name: /Descargar todo \(8/ }).click();
  await expect(p.getByText('8 alabanzas, 3 MB.')).toBeVisible({ timeout: 30_000 });
  await p.getByRole('link', { name: 'Inicio', exact: true }).click();
}
const borrar = async (p: Page, t: string): Promise<void> => {
  await p.getByRole('button', { name: `Opciones de ${t}` }).click();
  await p.getByRole('button', { name: 'Borrar la descarga' }).click();
};
const archivos = (p: Page) => p.evaluate(async () => { let n = 0; for await (const _ of (await (await navigator.storage.getDirectory()).getDirectoryHandle('audio', { create: true })).keys()) n++; return n; });

test.describe('mientras baja la que se pidió', () => {
  test('el botón de tocar no revive la anterior con el título de la nueva', async ({ page, sitio }) => {
    await preparar(page);
    await abrir(page, sitio);
    await pista(page, 'Roca firme').click();
    await expect.poll(() => suena(page)).toBe(true);
    await expect(page.getByRole('img', { name: 'Descargada' })).toHaveCount(2);
    await sitio.fallo('lento');
    await pista(page, 'Día de gozo').click();
    await expect(barra(page).getByText(/Bajando/)).toBeVisible();
    await mando(page, 'Pausar').click({ timeout: 1000 }).catch(() => mando(page, 'Reproducir').click());
    await page.waitForTimeout(600);
    expect(await suena(page)).toBe(false);
    await page.waitForTimeout(3000); // Ya llegó, pero se pidió pausa: no arranca sola.
    expect(await suena(page)).toBe(false);
    await mando(page, 'Reproducir').click();
    await expect.poll(() => suena(page)).toBe(true);
    await expect(barra(page).getByText('Día de gozo')).toBeVisible();
  });

  test('si el servidor no la entrega, lo dice y sigue con otra que sí está', async ({ page, sitio }) => {
    await preparar(page);
    await abrir(page, sitio);
    await pista(page, 'Roca firme').click();
    await expect(page.getByRole('img', { name: 'Descargada' })).toHaveCount(2);
    await sitio.fallo('404');
    await pista(page, 'Cantaré').click();
    await expect(barra(page).getByText('Roca firme')).toBeVisible({ timeout: 10_000 });
    await expect(barra(page).getByText(/Bajando/)).toHaveCount(0);
    await expect.poll(() => suena(page)).toBe(true);
  });

  test('cancelar la descarga también cancela la espera', async ({ page, sitio }) => {
    await preparar(page);
    await abrir(page, sitio);
    await sitio.fallo('lento');
    await pista(page, 'Santo').click();
    await expect(barra(page).getByText(/Bajando/)).toBeVisible();
    await page.getByRole('button', { name: 'Opciones de Santo, Señor' }).click();
    await page.getByRole('button', { name: 'Cancelar la descarga' }).click();
    await expect(barra(page).getByText(/Bajando/)).toHaveCount(0);
    await page.waitForTimeout(2500);
    expect(await archivos(page)).toBe(0);
    await expect(page.getByRole('img', { name: 'Descargada' })).toHaveCount(0);
  });

  test('pedida desde otra ventana, también suena al llegar', async ({ page, context, sitio }) => {
    await abrir(page, sitio);
    const otra = await context.newPage();
    await preparar(otra);
    await otra.goto(sitio.url);
    await pista(otra, 'Santo').click();
    await expect.poll(() => suena(otra), { timeout: 10_000 }).toBe(true);
    await expect(barra(otra).getByText(/Bajando/)).toHaveCount(0);
  });

  test('pausar desde otra ventana detiene lo que está bajando', async ({ page, context, sitio }) => {
    await abrir(page, sitio);
    const otra = await context.newPage();
    await otra.goto(`${sitio.url}/descargas`);
    await sitio.fallo('lento');
    await otra.getByRole('button', { name: /Descargar todo/ }).click();
    await expect(otra.getByRole('button', { name: 'Pausar', exact: true })).toBeVisible();
    await expect.poll(async () => (await sitio.pedidos()).filter((x) => x.startsWith('/a/')).length).toBeGreaterThan(0);
    await otra.getByRole('button', { name: 'Pausar', exact: true }).click();
    await page.waitForTimeout(3000);
    await expect(page.getByRole('img', { name: 'Descargada' })).toHaveCount(0);
  });
});

test.describe('los archivos cambian a mitad de la música', () => {
  test('borrar la que suena no la vuelve a bajar: sigue con la próxima', async ({ page, sitio }) => {
    await preparar(page);
    await bajarTodo(page, sitio);
    await pista(page, 'Gloria').click();
    await expect.poll(() => suena(page)).toBe(true);
    await sitio.fallo('ninguno'); // pone a cero la lista de pedidos
    await borrar(page, 'Gloria eterna');
    await expect(barra(page).getByText('Ñandú del valle')).toBeVisible();
    await expect.poll(() => suena(page)).toBe(true);
    await expect(page.getByText(/no se pudo leer/)).toHaveCount(0);
    await page.waitForTimeout(1500);
    expect((await sitio.pedidos()).filter((x) => x.startsWith('/a/'))).toEqual([]);
  });

  test('borrar la siguiente: la música pasa de largo sin culpar a la que suena', async ({ page, sitio }) => {
    await preparar(page, 6);
    await bajarTodo(page, sitio);
    await pista(page, 'Gloria').click();
    await expect.poll(() => suena(page)).toBe(true);
    await borrar(page, 'Ñandú del valle');
    await expect(barra(page).getByText('Oíd la voz')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/no se pudo leer/)).toHaveCount(0);
    await expect.poll(() => suena(page)).toBe(true);
    await expect(page.getByRole('img', { name: 'Descargada' })).toHaveCount(7);
  });

  test('llega la versión corregida de la próxima: suena sin tropezar y no queda el archivo viejo', async ({ page, sitio }) => {
    await preparar(page, 6);
    await bajarTodo(page, sitio);
    await sitio.catalogo('3');
    await page.reload();
    await page.waitForTimeout(800);
    await pista(page, 'Ñandú').click();
    await expect(barra(page).getByText('Oíd la voz')).toBeVisible({ timeout: 15_000 });
    await expect(barra(page).getByText('Paz perfecta')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/no se pudo leer/)).toHaveCount(0);
    await expect(page.getByRole('img', { name: 'Descargada' })).toHaveCount(8);
    await pista(page, 'Santo').click(); // Mientras suena de la versión vieja, su archivo no se toca; después, se borra.
    await expect.poll(() => archivos(page)).toBe(8);
  });

  test('añadir otra vez el MP3 propio que está sonando no lo daña ni lo borra', async ({ page, sitio }) => {
    await preparar(page);
    await page.goto(sitio.url);
    const f = { name: '03 - Mi himno.mp3', mimeType: 'audio/mpeg', buffer: mp3(3) };
    await page.locator('input[type=file]').first().setInputFiles(f);
    await pista(page, 'Mi himno').click();
    await expect.poll(() => suena(page)).toBe(true);
    await page.goto(`${sitio.url}/biblioteca?ver=propias`);
    await pista(page, 'Mi himno').click();
    await expect.poll(() => suena(page)).toBe(true);
    await page.locator('input[type=file]').first().setInputFiles(f);
    await expect(page.getByText('Se añadió 1 archivo a Mi música.')).toBeVisible();
    await mando(page, 'Pausar').click();
    for (let i = 0; i < 3; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150); }
    await mando(page, 'Reproducir').click();
    await expect.poll(() => suena(page)).toBe(true);
    await page.waitForTimeout(1500);
    await expect(pista(page, 'Mi himno')).toBeVisible();
    await expect(page.getByText(/no se pudo leer/)).toHaveCount(0);
  });

  test('si el archivo desaparece a media pista, no se queda muda: avisa y sigue con la próxima', async ({ page, sitio }, info) => {
    test.skip(info.project.name !== 'escritorio', 'Cada motor reacciona distinto; el que se queda mudo es Chromium.');
    // Una pista larga: las cortas caben enteras en la memoria del navegador y nunca fallarían.
    const larga = Buffer.concat([limpios(), limpios(), limpios()]);
    await preparar(page, 16);
    await page.goto(`${sitio.url}/biblioteca?ver=propias`);
    await page.locator('input[type=file]').first().setInputFiles([['A larga', larga], ['B corta', mp3(1)]].map(([n, buffer]) => ({ name: `${n as string}.mp3`, mimeType: 'audio/mpeg', buffer: buffer as Buffer })));
    await pista(page, 'A larga').click();
    await expect.poll(() => suena(page)).toBe(true);
    await page.evaluate(async () => {
      const d = (await (await navigator.storage.getDirectory()).getDirectoryHandle('audio')) as unknown as { removeEntry(n: string): Promise<void>; values(): AsyncIterable<FileSystemFileHandle> };
      for await (const h of d.values()) if ((await h.getFile()).size > 2e6) await d.removeEntry(h.name);
    });
    await expect(page.getByText('«A larga» no se pudo leer. Añádela otra vez.')).toBeVisible({ timeout: 70_000 });
    await expect(barra(page).getByText('B corta')).toBeVisible();
    await expect.poll(() => suena(page)).toBe(true);
  });

  test('un MP3 sin etiquetas, como los publicados, suena aunque esté solo en la cola', async ({ page, sitio, browserName }) => {
    await preparar(page);
    await page.goto(`${sitio.url}/biblioteca?ver=propias`);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Limpio.mp3', mimeType: 'audio/mpeg', buffer: limpios() });
    for (let n = 0; n < 3; n++) {
      await pista(page, 'Limpio').click();
      await expect.poll(() => suena(page), { timeout: 10_000 }).toBe(true);
      // A la primera. El motor de Safari para Linux es la excepción: en frío rechaza algunos audios grandes, y la app insiste.
      if (browserName !== 'webkit') expect(await cargas(page)).toBe(n + 1);
    }
    await expect(page.getByText(/no se pudo/)).toHaveCount(0);
  });

  test('si el navegador rechaza el audio tres veces seguidas, insiste hasta que suena', async ({ page, sitio }) => {
    await preparar(page);
    await page.addInitScript(() => {
      const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!;
      let quedan = 3;
      Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...d, set(x: string) { d.set!.call(this, quedan-- > 0 ? URL.createObjectURL(new Blob(['no es audio'], { type: 'audio/mpeg' })) : x); } });
    });
    await bajarTodo(page, sitio);
    await pista(page, 'Gloria').click();
    await expect.poll(() => suena(page), { timeout: 15_000 }).toBe(true);
    await expect(barra(page).getByText('Gloria eterna')).toBeVisible();
    await expect(page.getByText(/no se pudo/)).toHaveCount(0);
  });

  test('comprobar la música mientras suena no la corta ni la da por dañada', async ({ page, sitio }) => {
    await preparar(page);
    await bajarTodo(page, sitio);
    await pista(page, 'Gloria').click();
    await expect.poll(() => suena(page)).toBe(true);
    await page.getByRole('link', { name: 'Ajustes', exact: true }).click();
    await page.getByRole('button', { name: 'Comprobar pistas' }).click();
    await expect(page.getByText('Todo está bien: 8 pistas intactas.')).toBeVisible();
    expect(await suena(page)).toBe(true);
  });

  test('cancelar una del catálogo no borra el mismo MP3 que ya era propio', async ({ page, sitio }) => {
    await abrir(page, sitio);
    await page.goto(`${sitio.url}/biblioteca?ver=propias`);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Mio.mp3', mimeType: 'audio/mpeg', buffer: mp3(0) });
    await expect(pista(page, 'Mio')).toBeVisible();
    await sitio.fallo('lento');
    await page.goto(sitio.url);
    await page.getByRole('button', { name: 'Opciones de Santo, Señor' }).click();
    await page.getByRole('button', { name: /^Descargar/ }).click();
    await page.getByRole('button', { name: 'Opciones de Santo, Señor' }).click();
    await page.getByRole('button', { name: 'Cancelar la descarga' }).click();
    await page.waitForTimeout(1000);
    expect(await archivos(page)).toBe(1);
  });
});

test('en modo privado, donde no se puede guardar, lo dice en vez de culpar al archivo', async ({ page, sitio }) => {
  // Así responde el motor del iPhone en una ventana privada. La orden llega al proceso aparte por su código.
  const archivo = readdirSync('dist-pruebas/assets').find((f) => /^taller\.worker.*\.js$/.test(f))!;
  const sinDisco = "navigator.storage.getDirectory = async () => { throw new DOMException('transient', 'UnknownError'); };";
  await page.route(`**/assets/${archivo}`, (r) => r.fulfill({ contentType: 'text/javascript', body: sinDisco + readFileSync(`dist-pruebas/assets/${archivo}`, 'utf8') }));
  await abrir(page, sitio);
  await pista(page, 'Santo').click();
  await expect(pista(page, 'Santo').getByText('Este navegador no deja guardarla.')).toBeVisible();
  await expect(barra(page).getByText(/Bajando/)).toHaveCount(0);
  await page.getByRole('link', { name: 'Biblioteca', exact: true }).click();
  await page.getByRole('link', { name: /^Mi música/ }).click();
  await page.locator('input[type=file]').first().setInputFiles({ name: 'Mio.mp3', mimeType: 'audio/mpeg', buffer: mp3(0) });
  await expect(page.getByText('«Mio.mp3» no se pudo guardar. En modo privado el navegador no lo permite (UnknownError).')).toBeVisible();
});

test('una versión retirada del servidor se cambia por la nueva sin molestar', async ({ page, sitio }) => {
  await preparar(page);
  await abrir(page, sitio);
  await sitio.catalogo('3'); // La app sigue abierta con el catálogo de antes.
  await pista(page, 'Cantaré').click();
  await expect.poll(() => suena(page), { timeout: 10_000 }).toBe(true);
  await expect(barra(page).getByText('Cantaré a Jehová')).toBeVisible();
});

test('al volver a la app se entera de los himnos nuevos sin cerrarla', async ({ page, sitio }) => {
  await page.clock.install();
  await abrir(page, sitio);
  await sitio.catalogo('2');
  await page.clock.fastForward('01:00:00');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('heading', { name: 'Todas (10)' })).toBeVisible();
});

test.describe('órdenes cruzadas', () => {
  test('buscar justo después de tocar, y pausar justo después de saltar', async ({ page, sitio }) => {
    await preparar(page);
    await bajarTodo(page, sitio);
    await page.evaluate(() => {
      const fila = [...document.querySelectorAll<HTMLElement>('.tocar')].find((x) => x.textContent?.includes('Gloria'))!;
      fila.click();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    await expect.poll(() => suena(page), { timeout: 3000 }).toBe(true);
    await page.evaluate(() => {
      const boton = (n: string) => [...document.querySelectorAll<HTMLElement>(`.barra [aria-label="${n}"]`)].find((x) => x.checkVisibility())!;
      boton('Siguiente').click();
      boton('Pausar').click();
    });
    await page.waitForTimeout(800);
    expect(await suena(page)).toBe(false);
    await expect(barra(page).getByText('Ñandú del valle')).toBeVisible();
  });

  test('quitar la que suena cuando está repetida en la cola', async ({ page, sitio }) => {
    await preparar(page, 6);
    await page.goto(`${sitio.url}/biblioteca?ver=propias`);
    await page.locator('input[type=file]').first().setInputFiles([0, 1, 2].map((i) => ({ name: `Mia ${'ABC'[i]}.mp3`, mimeType: 'audio/mpeg', buffer: mp3(i) })));
    await expect(pista(page, 'Mia C')).toBeVisible();
    await pista(page, 'Mia A').click();
    for (const n of ['Mia A', 'Mia B', 'Mia A']) {
      await page.getByRole('button', { name: `Opciones de ${n}` }).click();
      await page.getByRole('button', { name: 'Añadir a la cola' }).click();
    }
    await page.getByRole('button', { name: 'Opciones de Mia A' }).click();
    await page.getByRole('button', { name: 'Borrar de la app' }).click();
    await page.getByRole('button', { name: /Sí, borrarla/ }).click();
    for (const n of ['Mia B', 'Mia C', 'Mia B']) await expect(barra(page).getByText(n)).toBeVisible({ timeout: 15_000 });
  });

  test('el temporizador que venció en pausa no corta la música al volver', async ({ page, sitio }) => {
    await page.clock.install();
    await preparar(page);
    await bajarTodo(page, sitio);
    await pista(page, 'Gloria').click();
    await expect.poll(() => suena(page)).toBe(true);
    await barra(page).getByRole('button', { name: /Abrir el reproductor/ }).click();
    const d = page.getByRole('dialog', { name: 'Reproductor' });
    await d.getByLabel('Apagar').selectOption('10');
    await d.getByRole('button', { name: 'Pausar', exact: true }).click();
    await page.clock.fastForward('08:00:00');
    await d.getByRole('button', { name: 'Reproducir', exact: true }).click();
    await page.waitForTimeout(1500);
    expect(await suena(page)).toBe(true);
    await expect(d.getByLabel('Apagar')).toHaveValue('');
  });

  test('al reabrir, el orden aleatorio sigue marcado y se puede deshacer', async ({ page, sitio }) => {
    await preparar(page);
    await bajarTodo(page, sitio);
    await page.getByRole('button', { name: 'Mezclarlas' }).click();
    await expect.poll(() => suena(page)).toBe(true);
    await page.reload();
    await barra(page).getByRole('button', { name: /Abrir el reproductor/ }).click();
    const d = page.getByRole('dialog', { name: 'Reproductor' });
    await expect(d.getByRole('button', { name: 'Orden aleatorio' })).toHaveAttribute('aria-pressed', 'true');
    await d.getByRole('button', { name: 'Orden aleatorio' }).click();
    await d.getByRole('button', { name: 'Cola', exact: true }).click();
    const nombres = await d.locator('.nombre').allTextContents();
    expect(nombres).toEqual(['Cantaré a Jehová', 'Día de gozo', 'Gloria eterna', 'Ñandú del valle', 'Oíd la voz', 'Paz perfecta', 'Roca firme', 'Santo, Señor']);
  });

  test('abrir y cerrar enseguida no borra la cola guardada', async ({ page, sitio }) => {
    await preparar(page);
    await bajarTodo(page, sitio);
    await pista(page, 'Gloria').click();
    await expect.poll(() => suena(page)).toBe(true);
    await page.addInitScript(() => {
      // Un teléfono lento: la base tarda, y la persona cierra antes.
      const abrir = indexedDB.open.bind(indexedDB);
      let primera = true;
      addEventListener('DOMContentLoaded', () => { if (!sessionStorage.getItem('ya')) { sessionStorage.setItem('ya', '1'); dispatchEvent(new PageTransitionEvent('pagehide')); } });
      indexedDB.open = (...a) => { primera = false; void primera; return abrir(...a); };
    });
    await page.reload();
    await page.waitForTimeout(800);
    await page.reload();
    await expect(barra(page).getByText('Gloria eterna')).toBeVisible();
  });

  test('pausar y mover la barra enseguida: sigue en pausa y el botón lo dice', async ({ page, sitio }) => {
    await preparar(page);
    await bajarTodo(page, sitio);
    await pista(page, 'Gloria').click();
    await expect.poll(() => suena(page)).toBe(true);
    await page.evaluate(() => {
      [...document.querySelectorAll<HTMLElement>('.barra [aria-label="Pausar"]')].find((x) => x.checkVisibility())!.click();
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    await expect(mando(page, 'Reproducir')).toBeVisible();
    await page.waitForTimeout(600);
    expect(await suena(page)).toBe(false);
  });

  test('doble toque en favorita y en crear lista', async ({ page, sitio }) => {
    await bajarTodo(page, sitio);
    await pista(page, 'Gloria').click();
    await barra(page).getByRole('button', { name: /Abrir el reproductor/ }).click();
    await page.evaluate(() => { const b = document.querySelector<HTMLElement>('dialog [aria-label="Marcar como favorita"]')!; b.click(); b.click(); });
    await page.waitForTimeout(300);
    await expect(page.getByRole('button', { name: 'Marcar como favorita' })).toBeVisible();
    await page.goto(`${sitio.url}/biblioteca`);
    await page.getByRole('button', { name: 'Lista nueva' }).click();
    await page.getByLabel('Nombre de la lista nueva').fill('Culto');
    await page.evaluate(() => { const f = document.querySelector('dialog form') as HTMLFormElement; f.requestSubmit(); f.requestSubmit(); });
    await page.waitForTimeout(300);
    await expect(page.getByRole('link', { name: /^Culto/ })).toHaveCount(1);
  });
});

test('un respaldo con pistas repetidas no rompe la lista', async ({ page, sitio }) => {
  await abrir(page, sitio);
  await page.goto(`${sitio.url}/ajustes`);
  const texto = JSON.stringify({ app: 'alabanzas', formato: 1, favoritas: [], listas: [{ nombre: 'Doble', pistas: ['prueba-0', 'prueba-0', 'prueba-1'] }] });
  await page.getByLabel('Restaurar respaldo').setInputFiles({ name: 'r.txt', mimeType: 'text/plain', buffer: Buffer.from(texto) });
  await expect(page.getByText('0 favoritas y 1 lista añadidas.')).toBeVisible();
  await page.getByRole('link', { name: 'Biblioteca', exact: true }).click();
  await page.getByRole('link', { name: /^Doble/ }).click();
  await expect(pista(page, 'Santo')).toHaveCount(1);
  await expect(pista(page, 'Cantaré')).toBeVisible();
});

test('«Ir al contenido» lleva el foco al contenido', async ({ page, sitio }) => {
  await abrir(page, sitio);
  await page.getByRole('link', { name: 'Ir al contenido' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});

test('dejar la letra abierta, salir y volver: la pantalla sigue sin apagarse', async ({ page, sitio }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { candados: number };
    w.candados = 0;
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { w.candados++; return { release: async () => {} }; } } });
  });
  await bajarTodo(page, sitio);
  await pista(page, 'Santo').click();
  await barra(page).getByRole('button', { name: /Abrir el reproductor/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Letra', exact: true }).click();
  const n = () => page.evaluate(() => (window as unknown as { candados: number }).candados);
  await expect.poll(n).toBe(1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // El teléfono soltó el candado al salir.
  await expect.poll(n).toBe(2);
});

test('la barra de desplazamiento de la letra no es blanca sobre oscuro', async ({ page, sitio }) => {
  await bajarTodo(page, sitio);
  await pista(page, 'Santo').click();
  await barra(page).getByRole('button', { name: /Abrir el reproductor/ }).click();
  expect(await page.getByRole('dialog').evaluate((d) => getComputedStyle(d).colorScheme)).toBe('dark');
});
