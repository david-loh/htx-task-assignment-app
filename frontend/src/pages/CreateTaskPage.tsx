import { useQuery } from '@tanstack/react-query';
import { Alert, Flex, Typography } from 'antd';
import { useRef } from 'react';
import { useNavigate } from 'react-router';

import { TaskCatalogAlert } from '@/features/tasks/components/TaskCatalogAlert';
import { TaskForm } from '@/features/tasks/components/TaskForm';
import { developerListQuery, skillListQuery } from '@/features/tasks/taskQueries';
import { useCreateTask } from '@/features/tasks/useCreateTask';
import type { CreateTaskInput } from '@/types/task';

export function CreateTaskPage() {
  const skills = useQuery(skillListQuery);
  const developers = useQuery(developerListQuery);
  const navigate = useNavigate();
  const { mutate, isPending, error } = useCreateTask();
  const saving = useRef(false);

  function handleSubmit(input: CreateTaskInput) {
    // A second submit can arrive before the pending state reaches the button.
    if (saving.current) return;
    saving.current = true;
    mutate(input, {
      onSuccess: () => {
        void navigate('/tasks');
      },
      onSettled: () => {
        saving.current = false;
      },
    });
  }

  return (
    <Flex vertical gap="middle" style={{ maxWidth: '46rem', marginInline: 'auto' }}>
      <Typography.Title style={{ margin: 0 }}>Create Task</Typography.Title>
      {error && <Alert type="error" showIcon title={error.message} />}
      <TaskCatalogAlert
        catalog="skills"
        error={skills.error}
        retrying={skills.isFetching}
        onRetry={() => void skills.refetch()}
      />
      <TaskCatalogAlert
        catalog="developers"
        error={developers.error}
        retrying={developers.isFetching}
        onRetry={() => void developers.refetch()}
      />
      <TaskForm
        skills={skills.data}
        developers={developers.data}
        loadingSkills={skills.isPending}
        loadingDevelopers={developers.isPending}
        onSubmit={handleSubmit}
        isSubmitting={isPending}
      />
    </Flex>
  );
}
