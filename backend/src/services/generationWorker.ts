import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { claimBatch, completeGeneration, failGeneration } from '../repositories/generationRepo.js';
import { getSkillNamesForPrompt } from '../repositories/skillRepo.js';
import { generateSkills, GenerationError } from './gemini.js';

const POLL_MS = 2_000;
const REQUEST_INTERVAL_MS = Math.ceil(60_000 / env.GEMINI_REQUESTS_PER_MINUTE);

// PostgreSQL error details can contain the failing row, including user input.
function errorCode(error: unknown): string {
  if (error instanceof Error && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  return 'unknown';
}

/** Run one batch and return how long to wait before claiming more work. */
export async function processBatch(signal?: AbortSignal): Promise<number> {
  const tasks = await claimBatch();
  if (!tasks.length) return POLL_MS;

  const started = Date.now();
  const taskIds = tasks.map((task) => task.id);
  let results: Map<number, string[]>;
  try {
    const existingSkills = await getSkillNamesForPrompt(tasks.map((task) => task.title));
    results = await generateSkills(tasks, existingSkills, signal);
  } catch (error) {
    // On shutdown the next worker can recover these claims after their leases expire.
    if (signal?.aborted) return POLL_MS;
    if (!(error instanceof GenerationError)) throw error;
    const { code, retryable, retryAfterMs = 0, status } = error;
    logger.error(
      { taskIds, code, status, durationMs: Date.now() - started },
      'Gemini request failed'
    );
    for (const task of tasks) {
      const delay = Math.max(retryAfterMs, 5_000 * 2 ** (task.attempts - 1));
      await failGeneration(task, code, retryable ? delay : undefined);
    }
    if (code === 'missing_config' || code === 'invalid_config') return POLL_MS;
    return Math.max(REQUEST_INTERVAL_MS, retryAfterMs);
  }

  for (const task of tasks) {
    const names = results.get(task.id);
    try {
      if (names?.length) await completeGeneration(task, names);
      else await failGeneration(task, 'invalid_result');
    } catch (error) {
      // A rolled-back task can recover on lease expiry without discarding other results.
      logger.error(
        { taskId: task.id, attempt: task.attempts, code: errorCode(error) },
        'Could not persist skill generation'
      );
    }
  }
  logger.info({ taskIds, durationMs: Date.now() - started }, 'Processed skill generation batch');
  return REQUEST_INTERVAL_MS;
}

/** Schedule after completion so only one request is active per backend process. */
export function startGenerationWorker(): () => void {
  const controller = new AbortController();
  let timer: NodeJS.Timeout;

  async function poll(): Promise<void> {
    let delay = REQUEST_INTERVAL_MS;
    try {
      delay = await processBatch(controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = errorCode(error);
      if (code === '42703' || code === '42P01') {
        logger.error(
          { code },
          'Missing database column or table. Run npm run migrate:up -- --envPath ../.env from backend/'
        );
        delay = 60_000;
      } else {
        logger.error(
          { code },
          'Skill generation worker interrupted. Unfinished claims will expire.'
        );
      }
    }
    if (!controller.signal.aborted) timer = setTimeout(poll, delay);
  }

  void poll();
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
}
