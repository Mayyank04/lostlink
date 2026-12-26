'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { LostLinkLogo } from '@/components/brand/LostLinkLogo';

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

export const Footer: React.FC = () => {
  const pathname = usePathname();
  const { allColleges, activeCollege, user, serverAuthenticated, isDemoMode } = useAuth();
  const multiUniversityEnabled = process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true';
  const isSignedIn = Boolean(user && (serverAuthenticated || isDemoMode));

  if (isSplitAuthRoute(pathname) || isDedicatedAdminConsoleRoute(pathname)) {
    return null;
  }

  const visibleColleges = allColleges.slice(0, 4);
  const verifiedCollegeName =
    activeCollege?.id && activeCollege.name ? activeCollege.name : 'IILM University, Greater Noida';

  return (
    <footer
      className={`border-t border-[var(--ll-border)] bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] text-[14px] ${
        isSignedIn ? 'pb-24 md:pb-0' : ''
      }`}
    >
      <div className="container mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Brand Column */}
          <div className="lg:col-span-4 space-y-3.5">
            <Link href="/" className="inline-flex items-center">
              <LostLinkLogo variant="wordmark" size="md" />
            </Link>
            <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed max-w-sm">
              Lost doesn&rsquo;t mean gone. A free campus lost-and-found network built for{' '}
              {verifiedCollegeName} so everyday belongings find their way home.
            </p>
            <p className="text-[13px] text-[var(--ll-ink-subtle)]">
              Independent student-first campus service. Handovers take place at staffed campus desks.
            </p>
          </div>

          {/* Product */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="font-display text-[14px] font-bold text-[var(--ll-ink)]">Product</h3>
            <ul className="space-y-2.5">
              <li>
                <Link
                  href="/how-it-works"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  How it works
                </Link>
              </li>
              <li>
                <Link
                  href="/report/lost"
                  prefetch={false}
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  I lost something
                </Link>
              </li>
              <li>
                <Link
                  href="/report/found"
                  prefetch={false}
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  I found something
                </Link>
              </li>
              <li>
                <Link
                  href="/register"
                  prefetch={false}
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  Join campus
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  prefetch={false}
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  Sign in
                </Link>
              </li>
            </ul>
          </div>

          {/* Campus */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="font-display text-[14px] font-bold text-[var(--ll-ink)]">Campus</h3>
            {multiUniversityEnabled && visibleColleges.length > 0 ? (
              <ul className="space-y-2">
                {visibleColleges.map((college) => (
                  <li key={college.id} className="truncate">
                    {college.name}
                  </li>
                ))}
                <li>
                  <Link
                    href="/colleges"
                    className="font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
                  >
                    Browse campuses
                  </Link>
                </li>
              </ul>
            ) : (
              <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
                {verifiedCollegeName}, Uttar Pradesh, India.
              </p>
            )}
            <ul className="space-y-2 pt-1">
              <li>
                <Link
                  href="/college-admin/login"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  Campus desk &amp; admin portal
                </Link>
              </li>
              <li>
                <Link
                  href="/platform-admin/login"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  Platform administration
                </Link>
              </li>
            </ul>
          </div>

          {/* Support & Legal */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="font-display text-[14px] font-bold text-[var(--ll-ink)]">
              Help &amp; Legal
            </h3>
            <ul className="space-y-2.5">
              <li>
                <Link
                  href="/about"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  About
                </Link>
              </li>
              <li>
                <Link
                  href="/help"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  Help &amp; Safety
                </Link>
              </li>
              <li>
                <Link
                  href="/faq"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  FAQ
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  Privacy
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  Terms
                </Link>
              </li>
              <li>
                <Link
                  href="/contact"
                  className="hover:text-[#163D30] dark:hover:text-[#DAF69A] transition-colors"
                >
                  Contact
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-[var(--ll-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-[13px] text-[var(--ll-ink-subtle)]">
          <p>© {new Date().getFullYear()} lostlink. (lostlink.cv)</p>
          <p>Free for students. Meet only at supervised campus desks.</p>
        </div>
      </div>
    </footer>
  );
};
