import { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { env } from '../config/env';
import { User } from '../models/User';
import { verifyAccessToken } from '../services/tokenService';
import { logger } from '../utils/logger';

let io: Server | null = null;

export function initSocket(server: HttpServer, origins: string[]) {
  io = new Server(server, { cors: { origin: origins, credentials: true } });

  // The socket joins only its own user room, derived from the verified JWT.
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('unauthorized'));
      const payload = verifyAccessToken(token);
      const user = await User.findById(payload.sub).select('role isActive tokensValidAfter').lean();
      if (!user || !user.isActive) return next(new Error('unauthorized'));
      if (user.tokensValidAfter && (payload.iat ?? 0) * 1000 < user.tokensValidAfter.getTime()) return next(new Error('unauthorized'));
      socket.data.userId = String(user._id);
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
    if (socket.data.role === 'ADMIN') socket.join('admins');
  });
  logger.info(`Socket.IO ready (env=${env.NODE_ENV})`);
  return io;
}

export function emitToUser(userId: unknown, event: string, payload: unknown) {
  io?.to(`user:${String(userId)}`).emit(event, payload);
}
export function emitToAdmins(event: string, payload: unknown) {
  io?.to('admins').emit(event, payload);
}
export function closeSocket() {
  io?.close();
  io = null;
}
