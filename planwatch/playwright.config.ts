import { defineConfig, devices } from '@playwright/test';

const PORT = 3400;
export const E2E_DB = process.env.E2E_DATABASE_URL || 'postgres://planwatch:planwatch@localhost:5432/planwatch_e2e';

// End-to-end tests run the production build (`npm run build` first) against a throwaway local
// database and a mock of the national planning data source (tests/e2e/mock-source.mjs).
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    // Optional: point at a preinstalled Chromium (e.g. CI images) without reinstalling browsers.
    ...(process.env.PW_CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH } } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /mobile\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: [
    { command: 'node tests/e2e/mock-source.mjs 3401', url: 'http://localhost:3401/health', reuseExistingServer: false, timeout: 15_000 },
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/robots.txt`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        DATABASE_URL: E2E_DB, APP_URL: `http://localhost:${PORT}`, APP_ENV: 'test', APP_SECRET: 'e2e-secret-value-0001',
        STRIPE_SECRET_KEY: 'sk_test_e2e_dummy_key', STRIPE_WEBHOOK_SECRET: 'whsec_e2e_test_secret', CRON_SECRET: 'e2e-cron',
        PLANNING_SOURCE_URL: 'http://localhost:3401/FeatureServer/0', ADMIN_ALERT_EMAIL: 'ops@example.com', RESEND_API_KEY: '',
        DCC_LISTS_URL: 'http://localhost:3401/dcc/weekly',
      },
    },
  ],
});
