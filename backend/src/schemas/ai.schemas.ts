import { z, ZodSchema, ZodError } from 'zod';
import { Request, Response, NextFunction } from 'express';

// ─────────────────────────────────────────────
// 1. Prompt Injection Sanitizer
// ─────────────────────────────────────────────
const PROMPT_INJECTION_KEYWORDS = [
  /\bignore\s+(previous|all)\s+instructions?\b/gi,
  /\bforget\s+(previous|all)\s+instructions?\b/gi,
  /\bsystem\s*:\s*/gi,
  /\bassistant\s*:\s*/gi,
  /\buser\s*:\s*/gi,
  /\binstruction\s*:\s*/gi,
  /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
  /<\/?[^>]+(>|$)/g, // Strips HTML tags
  /`{3,}/g,          // Strips markdown block breakers
  /\[INST\]/gi,
  /\[\/INST\]/gi,
  /<\|im_start\|>/gi,
  /<\|im_end\|>/gi,
];

export function sanitizePromptInput(input: string): string {
  if (typeof input !== 'string') return '';
  let sanitized = input.trim();
  for (const pattern of PROMPT_INJECTION_KEYWORDS) {
    sanitized = sanitized.replace(pattern, ' ');
  }
  return sanitized.replace(/\s+/g, ' ').trim();
}

// ─────────────────────────────────────────────
// 2. Zod Validation Schemas
// ─────────────────────────────────────────────
const WORD_REGEX = /^[a-zA-Z\s\-']+$/;

export const autofillSchema = z.object({
  word: z
    .string({ message: "So'z kiritilishi shart." })
    .trim()
    .min(1, "So'z bo'sh bo'lmasligi kerak.")
    .max(50, "So'z uzunligi 50 belgidan oshmasligi kerak.")
    .regex(WORD_REGEX, "So'z faqat harflar, chiziqcha va probellardan iborat bo'lishi kerak.")
    .transform(sanitizePromptInput),
});

export const quizSchema = z.object({
  words: z
    .array(
      z
        .string()
        .trim()
        .min(1, "So'z bo'sh bo'lmasligi kerak.")
        .max(50, "Har bir so'z 50 belgidan oshmasligi kerak.")
        .regex(WORD_REGEX, "So'zda noto'g'ri belgilar mavjud.")
        .transform(sanitizePromptInput)
    )
    .max(20, "Ko'pi bilan 20 ta so'z yuborish mumkin.")
    .optional(),
  level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']).optional().default('B2'),
});

export const storySchema = z.object({
  words: z
    .array(
      z
        .string()
        .trim()
        .min(1, "So'z bo'sh bo'lmasligi kerak.")
        .max(50, "Har bir so'z 50 belgidan oshmasligi kerak.")
        .regex(WORD_REGEX, "So'zda noto'g'ri belgilar mavjud.")
        .transform(sanitizePromptInput)
    )
    .max(15, "Hikoya uchun ko'pi bilan 15 ta so'z kiritish mumkin.")
    .optional(),
  theme: z
    .string()
    .trim()
    .max(100, "Mavzu 100 belgidan oshmasligi kerak.")
    .transform(sanitizePromptInput)
    .optional(),
  genre: z
    .string()
    .trim()
    .max(50, "Janr 50 belgidan oshmasligi kerak.")
    .transform(sanitizePromptInput)
    .optional()
    .default('daily conversation'),
});

export type AutofillInput = z.infer<typeof autofillSchema>;
export type QuizInput = z.infer<typeof quizSchema>;
export type StoryInput = z.infer<typeof storySchema>;

// ─────────────────────────────────────────────
// 3. Validation Middleware
// ─────────────────────────────────────────────
export function validateAIInput(schema: ZodSchema<any>) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      req.body = await schema.parseAsync(req.body);
      next();
    } catch (error: any) {
      if (error instanceof ZodError || error?.issues || error?.errors) {
        const issues: any[] = error.issues || error.errors || [];
        const formattedErrors = issues.map((err: any) => ({
          field: Array.isArray(err.path) ? err.path.join('.') : String(err.path || ''),
          message: err.message,
        }));
        return res.status(400).json({
          error: "Noto'g'ri so'rov parametrlari.",
          details: formattedErrors,
        });
      }
      return res.status(400).json({ error: "So'rovni tekshirishda xatolik." });
    }
  };
}
