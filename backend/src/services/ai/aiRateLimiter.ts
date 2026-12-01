// backend/src/services/ai/aiRateLimiter.ts
import { env } from '../../config/env.js';
import { redis, isRedisAvailable } from '../../redis.js';

export interface ModelRateLimits {
  rpm: number;
  tpm: number;
  rpd: number;
}

export type RateLimitReason = 'COOLDOWN' | 'RPM' | 'TPM' | 'RPD';

export interface RateLimitReservation {
  allowed: boolean;
  reason?: RateLimitReason;
  retryAfterMs: number;
  reservedTokens: number;
}

export interface AIRateLimiterOptions {
  defaultLimits?: Partial<ModelRateLimits>;
  modelOverrides?: Record<string, Partial<ModelRateLimits>>;
  redisAvailableFn?: () => boolean;
  nowFn?: () => number;
}

interface MemoryBucket {
  rpm: number;
  tpm: number;
  minuteBucket: number;
  rpd: number;
  dayBucket: string;
  cooldownUntil: number;
}

// Atomic check-and-reserve Lua script for Redis:
// KEYS: [rpmKey, tpmKey, rpdKey, cooldownKey]
// ARGV: [rpmLimit, tpmLimit, rpdLimit, estimatedTokens, minuteTtlSec, dayTtlSec, nowMs]
// Returns: [allowed (1|0), reasonCode (0=OK,1=COOLDOWN,2=RPM,3=TPM,4=RPD), cooldownRemainingMs]
const REDIS_RESERVE_LUA = `
local rpmKey = KEYS[1]
local tpmKey = KEYS[2]
local rpdKey = KEYS[3]
local cooldownKey = KEYS[4]

local rpmLimit = tonumber(ARGV[1])
local tpmLimit = tonumber(ARGV[2])
local rpdLimit = tonumber(ARGV[3])
local estTokens = tonumber(ARGV[4])
local minTtl = tonumber(ARGV[5])
local dayTtl = tonumber(ARGV[6])
local nowMs = tonumber(ARGV[7])

local cdVal = redis.call('GET', cooldownKey)
if cdVal then
  local cdUntil = tonumber(cdVal) or 0
  if cdUntil > nowMs then
    return {0, 1, cdUntil - nowMs}
  end
end

local curRpm = tonumber(redis.call('GET', rpmKey) or '0')
if curRpm + 1 > rpmLimit then
  return {0, 2, 0}
end

local curTpm = tonumber(redis.call('GET', tpmKey) or '0')
if curTpm + estTokens > tpmLimit then
  return {0, 3, 0}
end

local curRpd = tonumber(redis.call('GET', rpdKey) or '0')
if curRpd + 1 > rpdLimit then
  return {0, 4, 0}
end

local newRpm = redis.call('INCR', rpmKey)
if newRpm == 1 then redis.call('EXPIRE', rpmKey, minTtl) end

local newTpm = redis.call('INCRBY', tpmKey, estTokens)
if newTpm == estTokens then redis.call('EXPIRE', tpmKey, minTtl) end

local newRpd = redis.call('INCR', rpdKey)
if newRpd == 1 then redis.call('EXPIRE', rpdKey, dayTtl) end

return {1, 0, 0}
`;

export function estimateRequestTokens(
  prompt: string,
  systemInstruction?: string,
  maxOutputTokens = 500
): number {
  const inputChars = prompt.length + (systemInstruction?.length ?? 0);
  const inputTokens = Math.max(1, Math.ceil(inputChars / 4));
  const estimatedOutput = Math.min(Math.max(1, maxOutputTokens), 2000);
  return inputTokens + estimatedOutput;
}

export class AIRateLimiter {
  private readonly defaultLimits: ModelRateLimits;
  private readonly modelOverrides: Record<string, Partial<ModelRateLimits>>;
  private readonly memoryState = new Map<string, MemoryBucket>();
  private readonly redisAvailableFn: () => boolean;
  private readonly nowFn: () => number;

  constructor(options: AIRateLimiterOptions = {}) {
    this.defaultLimits = {
      rpm: options.defaultLimits?.rpm ?? env.AI_RATE_LIMIT_RPM,
      tpm: options.defaultLimits?.tpm ?? env.AI_RATE_LIMIT_TPM,
      rpd: options.defaultLimits?.rpd ?? env.AI_RATE_LIMIT_RPD,
    };

    const envOverrides: Record<string, Partial<ModelRateLimits>> = {};
    for (const [model, limits] of Object.entries(env.AI_MODEL_OVERRIDES)) {
      envOverrides[model] = {
        ...(limits.rpm !== undefined ? { rpm: limits.rpm } : {}),
        ...(limits.tpm !== undefined ? { tpm: limits.tpm } : {}),
        ...(limits.rpd !== undefined ? { rpd: limits.rpd } : {}),
      };
    }

    this.modelOverrides = {
      ...envOverrides,
      ...(options.modelOverrides ?? {}),
    };
    this.redisAvailableFn = options.redisAvailableFn ?? isRedisAvailable;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  getModelLimits(model: string): ModelRateLimits {
    const override = this.modelOverrides[model];
    return {
      rpm: override?.rpm ?? this.defaultLimits.rpm,
      tpm: override?.tpm ?? this.defaultLimits.tpm,
      rpd: override?.rpd ?? this.defaultLimits.rpd,
    };
  }

  private getOrResetMemoryBucket(model: string, now: number): MemoryBucket {
    const minuteBucket = Math.floor(now / 60000);
    const dayBucket = new Date(now).toISOString().slice(0, 10);

    let bucket = this.memoryState.get(model);
    if (!bucket) {
      bucket = {
        rpm: 0,
        tpm: 0,
        minuteBucket,
        rpd: 0,
        dayBucket,
        cooldownUntil: 0,
      };
      this.memoryState.set(model, bucket);
      return bucket;
    }

    if (bucket.minuteBucket !== minuteBucket) {
      bucket.rpm = 0;
      bucket.tpm = 0;
      bucket.minuteBucket = minuteBucket;
    }

    if (bucket.dayBucket !== dayBucket) {
      bucket.rpd = 0;
      bucket.dayBucket = dayBucket;
    }

    return bucket;
  }

  private msUntilNextMinute(now: number): number {
    const currentBucket = Math.floor(now / 60000);
    return Math.max(50, (currentBucket + 1) * 60000 - now);
  }

  private msUntilNextUtcDay(now: number): number {
    const d = new Date(now);
    const nextMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
    return Math.max(1000, nextMidnight - now);
  }

  private checkAndReserveMemory(model: string, estimatedTokens: number): RateLimitReservation {
    const now = this.nowFn();
    const limits = this.getModelLimits(model);
    const bucket = this.getOrResetMemoryBucket(model, now);

    if (bucket.cooldownUntil > now) {
      return {
        allowed: false,
        reason: 'COOLDOWN',
        retryAfterMs: bucket.cooldownUntil - now,
        reservedTokens: 0,
      };
    }

    if (bucket.rpm + 1 > limits.rpm) {
      return {
        allowed: false,
        reason: 'RPM',
        retryAfterMs: this.msUntilNextMinute(now),
        reservedTokens: 0,
      };
    }

    if (bucket.tpm + estimatedTokens > limits.tpm) {
      return {
        allowed: false,
        reason: 'TPM',
        retryAfterMs: this.msUntilNextMinute(now),
        reservedTokens: 0,
      };
    }

    if (bucket.rpd + 1 > limits.rpd) {
      return {
        allowed: false,
        reason: 'RPD',
        retryAfterMs: this.msUntilNextUtcDay(now),
        reservedTokens: 0,
      };
    }

    bucket.rpm += 1;
    bucket.tpm += estimatedTokens;
    bucket.rpd += 1;

    return {
      allowed: true,
      retryAfterMs: 0,
      reservedTokens: estimatedTokens,
    };
  }

  async checkAndReserve(model: string, estimatedTokens: number): Promise<RateLimitReservation> {
    const tokens = Math.max(1, Math.round(estimatedTokens));

    if (this.redisAvailableFn()) {
      const now = this.nowFn();
      const limits = this.getModelLimits(model);
      const minuteBucket = Math.floor(now / 60000);
      const dayBucket = new Date(now).toISOString().slice(0, 10);

      const rpmKey = `ai:rl:${model}:rpm:${minuteBucket}`;
      const tpmKey = `ai:rl:${model}:tpm:${minuteBucket}`;
      const rpdKey = `ai:rl:${model}:rpd:${dayBucket}`;
      const cooldownKey = `ai:rl:${model}:cooldown`;

      try {
        const result = (await redis.eval(
          REDIS_RESERVE_LUA,
          4,
          rpmKey,
          tpmKey,
          rpdKey,
          cooldownKey,
          String(limits.rpm),
          String(limits.tpm),
          String(limits.rpd),
          String(tokens),
          '65',
          '90000',
          String(now)
        )) as [number, number, number];

        const [allowedFlag, reasonCode, cooldownRemaining] = result;
        if (allowedFlag === 1) {
          // Mirror into memory state for seamless transition if Redis drops mid-minute
          const bucket = this.getOrResetMemoryBucket(model, now);
          bucket.rpm += 1;
          bucket.tpm += tokens;
          bucket.rpd += 1;
          return {
            allowed: true,
            retryAfterMs: 0,
            reservedTokens: tokens,
          };
        }

        const reasonMap: Record<number, RateLimitReason> = {
          1: 'COOLDOWN',
          2: 'RPM',
          3: 'TPM',
          4: 'RPD',
        };
        const reason = reasonMap[reasonCode] ?? 'RPM';
        const retryAfterMs =
          reason === 'COOLDOWN'
            ? Math.max(50, Number(cooldownRemaining) || 1000)
            : reason === 'RPD'
            ? this.msUntilNextUtcDay(now)
            : this.msUntilNextMinute(now);

        return {
          allowed: false,
          reason,
          retryAfterMs,
          reservedTokens: 0,
        };
      } catch {
        // Fallback to in-memory limiter if Redis command fails
      }
    }

    return this.checkAndReserveMemory(model, tokens);
  }

  async recordActualTokens(
    model: string,
    reservedTokens: number,
    actualTokens: number
  ): Promise<void> {
    const delta = Math.round(actualTokens) - Math.round(reservedTokens);
    if (delta === 0) return;

    const now = this.nowFn();
    const bucket = this.getOrResetMemoryBucket(model, now);
    bucket.tpm = Math.max(0, bucket.tpm + delta);

    if (this.redisAvailableFn()) {
      const minuteBucket = Math.floor(now / 60000);
      const tpmKey = `ai:rl:${model}:tpm:${minuteBucket}`;
      try {
        const updated = await redis.incrby(tpmKey, delta);
        if (updated < 0) {
          await redis.set(tpmKey, '0', 'EX', 65);
        }
      } catch {
        // Ignore Redis errors on best-effort delta adjustment
      }
    }
  }

  async setCooldown(model: string, cooldownMs: number): Promise<void> {
    if (cooldownMs <= 0) return;
    const now = this.nowFn();
    const until = now + cooldownMs;

    const bucket = this.getOrResetMemoryBucket(model, now);
    if (until > bucket.cooldownUntil) {
      bucket.cooldownUntil = until;
    }

    if (this.redisAvailableFn()) {
      const cooldownKey = `ai:rl:${model}:cooldown`;
      try {
        await redis.set(cooldownKey, String(until), 'PX', Math.ceil(cooldownMs));
      } catch {
        // Ignore Redis errors; in-memory cooldown is active
      }
    }
  }

  getUsageSnapshot(model: string): {
    rpm: number;
    tpm: number;
    rpd: number;
    limits: ModelRateLimits;
    cooldownRemainingMs: number;
  } {
    const now = this.nowFn();
    const bucket = this.getOrResetMemoryBucket(model, now);
    return {
      rpm: bucket.rpm,
      tpm: bucket.tpm,
      rpd: bucket.rpd,
      limits: this.getModelLimits(model),
      cooldownRemainingMs: Math.max(0, bucket.cooldownUntil - now),
    };
  }

  reset(): void {
    this.memoryState.clear();
  }
}

export const aiRateLimiter = new AIRateLimiter();
