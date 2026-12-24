import { NextFunction, Request, Response, Router } from 'express';
import { StatusCodes } from 'http-status-codes';
import { idParamsSchema } from '../schemas/idSchemas.js';
import * as skillService from '../services/skillService.js';

export const skillRouter = Router();

skillRouter.get('/', async (_req: Request, res: Response, _next: NextFunction) => {
  const skills = await skillService.listSkills();
  res.status(StatusCodes.OK).json({ data: skills });
});

skillRouter.get('/:id', async (req: Request, res: Response, _next: NextFunction) => {
  const { id } = idParamsSchema.parse(req.params);
  const skill = await skillService.getSkill(id);
  res.status(StatusCodes.OK).json({ data: skill });
});
