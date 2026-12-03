import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFound } from './middleware/errorHandler';
import { writeLimiter } from './middleware/rateLimit';
import routes from './routes';

export function allowedOrigins() {
  return (env.CORS_ORIGINS ?? env.CLIENT_URL).split(',').map((s) => s.trim()).filter(Boolean);
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cors({ origin: allowedOrigins(), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', time: new Date().toISOString() } }));
  app.use('/api', writeLimiter, routes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
