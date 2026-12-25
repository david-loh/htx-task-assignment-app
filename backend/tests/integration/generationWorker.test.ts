import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sql } from '../../src/config/db.js';
import {
  claimBatch,
  completeGeneration,
  failGeneration,
} from '../../src/repositories/generationRepo.js';
import * as gemini from '../../src/services/gemini.js';
import { processBatch } from '../../src/services/generationWorker.js';
import { createTask, getTask, updateTask } from '../../src/services/taskService.js';

const generate = vi.spyOn(gemini, 'generateSkills');

beforeEach(async () => {
  generate.mockReset().mockResolvedValue(new Map());
  await sql`TRUNCATE tasks RESTART IDENTITY CASCADE`;
});
afterAll(async () => {
  await sql`DELETE FROM skills WHERE LOWER(name) IN ('worker testing', 'rollback skill', 'stale worker skill')`;
  await sql`DELETE FROM skills WHERE name IN ('ΟΣ', 'Ο Σ')`;
  await sql.end();
});

describe('background skill identification', () => {
  it('saves generated Unicode skills and reuses them for explicit selection', async () => {
    const task = await createTask({ title: 'Identify a Unicode skill' });
    generate.mockResolvedValueOnce(new Map([[task.id, ['ΟΣ', 'Ο Σ']]]));

    await processBatch();

    const generated = await getTask(task.id);
    expect(generated.skillGenerationStatus).toBe('completed');
    expect(generated.skills).toHaveLength(1);
    const reused = await createTask({ title: 'Reuse the skill', skills: ['ΟΣ', 'Ο Σ'] });
    expect(reused.skills).toEqual(generated.skills);
  });

  it('only sends committed nodes without skills and saves partial results independently', async () => {
    const root = await createTask({
      title: 'Explicit',
      skills: ['Frontend'],
      subtasks: [{ title: 'API', subtasks: [{ title: 'Unclear', skills: [] }] }],
    });
    const child = root.subtasks[0];
    const leaf = child.subtasks[0];
    await createTask({ title: 'Different creation request' });
    generate.mockImplementationOnce(async (tasks) => {
      expect(tasks.map((t) => t.id).sort()).toEqual([child.id, leaf.id]);
      expect((await getTask(child.id)).skillGenerationStatus).toBe('processing');
      // No task lock is held during inference.
      await updateTask(child.id, { status: 'In-Progress' });
      return new Map([[child.id, ['Backend']]]);
    });
    await processBatch();
    expect(await getTask(root.id)).toMatchObject({
      skillGenerationStatus: 'not_required',
      skills: [{ name: 'Frontend' }],
      subtasks: [
        {
          skillGenerationStatus: 'completed',
          status: 'In-Progress',
          skills: [{ name: 'Backend' }],
          subtasks: [{ skillGenerationStatus: 'failed', skills: [] }],
        },
      ],
    });
    expect(generate).toHaveBeenCalledOnce();
  });

  it('handles 20 maximum-length titles in four calls and refreshes the list of existing skills between calls', async () => {
    const title = 'x'.repeat(500);
    const root = await createTask({
      title,
      subtasks: Array.from({ length: 19 }, () => ({ title })),
    });
    generate.mockImplementation(
      async (tasks, existingSkills) =>
        new Map(
          tasks.map(({ id }) => [
            id,
            [existingSkills.includes('Worker Testing') ? 'worker testing' : 'Worker Testing'],
          ])
        )
    );
    for (let i = 0; i < 5; i++) await processBatch();
    expect(generate).toHaveBeenCalledTimes(4);
    for (const [tasks] of generate.mock.calls) {
      expect(tasks).toHaveLength(5);
      expect(tasks.every((task) => task.title === title)).toBe(true);
    }
    expect(generate.mock.calls[1][1]).toContain('Worker Testing');
    const tree = await getTask(root.id);
    expect(tree.skills).toMatchObject([{ name: 'Worker Testing' }]);
    for (const child of tree.subtasks) expect(child.skills).toEqual(tree.skills);
    expect((await createTask({ title: 'Reused', skills: ['Worker Testing'] })).skills).toEqual(
      tree.skills
    );
  });

  it('gives a claim to only one worker, reclaims expired work and ignores late completions', async () => {
    const task = await createTask({ title: 'API' });
    const claims = (await Promise.all([claimBatch(), claimBatch()])).flat();
    expect(claims).toHaveLength(1);
    await sql`UPDATE tasks SET generation_next_at = NOW() - INTERVAL '1 second'`;
    await completeGeneration(claims[0], ['Stale Worker Skill']);
    const [current] = await claimBatch();
    expect(current.attempts).toBe(2);
    await failGeneration(claims[0], 'late_failure');
    await completeGeneration(claims[0], ['Stale Worker Skill']);
    expect(await sql`SELECT id FROM skills WHERE name = 'Stale Worker Skill'`).toHaveLength(0);
    await completeGeneration(current, ['Backend']);
    await completeGeneration(current, ['Frontend']);
    expect((await getTask(task.id)).skills).toMatchObject([{ name: 'Backend' }]);
  });

  it('rolls back new skills and completion together when an association cannot be saved', async () => {
    const task = await createTask({ title: 'API' });
    const [claim] = await claimBatch();
    // Force a duplicate association after skill resolution.
    await sql`INSERT INTO task_skills SELECT ${task.id}, id FROM skills WHERE name = 'Backend'`;
    await expect(completeGeneration(claim, ['Backend', 'Rollback Skill'])).rejects.toMatchObject({
      code: '23505',
    });
    expect(await sql`SELECT id FROM skills WHERE name = 'Rollback Skill'`).toHaveLength(0);
    expect((await getTask(task.id)).skillGenerationStatus).toBe('processing');
  });

  it('fails interrupted work after the final attempt', async () => {
    const task = await createTask({ title: 'API' });
    await claimBatch();
    await sql`UPDATE tasks SET generation_attempts=3, generation_next_at=NOW() - INTERVAL '1 second'`;
    expect(await claimBatch()).toEqual([]);
    expect((await getTask(task.id)).skillGenerationStatus).toBe('failed');
  });

  it('delays transient retries, honours Retry-After and stops after three attempts', async () => {
    const task = await createTask({ title: 'API' });
    generate.mockRejectedValue(new gemini.GenerationError('rate_limit', true, 429, 60_000));
    expect(await processBatch()).toBeGreaterThanOrEqual(60_000);
    expect(await claimBatch()).toEqual([]);
    expect((await getTask(task.id)).skillGenerationStatus).toBe('pending');
    for (let i = 0; i < 2; i++) {
      await sql`UPDATE tasks SET generation_next_at=NOW()`;
      await processBatch();
    }
    expect(generate).toHaveBeenCalledTimes(3);
    expect(await getTask(task.id)).toMatchObject({ skillGenerationStatus: 'failed', skills: [] });
  });

  it('saves a successful retry once and preserves status changes made while waiting', async () => {
    const task = await createTask({ title: 'Build a responsive homepage' });
    generate
      .mockRejectedValueOnce(new gemini.GenerationError('timeout', true))
      .mockResolvedValueOnce(new Map([[task.id, ['Frontend']]]));
    await processBatch();
    await updateTask(task.id, { status: 'Done' });
    await sql`UPDATE tasks SET generation_next_at = NOW()`;
    await processBatch();
    expect(await claimBatch()).toEqual([]);
    expect(await getTask(task.id)).toMatchObject({
      status: 'Done',
      skillGenerationStatus: 'completed',
      skills: [{ name: 'Frontend' }],
    });
  });

  it('retains tasks after permanent configuration errors without retrying', async () => {
    const task = await createTask({ title: 'API' });
    generate.mockRejectedValue(new gemini.GenerationError('missing_config', false));
    await processBatch();
    await processBatch();
    expect(generate).toHaveBeenCalledOnce();
    expect(await getTask(task.id)).toMatchObject({ skillGenerationStatus: 'failed', skills: [] });
  });
});
