import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold border transition-colors select-none whitespace-nowrap',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] border-[var(--ll-border)]',
        primary:
          'bg-[var(--ll-info-bg)] text-[var(--ll-info)] border-[var(--ll-info-border)]',
        accent:
          'bg-[#DAF69A] text-[#102F25] border-[#B9D88D]',
        secondary:
          'bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] border-[var(--ll-border)]',
        outline:
          'bg-transparent text-[var(--ll-ink)] border-[var(--ll-border-strong)]',
        info:
          'bg-[var(--ll-info-bg)] text-[var(--ll-info)] border-[var(--ll-info-border)]',
        success:
          'bg-[var(--ll-success-bg)] text-[var(--ll-success)] border-[var(--ll-success-border)]',
        warning:
          'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)] border-[var(--ll-warning-border)]',
        danger:
          'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] border-[var(--ll-danger-border)]',
        destructive:
          'bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] border-[var(--ll-danger-border)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({
  className,
  variant,
  dot = false,
  children,
  ...props
}) => {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" aria-hidden="true" />}
      {children}
    </span>
  );
};
