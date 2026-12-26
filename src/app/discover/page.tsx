'use client';

import React, { useState, useEffect, Suspense, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { ItemReport, ItemCategory, ReportType, ItemStatus } from '@/types/report';
import { ReportService } from '@/lib/services/api';
import { useCampusSync } from '@/hooks/useCampusSync';
import { ItemCard } from '@/components/items/ItemCard';
import { ItemCardSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { Pagination } from '@/components/common/Pagination';
import { PageContainer } from '@/components/ui/PageShell';
import { SearchInput } from '@/components/ui/SearchInput';
import { Select } from '@/components/ui/Select';
import { Input } from '@/components/ui/Input';
import { Button, buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { ITEM_CATEGORIES, ITEM_CATEGORY_MAP } from '@/lib/constants/categories';
import {
  Grid,
  List,
  RotateCcw,
  SlidersHorizontal,
  X,
  Plus,
  ShieldCheck,
} from 'lucide-react';

interface CampusLocationOption {
  id: string;
  name: string;
  building: string;
  floorLabel?: string | null;
  hasDesk: boolean;
}

const PAGE_SIZE = 18;
const FEATURED_CATEGORIES: Array<{ id: 'all' | ItemCategory; label: string }> = [
  { id: 'all', label: 'All categories' },
  { id: 'electronics', label: 'Electronics' },
  { id: 'earphones', label: 'Earphones' },
  { id: 'student_id', label: 'ID Cards' },
  { id: 'wallets', label: 'Wallets' },
  { id: 'keys', label: 'Keys' },
  { id: 'bags', label: 'Bags' },
  { id: 'books', label: 'Books' },
];

function DiscoverContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { activeCollege, activeCampus, allColleges } = useAuth();
  const multiUniversityEnabled = process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true';

  // Search & Filter States (initialized from URL query params)
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get('q') || '');
  const [reportType, setReportType] = useState<'all' | ReportType>(
    (searchParams.get('type') as 'all' | ReportType) || 'all'
  );
  const [collegeId, setCollegeId] = useState<string>(activeCollege.id);
  const [campusId, setCampusId] = useState<string>(searchParams.get('campusId') || 'all');
  const [locationId, setLocationId] = useState<string>(searchParams.get('locationId') || 'all');
  const [category, setCategory] = useState<'all' | ItemCategory>(
    (searchParams.get('category') as 'all' | ItemCategory) || 'all'
  );
  const [status, setStatus] = useState<'all' | 'recently_resolved' | ItemStatus>(
    (searchParams.get('status') as 'all' | 'recently_resolved' | ItemStatus) || 'all'
  );
  const [color, setColor] = useState(searchParams.get('color') || '');
  const [dateFrom, setDateFrom] = useState(searchParams.get('dateFrom') || '');
  const [dateTo, setDateTo] = useState(searchParams.get('dateTo') || '');
  const [officeOnly, setOfficeOnly] = useState(searchParams.get('officeOnly') === 'true');
  const [sortBy, setSortBy] = useState<'newest' | 'relevance' | 'oldest' | 'date_occurred'>(
    (searchParams.get('sort') as 'newest' | 'relevance' | 'oldest' | 'date_occurred') || 'newest'
  );
  const [currentPage, setCurrentPage] = useState<number>(() => {
    const p = parseInt(searchParams.get('page') || '1', 10);
    return Number.isFinite(p) && p >= 1 ? p : 1;
  });

  // UI & Data State
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [desktopFiltersOpen, setDesktopFiltersOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [locations, setLocations] = useState<CampusLocationOption[]>([]);
  const [items, setItems] = useState<ItemReport[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(true);

  const selectedCollege = allColleges.find((c) => c.id === collegeId) || activeCollege;
  const effectiveCampusIdForLocations =
    campusId !== 'all'
      ? campusId
      : activeCampus?.id || selectedCollege?.campuses?.[0]?.id || '';

  // Debounce search query and reset to page 1 when search text changes
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery((prev) => {
        if (prev !== searchQuery) {
          setCurrentPage(1);
        }
        return searchQuery;
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Keep collegeId aligned with authenticated activeCollege
  useEffect(() => {
    if (activeCollege.id && !collegeId) {
      setCollegeId(activeCollege.id);
    }
  }, [activeCollege.id, collegeId]);

  // Load real database-backed campus locations for the location filter
  useEffect(() => {
    if (!effectiveCampusIdForLocations) {
      setLocations([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/campuses/${encodeURIComponent(effectiveCampusIdForLocations)}/locations`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.locations)) {
          setLocations(data.locations);
        }
      })
      .catch(() => {
        if (!cancelled) setLocations([]);
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveCampusIdForLocations]);

  // Sync meaningful filter params back into URL cleanly without jumping scroll
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQuery.trim()) params.set('q', debouncedQuery.trim());
    if (reportType !== 'all') params.set('type', reportType);
    if (category !== 'all') params.set('category', category);
    if (status !== 'all') params.set('status', status);
    if (campusId !== 'all') params.set('campusId', campusId);
    if (locationId !== 'all') params.set('locationId', locationId);
    if (color.trim()) params.set('color', color.trim());
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (officeOnly) params.set('officeOnly', 'true');
    if (sortBy !== 'newest') params.set('sort', sortBy);
    if (currentPage > 1) params.set('page', String(currentPage));

    const nextQuery = params.toString();
    const targetUrl = nextQuery ? `/discover?${nextQuery}` : '/discover';
    router.replace(targetUrl, { scroll: false });
  }, [
    debouncedQuery,
    reportType,
    category,
    status,
    campusId,
    locationId,
    color,
    dateFrom,
    dateTo,
    officeOnly,
    sortBy,
    currentPage,
    router,
  ]);

  // Server-side query for campus catalog
  const fetchCatalog = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setIsLoading(true);
      }
      try {
        const res = await ReportService.getReportsPage({
          searchQuery: debouncedQuery,
          type: reportType,
          collegeId: collegeId && collegeId !== 'all' ? collegeId : undefined,
          campusId: campusId === 'all' ? undefined : campusId,
          locationId: locationId === 'all' ? undefined : locationId,
          category: category === 'all' ? undefined : category,
          status: status === 'all' ? undefined : status,
          color: color.trim() || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          depositedAtOfficeOnly: officeOnly || undefined,
          sortBy,
          page: currentPage,
          limit: PAGE_SIZE,
        });
        setItems(res.items);
        setTotalItems(res.total);
        setTotalPages(res.totalPages);
      } finally {
        if (!options?.silent) {
          setIsLoading(false);
        }
      }
    },
    [
      debouncedQuery,
      reportType,
      collegeId,
      campusId,
      locationId,
      category,
      status,
      color,
      dateFrom,
      dateTo,
      officeOnly,
      sortBy,
      currentPage,
    ]
  );

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  useCampusSync({
    tags: ['items'],
    pollIntervalMs: 30000,
    pauseWhen: mobileFiltersOpen || desktopFiltersOpen,
    onSync: () => fetchCatalog({ silent: true }),
  });

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setDebouncedQuery('');
    setReportType('all');
    setCategory('all');
    setStatus('all');
    setColor('');
    setDateFrom('');
    setDateTo('');
    setCampusId('all');
    setLocationId('all');
    setOfficeOnly(false);
    setSortBy('newest');
    setCurrentPage(1);
  }, []);

  const activeFilterChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (category !== 'all') {
    activeFilterChips.push({
      key: 'category',
      label: `Category: ${ITEM_CATEGORY_MAP[category]?.label.split(' (')[0] || category}`,
      onRemove: () => {
        setCategory('all');
        setCurrentPage(1);
      },
    });
  }
  if (locationId !== 'all') {
    const loc = locations.find((l) => l.id === locationId);
    activeFilterChips.push({
      key: 'location',
      label: `Location: ${loc?.name || 'Selected area'}`,
      onRemove: () => {
        setLocationId('all');
        setCurrentPage(1);
      },
    });
  }
  if (status !== 'all' && status !== 'recently_resolved') {
    activeFilterChips.push({
      key: 'status',
      label: `Status: ${status.replace('_', ' ')}`,
      onRemove: () => {
        setStatus('all');
        setCurrentPage(1);
      },
    });
  }
  if (color.trim()) {
    activeFilterChips.push({
      key: 'color',
      label: `Color: ${color.trim()}`,
      onRemove: () => {
        setColor('');
        setCurrentPage(1);
      },
    });
  }
  if (dateFrom || dateTo) {
    activeFilterChips.push({
      key: 'dates',
      label: `Dates: ${dateFrom || 'Any'} – ${dateTo || 'Today'}`,
      onRemove: () => {
        setDateFrom('');
        setDateTo('');
        setCurrentPage(1);
      },
    });
  }
  if (officeOnly) {
    activeFilterChips.push({
      key: 'office',
      label: 'Campus desk custody only',
      onRemove: () => {
        setOfficeOnly(false);
        setCurrentPage(1);
      },
    });
  }

  const advancedFilterCount = activeFilterChips.length;
  const hasAnyFilter =
    Boolean(debouncedQuery.trim()) ||
    reportType !== 'all' ||
    status !== 'all' ||
    advancedFilterCount > 0;

  const filterFieldsContent = (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {multiUniversityEnabled && (
        <Select
          label="Institution"
          value={collegeId}
          onChange={(e) => {
            setCollegeId(e.target.value);
            setCampusId('all');
            setLocationId('all');
            setCurrentPage(1);
          }}
        >
          <option value="all">All institutions</option>
          {allColleges.map((col) => (
            <option key={col.id} value={col.id}>
              {col.name}
            </option>
          ))}
        </Select>
      )}

      {selectedCollege?.campuses && selectedCollege.campuses.length > 1 && (
        <Select
          label="Campus"
          value={campusId}
          onChange={(e) => {
            setCampusId(e.target.value);
            setLocationId('all');
            setCurrentPage(1);
          }}
        >
          <option value="all">All campuses</option>
          {selectedCollege.campuses.map((camp) => (
            <option key={camp.id} value={camp.id}>
              {camp.name}
            </option>
          ))}
        </Select>
      )}

      <Select
        label="Category"
        value={category}
        onChange={(e) => {
          setCategory(e.target.value as 'all' | ItemCategory);
          setCurrentPage(1);
        }}
      >
        <option value="all">All categories</option>
        {ITEM_CATEGORIES.map((cat) => (
          <option key={cat.id} value={cat.id}>
            {cat.label}
          </option>
        ))}
      </Select>

      {locations.length > 0 && (
        <Select
          label="Campus location"
          value={locationId}
          onChange={(e) => {
            setLocationId(e.target.value);
            setCurrentPage(1);
          }}
        >
          <option value="all">All campus locations</option>
          {locations.map((loc) => (
            <option key={loc.id} value={loc.id}>
              {loc.name}
              {loc.building && loc.building !== loc.name ? ` (${loc.building})` : ''}
            </option>
          ))}
        </Select>
      )}

      <Select
        label="Listing status"
        value={status}
        onChange={(e) => {
          setStatus(e.target.value as 'all' | 'recently_resolved' | ItemStatus);
          setCurrentPage(1);
        }}
      >
        <option value="all">All active statuses</option>
        <option value="active">Open listing</option>
        <option value="matched">Potential match</option>
        <option value="pending_claim">Claim in progress</option>
        <option value="recently_resolved">Recently resolved</option>
        <option value="returned">Returned to owner</option>
      </Select>

      <Input
        label="Color"
        placeholder="e.g. Black, Blue, Silver"
        value={color}
        onChange={(e) => {
          setColor(e.target.value);
          setCurrentPage(1);
        }}
      />

      <Input
        label="Date from"
        type="date"
        value={dateFrom}
        onChange={(e) => {
          setDateFrom(e.target.value);
          setCurrentPage(1);
        }}
      />

      <Input
        label="Date to"
        type="date"
        value={dateTo}
        onChange={(e) => {
          setDateTo(e.target.value);
          setCurrentPage(1);
        }}
      />

      <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--ll-border)]">
        <label className="inline-flex items-center gap-2.5 cursor-pointer text-[13.5px] text-[var(--ll-ink)]">
          <input
            type="checkbox"
            checked={officeOnly}
            onChange={(e) => {
              setOfficeOnly(e.target.checked);
              setCurrentPage(1);
            }}
            className="w-4 h-4 rounded border-[var(--ll-border-strong)] accent-[#163D30]"
          />
          <ShieldCheck className="w-4 h-4 text-[#163D30] dark:text-[#DAF69A]" aria-hidden="true" />
          <span className="font-medium">Deposited at campus security or lost-and-found desk only</span>
        </label>

        {hasAnyFilter && (
          <Button type="button" size="sm" variant="ghost" onClick={handleClearFilters}>
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset all filters
          </Button>
        )}
      </div>
    </div>
  );

  const startIndex = totalItems === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(currentPage * PAGE_SIZE, totalItems);

  return (
    <PageContainer size="wide" className="py-6 sm:py-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-[28px] sm:text-[34px] font-extrabold text-[var(--ll-ink)] tracking-[-0.025em] leading-tight">
            Explore campus items
          </h1>
          <p className="text-[14.5px] text-[var(--ll-ink-muted)]">
            {activeCollege?.name || 'IILM University, Greater Noida'} · Verified student listings
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/report/lost"
            className={buttonVariants({ variant: 'primary', size: 'sm' })}
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Report lost
          </Link>
          <Link
            href="/report/found"
            className={cn(
              buttonVariants({ variant: 'accent', size: 'sm' }),
              'dark:bg-[#212D26] dark:text-[#DAF69A] dark:border dark:border-[#DAF69A]/35 dark:hover:bg-[#2A3830]'
            )}
          >
            Report found
          </Link>
        </div>
      </div>

      {/* Unified Search, Type Tabs & Sort Toolbar */}
      <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="flex-1">
            <SearchInput
              value={searchQuery}
              onChange={(val) => setSearchQuery(val)}
              onClear={() => {
                setSearchQuery('');
                setDebouncedQuery('');
                setCurrentPage(1);
              }}
              placeholder="Search item title, brand, color, building, or report ID..."
              aria-label="Search campus listings"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Desktop Filter Toggle */}
            <Button
              type="button"
              variant={desktopFiltersOpen || advancedFilterCount > 0 ? 'secondary' : 'outline'}
              size="md"
              onClick={() => setDesktopFiltersOpen((prev) => !prev)}
              className="hidden sm:inline-flex"
              aria-expanded={desktopFiltersOpen}
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              Filters
              {advancedFilterCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25] text-[12px] font-mono tabular-nums">
                  {advancedFilterCount}
                </span>
              )}
            </Button>

            {/* Mobile Filter Sheet Trigger */}
            <Button
              type="button"
              variant={advancedFilterCount > 0 ? 'secondary' : 'outline'}
              size="md"
              onClick={() => setMobileFiltersOpen(true)}
              className="sm:hidden flex-1"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              Filters {advancedFilterCount > 0 ? `(${advancedFilterCount})` : ''}
            </Button>

            <div className="min-w-[175px] flex-1 sm:flex-none">
              <Select
                aria-label="Sort campus listings"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as 'newest' | 'relevance' | 'oldest' | 'date_occurred');
                  setCurrentPage(1);
                }}
              >
                <option value="newest">Newest reported</option>
                <option value="relevance">Relevance</option>
                <option value="date_occurred">Date lost / found</option>
                <option value="oldest">Oldest first</option>
              </Select>
            </div>

            <div className="hidden sm:flex items-center rounded-xl border border-[var(--ll-border-strong)] p-1 bg-[var(--ll-bg)]">
              <button
                type="button"
                onClick={() => setLayout('grid')}
                className={`p-2 rounded-lg transition-colors ${
                  layout === 'grid'
                    ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-xs'
                    : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
                }`}
                aria-label="Grid layout"
                aria-pressed={layout === 'grid'}
              >
                <Grid className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setLayout('list')}
                className={`p-2 rounded-lg transition-colors ${
                  layout === 'list'
                    ? 'bg-[var(--ll-surface)] text-[var(--ll-ink)] shadow-xs'
                    : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
                }`}
                aria-label="List layout"
                aria-pressed={layout === 'list'}
              >
                <List className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Segmented Type Selector + Quick Category Chips */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
          <div
            role="group"
            aria-label="Report type filter"
            className="flex items-center gap-1 p-1 rounded-xl bg-[var(--ll-surface-subtle)] w-fit shrink-0 max-w-full overflow-x-auto"
          >
            {[
              {
                id: 'all',
                label: 'All active',
                active: reportType === 'all' && status !== 'recently_resolved',
                onClick: () => {
                  setReportType('all');
                  if (status === 'recently_resolved') setStatus('all');
                  setCurrentPage(1);
                },
              },
              {
                id: 'lost',
                label: 'Lost',
                active: reportType === 'lost' && status !== 'recently_resolved',
                onClick: () => {
                  setReportType('lost');
                  if (status === 'recently_resolved') setStatus('all');
                  setCurrentPage(1);
                },
              },
              {
                id: 'found',
                label: 'Found',
                active: reportType === 'found' && status !== 'recently_resolved',
                onClick: () => {
                  setReportType('found');
                  if (status === 'recently_resolved') setStatus('all');
                  setCurrentPage(1);
                },
              },
              {
                id: 'resolved',
                label: 'Recently resolved',
                active: status === 'recently_resolved',
                onClick: () => {
                  setReportType('all');
                  setStatus('recently_resolved');
                  setCurrentPage(1);
                },
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={tab.onClick}
                aria-pressed={tab.active}
                className={`shrink-0 whitespace-nowrap min-h-[36px] px-3 py-1.5 rounded-lg text-[13px] font-semibold transition-colors ${
                  tab.active
                    ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25]'
                    : 'text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
            {FEATURED_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategory(cat.id);
                    setCurrentPage(1);
                  }}
                  aria-pressed={active}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-colors ${
                    active
                      ? 'border-[#163D30] bg-[#163D30] text-white dark:border-[#DAF69A] dark:bg-[#DAF69A] dark:text-[#102F25]'
                      : 'border-[var(--ll-border)] bg-[var(--ll-bg)] text-[var(--ll-ink-muted)] hover:text-[var(--ll-ink)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Expandable Advanced Filters */}
        {desktopFiltersOpen && (
          <div className="hidden sm:block pt-4 border-t border-[var(--ll-border)]">
            {filterFieldsContent}
          </div>
        )}
      </div>

      {/* Results Count + Removable Active Filter Chips */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13.5px] text-[var(--ll-ink-muted)] tabular-nums" aria-live="polite">
          {isLoading ? (
            'Searching campus listings...'
          ) : totalItems === 0 ? (
            '0 matching listings'
          ) : (
            <>
              Showing <strong className="text-[var(--ll-ink)]">{startIndex}–{endIndex}</strong> of{' '}
              <strong className="text-[var(--ll-ink)]">{totalItems}</strong>{' '}
              {totalItems === 1 ? 'listing' : 'listings'}
            </>
          )}
        </p>

        {activeFilterChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeFilterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onRemove}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-medium bg-[var(--ll-surface)] border border-[var(--ll-border-strong)] text-[var(--ll-ink)] hover:bg-[var(--ll-surface-subtle)] transition-colors"
              >
                <span>{chip.label}</span>
                <X className="w-3 h-3 text-[var(--ll-ink-muted)]" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results Grid / List */}
      {isLoading ? (
        layout === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <ItemCardSkeleton key={i} layout="grid" />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <ItemCardSkeleton key={i} layout="list" />
            ))}
          </div>
        )
      ) : items.length > 0 ? (
        <div className="space-y-6">
          <div
            className={
              layout === 'grid'
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5'
                : 'space-y-4'
            }
          >
            {items.map((item) => (
              <ItemCard key={item.id} item={item} layout={layout} />
            ))}
          </div>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            itemsPerPage={PAGE_SIZE}
            onPageChange={(nextPage) => {
              setCurrentPage(nextPage);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </div>
      ) : (
        <EmptyState
          title="No matching belongings found"
          description="Try broadening your search keywords, switching categories, or clearing date and location filters."
          actionLabel={hasAnyFilter ? 'Clear all filters' : 'Report lost item'}
          onAction={hasAnyFilter ? handleClearFilters : () => router.push('/report/lost')}
          secondaryActionLabel={hasAnyFilter ? 'Report lost item' : 'Report found item'}
          onSecondaryAction={() => router.push(hasAnyFilter ? '/report/lost' : '/report/found')}
        />
      )}

      {/* Mobile Bottom Sheet Filters */}
      <BottomSheet
        isOpen={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title="Filter campus listings"
        description="Narrow results by category, campus area, date, or custody status."
      >
        <div className="space-y-5">
          {filterFieldsContent}
          <Button
            type="button"
            variant="primary"
            className="w-full"
            onClick={() => setMobileFiltersOpen(false)}
          >
            Show {totalItems} {totalItems === 1 ? 'listing' : 'listings'}
          </Button>
        </div>
      </BottomSheet>
    </PageContainer>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense
      fallback={
        <PageContainer size="wide" className="py-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <ItemCardSkeleton key={i} layout="grid" />
            ))}
          </div>
        </PageContainer>
      }
    >
      <DiscoverContent />
    </Suspense>
  );
}
