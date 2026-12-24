import type { Skill } from '@/types/task';

export interface Developer {
  id: number;
  name: string;
  skills: Skill[];
}
