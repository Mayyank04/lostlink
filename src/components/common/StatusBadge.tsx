import React from 'react';
import { ItemStatus, ReportType } from '@/types/report';
import { STATUS_CONFIG, cn } from '@/lib/utils';

export type ExtendedStatus =
  | ItemStatus
  | 'verified'
  | 'pending_review'
  | 'rejected'
  | 'disputed';

interface StatusBadgeProps {
  status: ExtendedStatus;
  type?: ReportType;
  showDot?: boolean;
  className?: string;
}

const EXTRA_STATUS_CONFIG: Record<
  'verified' | 'pending_review' | 'rejected' | 'disputed',
  { label: string; bg: string; text: string; border: string; dot: string }
> = {
  verified: {
    label: 'Verified',
    bg: 'bg-[var(--ll-success-bg)]',
    text: 'text-[var(--ll-success)]',
    border: 'border-[var(--ll-success-border)]',
    dot: 'bg-[var(--ll-success)]',
  },
  pending_review: {
    label: 'Pending review',
    bg: 'bg-[var(--ll-warning-bg)]',
    text: 'text-[var(--ll-warning)]',
    border: 'border-[var(--ll-warning-border)]',
    dot: 'bg-[var(--ll-warning)]',
  },
  rejected: {
    label: 'Rejected',
    bg: 'bg-[var(--ll-danger-bg)]',
    text: 'text-[var(--ll-danger)]',
    border: 'border-[var(--ll-danger-border)]',
    dot: 'bg-[var(--ll-danger)]',
  },
  disputed: {
    label: 'Disputed',
    bg: 'bg-[var(--ll-danger-bg)]',
    text: 'text-[var(--ll-danger)]',
    border: 'border-[var(--ll-danger-border)]',
    dot: 'bg-[var(--ll-danger)]',
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  type,
  showDot = true,
  className,
}) => {
  const config =
    status in EXTRA_STATUS_CONFIG
      ? EXTRA_STATUS_CONFIG[status as keyof typeof EXTRA_STATUS_CONFIG]
      : STATUS_CONFIG[status as ItemStatus] || STATUS_CONFIG.active;

  let { label, bg, text, border, dot } = config;

  if (status === 'active' && type) {
    if (type === 'lost') {
      label = 'Lost';
      bg = 'bg-[var(--ll-warning-bg)]';
      text = 'text-[var(--ll-warning)]';
      border = 'border-[var(--ll-warning-border)]';
      dot = 'bg-[var(--ll-warning)]';
    } else {
      label = 'Found';
      bg = 'bg-[var(--ll-success-bg)]';
      text = 'text-[var(--ll-success)]';
      border = 'border-[var(--ll-success-border)]';
      dot = 'bg-[var(--ll-success)]';
    }
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-semibold border transition-colors select-none whitespace-nowrap',
        bg,
        text,
        border,
        className
      )}
    >
      {showDot && <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dot)} aria-hidden="true" />}
      {label}
    </span>
  );
};
