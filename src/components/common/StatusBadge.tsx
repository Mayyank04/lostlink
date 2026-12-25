import React from 'react';
import { ItemStatus, ReportType } from '@/types/report';
import { STATUS_CONFIG, cn } from '@/lib/utils';

interface StatusBadgeProps {
  status: ItemStatus;
  type?: ReportType;
  showDot?: boolean;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  type,
  showDot = true,
  className,
}) => {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.active;

  // If type is explicitly passed with 'active' status, highlight Lost vs Found
  let label = config.label;
  let bg = config.bg;
  let text = config.text;
  let border = config.border;
  let dot = config.dot;

  if (status === 'active' && type) {
    if (type === 'lost') {
      label = 'Lost';
      bg = 'bg-amber-50 dark:bg-amber-950/50';
      text = 'text-amber-800 dark:text-amber-300';
      border = 'border-amber-200 dark:border-amber-800/70';
      dot = 'bg-amber-600 dark:bg-amber-400';
    } else {
      label = 'Found';
      bg = 'bg-forest-50 dark:bg-forest-900/50';
      text = 'text-forest-800 dark:text-lime-accent';
      border = 'border-forest-200 dark:border-forest-700';
      dot = 'bg-forest-700 dark:bg-lime-accent';
    }
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-colors select-none',
        bg,
        text,
        border,
        className
      )}
    >
      {showDot && <span className={cn('w-1.5 h-1.5 rounded-full', dot)} />}
      {label}
    </span>
  );
};

