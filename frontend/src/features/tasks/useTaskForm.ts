import { Form, type FormItemProps } from 'antd';

import type { Developer } from '@/types/developer';
import type { CreateTaskInput } from '@/types/task';

export const titleLimit = 500;
export const titleRules = [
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

function getEligibleDevelopers(
  developers: readonly Developer[] | undefined,
  requiredSkills: readonly string[]
) {
  return (developers ?? []).filter((developer) =>
    requiredSkills.every((name) => developer.skills.some((skill) => skill.name === name))
  );
}

export function useTaskForm(
  developers: readonly Developer[] | undefined,
  onSubmit: (input: CreateTaskInput) => void
) {
  const [form] = Form.useForm<CreateTaskInput>();
  const requiredSkills = Form.useWatch('skills', form) ?? [];
  const developerOptions = getEligibleDevelopers(developers, requiredSkills).map(
    ({ id, name }) => ({
      value: id,
      label: name,
    })
  );

  function onValuesChange(changed: Partial<CreateTaskInput>, values: CreateTaskInput) {
    if (
      changed.skills !== undefined &&
      values.developerId != null &&
      !getEligibleDevelopers(developers, changed.skills).some(({ id }) => id === values.developerId)
    ) {
      form.setFieldValue('developerId', undefined);
    }
  }

  function onFinish({ title, skills, developerId, status }: CreateTaskInput) {
    onSubmit({
      title: title.trim(),
      ...(skills?.length ? { skills } : {}),
      ...(developerId != null ? { developerId } : {}),
      ...(status !== undefined ? { status } : {}),
    });
  }

  return { form, developerOptions, onValuesChange, onFinish };
}
