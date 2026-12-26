'use client';

import React from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useTheme, type ThemePreference } from '@/context/ThemeContext';

interface ThemeToggleProps {
  variant?: 'compact' | 'segmented';
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ variant = 'compact' }) => {
  const { theme, preference, setTheme } = useTheme();

  if (variant === 'segmented') {
    const options: Array<{ value: ThemePreference; label: string; icon: React.ComponentType<{ className?: string }> }> = [
      { value: 'light', label: 'Light', icon: Sun },
      { value: 'dark', label: 'Dark', icon: Moon },
      { value: 'system', label: 'System', icon: Monitor },
    ];

    return (
      <div
        role="radiogroup"
        aria-label="Theme preference"
        className="inline-flex items-center p-1 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)] gap-0.5"
      >
        {options.map(({ value, label, icon: Icon }) => {
          const active = preference === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setTheme(value)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors ${
                active
                  ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-subtle'
                  : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  // Compact cycle: light -> dark -> system
  const nextPref: ThemePreference =
    preference === 'light' ? 'dark' : preference === 'dark' ? 'system' : 'light';
  const label =
    preference === 'system'
      ? `Theme: System (${theme}). Switch to light mode.`
      : preference === 'dark'
      ? 'Theme: Dark. Switch to system mode.'
      : 'Theme: Light. Switch to dark mode.';

  return (
    <button
      type="button"
      onClick={() => setTheme(nextPref)}
      aria-label={label}
      title={
        preference === 'system'
          ? 'Theme: System'
          : preference === 'dark'
          ? 'Theme: Dark'
          : 'Theme: Light'
      }
      className="h-11 w-11 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
    >
      {preference === 'system' ? (
        <Monitor className="w-4 h-4" />
      ) : theme === 'dark' ? (
        <Sun className="w-4 h-4" />
      ) : (
        <Moon className="w-4 h-4" />
      )}
    </button>
  );
};
