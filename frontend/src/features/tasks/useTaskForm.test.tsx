import { renderHook } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { useTaskForm } from './useTaskForm';

const frontend = { id: 1, name: 'Frontend' };
const backend = { id: 2, name: 'Backend' };
const developers = [
  { id: 1, name: 'Alice', skills: [frontend] },
  { id: 2, name: 'Carol', skills: [frontend, backend] },
];

test('keeps an eligible developer and clears the assignment when the skills change', () => {
  const onSubmit = vi.fn();
  const { result } = renderHook(() => useTaskForm(developers, onSubmit));
  const setFieldValue = vi.spyOn(result.current.form, 'setFieldValue').mockReturnValue(undefined);
  const draft = { title: 'Design', developerId: 1 };

  result.current.onValuesChange({ skills: ['Frontend'] }, { ...draft, skills: ['Frontend'] });
  expect(setFieldValue).not.toHaveBeenCalled();

  const skills = ['Frontend', 'Backend'];
  result.current.onValuesChange({ skills }, { ...draft, skills });
  expect(setFieldValue).toHaveBeenCalledExactlyOnceWith('developerId', undefined);
});

test('trims the title and omits cleared optional fields from the create input', () => {
  const onSubmit = vi.fn();
  const { result } = renderHook(() => useTaskForm(undefined, onSubmit));
  result.current.onFinish({ title: '  Design  ', skills: [], developerId: null });
  expect(onSubmit).toHaveBeenCalledWith({ title: 'Design' });
});
