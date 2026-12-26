'use client';

import React, { createContext, useContext, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

type TabsVariant = 'segmented' | 'underline';

interface TabsContextValue {
  activeValue: string;
  setActiveValue: (value: string) => void;
  baseId: string;
  variant: TabsVariant;
}

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabsContext() {
  const ctx = useContext(TabsContext);
  if (!ctx) {
    throw new Error('Tabs compound components must be rendered inside <Tabs>');
  }
  return ctx;
}

export interface TabsProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  variant?: TabsVariant;
}

export const Tabs: React.FC<TabsProps> = ({
  value,
  defaultValue = '',
  onValueChange,
  variant = 'segmented',
  className,
  children,
  ...props
}) => {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const baseId = useId();
  const activeValue = value !== undefined ? value : internalValue;

  const setActiveValue = (next: string) => {
    if (value === undefined) {
      setInternalValue(next);
    }
    onValueChange?.(next);
  };

  return (
    <TabsContext.Provider value={{ activeValue, setActiveValue, baseId, variant }}>
      <div className={cn('space-y-4', className)} {...props}>
        {children}
      </div>
    </TabsContext.Provider>
  );
};

export interface TabsListProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: string;
}

export const TabsList: React.FC<TabsListProps> = ({
  label = 'Section tabs',
  className,
  children,
  ...props
}) => {
  const { variant } = useTabsContext();
  const listRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(e.key) || !listRef.current) return;

    const tabs = Array.from(
      listRef.current.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])')
    );
    if (tabs.length === 0) return;

    const currentIndex = tabs.findIndex((t) => t === document.activeElement);
    if (currentIndex === -1) return;

    e.preventDefault();
    let nextIndex = currentIndex;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;

    tabs[nextIndex].focus();
    tabs[nextIndex].click();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={cn(
        variant === 'segmented'
          ? 'inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--ll-surface-subtle)] border border-[var(--ll-border)]'
          : 'flex items-center gap-5 border-b border-[var(--ll-border)] overflow-x-auto',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

export interface TabsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  count?: number;
}

export const TabsTrigger: React.FC<TabsTriggerProps> = ({
  value,
  count,
  className,
  children,
  disabled,
  ...props
}) => {
  const { activeValue, setActiveValue, baseId, variant } = useTabsContext();
  const selected = activeValue === value;
  const tabId = `${baseId}-tab-${value}`;
  const panelId = `${baseId}-panel-${value}`;

  return (
    <button
      id={tabId}
      type="button"
      role="tab"
      aria-selected={selected}
      aria-controls={panelId}
      tabIndex={selected ? 0 : -1}
      disabled={disabled}
      onClick={() => setActiveValue(value)}
      className={cn(
        'inline-flex items-center justify-center gap-2 text-[14px] font-semibold transition-colors whitespace-nowrap disabled:opacity-45 disabled:pointer-events-none',
        variant === 'segmented'
          ? cn(
              'min-h-[38px] px-3.5 py-1.5 rounded-lg',
              selected
                ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-subtle'
                : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
            )
          : cn(
              'relative pb-3 pt-1.5 -mb-px border-b-2',
              selected
                ? 'border-[#163D30] dark:border-[#DAF69A] text-[#163D30] dark:text-[#DAF69A]'
                : 'border-transparent text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
            ),
        className
      )}
      {...props}
    >
      <span>{children}</span>
      {typeof count === 'number' && (
        <span
          className={cn(
            'inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[12px] font-semibold tabular-nums',
            selected
              ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25]'
              : 'bg-[var(--ll-surface)] text-[var(--ll-ink-muted)] border border-[var(--ll-border)]'
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
};

export interface TabsContentProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
}

export const TabsContent: React.FC<TabsContentProps> = ({
  value,
  className,
  children,
  ...props
}) => {
  const { activeValue, baseId } = useTabsContext();
  const selected = activeValue === value;
  const tabId = `${baseId}-tab-${value}`;
  const panelId = `${baseId}-panel-${value}`;

  if (!selected) return null;

  return (
    <div
      id={panelId}
      role="tabpanel"
      aria-labelledby={tabId}
      tabIndex={0}
      className={cn('focus:outline-none', className)}
      {...props}
    >
      {children}
    </div>
  );
};
