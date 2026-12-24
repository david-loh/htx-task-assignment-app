import { NotFoundError } from '../errors/applicationErrors.js';
import * as developerRepo from '../repositories/developerRepo.js';
import type { Developer } from '../types/domain.js';

/**
 * @returns All developers with their skills, ordered by ID.
 */
export function listDevelopers(): Promise<Developer[]> {
  return developerRepo.findAllDevelopers();
}

/**
 * Retrieve a developer and their skills.
 *
 * @param id - The developer's ID.
 * @returns The matching developer.
 * @throws {NotFoundError} If the developer does not exist.
 */
export async function getDeveloper(id: number): Promise<Developer> {
  const developer = await developerRepo.findDeveloperById(id);
  if (!developer) {
    throw new NotFoundError(`Developer with id ${id} not found`);
  }
  return developer;
}
