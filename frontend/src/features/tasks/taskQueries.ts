import { queryOptions } from '@tanstack/react-query';

import { listDevelopers } from '@/api/developers';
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
