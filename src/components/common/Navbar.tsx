'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { CollegeSwitcher } from '@/components/common/CollegeSwitcher';
import { RoleSwitcher } from '@/components/common/RoleSwitcher';
import { NotificationService, MessageService } from '@/lib/services/api';
import {
  Compass,
  Target,
  ShieldCheck,
  MessageSquare,
  Bell,
  PlusCircle,
  Menu,
  X,
  Sun,
  Moon,
  LayoutDashboard,
  ShieldAlert,
  Building2,
  School,
  HelpCircle,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const { user, role, activeCollege, serverAuthenticated, isDemoMode } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  const isSignedIn = Boolean(user && (serverAuthenticated || isDemoMode));
  const multiUniversityEnabled = process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true';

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

  type NavLinkItem = {
    label: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  };

  const publicLinks: NavLinkItem[] = [
    ...(multiUniversityEnabled ? [{ label: 'Colleges', href: '/colleges', icon: School }] : []),
    { label: 'About', href: '/about', icon: Building2 },
    { label: 'Help & Safety', href: '/help', icon: HelpCircle },
  ];

  const normalizedRole = role?.toLowerCase();
  const isStaffUser =
    isSignedIn &&
    (normalizedRole === 'college_admin' ||
      normalizedRole === 'platform_admin' ||
      normalizedRole === 'college_moderator' ||
      normalizedRole === 'campus_security');

  const authenticatedLinks: NavLinkItem[] = [
    { label: 'Overview', href: '/dashboard', icon: LayoutDashboard },
    { label: 'Explore', href: '/discover', icon: Compass },
    { label: 'Matches', href: '/matches', icon: Target },
    { label: 'Claims', href: '/claims', icon: ShieldCheck },
    { label: 'Messages', href: '/messages', icon: MessageSquare, badge: unreadMessages },
    ...(!isStaffUser && multiUniversityEnabled
      ? [{ label: 'Colleges', href: '/colleges', icon: School }]
      : []),
  ];

  if (isStaffUser) {
    authenticatedLinks.push({
      label: normalizedRole === 'campus_security' ? 'Campus Desk' : 'University Admin',
      href: '/college-admin',
      icon: Building2,
    });
  }
  if (isSignedIn && normalizedRole === 'platform_admin') {
    authenticatedLinks.push({ label: 'Platform Admin', href: '/platform-admin', icon: ShieldAlert });
  }

  const navLinks = isSignedIn ? authenticatedLinks : publicLinks;

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm">
      {/* Local-only Demo Banner (never rendered in production) */}
      {isDemoMode && (
        <div className="bg-slate-900 dark:bg-slate-950 text-slate-200 px-4 py-1.5 text-xs border-b border-slate-800">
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

      <div className="container mx-auto flex h-16 items-center justify-between px-4 sm:px-6 gap-3">
        {/* Left: Brand & College Scope */}
        <div className="flex items-center gap-3 shrink-0">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-brandTeal-700 flex items-center justify-center text-white font-display font-extrabold text-base">
              L
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              LostLink
            </span>
          </Link>

          {isSignedIn && !isStaffUser && multiUniversityEnabled && (
            <>
              <div className="hidden 2xl:block h-5 w-px bg-slate-200 dark:bg-slate-700" />
              <div className="hidden 2xl:block max-w-[180px]">
                <CollegeSwitcher compact />
              </div>
            </>
          )}

          {!multiUniversityEnabled && (
            <span className="hidden xl:inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap">
              {activeCollege?.shortName ||
                activeCollege?.name?.split(',')[0] ||
                'IILM University'}
            </span>
          )}
        </div>

        {/* Center: Main Navigation */}
        <nav aria-label="Main navigation" className="hidden md:flex items-center justify-center gap-1 min-w-0 flex-1 overflow-x-auto">
          {navLinks.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'bg-brandTeal-50 dark:bg-brandTeal-950/60 text-brandTeal-700 dark:text-brandTeal-300'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <link.icon className="w-3.5 h-3.5 shrink-0" />
                <span>{link.label}</span>
                {link.badge && link.badge > 0 ? (
                  <span
                    className="min-w-[16px] h-4 px-1 rounded-full bg-brandTeal-700 text-white text-[10px] flex items-center justify-center font-bold tabular-nums"
                    aria-label={`${link.badge} unread messages`}
                  >
                    {link.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        {/* Right: Actions, Notifications, Theme, User */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isSignedIn && !isStaffUser && (
            <div className="hidden lg:flex items-center gap-1.5">
              <Link
                href="/report/lost"
                className="inline-flex items-center justify-center h-8 px-3 rounded-lg text-xs font-semibold border border-amber-300 hover:bg-amber-50 text-amber-800 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/40 transition-colors"
              >
                Report Lost
              </Link>
              <Link
                href="/report/found"
                className="inline-flex items-center justify-center h-8 px-3 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
              >
                <PlusCircle className="w-3.5 h-3.5 mr-1" />
                Report Found
              </Link>
            </div>
          )}

          {isSignedIn && (
            <Link
              href="/notifications"
              className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={
                unreadNotifications > 0
                  ? `Notifications (${unreadNotifications} unread)`
                  : 'Notifications'
              }
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
              )}
            </Link>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4" />
            )}
          </button>

          {isSignedIn ? (
            <Link
              href="/profile"
              className="hidden sm:flex items-center gap-2 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={`Account profile for ${user?.name || 'user'}`}
              title={user?.name || 'Account Profile'}
            >
              <div className="w-7 h-7 rounded-full bg-brandTeal-700 text-white flex items-center justify-center font-bold text-xs overflow-hidden">
                {user?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  user?.name?.charAt(0).toUpperCase() || 'U'
                )}
              </div>
            </Link>
          ) : (
            <div className="hidden sm:flex items-center gap-1.5">
              <Link
                href="/login"
                className="inline-flex items-center justify-center h-8 px-3 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center justify-center h-8 px-3.5 rounded-lg text-xs font-semibold bg-brandTeal-700 hover:bg-brandTeal-800 text-white transition-colors"
              >
                Register
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 pt-3 pb-6 space-y-4"
        >
          {isSignedIn && (
            <>
              {multiUniversityEnabled && (
                <div className="pt-1">
                  <CollegeSwitcher />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/report/lost"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center h-9 px-3 rounded-lg text-xs font-semibold border border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors"
                >
                  Report Lost
                </Link>
                <Link
                  href="/report/found"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center h-9 px-3 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
                >
                  Report Found
                </Link>
              </div>
            </>
          )}

          <nav aria-label="Mobile navigation" className="space-y-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                aria-current={isActive(link.href) ? 'page' : undefined}
                className={`flex items-center justify-between p-2.5 rounded-lg text-sm font-medium ${
                  isActive(link.href)
                    ? 'bg-brandTeal-50 text-brandTeal-700 dark:bg-brandTeal-950 dark:text-brandTeal-300'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-3">
                  <link.icon className="w-4 h-4 text-slate-500" />
                  <span>{link.label}</span>
                </div>
                {link.badge && link.badge > 0 ? (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brandTeal-700 text-white text-[11px] flex items-center justify-center font-bold tabular-nums">
                    {link.badge}
                  </span>
                ) : null}
              </Link>
            ))}
          </nav>

          {!isSignedIn ? (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-2">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center h-9 px-3 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center h-9 px-3 rounded-lg text-xs font-semibold bg-brandTeal-700 hover:bg-brandTeal-800 text-white transition-colors"
              >
                Register
              </Link>
            </div>
          ) : (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <Link
                href="/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-2.5 min-w-0"
              >
                <div className="w-8 h-8 rounded-full bg-brandTeal-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {user?.name}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
                </div>
              </Link>
              {isDemoMode && <RoleSwitcher />}
            </div>
          )}
        </div>
      )}
    </header>
  );
};
