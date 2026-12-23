import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';

describe('PostgreSQL test database', () => {
  afterAll(async () => {
    await sql.end();
  });

  it('connects to the configured test database', async () => {
    const [row] = await sql<{ healthy: number; database: string }[]>`
      SELECT 1 AS healthy, current_database() AS database
    `;

    expect(row.healthy).toBe(1);
    expect(row.database).toMatch(/_test$/);
    expect(row.database).toBe(decodeURIComponent(new URL(env.DATABASE_URL).pathname.slice(1)));
  });

  it('contains the seeded skills and developers', async () => {
    const skills = await sql<{ name: string }[]>`SELECT name FROM skills ORDER BY name`;
    const developers = await sql<{ name: string }[]>`SELECT name FROM developers ORDER BY name`;

    expect(skills.map(({ name }) => name)).toEqual(['Backend', 'Frontend']);
    expect(developers.map(({ name }) => name)).toEqual(['Alice', 'Bob', 'Carol', 'Dave']);
  });
});
