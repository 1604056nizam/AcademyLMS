import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { env } from '../config/env';
import { verifyAccessToken } from '../middleware/auth';
import { User, IUser } from '../models/User';
import { Message } from '../models/Message';

let ioInstance: SocketIOServer | null = null;
const onlineSockets = new Map<string, Set<string>>();

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function isUserOnline(userId: string): boolean {
  const set = onlineSockets.get(userId);
  return Boolean(set && set.size > 0);
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  if (!ioInstance) return;
  ioInstance.to(`user:${userId}`).emit(event, payload);
}

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      credentials: true,
    },
  });

  io.use(async (socket: Socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const token =
        (typeof socket.handshake.auth?.token === 'string' && socket.handshake.auth.token) ||
        cookies.accessToken;

      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = verifyAccessToken(token);
      const user = await User.findById(payload.sub);
      if (!user || user.status !== 'active') {
        return next(new Error('Account inactive'));
      }

      (socket as Socket & { user: IUser }).user = user;
      next();
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = (socket as Socket & { user: IUser }).user;
    const userId = user._id.toString();

    socket.join(`user:${userId}`);
    if (!onlineSockets.has(userId)) {
      onlineSockets.set(userId, new Set());
    }
    onlineSockets.get(userId)!.add(socket.id);

    io.emit('presence:update', { userId, online: true });

    socket.on('chat:typing', (data: { recipientId?: string; conversationId?: string; isTyping?: boolean }) => {
      if (!data?.recipientId || !data?.conversationId) return;
      emitToUser(data.recipientId, 'chat:typing', {
        conversationId: data.conversationId,
        userId,
        isTyping: Boolean(data.isTyping),
      });
    });

    socket.on('chat:mark_read', async (data: { conversationId?: string }) => {
      if (!data?.conversationId) return;
      try {
        await Message.updateMany(
          {
            conversationId: data.conversationId,
            recipientId: user._id,
            readAt: { $exists: false },
          },
          { $set: { readAt: new Date() } }
        );
      } catch {
        // Ignore invalid ObjectId on socket event
      }
    });

    socket.on('disconnect', async () => {
      const set = onlineSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineSockets.delete(userId);
          io.emit('presence:update', { userId, online: false });
          await User.findByIdAndUpdate(userId, { lastSeenAt: new Date() }).catch(() => {});
        }
      }
    });
  });

  ioInstance = io;
  return io;
}
