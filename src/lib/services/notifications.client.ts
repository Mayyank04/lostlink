import { NotificationItem } from '@/types/notification';
import {
  getStoredNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '@/lib/storage/localStore';

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

function mapNotificationType(rawType: string): NotificationItem['type'] {
  const lower = (rawType || '').toLowerCase();
  if (lower.includes('match')) return 'match_found';
  if (lower.includes('claim_approved')) return 'claim_approved';
  if (lower.includes('claim_rejected')) return 'claim_rejected';
  if (lower.includes('claim')) return 'claim_received';
  if (lower.includes('handover')) return 'handover_completed';
  return 'system_update';
}

/**
 * Notification Service — Database-backed in-app notifications & preferences
 */
export const NotificationService = {
  async getNotifications(userId: string): Promise<NotificationItem[]> {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications)) {
          return data.notifications.map((n: any) => ({
            id: n.id,
            userId,
            type: mapNotificationType(n.type),
            title: n.title,
            message: n.message || n.body || '',
            linkUrl: n.linkUrl || '/dashboard',
            isRead: Boolean(n.isRead),
            createdAt: n.createdAt,
          }));
        }
      }
      if (!IS_DEMO_ALLOWED) return [];
    } catch {
      if (!IS_DEMO_ALLOWED) return [];
    }

    const all = getStoredNotifications();
    return all.filter((n) => n.userId === userId);
  },

  async markAsRead(id: string): Promise<void> {
    try {
      await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' });
    } catch {
      // ignore
    }
    if (IS_DEMO_ALLOWED) {
      markNotificationAsRead(id);
    }
  },

  async markAllAsRead(): Promise<void> {
    try {
      await fetch('/api/notifications/read-all', { method: 'POST' });
    } catch {
      // ignore
    }
    if (IS_DEMO_ALLOWED) {
      markAllNotificationsAsRead();
    }
  },
};
