import React from 'react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { Compass, ArrowRight, Home } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[65vh] flex items-center justify-center bg-[var(--ll-bg)] text-[var(--ll-ink)] px-4 sm:px-6 py-16">
      <div className="max-w-md w-full rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-8 text-center space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] text-[#163D30] dark:text-[#DAF69A] flex items-center justify-center mx-auto">
          <Compass className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <p className="ll-mono text-[12px] font-semibold text-[var(--ll-ink-subtle)]">
            404 · Page not found
          </p>
          <h1 className="font-display text-[28px] font-extrabold text-[var(--ll-ink)] tracking-[-0.025em] leading-[1.12]">
            Page not located
          </h1>
          <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed max-w-sm mx-auto">
            The campus record or page you requested has moved, been archived, or does not exist.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <Link
            href="/"
            className={cn(buttonVariants({ variant: 'outline', size: 'md' }), 'w-full sm:w-auto')}
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            Return home
          </Link>
          <Link
            href="/discover"
            className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-full sm:w-auto')}
          >
            Browse directory
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}

