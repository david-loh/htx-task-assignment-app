import { readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sql } from '../../src/config/db.js';

describe('Task parent constraints', () => {
  beforeEach(async () => {
    await sql`TRUNCATE tasks RESTART IDENTITY CASCADE`;
  });
  afterAll(async () => {
    await sql.end();
  });

  it('upgrades existing assigned tasks and skills in place and supports rollback', async () => {
    const migration = (name: string) =>
      readFileSync(new URL(`../../migrations/${name}.sql`, import.meta.url), 'utf8').split(
        '-- Down Migration'
      );
    await sql.begin(async (tx) => {
      await tx`CREATE SCHEMA migration_test`;
      await tx`SET LOCAL search_path = migration_test`;
      await tx.unsafe(migration('001_init')[0]);
      await tx`INSERT INTO skills(name) VALUES ('Backend')`;
      await tx`INSERT INTO developers(name) VALUES ('Bob')`;
      await tx`INSERT INTO tasks(title,status,developer_id) VALUES ('Legacy','Done',1)`;
      await tx`INSERT INTO task_skills VALUES (1,1)`;
      const [up, down] = migration('002_subtasks');
      await tx.unsafe(up);
      expect(
        await tx`SELECT t.id, title, status, developer_id, parent_id, skill_id FROM tasks t JOIN task_skills ON task_id=t.id`
      ).toEqual([
        { id: 1, title: 'Legacy', status: 'Done', developer_id: 1, parent_id: null, skill_id: 1 },
      ]);
      expect(
        await tx`SELECT 1 FROM pg_indexes WHERE schemaname=current_schema() AND tablename='tasks' AND indexdef LIKE '%(parent_id)%'`
      ).toHaveLength(1);
      // Before Part 5, spacing variants could have separate IDs and links.
      await tx`INSERT INTO skills(name) VALUES (' Back end ')`;
      await tx`INSERT INTO task_skills VALUES (1,2)`;
      await tx`INSERT INTO developer_skills VALUES (1,2)`;
      const [generationUp, generationDown] = migration('003_skill_generation');
      await tx.unsafe(generationUp);
      expect(await tx`SELECT id, name_key FROM skills`).toEqual([{ id: 1, name_key: 'backend' }]);
      expect(await tx`SELECT developer_id, skill_generation_status FROM tasks`).toEqual([
        { developer_id: 1, skill_generation_status: 'not_required' },
      ]);
      expect(await tx`SELECT skill_id FROM task_skills`).toEqual([{ skill_id: 1 }]);
      expect(await tx`SELECT skill_id FROM developer_skills`).toEqual([{ skill_id: 1 }]);
      await tx.unsafe(generationDown);
      await tx.unsafe(down);
      expect(await tx`SELECT * FROM tasks`).toHaveLength(1);
      await tx`DROP SCHEMA migration_test CASCADE`;
    });
  });

  it('rejects missing parents, self references and cycles in a single insert', async () => {
    await expect(
      sql`INSERT INTO tasks(title,parent_id) VALUES ('Orphan',999)`
    ).rejects.toMatchObject({ code: '23503' });
    await expect(
      sql`INSERT INTO tasks(id,title,parent_id) VALUES (10,'Self',10)`
    ).rejects.toMatchObject({ code: '23514' });
    await expect(
      sql`INSERT INTO tasks(id,title,parent_id) VALUES (10,'A',11),(11,'B',10)`
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('rejects detaching, reparenting and indirect cycles', async () => {
    await sql`INSERT INTO tasks(title) VALUES ('Root'),('Other')`;
    await sql`INSERT INTO tasks(title,parent_id) VALUES ('Child',1)`;
    await sql`INSERT INTO tasks(title,parent_id) VALUES ('Leaf',3)`;
    for (const [id, parent] of [
      [3, null],
      [3, 2],
      [1, 4],
    ]) {
      await expect(sql`UPDATE tasks SET parent_id=${parent} WHERE id=${id}`).rejects.toMatchObject({
        code: '23514',
      });
    }
  });

  it('cascades only down the deleted branch and retains shared records and surviving statuses', async () => {
    const [dev] = await sql`SELECT id FROM developers WHERE name='Alice'`;
    const [skill] = await sql`SELECT id FROM skills WHERE name='Frontend'`;
    await sql`INSERT INTO tasks(title) VALUES ('Root'),('Other')`;
    await sql`INSERT INTO tasks(title,parent_id) VALUES ('Child',1),('Sibling',1)`;
    await sql`INSERT INTO tasks(title,parent_id) VALUES ('Leaf',3),('Other leaf',4)`;
    await sql`UPDATE tasks SET developer_id=${dev.id}`;
    await sql`INSERT INTO task_skills SELECT id,${skill.id} FROM tasks`;
    await sql`DELETE FROM tasks WHERE id=3`;
    expect(await sql`SELECT id FROM tasks ORDER BY id`).toEqual([1, 2, 4, 6].map((id) => ({ id })));
    expect(await sql`SELECT status FROM tasks WHERE id=1`).toEqual([{ status: 'To-do' }]);
    await sql`DELETE FROM tasks WHERE id=1`;
    expect(
      await sql`SELECT id,developer_id,skill_id FROM tasks JOIN task_skills ON task_id=id`
    ).toEqual([{ id: 2, developer_id: dev.id, skill_id: skill.id }]);
    expect(
      await sql`SELECT * FROM developer_skills WHERE developer_id=${dev.id} AND skill_id=${skill.id}`
    ).toHaveLength(1);
  });
});
