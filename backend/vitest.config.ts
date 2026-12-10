import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/gestion_projets_test',
      JWT_SECRET: 'secret-de-test-uniquement-0123456789-abcdefghijkl',
      BCRYPT_COST: '10',
      LOGIN_RATE_LIMIT: '1000',
      LOGIN_RATE_LIMIT_PER_EMAIL: '1000',
      API_RATE_LIMIT: '100000',
      APP_TIMEZONE: 'Africa/Tunis',
      LOG_LEVEL: 'silent',
    },
  },
});
