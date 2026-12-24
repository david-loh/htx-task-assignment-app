import { apiClient } from './client';
import type { ApiResponse } from '@/types/api';
import type { CreateTaskInput, Task, UpdateTaskInput } from '@/types/task';

export async function listTasks(signal: AbortSignal): Promise<Task[]> {
  const response = await apiClient.get<ApiResponse<Task[]>>('/tasks', { signal });
  return response.data.data;
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  const response = await apiClient.post<ApiResponse<Task>>('/tasks', input);
  return response.data.data;
}

export async function updateTask(id: number, input: UpdateTaskInput): Promise<Task> {
  const response = await apiClient.patch<ApiResponse<Task>>(`/tasks/${String(id)}`, input);
  return response.data.data;
}
