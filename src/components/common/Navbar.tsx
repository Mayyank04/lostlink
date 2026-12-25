'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { LostLinkLogo } from '@/components/brand/LostLinkLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { CollegeSwitcher } from '@/components/common/CollegeSwitcher';
import { RoleSwitcher } from '@/components/common/RoleSwitcher';
import { NotificationService, MessageService } from '@/lib/services/api';
import {
  Compass,
  Target,
  ShieldCheck,
  MessageSquare,
  Bell,
  Plus,
  Menu,
  X,
  LayoutDashboard,
  ShieldAlert,
  Building2,
  School,
} from 'lucide-react';

function isSplitAuthRoute(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname === '/register' ||
    pathname.startsWith('/auth/') ||
    pathname === '/college-admin/login' ||
    pathname === '/platform-admin/login'
  );
}

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const { user, role, activeCollege, serverAuthenticated, isDemoMode } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  const isSignedIn = Boolean(user && (serverAuthenticated || isDemoMode));
  const multiUniversityEnabled = process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isSignedIn || !user) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      return;
    }

    let cancelled = false;
    NotificationService.getNotifications(user.id)
      .then((items) => {
        if (!cancelled) setUnreadNotifications(items.filter((i) => !i.isRead).length);
      })
      .catch(() => {});

    MessageService.getConversations(user.id)
      .then((convs) => {
        if (!cancelled) {
          const unreadTotal = convs.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
          setUnreadMessages(unreadTotal);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isSignedIn, user, pathname]);

  // Split-screen authentication pages render their own compact top bar inside AuthSplitShell
  if (isSplitAuthRoute(pathname)) {
    return null;
  }

  type NavLinkItem = {
    label: string;
    href: string;
    icon?: React.ComponentType<{ className?: string }>;
    badge?: number;
  };

  const publicLinks: NavLinkItem[] = [
    { label: 'How it works', href: '/#how-it-works' },
    { label: 'Help & Safety', href: '/help' },
    ...(multiUniversityEnabled ? [{ label: 'Campuses', href: '/colleges' }] : []),
  ];

  const normalizedRole = role?.toLowerCase();
  const isStaffUser =
    isSignedIn &&
    (normalizedRole === 'college_admin' ||
      normalizedRole === 'platform_admin' ||
      normalizedRole === 'college_moderator' ||
      normalizedRole === 'campus_security');

  const authenticatedLinks: NavLinkItem[] = [
    { label: 'Home', href: '/dashboard', icon: LayoutDashboard },
    { label: 'Explore', href: '/discover', icon: Compass },
    { label: 'Matches', href: '/matches', icon: Target },
    { label: 'Claims', href: '/claims', icon: ShieldCheck },
    { label: 'Inbox', href: '/messages', icon: MessageSquare, badge: unreadMessages },
    ...(!isStaffUser && multiUniversityEnabled
      ? [{ label: 'Campuses', href: '/colleges', icon: School }]
      : []),
  ];

  if (isStaffUser) {
    authenticatedLinks.push({
      label: normalizedRole === 'campus_security' ? 'Campus Desk' : 'Campus Admin',
      href: '/college-admin',
      icon: Building2,
    });
  }
  if (isSignedIn && normalizedRole === 'platform_admin') {
    authenticatedLinks.push({ label: 'Platform', href: '/platform-admin', icon: ShieldAlert });
  }

  const navLinks = isSignedIn ? authenticatedLinks : publicLinks;

  const isActive = (href: string) => {
    if (href === '/' || href.startsWith('/#')) return false;
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-[var(--ll-border)] bg-[var(--ll-bg)]/95 backdrop-blur-sm">
      {isDemoMode && (
        <div className="bg-[#163D30] text-[#EEF3EC] px-4 py-1.5 text-xs border-b border-[#2A3830]">
          <div className="container mx-auto flex items-center justify-between gap-4">
            <span className="font-medium">
              Local Demo Mode active — simulated personas enabled for development.
            </span>
            <div className="hidden sm:flex items-center gap-3">
              <RoleSwitcher />
            </div>
          </div>
        </div>
      )}

      <div className="container mx-auto flex h-16 items-center justify-between px-4 sm:px-6 gap-4">
        {/* Left: Brand & Campus Scope */}
        <div className="flex items-center gap-3 shrink-0">
          <Link href="/" className="inline-flex items-center focus-visible:rounded-lg">
            <LostLinkLogo variant="wordmark" size="md" />
          </Link>

          {isSignedIn && !isStaffUser && multiUniversityEnabled && (
            <>
              <div className="hidden 2xl:block h-5 w-px bg-[var(--ll-border)]" />
              <div className="hidden 2xl:block max-w-[180px]">
                <CollegeSwitcher compact />
              </div>
            </>
          )}

          {!multiUniversityEnabled && isSignedIn && activeCollege?.id && activeCollege.name && (
            <span className="hidden xl:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] border border-[var(--ll-border)] whitespace-nowrap">
              {activeCollege.shortName || activeCollege.name.split(',')[0]}
            </span>
          )}
        </div>

        {/* Center: Main Navigation */}
        <nav
          aria-label="Main navigation"
          className="hidden md:flex items-center justify-center gap-1 min-w-0 flex-1"
        >
          {navLinks.map((link) => {
            const active = isActive(link.href);
            const Icon = link.icon;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`relative px-3.5 py-2 rounded-xl text-[14px] font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'bg-[var(--ll-surface)] text-[#163D30] dark:text-[#DAF69A] border border-[var(--ll-border)] font-semibold'
                    : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]'
                }`}
              >
                {Icon && <Icon className="w-4 h-4 shrink-0" />}
                <span>{link.label}</span>
                {link.badge && link.badge > 0 ? (
                  <span
                    className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[11px] font-bold rounded-full bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25] tabular-nums"
                    aria-label={`${link.badge} unread`}
                  >
                    {link.badge > 99 ? '99+' : link.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {isSignedIn ? (
            <>
              <Link
                href="/report/lost"
                className="hidden lg:inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#163D30] hover:bg-[#102F25] dark:bg-[#DAF69A] dark:hover:bg-[#C8EC79] text-white dark:text-[#102F25] text-[13px] font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Report item</span>
              </Link>

              <Link
                href="/notifications"
                aria-label={`Notifications${unreadNotifications > 0 ? ` (${unreadNotifications} unread)` : ''}`}
                className="relative h-10 w-10 rounded-xl flex items-center justify-center text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#B45309] dark:bg-[#DAF69A]" />
                )}
              </Link>

              <ThemeToggle />

              <Link
                href="/profile"
                aria-label="Your profile"
                className="h-10 w-10 rounded-xl bg-[#163D30] dark:bg-[#DAF69A] text-white dark:text-[#102F25] font-display font-bold text-sm flex items-center justify-center hover:opacity-90 transition-opacity"
              >
                {(user?.name || 'S').charAt(0).toUpperCase()}
              </Link>
            </>
          ) : (
            <>
              <ThemeToggle />
              <Link
                href="/login"
                className="inline-flex items-center h-10 px-3.5 rounded-xl text-[14px] font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="hidden sm:inline-flex items-center h-10 px-4 rounded-xl bg-[#163D30] hover:bg-[#102F25] dark:bg-[#DAF69A] dark:hover:bg-[#C8EC79] text-white dark:text-[#102F25] text-[14px] font-semibold transition-colors whitespace-nowrap"
              >
                Join campus
              </Link>
            </>
          )}

          {/* Mobile Menu Trigger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden h-10 w-10 rounded-xl flex items-center justify-center text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Dropdown Navigation */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[var(--ll-border)] bg-[var(--ll-surface)] px-4 py-4 space-y-2 animate-slide-down">
          <nav aria-label="Mobile navigation" className="space-y-1">
            {navLinks.map((link) => {
              const active = isActive(link.href);
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center justify-between px-3.5 py-3 rounded-xl text-[15px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--ll-surface-subtle)] text-[#163D30] dark:text-[#DAF69A] font-semibold'
                      : 'text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {Icon && <Icon className="w-4 h-4 text-[var(--ll-ink-muted)]" />}
                    {link.label}
                  </span>
                  {link.badge && link.badge > 0 ? (
                    <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25] tabular-nums">
                      {link.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          {!isSignedIn && (
            <div className="pt-2 border-t border-[var(--ll-border)] flex flex-col gap-2">
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center h-11 rounded-xl bg-[#163D30] dark:bg-[#DAF69A] text-white dark:text-[#102F25] text-[15px] font-semibold"
              >
                Join campus
              </Link>
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center h-11 rounded-xl border border-[var(--ll-border)] text-[var(--ll-ink)] text-[15px] font-medium"
              >
                Sign in
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
};
