import { expect, test as basico, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** Vigila en TODAS las pruebas: ni errores, ni CSP rota, ni dominios ajenos. */
const test = basico.extend<{ vigilar: void }>({
  vigilar: [async ({ page }, use) => {
    const malos: string[] = [];
    page.on('pageerror', (e) => malos.push(`error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_|Failed to load resource/.test(m.text())) malos.push(m.text()); });
    page.context().on('request', (r) => { if (!/^(blob:|data:|http:\/\/localhost:8787\/)/.test(r.url())) malos.push(`dominio ajeno: ${r.url()}`); });
    await use();
    expect(malos).toEqual([]);
  }, { auto: true }],
});

const paso = (p: Page, n: number) => p.locator('section.paso').nth(n - 1);
const estado = (p: Page, n: number) => paso(p, n).locator('.estado');

async function abrir(p: Page): Promise<void> {
  await p.goto('/');
  await p.waitForFunction(async () => { await navigator.serviceWorker.ready; return true; });
}
async function descargar(p: Page): Promise<void> {
  await p.getByRole('button', { name: 'Descargar las 10 pistas' }).click();
  await expect(estado(p, 2)).toHaveText('✓ Superada', { timeout: 30_000 });
}
/** Acelera el audio y permite simular que la pantalla se apaga. */
async function simular(p: Page, velocidad = 8): Promise<void> {
  await p.addInitScript((v) => {
    const tocar = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { this.playbackRate = v; this.defaultPlaybackRate = v; return tocar.call(this); };
    let oculta = false;
    Object.defineProperty(document, 'visibilityState', { get: () => (oculta ? 'hidden' : 'visible') });
    (window as unknown as { pantalla: (x: boolean) => void }).pantalla = (encendida) => { oculta = !encendida; document.dispatchEvent(new Event('visibilitychange')); };
  }, velocidad);
}
const pantalla = (p: Page, encendida: boolean) =>
  p.evaluate((x) => (window as unknown as { pantalla: (x: boolean) => void }).pantalla(x), encendida);

test('descarga, comprueba, daña y repara bajando un solo trozo', async ({ page }) => {
  await abrir(page);
  await descargar(page);
  await expect(paso(page, 2)).toContainText('10 pistas listas');
  const pedidos: string[] = [];
  page.context().on('request', (r) => { if (r.url().includes('/tonos/')) pedidos.push(r.headers()['range'] ?? 'completo'); });
  await page.getByRole('button', { name: 'Dañar una y reparar' }).click();
  await expect(paso(page, 2)).toContainText('se detectó en el trozo 4');
  expect(pedidos).toEqual(['bytes=196608-']);
});

test('un servidor que altera un byte no consigue colar el archivo', async ({ page, context }) => {
  let veces = 0;
  await context.route('**/tonos/*.mp3', async (r) => {
    const x = await r.fetch();
    const b = Buffer.from(await x.body());
    b[100_000]! ^= 1;
    veces++;
    await r.fulfill({ response: x, body: b });
  });
  await abrir(page);
  await page.getByRole('button', { name: 'Descargar las 10 pistas' }).click();
  await expect(paso(page, 2)).toContainText('Un trozo llegó mal 3 veces', { timeout: 20_000 });
  expect(veces).toBe(3);
  await expect(page.getByRole('button', { name: 'Empezar' })).toBeDisabled();
});

test('sin red a media descarga conserva lo hecho y continúa', async ({ page, context }) => {
  let n = 0;
  await context.route('**/tonos/*.mp3', (r) => (++n > 3 ? r.abort() : r.continue()));
  await abrir(page);
  await page.getByRole('button', { name: 'Descargar las 10 pistas' }).click();
  await expect(paso(page, 2)).toContainText('No hay conexión', { timeout: 40_000 });
  await context.unroute('**/tonos/*.mp3');
  const pedidos: string[] = [];
  context.on('request', (r) => { if (r.url().includes('/tonos/')) pedidos.push(r.url()); });
  await descargar(page);
  expect(new Set(pedidos).size).toBe(7);
});

test('si no logra guardar la copia sin internet, lo dice y vuelve a intentarlo', async ({ page, context }) => {
  await page.addInitScript(() => {
    const registrar = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    let n = 0;
    navigator.serviceWorker.register = (...a) => (n++ < 2 ? Promise.reject(new TypeError('404')) : registrar(...a));
  });
  await page.goto('/');
  await expect(paso(page, 6)).toContainText('aún no se ha podido guardar');
  await expect(paso(page, 6)).toContainText('ya está guardada', { timeout: 20_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('la página prohíbe que Cloudflare le añada scripts', async ({ request }) => {
  for (const ruta of ['/', '/sw.js', '/version.txt']) {
    const r = await request.get(ruta);
    expect(r.status()).toBe(200);
    expect(r.headers()['cache-control'], ruta).toContain('no-transform');
  }
  const tono = JSON.parse(readFileSync('fase0/src/tonos.json', 'utf8')) as Array<{ ficha: { sha256: string } }>;
  const r = await request.get(`/tonos/${tono[0]!.ficha.sha256}.mp3`);
  expect(r.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});

test('un error del servidor no se confunde con estar sin internet', async ({ page, context }) => {
  await context.route('**/version.txt', (r) => r.fulfill({ status: 503, body: 'x' }));
  await page.goto('/');
  await expect(paso(page, 6)).toContainText('ya está guardada');
  await expect(estado(page, 6)).toHaveText('Pendiente');
});

test('un archivo de la app alterado en el camino no se guarda como copia', async ({ page, context }) => {
  await context.route('**/iconos/icono-180.png', async (r) => {
    const x = await r.fetch();
    await r.fulfill({ response: x, body: Buffer.concat([await x.body(), Buffer.from([0])]) });
  });
  await page.goto('/');
  await expect(paso(page, 6)).toContainText('aún no se ha podido guardar', { timeout: 10_000 });
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(false);
});

test('abre y suena sin internet tras cerrar la pestaña', async ({ page, context }) => {
  await simular(page);
  await abrir(page);
  await descargar(page);
  await page.close();
  await context.setOffline(true);
  const otra = await context.newPage();
  await simular(otra);
  await otra.goto('/');
  await expect(estado(otra, 2)).toHaveText('✓ Superada');
  await otra.getByRole('button', { name: 'Empezar' }).click();
  await expect(estado(otra, 6)).toHaveText('✓ Superada');
  await expect(otra.locator('.barra')).toContainText('Tono 1');
});

for (const [i, nombre] of ['Cambio normal', 'Cambio anticipado', 'Audio continuo'].entries()) {
  test(`método ${i + 1} (${nombre}): toca las 10 seguidas y lo deja anotado`, async ({ page }) => {
    await simular(page);
    await abrir(page);
    await descargar(page);
    await page.getByRole('radio', { name: nombre }).check();
    await page.getByRole('button', { name: 'Empezar' }).click();
    await expect(page.locator('.barra')).toContainText('1/10');
    await page.waitForTimeout(600);
    await pantalla(page, false);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('fase0-registro')!.includes('"completa"')), { timeout: 60_000 }).toBe(true);
    await pantalla(page, true);
    await expect(estado(page, 3)).toHaveText('✓ Superada');
    await expect(paso(page, 3)).toContainText('10 pistas seguidas');
    await expect(page.locator('.barra')).toBeHidden();
  });
}

test('con la pantalla encendida no regala el aprobado', async ({ page }) => {
  await simular(page, 16);
  await abrir(page);
  await descargar(page);
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('fase0-registro')!.includes('"completa"')), { timeout: 60_000 }).toBe(true);
  await expect(estado(page, 3)).toHaveText('… Incompleta');
});

test('pausar, seguir y detener', async ({ page }) => {
  await abrir(page);
  await descargar(page);
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.barra')).toContainText('Tono 1');
  await page.locator('.barra').getByRole('button', { name: 'Pausar' }).click();
  await page.locator('.barra').getByRole('button', { name: 'Seguir' }).click();
  await expect(page.locator('.barra').getByRole('button', { name: 'Pausar' })).toBeVisible();
  await page.locator('.barra').getByRole('button', { name: 'Detener' }).click();
  await expect(page.locator('.barra')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Empezar' })).toBeEnabled();
  await expect(page.locator('textarea')).not.toHaveValue(/ error /);
});

test('usa MP3 propios, rechaza lo que no es audio y no interpreta HTML en el nombre', async ({ page }) => {
  await abrir(page);
  const tonos = JSON.parse(readFileSync('fase0/src/tonos.json', 'utf8')) as Array<{ ficha: { sha256: string } }>;
  const buffer = readFileSync(`fase0/public/tonos/${tonos[0]!.ficha.sha256}.mp3`);
  await page.locator('input[type=file]').setInputFiles([
    { name: '<img src=x onerror=alert(1)>.mp3', mimeType: 'audio/mpeg', buffer },
    { name: 'falso.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('<!doctype html>no soy audio'.repeat(99)) },
  ]);
  await expect(paso(page, 2)).toContainText('falso.mp3: Error: No es un MP3');
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.barra')).toContainText('<img src=x onerror=alert(1)>');
  expect(await page.locator('img').count()).toBe(0);
});

test('cabe en 360 px y los botones miden al menos 48 px', async ({ page }, info) => {
  await page.setViewportSize({ width: info.project.name === 'movil' ? 360 : 1280, height: 740 });
  await abrir(page);
  await descargar(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  for (const b of await page.locator('button:visible, label.boton:visible').all()) {
    expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  }
  await page.screenshot({ path: `reports/${info.project.name}.png`, fullPage: true });
});

test('si el sistema la para justo al cambiar de pista, la reanuda; si es a mitad, no', async ({ page }) => {
  await simular(page, 1);
  await abrir(page);
  await descargar(page);
  await page.evaluate(() => {
    // El primer play() se interrumpe enseguida, como hizo un Android real.
    const tocar = HTMLMediaElement.prototype.play;
    let n = 0;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      (window as unknown as { audio: HTMLMediaElement }).audio = this;
      const p = tocar.call(this);
      if (n++ === 0) this.pause();
      return p;
    };
  });
  await page.getByRole('button', { name: 'Empezar' }).click();
  const registro = () => page.evaluate(() => localStorage.getItem('fase0-registro')!);
  await expect.poll(registro).toContain('reintento 1');
  await expect.poll(registro).toContain('"suena"');
  await page.evaluate(() => (window as unknown as { audio: HTMLMediaElement }).audio.pause());
  await expect(page.locator('.barra').getByRole('button', { name: 'Seguir' })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('.barra').getByRole('button', { name: 'Seguir' })).toBeVisible();
  expect((await registro()).match(/reintento/g)).toHaveLength(1);
});

test('app y web abiertas a la vez: solo suena una y ninguna borra lo anotado por la otra', async ({ page, context }) => {
  await simular(page, 1);
  await abrir(page);
  await descargar(page);
  const otra = await context.newPage();
  await simular(otra, 1);
  await otra.goto('/');
  await expect(estado(otra, 2)).toHaveText('✓ Superada');
  await page.bringToFront();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.barra')).toContainText('Tono 1');
  await otra.bringToFront();
  await otra.getByRole('radio', { name: 'Audio continuo' }).check();
  await otra.getByRole('button', { name: 'Empezar' }).click();
  await expect(page.locator('.barra')).toBeHidden();
  await expect(otra.locator('.barra')).toContainText('Tono 1');
  await expect.poll(() => otra.evaluate(() => {
    const ev = JSON.parse(localStorage.getItem('fase0-registro')!) as Array<{ tipo: string; metodo?: string }>;
    return `${ev.filter((e) => e.tipo === 'abrir').length} ${ev.filter((e) => e.tipo === 'inicio').map((e) => e.metodo).join()}`;
  })).toBe('2 cambio,continuo');
});
