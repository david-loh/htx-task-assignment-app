import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { skillListQuery, taskListQuery } from './taskQueries';
import type { Task } from '@/types/task';

function hasPendingSkills(tasks: Task[] = []): boolean {
  return tasks.some(
    (task) =>
      task.skillGenerationStatus === 'pending' ||
      task.skillGenerationStatus === 'processing' ||
      hasPendingSkills(task.subtasks)
  );
}

export function useTaskList({ onlyPending = false } = {}) {
  const client = useQueryClient();
  const tasks = useQuery({
    ...taskListQuery,
    // On the creation page only follow generation already observed in the list.
    enabled: (query) => !onlyPending || hasPendingSkills(query.state.data),
    refetchInterval: (query) => (hasPendingSkills(query.state.data) ? 3000 : false),
  });
  // The draft already fetches skills on mount. Refresh only when a poll changes the tree.
  const { data, isFetchedAfterMount } = tasks;
  useEffect(() => {
    if (onlyPending && isFetchedAfterMount) {
      void client.invalidateQueries({ queryKey: skillListQuery.queryKey });
    }
  }, [client, onlyPending, data, isFetchedAfterMount]);
  return tasks;
}
