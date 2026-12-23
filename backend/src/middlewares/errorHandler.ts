import type { NextFunction, Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';

export class HttpError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new HttpError(StatusCodes.NOT_FOUND, `Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(StatusCodes.BAD_REQUEST).json({
      error: {
        message: {
          details: err.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
      },
    });
    return;
  }

  if (err instanceof HttpError) {
    if (err.statusCode >= StatusCodes.INTERNAL_SERVER_ERROR) {
      logger.error({ err, path: req.originalUrl }, err.message);
    } else {
      logger.warn({ statusCode: err.statusCode, path: req.originalUrl }, err.message);
    }

    res.status(err.statusCode).json({
      error: {
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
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
