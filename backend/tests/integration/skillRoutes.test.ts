import { StatusCodes } from 'http-status-codes';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { sql } from '../../src/config/db.js';
import type { Skill } from '../../src/types/domain.js';

const app = createApp();

describe('Skill Routes (/api/skills)', () => {
  afterAll(async () => {
    await sql.end();
  });

  it('GET /api/skills returns seeded Frontend and Backend skills', async () => {
    const res = await request(app).get('/api/skills');

    expect(res.status).toBe(StatusCodes.OK);
    const skills = res.body.data as Skill[];
    expect(skills).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Frontend' }),
        expect.objectContaining({ name: 'Backend' }),
      ])
    );
  });

  it('reads one skill by ID', async () => {
    const [backend] = await sql<Skill[]>`SELECT id, name FROM skills WHERE name = 'Backend'`;
    const res = await request(app).get(`/api/skills/${backend.id}`).expect(StatusCodes.OK);
    expect(res.body.data).toEqual(backend);
  });

  it('distinguishes invalid skill IDs from missing skills', async () => {
    await request(app).get('/api/skills/1.5').expect(StatusCodes.BAD_REQUEST);
    const res = await request(app).get('/api/skills/999999').expect(StatusCodes.NOT_FOUND);
    expect(res.body.error.message).toBe('Skill with id 999999 not found');
  });
});
