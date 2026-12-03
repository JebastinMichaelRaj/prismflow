import { rateLimit } from 'express-rate-limit';
import { env, isTest } from '../config/env';

const handler = (msg: string) => ({
  success: false,
  error: { code: 'RATE_LIMITED', message: msg },
});

/** Strict limiter for authentication endpoints (brute-force protection). */
export const authLimiter = rateLimit({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MIN * 60_000,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => isTest && !process.env.TEST_RATE_LIMIT,
  message: handler('Too many authentication attempts. Try again later.'),
});

/** Limiter applied to every write (non-GET) request on the API. */
export const writeLimiter = rateLimit({
  windowMs: env.WRITE_RATE_LIMIT_WINDOW_MIN * 60_000,
  limit: env.WRITE_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => req.method === 'GET' || req.method === 'OPTIONS' || (isTest && !process.env.TEST_RATE_LIMIT),
  message: handler('Too many write requests. Slow down and try again shortly.'),
});
