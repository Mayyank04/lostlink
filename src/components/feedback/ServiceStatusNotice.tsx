'use client';

import React from 'react';
import Link from 'next/link';
import { RefreshCw, Clock } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export interface ServiceStatusNoticeProps {
  title?: string;
  message?: string;
  requestId?: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
}

/**
 * Student-friendly service unavailability container (Section 14).
 * Never displays raw database migration errors, stack traces, or internal config strings.
 */
export const ServiceStatusNotice: React.FC<ServiceStatusNoticeProps> = ({
  title = "We're getting things ready.",
  message = 'Please try again shortly. If this continues, let campus support know.',
  requestId,
  onRetry,
  isRetrying = false,
}) => {
  // Avoid echoing the title verbatim at the start of the body text
  const normalizedTitle = title.trim().toLowerCase();
  let cleanedMessage = message.trim();
  if (cleanedMessage.toLowerCase().startsWith(normalizedTitle)) {
    cleanedMessage = cleanedMessage.slice(title.trim().length).trim();
  }
  if (!cleanedMessage) {
    cleanedMessage = 'Please try again shortly. If this continues, let campus support know.';
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface-subtle)] p-5 space-y-3.5"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-[var(--ll-surface)] border border-[var(--ll-border)] text-[var(--ll-primary)] flex items-center justify-center shrink-0 mt-0.5">
          <Clock className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="space-y-1 min-w-0">
          <p className="font-display text-[15px] font-bold text-[var(--ll-ink)]">{title}</p>
          <p className="text-[14px] text-[var(--ll-ink-muted)] leading-relaxed">{cleanedMessage}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          {onRetry && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetry}
              isLoading={isRetrying}
            >
              {!isRetrying && <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
              Try again
            </Button>
          )}
          <Link
            href="/contact"
            className="text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
          >
            Contact campus support
          </Link>
        </div>
        {requestId && (
          <span className="font-mono text-[12px] text-[var(--ll-ink-subtle)]">
            Ref: {requestId}
          </span>
        )}
      </div>
    </div>
  );
};
