import { defineConfig, devices } from '@playwright/test';
const database = process.env.BROWSER_DATABASE_URL;
if (!database)
  throw new Error(
    'Set BROWSER_DATABASE_URL to a disposable local dojirapp_browser_qa database',
  );
export default defineConfig({
  testDir: './e2e-real',
  outputDir: './test-results-real',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report-real', open: 'never' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4174',
    actionTimeout: 15_000,
    timezoneId: 'America/Santiago',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'allow',
  },
  projects: [
    { name: 'chromium-real', testMatch: ['journeys.spec.ts', 'participation.spec.ts', 'expansion.spec.ts', 'school-setup.spec.ts', 'school-day.spec.ts'], use: { ...devices['Desktop Chrome'] } },
    { name: 'phone-web', testMatch: 'phone.spec.ts', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command:
        'npm --prefix ../backend run build && node ../backend/test/browser-server.cjs',
      url: 'http://127.0.0.1:3309/health',
      timeout: 240_000,
      reuseExistingServer: false,
      env: { DATABASE_URL: database, TZ: 'America/Santiago' },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    },
    {
      command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4174 --strictPort',
      url: 'http://127.0.0.1:4174',
      timeout: 120_000,
      reuseExistingServer: false,
      env: { VITE_API_URL: 'http://127.0.0.1:3309', VITE_API_URL_PRODUCTION: 'http://127.0.0.1:3309' },
    },
  ],
});
