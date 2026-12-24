import { apiClient } from './client';
import type { ApiResponse } from '@/types/api';
import type { CreateTaskInput, Task } from '@/types/task';

export async function createTask(input: CreateTaskInput): Promise<Task> {
  const response = await apiClient.post<ApiResponse<Task>>('/tasks', input);
  return response.data.data;
}
