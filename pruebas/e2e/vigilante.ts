import { expect, test as basico } from '@playwright/test';

/** En TODAS las pruebas: ni errores, ni CSP rota, ni dominios ajenos. */
export const test = basico.extend<{ vigilar: void }>({
  vigilar: [async ({ page }, use) => {
    const malos: string[] = [];
    page.on('pageerror', (e) => malos.push(`error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_|Failed to load resource/.test(m.text())) malos.push(m.text()); });
    page.context().on('request', (r) => { if (!/^(blob:|data:|http:\/\/localhost:878[78]\/)/.test(r.url())) malos.push(`dominio ajeno: ${r.url()}`); });
    await use();
    expect(malos).toEqual([]);
  }, { auto: true }],
});
export { expect };
