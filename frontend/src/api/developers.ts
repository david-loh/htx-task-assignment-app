import { apiClient } from './client';
import type { ApiResponse } from '@/types/api';
import type { Developer } from '@/types/developer';

export async function listDevelopers(signal: AbortSignal): Promise<Developer[]> {
  const response = await apiClient.get<ApiResponse<Developer[]>>('/developers', { signal });
  return response.data.data;
}
