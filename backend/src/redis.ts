import { Redis, RedisOptions } from 'ioredis';
import { env } from './config/env.js';

const REDIS_URL = process.env.REDIS_URL || env.REDIS_URL || 'redis://localhost:6379';

const redisOptions: RedisOptions = {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
  lazyConnect: true,
  enableOfflineQueue: false,
  retryStrategy(times: number) {
    const delay = Math.min(times * 500, 5000);
    return delay;
  },
  reconnectOnError(err: Error) {
    const targetError = 'READONLY';
    if (err.message.includes(targetError)) {
      return true;
    }
    return false;
  },
};

export const redis = new Redis(REDIS_URL, redisOptions);

let isRedisConnected = false;
let hasLoggedRedisWarning = false;

redis.on('connect', () => {
  console.log('[Redis] Connected successfully.');
  isRedisConnected = true;
  hasLoggedRedisWarning = false;
});

redis.on('ready', () => {
  console.log('[Redis] Ready to accept commands.');
  isRedisConnected = true;
});

redis.on('error', (err: Error) => {
  isRedisConnected = false;
  if (!hasLoggedRedisWarning) {
    console.warn(`[Redis] Notice: Redis not reachable (${err.message}). Application running with in-memory fallbacks.`);
    hasLoggedRedisWarning = true;
  }
});

redis.on('close', () => {
  isRedisConnected = false;
});

export function isRedisAvailable(): boolean {
  return isRedisConnected && redis.status === 'ready';
}

export async function initRedis(): Promise<void> {
  try {
    if (redis.status === 'wait') {
      await redis.connect();
    }
  } catch (err: any) {
    if (!hasLoggedRedisWarning) {
      console.warn(`[Redis] Notice: ${err.message}. Application running with in-memory fallbacks.`);
      hasLoggedRedisWarning = true;
    }
  }
}
