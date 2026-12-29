import { Router, Request, Response, RequestHandler } from 'express';
import {
  AuthService,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_OPTIONS,
} from '../services/authService.js';
import { env } from '../config/env.js';
import { withDbRetry } from '../services/dbUtils.js';
import {
  verifyTelegramInitData,
  getAccountDisplayInfo,
  serializeUser,
} from '../utils/telegramAuth.js';

function getBotToken(): string {
  return env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
}

const passthrough: RequestHandler = (_req, _res, next) => next();

export function createAuthRouter(prisma: any, requireAuth: any, rateLimitMiddleware: RequestHandler = passthrough) {
  const router = Router();

  /**
   * POST /api/auth/telegram-check
   * Checks whether a verified Telegram Mini App user already has a linked account
   * in the database WITHOUT creating a session or setting auth cookies.
   */
  router.post('/telegram-check', rateLimitMiddleware, async (req: Request, res: Response) => {
    try {
      const { initData } = req.body;
      if (!initData || typeof initData !== 'string') {
        return res.status(400).json({ error: 'initData majburiy', found: false });
      }

      const botToken = getBotToken();
      if (!botToken) {
        return res.status(500).json({ error: 'TELEGRAM_BOT_TOKEN sozlanmagan', found: false });
      }

      const tgUser = verifyTelegramInitData(initData, botToken);
      if (!tgUser?.id) {
        return res.status(401).json({ error: 'Yaroqsiz Telegram initData', found: false });
      }

      const telegramId = BigInt(tgUser.id);
      const user: any = await withDbRetry(() =>
        prisma.user.findUnique({
          where: { telegramId },
          select: {
            id: true,
            name: true,
            email: true,
            phoneNumber: true,
            googleId: true,
            avatar: true,
          },
        })
      );

      if (!user) {
        return res.status(200).json({ found: false });
      }

      const displayInfo = getAccountDisplayInfo(user);
      if (!displayInfo) {
        return res.status(200).json({ found: false });
      }

      return res.status(200).json({
        found: true,
        account: {
          id: user.id,
          name: user.name ?? null,
          avatar: user.avatar ?? null,
          displayType: displayInfo.displayType,
          displayValue: displayInfo.displayValue,
        },
      });
    } catch (err: any) {
      console.error('[telegram-check] error:', err);
      if (err?.message?.includes("Can't reach database server") || err?.code === 'P1001') {
        return res.status(503).json({
          found: false,
          error: "Ma'lumotlar bazasiga ulanishda vaqtinchalik uzilish bo'ldi.",
        });
      }
      return res.status(500).json({
        found: false,
        error: 'Telegram akkauntni tekshirishda server xatosi.',
      });
    }
  });

  /**
   * POST /api/auth/telegram-miniapp
   * Completes one-click login AFTER the user confirms in the Mini App modal.
   */
  router.post('/telegram-miniapp', rateLimitMiddleware, async (req: Request, res: Response) => {
    try {
      const { initData } = req.body;
      if (!initData || typeof initData !== 'string') {
        return res.status(400).json({ message: 'initData majburiy', error: 'initData majburiy' });
      }

      const botToken = getBotToken();
      if (!botToken) {
        return res.status(500).json({
          message: 'TELEGRAM_BOT_TOKEN sozlanmagan',
          error: 'TELEGRAM_BOT_TOKEN sozlanmagan',
        });
      }

      const tgUser = verifyTelegramInitData(initData, botToken);
      if (!tgUser?.id) {
        return res.status(401).json({
          message: 'Yaroqsiz Telegram initData',
          error: 'Yaroqsiz Telegram initData',
        });
      }

      const telegramId = BigInt(tgUser.id);

      const user: any = await withDbRetry(() =>
        prisma.user.findUnique({ where: { telegramId } })
      );

      if (!user) {
        return res.status(404).json({
          code: 'TELEGRAM_NOT_LINKED',
          message:
            'Bu Telegram ID mavjud telefon, email yoki Google akkauntga ulanmagan. Avval tizimga kiring va akkauntni ulang.',
          error:
            'Bu Telegram ID mavjud telefon, email yoki Google akkauntga ulanmagan. Avval tizimga kiring va akkauntni ulang.',
        });
      }

      const { accessToken, refreshToken } = await AuthService.generateTokens(user.id);
      res.cookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTIONS);

      return res.json({
        token: accessToken,
        accessToken,
        user: serializeUser(user),
      });
    } catch (err: any) {
      console.error('[telegram-miniapp] error:', err);
      if (err?.message?.includes("Can't reach database server") || err?.code === 'P1001') {
        return res.status(503).json({
          message: "Ma'lumotlar bazasiga ulanishda vaqtinchalik uzilish bo'ldi. Qayta urinib ko'ring.",
          error: "Ma'lumotlar bazasiga ulanishda vaqtinchalik uzilish bo'ldi. Qayta urinib ko'ring.",
        });
      }
      return res.status(500).json({
        message: 'Telegram Mini App avtorizatsiyasida server xatosi.',
        error: 'Telegram Mini App avtorizatsiyasida server xatosi.',
      });
    }
  });

  // Mavjud Email/Google akkauntni Mini App telegramId bilan bog'lash
  router.post('/link-telegram', rateLimitMiddleware, requireAuth, async (req: Request, res: Response) => {
    try {
      const { initData } = req.body;
      if (!initData || typeof initData !== 'string') {
        return res.status(400).json({ message: 'initData majburiy', error: 'initData majburiy' });
      }

      const botToken = getBotToken();
      if (!botToken) {
        return res.status(500).json({
          message: 'TELEGRAM_BOT_TOKEN sozlanmagan',
          error: 'TELEGRAM_BOT_TOKEN sozlanmagan',
        });
      }

      const tgUser = verifyTelegramInitData(initData, botToken);
      if (!tgUser?.id) {
        return res.status(401).json({
          message: 'Yaroqsiz Telegram initData',
          error: 'Yaroqsiz Telegram initData',
        });
      }

      const telegramId = BigInt(tgUser.id);
      const currentUserId = (req as any).user?.userId;

      const [existingOwner, currentUser]: [any, any] = await Promise.all([
        withDbRetry<any>(() => prisma.user.findUnique({ where: { telegramId } })),
        withDbRetry<any>(() =>
          prisma.user.findUnique({
            where: { id: currentUserId },
            select: { id: true, telegramId: true },
          })
        ),
      ]);

      if (!currentUser) {
        return res.status(404).json({
          message: 'Foydalanuvchi topilmadi',
          error: 'Foydalanuvchi topilmadi',
        });
      }

      if (existingOwner && existingOwner.id !== currentUserId) {
        return res.status(409).json({
          message: 'Bu Telegram akkaunt boshqa profilga ulangan',
          error: 'Bu Telegram akkaunt boshqa profilga ulangan',
        });
      }

      if (currentUser.telegramId != null && currentUser.telegramId !== telegramId) {
        return res.status(409).json({
          message: 'Bu profil allaqachon boshqa Telegram akkauntga ulangan',
          error: 'Bu profil allaqachon boshqa Telegram akkauntga ulangan',
        });
      }

      const updated = await withDbRetry(() =>
        prisma.user.update({
          where: { id: currentUserId },
          data: { telegramId },
        })
      );

      return res.json({
        user: serializeUser(updated),
      });
    } catch (err: any) {
      console.error('[link-telegram] error:', err);
      return res.status(500).json({
        message: 'Telegram akkauntni ulashda xatolik',
        error: 'Telegram akkauntni ulashda xatolik',
      });
    }
  });

  return router;
}
