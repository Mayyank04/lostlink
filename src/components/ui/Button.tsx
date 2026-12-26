import React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ll-bg)] focus-visible:ring-[var(--ll-ring)] disabled:opacity-50 disabled:pointer-events-none select-none rounded-xl',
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
          'border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[var(--ll-border-strong)] hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)] active:scale-[0.98]',
        ghost:
          'bg-transparent hover:bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]',
        destructive:
          'bg-[#B91C1C] hover:bg-[#991B1B] text-white shadow-subtle active:scale-[0.98]',
        success:
          'bg-[#15803D] hover:bg-[#166534] text-white shadow-subtle active:scale-[0.98]',
      },
      size: {
        sm: 'h-9 px-3.5 text-[13px] gap-1.5',
        md: 'h-11 px-5 text-[14px] gap-2',
        lg: 'h-12 px-6 text-[15px] gap-2.5',
        icon: 'h-10 w-10 p-0',
      },
      fullWidth: {
        true: 'w-full',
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
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      fullWidth,
      isLoading,
      leftIcon,
      rightIcon,
      children,
      disabled,
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        className={cn(buttonVariants({ variant, size, fullWidth, className }))}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          leftIcon && <span className="shrink-0 inline-flex items-center">{leftIcon}</span>
        )}
        {children}
        {!isLoading && rightIcon && (
          <span className="shrink-0 inline-flex items-center">{rightIcon}</span>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
