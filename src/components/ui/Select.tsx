import React, { useId } from 'react';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helperText?: string;
  placeholder?: string;
  leadingIcon?: React.ReactNode;
  options?: SelectOption[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      className,
      label,
      error,
      helperText,
      placeholder,
      leadingIcon,
      id,
      options,
      children,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId =
      id ||
      (label ? `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generatedId}` : generatedId);
    const errorId = `${inputId}-error`;
    const helperId = `${inputId}-helper`;

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-[13px] font-medium text-[var(--ll-ink)]"
          >
            {label}
          </label>
        )}
        <div className="relative">
          {leadingIcon && (
            <span
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ll-ink-muted)] inline-flex items-center"
              aria-hidden="true"
            >
              {leadingIcon}
            </span>
          )}
          <select
            id={inputId}
            ref={ref}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            className={cn(
              'flex h-11 w-full appearance-none rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] px-3.5 py-2 pr-10 text-[16px] sm:text-[15px] text-[var(--ll-ink)] hover:border-[var(--ll-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] focus:border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              leadingIcon && 'pl-10',
              error && 'border-[var(--ll-danger)] focus:ring-[var(--ll-danger)]',
              className
            )}
            {...props}
          >
            {placeholder && (
              <option value="" disabled className="bg-[var(--ll-surface)] text-[var(--ll-ink-muted)]">
                {placeholder}
              </option>
            )}
            {options
              ? options.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                    className="bg-[var(--ll-surface)] text-[var(--ll-ink)]"
                  >
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
          <ChevronDown
            className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 pointer-events-none text-[var(--ll-ink-muted)]"
            aria-hidden="true"
          />
        </div>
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

Select.displayName = 'Select';
