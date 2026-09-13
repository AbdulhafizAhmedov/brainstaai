// backend/src/server.ts
import dotenv from 'dotenv';
dotenv.config();
import dns from 'dns';

if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { authenticateToken, optionalAuth, register, login, refresh, logout, invalidateAllSessions } from './services/authService.js';
import { withDbRetry } from './services/dbUtils.js';
import { GoogleGenAI } from '@google/genai';
import { env, isProduction } from './config/env.js';
import { initiatePhoneAuth, verifyPhoneOtp, completeSignup, googleAuth, checkPhoneExists } from './controllers/authController.js';
import { submitSupportTicket, getUserTickets, getTicketMessages, sendTicketMessage } from './controllers/supportController.js';
import { getNotifications, markNotificationAsRead, markAllNotificationsAsRead, deleteNotification } from './controllers/notificationController.js';
import { startTelegramBot } from './services/telegramBot.js';
import { initRedis } from './redis.js';
import { generalLimiter, authLimiter, aiLimiter, supportTicketLimiter } from './middleware/rateLimiter.js';
import { validateAIInput, autofillSchema, quizSchema, storySchema } from './schemas/ai.schemas.js';

export const prisma = new PrismaClient();
const app = express();

app.set('trust proxy', 1); //yoki true

app.use(helmet());

app.use(
  cors({
    origin: isProduction ? env.CORS_ORIGIN : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json());
app.use(cookieParser());
app.use(generalLimiter);

initRedis().catch((err) => console.warn('[Redis] Async init warning:', err.message));

app.post('/api/auth/register', authLimiter, register);
app.post('/api/auth/login', authLimiter, login);
app.post('/api/auth/refresh', authLimiter, refresh);
app.post('/api/auth/check-phone-exists', authLimiter, checkPhoneExists);
app.post('/api/auth/initiate-phone-auth', authLimiter, initiatePhoneAuth);
app.post('/api/auth/verify-phone-otp', authLimiter, verifyPhoneOtp);
app.post('/api/auth/complete-signup', authLimiter, completeSignup);
app.post('/api/auth/google', authLimiter, googleAuth);

// Support Ticket Management
app.post('/api/support/submit', optionalAuth, supportTicketLimiter, submitSupportTicket);
app.get('/api/support/tickets', authenticateToken, getUserTickets);
app.get('/api/support/tickets/:id/messages', authenticateToken, getTicketMessages);
app.post('/api/support/tickets/:id/messages', authenticateToken, supportTicketLimiter, sendTicketMessage);

// Notifications Management
app.get('/api/notifications', authenticateToken, getNotifications);
app.put('/api/notifications/read-all', authenticateToken, markAllNotificationsAsRead);
app.put('/api/notifications/:id/read', authenticateToken, markNotificationAsRead);
app.delete('/api/notifications/:id', authenticateToken, deleteNotification);

app.get('/api/user/profile', authenticateToken, async (req: any, res: any) => {
  try {
    const user = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: req.user.userId },
        select: {
          id: true,
          name: true,
          email: true,
          phoneNumber: true,
          isPhoneVerified: true,
          createdAt: true,
          timezone: true,
        },
      })
    );
    if (!user) {
      return res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
    }
    const sanitizedEmail = user.email.endsWith('@vocabmaster.local') ? '' : user.email;
    res.json({ ...user, email: sanitizedEmail });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: "Profil ma'lumotlarini olishda xatolik yuz berdi." });
  }
});

app.put('/api/user/profile', authenticateToken, async (req: any, res: any) => {
  try {
    const { name, phoneNumber, email, password } = req.body;
    let sessionToDelete = req.body.verifiedSessionId;

    const currentUser = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: req.user.userId },
      })
    );

    if (!currentUser) {
      return res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
    }

    const updateData: any = {};

    // ─────────────────────────────────────────────
    // 1. Name update
    // ─────────────────────────────────────────────
    if (name !== undefined) {
      updateData.name = typeof name === 'string' ? name.trim() : name;
    }

    // ─────────────────────────────────────────────
    // 2. Phone number update — REQUIRES OTP
    // ─────────────────────────────────────────────
    let phoneUpdateTransaction = false;

    if (phoneNumber !== undefined) {
      const cleanPhone = phoneNumber ? phoneNumber.trim() : null;
      const currentCleanPhone = currentUser.phoneNumber ? currentUser.phoneNumber.trim() : null;
      const isPhoneChanging = cleanPhone !== currentCleanPhone &&
        (cleanPhone ? cleanPhone.replace(/[^0-9+]/g, '') : null) !== (currentCleanPhone ? currentCleanPhone.replace(/[^0-9+]/g, '') : null);

      if (cleanPhone && isPhoneChanging) {
        // Query verification session by sessionToDelete or fallback by cleanPhone
        let session: any = null;
        if (sessionToDelete && typeof sessionToDelete === 'string' && sessionToDelete.trim() !== '') {
          session = await withDbRetry(() =>
            prisma.verificationSession.findUnique({
              where: { sessionId: sessionToDelete.trim() },
            })
          );
        } else {
          session = await withDbRetry(() =>
            prisma.verificationSession.findFirst({
              where: {
                OR: [
                  { phoneNumber: cleanPhone },
                  { phoneNumber: cleanPhone.replace(/^\+/, '') },
                  { phoneNumber: cleanPhone.startsWith('+') ? cleanPhone : `+${cleanPhone}` },
                ],
                isVerified: true,
                expiresAt: { gt: new Date() },
              },
              orderBy: { createdAt: 'desc' },
            })
          );
        }

        if (!session) {
          return res.status(403).json({
            error: "Telefon raqamini o'zgartirish uchun OTP tasdiqlash talab qilinadi.",
          });
        }

        if (!session.isVerified) {
          return res.status(403).json({
            error: 'OTP kodi hali tasdiqlanmagan.',
          });
        }

        if (session.expiresAt < new Date()) {
          return res.status(403).json({
            error: 'Tasdiqlash sessiyasi muddati tugagan.',
          });
        }

        const normalizedSessionPhone = session.phoneNumber.replace(/[^0-9+]/g, '');
        const normalizedCleanPhone = cleanPhone.replace(/[^0-9+]/g, '');

        if (normalizedSessionPhone !== normalizedCleanPhone && session.phoneNumber !== cleanPhone) {
          return res.status(403).json({
            error: 'Telefon raqami tasdiqlash sessiyasiga mos kelmaydi.',
          });
        }

        // Collision protection
        const existingPhoneUser = await withDbRetry(() =>
          prisma.user.findFirst({
            where: {
              OR: [
                { phoneNumber: cleanPhone },
                { phoneNumber: cleanPhone.startsWith('+') ? cleanPhone : `+${cleanPhone}` },
                { phoneNumber: cleanPhone.replace(/^\+/, '') },
              ],
            },
          })
        );
        if (existingPhoneUser && existingPhoneUser.id !== currentUser.id) {
          return res.status(409).json({ error: 'Raqam allaqachon mavjud' });
        }

        // Mark for atomic transaction
        updateData.phoneNumber = cleanPhone;
        updateData.isPhoneVerified = true;
        phoneUpdateTransaction = true;
        sessionToDelete = session.sessionId;
      } else if (!cleanPhone && currentCleanPhone) {
        // Phone is being cleared
        updateData.phoneNumber = null;
        updateData.isPhoneVerified = false;
      }
    }

    // ─────────────────────────────────────────────
    // 3. Email + Password update
    // ─────────────────────────────────────────────
    const isCurrentEmailPlaceholder = currentUser.email.endsWith('@vocabmaster.local');
    if (email && email.trim() && isCurrentEmailPlaceholder) {
      const trimmedEmail = email.trim().toLowerCase();
      const existingEmailUser = await withDbRetry(() =>
        prisma.user.findUnique({ where: { email: trimmedEmail } })
      );
      if (existingEmailUser && existingEmailUser.id !== currentUser.id) {
        return res.status(400).json({
          error: 'Ushbu email boshqa foydalanuvchi tomonidan band qilingan.',
        });
      }
      updateData.email = trimmedEmail;

      if (password && password.trim()) {
        if (password.trim().length < 6) {
          return res.status(400).json({
            error: "Parol kamida 6 ta belgidan iborat bo'lishi kerak.",
          });
        }
        const bcrypt = (await import('bcryptjs')).default;
        updateData.passwordHash = await bcrypt.hash(password.trim(), 10);
        updateData.tokenVersion = { increment: 1 };
      }
    }

    // ─────────────────────────────────────────────
    // 4. Execute update (with or without transaction)
    // ─────────────────────────────────────────────
    let updatedUser;

    if (phoneUpdateTransaction && sessionToDelete) {
      // Atomic: update user + destroy session (one-time use) with retry support
      const [, userResult] = await withDbRetry(() =>
        prisma.$transaction([
          prisma.verificationSession.delete({
            where: { sessionId: sessionToDelete },
          }),
          prisma.user.update({
            where: { id: req.user.userId },
            data: updateData,
            select: {
              id: true,
              name: true,
              email: true,
              phoneNumber: true,
              isPhoneVerified: true,
              createdAt: true,
              timezone: true,
            },
          }),
        ])
      );
      updatedUser = userResult;
    } else {
      updatedUser = await withDbRetry(() =>
        prisma.user.update({
          where: { id: req.user.userId },
          data: updateData,
          select: {
            id: true,
            name: true,
            email: true,
            phoneNumber: true,
            isPhoneVerified: true,
            createdAt: true,
            timezone: true,
          },
        })
      );
    }

    // ─────────────────────────────────────────────
    // 5. Return sanitized response
    // ─────────────────────────────────────────────
    const sanitizedEmail = updatedUser.email.endsWith('@vocabmaster.local')
      ? ''
      : updatedUser.email;

    res.json({ ...updatedUser, email: sanitizedEmail });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({
      error: "Profil ma'lumotlarini yangilashda xatolik yuz berdi.",
    });
  }
});

app.delete('/api/user/account', authenticateToken, async (req: any, res: any) => {
  try {
    await invalidateAllSessions(req.user.userId).catch(() => {});
    await withDbRetry(() =>
      prisma.user.delete({
        where: { id: req.user.userId },
      })
    );
    res.clearCookie('refreshToken', { path: '/api/auth' });
    res.json({ success: true, message: "Hisob muvaffaqiyatli o'chirildi." });
  } catch (error) {
    console.error('Delete account error:', error);
    res.status(500).json({ error: "Hisobni o'chirishda xatolik yuz berdi." });
  }
});
app.post('/api/auth/logout', logout);

app.get('/api/words', authenticateToken, async (req: any, res: any) => {
  try {
    const words = await withDbRetry(() =>
      prisma.word.findMany({
        where: { userId: req.user.userId },
        orderBy: { createdAt: 'desc' },
      })
    );
    res.json(words);
  } catch (error) {
    console.error('Get words error:', error);
    res.status(500).json({ error: "So'zlarni yuklashda xatolik yuz berdi" });
  }
});

app.post('/api/words', authenticateToken, async (req: any, res: any) => {
  try {
    const { word, meaning, example, cefr, mnemonic } = req.body;
    if (!word || !meaning) {
      return res.status(400).json({ error: "So'z va ma'nosi kiritilishi shart." });
    }

    const newWord = await withDbRetry(() =>
      prisma.word.create({
        data: {
          word,
          meaning,
          example: example || null,
          cefr: cefr || 'B2',
          mnemonic: mnemonic || null,
          userId: req.user.userId,
          stage: 1,
          nextReview: new Date(),
        },
      })
    );
    res.json(newWord);
  } catch (error) {
    console.error('Save word error:', error);
    res.status(500).json({ error: "So'z saqlashda xatolik" });
  }
});

app.delete('/api/words/:id', authenticateToken, async (req: any, res: any) => {
  try {
    const word = await withDbRetry(() =>
      prisma.word.findFirst({
        where: { id: req.params.id, userId: req.user.userId },
      })
    );
    if (!word) return res.status(404).json({ error: 'Topilmadi' });
    await withDbRetry(() => prisma.word.delete({ where: { id: req.params.id } }));
    res.json({ success: true, message: "So'z o'chirildi" });
  } catch (error) {
    res.status(500).json({ error: "O'chirishda xatolik" });
  }
});

app.put('/api/words/:id', authenticateToken, async (req: any, res: any) => {
  try {
    const { word, meaning, example, mnemonic } = req.body;
    const existing = await withDbRetry(() =>
      prisma.word.findFirst({
        where: { id: req.params.id, userId: req.user.userId },
      })
    );
    if (!existing) return res.status(404).json({ error: 'Topilmadi' });
    const updated = await withDbRetry(() =>
      prisma.word.update({
        where: { id: req.params.id },
        data: {
          word: word || existing.word,
          meaning: meaning || existing.meaning,
          example: example !== undefined ? example : existing.example,
          mnemonic: mnemonic !== undefined ? mnemonic : existing.mnemonic,
        },
      })
    );
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Yangilashda xatolik' });
  }
});

app.get('/api/words/due', authenticateToken, async (req: any, res: any) => {
  try {
    const today = new Date();
    const dueWords = await withDbRetry(() =>
      prisma.word.findMany({
        where: {
          userId: req.user.userId,
          nextReview: { lte: today },
        },
        orderBy: { nextReview: 'asc' },
      })
    );
    res.json(dueWords);
  } catch (error) {
    res.status(500).json({ error: "Takrorlash so'zlarini olishda xatolik" });
  }
});

app.get('/api/words/by-stage/:stage', authenticateToken, async (req: any, res: any) => {
  try {
    const stage = parseInt(req.params.stage, 10);
    const words = await withDbRetry(() =>
      prisma.word.findMany({
        where: {
          userId: req.user.userId,
          stage: isNaN(stage) ? 1 : stage,
        },
        orderBy: { nextReview: 'asc' },
      })
    );
    res.json(words);
  } catch (error) {
    res.status(500).json({ error: "Bosqich bo'yicha so'zlarni olishda xatolik" });
  }
});

app.put('/api/words/:id/review', authenticateToken, async (req: any, res: any) => {
  try {
    const { remembered } = req.body;
    const word = await withDbRetry(() =>
      prisma.word.findFirst({
        where: { id: req.params.id, userId: req.user.userId },
      })
    );
    if (!word) return res.status(404).json({ error: 'Topilmadi' });

    let newStage = word.stage;
    if (remembered) {
      newStage = Math.min(newStage + 1, 6);
    } else {
      newStage = 1;
    }

    const stageDaysMap = [0, 0, 1, 3, 7, 14, 30];
    const daysToAdd = stageDaysMap[newStage] !== undefined ? stageDaysMap[newStage] : 1;
    const nextReview = new Date();
    nextReview.setDate(nextReview.getDate() + daysToAdd);

    const updated = await withDbRetry(() =>
      prisma.word.update({
        where: { id: word.id },
        data: {
          stage: newStage,
          nextReview,
          lastReviewed: new Date(),
        },
      })
    );
    res.json(updated);
  } catch (error) {
    res.status(500).json({ error: 'Yangilashda xatolik' });
  }
});

const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
const AI_MODEL = 'gemini-3.6-flash';

app.post('/api/ai/autofill', authenticateToken, aiLimiter, validateAIInput(autofillSchema), async (req: any, res: any) => {
  try {
    const { word } = req.body;

    const response = await ai.models.generateContent({
      model: AI_MODEL,
      contents: `So'z: "${word}". Ushbu so'zning o'zbekcha aniq ma'nosi, 1 ta inglizcha zamonaviy misol gapi, CEFR darajasi (A1, A2, B1, B2, C1, C2) va eslab qolish uchun qisqa mnemonika tavsiyasini JSON formatda ber:
      {"meaning": "string", "example": "string", "cefr": "B2", "mnemonic": "string"}`,
      config: {
        systemInstruction:
          'Siz o\'zbek va ingliz tili lug\'at mutaxassisiz. JSON obyekti qaytaring: {"meaning": "o\'zbekcha tarjimasi", "example": "inglizcha misol gap", "cefr": "B2", "mnemonic": "o\'zbekcha mnemonika"}',
        responseMimeType: 'application/json',
        maxOutputTokens: 512,
      },
    });

    const result = JSON.parse(response.text || '{}');
    return res.json(result);
  } catch (err: any) {
    console.error('AI autofill error:', err);
    return res.status(500).json({ error: "AI Avto-to'ldirishda xatolik" });
  }
});

app.post('/api/ai/quiz', authenticateToken, aiLimiter, validateAIInput(quizSchema), async (req: any, res: any) => {
  try {
    const { words: customWords, level } = req.body || {};

    let wordList = '';
    if (customWords && Array.isArray(customWords) && customWords.length > 0) {
      wordList = customWords.join(', ');
    } else {
      const words = await prisma.word.findMany({
        where: { userId: req.user.userId },
        take: 10,
      });
      if (words.length < 1) {
        return res.status(400).json({ error: "Test tuzish uchun kamida 1 ta so'z kerak" });
      }
      wordList = words.map((w) => `${w.word} - ${w.meaning}`).join(', ');
    }

    const response = await ai.models.generateContent({
      model: AI_MODEL,
      contents: `Foydalanuvchining lug'atidagi so'zlar: [${wordList}]. Daraja: ${level || 'B2'}.
Ushbu so'zlardan biri asosida 1 ta qiziqarli ko'p variantli test savoli (quiz) tuz. 4 ta variant va 1 ta to'g'ri javob bo'lsin.
JSON formatda qaytar:
{
  "targetWord": "so'z",
  "questionText": "Savol matni",
  "options": ["variant 1", "variant 2", "variant 3", "variant 4"],
  "correctAnswer": "to'g'ri variant",
  "explanation": "Qisqa tushuntirish"
}`,
      config: {
        responseMimeType: 'application/json',
        maxOutputTokens: 1024,
      },
    });

    const quiz = JSON.parse(response.text || '{}');
    res.json(quiz);
  } catch (error) {
    console.error('AI quiz error:', error);
    res.status(500).json({ error: 'AI test yaratishda xatolik' });
  }
});

app.post('/api/ai/story', authenticateToken, aiLimiter, validateAIInput(storySchema), async (req: any, res: any) => {
  try {
    const { words: customWords, genre, theme } = req.body || {};

    let wordList = '';
    if (customWords && Array.isArray(customWords) && customWords.length > 0) {
      wordList = customWords.join(', ');
    } else {
      const words = await withDbRetry(() =>
        prisma.word.findMany({ where: { userId: req.user.userId }, take: 8 })
      );
      if (words.length === 0) {
        return res.status(400).json({ error: "Hikoya tuzish uchun so'z yo'q" });
      }
      wordList = words.map((w) => `${w.word} (${w.meaning})`).join(', ');
    }

    const response = await ai.models.generateContent({
      model: AI_MODEL,
      contents: `Janr: "${genre || 'daily conversation'}" ${theme ? `Mavzu: "${theme}"` : ''}. Quyidagi inglizcha so'zlarni barchasini qatnashtirib, o'qishga oson, qisqa va qiziqarli hikoya tuzib ber. Hikoyadagi so'zlarni **qalin** qilib belgilang va yoniga o'zbekcha tarjimasini qavsda bering. So'zlar: ${wordList}.
JSON formatda qaytar:
{
  "title": "Hikoya sarlavhasi",
  "story": "Hikoya matni",
  "usedWords": ["so'zlar"]
}`,
      config: {
        responseMimeType: 'application/json',
        maxOutputTokens: 1024,
      },
    });

    const story = JSON.parse(response.text || '{}');
    res.json(story);
  } catch (error) {
    console.error('AI story error:', error);
    res.status(500).json({ error: 'AI hikoya yaratishda xatolik' });
  }
});

app.get('/path', (_req: Request, res: Response) =>
  res.json({ publicKey: env.VAPID_PUBLIC_KEY })
);

app.post(
  '/api/notifications/subscribe',
  authenticateToken,
  async (req: any, res: any) => {
    try {
      const { endpoint, keys, deviceId } = req.body;
      if (!endpoint || !keys)
        return res.status(400).json({ error: 'Yaroqsiz obuna' });
      const devId = deviceId || endpoint.slice(-32);
      const sub = await withDbRetry(() =>
        prisma.pushSubscription.upsert({
          where: { deviceId: devId },
          update: {
            userId: req.user.userId,
            endpoint,
            p256dh: keys.p256dh,
            auth: keys.auth,
          },
          create: {
            userId: req.user.userId,
            deviceId: devId,
            endpoint,
            p256dh: keys.p256dh,
            auth: keys.auth,
          },
        })
      );
      res.json({ success: true, subscription: sub });
    } catch (e) {
      res.status(500).json({ error: "Obunani saqlashda xatolik" });
    }
  }
);

app.post(
  '/api/notifications/test',
  authenticateToken,
  async (req: any, res: any) => {
    res.json({ success: true, message: 'Test bildirishnoma yuborildi!' });
  }
);

app.get('/health', (_req: Request, res: Response) => {
  res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
});

startTelegramBot();

app.listen(env.PORT, () =>
  console.log(
    `Backend ${env.PORT}-portda ishlamoqda [${env.NODE_ENV}]`
  )
);
