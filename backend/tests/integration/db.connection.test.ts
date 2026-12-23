import { afterAll, describe, expect, it } from 'vitest';
import { sql } from '../../src/config/db';

describe('PostgreSQL Connection', () => {
  afterAll(async () => {
    await sql.end();
  });

  it('connects to the database and executes a query', async () => {
    const [result] = await sql<{ healthy: number }[]>`SELECT 1 AS healthy`;
    expect(result.healthy).toBe(1);
  });
});
