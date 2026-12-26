'use client';

import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { EmptyState } from '@/components/common/EmptyState';
import { TableRowSkeleton } from '@/components/common/LoadingSkeleton';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  align?: 'left' | 'right';
  widthClass?: string;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  keyExtractor: (row: T, index: number) => string;
  caption?: string;
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  defaultSortKey?: string;
  defaultSortDirection?: 'asc' | 'desc';
  onRowClick?: (row: T) => void;
  className?: string;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  caption,
  isLoading = false,
  emptyTitle = 'Nothing here yet',
  emptyDescription = 'Records will appear once matching activity is logged.',
  defaultSortKey,
  defaultSortDirection = 'asc',
  onRowClick,
  className,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(defaultSortKey || null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDirection);

  const sortedData = useMemo(() => {
    if (!sortKey) return data;
    const col = columns.find((c) => c.key === sortKey);
    if (!col || !col.sortable) return data;

    const copy = [...data];
    copy.sort((a, b) => {
      const valA = col.sortValue ? col.sortValue(a) : String((a as Record<string, unknown>)[col.key] ?? '');
      const valB = col.sortValue ? col.sortValue(b) : String((b as Record<string, unknown>)[col.key] ?? '');

      if (typeof valA === 'number' && typeof valB === 'number') {
        return sortDir === 'asc' ? valA - valB : valB - valA;
      }
      const cmp = String(valA).localeCompare(String(valB), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [columns, data, sortDir, sortKey]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  if (isLoading) {
    return <TableRowSkeleton columns={columns.length} rows={4} />;
  }

  if (data.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} compact />;
  }

  return (
    <div
      className={cn(
        'w-full overflow-x-auto rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)]',
        className
      )}
    >
      <table className="w-full border-collapse text-left text-[14px] tabular-nums">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]/75">
            {columns.map((col) => {
              const isSorted = sortKey === col.key;
              const ariaSort: 'ascending' | 'descending' | 'none' | undefined = col.sortable
                ? isSorted
                  ? sortDir === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none'
                : undefined;

              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={cn(
                    'px-4 py-3 text-[13px] font-semibold text-[var(--ll-ink-muted)] whitespace-nowrap',
                    col.align === 'right' && 'text-right',
                    col.widthClass
                  )}
                >
                  {col.sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={cn(
                        'inline-flex items-center gap-1.5 hover:text-[var(--ll-ink)] transition-colors rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ll-ring)]',
                        col.align === 'right' && 'flex-row-reverse'
                      )}
                    >
                      <span>{col.header}</span>
                      {isSorted ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="w-3.5 h-3.5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                        ) : (
                          <ArrowDown className="w-3.5 h-3.5 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
                        )
                      ) : (
                        <ArrowUpDown className="w-3.5 h-3.5 opacity-55" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--ll-border)]">
          {sortedData.map((row, idx) => (
            <tr
              key={keyExtractor(row, idx)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn(
                'transition-colors hover:bg-[var(--ll-surface-subtle)]/50',
                onRowClick && 'cursor-pointer'
              )}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    'px-4 py-3.5 text-[var(--ll-ink)] align-middle',
                    col.align === 'right' && 'text-right'
                  )}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
