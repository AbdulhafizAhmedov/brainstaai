import crypto from 'crypto';
import { env } from '../config/env.js';

export interface VerifiedTelegramUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
}

export type AccountDisplayType = 'phone' | 'google' | 'email';

export interface AccountDisplayInfo {
  displayType: AccountDisplayType;
  displayValue: string;
}

const PLACEHOLDER_EMAIL_DOMAIN = '@vocabmaster.local';
const MAX_INIT_DATA_AGE_SECONDS = 86400; // 24 hours
const MAX_FUTURE_SKEW_SECONDS = 300; // 5 minutes

export function isPlaceholderEmail(email?: string | null): boolean {
  if (!email) return true;
  return email.toLowerCase().endsWith(PLACEHOLDER_EMAIL_DOMAIN);
}

/**
 * Cryptographically verifies Telegram Mini App `initData` using HMAC-SHA256
 * with constant-time hash comparison.
 */
export function verifyTelegramInitData(
  initData: string,
  botToken: string
): VerifiedTelegramUser | null {
  if (!initData || typeof initData !== 'string' || !botToken) {
    return null;
  }

  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash || !/^[a-fA-F0-9]{64}$/.test(hash)) {
      return null;
    }

    params.delete('hash');
    const dataCheckString = [...params.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();

    const computedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest();

    const receivedHash = Buffer.from(hash, 'hex');
    if (
      computedHash.length !== receivedHash.length ||
      !crypto.timingSafeEqual(computedHash, receivedHash)
    ) {
      return null;
    }

    const authDateRaw = params.get('auth_date');
    const authDate = Number(authDateRaw);
    if (!Number.isFinite(authDate) || authDate <= 0) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec - authDate > MAX_INIT_DATA_AGE_SECONDS || authDate - nowSec > MAX_FUTURE_SKEW_SECONDS) {
      return null;
    }

    const rawUser = params.get('user');
    if (!rawUser) return null;

    const parsed = JSON.parse(rawUser) as VerifiedTelegramUser;
    if (typeof parsed?.id !== 'number' || !Number.isInteger(parsed.id) || parsed.id <= 0) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

/**
 * Verifies optional Mini App `initData` using the configured bot token
 * and returns the Telegram ID as BigInt, or null if absent/invalid.
 */
export function resolveVerifiedTelegramId(initData: unknown): bigint | null {
  if (!initData || typeof initData !== 'string' || !initData.trim()) {
    return null;
  }

  const botToken = env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return null;
  }

  const tgUser = verifyTelegramInitData(initData, botToken);
  if (!tgUser?.id) {
    return null;
  }

  return BigInt(tgUser.id);
}

/**
 * Formats an Uzbekistan phone number as "+998 XX XXX XX XX".
 * Falls back cleanly for non-UZ numbers.
 */
export function formatUzPhone(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  if (digits.length === 12 && digits.startsWith('998')) {
    return `+998 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8, 10)} ${digits.slice(10, 12)}`;
  }
  if (digits.length === 9) {
    return `+998 ${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 7)} ${digits.slice(7, 9)}`;
  }
  const trimmed = phone.trim();
  return trimmed.startsWith('+') ? trimmed : `+${digits || trimmed}`;
}

/**
 * Determines the single account identifier to show in the Telegram Mini App
 * confirmation modal, strictly following priority:
 * 1. Phone number
 * 2. Google account
 * 3. Email address
 */
export function getAccountDisplayInfo(user: {
  phoneNumber?: string | null;
  googleId?: string | null;
  email?: string | null;
}): AccountDisplayInfo | null {
  const cleanPhone = user.phoneNumber?.trim();
  if (cleanPhone) {
    return {
      displayType: 'phone',
      displayValue: formatUzPhone(cleanPhone),
    };
  }

  const cleanEmail = user.email?.trim();
  const hasRealEmail = !!cleanEmail && !isPlaceholderEmail(cleanEmail);

  if (user.googleId && hasRealEmail) {
    return {
      displayType: 'google',
      displayValue: cleanEmail!,
    };
  }

  if (hasRealEmail) {
    return {
      displayType: 'email',
      displayValue: cleanEmail!,
    };
  }

  return null;
}

/**
 * Serializes a Prisma User object safely for JSON responses (converts BigInt telegramId to string).
 */
export function serializeUser(user: any) {
  return {
    id: user.id,
    name: user.name ?? null,
    email: isPlaceholderEmail(user.email) ? '' : user.email,
    phoneNumber: user.phoneNumber ?? null,
    avatar: user.avatar ?? null,
    isPhoneVerified: Boolean(user.isPhoneVerified),
    isVerified: Boolean(user.isVerified),
    telegramId: user.telegramId != null ? user.telegramId.toString() : null,
  };
}
