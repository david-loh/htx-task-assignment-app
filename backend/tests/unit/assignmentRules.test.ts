import { describe, expect, it } from 'vitest';
import { getMissingSkills } from '../../src/domain/assignmentRules.js';
import type { Developer, Skill } from '../../src/types/domain.js';

const frontendSkill: Skill = { id: 1, name: 'Frontend' };
const backendSkill: Skill = { id: 2, name: 'Backend' };

const alice: Developer = { id: 1, name: 'Alice', skills: [frontendSkill] };
const bob: Developer = { id: 2, name: 'Bob', skills: [backendSkill] };
const carol: Developer = { id: 3, name: 'Carol', skills: [frontendSkill, backendSkill] };
const developerWithoutSkills: Developer = { id: 4, name: 'New developer', skills: [] };

describe('getMissingSkills', () => {
  it('allows any developer when task requires no skills', () => {
    expect(getMissingSkills(alice, [])).toEqual([]);
    expect(getMissingSkills(developerWithoutSkills, [])).toEqual([]);
  });

  it('allows developer with exact matching skill', () => {
    expect(getMissingSkills(alice, [frontendSkill])).toEqual([]);
    expect(getMissingSkills(bob, [backendSkill])).toEqual([]);
  });

  it('allows developer with superset of required skills', () => {
    expect(getMissingSkills(carol, [frontendSkill])).toEqual([]);
    expect(getMissingSkills(carol, [backendSkill])).toEqual([]);
    expect(getMissingSkills(carol, [frontendSkill, backendSkill])).toEqual([]);
  });

  it('returns exactly the required skills the developer lacks', () => {
    expect(getMissingSkills(alice, [backendSkill])).toEqual([backendSkill]);
    expect(getMissingSkills(alice, [frontendSkill, backendSkill])).toEqual([backendSkill]);
    expect(getMissingSkills(bob, [frontendSkill, backendSkill])).toEqual([frontendSkill]);
  });

  it('returns every required skill for a developer without skills', () => {
    const requiredSkills = [frontendSkill, backendSkill];
    expect(getMissingSkills(developerWithoutSkills, requiredSkills)).toEqual(requiredSkills);
  });
});
