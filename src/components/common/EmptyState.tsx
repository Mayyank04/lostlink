import React from 'react';
import Link from 'next/link';
import { FolderSearch, LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  secondaryActionHref?: string;
  compact?: boolean;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  icon: Icon = FolderSearch,
  actionLabel,
  onAction,
  actionHref,
  secondaryActionLabel,
  onSecondaryAction,
  secondaryActionHref,
  compact = false,
  className,
}) => {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-[var(--ll-border-strong)] bg-[var(--ll-surface-subtle)]/65 my-4',
        compact ? 'p-6' : 'p-8 sm:p-10',
        className
      )}
    >
      <div className="w-12 h-12 rounded-2xl bg-[var(--ll-surface)] border border-[var(--ll-border)] flex items-center justify-center text-[#163D30] dark:text-[#DAF69A] mb-3.5">
        <Icon className="w-5 h-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-[17px] font-bold text-[var(--ll-ink)]">{title}</h3>
      <p className="text-[14px] text-[var(--ll-ink-muted)] max-w-md mt-1.5 leading-relaxed">
        {description}
      </p>
      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
          {actionLabel && actionHref ? (
            <Link
              href={actionHref}
              className="inline-flex items-center justify-center h-9 px-4 rounded-xl bg-[#163D30] hover:bg-[#102F25] dark:bg-[#DAF69A] dark:hover:bg-[#C8EC79] text-white dark:text-[#102F25] text-[13px] font-semibold transition-colors"
            >
              {actionLabel}
            </Link>
          ) : actionLabel && onAction ? (
            <Button size="sm" onClick={onAction}>
              {actionLabel}
            </Button>
          ) : null}

          {secondaryActionLabel && secondaryActionHref ? (
            <Link
              href={secondaryActionHref}
              className="inline-flex items-center justify-center h-9 px-4 rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] text-[13px] font-semibold transition-colors"
            >
              {secondaryActionLabel}
            </Link>
          ) : secondaryActionLabel && onSecondaryAction ? (
            <Button size="sm" variant="outline" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
};
