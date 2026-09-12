import { randomBytes } from 'crypto';
import { prisma } from '../server.js';
import { AuthService } from '../services/authService.js';
import { env, isProduction } from '../config/env.js';
import { withDbRetry } from '../services/dbUtils.js';

const REFRESH_COOKIE_NAME = 'refreshToken';
const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: isProduction,
  sameSite: 'strict' as const,
  path: '/api/auth',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const SESSION_TTL_MS = 5 * 60 * 1000;

// ─────────────────────────────────────────────
// Session-Level Rate Limiter (5 req/min per sessionId)
// ─────────────────────────────────────────────
const sessionRateMap = new Map<string, { count: number; resetAt: number }>();

function checkSessionRateLimit(sessionId: string): boolean {
  const now = Date.now();
  const record = sessionRateMap.get(sessionId);

  if (!record || now > record.resetAt) {
    sessionRateMap.set(sessionId, { count: 1, resetAt: now + 60000 }); // 1 min window
    return true;
  }

  record.count += 1;
  return record.count <= 5; // Max 5 requests per minute
}

// Cleanup stale rate limit entries every 10 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of sessionRateMap.entries()) {
    if (now > val.resetAt) sessionRateMap.delete(key);
  }
}, 600000);

export const initiatePhoneAuth = async (req: any, res: any) => {
  try {
    const { phoneNumber } = req.body;
    if (!phoneNumber || typeof phoneNumber !== 'string') {
      return res.status(400).json({ error: 'Telefon raqami kiritilishi shart.' });
    }

    const cleaned = phoneNumber.replace(/[^0-9+]/g, '');
    if (cleaned.length < 9 || cleaned.length > 15) {
      return res.status(400).json({ error: "Noto'g'ri telefon raqami formati." });
    }

    await withDbRetry(() =>
      prisma.verificationSession.deleteMany({
        where: { phoneNumber, expiresAt: { lt: new Date() } },
      })
    );

    const sessionId = randomBytes(16).toString('hex');

    await withDbRetry(() =>
      prisma.verificationSession.create({
        data: {
          phoneNumber,
          sessionId,
          code: '',
          expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        },
      })
    );

    const botUsername = env.TELEGRAM_BOT_USERNAME;
    if (!botUsername) {
      return res.status(500).json({ error: 'Telegram bot sozlanmagan.' });
    }

    const telegramLink = `https://t.me/${botUsername}?start=${sessionId}`;

    res.json({ telegramLink, sessionId });
  } catch (err: any) {
    console.error('Initiate phone auth error:', err);
    res.status(500).json({ error: 'Telefon tasdiqlashni boshlashda xatolik.' });
  }
};

export const checkPhoneExists = async (req: any, res: any) => {
  try {
    const { phoneNumber } = req.body;
    if (!phoneNumber || typeof phoneNumber !== 'string') {
      return res.status(400).json({ error: 'Telefon raqami kiritilishi shart.' });
    }

    const cleaned = phoneNumber.replace(/[^0-9+]/g, '');
    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { phoneNumber: cleaned },
          { phoneNumber: cleaned.startsWith('+') ? cleaned : `+${cleaned}` },
          { phoneNumber: cleaned.replace(/^\+/, '') },
        ],
      },
    });

    if (user) {
      return res.status(409).json({
        exists: true,
        error: 'Ushbu telefon raqami allaqachon boshqa hisobga biriktirilgan',
      });
    }

    res.json({ exists: false });
  } catch (err: any) {
    console.error('Check phone exists error:', err);
    res.status(500).json({ error: 'Telefon raqamini tekshirishda xatolik.' });
  }
};

// ─────────────────────────────────────────────
// POST /api/auth/verify-phone-otp
// ─────────────────────────────────────────────
export async function verifyPhoneOtp(req: any, res: any) {
  try {
    const { sessionId, phoneNumber, code } = req.body;

    // ─────────────────────────────────────────────
    // 1. Input Validation
    // ─────────────────────────────────────────────
    if ((!sessionId && !phoneNumber) || !code) {
      return res.status(400).json({
        error: 'Telefon raqami/sessionId va kod majburiy maydonlar.',
      });
    }

    if (!/^\d{6}$/.test(code)) {
      return res.status(400).json({
        error: "Kod 6 ta raqamdan iborat bo'lishi kerak.",
      });
    }

    // ─────────────────────────────────────────────
    // 2. Session-Level Rate Limiting (5 req/min)
    // ─────────────────────────────────────────────
    const rateLimitKey = sessionId || (phoneNumber ? `phone_${phoneNumber.replace(/[^0-9]/g, '')}` : 'global_verify');
    if (!checkSessionRateLimit(rateLimitKey)) {
      return res.status(429).json({
        error: "Juda ko'p urinish. 1 daqiqa kutib turing.",
      });
    }

    // ─────────────────────────────────────────────
    // 3. Strict Session Binding (query by sessionId or phoneNumber)
    // ─────────────────────────────────────────────
    let session: any = null;
    if (sessionId && typeof sessionId === 'string' && sessionId.trim() !== '') {
      session = await withDbRetry(() =>
        prisma.verificationSession.findUnique({
          where: { sessionId: sessionId.trim() },
        })
      );
    } else if (phoneNumber && typeof phoneNumber === 'string' && phoneNumber.trim() !== '') {
      const cleanPhone = phoneNumber.trim();
      session = await withDbRetry(() =>
        prisma.verificationSession.findFirst({
          where: {
            OR: [
              { phoneNumber: cleanPhone },
              { phoneNumber: cleanPhone.replace(/^\+/, '') },
              { phoneNumber: cleanPhone.startsWith('+') ? cleanPhone : `+${cleanPhone}` },
            ],
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: 'desc' },
        })
      );
    }

    if (!session) {
      return res.status(403).json({
        error: 'Sessiya topilmadi yoki muddati tugagan.',
      });
    }

    // ─────────────────────────────────────────────
    // 4. Check if already verified
    // ─────────────────────────────────────────────
    if (session.isVerified) {
      return res.status(400).json({
        error: 'Bu sessiya allaqachon tasdiqlangan.',
      });
    }

    // ─────────────────────────────────────────────
    // 5. Check expiration
    // ─────────────────────────────────────────────
    if (session.expiresAt < new Date()) {
      // Clean up expired session
      await withDbRetry(() =>
        prisma.verificationSession.delete({
          where: { sessionId: session.sessionId },
        })
      );
      return res.status(403).json({
        error: "Sessiya muddati tugagan. Yangi OTP so'rang.",
      });
    }

    // ─────────────────────────────────────────────
    // 6. Brute-Force Protection (max 2 attempts)
    // ─────────────────────────────────────────────
    if (session.attempts >= 3) {
      // Already exceeded — purge session
      await withDbRetry(() =>
        prisma.verificationSession.delete({
          where: { sessionId: session.sessionId },
        })
      );
      return res.status(403).json({
        error: "Urinishlar soni tugadi. Yangi OTP so'rang.",
      });
    }

    // ─────────────────────────────────────────────
    // 7. Code Verification
    // ─────────────────────────────────────────────
    if (session.code !== code) {
      const newAttempts = session.attempts + 1;

      if (newAttempts >= 3) {
        // 3rd failed attempt — permanently purge session
        await withDbRetry(() =>
          prisma.verificationSession.delete({
            where: { sessionId: session.sessionId },
          })
        );
        return res.status(403).json({
          error: "3 marta noto'g'ri kod kiritildi. Yangi OTP so'rang.",
        });
      }

      // Increment attempts, keep session alive
      await withDbRetry(() =>
        prisma.verificationSession.update({
          where: { sessionId: session.sessionId },
          data: { attempts: newAttempts },
        })
      );

      const remaining = 3 - newAttempts;
      return res.status(401).json({
        error: "Noto'g'ri kod.",
        remainingAttempts: remaining,
      });
    }

    // ─────────────────────────────────────────────
    // 8. Success — Verification & User Binding
    // ─────────────────────────────────────────────
    // Verify phoneNumber matches if provided
    if (phoneNumber) {
      const normReq = phoneNumber.trim().replace(/[^0-9+]/g, '');
      const normSession = session.phoneNumber.replace(/[^0-9+]/g, '');
      if (normReq !== normSession && session.phoneNumber !== phoneNumber.trim()) {
        return res.status(403).json({
          error: 'Telefon raqami sessiyaga mos kelmaydi.',
        });
      }
    }

    // Atomic: mark verified session
    await withDbRetry(() =>
      prisma.verificationSession.update({
        where: { sessionId: session.sessionId },
        data: { isVerified: true },
      })
    );

    // Clean up rate limit entry
    sessionRateMap.delete(sessionId);

    // ─────────────────────────────────────────────
    // 8. Check if user already exists
    // ─────────────────────────────────────────────
    let user = await withDbRetry(() =>
      prisma.user.findFirst({
        where: {
          OR: [
            { phoneNumber: session.phoneNumber },
            { phoneNumber: session.phoneNumber.replace(/^\+/, '') },
            { phoneNumber: session.phoneNumber.startsWith('+') ? session.phoneNumber : `+${session.phoneNumber}` },
          ],
        },
      })
    );

    // Existing user: Login flow
    if (user) {
      // Delete the VerificationSession atomically (one-time use)
      await withDbRetry(() =>
        prisma.verificationSession.delete({
          where: { sessionId: session.sessionId },
        })
      );

      if (!user.isPhoneVerified) {
        user = await withDbRetry(() =>
          prisma.user.update({
            where: { id: user!.id },
            data: { isPhoneVerified: true },
          })
        );
      }

      const { accessToken, refreshToken } = await AuthService.generateTokens(user.id);
      res.cookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTIONS);

      return res.status(200).json({
        success: true,
        isNewUser: false,
        accessToken,
        token: accessToken,
        user: {
          id: user.id,
          name: user.name,
          phoneNumber: user.phoneNumber,
          email: user.email.endsWith('@vocabmaster.local') ? '' : user.email,
          isPhoneVerified: user.isPhoneVerified,
        },
      });
    }

    // New user: Keep session alive and mark isVerified for complete-signup step
    await withDbRetry(() =>
      prisma.verificationSession.update({
        where: { sessionId: session.sessionId },
        data: { isVerified: true },
      })
    );

    return res.status(200).json({
      success: true,
      isNewUser: true,
      sessionId: session.sessionId,
      phoneNumber: session.phoneNumber,
      message: 'Ismingizni kiriting',
    });
  } catch (error) {
    console.error('verifyPhoneOtp error:', error);
    return res.status(500).json({
      error: "Server xatosi. Keyinroq qayta urinib ko'ring.",
    });
  }
}

// ─────────────────────────────────────────────
// POST /api/auth/complete-signup
// ─────────────────────────────────────────────
export async function completeSignup(req: any, res: any) {
  try {
    const { sessionId, name } = req.body;

    // 1. Input Validation & Sanitization
    if (!sessionId || typeof sessionId !== 'string') {
      return res.status(400).json({
        error: 'sessionId majburiy maydon.',
      });
    }

    if (!name || typeof name !== 'string') {
      return res.status(400).json({
        error: 'Ism kiritilishi shart.',
      });
    }

    // Strip <, >, {, } characters for basic XSS protection
    const sanitizedName = name.replace(/[<>{}]/g, '').trim();

    if (sanitizedName.length < 2 || sanitizedName.length > 50) {
      return res.status(400).json({
        error: "Ism 2 tadan 50 tagacha belgidan iborat bo'lishi kerak.",
      });
    }

    // 2. Session Validation
    const session = await withDbRetry(() =>
      prisma.verificationSession.findUnique({
        where: { sessionId },
      })
    );

    if (!session) {
      return res.status(403).json({
        error: "Yaroqsiz yoki topilmagan sessiya. Qaytadan ro'yxatdan o'ting.",
      });
    }

    if (session.expiresAt < new Date()) {
      await withDbRetry(() =>
        prisma.verificationSession.delete({
          where: { sessionId },
        })
      );
      return res.status(403).json({
        error: "Sessiya muddati tugagan. Qaytadan ro'yxatdan o'ting.",
      });
    }

    if (!session.isVerified) {
      return res.status(403).json({
        error: 'Telefon raqami tasdiqlanmagan.',
      });
    }

    // 3. User Creation (Atomic Transaction)
    let newUser: any;
    try {
      newUser = await withDbRetry(() =>
        prisma.$transaction(async (tx) => {
          // Race condition check: verify phone uniqueness
          const existingUser = await tx.user.findFirst({
            where: {
              OR: [
                { phoneNumber: session.phoneNumber },
                { phoneNumber: session.phoneNumber.replace(/^\+/, '') },
                { phoneNumber: session.phoneNumber.startsWith('+') ? session.phoneNumber : `+${session.phoneNumber}` },
              ],
            },
          });

          if (existingUser) {
            throw new Error('PHONE_ALREADY_EXISTS');
          }

          // Create User
          const user = await tx.user.create({
            data: {
              email: `user_${Date.now()}@vocabmaster.local`,
              passwordHash: '',
              name: sanitizedName,
              phoneNumber: session.phoneNumber,
              isPhoneVerified: true,
              isVerified: true,
              timezone: 'Asia/Tashkent',
            },
          });

          // Delete VerificationSession atomically
          await tx.verificationSession.delete({
            where: { sessionId: session.sessionId },
          });

          return user;
        })
      );
    } catch (txError: any) {
      if (txError.message === 'PHONE_ALREADY_EXISTS') {
        return res.status(409).json({
          error: "Ushbu telefon raqami allaqachon ro'yxatdan o'tgan.",
        });
      }
      throw txError;
    }

    // 4. Token Generation & Cookie
    const { accessToken, refreshToken } = await AuthService.generateTokens(newUser.id);
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTIONS);

    return res.status(200).json({
      success: true,
      accessToken,
      user: {
        id: newUser.id,
        name: newUser.name,
        phoneNumber: newUser.phoneNumber,
        email: '',
      },
    });
  } catch (error) {
    console.error('completeSignup error:', error);
    return res.status(500).json({
      error: "Server xatosi. Keyinroq qayta urinib ko'ring.",
    });
  }
}

export const googleAuth = async (req: any, res: any) => {
  try {
    const { idToken, credential } = req.body;
    const token = idToken || credential;

    if (!token || typeof token !== 'string') {
      return res.status(400).json({ error: 'Google ID token talab qilinadi.' });
    }

    const { OAuth2Client } = await import('google-auth-library');
    const clientId = env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
    const client = new OAuth2Client(clientId);

    let ticket;
    try {
      ticket = await client.verifyIdToken({
        idToken: token,
        audience: clientId || undefined,
      });
    } catch (verifyErr: any) {
      console.error('Google token verification error:', verifyErr);
      return res.status(401).json({ error: "Google tokeni yaroqsiz yoki eskirgan." });
    }

    const payload = ticket.getPayload();
    if (!payload || !payload.email) {
      return res.status(400).json({ error: "Google hisobidan email ma'lumoti olinmadi." });
    }

    const email = payload.email.toLowerCase().trim();
    const name = payload.name || payload.given_name || email.split('@')[0];
    const picture = payload.picture || null;
    const googleId = payload.sub || null;

    let user = await prisma.user.findUnique({ where: { email } });

    if (user) {
      // If user exists, attach googleId, avatar, or mark isVerified if missing
      const updatePayload: any = {};
      if (googleId && !user.googleId) updatePayload.googleId = googleId;
      if (picture && !user.avatar) updatePayload.avatar = picture;
      if (!user.isVerified) updatePayload.isVerified = true;

      if (Object.keys(updatePayload).length > 0) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: updatePayload,
        });
      }
    } else {
      user = await prisma.user.create({
        data: {
          email,
          passwordHash: randomBytes(32).toString('hex'),
          name,
          avatar: picture,
          googleId,
          isVerified: true,
        },
      });
    }

    const { accessToken, refreshToken } = await AuthService.generateTokens(user.id);

    res.cookie(REFRESH_COOKIE_NAME, refreshToken, REFRESH_COOKIE_OPTIONS);
    res.json({
      user: {
        id: user.id,
        email: user.email.endsWith('@vocabmaster.local') ? '' : user.email,
        name: user.name,
        avatar: user.avatar,
        phoneNumber: user.phoneNumber,
        isPhoneVerified: user.isPhoneVerified,
        isVerified: user.isVerified,
      },
      accessToken,
      token: accessToken,
    });
  } catch (err: any) {
    console.error('Google auth error:', err);
    res.status(500).json({ error: "Google orqali kirishda xatolik yuz berdi." });
  }
};

export async function safeTelegramSend(
  botToken: string,
  payload: Record<string, any>
): Promise<boolean> {
  const telegramApiUrl = `https://api.telegram.org/bot${botToken}/sendMessage`;
  try {
    const response = await fetch(telegramApiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (response.status === 429) {
      const errorData: any = await response.json().catch(() => ({}));
      const retryAfter = errorData?.parameters?.retry_after || 'unknown';
      console.warn(
        `[Telegram Bot 429] Rate limit hit. Retry after ${retryAfter} seconds. Notification deferred/skipped.`
      );
      return false;
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error(`[Telegram API Error] Status ${response.status}:`, errorText);
      return false;
    }

    return true;
  } catch (err: any) {
    console.error('[Telegram Network Error] Failed to send Telegram notification:', err.message);
    return false;
  }
}

export const submitSupportTicket = async (req: any, res: any) => {
  try {
    const { subject, message } = req.body;
    if (!subject || typeof subject !== 'string' || !subject.trim()) {
      return res.status(400).json({ error: 'Mavzu kiritilishi shart.' });
    }
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Xabar matni kiritilishi shart.' });
    }

    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();

    let userId: string | null = null;
    let userName = 'Mehmon';
    let userEmail = 'Kiritilmagan';
    let userPhone = 'Kiritilmagan';

    if (req.user?.userId) {
      userId = req.user.userId;
      const dbUser = await withDbRetry(() =>
        prisma.user.findUnique({
          where: { id: userId as string },
        })
      );
      if (dbUser) {
        if (dbUser.name) userName = dbUser.name;
        if (dbUser.email && !dbUser.email.endsWith('@vocabmaster.local')) userEmail = dbUser.email;
        if (dbUser.phoneNumber) userPhone = dbUser.phoneNumber;
      }
    }

    const ticket = await withDbRetry(() =>
      prisma.supportTicket.create({
        data: {
          userId,
          subject: trimmedSubject,
          message: trimmedMessage,
          status: 'PENDING',
        },
      })
    );

    const token = env.SUPPORT_BOT_TOKEN;
    const chatId = env.TELEGRAM_SUPPORT_CHAT_ID;

    if (token && chatId) {
      const escapeHtml = (str: string) =>
        str
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      const text = `📩 <b>YANGI MUROJAAT (#${ticket.id.slice(0, 8)})</b>
────────────────────────
👤 <b>Foydalanuvchi:</b> ${escapeHtml(userName)}
📧 <b>Email:</b> ${escapeHtml(userEmail)}
📱 <b>Tel:</b> ${escapeHtml(userPhone)}

📌 <b>Mavzu:</b> ${escapeHtml(trimmedSubject)}
💬 <b>Matn:</b>
"${escapeHtml(trimmedMessage)}"`;

      await safeTelegramSend(token, {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: '✅ Hal qilindi',
                callback_data: `resolve_${ticket.id}`,
              },
            ],
          ],
        },
      });
    }

    res.json({
      success: true,
      ticket: {
        id: ticket.id,
        subject: ticket.subject,
        status: ticket.status,
        createdAt: ticket.createdAt,
      },
    });
  } catch (err: any) {
    console.error('Submit support ticket error:', err);
    res.status(500).json({ error: 'Murojaatni yuborishda xatolik yuz berdi.' });
  }
};
