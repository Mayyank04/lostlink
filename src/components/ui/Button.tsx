import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--ll-ring)] disabled:opacity-50 disabled:pointer-events-none select-none rounded-xl',
  {
    variants: {
      variant: {
        primary:
          'bg-[#163D30] hover:bg-[#102F25] text-white dark:bg-[#DAF69A] dark:hover:bg-[#C8EC79] dark:text-[#102F25] shadow-subtle active:scale-[0.98]',
        accent:
          'bg-[#DAF69A] hover:bg-[#CAEE7D] text-[#102F25] shadow-subtle active:scale-[0.98]',
        secondary:
          'bg-[var(--ll-surface-subtle)] hover:bg-[var(--ll-surface-hover)] text-[var(--ll-ink)] active:scale-[0.98]',
        navy:
          'bg-[#171C19] hover:bg-[#232B26] dark:bg-[#222E27] dark:hover:bg-[#2B3A31] text-white shadow-subtle active:scale-[0.98]',
        outline:
          'border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] active:scale-[0.98]',
        ghost:
          'bg-transparent hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]',
        destructive:
          'bg-[#B91C1C] hover:bg-[#991B1B] text-white shadow-subtle active:scale-[0.98]',
        success:
          'bg-[#15803D] hover:bg-[#166534] text-white shadow-subtle active:scale-[0.98]',
      },
      size: {
        sm: 'h-9 px-3.5 text-xs gap-1.5',
        md: 'h-11 px-5 text-sm gap-2',
        lg: 'h-12 px-6 text-[15px] gap-2.5',
        icon: 'h-10 w-10 p-0',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  isLoading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, isLoading, children, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      >
        {isLoading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
