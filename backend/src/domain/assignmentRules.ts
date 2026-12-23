import type { Developer, Skill } from '../types/domain.js';

/**
 * Determine which required skills a developer lacks by comparing skill IDs.
 *
 * @param developer - The developer being considered for assignment.
 * @param requiredSkills - The task's required skills.
 * @returns Missing skills in requirement order. An empty array means the developer is eligible.
 */
export function getMissingSkills(developer: Developer, requiredSkills: readonly Skill[]): Skill[] {
  const ownedSkillIds = new Set(developer.skills.map((skill) => skill.id));
  return requiredSkills.filter((skill) => !ownedSkillIds.has(skill.id));
}
