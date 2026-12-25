import { apiClient } from './client';
import type { ApiResponse } from '@/types/api';
import type { CreateTaskInput, Task, TaskConstraints, UpdateTaskInput } from '@/types/task';

export async function getTaskConstraints(signal: AbortSignal): Promise<TaskConstraints> {
  const response = await apiClient.get<ApiResponse<TaskConstraints>>('/tasks/constraints', {
    signal,
  });
  const constraints = response.data.data;
  if (
    !Number.isInteger(constraints.maxDepth) ||
    constraints.maxDepth < 1 ||
    !Number.isInteger(constraints.maxTasks) ||
    constraints.maxTasks < 1
  ) {
    throw new Error('The server returned invalid task creation limits.');
  }
  return constraints;
}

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
