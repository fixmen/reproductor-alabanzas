import { expect, test as basico } from '@playwright/test';

/** En TODAS las pruebas: ni errores, ni CSP rota, ni dominios ajenos. */
export interface Sitio {
  url: string;
  publicar(version: string): Promise<void>;
  catalogo(cual: '1' | '2' | '3' | 'viejo' | 'ajeno' | 'alterado' | 'ninguno'): Promise<void>;
  fallo(cual: 'ninguno' | 'alterar' | 'cortar' | 'lento' | 'sinrango' | '404'): Promise<void>;
  pedidos(): Promise<string[]>;
}

export const test = basico.extend<{ vigilar: void; sitio: Sitio }>({
  /** Un servidor propio para cada prueba, con catálogo, versiones y fallos a voluntad. */
  // Playwright exige un objeto desestructurado aunque no se use nada de él.
  // oxlint-disable-next-line no-empty-pattern
  sitio: async ({}, use) => {
    const nombre = `x${Math.random().toString(36).slice(2, 12)}`;
    const pedir = async (q: string): Promise<string> => (await fetch(`http://localhost:8788/_de/${nombre}/_${q}`)).text();
    await use({
      url: `http://${nombre}.localhost:8788`,
      publicar: async (v) => { await pedir(`publicar/${v}`); },
      catalogo: async (c) => { await pedir(`catalogo/${c}`); },
      fallo: async (f) => { await pedir(`fallo/${f}`); },
      pedidos: async () => JSON.parse(await pedir('pedidos')) as string[],
    });
  },
  vigilar: [async ({ page }, use) => {
    const malos: string[] = [];
    page.on('pageerror', (e) => malos.push(`error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR_|Failed to load resource/.test(m.text())) malos.push(m.text()); });
    page.context().on('request', (r) => { if (!/^(blob:|data:|http:\/\/(?:\w+\.)?localhost:878[78]\/)/.test(r.url())) malos.push(`dominio ajeno: ${r.url()}`); });
    await use();
    expect(malos).toEqual([]);
  }, { auto: true }],
});
export { expect };
