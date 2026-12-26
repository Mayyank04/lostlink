'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { LostLinkLogo } from '@/components/brand/LostLinkLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import {
  KeyRound,
  Menu,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  ArrowUpRight,
  RefreshCw,
} from 'lucide-react';

export interface AdminNavItem<T extends string = string> {
  id: T;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface CollegeAdminShellProps<T extends string> {
  institutionName: string;
  roleLabel: string;
  userEmail: string;
  mfaEnabled: boolean;
  showMfaBanner: boolean;
  isPlatformAdmin: boolean;
  navItems: AdminNavItem<T>[];
  activeTab: T;
  onSelectTab: (tab: T) => void;
  onOpenHandover: () => void;
  onRefresh: () => void;
  onSignOut: () => void;
  isRefreshing?: boolean;
  children: React.ReactNode;
}

/**
 * Dedicated Institutional Operations & Campus Security Shell (/college-admin).
 * Completely separate from the student marketplace header and bottom navigation.
 */
export function CollegeAdminShell<T extends string>({
  institutionName,
  roleLabel,
  userEmail,
  mfaEnabled,
  showMfaBanner,
  isPlatformAdmin,
  navItems,
  activeTab,
  onSelectTab,
  onOpenHandover,
  onRefresh,
  onSignOut,
  isRefreshing = false,
  children,
}: CollegeAdminShellProps<T>) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const groupedNav = navItems.reduce<Record<string, AdminNavItem<T>[]>>((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {});

  const renderNavList = (onPick?: () => void) => (
    <nav aria-label="University administration sections" className="space-y-5">
      {Object.entries(groupedNav).map(([group, items]) => (
        <div key={group} className="space-y-1">
          <p className="px-3 text-[12px] font-semibold text-[var(--ll-ink-subtle)]">
            {group}
          </p>
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => {
                  onSelectTab(item.id);
                  onPick?.();
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 min-h-[40px] rounded-xl text-[13.5px] font-medium transition-colors text-left ${
                  isActive
                    ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25] font-semibold'
                    : 'text-[var(--ll-ink-muted)] hover:bg-[var(--ll-surface-subtle)] hover:text-[var(--ll-ink)]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[12px] font-bold tabular-nums shrink-0 ${
                      isActive
                        ? 'bg-white/20 text-white dark:bg-[#102F25]/15 dark:text-[#102F25]'
                        : 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[var(--ll-bg)] text-[var(--ll-ink)]">
      {/* Dedicated Institutional Operations Bar */}
      <header className="sticky top-0 z-40 border-b border-[var(--ll-border)] ll-glass-nav pt-safe">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open university administration menu"
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 sm:w-10 sm:h-10 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <Link
              href="/college-admin"
              className="inline-flex items-center gap-2 shrink-0"
              aria-label="LostLink University Operations"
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
              <span className="text-[14px] font-semibold text-[var(--ll-ink)] truncate max-w-[240px]">
                {institutionName}
              </span>
              <span className="px-2 py-0.5 rounded-md text-[12px] font-semibold bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] border border-[var(--ll-border)] whitespace-nowrap">
                {roleLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onOpenHandover}
              className="whitespace-nowrap"
            >
              <KeyRound className="w-4 h-4 mr-1.5" aria-hidden="true" />
              <span className="hidden sm:inline">Verify handover code</span>
              <span className="sm:hidden">Handover</span>
            </Button>

            <button
              type="button"
              onClick={onRefresh}
              aria-label="Refresh operations data"
              title="Refresh data"
              className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>

            <ThemeToggle />

            {isPlatformAdmin && (
              <Link
                href="/platform-admin"
                className="hidden xl:inline-flex items-center gap-1 px-3 h-10 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] text-[13px] font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors whitespace-nowrap"
              >
                Platform console
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            )}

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

      {/* Mobile / Tablet Slide-over Operations Navigation */}
      <Drawer
        isOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        title={institutionName}
        description={`${roleLabel} · ${userEmail}`}
        side="left"
      >
        <div className="space-y-6">
          {renderNavList(() => setMobileNavOpen(false))}
          <div className="pt-4 border-t border-[var(--ll-border)] space-y-2">
            <Link
              href="/profile"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]"
            >
              <span>Account &amp; MFA settings</span>
              {mfaEnabled ? (
                <ShieldCheck className="w-4 h-4 text-[var(--ll-success)]" aria-hidden="true" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[var(--ll-warning)]" aria-hidden="true" />
              )}
            </Link>
            {isPlatformAdmin && (
              <Link
                href="/platform-admin"
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]"
              >
                <span>Platform Governance</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            )}
            <Link
              href="/dashboard"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] font-medium text-[var(--ll-ink-muted)] hover:bg-[var(--ll-surface-subtle)]"
            >
              <span>Campus student view</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Drawer>

      {/* Workspace Body */}
      <div className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6 flex items-start gap-6">
        {/* Desktop Persistent Operations Rail */}
        <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 sticky top-[88px] rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-3.5 space-y-5">
          {renderNavList()}

          <div className="pt-3 border-t border-[var(--ll-border)] space-y-1.5 text-[12.5px]">
            <div className="px-3 py-2 rounded-xl bg-[var(--ll-surface-subtle)]/80 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--ll-ink)] truncate">{userEmail}</span>
              </div>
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
              href="/dashboard"
              className="flex items-center justify-between px-3 py-2 rounded-xl text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
            >
              <span>Student workspace</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </aside>

        {/* Main Operations Surface */}
        <div className="flex-1 min-w-0 space-y-5">
          {showMfaBanner && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--ll-warning)]/35 bg-[var(--ll-warning-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13.5px] text-[var(--ll-ink)]"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-[var(--ll-warning)]" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Two-factor authentication is required for production administrator accounts</p>
                  <p className="text-[13px] text-[var(--ll-ink-muted)] mt-0.5">
                    Enroll an authenticator app and save your recovery codes in account settings.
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

          {children}
        </div>
      </div>
    </div>
  );
}
