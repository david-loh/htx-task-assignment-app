export const TASK_STATUSES = ['To-do', 'In-Progress', 'Done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface Skill {
  id: number;
  name: string;
}

export interface Task {
  id: number;
  parentId: number | null;
  title: string;
  status: TaskStatus;
  developerId: number | null;
  assignee: { id: number; name: string } | null;
  skills: Skill[];
  skillGenerationStatus: 'not_required' | 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: string;
  subtasks?: Task[];
}

export interface CreateTaskInput {
  title: string;
  skills?: string[];
  developerId?: number | null;
  status?: TaskStatus;
  subtasks?: CreateTaskInput[];
}

export interface TaskConstraints {
  maxDepth: number;
  maxTasks: number;
}

export type UpdateTaskInput = { status: TaskStatus } | { developerId: number | null };
