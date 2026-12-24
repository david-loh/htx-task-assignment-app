import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../../src/config/db.js';
import { seedDatabase } from '../../src/db/seed.js';

describe('Part 1: Core Database Schema & Seeding', () => {
  beforeEach(async () => {
    await sql`TRUNCATE TABLE tasks RESTART IDENTITY CASCADE`;
  });

  afterAll(async () => {
    try {
      await sql`TRUNCATE TABLE tasks RESTART IDENTITY CASCADE`;
    } finally {
      await sql.end();
    }
  });

  it('seeds developers and skills idempotently', async () => {
    await seedDatabase();

    const rows = await sql<{ developer: string; skills: string[] }[]>`
      SELECT
        d.name AS developer,
        ARRAY_AGG(s.name ORDER BY s.name) AS skills
      FROM developers d
      JOIN developer_skills ds ON ds.developer_id = d.id
      JOIN skills s ON s.id = ds.skill_id
      GROUP BY d.id, d.name
      ORDER BY d.name ASC
    `;

    expect(rows).toEqual([
      { developer: 'Alice', skills: ['Frontend'] },
      { developer: 'Bob', skills: ['Backend'] },
      { developer: 'Carol', skills: ['Backend', 'Frontend'] },
      { developer: 'Dave', skills: ['Backend'] },
    ]);
  });

  it('stores tasks with required skills and optional developer assignment', async () => {
    const [alice] = await sql<{ id: number }[]>`
      SELECT id FROM developers WHERE name = 'Alice'
    `;
    const [frontendSkill] = await sql<{ id: number }[]>`
      SELECT id FROM skills WHERE name = 'Frontend'
    `;

    const [task] = await sql<{ id: number; status: string; developer_id: number }[]>`
      INSERT INTO tasks (title, developer_id)
      VALUES ('Build responsive homepage', ${alice.id})
      RETURNING id, status, developer_id
    `;

    await sql`
      INSERT INTO task_skills (task_id, skill_id)
      VALUES (${task.id}, ${frontendSkill.id})
    `;

    expect(task.status).toBe('To-do');
    expect(task.developer_id).toBe(alice.id);

    const linkedSkills = await sql<{ name: string }[]>`
      SELECT s.name
      FROM task_skills ts
      JOIN skills s ON s.id = ts.skill_id
      WHERE ts.task_id = ${task.id}
    `;
    expect(linkedSkills).toEqual([{ name: 'Frontend' }]);
  });

  it('enforces valid task status values', async () => {
    const [inProgressTask] = await sql<{ status: string }[]>`
      INSERT INTO tasks (title, status)
      VALUES ('In progress task', 'In-Progress')
      RETURNING status
    `;
    expect(inProgressTask.status).toBe('In-Progress');

    await expect(
      sql`INSERT INTO tasks (title, status) VALUES ('Invalid Status Task', 'Cancelled')`
    ).rejects.toThrow();
  });
});
