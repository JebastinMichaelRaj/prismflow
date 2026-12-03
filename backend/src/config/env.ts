import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined ? def : ['1', 'true', 'yes'].includes(v.toLowerCase())));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().optional(),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/prismflow?replicaSet=rs0'),
  USE_TRANSACTIONS: bool(true),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-only-access-secret-change-me-please'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-only-refresh-secret-change-me-please'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(7),
  BCRYPT_ROUNDS: z.coerce.number().min(4).max(15).default(12),
  COOKIE_SECURE: bool(false),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  PASSWORD_RESET_TTL_MIN: z.coerce.number().default(30),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().default(5),
  MAX_FILES_PER_REQUEST: z.coerce.number().default(5),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().default(20),
  AUTH_RATE_LIMIT_WINDOW_MIN: z.coerce.number().default(15),
  WRITE_RATE_LIMIT_MAX: z.coerce.number().default(300),
  WRITE_RATE_LIMIT_WINDOW_MIN: z.coerce.number().default(5),
  SEED_PASSWORD: z.string().min(10, 'SEED_PASSWORD is too short — quote values containing # in .env files: SEED_PASSWORD="PrismFlow#2026"').default('PrismFlow#2026'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

if (env.NODE_ENV === 'production') {
  const weak = (s: string) => s.startsWith('dev-only') || s.startsWith('change-me');
  if (weak(env.JWT_ACCESS_SECRET) || weak(env.JWT_REFRESH_SECRET)) {
    console.error('Refusing to start in production with default JWT secrets.');
    process.exit(1);
  }
}

export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
