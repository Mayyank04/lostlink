import React from 'react';
import { ItemStatus, ReportType } from '@/types/report';
import { STATUS_CONFIG, cn } from '@/lib/utils';

export type ExtendedStatus =
  | ItemStatus
  | 'verified'
  | 'pending'
  | 'pending_review'
  | 'under_review'
  | 'approved'
  | 'handover_pending'
  | 'completed'
  | 'cancelled'
  | 'rejected'
  | 'disputed'
  | string;

interface StatusBadgeProps {
  status: ExtendedStatus;
  type?: ReportType;
  showDot?: boolean;
  className?: string;
}

type BadgeConfig = {
  label: string;
  bg: string;
  text: string;
  border: string;
  dot: string;
};

const EXTRA_STATUS_CONFIG: Record<string, BadgeConfig> = {
  verified: {
    label: 'Verified',
    bg: 'bg-[var(--ll-success-bg)]',
    text: 'text-[var(--ll-success)]',
    border: 'border-[var(--ll-success-border)]',
    dot: 'bg-[var(--ll-success)]',
  },
  pending: {
    label: 'Pending review',
    bg: 'bg-[var(--ll-warning-bg)]',
    text: 'text-[var(--ll-warning)]',
    border: 'border-[var(--ll-warning-border)]',
    dot: 'bg-[var(--ll-warning)]',
  },
  pending_review: {
    label: 'Pending review',
    bg: 'bg-[var(--ll-warning-bg)]',
    text: 'text-[var(--ll-warning)]',
    border: 'border-[var(--ll-warning-border)]',
    dot: 'bg-[var(--ll-warning)]',
  },
  under_review: {
    label: 'Under review',
    bg: 'bg-[var(--ll-warning-bg)]',
    text: 'text-[var(--ll-warning)]',
    border: 'border-[var(--ll-warning-border)]',
    dot: 'bg-[var(--ll-warning)]',
  },
  approved: {
    label: 'Approved',
    bg: 'bg-[var(--ll-success-bg)]',
    text: 'text-[var(--ll-success)]',
    border: 'border-[var(--ll-success-border)]',
    dot: 'bg-[var(--ll-success)]',
  },
  handover_pending: {
    label: 'Ready for handover',
    bg: 'bg-[var(--ll-info-bg)]',
    text: 'text-[var(--ll-info)]',
    border: 'border-[var(--ll-info-border)]',
    dot: 'bg-[var(--ll-info)]',
  },
  cancelled: {
    label: 'Cancelled',
    bg: 'bg-[var(--ll-surface-subtle)]',
    text: 'text-[var(--ll-ink-muted)]',
    border: 'border-[var(--ll-border)]',
    dot: 'bg-[var(--ll-ink-subtle)]',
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

export function normalizeStatusKey(raw: string): string {
  const normalized = String(raw || '').trim().toLowerCase();
  switch (normalized) {
    case 'open':
      return 'active';
    case 'potential_match':
      return 'matched';
    case 'claim_pending':
      return 'pending_claim';
    case 'completed':
      return 'returned';
    case 'resolved':
      return 'closed';
    default:
      return normalized || 'active';
  }
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  type,
  showDot = true,
  className,
}) => {
  const key = normalizeStatusKey(status);
  const config =
    key in EXTRA_STATUS_CONFIG
      ? EXTRA_STATUS_CONFIG[key]
      : STATUS_CONFIG[key as ItemStatus] || STATUS_CONFIG.active;

  let { label, bg, text, border, dot } = config;

  if (key === 'active' && type) {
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
