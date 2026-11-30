import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { HTTP_STATUS } from '../constants/index.js';
import { AppError } from '../utils/AppError.js';
import type { ApiErrorResponse } from '../types/api.js';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  let statusCode: number = HTTP_STATUS.INTERNAL_SERVER_ERROR;
  let message = 'Internal server error';
  let errors: unknown;

  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors;
  } else if (err instanceof ZodError) {
    statusCode = HTTP_STATUS.BAD_REQUEST;
    message = 'Validation failed';
    errors = err.flatten();
  } else if (err instanceof Error) {
    message = err.message;
  }

  if (env.NODE_ENV === 'production' && statusCode >= 500) {
    message = 'Internal server error';
    errors = undefined;
  }

  if (env.NODE_ENV !== 'production') {
    console.error('[error]', err);
  }

  const payload: ApiErrorResponse = {
    success: false,
    message,
    ...(errors !== undefined ? { errors } : {}),
  };

  res.status(statusCode).json(payload);
}
