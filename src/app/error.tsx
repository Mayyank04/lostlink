'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Application error boundary caught an error:', error.digest || error.message);
  }, [error]);

  return (
    <div className="min-h-[65vh] flex items-center justify-center bg-[var(--ll-bg)] text-[var(--ll-ink)] px-4 py-16">
      <div className="max-w-md w-full bg-[var(--ll-surface)] border border-[var(--ll-border)] rounded-2xl p-8 text-center space-y-5">
        <div className="w-12 h-12 rounded-xl bg-[var(--ll-danger-bg)] border border-[var(--ll-danger-border)] text-[var(--ll-danger)] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-[22px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em]">
            Something went wrong
          </h1>
          <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">
            This page encountered an unexpected error. Your campus data is safe—try reloading the view or return to the homepage.
          </p>
          {error.digest && (
            <p className="text-[12px] ll-mono text-[var(--ll-ink-subtle)] pt-1">
              Reference: {error.digest}
            </p>
          )}
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Button type="button" onClick={() => reset()} className="w-full sm:w-auto">
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Try again
          </Button>
          <Link
            href="/"
            className={cn(buttonVariants({ variant: 'outline', size: 'md' }), 'w-full sm:w-auto')}
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
