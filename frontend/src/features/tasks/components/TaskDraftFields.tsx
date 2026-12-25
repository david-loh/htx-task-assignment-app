import { Col, Form, Input, Row, Select } from 'antd';

import { getEligibleDevelopers } from '@/features/tasks/taskFormUtils';
import { titleLimit, titleRules } from '@/features/tasks/useTaskForm';
import type { Developer } from '@/types/developer';
import { TASK_STATUSES, type Skill, type TaskStatus } from '@/types/task';

interface TaskDraftFieldsProps {
  prefix: readonly ['nodes', string];
  skills?: readonly Skill[] | undefined;
  developers?: readonly Developer[] | undefined;
  loadingSkills: boolean;
  loadingDevelopers: boolean;
  isSubmitting: boolean;
  requiredSkills: readonly string[];
  status: TaskStatus | undefined;
  hasIncompleteChildren: boolean;
}

export function TaskDraftFields({
  prefix,
  skills,
  developers,
  loadingSkills,
  loadingDevelopers,
  isSubmitting,
  requiredSkills,
  status,
  hasIncompleteChildren,
}: TaskDraftFieldsProps) {
  const eligibleDevelopers = getEligibleDevelopers(developers, requiredSkills);
  return (
    <>
      <Form.Item label="Title" name={[...prefix, 'title']} validateFirst rules={titleRules}>
        <Input.TextArea
          readOnly={isSubmitting}
          aria-label="Task title"
          placeholder="Enter a task title"
          autoSize={{ minRows: 3, maxRows: 8 }}
          count={{ show: true, max: titleLimit, strategy: (value) => value.trim().length }}
        />
      </Form.Item>
      <Form.Item
        label="Skills"
        name={[...prefix, 'skills']}
        extra="Leave blank to identify skills automatically after saving."
      >
        <Select<string[]>
          aria-label="Skills"
          allowClear
          mode="multiple"
          virtual={false}
          loading={loadingSkills}
          disabled={isSubmitting || skills === undefined}
          placeholder="Select required skills"
          options={(skills ?? []).map(({ name: skillName }) => ({
            value: skillName,
            label: skillName,
          }))}
        />
      </Form.Item>
      <Row gutter={16}>
        <Col xs={24} sm={12}>
          <Form.Item
            label="Developer"
            name={[...prefix, 'developerId']}
            extra={
              requiredSkills.length === 0 ? 'Select skills to assign a developer now.' : undefined
            }
          >
            <Select<number>
              aria-label="Developer"
              allowClear
              virtual={false}
              loading={loadingDevelopers}
              disabled={isSubmitting || developers === undefined || requiredSkills.length === 0}
              placeholder="Unassigned"
              notFoundContent="No eligible developers"
              options={eligibleDevelopers.map(({ id, name: developerName }) => ({
                value: id,
                label: developerName,
              }))}
            />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item
            label="Status"
            name={[...prefix, 'status']}
            extra={hasIncompleteChildren ? 'Complete all subtasks first.' : undefined}
            rules={[
              {
                validator: (_, value: TaskStatus | undefined) =>
                  value === 'Done' && hasIncompleteChildren
                    ? Promise.reject(new Error('Complete all subtasks before Done'))
                    : Promise.resolve(),
              },
            ]}
          >
            <Select<TaskStatus>
              aria-label="Status"
              allowClear
              virtual={false}
              disabled={isSubmitting}
              placeholder="To-do"
              options={TASK_STATUSES.map((value) => ({
                value,
                label: value,
                disabled: value === 'Done' && hasIncompleteChildren && status !== 'Done',
              }))}
            />
          </Form.Item>
        </Col>
      </Row>
    </>
  );
}
