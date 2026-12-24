import { apiClient } from './client';
import type { ApiResponse } from '@/types/api';
import type { Skill } from '@/types/task';

export async function listSkills(signal: AbortSignal): Promise<Skill[]> {
  const response = await apiClient.get<ApiResponse<Skill[]>>('/skills', { signal });
  return response.data.data;
}
