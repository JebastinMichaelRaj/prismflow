import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { ZodError } from 'zod';
import { isProd } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { logger } from '../utils/logger';
import { zodToApiError } from './validate';

export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let e: ApiError;
  if (err instanceof ApiError) e = err;
  else if (err instanceof ZodError) e = zodToApiError(err);
  else if (err instanceof multer.MulterError) e = ApiError.badRequest(`Upload error: ${err.message}`);
  else if (err instanceof mongoose.Error.ValidationError) {
    const fields: Record<string, string> = {};
    for (const [k, v] of Object.entries(err.errors)) fields[k] = v.message;
    e = new ApiError(400, 'Validation failed', 'VALIDATION_ERROR', fields);
  } else if (err instanceof mongoose.Error.CastError) e = ApiError.badRequest(`Invalid ${err.path}`);
  else if ((err as any)?.code === 11000) e = ApiError.conflict('A record with that value already exists');
  else if ((err as any)?.type === 'entity.parse.failed') e = ApiError.badRequest('Malformed JSON body');
  else {
    logger.error('Unhandled error', { path: req.path, message: (err as Error)?.message, stack: (err as Error)?.stack });
    e = new ApiError(500, isProd ? 'Internal server error' : (err as Error)?.message || 'Internal server error', 'INTERNAL');
  }
  res.status(e.status).json({
    success: false,
    error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) },
  });
}
