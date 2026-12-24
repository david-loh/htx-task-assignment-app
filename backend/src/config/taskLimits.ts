import { z } from 'zod';

export const maxTaskDepthSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().min(3).max(10))
  .default(5);
export const MAX_TASKS_PER_REQUEST = 100;
