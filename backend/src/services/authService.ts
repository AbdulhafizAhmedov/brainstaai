// backend/src/services/authService.ts
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../server.js';
import { withDbRetry } from './dbUtils.js';
import { env, isProduction } from '../config/env.js';
import { resolveVerifiedTelegramId, serializeUser } from '../utils/telegramAuth.js';

const SALT_ROUNDS = 10;

export const REFRESH_COOKIE_NAME = 'refreshToken';
export const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProduction || env.COOKIE_SAMESITE === 'none',
  sameSite: env.COOKIE_SAMESITE,
  path: '/api/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export interface TokenPayload {
  userId: string;
  email: string;
  tokenVersion: number;
}

export interface AccessTokenPayload extends TokenPayload {
  type: 'access';
}

export interface RefreshTokenPayload extends TokenPayload {
  type: 'refresh';
}

/**
 * Increments the user's tokenVersion in the database, instantly invalidating all existing JWTs.
 */
export async function invalidateAllSessions(userId: string): Promise<number> {
  const updatedUser = await withDbRetry(() =>
    prisma.user.update({
      where: { id: userId },
      data: {
        tokenVersion: { increment: 1 },
      },
      select: { tokenVersion: true },
    })
  );
  return updatedUser.tokenVersion;
}

export class AuthService {
  static async register(email: string, passwordPlain: string, name?: string, initData?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await withDbRetry(() =>
      prisma.user.findUnique({ where: { email: normalizedEmail } })
    );
    if (existingUser) {
      throw new Error("Ushbu email bilan allaqachon ro'yxatdan o'tilgan.");
    }

    const passwordHash = await bcrypt.hash(passwordPlain, SALT_ROUNDS);

    // Link verified Telegram ID ONLY when signing up inside Telegram Mini App
    const candidateTelegramId = resolveVerifiedTelegramId(initData);
    let telegramIdToAttach: bigint | null = null;
    if (candidateTelegramId != null) {
      const existingTelegramOwner = await withDbRetry(() =>
        prisma.user.findUnique({
          where: { telegramId: candidateTelegramId },
          select: { id: true },
        })
      );
      if (!existingTelegramOwner) {
        telegramIdToAttach = candidateTelegramId;
      }
    }

    const user = await withDbRetry(() =>
      prisma.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          name,
          ...(telegramIdToAttach != null ? { telegramId: telegramIdToAttach } : {}),
        },
      })
    );

    const { accessToken, refreshToken } = await this.generateTokens(user.id);
    return {
      user: serializeUser(user),
      token: accessToken,
      accessToken,
      refreshToken,
    };
  }

  static async login(email: string, passwordPlain: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await withDbRetry(() =>
      prisma.user.findUnique({ where: { email: normalizedEmail } })
    );
    if (!user) {
      throw new Error("Email yoki parol noto'g'ri.");
    }

    const isPasswordValid = await bcrypt.compare(
      passwordPlain,
      user.passwordHash
    );
    if (!isPasswordValid) {
      throw new Error("Email yoki parol noto'g'ri.");
    }

    const { accessToken, refreshToken } = await this.generateTokens(user.id);
    return {
      user: { id: user.id, email: user.email, name: user.name },
      token: accessToken,
      accessToken,
      refreshToken,
    };
  }

  static async generateTokens(userId: string) {
    const user = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true, tokenVersion: true },
      })
    );
    if (!user) {
      throw new Error('Foydalanuvchi topilmadi.');
    }

    const accessToken = this.generateAccessToken(user.id, user.email, user.tokenVersion);
    const refreshToken = this.generateRefreshToken(user.id, user.email, user.tokenVersion);
    return { accessToken, refreshToken, tokenVersion: user.tokenVersion };
  }

  static async refresh(refreshToken: string) {
    let decoded: RefreshTokenPayload;
    try {
      decoded = jwt.verify(
        refreshToken,
        env.JWT_REFRESH_SECRET
      ) as RefreshTokenPayload;
    } catch {
      throw new Error('Yaroqsiz yoki eskirgan refresh token.');
    }

    if (decoded.type !== 'refresh') {
      throw new Error('Not a refresh token');
    }

    const user = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, email: true, tokenVersion: true },
      })
    );

    if (!user || user.tokenVersion !== decoded.tokenVersion) {
      throw new Error('Session expired, please login again');
    }

    const newAccessToken = this.generateAccessToken(
      user.id,
      user.email,
      user.tokenVersion
    );
    const newRefreshToken = this.generateRefreshToken(
      user.id,
      user.email,
      user.tokenVersion
    );
    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  }

  static generateAccessToken(userId: string, email: string, tokenVersion = 0): string {
    const payload: AccessTokenPayload = { userId, email, tokenVersion, type: 'access' };
    return jwt.sign(payload, env.JWT_SECRET, {
      expiresIn: env.ACCESS_TOKEN_EXPIRY as any,
    });
  }

  static generateRefreshToken(userId: string, email: string, tokenVersion = 0): string {
    const payload: RefreshTokenPayload = { userId, email, tokenVersion, type: 'refresh' };
    return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
      expiresIn: env.REFRESH_TOKEN_EXPIRY as any,
    });
  }

  static verifyAccessToken(token: string): AccessTokenPayload {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AccessTokenPayload;
    if (decoded.type !== 'access') {
      throw new Error('Invalid token type');
    }
    return decoded;
  }
}

export const register = async (req: any, res: any) => {
  try {
    const { email, password, name, initData } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email va parol kiritilishi shart.' });
    }
    const result = await AuthService.register(email, password, name, initData);
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, REFRESH_COOKIE_OPTIONS);
    res.json({
      user: result.user,
      accessToken: result.accessToken,
      token: result.accessToken,
    });
  } catch (err: any) {
    console.error('Register error:', err);
    if (
      err?.message?.includes("Can't reach database server") ||
      err?.code === 'P1001'
    ) {
      return res.status(503).json({
        error:
          "Ma'lumotlar bazasiga ulanishda vaqtinchalik uzilish bo'ldi. Iltimos, 2-3 soniyadan so'ng qayta urinib ko'ring.",
      });
    }
    res.status(400).json({
      error: err.message || "Ro'yxatdan o'tishda xatolik yuz berdi.",
    });
  }
};

export const login = async (req: any, res: any) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email va parol kiritilishi shart.' });
    }
    const result = await AuthService.login(email, password);
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, REFRESH_COOKIE_OPTIONS);
    res.json({
      user: result.user,
      accessToken: result.accessToken,
      token: result.accessToken,
    });
  } catch (err: any) {
    console.error('Login error:', err);
    if (
      err?.message?.includes("Can't reach database server") ||
      err?.code === 'P1001'
    ) {
      return res.status(503).json({
        error:
          "Ma'lumotlar bazasiga ulanishda vaqtinchalik uzilish bo'ldi. Iltimos, 2-3 soniyadan so'ng qayta urinib ko'ring.",
      });
    }
    res.status(400).json({ error: err.message || "Email yoki parol noto'g'ri." });
  }
};

export const refresh = async (req: any, res: any) => {
  try {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token topilmadi.' });
    }
    const result = await AuthService.refresh(refreshToken);
    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, REFRESH_COOKIE_OPTIONS);
    res.json({ accessToken: result.accessToken });
  } catch (err: any) {
    console.error('Refresh error:', err);
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: REFRESH_COOKIE_OPTIONS.httpOnly,
      secure: REFRESH_COOKIE_OPTIONS.secure,
      sameSite: REFRESH_COOKIE_OPTIONS.sameSite,
      path: REFRESH_COOKIE_OPTIONS.path,
    });
    res.status(401).json({
      error: err.message || 'Refresh token yaroqsiz.',
    });
  }
};

export const logout = async (req: any, res: any) => {
  try {
    const userId = req.user?.userId;
    if (userId) {
      await invalidateAllSessions(userId).catch(() => {});
    }
  } finally {
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: REFRESH_COOKIE_OPTIONS.httpOnly,
      secure: REFRESH_COOKIE_OPTIONS.secure,
      sameSite: REFRESH_COOKIE_OPTIONS.sameSite,
      path: REFRESH_COOKIE_OPTIONS.path,
    });
    res.json({ success: true });
  }
};

export const authenticateToken = async (req: any, res: any, next: any) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7)
    : req.cookies?.token || req.cookies?.accessToken;
  if (!token) return res.status(401).json({ error: 'Avval tizimga kiring.' });

  try {
    const decoded = AuthService.verifyAccessToken(token);

    const user = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, email: true, tokenVersion: true },
      })
    );

    if (!user) {
      return res
        .status(401)
        .json({ error: "Foydalanuvchi akkaunti mavjud emas yoki o'chirilgan." });
    }

    if (user.tokenVersion !== decoded.tokenVersion) {
      return res.status(401).json({ error: 'Sessiya muddati tugagan. Qaytadan kiring.' });
    }

    req.user = decoded;
    next();
  } catch {
    return res
      .status(401)
      .json({ error: 'Yaroqsiz yoki eskirgan token. Qaytadan kiring.' });
  }
};

export const optionalAuth = async (req: any, _res: any, next: any) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7)
    : undefined;
  if (!token) {
    return next();
  }

  try {
    const decoded = AuthService.verifyAccessToken(token);
    const user = await withDbRetry(() =>
      prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, tokenVersion: true },
      })
    );

    if (user && user.tokenVersion === decoded.tokenVersion) {
      req.user = decoded;
    }
  } catch {
    // Ignore invalid token for optional auth
  }
  next();
};
