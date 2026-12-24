import { StatusCodes } from 'http-status-codes';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { sql } from '../../src/config/db.js';
import type { Developer } from '../../src/types/domain.js';

const app = createApp();

describe('Developer Routes (/api/developers)', () => {
  afterAll(async () => {
    await sql.end();
  });

  it('GET /api/developers returns all seeded developers with their assigned skills', async () => {
    const res = await request(app).get('/api/developers');

    expect(res.status).toBe(StatusCodes.OK);
    const developers = res.body.data as Developer[];
    expect(developers).toHaveLength(4);

    const byName = new Map(developers.map((dev) => [dev.name, dev]));
    expect(byName.get('Alice')?.skills.map((s) => s.name)).toEqual(['Frontend']);
    expect(byName.get('Bob')?.skills.map((s) => s.name)).toEqual(['Backend']);
    expect(byName.get('Carol')?.skills.map((s) => s.name)).toEqual(['Frontend', 'Backend']);
    expect(byName.get('Dave')?.skills.map((s) => s.name)).toEqual(['Backend']);
  });

  it('reads one developer with all their skills', async () => {
    const [carol] = await sql<{ id: number }[]>`SELECT id FROM developers WHERE name = 'Carol'`;
    const res = await request(app).get(`/api/developers/${carol.id}`).expect(StatusCodes.OK);

    expect(res.body.data).toEqual({
      id: carol.id,
      name: 'Carol',
      skills: [
        { id: expect.any(Number), name: 'Frontend' },
        { id: expect.any(Number), name: 'Backend' },
      ],
    });
  });

  it('distinguishes invalid developer IDs from missing developers', async () => {
    await request(app).get('/api/developers/0').expect(StatusCodes.BAD_REQUEST);
    const res = await request(app).get('/api/developers/999999').expect(StatusCodes.NOT_FOUND);
    expect(res.body.error.message).toBe('Developer with id 999999 not found');
  });
});
