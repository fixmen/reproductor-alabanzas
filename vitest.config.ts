import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['pruebas/unidad/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/nucleo/**/*.ts', 'fase0/src/veredicto.ts', 'src/app/rutas.ts', 'src/app/estado/decidir.ts', 'src/app/estado/ordenar.ts'],
      // Dependen de APIs del navegador: se prueban en Playwright.
      exclude: ['src/nucleo/opfs.ts', 'src/nucleo/progreso-idb.ts', 'src/nucleo/almacen.worker.ts', 'src/nucleo/cliente-almacen.ts'],
      thresholds: { branches: 95, functions: 95, lines: 95, statements: 95 },
    },
  },
});
