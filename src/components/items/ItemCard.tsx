'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ItemCategory, ItemReport } from '@/types/report';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { CATEGORY_LABELS, formatDate } from '@/lib/utils';
import {
  MapPin,
  Calendar,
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

export const CATEGORY_ICONS: Record<ItemCategory, React.ComponentType<{ className?: string }>> = {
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

interface CategoryVisualTheme {
  surfaceClass: string;
  ringClass: string;
  iconBgClass: string;
  iconTextClass: string;
  patternStroke: string;
}

const CATEGORY_VISUAL_THEMES: Record<ItemCategory, CategoryVisualTheme> = {
  electronics: {
    surfaceClass: 'bg-[#E7EFE9] dark:bg-[#16251E]',
    ringClass: 'border-[#163D30]/15 dark:border-[#DAF69A]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#1E3128]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
  earphones: {
    surfaceClass: 'bg-[#E9F0EB] dark:bg-[#17261F]',
    ringClass: 'border-[#163D30]/15 dark:border-[#DAF69A]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#1E3128]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
  chargers: {
    surfaceClass: 'bg-[#F2EFE4] dark:bg-[#22241A]',
    ringClass: 'border-[#B45309]/15 dark:border-[#FBBF24]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#2B2D20]',
    iconTextClass: 'text-[#92400E] dark:text-[#FBBF24]',
    patternStroke: 'currentColor',
  },
  bags: {
    surfaceClass: 'bg-[#EDEAE0] dark:bg-[#20221C]',
    ringClass: 'border-[#163D30]/15 dark:border-[#DAF69A]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#282B23]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
  books: {
    surfaceClass: 'bg-[#EEF1E8] dark:bg-[#19241D]',
    ringClass: 'border-[#15803D]/15 dark:border-[#4ADE80]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#213027]',
    iconTextClass: 'text-[#15803D] dark:text-[#4ADE80]',
    patternStroke: 'currentColor',
  },
  stationery: {
    surfaceClass: 'bg-[#F1EEE5] dark:bg-[#21231C]',
    ringClass: 'border-[#163D30]/15 dark:border-[#DAF69A]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#292C23]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
  water_bottles: {
    surfaceClass: 'bg-[#E6EFEA] dark:bg-[#15241D]',
    ringClass: 'border-[#163D30]/15 dark:border-[#DAF69A]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#1D3027]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
  clothing: {
    surfaceClass: 'bg-[#ECEEE7] dark:bg-[#1B241F]',
    ringClass: 'border-[#163D30]/15 dark:border-[#DAF69A]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#232F28]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
  keys: {
    surfaceClass: 'bg-[#F4EFE2] dark:bg-[#242117]',
    ringClass: 'border-[#B45309]/15 dark:border-[#FBBF24]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#2E2A1D]',
    iconTextClass: 'text-[#92400E] dark:text-[#FBBF24]',
    patternStroke: 'currentColor',
  },
  wallets: {
    surfaceClass: 'bg-[#F2ECE2] dark:bg-[#241F18]',
    ringClass: 'border-[#B45309]/15 dark:border-[#FBBF24]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#2E271E]',
    iconTextClass: 'text-[#92400E] dark:text-[#FBBF24]',
    patternStroke: 'currentColor',
  },
  student_id: {
    surfaceClass: 'bg-[#E7F0EA] dark:bg-[#16261E]',
    ringClass: 'border-[#15803D]/15 dark:border-[#4ADE80]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#1E3328]',
    iconTextClass: 'text-[#15803D] dark:text-[#4ADE80]',
    patternStroke: 'currentColor',
  },
  id_cards: {
    surfaceClass: 'bg-[#E7F0EA] dark:bg-[#16261E]',
    ringClass: 'border-[#15803D]/15 dark:border-[#4ADE80]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#1E3328]',
    iconTextClass: 'text-[#15803D] dark:text-[#4ADE80]',
    patternStroke: 'currentColor',
  },
  documents: {
    surfaceClass: 'bg-[#EFECE4] dark:bg-[#21211B]',
    ringClass: 'border-[#163D30]/15 dark:border-[#DAF69A]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#2B2B23]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
  accessories: {
    surfaceClass: 'bg-[#ECEEE8] dark:bg-[#1C241E]',
    ringClass: 'border-[#163D30]/15 dark:border-[#DAF69A]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#242F27]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
  sports: {
    surfaceClass: 'bg-[#E9F1E7] dark:bg-[#17261A]',
    ringClass: 'border-[#15803D]/15 dark:border-[#4ADE80]/15',
    iconBgClass: 'bg-[#FFFFFF] dark:bg-[#1F3223]',
    iconTextClass: 'text-[#15803D] dark:text-[#4ADE80]',
    patternStroke: 'currentColor',
  },
  other: {
    surfaceClass: 'bg-[var(--ll-surface-subtle)]',
    ringClass: 'border-[var(--ll-border)]',
    iconBgClass: 'bg-[var(--ll-surface)]',
    iconTextClass: 'text-[#163D30] dark:text-[#DAF69A]',
    patternStroke: 'currentColor',
  },
};

export const CategoryVisualFallback: React.FC<{
  category: ItemCategory;
  compact?: boolean;
  label?: string;
}> = ({ category, compact = false, label }) => {
  const categoryInfo = CATEGORY_LABELS[category] || CATEGORY_LABELS.other;
  const CategoryIcon = CATEGORY_ICONS[category] || Package;
  const visual = CATEGORY_VISUAL_THEMES[category] || CATEGORY_VISUAL_THEMES.other;
  const shortLabel = label || categoryInfo.label.split(' (')[0];

  return (
    <div
      className={`relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none px-4 text-center ${visual.surfaceClass}`}
    >
      {/* Subtle geometric blueprint lines */}
      <svg
        aria-hidden="true"
        viewBox="0 0 240 160"
        className="absolute inset-0 w-full h-full opacity-[0.09] text-[#163D30] dark:text-[#DAF69A] pointer-events-none"
        preserveAspectRatio="xMidYMid slice"
      >
        <circle cx="120" cy="80" r="64" fill="none" stroke="currentColor" strokeWidth="1" />
        <circle cx="120" cy="80" r="42" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="20" y1="80" x2="220" y2="80" stroke="currentColor" strokeWidth="0.75" />
        <line x1="120" y1="12" x2="120" y2="148" stroke="currentColor" strokeWidth="0.75" />
      </svg>

      <div
        className={`relative z-10 flex items-center justify-center rounded-2xl border shadow-xs ${visual.ringClass} ${visual.iconBgClass} ${visual.iconTextClass} ${
          compact ? 'w-10 h-10' : 'w-12 h-12'
        }`}
      >
        <CategoryIcon className={compact ? 'w-5 h-5' : 'w-6 h-6'} aria-hidden="true" />
      </div>

      {!compact && (
        <span className="relative z-10 mt-2.5 text-[12px] font-semibold text-[var(--ll-ink-muted)] line-clamp-1">
          {shortLabel}
        </span>
      )}
    </div>
  );
};

export const ItemCard: React.FC<ItemCardProps> = ({ item, layout = 'grid' }) => {
  const { allColleges, activeCollege } = useAuth();
  const [imgFailed, setImgFailed] = useState(false);

  const college =
    allColleges.find((c) => c.id === item.collegeId) ||
    (activeCollege?.id === item.collegeId ? activeCollege : undefined);
  const categoryInfo = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.other;
  const shortCategory = categoryInfo.label.split(' (')[0];
  const hasPhoto = Boolean(item.images && item.images.length > 0 && !imgFailed);
  const locationText = item.locationRoomOrSpecifics
    ? `${item.locationBuilding} · ${item.locationRoomOrSpecifics}`
    : item.locationBuilding;
  const colorLabel = item.secondaryColor ? `${item.color} / ${item.secondaryColor}` : item.color;

  if (layout === 'list') {
    return (
      <article className="group flex flex-col sm:flex-row gap-4 p-4 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] hover:border-[var(--ll-border-strong)] hover:-translate-y-0.5 hover:shadow-card transition-all duration-200">
        <Link
          href={`/items/${item.id}`}
          prefetch={false}
          className="relative w-full sm:w-48 h-40 sm:h-36 shrink-0 rounded-xl overflow-hidden bg-[var(--ll-surface-subtle)] block"
        >
          {hasPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.images[0]}
              alt={item.title}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <CategoryVisualFallback category={item.category} />
          )}
          <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
            <StatusBadge status={item.status} type={item.type} />
          </div>
          {item.finderDepositedWithOffice && (
            <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-full text-[12px] font-semibold bg-[#111713]/85 text-[#EEF3EC] inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-[#DAF69A]" aria-hidden="true" />
              Desk custody
            </span>
          )}
        </Link>

        <div className="flex-1 flex flex-col justify-between min-w-0">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ll-ink-muted)] mb-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-[#163D30] dark:text-[#DAF69A]">
                  {shortCategory}
                </span>
                {item.brand && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{item.brand}</span>
                  </>
                )}
              </div>
              <span className="font-mono text-[12px] text-[var(--ll-ink-subtle)] tabular-nums">
                {item.referenceNumber}
              </span>
            </div>

            <Link href={`/items/${item.id}`} prefetch={false} className="block">
              <h3 className="font-display text-[17px] font-bold text-[var(--ll-ink)] group-hover:text-[#163D30] dark:group-hover:text-[#DAF69A] transition-colors line-clamp-1">
                {item.title}
              </h3>
            </Link>

            <p className="text-[14px] text-[var(--ll-ink-muted)] mt-1 line-clamp-2 leading-relaxed">
              {item.publicDescription}
            </p>
          </div>

          <div className="mt-3 pt-3 border-t border-[var(--ll-border)] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--ll-ink-muted)]">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 min-w-0">
              <span className="inline-flex items-center gap-1 text-[var(--ll-ink)] font-medium min-w-0">
                <MapPin className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[220px]">{locationText}</span>
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                <Calendar className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
                <span>{formatDate(item.dateOccurred)}</span>
              </span>
              <span className="truncate max-w-[140px]">Color: {colorLabel}</span>
            </div>

            <Link
              href={`/items/${item.id}`}
              prefetch={false}
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
            >
              Inspect <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] overflow-hidden hover:border-[var(--ll-border-strong)] hover:-translate-y-0.5 hover:shadow-card transition-all duration-200 flex flex-col justify-between">
      <div>
        <Link
          href={`/items/${item.id}`}
          prefetch={false}
          className="relative aspect-[16/10] w-full bg-[var(--ll-surface-subtle)] overflow-hidden block"
        >
          {hasPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.images[0]}
              alt={item.title}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              loading="lazy"
              decoding="async"
            />
          ) : (
            <CategoryVisualFallback category={item.category} />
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

          <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[#111713]/80 text-[12px] font-mono text-[#EEF3EC] tabular-nums">
            {item.referenceNumber}
          </div>
        </Link>

        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--ll-ink-muted)]">
            <span className="font-semibold text-[#163D30] dark:text-[#DAF69A] truncate">
              {shortCategory}
              {item.brand ? ` · ${item.brand}` : ''}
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

          <p className="text-[13.5px] text-[var(--ll-ink-muted)] line-clamp-2 leading-relaxed">
            {item.publicDescription}
          </p>

          <div className="pt-1 flex items-center gap-1.5 text-[12.5px] text-[var(--ll-ink)]">
            <MapPin className="w-3.5 h-3.5 text-[var(--ll-ink-subtle)] shrink-0" aria-hidden="true" />
            <span className="font-medium truncate">{locationText}</span>
          </div>
        </div>
      </div>

      <div className="px-4 py-3 border-t border-[var(--ll-border)] flex items-center justify-between gap-2 text-[12px]">
        <span className="text-[var(--ll-ink-muted)] truncate">
          {colorLabel}
          {college?.shortName ? ` · ${college.shortName}` : ''}
        </span>
        <Link
          href={`/items/${item.id}`}
          prefetch={false}
          className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#163D30] dark:text-[#DAF69A] hover:underline shrink-0"
        >
          Inspect <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
};
