import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['./tests/global-setup.ts'],
    // One database, one worker: tenant tests mutate shared tables.
    pool: 'forks',
    fileParallelism: false,
    env: {
      DATABASE_URL: 'postgresql://ecom:ecom@127.0.0.1:5434/ecom_test',
      BETTER_AUTH_URL: 'http://localhost:3000',
      BETTER_AUTH_SECRET: 'test-secret-for-vitest-only',
    },
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
