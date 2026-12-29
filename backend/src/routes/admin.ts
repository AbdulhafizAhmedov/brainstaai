import { Router, Request, Response } from 'express';
import { prisma } from '../server.js';
import { authenticateToken } from '../services/authService.js';
import { env } from '../config/env.js';

const router = Router();

router.get('/overview', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    const currentUser = userId
      ? await prisma.user.findUnique({ where: { id: userId }, select: { email: true } })
      : null;

    const email = (currentUser?.email || (req as any).user?.email || '').toLowerCase();
    if (!email || !env.ADMIN_EMAILS.includes(email)) {
      return res.status(403).json({ message: 'Forbidden', error: 'Forbidden' });
    }

    const [totalUsers, verifiedUsers, users] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isPhoneVerified: true } }),
      prisma.user.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          name: true,
          email: true,
          phoneNumber: true,
          telegramId: true,
          isPhoneVerified: true,
          createdAt: true,
          _count: { select: { words: true, tickets: true } },
        },
      }),
    ]);

    const serializedUsers = users.map((u) => ({
      ...u,
      telegramId: u.telegramId != null ? u.telegramId.toString() : null,
    }));

    return res.json({ totalUsers, verifiedUsers, users: serializedUsers });
  } catch (err) {
    console.error('[admin/overview] error:', err);
    return res.status(500).json({
      message: "Admin statistikasini olishda server xatosi yuz berdi.",
      error: "Admin statistikasini olishda server xatosi yuz berdi.",
    });
  }
});

export default router;