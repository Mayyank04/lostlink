'use client';

import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger';

export interface InlineNoticeProps {
  tone?: NoticeTone;
  title?: string;
  children?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
  className?: string;
}

const TONE_STYLES: Record<
  NoticeTone,
  { container: string; icon: React.ComponentType<{ className?: string }>; role: 'alert' | 'status' }
> = {
  info: {
    container:
      'bg-[var(--ll-info-bg)] border-[var(--ll-info-border)] text-[var(--ll-info)]',
    icon: Info,
    role: 'status',
  },
  success: {
    container:
      'bg-[var(--ll-success-bg)] border-[var(--ll-success-border)] text-[var(--ll-success)]',
    icon: CheckCircle2,
    role: 'status',
  },
  warning: {
    container:
      'bg-[var(--ll-warning-bg)] border-[var(--ll-warning-border)] text-[var(--ll-warning)]',
    icon: AlertTriangle,
    role: 'alert',
  },
  danger: {
    container:
      'bg-[var(--ll-danger-bg)] border-[var(--ll-danger-border)] text-[var(--ll-danger)]',
    icon: AlertCircle,
    role: 'alert',
  },
};

export const InlineNotice: React.FC<InlineNoticeProps> = ({
  tone = 'info',
  title,
  children,
  actionLabel,
  onAction,
  onDismiss,
  className,
}) => {
  const { container, icon: Icon, role } = TONE_STYLES[tone];

  return (
    <div
      role={role}
      aria-live={role === 'alert' ? 'assertive' : 'polite'}
      className={cn(
        'rounded-xl border px-4 py-3.5 flex items-start gap-3 text-[14px]',
        container,
        className
      )}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0 space-y-1">
        {title && <p className="font-semibold leading-snug">{title}</p>}
        <div className="text-[13px] leading-relaxed text-[var(--ll-ink)]">{children}</div>
        {actionLabel && onAction && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onAction}
              className="text-[13px] font-semibold underline hover:opacity-80 transition-opacity"
            >
              {actionLabel}
            </button>
          </div>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="h-7 w-7 rounded-lg flex items-center justify-center shrink-0 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
