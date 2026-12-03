import mongoose from 'mongoose';
import { env } from './env';
import { logger } from '../utils/logger';

mongoose.set('strictQuery', true);

export async function connectDB(uri = env.MONGODB_URI) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
  logger.info('MongoDB connected');
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}

/**
 * Runs `fn` in a MongoDB transaction when USE_TRANSACTIONS is on, so a ticket update and its
 * audit record are saved atomically. Falls back to a plain call on a standalone mongod.
 * `session` is undefined in the fallback; every query helper accepts an optional session.
 */
export async function withTransaction<T>(fn: (session?: mongoose.ClientSession) => Promise<T>): Promise<T> {
  if (!env.USE_TRANSACTIONS) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
