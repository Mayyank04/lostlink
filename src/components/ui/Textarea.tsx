import React, { useId } from 'react';
import { cn } from '@/lib/utils';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  helperText?: string;
  hintRight?: React.ReactNode;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, helperText, hintRight, id, rows = 3, readOnly, ...props }, ref) => {
    const generatedId = useId();
    const inputId =
      id ||
      (label ? `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generatedId}` : generatedId);
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    return (
      <div className="w-full space-y-1.5">
        {(label || hintRight) && (
          <div className="flex items-center justify-between gap-2">
            {label ? (
              <label
                htmlFor={inputId}
                className="block text-[13px] font-medium text-[var(--ll-ink)]"
              >
                {label}
              </label>
            ) : (
              <span />
            )}
            {hintRight && (
              <span className="text-[12px] text-[var(--ll-ink-subtle)]">{hintRight}</span>
            )}
          </div>
        )}
        <textarea
          id={inputId}
          ref={ref}
          rows={rows}
          readOnly={readOnly}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          className={cn(
            'flex w-full rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] px-3.5 py-2.5 text-[16px] sm:text-[15px] text-[var(--ll-ink)] placeholder:text-[var(--ll-ink-subtle)] hover:border-[var(--ll-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] focus:border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-50 resize-y',
            readOnly && 'bg-[var(--ll-surface-subtle)]/70 cursor-default',
            error && 'border-[var(--ll-danger)] focus:ring-[var(--ll-danger)]',
            className
          )}
          {...props}
        />
        {error && (
          <p id={errorId} role="alert" className="text-[13px] text-[var(--ll-danger)] font-medium">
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

Textarea.displayName = 'Textarea';
