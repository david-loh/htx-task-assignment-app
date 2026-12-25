import type { DraftTask, DraftValues } from './taskDraft';
import type { Developer } from '@/types/developer';
import type { TaskConstraints } from '@/types/task';

export function getEligibleDevelopers(
  developers: readonly Developer[] | undefined,
  requiredSkills: readonly string[]
) {
  if (!requiredSkills.length) return [];
  return (developers ?? []).filter((developer) =>
    requiredSkills.every((required) => developer.skills.some((skill) => skill.name === required))
  );
}

export function getAddSubtaskReason(depth: number, atTaskLimit: boolean, limits: TaskConstraints) {
  if (atTaskLimit) return `Task limit reached (${String(limits.maxTasks)}).`;
  if (depth >= limits.maxDepth) return `Maximum depth: ${String(limits.maxDepth)}.`;
  return undefined;
}

export function subtreeHasDraftData(task: DraftTask, values: DraftValues): boolean {
  const fields = values[task.key] ?? {};
  return (
    Boolean(fields.title?.trim()) ||
    (fields.skills?.length ?? 0) > 0 ||
    fields.developerId !== undefined ||
    fields.status !== undefined ||
    task.subtasks.some((child) => subtreeHasDraftData(child, values))
  );
}
