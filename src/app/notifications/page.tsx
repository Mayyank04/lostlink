'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { NotificationItem } from '@/types/notification';
import { NotificationService } from '@/lib/services/api';
import { timeAgo, sanitizeUrl } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/common/EmptyState';
import {
  Bell,
  Target,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Check,
  Settings,
} from 'lucide-react';

interface NotificationPreferencesState {
  emailMatches: boolean;
  emailClaims: boolean;
  emailMessages: boolean;
  emailHandovers: boolean;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const { success, error } = useToast();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activeTab, setActiveTab] = useState<'all' | 'unread' | 'preferences'>('all');
  const [prefs, setPrefs] = useState<NotificationPreferencesState>({
    emailMatches: true,
    emailClaims: true,
    emailMessages: true,
    emailHandovers: true,
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  const fetchNotifs = useCallback(async () => {
    if (!user) return;
    const items = await NotificationService.getNotifications(user.id);
    setNotifications(items);
  }, [user]);

  const fetchPreferences = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch('/api/notifications/preferences', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data.preferences) {
          setPrefs({
            emailMatches: Boolean(data.preferences.emailMatches),
            emailClaims: Boolean(data.preferences.emailClaims),
            emailMessages: Boolean(data.preferences.emailMessages),
            emailHandovers: Boolean(data.preferences.emailHandovers),
          });
        }
      }
    } catch {
      // keep defaults
    }
  }, [user]);

  useEffect(() => {
    void fetchNotifs();
    void fetchPreferences();
  }, [fetchNotifs, fetchPreferences]);

  const handleTogglePreference = async (key: keyof NotificationPreferencesState, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setSavingPrefs(true);
    try {
      const res = await fetch('/api/notifications/preferences', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (!res.ok) {
        setPrefs(prefs);
        error('Save Failed', 'Unable to update notification preferences.');
        return;
      }
      success('Preferences Saved', 'Your notification settings were updated.');
    } catch {
      setPrefs(prefs);
      error('Network Error', 'Unable to save notification preferences right now.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleMarkAsRead = async (id: string) => {
    await NotificationService.markAsRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  };

  const handleMarkAllRead = async () => {
    await NotificationService.markAllAsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    success('Notifications Updated', 'All notifications marked as read.');
  };

  const filtered =
    activeTab === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  const getIcon = (type: string) => {
    switch (type) {
      case 'match_found':
        return <Target className="w-4 h-4 text-brandTeal-700" />;
      case 'claim_received':
        return <Clock className="w-4 h-4 text-blue-600" />;
      case 'claim_approved':
      case 'handover_completed':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600" />;
      case 'claim_rejected':
        return <AlertTriangle className="w-4 h-4 text-rose-600" />;
      default:
        return <Bell className="w-4 h-4 text-slate-500" />;
    }
  };

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Notification Center
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Match suggestions, ownership claim updates, and campus handover confirmations
          </p>
        </div>

        {activeTab !== 'preferences' && notifications.some((n) => !n.isRead) && (
          <Button type="button" size="sm" variant="outline" onClick={handleMarkAllRead} className="text-xs">
            <Check className="w-3.5 h-3.5 mr-1" /> Mark All as Read
          </Button>
        )}
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-3 py-1.5 rounded-lg transition-colors ${
            activeTab === 'all'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          All ({notifications.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('unread')}
          className={`px-3 py-1.5 rounded-lg transition-colors ${
            activeTab === 'unread'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          Unread ({notifications.filter((n) => !n.isRead).length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('preferences')}
          className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 ${
            activeTab === 'preferences'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Settings className="w-3.5 h-3.5" /> Preferences
        </button>
      </div>

      {activeTab === 'preferences' ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Email &amp; Alert Preferences
            </h2>
            {savingPrefs && <span className="text-xs text-slate-500">Saving...</span>}
          </div>

          <div className="space-y-3 text-xs divide-y divide-slate-100 dark:divide-slate-800">
            <label className="flex items-center justify-between pt-2 gap-4 cursor-pointer">
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Match Suggestions
                </p>
                <p className="text-slate-500">
                  Receive notifications when the deterministic matching engine finds a strong candidate for your report.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.emailMatches}
                disabled={savingPrefs}
                onChange={(e) => void handleTogglePreference('emailMatches', e.target.checked)}
                className="w-4 h-4 rounded text-brandTeal-600 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between pt-3 gap-4 cursor-pointer">
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Ownership Claim Updates
                </p>
                <p className="text-slate-500">
                  Notify me when a claim is submitted, reviewed, approved, or rejected for my items.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.emailClaims}
                disabled={savingPrefs}
                onChange={(e) => void handleTogglePreference('emailClaims', e.target.checked)}
                className="w-4 h-4 rounded text-brandTeal-600 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between pt-3 gap-4 cursor-pointer">
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Direct Messages
                </p>
                <p className="text-slate-500">
                  Alert me when a student or campus custodian replies in an active item thread.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.emailMessages}
                disabled={savingPrefs}
                onChange={(e) => void handleTogglePreference('emailMessages', e.target.checked)}
                className="w-4 h-4 rounded text-brandTeal-600 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between pt-3 gap-4 cursor-pointer">
              <div>
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Handover Confirmations
                </p>
                <p className="text-slate-500">
                  Send confirmations to {user?.email || 'your verified inbox'} when an exchange code is issued or completed.
                </p>
              </div>
              <input
                type="checkbox"
                checked={prefs.emailHandovers}
                disabled={savingPrefs}
                onChange={(e) => void handleTogglePreference('emailHandovers', e.target.checked)}
                className="w-4 h-4 rounded text-brandTeal-600 shrink-0"
              />
            </label>
          </div>
        </div>
      ) : filtered.length > 0 ? (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className={`p-4 rounded-xl border transition-colors flex items-start gap-4 ${
                !item.isRead
                  ? 'border-brandTeal-300 dark:border-brandTeal-800 bg-brandTeal-50/30 dark:bg-brandTeal-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0 mt-0.5">
                {getIcon(item.type)}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <span className="text-[11px] text-slate-500 shrink-0">
                    {timeAgo(item.createdAt)}
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {item.message}
                </p>

                <div className="flex items-center gap-3 mt-3 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  {item.linkUrl && (
                    <Link
                      href={sanitizeUrl(item.linkUrl)}
                      onClick={() => void handleMarkAsRead(item.id)}
                      className="text-xs font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
                    >
                      View Details →
                    </Link>
                  )}
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => void handleMarkAsRead(item.id)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Mark as read
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No Notifications"
          description="You are caught up with all campus lost-and-found activity."
        />
      )}
    </div>
  );
}
