import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 60000,
    globalSetup: './test/global-setup.ts',
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://treinae:treinae@localhost:5432/treinae_test',
      JWT_SECRET: 'test-secret-0123456789abcdef',
      LOG_LEVEL: 'silent',
      STRIPE_WEBHOOK_SECRET: 'whsec_test',
    },
  },
});
