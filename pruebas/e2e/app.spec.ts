import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { RUTAS } from '../../src/app/rutas.ts';
import { expect, test } from './vigilante.ts';

const guardada = (p: Page) => p.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 15_000 });

test('en modo avión abren todas las pantallas, entrando directamente a cada una', async ({ page, context }) => {
  await page.goto('/');
  await guardada(page);
  await page.close();
  await context.setOffline(true);
  for (const r of RUTAS) {
    const p = await context.newPage();
    await p.goto(r.camino);
    await expect(p.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(p.getByRole('link', { name: r.nombre, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(p.getByText('Sin internet. Lo que ya tienes guardado funciona igual.')).toBeVisible();
    // Letras e iconos también salen de la copia.
    expect(await p.evaluate(() => document.fonts.ready.then(() => document.fonts.check('700 16px "Alegreya Sans"')))).toBe(true);
    await p.close();
  }
  const p = await context.newPage();
  await p.goto('/prueba/');
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Prueba de audio en segundo plano');
});

test('navegar cambia título, dirección y foco, y atrás devuelve la posición', async ({ page }) => {
  await page.goto('/');
  let cargas = 0;
  page.on('load', () => cargas++);
  await page.evaluate(() => { document.querySelector('main')!.style.minHeight = '4000px'; scrollTo(0, 300); });
  await page.getByRole('link', { name: 'Buscar', exact: true }).click();
  await expect(page).toHaveURL('/buscar');
  await expect(page).toHaveTitle('Buscar | Alabanzas');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveTitle('Alabanzas');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(300);
  expect(cargas).toBe(0);
});

test('cada dirección responde bien y una inventada da 404 con salida', async ({ page, request }) => {
  for (const r of RUTAS) expect((await request.get(r.camino)).status(), r.camino).toBe(200);
  const r = await page.goto('/no-existe');
  expect(r!.status()).toBe(404);
  await page.getByRole('link', { name: 'Volver al inicio' }).click();
  await expect(page).toHaveURL('/');
});

test('cabeceras de seguridad en páginas, archivos y errores', async ({ request }) => {
  for (const ruta of ['/', '/ajustes', '/prueba/', '/sw.js', '/no-existe']) {
    const h = (await request.get(ruta)).headers();
    expect(h['content-security-policy'], ruta).toContain("default-src 'none'; script-src 'self'; style-src 'self'");
    expect(h['content-security-policy'], ruta).not.toMatch(/unsafe|\*|http/);
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['strict-transport-security']).toContain('max-age=31536000');
    expect(h['cache-control'], ruta).toContain('no-transform');
  }
  const html = await (await request.get('/')).text();
  expect(html).not.toMatch(/<script(?![^>]*\bsrc=)/);
  const js = /src="(\/assets\/[^"]+)"/.exec(html)![1]!;
  expect((await request.get(js)).headers()['cache-control']).toBe('public, max-age=31536000, immutable');
});

test('sin fallos de accesibilidad, en claro y en oscuro', async ({ page }) => {
  for (const tema of ['Claro', 'Oscuro']) {
    await page.goto('/ajustes');
    await page.getByRole('radio', { name: tema }).check();
    for (const r of RUTAS) {
      await page.goto(r.camino);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => `${tema} ${r.camino} ${v.id}: ${v.nodes.map((n) => n.target).join()}`)).toEqual([]);
    }
  }
});

test('claro por defecto aunque el teléfono esté en oscuro; el elegido se conserva sin parpadeo', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/ajustes');
  const fondo = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await fondo()).toBe('rgb(244, 246, 241)');
  await page.getByRole('radio', { name: 'Oscuro' }).check();
  expect(await fondo()).toBe('rgb(31, 39, 18)');
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => document.documentElement?.dataset['tema'] === 'oscuro');
  await expect(page.getByRole('radio', { name: 'Oscuro' })).toBeChecked();
});

test('se recorre entera con el teclado', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Ir al contenido' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Ir al contenido' })).toBeInViewport();
  for (const r of RUTAS) {
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: r.nombre, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/ajustes');
});

test('comprobar la app detecta y repara un archivo dañado; sin internet lo dice', async ({ page, context }) => {
  await page.goto('/ajustes');
  await guardada(page);
  const boton = page.getByRole('button', { name: 'Comprobar ahora' });
  await boton.click();
  await expect(page.getByText(/archivos están intactos/)).toBeVisible();
  const danar = () => page.evaluate(async () => {
    const caja = await caches.open((await caches.keys()).find((c) => c.startsWith('app-'))!);
    await caja.put('/iconos/icono-180.png', new Response('dañado'));
  });
  await danar();
  await context.setOffline(true);
  await boton.click();
  await expect(page.getByText(/1 de \d+ archivos están dañados/)).toBeVisible();
  await context.setOffline(false);
  await boton.click();
  await expect(page.getByText(/Se repararon 1 de/)).toBeVisible();
});

test('abre sin internet en menos de 1.5 s con un procesador 4 veces más lento', async ({ page, context }) => {
  await page.goto('/');
  await guardada(page);
  await page.close();
  await context.setOffline(true);
  const p = await context.newPage();
  const cdp = await context.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await p.goto('/');
  await expect(p.getByRole('heading', { level: 1 })).toBeVisible();
  const ms = await p.evaluate(() => performance.getEntriesByType('paint').find((x) => x.name === 'first-contentful-paint')!.startTime);
  test.info().annotations.push({ type: 'primer dibujo', description: `${Math.round(ms)} ms` });
  expect(ms).toBeLessThan(1500);
});

for (const [ancho, alto] of [[320, 568], [360, 740], [740, 360], [820, 1180], [1024, 700], [1440, 900]] as const) {
  test(`se ve entera a ${ancho} × ${alto}`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: alto });
    for (const r of RUTAS) {
      await page.goto(r.camino);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), r.camino).toBeLessThanOrEqual(0);
      for (const l of await page.locator('nav li a, main button:visible, main a.boton').all()) {
        const c = (await l.boundingBox())!;
        expect(c.height, `${r.camino} ${await l.innerText()}`).toBeGreaterThanOrEqual(48);
      }
      const nav = (await page.getByRole('navigation').boundingBox())!;
      if (ancho < 600) expect(Math.round(nav.y + nav.height)).toBe(alto);
      else expect(nav.x).toBe(0);
    }
  });
}

test('con la letra del sistema al doble no se corta nada', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const r of RUTAS) {
    await page.goto(r.camino);
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), r.camino).toBeLessThanOrEqual(0);
  }
});

test.describe('actualización', () => {
  test.describe.configure({ mode: 'serial' });
  test.use({ baseURL: 'http://localhost:8788' });
  test.skip(({ isMobile }) => !isMobile, 'comparten un único servidor de versiones');
  const publicar = (p: Page, v: string) => p.request.get(`/_publicar/${v}`);
  const version = (p: Page) => p.evaluate(() => document.documentElement.dataset['version']);

  test('al abrir pasa sola a la versión nueva y conserva lo del usuario', async ({ page }) => {
    await publicar(page, '1');
    await page.goto('/');
    await guardada(page);
    expect(await version(page)).toBe('1');
    await page.evaluate(() => localStorage.setItem('mi-lista', 'intacta'));
    await publicar(page, '2');
    await page.goto('/buscar');
    await expect.poll(() => version(page).catch(() => ''), { timeout: 15_000 }).toBe('2');
    await expect(page).toHaveURL('/buscar');
    expect(await page.evaluate(() => localStorage.getItem('mi-lista'))).toBe('intacta');
    // Solo se bajó lo que cambió, no la app entera otra vez.
    const pedidos = JSON.parse(await (await page.request.get('/_pedidos')).text()) as string[];
    expect(pedidos.filter((x) => x.startsWith('/assets/') || x.startsWith('/iconos/'))).toEqual([]);
    expect(await page.evaluate(() => caches.keys())).toEqual(['app-v2']);
  });

  test('si alguien ya la está usando, espera a la próxima apertura', async ({ page }) => {
    await publicar(page, '1');
    await page.goto('/');
    await guardada(page);
    await publicar(page, '3');
    await page.goto('/', { waitUntil: 'commit' });
    await page.getByRole('link', { name: 'Biblioteca' }).click();
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting, undefined, { timeout: 15_000 });
    await page.waitForTimeout(500);
    expect(await version(page)).toBe('1');
    await expect(page).toHaveURL('/biblioteca');
    await page.reload();
    await expect.poll(() => version(page).catch(() => ''), { timeout: 15_000 }).toBe('3');
  });

  test('quien solo tenía la prueba de la fase 0 recibe la app', async ({ page }) => {
    await publicar(page, '1');
    await page.goto('/');
    await guardada(page);
    await page.evaluate(async () => { await (await caches.open('app-v1')).delete('/tema.js'); });
    await publicar(page, '4');
    // Se busca la versión como hacía aquella página: sin pedir el cambio.
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
    await expect.poll(() => page.evaluate(() => caches.keys()).catch(() => []), { timeout: 15_000 }).toEqual(['app-v4']);
  });

  test('si la versión nueva llega alterada, sigue la anterior y funciona sin internet', async ({ page, context }) => {
    await publicar(page, '1');
    await page.goto('/');
    await guardada(page);
    await publicar(page, 'rota');
    await page.goto('/');
    await page.waitForTimeout(3000);
    expect(await version(page)).toBe('1');
    expect(await page.evaluate(() => caches.keys())).toEqual(['app-v1']);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
