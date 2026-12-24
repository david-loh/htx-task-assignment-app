import { sql } from '../config/db.js';
import type { Developer, Skill } from '../types/domain.js';
import { parseSkills } from './repoUtils.js';

interface DeveloperRow {
  id: number;
  name: string;
  skills: Skill[] | string;
}

async function selectDevelopers(ids?: number[]): Promise<Developer[]> {
  const rows = await sql<DeveloperRow[]>`
    SELECT d.id, d.name,
      COALESCE(
        JSON_AGG(JSON_BUILD_OBJECT('id', s.id, 'name', s.name) ORDER BY s.id)
          FILTER (WHERE s.id IS NOT NULL),
        '[]'::json
      ) AS skills
    FROM developers d
    LEFT JOIN developer_skills ds ON ds.developer_id = d.id
    LEFT JOIN skills s ON s.id = ds.skill_id
    ${ids === undefined ? sql`` : sql`WHERE d.id IN ${sql(ids)}`}
    GROUP BY d.id
    ORDER BY d.id
  `;
  return rows.map((row) => ({ id: row.id, name: row.name, skills: parseSkills(row.skills) }));
}

/**
 * @param ids - Developer IDs referenced by the submitted hierarchy.
 * @returns Matching developers with their skills. Missing IDs are omitted.
 */
export function findDevelopersByIds(ids: number[]): Promise<Developer[]> {
  return ids.length ? selectDevelopers(ids) : Promise.resolve([]);
}

/**
 * @returns All developers with their skills, ordered by ID.
 */
export function findAllDevelopers(): Promise<Developer[]> {
  return selectDevelopers();
}

/**
 * @param id - The developer's ID.
 * @returns The matching developer and skills, or null if absent.
 */
export async function findDeveloperById(id: number): Promise<Developer | null> {
  const [developer] = await selectDevelopers([id]);
  return developer ?? null;
}
