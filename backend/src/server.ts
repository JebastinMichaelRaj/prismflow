import http from 'http';
import { allowedOrigins, createApp } from './app';
import { connectDB } from './config/db';
import { env } from './config/env';
import { initSocket } from './sockets/io';
import { logger } from './utils/logger';
import { bootstrapReferenceData } from './services/bootstrap';
import { startDeadlineWatcher } from './services/deadlineWatcher';

async function main() {
  await connectDB();
  await bootstrapReferenceData();
  const app = createApp();
  const server = http.createServer(app);
  initSocket(server, allowedOrigins());
  const timer = startDeadlineWatcher();
  server.listen(env.PORT, () => logger.info(`PrismFlow API listening on :${env.PORT}`));
  const stop = () => {
    clearInterval(timer);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((e) => {
  logger.error('Fatal startup error', { message: (e as Error).message });
  process.exit(1);
});
