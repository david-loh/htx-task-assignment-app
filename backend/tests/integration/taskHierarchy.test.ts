import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { sql } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { insertTask } from '../../src/repositories/taskRepo.js';
import type { TaskStatus, TaskTree } from '../../src/types/domain.js';

const app = createApp();
const url = '/api/tasks';
async function create(body: object): Promise<TaskTree> {
  return (await request(app).post(url).send(body).expect(201)).body.data;
}
async function read(id: number): Promise<TaskTree> {
  return (await request(app).get(`${url}/${id}`).expect(200)).body.data;
}
async function developer(name: string): Promise<number> {
  const [dev] = await sql`SELECT id FROM developers WHERE name=${name}`;
  return dev.id;
}

beforeEach(async () => {
  await sql`TRUNCATE tasks RESTART IDENTITY CASCADE`;
});
afterAll(async () => {
  await sql.end();
});

describe('Task hierarchy creation and reads', () => {
  it('returns ordered trees with independent defaults, skills, assignees and statuses', async () => {
    const alice = await developer('Alice');
    const bob = await developer('Bob');
    const root = await create({
      title: 'Root',
      skills: ['Frontend'],
      developerId: alice,
      status: 'In-Progress',
      subtasks: [
        {
          title: 'Same',
          developerId: bob,
          skills: [' backend ', 'Backend'],
          subtasks: [{ title: 'Leaf', status: 'Done' }],
        },
        { title: 'Same', subtasks: [] },
      ],
    });
    const [child, sibling] = root.subtasks;
    expect(root).toMatchObject({
      parentId: null,
      status: 'In-Progress',
      assignee: { name: 'Alice' },
      skills: [{ name: 'Frontend' }],
    });
    expect(child).toMatchObject({
      parentId: root.id,
      status: 'To-do',
      assignee: { name: 'Bob' },
      skills: [{ name: 'Backend' }],
    });
    expect(child.subtasks).toMatchObject([
      { parentId: child.id, status: 'Done', assignee: null, skills: [], subtasks: [] },
    ]);
    expect(sibling).toMatchObject({
      parentId: root.id,
      developerId: null,
      skills: [],
      subtasks: [],
    });
    expect(child.id).toBeLessThan(sibling.id);
    const other = await create({ title: 'Other' });
    expect((await request(app).get(url).expect(200)).body.data).toEqual([root, other]);
    expect(await read(root.id)).toEqual(root);
    expect(await read(child.id)).toEqual(child);
  });

  it('reports the failing node and saves nothing for invalid nested requests', async () => {
    const alice = await developer('Alice');
    for (const [invalid, code] of [
      [{ skills: ['Unknown'] }, 400],
      [{ skills: ['Backend'], developerId: alice }, 400],
      [{ skills: ['Frontend'], developerId: 999999 }, 404],
      [{ skills: [], developerId: alice }, 400],
      [{ title: ' ' }, 400],
      [{ parentId: 1 }, 400],
    ] as const) {
      const res = await request(app)
        .post(url)
        .send({ title: 'A', subtasks: [{ title: 'B', subtasks: [{ title: 'C', ...invalid }] }] })
        .expect(code);
      expect(JSON.stringify(res.body.error)).toContain('subtasks.0.subtasks.0');
    }
    expect(await sql`SELECT id FROM tasks`).toHaveLength(0);
  });

  it('rejects a Done ancestor with an incomplete descendant at any level', async () => {
    for (const status of [undefined, 'In-Progress']) {
      const res = await request(app)
        .post(url)
        .send({
          title: 'A',
          status: 'Done',
          subtasks: [{ title: 'B', status: 'Done', subtasks: [{ title: 'C', status }] }],
        })
        .expect(400);
      expect(res.body.error.message).toContain('subtasks.0');
    }
    expect(await sql`SELECT id FROM tasks`).toHaveLength(0);
  });

  it('enforces creation limits without hiding or freezing deeper existing tasks', async () => {
    let tree: object = { title: 'Leaf' };
    for (let level = 1; level < env.MAX_TASK_DEPTH; level++)
      tree = { title: 'Parent', subtasks: [tree] };
    const root = await create(tree);
    await request(app)
      .post(url)
      .send({ title: 'Too deep', subtasks: [tree] })
      .expect(400);
    let leaf = root;
    while (leaf.subtasks.length) leaf = leaf.subtasks[0];
    const [extra] =
      await sql`INSERT INTO tasks(title,parent_id) VALUES ('Legacy',${leaf.id}) RETURNING id`;
    await request(app)
      .patch(`${url}/${extra.id}`)
      .send({ status: 'Done', developerId: await developer('Alice') })
      .expect(200);
    let saved = await read(root.id);
    while (saved.subtasks.length) saved = saved.subtasks[0];
    expect(saved).toMatchObject({ id: extra.id, status: 'Done', assignee: { name: 'Alice' } });
  });

  it('persists 20 nodes but rejects 21', async () => {
    const subtasks = Array(19).fill({ title: 'Task' });
    expect((await create({ title: 'Root', subtasks })).subtasks).toHaveLength(19);
    await request(app)
      .post(url)
      .send({ title: 'Root', subtasks: [...subtasks, { title: 'Excess' }] })
      .expect(400);
    expect(await sql`SELECT id FROM tasks`).toHaveLength(20);
  });

  it('accepts twenty tasks with maximum-length titles in one request', async () => {
    const title = 'x'.repeat(500);
    const root = await create({ title, subtasks: Array(19).fill({ title }) });
    expect(root.title).toHaveLength(500);
    expect(root.subtasks).toHaveLength(19);
    expect(root.subtasks.every((child) => child.title.length === 500)).toBe(true);
  });

  it('rolls back the entire tree when the last association violates a foreign key', async () => {
    const [skill] = await sql`SELECT id FROM skills LIMIT 1`;
    const node = {
      title: 'Task',
      status: 'To-do' as const,
      developerId: null,
      skillIds: [skill.id],
    };
    await expect(
      insertTask({
        ...node,
        subtasks: [
          { ...node, skillIds: [] },
          { ...node, subtasks: [{ ...node, skillIds: [2147483647] }] },
        ],
      })
    ).rejects.toMatchObject({ code: '23503' });
    expect(await sql`SELECT id FROM tasks`).toHaveLength(0);
    expect(await sql`SELECT * FROM task_skills`).toHaveLength(0);
  });
});

async function checkInvariant() {
  expect(
    await sql`
 SELECT child.id FROM tasks child JOIN tasks parent ON child.parent_id=parent.id
 WHERE parent.status='Done' AND child.status<>'Done'
 `
  ).toHaveLength(0);
}

function patch(id: number, status: TaskStatus, code = 200) {
  return request(app).patch(`${url}/${id}`).send({ status }).expect(code);
}

describe('Completion invariant', () => {
  it('requires explicit bottom-up completion and leaves siblings and unrelated roots untouched', async () => {
    const other = await create({ title: 'Other' });
    const root = await create({
      title: 'Root',
      skills: ['Frontend'],
      subtasks: [
        {
          title: 'Child',
          skills: ['Frontend'],
          subtasks: [{ title: 'Leaf', status: 'In-Progress' }],
        },
        { title: 'Sibling', status: 'Done' },
      ],
    });
    const [child, sibling] = root.subtasks;
    const [leaf] = child.subtasks;
    for (const task of [root, child]) {
      const res = await request(app)
        .patch(`${url}/${task.id}`)
        .send({ developerId: await developer('Alice'), status: 'Done' })
        .expect(409);
      expect(res.body.error.code).toBe('INCOMPLETE_SUBTASKS');
    }
    expect(await read(root.id)).toEqual(root);
    await patch(leaf.id, 'Done');
    await patch(root.id, 'Done', 409);
    expect((await read(child.id)).status).toBe('To-do');
    await patch(child.id, 'Done');
    expect((await read(root.id)).status).toBe('To-do');
    await patch(root.id, 'Done');
    await patch(root.id, 'Done');
    expect(await read(sibling.id)).toEqual(sibling);
    expect(await read(other.id)).toEqual(other);
    await checkInvariant();
  });

  it('requires top-down reopening but permits assignment and repeated Done under a Done parent', async () => {
    const done = { title: 'Task', status: 'Done', skills: ['Frontend'] };
    const root = await create({ ...done, subtasks: [{ ...done, subtasks: [done] }, done] });
    const [child, sibling] = root.subtasks;
    const [leaf] = child.subtasks;
    await patch(leaf.id, 'Done');
    const alice = await developer('Alice');
    for (const developerId of [alice, null]) {
      const res = await request(app).patch(`${url}/${leaf.id}`).send({ developerId }).expect(200);
      expect(res.body.data).toMatchObject({ developerId, status: 'Done', parentId: child.id });
    }
    for (const status of ['To-do', 'In-Progress']) {
      const res = await request(app)
        .patch(`${url}/${child.id}`)
        .send({ status, developerId: alice })
        .expect(409);
      expect(res.body.error.code).toBe('PARENT_TASK_DONE');
      expect(await read(root.id)).toEqual(root);
    }
    await patch(root.id, 'In-Progress');
    await patch(leaf.id, 'To-do', 409);
    expect(await read(child.id)).toEqual(child);
    await patch(child.id, 'To-do');
    expect(await read(leaf.id)).toEqual(leaf);
    await patch(leaf.id, 'In-Progress');
    expect(await read(sibling.id)).toEqual(sibling);
    await checkInvariant();
  });
});

/**
 * @param blockingPid - PostgreSQL process currently holding or waiting for the row lock.
 * @returns The process waiting behind it, so the test can order requests without sleeps.
 */
async function waitForBlockedRequest(blockingPid: number) {
  return vi.waitFor(
    async () => {
      const [waiting] = await sql<{ pid: number }[]>`
        SELECT pid FROM pg_stat_activity
        WHERE datname = current_database() AND ${blockingPid} = ANY(pg_blocking_pids(pid))
      `;
      expect(waiting).toBeDefined();
      return waiting.pid;
    },
    { interval: 10, timeout: 1500 }
  );
}

describe('Concurrent completion and reopening', () => {
  it.each(['parent', 'child'])('serializes requests when the %s goes first', async (first) => {
    const parent = await create({
      title: 'Parent',
      subtasks: [{ title: 'Child', status: 'Done' }],
    });
    const [child] = parent.subtasks;
    const complete = async () => request(app).patch(`${url}/${parent.id}`).send({ status: 'Done' });
    const reopen = async () => request(app).patch(`${url}/${child.id}`).send({ status: 'To-do' });
    const [runFirst, runSecond] = first === 'parent' ? [complete, reopen] : [reopen, complete];
    const responses: Promise<request.Response>[] = [];
    try {
      await sql.begin(async (tx) => {
        // Hold the parent until both PATCH requests are queued. Awaiting either
        // response inside this transaction would keep its lock blocked forever.
        const [gate] =
          await tx`SELECT pg_backend_pid() AS pid FROM tasks WHERE id=${parent.id} FOR UPDATE`;
        responses.push(runFirst());
        const firstPid = await waitForBlockedRequest(gate.pid);
        responses.push(runSecond());
        await waitForBlockedRequest(firstPid);
      });
    } catch (error) {
      // Let any in-flight requests finish before the next test truncates the table.
      await Promise.allSettled(responses);
      throw error;
    }
    const [winner, loser] = await Promise.all(responses);
    expect(winner.status).toBe(200);
    expect(loser.status).toBe(409);
    expect(loser.body.error.code).toBe(
      first === 'parent' ? 'PARENT_TASK_DONE' : 'INCOMPLETE_SUBTASKS'
    );
    const expected = first === 'parent' ? 'Done' : 'To-do';
    expect(await read(parent.id)).toMatchObject({
      status: expected,
      subtasks: [{ status: expected }],
    });
    await checkInvariant();
  });
});
