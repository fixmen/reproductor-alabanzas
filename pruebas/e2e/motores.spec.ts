import { RUTAS } from '../../src/app/rutas.ts';
import { expect, test } from './vigilante.ts';

test('las pantallas y la navegación funcionan', async ({ page }) => {
  await page.goto('/');
  for (const r of [...RUTAS].reverse()) {
    await page.getByRole('link', { name: r.nombre, exact: true }).click();
    await expect(page).toHaveURL(r.camino);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test('el tema elegido se conserva', async ({ page }) => {
  await page.goto('/ajustes');
  await page.getByRole('radio', { name: 'Oscuro' }).check();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Oscuro' })).toBeChecked();
});
