'use client';

import React, { useId, useRef } from 'react';
import { cn } from '@/lib/utils';

export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  length?: number;
  disabled?: boolean;
  error?: string | null;
  helperText?: string;
  autoFocus?: boolean;
  label?: string;
}

/**
 * Accessible 6-slot numeric OTP input supporting full code paste, platform
 * one-time-code autofill, Arrow/Home/End/Delete navigation, and smooth backspace.
 */
export const OtpInput: React.FC<OtpInputProps> = ({
  value,
  onChange,
  onComplete,
  length = 6,
  disabled = false,
  error = null,
  helperText,
  autoFocus = false,
  label = '6-digit verification code',
}) => {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const groupId = useId();
  const errorId = `${groupId}-error`;
  const helperId = `${groupId}-helper`;
  const digits = Array.from({ length }, (_, idx) => value[idx] || '');

  const focusSlot = (index: number) => {
    const clamped = Math.max(0, Math.min(length - 1, index));
    inputsRef.current[clamped]?.focus();
    inputsRef.current[clamped]?.select();
  };

  const commitValue = (nextValue: string) => {
    onChange(nextValue);
    if (nextValue.length === length) {
      onComplete?.(nextValue);
    }
  };

  const handleChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    // Handle multi-digit paste or iOS/Android SMS/email autofill into a single box
    if (clean.length > 1) {
      const merged = clean.slice(0, length);
      commitValue(merged);
      focusSlot(Math.min(merged.length, length - 1));
      return;
    }

    const next = [...digits];
    next[index] = clean[0];
    commitValue(next.join(''));
    if (index < length - 1) {
      focusSlot(index + 1);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        onChange(next.join(''));
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        onChange(next.join(''));
        focusSlot(index - 1);
      }
      e.preventDefault();
    } else if (e.key === 'Delete') {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusSlot(index - 1);
    } else if (e.key === 'ArrowRight' && index < length - 1) {
      e.preventDefault();
      focusSlot(index + 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusSlot(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusSlot(length - 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    commitValue(pasted);
    focusSlot(Math.min(pasted.length, length - 1));
  };

  const describedBy = error ? errorId : helperText ? helperId : undefined;

  return (
    <div className="space-y-2">
      <div
        role="group"
        aria-label={label}
        aria-describedby={describedBy}
        className="grid grid-cols-6 gap-1.5 sm:gap-2.5"
      >
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputsRef.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={length}
            value={digit}
            disabled={disabled}
            autoFocus={autoFocus && index === 0}
            aria-label={`Digit ${index + 1} of ${length}`}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={describedBy}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.currentTarget.select()}
            className={cn(
              'h-[52px] sm:h-14 w-full rounded-xl border text-center font-mono text-xl sm:text-2xl font-bold tabular-nums bg-[var(--ll-surface)] text-[var(--ll-ink)] transition-all duration-150 hover:border-[var(--ll-border-strong)] focus:outline-none focus:ring-2 focus:ring-[var(--ll-ring)] focus:border-transparent disabled:opacity-50',
              error
                ? 'border-[var(--ll-danger)]'
                : digit
                ? 'border-[#163D30] dark:border-[#DAF69A]'
                : 'border-[var(--ll-border)]'
            )}
          />
        ))}
      </div>
      {error && (
        <p id={errorId} role="alert" aria-live="polite" className="text-[13px] font-medium text-[var(--ll-danger)]">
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
};
