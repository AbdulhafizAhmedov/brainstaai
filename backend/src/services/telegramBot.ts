import { randomInt } from 'crypto';
import { Telegraf, Markup } from 'telegraf';
import { prisma } from '../server.js';
import { env } from '../config/env.js';
import { redis, isRedisAvailable } from '../redis.js';
import { withDbRetry } from './dbUtils.js';
import { encryptText } from '../utils/cryptoUtils.js';

let bot: Telegraf | null = null;
const TELEGRAM_SESSION_TTL_SECONDS = 10 * 60; // 10 minutes

// Fallback in-memory map if Redis is temporarily offline
const fallbackMemorySessions = new Map<number, string>();

async function setPendingSession(telegramUserId: number, sessionId: string): Promise<void> {
  if (isRedisAvailable()) {
    try {
      await redis.set(`tg:session:${telegramUserId}`, sessionId, 'EX', TELEGRAM_SESSION_TTL_SECONDS);
      return;
    } catch (err) {
      console.warn('[Redis] Fallback to memory for setPendingSession:', err);
    }
  }
  fallbackMemorySessions.set(telegramUserId, sessionId);
}

async function getPendingSession(telegramUserId: number): Promise<string | null> {
  if (isRedisAvailable()) {
    try {
      return await redis.get(`tg:session:${telegramUserId}`);
    } catch (err) {
      console.warn('[Redis] Fallback to memory for getPendingSession:', err);
    }
  }
  return fallbackMemorySessions.get(telegramUserId) || null;
}

async function deletePendingSession(telegramUserId: number): Promise<void> {
  if (isRedisAvailable()) {
    try {
      await redis.del(`tg:session:${telegramUserId}`);
    } catch (err) {
      console.warn('[Redis] Fallback to memory for deletePendingSession:', err);
    }
  }
  fallbackMemorySessions.delete(telegramUserId);
}

export function getBot(): Telegraf | null {
  return bot;
}

export function startTelegramBot() {
  if (!env.TELEGRAM_BOT_TOKEN) {
    console.warn('[Telegram] TELEGRAM_BOT_TOKEN sozlanmagan — bot faol emas.');
    return null;
  }

  bot = new Telegraf(env.TELEGRAM_BOT_TOKEN);

  bot.catch((err: any, ctx) => {
    console.error(`[Telegram] ${ctx.updateType} handlerida xatolik:`, err);
  });

  bot.start(async (ctx) => {
    try {
      const text = ctx.message && 'text' in ctx.message ? ctx.message.text : '';
      const payload = ctx.payload?.trim() || text.replace(/^\/start\s*/i, '').trim();

      console.log(`[Telegram] /start qabul qilindi. User: ${ctx.from.id}, Payload: "${payload}"`);

      if (!payload) {
        await ctx.reply(
          "👋 Assalomu alaykum! VocabMaster AI botiga xush kelibsiz.\n\nIltimos, avval saytdan ro'yxatdan o'ting va berilgan havola orqali kiring."
        );
        return;
      }

      const session = await withDbRetry(() =>
        prisma.verificationSession.findUnique({
          where: { sessionId: payload },
        })
      );

      if (!session) {
        console.warn(`[Telegram] Sessiya topilmadi. Payload: "${payload}"`);
        await ctx.reply(
          "⚠️ Tasdiqlash sessiyasi topilmadi yoki muddati tugagan.\n\nIltimos, VocabMaster AI saytida qaytadan kod so'rang."
        );
        return;
      }

      if (session.isVerified || session.expiresAt < new Date()) {
        console.warn(`[Telegram] Sessiya muddati o'tgan yoki allaqachon tasdiqlangan: "${payload}"`);
        await ctx.reply(
          "⚠️ Ushbu sessiya muddati tugagan. Iltimos, saytda qaytadan yangi kod so'rang."
        );
        return;
      }

      await setPendingSession(ctx.from.id, session.sessionId);

      await ctx.reply(
        '📱 Telefon raqamingizni yuboring',
        Markup.keyboard([
          Markup.button.contactRequest('📱 Telefon raqamni ulashish'),
        ]).resize().oneTime()
      );
    } catch (err: any) {
      console.error('[Telegram] /start xatosi:', err);
      await ctx.reply("Xatolik yuz berdi. Iltimos, saytda qaytadan urinib ko'ring.");
    }
  });

  bot.on('contact', async (ctx) => {
    try {
      const telegramUserId = ctx.from.id;
      const sessionId = await getPendingSession(telegramUserId);

      if (!sessionId) {
        await ctx.reply(
          "Iltimos, avval VocabMaster AI saytidan ro'yxatdan o'ting va havola orqali kiring."
        );
        return;
      }

      const session = await withDbRetry(() =>
        prisma.verificationSession.findUnique({
          where: { sessionId },
        })
      );

      if (!session || session.isVerified || session.expiresAt < new Date()) {
        await deletePendingSession(telegramUserId);
        await ctx.reply(
          "Tasdiqlash sessiyasi eskirgan yoki yaroqsiz. Iltimos, saytda qaytadan urinib ko'ring."
        );
        return;
      }

      const contactPhone = ctx.message.contact.phone_number;
      const normalizedContact = normalizePhone(contactPhone);
      const normalizedExpected = normalizePhone(session.phoneNumber);

      if (normalizedContact !== normalizedExpected) {
        await ctx.reply(
          `⚠️ Telefon raqami mos kelmadi.\n\nSaytda kiritilgan raqam bilan Telegram profilingizdagi raqam bir xil bo'lishi kerak.`
        );
        return;
      }

      const code = generateOTP();

      await withDbRetry(() =>
        prisma.verificationSession.update({
          where: { sessionId },
          data: { code },
        })
      );

      await deletePendingSession(telegramUserId);

      await ctx.reply(`🔐 code: <code>${code}</code>`, {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: 'Copy Code',
                copy_text: {
                  text: code,
                },
              } as any,
            ],
          ],
        },
      });
    } catch (err: any) {
      console.error('[Telegram] contact xatosi:', err);
      await ctx.reply("Kodni yaratishda xatolik yuz berdi. Iltimos, qaytadan urinib ko'ring.");
    }
  });

  bot.action(/^copy_code_(.+)$/, async (ctx) => {
    try {
      const code = ctx.match[1];
      await ctx.answerCbQuery(`Kod: ${code}`, { show_alert: true });
    } catch (e) {}
  });

  bot.action(/^resolve_(.+)$/, async (ctx) => {
    try {
      const ticketId = ctx.match[1];
      const ticket = await withDbRetry(() =>
        prisma.supportTicket.findFirst({
          where: {
            OR: [
              { id: ticketId },
              { id: { startsWith: ticketId } },
            ],
          },
        })
      );

      if (!ticket) {
        return await ctx.answerCbQuery('Murojaat topilmadi.', { show_alert: true });
      }

      await withDbRetry(() =>
        prisma.supportTicket.update({
          where: { id: ticket.id },
          data: { status: 'RESOLVED' },
        })
      );

      // Create notification for user if registered
      if (ticket.userId) {
        await withDbRetry(() =>
          prisma.notification.create({
            data: {
              userId: ticket.userId!,
              title: 'Murojaatingiz hal qilindi ✅',
              message: `"${ticket.subject}" mavzusidagi murojaatingiz admin tomonidan hal qilindi.`,
              type: 'TICKET_RESOLVED',
              ticketId: ticket.id,
            },
          })
        );
      }

      await ctx.answerCbQuery('Murojaat hal qilindi deb belgilandi! ✅');

      const originalText =
        ctx.callbackQuery?.message && 'text' in ctx.callbackQuery.message
          ? ctx.callbackQuery.message.text
          : '';

      const updatedText = originalText
        ? `${originalText}\n\n✅ <b>HAL QILINDI (Status: Resolved)</b> (by @${ctx.from?.username || ctx.from?.first_name || 'Admin'})`
        : '✅ <b>Ushbu murojaat hal qilindi.</b>';

      await ctx.editMessageText(updatedText, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [] },
      });
    } catch (err: any) {
      console.error('Resolve ticket error:', err);
      await ctx.answerCbQuery('Xatolik yuz berdi.', { show_alert: true });
    }
  });

  // Handle Admin reply via Telegram reply_to_message
  bot.on('message', async (ctx, next) => {
    try {
      const msg = ctx.message;
      if (!msg || !('reply_to_message' in msg) || !msg.reply_to_message) {
        return next();
      }

      const replyTo = msg.reply_to_message;
      const repliedText = ('text' in replyTo ? replyTo.text : '') || ('caption' in replyTo ? (replyTo as any).caption : '') || '';

      // Match Ticket ID: #12345678 or Ticket ID: uuid
      const match =
        repliedText.match(/Ticket ID:\s*([a-f0-9\-]{8,36})/i) ||
        repliedText.match(/#([a-f0-9\-]{8,36})/i);

      if (!match) {
        return next();
      }

      const ticketIdentifier = match[1];
      const ticket = await withDbRetry(() =>
        prisma.supportTicket.findFirst({
          where: {
            OR: [
              { id: ticketIdentifier },
              { id: { startsWith: ticketIdentifier } },
            ],
          },
          include: { user: true },
        })
      );

      if (!ticket) {
        return next();
      }

      const adminReplyText = 'text' in msg ? msg.text : '';
      if (!adminReplyText || !adminReplyText.trim()) {
        return next();
      }

      const trimmedReply = adminReplyText.trim();
      const encryptedContent = encryptText(trimmedReply);

      // Save admin reply in DB
      await withDbRetry(() =>
        prisma.ticketMessage.create({
          data: {
            ticketId: ticket.id,
            senderType: 'ADMIN',
            content: encryptedContent,
          },
        })
      );

      // Create unread notification for user
      if (ticket.userId) {
        await withDbRetry(() =>
          prisma.notification.create({
            data: {
              userId: ticket.userId!,
              title: 'Admin javob berdi 💬',
              message: trimmedReply.length > 100 ? `${trimmedReply.slice(0, 97)}...` : trimmedReply,
              type: 'SUPPORT_REPLY',
              ticketId: ticket.id,
            },
          })
        );
      }

      await ctx.reply(
        `✅ <b>Javob foydalanuvchiga yuborildi!</b>\n📌 Murojaat: <code>#${ticket.id.slice(0, 8)}</code>\n👤 Foydalanuvchi: ${ticket.user?.name || ticket.user?.email || 'Foydalanuvchi'}`,
        {
          parse_mode: 'HTML',
          reply_parameters: { message_id: msg.message_id },
        } as any
      );
    } catch (err: any) {
      console.error('[Telegram] Admin reply handler error:', err);
      return next();
    }
  });

  bot.launch().then(() => {
    console.log('[Telegram] Bot muvaffaqiyatli ishga tushdi.');
  }).catch((err) => {
    console.error('[Telegram] Bot ishga tushirishda xatolik:', err);
  });

  return bot;
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, '');
}

function generateOTP(): string {
  return randomInt(100000, 1000000).toString();
}
