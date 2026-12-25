import { StatusCodes } from 'http-status-codes';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { sql } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { insertTask } from '../../src/repositories/taskRepo.js';
import type { Developer, Task } from '../../src/types/domain.js';

const app = createApp();

async function getSeededDeveloperByName(name: string): Promise<Developer> {
  const res = await request(app).get('/api/developers');
  const developers = res.body.data as Developer[];
  const found = developers.find((dev) => dev.name === name);
  if (!found) {
    throw new Error(`Seeded developer "${name}" not found`);
  }
  return found;
}

describe('Task Routes (/api/tasks)', () => {
  beforeEach(async () => {
    await sql`TRUNCATE TABLE tasks RESTART IDENTITY CASCADE`;
  });

  afterAll(async () => {
    await sql.end();
  });

  it('GET /api/tasks/constraints returns the effective creation limits', async () => {
    const res = await request(app).get('/api/tasks/constraints').expect(StatusCodes.OK);
    expect(res.body.data).toEqual({ maxDepth: env.MAX_TASK_DEPTH, maxTasks: 20 });
  });

  it('POST /api/tasks creates a task (normalizing & deduplicating skills) and GET /api/tasks lists it', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .send({
        title: 'As a visitor, I want to see a responsive homepage',
        skills: [' frontend ', 'Frontend'],
      });

    expect(createRes.status).toBe(StatusCodes.CREATED);
    const created = createRes.body.data as Task;
    expect(created).toMatchObject({
      title: 'As a visitor, I want to see a responsive homepage',
      status: 'To-do',
      developerId: null,
      assignee: null,
    });
    expect(created.skills.map((s) => s.name)).toEqual(['Frontend']);

    const listRes = await request(app).get('/api/tasks');
    expect(listRes.status).toBe(StatusCodes.OK);
    const tasks = listRes.body.data as Task[];
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toEqual(created);

    const singleRes = await request(app).get(`/api/tasks/${created.id}`);
    expect(singleRes.status).toBe(StatusCodes.OK);
    expect(singleRes.body.data).toEqual(created);
  });

  it('lists no tasks before creation', async () => {
    const res = await request(app).get('/api/tasks').expect(StatusCodes.OK);
    expect(res.body.data).toEqual([]);
  });

  it('stores SQL-like task titles as literal text', async () => {
    const title = "Review O'Reilly's SQL: SELECT * FROM tasks";
    const res = await request(app).post('/api/tasks').send({ title }).expect(StatusCodes.CREATED);
    expect(res.body.data.title).toBe(title);
    const saved = await request(app).get(`/api/tasks/${res.body.data.id}`).expect(StatusCodes.OK);
    expect(saved.body.data).toEqual(res.body.data);
  });

  it('supports a developer without skills only when the task has no requirements', async () => {
    const [developer] = await sql<{ id: number }[]>`
      INSERT INTO developers (name) VALUES ('Unskilled test developer') RETURNING id
    `;
    try {
      const details = await request(app)
        .get(`/api/developers/${developer.id}`)
        .expect(StatusCodes.OK);
      expect(details.body.data.skills).toEqual([]);
      const [legacy] = await sql`INSERT INTO tasks (title) VALUES ('Legacy task') RETURNING id`;
      const task = await request(app)
        .patch(`/api/tasks/${legacy.id}`)
        .send({ developerId: developer.id })
        .expect(StatusCodes.OK);
      expect(task.body.data).toMatchObject({ developerId: developer.id, skills: [] });
      await request(app)
        .post('/api/tasks')
        .send({ title: 'Specialized task', skills: ['Frontend'], developerId: developer.id })
        .expect(StatusCodes.BAD_REQUEST);
    } finally {
      await sql`DELETE FROM developers WHERE id = ${developer.id}`;
    }
  });

  it('supports multiple tasks per developer, reassignment and reopening a completed task', async () => {
    const bob = await getSeededDeveloperByName('Bob');
    const dave = await getSeededDeveloperByName('Dave');
    const create = (title: string) =>
      request(app)
        .post('/api/tasks')
        .send({ title, skills: ['Backend'], developerId: bob.id, status: 'Done' })
        .expect(StatusCodes.CREATED);
    const first = await create('First');
    const second = await create('Second');
    const url = `/api/tasks/${first.body.data.id}`;
    const reassigned = await request(app)
      .patch(url)
      .send({ developerId: dave.id })
      .expect(StatusCodes.OK);
    expect(reassigned.body.data).toMatchObject({ developerId: dave.id, status: 'Done' });
    const reopened = await request(app).patch(url).send({ status: 'To-do' }).expect(StatusCodes.OK);
    expect(reopened.body.data).toMatchObject({ developerId: dave.id, status: 'To-do' });
    const untouched = await request(app)
      .get(`/api/tasks/${second.body.data.id}`)
      .expect(StatusCodes.OK);
    expect(untouched.body.data).toEqual(second.body.data);
    await request(app).patch(url).send({ developerId: 999999 }).expect(StatusCodes.NOT_FOUND);
    expect((await request(app).get(url)).body.data).toEqual({
      ...reopened.body.data,
      subtasks: [],
    });
  });

  it('rolls back a task when inserting its skill associations fails', async () => {
    const [known] = await sql<{ id: number }[]>`SELECT id FROM skills WHERE name = 'Frontend'`;
    await expect(
      insertTask({
        title: 'Rollback task',
        status: 'To-do',
        developerId: null,
        skillIds: [known.id, 2147483647],
      })
    ).rejects.toMatchObject({ code: '23503' });

    const res = await request(app).get('/api/tasks').expect(StatusCodes.OK);
    expect(res.body.data).toEqual([]);
  });

  it('POST /api/tasks allows creating a task with no specified skills or with an eligible assignee', async () => {
    const carol = await getSeededDeveloperByName('Carol');

    const noSkillRes = await request(app).post('/api/tasks').send({
      title: 'Investigate production latency',
    });
    expect(noSkillRes.status).toBe(StatusCodes.CREATED);
    expect((noSkillRes.body.data as Task).skills).toEqual([]);

    const assignedRes = await request(app)
      .post('/api/tasks')
      .send({
        title: 'Build user profile and avatar upload',
        skills: ['Frontend', 'Backend'],
        developerId: carol.id,
      });
    expect(assignedRes.status).toBe(StatusCodes.CREATED);
    expect(assignedRes.body.data).toMatchObject({
      developerId: carol.id,
      assignee: { id: carol.id, name: 'Carol' },
    });
  });

  it('POST /api/tasks rejects unknown skills, unknown developers, and ineligible assignees without persisting', async () => {
    const unknownSkillRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Setup Kubernetes', skills: ['DevOps'] });
    expect(unknownSkillRes.status).toBe(StatusCodes.BAD_REQUEST);

    const unknownDevRes = await request(app)
      .post('/api/tasks')
      .send({ title: 'Write API docs', skills: ['Backend'], developerId: 999999 });
    expect(unknownDevRes.status).toBe(StatusCodes.NOT_FOUND);

    const alice = await getSeededDeveloperByName('Alice');
    const ineligibleRes = await request(app)
      .post('/api/tasks')
      .send({
        title: 'Implement audit logging',
        skills: ['Backend'],
        developerId: alice.id,
      });
    expect(ineligibleRes.status).toBe(StatusCodes.BAD_REQUEST);
    expect(ineligibleRes.body.error.message).toContain('Alice lacks required skill(s): Backend');

    const listRes = await request(app).get('/api/tasks');
    expect(listRes.body.data).toHaveLength(0);
  });

  it('PATCH /api/tasks/:id enforces skill matching, updates status, and supports unassigning', async () => {
    const alice = await getSeededDeveloperByName('Alice');
    const carol = await getSeededDeveloperByName('Carol');

    const createRes = await request(app)
      .post('/api/tasks')
      .send({
        title: 'Update user profile and avatar upload',
        skills: ['Frontend', 'Backend'],
      });
    const taskId = (createRes.body.data as Task).id;

    // Alice only has Frontend -> must fail
    const badAssignRes = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .send({ developerId: alice.id });
    expect(badAssignRes.status).toBe(StatusCodes.BAD_REQUEST);
    expect(badAssignRes.body.error.message).toContain('Backend');

    // Carol has Frontend + Backend -> succeeds
    const goodAssignRes = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .send({ developerId: carol.id, status: 'Done' });
    expect(goodAssignRes.status).toBe(StatusCodes.OK);
    expect(goodAssignRes.body.data).toMatchObject({
      id: taskId,
      status: 'Done',
      developerId: carol.id,
      assignee: { id: carol.id, name: 'Carol' },
    });

    // Unassigning developer (null) succeeds
    const unassignRes = await request(app)
      .patch(`/api/tasks/${taskId}`)
      .send({ developerId: null });
    expect(unassignRes.status).toBe(StatusCodes.OK);
    expect((unassignRes.body.data as Task).developerId).toBeNull();
    expect((unassignRes.body.data as Task).assignee).toBeNull();
  });

  it('preserves the assignee on a status change and rejects an invalid combined update atomically', async () => {
    const carol = await getSeededDeveloperByName('Carol');
    const alice = await getSeededDeveloperByName('Alice');
    const created = await request(app)
      .post('/api/tasks')
      .send({ title: 'Save profile', skills: ['Backend'], developerId: carol.id })
      .expect(StatusCodes.CREATED);
    const url = `/api/tasks/${created.body.data.id}`;

    const updated = await request(app)
      .patch(url)
      .send({ status: 'In-Progress' })
      .expect(StatusCodes.OK);
    expect(updated.body.data).not.toHaveProperty('subtasks');
    expect({ ...updated.body.data, subtasks: [] }).toEqual({
      ...created.body.data,
      status: 'In-Progress',
    });

    await request(app)
      .patch(url)
      .send({ status: 'Done', developerId: alice.id })
      .expect(StatusCodes.BAD_REQUEST);
    const saved = await request(app).get(url).expect(StatusCodes.OK);
    expect(saved.body.data).toEqual({ ...updated.body.data, subtasks: [] });
  });

  it('returns the result of each concurrent status update to its own caller', async () => {
    const created = await request(app)
      .post('/api/tasks')
      .send({ title: 'Review logs' })
      .expect(StatusCodes.CREATED);
    const url = `/api/tasks/${created.body.data.id}`;
    const statuses = ['In-Progress', 'Done'];

    const responses = await Promise.all(
      statuses.map((status) => request(app).patch(url).send({ status }).expect(StatusCodes.OK))
    );
    expect(responses.map((res) => res.body.data.status)).toEqual(statuses);
  });

  it('preserves both changes when assignment and status are updated concurrently', async () => {
    const alice = await getSeededDeveloperByName('Alice');
    const created = await request(app)
      .post('/api/tasks')
      .send({ title: 'Build homepage', skills: ['Frontend'] })
      .expect(StatusCodes.CREATED);
    const url = `/api/tasks/${created.body.data.id}`;
    await Promise.all([
      request(app).patch(url).send({ developerId: alice.id }).expect(StatusCodes.OK),
      request(app).patch(url).send({ status: 'Done' }).expect(StatusCodes.OK),
    ]);
    const res = await request(app).get(url).expect(StatusCodes.OK);
    expect(res.body.data).toMatchObject({ developerId: alice.id, status: 'Done' });
  });

  it('returns a client error for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .type('json')
      .send('{"title":')
      .expect(StatusCodes.BAD_REQUEST);
    expect(res.body.error.message).toBe('Invalid JSON');
  });

  it('returns 413 for a request exceeding the JSON parser limit', async () => {
    const res = await request(app)
      .post('/api/tasks')
      .send({ title: 'a'.repeat(110_000) })
      .expect(StatusCodes.REQUEST_TOO_LONG);
    expect(res.body.error.message).toBe('Request body too large');
  });

  it('returns 415 for unsupported JSON encoding and 400 for malformed path encoding', async () => {
    await request(app)
      .post('/api/tasks')
      .set('Content-Type', 'application/json; charset=iso-8859-1')
      .send('{"title":"Task"}')
      .expect(StatusCodes.UNSUPPORTED_MEDIA_TYPE);
    await request(app).get('/api/tasks/%FF').expect(StatusCodes.BAD_REQUEST);
  });

  it('returns 400 on invalid payloads/params and 404 on unknown task IDs', async () => {
    const blankTitleRes = await request(app).post('/api/tasks').send({ title: '   ' });
    expect(blankTitleRes.status).toBe(StatusCodes.BAD_REQUEST);
    expect(blankTitleRes.body.error).toMatchObject({
      message: 'Validation failed',
      details: expect.arrayContaining([expect.objectContaining({ path: 'title' })]),
    });

    const emptyPatchRes = await request(app).patch('/api/tasks/1').send({});
    expect(emptyPatchRes.status).toBe(StatusCodes.BAD_REQUEST);

    await request(app)
      .post('/api/tasks')
      .send({ title: 'Unsupported field', parentId: 1 })
      .expect(StatusCodes.BAD_REQUEST);
    await request(app)
      .patch('/api/tasks/1')
      .send({ status: 'Done', skills: [] })
      .expect(StatusCodes.BAD_REQUEST);

    const invalidIdRes = await request(app).get('/api/tasks/not-a-number');
    expect(invalidIdRes.status).toBe(StatusCodes.BAD_REQUEST);

    const outOfRangeIdRes = await request(app).get('/api/tasks/2147483648');
    expect(outOfRangeIdRes.status).toBe(StatusCodes.BAD_REQUEST);

    const notFoundGetRes = await request(app).get('/api/tasks/999999');
    expect(notFoundGetRes.status).toBe(StatusCodes.NOT_FOUND);

    const notFoundPatchRes = await request(app).patch('/api/tasks/999999').send({ status: 'Done' });
    expect(notFoundPatchRes.status).toBe(StatusCodes.NOT_FOUND);
  });
});
