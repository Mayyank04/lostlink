'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { LostLinkLogo } from '@/components/brand/LostLinkLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Drawer } from '@/components/ui/Drawer';
import {
  AdminSidebar,
  type PlatformAdminSection,
  NAV_ITEMS,
} from '@/components/platform-admin/AdminSidebar';
import {
  Menu,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  ArrowUpRight,
  ChevronRight,
  KeyRound,
} from 'lucide-react';

interface PlatformAdminShellProps {
  currentSection: PlatformAdminSection;
  onSelectSection: (section: PlatformAdminSection) => void;
  pendingApplicationsCount: number;
  pendingModerationCount: number;
  userEmail: string;
  mfaEnabled: boolean;
  sudoVerified: boolean;
  onOpenReauth: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
  isRefreshing?: boolean;
  children: React.ReactNode;
}

/**
 * Dedicated Platform Governance Shell (/platform-admin).
 * Visually and structurally separate from the student marketplace and university console.
 */
export function PlatformAdminShell({
  currentSection,
  onSelectSection,
  pendingApplicationsCount,
  pendingModerationCount,
  userEmail,
  mfaEnabled,
  sudoVerified,
  onOpenReauth,
  onRefresh,
  onSignOut,
  isRefreshing = false,
  children,
}: PlatformAdminShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((n) => n.id === currentSection);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      {/* Dedicated Platform Governance Bar */}
      <header className="sticky top-0 z-40 border-b border-[var(--ll-border)] ll-glass-nav pt-safe">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open platform governance menu"
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 sm:w-10 sm:h-10 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <Link
              href="/platform-admin"
              className="inline-flex items-center gap-2 shrink-0"
              aria-label="LostLink Platform Governance"
            >
              <span className="sm:hidden">
                <LostLinkLogo variant="mark" size="sm" />
              </span>
              <span className="hidden sm:inline-flex">
                <LostLinkLogo variant="wordmark" size="sm" />
              </span>
            </Link>

            <span
              className="hidden sm:inline-block h-5 w-px bg-[var(--ll-border)]"
              aria-hidden="true"
            />

            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <span className="text-[14px] font-semibold text-[var(--ll-ink)] truncate">
                Platform Governance
              </span>
              <span className="px-2 py-0.5 rounded-md text-[12px] font-semibold bg-[#163D30]/10 text-[#163D30] dark:bg-[#DAF69A]/15 dark:text-[#DAF69A] border border-[#163D30]/20 dark:border-[#DAF69A]/30 whitespace-nowrap">
                PLATFORM_ADMIN
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenReauth}
              title={
                sudoVerified
                  ? 'Recent administrator verification active (15-minute window)'
                  : 'Verify password and MFA for sensitive platform actions'
              }
              className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-xl border text-[13px] font-medium transition-colors whitespace-nowrap ${
                sudoVerified
                  ? 'border-[var(--ll-success)]/35 bg-[var(--ll-success-bg)] text-[var(--ll-success)]'
                  : 'border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {sudoVerified ? 'Sudo active' : 'Verify identity'}
              </span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh platform telemetry"
              title="Refresh telemetry"
              className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            <ThemeToggle />

            <Link
              href="/college-admin"
              className="hidden xl:inline-flex items-center gap-1 px-3 h-10 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13px] font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors whitespace-nowrap"
            >
              University console
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title={`Sign out (${userEmail})`}
              className="inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-danger)] hover:bg-[var(--ll-danger-bg)] transition-colors"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile / Tablet Navigation Drawer */}
      <Drawer
        isOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        title="Platform Governance"
        description={userEmail}
        side="left"
      >
        <div className="space-y-6">
          <AdminSidebar
            currentSection={currentSection}
            onSelectSection={(sec) => {
              onSelectSection(sec);
              setMobileNavOpen(false);
            }}
            pendingApplicationsCount={pendingApplicationsCount}
            pendingModerationCount={pendingModerationCount}
            embedded
          />
          <div className="pt-4 border-t border-[var(--ll-border)] space-y-2 text-[13px]">
            <Link
              href="/profile"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]"
            >
              <span>Account &amp; MFA settings</span>
              {mfaEnabled ? (
                <ShieldCheck className="w-4 h-4 text-[var(--ll-success)]" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[var(--ll-warning)]" aria-hidden="true" />
              )}
            </Link>
            <Link
              href="/college-admin"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]"
            >
              <span>University console</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl font-medium text-[var(--ll-ink-muted)] hover:bg-[var(--ll-surface-subtle)]"
            >
              <span>Student workspace</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Drawer>

      {/* Workspace Body */}
      <div className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6 flex items-start gap-6">
        {/* Desktop Persistent Governance Rail */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 sticky top-[88px] rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-3.5 space-y-4">
          <AdminSidebar
            currentSection={currentSection}
            onSelectSection={onSelectSection}
            pendingApplicationsCount={pendingApplicationsCount}
            pendingModerationCount={pendingModerationCount}
            embedded
          />

          <div className="pt-3 border-t border-[var(--ll-border)] space-y-1.5 text-[12.5px]">
            <div className="px-3 py-2 rounded-xl bg-[var(--ll-surface-subtle)]/80 space-y-1">
              <p className="font-semibold text-[var(--ll-ink)] truncate">{userEmail}</p>
              <div className="flex items-center gap-1.5 text-[12px]">
                {mfaEnabled ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--ll-success)]" aria-hidden="true" />
                    <span className="text-[var(--ll-success)] font-medium">MFA active</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5 text-[var(--ll-warning)]" aria-hidden="true" />
                    <Link
                      href="/profile"
                      className="text-[var(--ll-warning)] font-medium hover:underline"
                    >
                      Enable TOTP MFA
                    </Link>
                  </>
                )}
              </div>
            </div>

            <Link
              href="/college-admin"
              className="flex items-center justify-between px-3 py-2 rounded-xl text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
            >
              <span>University console</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
            <Link
              href="/dashboard"
              className="flex items-center justify-between px-3 py-2 rounded-xl text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
            >
              <span>Student workspace</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </aside>

        {/* Main Content Surface */}
        <section
          className="flex-1 min-w-0 space-y-5"
          aria-label="Platform governance content"
        >
          {!mfaEnabled && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--ll-warning)]/35 bg-[var(--ll-warning-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13.5px] text-[var(--ll-ink)]"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-[var(--ll-warning)]" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Two-factor authentication is required for production platform administrators</p>
                  <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                    Enroll an authenticator app and store your recovery codes in account settings before operating live tenants.
                  </p>
                </div>
              </div>
              <Link
                href="/profile"
                className="inline-flex items-center justify-center shrink-0 min-h-[38px] px-4 py-1.5 rounded-xl bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25] text-[13px] font-semibold hover:opacity-90 transition-opacity"
              >
                Set up MFA
              </Link>
            </div>
          )}

          {/* Subtle Breadcrumb */}
          <div className="flex items-center gap-2 text-[13px] text-[var(--ll-ink-muted)]">
            <button
              type="button"
              onClick={() => onSelectSection('overview')}
              className="hover:text-[var(--ll-ink)] transition-colors"
            >
              Platform Governance
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
            <span className="font-semibold text-[var(--ll-ink)]">
              {currentNav?.label || 'Overview'}
            </span>
          </div>

          {children}
        </section>
      </div>
    </div>
  );
}
