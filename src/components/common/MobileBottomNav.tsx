'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  Home,
  Compass,
  Plus,
  MessageSquare,
  User,
  X,
  Search,
  PackageCheck,
} from 'lucide-react';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Native-feeling 5-tab mobile bottom bar:
 * Home · Explore · Report (accessible bottom sheet) · Inbox · Profile
 * Includes Escape handling, focus trap, focus restoration, body scroll lock,
 * and safe-area bottom insets (resolving Phase 00 finding A-12).
 */
export const MobileBottomNav: React.FC = () => {
  const pathname = usePathname();
  const { user, serverAuthenticated } = useAuth();
  const [reportSheetOpen, setReportSheetOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const isSignedIn = Boolean(user && serverAuthenticated);
  const isAuthPage =
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/college-admin/login') ||
    pathname.startsWith('/platform-admin/login');

  useEffect(() => {
    if (!reportSheetOpen) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusables = sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    if (focusables && focusables.length > 0) {
      focusables[0].focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setReportSheetOpen(false);
        return;
      }
      if (e.key === 'Tab' && sheetRef.current) {
        const items = Array.from(
          sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const returnFocusEl = triggerRef.current;
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      returnFocusEl?.focus();
    };
  }, [reportSheetOpen]);

  if (!isSignedIn || isAuthPage) {
    return null;
  }

  const isActive = (prefix: string) =>
    prefix === '/dashboard'
      ? pathname === '/dashboard' || pathname.endsWith('/dashboard')
      : pathname.startsWith(prefix);

  return (
    <>
      {reportSheetOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-[#111713]/60 flex items-end animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Choose what to report"
          onClick={() => setReportSheetOpen(false)}
        >
          <div
            ref={sheetRef}
            className="w-full bg-[var(--ll-surface)] rounded-t-3xl border-t border-[var(--ll-border)] p-5 pb-8 pb-safe space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[var(--ll-border-strong)] mx-auto mb-1" />
            <div className="flex items-center justify-between pb-1">
              <h2 className="font-display text-lg font-bold text-[var(--ll-ink)]">
                Report an item
              </h2>
              <button
                type="button"
                onClick={() => setReportSheetOpen(false)}
                aria-label="Close report menu"
                className="h-10 w-10 rounded-xl flex items-center justify-center text-[var(--ll-ink-muted)] hover:bg-[var(--ll-surface-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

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
        </div>
      )}

      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--ll-surface)]/95 backdrop-blur-sm border-t border-[var(--ll-border)] pb-safe"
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
            ref={triggerRef}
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
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[12px] font-medium transition-colors ${
              isActive('/messages')
                ? 'text-[#163D30] dark:text-[#DAF69A] font-semibold'
                : 'text-[var(--ll-ink-muted)]'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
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
