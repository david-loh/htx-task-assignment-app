import type { Sql, TransactionSql } from 'postgres';
import { sql } from '../config/db.js';
import { uniqueSkillNames } from '../domain/skillNames.js';
import type { Skill } from '../types/domain.js';

/**
 * @returns All stored skills, ordered by ID.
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
 * @param names - Lowercase skill keys without whitespace.
 * @returns Existing matching skills, ordered by ID.
 */
export async function findSkillsByNormalizedNames(
  names: string[],
  db: Sql | TransactionSql = sql
): Promise<Skill[]> {
  if (names.length === 0) {
    return [];
  }

  return db<Skill[]>`
    SELECT id, name
    FROM skills
    WHERE name_key IN ${db(names)}
    ORDER BY id
  `;
}

/** Resolve against all stored skills, including skills omitted from the prompt. */
export async function resolveOrCreateSkills(
  tx: TransactionSql,
  names: readonly string[]
): Promise<Skill[]> {
  const unique = uniqueSkillNames(names);
  if (!unique.size) return [];
  // Acquire unique index entries in consistent order across concurrent batches.
  const keys = [...unique.keys()].sort();
  const rows = keys.map((key) => ({ name: unique.get(key)! }));
  await tx`INSERT INTO skills ${tx(rows, 'name')} ON CONFLICT DO NOTHING`;
  // A new statement sees concurrent inserts that the conflict handler waited for.
  const skills = await findSkillsByNormalizedNames(keys, tx);
  if (skills.length !== keys.length) throw new Error('Could not resolve all skills');
  return skills;
}

/** Prioritise seed skills, title matches and recent additions within the prompt budget. */
export async function getSkillNamesForPrompt(titles: string[]): Promise<string[]> {
  const rows = await sql<{ name: string }[]>`
    SELECT name FROM skills
    ORDER BY (name_key IN ('frontend', 'backend')) DESC,
      (strpos(lower(${titles.join('\n')}), lower(name)) > 0) DESC, id DESC
    LIMIT 100
  `;
  return rows.map(({ name }) => name);
}
