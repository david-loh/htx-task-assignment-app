import { Button, Card, Col, Flex, Form, Input, Row, Select } from 'antd';
import { useId } from 'react';

import { titleLimit, titleRules, useTaskForm } from '@/features/tasks/useTaskForm';
import type { Developer } from '@/types/developer';
import { TASK_STATUSES, type CreateTaskInput, type Skill, type TaskStatus } from '@/types/task';

const statusOptions = TASK_STATUSES.map((value) => ({ value, label: value }));

interface TaskFormProps {
  skills?: readonly Skill[] | undefined;
  developers?: readonly Developer[] | undefined;
  loadingSkills?: boolean;
  loadingDevelopers?: boolean;
  isSubmitting?: boolean;
  onSubmit: (input: CreateTaskInput) => void;
}

export function TaskForm({
  skills,
  developers,
  loadingSkills = false,
  loadingDevelopers = false,
  isSubmitting = false,
  onSubmit,
}: TaskFormProps) {
  const name = useId();
  const { form, developerOptions, onValuesChange, onFinish } = useTaskForm(developers, onSubmit);

  return (
    <Form<CreateTaskInput>
      form={form}
      name={name}
      layout="vertical"
      requiredMark
      styles={{ help: { paddingInlineEnd: '12ch' } }}
      onValuesChange={onValuesChange}
      onFinish={onFinish}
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
        <Form.Item label="Skills" name="skills">
          <Select<string[]>
            aria-label="Skills"
            allowClear
            mode="multiple"
            virtual={false}
            loading={loadingSkills}
            disabled={isSubmitting || skills === undefined}
            placeholder="Select required skills"
            options={(skills ?? []).map(({ name }) => ({ value: name, label: name }))}
          />
        </Form.Item>
        <Row gutter={16}>
          <Col xs={24} sm={12}>
            <Form.Item label="Developer" name="developerId">
              <Select<number>
                aria-label="Developer"
                allowClear
                virtual={false}
                loading={loadingDevelopers}
                disabled={isSubmitting || developers === undefined}
                placeholder="Unassigned"
                notFoundContent="No eligible developers"
                options={developerOptions}
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item label="Status" name="status">
              <Select<TaskStatus>
                aria-label="Status"
                allowClear
                virtual={false}
                disabled={isSubmitting}
                placeholder="To-do"
                options={statusOptions}
              />
            </Form.Item>
          </Col>
        </Row>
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
