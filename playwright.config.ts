import { defineConfig, devices } from '@playwright/test';

const local = process.env['CHROME_LOCAL'];
const chrome = local ? { launchOptions: { executablePath: local } } : {};

export default defineConfig({
  testDir: 'pruebas/e2e',
  timeout: 90_000,
  retries: 0, // Una prueba que solo pasa al repetirla está rota.
  forbidOnly: !!process.env['CI'],
  workers: 2,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:8787', trace: 'retain-on-failure' },
  projects: [
    { name: 'movil', use: { ...devices['Pixel 7'], ...chrome } },
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], ...chrome } },
  ],
  webServer: {
    command: 'npx wrangler dev --port 8787 --show-interactive-dev-session=false',
    url: 'http://localhost:8787/version.json',
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
});
