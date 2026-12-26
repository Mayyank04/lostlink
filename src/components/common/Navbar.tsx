'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { LostLinkLogo } from '@/components/brand/LostLinkLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { CommandMenu, type CommandMenuItem } from '@/components/ui/CommandMenu';
import { NotificationService, MessageService } from '@/lib/services/api';

const CollegeSwitcher =
  process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true'
    ? dynamic(
        () => import('@/components/common/CollegeSwitcher').then((mod) => mod.CollegeSwitcher),
        { ssr: false }
      )
    : () => null;

const RoleSwitcher =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
    ? dynamic(
        () => import('@/components/common/RoleSwitcher').then((mod) => mod.RoleSwitcher),
        { ssr: false }
      )
    : () => null;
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
  Search,
  HelpCircle,
  PackageCheck,
} from 'lucide-react';

function isSplitAuthRoute(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname === '/register' ||
    pathname.startsWith('/auth/') ||
    pathname.startsWith('/onboarding') ||
    pathname === '/college-admin/login' ||
    pathname === '/platform-admin/login'
  );
}

function isDedicatedAdminConsoleRoute(pathname: string): boolean {
  const isCollegeConsole =
    pathname === '/college-admin' ||
    (pathname.startsWith('/college-admin/') && pathname !== '/college-admin/login');
  const isPlatformConsole =
    pathname === '/platform-admin' ||
    (pathname.startsWith('/platform-admin/') && pathname !== '/platform-admin/login');
  return isCollegeConsole || isPlatformConsole;
}

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const { user, role, activeCollege, serverAuthenticated, isDemoMode } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  const isSignedIn = Boolean(user && (serverAuthenticated || isDemoMode));
  const multiUniversityEnabled = process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!isSignedIn || !user) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      return;
    }

    let cancelled = false;
    const refreshCounts = () => {
      NotificationService.getNotificationsPage(user.id, { limit: 1 })
        .then((page) => {
          if (!cancelled) setUnreadNotifications(page.unreadCount);
        })
        .catch(() => {});

      MessageService.getConversationsPage({ limit: 1 })
        .then((page) => {
          if (!cancelled) setUnreadMessages(page.totalUnread);
        })
        .catch(() => {});
    };

    refreshCounts();

    const onCountsUpdated = () => refreshCounts();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshCounts();
    };

    window.addEventListener('ll:counts-updated', onCountsUpdated);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      window.removeEventListener('ll:counts-updated', onCountsUpdated);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isSignedIn, user, pathname]);

  const normalizedRole = role?.toLowerCase();
  const isStaffUser =
    isSignedIn &&
    (normalizedRole === 'college_admin' ||
      normalizedRole === 'platform_admin' ||
      normalizedRole === 'college_moderator' ||
      normalizedRole === 'campus_security');

  const commandItems = useMemo<CommandMenuItem[]>(() => {
    if (!isSignedIn) {
      return [
        {
          id: 'home',
          label: 'Home',
          description: 'LostLink campus overview',
          group: 'Explore',
          href: '/',
          icon: <LayoutDashboard className="w-4 h-4" />,
        },
        {
          id: 'how-it-works',
          label: 'How it works',
          description: 'Report, match, verify, and recover belongings',
          group: 'Explore',
          href: '/how-it-works',
          icon: <Compass className="w-4 h-4" />,
        },
        {
          id: 'help',
          label: 'Help & Safety',
          description: 'Safe desk handovers and matching transparency',
          group: 'Explore',
          href: '/help',
          icon: <HelpCircle className="w-4 h-4" />,
        },
        {
          id: 'signin',
          label: 'Sign in',
          description: 'Verify with campus email code or password',
          group: 'Account',
          href: '/login',
          icon: <ShieldCheck className="w-4 h-4" />,
        },
        {
          id: 'register',
          label: 'Join campus',
          description: 'Create your student LostLink account',
          group: 'Account',
          href: '/register',
          icon: <Plus className="w-4 h-4" />,
        },
      ];
    }

    const base: CommandMenuItem[] = [
      {
        id: 'report-lost',
        label: 'Report a lost item',
        description: 'Share details to get alerts on campus matches',
        group: 'Quick actions',
        href: '/report/lost',
        icon: <Search className="w-4 h-4" />,
      },
      {
        id: 'report-found',
        label: 'Report a found item',
        description: 'Log what you found and protect ownership details',
        group: 'Quick actions',
        href: '/report/found',
        icon: <PackageCheck className="w-4 h-4" />,
      },
      {
        id: 'dashboard',
        label: 'Dashboard',
        description: 'Your reports, claims, and activity',
        group: 'Campus workspace',
        href: '/dashboard',
        icon: <LayoutDashboard className="w-4 h-4" />,
      },
      {
        id: 'discover',
        label: 'Explore campus items',
        description: 'Search and filter lost or found belongings',
        group: 'Campus workspace',
        href: '/discover',
        icon: <Compass className="w-4 h-4" />,
      },
      {
        id: 'matches',
        label: 'Potential matches',
        description: 'Review suggested item matches',
        group: 'Campus workspace',
        href: '/matches',
        icon: <Target className="w-4 h-4" />,
      },
      {
        id: 'claims',
        label: 'Ownership claims',
        description: 'Track verification and handover codes',
        group: 'Campus workspace',
        href: '/claims',
        icon: <ShieldCheck className="w-4 h-4" />,
      },
      {
        id: 'messages',
        label: 'Inbox',
        description: 'Private participant conversations',
        group: 'Campus workspace',
        href: '/messages',
        icon: <MessageSquare className="w-4 h-4" />,
      },
    ];

    if (isStaffUser) {
      base.push({
        id: 'college-admin',
        label: normalizedRole === 'campus_security' ? 'Campus Desk' : 'Campus Admin',
        description: 'Verify students, claims, and desk handovers',
        group: 'Administration',
        href: '/college-admin',
        icon: <Building2 className="w-4 h-4" />,
      });
    }

    if (normalizedRole === 'platform_admin') {
      base.push({
        id: 'platform-admin',
        label: 'Platform Administration',
        description: 'Multi-institution health and governance',
        group: 'Administration',
        href: '/platform-admin',
        icon: <ShieldAlert className="w-4 h-4" />,
      });
    }

    return base;
  }, [isSignedIn, isStaffUser, normalizedRole]);

  // Split-screen auth pages and dedicated administrator consoles render their own purpose-built shells
  if (isSplitAuthRoute(pathname) || isDedicatedAdminConsoleRoute(pathname)) {
    return null;
  }

  type NavLinkItem = {
    label: string;
    href: string;
    icon?: React.ComponentType<{ className?: string }>;
    badge?: number;
  };

  const publicLinks: NavLinkItem[] = [
    { label: 'How it works', href: '/how-it-works' },
    { label: 'Help & Safety', href: '/help' },
    ...(multiUniversityEnabled ? [{ label: 'Campuses', href: '/colleges' }] : []),
  ];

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
    <>
      <header className="sticky top-0 z-40 w-full border-b ll-glass-nav pt-safe transition-colors">
        {isDemoMode && (
          <div className="bg-[#163D30] text-[#EEF3EC] px-4 py-1.5 text-xs border-b border-[#2A3830]">
            <div className="container mx-auto flex items-center justify-between gap-4">
              <span className="font-medium">
                Local Demo Mode active: simulated personas enabled for development.
              </span>
              <div className="hidden sm:flex items-center gap-3">
                <RoleSwitcher />
              </div>
            </div>
          </div>
        )}

        <div className="container mx-auto flex h-16 items-center justify-between px-3 sm:px-6 gap-2 sm:gap-4">
          {/* Left: Brand & Campus Scope */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 min-w-0">
            <Link href="/" className="inline-flex items-center min-h-[44px] focus-visible:rounded-lg">
              <span className="hidden min-[360px]:inline-flex">
                <LostLinkLogo variant="wordmark" size="md" />
              </span>
              <span className="inline-flex min-[360px]:hidden">
                <LostLinkLogo variant="wordmark" size="sm" />
              </span>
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
                  className={`relative px-2.5 lg:px-3.5 py-2 rounded-xl text-[14px] font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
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
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {isSignedIn ? (
              <>
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  aria-label="Open quick navigation (Command K)"
                  className="hidden xl:inline-flex items-center gap-2 h-10 px-3 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)]/80 hover:bg-[var(--ll-surface-subtle)] text-[13px] text-[var(--ll-ink-muted)] transition-colors"
                >
                  <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Jump to...</span>
                  <kbd className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[var(--ll-ink-subtle)]">
                    ⌘K
                  </kbd>
                </button>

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
                  className="relative h-11 w-11 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute top-2.5 right-2.5 sm:top-2 sm:right-2 w-2 h-2 rounded-full bg-[#B45309] dark:bg-[#DAF69A]" />
                  )}
                </Link>

                <ThemeToggle />

                <Link
                  href="/profile"
                  aria-label="Your profile"
                  className="h-11 w-11 sm:h-10 sm:w-10 rounded-xl bg-[#163D30] dark:bg-[#DAF69A] text-white dark:text-[#102F25] font-display font-bold text-sm flex items-center justify-center hover:opacity-90 transition-opacity"
                >
                  {(user?.name || 'S').charAt(0).toUpperCase()}
                </Link>
              </>
            ) : (
              <>
                <ThemeToggle />
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center min-h-[44px] sm:h-10 px-3 sm:px-3.5 rounded-xl text-[14px] font-medium text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors whitespace-nowrap"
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
              className="md:hidden h-11 w-11 rounded-xl flex items-center justify-center text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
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

      <CommandMenu
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
        items={commandItems}
      />
    </>
  );
};
