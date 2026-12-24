import type { Skill } from '../types/domain.js';

/**
 * Map a PostgreSQL JSON skill aggregation, whether decoded by the driver or returned as text.
 *
 * @param raw - The JSON array returned by the database driver.
 * @returns The decoded skill list.
 */
export function parseSkills(raw: Skill[] | string): Skill[] {
  return Array.isArray(raw) ? raw : (JSON.parse(raw) as Skill[]);
}
