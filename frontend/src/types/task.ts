export type TaskStatus = 'To-do' | 'In-Progress' | 'Done';

export interface Task {
  id: number;
  title: string;
  status: TaskStatus;
  developerId: number | null;
  assignee: { id: number; name: string } | null;
  skills: { id: number; name: string }[];
  createdAt: string;
}

export interface CreateTaskInput {
  title: string;
}
