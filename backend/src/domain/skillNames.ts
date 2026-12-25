export function normalizeSkillName(name: string): string {
  return name.trim().replace(/\s+/gu, ' ');
}

/** Fold ASCII aliases for display. PostgreSQL resolves persisted skill names. */
export function skillKey(name: string): string {
  return name.replace(/\s+/gu, '').replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

export function uniqueSkillNames(names: readonly string[]): Map<string, string> {
  const unique = new Map<string, string>();
  for (const name of names) {
    const key = skillKey(name);
    if (!unique.has(key)) unique.set(key, normalizeSkillName(name));
  }
  return unique;
}
