import { useQuery } from '@tanstack/react-query';
import { Alert, App as AntApp, Button, Flex, Spin, Typography } from 'antd';
import { useRef } from 'react';
import { useNavigate } from 'react-router';

import { TaskForm } from '@/features/tasks/components/TaskForm';
import { TaskOptionsAlert } from '@/features/tasks/components/TaskOptionsAlert';
import {
  developerListQuery,
  skillListQuery,
  taskConstraintsQuery,
} from '@/features/tasks/taskQueries';
import { useCreateTask } from '@/features/tasks/useCreateTask';
import { useTaskList } from '@/features/tasks/useTaskList';
import type { ApiError } from '@/types/api';
import type { CreateTaskInput } from '@/types/task';

export function CreateTaskPage() {
  useTaskList({ onlyPending: true });
  const skills = useQuery(skillListQuery);
  const developers = useQuery(developerListQuery);
  const constraints = useQuery(taskConstraintsQuery);
  const navigate = useNavigate();
  const { mutate, isPending, error, reset } = useCreateTask();
  const saving = useRef(false);
  const { message } = AntApp.useApp();

  const errorDetails = error && 'error' in error ? (error as Error & ApiError).error : undefined;
  const apiError = errorDetails ? { error: errorDetails } : undefined;
  const hasMappedDetails = Boolean(apiError?.error.details?.length);

  function handleSubmit(input: CreateTaskInput) {
    // A second submit can arrive before the pending state reaches the button.
    if (saving.current) return;
    saving.current = true;
    mutate(input, {
      onSuccess: () => {
        message.success('Task(s) created successfully');
        void navigate('/tasks');
      },
      onSettled: () => {
        saving.current = false;
      },
    });
  }

  return (
    <Flex vertical gap="middle" style={{ maxWidth: '46rem', marginInline: 'auto' }}>
      <Typography.Title style={{ margin: 0 }}>Create Task(s)</Typography.Title>
      {error && !hasMappedDetails && <Alert type="error" showIcon title={error.message} />}
      <TaskOptionsAlert
        resource="skills"
        error={skills.error}
        retrying={skills.isFetching}
        onRetry={() => void skills.refetch()}
      />
      <TaskOptionsAlert
        resource="developers"
        error={developers.error}
        retrying={developers.isFetching}
        onRetry={() => void developers.refetch()}
      />
      {constraints.isPending && (
        <Alert
          type="info"
          showIcon
          title={
            <Flex align="center" gap="small">
              <Spin size="small" /> Loading task creation limits…
            </Flex>
          }
        />
      )}
      {constraints.error && (
        <Alert
          type="error"
          showIcon
          title={`Task creation limits could not be loaded: ${constraints.error.message}`}
          action={
            <Button
              size="small"
              loading={constraints.isFetching}
              onClick={() => void constraints.refetch()}
            >
              Retry limits
            </Button>
          }
        />
      )}
      {constraints.data && (
        <TaskForm
          constraints={constraints.data}
          skills={skills.data}
          developers={developers.data}
          loadingSkills={skills.isPending}
          loadingDevelopers={developers.isPending}
          onSubmit={handleSubmit}
          isSubmitting={isPending}
          submissionError={apiError}
          onDraftChange={reset}
        />
      )}
    </Flex>
  );
}
