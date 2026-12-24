import { queryOptions } from '@tanstack/react-query';

import { listDevelopers } from '@/api/developers';
import { listSkills } from '@/api/skills';
import { listTasks } from '@/api/tasks';

export const taskListQuery = queryOptions({
  queryKey: ['tasks'],
  queryFn: ({ signal }) => listTasks(signal),
  retry: false,
});

export const developerListQuery = queryOptions({
  queryKey: ['developers'],
  queryFn: ({ signal }) => listDevelopers(signal),
  retry: false,
});

export const skillListQuery = queryOptions({
  queryKey: ['skills'],
  queryFn: ({ signal }) => listSkills(signal),
  retry: false,
});
