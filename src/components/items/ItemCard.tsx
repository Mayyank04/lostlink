'use client';

import React from 'react';
import Link from 'next/link';
import { ItemCategory, ItemReport } from '@/types/report';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { CATEGORY_LABELS, formatDate } from '@/lib/utils';
import {
  MapPin,
  Calendar,
  Building,
  ShieldCheck,
  ArrowRight,
  Laptop,
  Headphones,
  Zap,
  Backpack,
  BookOpen,
  Pencil,
  Coffee,
  Shirt,
  Key,
  Wallet,
  CreditCard,
  FileText,
  Watch,
  Trophy,
  Package,
} from 'lucide-react';

interface ItemCardProps {
  item: ItemReport;
  layout?: 'grid' | 'list';
}

const CATEGORY_ICONS: Record<ItemCategory, React.ComponentType<{ className?: string }>> = {
  electronics: Laptop,
  earphones: Headphones,
  chargers: Zap,
  bags: Backpack,
  books: BookOpen,
  stationery: Pencil,
  water_bottles: Coffee,
  clothing: Shirt,
  keys: Key,
  wallets: Wallet,
  student_id: CreditCard,
  id_cards: CreditCard,
  documents: FileText,
  accessories: Watch,
  sports: Trophy,
  other: Package,
};

export const ItemCard: React.FC<ItemCardProps> = ({ item, layout = 'grid' }) => {
  const { allColleges, activeCollege } = useAuth();
  const college =
    allColleges.find((c) => c.id === item.collegeId) ||
    (activeCollege?.id === item.collegeId ? activeCollege : undefined);
  const categoryInfo = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
  const CategoryIcon = CATEGORY_ICONS[item.category] || Package;
  const collegeDisplayName = college?.shortName || college?.name || 'Verified Campus';

  const mediaFallback = (
    <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[var(--ll-surface-subtle)] text-[var(--ll-ink-muted)] px-4 text-center">
      <div className="w-11 h-11 rounded-xl bg-[var(--ll-surface)] border border-[var(--ll-border)] flex items-center justify-center text-[#163D30] dark:text-[#DAF69A]">
        <CategoryIcon className="w-5 h-5" aria-hidden="true" />
      </div>
      <span className="text-[12px] font-medium text-[var(--ll-ink-muted)] line-clamp-1">
        {categoryInfo.label.split(' (')[0]}
      </span>
    </div>
  );

  if (layout === 'list') {
    return (
      <article className="group flex flex-col sm:flex-row gap-4 p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[var(--ll-border-strong)] hover:-translate-y-0.5 hover:shadow-card transition-all duration-200">
        <div className="relative w-full sm:w-44 h-36 shrink-0 rounded-xl overflow-hidden bg-[var(--ll-surface-subtle)]">
          {item.images && item.images.length > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.images[0]}
              alt={item.title}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              loading="lazy"
            />
          ) : (
            mediaFallback
          )}
          <div className="absolute top-2.5 left-2.5">
            <StatusBadge status={item.status} type={item.type} />
          </div>
        </div>

        <div className="flex-1 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--ll-ink-muted)] mb-1">
              <span className="font-semibold text-[var(--ll-ink)]">
                {categoryInfo.label.split(' (')[0]}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
                {item.referenceNumber}
              </span>
            </div>

            <Link href={`/items/${item.id}`} prefetch={false} className="block">
              <h3 className="font-display text-[16px] font-bold text-[var(--ll-ink)] group-hover:text-[#163D30] dark:group-hover:text-[#DAF69A] transition-colors line-clamp-1">
                {item.title}
              </h3>
            </Link>

            <p className="text-[14px] text-[var(--ll-ink-muted)] mt-1 line-clamp-2 leading-relaxed">
              {item.publicDescription}
            </p>
          </div>

          <div className="mt-3 pt-3 border-t border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ll-ink-muted)]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <Building className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[160px]">{collegeDisplayName}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[160px]">{item.locationBuilding}</span>
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
                <span>{formatDate(item.dateOccurred)}</span>
              </span>
            </div>

            <Link
              href={`/items/${item.id}`}
              prefetch={false}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline"
            >
              View details <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-hidden hover:border-[var(--ll-border-strong)] hover:-translate-y-0.5 hover:shadow-card transition-all duration-200 flex flex-col justify-between">
      <div>
        <div className="relative h-48 w-full bg-[var(--ll-surface-subtle)] overflow-hidden">
          {item.images && item.images.length > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.images[0]}
              alt={item.title}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              loading="lazy"
            />
          ) : (
            mediaFallback
          )}

          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
            <StatusBadge status={item.status} type={item.type} />
            {item.finderDepositedWithOffice && (
              <span className="px-2.5 py-0.5 rounded-full text-[12px] font-semibold bg-[#111713]/85 text-[#EEF3EC] inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#DAF69A]" aria-hidden="true" />
                Desk custody
              </span>
            )}
          </div>

          <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#111713]/85 text-[12px] font-mono text-[#EEF3EC] tabular-nums">
            {item.referenceNumber}
          </div>
        </div>

        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--ll-ink-muted)]">
            <span className="font-semibold text-[#163D30] dark:text-[#DAF69A] truncate">
              {categoryInfo.label.split(' (')[0]}
            </span>
            <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)]" aria-hidden="true" />
              {formatDate(item.dateOccurred)}
            </span>
          </div>

          <Link href={`/items/${item.id}`} prefetch={false} className="block">
            <h3 className="font-display text-[16px] font-bold text-[var(--ll-ink)] group-hover:text-[#163D30] dark:group-hover:text-[#DAF69A] transition-colors line-clamp-1">
              {item.title}
            </h3>
          </Link>

          <p className="text-[13px] text-[var(--ll-ink-muted)] line-clamp-2 leading-relaxed">
            {item.publicDescription}
          </p>

          <div className="pt-1.5 flex flex-col gap-1 text-[12px] text-[var(--ll-ink-muted)]">
            <div className="flex items-center gap-1.5 text-[var(--ll-ink)]">
              <Building className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
              <span className="font-medium truncate">{college?.name || collegeDisplayName}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
              <span className="truncate">{item.locationBuilding}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="px-4 py-3 border-t border-[var(--ll-border)] flex items-center justify-between gap-2">
        <span className="text-[12px] text-[var(--ll-ink-muted)] truncate">
          Color: <span className="font-medium text-[var(--ll-ink)]">{item.color}</span>
        </span>
        <Link
          href={`/items/${item.id}`}
          prefetch={false}
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
        >
          View details <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
};
