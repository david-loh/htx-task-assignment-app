import { NextFunction, Request, Response, Router } from 'express';
import { StatusCodes } from 'http-status-codes';
import { idParamsSchema } from '../schemas/idSchemas.js';
import * as developerService from '../services/developerService.js';

export const developerRouter = Router();

developerRouter.get('/', async (_req: Request, res: Response, _next: NextFunction) => {
  const developers = await developerService.listDevelopers();
  res.status(StatusCodes.OK).json({ data: developers });
});

developerRouter.get('/:id', async (req: Request, res: Response, _next: NextFunction) => {
  const { id } = idParamsSchema.parse(req.params);
  const developer = await developerService.getDeveloper(id);
  res.status(StatusCodes.OK).json({ data: developer });
});
