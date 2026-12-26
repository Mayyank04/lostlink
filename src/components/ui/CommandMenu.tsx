'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, CornerDownLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CommandMenuItem {
  id: string;
  label: string;
  description?: string;
  group?: string;
  keywords?: string[];
  icon?: React.ReactNode;
  shortcut?: string;
  href?: string;
  onSelect?: () => void;
}

export interface CommandMenuProps {
  isOpen: boolean;
  onClose: () => void;
  items: CommandMenuItem[];
  placeholder?: string;
  emptyMessage?: string;
  title?: string;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

export const CommandMenu: React.FC<CommandMenuProps> = ({
  isOpen,
  onClose,
  items,
  placeholder = 'Jump to a page or action...',
  emptyMessage = 'No matching pages or actions.',
  title = 'Quick navigation',
}) => {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const listId = useId();
  const titleId = useId();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const haystack = [
        item.label,
        item.description || '',
        item.group || '',
        ...(item.keywords || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, CommandMenuItem[]>();
    for (const item of filtered) {
      const groupName = item.group || 'Navigation';
      const existing = map.get(groupName) || [];
      existing.push(item);
      map.set(groupName, existing);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const flatOrder = useMemo(() => grouped.flatMap(([, list]) => list), [grouped]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    setQuery('');
    setActiveIndex(0);

    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => !el.hasAttribute('disabled'));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activateItem = (item: CommandMenuItem) => {
    onClose();
    if (item.onSelect) {
      item.onSelect();
    } else if (item.href) {
      router.push(item.href);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (flatOrder.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatOrder.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatOrder.length) % flatOrder.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatOrder[activeIndex];
      if (target) activateItem(target);
    }
  };

  const activeItem = flatOrder[activeIndex];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh] animate-fade-in"
      style={{ backgroundColor: 'var(--ll-overlay-scrim)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        className="ll-glass-panel ll-dialog-enter relative z-10 w-full max-w-lg rounded-2xl border shadow-hover overflow-hidden"
      >
        <h2 id={titleId} className="sr-only">
          {title}
        </h2>

        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--ll-border)]">
          <Search className="w-4 h-4 text-[var(--ll-ink-muted)] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={placeholder}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={activeItem ? `${listId}-${activeItem.id}` : undefined}
            aria-label={placeholder}
            className="flex-1 bg-transparent text-[15px] text-[var(--ll-ink)] placeholder:text-[var(--ll-ink-subtle)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick navigation"
            className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          id={listId}
          role="listbox"
          aria-label={title}
          className="max-h-[340px] overflow-y-auto p-2 space-y-3"
        >
          {flatOrder.length === 0 ? (
            <p className="py-10 text-center text-[14px] text-[var(--ll-ink-muted)]">
              {emptyMessage}
            </p>
          ) : (
            grouped.map(([groupName, groupItems]) => (
              <div key={groupName} className="space-y-1">
                <p className="px-2.5 py-1 text-[12px] font-semibold text-[var(--ll-ink-subtle)]">
                  {groupName}
                </p>
                {groupItems.map((item) => {
                  const flatIdx = flatOrder.indexOf(item);
                  const isSelected = flatIdx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      id={`${listId}-${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(flatIdx)}
                      onClick={() => activateItem(item)}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors',
                        isSelected
                          ? 'bg-[var(--ll-surface-subtle)] text-[var(--ll-ink)]'
                          : 'text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]/70'
                      )}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        {item.icon && (
                          <span
                            className="w-8 h-8 rounded-lg bg-[var(--ll-surface)] border border-[var(--ll-border)] flex items-center justify-center text-[var(--ll-primary)] shrink-0"
                            aria-hidden="true"
                          >
                            {item.icon}
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block text-[14px] font-semibold truncate">
                            {item.label}
                          </span>
                          {item.description && (
                            <span className="block text-[12px] text-[var(--ll-ink-muted)] truncate">
                              {item.description}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        {item.shortcut && (
                          <kbd className="px-1.5 py-0.5 rounded border border-[var(--ll-border)] bg-[var(--ll-surface)] font-mono text-[11px] text-[var(--ll-ink-muted)]">
                            {item.shortcut}
                          </kbd>
                        )}
                        {isSelected && (
                          <CornerDownLeft
                            className="w-3.5 h-3.5 text-[var(--ll-ink-muted)]"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]/60 flex items-center justify-between text-[12px] text-[var(--ll-ink-muted)]">
          <span>Use arrow keys to move, Enter to select</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
};
