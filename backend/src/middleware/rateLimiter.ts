import rateLimit, { MemoryStore, Store, Options, ClientRateLimitInfo } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redis, isRedisAvailable } from '../redis.js';

class ResilientStore implements Store {
  private redisStore: RedisStore;
  private memoryStore: MemoryStore;
  localKeys?: boolean;
  prefix?: string;

  constructor(prefix: string) {
    this.prefix = prefix;
    this.memoryStore = new MemoryStore();
    this.redisStore = new RedisStore({
      sendCommand: (...args: string[]) => {
        return redis.call(args[0], ...args.slice(1)) as Promise<any>;
      },
      prefix,
    });

    if (this.redisStore.incrementScriptSha && typeof (this.redisStore.incrementScriptSha as any).catch === 'function') {
      (this.redisStore.incrementScriptSha as any).catch(() => {});
    }
    if (this.redisStore.getScriptSha && typeof (this.redisStore.getScriptSha as any).catch === 'function') {
      (this.redisStore.getScriptSha as any).catch(() => {});
    }
  }

  init(options: Options) {
    this.memoryStore.init(options);
    if (typeof this.redisStore.init === 'function') {
      this.redisStore.init(options);
    }
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    if (isRedisAvailable()) {
      try {
        return await this.redisStore.increment(key);
      } catch {
        return this.memoryStore.increment(key);
      }
    }
    return this.memoryStore.increment(key);
  }

  async decrement(key: string): Promise<void> {
    if (isRedisAvailable()) {
      try {
        return await this.redisStore.decrement(key);
      } catch {
        return this.memoryStore.decrement(key);
      }
    }
    return this.memoryStore.decrement(key);
  }

  async resetKey(key: string): Promise<void> {
    if (isRedisAvailable()) {
      try {
        await this.redisStore.resetKey(key);
      } catch {}
    }
    return this.memoryStore.resetKey(key);
  }

  async resetAll(): Promise<void> {
    if (isRedisAvailable() && typeof (this.redisStore as any).resetAll === 'function') {
      try {
        await (this.redisStore as any).resetAll();
      } catch {}
    }
    return this.memoryStore.resetAll();
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    if (isRedisAvailable() && typeof (this.redisStore as any).get === 'function') {
      try {
        return await (this.redisStore as any).get(key);
      } catch {
        return this.memoryStore.get(key);
      }
    }
    return this.memoryStore.get(key);
  }

  shutdown() {
    this.memoryStore.shutdown();
    if (typeof (this.redisStore as any).shutdown === 'function') {
      (this.redisStore as any).shutdown();
    }
  }
}

function createRateLimitStore(prefix: string): Store {
  return new ResilientStore(prefix);
}

export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Juda ko'p so'rov yuborildi. Iltimos, 15 daqiqadan so'ng qayta urinib ko'ring.",
  },
  store: createRateLimitStore('rl:gen:'),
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
  store: createRateLimitStore('rl:auth:'),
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
  store: createRateLimitStore('rl:ai:'),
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
  store: createRateLimitStore('rl:support:'),
  passOnStoreError: true,
});
