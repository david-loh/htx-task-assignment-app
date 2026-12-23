import { getMissingSkills } from '../domain/assignmentRules.js';
import { InvalidInputError, NotFoundError } from '../errors/applicationErrors.js';
import * as taskRepo from '../repositories/taskRepo.js';
import type { CreateTaskInput, UpdateTaskInput } from '../schemas/taskSchemas.js';
import type { Skill, Task } from '../types/domain.js';
import { getDeveloper } from './developerService.js';
import { resolveSkillsByNames } from './skillService.js';

/**
 * Ensure the proposed assignee possesses every required skill.
 *
 * @param developerId - The proposed assignee's ID.
 * @param requiredSkills - The task's required skills.
 * @throws {NotFoundError} If the developer does not exist.
 * @throws {InvalidInputError} If the developer lacks a required skill.
 */
async function assertDeveloperEligible(
  developerId: number,
  requiredSkills: readonly Skill[]
): Promise<void> {
  const developer = await getDeveloper(developerId);
  const missing = getMissingSkills(developer, requiredSkills);
  if (missing.length > 0) {
    const names = missing.map((skill) => skill.name).join(', ');
    throw new InvalidInputError(`Developer ${developer.name} lacks required skill(s): ${names}`);
  }
}

/**
 * @returns All tasks with their required skills and assignees, in creation order.
 */
export function listTasks(): Promise<Task[]> {
  return taskRepo.findAllTasks();
}

/**
 * Retrieve a task with its required skills and assignee.
 *
 * @param id - The task's ID.
 * @returns The matching task.
 * @throws {NotFoundError} If the task does not exist.
 */
export async function getTask(id: number): Promise<Task> {
  const task = await taskRepo.findTaskById(id);
  if (!task) {
    throw new NotFoundError(`Task with id ${id} not found`);
  }
  return task;
}

/**
 * Resolve required skills and validate an optional assignee before persisting the task.
 *
 * @param input - Validated task creation data.
 * @returns The persisted task with its skills and optional assignee.
 * @throws {NotFoundError} If the supplied developer does not exist.
 * @throws {InvalidInputError} If a skill is unknown or the assignee lacks a required skill.
 */
export async function createTask(input: CreateTaskInput): Promise<Task> {
  const skills = await resolveSkillsByNames(input.skills);
  const developerId = input.developerId ?? null;
  if (developerId !== null) {
    await assertDeveloperEligible(developerId, skills);
  }

  return taskRepo.insertTask({
    title: input.title.trim(),
    status: input.status ?? 'To-do',
    developerId,
    skillIds: skills.map((skill) => skill.id),
  });
}

/**
 * Apply assignment and status changes together. Required skills and developer skills
 * are read-only in the core API, so eligibility remains valid during the write.
 *
 * @param id - The task's ID.
 * @param input - Validated changes. Omitted fields are preserved, and a null developer ID unassigns the task.
 * @returns The updated task.
 * @throws {NotFoundError} If the task or supplied developer does not exist.
 * @throws {InvalidInputError} If the proposed assignee lacks a required skill.
 */
export async function updateTask(id: number, input: UpdateTaskInput): Promise<Task> {
  if (input.developerId !== undefined && input.developerId !== null) {
    const existing = await getTask(id);
    await assertDeveloperEligible(input.developerId, existing.skills);
  }

  const updated = await taskRepo.updateTaskById(id, input);
  if (!updated) {
    throw new NotFoundError(`Task with id ${id} not found`);
  }
  return updated;
}
