import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redis, isRedisAvailable } from '../redis.js';

function createRedisStore(prefix: string) {
  const store = new RedisStore({
    sendCommand: (...args: string[]) => {
      if (!isRedisAvailable()) {
        return Promise.reject(new Error('Redis is not connected'));
      }
      return redis.call(args[0], ...args.slice(1)) as Promise<any>;
    },
    prefix,
  });

  if (store.incrementScriptSha && typeof (store.incrementScriptSha as any).catch === 'function') {
    (store.incrementScriptSha as any).catch(() => {});
  }
  if (store.getScriptSha && typeof (store.getScriptSha as any).catch === 'function') {
    (store.getScriptSha as any).catch(() => {});
  }

  return store;
}

export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Juda ko'p so'rov yuborildi. Iltimos, 15 daqiqadan so'ng qayta urinib ko'ring.",
  },
  store: createRedisStore('rl:gen:'),
  passOnStoreError: true,
});

export const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Juda ko'p urinish. Iltimos, 1 daqiqadan so'ng qayta urinib ko'ring.",
  },
  store: createRedisStore('rl:auth:'),
  passOnStoreError: true,
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Juda ko'p AI so'rovi. Iltimos, 1 daqiqadan so'ng urinib ko'ring.",
  },
  store: createRedisStore('rl:ai:'),
  passOnStoreError: true,
});

export const supportTicketLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: (req: any) => (req.user?.userId ? 3 : 5),
  keyGenerator: (req: any) => {
    if (req.user?.userId) {
      return `user_${req.user.userId}`;
    }
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
    return `ip_${ip}`;
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many support requests. Please try again in 1 hour.',
  },
  store: createRedisStore('rl:support:'),
  passOnStoreError: true,
});
