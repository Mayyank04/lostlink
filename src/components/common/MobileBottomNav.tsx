'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { MessageService } from '@/lib/services/api';
import { BottomSheet } from '@/components/ui/BottomSheet';
import {
  Home,
  Compass,
  Plus,
  MessageSquare,
  User,
  Search,
  PackageCheck,
} from 'lucide-react';

/**
 * Native-feeling 5-tab mobile bottom bar with restrained glass surface:
 * Home · Explore · Report (accessible BottomSheet) · Inbox · Profile.
 */
export const MobileBottomNav: React.FC = () => {
  const pathname = usePathname();
  const { user, serverAuthenticated } = useAuth();
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);

  const isSignedIn = Boolean(user && serverAuthenticated);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncChatMode = () => {
      setMobileChatOpen(document.documentElement.dataset.mobileChatOpen === 'true');
    };
    syncChatMode();
    window.addEventListener('ll:mobile-chat-mode', syncChatMode);
    return () => {
      window.removeEventListener('ll:mobile-chat-mode', syncChatMode);
    };
  }, [pathname]);

  useEffect(() => {
    if (!isSignedIn || !user) {
      setUnreadMessages(0);
      return;
    }
    let cancelled = false;
    const refresh = () => {
      MessageService.getConversationsPage({ limit: 1 })
        .then((page) => {
          if (!cancelled) setUnreadMessages(page.totalUnread);
        })
        .catch(() => {});
    };
    refresh();
    const onCountsUpdated = () => refresh();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('ll:counts-updated', onCountsUpdated);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      window.removeEventListener('ll:counts-updated', onCountsUpdated);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isSignedIn, user, pathname]);

  const isAuthPage =
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/onboarding') ||
    pathname.startsWith('/college-admin/login') ||
    pathname.startsWith('/platform-admin/login');

  if (!isSignedIn || isAuthPage || mobileChatOpen) {
    return null;
  }

  const isActive = (prefix: string) =>
    prefix === '/dashboard'
      ? pathname === '/dashboard' || pathname.endsWith('/dashboard')
      : pathname.startsWith(prefix);

  return (
    <>
      <BottomSheet
        isOpen={reportSheetOpen}
        onClose={() => setReportSheetOpen(false)}
        title="Report an item"
        description="Choose whether you are looking for something or returning what you found."
      >
        <div className="space-y-3 pb-2">
          <Link
            href="/report/lost"
            onClick={() => setReportSheetOpen(false)}
            className="flex items-center gap-3.5 p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-bg)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors"
          >
            <div className="w-11 h-11 rounded-xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center shrink-0">
              <Search className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
                I lost something
              </p>
              <p className="text-[13px] text-[var(--ll-ink-muted)]">
                Share details so we can alert you if it turns up.
              </p>
            </div>
          </Link>

          <Link
            href="/report/found"
            onClick={() => setReportSheetOpen(false)}
            className="flex items-center gap-3.5 p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-bg)] hover:border-[#163D30] dark:hover:border-[#DAF69A] transition-colors"
          >
            <div className="w-11 h-11 rounded-xl bg-[var(--ll-success-bg)] text-[var(--ll-success)] flex items-center justify-center shrink-0">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-[15px] font-bold text-[var(--ll-ink)]">
                I found something
              </p>
              <p className="text-[13px] text-[var(--ll-ink-muted)]">
                Log what you found and verify the owner privately.
              </p>
            </div>
          </Link>
        </div>
      </BottomSheet>

      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 ll-glass-nav border-t pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          <Link
            href="/dashboard"
            aria-current={isActive('/dashboard') ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[12px] font-medium transition-colors ${
              isActive('/dashboard')
                ? 'text-[#163D30] dark:text-[#DAF69A] font-semibold'
                : 'text-[var(--ll-ink-muted)]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>Home</span>
          </Link>

          <Link
            href="/discover"
            aria-current={isActive('/discover') ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[12px] font-medium transition-colors ${
              isActive('/discover')
                ? 'text-[#163D30] dark:text-[#DAF69A] font-semibold'
                : 'text-[var(--ll-ink-muted)]'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span>Explore</span>
          </Link>

          <button
            type="button"
            onClick={() => setReportSheetOpen(true)}
            aria-expanded={reportSheetOpen}
            aria-label="Report lost or found item"
            className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] text-[12px] font-semibold text-[#163D30] dark:text-[#DAF69A]"
          >
            <span className="w-10 h-10 -mt-3 rounded-2xl bg-[#163D30] dark:bg-[#DAF69A] text-white dark:text-[#102F25] flex items-center justify-center shadow-card">
              <Plus className="w-5 h-5" />
            </span>
            <span>Report</span>
          </button>

          <Link
            href="/messages"
            aria-current={isActive('/messages') ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] text-[12px] font-medium transition-colors ${
              isActive('/messages')
                ? 'text-[#163D30] dark:text-[#DAF69A] font-semibold'
                : 'text-[var(--ll-ink-muted)]'
            }`}
          >
            <span className="relative">
              <MessageSquare className="w-5 h-5" />
              {unreadMessages > 0 && (
                <span
                  className="absolute -top-1.5 -right-2.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25] text-[11px] font-bold tabular-nums"
                  aria-label={`${unreadMessages} unread messages`}
                >
                  {unreadMessages > 99 ? '99+' : unreadMessages}
                </span>
              )}
            </span>
            <span>Inbox</span>
          </Link>

          <Link
            href="/profile"
            aria-current={isActive('/profile') ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[12px] font-medium transition-colors ${
              isActive('/profile')
                ? 'text-[#163D30] dark:text-[#DAF69A] font-semibold'
                : 'text-[var(--ll-ink-muted)]'
            }`}
          >
            <User className="w-5 h-5" />
            <span>Profile</span>
          </Link>
        </div>
      </nav>
    </>
  );
};
