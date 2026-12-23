import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { defineConfig } from 'vitest/config';

// Load test defaults before global setup and workers import the application config.
dotenv.config({
  path: fileURLToPath(new URL('../.env.test', import.meta.url)),
  override: false,
});

export default defineConfig({
  envDir: '..',
  test: {
    environment: 'node',
    globals: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          globalSetup: ['./tests/globalSetup.ts'],
          fileParallelism: false,
        },
      },
    ],
  },
});
