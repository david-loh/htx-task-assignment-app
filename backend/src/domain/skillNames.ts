export function normalizeSkillName(name: string): string {
  return name.trim().replace(/\s+/gu, ' ');
}

/** Match the database's name_key without losing display spacing. */
export function skillKey(name: string): string {
  return name.replace(/\s+/gu, '').toLowerCase();
}

export function uniqueSkillNames(names: readonly string[]): Map<string, string> {
  const unique = new Map<string, string>();
  for (const name of names) {
    const key = skillKey(name);
    if (!unique.has(key)) unique.set(key, normalizeSkillName(name));
  }
  return unique;
}
