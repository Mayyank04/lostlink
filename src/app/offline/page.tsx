'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { WifiOff, Wifi, RefreshCw, Home } from 'lucide-react';

export default function OfflinePage() {
  const [isOnline, setIsOnline] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);

    const handleOnline = () => {
      setIsOnline(true);
      setStatusMessage('Connection restored. You can return to LostLink now.');
    };
    const handleOffline = () => {
      setIsOnline(false);
      setStatusMessage(null);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleRetry = () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setStatusMessage('Still offline. Check campus Wi-Fi or mobile data and try again.');
      return;
    }
    window.location.reload();
  };

  return (
    <div className="min-h-[70dvh] bg-[var(--ll-bg)] text-[var(--ll-ink)] flex items-center justify-center px-4 py-14">
      <div className="max-w-md w-full rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-7 sm:p-8 space-y-5">
        <div className="flex items-center gap-2.5">
          {isOnline ? (
            <Wifi className="w-6 h-6 text-[var(--ll-success)] shrink-0" aria-hidden="true" />
          ) : (
            <WifiOff className="w-6 h-6 text-[var(--ll-warning)] shrink-0" aria-hidden="true" />
          )}
          <h1 className="font-display text-[24px] font-extrabold text-[var(--ll-ink)] tracking-[-0.02em]">
            {isOnline ? 'Connection restored' : 'You are offline'}
          </h1>
        </div>

        <p className="text-[15px] text-[var(--ll-ink-muted)] leading-relaxed">
          Live campus reports, ownership claims, and private messages need an active internet
          connection so listings stay accurate and protected.
        </p>

        <p className="text-[13.5px] text-[var(--ll-ink-subtle)] leading-relaxed border-t border-[var(--ll-border)] pt-4">
          Any non-sensitive lost or found report draft started on this device remains saved locally
          until you reconnect.
        </p>

        {statusMessage && (
          <p
            role="status"
            aria-live="polite"
            className={`text-[13px] font-semibold ${
              isOnline ? 'text-[var(--ll-success)]' : 'text-[var(--ll-warning)]'
            }`}
          >
            {statusMessage}
          </p>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={handleRetry}
            className="w-full sm:flex-1"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Try again
          </Button>
          <Link
            href={isOnline ? '/dashboard' : '/'}
            className="w-full sm:flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-[var(--ll-border-strong)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[14px] font-semibold transition-colors"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            {isOnline ? 'Open dashboard' : 'Back to home'}
          </Link>
        </div>
      </div>
    </div>
  );
}
