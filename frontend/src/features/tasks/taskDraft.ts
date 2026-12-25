import type { CreateTaskInput, TaskStatus } from '@/types/task';

export interface DraftTask {
  key: string;
  subtasks: DraftTask[];
}

export interface DraftTaskFields {
  title?: string;
  skills?: string[];
  developerId?: number;
  status?: TaskStatus;
}

export type DraftValues = Record<string, DraftTaskFields>;

export function countDraftTasks(task: DraftTask): number {
  return 1 + task.subtasks.reduce((total, child) => total + countDraftTasks(child), 0);
}

export function addDraftSubtask(task: DraftTask, parentKey: string, childKey: string): DraftTask {
  if (task.key === parentKey) {
    return { ...task, subtasks: [...task.subtasks, { key: childKey, subtasks: [] }] };
  }
  return {
    ...task,
    subtasks: task.subtasks.map((child) => addDraftSubtask(child, parentKey, childKey)),
  };
}

export function removeDraftSubtree(task: DraftTask, key: string): DraftTask {
  return {
    ...task,
    subtasks: task.subtasks
      .filter((child) => child.key !== key)
      .map((child) => removeDraftSubtree(child, key)),
  };
}

export function collectDraftKeys(task: DraftTask): string[] {
  return [task.key, ...task.subtasks.flatMap(collectDraftKeys)];
}

export function hasIncompleteDescendant(task: DraftTask, values: DraftValues): boolean {
  return task.subtasks.some(
    (child) => values[child.key]?.status !== 'Done' || hasIncompleteDescendant(child, values)
  );
}

export function buildCreateTaskInput(task: DraftTask, values: DraftValues): CreateTaskInput {
  const fields = values[task.key] ?? {};
  return {
    title: fields.title?.trim() ?? '',
    ...(fields.skills?.length ? { skills: fields.skills } : {}),
    ...(fields.developerId !== undefined ? { developerId: fields.developerId } : {}),
    ...(fields.status !== undefined ? { status: fields.status } : {}),
    ...(task.subtasks.length
      ? { subtasks: task.subtasks.map((child) => buildCreateTaskInput(child, values)) }
      : {}),
  };
}

export function draftPathMap(task: DraftTask): Map<string, string> {
  const paths = new Map<string, string>();
  function visit(node: DraftTask, path: string[]) {
    paths.set(path.join('.'), node.key);
    node.subtasks.forEach((child, index) => {
      visit(child, [...path, 'subtasks', String(index)]);
    });
  }
  visit(task, []);
  return paths;
}
