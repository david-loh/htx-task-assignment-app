export const TASK_STATUSES = ['To-do', 'In-Progress', 'Done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type SkillGenerationStatus =
  'not_required' | 'pending' | 'processing' | 'completed' | 'failed';

export interface Skill {
  id: number;
  name: string;
}

export interface Developer {
  id: number;
  name: string;
  skills: Skill[];
}

export interface TaskAssignee {
  id: number;
  name: string;
}
export interface Task {
  parentId: number | null;
  id: number;
  title: string;
  status: TaskStatus;
  skillGenerationStatus: SkillGenerationStatus;
  developerId: number | null;
  assignee: TaskAssignee | null;
  skills: Skill[];
  createdAt: string;
}

export interface TaskTree extends Task {
  subtasks: TaskTree[];
}
