import { z } from 'zod';

// All resource IDs use PostgreSQL SERIAL columns.
export const idSchema = z.number().int().positive().max(2_147_483_647);

export const idParamsSchema = z.object({
  id: z.string().regex(/^\d+$/).transform(Number).pipe(idSchema),
});
