import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createTask } from '@/api/tasks';
import { taskListQuery } from '@/features/tasks/taskQueries';

export function useCreateTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createTask,
    retry: false,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskListQuery.queryKey }),
  });
}
