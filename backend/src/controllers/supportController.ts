// backend/src/controllers/supportController.ts
import { prisma } from '../server.js';
import { env } from '../config/env.js';
import { withDbRetry } from '../services/dbUtils.js';
import { encryptText, decryptText } from '../utils/cryptoUtils.js';

export async function safeTelegramSend(token: string, payload: any): Promise<boolean> {
  try {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const response = await fetch(url, {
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
    const encryptedMessage = encryptText(trimmedMessage);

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

    // 1. Create ticket in DB with encrypted initial message
    const ticket = await withDbRetry(() =>
      prisma.supportTicket.create({
        data: {
          userId,
          subject: trimmedSubject,
          message: encryptedMessage,
          status: 'OPEN',
          messages: {
            create: {
              senderType: 'USER',
              content: encryptedMessage,
            },
          },
        },
      })
    );

    // 2. Send Telegram notification to admin support chat
    const token = env.SUPPORT_BOT_TOKEN;
    const chatId = env.TELEGRAM_SUPPORT_CHAT_ID;

    if (token && chatId) {
      const escapeHtml = (str: string) =>
        str
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      const text = `📩 <b>YANGI MUROJAAT (#${ticket.id.slice(0, 8)})</b>
<code>Ticket ID: ${ticket.id}</code>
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
                callback_data: `resolve_ticket_${ticket.id.slice(0, 8)}`,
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
        message: trimmedMessage,
        status: ticket.status,
        createdAt: ticket.createdAt,
      },
    });
  } catch (err: any) {
    console.error('Submit support ticket error:', err);
    res.status(500).json({ error: 'Murojaatni yuborishda xatolik yuz berdi.' });
  }
};

export const getUserTickets = async (req: any, res: any) => {
  try {
    const userId = req.user.userId;
    const tickets = await withDbRetry(() =>
      prisma.supportTicket.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: {
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      })
    );

    const decryptedTickets = tickets.map((t) => {
      const lastMessage = t.messages[0];
      return {
        id: t.id,
        subject: t.subject,
        status: t.status,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
        message: decryptText(t.message),
        lastMessage: lastMessage
          ? {
              id: lastMessage.id,
              senderType: lastMessage.senderType,
              content: decryptText(lastMessage.content),
              createdAt: lastMessage.createdAt,
            }
          : null,
      };
    });

    res.json({ success: true, tickets: decryptedTickets });
  } catch (err: any) {
    console.error('Get user tickets error:', err);
    res.status(500).json({ error: 'Murojaatlarni yuklashda xatolik yuz berdi.' });
  }
};

export const getTicketMessages = async (req: any, res: any) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    const ticket = await withDbRetry(() =>
      prisma.supportTicket.findUnique({
        where: { id },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
          },
        },
      })
    );

    if (!ticket) {
      return res.status(404).json({ error: 'Murojaat topilmadi.' });
    }

    if (ticket.userId && ticket.userId !== userId) {
      return res.status(403).json({ error: "Ruxsat berilmagan." });
    }

    let rawMessages = ticket.messages;
    if (rawMessages.length === 0 && ticket.message) {
      rawMessages = [
        {
          id: `initial-${ticket.id}`,
          ticketId: ticket.id,
          senderType: 'USER',
          content: ticket.message,
          createdAt: ticket.createdAt,
        } as any,
      ];
    }

    const decryptedMessages = rawMessages.map((m) => ({
      id: m.id,
      ticketId: m.ticketId,
      senderType: m.senderType,
      content: decryptText(m.content),
      createdAt: m.createdAt,
    }));

    res.json({
      success: true,
      ticket: {
        id: ticket.id,
        subject: ticket.subject,
        status: ticket.status,
        createdAt: ticket.createdAt,
        updatedAt: ticket.updatedAt,
      },
      messages: decryptedMessages,
    });
  } catch (err: any) {
    console.error('Get ticket messages error:', err);
    res.status(500).json({ error: 'Xabarlarni yuklashda xatolik yuz berdi.' });
  }
};

export const sendTicketMessage = async (req: any, res: any) => {
  try {
    const { id } = req.params;
    const { content } = req.body;
    const userId = req.user.userId;

    if (!content || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ error: 'Xabar matni kiritilishi shart.' });
    }

    const ticket = await withDbRetry(() =>
      prisma.supportTicket.findUnique({
        where: { id },
        include: { user: true },
      })
    );

    if (!ticket) {
      return res.status(404).json({ error: 'Murojaat topilmadi.' });
    }

    if (ticket.userId && ticket.userId !== userId) {
      return res.status(403).json({ error: "Ruxsat berilmagan." });
    }

    const trimmedContent = content.trim();
    const encryptedContent = encryptText(trimmedContent);

    // Save user reply in DB
    const message = await withDbRetry(() =>
      prisma.ticketMessage.create({
        data: {
          ticketId: ticket.id,
          senderType: 'USER',
          content: encryptedContent,
        },
      })
    );

    // If ticket was resolved, mark as open again
    if (ticket.status === 'RESOLVED') {
      await withDbRetry(() =>
        prisma.supportTicket.update({
          where: { id: ticket.id },
          data: { status: 'OPEN' },
        })
      );
    }

    // Send notification to Telegram admin chat
    const token = env.SUPPORT_BOT_TOKEN;
    const chatId = env.TELEGRAM_SUPPORT_CHAT_ID;

    if (token && chatId) {
      const escapeHtml = (str: string) =>
        str
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      const userName = ticket.user?.name || 'Foydalanuvchi';

      const text = `💬 <b>FOYDALANUVCHIDAN JAVOB (#${ticket.id.slice(0, 8)})</b>
<code>Ticket ID: ${ticket.id}</code>
────────────────────────
👤 <b>Foydalanuvchi:</b> ${escapeHtml(userName)}
📌 <b>Mavzu:</b> ${escapeHtml(ticket.subject)}

💬 <b>Xabar:</b>
"${escapeHtml(trimmedContent)}"`;

      await safeTelegramSend(token, {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: '✅ Hal qilindi',
                callback_data: `resolve_ticket_${ticket.id.slice(0, 8)}`,
              },
            ],
          ],
        },
      });
    }

    res.json({
      success: true,
      message: {
        id: message.id,
        ticketId: message.ticketId,
        senderType: message.senderType,
        content: trimmedContent,
        createdAt: message.createdAt,
      },
    });
  } catch (err: any) {
    console.error('Send ticket message error:', err);
    res.status(500).json({ error: 'Xabarni yuborishda xatolik yuz berdi.' });
  }
};
