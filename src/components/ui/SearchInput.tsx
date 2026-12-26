'use client';

import React, { useEffect, useId, useRef } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  label?: string;
  isLoading?: boolean;
  shortcutHint?: string;
  enableSlashShortcut?: boolean;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  (
    {
      value,
      onChange,
      onClear,
      label,
      isLoading = false,
      shortcutHint,
      enableSlashShortcut = false,
      placeholder = 'Search lost or found items...',
      className,
      id,
      disabled,
      ...props
    },
    forwardedRef
  ) => {
    const innerRef = useRef<HTMLInputElement | null>(null) as React.MutableRefObject<HTMLInputElement | null>;
    const generatedId = useId();
    const inputId = id || `search-${generatedId}`;

    const setRefs = (el: HTMLInputElement | null) => {
      innerRef.current = el;
      if (typeof forwardedRef === 'function') {
        forwardedRef(el);
      } else if (forwardedRef) {
        forwardedRef.current = el;
      }
    };

    useEffect(() => {
      if (!enableSlashShortcut) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
        const active = document.activeElement as HTMLElement | null;
        if (
          active &&
          (active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            active.tagName === 'SELECT' ||
            active.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        innerRef.current?.focus();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [enableSlashShortcut]);

    const handleClear = () => {
      onChange('');
      onClear?.();
      innerRef.current?.focus();
    };

    return (
      <div className="w-full space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-[13px] font-medium text-[var(--ll-ink)]">
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          <span
            className="pointer-events-none absolute left-3.5 text-[var(--ll-ink-muted)] inline-flex items-center"
            aria-hidden="true"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--ll-primary)]" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </span>
          <input
            ref={setRefs}
            id={inputId}
            type="search"
            role="searchbox"
            value={value}
            disabled={disabled}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            className={cn(
              'flex h-11 w-full rounded-xl border border-[var(--ll-border)] bg-[var(--ll-surface)] pl-10 pr-11 py-2 text-[16px] sm:text-[15px] text-[var(--ll-ink)] placeholder:text-[var(--ll-ink-subtle)] hover:border-[var(--ll-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] focus:border-transparent transition-colors disabled:opacity-50 [&::-webkit-search-cancel-button]:hidden',
              className
            )}
            {...props}
          />
          <div className="absolute right-2 flex items-center gap-1">
            {value && !disabled ? (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            ) : shortcutHint ? (
              <kbd
                aria-hidden="true"
                className="hidden sm:inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md border border-[var(--ll-border)] bg-[var(--ll-surface-subtle)] font-mono text-[11px] font-semibold text-[var(--ll-ink-muted)]"
              >
                {shortcutHint}
              </kbd>
            ) : null}
          </div>
        </div>
      </div>
    );
  }
);

SearchInput.displayName = 'SearchInput';
