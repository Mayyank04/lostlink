'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import {
  NotificationCategoryFilter,
  NotificationItem,
  NotificationPreferencesState,
  NotificationType,
} from '@/types/notification';
import { NotificationService } from '@/lib/services/api';
import { useCampusSync } from '@/hooks/useCampusSync';
import { timeAgo, sanitizeUrl } from '@/lib/utils';
import { PageContainer, PageHeader } from '@/components/ui/PageShell';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs';
import { EmptyState } from '@/components/common/EmptyState';
import { InlineNotice } from '@/components/feedback/InlineNotice';
import {
  Bell,
  Target,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Check,
  Settings,
  MessageSquare,
  FilePlus2,
  KeyRound,
  ShieldCheck,
  MailOpen,
  Smartphone,
} from 'lucide-react';

const CATEGORY_CHIPS: Array<{ id: NotificationCategoryFilter; label: string }> = [
  { id: 'all', label: 'All activity' },
  { id: 'matches', label: 'Matches' },
  { id: 'messages', label: 'Messages' },
  { id: 'claims', label: 'Claims & proof' },
  { id: 'handovers', label: 'Handovers' },
  { id: 'membership', label: 'Membership' },
];

const PREFERENCE_ITEMS: Array<{
  key: keyof Omit<NotificationPreferencesState, 'pushEnabled'>;
  title: string;
  description: string;
}> = [
  {
    key: 'emailMatches',
    title: 'Potential matches',
    description:
      'Email alerts when a found or lost report closely matches one of your campus listings.',
  },
  {
    key: 'emailMessages',
    title: 'New messages',
    description:
      'Privacy-safe alerts when someone messages you in a recovery thread (never includes raw chat text).',
  },
  {
    key: 'emailClaims',
    title: 'Claims and proof requests',
    description:
      'Alerts when a claim is submitted, reviewed, disputed, or when additional ownership proof is requested.',
  },
  {
    key: 'emailHandovers',
    title: 'Handover updates',
    description:
      'Updates when a campus handover is scheduled, locked, or confirmed (6-digit codes stay inside LostLink).',
  },
  {
    key: 'emailMembership',
    title: 'Membership status',
    description:
      'Confirmations when campus administrators verify, decline, or update your institutional membership.',
  },
];

function getNotificationMeta(type: NotificationType): {
  icon: React.ReactNode;
  badgeLabel: string;
  badgeVariant: 'success' | 'warning' | 'danger' | 'info' | 'secondary';
} {
  switch (type) {
    case 'strong_match':
      return {
        icon: <Target className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />,
        badgeLabel: 'Strong match',
        badgeVariant: 'success',
      };
    case 'match_found':
      return {
        icon: <Target className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />,
        badgeLabel: 'Match',
        badgeVariant: 'info',
      };
    case 'new_message':
      return {
        icon: <MessageSquare className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />,
        badgeLabel: 'Message',
        badgeVariant: 'info',
      };
    case 'evidence_requested':
    case 'evidence_submitted':
      return {
        icon: <FilePlus2 className="w-4 h-4 text-[var(--ll-warning)]" aria-hidden="true" />,
        badgeLabel: type === 'evidence_requested' ? 'Proof requested' : 'Proof added',
        badgeVariant: 'warning',
      };
    case 'claim_approved':
      return {
        icon: <CheckCircle2 className="w-4 h-4 text-[var(--ll-success)]" aria-hidden="true" />,
        badgeLabel: 'Approved',
        badgeVariant: 'success',
      };
    case 'claim_rejected':
    case 'claim_disputed':
      return {
        icon: <AlertTriangle className="w-4 h-4 text-[var(--ll-danger)]" aria-hidden="true" />,
        badgeLabel: type === 'claim_disputed' ? 'Disputed' : 'Declined',
        badgeVariant: 'danger',
      };
    case 'claim_cancelled':
      return {
        icon: <Clock className="w-4 h-4 text-[var(--ll-ink-muted)]" aria-hidden="true" />,
        badgeLabel: 'Withdrawn',
        badgeVariant: 'secondary',
      };
    case 'claim_received':
      return {
        icon: <Clock className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />,
        badgeLabel: 'Claim',
        badgeVariant: 'info',
      };
    case 'handover_ready':
    case 'handover_scheduled':
      return {
        icon: <KeyRound className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />,
        badgeLabel: 'Handover',
        badgeVariant: 'info',
      };
    case 'handover_locked':
      return {
        icon: <AlertTriangle className="w-4 h-4 text-[var(--ll-warning)]" aria-hidden="true" />,
        badgeLabel: 'Code locked',
        badgeVariant: 'warning',
      };
    case 'handover_completed':
      return {
        icon: <CheckCircle2 className="w-4 h-4 text-[var(--ll-success)]" aria-hidden="true" />,
        badgeLabel: 'Returned',
        badgeVariant: 'success',
      };
    case 'membership_verified':
      return {
        icon: <ShieldCheck className="w-4 h-4 text-[var(--ll-success)]" aria-hidden="true" />,
        badgeLabel: 'Verified',
        badgeVariant: 'success',
      };
    case 'membership_rejected':
    case 'membership_suspended':
      return {
        icon: <AlertTriangle className="w-4 h-4 text-[var(--ll-danger)]" aria-hidden="true" />,
        badgeLabel: 'Membership',
        badgeVariant: 'danger',
      };
    default:
      return {
        icon: <Bell className="w-4 h-4 text-[var(--ll-ink-muted)]" aria-hidden="true" />,
        badgeLabel: 'Update',
        badgeVariant: 'secondary',
      };
  }
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const { success, error } = useToast();

  const [activeTab, setActiveTab] = useState<'all' | 'unread' | 'preferences'>('all');
  const [category, setCategory] = useState<NotificationCategoryFilter>('all');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [prefs, setPrefs] = useState<NotificationPreferencesState>({
    emailMatches: true,
    emailClaims: true,
    emailMessages: true,
    emailHandovers: true,
    emailMembership: true,
    pushEnabled: true,
  });
  const [savingPrefKey, setSavingPrefKey] = useState<string | null>(null);

  const [pushSupported, setPushSupported] = useState(false);
  const [iosNeedsHomeScreenForPush, setIosNeedsHomeScreenForPush] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushDeviceCount, setPushDeviceCount] = useState(0);
  const [pushVapidKey, setPushVapidKey] = useState<string | null>(null);
  const [pushDeliveryConfigured, setPushDeliveryConfigured] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const loadNotifications = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user || activeTab === 'preferences') return;
      if (!options?.silent) {
        setIsLoading(true);
      }
      try {
        const page = await NotificationService.getNotificationsPage(user.id, {
          limit: 25,
          unreadOnly: activeTab === 'unread',
          category,
        });
        setNotifications(page.notifications);
        setUnreadCount(page.unreadCount);
        setNextCursor(page.nextCursor);
        setHasMore(page.hasMore);
      } catch {
        // Keep existing state on transient error
      } finally {
        if (!options?.silent) {
          setIsLoading(false);
        }
      }
    },
    [user, activeTab, category]
  );

  const loadPreferencesAndPush = useCallback(async () => {
    if (!user) return;
    try {
      const loaded = await NotificationService.getPreferences();
      setPrefs(loaded);
    } catch {
      // keep defaults
    }

    if (typeof window !== 'undefined') {
      const ua = window.navigator.userAgent;
      const isIos = /iPhone|iPad|iPod/i.test(ua);
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

      if ('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window) {
        setPushSupported(true);
        setIosNeedsHomeScreenForPush(false);
        try {
          const res = await fetch('/api/notifications/push', { cache: 'no-store' });
          if (res.ok) {
            const data = await res.json();
            setPushSubscribed(Boolean(data.subscribed));
            setPushDeviceCount(Number(data.deviceCount || 0));
            setPushVapidKey(typeof data.vapidPublicKey === 'string' ? data.vapidPublicKey : null);
            setPushDeliveryConfigured(Boolean(data.deliveryConfigured));
          }
        } catch {
          // non-blocking
        }
      } else if (isIos && !isStandalone) {
        setIosNeedsHomeScreenForPush(true);
      }
    }
  }, [user]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    void loadPreferencesAndPush();
  }, [loadPreferencesAndPush]);

  useCampusSync({
    tags: ['notifications'],
    enabled: Boolean(user),
    pollIntervalMs: 25000,
    pauseWhen: Boolean(savingPrefKey || pushBusy),
    onSync: async () => {
      if (activeTab === 'preferences') {
        await loadPreferencesAndPush();
      } else {
        await loadNotifications({ silent: true });
      }
    },
  });

  const handleLoadMore = async () => {
    if (!user || !nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const page = await NotificationService.getNotificationsPage(user.id, {
        cursor: nextCursor,
        limit: 25,
        unreadOnly: activeTab === 'unread',
        category,
      });
      setNotifications((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...page.notifications.filter((n) => !seen.has(n.id))];
      });
      setUnreadCount(page.unreadCount);
      setNextCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (err: unknown) {
      error('Could not load older alerts', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleToggleRead = async (item: NotificationItem, desiredRead: boolean) => {
    const ok = await NotificationService.markAsRead(item.id, desiredRead);
    if (!ok) {
      error('Update failed', 'Could not update notification read state.');
      return;
    }

    if (activeTab === 'unread' && desiredRead) {
      setNotifications((prev) => prev.filter((n) => n.id !== item.id));
    } else {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: desiredRead } : n))
      );
    }
    setUnreadCount((prev) =>
      desiredRead ? Math.max(0, prev - (item.isRead ? 0 : 1)) : prev + (item.isRead ? 1 : 0)
    );
  };

  const handleMarkAllRead = async () => {
    const ok = await NotificationService.markAllAsRead();
    if (!ok) {
      error('Update failed', 'Could not mark notifications as read.');
      return;
    }
    if (activeTab === 'unread') {
      setNotifications([]);
    } else {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    }
    setUnreadCount(0);
    success('All caught up', 'Every notification has been marked as read.');
  };

  const handleTogglePreference = async (key: keyof NotificationPreferencesState) => {
    const nextValue = !prefs[key];
    setPrefs((prev) => ({ ...prev, [key]: nextValue }));
    setSavingPrefKey(key);
    try {
      const saved = await NotificationService.updatePreferences({ [key]: nextValue });
      setPrefs(saved);
      success('Preferences saved', 'Your notification settings were updated.');
    } catch (err: unknown) {
      setPrefs((prev) => ({ ...prev, [key]: !nextValue }));
      error('Save failed', err instanceof Error ? err.message : 'Unable to save preference.');
    } finally {
      setSavingPrefKey(null);
    }
  };

  const handleToggleWebPush = async () => {
    if (!pushSupported) return;
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      if (pushSubscribed) {
        const existing = await reg.pushManager.getSubscription();
        const endpoint = existing?.endpoint;
        if (existing) await existing.unsubscribe();
        await fetch('/api/notifications/push', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(endpoint ? { endpoint } : {}),
        });
        setPushSubscribed(false);
        setPushDeviceCount((c) => Math.max(0, c - 1));
        setPrefs((prev) => ({ ...prev, pushEnabled: false }));
        success('Browser alerts disabled', 'In-app notifications remain active.');
      } else {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') {
          error('Permission declined', 'Browser notifications remain turned off.');
          return;
        }
        if (!pushVapidKey) {
          error(
            'Web push not configured',
            'Browser push alerts require deployment VAPID keys. In-app notifications remain active.'
          );
          return;
        }
        const padding = '='.repeat((4 - (pushVapidKey.length % 4)) % 4);
        const base64 = (pushVapidKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const rawData = window.atob(base64);
        const applicationServerKey = Uint8Array.from(rawData, (char) => char.charCodeAt(0));

        const subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
        const json = subscription.toJSON();
        const res = await fetch('/api/notifications/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          error('Subscription failed', data.error || 'Could not enable browser push alerts.');
          return;
        }
        setPushSubscribed(true);
        setPushDeviceCount(Number(data.deviceCount || 1));
        setPrefs((prev) => ({ ...prev, pushEnabled: true }));
        success('Browser alerts enabled', 'You will receive privacy-safe campus recovery alerts.');
      }
    } catch {
      error('Push unavailable', 'Browser push alerts are unavailable on this device.');
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <PageContainer size="default" className="py-6 sm:py-8 pb-24 md:pb-12 space-y-6">
      <PageHeader
        title="Notifications"
        subtitle="Match suggestions, messages, ownership claims, proof requests, and handover confirmations."
        actions={
          activeTab !== 'preferences' && unreadCount > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleMarkAllRead()}
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              Mark all read
            </Button>
          ) : undefined
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as 'all' | 'unread' | 'preferences')}
      >
        <TabsList>
          <TabsTrigger value="all">All alerts</TabsTrigger>
          <TabsTrigger value="unread">
            Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </TabsTrigger>
          <TabsTrigger value="preferences">
            <Settings className="w-4 h-4 mr-1.5 inline" aria-hidden="true" />
            Preferences
          </TabsTrigger>
        </TabsList>

        {(activeTab === 'all' || activeTab === 'unread') && (
          <div className="mt-5 space-y-5">
            {/* Category Filter Rail */}
            <div
              role="group"
              aria-label="Filter notifications by category"
              className="flex flex-wrap items-center gap-2"
            >
              {CATEGORY_CHIPS.map((chip) => {
                const active = category === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategory(chip.id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-[13px] font-semibold border transition-colors ${
                      active
                        ? 'bg-[#163D30] text-white border-[#163D30] dark:bg-[#DAF69A] dark:text-[#102F25] dark:border-[#DAF69A]'
                        : 'bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] border-[var(--ll-border)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {isLoading ? (
              <div className="space-y-3" aria-busy="true">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-24 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse"
                  />
                ))}
              </div>
            ) : notifications.length > 0 ? (
              <div className="space-y-3">
                {notifications.map((item) => {
                  const meta = getNotificationMeta(item.type);
                  return (
                    <article
                      key={item.id}
                      className={`rounded-2xl border p-4 sm:p-5 transition-colors flex items-start gap-3.5 ${
                        !item.isRead
                          ? 'border-[#163D30]/40 dark:border-[#DAF69A]/40 bg-[var(--ll-info-bg)]'
                          : 'border-[var(--ll-border)] bg-[var(--ll-surface)]'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-[var(--ll-surface)] border border-[var(--ll-border)] flex items-center justify-center shrink-0 mt-0.5">
                        {meta.icon}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <h2 className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
                              {item.title}
                            </h2>
                            <Badge variant={meta.badgeVariant}>{meta.badgeLabel}</Badge>
                            {!item.isRead && (
                              <span
                                className="w-2 h-2 rounded-full bg-[#163D30] dark:bg-[#DAF69A]"
                                aria-label="Unread notification"
                              />
                            )}
                          </div>
                          <span className="text-[12.5px] text-[var(--ll-ink-subtle)] tabular-nums shrink-0">
                            {timeAgo(item.createdAt)}
                          </span>
                        </div>

                        <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
                          {item.message}
                        </p>

                        <div className="flex flex-wrap items-center gap-4 pt-2">
                          {item.linkUrl && (
                            <Link
                              href={sanitizeUrl(item.linkUrl)}
                              onClick={() => {
                                if (!item.isRead) void handleToggleRead(item, true);
                              }}
                              className="inline-flex items-center min-h-[36px] text-[13.5px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                            >
                              Open details →
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleToggleRead(item, !item.isRead)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] text-[13px] font-medium text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]"
                          >
                            {item.isRead ? (
                              <>
                                <MailOpen className="w-3.5 h-3.5" aria-hidden="true" />
                                Mark unread
                              </>
                            ) : (
                              <>
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                Mark as read
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}

                {hasMore && (
                  <div className="pt-2 text-center">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleLoadMore()}
                      isLoading={isLoadingMore}
                    >
                      Load older notifications
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <EmptyState
                icon={Bell}
                title={activeTab === 'unread' ? 'No unread notifications' : 'No notifications yet'}
                description={
                  activeTab === 'unread'
                    ? 'You have reviewed every campus alert.'
                    : 'Match updates, messages, claims, and handover confirmations appear here.'
                }
              />
            )}
          </div>
        )}

        <TabsContent value="preferences" className="mt-6 space-y-6">
          <InlineNotice tone="info" title="Privacy-first alerts">
            Email and browser notifications never include raw chat text, private ownership answers, or 6-digit handover pickup codes.
          </InlineNotice>

          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--ll-border)]">
              <div>
                <h2 className="font-display text-[17px] font-bold text-[var(--ll-ink)]">
                  Email alert preferences
                </h2>
                <p className="text-[13.5px] text-[var(--ll-ink-muted)] mt-0.5">
                  Delivered to {user?.email || 'your verified inbox'} when email delivery is active.
                </p>
              </div>
              {savingPrefKey && (
                <span className="text-[12.5px] text-[var(--ll-ink-subtle)]">Saving…</span>
              )}
            </div>

            <div className="divide-y divide-[var(--ll-border)]">
              {PREFERENCE_ITEMS.map((item) => {
                const enabled = prefs[item.key];
                return (
                  <div
                    key={item.key}
                    className="py-4 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold text-[var(--ll-ink)]">
                        {item.title}
                      </p>
                      <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                        {item.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={item.title}
                      disabled={savingPrefKey === item.key}
                      onClick={() => void handleTogglePreference(item.key)}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                        enabled
                          ? 'bg-[#163D30] border-[#163D30] dark:bg-[#DAF69A] dark:border-[#DAF69A]'
                          : 'bg-[var(--ll-surface-subtle)] border-[var(--ll-border-strong)]'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full transition-transform ${
                          enabled
                            ? 'translate-x-6 bg-white dark:bg-[#102F25]'
                            : 'translate-x-1 bg-[var(--ll-ink-muted)]'
                        }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Optional Browser Web Push Controls */}
          <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-[16px] font-bold text-[var(--ll-ink)]">
                    Browser push notifications
                  </h2>
                  <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                    {!pushSupported
                      ? iosNeedsHomeScreenForPush
                        ? 'On iPhone and iPad, add LostLink to your Home Screen from Safari Share to enable browser push alerts on iOS 16.4+. Email and in-app alerts remain active.'
                        : 'This browser does not support Web Push alerts. In-app notifications remain active.'
                      : !pushVapidKey
                      ? 'Browser push keys are not configured on this deployment yet. In-app and email alerts remain active.'
                      : pushSubscribed
                      ? `Enabled on ${pushDeviceCount} device${pushDeviceCount === 1 ? '' : 's'}${
                          pushDeliveryConfigured ? '' : ' (awaiting server VAPID private key)'
                        }.`
                      : 'Receive generic lock-screen alerts on this browser for matches, messages, and handovers.'}
                  </p>
                </div>
              </div>

              {pushSupported && (
                <Button
                  type="button"
                  size="sm"
                  variant={pushSubscribed ? 'outline' : 'primary'}
                  disabled={!pushSubscribed && !pushVapidKey}
                  isLoading={pushBusy}
                  onClick={() => void handleToggleWebPush()}
                >
                  {pushSubscribed ? 'Disable on this device' : 'Enable browser alerts'}
                </Button>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </PageContainer>
  );
}
