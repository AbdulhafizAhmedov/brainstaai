// backend/src/controllers/notificationController.ts
import { prisma } from '../server.js';
import { withDbRetry } from '../services/dbUtils.js';

export const getNotifications = async (req: any, res: any) => {
  try {
    const userId = req.user.userId;
    const includeRead = req.query.all === 'true';

    const [notifications, unreadCount] = await Promise.all([
      withDbRetry(() =>
        prisma.notification.findMany({
          where: {
            userId,
            ...(includeRead ? {} : { isRead: false }),
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: {
            ticket: {
              select: {
                id: true,
                subject: true,
                status: true,
              },
            },
          },
        })
      ),
      withDbRetry(() =>
        prisma.notification.count({
          where: { userId, isRead: false },
        })
      ),
    ]);

    res.json({
      success: true,
      notifications,
      unreadCount,
    });
  } catch (err: any) {
    console.error('Get notifications error:', err);
    res.status(500).json({ error: 'Bildirishnomalarni yuklashda xatolik yuz berdi.' });
  }
};

export const markNotificationAsRead = async (req: any, res: any) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    const notification = await withDbRetry(() =>
      prisma.notification.findUnique({
        where: { id },
      })
    );

    if (!notification || notification.userId !== userId) {
      return res.status(404).json({ error: 'Bildirishnoma topilmadi.' });
    }

    const updated = await withDbRetry(() =>
      prisma.notification.update({
        where: { id },
        data: { isRead: true },
      })
    );

    res.json({ success: true, notification: updated });
  } catch (err: any) {
    console.error('Mark notification read error:', err);
    res.status(500).json({ error: 'Xatolik yuz berdi.' });
  }
};

export const markAllNotificationsAsRead = async (req: any, res: any) => {
  try {
    const userId = req.user.userId;

    await withDbRetry(() =>
      prisma.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
      })
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error('Mark all read error:', err);
    res.status(500).json({ error: 'Xatolik yuz berdi.' });
  }
};

export const deleteNotification = async (req: any, res: any) => {
  try {
    const { id } = req.params;
    const userId = req.user.userId;

    const notification = await withDbRetry(() =>
      prisma.notification.findUnique({
        where: { id },
      })
    );

    if (!notification || notification.userId !== userId) {
      return res.status(404).json({ error: 'Bildirishnoma topilmadi.' });
    }

    await withDbRetry(() =>
      prisma.notification.delete({
        where: { id },
      })
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error('Delete notification error:', err);
    res.status(500).json({ error: 'Xatolik yuz berdi.' });
  }
};
