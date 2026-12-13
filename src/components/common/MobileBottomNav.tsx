'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  Home,
  Compass,
  PlusCircle,
  MessageSquare,
  User,
  X,
  Search,
  PackageCheck,
} from 'lucide-react';

/**
 * Mobile 5-tab thumb navigation bar (Section 25):
 * Home · Explore · Report (Lost / Found chooser) · Inbox · Profile
 * Respects iPhone safe-area bottom inset and enforces >= 44x44px touch targets.
 */
export const MobileBottomNav: React.FC = () => {
  const pathname = usePathname();
  const { user, serverAuthenticated } = useAuth();
  const [reportSheetOpen, setReportSheetOpen] = useState(false);

  const isSignedIn = Boolean(user && serverAuthenticated);
  const isAuthPage =
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/college-admin/login') ||
    pathname.startsWith('/platform-admin/login');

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
          className="md:hidden fixed inset-0 z-50 bg-slate-950/50 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Choose report type"
          onClick={() => setReportSheetOpen(false)}
        >
          <div
            className="w-full bg-white dark:bg-slate-900 rounded-t-2xl border-t border-slate-200 dark:border-slate-800 p-5 pb-8 pb-safe space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Submit a Campus Report
              </h2>
              <button
                type="button"
                onClick={() => setReportSheetOpen(false)}
                aria-label="Close report menu"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <Link
              href="/report/lost"
              onClick={() => setReportSheetOpen(false)}
              className="flex items-center gap-3.5 p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-left"
            >
              <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Search className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">Report Lost Item</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Log missing belongings and receive deterministic match alerts.
                </p>
              </div>
            </Link>

            <Link
              href="/report/found"
              onClick={() => setReportSheetOpen(false)}
              className="flex items-center gap-3.5 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-left"
            >
              <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <PackageCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">Report Found Item</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Register found campus property and keep identifying clues private.
                </p>
              </div>
            </Link>
          </div>
        </div>
      )}

      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          <Link
            href="/dashboard"
            aria-current={isActive('/dashboard') ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold transition-colors ${
              isActive('/dashboard')
                ? 'text-brandBlue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>Home</span>
          </Link>

          <Link
            href="/discover"
            aria-current={isActive('/discover') ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold transition-colors ${
              isActive('/discover')
                ? 'text-brandBlue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span>Explore</span>
          </Link>

          <button
            type="button"
            onClick={() => setReportSheetOpen(true)}
            aria-expanded={reportSheetOpen}
            className="flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold text-brandBlue-600 dark:text-blue-400"
          >
            <PlusCircle className="w-6 h-6" />
            <span>Report</span>
          </button>

          <Link
            href="/messages"
            aria-current={isActive('/messages') ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold transition-colors ${
              isActive('/messages')
                ? 'text-brandBlue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span>Inbox</span>
          </Link>

          <Link
            href="/profile"
            aria-current={isActive('/profile') ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold transition-colors ${
              isActive('/profile')
                ? 'text-brandBlue-600 dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400'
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
