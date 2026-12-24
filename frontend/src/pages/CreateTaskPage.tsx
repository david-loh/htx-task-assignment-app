import { Alert, Form, Typography } from 'antd';
import { useRef } from 'react';
import { useNavigate } from 'react-router';

import { TaskForm } from '@/features/tasks/components/TaskForm';
import { useCreateTask } from '@/features/tasks/useCreateTask';
import type { CreateTaskInput } from '@/types/task';

export function CreateTaskPage() {
  const [form] = Form.useForm<CreateTaskInput>();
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
    <div style={{ maxWidth: '46rem', marginInline: 'auto' }}>
      <Typography.Title>Create Task</Typography.Title>
      {error && <Alert type="error" showIcon title={error.message} style={{ marginBottom: 16 }} />}
      <TaskForm form={form} onSubmit={handleSubmit} isSubmitting={isPending} />
    </div>
  );
}
