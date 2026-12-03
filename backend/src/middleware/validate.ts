import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodTypeAny } from 'zod';
import { ApiError } from '../utils/ApiError';

type Target = 'body' | 'query' | 'params';

export const validate =
  (schema: ZodTypeAny, target: Target = 'body') =>
  (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[target]);
    if (!result.success) return next(zodToApiError(result.error));
    // replace with the parsed (stripped, coerced) value
    Object.defineProperty(req, target, { value: result.data, writable: true, configurable: true });
    next();
  };

export function zodToApiError(err: ZodError) {
  const fields: Record<string, string> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  return new ApiError(400, 'Validation failed', 'VALIDATION_ERROR', fields);
}
