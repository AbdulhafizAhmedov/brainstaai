// backend/src/services/aiService.ts
import { aiCache } from './ai/aiCache.js';
import {
  aiFallbackService,
  extractJsonFromAiText,
  MODEL_FALLBACK_ORDER,
} from './ai/aiFallbackService.js';

export { extractJsonFromAiText };

// ─────────────────────────────────────────────
// 1. Cache Helpers (delegating to AICache with Redis + in-memory fallback)
// ─────────────────────────────────────────────
export async function getCachedAI<T = any>(cacheKey: string): Promise<T | null> {
  return aiCache.get<T>(cacheKey);
}

export async function setCachedAI<T = any>(
  cacheKey: string,
  value: T,
  ttlSeconds: number
): Promise<void> {
  await aiCache.set<T>(cacheKey, value, ttlSeconds);
}

// ─────────────────────────────────────────────
// 2. Global AI Rules & Fallback Model Order
// ─────────────────────────────────────────────
export const GLOBAL_AI_RULES = `Use simple English (A2-B1). Be concise.

<<<<<<< HEAD
// Default model: gemini-3.8-flash (with robust fallbacks)
export const DEFAULT_AI_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_AI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-1.5-flash', 'gemini-2.0-flash'];
=======
Stories: 2-3 short English sentences, no brackets or quotation marks, then an Uzbek translation.
>>>>>>> 823cafe (Improve Gemini AI fallback, rate limiting and 3D flashcard text)

Quizzes: all questions, options, and explanations in Uzbek.

New words: correct spelling; return the closest correct spelling if needed; give only a very short Uzbek meaning (1-5 words), not a definition.`;

export const DEFAULT_AI_MODEL = MODEL_FALLBACK_ORDER[0];
export const FALLBACK_AI_MODELS: readonly string[] = MODEL_FALLBACK_ORDER;

// ─────────────────────────────────────────────
// 3. Queue, Rate-Limited, Caching, Fallback AI Executor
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
  const systemInstruction = options.systemInstruction
    ? `${GLOBAL_AI_RULES}\n\n${options.systemInstruction}`
    : GLOBAL_AI_RULES;

  return aiFallbackService.execute(prompt, {
    systemInstruction,
    maxTokens,
    preferredModel: options.preferredModel,
    responseMimeType: 'application/json',
    parseJson: true,
  });
}

// ─────────────────────────────────────────────
// 4. High-Level Optimized AI Services
// ─────────────────────────────────────────────

/**
 * 1. Autofill Word with 1-hour Normalized Prompt Caching & 500 max tokens
 * Applied rules:
 * - Use simple English (A2-B1). Be concise.
 * - New words: correct spelling; return the closest correct spelling if needed; give only a very short Uzbek meaning (1-5 words), not a definition.
 */
export async function generateWordAutofill(word: string): Promise<{
  word: string;
  meaning: string;
  example: string;
  cefr: string;
  mnemonic: string;
}> {
  const normalizedWord = word.trim();
  const prompt = `${GLOBAL_AI_RULES}

Input word: "${normalizedWord}".

Instructions:
1. Correct spelling: Check the spelling of "${normalizedWord}". If it is misspelled, return the closest correct English spelling in the "word" field. If already correct, return it as is.
2. Meaning: Give ONLY a very short Uzbek meaning (1-5 words), NOT a definition, in the "meaning" field.
3. Example: Provide 1 concise modern example sentence in simple English (A2-B1 level).
4. CEFR: State the CEFR level (A1, A2, B1, B2, C1, or C2).
5. Mnemonic: Short memorable tip in Uzbek.

Return strictly in JSON format:
{
  "word": "correct English spelling",
  "meaning": "juda qisqa o'zbekcha ma'nosi (1-5 ta so'z, ta'rif emas)",
  "example": "simple A2-B1 example sentence",
  "cefr": "A2",
  "mnemonic": "qisqa mnemonika"
}`;

  const result = await executeAiWithRetry(prompt, {
    systemInstruction: `${GLOBAL_AI_RULES}\n\nSiz lug'at mutaxassisiz. Yangi so'zlar uchun: imloni tekshirib to'g'rilang (eng yaqin to'g'ri variantini "word" maydonida bering), ma'nosiga ta'rif emas, faqat 1-5 so'zdan iborat juda qisqa o'zbekcha ma'no bering. Sodda ingliz tilidan (A2-B1) foydalaning va qisqa (concise) bo'ling. Faqat JSON formatda javob qaytaring.`,
    maxTokens: 500,
    preferredModel: DEFAULT_AI_MODEL,
  });

  if (result && !result.word) {
    return { ...result, word: normalizedWord };
  }

  return result;
}

/**
 * 2. Quiz Generator with 1-hour Normalized Prompt Caching & 600 max tokens
 * Applied rules:
 * - Use simple English (A2-B1). Be concise.
 * - Quizzes: all questions, options, and explanations in Uzbek.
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
  const prompt = `${GLOBAL_AI_RULES}

Foydalanuvchining lug'atidagi so'zlar: [${wordList}]. Daraja: ${level}.
Ushbu so'zlardan biri asosida 1 ta qiziqarli ko'p variantli test savoli (quiz) tuz. 4 ta variant va 1 ta to'g'ri javob bo'lsin.

QAT'IY QOIDALAR:
- Barcha savollar (questionText), variantlar (options) va tushuntirishlar (explanation) FAQAT O'ZBEK TILIDA bo'lishi shart!
- Sodda ingliz tili (A2-B1) darajasiga mos bo'lsin. Qisqa va lo'nda (concise) bo'lsin.

JSON format:
{
  "targetWord": "o'rganilayotgan inglizcha so'z",
  "questionText": "O'zbek tilidagi aniq savol matni",
  "options": ["o'zbekcha variant 1", "o'zbekcha variant 2", "o'zbekcha variant 3", "o'zbekcha variant 4"],
  "correctAnswer": "to'g'ri o'zbekcha variant",
  "explanation": "O'zbek tilidagi qisqa tushuntirish"
}`;

  return executeAiWithRetry(prompt, {
    systemInstruction: `${GLOBAL_AI_RULES}\n\nViktorinalar uchun qoida: Barcha savollar, javob variantlari va tushuntirishlar mutlaqo O'ZBEK TILIDA bo'lsin. Sodda ingliz tili (A2-B1) darajasiga mos bo'lsin va qisqa (concise) bo'ling. Faqat JSON formatda javob bering.`,
    maxTokens: 600,
    preferredModel: DEFAULT_AI_MODEL,
  });
}

/**
 * 3. Story Generator with 1-hour Normalized Prompt Caching & 1200 max tokens
 * Applied rules:
 * - Use simple English (A2-B1). Be concise.
 * - Stories: 2-3 short English sentences, no brackets or quotation marks, then an Uzbek translation.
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
  const prompt = `${GLOBAL_AI_RULES}

Janr: "${genre}" ${theme ? `Mavzu: "${theme}"` : ''}. So'zlar: ${wordList}.

Hikoya tuzish bo'yicha qat'iy qoidalar:
- Sodda ingliz tilidan (A2-B1) foydalaning. Qisqa va lo'nda (concise) bo'ling.
- Hikoya matni: Aniq 2-3 ta qisqa inglizcha gap, undan keyin o'zbekcha tarjimasi berilsin.
- Hech qanday qavs [ ] yoki ( ), qo'shtirnoq " " yoki ' ' ISHLATILMASIN (no brackets or quotation marks).

JSON format:
{
  "title": "Hikoya sarlavhasi",
  "story": "2-3 short English sentences without brackets or quotation marks.\n\nO'zbekcha tarjimasi.",
  "usedWords": ["ishlatilgan so'zlar"]
}`;

  const result = await executeAiWithRetry(prompt, {
    systemInstruction: `${GLOBAL_AI_RULES}\n\nHikoyalar uchun qoida: Sodda ingliz tilida (A2-B1) 2-3 ta qisqa gap yozing, hech qanday qavs yoki qo'shtirnoq ishlatmang, so'ng o'zbekcha tarjimasini bering. Qisqa (concise) bo'ling. Faqat JSON formatda javob bering.`,
    maxTokens: 1200,
    preferredModel: DEFAULT_AI_MODEL,
  });

  if (result && typeof result.story === 'string') {
    return {
      ...result,
      story: result.story.replace(/[[\]()""'']/g, ''),
    };
  }

  return result;
}
