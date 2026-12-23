import { sql } from '../config/db.js';
import type { Skill } from '../types/domain.js';

/**
 * @returns All catalog skills, ordered by ID.
 */
export async function findAllSkills(): Promise<Skill[]> {
  return sql<Skill[]>`SELECT id, name FROM skills ORDER BY id`;
}

/**
 * @param id - The skill's ID.
 * @returns The matching skill, or null if absent.
 */
export async function findSkillById(id: number): Promise<Skill | null> {
  const [skill] = await sql<Skill[]>`SELECT id, name FROM skills WHERE id = ${id}`;
  return skill ?? null;
}

/**
 * @param names - Trimmed, lowercase skill names.
 * @returns Existing matching skills, ordered by ID.
 */
export async function findSkillsByNormalizedNames(names: string[]): Promise<Skill[]> {
  if (names.length === 0) {
    return [];
  }

  return sql<Skill[]>`
    SELECT id, name
    FROM skills
    WHERE LOWER(name) IN ${sql(names)}
    ORDER BY id
  `;
}
