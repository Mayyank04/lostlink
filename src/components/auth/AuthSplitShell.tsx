'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { LostLinkLogo } from '@/components/brand/LostLinkLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

interface AuthSplitShellProps {
  children: React.ReactNode;
  asideHeading?: string;
  asideBody?: string;
  campusLabel?: string;
  portalBadge?: string;
  contentMaxWidthClass?: string;
  topBarAction?: React.ReactNode;
}

/**
 * Editorial split-screen authentication and student onboarding shell:
 * - Desktop: Warm forest editorial photography panel left + focused form column right.
 * - Mobile: Distraction-free single-column layout with keyboard-safe spacing.
 */
export const AuthSplitShell: React.FC<AuthSplitShellProps> = ({
  children,
  asideHeading = "Lost doesn't mean gone.",
  asideBody = 'Your campus has your back. Verify your student email once to report missing belongings, spot matches, and arrange safe handovers at campus desks.',
  campusLabel = 'IILM University, Greater Noida',
  portalBadge,
  contentMaxWidthClass = 'max-w-[440px]',
  topBarAction,
}) => {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[var(--ll-bg)]">
      {/* Desktop Left Editorial Panel (pinned cleanly to viewport height) */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-5 lg:sticky lg:top-0 lg:h-screen flex-col justify-between p-10 xl:p-12 bg-[#163D30] text-[#EEF3EC] overflow-hidden">
        <div className="relative z-10 flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center">
            <LostLinkLogo variant="wordmark" tone="light" size="md" />
          </Link>
          {portalBadge && (
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-[#DAF69A] text-[#102F25]">
              {portalBadge}
            </span>
          )}
        </div>

        <div className="relative z-10 my-8">
          <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden border border-white/15 shadow-hover mb-8">
            <Image
              src="/images/auth-campus-desk.webp"
              alt="Sunlit university wooden desk with headphones, notebook, mug, and keys"
              fill
              priority
              sizes="(min-width: 1024px) 40vw, 0vw"
              className="object-cover"
            />
          </div>

          <h2 className="font-display text-3xl xl:text-[34px] font-extrabold tracking-[-0.03em] leading-[1.12] text-white max-w-md">
            {asideHeading}
          </h2>
          <p className="mt-3.5 text-[15px] text-[#EEF3EC]/80 leading-relaxed max-w-md">
            {asideBody}
          </p>
        </div>

        <div className="relative z-10 pt-6 border-t border-white/15 flex items-center justify-between gap-4 text-[13px] text-[#EEF3EC]/75">
          <span className="inline-flex items-center gap-2 font-medium text-[#EEF3EC]">
            <ShieldCheck className="w-4 h-4 text-[#DAF69A] shrink-0" aria-hidden="true" />
            {campusLabel}
          </span>
          <span>Free for students</span>
        </div>
      </aside>

      {/* Right Focused Form Column (Full-width single column on mobile) */}
      <div className="lg:col-span-7 xl:col-span-7 flex flex-col min-h-screen">
        {/* Compact Top Bar */}
        <div className="flex items-center justify-between px-5 sm:px-8 py-4 border-b border-[var(--ll-border)] lg:border-b-0 gap-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="lg:hidden inline-flex items-center">
              <LostLinkLogo variant="wordmark" size="sm" />
            </Link>
            <Link
              href="/"
              className="hidden lg:inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to lostlink.
            </Link>
          </div>
          <div className="flex items-center gap-2.5">
            {topBarAction}
            <ThemeToggle />
          </div>
        </div>

        {/* Centered Focused Content */}
        <div className="flex-1 flex flex-col justify-center px-5 sm:px-8 py-8 sm:py-12">
          <div className={`w-full ${contentMaxWidthClass} mx-auto`}>{children}</div>
        </div>

        {/* Minimal Legal Footer */}
        <div className="px-5 sm:px-8 py-5 border-t border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-3 text-[13px] text-[var(--ll-ink-subtle)]">
          <span>{campusLabel}</span>
          <div className="flex items-center gap-4">
            <Link href="/help" className="hover:text-[var(--ll-ink)] transition-colors">
              Help
            </Link>
            <Link href="/privacy" className="hover:text-[var(--ll-ink)] transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-[var(--ll-ink)] transition-colors">
              Terms
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
