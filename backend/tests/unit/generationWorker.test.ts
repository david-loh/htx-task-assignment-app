import { afterEach, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { logger } from '../../src/config/logger.js';
import { claimBatch } from '../../src/repositories/generationRepo.js';
import { generateSkills } from '../../src/services/gemini.js';
import { startGenerationWorker } from '../../src/services/generationWorker.js';

vi.mock('../../src/repositories/generationRepo.js', () => ({
  claimBatch: vi.fn(),
  completeGeneration: vi.fn(),
  failGeneration: vi.fn(),
}));
vi.mock('../../src/repositories/skillRepo.js', () => ({ getSkillNamesForPrompt: async () => [] }));
vi.mock('../../src/services/gemini.js', () => ({ generateSkills: vi.fn() }));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('serialises slow requests, paces calls, and aborts on shutdown', async () => {
  vi.useFakeTimers();
  vi.mocked(claimBatch).mockResolvedValue([{ id: 1, title: 'Title', attempts: 1 }]);
  let finish!: (results: Map<number, string[]>) => void;
  const response = new Promise<Map<number, string[]>>((resolve) => {
    finish = resolve;
  });
  vi.mocked(generateSkills)
    .mockReturnValueOnce(response)
    .mockReturnValue(new Promise(() => {}));
  const stop = startGenerationWorker();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(generateSkills).toHaveBeenCalledTimes(1);
  finish(new Map([[1, ['Backend']]]));
  const interval = Math.ceil(60_000 / env.GEMINI_REQUESTS_PER_MINUTE);
  await vi.advanceTimersByTimeAsync(interval - 1);
  expect(generateSkills).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(generateSkills).toHaveBeenCalledTimes(2);
  stop();
  expect(vi.mocked(generateSkills).mock.calls[1][2]?.aborted).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

it('reports a missing migration without logging SQL or task data', async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(logger, 'error');
  vi.mocked(claimBatch).mockRejectedValueOnce(
    Object.assign(new Error('private query'), { code: '42703' })
  );
  const stop = startGenerationWorker();
  await vi.advanceTimersByTimeAsync(0);
  stop();
  expect(log).toHaveBeenCalledWith({ code: '42703' }, expect.stringContaining('migrate:up'));
  expect(JSON.stringify(log.mock.calls)).not.toContain('private query');
});
