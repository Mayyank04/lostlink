'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { ItemReport, ItemCategory, ReportType, ItemStatus } from '@/types/report';
import { ReportService } from '@/lib/services/api';
import { ItemCard } from '@/components/items/ItemCard';
import { ItemCardSkeleton } from '@/components/common/LoadingSkeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { ITEM_CATEGORIES } from '@/lib/constants/categories';
import {
  Search,
  Grid,
  List,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';

function DiscoverContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { activeCollege, allColleges } = useAuth();
  const multiUniversityEnabled = process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true';

  // Search and Filter States
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get('q') || '');
  const [reportType, setReportType] = useState<'all' | ReportType>(
    (searchParams.get('type') as 'all' | ReportType) || 'all'
  );
  const [collegeId, setCollegeId] = useState<string>(activeCollege.id);
  const [campusId, setCampusId] = useState<string>('all');
  const [category, setCategory] = useState<'all' | ItemCategory>(
    (searchParams.get('category') as 'all' | ItemCategory) || 'all'
  );
  const [status, setStatus] = useState<'all' | 'recently_resolved' | ItemStatus>('all');
  const [color, setColor] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [officeOnly, setOfficeOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'relevance' | 'oldest' | 'date_occurred'>('newest');

  // UI & Cursor Pagination state
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [items, setItems] = useState<ItemReport[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalItems, setTotalItems] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Debounce search query to avoid excessive API calls per keystroke
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Sync college when active college in context changes
  useEffect(() => {
    if (activeCollege.id) {
      setCollegeId(activeCollege.id);
    }
  }, [activeCollege.id]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    ReportService.getReportsPage({
      searchQuery: debouncedQuery,
      type: reportType,
      collegeId: collegeId && collegeId !== 'all' ? collegeId : undefined,
      campusId: campusId === 'all' ? undefined : campusId,
      category: category === 'all' ? undefined : category,
      status: status === 'all' ? undefined : status,
      color: color || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      depositedAtOfficeOnly: officeOnly || undefined,
      sortBy,
      limit: 18,
    }).then((res) => {
      if (cancelled) return;
      setItems(res.items);
      setNextCursor(res.nextCursor);
      setTotalItems(res.total);
      setIsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [
    debouncedQuery,
    reportType,
    collegeId,
    campusId,
    category,
    status,
    color,
    dateFrom,
    dateTo,
    officeOnly,
    sortBy,
  ]);

  const handleLoadMore = async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await ReportService.getReportsPage({
        searchQuery: debouncedQuery,
        type: reportType,
        collegeId: collegeId && collegeId !== 'all' ? collegeId : undefined,
        campusId: campusId === 'all' ? undefined : campusId,
        category: category === 'all' ? undefined : category,
        status: status === 'all' ? undefined : status,
        color: color || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        depositedAtOfficeOnly: officeOnly || undefined,
        sortBy,
        cursor: nextCursor,
        limit: 18,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const additions = res.items.filter((i) => !seen.has(i.id));
        return [...prev, ...additions];
      });
      setNextCursor(res.nextCursor);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleClearFilters = () => {
    setSearchQuery('');
    setReportType('all');
    setCategory('all');
    setStatus('all');
    setColor('');
    setDateFrom('');
    setDateTo('');
    setCampusId('all');
    setOfficeOnly(false);
    setSortBy('newest');
  };

  const selectedCollege = allColleges.find((c) => c.id === collegeId) || activeCollege;

  const hasActiveFilters =
    searchQuery ||
    reportType !== 'all' ||
    category !== 'all' ||
    status !== 'all' ||
    color ||
    dateFrom ||
    dateTo ||
    campusId !== 'all' ||
    officeOnly;

  return (
    <div className="container mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header & Search */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            Campus Item Directory
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Discover active lost & found listings across registered university grounds
          </p>
        </div>

        {/* Search input */}
        <div className="w-full md:w-96 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            placeholder="Search keywords, items, buildings..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-10 pl-9 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brandTeal-600 transition-all"
          />
        </div>
      </div>

      {/* Main Filter Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-subtle space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Quick Type Selector Pills */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setReportType('all');
                if (status === 'recently_resolved') setStatus('all');
              }}
              className={`px-3 py-1 rounded-lg transition-colors ${
                reportType === 'all' && status !== 'recently_resolved'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              All Active ({totalItems})
            </button>
            <button
              type="button"
              onClick={() => {
                setReportType('lost');
                if (status === 'recently_resolved') setStatus('all');
              }}
              className={`px-3 py-1 rounded-lg transition-colors ${
                reportType === 'lost' && status !== 'recently_resolved'
                  ? 'bg-amber-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-amber-700'
              }`}
            >
              Lost Only
            </button>
            <button
              type="button"
              onClick={() => {
                setReportType('found');
                if (status === 'recently_resolved') setStatus('all');
              }}
              className={`px-3 py-1 rounded-lg transition-colors ${
                reportType === 'found' && status !== 'recently_resolved'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-emerald-700'
              }`}
            >
              Found Only
            </button>
            <button
              type="button"
              onClick={() => {
                setReportType('all');
                setStatus('recently_resolved');
              }}
              className={`px-3 py-1 rounded-lg transition-colors ${
                status === 'recently_resolved'
                  ? 'bg-brandTeal-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-brandTeal-700'
              }`}
            >
              Recently Resolved
            </button>
          </div>

          {/* Right Controls: Sort & Layout */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsFilterOpen(!isFilterOpen)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                hasActiveFilters
                  ? 'bg-brandTeal-50 border-brandTeal-300 text-brandTeal-800 dark:bg-brandTeal-950 dark:border-brandTeal-800 dark:text-brandTeal-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters {hasActiveFilters && '(Active)'}</span>
            </button>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              aria-label="Sort items"
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 focus:outline-none"
            >
              <option value="newest">Newest First</option>
              <option value="relevance">Relevance</option>
              <option value="date_occurred">Date Lost/Found</option>
              <option value="oldest">Oldest First</option>
            </select>

            <div className="hidden sm:flex items-center rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
              <button
                onClick={() => setLayout('grid')}
                className={`p-1.5 rounded-md ${
                  layout === 'grid'
                    ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
                aria-label="Grid layout"
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setLayout('list')}
                className={`p-1.5 rounded-md ${
                  layout === 'list'
                    ? 'bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
                aria-label="List layout"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Expandable Advanced Filters Drawer */}
        {isFilterOpen && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 animate-fade-in text-xs">
            {multiUniversityEnabled && (
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Institution
                </label>
                <select
                  value={collegeId}
                  onChange={(e) => {
                    setCollegeId(e.target.value);
                    setCampusId('all');
                  }}
                  className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
                >
                  <option value="all">All Institutions</option>
                  {allColleges.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Campus / Branch
              </label>
              <select
                value={campusId}
                onChange={(e) => setCampusId(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
              >
                <option value="all">All Campuses</option>
                {selectedCollege?.campuses.map((camp) => (
                  <option key={camp.id} value={camp.id}>
                    {camp.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
              >
                <option value="all">All Categories</option>
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Color
              </label>
              <input
                type="text"
                placeholder="e.g. Black, Blue, Silver"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Listing Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
              >
                <option value="all">All Active Statuses</option>
                <option value="active">Open Listing</option>
                <option value="matched">Potential Match Found</option>
                <option value="pending_claim">Claim In Progress</option>
                <option value="recently_resolved">Recently Resolved</option>
                <option value="returned">Successfully Returned</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Date From
              </label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Date To
              </label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs"
              />
            </div>

            <div className="sm:col-span-2 flex items-center gap-4 pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={officeOnly}
                  onChange={(e) => setOfficeOnly(e.target.checked)}
                  className="rounded border-slate-300 text-brandTeal-600 focus:ring-brandTeal-600"
                />
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Deposited at Campus Security / Lost &amp; Found Desk Only
                </span>
              </label>
            </div>

            <div className="sm:col-span-2 flex items-center justify-end gap-2 pt-1">
              {hasActiveFilters && (
                <Button size="sm" variant="ghost" onClick={handleClearFilters} className="text-xs">
                  <RotateCcw className="w-3 h-3 mr-1" />
                  Clear Filters
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Item Listings Grid / List */}
      {isLoading ? (
        layout === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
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
                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
                : 'space-y-4'
            }
          >
            {items.map((item) => (
              <ItemCard key={item.id} item={item} layout={layout} />
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500">
            <span>
              Showing <strong className="text-slate-800 dark:text-slate-200">{items.length}</strong> of{' '}
              <strong className="text-slate-800 dark:text-slate-200">{totalItems}</strong> reports
            </span>
            {nextCursor && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleLoadMore}
                isLoading={isLoadingMore}
              >
                Load More Reports
              </Button>
            )}
          </div>
        </div>
      ) : (
        <EmptyState
          title="No Matching Belongings Found"
          description="Try broadening your search query, checking different categories or dates, or resetting your filters."
          actionLabel="Clear All Filters"
          onAction={handleClearFilters}
          secondaryActionLabel="Report This Item"
          onSecondaryAction={() => router.push('/report/lost')}
        />
      )}
    </div>
  );
}

export default function DiscoverPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-xs text-slate-500">Loading catalog directory...</div>}>
      <DiscoverContent />
    </Suspense>
  );
}
