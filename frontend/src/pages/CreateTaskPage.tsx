import { Alert, App, Form, Typography } from 'antd';
import { useRef } from 'react';

import { TaskForm } from '@/features/tasks/components/TaskForm';
import { useCreateTask } from '@/features/tasks/useCreateTask';
import type { CreateTaskInput } from '@/types/task';

export function CreateTaskPage() {
  const [form] = Form.useForm<CreateTaskInput>();
  const { message } = App.useApp();
  const { mutate, isPending, error } = useCreateTask();
  const saving = useRef(false);

  function handleSubmit(input: CreateTaskInput) {
    // A second submit can arrive before the pending state reaches the button.
    if (saving.current) return;
    saving.current = true;
    mutate(input, {
      onSuccess: () => {
        form.setFieldValue('title', '');
        form.focusField('title');
        void message.success('Task created successfully');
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
