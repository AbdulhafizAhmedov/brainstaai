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

export const env = {
  JWT_SECRET: process.env.JWT_SECRET!,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET!,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY!,
  DATABASE_URL: process.env.DATABASE_URL!,

  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || '',
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || '',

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

  ACCESS_TOKEN_EXPIRY: process.env.ACCESS_TOKEN_EXPIRY || '20d',
  REFRESH_TOKEN_EXPIRY: process.env.REFRESH_TOKEN_EXPIRY || '40d',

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
} as const;

export const isProduction = env.NODE_ENV === 'production';
