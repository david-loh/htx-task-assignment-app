import { InvalidInputError, NotFoundError } from '../errors/applicationErrors.js';
import * as skillRepo from '../repositories/skillRepo.js';
import type { Skill } from '../types/domain.js';

/**
 * @returns All catalog skills, ordered by ID.
 */
export function listSkills(): Promise<Skill[]> {
  return skillRepo.findAllSkills();
}

/**
 * Retrieve a skill from the catalog.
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
 * Resolve case-insensitive names against the skill catalog.
 *
 * @param names - Skill names to normalize and deduplicate. Defaults to an empty list.
 * @returns Matching canonical skills, ordered by ID.
 * @throws {InvalidInputError} If any requested skill name is unknown.
 */
export async function resolveSkillsByNames(names: readonly string[] = []): Promise<Skill[]> {
  const normalized = [...new Set(names.map((name) => name.trim().toLowerCase()))];
  if (normalized.length === 0) {
    return [];
  }

  const skills = await skillRepo.findSkillsByNormalizedNames(normalized);
  const found = new Set(skills.map((skill) => skill.name.toLowerCase()));
  const unknown = normalized.filter((name) => !found.has(name));
  if (unknown.length > 0) {
    throw new InvalidInputError(`Unknown skill(s): ${unknown.join(', ')}`);
  }
  return skills;
}
