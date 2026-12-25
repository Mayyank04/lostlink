import React, { useId } from 'react';
import { cn } from '@/lib/utils';
import { ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  helperText?: string;
  options?: SelectOption[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, helperText, id, options, children, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id || (label ? `${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generatedId}` : generatedId);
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
          <select
            id={inputId}
            ref={ref}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            className={cn(
              'flex h-11 w-full appearance-none rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] px-3.5 py-2 pr-10 text-[15px] text-[var(--ll-ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] focus:border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              error && 'border-[#B91C1C] dark:border-[#F87171] focus:ring-[#B91C1C]',
              className
            )}
            {...props}
          >
            {options
              ? options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))
              : children}
          </select>
          <ChevronDown className="absolute right-3.5 top-3.5 h-4 w-4 pointer-events-none text-[var(--ll-ink-muted)]" />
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
