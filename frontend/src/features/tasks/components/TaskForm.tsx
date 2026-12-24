import { Button, Card, Flex, Form, type FormInstance, type FormItemProps, Input } from 'antd';
import { useId } from 'react';

import type { CreateTaskInput } from '@/types/task';

const titleLimit = 500;
const titleRules = [
  { required: true, whitespace: true, message: 'Task title is required' },
  {
    max: titleLimit,
    transform: (value: string) => value.trim(),
    message: `Task title must be ${String(titleLimit)} characters or fewer`,
  },
  {
    validator: (_, value: string) =>
      value.includes('\0')
        ? Promise.reject(new Error('Task title must not contain a null character'))
        : Promise.resolve(),
  },
] satisfies FormItemProps['rules'];

interface TaskFormProps {
  form?: FormInstance<CreateTaskInput>;
  isSubmitting?: boolean;
  onSubmit: (input: CreateTaskInput) => void;
}

export function TaskForm({ isSubmitting = false, onSubmit, ...formProps }: TaskFormProps) {
  const name = useId();

  return (
    <Form<CreateTaskInput>
      {...formProps}
      name={name}
      layout="vertical"
      styles={{ help: { paddingInlineEnd: '12ch' } }}
      onFinish={({ title }) => {
        onSubmit({ title: title.trim() });
      }}
    >
      <Card>
        <Form.Item label="Task title" name="title" validateFirst rules={titleRules}>
          <Input.TextArea
            readOnly={isSubmitting}
            placeholder="Enter a task title"
            autoSize={{ minRows: 3, maxRows: 8 }}
            count={{ show: true, max: titleLimit, strategy: (value) => value.trim().length }}
          />
        </Form.Item>
      </Card>
      <Flex justify="end" style={{ marginTop: 24 }}>
        <Button
          type="primary"
          size="large"
          htmlType="submit"
          disabled={isSubmitting}
          loading={isSubmitting}
        >
          Create
        </Button>
      </Flex>
    </Form>
  );
}
