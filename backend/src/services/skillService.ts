import { uniqueSkillNames } from '../domain/skillNames.js';
import { InvalidInputError, NotFoundError } from '../errors/applicationErrors.js';
import * as skillRepo from '../repositories/skillRepo.js';
import type { Skill } from '../types/domain.js';

/**
 * @returns All available skills, ordered by ID.
 */
export function listSkills(): Promise<Skill[]> {
  return skillRepo.findAllSkills();
}

/**
 * Retrieve a skill by ID.
 *
 * @param id - The skill's ID.
 * @returns The matching skill.
 * @throws {NotFoundError} If the skill does not exist.
 */
export async function getSkill(id: number): Promise<Skill> {
  const skill = await skillRepo.findSkillById(id);
  if (!skill) {
    throw new NotFoundError(`Skill with id ${id} not found`);
  }
  return skill;
}

/**
 * Fetch the skills requested anywhere in the tree in a single query.
 *
 * @param names - Skill names across all submitted tasks.
 * @returns Matching skills keyed by requested name.
 */
export async function loadSkillsByName(names: readonly string[]): Promise<Map<string, Skill>> {
  if (!names.length) return new Map();
  return skillRepo.findSkillsByNames([...new Set(names)]);
}

/**
 * Resolve one task's requirements using the skills loaded for this request.
 *
 * @param names - Skill names from this task only.
 * @param skillsByName - Skills loaded for the request.
 * @param errorPrefix - Input path identifying the task in validation errors.
 * @returns Deduplicated skills in skill ID order.
 * @throws {InvalidInputError} If any requested name is unknown.
 */
export function resolveSkillsByNames(
  names: readonly string[],
  skillsByName: ReadonlyMap<string, Skill>,
  errorPrefix: string,
  path?: string
): Skill[] {
  const skills = new Map<number, Skill>();
  const unknownNames: string[] = [];
  for (const name of names) {
    const skill = skillsByName.get(name);
    if (skill) {
      skills.set(skill.id, skill);
    } else {
      unknownNames.push(name);
    }
  }

  if (unknownNames.length > 0) {
    throw new InvalidInputError(
      `${errorPrefix}Unknown skill(s): ${[...uniqueSkillNames(unknownNames).values()].join(', ')}`,
      path ? `${path}.skills` : 'skills'
    );
  }
  return [...skills.values()].sort((a, b) => a.id - b.id);
}
