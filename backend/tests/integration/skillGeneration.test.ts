import request from 'supertest';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { sql } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { getSkillNamesForPrompt, resolveOrCreateSkills } from '../../src/repositories/skillRepo.js';
import { processBatch } from '../../src/services/generationWorker.js';

const app = createApp();

beforeEach(async () => {
  await sql`TRUNCATE tasks RESTART IDENTITY CASCADE`;
});

afterAll(async () => {
  await sql`DELETE FROM skills WHERE name_key = 'testrobotics' OR name LIKE 'Skill fixture %'`;
  await sql.end();
});

const { GEMINI_API_KEY, GEMINI_MODEL } = env;

afterEach(() => {
  Object.assign(env, { GEMINI_API_KEY, GEMINI_MODEL });
  vi.unstubAllGlobals();
});

function mockSkills(skills: string[]) {
  env.GEMINI_API_KEY = 'fake';
  env.GEMINI_MODEL = 'test';
  const text = JSON.stringify({ results: [{ id: 1, skills }] });
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }],
    })
  );
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

it('maps a Gemini response through the worker to the API and applies all-skill eligibility', async () => {
  const fetch = mockSkills(['Front end', 'Backend', 'FRONTEND', 'Skill fixture Extra']);
  await sql`INSERT INTO skills (name) VALUES ('Skill fixture Translation')`;
  const created = await request(app)
    .post('/api/tasks')
    .send({ title: 'Profile upload' })
    .expect(201);
  expect(fetch).not.toHaveBeenCalled();
  await processBatch();
  const body = JSON.parse(fetch.mock.calls[0][1].body);
  expect(body.contents[0].role).toBe('user');
  expect(JSON.parse(body.contents[0].parts[0].text)).toEqual({
    existingSkills: expect.arrayContaining(['Frontend', 'Backend', 'Skill fixture Translation']),
    tasks: [{ id: 1, title: 'Profile upload' }],
  });
  expect(body.systemInstruction.parts[0].text).not.toContain('Skill fixture Translation');
  const url = `/api/tasks/${created.body.data.id}`;
  const read = await request(app).get(url).expect(200);
  expect(read.body.data).toMatchObject({
    skillGenerationStatus: 'completed',
    skills: [{ name: 'Frontend' }, { name: 'Backend' }, { name: 'Skill fixture Extra' }],
  });
  const [alice] = await sql`SELECT id FROM developers WHERE name='Alice'`;
  const [carol] = await sql`SELECT id FROM developers WHERE name='Carol'`;
  await request(app).patch(url).send({ developerId: alice.id }).expect(400);
  await request(app).patch(url).send({ developerId: carol.id }).expect(400);
  await sql`
    INSERT INTO developer_skills (developer_id, skill_id)
    SELECT ${carol.id}, id FROM skills WHERE name = 'Skill fixture Extra'
  `;
  await request(app).patch(url).send({ developerId: carol.id }).expect(200);
});

it('makes a new skill available for later tasks without granting it to any developer', async () => {
  mockSkills(['Skill fixture Robotics', 'SkillFixtureRobotics']);
  const created = await request(app)
    .post('/api/tasks')
    .send({ title: 'Build a robot' })
    .expect(201);
  await processBatch();
  const url = `/api/tasks/${created.body.data.id}`;
  const read = await request(app).get(url).expect(200);
  expect(read.body.data.skills).toEqual([
    { id: expect.any(Number), name: 'Skill fixture Robotics' },
  ]);
  const [skill] = read.body.data.skills;
  const skillList = await request(app).get('/api/skills').expect(200);
  expect(skillList.body.data).toContainEqual(skill);
  expect(
    await sql`SELECT developer_id FROM developer_skills WHERE skill_id = ${skill.id}`
  ).toHaveLength(0);
});

it('registers only unspecified nodes of a committed hierarchy in the same generation group', async () => {
  const res = await request(app)
    .post('/api/tasks')
    .send({
      title: 'Group',
      subtasks: [
        { title: 'Explicit', skills: ['Backend'], subtasks: [{ title: 'Nested', skills: [] }] },
      ],
    })
    .expect(201);
  expect(res.body.data).toMatchObject({
    skillGenerationStatus: 'pending',
    subtasks: [
      { skillGenerationStatus: 'not_required', subtasks: [{ skillGenerationStatus: 'pending' }] },
    ],
  });
  const rows = await sql`SELECT generation_group FROM tasks ORDER BY id`;
  expect(rows[0].generation_group).toBeTruthy();
  expect(rows[1].generation_group).toBeNull();
  expect(rows[2].generation_group).toEqual(rows[0].generation_group);
});

it('keeps failed tasks editable but unassignable and enforces generated requirements after success', async () => {
  const [alice] = await sql`SELECT id FROM developers WHERE name='Alice'`;
  const [bob] = await sql`SELECT id FROM developers WHERE name='Bob'`;
  const res = await request(app).post('/api/tasks').send({ title: 'API' }).expect(201);
  const id = res.body.data.id;
  const url = `/api/tasks/${id}`;
  for (const state of ['pending', 'processing', 'failed']) {
    await sql`UPDATE tasks SET skill_generation_status=${state} WHERE id=${id}`;
    await request(app).patch(url).send({ developerId: bob.id }).expect(400);
    const updated = await request(app).patch(url).send({ status: 'In-Progress' }).expect(200);
    expect(updated.body.data).toMatchObject({
      skills: [],
      developerId: null,
      skillGenerationStatus: state,
    });
  }
  await sql`INSERT INTO task_skills SELECT ${id}, id FROM skills WHERE name='Backend'`;
  await sql`UPDATE tasks SET skill_generation_status='completed' WHERE id=${id}`;
  await request(app).patch(url).send({ developerId: alice.id }).expect(400);
  await request(app).patch(url).send({ developerId: bob.id }).expect(200);
});

it('shares canonical skills across simultaneous writes, generation prompts and explicit creation', async () => {
  const results = await Promise.all(
    ['Test Robotics', ' test   ROBOTICS '].map((name) =>
      sql.begin((tx) =>
        resolveOrCreateSkills(tx, [name, 'Test\tRobotics', 'frontend', ' FRONT END '])
      )
    )
  );
  expect(results[0]).toHaveLength(2);
  expect(results[0]).toEqual(results[1]);
  const skill = results[0].find((s) => s.name !== 'Frontend')!;
  expect(await getSkillNamesForPrompt(['Test Robotics'])).toContain(skill.name);
  const res = await request(app)
    .post('/api/tasks')
    .send({ title: 'Control', skills: ['TEST   Robotics', 'TestRobotics'] })
    .expect(201);
  expect(res.body.data.skills).toEqual([skill]);
  const [carol] = await sql`SELECT id FROM developers WHERE name = 'Carol'`;
  await request(app)
    .patch(`/api/tasks/${res.body.data.id}`)
    .send({ developerId: carol.id })
    .expect(400);
  await expect(sql`INSERT INTO skills(name) VALUES (' Test  Robotics ')`).rejects.toThrow();
});

it('bounds the prompt while prioritising seeds and relevant older skills', async () => {
  await sql`INSERT INTO skills(name) SELECT 'Skill fixture ' || n || repeat('a',60) FROM generate_series(1,120) n`;
  const relevant = 'Skill fixture 1' + 'a'.repeat(60);
  const names = await getSkillNamesForPrompt(['Build ' + relevant]);
  expect(names).toEqual(expect.arrayContaining(['Frontend', 'Backend', relevant]));
  expect(names).toHaveLength(100);
});
