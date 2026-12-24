import type { HttpHandler } from 'msw';

import { taskHandlers } from './handlers/tasks';

export const handlers: HttpHandler[] = [...taskHandlers];
