// backend/src/services/ai/aiCache.ts
import crypto from 'crypto';
import { env } from '../../config/env.js';
import { redis, isRedisAvailable } from '../../redis.js';

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface PromptCacheKeyInput {
  prompt: string;
  systemInstruction?: string;
  responseMimeType?: string;
}

export interface AICacheOptions {
  defaultTtlSeconds?: number;
  maxMemoryItems?: number;
  redisAvailableFn?: () => boolean;
}

/**
 * Normalizes prompt text so semantically identical prompts with differing
 * whitespace or line endings produce the same cache key.
 */
export function normalizePrompt(text: string): string {
  return text.replace(/\r\n/g, '\n').trim().replace(/\s+/g, ' ');
}

/**
 * Builds a deterministic SHA-256 cache key from normalized prompt parameters.
 * Intentionally excludes userId so identical prompts share cache entries.
 */
export function buildPromptCacheKey(input: PromptCacheKeyInput): string {
  const normalizedPayload = JSON.stringify({
    prompt: normalizePrompt(input.prompt),
    systemInstruction: input.systemInstruction ? normalizePrompt(input.systemInstruction) : '',
    responseMimeType: input.responseMimeType || 'application/json',
  });
  const hash = crypto.createHash('sha256').update(normalizedPayload).digest('hex');
  return `ai:cache:prompt:v1:${hash}`;
}

export class AICache {
  private readonly memoryCache = new Map<string, CacheEntry<unknown>>();
  private readonly defaultTtlSeconds: number;
  private readonly maxMemoryItems: number;
  private readonly redisAvailableFn: () => boolean;
  private readonly cleanupTimer: NodeJS.Timeout;

  constructor(options: AICacheOptions = {}) {
    this.defaultTtlSeconds = options.defaultTtlSeconds ?? env.AI_CACHE_TTL_SECONDS;
    this.maxMemoryItems = options.maxMemoryItems ?? 1000;
    this.redisAvailableFn = options.redisAvailableFn ?? isRedisAvailable;

    this.cleanupTimer = setInterval(() => this.pruneExpired(), 15 * 60 * 1000);
    this.cleanupTimer.unref();
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.memoryCache.entries()) {
      if (entry.expiresAt <= now) {
        this.memoryCache.delete(key);
      }
    }

    if (this.memoryCache.size > this.maxMemoryItems) {
      const overflow = this.memoryCache.size - this.maxMemoryItems;
      const keysToDelete = Array.from(this.memoryCache.keys()).slice(0, Math.max(overflow, 100));
      for (const key of keysToDelete) {
        this.memoryCache.delete(key);
      }
    }
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    const now = Date.now();
    const memEntry = this.memoryCache.get(key);
    if (memEntry) {
      if (memEntry.expiresAt > now) {
        return memEntry.value as T;
      }
      this.memoryCache.delete(key);
    }

    if (this.redisAvailableFn()) {
      try {
        const raw = await redis.get(key);
        if (raw) {
          const parsed = JSON.parse(raw) as T;
          this.memoryCache.set(key, {
            value: parsed,
            expiresAt: now + Math.min(this.defaultTtlSeconds, 300) * 1000,
          });
          return parsed;
        }
      } catch {
        // Fallback silently to in-memory cache miss
      }
    }

    return null;
  }

  async set<T = unknown>(key: string, value: T, ttlSeconds = this.defaultTtlSeconds): Promise<void> {
    const effectiveTtl = ttlSeconds > 0 ? ttlSeconds : this.defaultTtlSeconds;
    this.pruneExpired();
    this.memoryCache.set(key, {
      value,
      expiresAt: Date.now() + effectiveTtl * 1000,
    });

    if (this.redisAvailableFn()) {
      try {
        await redis.setex(key, effectiveTtl, JSON.stringify(value));
      } catch {
        // In-memory cache already updated
      }
    }
  }

  async getByPrompt<T = unknown>(input: PromptCacheKeyInput): Promise<T | null> {
    return this.get<T>(buildPromptCacheKey(input));
  }

  async setByPrompt<T = unknown>(
    input: PromptCacheKeyInput,
    value: T,
    ttlSeconds = this.defaultTtlSeconds
  ): Promise<void> {
    await this.set<T>(buildPromptCacheKey(input), value, ttlSeconds);
  }

  clearMemory(): void {
    this.memoryCache.clear();
  }

  destroy(): void {
    clearInterval(this.cleanupTimer);
    this.memoryCache.clear();
  }
}

export const aiCache = new AICache();
