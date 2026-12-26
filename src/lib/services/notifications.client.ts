import {
  NotificationCategoryFilter,
  NotificationItem,
  NotificationPreferencesState,
  NotificationType,
} from '@/types/notification';
import { emitCountsUpdated } from './messages.client';
import { dedupedFetch, invalidateSyncTags } from '@/lib/sync/clientSync';

export interface NotificationsPageResult {
  notifications: NotificationItem[];
  unreadCount: number;
  nextCursor: string | null;
  hasMore: boolean;
}

function mapNotificationType(rawType: string): NotificationType {
  const lower = (rawType || '').toLowerCase();
  if (lower === 'strong_match') return 'strong_match';
  if (lower.includes('match')) return 'match_found';
  if (lower === 'new_message') return 'new_message';
  if (lower === 'evidence_requested') return 'evidence_requested';
  if (lower === 'evidence_submitted') return 'evidence_submitted';
  if (lower === 'claim_approved') return 'claim_approved';
  if (lower === 'claim_rejected') return 'claim_rejected';
  if (lower === 'claim_disputed') return 'claim_disputed';
  if (lower === 'claim_cancelled') return 'claim_cancelled';
  if (lower.includes('claim')) return 'claim_received';
  if (lower === 'handover_locked') return 'handover_locked';
  if (lower === 'handover_ready' || lower === 'handover_scheduled') return 'handover_ready';
  if (lower.includes('handover')) return 'handover_completed';
  if (lower === 'membership_verified') return 'membership_verified';
  if (lower === 'membership_rejected') return 'membership_rejected';
  if (lower === 'membership_suspended') return 'membership_suspended';
  return 'system_update';
}

/**
 * Notification Service — Database-backed cursor-paginated notifications & persistent preferences
 */
export const NotificationService = {
  async getNotificationsPage(
    userId: string,
    options?: {
      cursor?: string;
      limit?: number;
      unreadOnly?: boolean;
      category?: NotificationCategoryFilter;
      collegeId?: string;
    }
  ): Promise<NotificationsPageResult> {
    const params = new URLSearchParams();
    if (options?.cursor) params.set('cursor', options.cursor);
    if (options?.limit) params.set('limit', String(options.limit));
    if (options?.unreadOnly) params.set('unreadOnly', 'true');
    if (options?.category && options.category !== 'all') params.set('category', options.category);
    if (options?.collegeId) params.set('collegeId', options.collegeId);
    const qs = params.toString() ? `?${params.toString()}` : '';

    return dedupedFetch(
      `notifications:page:${userId}:${qs}`,
      async () => {
        const res = await fetch(`/api/notifications${qs}`, { cache: 'no-store' });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || 'Could not load notifications');
        }
        const data = await res.json();
        const list: NotificationItem[] = Array.isArray(data.notifications)
          ? data.notifications.map((n: any) => ({
              id: n.id,
              userId,
              collegeId: n.collegeId || null,
              type: mapNotificationType(n.type),
              title: n.title,
              message: n.message || n.body || '',
              resourceId: n.resourceId || null,
              linkUrl: n.linkUrl || '/dashboard',
              isRead: Boolean(n.isRead),
              createdAt: n.createdAt,
            }))
          : [];

        return {
          notifications: list,
          unreadCount: Number(data.unreadCount || 0),
          nextCursor: data.nextCursor || null,
          hasMore: Boolean(data.hasMore),
        };
      },
      { ttlMs: 2500, tags: ['notifications'] }
    );
  },

  async getNotifications(userId: string): Promise<NotificationItem[]> {
    try {
      const page = await this.getNotificationsPage(userId);
      return page.notifications;
    } catch {
      return [];
    }
  },

  async markAsRead(id: string, isRead = true): Promise<boolean> {
    try {
      const res = await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead }),
      });
      if (res.ok) {
        invalidateSyncTags(['notifications']);
        emitCountsUpdated();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  async markAllAsRead(collegeId?: string): Promise<boolean> {
    try {
      const qs = collegeId ? `?collegeId=${encodeURIComponent(collegeId)}` : '';
      const res = await fetch(`/api/notifications/read-all${qs}`, { method: 'POST' });
      if (res.ok) {
        invalidateSyncTags(['notifications']);
        emitCountsUpdated();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  },

  async getPreferences(): Promise<NotificationPreferencesState> {
    return dedupedFetch(
      'notifications:preferences',
      async () => {
        const res = await fetch('/api/notifications/preferences', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error('Could not load notification preferences');
        }
        const data = await res.json();
        const p = data.preferences || {};
        return {
          emailMatches: p.emailMatches ?? true,
          emailClaims: p.emailClaims ?? true,
          emailMessages: p.emailMessages ?? true,
          emailHandovers: p.emailHandovers ?? true,
          emailMembership: p.emailMembership ?? true,
          pushEnabled: p.pushEnabled ?? true,
        };
      },
      { ttlMs: 2500, tags: ['notifications'] }
    );
  },

  async updatePreferences(
    patch: Partial<NotificationPreferencesState>
  ): Promise<NotificationPreferencesState> {
    const res = await fetch('/api/notifications/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not update notification preferences');
    }
    invalidateSyncTags(['notifications']);
    const p = data.preferences || {};
    return {
      emailMatches: p.emailMatches ?? true,
      emailClaims: p.emailClaims ?? true,
      emailMessages: p.emailMessages ?? true,
      emailHandovers: p.emailHandovers ?? true,
      emailMembership: p.emailMembership ?? true,
      pushEnabled: p.pushEnabled ?? true,
    };
  },
};
