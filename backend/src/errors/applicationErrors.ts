import type { StatusConflict } from '../domain/taskHierarchy.js';

export class NotFoundError extends Error {
  readonly name = 'NotFoundError';
  constructor(
    message: string,
    readonly path?: string
  ) {
    super(message);
  }
}

export class InvalidInputError extends Error {
  readonly name = 'InvalidInputError';
  constructor(
    message: string,
    readonly path?: string
  ) {
    super(message);
  }
}

export class TaskStatusConflictError extends Error {
  readonly name = 'TaskStatusConflictError';
  constructor(readonly code: StatusConflict) {
    super(
      code === 'INCOMPLETE_SUBTASKS'
        ? 'Complete all subtasks before marking this task Done'
        : 'Reopen the parent task before reopening this task'
    );
  }
}
