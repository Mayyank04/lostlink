'use client';

import React, { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  error?: string;
  helperText?: string;
  headerRight?: React.ReactNode;
}

export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ label, error, helperText, headerRight, id, className, ...props }, ref) => {
    const [visible, setVisible] = useState(false);
    const generatedId = useId();
    const inputId = id || `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generatedId}`;
    const errorId = `${inputId}-error`;

    return (
      <div className="w-full space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={inputId}
            className="block text-[13px] font-medium text-[var(--ll-ink)]"
          >
            {label}
          </label>
          {headerRight}
        </div>
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            type={visible ? 'text' : 'password'}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : undefined}
            className={cn(
              'flex h-11 w-full rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] px-3.5 pr-11 py-2 text-[15px] text-[var(--ll-ink)] placeholder:text-[var(--ll-ink-subtle)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] focus:border-transparent transition-colors disabled:opacity-50',
              error && 'border-[#B91C1C] dark:border-[#F87171] focus:ring-[#B91C1C]',
              className
            )}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-lg text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
          >
            {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        {error && (
          <p id={errorId} role="alert" className="text-[13px] font-medium text-[var(--ll-danger)]">
            {error}
          </p>
        )}
        {helperText && !error && (
          <p className="text-[13px] text-[var(--ll-ink-muted)]">{helperText}</p>
        )}
      </div>
    );
  }
);

PasswordInput.displayName = 'PasswordInput';
