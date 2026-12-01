// backend/src/services/ai/geminiClient.ts
import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';

export type GeminiErrorType =
  | 'RATE_LIMIT_429'
  | 'SERVER_ERROR_500'
  | 'BAD_GATEWAY_502'
  | 'SERVICE_UNAVAILABLE_503'
  | 'GATEWAY_TIMEOUT_504'
  | 'TIMEOUT'
  | 'MODEL_UNAVAILABLE'
  | 'EMPTY_OR_INVALID_RESPONSE'
  | 'NETWORK_ERROR'
  | 'BAD_REQUEST_400'
  | 'INVALID_INPUT'
  | 'INVALID_PROMPT'
  | 'AUTH_ERROR'
  | 'UNKNOWN_ERROR';

export interface GeminiGenerateRequest {
  model: string;
  prompt: string;
  systemInstruction?: string;
  maxTokens?: number;
  responseMimeType?: string;
  timeoutMs?: number;
}

export interface GeminiGenerateResponse {
  text: string;
  model: string;
  totalTokens?: number;
}

export interface GeminiSdkLike {
  models: {
    generateContent(params: {
      model: string;
      contents: string;
      config?: {
        systemInstruction?: string;
        responseMimeType?: string;
        maxOutputTokens?: number;
        abortSignal?: AbortSignal;
        httpOptions?: { timeout?: number };
      };
    }): Promise<{
      text?: string;
      candidates?: unknown[];
      usageMetadata?: {
        totalTokenCount?: number;
        promptTokenCount?: number;
        candidatesTokenCount?: number;
      };
    }>;
  };
}

export class GeminiClientError extends Error {
  readonly statusCode?: number;
  readonly errorType: GeminiErrorType;
  readonly shouldFallback: boolean;
  readonly retryAfterMs?: number;

  constructor(params: {
    message: string;
    errorType: GeminiErrorType;
    shouldFallback: boolean;
    statusCode?: number;
    retryAfterMs?: number;
  }) {
    super(params.message);
    this.name = 'GeminiClientError';
    this.errorType = params.errorType;
    this.shouldFallback = params.shouldFallback;
    this.statusCode = params.statusCode;
    this.retryAfterMs = params.retryAfterMs;
  }
}

export function parseRetryAfterHeader(value: string | number | undefined | null): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? Math.round(value * 1000) : undefined;
  }

  const trimmed = String(value).trim();
  if (!trimmed) return undefined;

  // Numeric seconds (e.g. "5" or "2.5")
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : undefined;
  }

  // HTTP-date (e.g. "Wed, 21 Oct 2015 07:28:00 GMT")
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const diff = parsedDate - Date.now();
    return diff > 0 ? diff : undefined;
  }

  return undefined;
}

function getHeaderValue(headers: unknown, name: string): string | undefined {
  if (!headers || typeof headers !== 'object') return undefined;
  const target = name.toLowerCase();

  if (typeof (headers as { get?: unknown }).get === 'function') {
    const val = (headers as { get: (k: string) => string | null }).get(name);
    return val ?? undefined;
  }

  for (const [k, v] of Object.entries(headers as Record<string, unknown>)) {
    if (k.toLowerCase() === target && v !== undefined && v !== null) {
      return Array.isArray(v) ? String(v[0]) : String(v);
    }
  }
  return undefined;
}

export function extractRetryAfterMs(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as Record<string, any>;

  if (typeof anyErr.retryAfterMs === 'number' && anyErr.retryAfterMs > 0) {
    return anyErr.retryAfterMs;
  }

  const directRetryAfter = parseRetryAfterHeader(anyErr.retryAfter);
  if (directRetryAfter !== undefined) return directRetryAfter;

  const headerSources = [anyErr.headers, anyErr.response?.headers];
  for (const headers of headerSources) {
    const rawHeader = getHeaderValue(headers, 'retry-after');
    const parsed = parseRetryAfterHeader(rawHeader);
    if (parsed !== undefined) return parsed;
  }

  const msg = typeof anyErr.message === 'string' ? anyErr.message : '';
  const retryDelayMatch = msg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryDelayMatch) {
    return Math.round(Number(retryDelayMatch[1]) * 1000);
  }

  const retryInMatch = msg.match(/retry\s+in\s+(\d+(?:\.\d+)?)s/i);
  if (retryInMatch) {
    return Math.round(Number(retryInMatch[1]) * 1000);
  }

  return undefined;
}

function extractStatusCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const anyErr = err as Record<string, any>;

  const candidates = [anyErr.statusCode, anyErr.status, anyErr.response?.status];
  for (const c of candidates) {
    if (typeof c === 'number' && c >= 100 && c < 600) {
      return c;
    }
  }

  if (typeof anyErr.message === 'string') {
    const codeMatch = anyErr.message.match(/"code"\s*:\s*(\d{3})/);
    if (codeMatch) {
      return Number(codeMatch[1]);
    }
  }

  return undefined;
}

export function classifyGeminiError(err: unknown): GeminiClientError {
  if (err instanceof GeminiClientError) {
    return err;
  }

  const anyErr = (err && typeof err === 'object' ? err : {}) as Record<string, any>;
  const status = extractStatusCode(err);
  const rawMsg = typeof anyErr.message === 'string' ? anyErr.message : '';
  const msg = rawMsg.toLowerCase();
  const code = typeof anyErr.code === 'string' ? anyErr.code.toLowerCase() : '';
  const name = typeof anyErr.name === 'string' ? anyErr.name.toLowerCase() : '';
  const retryAfterMs = extractRetryAfterMs(err);

  // Non-fallback errors: 400 Bad Request, invalid user input, invalid prompt
  if (
    status === 400 ||
    msg.includes('invalid_argument') ||
    msg.includes('bad request') ||
    msg.includes('invalid user input') ||
    msg.includes('invalid prompt') ||
    msg.includes('prompt was blocked')
  ) {
    const errorType: GeminiErrorType = msg.includes('invalid prompt') || msg.includes('prompt was blocked')
      ? 'INVALID_PROMPT'
      : msg.includes('invalid user input')
      ? 'INVALID_INPUT'
      : 'BAD_REQUEST_400';

    return new GeminiClientError({
      message: `AI request rejected due to invalid input (${errorType}).`,
      errorType,
      shouldFallback: false,
      statusCode: status ?? 400,
    });
  }

  if (status === 401 || status === 403 || msg.includes('api_key_invalid') || msg.includes('permission_denied')) {
    return new GeminiClientError({
      message: `AI authentication/authorization failed (status ${status ?? 401}).`,
      errorType: 'AUTH_ERROR',
      shouldFallback: false,
      statusCode: status ?? 401,
    });
  }

  // Timeout errors -> fallback
  if (
    status === 408 ||
    name.includes('abort') ||
    name.includes('timeout') ||
    code === 'etimedout' ||
    code === 'abort_err' ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('aborted')
  ) {
    return new GeminiClientError({
      message: 'AI request timed out.',
      errorType: 'TIMEOUT',
      shouldFallback: true,
      statusCode: status ?? 408,
    });
  }

  // Rate limit 429 -> fallback
  if (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('quota')
  ) {
    return new GeminiClientError({
      message: 'AI model rate limit exceeded (429).',
      errorType: 'RATE_LIMIT_429',
      shouldFallback: true,
      statusCode: 429,
      retryAfterMs,
    });
  }

  // Unavailable model -> fallback
  if (
    status === 404 ||
    msg.includes('model_not_found') ||
    (msg.includes('model') &&
      (msg.includes('not found') ||
        msg.includes('unavailable') ||
        msg.includes('not available') ||
        msg.includes('not supported') ||
        msg.includes('does not exist')))
  ) {
    return new GeminiClientError({
      message: 'AI model unavailable.',
      errorType: 'MODEL_UNAVAILABLE',
      shouldFallback: true,
      statusCode: status ?? 404,
    });
  }

  // 5xx server errors -> fallback
  if (status === 500) {
    return new GeminiClientError({
      message: 'AI service internal error (500).',
      errorType: 'SERVER_ERROR_500',
      shouldFallback: true,
      statusCode: 500,
    });
  }
  if (status === 502) {
    return new GeminiClientError({
      message: 'AI service bad gateway (502).',
      errorType: 'BAD_GATEWAY_502',
      shouldFallback: true,
      statusCode: 502,
    });
  }
  if (status === 503 || msg.includes('overloaded') || msg.includes('service unavailable')) {
    return new GeminiClientError({
      message: 'AI service unavailable (503).',
      errorType: 'SERVICE_UNAVAILABLE_503',
      shouldFallback: true,
      statusCode: status ?? 503,
      retryAfterMs,
    });
  }
  if (status === 504 || msg.includes('gateway timeout')) {
    return new GeminiClientError({
      message: 'AI service gateway timeout (504).',
      errorType: 'GATEWAY_TIMEOUT_504',
      shouldFallback: true,
      statusCode: 504,
    });
  }

  // Network errors -> fallback
  if (
    code === 'econnreset' ||
    code === 'econnrefused' ||
    code === 'enotfound' ||
    code === 'eai_again' ||
    msg.includes('fetch failed') ||
    msg.includes('network')
  ) {
    return new GeminiClientError({
      message: 'AI network connection error.',
      errorType: 'NETWORK_ERROR',
      shouldFallback: true,
    });
  }

  return new GeminiClientError({
    message: 'AI request failed with an unexpected error.',
    errorType: 'UNKNOWN_ERROR',
    shouldFallback: true,
    statusCode: status,
  });
}

export class GeminiClient {
  private readonly sdk: GeminiSdkLike;
  private readonly defaultTimeoutMs: number;

  constructor(options: { sdk?: GeminiSdkLike; defaultTimeoutMs?: number } = {}) {
    this.sdk =
      options.sdk ??
      (new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }) as unknown as GeminiSdkLike);
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? env.AI_REQUEST_TIMEOUT_MS;
  }

  async generateContent(req: GeminiGenerateRequest): Promise<GeminiGenerateResponse> {
    if (!req.prompt || typeof req.prompt !== 'string' || req.prompt.trim().length === 0) {
      throw new GeminiClientError({
        message: 'Prompt must be a non-empty string.',
        errorType: 'INVALID_INPUT',
        shouldFallback: false,
        statusCode: 400,
      });
    }

    const timeoutMs = req.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    let timeoutHandle: NodeJS.Timeout | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        controller.abort();
        reject(
          new GeminiClientError({
            message: 'AI request timed out.',
            errorType: 'TIMEOUT',
            shouldFallback: true,
            statusCode: 408,
          })
        );
      }, timeoutMs);
    });

    try {
      const apiPromise = this.sdk.models.generateContent({
        model: req.model,
        contents: req.prompt,
        config: {
          systemInstruction: req.systemInstruction,
          responseMimeType: req.responseMimeType,
          maxOutputTokens: req.maxTokens,
          abortSignal: controller.signal,
          httpOptions: { timeout: timeoutMs },
        },
      });

      const response = await Promise.race([apiPromise, timeoutPromise]);

      const text = response?.text;
      if (typeof text !== 'string' || text.trim().length === 0) {
        throw new GeminiClientError({
          message: 'AI returned an empty response.',
          errorType: 'EMPTY_OR_INVALID_RESPONSE',
          shouldFallback: true,
        });
      }

      const usage = response.usageMetadata;
      const totalTokens =
        usage?.totalTokenCount ??
        ((usage?.promptTokenCount ?? 0) + (usage?.candidatesTokenCount ?? 0) || undefined);

      return {
        text,
        model: req.model,
        totalTokens,
      };
    } catch (err) {
      throw classifyGeminiError(err);
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  }
}

export const geminiClient = new GeminiClient();
