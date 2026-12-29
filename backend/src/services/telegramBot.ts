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
  const primaryToken = env.TELEGRAM_BOT_TOKEN;
  const supportToken = env.SUPPORT_BOT_TOKEN;

  if (!primaryToken && !supportToken) {
    console.warn('[Telegram] TELEGRAM_BOT_TOKEN / SUPPORT_BOT_TOKEN sozlanmagan — bot faol emas.');
    return null;
  }

  const tokens = Array.from(new Set([primaryToken, supportToken].filter(Boolean) as string[]));
  const botInstances: Telegraf[] = [];

  for (const token of tokens) {
    const isSupportBot = token === supportToken && token !== primaryToken;
    const botInstance = new Telegraf(token);

    botInstance.catch((err: any, ctx) => {
      console.error(`[Telegram ${isSupportBot ? 'Support' : 'Primary'}] ${ctx.updateType} handlerida xatolik:`, err);
    });

    // 1. /start command for OTP phone auth
    botInstance.start(async (ctx) => {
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

    // 2. Contact sharing handler for OTP verification
    botInstance.on('contact', async (ctx) => {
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

        const contactUserId = ctx.message.contact.user_id;
        if (!contactUserId || contactUserId !== telegramUserId) {
          await ctx.reply("⚠️ Iltimos, o'zingizning telefon raqamingizni yuboring.");
          return;
        }

        const contactPhone = ctx.message.contact.phone_number;
        const normalizedContact = normalizePhone(contactPhone);
        const normalizedExpected = normalizePhone(session.phoneNumber);

        if (normalizedContact !== normalizedExpected) {
          await ctx.reply(
            "⚠️ Telefon raqami mos kelmadi.\n\nSaytda kiritilgan raqam bilan Telegram profilingizdagi raqam bir xil bo'lishi kerak."
          );
          return;
        }

        const code = generateOTP();
        const telegramIdBigInt = BigInt(telegramUserId);

        await withDbRetry(() =>
          prisma.verificationSession.update({
            where: { sessionId },
            data: { code, telegramId: telegramIdBigInt },
          })
        );

        // Link telegramId to an existing user matching this phone number if not yet linked
        try {
          const existingUser = await withDbRetry(() =>
            prisma.user.findFirst({
              where: {
                OR: [
                  { phoneNumber: session.phoneNumber },
                  { phoneNumber: normalizedContact },
                  { phoneNumber: `+${normalizedContact}` },
                ],
              },
            })
          );

          if (existingUser) {
            const ownerOfTg = await withDbRetry(() =>
              prisma.user.findUnique({ where: { telegramId: telegramIdBigInt } })
            );

            const canAttachTelegramId =
              (!ownerOfTg || ownerOfTg.id === existingUser.id) &&
              (!existingUser.telegramId || existingUser.telegramId === telegramIdBigInt);

            if (canAttachTelegramId && (!existingUser.telegramId || !existingUser.isPhoneVerified)) {
              await withDbRetry(() =>
                prisma.user.update({
                  where: { id: existingUser.id },
                  data: {
                    telegramId: telegramIdBigInt,
                    isPhoneVerified: true,
                  },
                })
              );
            } else if (!existingUser.isPhoneVerified) {
              await withDbRetry(() =>
                prisma.user.update({
                  where: { id: existingUser.id },
                  data: { isPhoneVerified: true },
                })
              );
            }
          }
        } catch (linkErr) {
          console.warn('[Telegram] telegramId bog‘lashda ogohlantirish:', linkErr);
        }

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

    // 3. Handle callback_query (Copy Code & Resolve Ticket)
    botInstance.on('callback_query', async (ctx, next) => {
      try {
        const data = ctx.callbackQuery && 'data' in ctx.callbackQuery ? ctx.callbackQuery.data : '';
        console.log("RECEIVED CALLBACK:", data);

        if (!data) return next();

        if (data.startsWith('copy_code_')) {
          const code = data.replace('copy_code_', '');
          await ctx.answerCbQuery(`Kod: ${code}`, { show_alert: true });
          return;
        }

        if (data.startsWith('resolve_ticket_') || data.startsWith('resolve_')) {
          const rawTicketId = data.replace(/^resolve_ticket_/, '').replace(/^resolve_/, '');

          const ticket = await withDbRetry(() =>
            prisma.supportTicket.findFirst({
              where: {
                OR: [
                  { id: rawTicketId },
                  { id: { startsWith: rawTicketId } },
                ],
              },
            })
          );

          if (!ticket) {
            console.warn(`[Telegram] Ticket topilmadi: "${rawTicketId}"`);
            return await ctx.answerCbQuery('Murojaat topilmadi.', { show_alert: true });
          }

          await withDbRetry(() =>
            prisma.supportTicket.update({
              where: { id: ticket.id },
              data: { status: 'RESOLVED' },
            })
          );

          const shortId = ticket.id.slice(0, 8);

          // Create notification for user in DB
          if (ticket.userId) {
            await withDbRetry(() =>
              prisma.notification.create({
                data: {
                  userId: ticket.userId!,
                  title: 'Murojaatingiz hal qilindi ✅',
                  message: `Sizning #${shortId} raqamli murojaatingiz hal qilindi.`,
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
            ? `${originalText}\n\n✅ HAL QILINDI`
            : '✅ HAL QILINDI';

          try {
            await ctx.editMessageText(updatedText, {
              reply_markup: { inline_keyboard: [] },
            });
          } catch (editErr) {
            console.error('[Telegram] editMessageText error:', editErr);
          }
          return;
        }

        return next();
      } catch (err: any) {
        console.error('[Telegram] callback_query error:', err);
        try {
          await ctx.answerCbQuery('Xatolik yuz berdi.', { show_alert: true });
        } catch {}
      }
    });

    // 4. Handle Admin reply via Telegram reply_to_message
    botInstance.on('message', async (ctx, next) => {
      try {
        const msg = ctx.message;
        const msgText = msg && 'text' in msg ? msg.text : '';

        if (!msg || !('reply_to_message' in msg) || !msg.reply_to_message) {
          return next();
        }

        console.log("RECEIVED ADMIN REPLY:", msgText);

        const replyTo = msg.reply_to_message;
        const repliedText =
          ('text' in replyTo ? replyTo.text : '') ||
          ('caption' in replyTo ? (replyTo as any).caption : '') ||
          '';

        // Extract the Ticket ID from the original message text using Regex
        const match =
          repliedText.match(/Ticket ID:\s*([a-zA-Z0-9-]+)/i) ||
          repliedText.match(/#([a-zA-Z0-9-]+)/i) ||
          repliedText.match(/#(\d+)/i);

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
          console.warn(`[Telegram] Reply uchun ticket topilmadi: "${ticketIdentifier}"`);
          return next();
        }

        if (!msgText || !msgText.trim()) {
          return next();
        }

        const trimmedReply = msgText.trim();
        const encryptedContent = encryptText(trimmedReply);

        // Save admin reply into TicketMessage table with senderType: 'ADMIN'
        await withDbRetry(() =>
          prisma.ticketMessage.create({
            data: {
              ticketId: ticket.id,
              senderType: 'ADMIN',
              content: encryptedContent,
            },
          })
        );

        // Insert unread Notification in DB for target user
        if (ticket.userId) {
          await withDbRetry(() =>
            prisma.notification.create({
              data: {
                userId: ticket.userId!,
                title: 'Admin javob berdi 💬',
                message: 'Admin murojaatingizga javob berdi',
                type: 'SUPPORT_REPLY',
                isRead: false,
                ticketId: ticket.id,
              },
            })
          );
        }

        // Send confirmation to Admin in Telegram
        await ctx.reply(
          `✅ Javob foydalanuvchiga yuborildi!\n📌 Murojaat: #${ticket.id.slice(0, 8)}\n👤 Foydalanuvchi: ${ticket.user?.name || ticket.user?.email || 'Foydalanuvchi'}`,
          {
            reply_parameters: { message_id: msg.message_id },
          } as any
        );
      } catch (err: any) {
        console.error('[Telegram] Admin reply handler error:', err);
        return next();
      }
    });

    // Delete existing webhook to guarantee clean Long Polling locally & in dev
    botInstance.telegram
      .deleteWebhook({ drop_pending_updates: false })
      .then(() => {
        console.log(`[Telegram ${isSupportBot ? 'Support' : 'Primary'}] Webhook tozalandi, Long Polling boshlanmoqda...`);
        return botInstance.launch();
      })
      .then(() => {
        console.log(`[Telegram ${isSupportBot ? 'Support' : 'Primary'}] Bot muvaffaqiyatli ishga tushdi (Long Polling).`);
      })
      .catch((err) => {
        console.error(`[Telegram ${isSupportBot ? 'Support' : 'Primary'}] Bot ishga tushirishda xatolik:`, err.message || err);
      });

    botInstances.push(botInstance);
  }

  bot = botInstances[0] || null;
  return bot;
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, '');
}

function generateOTP(): string {
  return randomInt(100000, 1000000).toString();
}
