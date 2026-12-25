import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { updateTask } from '@/api/tasks';
import { taskListQuery } from '@/features/tasks/taskQueries';
import type { Task, UpdateTaskInput } from '@/types/task';

interface TaskEdit {
  pending: boolean;
  error?: string;
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  const saving = useRef(new Set<number>());
  const [edits, setEdits] = useState<Partial<Record<number, TaskEdit>>>({});

  const { mutateAsync } = useMutation({
    mutationFn: ({ id, input }: { id: number; input: UpdateTaskInput }) => updateTask(id, input),
    retry: false,
    onSuccess: async (savedTask) => {
      await queryClient.cancelQueries({ queryKey: taskListQuery.queryKey });
      queryClient.setQueryData(taskListQuery.queryKey, (tasks) =>
        tasks?.map((task) => replaceTask(task, savedTask))
      );
    },
  });

  async function save(id: number, input: UpdateTaskInput) {
    if (saving.current.has(id)) return;
    saving.current.add(id);
    setEdits((current) => ({ ...current, [id]: { pending: true } }));
    try {
      await mutateAsync({ id, input });
      setEdits(({ [id]: _saved, ...current }) => current);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to update task';
      setEdits((current) => ({ ...current, [id]: { pending: false, error: message } }));
    } finally {
      saving.current.delete(id);
    }
  }

  return { edits, save };
}

function replaceTask(task: Task, savedTask: Task): Task {
  if (task.id === savedTask.id) {
    // PATCH only edits status and assignment. A poll may already have newer skills.
    return {
      ...task,
      status: savedTask.status,
      developerId: savedTask.developerId,
      assignee: savedTask.assignee,
    };
  }
  if (!task.subtasks?.length) return task;
  return { ...task, subtasks: task.subtasks.map((child) => replaceTask(child, savedTask)) };
}
