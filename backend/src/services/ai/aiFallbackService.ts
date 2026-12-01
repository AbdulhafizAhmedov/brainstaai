// backend/src/services/ai/aiFallbackService.ts
import crypto from 'crypto';
import { AICache, aiCache } from './aiCache.js';
import { AIQueue, aiQueue } from './aiQueue.js';
import { AIRateLimiter, aiRateLimiter, estimateRequestTokens } from './aiRateLimiter.js';
import {
  GeminiClient,
  GeminiClientError,
  classifyGeminiError,
  geminiClient,
} from './geminiClient.js';

export const MODEL_FALLBACK_ORDER = [
  'gemini-3.1',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
] as const;

export interface ExecuteAIOptions {
  systemInstruction?: string;
  maxTokens?: number;
  preferredModel?: string;
  responseMimeType?: string;
  timeoutMs?: number;
  parseJson?: boolean;
}

export interface AIFallbackServiceOptions {
  client?: GeminiClient;
  rateLimiter?: AIRateLimiter;
  queue?: AIQueue;
  cache?: AICache;
  models?: readonly string[];
  backoffDelaysMs?: number[];
  maxRetryAfterWaitMs?: number;
  maxRateLimitWaitCycles?: number;
  logger?: (entry: AiLogEntry) => void;
}

export interface AiLogEntry {
  requestId: string;
  model: string;
  status: string | number;
  errorType?: string;
  durationMs: number;
}

function defaultLogger(entry: AiLogEntry): void {
  const payload = JSON.stringify({
    service: 'ai',
    requestId: entry.requestId,
    model: entry.model,
    status: entry.status,
    ...(entry.errorType ? { errorType: entry.errorType } : {}),
    durationMs: entry.durationMs,
  });

  if (entry.errorType) {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function extractJsonFromAiText(rawText: string): unknown {
  if (!rawText || !rawText.trim()) {
    throw new GeminiClientError({
      message: 'AI returned an empty response.',
      errorType: 'EMPTY_OR_INVALID_RESPONSE',
      shouldFallback: true,
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .replace(/```/g, '')
      .trim();

    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const jsonMatch = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
      if (!jsonMatch) {
        throw new GeminiClientError({
          message: 'AI returned invalid JSON response.',
          errorType: 'EMPTY_OR_INVALID_RESPONSE',
          shouldFallback: true,
        });
      }
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch {
        throw new GeminiClientError({
          message: 'AI returned malformed JSON response.',
          errorType: 'EMPTY_OR_INVALID_RESPONSE',
          shouldFallback: true,
        });
      }
    }
  }

  if (
    parsed === null ||
    parsed === undefined ||
    (typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length === 0)
  ) {
    throw new GeminiClientError({
      message: 'AI returned an empty JSON object.',
      errorType: 'EMPTY_OR_INVALID_RESPONSE',
      shouldFallback: true,
    });
  }

  return parsed;
}

export class AIFallbackService {
  private readonly client: GeminiClient;
  private readonly rateLimiter: AIRateLimiter;
  private readonly queue: AIQueue;
  private readonly cache: AICache;
  private readonly models: readonly string[];
  private readonly backoffDelaysMs: number[];
  private readonly maxRetryAfterWaitMs: number;
  private readonly maxRateLimitWaitCycles: number;
  private readonly log: (entry: AiLogEntry) => void;

  constructor(options: AIFallbackServiceOptions = {}) {
    this.client = options.client ?? geminiClient;
    this.rateLimiter = options.rateLimiter ?? aiRateLimiter;
    this.queue = options.queue ?? aiQueue;
    this.cache = options.cache ?? aiCache;
    this.models = options.models ?? MODEL_FALLBACK_ORDER;
    this.backoffDelaysMs = options.backoffDelaysMs ?? [1000, 3000];
    this.maxRetryAfterWaitMs = options.maxRetryAfterWaitMs ?? 15000;
    this.maxRateLimitWaitCycles = options.maxRateLimitWaitCycles ?? 3;
    this.log = options.logger ?? defaultLogger;
  }

  private resolveModelOrder(preferredModel?: string): string[] {
    if (!preferredModel) {
      return [...this.models];
    }
    return [preferredModel, ...this.models.filter((m) => m !== preferredModel)];
  }

  async execute<T = any>(prompt: string, options: ExecuteAIOptions = {}): Promise<T> {
    const requestId = crypto.randomUUID();
    const requestStart = Date.now();

    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
      this.log({
        requestId,
        model: 'none',
        status: 400,
        errorType: 'INVALID_INPUT',
        durationMs: Date.now() - requestStart,
      });
      throw new GeminiClientError({
        message: 'Prompt must be a non-empty string.',
        errorType: 'INVALID_INPUT',
        shouldFallback: false,
        statusCode: 400,
      });
    }

    const responseMimeType = options.responseMimeType ?? 'application/json';
    const parseJson = options.parseJson ?? responseMimeType === 'application/json';
    const maxTokens = options.maxTokens ?? 500;

    // 1. Check normalized prompt cache BEFORE entering queue or rate limiter.
    // Cache hits never consume rate limits.
    const cacheKeyInput = {
      prompt,
      systemInstruction: options.systemInstruction,
      responseMimeType,
    };

    const cached = await this.cache.getByPrompt<T>(cacheKeyInput);
    if (cached !== null) {
      this.log({
        requestId,
        model: 'cache',
        status: 'CACHE_HIT',
        durationMs: Date.now() - requestStart,
      });
      return cached;
    }

    // 2. Enqueue request in FIFO queue (handles 100+ concurrent requests safely)
    return this.queue.enqueue<T>(async () => {
      // Re-check cache in case an identical prompt finished while queued
      const queuedCached = await this.cache.getByPrompt<T>(cacheKeyInput);
      if (queuedCached !== null) {
        this.log({
          requestId,
          model: 'cache',
          status: 'CACHE_HIT',
          durationMs: Date.now() - requestStart,
        });
        return queuedCached;
      }

      const modelOrder = this.resolveModelOrder(options.preferredModel);
      const estimatedTokens = estimateRequestTokens(prompt, options.systemInstruction, maxTokens);
      let lastError: GeminiClientError | null = null;

      for (let cycle = 0; cycle <= this.maxRateLimitWaitCycles; cycle++) {
        let minTemporaryWaitMs = Number.POSITIVE_INFINITY;
        let sawNonRpdRateLimit = false;

        for (const model of modelOrder) {
          const reservation = await this.rateLimiter.checkAndReserve(model, estimatedTokens);
          if (!reservation.allowed) {
            this.log({
              requestId,
              model,
              status: 'RATE_LIMITED',
              errorType: reservation.reason,
              durationMs: Date.now() - requestStart,
            });
            if (reservation.reason !== 'RPD') {
              sawNonRpdRateLimit = true;
              minTemporaryWaitMs = Math.min(minTemporaryWaitMs, reservation.retryAfterMs);
            }
            continue;
          }

          let attempt = 0;
          let activeReservationTokens = reservation.reservedTokens;

          while (attempt <= this.backoffDelaysMs.length) {
            const attemptStart = Date.now();
            try {
              const response = await this.client.generateContent({
                model,
                prompt,
                systemInstruction: options.systemInstruction,
                maxTokens,
                responseMimeType,
                timeoutMs: options.timeoutMs,
              });

              const parsedResult = parseJson
                ? (extractJsonFromAiText(response.text) as T)
                : (response.text as unknown as T);

              if (response.totalTokens !== undefined) {
                await this.rateLimiter.recordActualTokens(
                  model,
                  activeReservationTokens,
                  response.totalTokens
                );
              }

              await this.cache.setByPrompt(cacheKeyInput, parsedResult);

              this.log({
                requestId,
                model,
                status: 200,
                durationMs: Date.now() - requestStart,
              });

              return parsedResult;
            } catch (rawErr) {
              const classified = classifyGeminiError(rawErr);
              lastError = classified;

              this.log({
                requestId,
                model,
                status: classified.statusCode ?? 'ERROR',
                errorType: classified.errorType,
                durationMs: Date.now() - attemptStart,
              });

              // Never retry or fallback on 400 Bad Request, invalid input/prompt, or auth errors
              if (!classified.shouldFallback) {
                throw classified;
              }

              // Unavailable model: immediately fallback to next model
              if (classified.errorType === 'MODEL_UNAVAILABLE') {
                break;
              }

              // Respect Retry-After header when provided
              if (classified.retryAfterMs !== undefined && classified.retryAfterMs > 0) {
                await this.rateLimiter.setCooldown(model, classified.retryAfterMs);
                // If provider asked us to wait longer than retry threshold, move straight to next model
                if (classified.retryAfterMs > this.maxRetryAfterWaitMs) {
                  break;
                }
              }

              if (attempt < this.backoffDelaysMs.length) {
                const baseDelay = this.backoffDelaysMs[attempt];
                const waitMs =
                  classified.retryAfterMs !== undefined
                    ? Math.max(baseDelay, classified.retryAfterMs)
                    : baseDelay;

                await sleep(waitMs);

                // Reserve quota for retry attempt; if model quota is exhausted, fallback to next model
                const retryReservation = await this.rateLimiter.checkAndReserve(
                  model,
                  estimatedTokens
                );
                if (!retryReservation.allowed) {
                  this.log({
                    requestId,
                    model,
                    status: 'RATE_LIMITED',
                    errorType: retryReservation.reason,
                    durationMs: Date.now() - requestStart,
                  });
                  break;
                }
                activeReservationTokens = retryReservation.reservedTokens;
                attempt++;
                continue;
              }

              // Retries exhausted on this model -> fallback to next model
              break;
            }
          }
        }

        // If all models were temporarily rate-limited (RPM/TPM/cooldown), pause queue and wait
        if (
          sawNonRpdRateLimit &&
          Number.isFinite(minTemporaryWaitMs) &&
          cycle < this.maxRateLimitWaitCycles
        ) {
          const waitMs = Math.min(Math.max(minTemporaryWaitMs, 100), 65000);
          this.queue.pause(waitMs);
          await sleep(waitMs);
          continue;
        }

        break;
      }

      if (lastError) {
        throw lastError;
      }

      throw new GeminiClientError({
        message: 'All AI models are currently rate-limited. Please try again shortly.',
        errorType: 'RATE_LIMIT_429',
        shouldFallback: true,
        statusCode: 429,
      });
    }, requestId);
  }
}

export const aiFallbackService = new AIFallbackService();
