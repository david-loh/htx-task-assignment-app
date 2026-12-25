import type { NextFunction, Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import {
  InvalidInputError,
  NotFoundError,
  TaskStatusConflictError,
} from '../errors/applicationErrors.js';

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof SyntaxError && 'type' in err && err.type === 'entity.parse.failed') {
    res.status(StatusCodes.BAD_REQUEST).json({ error: { message: 'Invalid JSON' } });
    return;
  }

  if (err instanceof Error && 'type' in err && err.type === 'entity.too.large') {
    res.status(StatusCodes.REQUEST_TOO_LONG).json({ error: { message: 'Request body too large' } });
    return;
  }

  if (
    err instanceof Error &&
    'type' in err &&
    (err.type === 'charset.unsupported' || err.type === 'encoding.unsupported')
  ) {
    res
      .status(StatusCodes.UNSUPPORTED_MEDIA_TYPE)
      .json({ error: { message: 'Unsupported request encoding' } });
    return;
  }

  if (err instanceof URIError && 'status' in err && err.status === StatusCodes.BAD_REQUEST) {
    res.status(StatusCodes.BAD_REQUEST).json({ error: { message: 'Invalid request path' } });
    return;
  }

  if (err instanceof ZodError) {
    res.status(StatusCodes.BAD_REQUEST).json({
      error: {
        message: 'Validation failed',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (err instanceof TaskStatusConflictError) {
    res.status(StatusCodes.CONFLICT).json({ error: { code: err.code, message: err.message } });
    return;
  }

  if (err instanceof NotFoundError || err instanceof InvalidInputError) {
    const statusCode =
      err instanceof NotFoundError ? StatusCodes.NOT_FOUND : StatusCodes.BAD_REQUEST;
    logger.warn({ statusCode, path: req.originalUrl }, err.message);
    res.status(statusCode).json({
      error: {
        message: err.message,
        ...(err.path ? { details: [{ path: err.path, message: err.message }] } : {}),
      },
    });
    return;
  }

  logger.error({ err, path: req.originalUrl }, 'Unhandled server error');
  res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
    error: {
      message: 'Internal server error',
    },
  });
}
