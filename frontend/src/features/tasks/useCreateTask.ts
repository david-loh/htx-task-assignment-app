import { useMutation, useQueryClient } from '@tanstack/react-query';

import { createTask } from '@/api/tasks';
import { taskListQuery } from '@/features/tasks/taskQueries';

export function useCreateTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createTask,
    retry: false,
    onSuccess: async () => {
      // A list read started before the POST may still be in flight if the user navigated back.
      await queryClient.cancelQueries({ queryKey: taskListQuery.queryKey });
      void queryClient.invalidateQueries({ queryKey: taskListQuery.queryKey });
    },
  });
}
