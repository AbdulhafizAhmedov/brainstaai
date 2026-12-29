// backend/src/config/env.ts
import dotenv from 'dotenv';

dotenv.config();

const REQUIRED_VARS = [
  'JWT_SECRET',
  'JWT_REFRESH_SECRET',
  'GEMINI_API_KEY',
  'DATABASE_URL',
] as const;

const missing = REQUIRED_VARS.filter(
  (v) => !process.env[v] || process.env[v]!.trim() === ''
);

if (missing.length > 0) {
  console.error(
    `[FATAL] Missing required environment variables: ${missing.join(', ')}`
  );
  console.error(
    'Set them in a .env file or as system environment variables. ' +
      'Never hardcode secrets in source code.'
  );
  process.exit(1);
}

function parsePositiveInt(raw: string | undefined, fallback: number, varName: string): number {
  if (!raw || raw.trim() === '') return fallback;
  const parsed = parseInt(raw, 10);
  if (isNaN(parsed) || parsed <= 0) {
    console.error(`[FATAL] Invalid ${varName} value: ${raw}`);
    process.exit(1);
  }
  return parsed;
}

function parseOptionalPositiveInt(raw: string | undefined): number | undefined {
  if (!raw || raw.trim() === '') return undefined;
  const parsed = parseInt(raw, 10);
  return !isNaN(parsed) && parsed > 0 ? parsed : undefined;
}

export const env = {
  JWT_SECRET: process.env.JWT_SECRET!,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET!,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY!,
  DATABASE_URL: process.env.DATABASE_URL!,

  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || '',
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || '',
  VAPID_CONTACT_EMAIL: process.env.VAPID_CONTACT_EMAIL || '',

  FRONTEND_URL: process.env.FRONTEND_URL || '',
  ADMIN_EMAILS: (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  COOKIE_SAMESITE: (() => {
    const raw = (process.env.COOKIE_SAMESITE || 'strict').trim().toLowerCase();
    if (raw === 'lax' || raw === 'none' || raw === 'strict') return raw;
    return 'strict';
  })() as 'strict' | 'lax' | 'none',

  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || '',
  TELEGRAM_BOT_USERNAME: process.env.TELEGRAM_BOT_USERNAME || '',
  SUPPORT_BOT_TOKEN: process.env.SUPPORT_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '',
  TELEGRAM_SUPPORT_CHAT_ID: process.env.TELEGRAM_SUPPORT_CHAT_ID || '',

  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',

  PORT: (() => {
    const raw = process.env.PORT;
    if (raw) {
      const parsed = parseInt(raw, 10);
      if (isNaN(parsed) || parsed < 1 || parsed > 65535) {
        console.error(`[FATAL] Invalid PORT value: ${raw}`);
        process.exit(1);
      }
      return parsed;
    }
    return 5000;
  })(),

  NODE_ENV: process.env.NODE_ENV || 'development',

  ACCESS_TOKEN_EXPIRY: process.env.ACCESS_TOKEN_EXPIRY || '10m',
  REFRESH_TOKEN_EXPIRY: process.env.REFRESH_TOKEN_EXPIRY || '10d',

  CORS_ORIGIN: (() => {
    const origin = process.env.CORS_ORIGIN;
    if (!origin) {
      return [
        'http://127.0.0.1:3000',
        'http://localhost:3000',
        'http://127.0.0.1:3001',
        'http://localhost:3001',
        'https://brainstaai.vercel.app',
      ];
    }
    if (origin === '*') return '*';
    return origin.split(',').map((s) => s.trim());
  })(),
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',

  // Gemini AI Configuration & Per-Model Rate Limits
  AI_RATE_LIMIT_RPM: parsePositiveInt(process.env.AI_RATE_LIMIT_RPM, 5, 'AI_RATE_LIMIT_RPM'),
  AI_RATE_LIMIT_TPM: parsePositiveInt(process.env.AI_RATE_LIMIT_TPM, 250000, 'AI_RATE_LIMIT_TPM'),
  AI_RATE_LIMIT_RPD: parsePositiveInt(process.env.AI_RATE_LIMIT_RPD, 1500, 'AI_RATE_LIMIT_RPD'),
  AI_REQUEST_TIMEOUT_MS: parsePositiveInt(process.env.AI_REQUEST_TIMEOUT_MS, 30000, 'AI_REQUEST_TIMEOUT_MS'),
  AI_CACHE_TTL_SECONDS: parsePositiveInt(process.env.AI_CACHE_TTL_SECONDS, 3600, 'AI_CACHE_TTL_SECONDS'),
  AI_QUEUE_CONCURRENCY: parsePositiveInt(process.env.AI_QUEUE_CONCURRENCY, 5, 'AI_QUEUE_CONCURRENCY'),
  AI_QUEUE_MAX_SIZE: parsePositiveInt(process.env.AI_QUEUE_MAX_SIZE, 500, 'AI_QUEUE_MAX_SIZE'),

  AI_MODEL_OVERRIDES: {
    'gemini-3.1': {
      rpm: parseOptionalPositiveInt(process.env.AI_GEMINI_3_1_RPM),
      tpm: parseOptionalPositiveInt(process.env.AI_GEMINI_3_1_TPM),
      rpd: parseOptionalPositiveInt(process.env.AI_GEMINI_3_1_RPD),
    },
    'gemini-3.5-flash-lite': {
      rpm: parseOptionalPositiveInt(process.env.AI_GEMINI_3_5_FLASH_LITE_RPM),
      tpm: parseOptionalPositiveInt(process.env.AI_GEMINI_3_5_FLASH_LITE_TPM),
      rpd: parseOptionalPositiveInt(process.env.AI_GEMINI_3_5_FLASH_LITE_RPD),
    },
    'gemini-3.8-flash': {
      rpm: parseOptionalPositiveInt(process.env.AI_GEMINI_3_8_FLASH_RPM),
      tpm: parseOptionalPositiveInt(process.env.AI_GEMINI_3_8_FLASH_TPM),
      rpd: parseOptionalPositiveInt(process.env.AI_GEMINI_3_8_FLASH_RPD),
    },
  },
} as const;

export const isProduction = env.NODE_ENV === 'production';
