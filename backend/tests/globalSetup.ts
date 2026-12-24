import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sql } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { seedDatabase } from '../src/db/seed.js';

export async function setup(): Promise<void> {
  const databaseName = decodeURIComponent(new URL(env.DATABASE_URL).pathname.slice(1));
  if (!databaseName.endsWith('_test') || sql.options.database !== databaseName) {
    throw new Error(
      'Integration tests require a DATABASE_URL targeting a database ending in _test'
    );
  }

  execFileSync('npx', ['node-pg-migrate', 'up', '-m', 'migrations'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: env.DATABASE_URL,
    },
  });

  try {
    await seedDatabase();
  } catch (error) {
    await sql.end();
    throw error;
  }
}

export async function teardown(): Promise<void> {
  await sql.end();
}
