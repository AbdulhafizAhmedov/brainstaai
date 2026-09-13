// backend/src/utils/cryptoUtils.ts
import crypto from 'crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // 96-bit standard for GCM

function getEncryptionKey(): Buffer {
  const secret = process.env.ENCRYPTION_KEY || env.JWT_SECRET || 'vocabmaster-secure-support-key-256';
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Encrypts plain text using AES-256-GCM.
 * Output format: ivHex:authTagHex:encryptedHex
 */
export function encryptText(plainText: string): string {
  if (!plainText || typeof plainText !== 'string') return '';
  try {
    const key = getEncryptionKey();
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(plainText, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');

    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
  } catch (err) {
    console.error('[Crypto] Encryption error:', err);
    return plainText;
  }
}

/**
 * Decrypts text encrypted with AES-256-GCM.
 * If payload is unencrypted (legacy data), safely returns the input.
 */
export function decryptText(encryptedPayload: string): string {
  if (!encryptedPayload || typeof encryptedPayload !== 'string') return '';
  const parts = encryptedPayload.split(':');
  if (parts.length !== 3) {
    return encryptedPayload;
  }

  try {
    const [ivHex, authTagHex, encryptedHex] = parts;
    if (ivHex.length !== IV_LENGTH * 2 || authTagHex.length !== 32) {
      return encryptedPayload;
    }

    const key = getEncryptionKey();
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    // If decryption fails (corrupted or plain text containing colons), fallback gracefully
    return encryptedPayload;
  }
}
