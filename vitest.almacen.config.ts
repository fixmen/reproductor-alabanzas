import { defineConfig } from 'vitest/config';

/** Aparte de las pruebas de unidad: necesita ffmpeg y levanta el servidor de Cloudflare. */
export default defineConfig({ test: { include: ['pruebas/almacen/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 90_000 } });
