import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PageContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: 'narrow' | 'default' | 'wide';
}

const CONTAINER_SIZES: Record<NonNullable<PageContainerProps['size']>, string> = {
  narrow: 'max-w-3xl',
  default: 'max-w-6xl',
  wide: 'max-w-[1320px]',
};

/**
 * Consistent horizontal measure and edge rhythm across LostLink pages.
 */
export const PageContainer: React.FC<PageContainerProps> = ({
  size = 'wide',
  className,
  children,
  ...props
}) => (
  <div
    className={cn(
      'mx-auto w-full px-4 sm:px-6 lg:px-8',
      CONTAINER_SIZES[size],
      className
    )}
    {...props}
  >
    {children}
  </div>
);

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  className?: string;
}

/**
 * Clean editorial page header without decorative eyebrow kickers.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  breadcrumbs,
  actions,
  className,
}) => (
  <header
    className={cn(
      'flex flex-col gap-4 pb-6 border-b border-[var(--ll-border)] sm:flex-row sm:items-end sm:justify-between',
      className
    )}
  >
    <div className="space-y-2 min-w-0">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[13px] text-[var(--ll-ink-muted)]">
          {breadcrumbs.map((crumb, index) => {
            const isLast = index === breadcrumbs.length - 1;
            return (
              <React.Fragment key={`${crumb.label}-${index}`}>
                {index > 0 && (
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
                )}
                {crumb.href && !isLast ? (
                  <Link
                    href={crumb.href}
                    className="hover:text-[var(--ll-ink)] transition-colors"
                  >
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    aria-current={isLast ? 'page' : undefined}
                    className={isLast ? 'font-semibold text-[var(--ll-ink)]' : undefined}
                  >
                    {crumb.label}
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </nav>
      )}
      <h1 className="ll-h1 text-[var(--ll-ink)]">{title}</h1>
      {subtitle && (
        <p className="ll-body text-[var(--ll-ink-muted)] max-w-[68ch]">{subtitle}</p>
      )}
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>
    )}
  </header>
);

export interface SectionBlockProps extends React.HTMLAttributes<HTMLElement> {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  surface?: 'transparent' | 'card' | 'subtle';
}

export const SectionBlock: React.FC<SectionBlockProps> = ({
  title,
  description,
  actions,
  surface = 'transparent',
  className,
  children,
  ...props
}) => {
  const surfaceClasses = {
    transparent: '',
    card: 'rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-5 sm:p-6',
    subtle: 'rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface-subtle)]/75 p-5 sm:p-6',
  }[surface];

  return (
    <section className={cn('scroll-mt-32 space-y-5', surfaceClasses, className)} {...props}>
      {(title || description || actions) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1 min-w-0">
            {title && <h2 className="ll-h2 text-[var(--ll-ink)]">{title}</h2>}
            {description && (
              <p className="text-[14px] text-[var(--ll-ink-muted)] max-w-[66ch] leading-relaxed">
                {description}
              </p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
};
