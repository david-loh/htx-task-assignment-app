import { NextFunction, Request, Response, Router } from 'express';
import { StatusCodes } from 'http-status-codes';
import { idParamsSchema } from '../schemas/idSchemas.js';
import { createTaskBodySchema, updateTaskBodySchema } from '../schemas/taskSchemas.js';
import * as taskService from '../services/taskService.js';

export const taskRouter = Router();

taskRouter.get('/', async (_req: Request, res: Response, _next: NextFunction) => {
  const tasks = await taskService.listTasks();
  res.status(StatusCodes.OK).json({ data: tasks });
});

taskRouter.get('/:id', async (req: Request, res: Response, _next: NextFunction) => {
  const { id } = idParamsSchema.parse(req.params);
  const task = await taskService.getTask(id);
  res.status(StatusCodes.OK).json({ data: task });
});

taskRouter.post('/', async (req: Request, res: Response, _next: NextFunction) => {
  const input = createTaskBodySchema.parse(req.body);
  const task = await taskService.createTask(input);
  res.status(StatusCodes.CREATED).json({ data: task });
});

taskRouter.patch('/:id', async (req: Request, res: Response, _next: NextFunction) => {
  const { id } = idParamsSchema.parse(req.params);
  const input = updateTaskBodySchema.parse(req.body);
  const task = await taskService.updateTask(id, input);
  res.status(StatusCodes.OK).json({ data: task });
});
