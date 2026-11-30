// backend/src/services/aiService.ts
import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';
import { redis, isRedisAvailable } from '../redis.js';
import crypto from 'crypto';

// ─────────────────────────────────────────────
// 1. In-Memory Cache with TTL and Max Capacity
// ─────────────────────────────────────────────
interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MEMORY_CACHE = new Map<string, CacheEntry<any>>();
const MAX_MEMORY_CACHE_ITEMS = 1000;

function cleanMemoryCache(): void {
  const now = Date.now();
  for (const [key, entry] of MEMORY_CACHE.entries()) {
    if (entry.expiresAt <= now) {
      MEMORY_CACHE.delete(key);
    }
  }
  // Agar xotira to'lib ketsa, eng eski yozuvlarni o'chirish (FIFO/LRU uslubida)
  if (MEMORY_CACHE.size > MAX_MEMORY_CACHE_ITEMS) {
    const keysToDelete = Array.from(MEMORY_CACHE.keys()).slice(0, 200);
    for (const k of keysToDelete) {
      MEMORY_CACHE.delete(k);
    }
  }
}

// Har 15 daqiqada xotira keshini tozalab turish
setInterval(cleanMemoryCache, 15 * 60 * 1000).unref();

export async function getCachedAI<T = any>(cacheKey: string): Promise<T | null> {
  // 1. In-memory tekshiruvi
  const memEntry = MEMORY_CACHE.get(cacheKey);
  if (memEntry) {
    if (memEntry.expiresAt > Date.now()) {
      return memEntry.value as T;
    }
    MEMORY_CACHE.delete(cacheKey);
  }

  // 2. Redis tekshiruvi (agar mavjud bo'lsa)
  if (isRedisAvailable()) {
    try {
      const data = await redis.get(cacheKey);
      if (data) {
        const parsed = JSON.parse(data);
        // In-memory ga ham yangilab qo'yamiz (tezkor kirish uchun)
        MEMORY_CACHE.set(cacheKey, { value: parsed, expiresAt: Date.now() + 60 * 1000 });
        return parsed as T;
      }
    } catch (err: any) {
      console.warn(`[Redis Cache Get Error]:`, err?.message);
    }
  }

  return null;
}

export async function setCachedAI<T = any>(cacheKey: string, value: T, ttlSeconds: number): Promise<void> {
  // 1. In-memory keshga yozish
  cleanMemoryCache();
  MEMORY_CACHE.set(cacheKey, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });

  // 2. Redis ga yozish (agar mavjud bo'lsa)
  if (isRedisAvailable()) {
    try {
      await redis.setex(cacheKey, ttlSeconds, JSON.stringify(value));
    } catch (err: any) {
      console.warn(`[Redis Cache Set Error]:`, err?.message);
    }
  }
}

// ─────────────────────────────────────────────
// 2. Gemini Client & Optimized Models
// ─────────────────────────────────────────────
const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

// Default model: gemini-3.8-flash (with robust fallbacks)
export const DEFAULT_AI_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_AI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-1.5-flash', 'gemini-2.0-flash'];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitOrRetryable(err: any): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  const status = err.status || err.statusCode || err.response?.status;

  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily unavailable')
  );
}

// ─────────────────────────────────────────────
// 3. Robust JSON Extraction
// ─────────────────────────────────────────────
export function extractJsonFromAiText(rawText: string): any {
  if (!rawText) return {};
  try {
    return JSON.parse(rawText);
  } catch {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .replace(/```/g, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      const jsonMatch = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      throw new Error(`JSON parse failure on AI response`);
    }
  }
}

// ─────────────────────────────────────────────
// 4. Exponential Backoff API Caller
// ─────────────────────────────────────────────
export async function executeAiWithRetry(
  prompt: string,
  options: {
    systemInstruction?: string;
    maxTokens?: number;
    preferredModel?: string;
  } = {}
): Promise<any> {
  const maxTokens = options.maxTokens || 500;
  const systemInstruction = options.systemInstruction;
  const models = options.preferredModel
    ? [options.preferredModel, ...FALLBACK_AI_MODELS.filter((m) => m !== options.preferredModel)]
    : FALLBACK_AI_MODELS;

  const retryDelays = [1500, 3000]; // 1.5s, 3s for 429 rate limit backoff
  let lastError: any = null;

  for (const model of models) {
    let attempt = 0;
    while (attempt <= retryDelays.length) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            maxOutputTokens: maxTokens,
          },
        });

        const parsed = extractJsonFromAiText(response.text || '{}');
        return parsed;
      } catch (err: any) {
        lastError = err;
        const retryable = isRateLimitOrRetryable(err);

        if (retryable && attempt < retryDelays.length) {
          const waitTime = retryDelays[attempt];
          console.warn(
            `[Gemini ${model}] 429/RateLimit encountered. Exponential backoff waiting ${waitTime}ms (Attempt ${attempt + 1}/${retryDelays.length})...`
          );
          await delay(waitTime);
          attempt++;
          continue;
        }

        console.warn(`[Gemini Model ${model} failed]:`, err?.message || err);
        break; // Next fallback model
      }
    }
  }

  throw lastError || new Error("Gemini AI xizmatiga ulanishda xatolik yuz berdi");
}

// ─────────────────────────────────────────────
// 5. High-Level Optimized AI Services
// ─────────────────────────────────────────────

/**
 * 1. Autofill Word with 7-day Caching & 500 max tokens
 */
export async function generateWordAutofill(word: string): Promise<{
  meaning: string;
  example: string;
  cefr: string;
  mnemonic: string;
}> {
  const normalized = word.trim().toLowerCase();
  const cacheKey = `ai:cache:autofill:${normalized}`;

  const cached = await getCachedAI(cacheKey);
  if (cached && cached.meaning) {
    return cached;
  }

  const prompt = `So'z: "${word}". Ushbu so'zning o'zbekcha aniq ma'nosi, 1 ta inglizcha zamonaviy misol gapi, CEFR darajasi (A1, A2, B1, B2, C1, C2) va eslab qolish uchun qisqa mnemonika tavsiyasini JSON formatda ber:
{"meaning": "o'zbekcha tarjimasi", "example": "inglizcha misol gap", "cefr": "B2", "mnemonic": "o'zbekcha mnemonika"}`;

  const result = await executeAiWithRetry(prompt, {
    systemInstruction:
      'Siz o\'zbek va ingliz tili lug\'at mutaxassisiz. Faqat JSON formatda aniq javob qaytaring.',
    maxTokens: 500, // Token Optimization (Strict 500 tokens)
    preferredModel: DEFAULT_AI_MODEL,
  });

  if (result && result.meaning) {
    await setCachedAI(cacheKey, result, 7 * 24 * 60 * 60); // 7 kunlik kesh
  }

  return result;
}

/**
 * 2. Quiz Generator with 1-hour Caching & 600 max tokens
 */
export async function generateQuiz(
  wordList: string,
  level: string = 'B2'
): Promise<{
  targetWord: string;
  questionText: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
}> {
  const hash = crypto.createHash('md5').update(`${wordList}:${level}`).digest('hex');
  const cacheKey = `ai:cache:quiz:${hash}`;

  const cached = await getCachedAI(cacheKey);
  if (cached && cached.questionText) {
    return cached;
  }

  const prompt = `Foydalanuvchining lug'atidagi so'zlar: [${wordList}]. Daraja: ${level}.
Ushbu so'zlardan biri asosida 1 ta qiziqarli ko'p variantli test savoli (quiz) tuz. 4 ta variant va 1 ta to'g'ri javob bo'lsin.
JSON format:
{
  "targetWord": "so'z",
  "questionText": "Savol matni",
  "options": ["variant 1", "variant 2", "variant 3", "variant 4"],
  "correctAnswer": "to'g'ri variant",
  "explanation": "Qisqa tushuntirish"
}`;

  const result = await executeAiWithRetry(prompt, {
    maxTokens: 600, // Token Optimization
    preferredModel: DEFAULT_AI_MODEL,
  });

  if (result && result.questionText) {
    await setCachedAI(cacheKey, result, 60 * 60); // 1 soatlik kesh
  }

  return result;
}

/**
 * 3. Story Generator with 2-hour Caching & 1200 max tokens
 */
export async function generateStory(
  wordList: string,
  genre: string = 'daily conversation',
  theme?: string
): Promise<{
  title: string;
  story: string;
  usedWords: string[];
}> {
  const hash = crypto
    .createHash('md5')
    .update(`${wordList}:${genre}:${theme || ''}`)
    .digest('hex');
  const cacheKey = `ai:cache:story:${hash}`;

  const cached = await getCachedAI(cacheKey);
  if (cached && cached.story) {
    return cached;
  }

  const prompt = `Janr: "${genre}" ${theme ? `Mavzu: "${theme}"` : ''}. Quyidagi inglizcha so'zlarni barchasini qatnashtirib, o'qishga oson, qisqa va qiziqarli hikoya tuzib ber. Hikoyadagi so'zlarni **qalin** qilib belgilang va yoniga o'zbekcha tarjimasini qavsda bering. So'zlar: ${wordList}.
JSON format:
{
  "title": "Hikoya sarlavhasi",
  "story": "Hikoya matni",
  "usedWords": ["so'zlar"]
}`;

  const result = await executeAiWithRetry(prompt, {
    maxTokens: 1200, // Token Optimization
    preferredModel: DEFAULT_AI_MODEL,
  });

  if (result && result.story) {
    await setCachedAI(cacheKey, result, 2 * 60 * 60); // 2 soatlik kesh
  }

  return result;
}
