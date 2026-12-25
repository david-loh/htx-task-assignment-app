import type { FormItemProps } from 'antd';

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
