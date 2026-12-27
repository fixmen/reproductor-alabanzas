export default {
  testRunner: 'vitest', coverageAnalysis: 'perTest', concurrency: 2, ignoreStatic: true,
  mutate: ['src/nucleo/descarga.ts', 'src/nucleo/hash.ts', 'src/nucleo/firma.ts', 'src/nucleo/catalogo.ts'],
  vitest: { configFile: 'vitest.config.ts' }, reporters: ['clear-text', 'json'], thresholds: { high: 90, low: 85, break: 85 }, timeoutMS: 4000,
};
