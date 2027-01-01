import { defineConfig, devices } from '@playwright/test';

const local = process.env['CHROME_LOCAL'];
const chrome = local ? { launchOptions: { executablePath: local } } : {};

export default defineConfig({
  testDir: 'pruebas/e2e',
  timeout: 90_000,
  retries: 0, // Una prueba que solo pasa al repetirla está rota.
  forbidOnly: !!process.env['CI'],
  workers: 2,
  fullyParallel: false,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:8787', trace: 'retain-on-failure' },
  projects: [
    { name: 'movil', use: { ...devices['Pixel 7'], ...chrome }, testIgnore: /motores/ },
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], ...chrome }, testIgnore: /motores/ },
    // Los otros dos motores. Playwright solo admite service workers en Chromium: el modo sin internet se prueba ahí.
    ...(process.env['CI'] ? [
      { name: 'firefox', use: devices['Desktop Firefox'], testMatch: /motores|raros|mono|medir/ },
      { name: 'webkit', use: devices['iPhone 15'], testMatch: /motores|raros|mono|medir/ },
    ] : []),
  ],
  webServer: [
    {
      // El mismo programa que usa Cloudflare: respeta _headers y las rutas.
      command: 'npx wrangler dev --port 8787 --show-interactive-dev-session=false',
      url: 'http://localhost:8787/version.txt',
      reuseExistingServer: false,
      env: { WRANGLER_SEND_METRICS: 'false' },
    },
    { command: 'node pruebas/e2e/servidor-versiones.ts', url: 'http://localhost:8788/version.txt', reuseExistingServer: false, timeout: 120_000 },
  ],
});
