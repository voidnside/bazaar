import { defineConfig } from '@playwright/test';

/**
 * E2E suite codifying the MVP acceptance flows. Runs against a dedicated
 * `ecom_e2e` database (created and migrated by e2e/global-setup.ts) and a
 * production build of the app on port 3200 with the dev payment provider.
 *
 * Prerequisite: the embedded dev PostgreSQL server (`pnpm db:dev`) must be
 * running — the e2e database is created on that server.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 1, // one shared database; keep flows sequential
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: 'http://localhost:3200',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'pnpm exec next start -p 3200',
    url: 'http://localhost:3200',
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      DATABASE_URL: 'postgresql://ecom:ecom@127.0.0.1:5433/ecom_e2e',
      BETTER_AUTH_SECRET: 'e2e-only-secret',
      BETTER_AUTH_URL: 'http://localhost:3200',
      DEV_PAYMENT_BASE_URL: 'http://localhost:3200',
      PAYMENT_PROVIDER: 'dev',
    },
  },
});
