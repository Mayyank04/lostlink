import { Prisma, UserStatus } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  getEmailProviderStatus,
  sendNotificationAlertEmail,
} from '@/lib/email/provider';
import { isWebPushConfigured, sendWebPushToUser } from '@/lib/notifications/webPush';
import { logger } from '@/lib/logger';

export type CanonicalNotificationType =
  | 'match_found'
  | 'strong_match'
  | 'new_message'
  | 'claim_received'
  | 'claim_approved'
  | 'claim_rejected'
  | 'claim_disputed'
  | 'claim_cancelled'
  | 'evidence_requested'
  | 'evidence_submitted'
  | 'handover_ready'
  | 'handover_locked'
  | 'handover_completed'
  | 'membership_verified'
  | 'membership_rejected'
  | 'membership_suspended'
  | 'SYSTEM';

export type NotificationCategory =
  | 'matches'
  | 'messages'
  | 'claims'
  | 'handovers'
  | 'membership';

export interface NotificationInput {
  userId: string;
  collegeId?: string | null;
  type: CanonicalNotificationType;
  title: string;
  message: string;
  resourceId?: string | null;
  linkUrl?: string | null;
  metadata?: Record<string, unknown> | null;
  /** Optional privacy-safe copy override for email/push (defaults to title/message). */
  externalSummary?: string;
  ctaLabel?: string;
  /** Allow email even if user status is SUSPENDED (for membership decision alerts). */
  allowWhenSuspended?: boolean;
}

export interface QueuedExternalAlert {
  userId: string;
  collegeId: string | null;
  type: CanonicalNotificationType;
  title: string;
  summary: string;
  linkUrl: string;
  ctaLabel: string;
  allowWhenSuspended: boolean;
}

const MESSAGE_ALERT_COALESCE_MS = 15 * 60 * 1000;

export function getNotificationCategoryTypes(category: NotificationCategory): string[] {
  switch (category) {
    case 'matches':
      return ['match_found', 'strong_match'];
    case 'messages':
      return ['new_message'];
    case 'claims':
      return [
        'claim_received',
        'claim_approved',
        'claim_rejected',
        'claim_disputed',
        'claim_cancelled',
        'evidence_requested',
        'evidence_submitted',
      ];
    case 'handovers':
      return ['handover_ready', 'handover_locked', 'handover_completed', 'handover_scheduled'];
    case 'membership':
      return ['membership_verified', 'membership_rejected', 'membership_suspended', 'SYSTEM'];
  }
}

export function isMembershipNotificationType(type: string): boolean {
  const lower = (type || '').toLowerCase();
  return lower.startsWith('membership_') || lower === 'system';
}

function getPreferenceKeyForType(
  type: CanonicalNotificationType
): 'emailMatches' | 'emailClaims' | 'emailMessages' | 'emailHandovers' | 'emailMembership' {
  switch (type) {
    case 'match_found':
    case 'strong_match':
      return 'emailMatches';
    case 'new_message':
      return 'emailMessages';
    case 'handover_ready':
    case 'handover_locked':
    case 'handover_completed':
      return 'emailHandovers';
    case 'membership_verified':
    case 'membership_rejected':
    case 'membership_suspended':
    case 'SYSTEM':
      return 'emailMembership';
    case 'claim_received':
    case 'claim_approved':
    case 'claim_rejected':
    case 'claim_disputed':
    case 'claim_cancelled':
    case 'evidence_requested':
    case 'evidence_submitted':
    default:
      return 'emailClaims';
  }
}

function defaultCtaLabelForType(type: CanonicalNotificationType): string {
  switch (type) {
    case 'match_found':
    case 'strong_match':
      return 'Review match';
    case 'new_message':
      return 'Open conversation';
    case 'evidence_requested':
      return 'Add ownership proof';
    case 'evidence_submitted':
    case 'claim_received':
    case 'claim_approved':
    case 'claim_rejected':
    case 'claim_disputed':
    case 'claim_cancelled':
      return 'View claim status';
    case 'handover_ready':
    case 'handover_locked':
    case 'handover_completed':
      return 'View handover status';
    case 'membership_verified':
      return 'Open LostLink campus';
    case 'membership_rejected':
    case 'membership_suspended':
      return 'View account status';
    default:
      return 'Open LostLink';
  }
}

function sanitizeSafeInternalLink(linkUrl?: string | null): string {
  if (!linkUrl) return '/notifications';
  const trimmed = linkUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return trimmed;
  }
  return '/notifications';
}

function sanitizeNotificationText(text: string, maxLen: number): string {
  return text.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Records an in-app notification inside an active Prisma transaction or top-level client.
 * - Coalesces unread `new_message` alerts per conversation so rapid chat bursts never flood `/notifications`.
 * - Returns a `QueuedExternalAlert` descriptor when external email/Web Push dispatch should run post-commit.
 */
export async function recordInAppNotification(
  db: Prisma.TransactionClient | typeof prisma,
  input: NotificationInput
): Promise<{ notificationId: string; externalAlert: QueuedExternalAlert | null }> {
  const safeTitle = sanitizeNotificationText(input.title, 140) || 'LostLink update';
  const safeMessage =
    sanitizeNotificationText(input.message, 320) ||
    'Open LostLink to review your latest campus recovery update.';
  const safeLink = sanitizeSafeInternalLink(input.linkUrl);
  const now = new Date();

  let shouldDispatchExternal = true;
  let notificationId: string;

  if (input.type === 'new_message' && input.resourceId) {
    const existingUnread = await db.notification.findFirst({
      where: {
        userId: input.userId,
        type: 'new_message',
        resourceId: input.resourceId,
        isRead: false,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existingUnread) {
      let existingCount = 1;
      let lastAlertedAt = existingUnread.createdAt.getTime();
      if (existingUnread.metadata) {
        try {
          const parsed = JSON.parse(existingUnread.metadata) as {
            unreadMessages?: number;
            lastExternalAlertAt?: string;
          };
          if (typeof parsed.unreadMessages === 'number' && parsed.unreadMessages >= 1) {
            existingCount = parsed.unreadMessages;
          }
          if (parsed.lastExternalAlertAt) {
            const parsedTime = new Date(parsed.lastExternalAlertAt).getTime();
            if (Number.isFinite(parsedTime)) lastAlertedAt = parsedTime;
          }
        } catch {
          // ignore malformed metadata
        }
      }

      const nextCount = existingCount + 1;
      shouldDispatchExternal = now.getTime() - lastAlertedAt >= MESSAGE_ALERT_COALESCE_MS;

      const updated = await db.notification.update({
        where: { id: existingUnread.id },
        data: {
          collegeId: input.collegeId ?? existingUnread.collegeId,
          title: safeTitle,
          message: `You have ${nextCount} unread messages in your campus recovery conversation.`,
          linkUrl: safeLink,
          createdAt: now,
          metadata: JSON.stringify({
            ...(input.metadata || {}),
            unreadMessages: nextCount,
            lastExternalAlertAt: shouldDispatchExternal
              ? now.toISOString()
              : new Date(lastAlertedAt).toISOString(),
          }),
        },
        select: { id: true },
      });
      notificationId = updated.id;
    } else {
      const created = await db.notification.create({
        data: {
          userId: input.userId,
          collegeId: input.collegeId ?? null,
          type: input.type,
          title: safeTitle,
          message: safeMessage,
          resourceId: input.resourceId ?? null,
          linkUrl: safeLink,
          metadata: JSON.stringify({
            ...(input.metadata || {}),
            unreadMessages: 1,
            lastExternalAlertAt: now.toISOString(),
          }),
        },
        select: { id: true },
      });
      notificationId = created.id;
    }
  } else {
    const created = await db.notification.create({
      data: {
        userId: input.userId,
        collegeId: input.collegeId ?? null,
        type: input.type,
        title: safeTitle,
        message: safeMessage,
        resourceId: input.resourceId ?? null,
        linkUrl: safeLink,
        metadata: input.metadata ? JSON.stringify(input.metadata) : null,
      },
      select: { id: true },
    });
    notificationId = created.id;
  }

  const externalAlert: QueuedExternalAlert | null = shouldDispatchExternal
    ? {
        userId: input.userId,
        collegeId: input.collegeId ?? null,
        type: input.type,
        title: safeTitle,
        summary: sanitizeNotificationText(input.externalSummary || safeMessage, 240),
        linkUrl: safeLink,
        ctaLabel: input.ctaLabel || defaultCtaLabelForType(input.type),
        allowWhenSuspended: Boolean(input.allowWhenSuspended),
      }
    : null;

  return { notificationId, externalAlert };
}

/**
 * Post-commit external notification delivery (transactional email + optional Web Push).
 * Strictly respects persisted `NotificationPreference` toggles, never reveals private
 * message text or handover OTPs, and never throws back into primary HTTP handlers.
 */
export async function dispatchExternalAlerts(
  alerts: Array<QueuedExternalAlert | null | undefined>
): Promise<{ emailsSent: number; pushesDelivered: number }> {
  const validAlerts = alerts.filter((a): a is QueuedExternalAlert => Boolean(a));
  if (validAlerts.length === 0) {
    return { emailsSent: 0, pushesDelivered: 0 };
  }

  const emailStatus = getEmailProviderStatus();
  const pushConfigured = isWebPushConfigured();
  if (!emailStatus.configured && !pushConfigured) {
    return { emailsSent: 0, pushesDelivered: 0 };
  }

  const userIds = Array.from(new Set(validAlerts.map((a) => a.userId)));
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: {
      id: true,
      email: true,
      status: true,
      notificationPreference: true,
    },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  let emailsSent = 0;
  let pushesDelivered = 0;

  await Promise.all(
    validAlerts.map(async (alert) => {
      const recipient = userMap.get(alert.userId);
      if (!recipient) return;
      if (recipient.status === UserStatus.SUSPENDED && !alert.allowWhenSuspended) return;

      const pref = recipient.notificationPreference;
      const prefKey = getPreferenceKeyForType(alert.type);
      const emailAllowed = pref ? Boolean(pref[prefKey]) : true;
      const pushAllowed = pref ? Boolean(pref.pushEnabled) : true;

      if (emailAllowed && emailStatus.configured && recipient.email) {
        try {
          const result = await sendNotificationAlertEmail({
            to: recipient.email,
            subject: `LostLink — ${alert.title}`,
            heading: alert.title,
            summary: alert.summary,
            ctaLabel: alert.ctaLabel,
            ctaPath: alert.linkUrl,
            footerNote:
              'You can manage your LostLink alert preferences anytime under Profile or Notifications.',
          });
          if (result.delivered) emailsSent++;
        } catch (err) {
          logger.warn('[NotificationService] External email alert skipped/failed', {
            userId: alert.userId,
            type: alert.type,
            error: err instanceof Error ? err.message : 'unknown_error',
          });
        }
      }

      if (pushAllowed && pushConfigured) {
        try {
          const pushRes = await sendWebPushToUser(alert.userId, {
            title: alert.title,
            body: alert.summary,
            url: alert.linkUrl,
          });
          pushesDelivered += pushRes.delivered;
        } catch (err) {
          logger.warn('[NotificationService] External push alert failed', {
            userId: alert.userId,
            type: alert.type,
            error: err instanceof Error ? err.message : 'unknown_error',
          });
        }
      }
    })
  );

  return { emailsSent, pushesDelivered };
}
