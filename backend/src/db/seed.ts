import { fileURLToPath } from 'node:url';
import { sql } from '../config/db.js';
import { logger } from '../config/logger.js';
import { skillKey } from '../domain/skillNames.js';
import { findSkillsByNormalizedNames } from '../repositories/skillRepo.js';

interface DeveloperSeed {
  name: string;
  skills: string[];
}

const SKILLS_SEED = ['Frontend', 'Backend'] as const;

const DEVELOPERS_SEED: readonly DeveloperSeed[] = [
  { name: 'Alice', skills: ['Frontend'] },
  { name: 'Bob', skills: ['Backend'] },
  { name: 'Carol', skills: ['Frontend', 'Backend'] },
  { name: 'Dave', skills: ['Backend'] },
];

export async function seedDatabase(): Promise<void> {
  await sql.begin(async (tx) => {
    const seeds = SKILLS_SEED.map((name) => ({ name }));
    await tx`INSERT INTO skills ${tx(seeds, 'name')} ON CONFLICT DO NOTHING`;
    const skillRows = await findSkillsByNormalizedNames(SKILLS_SEED.map(skillKey), tx);
    const skillMap = new Map(skillRows.map((row) => [skillKey(row.name), row.id]));

    for (const dev of DEVELOPERS_SEED) {
      const [devRow] = await tx<{ id: number }[]>`
          INSERT INTO developers (name)
          VALUES (${dev.name})
          ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
          RETURNING id
        `;

      if (!devRow) {
        throw new Error(`Failed to resolve developer record for ${dev.name}`);
      }

      for (const skillName of dev.skills) {
        const skillId = skillMap.get(skillKey(skillName));
        if (!skillId) {
          throw new Error(`Skill "${skillName}" not found in database`);
        }

        await tx`
            INSERT INTO developer_skills (developer_id, skill_id)
            VALUES (${devRow.id}, ${skillId})
            ON CONFLICT (developer_id, skill_id) DO NOTHING
          `;
      }
    }
  });
}

const isDirectExecution = process.argv[1] === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  seedDatabase()
    .then(async () => {
      logger.info('Database seeded successfully.');
      await sql.end();
      process.exit(0);
    })
    .catch(async (err: unknown) => {
      logger.error({ err }, 'Database seeding failed.');
      await sql.end();
      process.exit(1);
    });
}
