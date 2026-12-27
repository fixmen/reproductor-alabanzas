import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { firmar, firmaValida } from '../../src/nucleo/firma.ts';
import type { Bytes } from '../../src/nucleo/hash.ts';

test('las claves creadas sirven para firmar y la página no usa la red', async ({ page }) => {
  const pedidos: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('file:')) pedidos.push(r.url()); });
  await page.goto(pathToFileURL(join(import.meta.dirname, '../../herramientas/claves.html')).href);
  await page.getByRole('button', { name: 'Crear las dos claves' }).click();
  await expect(page.getByRole('status')).toHaveText('Claves creadas.');
  const publicas = JSON.parse(await page.getByLabel('3. Claves públicas').inputValue()) as JsonWebKey[];
  expect(publicas).toHaveLength(2);
  for (const c of publicas) expect(Object.keys(c)).toEqual(['kty', 'crv', 'x', 'y']);
  const datos = new Uint8Array([1, 2, 3]) as Bytes;
  for (const [i, campo] of ['1. Clave privada actual', '2. Clave privada de reserva'].entries()) {
    const jwk = JSON.parse(await page.getByLabel(campo).inputValue()) as JsonWebKey;
    const k = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const f = await firmar(datos, k);
    expect(await firmaValida(datos, f, publicas[i]!)).toBe(true);
    expect(await firmaValida(datos, f, publicas[1 - i]!)).toBe(false);
  }
  await expect(page.getByRole('button', { name: 'Crear las dos claves' })).toBeDisabled();
  expect(await page.evaluate(() => fetch('https://example.org').then(() => 'salió', () => 'bloqueada'))).toBe('bloqueada');
  expect(pedidos.filter((u) => !u.startsWith('https://example.org'))).toEqual([]);
});
