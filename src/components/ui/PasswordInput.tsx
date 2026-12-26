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
  showStrength?: boolean;
}

function evaluateStrength(value: string): { score: number; label: string } {
  if (!value) return { score: 0, label: '' };
  if (value.length < 8) return { score: 1, label: 'Too short (use 8+ characters)' };
  let score = 1;
  if (value.length >= 10) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d/.test(value) || /[^A-Za-z0-9]/.test(value)) score += 1;
  const labels = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  return { score, label: labels[score] };
}

export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  (
    {
      label,
      error,
      helperText,
      headerRight,
      showStrength = false,
      id,
      className,
      value,
      defaultValue,
      onChange,
      ...props
    },
    ref
  ) => {
    const [visible, setVisible] = useState(false);
    const [internalVal, setInternalVal] = useState(
      typeof defaultValue === 'string' ? defaultValue : ''
    );
    const generatedId = useId();
    const inputId = id || `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generatedId}`;
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    const currentValue = typeof value === 'string' ? value : internalVal;
    const strength = showStrength ? evaluateStrength(currentValue) : null;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (value === undefined) {
        setInternalVal(e.target.value);
      }
      onChange?.(e);
    };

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
            value={value}
            defaultValue={defaultValue}
            onChange={handleChange}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            className={cn(
              'flex h-11 w-full rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] px-3.5 pr-11 py-2 text-[16px] sm:text-[15px] text-[var(--ll-ink)] placeholder:text-[var(--ll-ink-subtle)] hover:border-[var(--ll-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] focus:border-transparent transition-colors disabled:opacity-50',
              error && 'border-[var(--ll-danger)] focus:ring-[var(--ll-danger)]',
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

        {showStrength && strength && strength.score > 0 && (
          <div className="space-y-1 pt-0.5" aria-live="polite">
            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((step) => {
                const active = step <= strength.score;
                const barTone =
                  strength.score <= 1
                    ? 'bg-[var(--ll-danger)]'
                    : strength.score === 2
                    ? 'bg-[var(--ll-warning)]'
                    : 'bg-[var(--ll-success)]';
                return (
                  <span
                    key={step}
                    className={cn(
                      'h-1.5 rounded-full transition-colors',
                      active ? barTone : 'bg-[var(--ll-surface-subtle)]'
                    )}
                  />
                );
              })}
            </div>
            <p className="text-[12px] text-[var(--ll-ink-muted)]">{strength.label}</p>
          </div>
        )}

        {error && (
          <p id={errorId} role="alert" className="text-[13px] font-medium text-[var(--ll-danger)]">
            {error}
          </p>
        )}
        {helperText && !error && (
          <p id={helperId} className="text-[13px] text-[var(--ll-ink-muted)] leading-relaxed">
            {helperText}
          </p>
        )}
      </div>
    );
  }
);

PasswordInput.displayName = 'PasswordInput';
