import { sql } from '../config/db.js';
import { logger } from '../config/logger.js';
import { resolveOrCreateSkills } from './skillRepo.js';

const MAX_ATTEMPTS = 3;
const BATCH_SIZE = 5;

export interface ClaimedTask {
  id: number;
  title: string;
  attempts: number;
}

// Recovery runs even when the queue has no pending work, including after a restart.
async function recoverExpiredClaims(): Promise<void> {
  const expired = await sql`
    UPDATE tasks
    SET skill_generation_status = CASE WHEN generation_attempts >= ${MAX_ATTEMPTS}
          THEN 'failed' ELSE 'pending' END
    WHERE skill_generation_status = 'processing' AND generation_next_at <= NOW()
    RETURNING id, generation_attempts, skill_generation_status
  `;
  for (const task of expired) logger.warn(task, 'Skill generation lease expired');
}

/** Keep unrelated submissions out of each other's prompts. Release locks before calling Gemini. */
export async function claimBatch(): Promise<ClaimedTask[]> {
  await recoverExpiredClaims();
  return sql<ClaimedTask[]>`
    WITH batch AS (
      SELECT id FROM tasks
      WHERE skill_generation_status = 'pending' AND generation_next_at <= NOW()
        AND generation_group = (
          SELECT generation_group FROM tasks
          WHERE skill_generation_status = 'pending' AND generation_next_at <= NOW()
          ORDER BY generation_next_at, id LIMIT 1
        )
      ORDER BY generation_next_at, id LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE tasks SET skill_generation_status = 'processing',
      generation_next_at = NOW() + INTERVAL '90 seconds',
      generation_attempts = generation_attempts + 1
    WHERE id IN (SELECT id FROM batch)
    RETURNING id, title, generation_attempts AS attempts
  `;
}

// Each claim increments the attempt number. A late response cannot finish a newer attempt.
function activeAttempt(task: ClaimedTask) {
  return sql`id = ${task.id} AND generation_attempts = ${task.attempts}
    AND skill_generation_status = 'processing' AND generation_next_at > NOW()`;
}

/** Publish the completed status and skill links in the same transaction. */
export async function completeGeneration(task: ClaimedTask, names: string[]): Promise<void> {
  await sql.begin(async (tx) => {
    const [owned] = await tx`
      UPDATE tasks SET skill_generation_status = 'completed'
      WHERE ${activeAttempt(task)}
      RETURNING id
    `;
    if (!owned) return;
    const skills = await resolveOrCreateSkills(tx, names);
    const links = skills.map(({ id }) => ({ task_id: task.id, skill_id: id }));
    await tx`INSERT INTO task_skills ${tx(links, 'task_id', 'skill_id')}`;
  });
}

export async function failGeneration(
  task: ClaimedTask,
  code: string,
  retryDelayMs?: number
): Promise<void> {
  const retry = retryDelayMs !== undefined && task.attempts < MAX_ATTEMPTS;
  const [owned] = await sql`
    UPDATE tasks SET skill_generation_status = ${retry ? 'pending' : 'failed'},
      generation_next_at = NOW() + ${retryDelayMs ?? 0} * INTERVAL '1 millisecond'
    WHERE ${activeAttempt(task)}
    RETURNING id
  `;
  if (owned) {
    logger.warn(
      { taskId: task.id, attempt: task.attempts, code, retry },
      'Skill generation failed'
    );
  }
}
