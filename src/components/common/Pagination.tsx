import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems?: number;
  itemsPerPage?: number;
  className?: string;
}

function buildPageWindow(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
  totalItems,
  itemsPerPage = 9,
  className,
}) => {
  if (totalPages <= 1) return null;

  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalItems || currentPage * itemsPerPage);
  const windowPages = buildPageWindow(currentPage, totalPages);

  return (
    <nav
      aria-label="Pagination"
      className={cn(
        'flex flex-col sm:flex-row items-center justify-between gap-4 py-4 border-t border-[var(--ll-border)] text-[13px] text-[var(--ll-ink-muted)] tabular-nums',
        className
      )}
    >
      <div>
        {totalItems ? (
          <span>
            Showing <strong className="text-[var(--ll-ink)]">{startItem}</strong> to{' '}
            <strong className="text-[var(--ll-ink)]">{endItem}</strong> of{' '}
            <strong className="text-[var(--ll-ink)]">{totalItems}</strong> items
          </span>
        ) : (
          <span>
            Page <strong className="text-[var(--ll-ink)]">{currentPage}</strong> of{' '}
            <strong className="text-[var(--ll-ink)]">{totalPages}</strong>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          <span>Previous</span>
        </Button>

        {windowPages.map((entry, idx) =>
          entry === 'ellipsis' ? (
            <span
              key={`ellipsis-${idx}`}
              aria-hidden="true"
              className="px-2 text-[var(--ll-ink-subtle)] select-none"
            >
              &hellip;
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              className={cn(
                'min-w-[36px] h-9 px-2.5 rounded-xl text-[13px] font-semibold transition-colors',
                currentPage === entry
                  ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25]'
                  : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)]'
              )}
              aria-current={currentPage === entry ? 'page' : undefined}
              aria-label={`Page ${entry}`}
            >
              {entry}
            </button>
          )
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          aria-label="Next page"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
};
