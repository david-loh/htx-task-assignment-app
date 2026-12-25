import type { Sql, TransactionSql } from 'postgres';
import { sql } from '../config/db.js';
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

// Match input names with the same PostgreSQL normalization used by the generated name_key.
export async function findSkillsByNames(
  names: readonly string[],
  db: Sql | TransactionSql = sql
): Promise<Map<string, Skill>> {
  if (!names.length) return new Map();

  const rows = await db<(Skill & { requested_name: string })[]>`
    SELECT skills.id, skills.name, input.name AS requested_name
    FROM unnest(${[...new Set(names)]}::text[]) AS input(name)
    JOIN skills ON skills.name_key = LOWER(regexp_replace(input.name, '[[:space:]]+', '', 'g'))
  `;
  return new Map(rows.map(({ requested_name, id, name }) => [requested_name, { id, name }]));
}

/** Resolve against all stored skills, including skills omitted from the prompt. */
export async function resolveOrCreateSkills(
  tx: TransactionSql,
  names: readonly string[]
): Promise<Skill[]> {
  const requested = [...new Set(names)];
  if (!requested.length) return [];
  // Acquire unique index entries in consistent order across concurrent batches.
  await tx`
    INSERT INTO skills (name)
    SELECT name FROM unnest(${requested}::text[]) AS input(name)
    ORDER BY LOWER(regexp_replace(name, '[[:space:]]+', '', 'g'))
    ON CONFLICT DO NOTHING
  `;
  // A new statement sees concurrent inserts that the conflict handler waited for.
  const skills = await findSkillsByNames(requested, tx);
  if (skills.size !== requested.length) throw new Error('Could not resolve all skills');
  return [...new Map([...skills.values()].map((skill) => [skill.id, skill])).values()];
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
