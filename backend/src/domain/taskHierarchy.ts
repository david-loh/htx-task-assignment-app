import type { Task, TaskStatus, TaskTree } from '../types/domain.js';

export type StatusConflict = 'INCOMPLETE_SUBTASKS' | 'PARENT_TASK_DONE';

interface TaskStatusCheck {
  requestedStatus: TaskStatus;
  parentStatus?: TaskStatus;
  hasIncompleteChildren: boolean;
}

/**
 * Check the direct parent and children. Because every task follows the same
 * rule, a completed child also guarantees that its own descendants are Done.
 *
 * @param check - Proposed status and the adjacent tasks' completion state.
 * @returns A conflict code, or null when the requested status is allowed.
 */
export function getTaskStatusConflict(check: TaskStatusCheck): StatusConflict | null {
  const { requestedStatus, parentStatus, hasIncompleteChildren } = check;
  if (requestedStatus === 'Done' && hasIncompleteChildren) {
    return 'INCOMPLETE_SUBTASKS';
  }
  if (requestedStatus !== 'Done' && parentStatus === 'Done') {
    return 'PARENT_TASK_DONE';
  }
  return null;
}

/**
 * Assemble a list of tasks into trees in two linear passes.
 *
 * @param tasks - Rows in the desired sibling order.
 * @returns Roots in input order, including any task whose parent is outside the result.
 */
export function buildTaskTrees(tasks: readonly Task[]): TaskTree[] {
  // Index all nodes first because a child may appear before its parent.
  const nodes = new Map<number, TaskTree>();
  for (const task of tasks) {
    nodes.set(task.id, { ...task, subtasks: [] });
  }

  const roots: TaskTree[] = [];
  for (const task of nodes.values()) {
    const parent = task.parentId === null ? undefined : nodes.get(task.parentId);
    if (parent) {
      parent.subtasks.push(task);
    } else {
      roots.push(task);
    }
  }
  return roots;
}
