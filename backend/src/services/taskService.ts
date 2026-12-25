import { getMissingSkills } from '../domain/assignmentRules.js';
import { getTaskStatusConflict } from '../domain/taskHierarchy.js';
import { InvalidInputError, NotFoundError } from '../errors/applicationErrors.js';
import { findDevelopersByIds } from '../repositories/developerRepo.js';
import * as taskRepo from '../repositories/taskRepo.js';
import type { CreateTaskInput, UpdateTaskInput } from '../schemas/taskSchemas.js';
import type { Developer, Skill, Task, TaskTree } from '../types/domain.js';
import { getDeveloper } from './developerService.js';
import { loadSkillsByName, resolveSkillsByNames } from './skillService.js';

/**
 * @param developer - Proposed assignee.
 * @param requiredSkills - Requirements of this task only.
 * @param errorPrefix - Input path identifying a nested task in error messages.
 * @throws {InvalidInputError} If the developer lacks any required skill.
 */
function assertDeveloperEligible(
  developer: Developer,
  requiredSkills: readonly Skill[],
  errorPrefix = '',
  path?: string
): void {
  const missing = getMissingSkills(developer, requiredSkills);
  if (missing.length > 0) {
    const names = missing.map((skill) => skill.name).join(', ');
    throw new InvalidInputError(
      `${errorPrefix}Developer ${developer.name} lacks required skill(s): ${names}`,
      path ? `${path}.developerId` : 'developerId'
    );
  }
}

/**
 * @returns All root tasks with their descendants, skills and assignees.
 */
export function listTasks(): Promise<TaskTree[]> {
  return taskRepo.findAllTasks();
}

/**
 * @param id - ID of a root task or subtask.
 * @returns The requested task and its complete subtree.
 * @throws {NotFoundError} If the task does not exist.
 */
export async function getTask(id: number): Promise<TaskTree> {
  const task = await taskRepo.findTaskTreeById(id);
  if (!task) {
    throw new NotFoundError(`Task with id ${id} not found`);
  }
  return task;
}

interface TaskCreationLookups {
  skillsByName: ReadonlyMap<string, Skill>;
  developersById: ReadonlyMap<number, Developer>;
}

/**
 * Load the referenced skills and developers in two batched queries at most.
 *
 * @param root - Validated hierarchy, already bounded by the request limits.
 * @returns Lookup tables shared by all tasks in this request.
 */
async function loadTaskCreationLookups(root: CreateTaskInput): Promise<TaskCreationLookups> {
  const skillNames: string[] = [];
  const developerIds = new Set<number>();

  function collectSkillNamesAndDeveloperIds(task: CreateTaskInput): void {
    if (task.skills) {
      skillNames.push(...task.skills);
    }
    if (task.developerId != null) {
      developerIds.add(task.developerId);
    }
    for (const child of task.subtasks ?? []) {
      collectSkillNamesAndDeveloperIds(child);
    }
  }

  collectSkillNamesAndDeveloperIds(root);
  const [skillsByName, developers] = await Promise.all([
    loadSkillsByName(skillNames),
    developerIds.size > 0 ? findDevelopersByIds([...developerIds]) : [],
  ]);

  const developersById = new Map(developers.map((developer) => [developer.id, developer]));
  return { skillsByName, developersById };
}

/**
 * Validate each task independently and translate its skill names to database IDs.
 *
 * @param task - Current task in the submitted tree.
 * @param lookups - Developers and skills loaded for the entire request.
 * @param path - Dotted input path, empty for the root.
 * @returns A tree ready for insertion.
 * @throws {NotFoundError} If an assignee does not exist.
 * @throws {InvalidInputError} If a skill, assignment or completion state is invalid.
 */
function prepareTaskForInsert(
  task: CreateTaskInput,
  lookups: TaskCreationLookups,
  path = ''
): taskRepo.InsertTaskParams {
  const errorPrefix = path ? `${path}: ` : '';
  const skills = resolveSkillsByNames(task.skills ?? [], lookups.skillsByName, errorPrefix, path);
  const developerId = task.developerId ?? null;
  if (developerId !== null) {
    if (skills.length === 0) {
      throw new InvalidInputError(
        `${errorPrefix}Select skills before assigning a developer`,
        path ? `${path}.developerId` : 'developerId'
      );
    }
    const developer = lookups.developersById.get(developerId);
    if (!developer) {
      throw new NotFoundError(
        `${errorPrefix}Developer with id ${developerId} not found`,
        path ? `${path}.developerId` : 'developerId'
      );
    }
    assertDeveloperEligible(developer, skills, errorPrefix, path);
  }

  const status = task.status ?? 'To-do';
  const children = task.subtasks ?? [];
  // An omitted child status defaults to To-do, even when its parent is Done.
  const hasIncompleteChildren = children.some((child) => child.status !== 'Done');
  if (getTaskStatusConflict({ requestedStatus: status, hasIncompleteChildren })) {
    throw new InvalidInputError(
      `${errorPrefix}All subtasks must be Done before completing a task`,
      path ? `${path}.status` : 'status'
    );
  }

  const childPath = path ? `${path}.subtasks` : 'subtasks';
  const subtasks = children.map((child, index) =>
    prepareTaskForInsert(child, lookups, `${childPath}.${index}`)
  );
  return {
    title: task.title.trim(),
    status,
    developerId,
    skillIds: skills.map((skill) => skill.id),
    subtasks,
  };
}

/**
 * Validate the entire tree before opening the write transaction.
 *
 * @param input - A single task or nested creation request.
 * @returns The persisted hierarchy with generated IDs and associations.
 * @throws {NotFoundError} If a requested developer does not exist.
 * @throws {InvalidInputError} If any node fails business validation.
 */
export async function createTask(input: CreateTaskInput): Promise<TaskTree> {
  const lookups = await loadTaskCreationLookups(input);
  const root = prepareTaskForInsert(input, lookups);
  return taskRepo.insertTask(root);
}

/**
 * Only terminal, successful states permit assignment. Their requirements are immutable,
 * so the skills and state read together remain valid during the write.
 *
 * @param id - The task's ID.
 * @param input - Validated changes. Omitted fields are preserved, and a null developer ID unassigns the task.
 * @returns The updated task.
 * @throws {NotFoundError} If the task or supplied developer does not exist.
 * @throws {InvalidInputError} If the proposed assignee lacks a required skill.
 * @throws {TaskStatusConflictError} If the requested status conflicts with a parent or child.
 */
export async function updateTask(id: number, input: UpdateTaskInput): Promise<Task> {
  if (input.developerId !== undefined && input.developerId !== null) {
    const existing = await taskRepo.findTaskById(id);
    if (!existing) {
      throw new NotFoundError(`Task with id ${id} not found`);
    }
    if (
      existing.skillGenerationStatus !== 'not_required' &&
      existing.skillGenerationStatus !== 'completed'
    ) {
      throw new InvalidInputError('Required skills have not been identified', 'developerId');
    }
    assertDeveloperEligible(await getDeveloper(input.developerId), existing.skills);
  }

  const updated = await taskRepo.updateTaskById(id, input);
  if (!updated) {
    throw new NotFoundError(`Task with id ${id} not found`);
  }
  return updated;
}
