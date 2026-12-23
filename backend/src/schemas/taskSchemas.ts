import { z } from 'zod';
import { TASK_STATUSES } from '../types/domain.js';
import { idSchema } from './idSchemas.js';

/** Validate task creation, allowing omitted skills, assignee and status. */
export const createTaskBodySchema = z.strictObject({
  title: z
    .string()
    .trim()
    .min(1, 'Task title is required')
    .max(500)
    .refine((title) => !title.includes('\0'), 'Task title must not contain a null character'),
  skills: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(100)
        .refine((name) => !name.includes('\0'), 'Skill name must not contain a null character')
    )
    .optional(),
  developerId: idSchema.nullable().optional(),
  status: z.enum(TASK_STATUSES).optional(),
});

/** Validate a partial update. An omitted field is preserved and a null developerId unassigns the task. */
export const updateTaskBodySchema = z
  .strictObject({
    status: z.enum(TASK_STATUSES).optional(),
    developerId: idSchema.nullable().optional(),
  })
  .refine((data) => data.status !== undefined || data.developerId !== undefined, {
    message: 'At least one of status or developerId must be provided',
  });

export type CreateTaskInput = z.infer<typeof createTaskBodySchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskBodySchema>;
