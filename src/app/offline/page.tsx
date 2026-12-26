'use client';

import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { WifiOff, RefreshCw, Home } from 'lucide-react';

export default function OfflinePage() {
  return (
    <div className="min-h-[70vh] bg-[var(--ll-bg)] text-[var(--ll-ink)] flex items-center justify-center px-4 py-14">
      <div className="max-w-md w-full rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-8 text-center space-y-6">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] flex items-center justify-center">
          <WifiOff className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-2.5">
          <h1 className="font-display text-[26px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em]">
            You are offline
          </h1>
          <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
            Live campus reports, ownership claims, and private messages need an active internet
            connection so listings stay accurate and protected.
          </p>
          <p className="text-[13.5px] text-[var(--ll-ink-subtle)] leading-relaxed">
            Any lost or found report draft started on this device remains saved locally until you
            reconnect.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => window.location.reload()}
            className="w-full sm:w-auto"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Try again
          </Button>
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[14px] font-semibold transition-colors"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </div>
    </div>
  );
}
