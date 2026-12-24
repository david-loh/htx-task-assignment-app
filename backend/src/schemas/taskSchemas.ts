import { z } from 'zod';
import { env } from '../config/env.js';
import { MAX_TASKS_PER_REQUEST } from '../config/taskLimits.js';
import { TASK_STATUSES } from '../types/domain.js';
import { idSchema } from './idSchemas.js';

/** Validate task creation, allowing omitted skills, assignee and status. */
const taskNode = z.strictObject({
  get subtasks(): z.ZodOptional<z.ZodArray<typeof taskNode>> {
    return z.array(taskNode).optional();
  },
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

interface PendingTask {
  node: unknown;
  depth: number;
  path: (string | number)[];
}

/**
 * Bound the tree before Zod recursively validates its fields. An iterative walk
 * can reject an arbitrarily deep payload without exhausting the call stack.
 *
 * @param input - Unvalidated JSON body.
 * @param ctx - Zod context for reporting the first limit violation.
 */
function checkHierarchyLimits(input: unknown, ctx: z.RefinementCtx): void {
  const pending: PendingTask[] = [{ node: input, depth: 1, path: [] }];
  let totalTasks = 1; // Count the root once.

  while (pending.length > 0) {
    const { node, depth, path } = pending.pop()!;

    // Leave missing fields and malformed collections to the strict task schema.
    if (!node || typeof node !== 'object' || !('subtasks' in node)) {
      continue;
    }
    const children = node.subtasks;
    if (!Array.isArray(children) || children.length === 0) {
      continue;
    }

    const childPath = [...path, 'subtasks'];
    if (depth >= env.MAX_TASK_DEPTH) {
      ctx.addIssue({
        code: 'custom',
        path: childPath,
        message: `Maximum task depth is ${env.MAX_TASK_DEPTH} levels`,
      });
      return;
    }

    // Count the whole batch before allocating a work item for each child.
    totalTasks += children.length;
    if (totalTasks > MAX_TASKS_PER_REQUEST) {
      ctx.addIssue({
        code: 'custom',
        path: childPath,
        message: `At most ${MAX_TASKS_PER_REQUEST} tasks may be created at once`,
      });
      return;
    }

    children.forEach((child, index) => {
      pending.push({ node: child, depth: depth + 1, path: [...childPath, index] });
    });
  }
}

/** Validate size limits first, then validate each task using the same field rules. */
export const createTaskBodySchema = z.unknown().superRefine(checkHierarchyLimits).pipe(taskNode);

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
